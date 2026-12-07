// UI smoke test for K2.4 (docs/frontend-changes-k2.md): the contact history marks a note changed after it was written ("updated …") and
// shows its reply count. Sample database ONLY (port 8001). It creates its own throwaway company, contact, notes, reply and follow-up
// ("K24UI...") and deletes the company at the end.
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
  const stamp = `K24UI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Co` })).json.data.companyId;
  let browser;
  try {
    const contactId = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Person` })).json.data.contactId;
    const note = async (content, extra = {}, token) => (await call('POST', 'notes-actions/note/create/', { company_id: companyId, contact_id: contactId, content, ...extra }, token)).json.data.noteId;
    const answered = await note(`${stamp} answered`);
    const plain = await note(`${stamp} plain`);
    const reply = await note(`${stamp} reply`, { parent_note_id: answered }, sales);
    await call('POST', 'notes-actions/action/create/', { company_id: companyId, contact_id: contactId, action_type: 'FOLLOW_UP', title: `${stamp} follow-up` });

    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
    page.setDefaultTimeout(8000);
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    const open = async () => { await page.goto(`${BASE}/contact-detail?id=${contactId}`); await page.waitForSelector('#timelineList'); };
    const item = (id) => page.locator(`#timelineList li[data-kind="NOTE"][data-item-id="${id}"]`);
    const changed = (id) => item(id).locator('.note-changed');
    const replies = (id) => item(id).locator('.note-replies');
    const line = async (id) => (await item(id).locator('small').innerText()).replace(/\s+/g, ' ');

    await open();
    check('1 notes nobody changed carry no "updated" mark', (await page.locator('#timelineList .note-changed').count()) === 0);
    check('2 the answered note says "1 reply"', (await replies(answered).innerText()).includes('1 reply'), await line(answered));
    check('3 a note without replies, and the reply itself, show no count', (await replies(plain).count()) === 0 && (await replies(reply).count()) === 0);
    check('4 the follow-up item has neither mark', (await page.locator('#timelineList li[data-kind="ACTION"] :is(.note-changed, .note-replies)').count()) === 0);

    await page.waitForTimeout(1500);
    await item(plain).locator('[data-edit-note]').click();
    await page.fill('#noteContent', `${stamp} plain, changed`);
    await page.click('#noteSave');
    await item(plain).locator('.note-updated').waitFor();
    check('5 after editing in the app the mark appears at once', (await changed(plain).count()) === 1, await line(plain));
    check('6 the other notes stay unmarked and the reply count stays', (await changed(answered).count()) === 0 && (await replies(answered).count()) === 1);
    await open();
    check('7 the mark is still there after a reload (from the server)', (await changed(plain).count()) === 1 && (await changed(answered).count()) === 0, await line(plain));

    const second = await note(`${stamp} second reply`, { parent_note_id: answered }, sales);
    await open();
    check('8 two replies read "2 replies"; being replied to does not mark the note', (await replies(answered).innerText()).includes('2 replies') && (await changed(answered).count()) === 0, await line(answered));
    for (const id of [reply, second]) await call('DELETE', `notes-actions/note/delete/?note_id=${id}`, null, sales);
    await open();
    check('9 once the replies are deleted the count is gone', (await replies(answered).count()) === 0, await line(answered));
  } finally {
    if (browser) await browser.close();
    check('10 the throwaway company was deleted', (await call('DELETE', `companies/company/delete/?company_id=${companyId}`)).status === 200);
    console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
    process.exitCode = results.every(Boolean) ? 0 : 1;
  }
})().catch((e) => { console.error(e); process.exit(1); });
