// UI smoke test for the creator's name on the Companies list and the company page (createdByName from company/get_all and company/get).
// READ-ONLY: every request that could change companies is aborted for the whole run; the one "save" is answered by a stand-in.
//  REAL = against the actual backend, MANAGER and SALES. ADMIN is not used.
//  SIM  = a stand-in with fabricated companies, for a missing or hostile name, long text, and the page after a save.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const SHOTS = E.TP_SCRATCH || '';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/companies/company/get_all/**';
const GET = '**/api/v1/companies/company/get/**';
const UPDATE = '**/api/v1/companies/company/update/**';
const writes = [];

async function session(browser, email, password, size = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: size });
  // Safety net: nothing that is not a read reaches the companies endpoints.
  await ctx.route('**/api/v1/companies/**', (route) => {
    if (route.request().method() === 'GET') return route.continue();
    writes.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  const log = { list: [], get: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/companies/company/get_all/')) log.list.push(Object.fromEntries(u.searchParams));
    if (u.pathname.endsWith('/companies/company/get/')) log.get.push(Object.fromEntries(u.searchParams));
  });
  page.on('console', (m) => log.console.push(m.text()));
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 15000 });
  return { ctx, page, log };
}
const go = async (page, path) => {
  await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
  await page.waitForTimeout(400);
};
const openList = async (page) => { await go(page, '/companies'); await page.waitForSelector('#companiesTable tbody tr', { timeout: 10000 }); };
const openCompany = async (page, id) => {
  await go(page, '/settings');
  await go(page, `/company?id=${id}`);
  await page.waitForSelector('#companyHeader', { timeout: 10000 });
};
const headers = (page) => page.$$eval('#companiesTable thead th', (els) => els.map((e) => e.textContent.replace(/[▲▼↕]/g, '').trim()));
const rows = (page) => page.$$eval('#companiesTable tbody tr', (els) => els.map((tr) => {
  const cells = [...tr.querySelectorAll('td')];
  return { id: Number(new URL(tr.querySelector('a').href).searchParams.get('id')), owner: cells[6].textContent, creator: cells[7].textContent, cells: cells.length };
}));
const facts = (page) => page.$$eval('#companyHeaderRoot .row .card', (els) => els.map((e) => {
  const box = e.getBoundingClientRect();
  const value = e.querySelector('div');
  const range = document.createRange(); range.selectNodeContents(value);
  const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  // A value without a space (a name, a date, "Unassigned") on two lines has been cut in the middle of a word.
  return { label: e.querySelector('small').textContent, value: value.textContent, top: Math.round(box.top), fits: e.scrollWidth <= e.clientWidth + 1, cut: lines > 1 && !/\s/.test(value.textContent) };
}));
const fact = (all, label) => all.find((f) => f.label === label)?.value;
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const LABELS = ['Identity confidence', 'Identity resolved', 'Owner', 'Created by', 'External reference', 'Added', 'Last updated'];

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const read = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
  const truth = (await read('companies/company/get_all/?limit=100&sort_by=createdAt&sort_order=desc')).data;
  // Two real companies that show the difference between the two names, picked from the data rather than fixed ids.
  const shared = truth.find((c) => c.ownerId && c.ownerId !== c.createdById);
  const unowned = truth.find((c) => !c.ownerId);
  const consoleAll = [];
  const browser = await chromium.launch();

  // ================= REAL: MANAGER =================
  let { ctx, page, log } = await session(browser, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  log.list.length = 0;
  await openList(page);
  check('1  REAL: the list request is unchanged (one GET, page_num=1&limit=10, newest first, no extra settings)', log.list.length === 1 && JSON.stringify(log.list[0]) === JSON.stringify({ page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' }), JSON.stringify(log.list));
  const head = await headers(page);
  check('1  REAL: "Created by" is a column right after "Owner"', head.indexOf('Created by') === head.indexOf('Owner') + 1 && head.length === 10, head.join(' | '));
  check('1  REAL: "Created by" sorts (by account number, since K2.2)', (await page.locator('#companiesTable thead th:has-text("Created by") button').count()) === 1);
  await page.selectOption('[aria-label="Rows per page"]', '100');
  await page.waitForFunction((n) => document.querySelectorAll('#companiesTable tbody tr').length === n, truth.length, { timeout: 10000 });
  const shown = await rows(page);
  const wrong = shown.filter((r) => { const c = truth.find((x) => x.companyId === r.id); return !c || r.creator !== c.createdByName || r.owner !== (c.ownerName || 'Unassigned') || r.cells !== 10; });
  check(`2  REAL: all ${truth.length} rows show the creator and owner the server sends for that company`, shown.length === truth.length && wrong.length === 0, JSON.stringify(wrong.slice(0, 3)));
  check('2  REAL: no row reads "Unknown" or "User #" as creator', shown.every((r) => !/Unknown|User #/.test(r.creator)), [...new Set(shown.map((r) => r.creator))].join(', '));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/creator-list.png` });
  check('3  REAL: no sideways page scroll on the list at 1440 wide', (await sideways(page)) <= 0, String(await sideways(page)));

  for (const [label, c] of [['created by one person, owned by another', shared], ['created, with no owner', unowned]]) {
    if (!c) { console.log(`INFO  no company that is ${label}: skipped`); continue; }
    log.get.length = 0;
    await openCompany(page, c.companyId);
    const f = await facts(page);
    check(`4  REAL: company #${c.companyId} (${label}): Created by "${c.createdByName}", Owner "${c.ownerName || 'Unassigned'}"`, fact(f, 'Created by') === c.createdByName && fact(f, 'Owner') === (c.ownerName || 'Unassigned') && JSON.stringify(f.map((x) => x.label)) === JSON.stringify(LABELS), f.map((x) => `${x.label}=${x.value}`).join('; '));
    check(`4  REAL: that page still reads the company once for a manager`, log.get.length === 1, `${log.get.length}`);
  }
  for (const [width, wanted] of [[1920, 1], [1440, 1], [1400, 1], [1399, 2], [1280, 2], [1200, 2], [900, 2], [768, 2], [390, 4], [320, 4]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(350);
    const f = await facts(page);
    const lines = new Set(f.map((x) => x.top)).size;
    const cut = f.filter((x) => x.cut).map((x) => `${x.label}=${x.value}`);
    check(`5  REAL: at ${width} wide the seven facts sit in ${wanted} row(s), no word is cut in two, nothing leaves its box, no sideways scroll`, f.length === 7 && lines === wanted && cut.length === 0 && f.every((x) => x.fits) && (await sideways(page)) <= 0, `rows ${lines}, cut [${cut.join(', ')}], overflow ${await sideways(page)}`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/creator-company-1280.png` });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForTimeout(400);
  if (SHOTS) await page.locator('#companyHeaderRoot').screenshot({ path: `${SHOTS}/creator-company-390.png` });
  await openList(page);
  check('6  REAL: at 390 wide the list scrolls inside its own box, not the page', (await sideways(page)) <= 0 && (await page.locator('#companiesTable thead th:has-text("Created by")').count()) === 1, String(await sideways(page)));
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES =================
  await sleep(14000);
  ({ ctx, page, log } = await session(browser, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD));
  await openList(page);
  const sales = await rows(page);
  check('7  REAL: SALES sees the same creator names on the list', sales.length === Math.min(10, truth.length) && sales.every((r) => r.creator === truth.find((c) => c.companyId === r.id)?.createdByName), sales.slice(0, 3).map((r) => `#${r.id} ${r.creator}`).join(', '));
  if (shared) {
    await openCompany(page, shared.companyId);
    check('7  REAL: SALES sees the same creator on the company page', fact(await facts(page), 'Created by') === shared.createdByName);
  }
  consoleAll.push(...log.console); await ctx.close();

  // ================= SIM =================
  await sleep(14000);
  ({ ctx, page, log } = await session(browser, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD));
  const base = { entityKind: 'COMPANY', primaryDomain: 'sim.example.com', countryCode: 'DE', identityConfidence: 80, identityResolvedAt: null, externalRef: null, mergedIntoId: null, ownerId: null, ownerName: null, createdAt: '2026-10-10T10:00:00Z', updatedAt: '2026-10-10T10:00:00Z' };
  const LONG = 'A'.repeat(70);
  const SIM = [
    { ...base, companyId: 901, displayName: 'Sim id only', createdById: 7 },
    { ...base, companyId: 902, displayName: 'Sim nothing', createdByName: '' },
    { ...base, companyId: 903, displayName: 'Sim hostile', createdById: 1, createdByName: '<img src=x onerror="window.__xss=1">Creator' },
    { ...base, companyId: 904, displayName: 'Sim long', createdById: 1, createdByName: LONG, externalRef: LONG },
    { ...base, companyId: 905, displayName: 'Sim split', createdById: 3, createdByName: 'Priya Creator', ownerId: 2, ownerName: 'Omar Owner' },
  ];
  const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
  await page.route(LIST, (route) => route.fulfill(ok({ data: SIM, presentPage: 1, totalPage: 1, totalCount: SIM.length })));
  await page.route(GET, (route) => route.fulfill(ok(SIM.find((c) => String(c.companyId) === new URL(route.request().url()).searchParams.get('company_id')))));
  const puts = [];
  await page.route(UPDATE, (route) => {
    const body = route.request().postDataJSON(); puts.push(body);
    const current = SIM.find((c) => c.companyId === body.company_id);
    return route.fulfill(ok({ ...current, displayName: body.display_name, updatedAt: '2026-12-01T10:00:00Z' }));
  });
  await openList(page);
  const sim = await rows(page);
  check('8  SIM: an id without a name reads "User #7"; neither reads "Unknown" (never blank)', sim[0].creator === 'User #7' && sim[1].creator === 'Unknown', `${sim[0].creator} | ${sim[1].creator}`);
  const injected = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('.page img').length }));
  check('8  SIM: a hostile creator name is shown as text on the list', sim[2].creator.startsWith('<img') && injected.imgs === 0 && injected.flag === undefined, JSON.stringify(injected));
  for (const [id, expected] of [[901, 'User #7'], [902, 'Unknown'], [903, SIM[2].createdByName]]) {
    await openCompany(page, id);
    check(`9  SIM: company page #${id} reads ${expected === SIM[2].createdByName ? 'the hostile name as text' : `"${expected}"`}`, fact(await facts(page), 'Created by') === expected && (await page.locator('#companyHeaderRoot img').count()) === 0 && (await page.evaluate(() => window.__xss)) === undefined);
  }
  await openCompany(page, 904);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(400);
    const f = await facts(page);
    check(`10 SIM: very long unbroken names wrap inside their boxes at ${width} wide`, f.every((x) => x.fits) && (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCompany(page, 905);
  await page.waitForSelector('#companyEditButton:not([disabled])');
  await page.click('#companyEditButton');
  await page.fill('#companyName', 'Sim split renamed');
  await page.click('#companyEditForm button[type="submit"]');
  await page.waitForSelector('#companyUpdatedNote');
  const after = await facts(page);
  check('11 SIM: after a save the page still shows creator and owner from the answer, and the creator is never sent', puts.length === 1 && JSON.stringify(Object.keys(puts[0]).filter((k) => k !== 'expected_updated_at')) === JSON.stringify(['company_id', 'display_name']) && fact(after, 'Created by') === 'Priya Creator' && fact(after, 'Owner') === 'Omar Owner', JSON.stringify(puts));
  consoleAll.push(...log.console); await ctx.close();

  check('12 nothing that changes a company was sent to the server', writes.length === 0, writes.join(', '));
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_MANAGER_PASSWORD && l.includes(E.TP_MANAGER_PASSWORD)));
  check('13 console never printed a password or token', leaks.length === 0, String(leaks.length));
  await Promise.race([browser.close(), sleep(15000)]);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
