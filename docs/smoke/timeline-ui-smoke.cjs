// UI smoke test for the contact page's history (GET notes-actions/timeline/get_all/?contact_id=<n>). The screen only reads, but to see notes the
// suite CREATES temporary data: one throwaway company ("SMOKE-<ts> timeline-ui") with contacts, follow-ups and notes, and deletes the company in a
// finally block (which hides everything under it). It deletes only records it created. Companies, contacts, follow-ups and notes that existed before
// the run are compared afterwards. Ids go to $TP_SCRATCH/created-companies.txt. SIM = a labelled stand-in for the timeline request only (there is no
// way to create a suggestion decision through the API): UI logic only, NOT the server.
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
const TIMELINE = '**/api/v1/notes-actions/timeline/get_all/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const MARKUP = 'line one\nline two <img src=x onerror=window.hacked=1> é ₹';
const LONG = `${'long '.repeat(998)}END`;

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const made = async (t, path, body, key) => { const r = await send(t, 'POST', path, body); const id = r.json.data?.[key]; if (!id) throw new Error(`could not create ${path}: ${JSON.stringify(r.json).slice(0, 300)}`); await sleep(60); return id; };
const timeline = async (query) => (await send(token, 'GET', `notes-actions/timeline/get_all/?${query}`)).json.data;
const snapshot = async () => {
  const out = {};
  for (const [name, path] of [['companies', 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc'], ['contacts', 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc'], ['followups', 'notes-actions/action/get_all/?limit=100'], ['notes', 'notes-actions/note/get_all/?limit=100']]) out[name] = (await send(token, 'GET', path)).json.data.data;
  return out;
};
function track(page) {
  const log = { reads: [], writes: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/timeline/get_all/')) log.reads.push({ params: Object.fromEntries(u.searchParams), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
    if (u.pathname.startsWith('/api/v1/') && !u.pathname.includes('/auth/') && r.method() !== 'GET') log.writes.push(`${r.method()} ${u.pathname}`);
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
const ids = (page) => page.$$eval('#timelineList > li', (list) => list.map((li) => `${li.dataset.kind[0]}${li.dataset.itemId}`));
const apiIds = (result) => result.data.map((r) => `${r.kind[0]}${r.id}`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const row = (kind, id) => `#timelineList > li[data-kind="${kind}"][data-item-id="${id}"]`;
const textOf = async (page, kind, id) => (await page.locator(row(kind, id)).innerText()).replace(/\n+/g, ' | ');
const range = (page) => page.locator('#timelineRange').innerText();
const choose = async (page, selector, value) => { await page.selectOption(selector, value); await settled(page); };
const next = async (page) => { await page.click('#contactTimeline button:has-text("Next")'); await settled(page); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const before = await snapshot();
  console.log(`INFO  before the run: ${before.companies.length} companies, ${before.contacts.length} contacts, ${before.followups.length} follow-ups, ${before.notes.length} notes`);
  let company = null;

  try {
    company = await made(token, 'companies/company/create/', { display_name: `SMOKE-${TS} timeline-ui`, owner_id: manager.user.userId }, 'companyId');
    fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${company} ${new Date().toISOString()} timeline UI test\n`);
    const name = (n) => `SMOKE-${TS} ${n}`;
    const contact = (n) => made(token, 'companies/contact/create/', { company_id: company, full_name: name(n) }, 'contactId');
    const C1 = await contact('History'); const C2 = await contact('Nothing'); const C3 = await contact('Gone');
    const action = (t, body) => made(t, 'notes-actions/action/create/', { company_id: company, contact_id: C1, ...body }, 'actionId');
    const note = (t, content, extra = {}) => made(t, 'notes-actions/note/create/', { company_id: company, contact_id: C1, content, ...extra }, 'noteId');
    const done = await action(token, { action_type: 'CALL', status: 'DONE', outcome: 'INTERESTED', completed_at: '2026-01-15T10:00:00Z', title: 'logged long ago' });
    const openOne = await action(token, { action_type: 'SEND_QUOTATION', status: 'OPEN', assigned_to_id: sales.user.userId, due_at: '2026-01-20T09:00:00Z', priority: 'HIGH', channel: 'EMAIL', title: 'send <b>the</b> quotation' });
    const cancelled = await action(sales.accessToken, { action_type: 'MEETING', title: 'cancelled meeting' });
    await send(token, 'PUT', 'notes-actions/action/update_status/', { action_id: cancelled, status: 'CANCELLED' });
    const extra = [];
    for (let i = 1; i <= 4; i += 1) extra.push(await action(token, { action_type: 'OTHER', title: `filler ${i}` }));
    const marked = await note(token, MARKUP);
    const bySales = await note(sales.accessToken, 'written by sales', { note_type: 'MEETING' });
    const reply = await note(token, 'a reply', { parent_note_id: bySales });
    const conflict = await note(token, 'contradicts what we knew', { note_type: 'OBJECTION', verification_status: 'CONFLICTING' });
    const long = await note(token, LONG);
    await made(token, 'companies/contact/create/', { company_id: company, full_name: name('Unused') }, 'contactId');
    await made(token, 'notes-actions/note/create/', { company_id: company, content: 'company only note' }, 'noteId');
    await made(token, 'notes-actions/note/create/', { company_id: company, contact_id: C3, content: 'note of the third contact' }, 'noteId');
    console.log(`INFO  throwaway company #${company}, history contact #${C1} (7 follow-ups, 5 notes)`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

    // ================= first page =================
    log.reads.length = 0; await open(page, C1, name('History'));
    const p = log.reads[0]?.params || {};
    check('1  REAL: opening a contact sends ONE timeline request: contact_id, newest first, page 1, 10 rows, no kind, with a bearer token', log.reads.length === 1 && log.reads[0].bearer && same(p, { contact_id: String(C1), sort_order: 'desc', page_num: '1', limit: '10' }), JSON.stringify(p));
    const page1 = await timeline(`contact_id=${C1}&limit=10`);
    check('2  REAL: the ten rows are the server\'s, in its order, and the range says 1–10 of 12', same(await ids(page), apiIds(page1)) && /Showing 1–10 of 12/.test(await range(page)), (await ids(page)).join(' '));
    check('2  REAL: the company-only note and another contact\'s note are not in this contact\'s history', !/company only note|note of the third contact/.test(await page.locator('#contactTimeline').innerText()));

    // ================= notes =================
    const meeting = await textOf(page, 'NOTE', bySales);
    check('3  REAL note: type, status badge, text and author', /Note · Meeting/.test(meeting) && /user.provided/i.test(meeting) && /written by sales/.test(meeting) && /by Sales/.test(meeting), meeting);
    check('3  REAL note: a reply says "Reply"; a conflicting note shows "Conflicting"', /Reply · General/.test(await textOf(page, 'NOTE', reply)) && /Note · Objection/.test(await textOf(page, 'NOTE', conflict)) && /conflicting/i.test(await textOf(page, 'NOTE', conflict)));
    const shownMarkup = await page.locator(`${row('NOTE', marked)} .timeline-text`).innerText();
    check('3  REAL note: lines are kept and markup is shown as text, never run', shownMarkup === MARKUP && (await page.locator('#contactTimeline img').count()) === 0 && !(await page.evaluate(() => window.hacked)), JSON.stringify(shownMarkup));
    const longText = () => page.locator(`${row('NOTE', long)} .timeline-text`).innerText();
    const short = await longText();
    await page.click(`${row('NOTE', long)} .timeline-more`);
    const full = await longText();
    await page.click(`${row('NOTE', long)} .timeline-more`);
    check('4  REAL note: a long note starts shortened, opens in full and closes again', short.length < 300 && short.endsWith('…') && full === LONG && (await longText()) === short && (await page.locator('.timeline-more').count()) === 1, `${short.length} then ${full.length} characters`);
    await page.screenshot({ path: `${SCRATCH}/timeline-desktop.png`, fullPage: true });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1200);
    await page.locator('#contactTimeline').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => ({ right: Math.round(document.getElementById('contactTimeline').getBoundingClientRect().right), page: document.documentElement.scrollWidth, width: window.innerWidth }));
    await page.screenshot({ path: `${SCRATCH}/timeline-mobile.png` });
    check('4  REAL: at 375px the card fits and the page does not scroll sideways', fits.right <= fits.width && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(600);

    // ================= follow-ups and paging =================
    log.reads.length = 0; await next(page);
    const page2 = await timeline(`contact_id=${C1}&limit=10&page_num=2`);
    check('5  REAL: "Next" asks for page 2 and shows its two rows (11–12 of 12)', log.reads.length === 1 && log.reads[0].params.page_num === '2' && same(await ids(page), apiIds(page2)) && /Showing 11–12 of 12/.test(await range(page)));
    log.reads.length = 0; await choose(page, '#timelineKind', 'ACTION');
    const actions = await timeline(`contact_id=${C1}&limit=10&kind=ACTION`);
    check('6  REAL: "Follow-ups" asks for kind=ACTION from page 1 and shows only follow-ups', log.reads.length === 1 && log.reads[0].params.kind === 'ACTION' && log.reads[0].params.page_num === '1' && same(await ids(page), apiIds(actions)) && (await ids(page)).every((i) => i.startsWith('A')) && (await ids(page)).length === 7);
    const doneText = await textOf(page, 'ACTION', done);
    const finished = await page.evaluate(() => new Date('2026-01-15T10:00:00Z').toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }));
    check('7  REAL done follow-up: title, "Done", type, priority, outcome, assignee, the day it was finished and who added it; the channel is not repeated', ['logged long ago', 'Done', 'Call · Medium priority', 'Outcome: Interested', 'Assigned to Manager', `Finished ${finished}`, 'added by Manager'].every((t) => doneText.includes(t)) && !/Call · Call/.test(doneText), doneText);
    const openText = await textOf(page, 'ACTION', openOne);
    check('7  REAL open follow-up: "Open", "Overdue", channel, "High priority", due date, assignee; markup in the title stays text', ['send <b>the</b> quotation', 'Open', 'Overdue', 'Send quotation · Email · High priority', 'Due ', 'Assigned to Sales', 'Added '].every((t) => openText.includes(t)) && (await page.locator(`${row('ACTION', openOne)} b b`).count()) === 0, openText);
    const cancelText = await textOf(page, 'ACTION', cancelled);
    check('7  REAL cancelled follow-up: "Cancelled", no "Overdue", added by Sales', cancelText.includes('Cancelled') && !cancelText.includes('Overdue') && cancelText.includes('by Sales'), cancelText);
    log.reads.length = 0; await choose(page, '#timelineOrder', 'asc');
    check('8  REAL: "Oldest first" asks sort_order=asc, keeps the kind and puts the long-ago call first', log.reads.length === 1 && log.reads[0].params.sort_order === 'asc' && log.reads[0].params.kind === 'ACTION' && (await ids(page))[0] === `A${done}`);
    await choose(page, '#timelineKind', 'NOTE');
    check('8  REAL: "Notes" shows only the five notes', (await ids(page)).length === 5 && (await ids(page)).every((i) => i.startsWith('N')) && same(await ids(page), apiIds(await timeline(`contact_id=${C1}&limit=10&kind=NOTE&sort_order=asc`))));
    await choose(page, '#timelineKind', 'SUGGESTION_DECISION');
    check('8  REAL: "Suggestion decisions" has none and says so', (await page.locator('#timelineEmpty').innerText()) === 'Nothing of this kind for this contact.' && (await page.locator('#timelineList').count()) === 0);
    await choose(page, '#timelineKind', ''); await choose(page, '#timelineOrder', 'desc'); await next(page);
    log.reads.length = 0; await choose(page, '#timelineOrder', 'asc');
    check('9  REAL: changing the order on page 2 goes back to page 1', log.reads.length === 1 && log.reads[0].params.page_num === '1' && /Showing 1–10 of 12/.test(await range(page)));

    // ================= other contacts =================
    await open(page, C2, name('Nothing'));
    check('10 REAL: a contact with no history says so, with no list and no pager', (await page.locator('#timelineEmpty').innerText()) === 'No notes or follow-ups for this contact yet.' && (await page.locator('#timelineList, #timelineRange').count()) === 0);
    log.reads.length = 0; await open(page, C1, name('History'));
    check('10 REAL: moving between contacts starts again: all activity, newest first, page 1', (await page.inputValue('#timelineKind')) === '' && (await page.inputValue('#timelineOrder')) === 'desc' && log.reads.length === 1 && log.reads[0].params.page_num === '1' && log.reads[0].params.contact_id === String(C1));
    await page.click(`${row('ACTION', extra[3])} a`); await page.waitForURL(`**/followup-detail?id=${extra[3]}`, { timeout: 5000 }); await page.waitForSelector('text=filler 4');
    check('11 REAL: a follow-up\'s title opens that follow-up', page.url().endsWith(`/followup-detail?id=${extra[3]}`));
    for (const row16 of before.contacts.filter((c) => c.contactId === 16)) {
      await open(page, row16.contactId, row16.fullName);
      const truth = await timeline('contact_id=16&limit=10');
      check('12 REAL, existing data: an earlier contact\'s history matches the server', same(await ids(page), apiIds(truth)) && truth.totalCount > 0, `${truth.totalCount} entries`);
    }

    // ================= the history changes underneath =================
    await open(page, C1, name('History'));
    for (const id of [extra[0], extra[1]]) await send(token, 'DELETE', `notes-actions/action/delete/?action_id=${id}`);
    log.reads.length = 0; await next(page); await page.waitForFunction(() => /1–10 of 10/.test(document.querySelector('#timelineRange')?.textContent || ''), null, { timeout: 8000 });
    check('13 REAL: if entries were removed and page 2 no longer exists, it goes back to page 1 without an error', same(log.reads.map((r) => r.params.page_num), ['2', '1']) && (await page.locator('#contactTimeline .alert-danger').count()) === 0, log.reads.map((r) => r.params.page_num).join(','));
    await open(page, C3, name('Gone'));
    await send(token, 'DELETE', `companies/contact/delete/?contact_id=${C3}`);
    await choose(page, '#timelineOrder', 'asc');
    check('14 REAL: a contact deleted meanwhile: the card says the history is not available, with no red error', /not available/.test(await page.locator('#timelineGone').innerText()) && (await page.locator('#contactTimeline .alert-danger, #timelineList').count()) === 0);
    check('15 REAL: the page sent nothing but reads', log.writes.length === 0, log.writes.join(', '));

    // ================= SIM (stand-in timeline) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    const blank = { noteType: null, content: null, verificationStatus: null, parentNoteId: null, actionType: null, channel: null, status: null, priority: null, outcome: null, dueAt: null, isOverdue: null, assignedToName: null, suggestionType: null, state: null, decisionReason: null, acceptedActionId: null, companyId: company, contactId: C1, contactName: 'x', actorId: 1, actorName: 'Manager', occurredAt: '2026-10-01T10:00:00Z' };
    const rows = [
      { ...blank, kind: 'SUGGESTION_DECISION', id: 1, title: '<img src=x onerror=window.hacked=2>Offer a sample', suggestionType: 'NEXT_ACTION', state: 'ACCEPTED', acceptedActionId: done },
      { ...blank, kind: 'SUGGESTION_DECISION', id: 2, title: 'Call again', state: 'DISMISSED', decisionReason: 'Already <b>done</b>' },
      { ...blank, kind: 'ACTION', id: 3, title: null, actionType: 'TELEPATHY', status: 'LOST', priority: 'URGENT', channel: 'PIGEON', outcome: 'SHRUG', actorName: null, occurredAt: 'not a date' },
      { ...blank, kind: 'NOTE', id: 4, title: 'RUMOUR', noteType: 'RUMOUR', content: '', verificationStatus: 'MAYBE' },
      { ...blank, kind: 'HOLOGRAM', id: 5, title: 'secret' },
    ];
    const answer = (data) => sim(200, { status: true, message: 'Timeline fetched', data: { presentPage: 1, totalPage: 1, totalCount: data.length, data } });
    const standIn = (r) => r.fulfill(answer(rows));
    await page.route(TIMELINE, standIn);
    await open(page, C2, name('Nothing'));
    const accepted = await textOf(page, 'SUGGESTION_DECISION', 1); const dismissed = await textOf(page, 'SUGGESTION_DECISION', 2);
    check('16 SIM: suggestion decisions show title, state, type, reason, who decided and a link to the follow-up; hostile text stays text', accepted.includes('Accepted') && accepted.includes('Next action') && accepted.includes('Decided ') && (await page.locator(`${row('SUGGESTION_DECISION', 1)} a[href="/followup-detail?id=${done}"]`).count()) === 1 && dismissed.includes('Dismissed') && dismissed.includes('Reason: Already <b>done</b>') && (await page.locator(`${row('SUGGESTION_DECISION', 2)} a`).count()) === 0 && (await page.locator('#contactTimeline img').count()) === 0 && !(await page.evaluate(() => window.hacked)), `${accepted} // ${dismissed}`);
    const odd = await textOf(page, 'ACTION', 3); const oddNote = await textOf(page, 'NOTE', 4);
    check('16 SIM: unrecognised values and a missing author or date read "Unknown"; no raw code is shown', (odd.match(/Unknown/g) || []).length >= 6 && !/TELEPATHY|LOST|URGENT|PIGEON|SHRUG/.test(odd) && /Note · Unknown/.test(oddNote) && !/RUMOUR|MAYBE/.test(oddNote), `${odd} // ${oddNote}`);
    check('16 SIM: an unrecognised kind of entry reads "Unknown activity" and shows none of its content', /Unknown activity/.test(await textOf(page, 'HOLOGRAM', 5)) && !/secret/.test(await page.locator('#contactTimeline').innerText()));
    await page.unroute(TIMELINE, standIn);

    const failing = (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: notes'] }));
    await page.route(TIMELINE, failing);
    await open(page, C1, name('History')); await page.waitForSelector('#timelineRetry');
    check('17 SIM: a 500 stays inside the card, with a generic message and "Try again"; the contact stays on screen; raw server text never appears', /Something went wrong/.test(await page.locator('#contactTimeline').innerText()) && !/no such table/.test(await page.content()) && (await page.locator('#contactDetails').count()) === 1);
    await page.unroute(TIMELINE, failing);
    await page.click('#timelineRetry'); await settled(page); await page.waitForSelector('#timelineList');
    check('17 REAL: "Try again" then shows the real history', (await ids(page)).length === 10);
    const dead = (r) => r.abort();
    await page.route(TIMELINE, dead);
    await choose(page, '#timelineKind', 'NOTE'); await page.waitForSelector('#timelineRetry');
    check('18 SIM: server unreachable: friendly message, and no stale rows under it', /Cannot reach the server/.test(await page.locator('#contactTimeline').innerText()) && (await page.locator('#timelineList').count()) === 0);
    await page.unroute(TIMELINE, dead);
    const slow = async (r) => { await sleep(1500); await r.continue(); };
    await page.route(TIMELINE, slow);
    await go(page, `/contact-detail?id=${C2}`); await page.waitForSelector('#contactTimeline');
    const loading = /Loading history/.test(await page.locator('#contactTimeline').innerText());
    await settled(page);
    check('18 SIM: while the answer is pending the card says "Loading history…"', loading);
    await page.unroute(TIMELINE, slow);
    let first = true;
    const overtaken = async (r) => { if (first) { first = false; await sleep(1500); await r.fulfill(answer([rows[1]])).catch(() => {}); } else await r.continue(); };
    await open(page, C1, name('History'));
    await page.route(TIMELINE, overtaken);
    await page.selectOption('#timelineKind', 'ACTION'); await page.waitForTimeout(200); await page.selectOption('#timelineKind', 'NOTE');
    await page.waitForTimeout(2200); await settled(page);
    check('19 SIM: a slow older answer never replaces a newer one', (await ids(page)).length === 5 && (await ids(page)).every((i) => i.startsWith('N')), (await ids(page)).join(' '));
    await page.unroute(TIMELINE, overtaken);
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, C1, name('History'));
    check('20 REAL: SALES sees the same history', same(await ids(page), apiIds(await timeline(`contact_id=${C1}&limit=10`))) && log.writes.length === 0);
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    if (company) { const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${company}`); if (r.status === 200) console.log(`SWEEP deleted throwaway company #${company}`); }
  }

  const after = await snapshot();
  check('21 every company, contact, follow-up and note that existed before the run is IDENTICAL afterwards', same(after, before), `${after.companies.length} companies, ${after.contacts.length} contacts, ${after.followups.length} follow-ups, ${after.notes.length} notes`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('22 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
