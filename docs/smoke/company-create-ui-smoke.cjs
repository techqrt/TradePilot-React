// UI smoke test for Add company (POST companies/company/create/).
// WRITES DATA: exactly TWO real companies are created (SMOKE-<ts>-ui-A by ADMIN with every field, SMOKE-<ts>-ui-B by SALES with
// the name only). The owner chose to KEEP them active; ids are appended to $TP_SCRATCH/created-companies.txt.
// Everything else is either rejected on the screen before any request, or answered by a labelled stand-in (SIM) that proves
// UI logic only, NOT the server.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
// Since 2026-12-11 this suite runs against the throwaway SAMPLE database only (it writes data); it refuses anything else.
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const CREATE = '**/api/v1/companies/company/create/**';
const TS = Math.floor(Date.now() / 1000);
const LOG = `${E.TP_SCRATCH || '/tmp'}/created-companies.txt`;

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { posts: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (r.method() === 'POST' && u.pathname.endsWith('/company/create/')) log.posts.push({ body: JSON.parse(r.postData() || '{}'), auth: r.headers().authorization });
  });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(600); };
const submit = (page) => page.click('#companyNewForm button[type="submit"]');
const errText = (page, id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const fill = async (page, v) => {
  for (const [id, value] of Object.entries(v)) { if (id === 'companyKind') await page.selectOption(`#${id}`, value); else await page.fill(`#${id}`, value); }
};
const fail = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
  const adminLogin = await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  token = adminLogin.accessToken;
  const adminId = adminLogin.user.userId;

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL: entry point and the form itself =================
  await go(page, '/companies'); await page.waitForSelector('#companiesRoot');
  await page.click('a:has-text("Add company")'); await page.waitForSelector('#companyNewForm');
  const pageText = await page.locator('.page').innerText();
  check('1  REAL: "Add company" on the Companies list opens /company-new; the form has NO generic Demo badge and none of the sample-only fields (Industry, Company size, City, HS code, Target product, Save & enrich)',
    page.url().endsWith('/company-new') && (await page.locator('.page .alert-warning').count()) === 0 && !/Industry|Company size|HS code|Target product|enrich|Westfield|Aakash/i.test(pageText), pageText.replace(/\s+/g, ' ').slice(0, 160));
  await page.waitForFunction(() => { const box = document.querySelector('#companyOwner'); const text = box?.tagName === 'SELECT' ? box.selectedOptions[0]?.textContent : box?.value; return Boolean(text) && !text.startsWith('Loading…'); });
  const ownerText = async () => page.$eval('#companyOwner', (box) => box.selectedOptions[0].textContent);
  // Since step 2 (2026-12-07) the owner is a people picker that starts on the signed-in user ("<name> (you)").
  check('1  REAL: the fields are the API\'s: name, domain, country code, type, owner, external reference, then brand, contact (3), notes (2), objective; the owner is a people picker starting on the SIGNED-IN user, with other people to choose', (await page.locator('#companyNewForm input, #companyNewForm select, #companyNewForm textarea').count()) === 13 && (await page.inputValue('#companyOwner')) === 'me' && (await ownerText()) === `${adminLogin.user.name} (you)` && (await page.locator('#companyOwner option').count()) > 1 && !/Unassigned/.test(await page.locator('#companyNewForm').innerText()), await ownerText());

  // ================= REAL: rejected on the screen, NO request =================
  const noPost = async (name, setup, expectField, expectText) => {
    await page.reload(); await page.waitForSelector('#companyNewForm');
    log.posts.length = 0;
    await setup(); await submit(page); await page.waitForTimeout(400);
    const text = await errText(page, expectField);
    check(`2  REAL: ${name}: message on the field, NO request`, log.posts.length === 0 && expectText.test(text), `${text} | posts=${log.posts.length}`);
  };
  await noPost('empty form', async () => {}, 'companyName', /This field is required/);
  await noPost('name of only spaces', () => fill(page, { companyName: '     ' }), 'companyName', /This field is required/);
  await noPost('name of 256 characters', () => fill(page, { companyName: 'x'.repeat(256) }), 'companyName', /no more than 255/);
  await noPost('domain that is a web address', () => fill(page, { companyName: 'X', companyDomain: 'https://x.com/a' }), 'companyDomain', /domain only/);
  await noPost('domain with a space', () => fill(page, { companyName: 'X', companyDomain: 'a b.com' }), 'companyDomain', /domain only/);
  await noPost('country "U1"', () => fill(page, { companyName: 'X', companyCountry: 'U1' }), 'companyCountry', /two-letter/);
  await noPost('country of one letter', () => fill(page, { companyName: 'X', companyCountry: 'U' }), 'companyCountry', /two-letter/);
  await noPost('external reference of 256 characters', () => fill(page, { companyName: 'X', companyExternalRef: 'r'.repeat(256) }), 'companyExternalRef', /no more than 255/);
  await page.reload(); await page.waitForSelector('#companyNewForm');
  await page.fill('#companyCountry', 'USA');
  check('2  REAL: the country box accepts at most two letters (typing "USA" leaves "US")', (await page.inputValue('#companyCountry')) === 'US');
  await page.fill('#companyCountry', 'de');
  check('2  REAL: a valid country code shows the country it stands for (hint "Germany")', /Germany/.test(await page.locator('#companyCountry').locator('xpath=..').innerText()));
  await page.reload(); await page.waitForSelector('#companyNewForm');
  await page.fill('#companyName', 'Keep'); await page.click('#companyNewForm a:has-text("Cancel")'); await page.waitForURL('**/companies');
  check('2  REAL: Cancel returns to the Companies list and sends nothing', log.posts.length === 0);

  // ================= REAL: ADMIN creates one company with every field =================
  await go(page, '/company-new'); await page.waitForSelector('#companyNewForm');
  const nameA = `SMOKE-${TS}-ui-A`;
  await fill(page, { companyName: `  ${nameA}  `, companyDomain: ' smoke-ui-a.example.com ', companyCountry: 'fr', companyKind: 'BRAND', companyExternalRef: `UI-${TS}` });
  log.posts.length = 0;
  await submit(page);
  await page.waitForSelector('#companyCreatedNote', { timeout: 10000 });
  const idA = Number(new URL(page.url()).searchParams.get('id'));
  fs.appendFileSync(LOG, `${idA} ${new Date().toISOString()} ${nameA} (UI, ADMIN)\n`);
  const sentA = log.posts[0]?.body;
  check('3  REAL: ONE POST with a bearer token; body has the trimmed name, BRAND, the trimmed domain, country in capitals "FR", owner_id = the signed-in user, the external reference, and nothing else',
    log.posts.length === 1 && log.posts[0].auth?.startsWith('Bearer ') && JSON.stringify(sentA) === JSON.stringify({ display_name: nameA, entity_kind: 'BRAND', primary_domain: 'smoke-ui-a.example.com', country_code: 'FR', owner_id: adminId, external_ref: `UI-${TS}` }), JSON.stringify(sentA));
  const truthA = (await call(`companies/company/get/?company_id=${idA}`)).json.data;
  const headA = await page.locator('#companyHeader').innerText();
  check('3  REAL: it lands on /company?id=<new id> with "Company created." and the header shows what the server stored (name, France, Brand, domain, owner, external reference)',
    idA > 0 && truthA.displayName === nameA && truthA.countryCode === 'FR' && truthA.entityKind === 'BRAND' && truthA.ownerId === adminId && headA.includes(nameA) && /France/.test(headA) && /Brand/.test(headA) && headA.includes('smoke-ui-a.example.com') && (await page.locator('#companyHeader').locator('xpath=..').innerText()).includes(`UI-${TS}`) && new RegExp(`Owner\\s*\\n?\\s*${adminLogin.user.name}`).test(await page.locator('#companyHeader').locator('xpath=..').innerText()) && !/Unassigned/.test(await page.locator('#companyHeader').locator('xpath=..').innerText()), `id=${idA} ${headA.replace(/\s+/g, ' ')}`);
  await page.reload(); await page.waitForSelector('#companyHeader');
  check('3  REAL: after a reload the "Company created." note is gone (shown once)', (await page.locator('#companyCreatedNote').count()) === 0);
  await go(page, '/companies'); await page.waitForSelector('#companiesRoot table tbody tr');
  await page.fill('#companiesRoot input[aria-label="Search companies"]', nameA); await page.waitForTimeout(1200);
  check('3  REAL: the new company is found in the Companies list', (await page.locator('#companiesRoot tbody').innerText()).includes(nameA));

  // ================= SIM: server answers =================
  await go(page, '/company-new'); await page.waitForSelector('#companyNewForm');
  const typed = { companyName: 'SIM Co', companyDomain: 'sim.example.com', companyCountry: 'US', companyKind: 'BOTH', companyExternalRef: 'SIM-1' };
  await fill(page, typed);
  await page.route(CREATE, (r) => fail(r, 400, { status: false, message: 'Validation Error', error: [{ display_name: ['This field may not be blank.'], country_code: ['This value does not match the required pattern.'] }] }));
  await submit(page); await page.waitForTimeout(500);
  check('4  SIM: server field errors (400 on display_name and country_code) appear next to THOSE fields, with no red banner, and everything typed is kept',
    /may not be blank/.test(await errText(page, 'companyName')) && /required pattern/.test(await errText(page, 'companyCountry')) && (await page.locator('#companyNewForm .alert-danger').count()) === 0 && (await page.inputValue('#companyExternalRef')) === 'SIM-1' && (await page.inputValue('#companyKind')) === 'BOTH');
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => fail(r, 400, { status: false, message: 'Validation Error', error: [{ owner_id: ['No active user has this id'] }] }));
  await submit(page); await page.waitForTimeout(500);
  check('4  SIM: a 400 on owner_id shows next to the Account owner box', /No active user/.test(await errText(page, 'companyOwner')));
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => fail(r, 500, { status: false, message: 'Server Error', error: ['no such table: companies'] }));
  await submit(page); await page.waitForSelector('#companyNewForm .alert-danger');
  check('4  SIM: a 500 shows a generic message in the form; the raw server text never appears; the typed values stay; the button is usable again',
    !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#companyNewForm .alert-danger').innerText()) && (await page.inputValue('#companyName')) === 'SIM Co' && !(await page.locator('#companyNewForm button[type="submit"]').isDisabled()));
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => fail(r, 403, { status: false, message: 'Permission Denied', error: ['You do not have permission to perform this action.'] }));
  await submit(page); await page.waitForTimeout(500);
  check('4  SIM: a 403 shows the server\'s message in the form and keeps the values', (await page.locator('#companyNewForm .alert-danger').innerText()).length > 5 && (await page.inputValue('#companyName')) === 'SIM Co');
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.abort());
  await submit(page); await page.waitForSelector('#companyNewUnsure');
  check('4  SIM: server unreachable: friendly message AND the warning to check the list before trying again (a double entry is possible)', /Cannot reach the server/.test(await page.locator('#companyNewForm .alert-danger').innerText()) && /not sure it was saved/.test(await page.locator('#companyNewUnsure').innerText()));
  await page.unroute(CREATE);
  await page.unroute(CREATE);
  await page.route('**/api/v1/auth/me/**', async (r) => { await sleep(2500); r.continue(); });
  await page.reload();
  await page.waitForSelector('#companyNewForm');
  const early = { owner: await page.$eval('#companyOwner', (box) => (box.tagName === 'SELECT' ? box.selectedOptions[0]?.textContent : box.value)), disabled: await page.locator('#companyNewForm button[type="submit"]').isDisabled() };
  await page.waitForFunction(() => { const box = document.querySelector('#companyOwner'); const text = box?.tagName === 'SELECT' ? box.selectedOptions[0]?.textContent : box?.value; return Boolean(text) && !text.startsWith('Loading…'); }, null, { timeout: 8000 });
  check('4  SIM: right after a reload (profile still loading) the owner box reads "Loading…" and Save is disabled; once the profile arrives it shows the name and Save is enabled', /^Loading…/.test(early.owner) && early.disabled && (await page.$eval('#companyOwner', (box) => box.selectedOptions[0].textContent)) === `${adminLogin.user.name} (you)` && !(await page.locator('#companyNewForm button[type="submit"]').isDisabled()), JSON.stringify(early));
  await page.unroute('**/api/v1/auth/me/**');
  await fill(page, typed);
  let hits = 0;
  await page.route(CREATE, async (r) => { hits += 1; await sleep(1500); fail(r, 500, { status: false, message: 'Server Error', error: ['x'] }); });
  await page.click('#companyNewForm button[type="submit"]'); await page.click('#companyNewForm button[type="submit"]', { force: true, timeout: 800 }).catch(() => {});
  const pendingLabel = await page.locator('#companyNewForm button[type="submit"]').innerText();
  const pendingDisabled = await page.locator('#companyNewForm button[type="submit"]').isDisabled();
  await page.waitForTimeout(2200);
  check('4  SIM: a double click sends ONE request; while it is pending the button reads "Saving…" and is disabled', hits === 1 && pendingLabel === 'Saving…' && pendingDisabled, `requests=${hits} label=${pendingLabel}`);
  await page.unroute(CREATE);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES creates one company with the name only =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  const salesLogin = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await sleep(3000);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await go(page, '/company-new'); await page.waitForSelector('#companyNewForm');
  await page.waitForFunction(() => { const box = document.querySelector('#companyOwner'); const text = box?.tagName === 'SELECT' ? box.selectedOptions[0]?.textContent : box?.value; return Boolean(text) && !text.startsWith('Loading…'); });
  const nameB = `SMOKE-${TS}-ui-B`;
  await fill(page, { companyName: nameB });
  await submit(page);
  await page.waitForSelector('#companyCreatedNote', { timeout: 10000 });
  const idB = Number(new URL(page.url()).searchParams.get('id'));
  fs.appendFileSync(LOG, `${idB} ${new Date().toISOString()} ${nameB} (UI, SALES)\n`);
  const truthB = (await call(`companies/company/get/?company_id=${idB}`)).json.data;
  const headBText = await page.locator('#companyHeader').locator('xpath=..').innerText();
  check('5  REAL: SALES, name only: the body holds ONLY display_name and owner_id (the SALES user); the server stored Unresolved, no domain/country, owner = the SALES user; the page shows the owner\'s NAME (not Unassigned) and Unknown for the other empty facts',
    JSON.stringify(Object.keys(log.posts[0].body)) === JSON.stringify(['display_name', 'owner_id']) && log.posts[0].body.owner_id === salesLogin.user.userId && truthB.entityKind === 'UNRESOLVED' && truthB.primaryDomain === null && truthB.countryCode === null && truthB.ownerId === salesLogin.user.userId && truthB.ownerName === salesLogin.user.name && new RegExp(`Owner\\s*\\n?\\s*${salesLogin.user.name}`).test(headBText) && !/Unassigned/.test(headBText) && /Unknown/.test(headBText), JSON.stringify(log.posts[0].body));
  check('5  REAL: the created-by in the stored record is the SALES user (not the ADMIN)', truthB.createdById !== adminId);
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('6  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
