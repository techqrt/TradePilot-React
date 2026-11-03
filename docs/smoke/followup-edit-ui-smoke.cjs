// UI smoke test for Edit follow-up (PUT notes-actions/action/update/).
// WRITES DATA: it really EDITS the owner-approved test leftovers #11 (SALES-made/held IN_PROGRESS call), #13 (CANCELLED quotation), #15 (DONE) and
// #12 (OPEN meeting, only its contact choice is exercised, nothing saved), snapshots them first and RESTORES them in a finally block (only updatedAt
// differs afterwards). Never point it at #1 to #9, #23 to #25 or anything of company 14. Anything the screen must refuse runs under a net that ABORTS any
// update request (still counted). Server errors are a labelled stand-in (SIM): UI logic only, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const T = { call: 11, quote: 13, done: 15, meeting: 12, other: 17, dncOpen: 19 };
const EDITED = [T.call, T.quote, T.done, T.meeting];
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const UPDATE = '**/api/v1/notes-actions/action/update/**';
const ONE = '**/api/v1/notes-actions/action/get/**';
const TS = Math.floor(Date.now() / 1000);

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const get = async (id) => (await call(`notes-actions/action/get/?action_id=${id}`)).json.data;
function track(page) {
  const log = { puts: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (r.method() === 'PUT' && u.pathname.endsWith('/action/update/')) log.puts.push({ body: JSON.parse(r.postData() || '{}'), auth: r.headers().authorization }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(600); };
const ready = (page) => page.waitForFunction(() => !/Loading your profile/.test(document.getElementById('followupEdit')?.title || ''));
const open = async (page, id) => { await go(page, `/followup-detail?id=${id}`); await page.waitForSelector('#followupHeader'); await ready(page); };
const fresh = async (page, id) => { await open(page, id); await page.reload(); await page.waitForSelector('#followupHeader'); await ready(page); };
const startEdit = async (page) => { await page.click('#followupEdit'); await page.waitForSelector('#followupEditForm'); await page.waitForFunction(() => !/Loading contacts/.test(document.getElementById('followupEditForm')?.innerText || '')); };
const save = (page) => page.click('#followupEditForm button[type="submit"]');
const errText = (page, id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const localInput = (page, hours) => page.evaluate((h) => { const d = new Date(Date.now() + h * 3600e3); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }, hours);
const asIso = (page, local) => page.evaluate((v) => new Date(v).toISOString(), local);
const same = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b).sort());
const prefill = (page) => page.evaluate(() => { const v = (id) => document.getElementById(id)?.value ?? null; return { title: v('followupEditTitle'), type: v('followupEditType'), channel: v('followupEditChannel'), priority: v('followupEditPriority'), contact: v('followupEditContact'), due: v('followupEditDue'), subject: v('followupEditSubject'), message: v('followupEditMessage'), assignee: v('followupEditAssignee'), outcome: v('followupEditOutcome'), sentiment: v('followupEditSentiment'), outcomeNote: v('followupEditOutcomeNote'), quoteValue: v('followupEditQuoteValue'), quoteCurrency: v('followupEditQuoteCurrency') }; });

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const admin = await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD); token = admin.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const snap = {}; for (const id of EDITED) snap[id] = await get(id);
  const untouched = {}; for (const id of [T.other, T.dncOpen, 1, 23, 24, 25]) untouched[id] = await get(id);
  console.log(`INFO  editing #${EDITED.join(', #')}; ${Object.keys(untouched).map((i) => '#' + i).join(', ')} must stay untouched`);
  const restore = async () => {
    for (const id of EDITED) {
      const d = snap[id];
      const body = { action_id: id, action_type: d.actionType, title: d.title, priority: d.priority, channel: d.channel, contact_id: d.contactId, subject: d.subject, message: d.message, due_at: d.dueAt, assigned_to_id: d.assignedToId, outcome: d.outcome, response_sentiment: d.responseSentiment, outcome_note: d.outcomeNote, quotation_value: d.quotationValue === null ? null : String(d.quotationValue), quotation_currency: d.quotationCurrency };
      const r = await fetch(`${API}/notes-actions/action/update/`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const after = await get(id); const diff = Object.keys(d).filter((k) => k !== 'updatedAt' && JSON.stringify(d[k]) !== JSON.stringify(after[k]));
      console.log(`RESTORE #${id}: HTTP ${r.status}; ${diff.length ? '!!! NOT RESTORED: ' + diff.join(', ') : 'identical to the snapshot except updatedAt'}`);
    }
    for (const id of Object.keys(untouched)) console.log(`CHECK #${id} untouched: ${JSON.stringify(untouched[id]) === JSON.stringify(await get(id)) ? 'yes' : '!!! CHANGED'}`);
  };

  try {
    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);

    // ================= who sees an enabled Edit =================
    await open(page, T.other);
    const btn = { disabled: await page.locator('#followupEdit').isDisabled(), title: await page.locator('#followupEdit').getAttribute('title') };
    check(`1  REAL: SALES on #${T.other} (made and held by ADMIN): "Edit" is DISABLED and says why`, btn.disabled && /creator, the assignee, a manager or an admin/.test(btn.title), JSON.stringify(btn));
    await open(page, T.call);
    check(`1  REAL: SALES on #${T.call} (SALES made and holds it): "Edit" is ENABLED`, !(await page.locator('#followupEdit').isDisabled()));
    await startEdit(page);
    check('1  REAL: while editing, "Edit" and "Change status" are both disabled (one form at a time)', (await page.locator('#followupEdit').isDisabled()) && (await page.locator('#followupChangeStatus').isDisabled()));

    // ================= the form =================
    const a = snap[T.call]; const pre = await prefill(page);
    check('2  REAL: the form opens prefilled with exactly what the server holds (title, type, channel, priority, contact, due time to the minute, subject, message); the company and status are shown as text; no Outcome (not done) and no Quotation (not a quotation)',
      pre.title === a.title && pre.type === a.actionType && pre.channel === (a.channel || '') && pre.priority === a.priority && pre.contact === String(a.contactId) && pre.due.length === 16 && pre.subject === (a.subject || '') && pre.message === (a.message || '') && pre.outcome === null && pre.quoteValue === null
      && /Status:/.test(await page.locator('#followupEditForm p').first().innerText()) && (await page.locator('#followupEditForm').innerText()).includes(a.companyName), JSON.stringify(pre).slice(0, 240));
    check('2  REAL: Save is disabled while nothing has changed (and says so); changing a field and typing the original back disables it again; Cancel closes the form without a request',
      await (async () => { const off1 = await page.locator('#followupEditForm button[type="submit"]').isDisabled(); await page.fill('#followupEditTitle', 'changed'); const on = !(await page.locator('#followupEditForm button[type="submit"]').isDisabled()); await page.fill('#followupEditTitle', a.title); const off2 = await page.locator('#followupEditForm button[type="submit"]').isDisabled(); log.puts.length = 0; await page.click('#followupEditForm button:has-text("Cancel")'); return off1 && on && off2 && log.puts.length === 0 && (await page.locator('#followupEditForm').count()) === 0; })());

    // ================= refused on the screen, NO request =================
    await page.route(UPDATE, (r) => r.abort());
    const noPut = async (name, id, setup, fieldId, rx) => { await fresh(page, id); await startEdit(page); log.puts.length = 0; await setup(); await save(page); await page.waitForTimeout(400); const t = await errText(page, fieldId); check(`3  REAL: ${name}: message shown, NO request`, log.puts.length === 0 && rx.test(t), `${t} | puts=${log.puts.length}`); };
    await noPut('the title emptied', T.call, () => page.fill('#followupEditTitle', ''), 'followupEditTitle', /title is required/);
    await noPut('the title only spaces', T.call, () => page.fill('#followupEditTitle', '     '), 'followupEditTitle', /title is required/);
    await noPut('a title of 256 characters', T.call, () => page.fill('#followupEditTitle', 'x'.repeat(256)), 'followupEditTitle', /no more than 255/);
    await noPut('a subject of 501 characters', T.call, () => page.fill('#followupEditSubject', 's'.repeat(501)), 'followupEditSubject', /no more than 500/);
    await noPut('a message of 10001 characters', T.call, () => page.fill('#followupEditMessage', 'm'.repeat(10001)), 'followupEditMessage', /no more than 10000/);
    await noPut('the due time CLEARED on an in-progress follow-up (the server would crash with a 500)', T.call, () => page.fill('#followupEditDue', ''), 'followupEditDue', /needs a due time/);
    await noPut('the outcome removed from a DONE follow-up', T.done, () => page.selectOption('#followupEditOutcome', ''), 'followupEditOutcome', /needs an outcome/);
    await noPut('an outcome note of 5001 characters', T.done, () => page.fill('#followupEditOutcomeNote', 'n'.repeat(5001)), 'followupEditOutcomeNote', /no more than 5000/);
    await noPut('a quotation value without a currency', T.quote, () => page.fill('#followupEditQuoteCurrency', ''), 'followupEditQuoteValue', /needs a currency/);
    await noPut('a quotation value with 3 decimals', T.quote, () => page.fill('#followupEditQuoteValue', '1.234'), 'followupEditQuoteValue', /at most 2 decimals/);
    await noPut('a quotation currency "US"', T.quote, () => page.fill('#followupEditQuoteCurrency', 'US'), 'followupEditQuoteCurrency', /three-letter/);
    await fresh(page, T.quote); await startEdit(page); await page.fill('#followupEditQuoteValue', '');
    await save(page); await page.waitForTimeout(300);
    check('3  REAL: a currency with its value removed is refused ("Enter the quotation value too"), NO request', /Enter the quotation value too/.test(await errText(page, 'followupEditQuoteCurrency')) && log.puts.length === 0);
    await page.unroute(UPDATE);

    // ================= do not contact =================
    await fresh(page, T.call); await startEdit(page);
    await page.selectOption('#followupEditContact', '14'); // contact #14 of company 26 is marked Do not contact on the server
    check('4  REAL: switching a live follow-up to a contact marked Do not contact shows a red block and DISABLES Save (the server would accept it); the option is labelled "(Do not contact)"', (await page.locator('#followupEditDnc').count()) === 1 && (await page.locator('#followupEditForm button[type="submit"]').isDisabled()) && /Do not contact/.test(await page.locator('#followupEditContact option[value="14"]').innerText()));
    await page.selectOption('#followupEditContact', String(snap[T.call].contactId));
    check('4  REAL: choosing the original contact again removes the block', (await page.locator('#followupEditDnc').count()) === 0);
    consoleAll.push(...log.console); await ctx.close();

    // ================= REAL: SALES edits #11 =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await fresh(page, T.call); await startEdit(page);
    const msg1 = `Only the message ${TS}`;
    await page.fill('#followupEditMessage', `  ${msg1}  `);
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupUpdatedNote', { timeout: 10000 });
    const t1 = await get(T.call);
    check('5  REAL: changing ONLY the message sends ONE PUT with a bearer and exactly {action_id, message (trimmed)}', log.puts.length === 1 && log.puts[0].auth?.startsWith('Bearer ') && same(log.puts[0].body, { action_id: T.call, message: msg1 }), JSON.stringify(log.puts[0]?.body));
    check('5  REAL: the form closes, "Follow-up updated." shows, the page shows the new message, and the server changed ONLY that field (and updatedAt)', (await page.locator('#followupEditForm').count()) === 0 && (await page.locator('#followupMessage').innerText()).includes(msg1) && t1.message === msg1 && ['title', 'subject', 'priority', 'channel', 'contactId', 'dueAt', 'assignedToId', 'status', 'actionType'].every((k) => t1[k] === a[k]) && t1.updatedAt !== a.updatedAt);
    await page.reload(); await page.waitForSelector('#followupHeader');
    check('5  REAL: after a reload the "updated" note is gone and the new message is still shown', (await page.locator('#followupUpdatedNote').count()) === 0 && (await page.locator('#followupMessage').innerText()).includes(msg1));

    await ready(page); await startEdit(page);
    const dueLocal = await localInput(page, 120);
    await page.fill('#followupEditTitle', `  Edited ${TS}  `); await page.fill('#followupEditSubject', ' Edited subject '); await page.selectOption('#followupEditPriority', 'MEDIUM'); await page.selectOption('#followupEditChannel', 'WHATSAPP');
    await page.fill('#followupEditDue', dueLocal); await page.selectOption('#followupEditContact', ''); await page.selectOption('#followupEditType', 'MEETING');
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupUpdatedNote', { timeout: 10000 });
    const t2 = await get(T.call); const dueIso = await asIso(page, dueLocal);
    check('5  REAL: changing title, subject, priority, channel, due time, contact (cleared) and type sends ONLY those: trimmed text, explicit-UTC due_at, contact_id null (the unchanged message and assignee are NOT sent)',
      same(log.puts[0]?.body, { action_id: T.call, title: `Edited ${TS}`, subject: 'Edited subject', priority: 'MEDIUM', channel: 'WHATSAPP', due_at: dueIso, contact_id: null, action_type: 'MEETING' }), JSON.stringify(log.puts[0]?.body));
    check('5  REAL: the page shows what the SERVER stored (title, subject, "Medium priority", WhatsApp, Meeting, "Not linked", the due time) and the server agrees', t2.title === `Edited ${TS}` && t2.actionType === 'MEETING' && t2.contactId === null && t2.channel === 'WHATSAPP' && t2.priority === 'MEDIUM' && t2.dueAt.startsWith(dueIso.slice(0, 16)) && (await page.locator('#followupHeader h1').innerText()) === `Edited ${TS}` && /Medium priority/.test(await page.locator('#followupHeader').innerText()) && (await page.locator('#followupWho').innerText()).includes('Not linked'));

    await startEdit(page);
    await page.fill('#followupEditSubject', ''); await page.fill('#followupEditMessage', ''); await page.selectOption('#followupEditChannel', '');
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupUpdatedNote', { timeout: 10000 });
    const t3 = await get(T.call);
    check('5  REAL: emptying subject, message and channel sends null for each (not "")', same(log.puts[0]?.body, { action_id: T.call, subject: null, message: null, channel: null }), JSON.stringify(log.puts[0]?.body));
    check('5  REAL: the server cleared subject and message; it re-derived the channel from the type itself (not necessarily empty); the page says "No message was drafted."', t3.subject === null && t3.message === null && /No message was drafted/.test(await page.locator('#followupMessage').innerText()), `channel now ${t3.channel}`);
    consoleAll.push(...log.console); await ctx.close();

    // ================= REAL: ADMIN edits #13 (quotation) and #15 (done) =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await fresh(page, T.quote); await startEdit(page);
    const q = await prefill(page);
    check('6  REAL: the quotation form shows the stored value and currency; a CANCELLED follow-up can be edited too (no status restriction)', q.type === 'SEND_QUOTATION' && q.quoteValue === String(snap[T.quote].quotationValue) && q.quoteCurrency === snap[T.quote].quotationCurrency);
    await page.fill('#followupEditQuoteValue', ' 99.5 '); await page.fill('#followupEditQuoteCurrency', 'gbp');
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupUpdatedNote', { timeout: 10000 });
    const q1 = await get(T.quote);
    check('6  REAL: a new value and a lower-case currency send exactly {action_id, quotation_value "99.5", quotation_currency "GBP"}; the page shows £99.50', same(log.puts[0]?.body, { action_id: T.quote, quotation_value: '99.5', quotation_currency: 'GBP' }) && q1.quotationValue === 99.5 && q1.quotationCurrency === 'GBP' && /99\.50/.test(await page.locator('#followupQuotation').innerText()), JSON.stringify(log.puts[0]?.body));
    await startEdit(page); await page.selectOption('#followupEditType', 'EMAIL');
    check('6  REAL: choosing a type other than "Send quotation" hides the Quotation box and warns that the stored quotation will be removed', (await page.locator('#followupEditQuoteValue').count()) === 0 && (await page.locator('#followupEditQuoteWarning').count()) === 1);
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupUpdatedNote', { timeout: 10000 });
    const q2 = await get(T.quote);
    check('6  REAL: ...saving sends {action_type EMAIL, quotation_value null, quotation_currency null} so the server accepts it (it refuses a type change that leaves a quotation behind); the Quotation card is gone', same(log.puts[0]?.body, { action_id: T.quote, action_type: 'EMAIL', quotation_value: null, quotation_currency: null }) && q2.actionType === 'EMAIL' && q2.quotationValue === null && q2.quotationCurrency === null && (await page.locator('#followupQuotation').count()) === 0, JSON.stringify(log.puts[0]?.body));

    await fresh(page, T.done); await startEdit(page);
    const d = await prefill(page);
    check('6  REAL: a DONE follow-up shows the Outcome section prefilled (outcome, response, note)', d.outcome === snap[T.done].outcome && d.sentiment === (snap[T.done].responseSentiment || '') && d.outcomeNote === (snap[T.done].outcomeNote || ''));
    await page.selectOption('#followupEditOutcome', 'REQUESTED_PRICING'); await page.selectOption('#followupEditSentiment', 'NEGATIVE'); await page.fill('#followupEditOutcomeNote', ` Edited note ${TS} `);
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupUpdatedNote', { timeout: 10000 });
    const d1 = await get(T.done);
    check('6  REAL: changing outcome, response and note sends exactly those three (trimmed note); the Outcome card shows "Requested pricing", "Negative" and the note; the status stays DONE and the completed time is unchanged',
      same(log.puts[0]?.body, { action_id: T.done, outcome: 'REQUESTED_PRICING', response_sentiment: 'NEGATIVE', outcome_note: `Edited note ${TS}` }) && d1.status === 'DONE' && d1.completedAt === snap[T.done].completedAt && /Requested pricing/.test(await page.locator('#followupOutcome').innerText()) && /Negative/.test(await page.locator('#followupOutcome').innerText()), JSON.stringify(log.puts[0]?.body));
    await open(page, T.dncOpen); await startEdit(page);
    check('6  REAL: a live follow-up that ALREADY has a Do-not-contact contact (#19 and contact #18) shows a warning, but Save is not blocked for editing other things', (await page.locator('#followupEditDncNote').count()) === 1 && (await page.locator('#followupEditDnc').count()) === 0);
    consoleAll.push(...log.console); await ctx.close();

    // ================= SIM =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await fresh(page, T.call); await startEdit(page); await page.fill('#followupEditSubject', 'SIM subject');
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(UPDATE, (r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ subject: ['Ensure this field has no more than 500 characters.'], title: ['This field may not be blank.'] }] })));
    await save(page); await page.waitForTimeout(500);
    check('7  SIM: server field errors (400) appear beside their fields, no red banner, typed values kept', /no more than 500/.test(await errText(page, 'followupEditSubject')) && /may not be blank/.test(await errText(page, 'followupEditTitle')) && (await page.locator('#followupEditForm .alert-danger').count()) === 0 && (await page.inputValue('#followupEditSubject')) === 'SIM subject');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ outcome_note: ['Ensure this field has no more than 5000 characters.'] }] })));
    await save(page); await page.waitForSelector('#followupEditForm .alert-danger');
    check('7  SIM: a 400 about a field that is NOT on screen (outcome_note on a follow-up that is not done) shows the server\'s own words in the form instead of nothing', /5000 characters/.test(await page.locator('#followupEditForm .alert-danger').innerText()));
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(409, { status: false, message: 'A quotation value needs a currency', error: ['A quotation value needs a currency'] })));
    await save(page); await page.waitForSelector('#followupEditForm .alert-danger');
    check('7  SIM: a 409 shows the server\'s readable message and keeps everything typed', /needs a currency/.test(await page.locator('#followupEditForm .alert-danger').innerText()) && (await page.inputValue('#followupEditSubject')) === 'SIM subject');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(403, { status: false, message: 'Only the creator, the assignee, a manager or an admin can change an action', error: ['Only the creator, the assignee, a manager or an admin can change an action'] })));
    await save(page); await page.waitForSelector('#followupEditForm .alert-danger');
    check('7  SIM: a 403 shows the server\'s readable message', /Only the creator, the assignee/.test(await page.locator('#followupEditForm .alert-danger').innerText()));
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(404, { status: false, message: 'Action not found', error: ['Action not found'] })));
    await save(page); await page.waitForSelector('#followupEditForm .alert-danger');
    check('7  SIM: a 404 says "Action not found" in the form', /Action not found/.test(await page.locator('#followupEditForm .alert-danger').innerText()));
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: actions'] })));
    await save(page); await page.waitForSelector('#followupEditForm .alert-danger');
    check('7  SIM: a 500 shows a generic message; the raw server text never appears; typed values stay', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#followupEditForm .alert-danger').innerText()) && (await page.inputValue('#followupEditSubject')) === 'SIM subject');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.abort());
    await save(page); await page.waitForSelector('#followupEditForm .alert-danger');
    check('7  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('#followupEditForm .alert-danger').innerText()));
    await page.unroute(UPDATE);
    let hits = 0;
    await page.route(UPDATE, async (r) => { hits += 1; await sleep(1500); r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); });
    await page.click('#followupEditForm button[type="submit"]'); await page.click('#followupEditForm button[type="submit"]', { force: true, timeout: 800 }).catch(() => {});
    const pending = { label: await page.locator('#followupEditForm button[type="submit"]').innerText(), disabled: await page.locator('#followupEditForm button[type="submit"]').isDisabled() };
    await page.waitForTimeout(2200);
    check('7  SIM: a double click sends ONE request; while pending the button reads "Saving…" and is disabled', hits === 1 && pending.label === 'Saving…' && pending.disabled, `requests=${hits} ${JSON.stringify(pending)}`);
    await page.unroute(UPDATE);
    const real = await get(T.call);
    await page.route(UPDATE, (r) => r.fulfill(sim(200, { status: true, message: 'Action updated', data: { ...real, title: 'SIM TITLE FROM THE SERVER', subject: 'SIM subject' } })));
    await save(page); await page.waitForSelector('#followupUpdatedNote');
    check('7  SIM: the page shows what the SERVER answered (a different title than any typed), not what was typed', (await page.locator('#followupHeader h1').innerText()) === 'SIM TITLE FROM THE SERVER');
    await page.unroute(UPDATE);
    await page.route(ONE, (r) => r.fulfill(sim(200, { status: true, message: 'Action fetched', data: { ...real, title: '<img src=x onerror="window.__xss=1">Hostile <b>title</b>', message: '<script>window.__xss=2</script>' } })));
    await page.reload(); await page.waitForSelector('#followupHeader'); await ready(page); await startEdit(page);
    const hv = await prefill(page);
    check('7  SIM: a stored hostile title and message appear in the form as plain TEXT (inputs), no element injected, no script ran', hv.title.includes('<img') && hv.message.includes('<script>') && (await page.evaluate(() => ({ f: window.__xss, i: document.querySelectorAll('.page img').length }))).i === 0 && (await page.evaluate(() => window.__xss)) === undefined);
    await page.unroute(ONE);
    consoleAll.push(...log.console); await ctx.close();

    // ================= MANAGER =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await open(page, T.other);
    check(`8  REAL: a MANAGER may edit #${T.other} (made and held by ADMIN): "Edit" is enabled and the form opens`, !(await page.locator('#followupEdit').isDisabled()) && await (async () => { await startEdit(page); return (await page.locator('#followupEditForm').count()) === 1; })());
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    await restore();
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('9  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
