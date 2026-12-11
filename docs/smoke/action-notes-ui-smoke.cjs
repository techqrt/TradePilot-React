// UI smoke test for notes tied to a follow-up ("Notes on this follow-up" on the follow-up page: GET notes-actions/note/get_all/?action_id=,
// POST note/create/ with action_id). Sample database ONLY (port 8001): it creates a throwaway company ("ANUI...") with a contact, a
// follow-up about that contact, a follow-up about the company and one note tied to the first, and deletes the company at the end.
// Run: . env9.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/action-notes-ui-smoke.cjs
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
let manager;
const call = async (method, p, body, token = manager) => {
  const response = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};

(async () => {
  manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const stamp = `ANUI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Co` })).json.data.companyId;
  const anna = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Anna` })).json.data.contactId;
  const follow = async (body) => (await call('POST', 'notes-actions/action/create/', { company_id: companyId, action_type: 'CALL', ...body })).json.data.actionId;
  const withAnna = await follow({ title: `${stamp} call Anna`, contact_id: anna });
  const forCompany = await follow({ title: `${stamp} company task` });
  const earlier = (await call('POST', 'notes-actions/note/create/', { company_id: companyId, contact_id: anna, action_id: withAnna, content: `${stamp} earlier note`, note_type: 'CALL' })).json.data.noteId;

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const creates = [];
    const lists = [];
    page.on('request', (r) => {
      if (r.url().includes('/notes-actions/note/create/')) creates.push(JSON.parse(r.postData() || '{}'));
      if (r.url().includes('/notes-actions/note/get_all/')) lists.push(new URL(r.url()).searchParams);
    });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_SALES_EMAIL); await page.fill('#password', E.TP_SALES_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto(`${BASE}/followup-detail?id=${withAnna}`);
    await page.waitForSelector('#followupNotesList');
    const q = lists.at(-1);
    check('1 the follow-up page reads its notes by action_id, newest first', q.get('action_id') === String(withAnna) && q.get('sort_order') === 'desc', String(q));
    const row = await page.locator(`[data-action-note="${earlier}"]`).innerText();
    check('2 the tied note is listed with type, text, author and contact', /Call/.test(row) && row.includes(`${stamp} earlier note`) && row.includes(`about ${stamp} Anna`) && /by /.test(row), row);

    await page.click('#followupAddNote');
    await page.waitForSelector('#noteForm');
    check('3 Sales may add one; the form says it is about the follow-up\'s contact, with no "About" choice', (await page.locator('#actionNoteHeading').innerText()) === `Note on this follow-up (about ${stamp} Anna)` && await page.locator('#noteAbout').count() === 0);
    await page.fill('#noteForm #noteContent', `${stamp} sales note`);
    await page.locator('#noteForm #noteSave').dblclick();
    await page.waitForSelector('#followupNoteAdded');
    await page.waitForSelector('#followupNotesList [data-action-note]:nth-child(2)');
    await pause(500);
    check('4 a double click sends ONE note: action_id, the contact and the company as numbers', creates.length === 1 && creates[0].action_id === withAnna && creates[0].contact_id === anna && creates[0].company_id === companyId, JSON.stringify(creates));
    const first = await page.locator('#followupNotesList [data-action-note]').first().innerText();
    check('5 "Note added." and the new note is first in the list', first.includes(`${stamp} sales note`), first);
    const tied = (await call('GET', `notes-actions/note/get_all/?action_id=${withAnna}`)).json.data.totalCount;
    check('6 the server holds two notes tied to it', tied === 2, String(tied));
    await page.goto(`${BASE}/contact-detail?id=${anna}`);
    await page.waitForSelector('#contactTimeline #timelineList');
    check('7 the note is also in the contact\'s timeline', (await page.locator('#contactTimeline').innerText()).includes(`${stamp} sales note`));

    // a follow-up with no contact: the note is about the company
    await page.goto(`${BASE}/followup-detail?id=${forCompany}`);
    await page.waitForSelector('#followupNotesEmpty');
    check('8 a follow-up with no notes says so', /No note is tied/.test(await page.locator('#followupNotesEmpty').innerText()));
    await page.click('#followupAddNote');
    check('9 for a follow-up with no contact the note is about the company', (await page.locator('#actionNoteHeading').innerText()) === 'Note on this follow-up (about the company)');
    await page.fill('#noteForm #noteContent', `${stamp} company note`);
    await page.click('#noteForm #noteSave');
    await page.waitForSelector('#followupNotesList');
    const last = creates.at(-1);
    check('10 it sends action_id and no contact_id', last.action_id === forCompany && !('contact_id' in last), JSON.stringify(last));
    check('11 and lists it "about the company"', (await page.locator('#followupNotesList').innerText()).includes('about the company'));

    // stand-ins
    await page.route('**/api/v1/notes-actions/note/create/', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Validation Error', error: [{ action_id: ['No active action has this id'] }] }) }));
    await page.click('#followupAddNote');
    await page.fill('#noteForm #noteContent', `${stamp} refused`);
    await page.click('#noteForm #noteSave');
    await page.waitForSelector('#noteGone');
    check('12 SIM (stand-in 400, follow-up deleted meanwhile): "not found" warning, text kept, Save disabled', /follow-up or its contact was not found/.test(await page.locator('#noteGone').innerText())
      && (await page.inputValue('#noteForm #noteContent')) === `${stamp} refused` && await page.locator('#noteForm #noteSave').isDisabled());
    await page.unroute('**/api/v1/notes-actions/note/create/');
    await page.route('**/api/v1/notes-actions/note/get_all/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await page.reload();
    await page.waitForSelector('#followupNotesRetry');
    check('13 SIM (stand-in 500 on the list): a general error and "Try again", no server text', !/Traceback/.test(await page.locator('#followupNotes').innerText()));
    await page.unroute('**/api/v1/notes-actions/note/get_all/**');
    await page.click('#followupNotesRetry');
    await page.waitForSelector('#followupNotesList');
    check('14 "Try again" reads the list again', (await page.locator('#followupNotesList').innerText()).includes(`${stamp} company note`));
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
    await call('DELETE', `companies/company/delete/?company_id=${companyId}`);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
