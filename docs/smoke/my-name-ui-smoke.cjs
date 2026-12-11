// UI smoke test for Settings > "Your name" (PUT auth/user/update/ with one's own target_user_id and only the name) and the header chip
// following a rename at once (also when an ADMIN renames themselves in Settings > Users). Sample database ONLY (port 8001): it renames the
// Sales and Admin accounts and ALWAYS puts the old names back at the end.
// Run: . env9.sh; TP_ADMIN_EMAIL=... TP_ADMIN_PASSWORD=... node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/my-name-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const login = async (email, password) => {
  for (let i = 0; i < 10; i += 1) {
    const response = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (response.status === 200) return (await response.json()).data.accessToken;
    await pause(7000);
  }
  throw new Error('could not sign in');
};
const call = async (token, method, p, body) => {
  const response = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};
const signIn = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 20000 });
};

(async () => {
  const sales = await login(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await pause(7000);
  const admin = await login(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  const salesMe = (await call(sales, 'GET', 'auth/me/')).json.data;
  const adminMe = (await call(admin, 'GET', 'auth/me/')).json.data;
  const stamp = `NM${Date.now() % 100000}`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1200 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const updates = []; const mes = [];
    page.on('request', (r) => {
      if (r.url().includes('/auth/user/update/')) updates.push(JSON.parse(r.postData() || '{}'));
      if (r.url().includes('/auth/me/')) mes.push(r.url());
    });
    const chip = () => page.locator('#headerUserRoot b').first().innerText();
    await signIn(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await page.goto(`${BASE}/settings`);
    await page.waitForSelector('#myNameForm');
    check('1 Settings shows "Your name" with the current name, the email, and Save disabled while unchanged',
      (await page.inputValue('#myName')) === salesMe.name && (await page.locator('#myNameCard').innerText()).includes(salesMe.email) && await page.locator('#myNameSave').isDisabled());
    check('2 a Sales user does not see the admin-only Users card', await page.locator('#manageUsersRoot').innerText() === '');

    await page.fill('#myName', '   ');
    await page.click('#myNameSave');
    check('3 a blank name is refused on screen, nothing sent', (await page.locator('#myNameError').innerText()) === 'Enter your name.' && updates.length === 0);
    await page.fill('#myName', 'x'.repeat(256));
    await page.click('#myNameSave');
    check('4 256 characters are refused on screen, nothing sent', /255/.test(await page.locator('#myNameError').innerText()) && updates.length === 0);

    const next = `  ${stamp} Sales  `;
    await page.fill('#myName', next);
    const before = mes.length;
    await page.locator('#myNameSave').dblclick();
    await page.waitForSelector('#myNameSaved');
    await pause(500);
    check('5 a double click sends ONE request: own id and the trimmed name only', updates.length === 1 && updates[0].target_user_id === salesMe.userId && updates[0].name === `${stamp} Sales` && Object.keys(updates[0]).length === 2, JSON.stringify(updates));
    check('6 "Your name is now ..." and the header chip changes at once, without asking auth/me/ again', (await page.locator('#myNameSaved').innerText()).includes(`${stamp} Sales`) && (await chip()) === `${stamp} Sales` && mes.length === before, await chip());
    check('7 the server holds the new name', (await call(sales, 'GET', 'auth/me/')).json.data.name === `${stamp} Sales`);
    await page.goto(`${BASE}/dashboard`);
    await page.waitForSelector('#dashboardGreeting');
    check('8 the dashboard greeting uses the new name', (await page.locator('#dashboardGreeting').innerText()).includes(`${stamp} Sales`));
    await page.goto(`${BASE}/company-new`);
    await page.waitForSelector('#companyNewRoot form');
    await pause(1500);
    check('9 Add company\'s owner picker shows the new name (the people list was read again)', (await page.locator('#companyNewRoot').innerText()).includes(`${stamp} Sales`));
    await page.reload();
    await page.waitForFunction((n) => document.querySelector('#headerUserRoot b')?.textContent === n, `${stamp} Sales`, { timeout: 15000 });
    check('10 after a reload the chip still shows it (from the server)', true);

    // stand-ins
    await page.goto(`${BASE}/settings`); await page.waitForSelector('#myNameForm');
    await page.route('**/api/v1/auth/user/update/', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Validation Error', error: [{ name: ['Must be text'] }] }) }));
    await page.fill('#myName', `${stamp} refused`);
    await page.click('#myNameSave');
    await page.waitForSelector('#myNameError');
    check('11 SIM (stand-in 400 on name): the server\'s message beside the box, the chip unchanged', (await page.locator('#myNameError').innerText()) === 'Must be text' && (await chip()) === `${stamp} Sales`);
    await page.unroute('**/api/v1/auth/user/update/');
    await page.route('**/api/v1/auth/user/update/', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await page.click('#myNameSave');
    await page.waitForSelector('#myNameCard .alert-danger');
    check('12 SIM (stand-in 500): a general error, no server text, the typed name kept', !/Traceback/.test(await page.locator('#myNameCard').innerText()) && (await page.inputValue('#myName')) === `${stamp} refused`);
    await page.unroute('**/api/v1/auth/user/update/');
    await ctx.close();

    // an ADMIN renaming themselves in Settings > Users
    await pause(8000);
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 1400 } });
    const p2 = await ctx2.newPage();
    p2.setDefaultTimeout(15000);
    await signIn(p2, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await p2.goto(`${BASE}/settings`);
    await p2.waitForSelector('#manageUsersRoot table');
    const myRow = p2.locator('#manageUsersRoot tr', { hasText: '(you)' });
    await myRow.locator('button', { hasText: 'Edit' }).click();
    const nameBox = p2.locator('#manageUsersRoot form input[type="text"], #manageUsersRoot form input:not([type])').first();
    await nameBox.fill(`${stamp} Admin`);
    await p2.locator('#manageUsersRoot form button[type="submit"]').click();
    await p2.waitForFunction((n) => document.querySelector('#headerUserRoot b')?.textContent === n, `${stamp} Admin`, { timeout: 15000 });
    check('13 an ADMIN renaming themselves in Users: the header chip follows at once', true);
    check('14 and the "Your name" card shows it too', (await p2.inputValue('#myName')) === `${stamp} Admin`);
    await ctx2.close();
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
    const a = await call(sales, 'PUT', 'auth/user/update/', { target_user_id: salesMe.userId, name: salesMe.name });
    const b = await call(admin, 'PUT', 'auth/user/update/', { target_user_id: adminMe.userId, name: adminMe.name });
    console.log(`names restored: sales ${a.status}, admin ${b.status}`);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
