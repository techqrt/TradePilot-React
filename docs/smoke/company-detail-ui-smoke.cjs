// UI smoke test for the company detail header (GET companies/company/get/). READ-ONLY: it never writes.
//  REAL = against the actual backend (no active company existed when this was written, so this covers
//         not-found, invalid links, errors and per-role access).
//  SIM  = a stand-in backend with fabricated companies, to exercise rendering. It proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const GET = '**/api/v1/companies/company/get/**';

function track(page) {
  const log = { reqs: [], console: [] };
  page.on('request', (r) => { if (r.url().includes('/companies/company/get/')) { const u = new URL(r.url()); log.reqs.push({ method: r.method(), path: u.pathname, params: Object.fromEntries(u.searchParams), headers: r.headers() }); } });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
// Open a company URL inside the running app (keeps the session in memory, like a click on a link).
const go = async (page, path) => {
  await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
  await page.waitForTimeout(500);
};
const pageText = async (page) => (await page.locator('.page').innerText()).replace(/\s+/g, ' ');
const SIM = {
  101: { companyId: 101, displayName: 'Sim Trading GmbH', entityKind: 'BOTH', primaryDomain: 'sim-trading.example.de', countryCode: 'DE', identityConfidence: 87, identityResolvedAt: '2026-10-20T09:00:00Z', ownerId: 1, ownerName: 'Admin', externalRef: 'EXT-9001', mergedIntoId: null, createdById: 1, createdAt: '2026-10-10T10:00:00Z', updatedAt: '2026-10-30T10:00:00Z' },
  102: { companyId: 102, displayName: '<img src=x onerror="window.__xss=1">Hostile & Co', entityKind: 'WEIRD', primaryDomain: null, countryCode: null, identityConfidence: null, identityResolvedAt: null, ownerId: null, ownerName: null, externalRef: null, mergedIntoId: 101, createdById: 1, createdAt: '2026-10-11T10:00:00Z', updatedAt: '2026-10-11T10:00:00Z' },
};
const simHandler = (route) => {
  const id = new URL(route.request().url()).searchParams.get('company_id');
  const company = SIM[id];
  return route.fulfill({ status: company ? 200 : 404, contentType: 'application/json', body: JSON.stringify(company ? { status: true, message: 'Company fetched', data: company } : { status: false, message: 'Company not found', error: ['Company not found'] }) });
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];

  // ================= REAL: ADMIN =================
  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await go(page, '/company?id=999999');
  await page.waitForSelector('#companyNotice');
  const nf = await pageText(page);
  check('1  REAL: an id that does not exist: ONE GET …/company/get/?company_id=999999 with bearer; "This company was not found" + Back to companies', log.reqs.length === 1 && log.reqs[0].method === 'GET' && log.reqs[0].path === '/api/v1/companies/company/get/' && JSON.stringify(log.reqs[0].params) === JSON.stringify({ company_id: '999999' }) && log.reqs[0].headers.authorization?.startsWith('Bearer ') && /This company was not found/.test(nf) && (await page.locator('a:has-text("Back to companies")').count()) === 1, JSON.stringify(log.reqs.map((r) => r.params)));
  check('1  REAL: the sample header ("Westfield Home") is gone from the header area and there is no heading', !/Westfield/.test(await page.locator('#companyHeaderRoot').innerText()) && (await page.locator('h1').count()) === 0);
  check('1  REAL: on a not-found page the sample sections and their notice are HIDDEN (no Westfield data under "not found")', await page.locator('#companyDemoSections').isHidden() && (await page.locator('#companyDemoBadge').isHidden()));

  log.reqs.length = 0;
  await go(page, '/company');
  check('2  REAL: no id in the link: "No company selected." and NO request', /No company selected/.test(await pageText(page)) && log.reqs.length === 0);
  for (const bad of ['abc', '0', '-1', '1.5', '1e3', '%20', '12345678901234567890', '007']) {
    await go(page, `/company?id=${bad}`);
  }
  check('2  REAL: invalid ids (abc, 0, -1, 1.5, 1e3, blank, 20 digits, leading zeros) show "not a valid company link" and send NO request', /not a valid company link/.test(await pageText(page)) && log.reqs.length === 0, `requests=${log.reqs.length}`);

  // loading state, then errors
  await page.route(GET, async (route) => { await sleep(900); route.continue(); });
  await go(page, '/company?id=999998');
  await page.waitForSelector('text=Loading company', { timeout: 3000 });
  check('3  REAL: while the response is pending a "Loading company…" state is shown', true);
  await page.waitForSelector('#companyNotice'); await page.unroute(GET);
  await page.route(GET, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: companies"]}' }));
  await go(page, '/company?id=999997');
  await page.waitForSelector('button:has-text("Try again")');
  check('3  SIM: a 500 shows a generic error with "Try again" and "Back to companies"; raw server text never appears', !/no such table/.test(await page.content()) && /Something went wrong/.test(await pageText(page)) && (await page.locator('a:has-text("Back to companies")').count()) === 1);
  await page.unroute(GET);
  await page.click('button:has-text("Try again")');
  await page.waitForSelector('#companyNotice');
  check('3  REAL: "Try again" recovers once the server answers (not found for this id)', /was not found/.test(await pageText(page)));
  await page.route(GET, (route) => route.abort());
  await go(page, '/company?id=999996');
  await page.waitForSelector('button:has-text("Try again")');
  check('3  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await pageText(page)));
  await page.unroute(GET);
  consoleAll.push(...log.console); await ctx.close();

  // ================= SIM: rendering =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await page.route(GET, simHandler);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await go(page, '/company?id=101');
  await page.waitForSelector('#companyHeader');
  const full = await pageText(page);
  check('4  SIM: full company: name, "🇩🇪 Germany · Both · domain" subtitle, avatar initials', (await page.locator('h1').innerText()) === 'Sim Trading GmbH' && /Germany · Both · sim-trading\.example\.de/.test(full) && (await page.locator('#companyHeader .avatar').innerText()) === 'ST');
  check('4  SIM: the six facts show the API values (confidence 87, owner Admin, ref EXT-9001, dates)', /Identity confidence 87/.test(full) && /Owner Admin/.test(full) && /External reference EXT-9001/.test(full) && /Identity resolved 10\/20\/2026/.test(full) && /Added 10\/10\/2026/.test(full) && /Last updated 10\/30\/2026/.test(full), full.slice(0, 260));
  const shown = await page.locator('.alert-warning:has-text("Demo data")').count();
  check('4  SIM: once a company has loaded the sample sections appear with exactly one scoped "Demo data below" notice', (await page.locator('#companyDemoSections').isVisible()) && shown === 1 && /Only the header above, the Contacts card, the engagement summary and the company profile come from the server/.test(full), `notices=${shown}`);
  await page.waitForFunction(() => document.querySelector('#companyEditButton')?.title !== 'Loading your profile…');
  check('4  SIM: Edit is enabled for this signed-in user (ADMIN may edit any company; the edit form itself is covered by company-edit-ui-smoke) and Start follow-up carries the company (/followup-new?company_id=<id>)', !(await page.locator('#companyEditButton').isDisabled()) && /^\/followup-new\?company_id=\d+$/.test(await page.locator('#companyHeader a:has-text("Start follow-up")').getAttribute('href')));
  await go(page, '/company?id=102');
  await page.waitForFunction(() => document.querySelector('#companyHeader h1')?.textContent.includes('Hostile'));
  const hostile = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#companyHeader img').length, name: document.querySelector('#companyHeader h1').textContent }));
  check('5  SIM: a hostile name is shown as text; no element injected, no script ran', hostile.name.includes('<img') && hostile.imgs === 0 && hostile.flag === undefined, JSON.stringify(hostile).slice(0, 120));
  const nulls = await pageText(page);
  check('5  SIM: missing values read "Unknown" / "Unassigned", never 0 or blank; unknown kind reads "Unknown"', /Unknown · Unknown · Unknown/.test(nulls) && /Identity confidence Unknown/.test(nulls) && /Owner Unassigned/.test(nulls) && /External reference Unknown/.test(nulls) && /Identity resolved Unknown/.test(nulls) && !/Identity confidence 0/.test(nulls), nulls.slice(0, 220));
  check('5  SIM: a merged company says so and links to the target company', (await page.locator('.alert-info a[href="/company?id=101"]').count()) === 1);
  log.reqs.length = 0;
  await page.click('.alert-info a[href="/company?id=101"]');
  await page.waitForFunction(() => document.querySelector('#companyHeader h1')?.textContent === 'Sim Trading GmbH');
  check('5  SIM: following the link loads the other company (new request for company_id=101)', log.reqs.length === 1 && log.reqs[0].params.company_id === '101');
  await page.unroute(GET);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES and MANAGER =================
  for (const [label, email, password] of [['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD], ['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD]]) {
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, email, password);
    await go(page, '/company?id=999999');
    await page.waitForSelector('#companyNotice');
    // The header reads the company; for a SALES user the profile card also reads it once, to decide whether Edit is allowed.
    await page.waitForTimeout(800);
    check(`6  REAL: ${label} gets the same answer (request made, not-found notice, no error alert)`, log.reqs.length === (label === 'SALES' ? 2 : 1) && log.reqs.every((r) => r.params.company_id === '999999') && (await page.locator('.alert-danger').count()) === 0, `${log.reqs.length} request(s)`);
    consoleAll.push(...log.console); await ctx.close();
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('7  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
