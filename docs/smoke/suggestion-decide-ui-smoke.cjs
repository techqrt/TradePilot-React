// UI smoke test for Accept and Dismiss on the company page's suggestions (PUT notes-actions/suggestion/accept/ and dismiss/).
// BOTH DECISIONS ARE PERMANENT. Every accept or dismiss request is BLOCKED in the browser unless DECIDE names it, for example
// DECIDE=dismiss:6,accept:2 (only with the owner's approval of those exact suggestions); then exactly that request, with exactly the
// expected content, is let through once, and the same decision is sent a second time to check the server refuses it. Without DECIDE
// the run creates and changes nothing. READ_ID (default 50) is the company. SIM = a labelled stand-in for a request, using ids that
// do not exist: UI logic only, NOT the server. ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const APPROVED = Object.fromEntries((E.DECIDE || '').split(',').filter(Boolean).map((pair) => { const [kind, id] = pair.split(':'); return [kind, Number(id)]; }));
const REASON = 'Test approved by the owner: the Corporate Office Address conflict was already decided.';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LIST = '**/api/v1/notes-actions/suggestion/get_all/**';
const ACCEPT = '**/api/v1/notes-actions/suggestion/accept/**';
const DISMISS = '**/api/v1/notes-actions/suggestion/dismiss/**';
const CONTACT = '**/api/v1/companies/contact/get/**';
const DECISION = /\/api\/v1\/notes-actions\/suggestion\/(accept|dismiss)\//;
const PRIORITY = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };
const STATUS = { DRAFT: 'Draft', OPEN: 'Open', IN_PROGRESS: 'In progress', DONE: 'Done', CANCELLED: 'Cancelled' };

let token = null;
const call = async (method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const readAll = async (path) => { const rows = []; for (let page = 1; ; page += 1) { const d = (await call('GET', `${path}${path.includes('?') ? '&' : '?'}limit=100&page_num=${page}`)).body.data; rows.push(...d.data); if (page >= d.totalPage) return rows; } };
const suggestions = async () => Object.fromEntries((await readAll('notes-actions/suggestion/get_all/')).map((s) => [s.suggestionId, s]));
const actions = async () => Object.fromEntries((await readAll('notes-actions/action/get_all/')).map(({ isOverdue, ...a }) => [a.actionId, a]));
const changedIds = (before, after) => Object.keys(before).filter((id) => !same(before[id], after[id])).map(Number);

const allowed = []; const blocked = []; // real decision requests let through / stopped at the browser
async function guard(context) {
  await context.route(DECISION, (route) => {
    const request = route.request(); const kind = request.url().match(DECISION)[1];
    let body = null; try { body = request.postDataJSON(); } catch { /* not JSON */ }
    const keys = Object.keys(body || {}).sort();
    const exact = kind === 'accept' ? same(keys, ['suggestion_id']) : same(keys, ['decision_reason', 'suggestion_id']) && body.decision_reason === REASON;
    const ok = request.method() === 'PUT' && new URL(request.url()).search === '' && APPROVED[kind] !== undefined && body?.suggestion_id === APPROVED[kind] && exact && !allowed.some((a) => a.kind === kind);
    if (!ok) { blocked.push(`${request.method()} ${kind} ${JSON.stringify(body)}`); return route.abort(); }
    allowed.push({ kind, body }); return route.continue();
  });
}
function track(page) {
  const log = { reads: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; const path = u.pathname.replace('/api/v1/', ''); if (r.method() === 'GET') log.reads.push({ path }); else { let body = null; try { body = r.postDataJSON(); } catch { /* none */ } log.writes.push({ method: r.method(), path, body }); } });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  return log;
}
const reads = (log, path) => log.reads.filter((r) => r.path === path).length;
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const open = async (page, id) => { await go(page, '/dashboard'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await page.waitForFunction(() => { const e = document.getElementById('companySuggestions'); return e && !/Loading/.test(e.textContent); }, null, { timeout: 15000 }); await page.waitForTimeout(500); };
const text = (page, selector) => page.locator(selector).innerText();
const n = (page, selector) => page.locator(selector).count();
const row = (id) => `#suggestionList > li[data-suggestion="${id}"]`;
const find = async (page, s) => { await page.fill('#suggestionSearch', s.title); await page.waitForSelector(row(s.suggestionId)); };
const listed = (page) => page.$$eval('#suggestionList > li', (l) => l.map((li) => Number(li.dataset.suggestion)));
const held = (page) => page.evaluate(() => ['suggestionState', 'suggestionType', 'suggestionSearch'].map((i) => document.getElementById(i).disabled).concat([...document.querySelectorAll('.suggestion-accept, .suggestion-dismiss')].map((b) => b.disabled)));
const doubleClick = (page, selector) => page.evaluate((s) => { const b = document.querySelector(s); b.click(); b.click(); }, selector);
const attempt = async (page) => { await page.click('.suggestion-save'); await page.waitForTimeout(350); };
const error = (page, id) => page.locator(`#${id}Error`).innerText().catch(() => '');
const waitDone = (page) => page.waitForSelector('#suggestionDone', { timeout: 15000 });
const totals = (rows) => { const num = (s) => rows.filter((x) => x.state === s).length; return `${num('SUGGESTED')} waiting for a decision · ${num('ACCEPTED')} accepted · ${num('DISMISSED')} dismissed`; };
const ofCompany = (all) => Object.values(all).filter((s) => s.companyId === R);

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken; const me = login.data.user || (await call('GET', 'auth/me/')).body.data;
  const start = await suggestions(); const startActions = await actions();
  console.log(`INFO  suggestions ${Object.keys(start).length}, follow-ups ${Object.keys(startActions).length}; approved: ${JSON.stringify(APPROVED)}`);

  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await guard(ctx); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  await open(page, R);

  // ================= the real company, nothing sent =================
  const mine = ofCompany(start); const waiting = mine.filter((s) => s.state === 'SUGGESTED').sort((a, b) => b.suggestionId - a.suggestionId);
  check('1  REAL: every waiting suggestion listed has Accept and Dismiss', (await n(page, '#suggestionList > li')) > 0 && (await n(page, '.suggestion-accept')) === (await n(page, '#suggestionList > li')) && (await n(page, '.suggestion-dismiss')) === (await n(page, '#suggestionList > li')));
  check('1  REAL: the card says what each does and that neither can be undone; nothing says it is not possible', /Accepting one creates a follow-up; dismissing one asks for a reason\. Neither can be undone\./.test(await text(page, '#companySuggestions')) && !/not possible in this app/.test(await text(page, '#companySuggestions')));
  const pick = (id) => waiting.find((s) => s.suggestionId === id);
  const first = pick(APPROVED.dismiss ?? 6) || waiting[0]; const second = pick(APPROVED.accept ?? 2) || waiting[waiting.length - 1];

  await find(page, first); await page.fill('#suggestionSearch', ''); await page.waitForTimeout(200);
  const shownFirst = (await listed(page))[0]; await page.click(`${row(shownFirst)} .suggestion-dismiss`); await page.waitForSelector('.suggestion-form');
  check('2  REAL: opening Dismiss shows one form with the cursor in the reason, and holds the filters, pages and other buttons', (await n(page, '.suggestion-form')) === 1 && (await page.evaluate(() => document.activeElement.id)) === 'suggestionReason' && (await held(page)).every(Boolean) && (await n(page, '#suggestionNext:enabled, #suggestionPrevious:enabled')) === 0);
  check('2  REAL: it warns that this cannot be undone and creates no follow-up', /This cannot be undone\. No follow-up is created\./.test(await text(page, '.suggestion-form')));
  await attempt(page);
  check('3  REAL: no reason: asked for one', (await error(page, 'suggestionReason')) === 'Say why you are dismissing it.');
  await page.fill('#suggestionReason', '   \n '); await attempt(page);
  check('3  REAL: only spaces: asked for one', (await error(page, 'suggestionReason')) === 'Say why you are dismissing it.');
  await page.fill('#suggestionReason', 'x'.repeat(5001)); await attempt(page);
  check('3  REAL: 5001 characters: refused, and none of these sent anything', (await error(page, 'suggestionReason')) === 'Ensure this field has no more than 5000 characters.' && log.writes.length === 0);
  await page.press('#suggestionReason', 'Escape');
  check('4  REAL: Escape closes the form and releases the controls', (await n(page, '.suggestion-form')) === 0 && (await held(page)).every((d) => !d));

  await find(page, second); await page.click(`${row(second.suggestionId)} .suggestion-accept`); await page.waitForSelector('.suggestion-form');
  const priorityLabel = await page.$eval('#suggestionPriority', (e) => e.selectedOptions[0].textContent);
  check('5  REAL: Accept starts from the suggestion: its title, "As suggested" priority, no due time, not assigned, no message', (await page.inputValue('#suggestionTitle')) === second.title && priorityLabel === `As suggested (${PRIORITY[second.priorityHint]})` && (await page.inputValue('#suggestionDue')) === '' && !(await page.isChecked('#suggestionAssign')) && (await page.inputValue('#suggestionMessage')) === '', priorityLabel);
  check('5  REAL: it names me, and warns: one follow-up, cannot be undone, draft unless a person and a due time, nothing sent', (await text(page, '.suggestion-form')).includes(`Assign it to me (${me.name})`) && /Accepting creates one follow-up and cannot be undone\. It is saved as a draft unless it has both a person and a due time\. Nothing is sent to anyone\./.test(await text(page, '.suggestion-form')), me.name);
  await page.fill('#suggestionTitle', '  '); await attempt(page);
  check('6  REAL: a blanked title is refused', (await error(page, 'suggestionTitle')) === 'A title cannot be blank.');
  await page.fill('#suggestionTitle', 't'.repeat(256)); await page.fill('#suggestionMessage', 'm'.repeat(10001)); await attempt(page);
  check('6  REAL: a title over 255 and a message over 10000 are refused, and nothing was sent', (await error(page, 'suggestionTitle')) === 'Ensure this field has no more than 255 characters.' && (await error(page, 'suggestionMessage')) === 'Ensure this field has no more than 10000 characters.' && log.writes.length === 0);
  await page.fill('#suggestionMessage', ''); await page.fill('#suggestionTitle', second.title);
  await page.locator(row(second.suggestionId)).screenshot({ path: `${SCRATCH}/suggestion-accept-form.png` });
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1200);
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, right: Math.round(document.querySelector('.suggestion-form').getBoundingClientRect().right) }));
  await page.locator(row(second.suggestionId)).screenshot({ path: `${SCRATCH}/suggestion-accept-mobile.png` });
  check('7  REAL: at 375px the form fits and the page does not scroll sideways', fit.page <= fit.width && fit.right <= fit.width, JSON.stringify(fit));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);
  await page.click('.suggestion-cancel');
  check('8  REAL: Cancel closes it; nothing was sent and the server is unchanged', (await n(page, '.suggestion-form')) === 0 && log.writes.length === 0 && same(await suggestions(), start) && same(await actions(), startActions));

  // ================= the approved decisions =================
  let refusal = null;
  if (APPROVED.dismiss !== undefined) {
    const id = APPROVED.dismiss; const before = await suggestions(); const beforeActions = await actions();
    if (before[id]?.state !== 'SUGGESTED') check(`9  REAL DECISION: #${id} is no longer waiting, so it is not sent`, false, before[id]?.state);
    else {
      await open(page, R); await find(page, before[id]); await page.click(`${row(id)} .suggestion-dismiss`);
      await page.fill('#suggestionReason', `  ${REASON}  `);
      await page.locator(row(id)).screenshot({ path: `${SCRATCH}/suggestion-dismiss-form.png` });
      log.writes.length = 0; log.reads.length = 0; await doubleClick(page, '.suggestion-save'); await waitDone(page); await page.waitForTimeout(1200);
      check('9  REAL DECISION: two clicks in the same instant send one dismiss, with only the id and the trimmed reason', log.writes.length === 1 && log.writes[0].method === 'PUT' && log.writes[0].path === 'notes-actions/suggestion/dismiss/' && same(log.writes[0].body, { suggestion_id: id, decision_reason: REASON }), JSON.stringify(log.writes));
      const after = await suggestions(); const s = after[id];
      check('10 REAL: the server holds it as dismissed with my name, the time and the reason', s.state === 'DISMISSED' && s.decidedByName === me.name && s.decisionReason === REASON && Boolean(s.decidedAt) && s.acceptedActionId === null, `${s.state} by ${s.decidedByName}`);
      check('10 REAL: no other suggestion changed and no follow-up was created or changed', same(changedIds(before, after), [id]) && same(await actions(), beforeActions), `changed: ${changedIds(before, after)}`);
      check('11 REAL: the card says so, the form is gone and the controls are released', (await text(page, '#suggestionDone')) === `Suggestion dismissed: ${s.title}` && (await n(page, '.suggestion-form')) === 0 && !(await page.isDisabled('#suggestionState')));
      await page.fill('#suggestionSearch', '');
      check('11 REAL: it leaves the waiting list, the totals match the server, and the list was read again once', (await n(page, row(id))) === 0 && (await text(page, '#suggestionTotals')) === totals(ofCompany(after)) && reads(log, 'notes-actions/suggestion/get_all/') === 1, await text(page, '#suggestionTotals'));
      await page.selectOption('#suggestionState', 'DISMISSED'); await page.waitForSelector(row(id));
      check('11 REAL: under "Dismissed" it shows who and why, with no buttons', (await text(page, row(id))).includes(`by ${me.name}`) && (await text(page, row(id))).includes(`Reason: ${REASON}`) && (await n(page, `${row(id)} .suggestion-accept, ${row(id)} .suggestion-dismiss`)) === 0);
      await page.locator('#companySuggestions').screenshot({ path: `${SCRATCH}/suggestion-dismissed.png` });
      const again = await call('PUT', 'notes-actions/suggestion/dismiss/', { suggestion_id: id, decision_reason: 'second try' });
      refusal = again.body;
      check('12 REAL: sending the same dismiss again is refused and changes nothing', again.status === 409 && same((await suggestions())[id], s), `${again.status} ${again.body.message} ${JSON.stringify(again.body.error)}`);
      await open(page, R);
      check('12 REAL: after a fresh load it is still dismissed and no success note remains', (await n(page, '#suggestionDone')) === 0 && (await text(page, '#suggestionTotals')) === totals(ofCompany(after)));
    }
  }
  if (APPROVED.accept !== undefined) {
    const id = APPROVED.accept; const before = await suggestions(); const beforeActions = await actions();
    if (before[id]?.state !== 'SUGGESTED') check(`13 REAL DECISION: #${id} is no longer waiting, so it is not sent`, false, before[id]?.state);
    else {
      await open(page, R); await find(page, before[id]); await page.click(`${row(id)} .suggestion-accept`);
      await page.waitForSelector('.suggestion-save:enabled');
      log.writes.length = 0; log.reads.length = 0; await doubleClick(page, '.suggestion-save'); await waitDone(page); await page.waitForTimeout(1500);
      check('13 REAL DECISION: two clicks in the same instant send one accept, with only the id (nothing was changed on the form)', log.writes.length === 1 && log.writes[0].method === 'PUT' && log.writes[0].path === 'notes-actions/suggestion/accept/' && same(log.writes[0].body, { suggestion_id: id }), JSON.stringify(log.writes));
      const after = await suggestions(); const s = after[id]; const afterActions = await actions(); const a = afterActions[s.acceptedActionId];
      check('14 REAL: the server holds it as accepted with my name and the follow-up it created', s.state === 'ACCEPTED' && s.decidedByName === me.name && Boolean(a), `${s.state} by ${s.decidedByName}, follow-up #${s.acceptedActionId}`);
      console.log(`INFO  created follow-up: ${JSON.stringify(a)}`);
      const added = Object.keys(afterActions).filter((k) => !beforeActions[k]).map(Number);
      check('14 REAL: exactly one follow-up was added and every earlier one is identical; no other suggestion changed', same(added, [s.acceptedActionId]) && changedIds(beforeActions, afterActions).length === 0 && same(changedIds(before, after), [id]), `added ${added}`);
      check('14 REAL: the follow-up is a draft for this company, carries the suggestion\'s title and priority, and points back to it', a?.companyId === R && a.status === 'DRAFT' && a.title === s.title && a.priority === s.priorityHint && a.sourceSuggestionId === id && a.createdById === me.userId && a.dueAt === null, `${a?.status} ${a?.priority} assignee ${a?.assignedToName} due ${a?.dueAt}`);
      check('15 REAL: the card says so with the follow-up\'s status and a link to it', (await text(page, '#suggestionDone')) === `Suggestion accepted: ${s.title}. A follow-up was created (${STATUS[a?.status]}). Open the follow-up` && (await page.getAttribute('#suggestionDone a', 'href')) === `/followup-detail?id=${s.acceptedActionId}`, await text(page, '#suggestionDone'));
      check('15 REAL: the suggestions, the follow-ups badge and the engagement summary were each read again', reads(log, 'notes-actions/suggestion/get_all/') === 1 && reads(log, 'notes-actions/action/count/') >= 1 && reads(log, 'notes-actions/engagement/get/') === 1);
      await page.fill('#suggestionSearch', ''); await page.selectOption('#suggestionState', 'ACCEPTED'); await page.waitForSelector(row(id));
      check('16 REAL: under "Accepted" it shows who and the link, with no buttons; the totals match the server', (await text(page, row(id))).includes(`by ${me.name}`) && (await page.getAttribute(`${row(id)} a[href*="followup-detail"]`, 'href')) === `/followup-detail?id=${s.acceptedActionId}` && (await n(page, `${row(id)} .suggestion-accept, ${row(id)} .suggestion-dismiss`)) === 0 && (await text(page, '#suggestionTotals')) === totals(ofCompany(after)));
      await page.locator('#companySuggestions').screenshot({ path: `${SCRATCH}/suggestion-accepted.png` });
      await page.click(`${row(id)} a[href*="followup-detail"]`); await page.waitForSelector('#followupDetailRoot h1, #followupDetailRoot h2', { timeout: 8000 }); await page.waitForTimeout(800);
      check('16 REAL: the link opens that follow-up', (await text(page, '#followupDetailRoot')).includes(s.title) && page.url().endsWith(`/followup-detail?id=${s.acceptedActionId}`));
      await page.screenshot({ path: `${SCRATCH}/suggestion-followup.png` });
      const again = await call('PUT', 'notes-actions/suggestion/accept/', { suggestion_id: id });
      refusal = refusal || again.body;
      check('17 REAL: sending the same accept again is refused: no second follow-up, nothing changed', again.status === 409 && same((await suggestions())[id], s) && same(await actions(), afterActions), `${again.status} ${again.body.message} ${JSON.stringify(again.body.error)}`);
    }
  }

  // ================= SIM =================
  const realBefore = await suggestions(); const actionsBefore = await actions();
  const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
  const fail = (status, message, errors) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error: errors }) });
  const base = { suggestionId: 900001, companyId: R, contactId: null, contactName: null, label: 'Recommendation', suggestionType: 'NEXT_ACTION', title: 'Sim one', body: '', rationale: 'because', missingInformation: '', suggestedWindow: null, priorityHint: 'HIGH', verificationStatus: 'INFERRED', confidence: null, generatedBy: 'sim', researchRunId: null, generatedAt: '2026-10-01T10:00:00Z', state: 'SUGGESTED', decidedById: null, decidedByName: null, decidedAt: null, decisionReason: null, overrideReason: null, acceptedActionId: null, evidenceClaimCount: 0 };
  let sim = [{ ...base }, { ...base, suggestionId: 900002, title: 'Sim <img src=x onerror=window.hacked=1>' }, { ...base, suggestionId: 900003, title: '', priorityHint: null, contactId: 900900, contactName: 'Sim Person' }];
  let answer = null; const sent = [];
  await page.route(LIST, (r) => r.fulfill(ok({ presentPage: 1, totalPage: 1, totalCount: sim.length, data: sim })));
  const decide = async (r) => { sent.push({ kind: r.request().url().match(DECISION)[1], body: r.request().postDataJSON() }); const a = answer; if (a === 'dead') return r.abort(); if (a.delay) await sleep(a.delay); return r.fulfill(a); };
  await page.route(ACCEPT, decide); await page.route(DISMISS, decide);
  const start_ = async (id, kind) => { await open(page, R); await page.click(`${row(id)} .suggestion-${kind}`); await page.waitForSelector('.suggestion-form'); sent.length = 0; };

  await start_(900001, 'dismiss'); answer = ok({ ...sim[0], state: 'DISMISSED', decidedByName: 'Pat Sim', decisionReason: 'no' });
  await page.fill('#suggestionReason', ' no '); await attempt(page); await waitDone(page); await page.waitForTimeout(600);
  check('18 SIM: after a dismiss the server\'s answer is shown even if the list read still says waiting', same(sent, [{ kind: 'dismiss', body: { suggestion_id: 900001, decision_reason: 'no' } }]) && (await n(page, row(900001))) === 0 && /1 dismissed/.test(await text(page, '#suggestionTotals')));
  await page.click(`${row(900002)} .suggestion-accept`);
  check('18 SIM: opening another form clears the note', (await n(page, '#suggestionDone')) === 0);

  await start_(900002, 'accept');
  answer = ok({ suggestion: { ...sim[1], state: 'ACCEPTED', acceptedActionId: 900500 }, action: { actionId: 900500, status: 'OPEN' } });
  await page.fill('#suggestionTitle', '  My title  '); await page.selectOption('#suggestionPriority', 'LOW'); await page.check('#suggestionAssign'); await page.fill('#suggestionDue', '2027-02-03T14:30'); await page.fill('#suggestionMessage', ' Hello ');
  const due = await page.evaluate(() => new Date('2027-02-03T14:30').toISOString());
  log.reads.length = 0; await attempt(page); await waitDone(page); await page.waitForTimeout(600);
  check('19 SIM: every change goes out: trimmed title and message, priority, me, due time in UTC', same(sent, [{ kind: 'accept', body: { suggestion_id: 900002, title: 'My title', priority: 'LOW', assigned_to_id: me.userId, due_at: due, message: 'Hello' } }]), JSON.stringify(sent));
  check('19 SIM: the note reports the status the server answered, and the badge is re-read', /\(Open\)\. Open the follow-up$/.test(await text(page, '#suggestionDone')) && reads(log, 'notes-actions/action/count/') >= 1);
  check('20 SIM: hostile text in the note stays text', (await n(page, '#companySuggestions img')) === 0 && !(await page.evaluate(() => window.hacked)) && /<img/.test(await text(page, '#suggestionDone')));

  await start_(900001, 'dismiss'); await page.fill('#suggestionReason', 'why');
  answer = refusal ? { status: 409, contentType: 'application/json', body: JSON.stringify(refusal) } : fail(409, 'This suggestion has already been decided', ['This suggestion has already been decided']);
  await attempt(page); await page.waitForSelector('.suggestion-reload');
  check(`21 SIM${refusal ? ' (the server\'s real refusal)' : ''}: already decided: the message, "Reload", and no way to send again`, (await text(page, '.suggestion-form [role="alert"]')).length > 10 && (await n(page, '.suggestion-save, .suggestion-maybe')) === 0 && (await n(page, '#suggestionDone')) === 0, (await text(page, '.suggestion-form [role="alert"]')).replace(/\n/g, ' | '));
  log.reads.length = 0; await page.click('.suggestion-reload'); await page.waitForTimeout(900);
  check('21 SIM: "Reload" reads the list again, closes the form and releases the controls', reads(log, 'notes-actions/suggestion/get_all/') === 1 && (await n(page, '.suggestion-form')) === 0 && (await held(page)).every((d) => !d));

  await start_(900001, 'accept'); answer = fail(500, 'Server Error', ['no such table: suggestions']); await page.waitForSelector('.suggestion-save:enabled'); await attempt(page); await page.waitForSelector('.suggestion-reload');
  check('22 SIM: a server failure: generic message, "may already be saved", no raw text, no second send', /may already be saved/.test(await text(page, '.suggestion-maybe')) && !/no such table/.test(await page.content()) && (await n(page, '.suggestion-save')) === 0 && sent.length === 1);
  await start_(900001, 'dismiss'); await page.fill('#suggestionReason', 'why'); answer = 'dead'; await attempt(page); await page.waitForSelector('.suggestion-reload');
  check('22 SIM: server unreachable: friendly message and the same caution', /Cannot reach the server/.test(await text(page, '.suggestion-form')) && (await n(page, '.suggestion-maybe')) === 1);
  await start_(900001, 'accept'); answer = fail(404, 'Suggestion not found', ['Suggestion not found']); await page.waitForSelector('.suggestion-save:enabled'); await attempt(page); await page.waitForSelector('.suggestion-reload');
  check('22 SIM: gone: the message and "Reload"', /Suggestion not found/.test(await text(page, '.suggestion-form')) && (await n(page, '.suggestion-save')) === 0);

  await start_(900001, 'accept'); answer = fail(400, 'Validation Error', [{ assigned_to_id: ['User not found'], due_at: ['Bad time'], other: ['Something else'] }]);
  await page.fill('#suggestionTitle', 'Keep me'); await page.waitForSelector('.suggestion-save:enabled'); await attempt(page); await page.waitForTimeout(500);
  check('23 SIM: field refusals sit beside their fields, others in the message; what was typed stays and can be sent again', (await error(page, 'suggestionAssign')) === 'User not found' && (await error(page, 'suggestionDue')) === 'Bad time' && /Something else/.test(await text(page, '.suggestion-form .alert-danger')) && (await page.inputValue('#suggestionTitle')) === 'Keep me' && (await n(page, '.suggestion-save:enabled')) === 1);

  await start_(900001, 'dismiss'); answer = { ...ok({ ...sim[0], state: 'DISMISSED' }), delay: 2000 }; await page.fill('#suggestionReason', 'slow');
  await page.click('.suggestion-save'); await page.waitForTimeout(400); await page.press('#suggestionReason', 'Escape'); await page.waitForTimeout(100);
  check('24 SIM: while saving: "Saving…", both buttons off, Escape ignored, one request', (await text(page, '.suggestion-save')) === 'Saving…' && (await page.isDisabled('.suggestion-save')) && (await page.isDisabled('.suggestion-cancel')) && (await n(page, '.suggestion-form')) === 1 && sent.length === 1);
  await waitDone(page);

  let contact = ok({ contactId: 900900, fullName: 'Sim Person', doNotContact: true });
  await page.route(CONTACT, (r) => r.fulfill(contact));
  const blockedBy = async () => { await start_(900003, 'accept'); await page.waitForSelector('.suggestion-blocked', { timeout: 8000 }); await page.evaluate(() => document.querySelector('.suggestion-form').requestSubmit()); await page.click('.suggestion-save', { force: true }); await page.waitForTimeout(300); return [await text(page, '.suggestion-blocked'), await page.isDisabled('.suggestion-save'), sent.length]; };
  let got = await blockedBy();
  check('25 SIM: a contact marked Do not contact: Accept is blocked and says why', /Do not contact/.test(got[0]) && got[1] && got[2] === 0, JSON.stringify(got));
  await page.click('.suggestion-cancel'); await page.click(`${row(900003)} .suggestion-dismiss`);
  check('25 SIM: it can still be dismissed', (await n(page, '.suggestion-save:enabled')) === 1);
  contact = fail(404, 'Contact not found', ['Contact not found']); got = await blockedBy();
  check('25 SIM: a deleted contact: blocked', /not found and may have been deleted/.test(got[0]) && got[1] && got[2] === 0, JSON.stringify(got));
  contact = fail(500, 'Server Error', ['boom']); got = await blockedBy();
  check('25 SIM: if the contact cannot be checked: blocked', /Could not check/.test(got[0]) && got[1] && got[2] === 0, JSON.stringify(got));
  contact = ok({ contactId: 900900, fullName: 'Sim Person' }); got = await blockedBy();
  check('25 SIM: an answer that does not say either way: blocked', /Could not check/.test(got[0]) && got[1] && got[2] === 0);
  contact = ok({ contactId: 900900, fullName: 'Sim Person', doNotContact: false }); await start_(900003, 'accept'); await page.waitForSelector('.suggestion-save:enabled', { timeout: 8000 });
  answer = ok({ suggestion: { ...sim[2], state: 'ACCEPTED' }, action: { actionId: 900501, status: 'DRAFT' } }); await attempt(page); await waitDone(page);
  check('26 SIM: a contactable contact: allowed; an untitled one sends only the id', (await n(page, '.suggestion-blocked')) === 0 && same(sent, [{ kind: 'accept', body: { suggestion_id: 900003 } }]) && /Untitled suggestion/.test(await text(page, '#suggestionDone')), JSON.stringify(sent));

  await start_(900001, 'dismiss'); const kept = sim; sim = [{ ...kept[0], state: 'DISMISSED' }, kept[1], kept[2]];
  await page.evaluate(() => window.dispatchEvent(new Event('tp:evidence-changed'))); await page.waitForTimeout(900);
  check('27 SIM: if the open one turns out decided on a re-read, its form closes and the controls are released', (await n(page, '.suggestion-form')) === 0 && !(await page.isDisabled('#suggestionState')) && sent.length === 0);
  sim = kept; await start_(900001, 'dismiss'); await go(page, '/company?id=14'); await page.waitForTimeout(900);
  check('27 SIM: moving to another company leaves no form or note behind', (await n(page, '.suggestion-form, #suggestionDone')) === 0);
  await page.unroute(CONTACT); await page.unroute(ACCEPT); await page.unroute(DISMISS); await page.unroute(LIST);
  check('28 REAL: the SIM section changed nothing on the server', same(await suggestions(), realBefore) && same(await actions(), actionsBefore));
  check('29 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); await guard(ctx); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page, R); const count = await n(page, '#suggestionList > li');
  const buttons = await n(page, '.suggestion-accept:enabled, .suggestion-dismiss:enabled');
  await page.locator('.suggestion-accept').first().click(); await page.waitForSelector('.suggestion-save:enabled'); await page.click('.suggestion-cancel');
  check('30 REAL: SALES (any signed-in person may decide) gets both buttons and the form; nothing sent', count > 0 && buttons === count * 2 && log.writes.length === 0);
  consoleAll.push(...log.console); await ctx.close();

  check('31 only the approved decisions ever reached the server, and nothing was stopped at the browser', allowed.length === Object.keys(APPROVED).length && blocked.length === 0, `let through ${JSON.stringify(allowed.map((a) => `${a.kind}:${a.body.suggestion_id}`))}${blocked.length ? ` stopped ${blocked.join(' | ')}` : ''}`);
  const end = await suggestions(); const endActions = await actions();
  const decidedIds = Object.values(APPROVED);
  const other = changedIds(start, end).filter((id) => !decidedIds.includes(id));
  console.log(`INFO  end: suggestions ${Object.keys(end).length} (new since start: ${Object.keys(end).filter((k) => !start[k])}), follow-ups ${Object.keys(endActions).length} (new: ${Object.keys(endActions).filter((k) => !startActions[k])})`);
  check('32 every suggestion and follow-up that existed before is identical, apart from the approved ones', other.length === 0 && changedIds(startActions, endActions).length === 0, `suggestions ${other}, follow-ups ${changedIds(startActions, endActions)}`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('33 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await Promise.race([browser.close(), sleep(15000)]); // the installed Chrome has hung on close once
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message, '| let through:', JSON.stringify(allowed.map((a) => `${a.kind}:${a.body.suggestion_id}`))); process.exit(2); });
