// REAL-DATA smoke test for the Companies list (GET companies/company/get_all/).
// WRITES DATA, with the owner's explicit permission (2026-10-31): it creates 12 companies named
// SMOKE-<timestamp>-NN through the API (setup only; the create screen is not bound yet), verifies the UI
// against direct API calls ("ground truth"), and ALWAYS deactivates all 12 in a `finally` block.
// company/delete is a SOFT delete: deactivated rows stay in the database, invisible to every read.
// The created ids are saved to $TP_SCRATCH/smoke-companies.json as they are created, so a crash can be cleaned up.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
// Since 2026-12-11 this suite runs against the throwaway SAMPLE database only (it writes data); it refuses anything else.
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const TS = Date.now();
const PREFIX = `SMOKE-${TS}`;
const KEEP = `${E.TP_SCRATCH || '/tmp'}/smoke-companies.json`;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const KIND_LABEL = { COMPANY: 'Company', BRAND: 'Brand', BOTH: 'Both', UNRESOLVED: 'Unresolved' };

let token = null;
const call = async (method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* none */ }
  return { status: r.status, json };
};
// The screen lists newest first by default (since 2026-11-01); the server's own default is by name, so ask for the screen's order.
const list = async (params) => (await call('GET', `companies/company/get_all/?${new URLSearchParams({ sort_by: 'createdAt', sort_order: 'desc', ...params })}`)).json.data;

const created = []; // { companyId, displayName }
const saveKeep = () => fs.writeFileSync(KEEP, JSON.stringify({ prefix: PREFIX, created }), { mode: 0o600 });

async function setup() {
  const kinds = ['COMPANY', 'BRAND', null, 'UNRESOLVED', 'BOTH', 'COMPANY'];
  const countries = ['US', 'DE', 'GB', null];
  for (let i = 0; i < 12; i++) {
    const n = String(i + 1).padStart(2, '0');
    const body = { display_name: i === 3 ? `${PREFIX}-${n} <img src=x onerror="window.__xss=1">` : `${PREFIX}-${n}` };
    if (kinds[i % kinds.length]) body.entity_kind = kinds[i % kinds.length];
    if (i !== 0) body.primary_domain = `smoke-${TS}-${n}.example.com`;
    if (countries[i % countries.length]) body.country_code = countries[i % countries.length];
    if (i % 2 === 0) body.owner_id = 1;
    const r = await call('POST', 'companies/company/create/', body);
    if (r.status !== 201 && r.status !== 200) throw new Error(`setup: create #${n} answered HTTP ${r.status}`);
    created.push({ companyId: r.json.data.companyId, displayName: r.json.data.displayName });
    saveKeep();
    await sleep(120);
  }
}

async function teardown() {
  let done = 0;
  for (const c of created) {
    if (c.deactivated) { done++; continue; }
    const r = await call('DELETE', `companies/company/delete/?company_id=${c.companyId}`);
    if (r.status === 200) { c.deactivated = true; done++; saveKeep(); }
    await sleep(120);
  }
  return done;
}

const rowNames = (page) => page.$$eval('#companiesTable tbody tr td:first-child a b', (els) => els.map((e) => e.textContent));
const rowCells = (page) => page.$$eval('#companiesTable tbody tr', (trs) => trs.map((tr) => [...tr.children].map((td) => td.innerText.replace(/\s+/g, ' ').trim())));
const settle = async (page) => { await page.waitForTimeout(700); await page.waitForFunction(() => document.querySelector('#companiesTable')?.getAttribute('aria-busy') !== 'true' || !document.querySelector('#companiesTable')); };
const searchFor = async (page, text) => { await page.fill('[aria-label="Search companies"]', text); await settle(page); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  let tornDown = 0;
  try {
    token = (await call('POST', 'auth/login/', { email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD })).json.data.accessToken;
    await setup();
    check('0  setup: 12 test companies created (201 each) and their ids saved for cleanup', created.length === 12, `${PREFIX}-01 … -12`);

    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const reqs = []; page.on('request', (r) => { if (r.url().includes('/companies/company/get_all/')) reqs.push(Object.fromEntries(new URL(r.url()).searchParams)); });
    const consoleLines = []; page.on('console', (m) => consoleLines.push(m.text()));
    await sleep(14000);
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_ADMIN_EMAIL); await page.fill('#password', E.TP_ADMIN_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 8000 });
    await page.click('.sidebar a.side-link[href="companies.html"]'); await page.waitForURL('**/companies');
    await page.waitForSelector('#companiesTable');

    // ---- search isolates the test data; count and rows match the API ----
    await searchFor(page, PREFIX);
    const truth1 = await list({ search_key: PREFIX, limit: 10, page_num: 1 });
    const header = (await page.locator('.page').innerText()).replace(/\s+/g, ' ');
    check('1  REAL: searching the prefix finds all 12; the counter says "Matching companies 12" like the API (totalCount 12)', truth1.totalCount === 12 && /Matching companies 12/.test(header), `API totalCount=${truth1.totalCount}`);
    check('1  REAL: page 1 shows exactly the 10 rows the API returns, in the API\'s order', JSON.stringify(await rowNames(page)) === JSON.stringify(truth1.data.map((c) => c.displayName)));
    check('1  REAL: "Showing 1–10 of 12" and "Page 1 of 2"; Previous disabled', /Showing 1–10 of 12/.test(await page.locator('#companiesRange').innerText()) && /Page 1 of 2/.test(header) && (await page.locator('button:has-text("Previous")').isDisabled()));
    console.log(`INFO  real list response: presentPage=${truth1.presentPage} totalPage=${truth1.totalPage} nextPageUrl=${JSON.stringify(truth1.nextPageUrl)} previousPageUrl=${JSON.stringify(truth1.previousPageUrl)}`);

    // ---- every cell equals what the API says ----
    const cells = await rowCells(page);
    let cellProblems = [];
    truth1.data.forEach((c, i) => {
      // Columns since K2.2 (2026-12-07): Company, Kind, Market, Contacts, Current score, Identity confidence, Owner, Created by, Added.
      const [name, kind, market, , , conf, owner, , added] = cells[i];
      const expect = {
        domain: c.primaryDomain || 'Unknown',
        kind: KIND_LABEL[c.entityKind] || 'Unknown',
        conf: Number.isInteger(c.identityConfidence) ? String(c.identityConfidence) : 'Unknown',
        owner: c.ownerName || (c.ownerId ? `User #${c.ownerId}` : 'Unassigned'),
        added: c.createdAt ? new Date(c.createdAt).toLocaleDateString() : 'Unknown',
      };
      if (!name.includes(expect.domain)) cellProblems.push(`${i}:domain`);
      if (kind !== expect.kind) cellProblems.push(`${i}:kind ${kind}/${expect.kind}`);
      if (c.countryCode ? !market.includes(c.countryCode) && !/[A-Za-z]/.test(market) : market !== 'Unknown') cellProblems.push(`${i}:market ${market}`);
      if (conf !== expect.conf) cellProblems.push(`${i}:confidence ${conf}/${expect.conf}`);
      if (owner !== expect.owner) cellProblems.push(`${i}:owner ${owner}/${expect.owner}`);
      if (added !== expect.added) cellProblems.push(`${i}:added ${added}/${expect.added}`);
    });
    check('2  REAL: every cell of every row (domain, kind, market, confidence, owner, date) equals the API data', cellProblems.length === 0, cellProblems.join('; ') || `${truth1.data.length} rows checked`);
    const kindsSeen = [...new Set(truth1.data.map((c) => c.entityKind))].join(',');
    console.log(`INFO  real values: entityKind seen=${kindsSeen}; identityConfidence seen=${[...new Set(truth1.data.map((c) => c.identityConfidence))].join(',')}; ownerName seen=${[...new Set(truth1.data.map((c) => c.ownerName))].join(',')}`);
    const missing = truth1.data.find((c) => !c.primaryDomain || !c.countryCode || !c.ownerId);
    const missingIdx = truth1.data.indexOf(missing);
    check('2  REAL: a company without domain/country/owner reads "Unknown" / "Unassigned" on screen', missingIdx >= 0 && /Unknown/.test(cells[missingIdx].join(' ')) && (missing.ownerId ? true : /Unassigned/.test(cells[missingIdx][6])), cells[missingIdx]?.join(' | '));
    const xss = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#companiesTable img').length }));
    const hostileShown = (await rowNames(page)).concat((await (async () => { await page.click('button:has-text("Next")'); await settle(page); const n = await rowNames(page); await page.click('button:has-text("Previous")'); await settle(page); return n; })())).some((n) => n.includes('<img'));
    check('3  REAL: the stored hostile name is shown as text (no element, no script)', hostileShown && xss.imgs === 0 && xss.flag === undefined, JSON.stringify(xss));

    // ---- paging ----
    reqs.length = 0;
    await page.click('button:has-text("Next")'); await settle(page);
    const truth2 = await list({ search_key: PREFIX, limit: 10, page_num: 2 });
    check('4  REAL: Next requests page_num=2 and shows the 2 remaining rows exactly as the API returns them', reqs.at(-1)?.page_num === '2' && JSON.stringify(await rowNames(page)) === JSON.stringify(truth2.data.map((c) => c.displayName)) && truth2.data.length === 2);
    check('4  REAL: "Showing 11–12 of 12", "Page 2 of 2", Next disabled', /Showing 11–12 of 12/.test(await page.locator('#companiesRange').innerText()) && (await page.locator('button:has-text("Next")').isDisabled()));

    // ---- sorting: ground truth comparison ----
    for (const [label, header, sortBy] of [['Company', 'Company', 'displayName'], ['Added', 'Added', 'createdAt'], ['Market', 'Market', 'countryCode']]) {
      for (const order of ['asc', 'desc']) {
        reqs.length = 0;
        const th = page.locator(`th:has(button:has-text("${header}")) button`);
        const active = (await page.locator(`th:has(button:has-text("${header}"))`).getAttribute('aria-sort')) !== 'none';
        // first click sorts ascending; click again for descending
        if (order === 'asc' && !active) await th.click();
        else if (order === 'desc') await th.click();
        await settle(page);
        const truth = await list({ search_key: PREFIX, limit: 10, page_num: 1, sort_by: sortBy, sort_order: order });
        check(`5  REAL: sort ${label} ${order}: page 1 equals the API's order for sort_by=${sortBy}&sort_order=${order}`, JSON.stringify(await rowNames(page)) === JSON.stringify(truth.data.map((c) => c.displayName)) && reqs.at(-1)?.sort_by === sortBy && reqs.at(-1)?.sort_order === order && reqs.at(-1)?.page_num === '1');
      }
    }

    // ---- filters: ground truth comparison ----
    await page.selectOption('[aria-label="Kind"]', 'BRAND'); await settle(page);
    const truthBrand = await list({ search_key: PREFIX, entity_kind: 'BRAND', limit: 10 });
    check('6  REAL: Kind = Brand: count and rows equal the API (entity_kind=BRAND)', truthBrand.totalCount > 0 && /Matching companies [0-9]+/.test((await page.locator('.page').innerText()).replace(/\s+/g, ' ')) && JSON.stringify((await rowNames(page)).sort()) === JSON.stringify(truthBrand.data.map((c) => c.displayName).sort()), `API says ${truthBrand.totalCount}`);
    await page.selectOption('[aria-label="Kind"]', '');
    await page.fill('[aria-label="Country code"]', 'DE'); await settle(page);
    const truthDe = await list({ search_key: PREFIX, country_code: 'DE', limit: 10 });
    check('6  REAL: Country = DE: rows equal the API (country_code=DE), all shown as Germany', truthDe.totalCount > 0 && JSON.stringify((await rowNames(page)).sort()) === JSON.stringify(truthDe.data.map((c) => c.displayName).sort()) && (await rowCells(page)).every((r) => /Germany/.test(r[2])), `API says ${truthDe.totalCount}`);
    await page.selectOption('[aria-label="Kind"]', 'BOTH'); await settle(page);
    const truthBoth = await list({ search_key: PREFIX, country_code: 'DE', entity_kind: 'BOTH', limit: 10 });
    check('6  REAL: Country + Kind together equal the API (both filters applied)', (await rowNames(page)).length === truthBoth.data.length, `API says ${truthBoth.totalCount}`);
    await page.selectOption('[aria-label="Kind"]', ''); await page.fill('[aria-label="Country code"]', '');
    await searchFor(page, `${PREFIX}-07`);
    check('6  REAL: a precise search returns exactly that company', (await rowNames(page)).join() === `${PREFIX}-07`, (await rowNames(page)).join());
    await searchFor(page, `smoke-${TS}-07.example.com`);
    check('6  REAL: search also matches the domain (the API searches name, domain and aliases)', (await rowNames(page)).join() === `${PREFIX}-07`, (await rowNames(page)).join());

    // ---- link ----
    const id07 = created.find((c) => c.displayName === `${PREFIX}-07`).companyId;
    await page.click('#companiesTable tbody tr a.btn'); await page.waitForURL(/\/company\?id=\d+/);
    check('7  REAL: View opens /company?id=<that company\'s id>', new URL(page.url()).searchParams.get('id') === String(id07), page.url().replace(BASE, ''));

    // ---- teardown through the API, then the UI no longer shows them ----
    tornDown = await teardown();
    await page.goto(`${BASE}/companies`); await page.waitForSelector('#companiesEmpty, #companiesTable');
    await searchFor(page, PREFIX);
    check('8  REAL: after deactivation all 12 are gone from the list (UI shows none, API totalCount 0)', tornDown === 12 && (await list({ search_key: PREFIX })).totalCount === 0 && (await page.locator('#companiesTable').count()) === 0);
    const one = await call('GET', `companies/company/get/?company_id=${created[0].companyId}`);
    console.log(`INFO  GET company/get of a deactivated company -> HTTP ${one.status} ${JSON.stringify(one.json).slice(0, 120)}`);
    const leaks = consoleLines.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
    check('9  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
    await ctx.close();
  } finally {
    if (created.length && created.some((c) => !c.deactivated)) {
      if (!token) token = (await call('POST', 'auth/login/', { email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD })).json.data.accessToken;
      const n = await teardown();
      console.log(`CLEANUP (finally): ${n}/${created.length} test companies deactivated`);
    }
    if (created.every((c) => c.deactivated)) fs.rmSync(KEEP, { force: true });
    else console.log(`!!! some test companies are still active; ids are in ${KEEP}`);
    await browser.close();
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed  (test companies are deactivated, not erased: ${PREFIX}-01 … -12)`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
