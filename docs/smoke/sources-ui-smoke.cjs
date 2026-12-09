// UI smoke test for the two source screens (/sources and /source-enrichment): GET research/source/get_all/. READ-ONLY: it signs in as
// MANAGER and SALES and aborts every request that is not a GET (except sign-in). REAL = the actual backend; SIM = a labelled stand-in
// for the list request (UI logic only, NOT the server).
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const login = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;

(async () => {
  const token = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const truth = (await (await fetch(`${API}/research/source/get_all/?limit=100`, { headers: { Authorization: `Bearer ${token}` } })).json()).data.data;
  const browser = await chromium.launch();
  const open = async (email, password) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1100 } });
    const writes = [];
    await ctx.route('**/api/v1/**', (route) => { const r = route.request(); if (r.method() !== 'GET' && !/\/auth\//.test(r.url())) { writes.push(`${r.method()} ${r.url()}`); return route.abort(); } return route.continue(); });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    const lists = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/research/source/get_all/')) lists.push(Object.fromEntries(u.searchParams)); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    return { ctx, page, lists, writes };
  };
  const cards = (page) => page.locator('#sourceGrid article.source-card');
  const names = (page) => page.locator('#sourceGrid article.source-card h2').allInnerTexts();

  let { ctx, page, lists, writes } = await open(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  lists.length = 0;
  await page.goto(`${BASE}/sources`); await page.waitForSelector('#sourceGrid'); await page.waitForTimeout(500);
  const body = await page.locator('section.page').innerText();
  check('1  REAL: no "Demo data" badge, no "+ Connect source", none of the six sample cards', !/Demo data/.test(body) && !/Connect source|Crawler required|Adapter required|Country adapters|Public data/.test(body));
  check('2  REAL: one request, asking for all (limit=100) with no filter', lists.length === 1 && lists[0].limit === '100' && !lists[0].state && !lists[0].search_key, JSON.stringify(lists));
  check(`3  REAL: ${truth.length} cards, the same names in the server's order`, (await cards(page).count()) === truth.length && JSON.stringify(await names(page)) === JSON.stringify(truth.map((t) => t.name)), `${await cards(page).count()}`);
  const states = await cards(page).evaluateAll((l) => l.map((c) => c.getAttribute('data-source-state')));
  check('4  REAL: each card carries its own state', JSON.stringify(states) === JSON.stringify(truth.map((t) => t.state)), states.join(','));
  const ready = truth.filter((t) => t.state === 'AVAILABLE').length;
  check('5  REAL: the count line says how many sources and how many are ready', (await page.locator('#sourceCount').innerText()).includes(`${truth.length} sources, ${ready} ready`), await page.locator('#sourceCount').innerText());
  const web = page.locator('article[data-source="WEBSITE_FETCH"]');
  check('6  REAL: the website reader says it has no switch', /Switch\s*None: always on/.test((await web.innerText()).replace(/\n+/g, ' ')) && !/Switched on/.test(await web.innerText()), (await web.innerText()).replace(/\s+/g, ' ').slice(0, 160));
  const noAdapter = page.locator('article[data-source-state="NO_ADAPTER"]').first();
  check('7  REAL: a source with no adapter shows no call counts or switch (nothing invented as 0)', !/Calls in the last 30 days|Switched on|Rate limit/.test(await noAdapter.innerText()) && /Not built yet/.test(await noAdapter.innerText()));
  const adapter = page.locator('article[data-source-state="AVAILABLE"], article[data-source-state="DISABLED"]').first();
  check('8  REAL: a source with an adapter shows its calls in the last 30 days', /Calls in the last 30 days/.test(await adapter.innerText()), (await adapter.innerText()).replace(/\s+/g, ' ').slice(0, 170));
  check('9  REAL: no key or secret word anywhere on the page', !/api[_ ]?key|secret|token/i.test(body.replace(/Sources are switched on or off in the admin site, not here, and no key is ever shown\./, '')));

  const firstDisabled = truth.find((t) => t.state !== 'AVAILABLE' && t.state !== 'NO_ADAPTER');
  const wantState = firstDisabled ? firstDisabled.state : 'NO_ADAPTER';
  lists.length = 0; await page.selectOption('select[aria-label="Filter by state"]', wantState); await page.waitForTimeout(700);
  const expectedN = truth.filter((t) => t.state === wantState).length;
  check(`10 REAL: filtering by state sends state=${wantState} and shows ${expectedN}`, lists.length === 1 && lists[0].state === wantState && (await cards(page).count()) === expectedN && (await page.locator('#sourceCount').innerText()).includes(`${expectedN} sources match`), JSON.stringify(lists));
  await page.selectOption('select[aria-label="Filter by state"]', ''); await page.waitForTimeout(700);
  lists.length = 0; await page.fill('input[aria-label="Search sources"]', 'gle'); await page.fill('input[aria-label="Search sources"]', 'gleif'); await page.waitForTimeout(900);
  check('11 REAL: typing a search sends ONE request with search_key=gleif and shows the match', lists.length === 1 && lists[0].search_key === 'gleif' && (await cards(page).count()) === 1 && /GLEIF/i.test((await names(page))[0]), JSON.stringify(lists));
  await page.fill('input[aria-label="Search sources"]', 'zzznothing'); await page.waitForTimeout(900);
  check('12 REAL: nothing found says so and "Clear filters" brings every card back', /No source matches these filters/.test(await page.locator('#sourceEmpty').innerText()) && (await (async () => { await page.click('#sourceClear'); await page.waitForTimeout(900); return cards(page).count(); })()) === truth.length);
  lists.length = 0; await page.selectOption('select[aria-label="Order"]', 'desc'); await page.waitForTimeout(700);
  const desc = [...truth].map((t) => t.name).sort().reverse();
  check('13 REAL: "Name Z to A" sends sort_by=name&sort_order=desc and reverses the order', lists.length === 1 && lists[0].sort_by === 'name' && lists[0].sort_order === 'desc' && JSON.stringify(await names(page)) === JSON.stringify(desc), JSON.stringify(lists));
  check('14 REAL: nothing but reads was sent', writes.length === 0, writes.join(' | '));
  const overflow = async (width) => { await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(250); return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); };
  check('15 REAL: at 390 wide the page does not scroll sideways', (await overflow(390)) <= 0);
  await page.setViewportSize({ width: 1400, height: 1100 });

  // ---- SIM: a state the sample data lacks, links, hostile text, errors
  const sim = [
    { sourceKey: 'A_NEEDS', name: '<img src=x onerror=alert(1)> Source', description: 'x'.repeat(40) + ' <b>bold</b>', state: 'NEEDS_SETUP', isEnabled: false, accessVerified: null, accessVerifiedAt: null, rateLimitPerMinute: 60, termsUrl: 'https://example.com/terms', licenseNotes: 'Line one\nLine two', callsLast30Days: 0, lastCallAt: null },
    { sourceKey: 'B_JS', name: 'Bad link', description: 'd', state: 'AVAILABLE', isEnabled: true, accessVerified: true, accessVerifiedAt: '2026-12-01T10:00:00Z', rateLimitPerMinute: null, termsUrl: 'javascript:alert(1)', licenseNotes: null, callsLast30Days: 12, lastCallAt: '2026-12-08T10:00:00Z' },
    { sourceKey: 'C_ODD', name: 'Odd state', description: 'd', state: 'SOMETHING_NEW', isEnabled: null, accessVerified: null, accessVerifiedAt: null, rateLimitPerMinute: null, termsUrl: null, licenseNotes: null, callsLast30Days: null, lastCallAt: null },
  ];
  let mode = 'ok';
  await ctx.route('**/research/source/get_all/**', (route) => (mode === 'error'
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'raw server text', error: ['Traceback: secret'] }) })
    : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: { totalCount: sim.length, data: sim } }) })));
  await page.goto(`${BASE}/sources`); await page.waitForSelector('#sourceGrid');
  const simBody = await page.locator('#sourceGrid').innerHTML();
  check('16 SIM: hostile name and description are text (no element created)', (await page.locator('#sourceGrid img').count()) === 0 && (await page.locator('#sourceGrid b').count()) === 0 && simBody.includes('&lt;img'));
  check('17 SIM: "Needs setup" reads as such, with rate limit, 0 calls (a real zero) and the licence notes with their line break', /Needs setup/.test(await page.locator('article[data-source="A_NEEDS"]').innerText()) && /60 calls a minute/.test(await page.locator('article[data-source="A_NEEDS"]').innerText()) && /Calls in the last 30 days\s*0/.test((await page.locator('article[data-source="A_NEEDS"]').innerText()).replace(/\n+/g, ' ')) && /Line one\s*\nLine two/.test(await page.locator('article[data-source="A_NEEDS"] dl').innerText()));
  check('18 SIM: an https terms link opens in a new tab safely; a javascript: one is not a link', (await page.locator('article[data-source="A_NEEDS"] a[href="https://example.com/terms"][rel="noopener noreferrer"][target="_blank"]').count()) === 1 && (await page.locator('article[data-source="B_JS"] a').count()) === 0);
  check('19 SIM: a state the app does not know reads "Unknown", never a made-up label', /Unknown/.test(await page.locator('article[data-source="C_ODD"]').innerText()));
  check('20 SIM: access checked shows its date', /Access checked\s*\n?Yes, /.test((await page.locator('article[data-source="B_JS"]').innerText()).replace(/\n+/g, '\n')) || /Access checked[\s\S]*Yes,/.test(await page.locator('article[data-source="B_JS"]').innerText()));
  mode = 'error'; await page.click('#sourceRefresh'); await page.waitForSelector('#sourceError');
  const errText = await page.locator('#sourceError').innerText();
  check('21 SIM: a server error shows a general message and "Try again", never the raw text', /Try again/.test(errText) && !/raw server text|Traceback|secret/.test(errText), errText.replace(/\s+/g, ' '));
  mode = 'ok'; await page.click('#sourceRetry'); await page.waitForSelector('#sourceGrid');
  check('22 SIM: "Try again" shows the cards again', (await cards(page).count()) === 3 && (await page.locator('#sourceError').count()) === 0);
  await ctx.close();

  // ---- the Source Enrichment screen, as SALES
  ({ ctx, page, lists, writes } = await open(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD));
  await page.goto(`${BASE}/source-enrichment`); await page.waitForSelector('#sourceGrid'); await page.waitForTimeout(500);
  const eb = await page.locator('section.page').innerText();
  check('23 REAL (Sales): no "Demo data" badge, no "Include in run" ticks, no "Save source plan", no "queued in demo"', !/Demo data/.test(eb) && (await page.locator('input[type="checkbox"]').count()) === 0 && !/Include in run|Save source plan|demo|Crawler needed/i.test(eb));
  const usable = truth.filter((t) => t.state !== 'NO_ADAPTER').length; const notBuilt = truth.length - usable;
  check(`24 REAL (Sales): "${usable}" under "A research run can use these", "${notBuilt}" under "Not built yet"`, (await page.locator('#sourceGrid article').count()) === usable && (await page.locator('#sourceGridNotBuilt article').count()) === notBuilt && /A research run can use these/.test(eb) && /Not built yet/.test(eb));
  check('25 REAL (Sales): it says sources are chosen in a saved set on Research Criteria and links to it, Companies and AI Research', /saved set on the Research Criteria/.test(eb) && (await page.locator('#sourceRunNote a[href="/research-criteria"]').count()) === 1 && (await page.locator('#sourceRunNote a[href="/companies"]').count()) === 1 && (await page.locator('#sourceRunNote a[href="/research"]').count()) === 1);
  check('26 REAL (Sales): a Sales user reads the same list; no filters on this screen; only reads', lists.length === 1 && lists[0].limit === '100' && (await page.locator('#sourceFilters').count()) === 0 && writes.length === 0, JSON.stringify(lists));
  await ctx.close();
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
