const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const { TP_ADMIN_EMAIL, TP_ADMIN_PASSWORD } = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

function track(page) {
  const log = { reqs: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) log.reqs.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), method: r.method(), headers: r.headers(), body: r.postData(), search: new URL(r.url()).search }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const seq = (log) => log.reqs.map((r) => r.path).join();
const login = async (page) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', TP_ADMIN_EMAIL); await page.fill('#password', TP_ADMIN_PASSWORD);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Administrator'));
  await page.waitForTimeout(300);
};
const storage = (page) => page.evaluate(() => ({ session: Object.keys(sessionStorage), local: Object.keys(localStorage) }));
const stored = (page) => page.evaluate(() => sessionStorage.getItem('tp_refresh'));
// Asks the server directly whether a refresh token is still alive. The token is never printed.
const refreshStatus = async (token) => (await fetch(`${API}/auth/refresh/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: token }) })).status;
const expireAccess = (page) => page.evaluate(async () => {
  const { setTokens } = await import('/src/auth/session.js');
  setTokens({ accessToken: 'expired.invalid.token', refreshToken: sessionStorage.getItem('tp_refresh') });
});
const SIGN_OUT = '.sidebar a.side-link[href="login.html"]';

(async () => {
  await sleep(Number(process.env.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];

  // ---------- 1. normal sign out ----------
  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await login(page);
  await page.click('.sidebar a.side-link[href="followups.html"]');
  await page.waitForURL('**/followups');
  await page.waitForSelector('#followupsTable, #followupsEmpty'); await page.waitForTimeout(900); // the page's own list and badge calls must be finished first
  const r1 = await stored(page);
  log.reqs.length = 0;
  await page.click(SIGN_OUT, { clickCount: 2 }); // double click: must still be one logout call
  await page.waitForURL('**/login');
  await page.waitForTimeout(400);
  const lo = log.reqs.filter((r) => r.path === 'auth/logout/');
  check('1  Sign out sends exactly ONE POST auth/logout/ (even on a double click) and nothing else', seq(log) === 'auth/logout/' && lo.length === 1, seq(log));
  check('1  request: bearer present, body keys exactly {refresh} and it is the stored token, no query', lo[0].method === 'POST' && lo[0].headers['authorization']?.startsWith('Bearer ') && Object.keys(JSON.parse(lo[0].body)).join() === 'refresh' && JSON.parse(lo[0].body).refresh === r1 && lo[0].search === '');
  let st = await storage(page);
  check('1  lands on /login, sessionStorage and localStorage empty', page.url().endsWith('/login') && st.session.length === 0 && st.local.length === 0, JSON.stringify(st));
  check('1  the server really revoked it: refreshing with that token now gives 401', (await refreshStatus(r1)) === 401);
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL('**/login');
  check('1  protected pages are closed again (guard sends /dashboard to /login)', page.url().endsWith('/login'));
  consoleAll.push(...log.console); await ctx.close();

  // ---------- 2. sign out with an EXPIRED access token ----------
  await sleep(14000); // login throttle spacing
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await login(page);
  const r2 = await stored(page);
  await expireAccess(page);
  log.reqs.length = 0;
  await page.click(SIGN_OUT);
  await page.waitForURL('**/login');
  await page.waitForTimeout(500);
  const lo2 = log.reqs.filter((r) => r.path === 'auth/logout/');
  check('2  expired access token: logout(401) -> refresh -> logout(200), in that order', seq(log) === 'auth/logout/,auth/refresh/,auth/logout/', seq(log));
  const sent1 = JSON.parse(lo2[0].body).refresh; const sent2 = JSON.parse(lo2[1].body).refresh;
  check('2  the second logout revokes the NEW refresh token (not the one the refresh just retired)', sent1 === r2 && sent2 !== r2 && lo2[1].headers['authorization'] !== lo2[0].headers['authorization']);
  check('2  both the original and the rotated refresh tokens are dead on the server', (await refreshStatus(r2)) === 401 && (await refreshStatus(sent2)) === 401);
  st = await storage(page);
  check('2  signed out locally: storage empty, on /login', page.url().endsWith('/login') && st.session.length === 0 && st.local.length === 0);
  consoleAll.push(...log.console); await ctx.close();

  // ---------- 3. logout call fails + a refresh still in flight must not bring the session back ----------
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await login(page);
  await page.route('**/api/v1/auth/logout/', (route) => route.abort());
  await page.route('**/api/v1/auth/refresh/', async (route) => {
    const response = await route.fetch(); // the server processes it now ...
    await sleep(1500);                    // ... but the browser only receives the answer later
    route.fulfill({ response });
  });
  await page.evaluate(async () => {
    const { refreshAccessToken } = await import('/src/api/client.js');
    window.__inflight = refreshAccessToken().then(() => 'applied', (e) => `dropped:${e.status}`);
  });
  await page.waitForTimeout(250);
  const t3 = Date.now();
  await page.click(SIGN_OUT);
  await page.waitForURL('**/login', { timeout: 6000 });
  check('3  logout call fails (aborted): user is still signed out locally, quickly', Date.now() - t3 < 3000, `${Date.now() - t3} ms`);
  await page.waitForTimeout(2200); // let the held refresh response arrive
  const outcome = await page.evaluate(() => window.__inflight);
  st = await storage(page);
  check('3  a refresh that finishes after sign-out is dropped: no tokens stored, still on /login', outcome.startsWith('dropped') && st.session.length === 0 && page.url().endsWith('/login'), `${outcome} ${JSON.stringify(st)}`);
  check('3  the failure was logged as a warning without token text', log.console.some((l) => l.includes('[session] Sign out')) && !log.console.some((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l)));
  await page.unroute('**/api/v1/auth/logout/'); await page.unroute('**/api/v1/auth/refresh/');
  consoleAll.push(...log.console); await ctx.close();

  // ---------- 4. logout call hangs ----------
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await login(page);
  await page.route('**/api/v1/auth/logout/', async (route) => { await sleep(9000); route.abort().catch(() => {}); });
  const t4 = Date.now();
  await page.click(SIGN_OUT);
  await page.waitForURL('**/login', { timeout: 12000 });
  const took = Date.now() - t4;
  st = await storage(page);
  check('4  logout hangs: the user is signed out after the ~4 s deadline, not left waiting', took >= 3500 && took < 7000 && st.session.length === 0, `${took} ms`);
  await page.unroute('**/api/v1/auth/logout/');
  consoleAll.push(...log.console); await ctx.close();

  // ---------- 6. same tab: sign out from a deep page, log in again, must NOT be sent back to that page ----------
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await login(page);
  await page.click('.sidebar a.side-link[href="companies.html"]');
  await page.waitForURL('**/companies');
  await page.click(SIGN_OUT);
  await page.waitForURL('**/login');
  await page.waitForTimeout(400);
  await sleep(14000);
  await page.fill('#email', TP_ADMIN_EMAIL); await page.fill('#password', TP_ADMIN_PASSWORD);
  await page.click('#loginForm button');
  await page.waitForTimeout(2500);
  check('6  sign out from /companies, then log in again in the same tab: lands on /dashboard, not /companies', new URL(page.url()).pathname === '/dashboard', new URL(page.url()).pathname);
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}|expired\.invalid\.token/.test(l) || (TP_ADMIN_PASSWORD && l.includes(TP_ADMIN_PASSWORD)));
  check('5  console never printed a token or password', leaks.length === 0, leaks.join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
