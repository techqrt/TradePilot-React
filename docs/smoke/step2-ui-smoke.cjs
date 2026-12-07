// UI smoke test for step 2 of the 2026-12-07 backend changes: people pickers from GET auth/user/get_all/ (owner and assignee) plus the new
// "Added by" (contacts) and "Requested by" (research runs) names. Sample database ONLY (port 8001), see step1-ui-smoke.cjs for how to start it.
// It creates its own throwaway records ("S2UI ...") and deletes the companies at the end. The sample data has no research runs, so
// "Requested by" is not exercised here.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
let token = null;
const call = async (method, path, body) => {
  const response = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};

(async () => {
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const people = (await call('GET', 'auth/user/get_all/?limit=100')).json.data.data;
  const sales = people.find((p) => p.role === 'SALES'); const admin = people.find((p) => p.role === 'ADMIN'); const manager = people.find((p) => p.role === 'MANAGER');
  const stamp = Date.now();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 } });
  const page = await ctx.newPage();
  const userCalls = [];
  const writes = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/')) return; if (u.pathname.endsWith('/auth/user/get_all/')) userCalls.push(u.search); else if (r.method() !== 'GET' && !u.pathname.includes('/auth/')) writes.push(`${r.method()} ${u.pathname}`); });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  const open = async (path) => { await page.goto(`${BASE}${path}`); await page.waitForTimeout(1500); };
  const optionTexts = (selector) => page.$$eval(`${selector} option`, (list) => list.map((o) => o.textContent.trim()));

  // ---- Add company: owner picker, choose Sales
  await open('/company-new');
  await page.waitForFunction(() => document.querySelector('#companyOwner')?.tagName === 'SELECT');
  const newOptions = await optionTexts('#companyOwner');
  check('1 Add company: owner list holds the signed-in user first, then the others', newOptions[0].includes('(you)') && newOptions.some((t) => t.startsWith(sales.name)) && newOptions.some((t) => t.startsWith(admin.name)), newOptions.join(' | '));
  check('2 the user list was read with paging (limit 100)', userCalls.some((q) => q.includes('limit=100')), userCalls[0]);
  await page.fill('#companyName', `S2UI A ${stamp}`);
  await page.selectOption('#companyOwner', String(sales.userId));
  await page.click('#companyNewForm button[type="submit"]'); await page.waitForURL('**/company?id=*');
  const companyA = Number(new URL(page.url()).searchParams.get('id'));
  const savedA = (await call('GET', `companies/company/get/?company_id=${companyA}`)).json.data;
  check('3 the company was saved with the chosen owner', savedA.ownerId === sales.userId, `ownerId ${savedA.ownerId}`);

  // ---- Edit company: give it to Admin; the current owner is not listed twice
  await page.waitForSelector('#companyEditButton:not([disabled])'); await page.click('#companyEditButton'); await page.waitForSelector('#companyEditForm');
  await page.waitForFunction(() => document.querySelectorAll('#companyOwner option').length > 3);
  const editOptions = await optionTexts('#companyOwner');
  check('4 Edit company: Keep + the other people, not the current owner twice', editOptions[0].startsWith('Keep') && editOptions.filter((t) => t.startsWith(sales.name)).length === 0 && editOptions.some((t) => t.startsWith(admin.name)), editOptions.join(' | '));
  await page.selectOption('#companyOwner', String(admin.userId));
  await page.click('#companyEditForm button[type="submit"]'); await page.waitForSelector('#companyUpdatedNote');
  const editedA = (await call('GET', `companies/company/get/?company_id=${companyA}`)).json.data;
  check('5 the owner changed to the chosen person and nothing else did', editedA.ownerId === admin.userId && editedA.displayName === savedA.displayName, `ownerId ${editedA.ownerId}`);

  // ---- Start follow-up: assignee picker
  await open(`/followup-new?company_id=${companyA}`);
  await page.waitForSelector('#followupTitle'); await page.waitForFunction(() => document.querySelector('#followupAssignee')?.tagName === 'SELECT');
  await page.fill('#followupTitle', `S2UI follow-up ${stamp}`);
  await page.fill('#followupDue', '2027-03-01T10:00');
  await page.selectOption('#followupAssignee', String(sales.userId));
  await page.click('#followupNewForm button[type="submit"], form.form-card button[type="submit"]'); await page.waitForURL('**/followups', { timeout: 10000 });
  const found = (await call('GET', `notes-actions/action/get_all/?company_id=${companyA}&limit=10`)).json.data.data.find((a) => a.title === `S2UI follow-up ${stamp}`);
  check('6 the follow-up is scheduled for the chosen person', found && found.assignedToId === sales.userId && found.status === 'OPEN', found && `${found.status} -> ${found.assignedToName}`);

  // ---- Edit follow-up: reassign to Manager (the signed-in user)
  await open(`/followup-detail?id=${found.actionId}`);
  await page.waitForSelector('#followupEdit:not([disabled])'); await page.click('#followupEdit');
  await page.waitForFunction(() => document.querySelectorAll('#followupEditAssignee option').length > 2);
  await page.selectOption('#followupEditAssignee', String(manager.userId));
  await page.click('form.form-card button[type="submit"]'); await page.waitForTimeout(1500);
  const reassigned = (await call('GET', `notes-actions/action/get/?action_id=${found.actionId}`)).json.data;
  check('7 Edit follow-up: reassigned to the chosen person', reassigned.assignedToId === manager.userId, reassigned.assignedToName);

  // ---- Change status: a draft with nobody assigned becomes open for Admin
  const draft = (await call('POST', 'notes-actions/action/create/', { company_id: companyA, action_type: 'FOLLOW_UP', title: `S2UI draft ${stamp}` })).json.data.actionId;
  await open(`/followup-detail?id=${draft}`);
  await page.waitForSelector('#followupChangeStatus:not([disabled])'); await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm');
  await page.check('#move-OPEN');
  await page.waitForSelector('#followupStatusAssignee');
  await page.fill('#followupStatusDue', '2027-03-02T09:00');
  const statusOptions = await optionTexts('#followupStatusAssignee');
  check('8 Change status on an unassigned draft: "Me" first, then the others', statusOptions[0].startsWith('Me') && statusOptions.some((t) => t.startsWith(admin.name)), statusOptions.join(' | '));
  await page.selectOption('#followupStatusAssignee', String(admin.userId));
  await page.click('#followupStatusForm button[type="submit"]'); await page.waitForSelector('#followupStatusChanged');
  const opened = (await call('GET', `notes-actions/action/get/?action_id=${draft}`)).json.data;
  check('9 it is open and assigned to the chosen person', opened.status === 'OPEN' && opened.assignedToId === admin.userId, `${opened.status} ${opened.assignedToName}`);

  // ---- Contact page: Added by
  const contact = (await call('POST', 'companies/contact/create/', { company_id: companyA, full_name: `S2UI Person ${stamp}` })).json.data;
  await open(`/contact-detail?id=${contact.contactId}`);
  await page.waitForSelector('#contactRecord');
  const record = await page.locator('#contactRecord').innerText();
  check('10 Contact record shows who added it', record.includes('Added by') && record.includes(manager.name), record.replace(/\s+/g, ' ').slice(0, 160));

  // ---- Fallback: the user list cannot be read
  await ctx.route('**/api/v1/auth/user/get_all/**', (r) => r.abort());
  await open(`/company?id=${companyA}`);
  await page.waitForSelector('#companyEditButton:not([disabled])'); await page.click('#companyEditButton'); await page.waitForSelector('#companyEditForm');
  await page.waitForTimeout(800);
  const fallback = await optionTexts('#companyOwner');
  check('11 If the list cannot be read, Edit company falls back to "Assign to me" / "Remove"', fallback.some((t) => t.startsWith('Assign to me')) && fallback.some((t) => t.startsWith('Remove')) && fallback.length <= 3, fallback.join(' | '));
  await ctx.unroute('**/api/v1/auth/user/get_all/**');

  // ---- cleanup
  await call('DELETE', `companies/company/delete/?company_id=${companyA}`);
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
