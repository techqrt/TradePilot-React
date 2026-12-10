// UI smoke test for notes on the company timeline: Add note about the company itself (no contact) or one of its contacts, Edit and Delete
// of one's own notes there (notes-actions/note/create|update|delete). Sample database ONLY (port 8001): it creates a throwaway company
// ("CNUI...") with two contacts (one Do not contact) and a note by Sales, and deletes the company at the end.
// Run: . env9.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/company-notes-ui-smoke.cjs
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
let manager; let sales;
const call = async (method, p, body, token = manager) => {
  const response = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};

(async () => {
  manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  await pause(7000);
  sales = await login(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const stamp = `CNUI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Co` })).json.data.companyId;
  const zed = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Zed`, do_not_contact: true })).json.data.contactId;
  const anna = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Anna` })).json.data.contactId;
  const salesNote = (await call('POST', 'notes-actions/note/create/', { company_id: companyId, content: `${stamp} by sales` }, sales)).json.data.noteId;

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const writes = [];
    const contactReads = [];
    page.on('request', (r) => {
      const url = r.url();
      if (/\/notes-actions\/note\/(create|update|delete)\//.test(url)) writes.push({ method: r.method(), url, body: r.postData() });
      if (url.includes('/companies/contact/get_all/')) contactReads.push(new URL(url).searchParams);
    });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    const open = async () => {
      await page.goto(`${BASE}/company?id=${companyId}`);
      await page.waitForSelector('#companyTimeline #timelineList', { timeout: 15000 });
      await page.locator('#companyTimeline').scrollIntoViewIfNeeded();
    };
    await open();
    const card = '#companyTimeline';
    check('1 the company timeline has "Add note"; a note by someone else has no Edit or Delete', await page.locator(`${card} #timelineAddNote`).isEnabled()
      && await page.locator(`${card} [data-edit-note="${salesNote}"], ${card} [data-delete-note="${salesNote}"]`).count() === 0);

    const before = contactReads.length;
    await page.click(`${card} #timelineAddNote`);
    await page.waitForFunction(() => document.querySelectorAll('#noteAbout option').length === 3);
    const options = await page.$$eval('#noteAbout option', (els) => els.map((el) => [el.value, el.textContent]));
    const read = contactReads.slice(before);
    check('2 "About" starts on the company and lists its contacts by name, Do not contact marked; read once (company, 100, by name)',
      options[0][0] === '' && /The company/.test(options[0][1]) && options[1][1] === `${stamp} Anna` && options[2][1] === `${stamp} Zed (Do not contact)`
      && read.length === 1 && read[0].get('company_id') === String(companyId) && read[0].get('limit') === '100' && read[0].get('sort_by') === 'fullName', JSON.stringify(options));
    await page.fill('#noteContent', `${stamp} company note`);
    await page.locator('#noteSave').dblclick();
    await page.waitForSelector(`${card} #noteAddedNote`);
    await pause(500);
    const created = writes.filter((w) => w.url.includes('/note/create/'));
    const body1 = JSON.parse(created[0]?.body || '{}');
    check('3 a double click saves ONE note about the company: company_id and text, no contact_id', created.length === 1 && body1.company_id === companyId && !('contact_id' in body1) && body1.content === `${stamp} company note`, created.map((w) => w.body).join(' | '));
    const firstItem = page.locator(`${card} #timelineList [data-item-id]`).first();
    check('4 it is listed first, "About the company (no contact)", with "Note added."', /company note/.test(await firstItem.innerText()) && (await firstItem.locator('.timeline-about').innerText()).trim() === 'About the company (no contact)');
    const companyNoteId = Number(await firstItem.getAttribute('data-item-id'));

    await page.click(`${card} #timelineAddNote`);
    await page.waitForFunction(() => document.querySelectorAll('#noteAbout option').length === 3);
    check('5 the contacts are not read again for a second note', contactReads.length === before + 1);
    await page.selectOption('#noteAbout', String(anna));
    await page.selectOption('#noteType', 'CALL');
    await page.fill('#noteContent', `${stamp} about Anna`);
    await page.click('#noteSave');
    await page.waitForSelector(`${card} #noteAddedNote`);
    const body2 = JSON.parse(writes.filter((w) => w.url.includes('/note/create/')).at(-1).body);
    const top = page.locator(`${card} #timelineList [data-item-id]`).first();
    check('6 a note about a chosen contact sends that contact_id as a number and is listed "About <name>"', body2.contact_id === anna && body2.note_type === 'CALL' && (await top.locator('.timeline-about').innerText()).trim() === `About ${stamp} Anna`, JSON.stringify(body2));

    // edit the company note
    await page.click(`${card} [data-edit-note="${companyNoteId}"]`);
    await page.fill('#noteContent', `${stamp} company note, edited`);
    await page.click('#noteSave');
    await page.waitForSelector(`${card} .note-updated`);
    const upd = JSON.parse(writes.filter((w) => w.url.includes('/note/update/')).at(-1).body);
    check('7 Edit sends note_id, the new text and the version stamp, never a contact', upd.note_id === companyNoteId && upd.content === `${stamp} company note, edited` && typeof upd.expected_updated_at === 'string' && !('contact_id' in upd), JSON.stringify(upd));
    check('8 the edited note keeps "About the company (no contact)"', /edited/.test(await page.locator(`${card} [data-item-id="${companyNoteId}"]`).innerText()) && (await page.locator(`${card} [data-item-id="${companyNoteId}"] .timeline-about`).innerText()).trim() === 'About the company (no contact)');
    // delete it
    await page.click(`${card} [data-delete-note="${companyNoteId}"]`);
    await page.click('button:has-text("Yes, delete")');
    await page.waitForSelector(`${card} #noteDeletedNote`);
    const del = writes.filter((w) => w.url.includes('/note/delete/')).at(-1);
    check('9 Delete asks first, then sends DELETE ?note_id= and the note leaves the history', del.method === 'DELETE' && del.url.endsWith(`note_id=${companyNoteId}`) && await page.locator(`${card} [data-item-id="${companyNoteId}"]`).count() === 0, del.url);

    // contacts cannot be read: the note is about the company
    await open();
    await page.route('**/api/v1/companies/contact/get_all/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["boom"]}' }));
    await page.click(`${card} #timelineAddNote`);
    await page.waitForSelector('#noteAboutFailed');
    await page.fill('#noteContent', `${stamp} fallback`);
    await page.click('#noteSave');
    await page.waitForSelector(`${card} #noteAddedNote`);
    const body3 = JSON.parse(writes.filter((w) => w.url.includes('/note/create/')).at(-1).body);
    check('10 SIM (contacts read fails): it says the note will be about the company, and saves with no contact_id', !('contact_id' in body3));
    await page.unroute('**/api/v1/companies/contact/get_all/**');

    // contact page unchanged: no About choice, the contact is sent
    await page.goto(`${BASE}/contact-detail?id=${anna}`);
    await page.waitForSelector('#contactTimeline #timelineAddNote');
    await page.click('#contactTimeline #timelineAddNote');
    await page.waitForSelector('#noteContent');
    check('11 the contact page\'s Add note has no "About" choice', await page.locator('#noteAbout').count() === 0);
    await page.fill('#noteContent', `${stamp} from the contact page`);
    await page.click('#noteSave');
    await page.waitForSelector('#contactTimeline #noteAddedNote');
    const body4 = JSON.parse(writes.filter((w) => w.url.includes('/note/create/')).at(-1).body);
    check('12 and it still sends that contact', body4.contact_id === anna && body4.company_id === companyId, JSON.stringify(body4));
    const t = (await call('GET', `notes-actions/timeline/get_all/?company_id=${companyId}&kind=NOTE&limit=100`)).json.data.data;
    check('13 the server holds: the sales note, the Anna note, the fallback and the contact-page note (the deleted one gone)', t.length === 4 && !t.some((x) => x.id === companyNoteId), t.map((x) => `${x.id}:${x.contactId}`).join(','));
    check('14 nothing about Zed (Do not contact) was written', !t.some((x) => x.contactId === zed));
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
    await call('DELETE', `companies/company/delete/?company_id=${companyId}`);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
