const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const { TP_ADMIN_EMAIL, TP_ADMIN_PASSWORD, TP_SALES_EMAIL, TP_SALES_PASSWORD } = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const red = (s) => String(s).slice(0, 8) + '…[redacted]';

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
const storage = (page) => page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }));
const logins = (log) => log.reqs.filter((r) => r.url.endsWith('/auth/login/'));
const alertText = (page) => page.locator('#loginForm .alert').innerText().catch(() => '');

(async () => {
  await new Promise((res) => setTimeout(res, Number(process.env.START_DELAY_MS || 0))); // let the login throttle window clear
  const browser = await chromium.launch();

  // ---------- ADMIN flow ----------
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const log = track(page);

  await page.goto(`${BASE}/followups`);
  await page.waitForURL('**/login');
  await page.waitForSelector('#loginForm');
  const html = await page.content();
  check('1  protected route sends anonymous user to /login', page.url().endsWith('/login'));
  check('1  no prefilled email/password, no "Demo:" hint, no admin123 in page', (await page.inputValue('#email')) === '' && (await page.inputValue('#password')) === '' && !/Demo:|admin123/.test(html));

  await page.click('#loginForm button');
  await page.waitForSelector('#loginForm .invalid-feedback');
  const emptyMsgs = await page.locator('#loginForm .invalid-feedback').allInnerTexts();
  check('2  empty submit shows field messages, sends nothing', emptyMsgs.length === 2 && logins(log).length === 0, JSON.stringify(emptyMsgs));

  await page.fill('#email', 'abc'); await page.fill('#password', 'x'); await page.click('#loginForm button');
  await page.waitForFunction(() => document.querySelector('#loginForm .invalid-feedback')?.textContent.includes('valid email'));
  check('3  malformed email blocked client-side with server-style message', logins(log).length === 0);

  // wrong password: real server 401
  await page.fill('#email', TP_ADMIN_EMAIL); await page.fill('#password', 'definitely-wrong');
  await page.click('#loginForm button');
  await page.waitForSelector('#loginForm .alert-danger');
  const wrong = await alertText(page);
  check('4  wrong password: one POST, 401, fixed message, stays on /login', logins(log).length === 1 && log.resps.find((r) => r.url.endsWith('/auth/login/'))?.status === 401 && /Invalid email or password\./.test(wrong) && page.url().endsWith('/login'), wrong.replace(/\n/g, ' | '));
  check('4  401 screen does not echo server wording or hint at the cause', !/Authentication Error|unknown|inactive|not found/i.test(wrong));

  // network failure (route aborted)
  await page.route('**/api/v1/auth/login/', (r) => r.abort());
  await page.click('#loginForm button');
  await page.waitForFunction(() => document.querySelector('#loginForm .alert-danger')?.textContent.includes('Cannot reach the server'));
  check('5  backend unreachable: friendly message (simulated by aborting the request)', true, await alertText(page));
  await page.unroute('**/api/v1/auth/login/');

  // 429 and 500 simulated: real 429 was observed with curl; this checks only how the UI renders them
  await page.route('**/api/v1/auth/login/', (r) => r.fulfill({ status: 429, contentType: 'application/json', headers: { 'Retry-After': '30', 'X-Request-ID': 'sim429' }, body: '{"status":false,"message":"Too many requests, please try again later","error":["Request was throttled. Expected available in 30 seconds."]}' }));
  await page.click('#loginForm button');
  await page.waitForFunction(() => document.querySelector('#loginForm .alert-danger')?.textContent.includes('Try again in a moment'));
  check('6  429 (simulated response): "try again in a moment", no crash', true, await alertText(page));
  await page.unroute('**/api/v1/auth/login/');
  await page.route('**/api/v1/auth/login/', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Traceback SECRET-INTERNAL","error":["db password leaked"]}' }));
  await page.click('#loginForm button');
  await page.waitForFunction(() => document.querySelector('#loginForm .alert-danger')?.textContent.includes('Something went wrong'));
  const t500 = await alertText(page);
  check('7  500 (simulated): generic text only, raw server text never shown', !/SECRET|leaked|Traceback/.test(t500), t500.replace(/\n/g, ' | '));
  await page.unroute('**/api/v1/auth/login/');

  // 400 field parsing against the real server (client validation cannot produce this one)
  const four = await page.evaluate(async () => {
    const { login } = await import('/src/api/auth.js');
    try { await login({ email: 'a@b.co', password: '' }); return { ok: true }; } catch (e) { return { status: e.status, errors: e.errors, fieldErrors: e.fieldErrors, message: e.message }; }
  });
  check('8  real 400: field map parsed into fieldErrors (not "[object Object]")', four.status === 400 && four.fieldErrors?.password?.[0] === 'This field may not be blank.' && !JSON.stringify(four).includes('[object'), JSON.stringify(four));

  // happy path with slowed response -> loading state + double-submit guard
  await page.route('**/api/v1/auth/login/', async (r) => { await new Promise((res) => setTimeout(res, 900)); r.continue(); });
  const before = logins(log).length;
  await page.fill('#email', TP_ADMIN_EMAIL); await page.fill('#password', TP_ADMIN_PASSWORD);
  await page.click('#loginForm button');
  await page.click('#loginForm button', { force: true, timeout: 500 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector('#loginForm button')?.disabled === true);
  const btn = await page.locator('#loginForm button').innerText().catch(() => '');
  check('9  loading state: button disabled and shows "Signing in…" while pending', /Signing in/.test(btn), btn);
  await page.waitForURL('**/followups', { timeout: 8000 });
  await page.unroute('**/api/v1/auth/login/');
  await page.waitForTimeout(500); // let the response listener finish reading the body
  const newLogins = logins(log).slice(before);
  check('9  double click sent exactly ONE login request', newLogins.length === 1, `count=${newLogins.length}`);
  const rq = newLogins[0];
  const bodyKeys = Object.keys(JSON.parse(rq.body)).sort().join(',');
  check('10 request: POST /api/v1/auth/login/, JSON body keys exactly email,password, no Authorization, no token in URL', rq.method === 'POST' && new URL(rq.url).pathname === '/api/v1/auth/login/' && new URL(rq.url).search === '' && bodyKeys === 'email,password' && !rq.headers['authorization'], `${rq.method} ${new URL(rq.url).pathname} keys=${bodyKeys}`);
  const ok = log.resps.filter((r) => r.url.endsWith('/auth/login/') && r.status === 200).pop();
  check('10 response 200 envelope with camelCase tokenType/accessToken/refreshToken/expiresIn/user.role', ok && ok.body.status === true && ['tokenType', 'accessToken', 'refreshToken', 'expiresIn'].every((k) => k in ok.body.data) && ok.body.data.user.role === 'ADMIN', ok && `${red(ok.body.data.accessToken)} role=${ok.body.data.user.role} expiresIn=${ok.body.data.expiresIn}`);
  check('11 after login user lands back on the page they asked for (/followups)', page.url().endsWith('/followups'));
  let st = await storage(page);
  check('12 storage: refresh token only in sessionStorage; localStorage holds no auth/token keys', st.session.includes('tp_refresh') && !st.local.some((k) => /auth|token|refresh|jwt/i.test(k)), JSON.stringify(st));
  const dump = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, h: location.href }));
  check('12 no token or password text in localStorage or URL', !dump.includes(ok.body.data.accessToken.slice(0, 20)) && !dump.includes(TP_ADMIN_PASSWORD));

  await page.goto(`${BASE}/login`); // typed navigation = full reload, access token in memory is gone
  await page.waitForURL('**/dashboard', { timeout: 8000 }).catch(() => {});
  check('12 reload on /login with a live refresh token continues the session to /dashboard (auth/refresh/ itself is NOT signed off here)', page.url().endsWith('/dashboard'), new URL(page.url()).pathname);

  // sign out
  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('.sidebar', { timeout: 6000 }).catch(() => {});
  if (await page.locator('a.side-link[href="login.html"]').count()) {
    await page.click('a.side-link[href="login.html"]');
    await page.waitForURL('**/login');
    st = await storage(page);
    check('13 sign out returns to /login and empties sessionStorage', st.session.length === 0);
  } else {
    check('13 sign out reachable after reload', false, 'shell not shown after reload at ' + page.url());
  }

  const leaks = log.console.filter((l) => l.includes(TP_ADMIN_PASSWORD) || /eyJ[A-Za-z0-9_-]{10,}/.test(l) || /definitely-wrong/.test(l));
  check('14 console never printed password or token', leaks.length === 0, leaks.join(' | '));
  console.log('--- console [api] lines:'); log.console.filter((l) => l.startsWith('[api]')).slice(0, 5).forEach((l) => console.log('   ', l));
  await ctx.close();

  // ---------- SALES flow (second role) ----------
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  const log2 = track(p2);
  await p2.goto(`${BASE}/login`);
  await p2.waitForSelector('#loginForm');
  await p2.fill('#email', TP_SALES_EMAIL); await p2.fill('#password', TP_SALES_PASSWORD);
  await p2.click('#loginForm button');
  await p2.waitForURL('**/dashboard', { timeout: 8000 });
  await p2.waitForTimeout(500); // let the response listener finish reading the body
  const s2 = log2.resps.find((r) => r.url.endsWith('/auth/login/'));
  check('15 SALES login works, lands on /dashboard (no "from")', p2.url().endsWith('/dashboard') && s2.status === 200 && s2.body.data.user.role === 'SALES', `role=${s2.body.data.user.role}`);
  await ctx2.close();

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
