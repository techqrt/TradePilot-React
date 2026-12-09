// SUPERSEDED 2026-12-09: the screen this suite checked changed (see docs/binding-log.md, K2.5). It no longer passes and was not rewritten.
// Use k21-ui-smoke.cjs (the eight combinable filters, K2.1) instead. Kept only as a record of what was checked before.
// UI smoke test for the Contacts list (GET companies/contact/get_all/). READ-ONLY: it never writes.
//  REAL = against the actual backend (no contacts existed when this was written: empty state, exact requests, roles).
//  SIM  = an in-script stand-in backend with fabricated contacts, to exercise rendering, status badges, paging, sorting
//         and filters. SIM proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/companies/contact/get_all/**';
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
  page.on('request', (r) => { if (r.url().includes('/companies/contact/get_all/')) { const u = new URL(r.url()); log.reqs.push({ method: r.method(), path: u.pathname, params: Object.fromEntries(u.searchParams), headers: r.headers() }); } });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const last = (log) => log.reqs[log.reqs.length - 1];
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const openContacts = async (page) => { await page.click('.sidebar a.side-link[href="contacts.html"]'); await page.waitForURL('**/contacts'); };
const waitReq = async (log, n) => { for (let i = 0; i < 40 && log.reqs.length < n; i++) await sleep(100); await sleep(250); };
const rowNames = (page) => page.$$eval('#contactsTable tbody tr td:first-child b', (els) => els.map((e) => e.textContent));

// ---- stand-in backend ----
const STATUSES = ['VERIFIED', 'USER_PROVIDED', 'INFERRED', 'UNVERIFIED', 'CONFLICTING', null, 'WEIRD'];
const SIM_ROWS = Array.from({ length: 23 }, (_, i) => ({
  contactId: 500 + i, companyId: 100 + (i % 3), companyName: `Sim Co ${i % 3}`, fullName: `Sim Person ${String(i + 1).padStart(2, '0')}`, jobTitle: 'Buyer',
  seniority: ['C_LEVEL', 'VP', 'DIRECTOR', 'MANAGER'][i % 4], department: 'PROCUREMENT', buyingRole: ['ECONOMIC_BUYER', 'PROCUREMENT_BUYER'][i % 2], influenceLevel: 'HIGH',
  email: `p${i + 1}@example.com`, phone: `+1 555 01${String(i).padStart(2, '0')}`, linkedinUrl: `https://www.linkedin.com/in/sim${i + 1}`, preferredChannel: 'EMAIL',
  dataOrigin: 'USER_ENTERED', externalRef: null, doNotContact: false, verificationStatus: STATUSES[i % STATUSES.length], confidence: 60 + i, lastVerifiedAt: null,
  createdById: 1, createdAt: new Date(Date.UTC(2026, 9, 30, 23, 0, 0) - i * 3600e3).toISOString(), updatedAt: '2026-10-30T10:00:00Z',
}));
SIM_ROWS[0] = { ...SIM_ROWS[0], fullName: '<img src=x onerror="window.__xss=1">Hostile', jobTitle: null, seniority: null, department: null, buyingRole: null, email: 'not an email', phone: null, linkedinUrl: 'javascript:window.__xss=2', dataOrigin: 'COMPANY_WEB', doNotContact: true, verificationStatus: 'VERIFIED', confidence: null, companyId: 0 };
SIM_ROWS[1] = { ...SIM_ROWS[1], email: null, linkedinUrl: null };
const simHandler = (route) => {
  const p = new URL(route.request().url()).searchParams;
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  const fk = p.get('filter_key'); const fv = p.get('filter_value');
  let rows = SIM_ROWS.filter((c) => (!p.get('search_key') || c.fullName.toLowerCase().includes(p.get('search_key').toLowerCase())) && (!(fk && fv) || String(c[fk]) === fv));
  const key = p.get('sort_by');
  if (key) rows = [...rows].sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * (p.get('sort_order') === 'desc' ? -1 : 1));
  const limit = Number(p.get('limit') || 10); const page = Number(p.get('page_num') || 1); const totalPage = Math.max(1, Math.ceil(rows.length / limit));
  if (page > totalPage) return json(400, { status: false, message: 'Validation Error', error: [{ page_num: ['The given page number is greater than maximum available limit'] }] });
  return json(200, { status: true, message: 'Contacts fetched', data: { data: rows.slice((page - 1) * limit, page * limit), presentPage: page, totalPage, totalCount: rows.length } });
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const EMPTY = await databaseIsEmpty('companies/contact/get_all/');
  if (!EMPTY) console.log('INFO  the database already holds data: the REAL empty-state checks are skipped');
  const consoleAll = [];

  // ================= REAL: ADMIN =================
  let ctx; let page; let log;
  if (EMPTY) {
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  log.reqs.length = 0;
  await openContacts(page);
  await page.waitForSelector('#contactsEmpty, #contactsTable', { timeout: 8000 });
  const q1 = log.reqs[0]; const text = (await page.locator('.page').innerText()).replace(/\s+/g, ' ');
  check('1  REAL: ONE GET /api/v1/companies/contact/get_all/?page_num=1&limit=10 (no `page`, no filters), newest first by default, bearer present', log.reqs.length === 1 && q1.method === 'GET' && q1.path === '/api/v1/companies/contact/get_all/' && JSON.stringify(q1.params) === JSON.stringify({ page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' }) && q1.headers.authorization?.startsWith('Bearer '), JSON.stringify(q1.params));
  check('1  REAL: empty backend: "There are no contacts yet." and a count of 0', /There are no contacts yet/.test(text) && /Contacts 0/.test(text), text.slice(0, 140));
  check('1  REAL: the sample people and figures are gone and there is no Demo badge on this bound screen', !/James Davis|Sarah Miller|Nordic Nest|Maison Moderne/.test(text) && !/Demo data/.test(text));

  log.reqs.length = 0;
  await page.type('[aria-label="Search contacts"]', 'zed', { delay: 40 }); await waitReq(log, 1); await sleep(400);
  check('2  REAL: typing sends ONE debounced request with search_key=zed and page_num=1', log.reqs.length === 1 && last(log).params.search_key === 'zed' && last(log).params.page_num === '1', JSON.stringify(log.reqs.map((r) => r.params)));
  check('2  REAL: "No contacts match these filters." with a working Clear filters', /No contacts match these filters/.test(await page.locator('#contactsEmpty').innerText()));
  log.reqs.length = 0; await page.click('button:has-text("Clear filters")'); await waitReq(log, 1);
  check('2  REAL: Clear filters empties the search and the next request has no search_key', (await page.inputValue('[aria-label="Search contacts"]')) === '' && last(log).params.search_key === undefined);

  // the single filter pair
  log.reqs.length = 0;
  await page.selectOption('[aria-label="Filter by"]', 'seniority'); await sleep(600);
  check('3  REAL: choosing a filter field alone (no value yet) sends nothing and shows a value list', log.reqs.length === 0 && (await page.locator('[aria-label="Filter value"]').count()) === 1);
  await page.selectOption('[aria-label="Filter value"]', 'VP'); await waitReq(log, 1);
  check('3  REAL: choosing a value sends filter_key=seniority&filter_value=VP together', last(log).params.filter_key === 'seniority' && last(log).params.filter_value === 'VP', JSON.stringify(last(log).params));
  await page.selectOption('[aria-label="Filter by"]', 'buyingRole'); await waitReq(log, 2);
  check('3  REAL: switching the field drops the old value (a request WITHOUT any filter; never a stale pair)', last(log).params.filter_key === undefined && last(log).params.filter_value === undefined && (await page.inputValue('[aria-label="Filter value"]')) === '', JSON.stringify(last(log).params));
  await page.selectOption('[aria-label="Filter by"]', 'doNotContact');
  await page.selectOption('[aria-label="Filter value"]', 'true'); await waitReq(log, 3);
  const dnc = await page.$$eval('[aria-label="Filter value"] option', (o) => o.map((x) => x.value));
  check('3  REAL: the "Contact permission" filter offers only true/false (the server answers 500 to anything else) and sends filter_value=true', last(log).params.filter_key === 'doNotContact' && last(log).params.filter_value === 'true' && dnc.join() === ',true,false', dnc.join('|'));
  await page.selectOption('[aria-label="Filter by"]', '');
  log.reqs.length = 0; await page.selectOption('[aria-label="Rows per page"]', '25'); await waitReq(log, 1);
  check('3  REAL: 25 per page sends limit=25 and page_num=1', last(log).params.limit === '25' && last(log).params.page_num === '1');
  await page.selectOption('[aria-label="Rows per page"]', '10');

  // loading, errors
  await page.route(LIST, async (route) => { await sleep(900); route.continue(); });
  await page.goto(`${BASE}/contacts`);
  await page.waitForSelector('text=Loading contacts', { timeout: 4000 });
  check('4  REAL: while the first response is pending, "Loading contacts…" is shown', true);
  await page.waitForSelector('#contactsEmpty'); await page.unroute(LIST);
  await page.route(LIST, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: contacts"]}' }));
  await page.reload(); await page.waitForSelector('button:has-text("Try again")');
  check('4  SIM: a 500 shows a generic error and "Try again"; the raw server text never appears', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('.page').innerText()));
  await page.unroute(LIST); await page.click('button:has-text("Try again")'); await page.waitForSelector('#contactsEmpty');
  check('4  REAL: "Try again" recovers once the server answers', true);
  await page.route(LIST, (route) => route.abort()); await page.reload(); await page.waitForSelector('button:has-text("Try again")');
  check('4  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('.page').innerText()));
  await page.unroute(LIST);
  consoleAll.push(...log.console); await ctx.close();
  }

  // ================= REAL (only when the database holds data): newest first by default =================
  if (!EMPTY) {
    await sleep(10000);
    const ctxN = await browser.newContext(); const pageN = await ctxN.newPage(); const logN = track(pageN);
    await uiLogin(pageN, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    const tokenN = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD }) })).json()).data.accessToken;
    const truthN = (await (await fetch(`${API}/companies/contact/get_all/?page_num=1&limit=10&sort_by=createdAt&sort_order=desc`, { headers: { Authorization: `Bearer ${tokenN}` } })).json()).data;
    logN.reqs.length = 0;
    await openContacts(pageN); await pageN.waitForSelector('#contactsTable tbody tr');
    check('1  REAL: with data in the database the first request asks for newest first (sort_by=createdAt&sort_order=desc), once, with a bearer', logN.reqs.length === 1 && JSON.stringify(logN.reqs[0].params) === JSON.stringify({ page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' }) && logN.reqs[0].headers.authorization?.startsWith('Bearer '), JSON.stringify(logN.reqs.map((r) => r.params)));
    const namesN = await rowNames(pageN);
    check('1  REAL: the first row is the NEWEST contact, the rows equal the API\'s createdAt-desc page, and the Added header shows the descending arrow', JSON.stringify(namesN) === JSON.stringify(truthN.data.map((c) => c.fullName)) && (await pageN.locator('#contactsTable th[aria-sort="descending"]').innerText()).includes('Added'), `${namesN[0]} | newest id ${truthN.data[0].contactId}`);
    await ctxN.close();
  }

  // ================= SIM =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await page.route(LIST, simHandler);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await openContacts(page); await page.waitForSelector('#contactsTable');
  check('5  SIM: page 1 shows 10 rows, "Showing 1–10 of 23", "Page 1 of 3"', (await rowNames(page)).length === 10 && /Showing 1–10 of 23/.test(await page.locator('#contactsRange').innerText()) && /Page 1 of 3/.test(await page.locator('.page').innerText()));
  const badges = await page.$$eval('#contactsTable tbody tr', (trs) => trs.map((tr) => { const pill = tr.querySelector('.pill'); return { label: pill.textContent, cls: pill.className.replace('pill ', '') }; }));
  const byStatus = Object.fromEntries(badges.map((b, i) => [SIM_ROWS[i].verificationStatus ?? 'null', b]));
  const expectBadge = { VERIFIED: ['Verified', 'pill-green'], USER_PROVIDED: ['User-provided', 'pill-blue'], INFERRED: ['Inferred', 'pill-purple'], UNVERIFIED: ['Unverified', 'pill-grey'], CONFLICTING: ['Conflicting', 'pill-red'], null: ['Unknown', 'pill-grey'], WEIRD: ['Unknown', 'pill-grey'] };
  check('5  SIM: each of the five statuses has its own label AND style; a missing or unrecognised status reads "Unknown" (no sixth label)', Object.entries(expectBadge).every(([k, [l, c]]) => byStatus[k] && byStatus[k].label === l && byStatus[k].cls === c), JSON.stringify(byStatus));
  const first = (await page.locator('#contactsTable tbody tr').first().innerText()).replace(/\s+/g, ' ');
  const xss = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#contactsTable img').length, js: [...document.querySelectorAll('#contactsTable a')].some((a) => a.href.startsWith('javascript:')) }));
  check('5  SIM: a hostile name is text; a stored javascript: LinkedIn URL is NOT turned into a link; no script ran', first.includes('<img') && xss.imgs === 0 && !xss.js && xss.flag === undefined, JSON.stringify(xss));
  check('5  SIM: missing values read "Unknown" (job title, role, phone, confidence), never 0 or blank', (first.match(/Unknown/g) || []).length >= 4 && !/\b0\b/.test(first.replace('2026', '')), first);
  check('5  SIM: only the contact with doNotContact=true shows the red "Do not contact" badge', (await page.locator('#contactsTable .badge:has-text("Do not contact")').count()) === 1 && /Do not contact/.test(first));
  check('5  SIM: an address that is not an email stays plain text; a real one becomes a mailto link', (await page.locator('#contactsTable a[href^="mailto:"]').count()) === 8 && !(await page.locator('#contactsTable a[href="mailto:not an email"]').count()), `mailto links=${await page.locator('#contactsTable a[href^="mailto:"]').count()}`);
  const second = await page.locator('#contactsTable tbody tr').nth(2).innerText();
  check('5  SIM: enum values read as words (Economic buyer, VP, Procurement); company links to /company?id=; LinkedIn opens safely', /Procurement buyer|Economic buyer/.test(second) && (await page.locator('#contactsTable tbody tr').nth(2).locator('a[href^="/company?id="]').count()) === 1 && (await page.locator('#contactsTable a[rel="noopener noreferrer"][target="_blank"]').count()) >= 1, second.replace(/\s+/g, ' '));

  log.reqs.length = 0;
  await page.click('button:has-text("Next")'); await waitReq(log, 1);
  check('6  SIM: Next requests page_num=2; the last page has 3 rows and a disabled Next', last(log).params.page_num === '2');
  await page.click('button:has-text("Next")'); await waitReq(log, 2);
  check('6  SIM: "Showing 21–23 of 23" and Next disabled', /Showing 21–23 of 23/.test(await page.locator('#contactsRange').innerText()) && (await page.locator('button:has-text("Next")').isDisabled()));
  log.reqs.length = 0;
  await page.click('th button:has-text("Person")'); await waitReq(log, 1);
  check('6  SIM: sorting from page 3 goes back to page 1 and sends sort_by=fullName&sort_order=asc', last(log).params.sort_by === 'fullName' && last(log).params.sort_order === 'asc' && last(log).params.page_num === '1' && (await page.locator('th:has(button:has-text("Person"))').getAttribute('aria-sort')) === 'ascending');
  await page.click('th button:has-text("Person")'); await waitReq(log, 2);
  check('6  SIM: a second click flips to desc', last(log).params.sort_order === 'desc');
  await page.click('th button:has-text("Role")'); await waitReq(log, 3);
  check('6  SIM: "Role" sorts by seniority', last(log).params.sort_by === 'seniority');

  await page.click('button:has-text("Next")'); await waitReq(log, 4);
  log.reqs.length = 0;
  await page.selectOption('[aria-label="Filter by"]', 'seniority'); await page.selectOption('[aria-label="Filter value"]', 'VP'); await waitReq(log, 1);
  check('7  SIM: applying a filter from page 2 returns to page_num=1; rows are only VPs', last(log).params.page_num === '1' && last(log).params.filter_value === 'VP' && (await page.$$eval('#contactsTable tbody tr', (trs) => trs.every((tr) => /VP/.test(tr.innerText)))));
  await page.selectOption('[aria-label="Filter by"]', '');
  await page.type('[aria-label="Search contacts"]', 'sim person 1', { delay: 25 }); await sleep(800);
  check('7  SIM: the name search narrows the list (Sim Person 1x only)', (await rowNames(page)).every((n) => /Sim Person 1/.test(n)), (await rowNames(page)).join(', '));
  await page.fill('[aria-label="Search contacts"]', ''); await sleep(800);
  await page.route(LIST, async (route) => {
    if (new URL(route.request().url()).searchParams.get('page_num') === '2') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"status":false,"message":"Validation Error","error":[{"page_num":["The given page number is greater than maximum available limit"]}]}' });
    return simHandler(route);
  });
  log.reqs.length = 0; await page.click('button:has-text("Next")'); await waitReq(log, 2);
  check('7  SIM: a 400 "page number too large" returns to page 1 instead of showing an error', last(log).params.page_num === '1' && (await page.locator('#contactsTable').count()) === 1 && !/Validation Error/.test(await page.locator('.page').innerText()), JSON.stringify(log.reqs.map((r) => r.params.page_num)));
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: MANAGER and SALES =================
  for (const [label2, email, password] of [['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, email, password);
    await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 10000 }); log.reqs.length = 0; // the dashboard reads this list too
    await openContacts(page);
    await page.waitForSelector('#contactsEmpty, #contactsTable, .alert-danger', { timeout: 8000 });
    check(`8  REAL: ${label2} can open Contacts (request answered, no error shown)`, log.reqs.length === 1 && (await page.locator('.alert-danger').count()) === 0 && (await page.locator(EMPTY ? '#contactsEmpty' : '#contactsTable').count()) === 1);
    consoleAll.push(...log.console); await ctx.close();
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('9  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
