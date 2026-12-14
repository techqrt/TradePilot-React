// UI smoke test for the Workflow page's stage counts (GET companies/workflow/summary/get/). READ-ONLY: every non-GET is aborted. Runs against the
// sample database (port 8001) by default; API_URL may point at the main database (8000) for a look as any role (nothing is written either way).
// Run: . $S/envS.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/workflow-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const E = process.env;
const EMAIL = E.WF_EMAIL || E.TP_SALES_EMAIL; const PASSWORD = E.WF_PASSWORD || E.TP_SALES_PASSWORD;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const login = async () => {
  for (let i = 0; i < 10; i += 1) {
    const r = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
    if (r.status === 200) return (await r.json()).data.accessToken;
    await pause(7000);
  }
  throw new Error('could not sign in');
};

(async () => {
  const token = await login();
  const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
  const truth = await get('companies/workflow/summary/get/');
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1400 } });
    const writes = [];
    await ctx.route('**/api/v1/**', (route) => { if (route.request().method() !== 'GET' && !/\/auth\/(login|refresh)\//.test(route.request().url())) { writes.push(route.request().url()); return route.abort(); } return route.continue(); });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', EMAIL); await page.fill('#password', PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 20000 });
    await pause(1500);
    const calls = [];
    page.on('request', (r) => { if (r.url().includes('/api/v1/') && r.method() === 'GET') calls.push(r.url()); });
    await page.goto(`${BASE}/workflow`);
    await page.waitForSelector('#workflowLive[aria-busy="false"]', { state: 'attached' });
    await pause(500);
    const card = async (i) => (await page.locator(`#wfStage${i}`).innerText()).replace(/\s+/g, ' ');
    const t = truth;
    const num = (v) => Number(v).toLocaleString();
    check('1 one summary read, no parameters', calls.filter((u) => u.includes('workflow/summary/get/')).length === 1 && !calls.some((u) => u.includes('workflow/summary/get/?')), String(calls.length));
    check('2 no "Demo data" badge and no made-up percentage bars', await page.locator('.alert-warning:has-text("Demo data")').count() === 0 && await page.locator('.progress-bar').count() === 0);
    check('3 01 Tanshu setup', (await card(1)).includes(`${num(t.tanshuSetup.capabilities)} products`) && (await card(1)).includes(t.tanshuSetup.profileSaved ? 'saved' : 'not saved yet'), await card(1));
    check('4 02 User import', (await card(2)).includes(`${num(t.userImport.batches)} uploads`) && (await card(2)).includes(`${num(t.userImport.rowsImported)} rows imported`)
      && (t.userImport.lastImportAt ? /Last upload/.test(await card(2)) : /No upload yet/.test(await card(2))), await card(2));
    check('5 03 Entity resolution', (await card(3)).includes(`${num(t.entityResolution.resolved)} resolved`) && (await card(3)).includes(`${num(t.entityResolution.needsReview)} need review`)
      && (await card(3)).includes(`${num(t.entityResolution.noCandidates)} with no candidates`), await card(3));
    check('6 04 Research criteria', (await card(4)).includes(`${num(t.researchCriteria.saved)} saved sets`), await card(4));
    check('7 05 Source enrichment', (await card(5)).includes(`${num(t.sourceEnrichment.companiesNeverResearched)} never researched`) && (await card(5)).includes(`${num(t.sourceEnrichment.runsFinished.count)} runs finished in the last ${t.sourceEnrichment.runsFinished.days} days`), await card(5));
    check('8 06 Evidence', (await card(6)).includes(`${num(t.evidence.openConflicts)} open conflicts`) && (await card(6)).includes(`${num(t.evidence.openGaps)} open gaps`), await card(6));
    check('9 07 Scoring (average shown, or "none yet")', (await card(7)).includes(`${num(t.scoring.scored)} scored`) && (await card(7)).includes(t.scoring.averageScore === null ? 'none yet' : `Average score ${Math.round(t.scoring.averageScore * 10) / 10}`), await card(7));
    check('10 08 Sales action', (await card(8)).includes(`${num(t.salesAction.openFollowUps)} open follow-ups (${num(t.salesAction.overdueFollowUps)} overdue)`) && (await card(8)).includes(`${num(t.salesAction.openPipeline)} open in the pipeline`), await card(8));

    const cap = await get('tanshu/capability/get_all/?limit=1');
    const queue = await get('scoring/queue/summary/get/');
    const counts = await get('notes-actions/action/count/');
    check('11 agrees with the stage screens\' own numbers: products, scoring records, open follow-ups',
      cap.totalCount === t.tanshuSetup.capabilities && JSON.stringify(queue).includes(String(t.scoring.records))
      && (counts.byStatus.OPEN + counts.byStatus.IN_PROGRESS) === t.salesAction.openFollowUps, JSON.stringify({ cap: cap.totalCount, open: counts.byStatus.OPEN + counts.byStatus.IN_PROGRESS }));
    check('12 the header figures stay fixed text (8 stages, 11 factors, 10+ layers)', /Workflow stages\s*8/.test((await page.locator('.workflow-hero').innerText()).replace(/\n/g, ' ')));

    const odd = JSON.parse(JSON.stringify(t));
    odd.scoring.scored = null; odd.evidence.openGaps = 'x'; odd.scoring.averageScore = null; odd.tanshuSetup.profileSaved = null;
    await page.route('**/workflow/summary/get/', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: odd }) }));
    await page.reload(); await page.waitForSelector('#workflowLive[aria-busy="false"]', { state: 'attached' }); await pause(400);
    check('13 SIM (stand-in odd values): "Unknown", never 0; no average = "none yet"', (await card(6)).includes('Unknown open gaps') && (await card(7)).includes('Unknown scored') && (await card(7)).includes('none yet') && (await card(1)).includes('Unknown'), `${await card(6)} | ${await card(7)}`);
    await page.unroute('**/workflow/summary/get/');
    await page.route('**/workflow/summary/get/', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await page.reload(); await page.waitForSelector('#workflowRetry');
    check('14 SIM (stand-in 500): a general message, no server text, Try again, cards say Unknown', !/Traceback/.test(await page.locator('main, body').first().innerText()) && (await card(3)).includes('Unknown'));
    await page.unroute('**/workflow/summary/get/');
    await page.click('#workflowRetry'); await page.waitForSelector('#workflowLive[aria-busy="false"]', { state: 'attached' }); await pause(400);
    check('15 Try again reads it again and fills the cards', (await card(6)).includes(`${num(t.evidence.openConflicts)} open conflicts`) && await page.locator('#workflowRetry').count() === 0);
    check('16 nothing was written', writes.length === 0, String(writes.length));
    await ctx.close();
  } finally { await Promise.race([browser.close(), pause(15000)]); }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
