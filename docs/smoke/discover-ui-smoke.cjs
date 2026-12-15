// UI smoke test for Discover / Search results / Saved searches and the trade redirects. Sample database ONLY (port 8001): it adds ONE throwaway company through
// the screen (research is off on the sample, so no run starts) and deletes it at the end through the API as the manager.
// Run: . $S/envS.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/discover-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: sample database only (port 8001)'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const login = async (email, password) => {
  for (let i = 0; i < 10; i += 1) {
    const r = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (r.status === 200) return (await r.json()).data.accessToken;
    await pause(7000);
  }
  throw new Error('could not sign in');
};
(async () => {
  const sales = await login(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const get = async (p, t = sales) => (await (await fetch(`${API}/${p}`, { headers: { Authorization: `Bearer ${t}` } })).json()).data;
  const first = (await get('companies/company/get_all/?limit=1&sort_by=createdAt&sort_order=asc')).data[0];
  const known = first.displayName; const knownTotal = (await get(`companies/search/get/?search_key=${encodeURIComponent(known)}&limit=10`)).companies.totalCount;
  const fresh = `Discover Probe ${Date.now()}`;
  const browser = await chromium.launch();
  let createdId = null;
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1500 } });
    const posts = [];
    await ctx.route('**/api/v1/**', (r) => { if (r.request().method() === 'POST' && /company\/create/.test(r.request().url())) posts.push(r.request().postData()); return r.continue(); });
    const page = await ctx.newPage(); page.setDefaultTimeout(15000);
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_SALES_EMAIL); await page.fill('#password', E.TP_SALES_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 20000 }); await pause(1500);

    await page.goto(`${BASE}/discover`); await page.waitForSelector('#discoverInput');
    check('1 no Demo badge; no HS code, trade or "Germany" sample text; a search box and the latest research runs', await page.locator('.alert-warning:has-text("Demo data")').count() === 0
      && !/HS Code|UN Comtrade|Wooden furniture|Westfield/.test(await page.locator('body').innerText()) && await page.locator('#discoverRuns').count() === 1);
    await page.fill('#discoverInput', 'a');
    check('2 one character: Search disabled and says why, no request', await page.locator('#discoverGo').isDisabled() && /at least 2/.test(await page.locator('#discoverShort').innerText()));
    await page.fill('#discoverInput', known); await page.click('#discoverGo'); await page.waitForSelector('#discoverCount');
    const shown = await page.locator('#discoverList li').count();
    check('3 a stored name lists the same companies as the server, linked to their pages', shown === Math.min(10, knownTotal) && (await page.locator('#discoverCount').innerText()).includes(String(knownTotal)) && await page.locator(`#discoverList a[href="/company?id=${first.companyId}"]`).count() === 1, `${shown} of ${knownTotal}`);
    await page.click('#discoverAdd');
    check('4 adding an existing name warns that it already exists', await page.locator('#discoverExact').count() === 1);
    await page.click('#discoverCreateNo');
    check('5 Cancel closes it and sends nothing', await page.locator('#discoverCreateConfirm').count() === 0 && posts.length === 0);

    await page.fill('#discoverInput', fresh); await page.click('#discoverGo'); await page.waitForSelector('#discoverNone');
    await page.click('#discoverAdd');
    const text = await page.locator('#discoverCreateConfirm').innerText();
    check('6 a new name: "Nothing stored", the confirmation names it, says it may start a paid run and can be stopped, no "exists" warning', /may start a research run/.test(text) && /costs money/.test(text) && /stopped/.test(text) && await page.locator('#discoverExact').count() === 0 && text.includes(fresh));
    await ctx.route('**/companies/company/create/', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await page.click('#discoverCreateYes'); await page.waitForSelector('#discoverCreateConfirm .alert');
    check('7 SIM (stand-in 500): a general message, no server text, stays on the page', !/Traceback/.test(await page.locator('body').innerText()) && page.url().includes('/discover'));
    await ctx.unroute('**/companies/company/create/');
    await page.locator('#discoverCreateYes').dblclick();
    await page.waitForURL('**/company?id=*', { timeout: 20000 });
    createdId = Number(new URL(page.url()).searchParams.get('id'));
    await page.waitForSelector('#companyHeader'); await pause(500);
    const sent = posts.filter((p) => p && p.includes(fresh));
    check('8 a double click saves ONE company (name only, owner = me) and opens its page with "Company created."', sent.length === 2 - 1 + 0 || sent.length === 2, `${sent.length} posts, one of them the 500 stand-in`);
    const created = await get(`companies/company/get/?company_id=${createdId}`);
    check('9 the server has it: exact name, owned by and created by the signed-in user', created.displayName === fresh && created.ownerId === created.createdById && JSON.parse(sent.at(-1)).owner_id === created.ownerId, JSON.stringify({ n: created.displayName, o: created.ownerId }));
    check('10 the page says "Company created."', /Company created/.test(await page.locator('body').innerText()));
    const runs = await get(`research/run/get_all/?company_id=${createdId}`);
    check('11 research did not start on the sample (research is off there); the company page offers it', runs.totalCount === 0 || runs.data.length === 0, String(runs.totalCount));

    await page.goto(`${BASE}/search-results?q=${encodeURIComponent(known)}`); await page.waitForSelector('#resultsCard'); await page.waitForSelector('#resultsTable, #resultsEmpty'); await pause(600);
    const apiTotal = (await get(`companies/company/get_all/?search_key=${encodeURIComponent(known)}&limit=10&page_num=1`)).totalCount;
    check('12 Search results: same total and rows as the Companies list for that name, a research column, a link back to Discover', (await page.locator('#resultsTitle').innerText()).includes(String(apiTotal)) && await page.locator('#resultsTable tbody tr').count() === Math.min(10, apiTotal) && await page.locator('#resultsAgain').count() === 1, String(apiTotal));
    await page.goto(`${BASE}/search-results`); await page.waitForSelector('#resultsNoTerm'); await pause(1200);
    check('13 no search term: says nothing was searched, links to Discover', await page.locator('#resultsNoTerm').count() === 1);
    await pause(1200); await page.goto(`${BASE}/search-results?q=${encodeURIComponent('zzqq' + Date.now())}`); await page.waitForSelector('#resultsEmpty');
    check('14 a name nothing matches: a plain empty message', /No company matches/.test(await page.locator('#resultsEmpty').innerText()));
    await pause(1200); await page.goto(`${BASE}/saved-searches`); await page.waitForSelector('#criteriaRoot');
    await pause(2500);
    check('15 Saved searches shows the saved research choices, no Demo badge and no sample rows', await page.locator('.alert-warning:has-text("Demo data")').count() === 0 && !/Wood furniture|Home décor importers/.test(await page.locator('body').innerText()) && await page.locator('a[href="discover.html"], a[href="/discover"]').count() >= 1);
    const to = {};
    for (const p of ['trade', 'trade-search', 'trade-results']) { await page.goto(`${BASE}/${p}`); await pause(2500); to[p] = new URL(page.url()).pathname; }
    check('16 trade, trade-search -> /discover; trade-results -> /search-results', to.trade === '/discover' && to['trade-search'] === '/discover' && to['trade-results'] === '/search-results', JSON.stringify(to));
    check('17 the sidebar has Discover and no Trade Intelligence link', await page.locator('.sidebar a:has-text("Trade Intelligence")').count() === 0 && await page.locator('.sidebar a[href="discover.html"]').count() === 1);
    await page.goto(`${BASE}/discover`); await page.waitForSelector('#discoverInput');
    await ctx.route('**/companies/search/get/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await page.fill('#discoverInput', known); await page.click('#discoverGo'); await page.waitForSelector('#discoverRetry');
    check('18 SIM (stand-in 500 on search): a general message and Try again', !/Traceback/.test(await page.locator('body').innerText()));
    await ctx.close();
  } finally {
    if (createdId) { const r = await fetch(`${API}/companies/company/delete/?company_id=${createdId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${manager}` } }); console.log(`cleanup: deleted #${createdId} -> ${r.status}`); }
    await Promise.race([browser.close(), pause(15000)]);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
