// UI smoke test for step 4: the Opportunity pipeline board (/pipeline), bound to GET companies/pipeline/get_all/ and summary/get/. READ-ONLY on
// the screen. Sample database ONLY (port 8001): it creates 4 throwaway companies without a stage (to test "Show more") and deletes them at the end.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
let token = null;
const call = async (method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
const STAGES = ['Research', 'Contacted', 'Qualified', 'Quotation', 'Negotiation', 'Won', 'Lost'];

(async () => {
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_SALES_EMAIL, password: E.TP_SALES_PASSWORD }) })).json();
  token = login.data.accessToken;
  const mgr = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  const stamp = Date.now();
  const made = [];
  for (let i = 1; i <= 4; i += 1) {
    const r = await fetch(`${API}/companies/company/create/`, { method: 'POST', headers: { Authorization: `Bearer ${mgr.data.accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ display_name: `S4UI ${stamp} ${i}` }) });
    made.push((await r.json()).data.companyId);
  }
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await ctx.newPage();
  const writes = []; const lists = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/')) return; if (r.method() !== 'GET' && !u.pathname.includes('/auth/')) writes.push(`${r.method()} ${u.pathname}`); if (u.pathname.endsWith('/pipeline/get_all/')) lists.push(Object.fromEntries(u.searchParams)); });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_SALES_EMAIL); await page.fill('#password', E.TP_SALES_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  const open = async () => { await page.goto(`${BASE}/pipeline`); await page.waitForSelector('#pipelineBoard'); await page.waitForFunction(() => !document.querySelector('#pipelineBoard [aria-busy="true"]'), null, { timeout: 15000 }); await page.waitForTimeout(300); };
  const names = (stage) => page.$$eval(`.kanban-col[data-stage="${stage}"] .deal a`, (l) => l.map((a) => a.textContent.trim()));
  const apiNames = async (stage, extra = '') => (await call('GET', `companies/pipeline/get_all/?stage=${stage}&limit=10&sort_by=${stage === 'NONE' ? 'displayName&sort_order=asc' : 'opportunityValue&sort_order=desc'}${extra}`)).json.data;
  await open();
  const summary = (await call('GET', 'companies/pipeline/summary/get/')).json.data;

  check('1 seven stage columns plus "No stage yet" are shown, in order', JSON.stringify(await page.$$eval('.kanban-col', (c) => c.map((x) => x.dataset.stage))) === JSON.stringify([...STAGES, 'NONE']));
  const counts = await page.$$eval('.kanban-col', (c) => c.map((x) => x.querySelector('.stage-count').textContent));
  const expected = [...summary.stages.map((s) => String(s.count)), String(summary.noStage.count)];
  check('2 column counts equal the server summary', JSON.stringify(counts) === JSON.stringify(expected), counts.join(','));
  let same = true; const detail = [];
  for (const stage of [...STAGES, 'NONE']) { const api = (await apiNames(stage)).data.map((r) => r.displayName); const ui = await names(stage); if (JSON.stringify(api) !== JSON.stringify(ui)) { same = false; detail.push(`${stage}: ${ui} vs ${api}`); } }
  check('3 every column lists the same companies in the same order as the server', same, detail.join(' | '));
  const nest = await page.locator('.deal[data-company]', { hasText: 'Nordic Nest' }).innerText();
  check('4 a card shows value, chance, expected order, score and tier', /\$125,000/.test(nest) && /60%/.test(nest) && /Score 92/.test(nest) && /High/.test(nest), nest.replace(/\s+/g, ' '));
  const alpine = await page.locator('.deal', { hasText: 'Alpine Living' }).innerText();
  check('5 a missing chance reads Unknown, never 0%', /Chance Unknown/.test(alpine) && !/Chance 0%/.test(alpine), alpine.replace(/\s+/g, ' '));
  const totals = await page.locator('.kanban-col[data-stage="Quotation"] .stage-totals').innerText();
  check('6 the stage shows the server\'s value and weighted value; empty ones read Unknown', /\$125,000/.test(totals) && /\$75,000/.test(totals) && /Unknown/.test(await page.locator('.kanban-col[data-stage="Lost"] .stage-totals').innerText()), totals.replace(/\s+/g, ' '));

  // Show more in "No stage yet"
  const noStage = summary.noStage.count;
  const shown = (await names('NONE')).length;
  check('7 "No stage yet" shows 10 and offers "Show more"', shown === 10 && noStage > 10 && (await page.locator('.kanban-col[data-stage="NONE"] .stage-more').innerText()).includes(`${noStage - 10} left`), `${shown} of ${noStage}`);
  await page.click('.kanban-col[data-stage="NONE"] .stage-more'); await page.waitForTimeout(1200);
  const all = await names('NONE');
  check('8 Show more appends the rest without repeating', all.length === noStage && new Set(all).size === noStage, `${all.length}`);
  await page.click('.kanban-col[data-stage="Quotation"] .deal a'); await page.waitForURL('**/company?id=*');
  check('9 a card opens the company page', /\/company\?id=3$/.test(page.url()), page.url());

  // filters
  await open(); lists.length = 0;
  const salesId = (await call('GET', 'auth/user/get_all/?role=SALES')).json.data.data[0].userId;
  const managerId = salesId; // the owner of the sample companies, so the filtered board still has cards
  await page.selectOption('#pipelineOwner', String(managerId)); await page.waitForTimeout(1500);
  const ownerSummary = (await call('GET', `companies/pipeline/summary/get/?owner_id=${managerId}`)).json.data;
  check('10 the owner filter goes to the server and the header follows its summary', lists.every((p) => p.owner_id === String(managerId)) && lists.length >= 8 && (await page.locator('#pipelineTotal').innerText()).startsWith(`${ownerSummary.totalCompanies} matching`), (await page.locator('#pipelineTotal').innerText()));
  const cardsShown = (await page.locator('.deal').count()); const expectedCards = (await call('GET', `companies/pipeline/summary/get/?owner_id=${managerId}`)).json.data; const inStages = expectedCards.stages.reduce((n, g) => n + Math.min(g.count, 10), 0) + Math.min(expectedCards.noStage.count, 10);
  check('10b the cards shown equal what the server holds for that owner', cardsShown === inStages && cardsShown > 0, `${cardsShown} vs ${inStages}`);
  await page.selectOption('#pipelineOwner', ''); await page.waitForTimeout(800);
  lists.length = 0;
  await page.fill('#pipelineSearch', 'nordic nest'); await page.waitForTimeout(1800);
  check('11 search narrows every column (one card, in Quotation)', (await page.locator('.deal').count()) === 1 && (await names('Quotation')).length === 1 && lists.every((p) => p.search_key === 'nordic nest'));
  await page.fill('#pipelineSearch', ''); await page.waitForTimeout(1200);

  // errors
  await ctx.route('**/api/v1/companies/pipeline/get_all/**stage=Won**', (r) => r.abort());
  await open();
  check('12 one failed column shows its own error and the others still load', (await page.locator('.kanban-col[data-stage="Won"] .alert').count()) === 1 && (await names('Quotation')).length === 1);
  await ctx.unroute('**/api/v1/companies/pipeline/get_all/**stage=Won**');
  await page.click('.kanban-col[data-stage="Won"] button:has-text("Try again")'); await page.waitForTimeout(1200);
  check('13 "Try again" loads that column', (await names('Won')).length === 1 && (await page.locator('.kanban-col[data-stage="Won"] .alert').count()) === 0);
  await ctx.route('**/api/v1/companies/pipeline/summary/get/**', (r) => r.abort());
  await page.goto(`${BASE}/pipeline`); await page.waitForSelector('#pipelineRetry');
  check('14 if the summary fails, the board says so and offers a retry (no wrong totals)', (await page.locator('#pipelineBoard').count()) === 0 && /Unknown/.test(await page.locator('#pipelineTotal').innerText()));
  await ctx.unroute('**/api/v1/companies/pipeline/summary/get/**');
  check('15 no write was sent and the screen has no "Demo data" badge', writes.length === 0 && (await page.locator('text=Demo data').count()) === 0, writes.join(','));

  for (const id of made) await fetch(`${API}/companies/company/delete/?company_id=${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${mgr.data.accessToken}` } });
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
