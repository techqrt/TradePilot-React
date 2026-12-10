// UI smoke test for a REAL stored score on the company page (POST scoring/score/create/, GET scoring/score/get_all/ and /get/).
// No stand-ins. READ-ONLY unless CREATE_FOR=<company id> is set: then, and only if that company has no score yet, it creates ONE
// score from the screen. A SCORE IS PERMANENT: set CREATE_FOR only with the owner's approval for that company.
// Signs in as ADMIN, MANAGER and SALES. READ_ID (default 50) is a company the SALES account neither created nor owns.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const CREATE_FOR = Number(E.CREATE_FOR || 0);
const R = CREATE_FOR || Number(E.READ_ID || 50);
const SHOTS = E.TP_SCRATCH || '';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const gate = { creates: 0 }; // how many more creates may go to the server
const sent = []; const blocked = [];
const consoleAll = []; const errors = [];
let token = '';
const read = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;

async function session(browser, email, password) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // Nothing but reads reaches scoring, apart from the single approved create with exactly the expected body and address.
  await ctx.route('**/api/v1/scoring/**', (route) => {
    const r = route.request(); const u = new URL(r.url());
    if (r.method() === 'GET') return route.continue();
    if (gate.creates > 0 && r.method() === 'POST' && u.pathname.endsWith('/score/create/') && u.search === '' && r.postData() === JSON.stringify({ company_id: CREATE_FOR })) {
      gate.creates -= 1; sent.push(r.postData()); return route.continue();
    }
    blocked.push(`${r.method()} ${u.pathname}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  const log = { answers: [] };
  page.on('response', (r) => { if (r.url().includes('/scoring/score/create/')) log.answers.push(r.status()); });
  page.on('console', (m) => consoleAll.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 15000 });
  return { ctx, page, log };
}
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(400); };
const settled = (page) => page.waitForFunction(() => { const e = document.getElementById('companyScore'); return e && !/Loading|Checking/.test(e.textContent + (document.getElementById('companyScoreStart')?.title || '')); }, null, { timeout: 15000 });
const open = async (page, id) => { await go(page, '/settings'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 10000 }); await settled(page); await page.waitForTimeout(300); };
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const n = (page, selector) => page.locator(selector).count();
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const startState = (page) => page.$eval('#companyScoreStart', (b) => ({ disabled: b.disabled, title: b.title }));
const shownScore = (page) => page.evaluate(() => ({
  overall: document.getElementById('companyScoreOverall')?.textContent,
  tier: document.getElementById('companyScoreTier')?.textContent,
  facts: document.getElementById('companyScoreFacts')?.textContent,
  explanation: document.querySelector('#companyScore .score-explanation')?.textContent,
  rows: [...document.querySelectorAll('#companyScoreDimensions > li')].map((li) => ({
    key: li.dataset.dimension, value: li.querySelector('.score-value').textContent, small: li.querySelector('small').textContent, why: li.querySelector('.score-why').textContent,
  })),
}));
const ORDER = ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'CHANNEL_FIT', 'SUSTAINABILITY_FIT', 'GROWTH_TRIGGER', 'DECISION_MAKER_ACCESS', 'EXISTING_RELATIONSHIP_STRENGTH', 'DATA_EVIDENCE_CONFIDENCE'];
const TIERS = { HIGH: 'High priority', MEDIUM: 'Medium priority', LOW: 'Low priority' };

// Compares the screen with what the server holds, field by field. Returns the differences.
function differences(shown, score) {
  const out = [];
  const expect = (what, got, want) => { if (got !== want) out.push(`${what}: shown "${got}", expected "${want}"`); };
  expect('overall', shown.overall, score.overallScore === null ? 'No overall score' : `${score.overallScore} / 100`);
  expect('tier', shown.tier, TIERS[score.priorityTier] || 'Priority unknown');
  if (!shown.facts.includes(`Scoring setup version ${score.configVersion}`) || !shown.facts.includes('Calculated by the server')) out.push(`facts: ${shown.facts}`);
  if (!score.explanation.startsWith((shown.explanation || '').replace(/…$/, '').trim())) out.push(`explanation: ${shown.explanation}`);
  expect('rows', shown.rows.map((r) => r.key).join(), ORDER.filter((k) => score.components.some((c) => c.dimension === k)).join());
  for (const c of score.components) {
    const row = shown.rows.find((r) => r.key === c.dimension);
    if (!row) { out.push(`${c.dimension}: missing`); continue; }
    const claims = c.evidenceClaimIds.length;
    const weight = c.weightUsed === null ? 'Not counted in the overall score' : `Counts for ${c.weightUsed}% of the overall score`;
    expect(`${c.dimension} value`, row.value, c.value === null ? (score.scoredByType === 'MANUAL' ? 'Not scored' : 'Not enough data') : `${c.value} / 100`);
    expect(`${c.dimension} weight`, row.small, claims ? `${weight} · ${claims} evidence ${claims === 1 ? 'entry' : 'entries'}` : weight);
    expect(`${c.dimension} reason`, row.why, (c.value === null ? c.insufficientDataReason : c.rationale) || 'Unknown');
  }
  return out;
}

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const active = (await read('scoring/config/get_all/?status=ACTIVE')).data;
  const mine = async () => read(`scoring/score/get_all/?company_id=${R}&limit=1`);
  const totalBefore = (await read('scoring/score/get_all/?limit=1')).totalCount;
  const mineBefore = (await mine()).totalCount;
  const creating = Boolean(CREATE_FOR) && mineBefore === 0 && active.length === 1;
  console.log(`INFO  active setup: ${active.map((c) => `#${c.configId} v${c.version}`).join() || 'none'}; stored scores: ${totalBefore}, of company #${R}: ${mineBefore}; will create: ${creating}`);
  if (!creating && mineBefore === 0) { console.log('!!! no stored score to verify and not creating one. Stopping.'); process.exit(2); }
  const browser = await chromium.launch();

  // ================= ADMIN =================
  let { ctx, page, log } = await session(browser, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await open(page, R);
  if (creating) {
    let start = await startState(page);
    check(`1  ADMIN: before: #${R} "has not been scored yet", "Score this company" is on`, (await n(page, '#companyScoreEmpty')) === 1 && !start.disabled, JSON.stringify(start));
    await page.click('#companyScoreStart');
    check('2  ADMIN: the confirmation opens and nothing has been sent', (await n(page, '#scoreConfirm')) === 1 && sent.length === 0 && blocked.length === 0);
    gate.creates = 1;
    await page.evaluate(() => { const b = document.getElementById('scoreYes'); b.click(); b.click(); b.click(); });
    await page.waitForSelector('#companyScoreSaved, #scoreConfirm .alert', { timeout: 30000 });
    gate.creates = 0;
    await page.waitForSelector('#companyScoreOverall', { timeout: 15000 }).catch(() => {});
    check('3  ADMIN: three clicks in the same instant sent exactly ONE create; the server answered 201', sent.length === 1 && blocked.length === 0 && log.answers.join() === '201', `sent ${sent.length}, blocked ${blocked.length}, answers ${log.answers.join()}`);
    check('4  ADMIN: "Company scored." and the confirmation is gone', (await n(page, '#companyScoreSaved')) === 1 && (await n(page, '#scoreConfirm, #companyScoreEmpty')) === 0, await text(page, '#companyScore').then((t) => t.slice(0, 200)));
  }
  const list = await mine();
  check(`5  server: company #${R} has exactly ${creating ? 'one' : mineBefore} score(s)${creating ? ', and it is the only one stored' : ''}`, list.totalCount === (creating ? 1 : mineBefore) && (await read('scoring/score/get_all/?limit=1')).totalCount === totalBefore + (creating ? 1 : 0), `${list.totalCount}`);
  const score = await read(`scoring/score/get/?score_id=${list.data[0].scoreId}`);
  console.log(`INFO  score #${score.scoreId}: overall ${score.overallScore}, tier ${score.priorityTier}, by ${score.scoredByType}, run ${score.researchRunId}`);
  console.log(`INFO  explanation: ${score.explanation}`);
  for (const c of score.components) console.log(`INFO    ${c.dimension} ${c.value} weight ${c.weightUsed} claims ${c.evidenceClaimIds.length}`);
  let shown = await shownScore(page);
  let diff = differences(shown, score);
  check('6  ADMIN: overall, priority, facts and all eleven parts are shown as the server holds them', diff.length === 0 && score.components.length === 11, diff.join(' | '));
  await open(page, R);
  shown = await shownScore(page); diff = differences(shown, score);
  check('7  ADMIN: reopening the company shows the same stored score, without the "scored" note', diff.length === 0 && (await n(page, '#companyScoreSaved, #scoreConfirm')) === 0, diff.join(' | '));
  const full = (await page.$('#companyScore .score-more')) ? (await page.click('#companyScore .score-more'), await page.$eval('#companyScore .score-explanation', (e) => e.textContent)) : shown.explanation;
  check('8  ADMIN: the whole explanation can be read', full.trim() === score.explanation.trim(), full);
  for (const summary of await page.$$('#companyScore summary')) await summary.click();
  for (const width of [1440, 992, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(350);
    const inside = await page.$$eval('#companyScore .score-value, #companyScore .score-name, #companyScore .score-why, #companyScore button', (els) => els.every((e) => { const c = document.getElementById('companyScore').getBoundingClientRect(); const b = e.getBoundingClientRect(); return b.left >= c.left - 1 && b.right <= c.right + 1; }));
    check(`9  at ${width} wide, with every "Why" open, the text stays inside the card and the page does not scroll sideways`, inside && (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
    if (SHOTS && (width === 1440 || width === 390)) await page.locator('#companyScore').screenshot({ path: `${SHOTS}/score-real-${width}.png` });
  }
  await ctx.close();

  // ================= MANAGER and SALES (reading only) =================
  for (const [role, email, password, mayScore] of [['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD, true], ['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD, false]]) {
    await sleep(14000);
    ({ ctx, page } = await session(browser, email, password));
    await open(page, R);
    diff = differences(await shownScore(page), score);
    const start = await startState(page);
    check(`10 ${role}: sees the same score; "Score this company" is ${mayScore ? 'on' : 'off (not their company)'}`, diff.length === 0 && start.disabled === !mayScore, diff.join(' | ') || JSON.stringify(start));
    await ctx.close();
  }

  check('11 nothing else was sent to scoring, and the number of scores is as expected', blocked.length === 0 && sent.length === (creating ? 1 : 0) && (await read('scoring/score/get_all/?limit=1')).totalCount === totalBefore + (creating ? 1 : 0), blocked.join(', '));
  const secrets = [E.TP_ADMIN_PASSWORD, E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].filter(Boolean);
  check('12 no page errors, and the console never printed a password or token', errors.length === 0 && !consoleAll.some((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || secrets.some((s) => l.includes(s))), errors.join(' | '));
  await Promise.race([browser.close(), sleep(15000)]);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
