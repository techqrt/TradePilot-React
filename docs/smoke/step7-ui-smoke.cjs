// UI smoke test for step 7: (a) the Opportunity Scoring queue (/opportunity-scoring) on GET scoring/queue/get_all/ and summary/get/ with a CSV
// export, (b) the company page's score card showing the CURRENT score (via the brief), not the newest. Sample database ONLY (port 8001).
// Creates throwaway companies ("S7UI ...") with scores (permanent on the sample DB, hidden when the company is deleted) and deletes the companies.
const { createRequire } = require('module');
const fs = require('fs');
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
const DIMS = ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'CHANNEL_FIT'];
const created = [];

(async () => {
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const stamp = Date.now();
  const make = async (name) => { const id = (await call('POST', 'companies/company/create/', { display_name: name })).json.data.companyId; created.push(id); return id; };
  // A: manual score, then a later system score with no overall number (current = the manual one). B: never scored. C: formula-looking name.
  const A = await make(`S7UI A ${stamp}`);
  await call('POST', 'scoring/score/create_manual/', { company_id: A, components: DIMS.map((dimension) => ({ dimension, value: 70, rationale: 's7' })), recommended_product: 'S7 prod', recommended_next_action: 'CALL', pitch_angle: 'S7 angle' });
  await call('POST', 'scoring/score/create/', { company_id: A });
  const B = await make(`S7UI B ${stamp}`);
  const C = await make(`=S7UI C ${stamp}`);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1300 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/v1/')) calls.push({ method: r.method(), path: u.pathname.replace('/api/v1/', ''), q: u.searchParams, url: r.url() }); });
  const signIn = async (p, email, password) => { await p.goto(`${BASE}/login`); await p.waitForSelector('#loginForm'); await p.fill('#email', email); await p.fill('#password', password); await p.click('#loginForm button'); await p.waitForURL('**/dashboard', { timeout: 10000 }); };
  await signIn(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ---------- (a) the queue
  calls.length = 0;
  await page.goto(`${BASE}/opportunity-scoring`); await page.waitForSelector('#scoreTable'); await page.waitForTimeout(800);
  const text = await page.locator('.page, main').first().innerText();
  const apiSum = (await call('GET', 'scoring/queue/summary/get/')).json.data;
  const tiles = [await page.innerText('#batchTotal'), await page.innerText('#batchScored'), await page.innerText('#batchPending'), await page.innerText('#batchAverage')];
  check('1 the four figures equal the server summary', tiles[0] === String(apiSum.records) && tiles[1] === String(apiSum.scored) && tiles[2] === String(apiSum.pending) && Math.abs(parseFloat(tiles[3]) - apiSum.averageScore) < 0.06, JSON.stringify(tiles) + ' vs ' + JSON.stringify(apiSum));
  const apiList = (await call('GET', 'scoring/queue/get_all/?limit=10&page_num=1&sort_by=displayName&sort_order=asc')).json.data;
  const names = await page.$$eval('#scoreTable tbody tr', (r) => r.map((x) => x.querySelector('td b').innerText));
  check('2 the first page lists the same companies in the same order as the server', JSON.stringify(names) === JSON.stringify(apiList.data.map((x) => x.displayName)), names.slice(0, 3).join('|'));
  check('3 no sample content (no 250 imported records, no demo badge, no localStorage records)', !/250|Load demo|Demo data/.test(text) && (await page.evaluate(() => localStorage.getItem('tanshuOpportunityRecords'))) === null);
  check('4 the default request is newest-name first with 10 rows and no filter_key', calls.some((c) => c.path === 'scoring/queue/get_all/' && c.q.get('limit') === '10' && c.q.get('sort_by') === 'displayName' && !c.q.has('filter_key')));

  await page.selectOption('#scoreFilter', 'PENDING'); await page.waitForTimeout(700);
  const badges = await page.$$eval('#scoreTable tbody tr td:nth-child(7) .badge', (b) => b.map((x) => x.innerText));
  check('5 the Pending filter shows only pending rows and asks for state=PENDING', badges.length > 0 && badges.every((b) => b === 'Pending') && calls.some((c) => c.q.get('state') === 'PENDING'), badges.join(','));
  const rowText = (name) => page.locator(`#scoreTable tbody tr:has(b:text-is("${name}"))`).innerText();
  await page.fill('#scoreSearch', 'Parklife'); await page.waitForTimeout(900);
  const pk = await rowText('Parklife Design');
  check('6 a never-scored company reads "Not scored" and a pending score "Not enough data" (no 0)', /Not scored/.test(pk) && !/\b0\b/.test(pk.split('\n')[3] || ''));
  await page.fill('#scoreSearch', 'Northstar'); await page.waitForTimeout(900);
  check('7 a system score with no overall number reads "Not enough data"', /Not enough data/.test(await rowText('Northstar Retail')));
  await page.selectOption('#scoreFilter', ''); await page.fill('#scoreSearch', `S7UI A ${stamp}`); await page.waitForTimeout(900);
  const a = await rowText(`S7UI A ${stamp}`);
  check('8 the current (manual) score is shown, with who entered it, the recommendation and a Scored status', /70/.test(a) && /Entered by a person/.test(a) && /S7 prod/.test(a) && /call/i.test(a) && /S7 angle/.test(a) && /Scored/.test(a), a.replace(/\s+/g, ' '));
  const sumAfter = [await page.innerText('#batchTotal'), await page.innerText('#batchScored')];
  check('9 the figures follow the search (1 company, 1 scored) and the summary request carried search_key', sumAfter[0] === '1' && sumAfter[1] === '1' && calls.some((c) => c.path === 'scoring/queue/summary/get/' && c.q.get('search_key') === `S7UI A ${stamp}`), JSON.stringify(sumAfter));
  await Promise.all([page.waitForURL(/\/company\?id=\d+/), page.click(`#scoreTable a:has-text("S7UI A ${stamp}")`)]);
  check('10 a company name opens that company\'s page', page.url().endsWith(`/company?id=${A}`));

  // sorting and the category / owner filters
  await page.goto(`${BASE}/opportunity-scoring`); await page.waitForSelector('#scoreTable');
  calls.length = 0;
  await page.click('#scoreTable thead th button:has-text("Score")'); await page.waitForTimeout(900);
  const scores = await page.$$eval('#scoreTable tbody tr', (r) => r.map((x) => x.children[3].innerText.split('\n')[0].replace(/(Low|Medium|High)$/, '')));
  const nums = scores.map(Number).filter((n, i) => scores[i] !== '' && Number.isFinite(n) && /^\d+$/.test(scores[i]));
  const sortedDesc = JSON.stringify(nums) === JSON.stringify([...nums].sort((x, y) => y - x));
  check('11 sorting by Score asks for sort_by=currentScore&sort_order=desc and the numbers come highest first', calls.some((c) => c.q.get('sort_by') === 'currentScore' && c.q.get('sort_order') === 'desc') && nums.length > 3 && sortedDesc, scores.join(','));
  await page.fill('#scoreCategory', 'home'); await page.waitForTimeout(900);
  const homeRows = await page.$$eval('#scoreTable tbody tr', (r) => r.map((x) => x.children[2].innerText.toLowerCase()));
  check('12 the category box filters (contains) and is sent as category=home', homeRows.length > 0 && homeRows.every((c) => c.includes('home')) && calls.some((c) => c.q.get('category') === 'home'), homeRows.join('|'));
  await page.fill('#scoreCategory', ''); await page.waitForTimeout(900);
  const withOwner = (await call('GET', 'scoring/queue/get_all/?limit=100')).json.data.data.find((x) => x.ownerId);
  await page.selectOption('#scoreOwner', String(withOwner.ownerId)); await page.waitForTimeout(900);
  const ownerApi = (await call('GET', `scoring/queue/get_all/?owner_id=${withOwner.ownerId}&limit=100`)).json.data.totalCount;
  check('13 the owner filter matches the server count', calls.some((c) => c.q.get('owner_id') === String(withOwner.ownerId)) && (await page.innerText('#scoreRange')).includes(`of ${ownerApi}`), `${ownerApi} / ${await page.innerText('#scoreRange')}`);
  await page.selectOption('#scoreOwner', '');

  // ---------- CSV
  await page.selectOption('#scoreLimit', '10'); await page.waitForTimeout(500);
  calls.length = 0;
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportScores')]);
  const file = await dl.path(); const csv = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const lines = csv.split('\r\n');
  const total = (await call('GET', 'scoring/queue/get_all/?limit=1')).json.data.totalCount;
  check('14 the CSV holds every company, not just the visible page, with a header row', lines.length === total + 1 && lines[0].startsWith('"Company","Website"') && total > 10, `${lines.length} lines for ${total} companies`);
  check('15 the export read the list in pages of 100 with the current filters', calls.filter((c) => c.path === 'scoring/queue/get_all/').every((c) => c.q.get('limit') === '100'));
  const csvC = lines.find((l) => l.includes(`S7UI C ${stamp}`)) || '';
  check('16 a name that looks like a spreadsheet formula is neutralised with a leading quote mark', csvC.startsWith(`"'=S7UI C ${stamp}"`), csvC.slice(0, 40));
  const csvA = lines.find((l) => l.includes(`S7UI A ${stamp}`)) || '';
  check('17 a manual row carries its score, priority, type and recommendation', /"70","HIGH","Entered by a person".*"S7 prod","Make a call","S7 angle"/.test(csvA), csvA);
  // failure of the export
  let blocked = 0;
  await page.route('**/scoring/queue/get_all/**', (route) => { if (route.request().url().includes('limit=100')) { blocked += 1; return route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["raw text"]}' }); } return route.continue(); });
  let downloaded = false; page.once('download', () => { downloaded = true; });
  await page.click('#exportScores'); await page.waitForTimeout(1200);
  const body = await page.locator('#scoringQueue').innerText();
  check('18 a failed export says so, makes no file and shows no raw server text', blocked > 0 && !downloaded && /The file was not made/.test(body) && !/raw text/.test(body));
  await page.unroute('**/scoring/queue/get_all/**');
  // summary failure
  await page.route('**/scoring/queue/summary/get/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["raw text"]}' }));
  await page.click('#scoreRefresh'); await page.waitForTimeout(1200);
  check('19 when the summary fails the figures read Unknown, the list still shows and no raw text appears', (await page.innerText('#batchTotal')) === 'Unknown' && (await page.locator('#scoreTable tbody tr').count()) > 0 && !/raw text/.test(await page.locator('.page, main').first().innerText()));
  await page.unroute('**/scoring/queue/summary/get/**');

  // ---------- (b) the company page
  calls.length = 0;
  await page.goto(`${BASE}/company?id=${A}`); await page.waitForSelector('#companyScoreOverall'); await page.waitForTimeout(1200);
  const facts = await page.innerText('#companyScoreFacts');
  check('20 the score card shows the CURRENT (manual, 70) score, not the newer system score', (await page.innerText('#companyScoreOverall')).startsWith('70') && /Entered by a person \(/.test(facts), facts);
  const advice = await page.innerText('#companyScoreAdvice');
  check('21 the recommendation is shown (product, next action, pitch angle)', /S7 prod/.test(advice) && /Make a call/.test(advice) && /S7 angle/.test(advice));
  check('22 the card read the brief and score/get, not the score list', calls.some((c) => c.path === 'research/brief/get/') && calls.some((c) => c.path === 'scoring/score/get/') && !calls.some((c) => c.path === 'scoring/score/get_all/'));
  await page.goto(`${BASE}/company?id=${B}`); await page.waitForSelector('#companyScoreEmpty'); 
  check('23 a never-scored company says so', /not been scored yet/.test(await page.innerText('#companyScoreEmpty')));
  const north = (await call('GET', 'scoring/queue/get_all/?search_key=Northstar')).json.data.data[0].companyId;
  await page.goto(`${BASE}/company?id=${north}`); await page.waitForSelector('#companyScoreOverall'); await page.waitForTimeout(800);
  check('24 a system score with no overall number reads "No overall score", never 0', /No overall score/.test(await page.innerText('#companyScoreOverall')));

  // ---------- Sales
  const sp = await (await browser.newContext({ viewport: { width: 1500, height: 1300 } })).newPage();
  await signIn(sp, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await sp.goto(`${BASE}/opportunity-scoring`); await sp.waitForSelector('#scoreTable');
  check('25 a Sales user sees the same queue and can export', (await sp.locator('#scoreTable tbody tr').count()) > 0 && (await sp.locator('#exportScores').isEnabled()));

  await browser.close();
  for (const id of created) await call('DELETE', `companies/company/delete/?company_id=${id}`);
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} checks passed`);
  process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
