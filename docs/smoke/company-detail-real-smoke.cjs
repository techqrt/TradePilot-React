// REAL-DATA smoke test for the company detail header (GET companies/company/get/).
// WRITES DATA, with the owner's explicit permission (2026-10-31): it creates ONE company named
// SMOKE-<timestamp>-detail through the API (setup only), checks the backend and the UI against it, and
// ALWAYS deactivates it in a `finally` block (company/delete is a SOFT delete: the row stays stored but
// disappears from every read). The id is saved to $TP_SCRATCH/smoke-company-detail.json while it exists.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const TS = Date.now();
const NAME = `SMOKE-${TS}-detail`;
const KEEP = `${E.TP_SCRATCH || '/tmp'}/smoke-company-detail.json`;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

const call = async (method, path, body, token) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* none */ }
  return { status: r.status, json };
};
const apiLogin = async (email, password) => (await call('POST', 'auth/login/', { email, password })).json.data.accessToken;
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const expectedFacts = (c) => ({
  confidence: Number.isInteger(c.identityConfidence) ? String(c.identityConfidence) : 'Unknown',
  resolved: c.identityResolvedAt ? new Date(c.identityResolvedAt).toLocaleDateString() : 'Unknown',
  owner: c.ownerName || (c.ownerId ? `User #${c.ownerId}` : 'Unassigned'),
  ref: c.externalRef || 'Unknown',
  added: c.createdAt ? new Date(c.createdAt).toLocaleDateString() : 'Unknown',
  updated: c.updatedAt ? new Date(c.updatedAt).toLocaleDateString() : 'Unknown',
});
const factsOnScreen = (page) => page.$$eval('#companyHeader ~ .row .card', (cards) => Object.fromEntries(cards.map((c) => [c.querySelector('small').textContent, c.querySelector('.fw-semibold').textContent])));

let companyId = null; let deactivated = false; let adminToken = null;

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  try {
    adminToken = await apiLogin(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    const created = await call('POST', 'companies/company/create/', { display_name: NAME, entity_kind: 'BOTH', primary_domain: `smoke-${TS}.example.jp`, country_code: 'JP', owner_id: 1, external_ref: `EXT-${TS}` }, adminToken);
    if (created.status !== 201 && created.status !== 200) throw new Error(`setup: create answered HTTP ${created.status}`);
    companyId = created.json.data.companyId;
    fs.writeFileSync(KEEP, JSON.stringify({ companyId, NAME }), { mode: 0o600 });
    check('0  setup: one test company created (201); id saved for cleanup', Boolean(companyId), `${NAME} (id ${companyId})`);

    // ---- backend alone ----
    const adminGet = await call('GET', `companies/company/get/?company_id=${companyId}`, null, adminToken);
    const c = adminGet.json.data;
    check('1  BACKEND: ADMIN gets 200 with the company the create call returned (same id, name, kind BOTH, JP, domain, owner 1, external ref)', adminGet.status === 200 && c.companyId === companyId && c.displayName === NAME && c.entityKind === 'BOTH' && c.countryCode === 'JP' && c.ownerId === 1 && c.externalRef === `EXT-${TS}` && c.primaryDomain === `smoke-${TS}.example.jp`, JSON.stringify(c).slice(0, 220));
    console.log(`INFO  real fields: identityConfidence=${c.identityConfidence} identityResolvedAt=${c.identityResolvedAt} ownerName=${c.ownerName} mergedIntoId=${c.mergedIntoId} createdById=${c.createdById}`);
    const keys = Object.keys(c).sort().join();
    check('1  BACKEND: the field set is exactly the 14 documented Company fields', keys === ['companyId', 'createdAt', 'createdById', 'displayName', 'entityKind', 'externalRef', 'identityConfidence', 'identityResolvedAt', 'mergedIntoId', 'ownerId', 'ownerName', 'primaryDomain', 'countryCode', 'updatedAt'].sort().join(), keys);
    await sleep(3000);
    const mgr = await call('GET', `companies/company/get/?company_id=${companyId}`, null, await apiLogin(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD));
    await sleep(3000);
    const sales = await call('GET', `companies/company/get/?company_id=${companyId}`, null, await apiLogin(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD));
    check('1  BACKEND: MANAGER and SALES also get the same 200 and the same company', mgr.status === 200 && sales.status === 200 && mgr.json.data.companyId === companyId && sales.json.data.displayName === NAME);
    const sel = await call('GET', `companies/company/get/?company_id=${companyId}&values=companyId,displayName`, null, adminToken);
    check('1  BACKEND: values=companyId,displayName returns only those two fields', sel.status === 200 && Object.keys(sel.json.data).sort().join() === 'companyId,displayName');
    const badValues = await call('GET', `companies/company/get/?company_id=${companyId}&values=nonsense`, null, adminToken);
    check('1  BACKEND: values=nonsense is a 400 "Unsupported column name"', badValues.status === 400 && /Unsupported column name/.test(JSON.stringify(badValues.json)));

    // ---- UI: from the list to the detail ----
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const reqs = []; page.on('request', (r) => { if (r.url().includes('/companies/company/get/')) { const u = new URL(r.url()); reqs.push({ params: Object.fromEntries(u.searchParams), auth: r.headers().authorization }); } });
    const consoleLines = []; page.on('console', (m) => consoleLines.push(m.text()));
    await sleep(12000);
    await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await page.click('.sidebar a.side-link[href="companies.html"]'); await page.waitForURL('**/companies');
    await page.waitForSelector('#companiesTable, #companiesEmpty');
    await page.fill('[aria-label="Search companies"]', NAME); await page.waitForSelector(`#companiesTable a:has-text("${NAME}")`);
    await page.click(`#companiesTable tbody tr a.btn`);
    await page.waitForURL(`**/company?id=${companyId}`);
    await page.waitForSelector('#companyHeader');
    check('2  UI: clicking View in the list opens /company?id=<id> and sends ONE GET …/company/get/?company_id=<id> with bearer', reqs.length === 1 && reqs[0].params.company_id === String(companyId) && reqs[0].auth?.startsWith('Bearer '), JSON.stringify(reqs.map((r) => r.params)));
    const text = (await page.locator('.page').innerText()).replace(/\s+/g, ' ');
    check('2  UI: heading is the company name and the subtitle is "🇯🇵 Japan · Both · <domain>"', (await page.locator('h1').innerText()) === NAME && text.includes(`Japan · Both · smoke-${TS}.example.jp`), text.slice(0, 120));
    const f = await factsOnScreen(page); const x = expectedFacts(c);
    check('2  UI: the six facts equal the API (confidence, resolved, owner, external ref, added, updated)', f['Identity confidence'] === x.confidence && f['Identity resolved'] === x.resolved && f.Owner === x.owner && f['External reference'] === x.ref && f.Added === x.added && f['Last updated'] === x.updated, JSON.stringify(f));
    check('2  UI: the avatar shows the initials of the name', (await page.locator('#companyHeader .avatar').innerText()) === NAME.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
    check('2  UI: the sample sections appear below ONE scoped "Demo data below" notice', (await page.locator('#companyDemoSections').isVisible()) && (await page.locator('.alert-warning:has-text("Demo data")').count()) === 1);
    await page.reload();
    await page.waitForSelector('#companyHeader');
    check('2  UI: a reload (session restored) shows the same company', (await page.locator('h1').innerText()) === NAME);
    await ctx.close();

    // ---- SALES in the UI ----
    await sleep(14000);
    const ctx2 = await browser.newContext(); const page2 = await ctx2.newPage();
    await uiLogin(page2, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await page2.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, `/company?id=${companyId}`);
    await page2.waitForSelector('#companyHeader', { timeout: 8000 });
    check('3  UI: SALES opens the same company and sees the same header', (await page2.locator('h1').innerText()) === NAME);
    await ctx2.close();

    // ---- deactivate, then it is gone everywhere ----
    const del = await call('DELETE', `companies/company/delete/?company_id=${companyId}`, null, adminToken);
    deactivated = del.status === 200;
    const after = await call('GET', `companies/company/get/?company_id=${companyId}`, null, adminToken);
    check('4  BACKEND: after deactivation the same GET answers 404 "Company not found"', deactivated && after.status === 404, `DELETE HTTP ${del.status}, GET HTTP ${after.status}`);
    await sleep(8000);
    const ctx3 = await browser.newContext(); const page3 = await ctx3.newPage();
    await uiLogin(page3, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await page3.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, `/company?id=${companyId}`);
    await page3.waitForSelector('#companyNotice', { timeout: 8000 });
    check('4  UI: the old link now shows "This company was not found" and hides the sample sections', /was not found/.test(await page3.locator('.page').innerText()) && (await page3.locator('#companyDemoSections').isHidden()));
    await ctx3.close();

    const leaks = consoleLines.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
    check('5  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  } finally {
    if (companyId && !deactivated) {
      if (!adminToken) adminToken = await apiLogin(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
      const del = await call('DELETE', `companies/company/delete/?company_id=${companyId}`, null, adminToken);
      deactivated = del.status === 200;
      console.log(`CLEANUP (finally): test company ${companyId} deactivate -> HTTP ${del.status}`);
    }
    if (!companyId || deactivated) fs.rmSync(KEEP, { force: true });
    else console.log(`!!! the test company is still ACTIVE; its id is in ${KEEP}`);
    await browser.close();
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed  (the test company is deactivated, not erased: ${NAME})`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
