const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const { TP_ADMIN_EMAIL, TP_ADMIN_PASSWORD } = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };

function track(page) {
  const log = { reqs: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) log.reqs.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), method: r.method(), headers: r.headers(), body: r.postData(), search: new URL(r.url()).search }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const seq = (log) => log.reqs.map((r) => r.path);
const count = (log, path) => log.reqs.filter((r) => r.path === path).length;
const login = async (page) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', TP_ADMIN_EMAIL); await page.fill('#password', TP_ADMIN_PASSWORD);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Administrator'));
};
// 8-hex SHA-256 prefix: lets the script show that a token changed without ever printing it.
const fp = (page, key = 'tp_refresh') => page.evaluate(async (k) => {
  const v = sessionStorage.getItem(k); if (!v) return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return [...new Uint8Array(buf)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
}, key);
const accessFp = (page) => page.evaluate(async () => {
  const { getAccessToken } = await import('/src/auth/session.js');
  const v = getAccessToken(); if (!v) return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return [...new Uint8Array(buf)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
});
// Swap the in-memory access token for an invalid one, keeping the real refresh token: to the
// server this is indistinguishable from an expired access token.
const expireAccess = (page) => page.evaluate(async () => {
  const { setTokens } = await import('/src/auth/session.js');
  setTokens({ accessToken: 'expired.invalid.token', refreshToken: sessionStorage.getItem('tp_refresh') });
});
const callMe = (page, n = 1) => page.evaluate(async (times) => {
  const { fetchMe } = await import('/src/api/auth.js');
  const out = await Promise.allSettled(Array.from({ length: times }, () => fetchMe()));
  return out.map((o) => (o.status === 'fulfilled' ? { ok: true, role: o.value.role } : { ok: false, status: o.reason.status, message: o.reason.message }));
}, n);

(async () => {
  await new Promise((res) => setTimeout(res, Number(process.env.START_DELAY_MS || 0)));
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const log = track(page);

  await login(page);
  const f0 = await fp(page);
  const a0 = await accessFp(page);

  // 1. expired access token -> one refresh -> original call retried and succeeds
  await page.waitForTimeout(500); log.reqs.length = 0;
  await expireAccess(page);
  const r1 = await callMe(page);
  check('1  expired access token: call still succeeds (refresh, then retry)', r1[0].ok && r1[0].role === 'ADMIN', JSON.stringify(r1));
  check('1  request order is me(401) -> refresh -> me(200), nothing else', seq(log).join() === 'auth/me/,auth/refresh/,auth/me/', seq(log).join());
  const rf = log.reqs.find((r) => r.path === 'auth/refresh/');
  check('1  refresh request: POST, body keys exactly {refresh}, no Authorization header, no query', rf.method === 'POST' && Object.keys(JSON.parse(rf.body)).join() === 'refresh' && !rf.headers['authorization'] && rf.search === '');
  const retried = log.reqs.filter((r) => r.path === 'auth/me/');
  check('1  first me carried the expired token, the retry carried a different bearer', retried[0].headers['authorization'] === 'Bearer expired.invalid.token' && retried[1].headers['authorization']?.startsWith('Bearer ') && retried[1].headers['authorization'] !== retried[0].headers['authorization']);
  const f1 = await fp(page); const a1 = await accessFp(page);
  check('1  rotation visible in the app: refresh token replaced in sessionStorage, access token replaced in memory', f1 && f1 !== f0 && a1 && a1 !== a0, `refresh ${f0}->${f1}, access ${a0}->${a1}`);

  // 2. several parallel calls with an expired token -> exactly one refresh
  log.reqs.length = 0;
  await expireAccess(page);
  const r2 = await callMe(page, 4);
  check('2  4 parallel calls with an expired token all succeed', r2.every((x) => x.ok), JSON.stringify(r2.map((x) => x.ok)));
  check('2  exactly ONE refresh for the 4 calls (single flight); 4 first tries + 4 retries', count(log, 'auth/refresh/') === 1 && count(log, 'auth/me/') === 8, `refresh=${count(log, 'auth/refresh/')} me=${count(log, 'auth/me/')}`);

  // 3. a call still in flight with the OLD token while another call refreshes must not trigger a 2nd refresh
  log.reqs.length = 0;
  await expireAccess(page);
  let first = true;
  await page.route('**/api/v1/auth/me/', async (route) => {
    if (first) { first = false; await new Promise((res) => setTimeout(res, 900)); }
    route.continue();
  });
  const r3 = await page.evaluate(async () => {
    const { fetchMe } = await import('/src/api/auth.js');
    const a = fetchMe();                                  // held ~900 ms in the network layer, sent with the old token
    await new Promise((res) => setTimeout(res, 150));
    const b = fetchMe();                                  // fails fast, refreshes, retries
    const out = await Promise.allSettled([a, b]);
    return out.map((o) => o.status === 'fulfilled');
  });
  await page.unroute('**/api/v1/auth/me/');
  check('3  late 401 from a call sent with the old token: both calls succeed', r3.every(Boolean), JSON.stringify(r3));
  check('3  and only ONE refresh happened (the late call reused the fresh token)', count(log, 'auth/refresh/') === 1, `refresh=${count(log, 'auth/refresh/')}`);

  // 4. server unreachable / failing during refresh must NOT log the user out
  const keep = await fp(page);
  await expireAccess(page);
  await page.route('**/api/v1/auth/refresh/', (r) => r.abort());
  const r4 = await callMe(page);
  const st4 = await page.evaluate(() => ({ refresh: !!sessionStorage.getItem('tp_refresh'), path: location.pathname }));
  check('4  refresh unreachable: call fails with the friendly network error, status 0', !r4[0].ok && r4[0].status === 0, JSON.stringify(r4));
  check('4  ...and the session is kept (refresh token still stored, still on the app page)', st4.refresh && st4.path === '/dashboard', JSON.stringify(st4));
  await page.unroute('**/api/v1/auth/refresh/');
  await page.route('**/api/v1/auth/refresh/', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["db exploded"]}' }));
  const r4b = await callMe(page);
  const st4b = await page.evaluate(() => ({ refresh: !!sessionStorage.getItem('tp_refresh'), path: location.pathname, leaked: document.body.innerText.includes('db exploded') }));
  check('4  refresh returns 500 (simulated): generic error, session kept, raw text not shown', !r4b[0].ok && r4b[0].status === 500 && st4b.refresh && st4b.path === '/dashboard' && !st4b.leaked, JSON.stringify({ r4b, st4b }));
  await page.unroute('**/api/v1/auth/refresh/');
  check('4  the refresh token was untouched by the failed attempts', (await fp(page)) === keep);
  const r4c = await callMe(page);
  check('4  once the server is back the very next call recovers (refresh works, retry works)', r4c[0].ok, JSON.stringify(r4c));

  // 5. reload with a refresh token -> exactly one refresh, then me
  log.reqs.length = 0;
  await page.goto(`${BASE}/dashboard`);
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Administrator'), null, { timeout: 8000 });
  // only the auth calls matter here; the sidebar's Follow-ups badge adds its own count call
  const authSeq = seq(log).filter((path) => path.startsWith('auth/'));
  check('5  reload restores the session with exactly ONE refresh, then auth/me/', authSeq.join() === 'auth/refresh/,auth/me/', authSeq.join());

  // 6. restore while the server is unreachable: go to sign-in, but KEEP the refresh token so a reload retries
  await page.route('**/api/v1/auth/refresh/', (r) => r.abort());
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL('**/login', { timeout: 8000 });
  const kept = await page.evaluate(() => !!sessionStorage.getItem('tp_refresh'));
  check('6  restore with server unreachable: lands on /login, refresh token kept', kept);
  await page.unroute('**/api/v1/auth/refresh/');
  await page.goto(`${BASE}/dashboard`);
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.includes('Administrator'), null, { timeout: 8000 });
  check('6  reloading once the server is back restores the session', true);

  // 7. a stale refresh token (already rotated) is rejected: user is sent to login, storage emptied
  const stale = await page.evaluate(() => sessionStorage.getItem('tp_refresh'));
  await expireAccess(page);
  await callMe(page); // rotates: `stale` is now dead
  await page.evaluate(async (old) => {
    const { setTokens } = await import('/src/auth/session.js');
    setTokens({ accessToken: 'expired.invalid.token', refreshToken: old });
  }, stale);
  log.reqs.length = 0;
  const r7 = await callMe(page);
  await page.waitForURL('**/login', { timeout: 8000 });
  const st7 = await page.evaluate(() => ({ session: Object.keys(sessionStorage), local: Object.keys(localStorage) }));
  check('7  rotated-away refresh token: call rejects 401, ONE refresh attempt, no retry loop', !r7[0].ok && r7[0].status === 401 && count(log, 'auth/refresh/') === 1 && count(log, 'auth/me/') <= 2, `${JSON.stringify(r7)} ${seq(log).join()}`);
  check('7  user is sent to /login and sessionStorage is emptied; localStorage never had tokens', st7.session.length === 0 && st7.local.length === 0, JSON.stringify(st7));

  const leaks = log.console.filter((l) => /eyJ[A-Za-z0-9_-]{10,}|expired\.invalid\.token/.test(l) || (TP_ADMIN_PASSWORD && l.includes(TP_ADMIN_PASSWORD)));
  check('8  console never printed a token or password', leaks.length === 0, leaks.join(' | '));
  await ctx.close();
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
