// UI smoke test for the research card on the company page (research/run/get_all, get, create). SAFE: A RESEARCH RUN COSTS MONEY, so every create
// request is blocked from reaching the server for the whole suite (a context-level abort; stand-ins sit on top of it). REAL = reads of the actual
// backend. SIM = labelled stand-ins for the research requests: UI logic only, NOT the server. A real run is not started by this suite.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const SCRATCH = E.TP_SCRATCH || '/tmp';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/research/run/get_all/**';
const ONE = '**/api/v1/research/run/get/**';
const CREATE = '**/api/v1/research/run/create/**';

let token = null;
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
function track(page) {
  const log = { list: [], one: [], create: [], profile: 0, writes: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/v1/')) return;
    if (u.pathname.endsWith('/run/get_all/')) log.list.push(Object.fromEntries(u.searchParams));
    if (u.pathname.endsWith('/run/get/')) log.one.push(Object.fromEntries(u.searchParams));
    if (u.pathname.endsWith('/run/create/')) log.create.push({ body: r.postData(), query: u.search, bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
    if (u.pathname.endsWith('/profile/get/')) log.profile += 1;
    if (!u.pathname.includes('/auth/') && r.method() !== 'GET') log.writes.push(`${r.method()} ${u.pathname}`);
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
// Going to the same address does not remount the page, so leave it first.
const open = async (page, id) => { await go(page, '/dashboard'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await page.waitForFunction(() => { const c = document.querySelector('#companyResearch'); return c && !/Loading research/.test(c.textContent) && !document.querySelector('#researchRefresh').disabled; }, null, { timeout: 9000 }); await page.waitForTimeout(500); };
const card = (page) => page.locator('#companyResearch').innerText();
const fact = (page, name) => page.locator(`[data-run-fact="${name}"] dd`).innerText();
const startButton = (page) => page.locator('#researchStart');
const startTitle = (page) => page.getAttribute('#researchStart', 'title');
const status = (page) => page.locator('#researchStatus').innerText();

const run = (over = {}) => ({ runId: 900, companyId: 50, companyName: 'x', status: 'PLANNED', stopReason: null, lane: 'INTERACTIVE', identityConfidenceAtStart: null, identityConfidenceAtEnd: null, identityOverrideReason: null, maxSourceQueries: 20, queriesUsed: 0, maxGroundedQueries: 5, groundedQueriesUsed: 0, requestedById: 2, startedAt: null, finishedAt: null, createdAt: '2026-11-27T12:00:00Z', updatedAt: '2026-11-27T12:00:00Z', steps: [], cost: { estimatedUsd: '$0.000000', searches: 0, unpricedCalls: 0 }, ...over });
const step = (position, agentType, state, over = {}) => ({ stepId: position, position, agentType, status: state, attempts: 1, queriesUsed: 2, addedEvidence: false, failureCode: '', startedAt: null, finishedAt: null, ...over });
const ok = (data, code = 200) => ({ status: code, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
const fail = (code, message, error = [message]) => ({ status: code, contentType: 'application/json', body: JSON.stringify({ status: false, message, error }) });
const page1 = (rows, total = rows.length) => ok({ presentPage: 1, totalPage: Math.max(1, total), totalCount: total, data: rows });

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = manager.data.accessToken;
  const runsBefore = (await get('research/run/get_all/?limit=1')).totalCount;
  console.log(`INFO  runs on the server before: ${runsBefore}`);
  const empty = (await get('research/run/get_all/?company_id=48&limit=1')).totalCount === 0 ? 48 : null;

  let ctx = await browser.newContext(); await ctx.route(CREATE, (r) => r.abort());
  let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= REAL: reading =================
  if (empty) {
    log.list.length = 0; log.one.length = 0; await open(page, empty);
    check('1  REAL: a company with no run asks once for its latest run (company_id, limit 1), no run detail, and says none has been run', JSON.stringify(log.list) === JSON.stringify([{ company_id: String(empty), limit: '1' }]) && log.one.length === 0 && (await page.locator('#researchNone').innerText()) === 'No research has been run for this company.' && (await startButton(page).isEnabled()), JSON.stringify(log.list));
    await startButton(page).click();
    const warning = await page.locator('#researchWarning').innerText();
    check('2  REAL: "Start research" only asks: it warns about cost, outside services, the score and stopping; the identity box is off; nothing sent', /costs money/.test(warning) && /outside AI and search services/.test(warning) && /saves a new profile score/.test(warning) && /can stop the run/.test(warning) && !(await page.isChecked('#researchOverride')) && (await page.locator('#researchReason').count()) === 0 && log.writes.length === 0 && (await startButton(page).isDisabled()));
    await page.check('#researchOverride'); await page.click('#researchYes');
    const none = await page.locator('#researchProblem').innerText();
    await page.fill('#researchReason', 'r'.repeat(1001)); await page.click('#researchYes');
    check('3  REAL: continuing past the identity check needs a reason of at most 1,000 characters; nothing sent', none === 'Say why the run may continue.' && /at most 1,000/.test(await page.locator('#researchProblem').innerText()) && log.writes.length === 0);
    await page.click('#researchCancel');
    check('3  REAL: Cancel closes the confirmation without sending anything', (await page.locator('#researchConfirm').count()) === 0 && (await startButton(page).isEnabled()) && log.writes.length === 0);
  }
  check('4  REAL: no sample notice remains on the company page', (await page.locator('#companyDemoBadge').count()) === 0 && !/Demo data/.test(await page.locator('.page').innerText()));
  log.list.length = 0;
  await go(page, '/company?id=999999'); await page.waitForTimeout(900);
  check('4  REAL: a company that does not exist: the card is hidden and there is no red error', (await page.locator('#companyResearch').isHidden()) && (await page.locator('.alert-danger').count()) === 0);
  log.list.length = 0; for (const bad of ['abc', '0', '1.5']) await go(page, `/company?id=${bad}`);
  check('4  REAL: an invalid company link sends no research request', log.list.length === 0 && (await page.locator('#companyResearch').count()) === 0);

  // ================= REAL: an existing run (read only; skipped when #50 has none) =================
  const latest = await get('research/run/get_all/?company_id=50&limit=1');
  if (latest.totalCount > 0) {
    const truth = await get(`research/run/get/?run_id=${latest.data[0].runId}`);
    log.one.length = 0; await open(page, 50);
    const steps = await page.$$eval('#researchSteps li', (list) => list.map((li) => ({ id: Number(li.dataset.step), text: li.innerText.replace(/\n+/g, ' ') })));
    const readable = (v) => { const t = /^[A-Z][A-Z0-9_]*$/.test(v) ? v.replace(/_/g, ' ').toLowerCase() : v; return t.charAt(0).toUpperCase() + t.slice(1); };
    const many = (n, one, plural) => `${n} ${n === 1 ? one : plural}`;
    const stepsRight = [...truth.steps].sort((a, b) => a.position - b.position).every((t, i) => steps[i]?.id === t.stepId && [readable(t.agentType), readable(t.status), many(t.attempts, 'attempt', 'attempts'), many(t.queriesUsed, 'search', 'searches'), t.addedEvidence ? 'added evidence' : 'no evidence added'].every((x) => steps[i].text.includes(x)));
    const percent = (v) => (v === null ? 'Unknown' : `${v}%`);
    check(`19 REAL: the card shows run #${truth.runId} as the server has it: status, reason, identity, override reason, searches, cost and every step`, steps.length === truth.steps.length && stepsRight
      && (truth.status !== 'STOPPED_THRESHOLDS_MET' || (await status(page)) === 'Finished') && (!truth.stopReason || (await page.locator('#researchStopReason').innerText()) === readable(truth.stopReason))
      && (await fact(page, 'identity')) === `${percent(truth.identityConfidenceAtStart)} → ${percent(truth.identityConfidenceAtEnd)}` && (!truth.identityOverrideReason || (await fact(page, 'override')) === truth.identityOverrideReason)
      && (await fact(page, 'searches')) === `${truth.queriesUsed} of ${truth.maxSourceQueries}` && (await fact(page, 'paid')) === `${truth.groundedQueriesUsed} of ${truth.maxGroundedQueries}` && (await fact(page, 'cost')) === truth.cost.estimatedUsd, `${steps.length} steps, ${truth.cost.estimatedUsd}`);
    check('19 REAL: a finished run is read once and not followed, and "Start research" is available', log.one.length === 1 && (await page.locator('#companyResearch .spinner-border').count()) === 0 && (await startButton(page).isEnabled()));
    await page.locator('#companyResearch').screenshot({ path: `${SCRATCH}/research-real-final.png` });
    const profile = await get('profile/get/?company_id=50');
    const fields = profile.modules.flatMap((m) => m.fields);
    const shownCards = await page.$$eval('#companyProfile [data-field-key]', (list) => Object.fromEntries(list.map((c) => [c.dataset.fieldKey, { value: c.querySelector('.field-value')?.innerText || '', text: c.innerText, links: c.querySelectorAll('.field-value a[href^="http"]').length }])));
    const withValue = fields.filter((f) => f.value !== null);
    const wrong = withValue.filter((f) => { const c = shownCards[f.fieldKey]; if (!c) return true; if (!/unverified/i.test(c.text) && f.verificationStatus === 'UNVERIFIED') return true; if (f.dataType === 'COUNTRY') return !c.value.trim() || c.value === 'Unknown'; return [].concat(f.value).some((v) => !c.value.includes(String(v))); }).map((f) => f.fieldKey);
    check(`20 REAL: the company profile shows all ${withValue.length} values research found, marked "Unverified"`, withValue.length > 0 && wrong.length === 0 && Object.keys(shownCards).length === fields.length, wrong.join(', ') || `${withValue.length} values`);
    const gapFields = fields.filter((f) => f.openGaps.length > 0);
    const missingGaps = gapFields.filter((f) => (shownCards[f.fieldKey].text.match(/Research gap:/g) || []).length !== f.openGaps.length).map((f) => f.fieldKey);
    check('20 REAL: its research gaps show on their fields and for the company', gapFields.length > 0 && missingGaps.length === 0 && (profile.companyGaps.length === 0 || (await page.locator('#companyProfileGaps').innerText()).match(/Research gap:/g).length === profile.companyGaps.length), `${gapFields.length} fields, ${profile.companyGaps.length} company gaps`);
    const injected = await page.locator('#companyProfile img, #companyProfile script').count();
    check('20 REAL: found text is shown as text; links are only web addresses', injected === 0 && (await page.$$eval('#companyProfile a[href]', (l) => l.every((a) => /^(https?:|mailto:|\/)/.test(a.getAttribute('href'))))));
  }

  // ================= SIM: starting and following =================
  const withRoutes = async (routes, fn) => { for (const [url, handler] of routes) await page.route(url, handler); try { await fn(); } finally { for (const [url, handler] of routes) await page.unroute(url, handler); } };
  const none = [LIST, (r) => r.fulfill(page1([]))];
  const final = run({ status: 'STOPPED_THRESHOLDS_MET', stopReason: 'all planned steps finished', identityConfidenceAtStart: 40, identityConfidenceAtEnd: 96, identityOverrideReason: 'Because <b>I</b> said', queriesUsed: 7, groundedQueriesUsed: 3, startedAt: '2026-11-27T12:00:05Z', finishedAt: '2026-11-27T12:01:00Z', cost: { estimatedUsd: '$0.047500', searches: 3, unpricedCalls: 2 }, steps: [step(2, 'COMPANY_PROFILE', 'FAILED', { failureCode: 'PROVIDER_TIMEOUT', attempts: 3 }), step(1, 'IDENTITY_ENTITY_RESOLUTION', 'SUCCEEDED', { addedEvidence: true })] });
  const running = run({ status: 'RUNNING', startedAt: '2026-11-27T12:00:05Z', queriesUsed: 2, steps: [step(1, 'IDENTITY_ENTITY_RESOLUTION', 'RUNNING')] });
  const answers = [running, 'trouble', final];
  let polls = 0;
  const poll = [ONE, (r) => { const next = answers[Math.min(polls, answers.length - 1)]; polls += 1; return next === 'trouble' ? r.fulfill(fail(500, 'Server Error')) : r.fulfill(ok(next)); }];
  const accept = [CREATE, (r) => r.fulfill(ok(run(), 201))];
  await withRoutes([none, accept, poll], async () => {
    await open(page, 50);
    log.create.length = 0; log.one.length = 0; log.profile = 0;
    await startButton(page).click(); await page.click('#researchYes'); await page.waitForSelector('#researchRun');
    check('5  SIM: ONE create with a bearer token, no query, only the numeric company_id when the identity box is off', log.create.length === 1 && log.create[0].bearer && log.create[0].query === '' && log.create[0].body === '{"company_id":50}', log.create[0]?.body);
    check('5  SIM: the new run shows "Waiting to start" with a spinner, unknown values as "Unknown", no steps yet, and "Start research" is held', (await status(page)) === 'Waiting to start' && (await page.locator('#companyResearch .spinner-border').count()) === 1 && (await fact(page, 'started')) === 'Unknown' && (await fact(page, 'finished')) === 'Not yet' && (await fact(page, 'identity')) === 'Unknown → Unknown' && (await page.locator('#researchNoSteps').count()) === 1 && (await startButton(page).isDisabled()) && (await startTitle(page)) === 'A research run is already active for this company' && (await page.locator('#researchConfirm').count()) === 0);
    await page.waitForFunction(() => document.querySelector('#researchStatus')?.textContent === 'Running', null, { timeout: 9000 });
    check('6  SIM: it checks again by itself and shows "Running" with the step', (await page.locator('#researchSteps li').count()) === 1 && log.one.length >= 1 && log.one[0].run_id === '900');
    await page.waitForSelector('#researchTrouble', { timeout: 9000 });
    check('6  SIM: a failed check keeps what is on screen and says it is trying again', (await status(page)) === 'Running');
    await page.waitForFunction(() => document.querySelector('#researchStatus')?.textContent === 'Finished', null, { timeout: 9000 });
    await page.waitForTimeout(700);
    const steps = await page.$$eval('#researchSteps li', (list) => list.map((li) => li.innerText.replace(/\n+/g, ' | ')));
    check('7  SIM: when it ends: status, stop reason, identity, reason as text, searches, cost, the unpriced calls; the trouble line goes', (await page.locator('#researchStopReason').innerText()) === 'All planned steps finished' && (await fact(page, 'identity')) === '40% → 96%' && (await fact(page, 'override')) === 'Because <b>I</b> said' && (await fact(page, 'searches')) === '7 of 20' && (await fact(page, 'paid')) === '3 of 5' && (await fact(page, 'cost')) === '$0.047500' && /2 paid calls have no known price/.test(await page.locator('#researchCostNote').innerText()) && (await page.locator('#researchTrouble, #companyResearch .spinner-border').count()) === 0);
    check('7  SIM: steps in order with attempts, searches, evidence and the problem in words', steps.length === 2 && steps[0].startsWith('Identity entity resolution') && /added evidence/.test(steps[0]) && /1 attempt · 2 searches/.test(steps[0]) && /3 attempts/.test(steps[1]) && /Problem: Provider timeout/.test(steps[1]) && /no evidence added/.test(steps[1]), steps.join(' // '));
    const after = log.one.length; await page.waitForTimeout(6500);
    check('8  SIM: checking stops once the run ends, the profile is read again, and "Start research" is available', log.one.length === after && log.profile >= 1 && (await startButton(page).isEnabled()), `${after} checks, profile reads ${log.profile}`);
  });
  await withRoutes([none, [ONE, (r) => r.fulfill(ok(run()))]], async () => {
    await open(page, 50); log.create.length = 0;
    await startButton(page).click(); await page.check('#researchOverride'); await page.fill('#researchReason', '  Approved by me  ');
    await withRoutes([accept], async () => { await page.evaluate(() => { const b = document.getElementById('researchYes'); b.click(); b.click(); b.click(); }); await page.waitForSelector('#researchRun'); });
    check('9  SIM: three instant clicks send ONE create, with the trimmed reason', log.create.length === 1 && log.create[0].body === '{"company_id":50,"identity_override_reason":"Approved by me"}', `${log.create.length}: ${log.create[0]?.body}`);
    log.one.length = 0; await go(page, '/dashboard'); await page.waitForTimeout(6500);
    check('10 SIM: leaving the page stops the checking', log.one.length === 0);
  });

  // ================= SIM: refusals =================
  await withRoutes([none], async () => {
    await open(page, 50); await startButton(page).click();
    const alert = '#researchConfirm .alert-danger';
    const refuse = async (answer, fn) => withRoutes([[CREATE, answer]], async () => { await page.click('#researchYes'); await fn(); });
    const off = 'Research cannot start now: the research provider is not enabled';
    await refuse((r) => r.fulfill(fail(409, off)), async () => { await page.waitForSelector(alert); check('11 SIM: a 409 shows the server\'s reason once and allows another try', (await page.locator(alert).innerText()).trim() === off && (await page.locator('#researchYes').isEnabled()) && (await page.locator('#researchMaybe').count()) === 0); });
    const denied = 'Only the person who created this record, the sales owner of its company, a manager or an admin can change it';
    await refuse((r) => r.fulfill(fail(403, denied)), async () => { await page.waitForFunction((t) => document.querySelector('#researchConfirm .alert-danger')?.textContent.includes(t), denied); check('11 SIM: a 403 shows the server\'s message', true); });
    await page.check('#researchOverride'); await page.fill('#researchReason', 'x');
    await refuse((r) => r.fulfill(fail(400, 'Validation Error', [{ identity_override_reason: ['Not a valid string.'] }])), async () => { await page.waitForFunction(() => /Not a valid string/.test(document.querySelector('#researchProblem')?.textContent || '')); check('11 SIM: a field error for the reason appears under it', (await page.locator('#researchReason.is-invalid').count()) === 1); });
    await refuse((r) => r.fulfill(fail(500, 'Server Error', ['no such table: runs'])), async () => { await page.waitForSelector('#researchMaybe'); check('12 SIM: a 500: generic text, "may already have started", and only "Refresh" (no second start)', !/no such table/.test(await page.content()) && (await page.locator('#researchYes').count()) === 0 && (await page.locator('#researchCheck').count()) === 1); });
    log.list.length = 0; await page.click('#researchCheck'); await page.waitForSelector('#researchNone');
    check('12 SIM: "Refresh" closes the confirmation and reads the runs again', (await page.locator('#researchConfirm').count()) === 0 && log.list.length === 1);
    await startButton(page).click(); await page.click('#researchYes'); await page.waitForSelector('#researchMaybe');
    check('12 SIM: server unreachable: the same caution', /Cannot reach the server/.test(await page.locator(alert).innerText()) && (await page.locator('#researchYes').count()) === 0);
    await page.click('#researchCancel');
  });

  // ================= SIM: odd data, load errors, switching =================
  const odd = run({ runId: 7, status: 'EXPLODED', stopReason: '<img src=x onerror=window.hacked=1> free text', identityConfidenceAtStart: '90', queriesUsed: null, maxSourceQueries: null, createdAt: 'not a date', cost: null, steps: [step(1, 'WAT', null, { attempts: null, queriesUsed: null })] });
  await withRoutes([[LIST, (r) => r.fulfill(page1([odd], 4))], [ONE, (r) => r.fulfill(ok(odd))]], async () => {
    log.one.length = 0; await open(page, 50);
    const text = await card(page);
    check('13 SIM: an unknown status and missing values read "Unknown"; free text stays text; 4 runs are announced', (await status(page)) === 'Unknown' && (await fact(page, 'searches')) === 'Unknown' && (await fact(page, 'cost')) === 'Unknown' && (await fact(page, 'identity')) === 'Unknown → Unknown' && (await fact(page, 'requested')) === 'Unknown' && /<img src=x/.test(text) && !/EXPLODED|NaN|null|undefined/.test(text) && /4 runs in total/.test(text) && (await page.locator('#companyResearch img').count()) === 0 && !(await page.evaluate(() => window.hacked)));
    const count = log.one.length; await page.waitForTimeout(6500);
    check('13 SIM: a run with an unknown status is not followed', log.one.length === count && count === 1 && (await startButton(page).isEnabled()));
  });
  await withRoutes([[LIST, (r) => r.fulfill(fail(500, 'Server Error', ['boom']))]], async () => {
    await open(page, 50);
    check('14 SIM: a failed read shows a generic message inside the card, "Start research" held, the rest of the page intact', /Something went wrong/.test(await card(page)) && !/boom/.test(await card(page)) && (await startButton(page).isDisabled()) && (await page.locator('#companyProfile').count()) === 1);
  });
  await page.click('#researchRefresh'); await page.waitForSelector('#researchNone, #researchRun', { timeout: 8000 });
  check('14 REAL: "Refresh" then reads the real answer', (await page.locator('#companyResearch .alert-danger').count()) === 0);
  await withRoutes([[LIST, (r) => r.fulfill(page1([final]))], [ONE, (r) => r.fulfill(ok(final))]], async () => {
    await open(page, 50);
    await page.locator('#companyResearch').screenshot({ path: `${SCRATCH}/research-desktop.png` });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1300);
    await page.locator('#companyResearch').scrollIntoViewIfNeeded(); await startButton(page).click(); await page.check('#researchOverride'); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => { const box = document.getElementById('companyResearch').getBoundingClientRect(); return { right: Math.round(box.right), outside: [...document.querySelectorAll('#companyResearch button, #companyResearch dd, #companyResearch textarea, #companyResearch .pill')].filter((x) => x.getBoundingClientRect().right > box.right + 1).length, page: document.documentElement.scrollWidth, width: window.innerWidth }; });
    await page.locator('#companyResearch').screenshot({ path: `${SCRATCH}/research-mobile.png` });
    check('15 SIM: at 375px the card and the confirmation fit and the page does not scroll sideways', fits.right <= fits.width && fits.outside === 0 && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 });
  });
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); await ctx.route(CREATE, (r) => r.abort());
  page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page, 50); await page.waitForFunction(() => !/Checking whether/.test(document.querySelector('#researchStart').title));
  check('16 REAL SALES on a company that is not theirs: "Start research" is disabled and says who may', (await startButton(page).isDisabled()) && /created this company, its owner, a manager or an admin/.test(await startTitle(page)));
  await open(page, 48); await page.waitForFunction(() => !/Checking whether/.test(document.querySelector('#researchStart').title));
  const theirs = await startButton(page).isEnabled();
  check('16 REAL SALES on a company they own: it is enabled (nothing clicked through)', theirs && log.writes.length === 0);
  consoleAll.push(...log.console); await ctx.close();

  const runsAfter = (await get('research/run/get_all/?limit=1')).totalCount;
  check('17 NO real run was started: the server has the same number of runs as before', runsAfter === runsBefore, `${runsBefore} -> ${runsAfter}`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('18 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
