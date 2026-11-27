// UI smoke test for editing a note on the contact page (PUT notes-actions/note/update/). Signs in as MANAGER and SALES.
// WRITES DATA: the suite CREATES its own throwaway companies ("SMOKE-<ts> note-edit-ui N") with contacts and notes, edits notes only there, and deletes
// the companies in a finally block (which hides everything under them). Companies, contacts, follow-ups and notes that existed before the run are
// compared afterwards. Ids go to $TP_SCRATCH/created-companies.txt. SIM = a labelled stand-in (the update request, and in one part the history, are
// intercepted and never reach the server): UI logic only.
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
const UPDATE = '**/api/v1/notes-actions/note/update/**';
const TIMELINE = '**/api/v1/notes-actions/timeline/get_all/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const MARKUP = 'line one\r\nline two <img src=x onerror=window.hacked=1> é ₹ 😀';

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const made = async (t, path, body, key) => { const r = await send(t, 'POST', path, body); const id = r.json.data?.[key]; if (!id) throw new Error(`could not create ${path}: ${JSON.stringify(r.json).slice(0, 300)}`); await sleep(60); return id; };
const noteById = async (id) => (await send(token, 'GET', `notes-actions/note/get/?note_id=${id}`)).json.data;
const facts = (n) => ({ content: n.content, noteType: n.noteType, verificationStatus: n.verificationStatus, contactId: n.contactId, createdAt: n.createdAt });
const snapshot = async () => {
  const out = {};
  for (const [name, path] of [['companies', 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc'], ['contacts', 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc'], ['followups', 'notes-actions/action/get_all/?limit=100'], ['notes', 'notes-actions/note/get_all/?limit=100']]) out[name] = (await send(token, 'GET', path)).json.data.data;
  return out;
};
function track(page) {
  const log = { puts: [], writes: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/') || r.method() === 'GET') return;
    log.writes.push(`${r.method()} ${u.pathname}`);
    if (u.pathname.endsWith('/note/update/')) log.puts.push({ method: r.method(), query: u.search, body: r.postData(), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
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
const row = (id) => `#timelineList > li[data-kind="NOTE"][data-item-id="${id}"]`;
const rowText = async (page, id) => (await page.locator(row(id)).innerText()).replace(/\n+/g, ' | ');
const noteText = (page, id) => page.locator(`${row(id)} .timeline-text`).innerText();
const start = async (page, id) => { await page.click(`[data-edit-note="${id}"]`); await page.waitForSelector(`${row(id)} #noteForm`); };
const saveDisabled = (page) => page.locator('#noteSave').isDisabled();
const saveOk = async (page, id) => { await page.click('#noteSave'); await page.waitForSelector(`${row(id)} .note-updated`, { timeout: 8000 }); };
const order = (page) => page.$$eval('#timelineList > li', (list) => list.map((li) => `${li.dataset.kind[0]}${li.dataset.itemId}`).join(' '));
const editable = (page) => page.$$eval('#contactTimeline [data-edit-note]', (list) => list.map((b) => Number(b.dataset.editNote)).sort((a, b) => a - b));
const controls = (page) => page.evaluate(() => ({ add: document.getElementById('timelineAddNote').disabled, kind: document.getElementById('timelineKind').disabled, order: document.getElementById('timelineOrder').disabled, pager: [...document.querySelectorAll('#contactTimeline button')].filter((b) => /^(Previous|Next)$/.test(b.textContent)).every((b) => b.disabled), edits: [...document.querySelectorAll('#contactTimeline [data-edit-note]')].every((b) => b.disabled) }));

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const before = await snapshot();
  console.log(`INFO  before the run: ${before.companies.length} companies, ${before.contacts.length} contacts, ${before.followups.length} follow-ups, ${before.notes.length} notes`);
  const mine = [];

  try {
    const company = async (n) => { const id = await made(token, 'companies/company/create/', { display_name: `SMOKE-${TS} note-edit-ui ${n}`, owner_id: manager.user.userId }, 'companyId'); mine.push(id); fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${id} ${new Date().toISOString()} note update UI test ${n}\n`); return id; };
    const A = await company(1); const B = await company(2);
    const name = (n) => `SMOKE-${TS} ${n}`;
    const contact = (companyId, n) => made(token, 'companies/contact/create/', { company_id: companyId, full_name: name(n) }, 'contactId');
    const C1 = await contact(A, 'Editor'); const C2 = await contact(A, 'Second'); const CB = await contact(B, 'Other');
    const note = (t, contactId, content, extra = {}, companyId = A) => made(t, 'notes-actions/note/create/', { company_id: companyId, contact_id: contactId, content, ...extra }, 'noteId');
    const oldest = await note(token, C1, 'the oldest note');
    for (let i = 1; i <= 7; i += 1) await made(token, 'notes-actions/action/create/', { company_id: A, contact_id: C1, action_type: 'OTHER', title: `filler ${i}` }, 'actionId');
    const main = await note(token, C1, 'first text');
    const marked = await note(token, C1, MARKUP);
    const conflicting = await note(token, C1, 'already conflicting', { verification_status: 'CONFLICTING' });
    const theirs = await note(sales.accessToken, C1, 'written by sales', { note_type: 'MEETING' });
    const reply = await note(token, C1, 'a reply', { parent_note_id: theirs });
    const doomed = await note(token, C2, 'will be deleted');
    const second = await note(token, C2, 'second contact note');
    const inB = await note(token, CB, 'company will vanish', {}, B);
    console.log(`INFO  throwaway companies #${mine.join(', #')}, editing contact #${C1}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await open(page, C1, name('Editor'));

    // ================= where the control is =================
    const mineOnPage = [main, marked, conflicting, reply].sort((a, b) => a - b);
    check('1  REAL: "Edit" is on the signed-in user\'s own notes only: not on the Sales note, not on follow-ups', JSON.stringify(await editable(page)) === JSON.stringify(mineOnPage) && (await page.locator('#timelineList > li[data-kind="ACTION"] [data-edit-note]').count()) === 0, (await editable(page)).join(','));

    // ================= open and close =================
    await start(page, main);
    const opened = { text: await page.inputValue('#noteContent'), type: await page.inputValue('#noteType'), conflicting: await page.isChecked('#noteConflicting'), disabled: await saveDisabled(page), label: await page.locator('#noteSave').innerText(), title: await page.getAttribute('#noteSave', 'title'), help: await page.locator('#noteHelp').innerText() };
    check('2  REAL: "Edit" opens the note\'s own text, type and mark; "Save changes" is disabled as nothing has changed; it says the earlier version cannot be shown; nothing sent', opened.text === 'first text' && opened.type === 'GENERAL' && !opened.conflicting && opened.disabled && opened.label === 'Save changes' && opened.title === 'Nothing has changed' && /cannot show the earlier version/.test(opened.help) && log.writes.length === 0, JSON.stringify(opened));
    const held = await controls(page);
    check('2  REAL: while a note is open, "Add note", the filters, the pages and the other Edit buttons are held', held.add && held.kind && held.order && held.pager && held.edits && (await page.locator('#noteForm').count()) === 1, JSON.stringify(held));
    await page.fill('#noteContent', '  first text  \n');
    const spaced = await saveDisabled(page);
    await page.fill('#noteContent', 'not saved'); await page.click('#noteCancel');
    const free = await controls(page);
    check('3  REAL: extra spaces are not a change; Cancel keeps the note and releases the controls; nothing sent', spaced && (await noteText(page, main)) === 'first text' && !free.add && !free.kind && !free.order && !free.edits && log.writes.length === 0, JSON.stringify(free));
    await start(page, main);
    check('3  REAL: opening it again starts from the stored text, not the discarded one', (await page.inputValue('#noteContent')) === 'first text');

    // ================= validation =================
    await page.fill('#noteContent', '   ');
    const enabled = !(await saveDisabled(page)); await page.click('#noteSave');
    const blank = await page.locator('#noteContentError').innerText();
    await page.fill('#noteContent', 'y'.repeat(5001)); await page.click('#noteSave');
    await page.waitForFunction(() => /at most/.test(document.querySelector('#noteContentError')?.textContent || ''));
    check('4  REAL: blanking the note or going over 5,000 characters is refused with a message; nothing sent', enabled && blank === 'Write the note.' && log.writes.length === 0);

    // ================= saving only what changed =================
    const stored = await noteById(main); const orderBefore = await order(page);
    log.puts.length = 0; log.writes.length = 0;
    await page.fill('#noteContent', '  edited text\nsecond line  '); await saveOk(page, main);
    let body = JSON.parse(log.puts[0]?.body || '{}');
    check('5  REAL: ONE PUT with a bearer token, no query string, and only note_id and the trimmed text', log.writes.length === 1 && log.puts[0].method === 'PUT' && log.puts[0].query === '' && log.puts[0].bearer && JSON.stringify(body) === JSON.stringify({ note_id: main, content: 'edited text\nsecond line' }), log.puts[0]?.body);
    let now = await noteById(main);
    check('5  REAL: the entry shows the new text and "Note updated.", stays where it was, and the server changed nothing else', (await noteText(page, main)) === 'edited text\nsecond line' && (await order(page)) === orderBefore && now.content === 'edited text\nsecond line' && JSON.stringify({ ...facts(now), content: '' }) === JSON.stringify({ ...facts(stored), content: '' }));
    log.puts.length = 0; await start(page, main); await page.selectOption('#noteType', 'OBJECTION');
    const hint = await page.locator('#noteSummaryHint').count(); await saveOk(page, main);
    body = JSON.parse(log.puts[0].body);
    check('6  REAL: changing only the type sends only the type', JSON.stringify(body) === JSON.stringify({ note_id: main, note_type: 'OBJECTION' }) && /Note · Objection/.test(await rowText(page, main)) && hint === 1 && (await noteById(main)).content === 'edited text\nsecond line');
    log.puts.length = 0; await start(page, main); await page.check('#noteConflicting'); await saveOk(page, main);
    const on = { body: log.puts[0].body, text: await rowText(page, main) };
    log.puts.length = 0; await start(page, main); const checked = await page.isChecked('#noteConflicting'); await page.uncheck('#noteConflicting'); await saveOk(page, main);
    check('6  REAL: marking and unmarking "Conflicting" sends only the status, and the badge follows', on.body === JSON.stringify({ note_id: main, verification_status: 'CONFLICTING' }) && /conflicting/i.test(on.text) && checked && log.puts[0].body === JSON.stringify({ note_id: main, verification_status: 'USER_PROVIDED' }) && /user.provided/i.test(await rowText(page, main)) && (await noteById(main)).verificationStatus === 'USER_PROVIDED');
    log.puts.length = 0; await start(page, conflicting); await page.fill('#noteContent', 'still conflicting, reworded'); await saveOk(page, conflicting);
    check('6  REAL: rewording a conflicting note keeps it conflicting (no status sent)', !('verification_status' in JSON.parse(log.puts[0].body)) && (await noteById(conflicting)).verificationStatus === 'CONFLICTING' && /conflicting/i.test(await rowText(page, conflicting)));

    await start(page, marked);
    const same = { disabled: await saveDisabled(page), lines: (await page.inputValue('#noteContent')).split('\n').length };
    await page.fill('#noteContent', `${await page.inputValue('#noteContent')} more`); await saveOk(page, marked);
    check('7  REAL: a stored two-line note opens unchanged; edited, it keeps its lines and markup stays text, never run', same.disabled && same.lines === 2 && (await noteText(page, marked)).split('\n').length === 2 && /<img src=x/.test(await noteText(page, marked)) && /more$/.test(await noteText(page, marked)) && (await page.locator('#contactTimeline img').count()) === 0 && !(await page.evaluate(() => window.hacked)));
    await start(page, reply); await page.fill('#noteContent', 'the reply, reworded'); await saveOk(page, reply);
    check('8  REAL: a reply can be edited and stays a reply', /Reply · General/.test(await rowText(page, reply)) && (await noteById(reply)).parentNoteId === theirs && (await page.locator('.note-updated').count()) === 1);

    await page.selectOption('#timelineKind', 'NOTE'); await settled(page); await page.selectOption('#timelineOrder', 'asc'); await settled(page);
    check('9  REAL: changing the view removes "Note updated."', (await page.locator('.note-updated').count()) === 0);
    await page.selectOption('#timelineKind', ''); await settled(page); await page.selectOption('#timelineOrder', 'desc'); await settled(page);
    await page.click('#contactTimeline button:has-text("Next")'); await settled(page);
    const page2 = await order(page);
    await start(page, oldest); await page.fill('#noteContent', 'the oldest note, edited'); await saveOk(page, oldest);
    check('9  REAL: editing on page 2 stays on page 2 with the same entries', (await order(page)) === page2 && /Showing 11–/.test(await page.locator('#timelineRange').innerText()) && (await noteText(page, oldest)) === 'the oldest note, edited');
    await page.reload(); await page.waitForSelector('#contactHeader'); await settled(page);
    check('10 REAL: after a reload the edits are still there', (await noteText(page, main)) === 'edited text\nsecond line' && (await noteText(page, reply)) === 'the reply, reworded');
    await go(page, `/company?id=${A}`); await page.waitForSelector('[data-engagement="objection"]', { timeout: 8000 });
    check('11 REAL: the note turned into an objection shows in the company\'s engagement summary', (await page.locator('[data-engagement="objection"] .engagement-value').innerText()) === 'edited text\nsecond line');

    await open(page, C1, name('Editor'));
    await page.click('#timelineAddNote');
    const adding = await page.$$eval('#contactTimeline [data-edit-note]', (list) => list.length > 0 && list.every((b) => b.disabled));
    await page.click('#noteCancel');
    check('12 REAL: while "Add note" is open no note can be edited', adding);
    await start(page, main); await page.fill('#noteContent', 'left behind');
    await open(page, C2, name('Second'));
    check('12 REAL: moving to another contact closes the editor and drops the unsent text', (await page.locator('#noteForm').count()) === 0 && (await noteById(main)).content === 'edited text\nsecond line');

    // ================= gone while editing =================
    await start(page, doomed); await page.fill('#noteContent', 'edited too late');
    await send(token, 'DELETE', `notes-actions/note/delete/?note_id=${doomed}`);
    await page.click('#noteSave'); await page.waitForSelector('#noteGone');
    check('13 REAL: the note deleted meanwhile: a clear message, the text kept, Save disabled, no red error', /note was not found/.test(await page.locator('#noteGone').innerText()) && (await page.inputValue('#noteContent')) === 'edited too late' && (await saveDisabled(page)) && (await page.locator('#noteForm .alert-danger').count()) === 0);
    await page.click('#noteReload'); await settled(page);
    check('13 REAL: "Reload the timeline" closes the editor and the note is gone; the others remain and can be edited', (await page.locator('#noteForm').count()) === 0 && (await page.locator(row(doomed)).count()) === 0 && (await page.locator(row(second)).count()) === 1 && !(await page.locator(`[data-edit-note="${second}"]`).isDisabled()));
    await open(page, CB, name('Other')); await start(page, inB); await page.fill('#noteContent', 'after the company went');
    await send(token, 'DELETE', `companies/company/delete/?company_id=${B}`);
    await page.click('#noteSave'); await page.waitForSelector('#noteGone');
    check('13 REAL: the company deleted meanwhile: the same', (await page.inputValue('#noteContent')) === 'after the company went' && (await saveDisabled(page)));

    // ================= SIM (no update request reaches the server) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(UPDATE, (r) => r.abort());
    const withUpdate = async (handler, fn) => { await page.route(UPDATE, handler); try { await fn(); } finally { await page.unroute(UPDATE, handler); } };
    await open(page, C1, name('Editor'));
    const kept = facts(await noteById(main));
    await start(page, main); await page.fill('#noteContent', 'stand-in text');
    const alert = '#noteForm .alert-danger';
    await withUpdate((r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ content: ['This field may not be blank.'] }] })), async () => {
      await page.click('#noteSave'); await page.waitForFunction(() => /may not be blank/.test(document.querySelector('#noteContentError')?.textContent || ''));
      check('14 SIM: a field error appears under the box and the text stays', (await page.inputValue('#noteContent')) === 'stand-in text' && (await page.locator(alert).count()) === 0);
    });
    const refusal = 'Only the author can change a note';
    await withUpdate((r) => r.fulfill(sim(403, { status: false, message: refusal, error: [refusal] })), async () => {
      await page.click('#noteSave'); await page.waitForSelector(alert);
      check('14 SIM: a 403 shows the server\'s message once', (await page.locator(alert).innerText()).trim() === refusal);
    });
    await withUpdate((r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: notes'] })), async () => {
      await page.click('#noteSave'); await page.waitForFunction(() => /Something went wrong/.test(document.querySelector('#noteForm .alert-danger')?.textContent || ''));
      check('14 SIM: a 500 shows a generic message, never the raw server text', !/no such table/.test(await page.content()));
    });
    await page.click('#noteSave'); await page.waitForSelector('#noteMaybeSaved');
    check('14 SIM: server unreachable: friendly message that says the change may already be saved', /Cannot reach the server/.test(await page.locator(alert).innerText()) && /change may already be saved/.test(await page.locator('#noteMaybeSaved').innerText()));
    let hits = 0;
    await withUpdate(async (r) => { hits += 1; await sleep(1500); await r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); }, async () => {
      await page.evaluate(() => { const b = document.getElementById('noteSave'); b.click(); b.click(); b.click(); });
      await page.waitForTimeout(300);
      const pending = { label: await page.locator('#noteSave').innerText(), save: await saveDisabled(page), cancel: await page.locator('#noteCancel').isDisabled(), text: (await page.locator('#noteContent').getAttribute('readonly')) !== null };
      await page.waitForTimeout(2000);
      check('15 SIM: three instant clicks send ONE request; while pending it reads "Saving…", buttons disabled, text locked', hits === 1 && pending.label === 'Saving…' && pending.save && pending.cancel && pending.text, `requests=${hits} ${JSON.stringify(pending)}`);
    });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1300);
    await page.locator('#noteForm').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => { const box = document.getElementById('noteForm').getBoundingClientRect(); return { right: Math.round(box.right), outside: [...document.querySelectorAll('#noteForm select, #noteForm textarea, #noteForm button')].filter((x) => x.getBoundingClientRect().right > box.right + 1).length, page: document.documentElement.scrollWidth, width: window.innerWidth }; });
    await page.locator(row(main)).screenshot({ path: `${SCRATCH}/note-edit-mobile.png` });
    check('15 SIM: at 375px the editor fits and the page does not scroll sideways', fits.right <= fits.width && fits.outside === 0 && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(700);
    await page.locator(row(main)).screenshot({ path: `${SCRATCH}/note-edit-desktop.png` });
    await page.click('#noteCancel');
    check('15 REAL: after all the stand-ins the stored note is unchanged', JSON.stringify(facts(await noteById(main))) === JSON.stringify(kept) && (await noteText(page, main)) === kept.content);

    // a VERIFIED note and a type this screen does not know (the API cannot produce either here)
    const blankRow = { actionType: null, channel: null, status: null, priority: null, outcome: null, dueAt: null, isOverdue: null, assignedToName: null, suggestionType: null, state: null, decisionReason: null, acceptedActionId: null, parentNoteId: null, companyId: A, contactId: C1, contactName: 'x', actorId: manager.user.userId, actorName: 'Manager', occurredAt: '2026-10-01T10:00:00Z' };
    const odd = [{ ...blankRow, kind: 'NOTE', id: 900001, title: 'GENERAL', noteType: 'GENERAL', content: 'verified note', verificationStatus: 'VERIFIED' }, { ...blankRow, kind: 'NOTE', id: 900002, title: 'RUMOUR', noteType: 'RUMOUR', content: 'unknown type', verificationStatus: 'USER_PROVIDED' }];
    const history = (r) => r.fulfill(sim(200, { status: true, message: 'Timeline fetched', data: { presentPage: 1, totalPage: 1, totalCount: 2, data: odd } }));
    await page.route(TIMELINE, history);
    await open(page, C2, name('Second'));
    const sent = [];
    await withUpdate(async (r) => { const b = JSON.parse(r.request().postData()); sent.push(b); const was = odd.find((x) => x.id === b.note_id); await r.fulfill(sim(200, { status: true, message: 'Note updated', data: { noteId: b.note_id, noteType: was.noteType, content: b.content, verificationStatus: was.verificationStatus } })); }, async () => {
      await start(page, 900001);
      const verified = !(await page.isChecked('#noteConflicting'));
      await page.fill('#noteContent', 'verified note, reworded'); await saveOk(page, 900001);
      check('16 SIM: rewording a Verified note sends only the text, and it still shows "Verified"', verified && JSON.stringify(sent[0]) === JSON.stringify({ note_id: 900001, content: 'verified note, reworded' }) && /verified/i.test(await rowText(page, 900001)), JSON.stringify(sent[0]));
      await start(page, 900002);
      const keptType = { value: await page.inputValue('#noteType'), disabled: await saveDisabled(page) };
      await page.fill('#noteContent', 'unknown type, reworded'); await saveOk(page, 900002);
      check('16 SIM: a note of an unrecognised type keeps it: shown as "Unknown", unchanged on opening, and not sent', keptType.value === 'RUMOUR' && keptType.disabled && JSON.stringify(sent[1]) === JSON.stringify({ note_id: 900002, content: 'unknown type, reworded' }) && !/RUMOUR/.test(await page.locator('#contactTimeline').innerText()), JSON.stringify(sent[1]));
    });
    await page.unroute(TIMELINE, history);
    await page.unroute(UPDATE);
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, C1, name('Editor'));
    check('17 REAL: SALES gets "Edit" on their own note only', JSON.stringify(await editable(page)) === JSON.stringify([theirs]), (await editable(page)).join(','));
    await start(page, theirs); await page.fill('#noteContent', 'sales reworded it'); await saveOk(page, theirs);
    check('17 REAL: and can save it, on a company that is not theirs', log.writes.length === 1 && (await noteById(theirs)).content === 'sales reworded it' && /by Sales/.test(await rowText(page, theirs)));
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    for (const id of mine) { const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted throwaway company #${id}`); }
  }

  const after = await snapshot();
  check('18 every company, contact, follow-up and note that existed before the run is IDENTICAL afterwards', JSON.stringify(after) === JSON.stringify(before), `${after.companies.length} companies, ${after.contacts.length} contacts, ${after.followups.length} follow-ups, ${after.notes.length} notes`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || /edited text|sales reworded/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('19 console never printed a password, a token or a note\'s text', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
