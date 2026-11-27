// UI smoke test for "Add note" on the contact page (POST notes-actions/note/create/). Signs in as MANAGER and SALES.
// WRITES DATA: the suite CREATES its own throwaway companies ("SMOKE-<ts> note-ui N") with contacts, writes notes only there, and deletes the companies
// in a finally block (which hides everything under them). Companies, contacts, follow-ups and notes that existed before the run are compared
// afterwards. Ids go to $TP_SCRATCH/created-companies.txt. SIM = a labelled stand-in (the create request is intercepted there and never reaches the
// server): UI logic only.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const CREATE = '**/api/v1/notes-actions/note/create/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const MARKUP = 'line one\nline two <img src=x onerror=window.hacked=1> é ₹ 😀';

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const made = async (path, body, key) => { const r = await send(token, 'POST', path, body); const id = r.json.data?.[key]; if (!id) throw new Error(`could not create ${path}: ${JSON.stringify(r.json).slice(0, 300)}`); await sleep(60); return id; };
const notesOf = async (companyId) => (await send(token, 'GET', `notes-actions/note/get_all/?company_id=${companyId}&limit=100`)).json.data?.data || [];
const noteById = async (id) => (await send(token, 'GET', `notes-actions/note/get/?note_id=${id}`)).json.data;
const history = async (contactId) => (await send(token, 'GET', `notes-actions/timeline/get_all/?contact_id=${contactId}&limit=10`)).json.data;
const snapshot = async () => {
  const out = {};
  for (const [name, path] of [['companies', 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc'], ['contacts', 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc'], ['followups', 'notes-actions/action/get_all/?limit=100'], ['notes', 'notes-actions/note/get_all/?limit=100']]) out[name] = (await send(token, 'GET', path)).json.data.data;
  return out;
};
function track(page) {
  const log = { posts: [], writes: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/') || r.method() === 'GET') return;
    log.writes.push(`${r.method()} ${u.pathname}`);
    if (u.pathname.endsWith('/note/create/')) log.posts.push({ method: r.method(), query: u.search, body: r.postData(), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
  });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const settled = async (page) => { await page.waitForTimeout(250); await page.waitForFunction(() => { const card = document.querySelector('#contactTimeline'); return card && !card.querySelector('[aria-busy="true"]') && !/Loading history/.test(card.textContent); }, null, { timeout: 9000 }); };
const open = async (page, id, name) => { await go(page, `/contact-detail?id=${id}`); await page.waitForFunction((n) => document.querySelector('#contactHeader h1')?.textContent === n, name, { timeout: 8000 }); await settled(page); };
const start = async (page) => { await page.click('#timelineAddNote'); await page.waitForSelector('#noteForm'); };
const write = async (page, text, { type, conflicting } = {}) => {
  if (type) await page.selectOption('#noteType', type);
  await page.fill('#noteContent', text);
  if (conflicting) await page.check('#noteConflicting');
};
const saveOk = async (page) => { await page.click('#noteSave'); await page.waitForSelector('#noteAddedNote', { timeout: 8000 }); await settled(page); };
const formCount = (page) => page.locator('#noteForm').count();
const contentError = (page) => page.locator('#noteContentError').innerText();
const first = (page) => page.locator('#timelineList > li').first();

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const before = await snapshot();
  console.log(`INFO  before the run: ${before.companies.length} companies, ${before.contacts.length} contacts, ${before.followups.length} follow-ups, ${before.notes.length} notes`);
  const mine = [];

  try {
    const company = async (n) => { const id = await made('companies/company/create/', { display_name: `SMOKE-${TS} note-ui ${n}`, owner_id: manager.user.userId }, 'companyId'); mine.push(id); fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${id} ${new Date().toISOString()} note create UI test ${n}\n`); return id; };
    const A = await company(1); const B = await company(2);
    const name = (n) => `SMOKE-${TS} ${n}`;
    const contact = (companyId, n, extra = {}) => made('companies/contact/create/', { company_id: companyId, full_name: name(n), ...extra }, 'contactId');
    const C1 = await contact(A, 'Writer'); const DNC = await contact(A, 'Quiet', { do_not_contact: true }); const GONE = await contact(A, 'Gone'); const CB = await contact(B, 'Other');
    for (let i = 1; i <= 11; i += 1) await made('notes-actions/action/create/', { company_id: A, contact_id: C1, action_type: 'OTHER', title: `filler ${i}` }, 'actionId');
    console.log(`INFO  throwaway companies #${mine.join(', #')}, writing contact #${C1}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await open(page, C1, name('Writer'));

    // ================= open and close =================
    await start(page);
    const form = { type: await page.inputValue('#noteType'), text: await page.inputValue('#noteContent'), conflicting: await page.isChecked('#noteConflicting'), focus: await page.evaluate(() => document.activeElement?.id), count: await page.locator('#noteCount').innerText(), button: await page.locator('#timelineAddNote').isDisabled(), types: await page.$$eval('#noteType option', (o) => o.map((x) => x.value)) };
    check('1  REAL: "Add note" opens an empty form (General, not conflicting, cursor in the text, 0 / 5,000), offers the 8 types and sends nothing', form.type === 'GENERAL' && form.text === '' && !form.conflicting && form.focus === 'noteContent' && form.count === '0 / 5,000' && form.button && form.types.length === 8 && log.writes.length === 0, JSON.stringify(form).slice(0, 200));
    check('1  REAL: it says notes are internal and that your own can be edited or deleted', /not sent to anyone/.test(await page.locator('#noteHelp').innerText()) && /edit or delete your own notes/.test(await page.locator('#noteHelp').innerText()));
    await write(page, 'thrown away'); await page.click('#noteCancel');
    const closed = (await formCount(page)) === 0; await start(page);
    check('2  REAL: Cancel closes the form without sending; opening it again starts empty', closed && (await page.inputValue('#noteContent')) === '' && log.writes.length === 0);

    // ================= validation =================
    await page.click('#noteSave');
    const empty = await contentError(page);
    await write(page, '   \n\t  '); await page.click('#noteSave');
    check('3  REAL: an empty or blank note is refused on the screen; nothing sent', empty === 'Write the note.' && (await contentError(page)) === 'Write the note.' && log.writes.length === 0);
    await write(page, 'y'.repeat(5001)); await page.click('#noteSave');
    await page.waitForFunction(() => /at most/.test(document.querySelector('#noteContentError')?.textContent || ''));
    const over = { error: await contentError(page), count: await page.locator('#noteCount').innerText(), red: await page.locator('#noteCount.text-danger').count() };
    await write(page, '😀'.repeat(5001)); await page.click('#noteSave');
    check('3  REAL: 5,001 characters are refused with a red counter (an emoji counts as one); nothing sent', /at most 5,000/.test(over.error) && over.count === '5,001 / 5,000' && over.red === 1 && (await page.locator('#noteCount').innerText()) === '5,001 / 5,000' && log.writes.length === 0, JSON.stringify(over));
    await write(page, `  ${'y'.repeat(5000)}  `);
    check('3  REAL: surrounding spaces are not counted', (await page.locator('#noteCount').innerText()) === '5,000 / 5,000');

    // ================= saving =================
    log.posts.length = 0; log.writes.length = 0;
    await write(page, `\n  ${MARKUP}  \n`); await saveOk(page);
    const body = JSON.parse(log.posts[0]?.body || '{}');
    check('4  REAL: ONE POST with a bearer token, no query string, numeric ids, the trimmed text and the type, and no status field', log.writes.length === 1 && log.posts[0].method === 'POST' && log.posts[0].query === '' && log.posts[0].bearer && JSON.stringify(Object.keys(body).sort()) === JSON.stringify(['company_id', 'contact_id', 'content', 'note_type']) && body.company_id === A && body.contact_id === C1 && body.content === MARKUP && body.note_type === 'GENERAL', JSON.stringify(body));
    const top = await first(page).innerText();
    const saved = await noteById(Number(await first(page).getAttribute('data-item-id')));
    check('4  REAL: the form closes, "Note added." shows, and the new note is on top with its badge and author; the server holds exactly that text', (await formCount(page)) === 0 && /Note · General/.test(top) && /user.provided/i.test(top) && /by Manager/.test(top) && saved.content === MARKUP && saved.contactId === C1 && saved.companyId === A);
    check('4  REAL: lines are kept and markup is shown as text, never run', (await first(page).locator('.timeline-text').innerText()) === MARKUP && (await page.locator('#contactTimeline img').count()) === 0 && !(await page.evaluate(() => window.hacked)));

    await page.selectOption('#timelineKind', 'ACTION'); await settled(page); await page.selectOption('#timelineOrder', 'asc'); await settled(page);
    await page.click('#contactTimeline button:has-text("Next")'); await settled(page);
    check('5  REAL: changing the view removes "Note added."', (await page.locator('#noteAddedNote').count()) === 0);
    await start(page);
    const plain = await page.locator('#noteSummaryHint').count();
    await page.selectOption('#noteType', 'OBJECTION');
    const hinted = await page.locator('#noteSummaryHint').count();
    await write(page, 'price is too high', { conflicting: true }); log.posts.length = 0; await saveOk(page);
    const second = JSON.parse(log.posts[0].body);
    check('5  REAL: the summary hint shows only for requirement, objection and sample feedback', plain === 0 && hinted === 1);
    check('5  REAL: an objection marked as contradicting is sent as OBJECTION and CONFLICTING', second.note_type === 'OBJECTION' && second.verification_status === 'CONFLICTING' && Object.keys(second).length === 5);
    check('5  REAL: saving from page 2 of a filtered, oldest-first view returns to all activity, newest first, page 1, with the new note on top', (await page.inputValue('#timelineKind')) === '' && (await page.inputValue('#timelineOrder')) === 'desc' && /Showing 1–10 of 13/.test(await page.locator('#timelineRange').innerText()) && /Note · Objection/.test(await first(page).innerText()) && /conflicting/i.test(await first(page).innerText()));
    await start(page); await write(page, '😀'.repeat(5000), { type: 'MEETING' }); await saveOk(page);
    const long = await noteById(Number(await first(page).getAttribute('data-item-id')));
    check('6  REAL: 5,000 emoji are saved intact', [...long.content].length === 5000 && long.noteType === 'MEETING');
    await page.reload(); await page.waitForSelector('#contactHeader'); await settled(page);
    check('6  REAL: after a reload the notes are still there', /Showing 1–10 of 14/.test(await page.locator('#timelineRange').innerText()) && (await page.locator('#noteAddedNote').count()) === 0);
    await go(page, `/company?id=${A}`); await page.waitForSelector('[data-engagement="objection"]', { timeout: 8000 });
    check('7  REAL: the objection written here appears in the company\'s engagement summary', (await page.locator('[data-engagement="objection"] .engagement-value').innerText()) === 'price is too high');

    // ================= do not contact, switching =================
    await open(page, DNC, name('Quiet'));
    log.writes.length = 0; await start(page); await write(page, 'asked us not to call'); await saveOk(page);
    check('8  REAL: an internal note can be written about a Do-not-contact person, and nothing else is sent', log.writes.length === 1 && (await history(DNC)).totalCount === 1);
    await start(page); await write(page, 'left behind');
    await open(page, C1, name('Writer'));
    check('9  REAL: moving to another contact closes the form and drops the unsent text', (await formCount(page)) === 0 && (await page.locator('#noteAddedNote').count()) === 0 && (await history(DNC)).totalCount === 1);

    // ================= gone while writing =================
    await open(page, GONE, name('Gone')); await start(page); await write(page, 'written too late');
    await send(token, 'DELETE', `companies/contact/delete/?contact_id=${GONE}`);
    await page.click('#noteSave'); await page.waitForSelector('#noteGone');
    check('10 REAL: the contact deleted meanwhile: a clear message, the text is kept, Save is disabled and nothing was stored', (await page.inputValue('#noteContent')) === 'written too late' && (await page.locator('#noteSave').isDisabled()) && (await notesOf(A)).every((n) => n.content !== 'written too late') && (await page.locator('#noteForm .alert-danger').count()) === 0);
    await open(page, CB, name('Other')); await start(page); await write(page, 'company vanished');
    await send(token, 'DELETE', `companies/company/delete/?company_id=${B}`);
    await page.click('#noteSave'); await page.waitForSelector('#noteGone');
    check('10 REAL: the company deleted meanwhile: the same', (await page.inputValue('#noteContent')) === 'company vanished' && (await page.locator('#noteSave').isDisabled()));

    // ================= SIM (no create request reaches the server) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(CREATE, (r) => r.abort());
    const withCreate = async (handler, fn) => { await page.route(CREATE, handler); try { await fn(); } finally { await page.unroute(CREATE, handler); } };
    await open(page, C1, name('Writer'));
    const count0 = (await history(C1)).totalCount;
    await start(page); await write(page, 'stand-in text');
    const alert = '#noteForm .alert-danger';
    await withCreate((r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ content: ['This field may not be blank.'] }] })), async () => {
      await page.click('#noteSave'); await page.waitForFunction(() => /may not be blank/.test(document.querySelector('#noteContentError')?.textContent || ''));
      check('11 SIM: a field error for the text appears under the box, the text stays', (await page.locator('#noteContent.is-invalid').count()) === 1 && (await page.inputValue('#noteContent')) === 'stand-in text' && (await page.locator(alert).count()) === 0);
    });
    await withCreate((r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ note_type: ['"GENERAL" is not a valid choice.'] }] })), async () => {
      await page.click('#noteSave'); await page.waitForSelector('#noteType.is-invalid');
      check('11 SIM: a field error for the type appears under the type', /not a valid choice/.test(await page.locator('#noteForm').innerText()));
    });
    const refusal = 'You do not have permission to perform this action.';
    await withCreate((r) => r.fulfill(sim(403, { status: false, message: refusal, error: [refusal] })), async () => {
      await page.click('#noteSave'); await page.waitForSelector(alert);
      check('11 SIM: a 403 shows the server\'s readable message once', (await page.locator(alert).innerText()).trim() === refusal && (await page.locator('#noteMaybeSaved').count()) === 0);
    });
    await withCreate((r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: notes'] })), async () => {
      await page.click('#noteSave'); await page.waitForFunction(() => /Something went wrong/.test(document.querySelector('#noteForm .alert-danger')?.textContent || ''));
      check('11 SIM: a 500 shows a generic message, never the raw server text', !/no such table/.test(await page.content()) && (await page.inputValue('#noteContent')) === 'stand-in text');
    });
    await page.click('#noteSave'); await page.waitForSelector('#noteMaybeSaved');
    check('11 SIM: server unreachable: friendly message that warns the note may already be saved', /Cannot reach the server/.test(await page.locator(alert).innerText()) && /check the timeline before saving it again/.test(await page.locator('#noteMaybeSaved').innerText()));
    let hits = 0;
    await withCreate(async (r) => { hits += 1; await sleep(1500); await r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); }, async () => {
      await page.evaluate(() => { const b = document.getElementById('noteSave'); b.click(); b.click(); b.click(); });
      await page.waitForTimeout(300);
      const pending = { label: await page.locator('#noteSave').innerText(), save: await page.locator('#noteSave').isDisabled(), cancel: await page.locator('#noteCancel').isDisabled(), text: await page.locator('#noteContent').getAttribute('readonly') !== null };
      await page.waitForTimeout(2000);
      check('12 SIM: three instant clicks send ONE request; while pending it reads "Saving…", the buttons are disabled and the text is locked', hits === 1 && pending.label === 'Saving…' && pending.save && pending.cancel && pending.text, `requests=${hits} ${JSON.stringify(pending)}`);
    });
    await page.screenshot({ path: `${SCRATCH}/note-form-desktop.png` });
    await page.locator('#noteForm').screenshot({ path: `${SCRATCH}/note-form-desktop.png` });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1300);
    await page.selectOption('#noteType', 'SAMPLE_FEEDBACK'); await page.locator('#noteForm').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => { const box = document.getElementById('noteForm').getBoundingClientRect(); return { right: Math.round(box.right), outside: [...document.querySelectorAll('#noteForm select, #noteForm textarea, #noteForm button')].filter((x) => x.getBoundingClientRect().right > box.right + 1).length, page: document.documentElement.scrollWidth, width: window.innerWidth }; });
    await page.locator('#noteForm').screenshot({ path: `${SCRATCH}/note-form-mobile.png` });
    check('12 SIM: at 375px the form fits and the page does not scroll sideways', fits.right <= fits.width && fits.outside === 0 && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(600);
    await page.click('#noteCancel');
    check('12 REAL: after all the stand-ins nothing new was stored', (await history(C1)).totalCount === count0);
    await page.unroute(CREATE);
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, C1, name('Writer'));
    await start(page); await write(page, 'written by the sales user', { type: 'CALL' }); await saveOk(page);
    check('13 REAL: a SALES user can write a note on a company that is not theirs, and is named as its author', log.writes.length === 1 && /Note · Call/.test(await first(page).innerText()) && /by Sales/.test(await first(page).innerText()));
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    for (const id of mine) { const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted throwaway company #${id}`); }
  }

  const after = await snapshot();
  check('14 every company, contact, follow-up and note that existed before the run is IDENTICAL afterwards', JSON.stringify(after) === JSON.stringify(before), `${after.companies.length} companies, ${after.contacts.length} contacts, ${after.followups.length} follow-ups, ${after.notes.length} notes`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || /price is too high|asked us not to call/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('15 console never printed a password, a token or a note\'s text', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
