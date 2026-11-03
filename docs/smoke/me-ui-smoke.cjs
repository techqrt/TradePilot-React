const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const { TP_ADMIN_EMAIL, TP_ADMIN_PASSWORD, TP_SALES_EMAIL, TP_SALES_PASSWORD } = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };

function track(page) {
  const log = { reqs: [], resps: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) log.reqs.push({ method: r.method(), url: r.url(), headers: r.headers(), body: r.postData() }); });
  page.on('response', async (r) => {
    if (!r.url().includes('/api/v1/')) return;
    let body = null; try { body = await r.json(); } catch { /* not json */ }
    log.resps.push({ url: r.url(), status: r.status(), body });
  });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const meReqs = (log) => log.reqs.filter((r) => new URL(r.url).pathname === '/api/v1/auth/me/');
const chipText = (page) => page.locator('.top-actions').innerText();
const storage = (page) => page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }));
const navState = (page) => page.evaluate(() => {
  const links = [...document.querySelectorAll('.sidebar .side-link[href]')];
  const visible = links.filter((l) => !l.classList.contains('d-none')).map((l) => l.getAttribute('href').replace('.html', ''));
  const titles = [...document.querySelectorAll('.sidebar-scroll .nav-title')].filter((t) => !t.classList.contains('d-none')).map((t) => t.textContent.trim());
  return { total: links.length, visible, titles };
});
const login = async (page, email, password) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
};
const stubMe = (page, status, body) => page.route('**/api/v1/auth/me/', (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }));

(async () => {
  await new Promise((res) => setTimeout(res, Number(process.env.START_DELAY_MS || 0)));
  const browser = await chromium.launch();

  // ---------- A. ADMIN, real backend ----------
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const log = track(page);
  await login(page, TP_ADMIN_EMAIL, TP_ADMIN_PASSWORD);
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Administrator'));
  await page.waitForTimeout(500);
  const chip = await chipText(page);
  const headerHtml = await page.locator('.topbar').innerHTML();
  // Scoped to the header on purpose: page bodies still carry demo text (e.g. the dashboard greeting).
  check('A1 header shows the signed-in user and role label, not the old demo person', /Admin/.test(chip) && /Administrator/.test(chip) && !/Aakash|Srivastava/.test(headerHtml), chip.replace(/\n/g, ' | '));
  const me = meReqs(log);
  check('A2 exactly ONE GET /api/v1/auth/me/ after login, bearer present, no body, no query', me.length === 1 && me[0].method === 'GET' && me[0].headers['authorization']?.startsWith('Bearer ') && !me[0].body && new URL(me[0].url).search === '', `count=${me.length}`);
  const meResp = log.resps.find((r) => r.url.endsWith('/auth/me/'));
  check('A3 chip matches the response (name/role)', meResp.status === 200 && meResp.body.data.role === 'ADMIN' && chip.includes(meResp.body.data.name), `${meResp.body.data.name}/${meResp.body.data.role}`);
  let nav = await navState(page);
  check('A4 ADMIN sees the whole menu', nav.visible.length === nav.total, `${nav.visible.length}/${nav.total}`);
  let st = await storage(page);
  check('A5 storage: only tp_refresh in sessionStorage, nothing in localStorage', st.local.length === 0 && st.session.join() === 'tp_refresh', JSON.stringify(st));

  // ---------- B. in-app navigation does not refetch ----------
  await page.click('.sidebar a.side-link[href="companies.html"]');
  await page.waitForURL('**/companies');
  await page.waitForTimeout(600);
  check('B1 navigating to another page keeps the chip and sends no extra auth/me/ call', meReqs(log).length === 1 && /Administrator/.test(await chipText(page)), `count=${meReqs(log).length}`);

  // ---------- C. reload: refresh token restores, then auth/me/ fills the chip ----------
  log.reqs.length = 0;
  await page.goto(`${BASE}/dashboard`);
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Administrator'), null, { timeout: 8000 });
  // only the auth calls matter here; the sidebar's Follow-ups badge adds its own notes-actions/action/count/ call
  const order = log.reqs.map((r) => new URL(r.url).pathname.replace('/api/v1/', '')).filter((path) => path.startsWith('auth/'));
  check('C1 after a reload the chip is filled from auth/me/ (restore, then me, in that order, one each)', order.join() === 'auth/refresh/,auth/me/', order.join());

  // ---------- D. simulated hostile name + unknown role ----------
  await page.route('**/api/v1/auth/me/', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'User fetched', data: { userId: 99, email: 'eve@example.com', name: '<img src=x onerror="window.__xss=1">Eve', role: 'AUDITOR', isActive: true } }) }));
  await page.goto(`${BASE}/dashboard`);
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Unknown role'), null, { timeout: 8000 });
  const hostile = await chipText(page);
  const inj = await page.evaluate(() => ({ xss: window.__xss, imgs: document.querySelectorAll('.top-actions img').length }));
  check('D1 hostile name is shown as plain text, no element injected, no script ran (simulated /me)', hostile.includes('<img') && inj.imgs === 0 && inj.xss === undefined, JSON.stringify(inj));
  check('D2 unrecognised role is labelled "Unknown role" (simulated /me)', /Unknown role/.test(hostile));
  nav = await navState(page);
  check('D3 unknown role gets least access: only Overview + Sign out, empty groups hidden', nav.visible.sort().join() === 'dashboard,login' && nav.titles.join() === 'WORKSPACE', JSON.stringify(nav));
  await page.unroute('**/api/v1/auth/me/');

  // ---------- E. simulated 500 on auth/me/ ----------
  await stubMe(page, 500, { status: false, message: 'Server Error', error: ['no such table: users'] });
  await page.goto(`${BASE}/dashboard`);
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Profile unavailable'), null, { timeout: 8000 });
  const t500 = await chipText(page);
  check('E1 /me 500 (simulated): chip says "Profile unavailable", raw server text not shown, page still renders', !/no such table/.test(await page.content()) && (await page.locator('.page').count()) > 0, t500.replace(/\n/g, ' | '));
  nav = await navState(page);
  check('E2 with no user the menu falls back to least access', nav.visible.sort().join() === 'dashboard,login', JSON.stringify(nav.visible));
  await page.unroute('**/api/v1/auth/me/');
  await ctx.close();

  // ---------- F. SALES, real backend ----------
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  const log2 = track(p2);
  await login(p2, TP_SALES_EMAIL, TP_SALES_PASSWORD);
  await p2.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Sales'));
  await p2.waitForTimeout(500);
  const r2 = log2.resps.find((r) => r.url.endsWith('/auth/me/'));
  const chip2 = await chipText(p2);
  check('F1 SALES: chip shows the SALES user from auth/me/', r2.status === 200 && r2.body.data.role === 'SALES' && chip2.includes(r2.body.data.name), chip2.replace(/\n/g, ' | '));
  nav = await navState(p2);
  check('F2 SALES currently sees the full menu (no per-role rules defined by the backend yet)', nav.visible.length === nav.total, `${nav.visible.length}/${nav.total}`);
  await ctx2.close();

  // ---------- G. real 401 body shape through the client ----------
  const ctx3 = await browser.newContext();
  const p3 = await ctx3.newPage();
  const log3 = track(p3);
  await p3.goto(`${BASE}/login`);
  await p3.waitForSelector('#loginForm');
  const g = await p3.evaluate(async () => {
    const { setTokens } = await import('/src/auth/session.js');
    const { fetchMe } = await import('/src/api/auth.js');
    setTokens({ accessToken: 'not.a.token', refreshToken: 'bogus' });
    try { await fetchMe(); return { ok: true }; } catch (e) { return { status: e.status, errors: e.errors, fieldErrors: e.fieldErrors, requestId: !!e.requestId }; }
  });
  await p3.waitForTimeout(500);
  const refreshes = log3.reqs.filter((r) => new URL(r.url).pathname === '/api/v1/auth/refresh/');
  check('G1 real 401 with a nested error object: ApiError keeps the clean text (no "[object Object]"), bearer was sent', g.status === 401 && g.errors.join() === 'Given token not valid for any token type' && !JSON.stringify(g).includes('[object') && Object.keys(g.fieldErrors).length === 0 && meReqs(log3).every((r) => r.headers['authorization'] === 'Bearer not.a.token'), JSON.stringify(g));
  check('G2 concurrent bad-token calls trigger ONE refresh (single flight), then the session is cleared', refreshes.length === 1 && (await storage(p3)).session.length === 0, `me=${meReqs(log3).length} refresh=${refreshes.length}`);
  await ctx3.close();

  const all = [...log.console, ...log2.console, ...log3.console];
  const leaks = all.filter((l) => l.includes(TP_ADMIN_PASSWORD) || l.includes(TP_SALES_PASSWORD) || /eyJ[A-Za-z0-9_-]{10,}/.test(l));
  check('H1 console never printed a password or token', leaks.length === 0, leaks.join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
