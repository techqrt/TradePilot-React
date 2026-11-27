// UI smoke test for deleting a note on the contact page (DELETE notes-actions/note/delete/?note_id=<n>). Signs in as MANAGER and SALES.
// DELETES DATA: the suite CREATES its own throwaway companies ("SMOKE-<ts> note-delete-ui N") with contacts and notes, deletes only those notes, and
// deletes the companies in a finally block. Companies, contacts, follow-ups and notes that existed before the run are compared afterwards. Ids go to
// $TP_SCRATCH/created-companies.txt. SIM = a labelled stand-in (the delete request is intercepted there and never reaches the server): UI logic only.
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
const DELETE_URL = '**/api/v1/notes-actions/note/delete/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const made = async (t, path, body, key) => { const r = await send(t, 'POST', path, body); const id = r.json.data?.[key]; if (!id) throw new Error(`could not create ${path}: ${JSON.stringify(r.json).slice(0, 300)}`); await sleep(60); return id; };
const exists = async (id) => (await send(token, 'GET', `notes-actions/note/get/?note_id=${id}`)).status === 200;
const snapshot = async () => {
  const out = {};
  for (const [name, path] of [['companies', 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc'], ['contacts', 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc'], ['followups', 'notes-actions/action/get_all/?limit=100'], ['notes', 'notes-actions/note/get_all/?limit=100']]) out[name] = (await send(token, 'GET', path)).json.data.data;
  return out;
};
function track(page) {
  const log = { deletes: [], writes: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/') || r.method() === 'GET') return;
    log.writes.push(`${r.method()} ${u.pathname}`);
    if (u.pathname.endsWith('/note/delete/')) log.deletes.push({ method: r.method(), query: u.search, body: r.postData(), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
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
const ask = async (page, id) => { await page.click(`[data-delete-note="${id}"]`); await page.waitForSelector(`${row(id)} #noteDeleteConfirm`); };
const yes = async (page) => { await page.click('#noteDeleteYes'); await page.waitForSelector('#noteDeletedNote', { timeout: 8000 }); await settled(page); };
const order = (page) => page.$$eval('#timelineList > li', (list) => list.map((li) => `${li.dataset.kind[0]}${li.dataset.itemId}`));
const range = (page) => page.locator('#timelineRange').innerText();
const deletable = (page) => page.$$eval('#contactTimeline [data-delete-note]', (list) => list.map((b) => Number(b.dataset.deleteNote)).sort((a, b) => a - b));
const confirms = (page) => page.locator('#noteDeleteConfirm').count();
const controls = (page) => page.evaluate(() => ({ add: document.getElementById('timelineAddNote').disabled, kind: document.getElementById('timelineKind').disabled, order: document.getElementById('timelineOrder').disabled, pager: [...document.querySelectorAll('#contactTimeline button')].filter((b) => /^(Previous|Next)$/.test(b.textContent)).every((b) => b.disabled), others: [...document.querySelectorAll('#contactTimeline [data-delete-note], #contactTimeline [data-edit-note]')].every((b) => b.disabled) }));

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
    const company = async (n) => { const id = await made(token, 'companies/company/create/', { display_name: `SMOKE-${TS} note-delete-ui ${n}`, owner_id: manager.user.userId }, 'companyId'); mine.push(id); fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${id} ${new Date().toISOString()} note delete UI test ${n}\n`); return id; };
    const A = await company(1); const B = await company(2);
    const name = (n) => `SMOKE-${TS} ${n}`;
    const contact = (companyId, n) => made(token, 'companies/contact/create/', { company_id: companyId, full_name: name(n) }, 'contactId');
    const C1 = await contact(A, 'Deleter'); const C2 = await contact(A, 'Second'); const C3 = await contact(A, 'Single'); const CB = await contact(B, 'Other');
    const note = (t, contactId, content, extra = {}, companyId = A) => made(t, 'notes-actions/note/create/', { company_id: companyId, contact_id: contactId, content, ...extra }, 'noteId');
    const oldest = await note(token, C1, 'the oldest note');
    for (let i = 1; i <= 5; i += 1) await made(token, 'notes-actions/action/create/', { company_id: A, contact_id: C1, action_type: 'OTHER', title: `filler ${i}` }, 'actionId');
    const older = await note(token, C1, 'an older objection', { note_type: 'OBJECTION' });
    const plain = await note(token, C1, 'a plain note');
    const parent = await note(token, C1, 'a note with a reply');
    const newest = await note(token, C1, 'the newest objection', { note_type: 'OBJECTION' });
    const reply = await note(sales.accessToken, C1, 'the sales reply', { parent_note_id: parent });
    const gone = await note(token, C2, 'deleted elsewhere'); const stays = await note(token, C2, 'stays');
    const only = await note(token, C3, 'the only note');
    const inB = await note(token, CB, 'company will vanish', {}, B);
    const salesOwn = await note(sales.accessToken, C2, 'a sales note');
    console.log(`INFO  throwaway companies #${mine.join(', #')}, contact #${C1}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await open(page, C1, name('Deleter'));

    // ================= where it is, and the confirmation =================
    check('1  REAL: "Delete" is on the signed-in user\'s own notes only: not on the Sales reply, not on follow-ups', JSON.stringify(await deletable(page)) === JSON.stringify([older, plain, parent, newest].sort((a, b) => a - b)) && (await page.locator('#timelineList > li[data-kind="ACTION"] [data-delete-note]').count()) === 0, (await deletable(page)).join(','));
    await ask(page, plain);
    const asked = await page.locator('#noteDeleteConfirm').innerText();
    const focus = await page.evaluate(() => document.activeElement?.id);
    check('2  REAL: "Delete" asks first, under the note whose text stays visible; it says what happens; "Keep it" has the focus; nothing sent', /Delete this note\?/.test(asked) && /cannot be brought back/.test(asked) && (await page.locator(`${row(plain)} .timeline-text`).innerText()) === 'a plain note' && focus === 'noteDeleteKeep' && (await page.locator(`${row(plain)} [data-delete-note], ${row(plain)} [data-edit-note]`).count()) === 0 && log.writes.length === 0);
    const held = await controls(page);
    check('2  REAL: meanwhile "Add note", the filters, the pages and the other Edit and Delete buttons are held', held.add && held.kind && held.order && held.pager && held.others && (await confirms(page)) === 1, JSON.stringify(held));
    await page.click('#noteDeleteKeep');
    const kept = (await confirms(page)) === 0;
    await ask(page, plain); await page.press('#noteDeleteKeep', 'Escape');
    const free = await controls(page);
    check('3  REAL: "Keep it" and Escape close it, release the controls, send nothing and keep the note', kept && (await confirms(page)) === 0 && !free.add && !free.kind && !free.order && !free.others && log.writes.length === 0 && (await exists(plain)));

    // ================= deleting =================
    await page.click('#contactTimeline button:has-text("Next")'); await settled(page);
    const lonely = await order(page);
    log.deletes.length = 0; log.writes.length = 0; await ask(page, oldest); await yes(page);
    check('4  REAL: ONE DELETE with a bearer token, only ?note_id in the address and no body', log.writes.length === 1 && log.deletes[0].method === 'DELETE' && log.deletes[0].query === `?note_id=${oldest}` && !log.deletes[0].body && log.deletes[0].bearer, JSON.stringify(log.deletes[0]));
    check('4  REAL: deleting the only entry on page 2 goes back to page 1, says "Note deleted." with no error; the server no longer has it', lonely.length === 1 && /Showing 1–10 of 10/.test(await range(page)) && (await page.locator('#contactTimeline .alert-danger').count()) === 0 && !(await exists(oldest)) && (await page.locator('#noteDeletedNote').innerText()) === 'Note deleted.');
    const beforeDelete = await order(page);
    await ask(page, newest); await yes(page);
    check('5  REAL: the deleted note leaves the list; every other entry stays, in order', JSON.stringify(await order(page)) === JSON.stringify(beforeDelete.filter((i) => i !== `N${newest}`)) && /of 9/.test(await range(page)) && !(await exists(newest)) && (await exists(older)) && (await exists(plain)));
    await go(page, `/company?id=${A}`); await page.waitForSelector('[data-engagement="objection"]', { timeout: 8000 });
    check('5  REAL: the engagement summary falls back to the older objection', (await page.locator('[data-engagement="objection"] .engagement-value').innerText()) === 'an older objection');
    await open(page, C1, name('Deleter'));
    await page.selectOption('#timelineKind', 'NOTE'); await settled(page); await page.selectOption('#timelineOrder', 'asc'); await settled(page);
    await ask(page, plain); await yes(page);
    check('6  REAL: the filter and the order are kept after a delete', (await page.inputValue('#timelineKind')) === 'NOTE' && (await page.inputValue('#timelineOrder')) === 'asc' && JSON.stringify(await order(page)) === JSON.stringify([`N${older}`, `N${parent}`, `N${reply}`]), (await order(page)).join(' '));

    // ================= replies =================
    log.writes.length = 0; await ask(page, parent); await page.click('#noteDeleteYes'); await page.waitForSelector('#noteDeleteReplies');
    check('7  REAL: a note with replies is refused with an explanation, no "Yes, delete" again, no red error; the note stays', /has to be deleted first, by the person who wrote it/.test(await page.locator('#noteDeleteReplies').innerText()) && (await page.locator('#noteDeleteYes').count()) === 0 && (await page.locator('#noteDeleteConfirm .alert-danger').count()) === 0 && log.writes.length === 1 && (await exists(parent)) && (await exists(reply)));
    await page.click('#noteDeleteKeep');
    check('7  REAL: "Keep it" closes the message', (await confirms(page)) === 0);
    await send(sales.accessToken, 'DELETE', `notes-actions/note/delete/?note_id=${reply}`);
    await ask(page, parent); await yes(page);
    check('7  REAL: once the reply is gone the note can be deleted', !(await exists(parent)) && JSON.stringify(await order(page)) === JSON.stringify([`N${older}`]));
    await page.reload(); await page.waitForSelector('#contactHeader'); await settled(page);
    check('8  REAL: after a reload the deleted notes stay gone and the success line is not repeated', (await page.locator(`${row(plain)}, ${row(parent)}, ${row(newest)}`).count()) === 0 && (await page.locator('#noteDeletedNote').count()) === 0 && (await page.locator(row(older)).count()) === 1);
    await open(page, C3, name('Single')); await ask(page, only); await yes(page);
    check('9  REAL: deleting the only note leaves the empty message', (await page.locator('#timelineEmpty').innerText()) === 'No notes or follow-ups for this contact yet.' && (await page.locator('#timelineList').count()) === 0 && (await page.locator('#noteDeletedNote').count()) === 1);

    // ================= other open forms, switching =================
    await open(page, C2, name('Second'));
    await page.click('#timelineAddNote');
    const whileAdding = await page.$$eval('#contactTimeline [data-delete-note]', (l) => l.length > 0 && l.every((b) => b.disabled));
    await page.click('#noteCancel');
    await page.click(`[data-edit-note="${stays}"]`);
    const whileEditing = await page.$$eval('#contactTimeline [data-delete-note]', (l) => l.every((b) => b.disabled)) && (await page.locator(`${row(stays)} [data-delete-note]`).count()) === 0;
    await page.click('#noteCancel');
    check('10 REAL: nothing can be deleted while a note is being added or edited', whileAdding && whileEditing);
    log.writes.length = 0; await ask(page, stays); await open(page, C1, name('Deleter')); await open(page, C2, name('Second'));
    check('10 REAL: moving to another contact drops the confirmation and deletes nothing', (await confirms(page)) === 0 && log.writes.length === 0 && (await exists(stays)));

    // ================= gone meanwhile =================
    await ask(page, gone);
    await send(token, 'DELETE', `notes-actions/note/delete/?note_id=${gone}`);
    await page.click('#noteDeleteYes'); await page.waitForSelector('#noteDeleteGone');
    check('11 REAL: deleted by someone else meanwhile: "already gone" with a reload button, no red error, no second delete button', (await page.locator('#noteDeleteYes, #noteDeleteKeep').count()) === 0 && (await page.locator('#noteDeleteReload').count()) === 1 && (await page.locator('#noteDeleteConfirm .alert-danger').count()) === 0);
    await page.click('#noteDeleteReload'); await settled(page);
    check('11 REAL: reloading removes it and releases the controls', (await page.locator(row(gone)).count()) === 0 && (await confirms(page)) === 0 && !(await page.locator(`[data-delete-note="${stays}"]`).isDisabled()) && (await page.locator('#noteDeletedNote').count()) === 0);
    await open(page, CB, name('Other')); await ask(page, inB);
    await send(token, 'DELETE', `companies/company/delete/?company_id=${B}`);
    await page.click('#noteDeleteYes'); await page.waitForSelector('#noteDeleteGone');
    check('11 REAL: the company deleted meanwhile: the same', (await page.locator('#noteDeleteYes').count()) === 0);

    // ================= SIM (no delete request reaches the server) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(DELETE_URL, (r) => r.abort());
    const withDelete = async (handler, fn) => { await page.route(DELETE_URL, handler); try { await fn(); } finally { await page.unroute(DELETE_URL, handler); } };
    await open(page, C2, name('Second')); await ask(page, stays);
    const alert = '#noteDeleteConfirm .alert-danger';
    const refusal = 'Only the author can change a note';
    await withDelete((r) => r.fulfill(sim(403, { status: false, message: refusal, error: [refusal] })), async () => {
      await page.click('#noteDeleteYes'); await page.waitForSelector(alert);
      check('12 SIM: a 403 shows the server\'s message once; the confirmation stays', (await page.locator(alert).innerText()).trim() === refusal && (await page.locator('#noteDeleteYes').isEnabled()));
    });
    await withDelete((r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: notes'] })), async () => {
      await page.click('#noteDeleteYes'); await page.waitForFunction(() => /Something went wrong/.test(document.querySelector('#noteDeleteConfirm .alert-danger')?.textContent || ''));
      check('12 SIM: a 500 shows a generic message, never the raw server text', !/no such table/.test(await page.content()));
    });
    await page.click('#noteDeleteYes'); await page.waitForSelector('#noteDeleteMaybe');
    check('12 SIM: server unreachable: friendly message, "may already be deleted" and a reload button', /Cannot reach the server/.test(await page.locator(alert).innerText()) && (await page.locator('#noteDeleteReload').count()) === 1);
    let hits = 0;
    await withDelete(async (r) => { hits += 1; await sleep(1500); await r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); }, async () => {
      await page.evaluate(() => { const b = document.getElementById('noteDeleteYes'); b.click(); b.click(); b.click(); });
      await page.waitForTimeout(300);
      const pending = { label: await page.locator('#noteDeleteYes').innerText(), yes: await page.locator('#noteDeleteYes').isDisabled(), keep: await page.locator('#noteDeleteKeep').isDisabled() };
      await page.waitForTimeout(2000);
      check('13 SIM: three instant clicks send ONE request; while pending it reads "Deleting…" and both buttons are disabled', hits === 1 && pending.label === 'Deleting…' && pending.yes && pending.keep, `requests=${hits} ${JSON.stringify(pending)}`);
    });
    await page.locator(row(stays)).screenshot({ path: `${SCRATCH}/note-delete-desktop.png` });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1300);
    await page.locator('#noteDeleteConfirm').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => { const box = document.getElementById('noteDeleteConfirm').getBoundingClientRect(); return { right: Math.round(box.right), outside: [...document.querySelectorAll('#noteDeleteConfirm button')].filter((x) => x.getBoundingClientRect().right > box.right + 1).length, page: document.documentElement.scrollWidth, width: window.innerWidth }; });
    await page.locator(row(stays)).screenshot({ path: `${SCRATCH}/note-delete-mobile.png` });
    check('13 SIM: at 375px the confirmation fits and the page does not scroll sideways', fits.right <= fits.width && fits.outside === 0 && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(600);
    await page.click('#noteDeleteKeep');
    check('13 REAL: after all the stand-ins the note still exists', (await exists(stays)) && (await page.locator(row(stays)).count()) === 1);
    await page.unroute(DELETE_URL);
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, C2, name('Second'));
    check('14 REAL: SALES gets "Delete" on their own note only', JSON.stringify(await deletable(page)) === JSON.stringify([salesOwn]), (await deletable(page)).join(','));
    await ask(page, salesOwn); await yes(page);
    check('14 REAL: and can delete it, on a company that is not theirs; the manager\'s note stays', log.writes.length === 1 && !(await exists(salesOwn)) && (await exists(stays)));
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    for (const id of mine) { const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted throwaway company #${id}`); }
  }

  const after = await snapshot();
  check('15 every company, contact, follow-up and note that existed before the run is IDENTICAL afterwards', JSON.stringify(after) === JSON.stringify(before), `${after.companies.length} companies, ${after.contacts.length} contacts, ${after.followups.length} follow-ups, ${after.notes.length} notes`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || /newest objection|a plain note/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('16 console never printed a password, a token or a note\'s text', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
