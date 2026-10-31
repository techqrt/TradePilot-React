const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = 'http://localhost:5173';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const apiCalls = [];
  const consoleLines = [];
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) apiCalls.push({ method: r.method(), path: new URL(r.url()).pathname, auth: !!r.headers()['authorization'], body: r.postData() }); });
  page.on('console', (m) => consoleLines.push(m.text()));
  const storage = () => page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }));
  const reset = () => { apiCalls.length = 0; };

  // A: anonymous visit to a protected route
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL('**/login');
  check('A  anonymous /dashboard redirects to /login', page.url().endsWith('/login'));
  check('A  no API call made while anonymous', apiCalls.length === 0, JSON.stringify(apiCalls));
  let s = await storage();
  check('A  no tp_auth / token keys in localStorage', !s.local.some((k) => /auth|token|refresh/i.test(k)), JSON.stringify(s));

  // B: login form no longer fakes a session
  await page.click('#loginForm button');
  await page.waitForSelector('.alert-warning');
  check('B  submit shows "not connected" notice, stays on /login', page.url().endsWith('/login'));
  check('B  submit made no API call and set no flag', apiCalls.length === 0 && !(await storage()).local.includes('tp_auth'));

  // C: stale refresh token in sessionStorage -> restore fails -> back to login, storage cleared
  reset();
  await page.evaluate(() => sessionStorage.setItem('tp_refresh', 'bogus-refresh'));
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL('**/login');
  const refreshCalls = apiCalls.filter((c) => c.path.endsWith('/auth/refresh/'));
  check('C  bogus refresh token: exactly one refresh call', refreshCalls.length === 1, JSON.stringify(refreshCalls.map((c) => ({ m: c.method, p: c.path, bearer: c.auth }))));
  check('C  refresh call carries no bearer header', refreshCalls[0] && refreshCalls[0].auth === false);
  check('C  ends on /login with sessionStorage cleared', page.url().endsWith('/login') && (await storage()).session.length === 0);

  // D: anonymous API call -> 401 normalised, no refresh attempt (no refresh token)
  reset();
  const d = await page.evaluate(async () => {
    const { api } = await import('/src/api/client.js');
    try { await api.get('auth/me/'); return { ok: true }; } catch (e) { return { name: e.name, status: e.status, message: e.message, errors: e.errors, hasRequestId: !!e.requestId }; }
  });
  check('D  anonymous call rejects with ApiError 401 + requestId', d.name === 'ApiError' && d.status === 401 && d.hasRequestId, JSON.stringify(d));
  check('D  no refresh call when there is no refresh token', apiCalls.length === 1 && apiCalls[0].path.endsWith('/auth/me/'), JSON.stringify(apiCalls.map((c) => c.path)));

  // E: fake session -> guard lets /dashboard through; Sign out clears and returns to login
  await page.evaluate(async () => {
    const { setTokens } = await import('/src/auth/session.js');
    setTokens({ accessToken: 'fake-access', refreshToken: 'fake-refresh' });
  });
  await page.goto(`${BASE}/dashboard`); // reload: access token (memory) is lost, refresh token restores -> will call refresh
  reset();
  await page.waitForTimeout(800);
  // in-page navigation instead, to keep the in-memory state
  await page.evaluate(async () => {
    const { setTokens } = await import('/src/auth/session.js');
    setTokens({ accessToken: 'fake-access', refreshToken: 'fake-refresh' });
  });
  await page.waitForSelector('.sidebar', { timeout: 5000 });
  check('E  authenticated state renders the app shell', true);
  s = await storage();
  check('E  refresh token only in sessionStorage, nothing in localStorage', s.session.includes('tp_refresh') && !s.local.some((k) => /auth|token|refresh/i.test(k)), JSON.stringify(s));
  await page.click('a.side-link[href="login.html"]');
  await page.waitForURL('**/login');
  s = await storage();
  check('E  Sign out lands on /login and clears sessionStorage', page.url().endsWith('/login') && s.session.length === 0);

  // F: expired access token path: 401 -> one refresh (bad) -> session cleared -> no loop
  reset();
  const f = await page.evaluate(async () => {
    const { setTokens } = await import('/src/auth/session.js');
    const { api } = await import('/src/api/client.js');
    setTokens({ accessToken: 'fake-access', refreshToken: 'fake-refresh' });
    try { await Promise.all([api.get('auth/me/'), api.get('auth/me/')]); return { ok: true }; } catch (e) { return { name: e.name, status: e.status }; }
  });
  const me = apiCalls.filter((c) => c.path.endsWith('/auth/me/'));
  const rf = apiCalls.filter((c) => c.path.endsWith('/auth/refresh/'));
  check('F  two concurrent 401s -> exactly ONE refresh (single flight)', rf.length === 1, `me=${me.length} refresh=${rf.length}`);
  check('F  first me calls carried bearer, refresh did not', me[0].auth === true && rf[0].auth === false);
  check('F  failed refresh rejects ApiError 401 and clears session, no retry loop', f.status === 401 && me.length <= 4, JSON.stringify({ f, me: me.length }));
  await page.waitForURL('**/login');
  check('F  user ends on /login', page.url().endsWith('/login') && (await storage()).session.length === 0);

  // G: console hygiene
  const leaks = consoleLines.filter((l) => /fake-access|fake-refresh|bogus-refresh|Bearer /i.test(l));
  check('G  console never printed tokens', leaks.length === 0, leaks.join(' | '));
  console.log('--- sample console lines:'); consoleLines.filter((l) => l.startsWith('[api]')).slice(0, 3).forEach((l) => console.log('   ', l));

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
