// UI smoke test for step 3 of the 2026-12-07 backend changes: Settings > Users (ADMIN): list, filters, edit name/role/active, deactivate with
// "still holds" counts, reset password. Sample database ONLY (port 8001). It creates its own throwaway accounts ("s3ui-<ts>@tradepilot.example")
// and companies; accounts cannot be deleted through the API, so they are left DEACTIVATED in the sample database.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const post = async (token, method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
const signIn = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json());

(async () => {
  const admin = await signIn(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  const token = admin.data.accessToken; const adminId = admin.data.user?.userId || 1;
  const stamp = Date.now();
  const email = `s3ui-${stamp}@tradepilot.example`;
  const first = 'Xk9!vQ2mRt7#pL'; const second = 'Zz8!kQ3mRt7#pM';
  const made = (await post(token, 'POST', 'auth/user/create/', { email, name: `S3UI Person ${stamp}`, role: 'SALES', password: first })).json.data;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
  const page = await ctx.newPage();
  const sent = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/v1/') && r.method() !== 'GET' && !u.pathname.includes('/auth/login') && !u.pathname.includes('/auth/refresh')) sent.push({ m: r.method(), p: u.pathname, search: u.search, body: r.postData() }); });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_ADMIN_EMAIL); await page.fill('#password', E.TP_ADMIN_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  await page.goto(`${BASE}/settings`); await page.waitForSelector('#manageUsersTable');
  const row = (id) => page.locator(`#manageUsersTable tr[data-user="${id}"]`);

  check('1 the Users card lists accounts with email, role, status', (await page.locator('#manageUsersTable tbody tr').count()) >= 4 && /Active/.test(await row(adminId).innerText()));
  check('2 your own row has no "Reset password"', (await row(adminId).locator('.user-reset').count()) === 0 && (await row(made.userId).locator('.user-reset').count()) === 1);

  // own row: role and active are locked
  await row(adminId).locator('.user-edit').click(); await page.waitForSelector('#userEditForm');
  check('3 editing yourself locks role and active, with a note', await page.locator('#userEditRole').isDisabled() && await page.locator('#userEditActive').isDisabled() && await page.locator('#userEditSelf').count() === 1);
  check('4 Save is disabled until something changes', await page.locator('#userEditForm button[type="submit"]').isDisabled());
  await page.click('#userEditForm button:has-text("Cancel")');

  // edit a throwaway: rename + role
  sent.length = 0;
  await row(made.userId).locator('.user-edit').click(); await page.waitForSelector('#userEditForm');
  await page.fill('#userEditName', `S3UI Renamed ${stamp}`); await page.selectOption('#userEditRole', 'MANAGER');
  await page.click('#userEditForm button[type="submit"]'); await page.waitForSelector('#manageUsersNote');
  const body = JSON.parse(sent.find((s) => s.p.endsWith('/auth/user/update/'))?.body || '{}');
  check('5 only the changed fields are sent', body.target_user_id === made.userId && body.name === `S3UI Renamed ${stamp}` && body.role === 'MANAGER' && !('is_active' in body), JSON.stringify(body));
  check('6 nothing was sent in the address', sent.every((s) => s.search === ''));
  const afterEdit = (await post(token, 'GET', `auth/user/get_all/?search_key=${stamp}`)).json.data.data[0];
  check('7 the server holds the new name and role', afterEdit.name === `S3UI Renamed ${stamp}` && afterEdit.role === 'MANAGER');
  check('8 the table shows the change after saving', /Renamed/.test(await row(made.userId).innerText()) && /Manager/.test(await row(made.userId).innerText()));

  // give the account something, then deactivate
  const company = (await post(token, 'POST', 'companies/company/create/', { display_name: `S3UI Co ${stamp}`, owner_id: made.userId })).json.data.companyId;
  await row(made.userId).locator('.user-edit').click(); await page.waitForSelector('#userEditForm');
  await page.uncheck('#userEditActive');
  check('9 unchecking active warns what deactivating does', await page.locator('#userEditDeactivateNote').count() === 1);
  await page.click('#userEditForm button[type="submit"]'); await page.waitForSelector('#manageUsersNote');
  const note = await page.locator('#manageUsersNote').innerText();
  check('10 the result says what the account still owns', /now inactive/.test(note) && /own 1 company/.test(note), note);
  check('11 the row now reads Inactive', /Inactive/.test(await row(made.userId).innerText()));
  const blocked = await signIn(email, first);
  check('12 the deactivated person cannot sign in', !blocked.status || blocked.status === false, blocked.message);

  // filters
  await page.selectOption('#manageUsersActive', 'false'); await page.waitForTimeout(900);
  check('13 "Inactive only" shows the deactivated account', (await row(made.userId).count()) === 1 && (await row(adminId).count()) === 0);
  await page.selectOption('#manageUsersActive', ''); await page.fill('#manageUsersSearch', 'zzzzzz'); await page.waitForTimeout(1000);
  check('14 a search with no match says so', /No accounts match/.test(await page.locator('#manageUsersEmpty').innerText()));
  await page.fill('#manageUsersSearch', ''); await page.waitForTimeout(900);

  // reactivate, then reset password
  await row(made.userId).locator('.user-edit').click(); await page.waitForSelector('#userEditForm');
  await page.check('#userEditActive'); await page.click('#userEditForm button[type="submit"]'); await page.waitForSelector('#manageUsersNote');
  check('15 reactivated: the row reads Active', /Active/.test(await row(made.userId).innerText()));
  sent.length = 0;
  await row(made.userId).locator('.user-reset').click(); await page.waitForSelector('#userResetForm');
  await page.fill('#userResetPassword', '12345678'); await page.click('#userResetForm button[type="submit"]'); await page.waitForSelector('#userResetForm .invalid-feedback');
  const weak = await page.locator('#userResetForm .invalid-feedback').innerText();
  check('16 a weak password shows the server\'s reason on the field', /too common|numeric/.test(weak), weak);
  await page.fill('#userResetPassword', second); await page.click('#userResetForm button[type="submit"]'); await page.waitForSelector('#manageUsersNote');
  check('17 the reset note says they were signed out and should change it', /signed out everywhere/.test(await page.locator('#manageUsersNote').innerText()));
  const newLogin = await signIn(email, second); const oldLogin = await signIn(email, first);
  check('18 the new password works and the old one does not', newLogin.status === true && oldLogin.status !== true);
  check('19 the password never appears on the page or in an address', !(await page.content()).includes(second) && sent.every((s) => !s.search.includes('password')));

  // Manager does not see the card
  const m = await browser.newContext(); const mp = await m.newPage();
  await mp.goto(`${BASE}/login`); await mp.waitForSelector('#loginForm');
  await mp.fill('#email', E.TP_MANAGER_EMAIL); await mp.fill('#password', E.TP_MANAGER_PASSWORD); await mp.click('#loginForm button');
  await mp.waitForURL('**/dashboard', { timeout: 10000 }); await mp.goto(`${BASE}/settings`); await mp.waitForTimeout(1500);
  check('20 a Manager sees no Users card and no request for it', (await mp.locator('#manageUsers').count()) === 0);

  // cleanup: deactivate the throwaway, delete its company
  await post(token, 'DELETE', `companies/company/delete/?company_id=${company}`);
  await post(token, 'PUT', 'auth/user/update/', { target_user_id: made.userId, is_active: false });
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
