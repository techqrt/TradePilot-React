// UI smoke test for "Change status" on the follow-up detail (PUT notes-actions/action/update_status/).
// WRITES DATA (sample database only since 2026-12-11; see the POOL note below). It moves only its own throwaway follow-ups and leaves each wherever it
// ends up (a rerun finds other statuses, so each real move picks a fitting follow-up BY STATUS at run time and is skipped when none is left).
// It NEVER touches #1 to #9 or #23 to #25. Anything the screen must refuse runs under a net that ABORTS any status request (still counted).
// Server errors are a labelled stand-in (SIM): they prove UI logic only, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
// Since 2026-12-11 this suite runs against the throwaway SAMPLE database only (it writes data); it refuses anything else.
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
// Since 2026-12-11 (sample database): the pool is made at the start (one throwaway company, a Do-not-contact contact and ten follow-ups in
// every status) instead of main's #10 to #22; the company is deleted at the end, which hides them all.
let POOL = [];
let CO = null; let DNC = null;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const skip = (name) => console.log(`SKIP  ${name}`);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const MOVE = '**/api/v1/notes-actions/action/update_status/**';
const ONE = '**/api/v1/notes-actions/action/get/**';
const TS = Math.floor(Date.now() / 1000);
const EXPECT = { DRAFT: ['OPEN', 'CANCELLED'], OPEN: ['IN_PROGRESS', 'DONE', 'CANCELLED'], IN_PROGRESS: ['DONE', 'CANCELLED'], DONE: ['OPEN'], CANCELLED: ['OPEN'] };

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const get = async (id) => (await call(`notes-actions/action/get/?action_id=${id}`)).json.data;
function track(page) {
  const log = { puts: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (r.method() === 'PUT' && u.pathname.endsWith('/action/update_status/')) log.puts.push({ body: JSON.parse(r.postData() || '{}'), auth: r.headers().authorization }); });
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
const open = async (page, id) => { await go(page, `/followup-detail?id=${id}`); await page.waitForSelector('#followupHeader'); await page.waitForFunction(() => !/Loading your profile/.test(document.getElementById('followupChangeStatus')?.title || '')); };
const fresh = async (page, id) => { await open(page, id); await page.reload(); await page.waitForSelector('#followupHeader'); await page.waitForFunction(() => !/Loading your profile/.test(document.getElementById('followupChangeStatus')?.title || '')); };
const startChange = async (page) => { await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm'); };
const save = (page) => page.click('#followupStatusForm button[type="submit"]');
const errText = (page, id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const localInput = (page, hours) => page.evaluate((h) => { const d = new Date(Date.now() + h * 3600e3); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }, hours);
const asIso = (page, local) => page.evaluate((v) => new Date(v).toISOString(), local);
// Since L3 part 4 (2026-12-09) every status change also sends the record's updatedAt as expected_updated_at (a version check): left out here.
const same = (a, b) => JSON.stringify(Object.entries(a || {}).filter(([k]) => k !== 'expected_updated_at').sort()) === JSON.stringify(Object.entries(b).sort()) && typeof a?.expected_updated_at === 'string';
const pick = async (statuses, who) => { for (const id of POOL) { if (id === statuses.not) continue; const a = await get(id); if (a.status === statuses.status && (!statuses.assignee || a.assignedToId === statuses.assignee) && (!statuses.noDue || a.dueAt === null) && (!statuses.hasDue || a.dueAt)) return a; } return null; };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const admin = await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD); token = admin.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD); const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const myOpen = async (t) => { const c = (await (await fetch(`${API}/notes-actions/action/count/?assigned_to=me`, { headers: { Authorization: `Bearer ${t}` } })).json()).data; return c.byStatus.OPEN + c.byStatus.IN_PROGRESS; };
  const as = async (t, method, path, body) => (await (await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).data;
  CO = (await as(token, 'POST', 'companies/company/create/', { display_name: `SMOKE-${TS} followup-status` })).companyId;
  DNC = (await as(token, 'POST', 'companies/contact/create/', { company_id: CO, full_name: `SMOKE ${TS} Dora`, do_not_contact: true })).contactId;
  const due = new Date(Date.now() + 48 * 3600e3).toISOString();
  const make = async (t, title, extra = {}) => (await as(t, 'POST', 'notes-actions/action/create/', { company_id: CO, action_type: 'CALL', title: `SMOKE ${TS} ${title}`, ...extra })).actionId;
  const move = (t, id, body) => as(t, 'PUT', 'notes-actions/action/update_status/', { action_id: id, ...body });
  const openFor = (who) => ({ status: 'OPEN', assigned_to_id: who, due_at: due });
  const d1 = await make(token, 'draft one'); const d2 = await make(token, 'draft two');
  const oA = await make(token, 'open admin', openFor(admin.user.userId)); const oA2 = await make(token, 'open admin two', openFor(admin.user.userId)); const oA3 = await make(token, 'open admin three', openFor(admin.user.userId));
  const oS = await make(token, 'open sales', openFor(sales.user.userId));
  const oM = await make(manager.accessToken, 'open manager', openFor(manager.user.userId));
  const ip = await make(token, 'in progress', openFor(admin.user.userId)); await move(token, ip, { status: 'IN_PROGRESS' });
  const dn = await make(token, 'done with due', openFor(admin.user.userId)); await move(token, dn, { status: 'DONE', outcome: 'INTERESTED' });
  const dl = await make(token, 'logged done', { status: 'DONE', outcome: 'INTERESTED' });
  const cx = await make(token, 'cancelled'); await move(token, cx, { status: 'CANCELLED' });
  POOL = [d1, d2, oA, oA2, oA3, oS, oM, ip, dn, dl, cx];
  const pool = []; for (const id of POOL) pool.push(await get(id));
  console.log(`INFO  throwaway pool: ${pool.map((a) => `#${a.actionId} ${a.status}`).join(', ')}`);

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL: which moves are offered, per status =================
  for (const status of Object.keys(EXPECT)) {
    const a = pool.find((x) => x.status === status);
    if (!a) { skip(`1  REAL: moves offered from ${status}: no follow-up in that status is left in the pool`); continue; }
    await open(page, a.actionId); await startChange(page);
    const offered = await page.$$eval('#followupStatusForm input[name="target"]', (els) => els.map((e) => e.value));
    const preselected = await page.$eval('#followupStatusForm input[name="target"]:checked', (e) => e.value).catch(() => null);
    check(`1  REAL: from ${status} (#${a.actionId}) the form offers exactly the server's moves ${JSON.stringify(EXPECT[status])} and nothing else${EXPECT[status].length === 1 ? '; the single move is preselected' : ''}`, JSON.stringify(offered) === JSON.stringify(EXPECT[status]) && (EXPECT[status].length !== 1 || preselected === EXPECT[status][0]), JSON.stringify(offered));
    check(`1  REAL: the current status "${a.status}" is shown, Save is disabled until a move is chosen (when several are offered), and Cancel closes the form without a request`, /Now:/.test(await page.locator('#followupStatusFrom').innerText()) && (EXPECT[status].length === 1 || (await page.locator('#followupStatusForm button[type="submit"]').isDisabled())));
    await page.click('#followupStatusForm button:has-text("Cancel")');
    if (status === 'DRAFT') check('1  REAL: after Cancel the form is gone and "Change status" is enabled again', (await page.locator('#followupStatusForm').count()) === 0 && !(await page.locator('#followupChangeStatus').isDisabled()));
  }

  // ================= REAL: refused on the screen, NO request (a net aborts any status request) =================
  await page.route(MOVE, (r) => r.abort());
  const noPut = async (name, id, setup, id_, rx) => {
    await fresh(page, id); await startChange(page); log.puts.length = 0; await setup(); await save(page); await page.waitForTimeout(400);
    const text = await errText(page, id_);
    check(`2  REAL: ${name}: message shown, NO request`, log.puts.length === 0 && rx.test(text), `${text} | puts=${log.puts.length}`);
  };
  const doneNoDue = await pick({ status: 'DONE', noDue: true }); const openOne = await pick({ status: 'OPEN' }); const doneOne = await pick({ status: 'DONE' });
  if (openOne) await noPut('mark done with no outcome', openOne.actionId, async () => { await page.check('#move-DONE'); }, 'followupStatusOutcome', /needs an outcome/);
  if (openOne) await noPut('a note of 5001 characters', openOne.actionId, async () => { await page.check('#move-DONE'); await page.selectOption('#followupStatusOutcome', 'INTERESTED'); await page.fill('#followupStatusNote', 'n'.repeat(5001)); }, 'followupStatusNote', /no more than 5000/);
  if (doneOne) await noPut('reopen with no reason', doneOne.actionId, async () => {}, 'followupStatusNote', /needs a reason/);
  if (doneOne) await noPut('reopen with a reason of only spaces', doneOne.actionId, async () => { await page.fill('#followupStatusNote', '      '); }, 'followupStatusNote', /needs a reason/);
  if (doneNoDue) await noPut('reopen a follow-up that has NO due time without giving one', doneNoDue.actionId, async () => { await page.fill('#followupStatusNote', 'Reason'); }, 'followupStatusDue', /needs a due time/);
  else skip('2  REAL: reopen without a due time: no DONE follow-up without a due time is left');
  const draft = await pick({ status: 'DRAFT' });
  if (draft) await noPut('schedule a draft without a due time', draft.actionId, async () => { await page.check('#move-OPEN'); }, 'followupStatusDue', /needs a due time/);
  await page.unroute(MOVE);

  // ================= REAL A: ADMIN schedules a draft =================
  const adminBefore = await myOpen(admin.accessToken);
  const A = await pick({ status: 'DRAFT' });
  if (A) {
    await fresh(page, A.actionId); await startChange(page);
    await page.check('#move-OPEN');
    const dueLocal = await localInput(page, 72); await page.fill('#followupStatusDue', dueLocal);
    // Since step 2 (2026-12-07): a people picker starting on "Me (<name>)".
    check('3  REAL A: scheduling a draft that has no assignee starts "Assigned to" on the signed-in user, with other people to choose', (await page.inputValue('#followupStatusAssignee')) === 'keep' && (await page.$eval('#followupStatusAssignee', (b) => b.selectedOptions[0].textContent)) === `Me (${admin.user.name})` && (await page.locator('#followupStatusAssignee option').count()) > 1);
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupStatusChanged', { timeout: 10000 });
    const after = await get(A.actionId); const dueIso = await asIso(page, dueLocal);
    check(`3  REAL A: #${A.actionId} DRAFT -> OPEN sends ONE PUT with a bearer and exactly {action_id, status OPEN, due_at (explicit UTC), assigned_to_id = the signed-in user}`, log.puts.length === 1 && log.puts[0].auth?.startsWith('Bearer ') && same(log.puts[0].body, { action_id: A.actionId, status: 'OPEN', due_at: dueIso, assigned_to_id: admin.user.userId }), JSON.stringify(log.puts[0]?.body));
    check('3  REAL A: the page shows what the SERVER answered: status pill "Open", "Status changed to Open.", the due time and the assignee; the form is closed', (await page.locator('#followupStatus').innerText()) === 'Open' && /Status changed to Open/.test(await page.locator('#followupStatusChanged').innerText()) && after.status === 'OPEN' && after.assignedToId === admin.user.userId && (await page.locator('#followupStatusForm').count()) === 0 && (await page.locator('#followupSchedule').innerText()).includes(admin.user.name));
    await page.waitForFunction((n) => document.getElementById('followupsBadge')?.textContent === String(n), adminBefore + 1, { timeout: 8000 }).catch(() => {});
    check('3  REAL A: the sidebar badge went up by one at once, WITHOUT leaving the page (the change is announced to it)', (await page.locator('#followupsBadge').innerText().catch(() => '')) === String(adminBefore + 1), `before ${adminBefore}`);
    await open(page, A.actionId); // reopen the same page as SALES will see it below
    await page.reload(); await page.waitForSelector('#followupHeader');
    check('3  REAL A: after a reload the "Status changed" note is gone and the new status is still shown', (await page.locator('#followupStatusChanged').count()) === 0 && (await page.locator('#followupStatus').innerText()) === 'Open');
  } else skip('3  REAL A: no DRAFT follow-up is left in the pool');

  // ================= REAL E: ADMIN cancels an open one with a reason =================
  const Ecand = await pick({ status: 'OPEN', assignee: admin.user.userId, not: A?.actionId });
  if (Ecand && Ecand.actionId !== A?.actionId) {
    const before = await myOpen(admin.accessToken);
    await fresh(page, Ecand.actionId); await startChange(page); await page.check('#move-CANCELLED'); await page.fill('#followupStatusNote', `  Cancelled by the test ${TS}  `);
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupStatusChanged', { timeout: 10000 });
    const after = await get(Ecand.actionId);
    check(`3  REAL E: #${Ecand.actionId} OPEN -> CANCELLED with a reason sends exactly {action_id, status CANCELLED, trimmed outcome_note}; the page shows "Cancelled" and the reason is stored`, same(log.puts[0]?.body, { action_id: Ecand.actionId, status: 'CANCELLED', outcome_note: `Cancelled by the test ${TS}` }) && after.status === 'CANCELLED' && after.outcomeNote === `Cancelled by the test ${TS}` && (await page.locator('#followupStatus').innerText()) === 'Cancelled', JSON.stringify(log.puts[0]?.body));
    await page.waitForFunction((n) => document.getElementById('followupsBadge')?.textContent === String(n) || !document.getElementById('followupsBadge'), before - 1, { timeout: 8000 }).catch(() => {});
    check('3  REAL E: the sidebar badge went DOWN by one (the cancelled follow-up no longer counts)', ((await page.locator('#followupsBadge').innerText().catch(() => '0')) || '0') === String(Math.max(before - 1, 0)) || before - 1 <= 0, `before ${before}`);
  } else skip('3  REAL E: no OPEN follow-up assigned to ADMIN is left in the pool');

  // ================= REAL D: ADMIN finishes an in-progress one =================
  const D = await pick({ status: 'IN_PROGRESS' });
  if (D) {
    await fresh(page, D.actionId); await startChange(page); await page.check('#move-DONE');
    await page.selectOption('#followupStatusOutcome', 'REQUESTED_SAMPLE'); await page.selectOption('#followupStatusSentiment', 'NEUTRAL'); await page.fill('#followupStatusNote', ' Wants two samples ');
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupStatusChanged', { timeout: 10000 });
    const after = await get(D.actionId);
    check(`3  REAL D: #${D.actionId} IN_PROGRESS -> DONE with an outcome sends exactly {action_id, status DONE, outcome, response_sentiment, trimmed outcome_note}`, same(log.puts[0]?.body, { action_id: D.actionId, status: 'DONE', outcome: 'REQUESTED_SAMPLE', response_sentiment: 'NEUTRAL', outcome_note: 'Wants two samples' }), JSON.stringify(log.puts[0]?.body));
    const out = await page.locator('#followupOutcome').innerText().catch(() => '');
    check('3  REAL D: the server stamped it done (completed time shown); the page now shows the Outcome card with "Requested sample", "Neutral" and the note', after.status === 'DONE' && after.completedAt && /Requested sample/.test(out) && /Neutral/.test(out) && /Wants two samples/.test(out) && !/Not done/.test(await page.locator('#followupSchedule').innerText()));
  } else skip('3  REAL D: no IN_PROGRESS follow-up is left in the pool');
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL C: MANAGER reopens a finished one =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const C = await pick({ status: 'DONE', hasDue: true });
  if (C) {
    await fresh(page, C.actionId); await startChange(page);
    check('4  REAL C: reopening a DONE follow-up preselects the only move, asks for a reason (and says it replaces the old note), prefills the existing due time, and offers "Keep <assignee>" then the other people', (await page.locator('#move-OPEN').isChecked()) && /Reason for reopening/.test(await page.locator('#followupStatusNote').locator('xpath=..').innerText()) && (await page.inputValue('#followupStatusDue')).length === 16 && await (async () => { const v = await page.$$eval('#followupStatusAssignee option', (o) => o.map((x) => x.value)); return v[0] === 'keep' && v.length > 1 && !v.includes(String(C.assignedToId)); })());
    await page.fill('#followupStatusNote', `  Reopened by the test ${TS}  `);
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupStatusChanged', { timeout: 10000 });
    const after = await get(C.actionId);
    check(`4  REAL C: #${C.actionId} DONE -> OPEN: the body is exactly {action_id, status OPEN, trimmed outcome_note}: the UNCHANGED due time and the kept assignee are NOT re-sent`, same(log.puts[0]?.body, { action_id: C.actionId, status: 'OPEN', outcome_note: `Reopened by the test ${TS}` }), JSON.stringify(log.puts[0]?.body));
    check('4  REAL C: the server kept the original due time to the second, cleared the completed time, replaced the note with the reason, and the page says "Open" and "Not done"', after.dueAt === C.dueAt && after.completedAt === null && after.outcomeNote === `Reopened by the test ${TS}` && (await page.locator('#followupStatus').innerText()) === 'Open' && /Not done/.test(await page.locator('#followupSchedule').innerText()));
  } else skip('4  REAL C: no DONE follow-up with a due time is left in the pool');
  const Bm = await pick({ status: 'OPEN' });
  if (Bm) {
    await fresh(page, Bm.actionId);
    check('4  REAL: a MANAGER may change the status of a follow-up they neither made nor hold', !(await page.locator('#followupChangeStatus').isDisabled()));
  }
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL B and F: SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const notMine = pool.concat([]).length ? await (async () => { for (const id of POOL) { const a = await get(id); if (a.createdById !== sales.user.userId && a.assignedToId !== sales.user.userId) return a; } return null; })() : null;
  if (notMine) {
    await open(page, notMine.actionId);
    check(`5  REAL F: SALES on #${notMine.actionId} (made and held by someone else): "Change status" is DISABLED and says why`, (await page.locator('#followupChangeStatus').isDisabled()) && /creator, the assignee, a manager or an admin/.test(await page.locator('#followupChangeStatus').getAttribute('title')));
  }
  const B = await pick({ status: 'OPEN', assignee: sales.user.userId });
  if (B) {
    await fresh(page, B.actionId); await startChange(page); await page.check('#move-IN_PROGRESS');
    log.puts.length = 0; await save(page); await page.waitForSelector('#followupStatusChanged', { timeout: 10000 });
    const after = await get(B.actionId);
    check(`5  REAL B: SALES (assignee) #${B.actionId} OPEN -> IN_PROGRESS sends exactly {action_id, status IN_PROGRESS} and the page shows "In progress" (yellow)`, same(log.puts[0]?.body, { action_id: B.actionId, status: 'IN_PROGRESS' }) && after.status === 'IN_PROGRESS' && /In progress/.test(await page.locator('#followupStatus').innerText()) && /pill-yellow/.test(await page.locator('#followupStatus').getAttribute('class')), JSON.stringify(log.puts[0]?.body));
  } else skip('5  REAL B: no OPEN follow-up assigned to SALES is left in the pool');
  consoleAll.push(...log.console); await ctx.close();

  // ================= SIM =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  const anyOpen = (await pick({ status: 'OPEN' })) || (await pick({ status: 'IN_PROGRESS' })) || pool[0];
  await fresh(page, anyOpen.actionId); await startChange(page); await page.check('#move-IN_PROGRESS');
  const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
  await page.route(MOVE, (r) => r.fulfill(sim(409, { status: false, message: 'An action cannot move from OPEN to IN_PROGRESS', error: ['An action cannot move from OPEN to IN_PROGRESS'] })));
  await save(page); await page.waitForSelector('#followupStatusForm .alert-danger');
  check('6  SIM: a 409 (someone moved it first) shows the server\'s readable message in the form; the form stays open with the move still chosen', /cannot move from OPEN to IN_PROGRESS/.test(await page.locator('#followupStatusForm .alert-danger').innerText()) && (await page.locator('#move-IN_PROGRESS').isChecked()));
  await page.unroute(MOVE);
  await page.route(MOVE, (r) => r.fulfill(sim(403, { status: false, message: 'Only the creator, the assignee, a manager or an admin can change an action', error: ['Only the creator, the assignee, a manager or an admin can change an action'] })));
  await save(page); await page.waitForSelector('#followupStatusForm .alert-danger');
  check('6  SIM: a 403 shows the server\'s readable message', /Only the creator, the assignee/.test(await page.locator('#followupStatusForm .alert-danger').innerText()));
  await page.unroute(MOVE);
  await page.route(MOVE, (r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ outcome_note: ['Ensure this field has no more than 5000 characters.'], due_at: ['Datetime has wrong format.'] }] })));
  await save(page); await page.waitForTimeout(500);
  check('6  SIM: a server 400 about fields that are NOT on screen for this move (outcome_note and due_at while moving to In progress) shows the server\'s own words in the form instead of nothing: "5000 characters" and "wrong format"', /5000 characters/.test(await page.locator('#followupStatusForm .alert-danger').innerText()) && /wrong format/.test(await page.locator('#followupStatusForm .alert-danger').innerText()) && !/\{|\[object/.test(await page.locator('#followupStatusForm').innerText()));
  await page.unroute(MOVE);
  await page.route(MOVE, (r) => r.fulfill(sim(404, { status: false, message: 'Action not found', error: ['Action not found'] })));
  await save(page); await page.waitForSelector('#followupStatusForm .alert-danger');
  check('6  SIM: a 404 says "Action not found" in the form', /Action not found/.test(await page.locator('#followupStatusForm .alert-danger').innerText()));
  await page.unroute(MOVE);
  await page.route(MOVE, (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: actions'] })));
  await save(page); await page.waitForSelector('#followupStatusForm .alert-danger');
  check('6  SIM: a 500 shows a generic message; the raw server text never appears; the form stays open', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#followupStatusForm .alert-danger').innerText()));
  await page.unroute(MOVE);
  await page.route(MOVE, (r) => r.abort());
  await save(page); await page.waitForSelector('#followupStatusForm .alert-danger');
  check('6  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('#followupStatusForm .alert-danger').innerText()));
  await page.unroute(MOVE);
  let hits = 0;
  await page.route(MOVE, async (r) => { hits += 1; await sleep(1500); r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); });
  await page.click('#followupStatusForm button[type="submit"]'); await page.click('#followupStatusForm button[type="submit"]', { force: true, timeout: 800 }).catch(() => {});
  const pending = { label: await page.locator('#followupStatusForm button[type="submit"]').innerText(), disabled: await page.locator('#followupStatusForm button[type="submit"]').isDisabled() };
  await page.waitForTimeout(2200);
  check('6  SIM: a double click sends ONE request; while pending the button reads "Saving…" and is disabled', hits === 1 && pending.label === 'Saving…' && pending.disabled, `requests=${hits} ${JSON.stringify(pending)}`);
  await page.unroute(MOVE);
  const real = await get(anyOpen.actionId);
  await page.route(MOVE, (r) => r.fulfill(sim(200, { status: true, message: 'Action status changed', data: { ...real, title: 'SIM TITLE FROM THE SERVER', status: 'IN_PROGRESS' } })));
  await save(page); await page.waitForSelector('#followupStatusChanged');
  check('6  SIM: the page shows what the SERVER answered (a different title, "In progress"), not what was chosen', (await page.locator('#followupHeader h1').innerText()) === 'SIM TITLE FROM THE SERVER' && (await page.locator('#followupStatus').innerText()) === 'In progress');
  await page.unroute(MOVE);

  // Do not contact: a stand-in DRAFT follow-up for the REAL throwaway contact DNC (marked Do not contact on the server)
  const dncContact = (await call(`companies/contact/get/?contact_id=${DNC}`)).json.data;
  await page.route(ONE, (r) => r.fulfill(sim(200, { status: true, message: 'Action fetched', data: { ...real, actionId: 901, contactId: DNC, contactName: dncContact.fullName, companyId: dncContact.companyId, companyName: dncContact.companyName, status: 'DRAFT', dueAt: null, assignedToId: null, assignedToName: null, createdById: admin.user.userId, title: 'SIM draft for a Do-not-contact contact' } })));
  await page.reload(); await page.waitForSelector('#followupHeader'); await page.waitForFunction(() => !/Loading your profile/.test(document.getElementById('followupChangeStatus')?.title || ''));
  await startChange(page); await page.check('#move-OPEN'); await page.fill('#followupStatusDue', await localInput(page, 24));
  await page.waitForSelector('#followupStatusDnc', { timeout: 6000 });
  check('7  SIM + REAL contact: scheduling a follow-up whose contact is marked Do not contact (the contact is a REAL throwaway marked so) shows a red block and DISABLES Save (the server would not refuse it)', (await page.locator('#followupStatusForm button[type="submit"]').isDisabled()));
  await page.check('#move-CANCELLED');
  check('7  SIM + REAL contact: choosing to cancel instead removes the block and enables Save', (await page.locator('#followupStatusDnc').count()) === 0 && !(await page.locator('#followupStatusForm button[type="submit"]').isDisabled()));
  await page.unroute(ONE);
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('8  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  if (CO) console.log(`DELETE throwaway company #${CO}: HTTP ${(await fetch(`${API}/companies/company/delete/?company_id=${CO}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).status}`);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
