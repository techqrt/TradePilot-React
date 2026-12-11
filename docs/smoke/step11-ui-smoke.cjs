// UI smoke test for step 11: the Dashboard's server figures (companies/dashboard/get/) and "Set up an opportunity" (/opportunity-new, which saves the
// four pipeline fields of one company with profile/field/update). Sample database ONLY (port 8001). It creates throwaway "S11UI ..." companies,
// saves pipeline fields on them, and deletes them at the end.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const tokens = {};
const call = async (who, method, p, body) => {
  const r = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${tokens[who]}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
const created = [];

(async () => {
  for (const [who, email, password] of [['manager', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['sales', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
    tokens[who] = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
  }
  const tag = `S11UI${String(Date.now()).slice(-7)}`;
  const make = async (name, extra = {}) => { const id = (await call('manager', 'POST', 'companies/company/create/', { display_name: name, ...extra })).json.data.companyId; created.push(id); return id; };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1800 } });
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/v1/')) calls.push({ method: r.method(), path: u.pathname.replace('/api/v1/', ''), body: r.postData(), q: u.searchParams }); });
  const hits = (p, method) => calls.filter((c) => c.path === p && (!method || c.method === method));
  const signIn = async (pg, email, password) => { await pg.goto(`${BASE}/login`); await pg.waitForSelector('#loginForm'); await pg.fill('#email', email); await pg.fill('#password', password); await pg.click('#loginForm button'); await pg.waitForURL('**/dashboard', { timeout: 10000 }); };
  await signIn(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ---------- dashboard
  await page.waitForSelector('#dashboardFigures[aria-busy="false"]'); await page.waitForTimeout(500);
  const dash = (await call('manager', 'GET', 'companies/dashboard/get/?top=5')).json.data;
  const tile = (n) => page.innerText(`[data-figure="${n}"]`);
  const money = (v) => new Intl.NumberFormat([], { style: 'currency', currency: dash.currency }).format(v);
  check('1 the prospects, high-score and pipeline tiles are the server\'s numbers', (await tile('prospects')).includes(String(dash.prospects.total)) && (await tile('highIntent')).includes(String(dash.highIntent.count)) && (await tile('highIntent')).includes(String(dash.highIntent.threshold)) && (await tile('pipeline')).includes(money(dash.pipeline.open.totalValue)) && (await tile('pipeline')).includes(money(dash.pipeline.open.weightedValue)));
  check('2 no change figure is invented when there were no prospects at the start of the month', dash.prospects.changePercent !== null || /No change figure/.test(await tile('prospects')));
  const stageRows = await page.$$eval('#dashboardStages tbody tr', (r) => r.map((x) => [x.dataset.stage, x.children[1].innerText]));
  check('3 the stage table lists all seven stages then "no stage", with the server\'s counts', stageRows.length >= 8 && dash.pipeline.stages.every((s) => stageRows.find((r) => r[0] === s.stage)?.[1] === String(s.count)) && stageRows.find((r) => r[0] === 'NONE')[1] === String(dash.pipeline.noStage.count), JSON.stringify(stageRows));
  const nullRow = dash.pipeline.stages.find((s) => s.totalValue === null);
  check('4 a stage with no usable value says Unknown, never 0', !nullRow || /Unknown/.test(await page.innerText(`#dashboardStages tr[data-stage="${nullRow.stage}"]`)));
  const pri = await page.$$eval('#dashboardPriority [data-priority]', (r) => r.map((x) => Number(x.dataset.priority)));
  check('5 priority accounts are the server\'s, in the server\'s order, each linking to its company', JSON.stringify(pri) === JSON.stringify(dash.priorityAccounts.map((r) => r.companyId)) && (await page.locator('#dashboardPriority a').first().getAttribute('href')) === `/company?id=${dash.priorityAccounts[0].companyId}`);
  const rec = await page.$$eval('#dashboardRecent [data-recent]', (r) => r.map((x) => Number(x.dataset.recent)));
  check('6 recent prospects are the server\'s newest five, with stage or "No stage yet" and a score or "Not scored"', JSON.stringify(rec) === JSON.stringify(dash.recentProspects.map((r) => r.companyId)) && /No stage yet|Research|Contacted|Qualified|Quotation|Won/.test(await page.innerText('#dashboardRecent')));
  check('7 the trade tile says there is no data, and no sample panel is left (prospects by source replaced the last one, 2026-12-11)', /No data/.test(await tile('trade')) && (await page.locator('#dashboardSamples, .sample-tag').count()) === 0 && !/Westfield Home \(USA|2,846|4\.82M|1\.24M/.test(await page.locator('main').innerText()));
  // stand-ins for answers the sample data cannot produce
  await page.route('**/companies/dashboard/get/**', async (route) => { const r = await route.fetch(); const j = await r.json(); j.data.highIntent = { threshold: null, count: null, shareOfProspects: null }; j.data.prospects.changePercent = 12.5; j.data.pipeline.open.totalValue = null; j.data.pipeline.open.weightedValue = null; j.data.priorityAccounts = []; await route.fulfill({ response: r, json: j }); });
  await page.click('#dashboardRefresh'); await page.waitForTimeout(1200);
  check('8 STAND-IN: no HIGH level set up reads "Not set up" (not 0), a change figure is shown with its sign, no value reads Unknown, no scores says so', /Not set up/.test(await tile('highIntent')) && /\+12\.5%/.test(await tile('prospects')) && /Unknown/.test(await tile('pipeline')) && (await page.locator('#dashboardPriorityEmpty').count()) === 1);
  await page.unroute('**/companies/dashboard/get/**');
  await page.route('**/companies/dashboard/get/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"raw 500 text","error":["raw"]}' }));
  await page.click('#dashboardRefresh'); await page.waitForSelector('#dashboardFiguresFailed'); await page.waitForTimeout(300);
  check('9 STAND-IN: a server error shows one plain message (no raw text) and leaves the counts above on screen', !/raw 500/.test(await page.locator('#dashboardFigures').innerText()) && (await page.locator('[data-count="companies"]').count()) === 1);
  await page.unroute('**/companies/dashboard/get/**');

  // ---------- redirects
  for (const [from, to] of [['/add-prospect', '/company-new'], ['/prospect-new', '/company-new'], ['/add-deal', '/opportunity-new']]) {
    await page.goto(`${BASE}${from}`); await page.waitForTimeout(500);
    check(`10 ${from} opens ${to} (a prospect is a company)`, new URL(page.url()).pathname === to);
  }

  // ---------- the opportunity form
  const A = await make(`${tag} Alpha`, { owner_id: 3 });
  const B = await make(`${tag} Beta`);
  const C = await make(`${tag} Gamma`);
  await page.goto(`${BASE}/opportunity-new`); await page.waitForSelector('#opportunityNew');
  check('11 the page is connected (no demo badge, no sample contact/owner boxes) and Save waits for a company', !/Demo data/.test(await page.locator('main').innerText()) && (await page.locator('#opportunitySave').isDisabled()) && !/Aakash|Westfield/.test(await page.locator('main').innerText()));
  await page.fill('#contactCompanySearch', `${tag} Alpha`); await page.waitForTimeout(1000);
  await page.locator(`#contactCompanyPicker button:has-text("${tag} Alpha"), #contactCompanyPicker li:has-text("${tag} Alpha"), #contactCompanyPicker [role=option]:has-text("${tag} Alpha")`).first().click();
  await page.waitForSelector('#opportunityCurrent'); 
  check('12 choosing a company shows what is saved now (all Unknown for a new one) and a note that history is kept', /Stage Unknown/.test(await page.innerText('#opportunityCurrent')) && /old one stays in the history/.test(await page.innerText('#opportunityCurrent')));
  check('13 Save stays off until a box is filled', await page.locator('#opportunitySave').isDisabled());
  calls.length = 0;
  await page.fill('#opp-value', '12,5'); await page.fill('#opp-probability', '120'); await page.fill('#opp-date', '2027-03-01');
  await page.click('#opportunitySave'); await page.waitForTimeout(500);
  check('14 wrong values are refused on screen, each beside its box, with nothing sent', hits('profile/field/update/').length === 0 && (await page.locator('#opportunityNew .invalid-feedback').count()) >= 2);
  await page.fill('#opp-value', '125000.5'); await page.fill('#opp-probability', '60'); await page.selectOption('#oppStage', 'Qualified');
  calls.length = 0;
  await page.dblclick('#opportunitySave'); await page.waitForSelector('#opportunityDone'); await page.waitForTimeout(500);
  const puts = hits('profile/field/update/', 'PUT').map((c) => JSON.parse(c.body));
  check('15 a double click saves each filled box ONCE: stage, value, chance and date, with the right keys and types', puts.length === 4 && puts.every((b) => b.company_id === A) && puts.find((b) => b.field_key === 'internal.opportunity_stage').value === 'Qualified' && puts.find((b) => b.field_key === 'internal.opportunity_value').value === '125000.5' && puts.find((b) => b.field_key === 'internal.opportunity_probability').value === 60 && puts.find((b) => b.field_key === 'internal.expected_order_date').value === '2027-03-01', JSON.stringify(puts));
  const row = (await call('manager', 'GET', `companies/pipeline/get_all/?search_key=${tag}%20Alpha`)).json.data.data[0];
  check('16 the server now holds them (pipeline list agrees), the form is locked and links to the company', row.stage === 'Qualified' && Number(row.opportunityValue) === 125000.5 && row.probability === 60 && row.expectedOrderDate === '2027-03-01' && (await page.locator('#oppStage').isDisabled()) && (await page.locator('#opportunityToCompany').getAttribute('href')) === `/company?id=${A}`);
  // a company that already has values
  await page.goto(`${BASE}/opportunity-new?company_id=${A}`); await page.waitForSelector('#opportunityCurrent');
  check('17 ?company_id= preselects the company and shows the values already saved', /Stage Qualified/.test(await page.innerText('#opportunityCurrent')) && /125000\.5/.test(await page.innerText('#opportunityCurrent')) && (await page.innerText('#contactCompanyChosen')).includes(`${tag} Alpha`));
  await page.goto(`${BASE}/opportunity-new?company_id=abc`); await page.waitForSelector('#opportunityProblem');
  const bad1 = await page.innerText('#opportunityProblem');
  await page.goto(`${BASE}/opportunity-new?company_id=99999999`); await page.waitForSelector('#opportunityProblem');
  check('18 an invalid or unknown company link says so and offers the chooser', /not a valid company link/.test(bad1) && /not found/.test(await page.innerText('#opportunityProblem')) && (await page.locator('#contactCompanySearch').count()) === 1);
  // partial failure: the second request fails
  await page.goto(`${BASE}/opportunity-new?company_id=${B}`); await page.waitForSelector('#opp-value');
  await page.selectOption('#oppStage', 'Contacted'); await page.fill('#opp-value', '5000'); await page.fill('#opp-probability', '40');
  let failed = false;
  await page.route('**/profile/field/update/**', async (route) => { if (!failed && JSON.parse(route.request().postData()).field_key === 'internal.opportunity_value') { failed = true; await route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"raw 500","error":["raw"]}' }); } else await route.continue(); });
  calls.length = 0;
  await page.click('#opportunitySave'); await page.waitForSelector('#opportunityFailed'); await page.waitForTimeout(300);
  const stateB = (await call('manager', 'GET', `companies/pipeline/get_all/?search_key=${tag}%20Beta`)).json.data.data[0];
  check('19 STAND-IN: when one save fails, the earlier one stays saved, the message names the box that failed (no raw text) and the form stays open', stateB.stage === 'Contacted' && (stateB.opportunityValue === null) && /Estimated value was not saved/.test(await page.innerText('#opportunityFailed')) && !/raw/.test(await page.innerText('#opportunityFailed')) && (await page.locator('#opportunityDone').count()) === 0);
  calls.length = 0;
  await page.click('#opportunitySave'); await page.waitForSelector('#opportunityDone'); await page.waitForTimeout(400);
  const retry = hits('profile/field/update/', 'PUT').map((c) => JSON.parse(c.body).field_key).sort();
  check('20 pressing Save again sends only the boxes not yet saved (value and chance, not the stage again)', JSON.stringify(retry) === JSON.stringify(['internal.opportunity_probability', 'internal.opportunity_value']), retry.join(','));
  await page.unroute('**/profile/field/update/**');

  // ---------- roles
  const sctx = await browser.newContext({ viewport: { width: 1500, height: 1800 } });
  const sp = await sctx.newPage();
  await signIn(sp, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await sp.waitForSelector('#dashboardFigures[aria-busy="false"]');
  const dash2 = (await call('sales', 'GET', 'companies/dashboard/get/?top=5')).json.data;
  check('21 a Sales user sees the same dashboard figures (the server\'s, re-read after the throwaway companies were added)', (await sp.innerText('[data-figure="prospects"]')).includes(String(dash2.prospects.total)) && dash2.prospects.total === dash.prospects.total + 3 && (await sp.locator('#dashboardPriority [data-priority]').count()) === dash2.priorityAccounts.length);
  await sp.goto(`${BASE}/opportunity-new?company_id=${C}`); await sp.waitForSelector('#opportunityReadOnly'); await sp.fill('#opp-value', '10');
  check('22 a Sales user who neither created nor owns the company is told so and cannot save', (await sp.locator('#opportunitySave').isDisabled()));
  await sp.goto(`${BASE}/opportunity-new?company_id=${A}`); await sp.waitForSelector('#opportunityCurrent'); await sp.selectOption('#oppStage', 'Quotation'); await sp.waitForTimeout(500);
  check('23 a Sales user who owns the company can save', (await sp.locator('#opportunitySave').isEnabled()));
  await sp.click('#opportunitySave'); await sp.waitForSelector('#opportunityDone');
  check('24 and the stage really changed on the server', (await call('manager', 'GET', `companies/pipeline/get_all/?search_key=${tag}%20Alpha`)).json.data.data[0].stage === 'Quotation');
  await page.goto(`${BASE}/pipeline`); await page.waitForSelector('#pipelineRoot');
  check('25 the pipeline page offers "Set up an opportunity"', /Set up an opportunity/.test(await page.locator('.page-header').innerText()));

  await browser.close();
  for (const id of created) await call('manager', 'DELETE', `companies/company/delete/?company_id=${id}`);
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} checks passed`);
  process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
