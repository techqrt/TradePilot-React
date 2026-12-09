// UI smoke test for the closed-by step (docs/frontend-changes-closed-by.md): the follow-up page and the contact history say who finished
// or cancelled a follow-up (closedByName), "Unknown" for one closed before the server recorded it. Sample database ONLY (port 8001).
// It creates its own throwaway company, contact and follow-ups ("CBUI...") and deletes the company at the end.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const login = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
let manager; let sales;
const call = async (method, path, body, token = manager) => {
  const response = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};

(async () => {
  manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  sales = await login(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const salesId = (await call('GET', 'auth/me/', null, sales)).json.data.userId;
  const managerName = (await call('GET', 'auth/me/', null, manager)).json.data.name;
  const salesName = (await call('GET', 'auth/me/', null, sales)).json.data.name;
  const stamp = `CBUI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Co` })).json.data.companyId;
  let browser;
  try {
    const contactId = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Person` })).json.data.contactId;
    const make = async (title, token) => (await call('POST', 'notes-actions/action/create/', { company_id: companyId, contact_id: contactId, action_type: 'FOLLOW_UP', title: `${stamp} ${title}` }, token)).json.data.actionId;
    const open = async (id, token, due = '2027-06-01T10:00:00Z') => call('PUT', 'notes-actions/action/update_status/', { action_id: id, status: 'OPEN', assigned_to_id: salesId, due_at: due }, token);
    const doneByManager = await make('done by manager', sales); await open(doneByManager, sales);
    await call('PUT', 'notes-actions/action/update_status/', { action_id: doneByManager, status: 'DONE', outcome: 'NO_RESPONSE' }, manager);
    const cancelledBySales = await make('cancelled by sales', manager); await open(cancelledBySales, manager);
    await call('PUT', 'notes-actions/action/update_status/', { action_id: cancelledBySales, status: 'CANCELLED' }, sales);
    const stillOpen = await make('open', manager); await open(stillOpen, manager);
    const viaScreen = await make('closed on screen', manager); await open(viaScreen, manager);
    const old = (await call('GET', 'notes-actions/action/get_all/?status=DONE&limit=100')).json.data.data.find((x) => x.closedById === null && x.actionId < doneByManager && x.companyId !== companyId);

    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
    page.setDefaultTimeout(8000);
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    const schedule = async (id) => { await page.goto(`${BASE}/followup-detail?id=${id}`); await page.waitForSelector('#followupSchedule'); return (await page.locator('#followupSchedule').innerText()).replace(/\s+/g, ' '); };

    let text = await schedule(doneByManager);
    check('1 a follow-up the manager finished says "Finished by <manager>", not the creator or assignee', text.includes(`Finished by ${managerName}`) && !text.includes(`Finished by ${salesName}`), text.slice(0, 200));
    text = await schedule(cancelledBySales);
    check('2 a cancelled one says "Cancelled by <sales person>"', text.includes(`Cancelled by ${salesName}`), text.slice(0, 200));
    text = await schedule(stillOpen);
    check('3 an open follow-up shows no "by" line about closing', !/(Finished|Cancelled) by/.test(text), text.slice(0, 160));
    if (old) { text = await schedule(old.actionId); check(`4 a follow-up closed before this was recorded (#${old.actionId}) reads "Unknown"`, /(Finished|Cancelled) by Unknown/.test(text), text.slice(0, 200)); }
    else console.log('SKIP  4 no older closed follow-up in this database');

    // closing from the screen updates the page at once
    await page.goto(`${BASE}/followup-detail?id=${viaScreen}`); await page.waitForSelector('#followupChangeStatus:not([disabled])');
    await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm');
    await page.check('#move-DONE'); await page.selectOption('#followupStatusForm [name="outcome"]', 'NO_RESPONSE');
    await page.click('#followupStatusForm button[type="submit"]'); await page.waitForSelector('#followupStatusChanged');
    text = (await page.locator('#followupSchedule').innerText()).replace(/\s+/g, ' ');
    check('5 closing it on the screen shows "Finished by <you>" at once, without a reload', text.includes(`Finished by ${managerName}`), text.slice(0, 200));
    // reopening removes it
    await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm'); await page.check('#move-OPEN');
    await page.fill('#followupStatusForm [name="note"]', 'reopen test'); await page.fill('#followupStatusDue', '2027-07-01T09:00');
    await page.click('#followupStatusForm button[type="submit"]'); await page.waitForSelector('#followupStatusChanged');
    text = (await page.locator('#followupSchedule').innerText()).replace(/\s+/g, ' ');
    check('6 reopening it removes the line', !/(Finished|Cancelled) by/.test(text), text.slice(0, 160));

    // contact history
    await page.goto(`${BASE}/contact-detail?id=${contactId}`); await page.waitForSelector('#timelineList');
    const row = async (id) => (await page.locator(`#timelineList li[data-kind="ACTION"][data-item-id="${id}"] small`).innerText()).replace(/\s+/g, ' ');
    const t1 = await row(doneByManager); const t2 = await row(cancelledBySales); const t3 = await row(stillOpen);
    check('7 history: the finished item says "finished by <manager>" and still says who added it', t1.includes(`finished by ${managerName}`) && t1.includes(`added by ${salesName}`), t1);
    check('8 history: the cancelled item says "cancelled by <sales person>"', t2.includes(`cancelled by ${salesName}`), t2);
    check('9 history: an open item has no closing mention', !/(finished|cancelled) by/.test(t3), t3);
    const hostile = (await call('POST', 'notes-actions/action/create/', { company_id: companyId, contact_id: contactId, action_type: 'CALL', title: `${stamp} logged`, status: 'DONE', outcome: 'NO_RESPONSE' })).json.data.actionId;
    await page.reload(); await page.waitForSelector('#timelineList');
    const t4 = await row(hostile);
    check('10 a logged (born done) activity says "finished by <the person who logged it>"', t4.includes(`finished by ${managerName}`), t4);
  } finally {
    await call('DELETE', 'companies/company/delete/?company_id=' + companyId);
    if (browser) await browser.close();
  }
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
