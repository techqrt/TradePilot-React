// UI smoke test for step 1 of the 2026-12-07 backend changes: (a) deleting a contact with open follow-ups is refused, (b) company delete shows what it
// hid and "Undo" restores it, (c) AI Research list search and date filters. Run it ONLY against the backend's throwaway sample database (port 8001):
//   DEV_API_PROXY_TARGET=http://127.0.0.1:8001 npm run dev -- --port 5175 --strictPort
//   BASE_URL=http://localhost:5175 API_URL=http://127.0.0.1:8001/api/v1 TP_MANAGER_EMAIL=... TP_MANAGER_PASSWORD=... node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/step1-ui-smoke.cjs
// It creates and deletes its own throwaway records ("S1UI ..."). The sample database has no research runs, so (c) checks the requests and
// the server's empty answer, not matching rows.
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
  const stamp = Date.now();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const writes = [];
  const runLists = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return;
    if (r.method() !== 'GET') writes.push(`${r.method()} ${u.pathname}${u.search}`);
    else if (u.pathname.endsWith('/research/run/get_all/')) runLists.push(Object.fromEntries(u.searchParams));
  });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  const open = async (path) => { await page.goto(`${BASE}${path}`); await page.waitForTimeout(1200); };

  // ---------- (a) contact delete refused while a follow-up is open ----------
  const company = (await call('POST', 'companies/company/create/', { display_name: `S1UI A ${stamp}` })).json.data.companyId;
  const contact = (await call('POST', 'companies/contact/create/', { company_id: company, full_name: `S1UI Person ${stamp}` })).json.data.contactId;
  const action = (await call('POST', 'notes-actions/action/create/', { company_id: company, contact_id: contact, action_type: 'FOLLOW_UP', title: 'S1UI open', assigned_to_id: login.data.user?.userId || 2, due_at: '2027-01-01T10:00:00Z' })).json.data.actionId;
  await call('PUT', 'notes-actions/action/update_status/', { action_id: action, status: 'OPEN' });
  await open(`/contact-detail?id=${contact}`);
  await page.click('#contactDeleteButton'); await page.waitForSelector('#contactDeleteConfirm');
  await page.waitForFunction(() => !/Checking/.test(document.getElementById('contactDeleteFollowups')?.textContent || 'Checking'));
  const blockText = await page.locator('#contactDeleteFollowups').innerText();
  check('a1 warning says 1 open or in-progress follow-up blocks the delete', /1 open or in-progress follow-up is linked/.test(blockText), blockText.slice(0, 90));
  check('a2 "Yes, delete" is disabled', await page.locator('#contactDeleteYes').isDisabled());
  check('a3 no write was sent', writes.length === 0, writes.join(', '));
  await call('PUT', 'notes-actions/action/update_status/', { action_id: action, status: 'CANCELLED' });
  await open(`/contact-detail?id=${contact}`);
  await page.click('#contactDeleteButton'); await page.waitForSelector('#contactDeleteConfirm');
  await page.waitForFunction(() => /No open or in-progress/.test(document.getElementById('contactDeleteFollowups')?.textContent || ''));
  check('a4 after cancelling, the button is enabled', await page.locator('#contactDeleteYes').isEnabled());
  await page.click('#contactDeleteYes'); await page.waitForSelector('#contactsDeletedNote');
  check('a5 the delete was sent once and the contact is gone', writes.filter((w) => w.startsWith('DELETE')).length === 1 && (await call('GET', `companies/contact/get/?contact_id=${contact}`)).status === 404);

  // ---------- (b) company delete shows what was hidden; Undo restores ----------
  writes.length = 0;
  const c2 = (await call('POST', 'companies/company/create/', { display_name: `S1UI B ${stamp}` })).json.data.companyId;
  await call('POST', 'companies/contact/create/', { company_id: c2, full_name: 'S1UI one', email: `s1ui${stamp}@x.example` });
  await call('POST', 'companies/contact/create/', { company_id: c2, full_name: 'S1UI dnc', do_not_contact: true });
  await call('POST', 'notes-actions/action/create/', { company_id: c2, action_type: 'FOLLOW_UP', title: 'S1UI fu' });
  await open(`/company?id=${c2}`);
  await page.click('#companyDeleteButton'); await page.waitForSelector('#companyDeleteConfirm');
  await page.waitForFunction(() => !/Checking/.test(document.getElementById('companyDeleteAttached')?.textContent || 'Checking'));
  await page.click('#companyDeleteYes'); await page.waitForSelector('#companiesDeletedNote');
  const note = await page.locator('#companiesDeletedNote').innerText();
  check('b1 note names the company and the hidden counts', note.includes(`S1UI B ${stamp}`) && /2 contacts \(1 marked Do not contact\) and 1 follow-up/.test(note), note.replace(/\s+/g, ' ').slice(0, 160));
  check('b2 the company is hidden on the server', (await call('GET', `companies/company/get/?company_id=${c2}`)).status === 404);
  check('b3 Undo is offered', await page.locator('#companyUndoDelete').count() === 1);
  await page.click('#companyUndoDelete'); await page.waitForSelector('#companiesRestoredNote');
  const back = await call('GET', `companies/company/get/?company_id=${c2}`);
  check('b4 restored: the company answers again', back.status === 200);
  const kids = (await call('GET', `companies/contact/get_all/?company_id=${c2}&limit=5`)).json.data.totalCount;
  check('b5 its contacts are back', kids === 2, `contacts ${kids}`);
  check('b6 exactly one DELETE and one restore PUT', writes.filter((w) => w.startsWith('DELETE')).length === 1 && writes.filter((w) => w.includes('company/restore')).length === 1, writes.join(' | '));
  // a second Undo is refused by the server with a readable message (409)
  const again = await call('PUT', 'companies/company/restore/', { company_id: c2 });
  check('b7 a second restore is a 409 "not deleted"', again.status === 409, again.json.message);

  // ---------- (c) AI Research filters ----------
  await open('/research'); await page.waitForSelector('#researchRunSearch');
  runLists.length = 0;
  await page.fill('#researchRunSearch', 'Westfield'); await page.waitForTimeout(1200);
  check('c1 search sends search_key once typing stops', runLists.some((p) => p.search_key === 'Westfield'), JSON.stringify(runLists.at(-1)));
  await page.fill('#researchRunFrom', '2026-01-05'); await page.fill('#researchRunTo', '2026-12-31'); await page.waitForTimeout(1000);
  const last = runLists.at(-1) || {};
  check('c2 dates go as DD-MM-YY', last.from_date === '05-01-26' && last.to_date === '31-12-26' && last.search_key === 'Westfield', JSON.stringify(last));
  check('c3 the server answered (0 runs on the sample data) and the screen says no match', /No runs match/.test(await page.locator('#researchRunEmpty').innerText()));
  const before = runLists.length;
  await page.fill('#researchRunFrom', '2027-01-01'); await page.waitForTimeout(800);
  check('c4 From after To shows a message and sends no request', await page.locator('#researchRunBadRange').count() === 1 && runLists.length === before);

  // ---------- cleanup: delete the throwaways ----------
  await call('DELETE', `companies/company/delete/?company_id=${company}`);
  await call('DELETE', `companies/company/delete/?company_id=${c2}`);
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
