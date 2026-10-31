// UI smoke test for /register (POST auth/register/, public).
// BUDGET: the server allows 5 registrations an hour per address. This script sends exactly ONE real
// registration, for an email that is already registered (the leftover test user), so nothing is created
// and "an existing account is never changed". Every other failure is client-side or a stubbed response.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const E = process.env;
const EXISTING = 'jordan.rivera@example.com';
const STRONG = 'Tr4de-Pilot-Zq81!';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };

function track(page) {
  const log = { reqs: [], resps: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) log.reqs.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), method: r.method(), headers: r.headers(), body: r.postData(), search: new URL(r.url()).search }); });
  page.on('response', async (r) => { if (r.url().includes('/api/v1/')) { let body = null; try { body = await r.json(); } catch { /* none */ } log.resps.push({ path: new URL(r.url()).pathname.replace('/api/v1/', ''), status: r.status(), body }); } });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const regs = (log) => log.reqs.filter((r) => r.path === 'auth/register/');
const fill = async (page, { name = 'Duplicate Attempt', email = EXISTING, password = STRONG, confirm } = {}) => {
  await page.fill('#regName', name); await page.fill('#regEmail', email);
  await page.fill('#regPassword', password); await page.fill('#regConfirm', confirm ?? password);
};
const formText = (page) => page.locator('#registerForm').innerText();
const submit = (page) => page.click('#registerForm button[type=submit]');
const stub = (page, status, body, headers = {}) => page.route('**/api/v1/auth/register/', (r) => r.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) }));

(async () => {
  const browser = await chromium.launch();
  let ctx = await browser.newContext(); let page = await ctx.newPage(); const log = track(page);

  // ---------- reach the screen from the login card ----------
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.click('text=Request access');
  await page.waitForURL('**/register');
  await page.waitForSelector('#registerForm');
  check('1  the login card links to /register ("Request access") without a full reload', page.url().endsWith('/register'));
  check('1  /register is public and makes no API call on load', log.reqs.length === 0, JSON.stringify(log.reqs.map((r) => r.path)));
  const fields = await page.evaluate(() => ({ inputs: document.querySelectorAll('#registerForm input').length, selects: document.querySelectorAll('#registerForm select').length, pw: ['regPassword', 'regConfirm'].map((id) => { const i = document.getElementById(id); return `${i.type}/${i.autocomplete}`; }) }));
  check('1  fields: Name, Email, Password, Repeat password; NO role field; passwords are type=password with new-password', fields.inputs === 4 && fields.selects === 0 && fields.pw.join() === 'password/new-password,password/new-password', JSON.stringify(fields));

  // ---------- client-side validation sends nothing ----------
  await submit(page);
  await page.waitForSelector('#registerForm .invalid-feedback');
  check('2  empty submit: messages shown, no request', regs(log).length === 0);
  await fill(page, { email: 'not-an-email' }); await submit(page);
  await page.waitForFunction(() => /valid email/i.test(document.getElementById('registerForm').innerText));
  check('2  invalid email: message shown, no request', regs(log).length === 0);
  await fill(page, { password: 'Ab1!' }); await submit(page);
  await page.waitForFunction(() => /at least 8/i.test(document.getElementById('registerForm').innerText));
  check('2  password under 8 characters: message shown, no request', regs(log).length === 0);
  await fill(page, { confirm: `${STRONG}x` }); await submit(page);
  await page.waitForFunction(() => /do not match/i.test(document.getElementById('registerForm').innerText));
  check('2  confirmation mismatch: message shown, no request', regs(log).length === 0);
  await fill(page, { name: 'N'.repeat(256) }); await submit(page);
  await page.waitForFunction(() => /255/.test(document.getElementById('registerForm').innerText));
  check('2  name over 255 characters: message shown, no request', regs(log).length === 0);

  // ---------- stubbed server answers (nothing reaches the server) ----------
  await fill(page);
  await stub(page, 429, { status: false, message: 'Too many requests, please try again later', error: ['Request was throttled. Expected available in 3000 seconds.'] }, { 'Retry-After': '3000' });
  await submit(page);
  await page.waitForFunction(() => /try again later/i.test(document.getElementById('registerForm').innerText));
  const t429 = await formText(page);
  check('3  429 (simulated): says "try again LATER" (the limit is hourly), not "in a moment"; typed values kept', !/in a moment/i.test(t429) && (await page.inputValue('#regEmail')) === EXISTING, t429.replace(/\s+/g, ' ').slice(-110));
  await page.unroute('**/api/v1/auth/register/');
  await stub(page, 400, { status: false, message: 'Validation Error', error: [{ email: ['Enter a valid email address.'], password: ['This password is too common.'] }] });
  await submit(page);
  await page.waitForFunction(() => /This password is too common/.test(document.getElementById('registerForm').innerText));
  const f = await page.evaluate(() => ({ email: document.getElementById('regEmail').closest('div').innerText, password: document.getElementById('regPassword').closest('div').innerText }));
  check('3  400 field errors (simulated): each shows under its own field', /valid email/i.test(f.email) && /too common/.test(f.password) && !/valid email/i.test(f.password), JSON.stringify(f).slice(0, 150));
  await page.unroute('**/api/v1/auth/register/');
  await page.route('**/api/v1/auth/register/', (r) => r.abort());
  await submit(page);
  await page.waitForFunction(() => /cannot reach the server/i.test(document.getElementById('registerForm').innerText));
  check('3  unreachable server (simulated): friendly message', true);
  await page.unroute('**/api/v1/auth/register/');
  await stub(page, 500, { status: false, message: 'Server Error', error: ['no such table: users'] });
  await submit(page);
  await page.waitForFunction(() => /Something went wrong/i.test(document.getElementById('registerForm').innerText));
  check('3  500 (simulated): generic text, raw server text never shown', !/no such table/.test(await page.content()));
  await page.unroute('**/api/v1/auth/register/');

  // ---------- the ONE real request: an already-registered email ----------
  const before = regs(log).length; log.resps.length = 0;
  await page.dblclick('#registerForm button[type=submit]');
  await page.waitForSelector('#registerDone', { timeout: 10000 });
  await page.waitForTimeout(300);
  const real = regs(log).slice(before); const resp = log.resps.find((r) => r.path === 'auth/register/');
  check('4  REAL request (double click): exactly ONE POST, answered 202', real.length === 1 && resp.status === 202, `count=${real.length} HTTP ${resp?.status}`);
  const rq = real[0];
  check('4  request: POST /api/v1/auth/register/, NO Authorization header, no query, body keys exactly email,name,password (no role)', rq.method === 'POST' && !rq.headers['authorization'] && rq.search === '' && Object.keys(JSON.parse(rq.body)).sort().join() === 'email,name,password');
  const done = await page.locator('#registerDone').innerText();
  check('4  success text is neutral: "request received", "cannot sign in until ... activated"; never says an account was created', /Request received/.test(done) && /cannot sign in until/i.test(done) && !/created|you can (now )?sign in|welcome/i.test(done), done.replace(/\s+/g, ' '));
  check('4  the form is gone (no second submit) and the password is nowhere on the page', (await page.locator('#registerForm').count()) === 0 && !(await page.content()).includes(STRONG));
  await page.click('#registerDone >> text=Back to sign in');
  await page.waitForURL('**/login');
  check('4  "Back to sign in" returns to /login', page.url().endsWith('/login'));

  // ---------- a signed-in user does not need this screen ----------
  await page.fill('#email', E.TP_ADMIN_EMAIL); await page.fill('#password', E.TP_ADMIN_PASSWORD);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.goto(`${BASE}/register`);
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  check('5  signed-in user opening /register is sent to /dashboard', page.url().endsWith('/dashboard'));

  const leaks = log.console.filter((l) => l.includes(STRONG) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)) || /eyJ[A-Za-z0-9_-]{10,}/.test(l));
  check('6  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await ctx.close(); await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
