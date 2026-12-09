// SUPERSEDED 2026-12-09: the screen this suite checked changed (see docs/binding-log.md, K2.5). It no longer passes and was not rewritten.
// Use step7-ui-smoke.cjs and step8-ui-smoke.cjs (current score, queue, manual score) instead. Kept only as a record of what was checked before.
// UI smoke test for the company page's "Profile score" card (GET scoring/score/get_all/ and /get/). READ-ONLY: it signs in as MANAGER
// and SALES, creates, changes and deletes nothing, and aborts any request to the scoring addresses that is not a read.
//  REAL = against the actual backend. READ_ID (default 50) and OTHER_ID (105) are real companies.
//  SIM  = a labelled stand-in for the two score reads, shaped like the server's own answers: it proves UI logic, NOT the server.
// ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50); const OTHER = Number(E.OTHER_ID || 105);
const SHOTS = E.TP_SCRATCH || '';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/scoring/score/get_all/**';
const ONE = '**/api/v1/scoring/score/get/**';
const writes = [];

async function session(browser, email, password) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/api/v1/scoring/**', (route) => {
    if (route.request().method() === 'GET') return route.continue();
    writes.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  const log = { reads: [], console: [], errors: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/v1/scoring/')) return;
    if (r.method() !== 'GET') writes.push(`${r.method()} ${u.pathname}`);
    log.reads.push({ path: u.pathname.replace('/api/v1/scoring/', ''), params: Object.fromEntries(u.searchParams), auth: r.headers().authorization?.startsWith('Bearer ') });
  });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 15000 });
  return { ctx, page, log };
}
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(400); };
const settled = (page) => page.waitForFunction(() => { const e = document.getElementById('companyScore'); return e && !/Loading/.test(e.textContent); }, null, { timeout: 15000 });
const open = async (page, id) => { await go(page, '/settings'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 10000 }); await settled(page); await page.waitForTimeout(300); };
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const n = (page, selector) => page.locator(selector).count();
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const rows = (page) => page.$$eval('#companyScoreDimensions > li', (list) => list.map((li) => ({
  key: li.dataset.dimension, name: li.querySelector('.score-name').textContent, value: li.querySelector('.score-value').textContent,
  small: li.querySelector('small').textContent, why: li.querySelector('.score-why').textContent,
})));

const ORDER = ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'CHANNEL_FIT', 'SUSTAINABILITY_FIT', 'GROWTH_TRIGGER', 'DECISION_MAKER_ACCESS', 'EXISTING_RELATIONSHIP_STRENGTH', 'DATA_EVIDENCE_CONFIDENCE'];
// The server lists components alphabetically.
const component = (dimension, value, extra = {}) => ({
  dimension, value, insufficientDataReason: value === null ? `None of the 3 input fields has a value: sim.${dimension.toLowerCase()}` : '',
  rationale: value === null ? '' : `2 of 5 input fields have a value (2 UNVERIFIED); missing: sim.${dimension.toLowerCase()}`,
  weightUsed: value === null ? null : 11.11, evidenceClaimIds: [], ...extra,
});
const components = [...ORDER].sort().map((key) => component(key, key === 'GROWTH_TRIGGER' || key === 'PRICE_FIT' ? null : key === 'CHANNEL_FIT' ? 0 : 40,
  key === 'COMPANY_FIT' ? { evidenceClaimIds: [7] } : key === 'MARKET_FIT' ? { evidenceClaimIds: [7, 8, 9] } : {}));
const base = {
  scoreId: 71, companyId: R, companyName: 'Sim', configId: 1, configVersion: 3, researchRunId: 12, overallScore: 62, priorityTier: 'MEDIUM',
  explanation: 'Scoring config v3. Overall 62 from 9 of 11 dimensions with data (weights renormalised).', scoredByType: 'SYSTEM',
  computedAt: '2026-12-01T09:30:00Z', createdAt: '2026-12-01T09:30:00Z', components,
};
const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error: [error] }) });
async function stub(page, score, total = 1) {
  await page.unroute(LIST); await page.unroute(ONE);
  const { components: parts, ...listed } = score || {};
  await page.route(LIST, (route) => route.fulfill(ok({ presentPage: 1, totalPage: Math.max(total, 1), totalCount: score ? total : 0, data: score ? [listed] : [] })));
  await page.route(ONE, (route) => route.fulfill(ok(score)));
}

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const read = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
  const truth = await read(`scoring/score/get_all/?company_id=${R}&limit=1`);
  console.log(`INFO  company #${R} has ${truth.totalCount} stored score(s)`);
  const consoleAll = []; const errors = [];
  const browser = await chromium.launch();

  // ================= REAL: MANAGER =================
  let { ctx, page, log } = await session(browser, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  check('1  REAL: signing in and the dashboard ask nothing from scoring', log.reads.length === 0, JSON.stringify(log.reads));
  await open(page, R);
  const wantReads = truth.totalCount ? 2 : 1;
  check(`2  REAL: opening the company reads its latest score: GET score/get_all/?company_id=${R}&limit=1 with a bearer${truth.totalCount ? ', then score/get' : ', and no score/get'}`, log.reads.length === wantReads && log.reads[0].path === 'score/get_all/' && JSON.stringify(log.reads[0].params) === JSON.stringify({ company_id: String(R), limit: '1' }) && log.reads.every((x) => x.auth), JSON.stringify(log.reads.map((x) => [x.path, x.params])));
  const card = await text(page, '#companyScore');
  check('3  REAL: the card says what a score means', /how complete and reliable this company’s profile is, not how good a customer it is/.test(card));
  if (!truth.totalCount) {
    check('4  REAL: no score yet: it says so, with no number, no priority and no list', /has not been scored yet/.test(card) && (await n(page, '#companyScoreOverall, #companyScoreTier, #companyScoreDimensions')) === 0 && !/\d+ \/ 100/.test(card), card);
  } else {
    const score = await read(`scoring/score/get/?score_id=${truth.data[0].scoreId}`);
    const shown = await rows(page);
    check('4  REAL: the stored score is shown as the server sends it', shown.length === score.components.length && score.components.every((c) => shown.find((r) => r.key === c.dimension)?.value === (c.value === null ? 'Not enough data' : `${c.value} / 100`)) && (await text(page, '#companyScoreOverall')) === (score.overallScore === null ? 'No overall score' : `${score.overallScore} / 100`), card.slice(0, 200));
  }
  const place = await page.evaluate(() => { const s = document.getElementById('companyScoreRoot'); return { inside: document.getElementById('companySections').contains(s), next: s.nextElementSibling?.id, visible: s.offsetHeight > 0 }; });
  check('5  REAL: the card sits inside the company sections, just before "Opportunity scoring"', place.inside && place.next === 'companyScoringRoot' && place.visible, JSON.stringify(place));
  // A stored score with a long explanation also has a button that only opens that text.
  const actions = '#companyScore button:not(.score-more)';
  check('5  REAL: the only action in the card is "Score this company", and showing it sends nothing', (await n(page, actions)) === 1 && (await text(page, actions)) === 'Score this company' && (await n(page, '#scoreConfirm')) === 0 && writes.length === 0);
  if (SHOTS) await page.locator('#companyScore').screenshot({ path: `${SHOTS}/score-empty.png` });
  log.reads.length = 0;
  await open(page, OTHER);
  check('6  REAL: another company reads only its own score', log.reads.length >= 1 && log.reads.every((x) => x.path !== 'score/get_all/' || x.params.company_id === String(OTHER)), JSON.stringify(log.reads.map((x) => x.params)));
  log.reads.length = 0;
  await go(page, '/settings'); await go(page, '/company?id=999999'); await page.waitForSelector('#companyNotice'); await page.waitForTimeout(500);
  check('7  REAL: a company that does not exist: the card stays hidden with the other sections, no error box', (await page.locator('#companyScore').isHidden()) && (await n(page, '.page .alert-danger:visible')) === 0);
  log.reads.length = 0;
  await go(page, '/settings'); await go(page, '/company?id=abc'); await page.waitForSelector('#companyNotice'); await page.waitForTimeout(400);
  check('7  REAL: an invalid link asks nothing from scoring', log.reads.length === 0, JSON.stringify(log.reads));

  // ================= SIM =================
  await stub(page, base, 3);
  log.reads.length = 0;
  await open(page, R);
  check('8  SIM: with a score, the list is read and then score/get?score_id=71', log.reads.length === 2 && log.reads[1].path === 'score/get/' && JSON.stringify(log.reads[1].params) === JSON.stringify({ score_id: '71' }), JSON.stringify(log.reads.map((x) => [x.path, x.params])));
  check('8  SIM: overall "62 / 100", "Medium priority", and the facts: version, who calculated it, run, number of scores', (await text(page, '#companyScoreOverall')) === '62 / 100' && (await text(page, '#companyScoreTier')) === 'Medium priority' && /Scored .*2026.* · Scoring setup version 3 · Calculated by the server · Research run #12 · Latest of 3 scores/.test(await text(page, '#companyScoreFacts')), await text(page, '#companyScoreFacts'));
  let shown = await rows(page);
  check('9  SIM: the eleven parts in reading order with plain names', JSON.stringify(shown.map((r) => r.key)) === JSON.stringify(ORDER) && shown[0].name === 'Company fit' && shown[10].name === 'Data and evidence confidence', shown.map((r) => r.name).join(', '));
  const of = (key) => shown.find((r) => r.key === key);
  check('9  SIM: a part without data reads "Not enough data" (never 0) and gives the server\'s reason', of('PRICE_FIT').value === 'Not enough data' && /None of the 3 input fields/.test(of('PRICE_FIT').why) && /Not counted/.test(of('PRICE_FIT').small));
  check('9  SIM: a real 0 reads "0 / 100", with its weight and rationale', of('CHANNEL_FIT').value === '0 / 100' && /Counts for 11\.11% of the overall score/.test(of('CHANNEL_FIT').small) && /input fields have a value/.test(of('CHANNEL_FIT').why));
  check('9  SIM: evidence counts read "1 evidence entry" / "3 evidence entries" / nothing', /· 1 evidence entry$/.test(of('COMPANY_FIT').small) && /· 3 evidence entries$/.test(of('MARKET_FIT').small) && !/evidence/.test(of('PRODUCT_FIT').small));
  check('9  SIM: the reasons are closed until asked for, then open', !(await page.locator('[data-dimension="COMPANY_FIT"] .score-why').isVisible()) && (await page.click('[data-dimension="COMPANY_FIT"] summary'), await page.locator('[data-dimension="COMPANY_FIT"] .score-why').isVisible()));
  check('9  SIM: it says the other scores on the page are separate', /separate profile fields; this score does not fill them/.test(await text(page, '#companyScore')));
  if (SHOTS) await page.locator('#companyScore').screenshot({ path: `${SHOTS}/score-sim-1440.png` });
  for (const width of [1440, 992, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(350);
    const fits = await page.$$eval('#companyScore .score-value, #companyScore .score-name', (els) => els.every((e) => { const card = document.getElementById('companyScore').getBoundingClientRect(); const box = e.getBoundingClientRect(); return box.right <= card.right + 1 && box.left >= card.left - 1; }));
    check(`10 SIM: at ${width} wide the names and values stay inside the card and the page does not scroll sideways`, fits && (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
    if (SHOTS && width === 390) await page.locator('#companyScore').screenshot({ path: `${SHOTS}/score-sim-390.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  await stub(page, { ...base, overallScore: null, priorityTier: null, researchRunId: null, explanation: 'Only 2 of 11 dimensions have data; at least 6 are needed, so there is no overall score.', components: components.map((c) => ({ ...c, weightUsed: null })) });
  await open(page, R);
  shown = await rows(page);
  const none = await text(page, '#companyScore');
  check('11 SIM: no overall score: "No overall score", "Priority unknown", the server\'s explanation, nothing counted, no run, no "latest of"', (await text(page, '#companyScoreOverall')) === 'No overall score' && (await text(page, '#companyScoreTier')) === 'Priority unknown' && /at least 6 are needed/.test(none) && shown.every((r) => /Not counted/.test(r.small)) && !/Research run|Latest of/.test(none));
  for (const [tier, label] of [['HIGH', 'High priority'], ['LOW', 'Low priority'], ['URGENT', 'Priority unknown']]) {
    await stub(page, { ...base, priorityTier: tier }); await open(page, R);
    check(`11 SIM: priority ${tier} reads "${label}"`, (await text(page, '#companyScoreTier')) === label);
  }
  const hostile = '<img src=x onerror="window.__xss=1">';
  await stub(page, {
    ...base, scoredByType: 'ROBOT', overallScore: 0, explanation: `${hostile} ${'long '.repeat(120)}END`,
    components: [component('NEW_DIMENSION', 55, { rationale: `${hostile}${'x'.repeat(300)}` }), component('PRODUCT_FIT', 250, { rationale: '' })],
  });
  await open(page, R);
  shown = await rows(page);
  check('12 SIM: hostile text is shown as text; nothing injected, nothing run', (await n(page, '#companyScore img')) === 0 && (await page.evaluate(() => window.__xss)) === undefined && (await text(page, '.score-explanation')).startsWith('<img'));
  check('12 SIM: a long explanation is shortened and can be opened', !/END/.test(await text(page, '.score-explanation')) && (await page.click('.score-more'), /END$/.test(await text(page, '.score-explanation'))));
  check('12 SIM: an unknown part comes last under its own name; a missing part is not invented; an impossible value and empty reason read "Unknown"', shown.length === 2 && shown[0].key === 'PRODUCT_FIT' && shown[0].value === 'Unknown' && shown[0].why === 'Unknown' && shown[1].name === 'NEW_DIMENSION' && shown[1].value === '55 / 100', JSON.stringify(shown.map((r) => [r.key, r.value])));
  check('12 SIM: a real overall 0 reads "0 / 100"; an unknown scorer reads "Unknown"', (await text(page, '#companyScoreOverall')) === '0 / 100' && /· Unknown ·/.test(await text(page, '#companyScoreFacts')));
  await page.setViewportSize({ width: 390, height: 900 }); await page.click('[data-dimension="NEW_DIMENSION"] summary'); await page.waitForTimeout(300);
  check('12 SIM: unbroken long text wraps at 390 wide', (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
  await page.setViewportSize({ width: 1440, height: 900 });

  // loading, errors, switching
  await stub(page, base);
  await page.route(LIST, async (route) => { await sleep(1500); await route.fallback(); });
  await go(page, '/settings'); await go(page, `/company?id=${R}`);
  await page.waitForSelector('#companyScore');
  check('13 SIM: while the score is loading it says so and shows no number', /Loading the latest score/.test(await text(page, '#companyScore')) && (await n(page, '#companyScoreOverall, #companyScoreEmpty')) === 0);
  await settled(page);
  await go(page, `/company?id=${OTHER}`);
  await page.waitForTimeout(300);
  check('13 SIM: moving to another company never shows the previous company\'s score while loading', (await n(page, '#companyScoreOverall')) === 0);
  await settled(page);
  await page.unroute(LIST); await page.unroute(ONE);
  await page.route(LIST, (route) => route.fulfill(fail(500, 'Server Error', "Field 'company_id' expected a number but got 'abc'.")));
  await open(page, R);
  check('14 SIM: a server error: general message and "Try again", never the raw text; not read as "no score"', /Something went wrong/.test(await text(page, '#companyScore')) && !/expected a number/.test(await page.content()) && (await n(page, '#companyScore .section-retry')) === 1 && (await n(page, '#companyScoreEmpty')) === 0);
  await page.unroute(LIST);
  await page.click('#companyScore .section-retry'); await settled(page); await page.waitForTimeout(300);
  check('14 REAL: "Try again" then shows the server\'s answer', (await n(page, truth.totalCount ? '#companyScoreOverall' : '#companyScoreEmpty')) === 1);
  await stub(page, base);
  await page.unroute(ONE); await page.route(ONE, (route) => route.fulfill(fail(500, 'Server Error', 'boom')));
  await open(page, R);
  check('15 SIM: if only the score details fail, nothing partial is shown', /Something went wrong/.test(await text(page, '#companyScore')) && (await n(page, '#companyScoreOverall, #companyScoreDimensions, #companyScoreEmpty')) === 0);
  await page.unroute(ONE); await page.unroute(LIST);
  await page.route(LIST, (route) => route.abort());
  await open(page, R);
  check('15 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await text(page, '#companyScore')));
  await page.unroute(LIST);
  await page.route(LIST, (route) => route.fulfill(fail(404, 'Company not found', 'Company not found')));
  await open(page, R);
  check('15 SIM: a 404 for the score is a quiet "company was not found", no red box', /This company was not found/.test(await text(page, '#companyScore')) && (await n(page, '#companyScore .alert-danger')) === 0);
  await page.unroute(LIST);
  errors.push(...log.errors); consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES =================
  await sleep(14000);
  ({ ctx, page, log } = await session(browser, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD));
  await open(page, R);
  check('16 REAL: SALES sees the same card', (await n(page, truth.totalCount ? '#companyScoreOverall' : '#companyScoreEmpty')) === 1 && log.reads.length === (truth.totalCount ? 2 : 1) && (await n(page, '#companyScore .alert-danger')) === 0, `${log.reads.length} read(s)`);
  errors.push(...log.errors); consoleAll.push(...log.console); await ctx.close();

  check('17 nothing but reads reached the scoring addresses', writes.length === 0, writes.join(', '));
  check('18 no page errors, and the console never printed a password or token', errors.length === 0 && !consoleAll.some((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_MANAGER_PASSWORD && l.includes(E.TP_MANAGER_PASSWORD))), errors.join(' | '));
  await Promise.race([browser.close(), sleep(15000)]);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
