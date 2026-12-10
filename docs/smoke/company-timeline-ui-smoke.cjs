// UI smoke test for the company timeline on the company page (GET notes-actions/timeline/get_all/?company_id=), read-only, and a check that
// the contact page's history still works as before. Sample database ONLY (port 8001): it creates a throwaway company ("CTLUI...") with two
// contacts, notes with and without a contact and follow-ups, deletes one contact, and deletes the company at the end.
// Run: . env9.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/company-timeline-ui-smoke.cjs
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
  const stamp = `CTLUI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Co` })).json.data.companyId;
  const anna = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Anna` })).json.data.contactId;
  const ben = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Ben` })).json.data.contactId;
  const note = async (content, contactId) => (await call('POST', 'notes-actions/note/create/', { company_id: companyId, content, ...(contactId ? { contact_id: contactId } : {}) })).json.data.noteId;
  const companyNote = await note(`${stamp} company only`);
  const annaNote = await note(`${stamp} about Anna`, anna);
  const benNote = await note(`${stamp} about Ben`, ben);
  await call('POST', 'notes-actions/action/create/', { company_id: companyId, action_type: 'FOLLOW_UP', title: `${stamp} company follow-up` });
  for (let i = 1; i <= 8; i += 1) await note(`${stamp} extra ${i}`, i % 2 ? anna : null);
  await call('DELETE', `companies/contact/delete/?contact_id=${ben}`);
  const truth = (await call('GET', `notes-actions/timeline/get_all/?company_id=${companyId}&limit=100`)).json.data;
  console.log('company', companyId, 'items', truth.totalCount);

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1200 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const reads = [];
    page.on('request', (r) => { if (r.url().includes('/timeline/get_all/')) reads.push(new URL(r.url()).searchParams); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto(`${BASE}/company?id=${companyId}`);
    await page.waitForSelector('#companyTimeline #timelineList', { timeout: 15000 });
    await page.locator('#companyTimeline').scrollIntoViewIfNeeded();
    const first = reads[0];
    check('1 the company page asks for the company\'s history only (company_id, no contact_id), newest first, page 1, 10 a page',
      first.get('company_id') === String(companyId) && !first.has('contact_id') && first.get('sort_order') === 'desc' && first.get('page_num') === '1' && first.get('limit') === '10', String(first));
    check('2 it sits inside the company sections, after the engagement summary', await page.evaluate(() => {
      const t = document.querySelector('#companyTimeline'); const e = document.querySelector('#companyEngagementRoot');
      return Boolean(t?.closest('#companySections')) && Boolean(e) && Boolean(e.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING);
    }));
    const ids = await page.$$eval('#companyTimeline #timelineList [data-item-id]', (els) => els.map((el) => `${el.dataset.kind}-${el.dataset.itemId}`));
    check('3 the first ten items in the server\'s order', JSON.stringify(ids) === JSON.stringify(truth.data.slice(0, 10).map((x) => `${x.kind}-${x.id}`)), ids.join(','));
    check('4 title and description name the company and its contacts', /Company timeline/.test(await page.locator('#companyTimeline').innerText()) && /all its contacts/.test(await page.locator('#companyTimeline').innerText()));
    check('5 the company history offers Add note and Edit/Delete on the signed-in user\'s own notes (since 2026-12-10; company-notes-ui-smoke tests them)', await page.locator('#companyTimeline #timelineAddNote').count() === 1 && await page.locator("#companyTimeline [data-edit-note]").count() > 0);
    await page.selectOption('#companyTimeline #timelineOrder', 'asc');
    await page.waitForFunction((id) => document.querySelector('#companyTimeline #timelineList [data-item-id]')?.dataset.itemId === String(id), companyNote);
    const about = async (id) => (await page.locator(`#companyTimeline [data-kind="NOTE"][data-item-id="${id}"] .timeline-about`).innerText()).trim();
    check('6 "Oldest first" sends sort_order=asc from page 1', reads.at(-1).get('sort_order') === 'asc' && reads.at(-1).get('page_num') === '1');
    check('7 an item with no contact says "About the company (no contact)"', (await about(companyNote)) === 'About the company (no contact)', await about(companyNote));
    const annaLink = await page.locator(`#companyTimeline [data-kind="NOTE"][data-item-id="${annaNote}"] .timeline-about a`).getAttribute('href');
    check('8 an item about a contact names them and links to their page', (await about(annaNote)) === `About ${stamp} Anna` && annaLink === `/contact-detail?id=${anna}`, `${await about(annaNote)} ${annaLink}`);
    check('9 a removed contact\'s item stays, with their name', (await about(benNote)) === `About ${stamp} Ben`, await about(benNote));
    await page.click('#companyTimeline button:has-text("Next")');
    await page.waitForFunction(() => /11–/.test(document.querySelector('#companyTimeline #timelineRange')?.textContent || ''));
    check('10 Next shows page 2', reads.at(-1).get('page_num') === '2' && (await page.locator('#companyTimeline #timelineRange').innerText()).includes(`of ${truth.totalCount}`));
    await page.selectOption('#companyTimeline #timelineKind', 'ACTION');
    await page.waitForFunction(() => document.querySelectorAll('#companyTimeline #timelineList [data-item-id]').length === 1);
    check('11 "Follow-ups" sends kind=ACTION from page 1 and shows the company\'s follow-up', reads.at(-1).get('kind') === 'ACTION' && reads.at(-1).get('page_num') === '1' && /company follow-up/.test(await page.locator('#companyTimeline #timelineList').innerText()));
    await page.route('**/api/v1/notes-actions/timeline/get_all/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'x', error: ['Traceback secret'] }) }));
    await page.selectOption('#companyTimeline #timelineKind', 'NOTE');
    await page.waitForSelector('#companyTimeline #timelineRetry');
    check('12 SIM (stand-in 500): a general error and "Try again", no server text', !/Traceback/.test(await page.locator('#companyTimeline').innerText()));
    await page.unroute('**/api/v1/notes-actions/timeline/get_all/**');
    await page.click('#companyTimeline #timelineRetry');
    await page.waitForFunction(() => document.querySelectorAll('#companyTimeline #timelineList [data-kind="NOTE"]').length > 0);
    check('13 "Try again" reads it again', reads.at(-1).get('kind') === 'NOTE');

    // the contact page is unchanged: own history, Add note, Edit and Delete on own notes, no "About" lines
    await page.goto(`${BASE}/contact-detail?id=${anna}`);
    await page.waitForSelector('#contactTimeline #timelineList');
    const contactRead = reads.at(-1);
    check('14 the contact page still asks with contact_id only', contactRead.get('contact_id') === String(anna) && !contactRead.has('company_id'), String(contactRead));
    check('15 the contact page still has Add note and Edit/Delete on own notes, and no "About" lines',
      await page.locator('#contactTimeline #timelineAddNote').count() === 1 && await page.locator(`#contactTimeline [data-edit-note="${annaNote}"]`).count() === 1 && await page.locator('#contactTimeline .timeline-about').count() === 0);
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
    await call('DELETE', `companies/company/delete/?company_id=${companyId}`);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
