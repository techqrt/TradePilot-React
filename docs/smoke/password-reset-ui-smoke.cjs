// UI smoke test for "Forgot your password?" (POST auth/password/forgot/) and the reset page (POST auth/password/reset/). Sample database ONLY
// (port 8001). The sample server must be started with PASSWORD_RESET_URL=http://localhost:5175/reset-password so that mail is written to
// ../tradepilot/sent_emails/ (DEBUG, no mail server: nothing is sent). It creates two throwaway accounts and leaves them (accounts cannot be deleted).
// The server limits forgot to 5 and reset to 10 an hour per address: restart the sample server before each run.
// Run: . envS.sh; TP_ADMIN_EMAIL=... TP_ADMIN_PASSWORD=... node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/password-reset-ui-smoke.cjs
const { createRequire } = require('module');
const fs = require('fs');
const path = require('path');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const MAIL = process.env.MAIL_DIR || path.resolve(process.cwd(), '../tradepilot/sent_emails');
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (token, p, body) => {
  const response = await fetch(`${API}/${p}`, { method: 'POST', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, json: await response.json().catch(() => ({})) };
};
const adminToken = async () => {
  for (let i = 0; i < 10; i += 1) {
    const r = await post(null, 'auth/login/', { email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD });
    if (r.status === 200) return r.json.data.accessToken;
    await pause(7000);
  }
  throw new Error('could not sign in');
};
const files = () => (fs.existsSync(MAIL) ? fs.readdirSync(MAIL).map((f) => path.join(MAIL, f)) : []);
const newMail = async (before, wanted) => {
  for (let i = 0; i < 20; i += 1) {
    const fresh = files().filter((f) => !before.has(f)).map((f) => fs.readFileSync(f, 'utf8')).filter((t) => !wanted || t.includes(wanted));
    if (fresh.length) return fresh[fresh.length - 1];
    await pause(300);
  }
  return null;
};
const linkOf = (mail) => { const m = /(https?:\/\/[^\s"<]+reset-password)\?uid=([^&\s]+)&(?:amp;)?token=([^\s&"<]+)/.exec(mail || ''); return m ? { url: `${BASE}/reset-password?uid=${m[2]}&token=${m[3]}`, uid: m[2], token: m[3], host: m[1] } : null; };
const wait = (page, sel) => page.waitForSelector(sel, { timeout: 15000 });

(async () => {
  const admin = await adminToken();
  const stamp = Date.now();
  const mk = async (tag) => {
    const email = `pru${tag}${stamp}@example.com`;
    const r = await post(admin, 'auth/user/create/', { email, name: `Reset ${tag}`, role: 'SALES', password: 'Zq7-first-pass-91' });
    if (r.status !== 201) throw new Error('create ' + r.status);
    return email;
  };
  const one = await mk('a'); const two = await mk('b');
  const OLD = 'Zq7-first-pass-91'; const NEW = 'Nw4-second-pass-62';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const calls = []; const logs = [];
  page.on('request', (r) => { if (r.url().includes('/api/v1/') && r.method() !== 'GET') calls.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  page.on('console', (m) => logs.push(m.text()));
  const count = (p) => calls.filter((c) => c.includes(p)).length;

  // 1. login page link
  await page.goto(`${BASE}/login`); await wait(page, '#loginForm');
  check('1 the sign-in page offers "Forgot your password?"', (await page.textContent('#forgotLink')).includes('Forgot your password?'));
  await page.click('#forgotLink'); await wait(page, '#forgotForm');
  check('2 it opens /forgot-password', new URL(page.url()).pathname === '/forgot-password');

  // 2. forgot: on-screen checks (no request)
  await page.click('#forgotForm button[type=submit]'); await pause(300);
  check('3 an empty email is refused on screen, no request', (await page.textContent('#forgotForm')).includes('This field is required.') && count('password/forgot') === 0);
  await page.fill('#forgotEmail', 'not-an-email'); await page.click('#forgotForm button[type=submit]'); await pause(300);
  check('4 a malformed email is refused on screen, no request', (await page.textContent('#forgotForm')).includes('Enter a valid email address.') && count('password/forgot') === 0);

  // 3. unknown email: same message, no mail
  let before = new Set(files());
  await page.fill('#forgotEmail', `nobody${stamp}@example.com`); await page.click('#forgotForm button[type=submit]'); await wait(page, '#forgotDone');
  const msgUnknown = (await page.textContent('#forgotDone')).trim();
  await pause(1200);
  check('5 unknown email: the server message is shown as it is', msgUnknown.startsWith('If an active account uses this email, a link to reset its password has been sent.'), msgUnknown);
  check('6 unknown email: no mail written', files().filter((f) => !before.has(f)).length === 0);

  // 4. known email: same message, one request on a double click, mail written
  await page.goto(`${BASE}/forgot-password`); await wait(page, '#forgotForm');
  before = new Set(files()); const callsBefore = count('password/forgot');
  await page.fill('#forgotEmail', one);
  await page.dblclick('#forgotForm button[type=submit]'); await wait(page, '#forgotDone');
  const msgKnown = (await page.textContent('#forgotDone')).trim();
  check('7 known email: the same message', msgKnown === msgUnknown, msgKnown);
  check('8 a double click sent ONE request', count('password/forgot') - callsBefore === 1, String(count('password/forgot') - callsBefore));
  const mail = await newMail(before, one);
  const link = linkOf(mail);
  check('9 a reset mail was written with a link', Boolean(link), link ? link.host : 'no mail');
  check('10 the link points at this app\'s reset page', link && link.host.endsWith('/reset-password'));

  // 5. 429 stand-in (labelled)
  await page.goto(`${BASE}/forgot-password`); await wait(page, '#forgotForm');
  await page.route('**/auth/password/forgot/', (r) => r.fulfill({ status: 429, contentType: 'application/json', headers: { 'Retry-After': '3000' }, body: JSON.stringify({ status: false, message: 'Throttled', error: ['Request was throttled.'] }) }));
  await page.fill('#forgotEmail', one); await page.click('#forgotForm button[type=submit]'); await pause(800);
  const t429 = await page.textContent('#forgotForm');
  check('11 STAND-IN 429: says to try again later, not "in a moment"', /try again later/i.test(t429) && !/in a moment/i.test(t429));
  await page.unroute('**/auth/password/forgot/');

  // 6. incomplete link
  await page.goto(`${BASE}/reset-password`); await wait(page, '#resetBadLink');
  check('12 a link without uid and token says it is incomplete and offers a new link', (await page.textContent('#resetBadLink')).includes('incomplete') && (await page.getAttribute('#resetBadLink a', 'href')) === '/forgot-password');
  await page.goto(`${BASE}/reset-password?uid=MTI`); await wait(page, '#resetBadLink');
  check('13 a link with only a uid is also incomplete', (await page.textContent('#resetBadLink')).includes('incomplete'));

  // 7. the real link
  await page.goto(link.url); await wait(page, '#resetForm'); await pause(500);
  check('14 the address bar no longer holds the token', !page.url().includes('token=') && !page.url().includes('uid='), page.url());
  await page.fill('#resetPassword', 'short'); await page.fill('#resetConfirm', 'short'); await page.click('#resetForm button[type=submit]'); await pause(300);
  check('15 a short password is refused on screen, no request', (await page.textContent('#resetForm')).includes('at least 8 characters') && count('password/reset') === 0);
  await page.fill('#resetPassword', NEW); await page.fill('#resetConfirm', NEW + 'x'); await page.click('#resetForm button[type=submit]'); await pause(300);
  check('16 a mismatch is refused on screen, no request', (await page.textContent('#resetForm')).includes('do not match') && count('password/reset') === 0);
  // weak: server rule
  const weak = '12345678';
  await page.fill('#resetPassword', weak); await page.fill('#resetConfirm', weak); await page.click('#resetForm button[type=submit]'); await pause(1200);
  check('17 a weak password: the server\'s reason shows under the box', /too common|entirely numeric/.test(await page.textContent('#resetForm')) && count('password/reset') === 1);
  check('18 the link still works: the form stays', await page.isVisible('#resetForm') && !(await page.isVisible('#resetBadLink')));
  // success with a signed-in browser? first, sign the same person in to see the session end
  await page.fill('#resetPassword', NEW); await page.fill('#resetConfirm', NEW);
  await page.dblclick('#resetForm button[type=submit]'); await pause(2500);
  check('19 a successful reset opens the sign-in page with the note', new URL(page.url()).pathname === '/login' && (await page.textContent('#loginResetNote')).includes('Password reset. Sign in with the new password.'));
  check('20 the weak try and ONE good save sent exactly two reset requests (a double click on Save sent one)', count('password/reset') === 2, String(count('password/reset')));
  await page.fill('#email', one); await page.fill('#password', OLD); await page.click('#loginForm button'); await pause(1500);
  check('21 the old password no longer signs in', (await page.textContent('#loginForm')).includes('Invalid email or password.'));
  await page.fill('#password', NEW); await page.click('#loginForm button'); await page.waitForURL('**/dashboard', { timeout: 20000 });
  check('22 the new password signs in', true);
  const stored = await page.evaluate(() => ({ s: Object.keys(sessionStorage), l: Object.keys(localStorage) }));
  check('23 no token in localStorage', !stored.l.some((k) => /tp_refresh|token/i.test(k)));
  await page.click('a[href="login.html"]').catch(() => {}); await pause(1000);

  // 8. the used link again
  await page.goto(link.url); await wait(page, '#resetForm');
  await page.fill('#resetPassword', NEW + 'zz'); await page.fill('#resetConfirm', NEW + 'zz'); await page.click('#resetForm button[type=submit]'); await wait(page, '#resetBadLink');
  check('24 a used link: "invalid or has expired" and a way to ask again', (await page.textContent('#resetBadLink')).includes('invalid or has expired') && (await page.getAttribute('#resetBadLink a', 'href')) === '/forgot-password');

  // 9. a signed-in person opens a link: the page stays, and the session ends after the reset
  await page.goto(`${BASE}/forgot-password`); await wait(page, '#forgotForm');
  before = new Set(files());
  await page.fill('#forgotEmail', two); await page.click('#forgotForm button[type=submit]'); await wait(page, '#forgotDone');
  const link2 = linkOf(await newMail(before, two));
  await page.goto(`${BASE}/login`); await wait(page, '#loginForm');
  await page.fill('#email', two); await page.fill('#password', OLD); await page.click('#loginForm button'); await page.waitForURL('**/dashboard', { timeout: 20000 });
  // signing in kills the link (documented): so request again, with the person signed in
  await page.goto(`${BASE}/settings`); await pause(800);
  const before2 = new Set(files());
  const again = await post(null, 'auth/password/forgot/', { email: two });
  const link3 = linkOf(await newMail(before2, two));
  check('25 a second link can be requested while signed in', again.status === 202 && Boolean(link3));
  await page.goto(link3.url); await pause(1500);
  check('26 a signed-in browser still gets the reset form (no bounce to the dashboard)', new URL(page.url()).pathname === '/reset-password' && await page.isVisible('#resetForm'), page.url());
  await page.fill('#resetPassword', NEW); await page.fill('#resetConfirm', NEW); await page.click('#resetForm button[type=submit]'); await pause(2500);
  check('27 after the reset this browser is signed out and on the sign-in page', new URL(page.url()).pathname === '/login' && await page.isVisible('#loginResetNote'), page.url());
  const left = await page.evaluate(() => sessionStorage.getItem('tp_refresh'));
  check('28 the stored refresh token is gone', left === null);
  check('29 the token never appears in the console', !logs.some((l) => l.includes(link.token) || l.includes(link3.token)));
  await browser.close();
  console.log(`${results.filter(Boolean).length}/${results.length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
