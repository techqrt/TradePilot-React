// UI smoke test for the company page's "Suggestions" card (GET notes-actions/suggestion/get_all/ and get/). READ-ONLY: it signs in
// as MANAGER and SALES and creates, changes and deletes nothing; accept and dismiss are blocked in the browser and never pressed through
// (suggestion-decide-ui-smoke.cjs covers them). READ_ID (default 50) is a company
// with real suggestions, some citing evidence; OTHER_ID (105) another, EMPTY_ID (14) one without any. SIM = a labelled stand-in for a
// request: UI logic only, NOT the server. ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50); const OTHER = Number(E.OTHER_ID || 105); const NONE = Number(E.EMPTY_ID || 14);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/notes-actions/suggestion/get_all/**';
const ONE = '**/api/v1/notes-actions/suggestion/get/?**';
const CLAIMS = '**/api/v1/evidence/claim/get_all/**';
const TYPE = { NEXT_ACTION: 'Next action', OPENING_MESSAGE: 'Opening message', APPROACH: 'Approach', CONTACT_TO_APPROACH: 'Contact to approach', TIMING: 'Timing', RESEARCH_GAP: 'Research gap' };
const PRIORITY = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };
const STATUS = { VERIFIED: 'Verified', USER_PROVIDED: 'User-provided', INFERRED: 'Inferred', UNVERIFIED: 'Unverified', CONFLICTING: 'Conflicting' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let token = null;
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
const readAll = async (path) => { const rows = []; for (let page = 1; ; page += 1) { const d = await get(`${path}&limit=100&page_num=${page}`); rows.push(...d.data); if (page >= d.totalPage) return rows; } };
const suggestionsOf = (id) => readAll(`notes-actions/suggestion/get_all/?company_id=${id}`);
const newest = (rows) => [...rows].sort((a, b) => b.suggestionId - a.suggestionId);
const waiting = (rows) => newest(rows.filter((s) => s.state === 'SUGGESTED')).map((s) => s.suggestionId);
function track(page) {
  const log = { reads: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; if (r.method() === 'GET') log.reads.push({ path: u.pathname.replace('/api/v1/', ''), params: Object.fromEntries(u.searchParams) }); else log.writes.push(`${r.method()} ${u.pathname}`); });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  return log;
}
const reads = (log, path) => log.reads.filter((r) => r.path === path);
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const open = async (page, id) => { await go(page, '/settings'); await go(page, `/company?id=${id}`); // not via the dashboard: it reads suggestions too, and stand-ins would catch that
   await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await page.waitForFunction(() => ['companySuggestions', 'companyEvidence'].every((i) => { const e = document.getElementById(i); return e && !/Loading/.test(e.textContent); }), null, { timeout: 15000 }); await page.waitForTimeout(500); };
const listed = (page) => page.$$eval('#suggestionList > li', (l) => l.map((li) => Number(li.dataset.suggestion)));
const text = (page, selector) => page.locator(selector).innerText();
const n = (page, selector) => page.locator(selector).count();
const row = (id) => `#suggestionList > li[data-suggestion="${id}"]`;
const walk = async (page, each) => { const ids = []; for (;;) { const here = await listed(page); ids.push(...here); if (each) await each(here); if (!(await n(page, '#suggestionNext:enabled'))) return ids; await page.click('#suggestionNext'); } };
const rowWrong = async (page, all, ids) => {
  const wrong = [];
  for (const id of ids) {
    const s = all.find((x) => x.suggestionId === id); const t = (await text(page, row(id))).toLowerCase();
    const want = [s.title, s.rationale, s.missingInformation, s.body, TYPE[s.suggestionType], `Priority: ${PRIORITY[s.priorityHint]}`, STATUS[s.verificationStatus], `Confidence ${s.confidence ?? 'Unknown'}`, s.generatedBy && `Generated by ${s.generatedBy}`, s.researchRunId && `Research run #${s.researchRunId}`, s.evidenceClaimCount ? `it cites` : 'Cites no evidence.'].filter(Boolean);
    const missing = want.filter((w) => !t.includes(String(w).toLowerCase()));
    const button = s.evidenceClaimCount ? (await text(page, `${row(id)} .suggestion-cites`)) === `Show the ${s.evidenceClaimCount} evidence entr${s.evidenceClaimCount === 1 ? 'y' : 'ies'} it cites` : (await n(page, `${row(id)} .suggestion-cites`)) === 0;
    if (missing.length || !button) wrong.push(`${id}: ${missing.join(' / ')}`);
  }
  return wrong;
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = manager.data.accessToken;

  const DECISION = /\/notes-actions\/suggestion\/(accept|dismiss)\//;
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.route(DECISION, (r) => r.abort()); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= the real company =================
  const all = await suggestionsOf(R); const claims = await readAll(`evidence/claim/get_all/?company_id=${R}`);
  const ids = waiting(all); const decided = all.length - ids.length;
  console.log(`INFO  #${R}: ${all.length} suggestions, ${ids.length} waiting, ${all.filter((s) => s.evidenceClaimCount).length} cite evidence`);
  log.reads.length = 0; await open(page, R);
  const list = reads(log, 'notes-actions/suggestion/get_all/');
  check('1  REAL: one list read with this company id and 100 per page; no suggestion is opened and the evidence is read only once', list.length === 1 && same(list[0].params, { company_id: String(R), page_num: '1', limit: '100' }) && reads(log, 'notes-actions/suggestion/get/').length === 0 && reads(log, 'evidence/claim/get_all/').length === Math.ceil(claims.length / 100), `list ${list.length}, claims ${reads(log, 'evidence/claim/get_all/').length}`);
  const num = (s) => all.filter((x) => x.state === s).length;
  check('2  REAL: the totals equal the server', (await text(page, '#suggestionTotals')) === `${num('SUGGESTED')} waiting for a decision · ${num('ACCEPTED')} accepted · ${num('DISMISSED')} dismissed`, await text(page, '#suggestionTotals'));
  check('3  REAL: it starts with those waiting, newest first, 8 per page', (await page.inputValue('#suggestionState')) === 'SUGGESTED' && same(await listed(page), ids.slice(0, 8)) && (await text(page, '#suggestionRange')) === `Showing 1–${Math.min(8, ids.length)} of ${ids.length}`);
  check('4  REAL: the card says these are recommendations and that deciding cannot be undone; each waiting one has Accept and Dismiss', /not confirmed buyer intent, and one can stay listed/.test(await text(page, '#companySuggestions')) && /Neither can be undone/.test(await text(page, '#companySuggestions')) && (await n(page, '.suggestion-accept')) === (await n(page, '#suggestionList > li')) && (await n(page, '.suggestion-dismiss')) === (await n(page, '#suggestionList > li')));
  await page.locator('#companySuggestions').screenshot({ path: `${SCRATCH}/suggestions.png` });
  let wrong = [];
  const walked = await walk(page, async (here) => { wrong = wrong.concat(await rowWrong(page, all, here)); });
  check('5  REAL: every suggestion shows its title, reason, missing information, type, priority, status, confidence, source and cited count as the server holds them', wrong.length === 0, wrong.join(' | '));
  check('6  REAL: paging reaches each one once, in order, without asking the server again', same(walked, ids) && reads(log, 'notes-actions/suggestion/get_all/').length === 1);
  await page.selectOption('#suggestionState', 'ACCEPTED');
  check('7  REAL: a state with nothing says so', num('ACCEPTED') > 0 || (await text(page, '#suggestionNoMatch')) === 'No suggestions match.');
  await page.selectOption('#suggestionState', '');
  check('7  REAL: "All states" shows every suggestion', same(await walk(page), newest(all).map((s) => s.suggestionId)));
  await page.selectOption('#suggestionState', 'SUGGESTED');
  const options = await page.$$eval('#suggestionType option', (l) => l.map((o) => o.textContent));
  const types = [...new Set(all.filter((s) => s.state === 'SUGGESTED').map((s) => s.suggestionType))];
  check('8  REAL: the type list offers exactly the types present, with counts', same(options.sort(), [`All types (${ids.length})`, ...types.map((t) => `${TYPE[t]} (${all.filter((s) => s.state === 'SUGGESTED' && s.suggestionType === t).length})`)].sort()), options.join(' | '));
  await page.selectOption('#suggestionType', types[0]);
  check('8  REAL: choosing a type shows only that type', same(await walk(page), newest(all.filter((s) => s.state === 'SUGGESTED' && s.suggestionType === types[0])).map((s) => s.suggestionId)));
  await page.selectOption('#suggestionType', '');
  const word = all.find((s) => s.state === 'SUGGESTED').title.split(': ').pop();
  await page.fill('#suggestionSearch', `  ${word.toUpperCase()} `);
  const found = ids.filter((id) => { const s = all.find((x) => x.suggestionId === id); return [s.title, s.body, s.rationale, s.missingInformation, s.contactName].some((t) => String(t || '').toLowerCase().includes(word.toLowerCase())); });
  check('9  REAL: searching ignores capitals and spaces', found.length > 0 && same(await walk(page), found), `"${word}": ${found.length}`);
  await page.fill('#suggestionSearch', 'zzzzqqqq');
  check('9  REAL: nothing found says so', (await text(page, '#suggestionNoMatch')) === 'No suggestions match.' && (await n(page, '#suggestionList li, #suggestionRange')) === 0);

  // ---- the cited evidence
  const citing = newest(all.filter((s) => s.evidenceClaimCount > 0)); const target = citing[0];
  const detail = await get(`notes-actions/suggestion/get/?suggestion_id=${target.suggestionId}`);
  await page.fill('#suggestionSearch', target.title);
  log.reads.length = 0; await page.click(`${row(target.suggestionId)} .suggestion-cites`); await page.waitForSelector(`${row(target.suggestionId)} [data-cited]`, { timeout: 8000 });
  const opened = reads(log, 'notes-actions/suggestion/get/');
  check('10 REAL: "Show" reads that one suggestion by id', opened.length === 1 && same(opened[0].params, { suggestion_id: String(target.suggestionId) }) && (await page.getAttribute(`${row(target.suggestionId)} .suggestion-cites`, 'aria-expanded')) === 'true');
  const cited = await page.$$eval(`${row(target.suggestionId)} [data-cited]`, (l) => l.map((e) => [Number(e.dataset.cited), e.querySelector('.claim-source a')?.getAttribute('href') || null, e.querySelector('.claim-source a')?.rel || '']));
  const block = await text(page, `${row(target.suggestionId)} .suggestion-evidence`);
  const want = detail.evidenceClaimIds.map((id) => claims.find((c) => c.claimId === id));
  check('11 REAL: the entries shown are exactly the cited ones, each with its field, value and safe source link', same(cited.map((c) => c[0]).sort(), [...detail.evidenceClaimIds].sort()) && want.every((c) => block.includes(c.fieldLabel) && [].concat(c.value).every((v) => block.includes(String(v)))) && cited.every(([id, href, rel]) => href === (claims.find((c) => c.claimId === id).sourceUrl || null) && (!href || /noopener/.test(rel))), `#${target.suggestionId} cites ${detail.evidenceClaimIds.join(',')}`);
  await page.locator(row(target.suggestionId)).screenshot({ path: `${SCRATCH}/suggestion-evidence.png` });
  await page.click(`${row(target.suggestionId)} .suggestion-cites`);
  check('12 REAL: "Hide" removes them', (await n(page, `${row(target.suggestionId)} .suggestion-evidence`)) === 0);
  await page.click(`${row(target.suggestionId)} .suggestion-cites`); await page.waitForSelector(`${row(target.suggestionId)} [data-cited]`);
  check('12 REAL: opening again reads it afresh', reads(log, 'notes-actions/suggestion/get/').length === 2);
  const conflicts = await readAll(`evidence/conflict/get_all/?company_id=${R}`);
  const isSettled = (c) => c && c.status !== 'OPEN';
  const outcomes = [];
  for (const s of citing.filter((x) => x.state === 'SUGGESTED')) {
    const d = await get(`notes-actions/suggestion/get/?suggestion_id=${s.suggestionId}`);
    const want_ = d.evidenceClaimIds.some((id) => isSettled(conflicts.find((c) => c.conflictId === claims.find((x) => x.claimId === id)?.conflictSetId)));
    await page.fill('#suggestionSearch', s.title);
    if (!(await n(page, `${row(s.suggestionId)} .suggestion-evidence`))) await page.click(`${row(s.suggestionId)} .suggestion-cites`);
    await page.waitForSelector(`${row(s.suggestionId)} [data-cited]`);
    outcomes.push([s.suggestionId, want_, (await n(page, `${row(s.suggestionId)} .suggestion-settled`)) === 1]);
    if (want_) await page.locator(row(s.suggestionId)).screenshot({ path: `${SCRATCH}/suggestion-settled.png` });
  }
  check('12b REAL: a waiting suggestion whose conflict has been decided says so; one with an open conflict does not', outcomes.every(([, w, got]) => w === got) && outcomes.some(([, w]) => !w), outcomes.map(([id, w, got]) => `#${id}:${got ? 'noted' : 'no note'}`).join(' '));
  await page.fill('#suggestionSearch', target.title);
  if (!(await n(page, `${row(target.suggestionId)} .suggestion-evidence`))) await page.click(`${row(target.suggestionId)} .suggestion-cites`);
  await page.waitForSelector(`${row(target.suggestionId)} [data-cited]`);
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1400);
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, right: Math.round(document.getElementById('companySuggestions').getBoundingClientRect().right) }));
  await page.locator('#companySuggestions').screenshot({ path: `${SCRATCH}/suggestions-mobile.png` });
  check('13 REAL: at 375px the card with evidence open fits and the page does not scroll sideways', fit.page <= fit.width && fit.right <= fit.width, JSON.stringify(fit));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.fill('#suggestionSearch', ''); await page.waitForTimeout(500);
  log.reads.length = 0; await page.evaluate(() => window.dispatchEvent(new Event('tp:evidence-changed'))); await page.waitForTimeout(1200);
  check('14 REAL: when the evidence changes the suggestions are read again, once', reads(log, 'notes-actions/suggestion/get_all/').length === 1 && (await n(page, '#suggestionList li')) > 0);

  // ================= other companies =================
  await page.selectOption('#suggestionState', ''); await page.fill('#suggestionSearch', 'a');
  const others = await suggestionsOf(OTHER);
  log.reads.length = 0; await go(page, `/company?id=${OTHER}`); await page.waitForTimeout(1500);
  check('15 REAL: moving straight to another company shows only its suggestions, filters reset, no evidence open', reads(log, 'notes-actions/suggestion/get_all/').length === 1 && (await page.inputValue('#suggestionState')) === 'SUGGESTED' && (await page.inputValue('#suggestionSearch')) === '' && same(await listed(page), waiting(others).slice(0, 8)) && (await n(page, '.suggestion-evidence')) === 0, `#${OTHER}: ${others.length}`);
  const none = await suggestionsOf(NONE); await open(page, NONE);
  check('16 REAL: a company without suggestions says so, with no filters or counts', none.length === 0 && (await text(page, '#suggestionsEmpty')) === 'There are no suggestions for this company.' && (await n(page, '#suggestionList, #suggestionState, #suggestionTotals')) === 0);
  await go(page, '/company?id=999999'); await page.waitForTimeout(900);
  check('17 REAL: a company that does not exist: the card is hidden and there is no red error', (await page.locator('#companySuggestions').isHidden()) && (await n(page, '.alert-danger')) === 0);
  log.reads.length = 0; for (const bad of ['abc', '0', '1.5', '', '1%20OR%201=1']) await go(page, `/company?id=${bad}`);
  check('17 REAL: an invalid or empty company link reads no suggestions', reads(log, 'notes-actions/suggestion/get_all/').length === 0 && (await n(page, '#companySuggestions')) === 0);

  // ================= SIM =================
  const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
  const rows = (list_, p = 1, pages = 1) => ok({ presentPage: p, totalPage: pages, totalCount: list_.length, data: list_ });
  const boom = { status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Server Error', error: ['no such table: suggestions'] }) };
  const base = { suggestionId: 1, companyId: R, contactId: null, contactName: null, label: 'Recommendation', suggestionType: 'NEXT_ACTION', title: 'Sim title', body: '', rationale: 'because', missingInformation: '', suggestedWindow: null, priorityHint: 'HIGH', verificationStatus: 'INFERRED', confidence: 0, generatedBy: 'sim', researchRunId: null, generatedAt: '2026-10-01T10:00:00Z', state: 'SUGGESTED', decidedById: null, decidedByName: null, decidedAt: null, decisionReason: null, overrideReason: null, acceptedActionId: null, evidenceClaimCount: 0 };
  const sim = [
    { ...base, suggestionId: 4, title: '<img src=x onerror=window.hacked=1>', body: `<script>window.hacked=2</script> ${'long '.repeat(100)}`, rationale: '<a href="javascript:window.hacked=3">go</a>', suggestionType: 'OPENING_MESSAGE', suggestedWindow: 'next week', contactId: 12, contactName: 'Sim Person', evidenceClaimCount: 2 },
    { ...base, suggestionId: 3, title: '', suggestionType: 'BRAND_NEW', priorityHint: 'URGENT', verificationStatus: 'MAGIC', confidence: null },
    { ...base, suggestionId: 2, title: 'Taken', state: 'ACCEPTED', decidedById: 5, decidedByName: 'Pat Sim', decidedAt: '2026-10-02T10:00:00Z', overrideReason: 'earlier date', acceptedActionId: 77 },
    { ...base, suggestionId: 1, title: 'Refused', state: 'DISMISSED', decidedByName: 'Pat Sim', decidedAt: '2026-10-02T10:00:00Z', decisionReason: 'not relevant' },
    { ...base, suggestionId: 0, title: 'Odd state', state: 'PARKED' },
  ];
  const standIn = (r) => r.fulfill(rows(sim));
  await page.route(LIST, standIn); await open(page, R);
  const t = await text(page, '#suggestionList');
  check('18 SIM: hostile text stays text', (await n(page, '#suggestionList img, #suggestionList script, #suggestionList a[href^="javascript"]')) === 0 && !(await page.evaluate(() => window.hacked)) && /<script>/.test(t) && /<img/.test(t));
  check('18 SIM: a long text is shortened with a button for the rest; timing and contact link are shown', (await n(page, `${row(4)} .claim-more`)) === 1 && /Suggested timing: next week/.test(await text(page, row(4))) && (await page.getAttribute(`${row(4)} a[href*="contact-detail"]`, 'href')) === '/contact-detail?id=12' && /Confidence 0/.test(await text(page, row(4))));
  const odd = await text(page, row(3));
  check('19 SIM: an unrecognised type, priority and status read "Unknown"; an empty title and confidence are named', !/BRAND_NEW|URGENT|MAGIC/.test(odd) && /Untitled suggestion/.test(odd) && /Priority: Unknown/i.test(odd) && /Confidence Unknown/.test(odd), odd.replace(/\n/g, ' | '));
  check('20 SIM: only the waiting ones are listed first; totals count each state', same(await listed(page), [4, 3]) && (await text(page, '#suggestionTotals')) === '2 waiting for a decision · 1 accepted · 1 dismissed');
  await page.selectOption('#suggestionState', 'ACCEPTED');
  const taken = await text(page, row(2));
  check('21 SIM: an accepted one shows who, when, what changed and a link to the follow-up', /Accepted/i.test(taken) && /by Pat Sim/.test(taken) && /Changed because: earlier date/.test(taken) && (await page.getAttribute(`${row(2)} a[href*="followup-detail"]`, 'href')) === '/followup-detail?id=77');
  await page.selectOption('#suggestionState', 'DISMISSED');
  check('21 SIM: a dismissed one shows its reason and no follow-up link', /Reason: not relevant/.test(await text(page, row(1))) && (await n(page, `${row(1)} a`)) === 0);
  await page.selectOption('#suggestionState', '');
  check('21 SIM: an unrecognised state reads "Unknown"', /Unknown/i.test(await text(page, `${row(0)} .suggestion-state`)) && !/PARKED/.test(await text(page, '#companySuggestions')));
  await page.selectOption('#suggestionState', 'SUGGESTED');
  let answer = boom;
  const one = (r) => (answer === 'dead' ? r.abort() : r.fulfill(answer));
  await page.route(ONE, one); await page.click(`${row(4)} .suggestion-cites`); await page.waitForSelector(`${row(4)} .suggestion-retry`);
  check('22 SIM: if reading the evidence fails: generic message and "Try again", no raw text', !/no such table/.test(await page.content()) && (await n(page, `${row(4)} [data-cited]`)) === 0);
  answer = ok({ ...sim[0], evidenceClaimIds: [claims[0].claimId, 999999999] }); await page.click(`${row(4)} .suggestion-retry`); await page.waitForSelector(`${row(4)} [data-cited]`);
  check('22 SIM: "Try again" works; a cited entry that is not listed is counted', (await n(page, `${row(4)} [data-cited]`)) === 1 && /1 cited entry is not listed here/.test(await text(page, `${row(4)} .suggestion-unlisted`)));
  answer = 'dead'; await page.click(`${row(4)} .suggestion-cites`); await page.click(`${row(4)} .suggestion-cites`); await page.waitForSelector(`${row(4)} .suggestion-retry`);
  check('22 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await text(page, row(4))));
  const CONFLICTS = '**/api/v1/evidence/conflict/get_all/**';
  const noConflicts = (r) => r.fulfill(boom);
  await page.route(CONFLICTS, noConflicts); answer = ok({ ...sim[0], evidenceClaimIds: [claims[0].claimId] }); await open(page, R);
  await page.click(`${row(4)} .suggestion-cites`); await page.waitForSelector(`${row(4)} [data-cited]`);
  check('22 SIM: if the conflicts cannot be read the cited entries still show', (await n(page, `${row(4)} [data-cited]`)) === 1 && (await n(page, `${row(4)} .suggestion-settled`)) === 0);
  await page.unroute(CONFLICTS, noConflicts);
  const disputed = claims.find((c) => c.conflictSetId);
  const resolved = (r) => r.fulfill(rows([{ conflictId: disputed.conflictSetId, companyId: R, status: 'RESOLVED' }]));
  await page.route(CONFLICTS, resolved); answer = ok({ ...sim[0], evidenceClaimIds: [disputed.claimId] }); await open(page, R);
  await page.click(`${row(4)} .suggestion-cites`); await page.waitForSelector(`${row(4)} [data-cited]`);
  check('22b SIM: a waiting suggestion whose conflict has been decided says so', (await n(page, `${row(4)} .suggestion-settled`)) === 1);
  await page.unroute(CONFLICTS, resolved);
  await page.unroute(ONE, one); await page.unroute(LIST, standIn);
  const asked = [];
  const paged = (r) => { const p = Number(new URL(r.request().url()).searchParams.get('page_num')); asked.push(p); return r.fulfill(rows([{ ...base, suggestionId: p }], p, 3)); };
  await page.route(LIST, paged); await open(page, R);
  check('23 SIM: when the server has several pages, all are read and joined', same([...asked].sort(), [1, 2, 3]) && same(await listed(page), [3, 2, 1]), JSON.stringify(asked));
  await page.unroute(LIST, paged);
  const halfway = (r) => (new URL(r.request().url()).searchParams.get('page_num') === '2' ? r.fulfill(boom) : r.fulfill(rows([{ ...base, suggestionId: 9 }], 1, 2)));
  await page.route(LIST, halfway); await open(page, R);
  check('23 SIM: if one page fails nothing partial is shown', (await n(page, '#companySuggestions .section-retry')) === 1 && (await n(page, '#suggestionList, #suggestionTotals')) === 0 && !/no such table/.test(await page.content()) && (await n(page, '#evidenceList li')) > 0);
  await page.unroute(LIST, halfway); await page.click('#companySuggestions .section-retry'); await page.waitForSelector('#suggestionList li', { timeout: 8000 });
  check('23 REAL: "Try again" then shows the real suggestions', same(await listed(page), ids.slice(0, 8)));
  const dead = (r) => r.abort();
  await page.route(LIST, dead); await open(page, R);
  check('24 SIM: list unreachable: friendly message', /Cannot reach the server/.test(await text(page, '#companySuggestions')));
  await page.unroute(LIST, dead);
  check('25 REAL: nothing was sent that changes data, and accept or dismiss was never asked for', log.writes.length === 0 && !log.reads.some((r) => /accept|dismiss/.test(r.path)), log.writes.join(', '));
  check('25 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); await ctx.route(DECISION, (r) => r.abort()); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page, R); await page.fill('#suggestionSearch', target.title); await page.click(`${row(target.suggestionId)} .suggestion-cites`); await page.waitForSelector(`${row(target.suggestionId)} [data-cited]`);
  check('26 REAL: SALES sees the same suggestions and cited evidence, and sends no change', (await n(page, `${row(target.suggestionId)} [data-cited]`)) === detail.evidenceClaimIds.length && (await text(page, '#suggestionTotals')).startsWith(`${ids.length} waiting`) && decided === all.length - ids.length && log.writes.length === 0);
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('27 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await Promise.race([browser.close(), sleep(15000)]); // the installed Chrome has hung on close once
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
