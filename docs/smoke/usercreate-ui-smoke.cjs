// UI smoke test for Settings > Create user (POST auth/user/create/, ADMIN only).
// SAFE BY DEFAULT: nothing is created. Real server cases use an email that already exists (409).
// ALLOW_CREATE=yes additionally creates ONE throwaway user (smoke-<timestamp>@example.com), logs in
// as it to prove it works, then replaces its password with a random one that is never saved, and
// prints the email so the owner can delete it (there is no delete endpoint).
const { createRequire } = require('module');
const crypto = require('crypto');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const STRONG = 'Tr4de-Pilot-Zq81!';

const apiCall = async (method, path, body, token) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* none */ }
  return { status: r.status, json };
};
function track(page) {
  const log = { reqs: [], resps: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) log.reqs.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), method: r.method(), headers: r.headers(), body: r.postData(), search: new URL(r.url()).search }); });
  page.on('response', async (r) => { if (r.url().includes('/api/v1/')) { let body = null; try { body = await r.json(); } catch { /* none */ } log.resps.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), status: r.status(), body }); } });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const creates = (log) => log.reqs.filter((r) => r.path === 'auth/user/create/');
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const goSettings = async (page) => { await page.click('.sidebar-footer a.side-link[href="settings.html"]'); await page.waitForURL('**/settings'); await page.waitForSelector('#changePasswordForm'); };
const fillForm = async (page, { name, email, role, password }) => {
  await page.fill('#newUserName', name); await page.fill('#newUserEmail', email);
  if (role) await page.selectOption('#newUserRole', role);
  await page.fill('#newUserPassword', password);
};
const formText = (page) => page.locator('#createUserForm').innerText();
const submit = (page) => page.click('#createUserForm button[type=submit]');

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];

  // ---------- ADMIN ----------
  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await goSettings(page);
  await page.waitForSelector('#createUserForm');
  const opts = await page.$$eval('#newUserRole option', (o) => o.map((x) => `${x.value}:${x.textContent}`));
  const defRole = await page.inputValue('#newUserRole');
  check('1  ADMIN sees the "Create user" card with Name, Email, Role, Initial password', /Create user/.test(await page.locator('#createUserRoot').innerText()) && (await page.locator('#createUserForm input').count()) === 3);
  check('1  role list is ADMIN/MANAGER/SALES with labels, default SALES (the server default)', opts.join() === 'ADMIN:Administrator,MANAGER:Manager,SALES:Sales' && defRole === 'SALES', opts.join());
  check('1  password field is type=password with autocomplete new-password', await page.evaluate(() => { const i = document.getElementById('newUserPassword'); return i.type === 'password' && i.autocomplete === 'new-password'; }));

  // client-side validation sends nothing
  await submit(page);
  await page.waitForSelector('#createUserForm .invalid-feedback');
  check('2  empty submit: messages shown, no request sent', creates(log).length === 0);
  await fillForm(page, { name: 'Smoke Nobody', email: 'not-an-email', password: STRONG });
  await submit(page);
  await page.waitForFunction(() => /valid email/i.test(document.getElementById('createUserForm').innerText));
  check('2  invalid email: message shown, no request sent', creates(log).length === 0);
  await fillForm(page, { name: 'N'.repeat(256), email: 'someone@example.com', password: 'Ab1!' });
  await submit(page);
  await page.waitForFunction(() => /255/.test(document.getElementById('createUserForm').innerText) && /at least 8/.test(document.getElementById('createUserForm').innerText));
  check('2  name over 255 and password under 8: both messages shown, no request sent', creates(log).length === 0);

  // real server, duplicate email -> 409, nothing created
  await fillForm(page, { name: 'Duplicate Attempt', email: E.TP_MANAGER_EMAIL, role: 'SALES', password: STRONG });
  log.reqs.length = 0; log.resps.length = 0;
  await page.dblclick('#createUserForm button[type=submit]'); // double click: one request
  await page.waitForFunction(() => /already exists/i.test(document.getElementById('createUserForm').innerText), null, { timeout: 8000 });
  await page.waitForTimeout(300);
  const dup = log.resps.find((r) => r.path === 'auth/user/create/'); const rq = creates(log)[0];
  check('3  duplicate email (real server): ONE POST, 409, "A user with this email already exists" shown under Email', creates(log).length === 1 && dup.status === 409, `HTTP ${dup.status}`);
  check('3  request: POST /api/v1/auth/user/create/, bearer present, body keys exactly email,name,password,role, no query', rq.method === 'POST' && rq.headers['authorization']?.startsWith('Bearer ') && Object.keys(JSON.parse(rq.body)).sort().join() === 'email,name,password,role' && rq.search === '');
  const textAfter = await formText(page);
  check('3  the user stays signed in on /settings and the password is not echoed', page.url().endsWith('/settings') && !textAfter.includes(STRONG));

  // simulated server answers
  await page.route('**/api/v1/auth/user/create/', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Validation Error', error: [{ email: ['Enter a valid email address.'], password: ['This password is too common.'] }] }) }));
  await submit(page);
  // the hint under the field also says "not too common", so wait for the server's full sentence
  await page.waitForFunction(() => /This password is too common/i.test(document.getElementById('createUserForm').innerText));
  const fieldText = await page.evaluate(() => ({ email: document.getElementById('newUserEmail').closest('div').innerText, password: document.getElementById('newUserPassword').closest('div').innerText }));
  check('4  server field errors (simulated 400): each message shows under ITS OWN field', /valid email/i.test(fieldText.email) && /This password is too common/.test(fieldText.password) && !/valid email/i.test(fieldText.password), JSON.stringify(fieldText).slice(0, 160));
  await page.unroute('**/api/v1/auth/user/create/');
  await page.route('**/api/v1/auth/user/create/', (route) => route.fulfill({ status: 403, contentType: 'application/json', body: '{"status":false,"message":"Forbidden access","error":["You do not have permission to perform this action."]}' }));
  await submit(page);
  await page.waitForFunction(() => /Forbidden access/i.test(document.getElementById('createUserForm').innerText));
  check('4  403 (simulated): "Forbidden access" alert, still signed in', page.url().endsWith('/settings'));
  await page.unroute('**/api/v1/auth/user/create/');
  await page.route('**/api/v1/auth/user/create/', (route) => route.abort());
  await submit(page);
  await page.waitForFunction(() => /cannot reach the server/i.test(document.getElementById('createUserForm').innerText));
  check('4  server unreachable (simulated): friendly message', true);
  await page.unroute('**/api/v1/auth/user/create/');
  await page.route('**/api/v1/auth/user/create/', (route) => route.fulfill({ status: 429, contentType: 'application/json', body: '{"status":false,"message":"Too many requests, please try again later","error":["Request was throttled."]}' }));
  await submit(page);
  await page.waitForFunction(() => /try again in a moment/i.test(document.getElementById('createUserForm').innerText));
  check('4  429 (simulated): "try again in a moment"', true);
  await page.unroute('**/api/v1/auth/user/create/');

  // optional: really create ONE user
  if (E.ALLOW_CREATE === 'yes') {
    const email = `smoke-${Date.now()}@example.com`;
    await fillForm(page, { name: 'Smoke Test User', email, role: 'MANAGER', password: STRONG });
    log.reqs.length = 0; log.resps.length = 0;
    await submit(page);
    await page.waitForFunction(() => document.querySelector('#createUserRoot .alert-success'), null, { timeout: 10000 });
    const ok = log.resps.find((r) => r.path === 'auth/user/create/');
    const msg = await page.locator('#createUserRoot .alert-success').innerText();
    check('5  CREATE: 201, success message shows the name, email and role the SERVER returned', ok.status === 201 && msg.includes('Smoke Test User') && msg.includes(email) && msg.includes('Manager') && ok.body.data.role === 'MANAGER', `HTTP ${ok.status} ${msg.replace(/\s+/g, ' ')}`);
    check('5  CREATE: form cleared, password nowhere on the page', (await page.inputValue('#newUserPassword')) === '' && !(await page.content()).includes(STRONG));
    const login = await apiCall('POST', 'auth/login/', { email, password: STRONG });
    check('5  CREATE: the new user can sign in at once, with the chosen role', login.status === 200 && login.json.data.user.role === 'MANAGER' && login.json.data.user.isActive === true);
    if (login.status === 200) {
      const random = `${crypto.randomBytes(24).toString('base64url')}!aZ9`;
      const r = await apiCall('PUT', 'auth/user/update_password/', { current_password: STRONG, new_password: random }, login.json.data.accessToken);
      console.log(`INFO  throwaway user LEFT IN THE DATABASE for the owner to delete: ${email} (password replaced by a random one, HTTP ${r.status})`);
    }
  }
  consoleAll.push(...log.console); await ctx.close();

  // ---------- MANAGER and SALES: no card ----------
  for (const [label, email, password] of [['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, email, password);
    await goSettings(page);
    await page.waitForTimeout(500);
    check(`6  ${label}: Settings has NO "Create user" card (but still has Change password)`, (await page.locator('#createUserForm').count()) === 0 && (await page.locator('#changePasswordForm').count()) === 1 && !/Create user/.test(await page.locator('.page').innerText()));
    check(`6  ${label}: the page made no auth/user/create/ request`, creates(log).length === 0);
    consoleAll.push(...log.console); await ctx.close();
  }

  const leaks = consoleAll.filter((l) => l.includes(STRONG) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)) || /eyJ[A-Za-z0-9_-]{10,}/.test(l));
  check('7  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
