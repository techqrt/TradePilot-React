// UI smoke test for the Companies list (GET companies/company/get_all/). READ-ONLY: it never writes.
//  REAL  = against the actual backend (at the time of writing it holds zero companies, so this covers the
//          empty state, the exact request and per-role access).
//  SIM   = an in-script stand-in for the backend with fabricated companies, to exercise rows, paging, sorting,
//          filters and null handling. SIM tests prove the UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/companies/company/get_all/**';
const API = 'http://127.0.0.1:8000/api/v1';
// The REAL "empty database" checks only make sense on an empty database. Owner-kept test data makes it non-empty,
// so detect that and skip just those checks; the stand-in and role checks still run, and the real-data suite covers
// the non-empty case.
async function databaseIsEmpty(path) {
  const login = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD }) });
  const token = (await login.json()).data.accessToken;
  const response = await fetch(`${API}/${path}?limit=1`, { headers: { Authorization: `Bearer ${token}` } });
  return (await response.json()).data.totalCount === 0;
}


function track(page) {
  const log = { reqs: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/companies/company/get_all/')) { const u = new URL(r.url()); log.reqs.push({ method: r.method(), path: u.pathname, params: Object.fromEntries(u.searchParams), headers: r.headers() }); } });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const last = (log) => log.reqs[log.reqs.length - 1];
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const openCompanies = async (page) => { await page.click('.sidebar a.side-link[href="companies.html"]'); await page.waitForURL('**/companies'); };

// ---- stand-in backend for the SIM tests ----
const SIM_ROWS = Array.from({ length: 23 }, (_, i) => ({
  companyId: 100 + i, displayName: `Sim Company ${String(i + 1).padStart(2, '0')}`, entityKind: ['COMPANY', 'BRAND', 'BOTH', 'UNRESOLVED'][i % 4],
  primaryDomain: `sim${i + 1}.example.com`, countryCode: ['US', 'DE', 'GB'][i % 3], identityConfidence: 50 + i, identityResolvedAt: null,
  ownerId: 1, ownerName: 'Admin', externalRef: null, mergedIntoId: null, createdById: 1, createdAt: new Date(Date.UTC(2026, 9, 30, 23, 0, 0) - i * 3600e3).toISOString(), updatedAt: '2026-10-30T10:00:00Z',
}));
SIM_ROWS[0] = { ...SIM_ROWS[0], displayName: '<img src=x onerror="window.__xss=1">Hostile', primaryDomain: null, countryCode: null, identityConfidence: null, ownerId: null, ownerName: null };
SIM_ROWS[1] = { ...SIM_ROWS[1], entityKind: 'WEIRD' };
const simHandler = (route) => {
  const u = new URL(route.request().url()); const p = u.searchParams;
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  let rows = SIM_ROWS.filter((c) => (!p.get('search_key') || `${c.displayName} ${c.primaryDomain || ''}`.toLowerCase().includes(p.get('search_key').toLowerCase())) && (!p.get('country_code') || c.countryCode === p.get('country_code')) && (!p.get('entity_kind') || c.entityKind === p.get('entity_kind')));
  const key = p.get('sort_by');
  if (key) rows = [...rows].sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * (p.get('sort_order') === 'desc' ? -1 : 1));
  const limit = Number(p.get('limit') || 10); const page = Number(p.get('page_num') || 1); const totalPage = Math.max(1, Math.ceil(rows.length / limit));
  if (page > totalPage) return json(400, { status: false, message: 'Validation Error', error: [{ page_num: ['The given page number is greater than maximum available limit'] }] });
  return json(200, { status: true, message: 'Companies fetched', data: { data: rows.slice((page - 1) * limit, page * limit), presentPage: page, totalPage, totalCount: rows.length } });
};
const rowNames = (page) => page.$$eval('#companiesTable tbody tr td:first-child a b', (els) => els.map((e) => e.textContent));
const waitReq = async (log, n) => { for (let i = 0; i < 40 && log.reqs.length < n; i++) await sleep(100); await sleep(250); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const EMPTY = await databaseIsEmpty('companies/company/get_all/');
  if (!EMPTY) console.log('INFO  the database already holds data: the REAL empty-state checks are skipped');
  const consoleAll = [];

  // ================= REAL: ADMIN against the actual backend =================
  let ctx; let page; let log;
  if (EMPTY) {
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  check('0  an unbound screen (dashboard) carries the visible "Demo data" badge', /Demo data/.test(await page.locator('.page').innerText()));
  log.reqs.length = 0;
  await openCompanies(page);
  await page.waitForSelector('#companiesEmpty, #companiesTable', { timeout: 8000 });
  const q1 = log.reqs[0];
  const real = await page.locator('.page').innerText();
  check('1  REAL: the list loads with ONE GET /api/v1/companies/company/get_all/?page_num=1&limit=10 (no `page`), newest first by default, bearer present', log.reqs.length === 1 && q1.method === 'GET' && q1.path === '/api/v1/companies/company/get_all/' && JSON.stringify(q1.params) === JSON.stringify({ page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' }) && q1.headers.authorization?.startsWith('Bearer '), JSON.stringify(q1.params));
  check('1  REAL: the empty backend shows "There are no companies yet." and a count of 0', /There are no companies yet/.test(real) && /Companies\s*\n?\s*0/.test(real.replace(/\s+/g, ' ').replace('Companies 0', 'Companies\n0')), real.replace(/\s+/g, ' ').slice(0, 160));
  check('1  REAL: the sample rows and figures are gone (no Westfield, no 2,846) and there is no Demo badge on this bound screen', !/Westfield|Nikko|Haven|2,846|4,921/.test(real) && !/Demo data/.test(real));

  // search: one request after the pause, not one per keystroke
  log.reqs.length = 0;
  await page.type('[aria-label="Search companies"]', 'acme', { delay: 40 });
  await waitReq(log, 1); await sleep(500);
  check('2  REAL: typing "acme" sends ONE request (debounced) with search_key=acme and page_num=1', log.reqs.length === 1 && last(log).params.search_key === 'acme' && last(log).params.page_num === '1', JSON.stringify(log.reqs.map((r) => r.params)));
  check('2  REAL: no match: "No companies match these filters." and a Clear filters button', /No companies match these filters/.test(await page.locator('#companiesEmpty').innerText()));
  log.reqs.length = 0;
  await page.click('text=Clear filters');
  await waitReq(log, 1);
  check('2  REAL: Clear filters empties the search box and the next request has no search_key', (await page.inputValue('[aria-label="Search companies"]')) === '' && last(log).params.search_key === undefined);

  // country
  log.reqs.length = 0;
  await page.type('[aria-label="Country code"]', 'u');
  await sleep(500);
  check('3  REAL: one letter of a country code sends nothing (needs two)', log.reqs.length === 0);
  await page.type('[aria-label="Country code"]', 's');
  await waitReq(log, 1);
  check('3  REAL: "us" sends country_code=US (upper-cased)', last(log).params.country_code === 'US', JSON.stringify(last(log).params));
  await page.fill('[aria-label="Country code"]', '');
  await page.type('[aria-label="Country code"]', '1x');
  check('3  REAL: digits are not accepted into the country box', (await page.inputValue('[aria-label="Country code"]')) === 'X');
  await page.fill('[aria-label="Country code"]', '');

  // kind + page size
  log.reqs.length = 0;
  await page.selectOption('[aria-label="Kind"]', 'BRAND');
  await waitReq(log, 1);
  check('4  REAL: choosing Brand sends entity_kind=BRAND', last(log).params.entity_kind === 'BRAND');
  await page.selectOption('[aria-label="Rows per page"]', '25');
  await waitReq(log, 2);
  check('4  REAL: choosing 25 per page sends limit=25 and keeps the kind filter', last(log).params.limit === '25' && last(log).params.entity_kind === 'BRAND' && last(log).params.page_num === '1', JSON.stringify(last(log).params));
  await page.selectOption('[aria-label="Kind"]', '');
  await page.selectOption('[aria-label="Rows per page"]', '10');

  // loading state, then errors
  await page.route(LIST, async (route) => { await sleep(900); route.continue(); });
  await page.goto(`${BASE}/companies`);
  await page.waitForSelector('text=Loading companies', { timeout: 4000 });
  check('5  REAL: while the first response is pending, a "Loading companies…" state is shown', true);
  await page.waitForSelector('#companiesEmpty'); await page.unroute(LIST);
  log.reqs.length = 0;
  await page.route(LIST, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: companies"]}' }));
  await page.reload();
  await page.waitForSelector('button:has-text("Try again")');
  check('5  SIM: a 500 shows a generic error and a "Try again" button; the raw server text never appears', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('.page').innerText()));
  await page.unroute(LIST);
  await page.click('button:has-text("Try again")');
  await page.waitForSelector('#companiesEmpty');
  check('5  REAL: "Try again" recovers once the server answers (empty state again)', true);
  await page.route(LIST, (route) => route.abort());
  await page.reload();
  await page.waitForSelector('button:has-text("Try again")');
  check('5  SIM: server unreachable: friendly message with "Try again"', /Cannot reach the server/.test(await page.locator('.page').innerText()));
  await page.unroute(LIST);
  consoleAll.push(...log.console); await ctx.close();
  }

  // ================= REAL (only when the database holds data): newest first by default =================
  if (!EMPTY) {
    await sleep(10000);
    const ctxN = await browser.newContext(); const pageN = await ctxN.newPage(); const logN = track(pageN);
    await uiLogin(pageN, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    const tokenN = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD }) })).json()).data.accessToken;
    const truthN = (await (await fetch(`${API}/companies/company/get_all/?page_num=1&limit=10&sort_by=createdAt&sort_order=desc`, { headers: { Authorization: `Bearer ${tokenN}` } })).json()).data;
    logN.reqs.length = 0;
    await openCompanies(pageN); await pageN.waitForSelector('#companiesTable tbody tr');
    check('1  REAL: with data in the database the first request asks for newest first (sort_by=createdAt&sort_order=desc), once, with a bearer', logN.reqs.length === 1 && JSON.stringify(logN.reqs[0].params) === JSON.stringify({ page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' }) && logN.reqs[0].headers.authorization?.startsWith('Bearer '), JSON.stringify(logN.reqs.map((r) => r.params)));
    const namesN = await rowNames(pageN);
    check('1  REAL: the first row is the NEWEST company (what the API returns first for createdAt desc), the rows match the API, and the Added header shows the descending arrow', JSON.stringify(namesN) === JSON.stringify(truthN.data.map((c) => c.displayName)) && (await pageN.locator('#companiesTable th[aria-sort="descending"]').innerText()).includes('Added'), `${namesN[0]} | newest id ${truthN.data[0].companyId}`);
    logN.reqs.length = 0;
    await pageN.click('#companiesTable th:has-text("Added") button, #companiesTable th:has-text("Added")'); await waitReq(logN, 1);
    check('1  REAL: clicking Added flips to oldest first (sort_order=asc, page 1)', last(logN).params.sort_by === 'createdAt' && last(logN).params.sort_order === 'asc' && last(logN).params.page_num === '1', JSON.stringify(last(logN).params));
    await ctxN.close();
  }

  // ================= SIM: rows, paging, sorting, filters, nulls =================
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await page.route(LIST, simHandler);
  await sleep(14000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await openCompanies(page);
  await page.waitForSelector('#companiesTable');
  let names = await rowNames(page);
  check('6  SIM: page 1 shows 10 rows, "Showing 1–10 of 23", "Page 1 of 3"', names.length === 10 && /Showing 1–10 of 23/.test(await page.locator('#companiesRange').innerText()) && /Page 1 of 3/.test(await page.locator('.page').innerText()));
  const xss = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#companiesTable img').length }));
  check('6  SIM: a hostile name is shown as text; no element injected, no script ran', names[0].includes('<img') && xss.imgs === 0 && xss.flag === undefined, JSON.stringify(xss));
  const firstRow = await page.locator('#companiesTable tbody tr').first().innerText();
  check('6  SIM: missing values read "Unknown" / "Unassigned", never 0 or blank', (firstRow.match(/Unknown/g) || []).length >= 3 && /Unassigned/.test(firstRow) && !/\b0\b/.test(firstRow), firstRow.replace(/\s+/g, ' '));
  const secondRow = await page.locator('#companiesTable tbody tr').nth(1).innerText();
  check('6  SIM: an unrecognised kind reads "Unknown" and a country code reads as flag + name', /Unknown/.test(secondRow) && /Germany/.test(secondRow), secondRow.replace(/\s+/g, ' '));

  log.reqs.length = 0;
  await page.click('button:has-text("Next")'); await waitReq(log, 1);
  names = await rowNames(page);
  check('7  SIM: Next requests page_num=2 and shows rows 11–20', last(log).params.page_num === '2' && names[0] === 'Sim Company 11' && /Showing 11–20 of 23/.test(await page.locator('#companiesRange').innerText()), names[0]);
  await page.click('button:has-text("Next")'); await waitReq(log, 2);
  check('7  SIM: the last page shows 3 rows, "Showing 21–23 of 23", and Next is disabled', (await rowNames(page)).length === 3 && /Showing 21–23 of 23/.test(await page.locator('#companiesRange').innerText()) && (await page.locator('button:has-text("Next")').isDisabled()));
  await page.click('button:has-text("Previous")'); await waitReq(log, 3);
  check('7  SIM: Previous goes back to page 2', last(log).params.page_num === '2');

  log.reqs.length = 0;
  await page.click('th button:has-text("Company")'); await waitReq(log, 1);
  check('8  SIM: sorting by Company from page 2 resets to page 1 and sends sort_by=displayName&sort_order=asc', last(log).params.sort_by === 'displayName' && last(log).params.sort_order === 'asc' && last(log).params.page_num === '1', JSON.stringify(last(log).params));
  check('8  SIM: the header shows the direction and carries aria-sort', /Company ▲/.test(await page.locator('th:has(button:has-text("Company"))').innerText()) && (await page.locator('th:has(button:has-text("Company"))').getAttribute('aria-sort')) === 'ascending');
  await page.click('th button:has-text("Company")'); await waitReq(log, 2);
  check('8  SIM: a second click flips to sort_order=desc', last(log).params.sort_order === 'desc' && (await page.locator('th:has(button:has-text("Company"))').getAttribute('aria-sort')) === 'descending');
  await page.click('th button:has-text("Market")'); await waitReq(log, 3);
  check('8  SIM: another column starts ascending', last(log).params.sort_by === 'countryCode' && last(log).params.sort_order === 'asc');

  await page.click('button:has-text("Next")'); await waitReq(log, 4);
  log.reqs.length = 0;
  await page.selectOption('[aria-label="Kind"]', 'BRAND'); await waitReq(log, 1);
  check('9  SIM: changing a filter while on page 2 goes back to page_num=1 (no 400 for a page that is gone)', last(log).params.page_num === '1' && last(log).params.entity_kind === 'BRAND', JSON.stringify(last(log).params));
  await page.selectOption('[aria-label="Kind"]', '');
  await page.type('[aria-label="Search companies"]', 'sim company 1', { delay: 30 }); await sleep(800);
  check('9  SIM: the search filter narrows the list (Sim Company 1x only)', (await rowNames(page)).every((n) => /Sim Company 1/.test(n)), (await rowNames(page)).join(', '));

  // stale page: backend answers 400 for page_num; the panel recovers by itself
  await page.fill('[aria-label="Search companies"]', ''); await sleep(800);
  await page.route(LIST, async (route) => {
    const p = new URL(route.request().url()).searchParams;
    if (p.get('page_num') === '2') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"status":false,"message":"Validation Error","error":[{"page_num":["The given page number is greater than maximum available limit"]}]}' });
    return simHandler(route);
  });
  log.reqs.length = 0;
  await page.click('button:has-text("Next")'); await waitReq(log, 2);
  check('10 SIM: a 400 "page number too large" sends the user back to page 1 instead of showing an error', last(log).params.page_num === '1' && (await page.locator('#companiesTable').count()) === 1 && !/Validation Error/.test(await page.locator('.page').innerText()), JSON.stringify(log.reqs.map((r) => r.params.page_num)));
  await page.unroute(LIST); await page.route(LIST, simHandler);

  await page.click('#companiesTable tbody tr:nth-child(2) a.btn');
  await page.waitForURL(/\/company\?id=\d+/);
  // /company is now bound for its header: the stand-in only fakes the LIST, so the real detail endpoint answers
  // 404 for the made-up id and the page shows its own not-found notice (no sample "Westfield" data).
  await page.waitForSelector('#companyNotice, #companyHeader', { timeout: 8000 });
  check('11 SIM: "View" opens /company?id=<companyId>, which now loads its own header from the server (here: not-found notice, sample sections hidden)', /\/company\?id=\d+/.test(page.url()) && (await page.locator('#companySections').isHidden()), page.url().replace(BASE, '')); 
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: MANAGER and SALES =================
  for (const [label, email, password] of [['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, email, password);
    await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 10000 }); log.reqs.length = 0; // the dashboard reads this list too
    await openCompanies(page);
    await page.waitForSelector('#companiesEmpty, #companiesTable, .alert-danger', { timeout: 8000 });
    check(`12 REAL: ${label} can open Companies (list request answered, no error shown)`, log.reqs.length === 1 && (await page.locator('.alert-danger').count()) === 0 && (await page.locator(EMPTY ? '#companiesEmpty' : '#companiesTable').count()) === 1);
    consoleAll.push(...log.console); await ctx.close();
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('13 console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
