// UI smoke test for the Settings > Change password card (PUT auth/user/update_password/).
// WARNING: this really changes the password of TP_MANAGER_EMAIL, then changes it back through the UI.
// The temporary password is written to $TP_SCRATCH/manager-temp-password (mode 600) BEFORE the change.
// If anything goes wrong, a `finally` block restores the original through the API and says so.
const { createRequire } = require('module');
const fs = require('fs');
const crypto = require('crypto');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const { TP_MANAGER_EMAIL: EMAIL, TP_MANAGER_PASSWORD: ORIG } = process.env;
const KEEP = `${process.env.TP_SCRATCH || '/tmp'}/manager-temp-password`;
const TEMP = `${crypto.randomBytes(18).toString('base64url')}!aZ9`;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

const apiCall = async (method, path, body, token) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* none */ }
  return { status: r.status, json };
};
const apiLogin = (password) => apiCall('POST', 'auth/login/', { email: EMAIL, password });

function track(page) {
  const log = { reqs: [], resps: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) log.reqs.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), method: r.method(), headers: r.headers(), body: r.postData(), search: new URL(r.url()).search }); });
  page.on('response', async (r) => { if (r.url().includes('/api/v1/')) { let body = null; try { body = await r.json(); } catch { /* none */ } log.resps.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), status: r.status(), body }); } });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const puts = (log) => log.reqs.filter((r) => r.path === 'auth/user/update_password/');
const fpOf = async (page, expr) => page.evaluate(async (e) => {
  const v = e === 'refresh' ? sessionStorage.getItem('tp_refresh') : (await import('/src/auth/session.js')).getAccessToken();
  if (!v) return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return [...new Uint8Array(buf)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
}, expr);
const uiLogin = async (page, password) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', EMAIL); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const goSettings = async (page) => {
  await page.click('.sidebar-footer a.side-link[href="settings.html"]');
  await page.waitForURL('**/settings');
  await page.waitForSelector('#changePasswordForm');
};
const fill = async (page, current, next, confirm) => {
  await page.fill('#currentPassword', current); await page.fill('#newPassword', next); await page.fill('#confirmPassword', confirm ?? next);
};
const formReset = (page) => page.evaluate(() => ['currentPassword', 'newPassword', 'confirmPassword'].every((id) => document.getElementById(id).value === ''));

(async () => {
  await sleep(Number(process.env.START_DELAY_MS || 0));
  fs.writeFileSync(KEEP, `${TEMP}\n`, { mode: 0o600 });
  let changed = false; // true while the account holds TEMP
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const log = track(page);
    await uiLogin(page, ORIG);
    // A second "device": a real extra session, held by this script only.
    const other = await apiLogin(ORIG);
    const otherRefresh = other.json.data.refreshToken;

    await goSettings(page);
    const card = await page.locator('#changePasswordRoot').innerText();
    check('1  Settings shows the "Change password" card with three password fields', /Change password/i.test(card) && (await page.locator('#changePasswordForm input[type=password]').count()) === 3);
    const attrs = await page.evaluate(() => ({ cur: document.getElementById('currentPassword').autocomplete, nw: document.getElementById('newPassword').autocomplete, cf: document.getElementById('confirmPassword').autocomplete }));
    check('1  fields use the right autocomplete hints (current-password / new-password)', attrs.cur === 'current-password' && attrs.nw === 'new-password' && attrs.cf === 'new-password', JSON.stringify(attrs));

    // client-side validation sends nothing
    await page.click('#changePasswordForm button[type=submit]');
    await page.waitForSelector('#changePasswordForm .invalid-feedback');
    check('2  empty submit: messages shown, no request sent', puts(log).length === 0);
    await fill(page, ORIG, TEMP, `${TEMP}x`);
    await page.click('#changePasswordForm button[type=submit]');
    await page.waitForFunction(() => /match/i.test(document.getElementById('changePasswordForm').innerText));
    check('2  confirmation mismatch: message shown, no request sent', puts(log).length === 0);
    await fill(page, ORIG, ORIG);
    await page.click('#changePasswordForm button[type=submit]');
    await page.waitForFunction(() => /different|same/i.test(document.getElementById('changePasswordForm').innerText));
    check('2  new password equal to the current one: message shown, no request sent', puts(log).length === 0);

    // wrong current password: real server answer, user must stay signed in
    await sleep(2000);
    await fill(page, 'definitely-wrong-current', TEMP);
    await page.click('#changePasswordForm button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#changePasswordForm .invalid-feedback, #changePasswordForm .alert-danger'), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const wrong = log.resps.filter((r) => r.path === 'auth/user/update_password/').pop();
    const wrongText = await page.locator('#changePasswordForm').innerText();
    check('3  wrong current password: server answers 4xx, one PUT, error shown on the form', puts(log).length === 1 && wrong.status >= 400 && wrong.status < 500, `HTTP ${wrong.status} | ${wrongText.replace(/\s+/g, ' ').slice(0, 140)}`);
    check('3  ...and the user is NOT signed out (still on /settings, refresh token still stored)', page.url().endsWith('/settings') && !!(await page.evaluate(() => sessionStorage.getItem('tp_refresh'))));
    check('3  the error does not echo the typed passwords', !wrongText.includes('definitely-wrong-current') && !wrongText.includes(TEMP));

    // happy path
    const refreshBefore = await fpOf(page, 'refresh'); const accessBefore = await fpOf(page, 'access');
    await sleep(13000);
    await fill(page, ORIG, TEMP);
    log.reqs.length = 0; log.resps.length = 0;
    changed = true;
    await page.dblclick('#changePasswordForm button[type=submit]'); // double click: one PUT only
    await page.waitForFunction(() => document.querySelector('#changePasswordRoot .alert-success'), null, { timeout: 10000 });
    await page.waitForTimeout(300);
    const ok = log.resps.find((r) => r.path === 'auth/user/update_password/');
    const rq = puts(log)[0];
    check('4  exactly ONE PUT for a double click; success message shown', puts(log).length === 1 && ok.status === 200, `HTTP ${ok.status}`);
    check('4  request: PUT /api/v1/auth/user/update_password/, bearer present, body keys exactly current_password,new_password, no query', rq.method === 'PUT' && rq.headers['authorization']?.startsWith('Bearer ') && Object.keys(JSON.parse(rq.body)).sort().join() === 'current_password,new_password' && rq.search === '');
    check('4  form is cleared after success', await formReset(page));
    const refreshAfter = await fpOf(page, 'refresh'); const accessAfter = await fpOf(page, 'access');
    check('4  the fresh token pair from the response replaced BOTH stored tokens', refreshAfter && refreshAfter !== refreshBefore && accessAfter && accessAfter !== accessBefore, `refresh ${refreshBefore}->${refreshAfter}, access ${accessBefore}->${accessAfter}`);
    const st = await page.evaluate(() => ({ session: Object.keys(sessionStorage), local: Object.keys(localStorage) }));
    check('4  storage: only tp_refresh in sessionStorage, localStorage empty', st.session.join() === 'tp_refresh' && st.local.length === 0, JSON.stringify(st));
    const domLeak = await page.evaluate((secrets) => secrets.some((x) => document.documentElement.outerHTML.includes(x) || location.href.includes(x) || JSON.stringify({ ...localStorage, ...sessionStorage }).includes(x)), [ORIG, TEMP]);
    check('4  neither password appears in the DOM, the URL or any storage', !domLeak);

    // what the server did to other sessions and this one
    await sleep(15000); // login throttle spacing
    check('5  the OTHER session\'s refresh token was revoked by the server (401)', (await apiCall('POST', 'auth/refresh/', { refresh: otherRefresh })).status === 401);
    check('5  old password no longer logs in; the new one does', (await apiLogin(ORIG)).status === 401 && (await apiLogin(TEMP)).status === 200);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Manager'), null, { timeout: 8000 });
    check('5  this session survives a reload (the stored new pair is valid)', page.url().endsWith('/settings'));

    // simulated failures
    await goSettings(page).catch(() => {});
    await page.route('**/api/v1/auth/user/update_password/', (route) => route.fulfill({ status: 429, contentType: 'application/json', headers: { 'Retry-After': '60' }, body: '{"status":false,"message":"Too many requests, please try again later","error":["Request was throttled. Expected available in 60 seconds."]}' }));
    await fill(page, TEMP, ORIG);
    await page.click('#changePasswordForm button[type=submit]');
    await page.waitForFunction(() => /try again in a moment/i.test(document.getElementById('changePasswordForm').innerText));
    check('6  429 (simulated response): "try again in a moment", form keeps the typed values, no crash', (await page.inputValue('#currentPassword')) === TEMP);
    await page.unroute('**/api/v1/auth/user/update_password/');
    await page.route('**/api/v1/auth/user/update_password/', (route) => route.abort());
    await page.click('#changePasswordForm button[type=submit]');
    await page.waitForFunction(() => /cannot reach the server/i.test(document.getElementById('changePasswordForm').innerText));
    check('6  server unreachable (simulated): friendly message, still signed in', page.url().endsWith('/settings'));
    await page.unroute('**/api/v1/auth/user/update_password/');

    // change it back through the UI (also proves the form works a second time)
    await sleep(13000);
    await fill(page, TEMP, ORIG);
    await page.click('#changePasswordForm button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#changePasswordRoot .alert-success'), null, { timeout: 10000 });
    changed = false;
    const back = await apiLogin(ORIG);
    check('7  restored through the UI: the ORIGINAL password logs in again', back.status === 200);
    if (back.status === 200) fs.rmSync(KEEP, { force: true });

    const leaks = log.console.filter((l) => l.includes(ORIG) || l.includes(TEMP) || /eyJ[A-Za-z0-9_-]{10,}/.test(l));
    check('8  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
    await ctx.close();
  } finally {
    if (changed) {
      // Something failed while the account held TEMP: put the original back through the API.
      const l = await apiLogin(TEMP);
      if (l.status === 200) {
        const r = await apiCall('PUT', 'auth/user/update_password/', { current_password: TEMP, new_password: ORIG }, l.json.data.accessToken);
        const again = await apiLogin(ORIG);
        console.log(again.status === 200 ? `RESTORE (cleanup): original password back (HTTP ${r.status})` : `!!! RESTORE FAILED: the account password is the one in ${KEEP}`);
        if (again.status === 200) fs.rmSync(KEEP, { force: true });
      } else console.log(`!!! could not log in with the temporary password; it is saved in ${KEEP}`);
    }
    await browser.close();
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
