// UI smoke test for "Score this company" on the company page (POST scoring/score/create/).
//  REAL = against the actual backend. The only creates it lets through are ones the server must refuse: it checks first that NO
//         scoring setup is active; if one is, those checks are skipped and no create can reach the server. Nothing is saved.
//  SIM  = a labelled stand-in for create and for the score reads: it proves UI logic, NOT the server.
// READ_ID (default 50) and OTHER_ID (105) are real companies the SALES account neither created nor owns; OWN_ID (48) it owns.
// ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50); const OTHER = Number(E.OTHER_ID || 105); const OWN = Number(E.OWN_ID || 48);
const SHOTS = E.TP_SCRATCH || '';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/scoring/score/get_all/**';
const ONE = '**/api/v1/scoring/score/get/**';
const CREATE = '**/api/v1/scoring/score/create/**';
const blocked = []; const reachedServer = [];
let token = '';
const read = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
const noActiveSetup = async () => (await read('scoring/config/get_all/?status=ACTIVE')).totalCount === 0;

async function session(browser, email, password) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const gate = { allowRefusal: false };
  // Anything to scoring that is not a read stops here, unless it is a create the server is bound to refuse. Stand-ins (page.route)
  // answer before this is reached.
  await ctx.route('**/api/v1/scoring/**', async (route) => {
    const r = route.request(); const path = new URL(r.url()).pathname;
    if (r.method() === 'GET') return route.continue();
    if (gate.allowRefusal && path.endsWith('/score/create/') && (await noActiveSetup())) { reachedServer.push(r.postData()); return route.continue(); }
    blocked.push(`${r.method()} ${path}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  const log = { creates: [], reads: [], console: [], errors: [], answers: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/v1/scoring/')) return;
    if (u.pathname.endsWith('/score/create/')) log.creates.push({ method: r.method(), body: r.postData(), query: u.search, auth: r.headers().authorization?.startsWith('Bearer ') });
    else log.reads.push(u.pathname.replace('/api/v1/scoring/', ''));
  });
  page.on('response', (r) => { if (r.url().includes('/scoring/score/create/')) log.answers.push(r.status()); });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 15000 });
  return { ctx, page, log, gate };
}
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(400); };
const settled = (page) => page.waitForFunction(() => { const e = document.getElementById('companyScore'); return e && !/Loading|Checking/.test(e.textContent + (document.getElementById('companyScoreStart')?.title || '')); }, null, { timeout: 15000 });
const open = async (page, id) => { await go(page, '/settings'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 10000 }); await settled(page); await page.waitForTimeout(300); };
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const n = (page, selector) => page.locator(selector).count();
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const startState = (page) => page.$eval('#companyScoreStart', (b) => ({ disabled: b.disabled, title: b.title, label: b.textContent }));

const ok = (data, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error: [error] }) });
const made = {
  scoreId: 900, companyId: R, companyName: 'Sim', configId: 1, configVersion: 1, researchRunId: null, overallScore: 51, priorityTier: 'MEDIUM',
  explanation: 'Stand-in score.', scoredByType: 'SYSTEM', computedAt: '2026-12-01T10:00:00Z', createdAt: '2026-12-01T10:00:00Z',
  components: [{ dimension: 'COMPANY_FIT', value: 51, insufficientDataReason: '', rationale: 'stand-in', weightUsed: 100, evidenceClaimIds: [] }],
};
// A stand-in server for one company: no score until a create is answered.
async function stubWorld(page, answer, { delay = 0, rereadFails = false } = {}) {
  await page.unroute(LIST); await page.unroute(ONE); await page.unroute(CREATE);
  const world = { saved: false, creates: 0 };
  const { components, ...listed } = made;
  await page.route(LIST, (route) => {
    if (world.saved && rereadFails) return route.fulfill(fail(500, 'Server Error', 'boom'));
    return route.fulfill(ok({ presentPage: 1, totalPage: 1, totalCount: world.saved ? 1 : 0, data: world.saved ? [listed] : [] }));
  });
  await page.route(ONE, (route) => route.fulfill(ok(made)));
  await page.route(CREATE, async (route) => {
    world.creates += 1;
    await sleep(delay);
    if (answer === 'abort') return route.abort();
    if (answer.status === 201) world.saved = true;
    return route.fulfill(answer);
  });
  return world;
}

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const before = (await read('scoring/score/get_all/?limit=1')).totalCount;
  const safe = await noActiveSetup();
  console.log(`INFO  stored scores: ${before}; no scoring setup active: ${safe}`);
  // With an active setup a real create would be saved for good, so the checks that send one (4 and 14) are skipped.
  if (!safe) console.log('SKIP  checks 4 and 14 (real refusals): a scoring setup is active, so nothing real is sent');
  const consoleAll = []; const errors = [];
  const browser = await chromium.launch();

  // ================= REAL: MANAGER =================
  let { ctx, page, log, gate } = await session(browser, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  await open(page, R);
  let start = await startState(page);
  check('1  REAL: a manager sees an enabled "Score this company"; opening the page sends no create', !start.disabled && start.label === 'Score this company' && start.title === 'Calculate a new score' && log.creates.length === 0, JSON.stringify(start));
  await page.click('#companyScoreStart');
  const warning = await text(page, '#scoreConfirm');
  check('2  REAL: clicking it only asks: it says the score is kept for good; nothing is sent; the button waits', /Score this company\?/.test(warning) && /keeps it for good: a score cannot be edited or deleted/.test(warning) && log.creates.length === 0 && (await startState(page)).disabled, warning);
  if (SHOTS) await page.locator('#companyScore').screenshot({ path: `${SHOTS}/score-confirm.png` });
  await page.click('#scoreCancel');
  check('3  REAL: "Cancel" closes it and sends nothing', (await n(page, '#scoreConfirm')) === 0 && log.creates.length === 0 && !(await startState(page)).disabled);
  if (safe) {
    gate.allowRefusal = true;
    await page.click('#companyScoreStart'); await page.click('#scoreYes');
    await page.waitForSelector('#scoreNoSetup', { timeout: 15000 });
    gate.allowRefusal = false;
    check(`4  REAL: "Yes, score it" sends ONE POST score/create {"company_id":${R}} with a bearer and nothing in the address`, log.creates.length === 1 && log.creates[0].method === 'POST' && log.creates[0].body === JSON.stringify({ company_id: R }) && log.creates[0].query === '' && log.creates[0].auth && reachedServer.length === 1, JSON.stringify(log.creates.map((c) => [c.method, c.body, c.query])));
    const refused = await text(page, '#companyScore');
    check('4  REAL: the server refuses (409) and the card says in plain words that no setup is active and nothing was saved', log.answers.join() === '409' && /Nothing was saved\. No scoring setup is active yet: an admin has to approve one/.test(refused) && !/scoring config is ACTIVE/i.test(refused), `${log.answers.join()} | ${refused}`);
    check('4  REAL: no "Yes" to press again, no success note, still "not scored yet"', (await n(page, '#scoreYes, #scoreCheck, #companyScoreSaved, #companyScore .alert-danger')) === 0 && (await text(page, '#scoreCancel')) === 'Close' && (await n(page, '#companyScoreEmpty')) === 1);
    if (SHOTS) await page.locator('#companyScore').screenshot({ path: `${SHOTS}/score-no-setup.png` });
    await page.click('#scoreCancel');
    check('4  REAL: "Close" returns to the card', (await n(page, '#scoreConfirm')) === 0 && !(await startState(page)).disabled);
  }
  await go(page, '/settings'); await go(page, '/company?id=999999'); await page.waitForSelector('#companyNotice'); await page.waitForTimeout(500);
  check('5  REAL: a company that does not exist offers no scoring', !(await page.locator('#companyScoreStart:visible').count()));

  // ================= SIM =================
  let world = await stubWorld(page, ok(made, 201), { delay: 1200 });
  await open(page, R); log.creates.length = 0; log.reads.length = 0;
  await page.click('#companyScoreStart');
  await page.evaluate(() => { const b = document.getElementById('scoreYes'); b.click(); b.click(); b.click(); });
  await page.waitForTimeout(250);
  check('6  SIM: while scoring, the button reads "Scoring…" and both buttons are off', (await text(page, '#scoreYes')) === 'Scoring…' && (await page.locator('#scoreYes').isDisabled()) && (await page.locator('#scoreCancel').isDisabled()) && (await n(page, '#companyScoreSaved')) === 0);
  await page.waitForSelector('#companyScoreOverall', { timeout: 10000 });
  check('6  SIM: three clicks in the same instant send ONE create', world.creates === 1 && log.creates.length === 1, `${world.creates}`);
  check('7  SIM: afterwards: "Company scored.", the new score read again from the server, the confirmation gone, the button back', (await text(page, '#companyScoreSaved')) === 'Company scored.' && (await text(page, '#companyScoreOverall')) === '51 / 100' && (await n(page, '#scoreConfirm, #companyScoreEmpty')) === 0 && log.reads.join() === 'score/get_all/,score/get/' && !(await startState(page)).disabled, log.reads.join());
  await page.click('#companyScoreStart');
  check('7  SIM: asking again clears the old note', (await n(page, '#companyScoreSaved')) === 0 && (await n(page, '#scoreConfirm')) === 1);
  await page.click('#scoreCancel');

  world = await stubWorld(page, ok(made, 201), { rereadFails: true });
  await open(page, R);
  await page.click('#companyScoreStart'); await page.click('#scoreYes');
  await page.waitForSelector('#companyScore .section-retry', { timeout: 10000 });
  check('8  SIM: saved but the re-read fails: the success note stays, with a general error and "Try again"', (await n(page, '#companyScoreSaved')) === 1 && /Something went wrong/.test(await text(page, '#companyScore')) && (await startState(page)).disabled && world.creates === 1);

  for (const [status, words] of [[403, 'Only the person who created this record, the sales owner of its company, a manager or an admin can change it'], [404, 'Company not found'], [409, 'Another conflict.']]) {
    world = await stubWorld(page, fail(status, words, words));
    await open(page, R);
    await page.click('#companyScoreStart'); await page.click('#scoreYes');
    await page.waitForSelector('#scoreConfirm .alert-danger', { timeout: 10000 });
    const shown = await text(page, '#scoreConfirm');
    check(`9  SIM: ${status}: the server's reason is shown, no "may have been saved", can be cancelled or tried again`, shown.includes(words) && (await n(page, '#scoreMaybe, #scoreCheck, #scoreNoSetup, #companyScoreSaved')) === 0 && !(await page.locator('#scoreYes').isDisabled()) && (await text(page, '#scoreCancel')) === 'Cancel', shown.slice(-120));
    await page.click('#scoreYes'); await page.waitForTimeout(500);
    check(`9  SIM: ${status}: a second try sends one more request`, world.creates === 2, `${world.creates}`);
  }

  for (const [name, answer] of [['a server error', fail(500, 'Server Error', "Field 'company_id' expected a number but got 'abc'.")], ['no answer', 'abort']]) {
    world = await stubWorld(page, answer);
    await open(page, R);
    await page.click('#companyScoreStart'); await page.click('#scoreYes');
    await page.waitForSelector('#scoreMaybe', { timeout: 20000 });
    const shown = await text(page, '#scoreConfirm');
    check(`10 SIM: ${name}: warns the score may have been saved; "Yes" is gone; raw text is not shown`, /may already have been saved\. Check before scoring again/.test(shown) && (await n(page, '#scoreYes')) === 0 && !/expected a number/.test(await page.content()) && (await text(page, '#scoreCancel')) === 'Close', shown.slice(-140));
    log.reads.length = 0;
    await page.click('#scoreCheck'); await page.waitForTimeout(800);
    check(`10 SIM: ${name}: "Check" reads the score again and sends no create`, (await n(page, '#scoreConfirm')) === 0 && log.reads.includes('score/get_all/') && world.creates === 1);
  }

  world = await stubWorld(page, ok(made, 201), { delay: 1500 });
  await open(page, R);
  await page.click('#companyScoreStart');
  await go(page, `/company?id=${OTHER}`); await settled(page);
  check('11 SIM: an open confirmation does not follow to another company', (await n(page, '#scoreConfirm')) === 0 && world.creates === 0);
  await open(page, R);
  await page.click('#companyScoreStart'); await page.click('#scoreYes'); await page.waitForTimeout(200);
  await go(page, `/company?id=${OTHER}`); await page.waitForTimeout(2200);
  check('11 SIM: leaving while it is scoring: no note and no confirmation on the other company, one request only', (await n(page, '#scoreConfirm, #companyScoreSaved')) === 0 && world.creates === 1);

  await stubWorld(page, 'abort');
  await open(page, R);
  await page.click('#companyScoreStart');
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(350);
    const inside = await page.$$eval('#companyScore button', (list) => list.every((b) => { const c = document.getElementById('companyScore').getBoundingClientRect(); const r = b.getBoundingClientRect(); return r.width > 0 && r.left >= c.left - 1 && r.right <= c.right + 1; }));
    check(`12 SIM: at ${width} wide the buttons stay inside the card and the page does not scroll sideways`, inside && (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
    if (SHOTS && width === 390) await page.locator('#companyScore').screenshot({ path: `${SHOTS}/score-confirm-390.png` });
  }
  const faded = await page.$eval('#companyScoreStart', (b) => { const s = getComputedStyle(b); return { disabled: b.disabled, bg: s.backgroundColor, color: s.color }; });
  check('12 the button stays readable while switched off', faded.disabled && faded.bg !== 'rgba(0, 0, 0, 0)' && faded.bg !== faded.color, JSON.stringify(faded));
  errors.push(...log.errors); consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES =================
  await sleep(14000);
  ({ ctx, page, log, gate } = await session(browser, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD));
  await open(page, R);
  start = await startState(page);
  check(`13 REAL: SALES on #${R} (not theirs): the button is off and says who may score`, start.disabled && /Only the person who created this company, its owner, a manager or an admin/.test(start.title), JSON.stringify(start));
  await open(page, OWN);
  start = await startState(page);
  check(`14 REAL: SALES on #${OWN} (owned by them): the button is on`, !start.disabled, JSON.stringify(start));
  if (safe) {
    gate.allowRefusal = true;
    await page.click('#companyScoreStart'); await page.click('#scoreYes');
    await page.waitForSelector('#scoreNoSetup', { timeout: 15000 });
    gate.allowRefusal = false;
    check('14 REAL: SALES gets the same plain refusal from the server (409)', log.answers.join() === '409' && log.creates.length === 1 && log.creates[0].body === JSON.stringify({ company_id: OWN }), log.answers.join());
  }
  errors.push(...log.errors); consoleAll.push(...log.console); await ctx.close();

  const after = (await read('scoring/score/get_all/?limit=1')).totalCount;
  check(`15 ${safe ? 'only the two refusable creates' : 'no create'} reached the server; nothing else was attempted; the number of scores is unchanged`, reachedServer.length === (safe ? 2 : 0) && blocked.length === 0 && after === before && (await noActiveSetup()) === safe, `sent ${reachedServer.length}, blocked ${blocked.join(', ') || 'none'}, scores ${before} -> ${after}`);
  check('16 no page errors, and the console never printed a password or token', errors.length === 0 && !consoleAll.some((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_MANAGER_PASSWORD && l.includes(E.TP_MANAGER_PASSWORD))), errors.join(' | '));
  await Promise.race([browser.close(), sleep(15000)]);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
