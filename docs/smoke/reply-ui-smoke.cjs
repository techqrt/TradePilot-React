// UI smoke test for replies to notes (POST notes-actions/note/create/ with parent_note_id, GET note/get_all/?parent_note_id=) on the contact
// page and the company timeline. Sample database ONLY (port 8001): it creates a throwaway company ("RPUI...") with a contact, a note by the
// manager, a note by Sales and a company-only note, and deletes the company at the end.
// Run: . env9.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/reply-ui-smoke.cjs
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
  const managerName = (await call('GET', 'auth/me/')).json.data.name;
  const stamp = `RPUI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Co` })).json.data.companyId;
  const anna = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Anna` })).json.data.contactId;
  const note = async (body, token = manager) => (await call('POST', 'notes-actions/note/create/', { company_id: companyId, ...body }, token)).json.data.noteId;
  const own = await note({ contact_id: anna, content: `${stamp} manager note`, note_type: 'CALL' });
  const bySales = await note({ contact_id: anna, content: `${stamp} sales note` }, sales);
  const companyOnly = await note({ content: `${stamp} company note` });

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const creates = [];
    const threads = [];
    page.on('request', (r) => {
      if (r.url().includes('/notes-actions/note/create/')) creates.push(JSON.parse(r.postData() || '{}'));
      if (r.url().includes('/notes-actions/note/get_all/')) threads.push(new URL(r.url()).searchParams);
    });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto(`${BASE}/contact-detail?id=${anna}`);
    await page.waitForSelector('#contactTimeline #timelineList');
    const tl = '#contactTimeline';
    check('1 every top-level note has Reply, also someone else\'s (which has no Edit)', await page.locator(`${tl} [data-reply-note="${own}"]`).count() === 1
      && await page.locator(`${tl} [data-reply-note="${bySales}"]`).count() === 1 && await page.locator(`${tl} [data-edit-note="${bySales}"]`).count() === 0);

    await page.click(`${tl} [data-reply-note="${bySales}"]`);
    await page.waitForSelector('#replyForm');
    check('2 the reply form says what it answers and who it is about', (await page.locator('#replyHeading').innerText()) === `Reply to this note (about ${stamp} Anna)`);
    check('3 while it is open, other Reply/Edit buttons and Add note are held', await page.locator(`${tl} [data-reply-note="${own}"]`).isDisabled() && await page.locator(`${tl} #timelineAddNote`).isDisabled());
    await page.fill('#replyForm #noteContent', `${stamp} reply one`);
    await page.locator('#replyForm #noteSave').dblclick();
    await page.waitForSelector(`${tl} #noteRepliedNote`);
    await pause(500);
    check('4 a double click sends ONE reply: parent_note_id, the note\'s contact and the company as numbers', creates.length === 1 && creates[0].parent_note_id === bySales && creates[0].contact_id === anna && creates[0].company_id === companyId, JSON.stringify(creates));
    const parentRow = page.locator(`${tl} [data-kind="NOTE"][data-item-id="${bySales}"]`);
    check('5 the answered note now says "1 reply" and offers "Show the reply"', /1 reply/.test(await parentRow.innerText()) && await parentRow.locator(`[data-thread-toggle="${bySales}"]`).innerText() === 'Show the reply');
    const replyId = (await call('GET', `notes-actions/note/get_all/?parent_note_id=${bySales}`)).json.data.data[0].noteId;
    const replyRow = page.locator(`${tl} [data-kind="NOTE"][data-item-id="${replyId}"]`);
    check('6 the reply is also its own entry on the contact\'s history, marked "Reply", with Edit (own) and no Reply (one level only)',
      /^Reply/.test((await replyRow.locator('b').first().innerText()).trim()) && await replyRow.locator(`[data-edit-note="${replyId}"]`).count() === 1 && await replyRow.locator('[data-reply-note]').count() === 0);
    await parentRow.locator(`[data-thread-toggle="${bySales}"]`).click();
    await page.waitForSelector(`[data-thread-list="${bySales}"] [data-reply-id="${replyId}"]`);
    const t = threads.at(-1);
    check('7 "Show the reply" reads that thread oldest first and shows text, author and contact',
      t.get('parent_note_id') === String(bySales) && t.get('sort_by') === 'createdAt' && t.get('sort_order') === 'asc'
      && (await page.locator(`[data-reply-id="${replyId}"]`).innerText()).includes(`by ${managerName}`) && (await page.locator(`[data-reply-id="${replyId}"]`).innerText()).includes(`about ${stamp} Anna`), String(t));

    // stand-ins
    await page.route('**/api/v1/notes-actions/note/create/', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Conflict', error: ['Replies go one level deep: reply to the original note instead'] }) }));
    await page.click(`${tl} [data-reply-note="${own}"]`);
    await page.fill('#replyForm #noteContent', `${stamp} refused`);
    await page.click('#replyForm #noteSave');
    await page.waitForSelector('#replyForm .alert');
    check('8 SIM (stand-in 409): the server\'s reason is shown and the text stays', /one level deep/.test(await page.locator('#replyForm').innerText()) && (await page.inputValue('#replyForm #noteContent')) === `${stamp} refused`);
    await page.unroute('**/api/v1/notes-actions/note/create/');
    await page.click('#replyForm #noteCancel');
    check('9 Cancel closes the form; nothing was saved by the refused try', await page.locator('#replyForm').count() === 0
      && (await call('GET', `notes-actions/note/get_all/?parent_note_id=${own}`)).json.data.totalCount === 0);
    await page.route('**/api/v1/notes-actions/note/get_all/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await page.reload(); await page.waitForSelector(`${tl} [data-thread-toggle="${bySales}"]`);
    await page.click(`${tl} [data-thread-toggle="${bySales}"]`);
    await page.waitForSelector(`[data-thread-retry="${bySales}"]`);
    check('10 SIM (stand-in 500 on the thread): a general error and "Try again", no server text', !/Traceback/.test(await page.locator(`[data-thread="${bySales}"]`).innerText()));
    await page.unroute('**/api/v1/notes-actions/note/get_all/**');
    await page.click(`[data-thread-retry="${bySales}"]`);
    await page.waitForSelector(`[data-reply-id="${replyId}"]`);
    check('11 "Try again" reads the thread', true);

    // company timeline: a reply to a company-only note has no contact
    await page.goto(`${BASE}/company?id=${companyId}`);
    await page.waitForSelector('#companyTimeline #timelineList', { timeout: 15000 });
    await page.locator('#companyTimeline').scrollIntoViewIfNeeded();
    await page.click(`#companyTimeline [data-reply-note="${companyOnly}"]`);
    check('12 on the company timeline, a reply to a company note names no contact', (await page.locator('#replyHeading').innerText()) === 'Reply to this note' && await page.locator('#noteAbout').count() === 0);
    await page.fill('#replyForm #noteContent', `${stamp} company reply`);
    await page.click('#replyForm #noteSave');
    await page.waitForSelector('#companyTimeline #noteRepliedNote');
    const last = creates.at(-1);
    check('13 it sends parent_note_id and no contact_id', last.parent_note_id === companyOnly && !('contact_id' in last), JSON.stringify(last));
    const server = (await call('GET', `notes-actions/note/get/?note_id=${companyOnly}`)).json.data.replyCount;
    check('14 the server counts it (1 reply)', server === 1, String(server));
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
    await call('DELETE', `companies/company/delete/?company_id=${companyId}`);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
