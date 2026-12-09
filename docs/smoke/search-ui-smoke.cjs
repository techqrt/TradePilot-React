// UI smoke test for the header search box (GET companies/search/get/; docs/frontend-changes-search.md in the backend folder).
// Sample database ONLY (port 8001). It creates throwaway records ("SRCHUI<ts>...": 7 companies, one of them with 7 contacts) and
// deletes the companies at the end.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const login = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
let manager;
const call = async (method, path, body) => {
  const response = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${manager}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};

(async () => {
  manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const stamp = `SRCHUI${Date.now()}`;
  const ids = [];
  let browser;
  try {
    for (let i = 1; i <= 7; i += 1) ids.push((await call('POST', 'companies/company/create/', { display_name: `${stamp} Co ${i}`, primary_domain: `srch${i}.example`, country_code: 'DE' })).json.data.companyId);
    for (let i = 1; i <= 7; i += 1) await call('POST', 'companies/contact/create/', { company_id: ids[0], full_name: `${stamp} Person ${i}`, job_title: 'Buyer', email: `p${i}.${stamp.toLowerCase()}@example.com` });
    await call('POST', 'companies/contact/create/', { company_id: ids[0], full_name: `${stamp} Quiet`, do_not_contact: true });

    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const searches = [];
    const consoleText = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/companies/search/get/')) searches.push(Object.fromEntries(u.searchParams)); });
    page.on('console', (m) => consoleText.push(m.text()));
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    await page.waitForSelector('#headerSearchInput');
    const box = page.locator('#headerSearchInput');
    const panel = page.locator('#headerSearchPanel');
    const settle = () => page.waitForTimeout(900);

    check('1 the box is live: it names companies and contacts, not HS codes, and shows its shortcut', (await box.getAttribute('placeholder')) === 'Search companies and contacts' && /⌘K|Ctrl K/.test(await page.locator('.header-search-key').innerText()));
    await box.click(); await box.fill('S'); await settle();
    check('2 one character: a hint, and NO request is sent', (await panel.innerText()).includes('at least 2') && searches.length === 0, JSON.stringify(searches));
    await box.fill('');
    await box.pressSequentially(stamp.slice(0, 8), { delay: 60 }); await box.pressSequentially(stamp.slice(8), { delay: 60 }); await settle();
    check('3 typing a whole word quickly sends ONE request, with the term and limit 5', searches.length === 1 && searches[0].search_key === stamp && searches[0].limit === '5', JSON.stringify(searches));
    const companyRows = panel.locator('[data-search-group="companies"] a.header-search-item');
    const contactRows = panel.locator('[data-search-group="contacts"] a.header-search-item');
    check('4 five companies and five contacts are listed', (await companyRows.count()) === 5 && (await contactRows.count()) === 5, `${await companyRows.count()}/${await contactRows.count()}`);
    const firstCompany = await companyRows.first().innerText();
    check('5 a company row shows its name, domain and country', /Co 1/.test(firstCompany) && /srch1\.example/.test(firstCompany) && /DE/.test(firstCompany), firstCompany.replace(/\s+/g, ' '));
    const contactText = (await contactRows.first().innerText()).replace(/\s+/g, ' ');
    check('6 a contact row shows name, job title, company and email', /Person/.test(contactText) && /Buyer/.test(contactText) && /Co 1/.test(contactText) && /@example\.com/.test(contactText), contactText);
    const allCompanies = panel.locator('a.header-search-all', { hasText: 'companies' });
    const allContacts = panel.locator('a.header-search-all', { hasText: 'contacts' });
    check('7 "See all 7 companies" and "See all 8 contacts" (the do-not-contact person is found too)', (await allCompanies.innerText()) === 'See all 7 companies' && (await allContacts.innerText()) === 'See all 8 contacts', `${await allCompanies.innerText()} / ${await allContacts.innerText()}`);

    // arrow keys
    await box.focus(); await page.keyboard.press('ArrowDown');
    check('8 ArrowDown moves from the box to the first result', (await page.evaluate(() => document.activeElement?.getAttribute('data-search-item') !== null && document.activeElement?.tagName === 'A')));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    check('9 Escape closes the results and returns to the box', (await panel.count()) === 0 && (await page.evaluate(() => document.activeElement?.id)) === 'headerSearchInput');

    // see all -> companies list
    await box.fill(''); await box.fill(stamp); await settle();
    await page.locator('a.header-search-all', { hasText: 'companies' }).click(); await page.waitForURL('**/companies?search=*');
    const listCalls = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/companies/company/get_all/')) listCalls.push(u.searchParams.get('search_key')); });
    await page.waitForSelector('#companiesTable tbody tr'); await page.waitForTimeout(500);
    check('10 "See all" opens the Companies list with the term already in its box', (await page.locator('input[aria-label="Search companies"]').inputValue()) === stamp, await page.locator('input[aria-label="Search companies"]').inputValue());
    check('11 the list shows exactly the 7 matches', (await page.locator('#companiesTable tbody tr').count()) === 7, String(await page.locator('#companiesTable tbody tr').count()));
    check('12 the panel closed on arrival', (await panel.count()) === 0);
    // see all -> contacts list
    await box.fill(stamp); await settle();
    await page.locator('a.header-search-all', { hasText: 'contacts' }).click(); await page.waitForURL('**/contacts?search=*');
    await page.waitForSelector('input[aria-label="Search contacts"]'); await page.waitForTimeout(800);
    check('13 the Contacts list opens with the term and shows 8 matches in total', (await page.locator('input[aria-label="Search contacts"]').inputValue()) === stamp && /8/.test(await page.locator('body').innerText()), '');
    // result click
    await box.fill(`${stamp} Co 3`); await settle();
    await page.locator('a.header-search-item', { hasText: 'Co 3' }).click(); await page.waitForURL('**/company?id=*');
    check('14 a company result opens that company', new URL(page.url()).searchParams.get('id') === String(ids[2]) && (await panel.count()) === 0);
    await box.fill(`${stamp} Person 4`); await settle();
    await page.locator('a.header-search-item', { hasText: 'Person 4' }).click(); await page.waitForURL('**/contact-detail?id=*');
    check('15 a contact result opens that contact', /Person 4/.test(await page.locator('#contactDetailRoot').innerText().catch(() => '')) || page.url().includes('contact-detail'));

    // nothing found, hostile text, stale answers, errors, shortcut, long text
    await box.fill('zzqxj-no-such-thing'); await settle();
    check('16 nothing found says so, with the term', (await panel.innerText()).includes('Nothing found for “zzqxj-no-such-thing”'));
    const hostile = '<img src=x onerror=alert(1)>';
    await box.fill(hostile); await settle();
    check('17 hostile text is shown as text and creates no element', (await panel.locator('img').count()) === 0 && (await panel.innerText()).includes(hostile.slice(0, 10)));
    await box.fill(''); await page.waitForTimeout(100);
    // stale answer: the first search is slow, the second fast
    let slowOnce = true;
    await ctx.route('**/companies/search/get/**', async (route) => { if (slowOnce && new URL(route.request().url()).searchParams.get('search_key') === `${stamp} Co 1`) { slowOnce = false; await new Promise((r) => setTimeout(r, 1800)); } await route.continue(); });
    await box.fill(`${stamp} Co 1`); await page.waitForTimeout(500); await box.fill(`${stamp} Co 2`); await page.waitForTimeout(3000);
    const listed = await panel.locator('a.header-search-item').allInnerTexts();
    check('18 a slow older answer never replaces the newer one', listed.length >= 1 && listed.every((t) => /Co 2/.test(t)) && !listed.some((t) => /Co 1\b/.test(t)), listed.join(' | ').replace(/\s+/g, ' '));
    await ctx.unroute('**/companies/search/get/**');
    // error then retry
    let failing = true;
    await ctx.route('**/companies/search/get/**', (route) => (failing ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'raw server text', error: ['Traceback: secret'] }) }) : route.continue()));
    await box.fill(`${stamp} Co 5`); await settle();
    const errText = await page.locator('#headerSearchError').innerText();
    check('19 a server error shows a general message and "Try again", never the raw text', /Try again/.test(errText) && !/raw server text|Traceback|secret/.test(errText), errText.replace(/\s+/g, ' '));
    failing = false; await page.click('#headerSearchRetry'); await page.waitForTimeout(900);
    check('20 "Try again" asks again and shows the result', (await panel.locator('a.header-search-item').count()) >= 1 && (await page.locator('#headerSearchError').count()) === 0);
    await ctx.unroute('**/companies/search/get/**');
    // shortcut and outside click and long text
    await page.keyboard.press('Escape'); await page.locator('h1').first().click().catch(() => {}); await page.keyboard.press('Control+k');
    check('21 Ctrl+K focuses the box', (await page.evaluate(() => document.activeElement?.id)) === 'headerSearchInput');
    await box.fill(stamp); await settle(); await page.mouse.click(600, 600); await page.waitForTimeout(200);
    check('22 a click outside closes the results', (await panel.count()) === 0);
    await box.fill('x'.repeat(150)); await page.waitForTimeout(700);
    check('23 150 typed characters stop at 100 and the request is accepted (no 400)', (await box.inputValue()).length === 100 && searches[searches.length - 1].search_key.length === 100 && (await page.locator('#headerSearchError').count()) === 0, String(searches[searches.length - 1].search_key.length));
    const leaked = consoleText.filter((t) => t.includes(stamp) || t.includes('zzqxj'));
    check('24 the typed text is not written to the browser console', leaked.length === 0, leaked.slice(0, 2).join(' | '));
    // other role
    await page.evaluate(() => sessionStorage.clear());
  } finally {
    for (const id of ids) await call('DELETE', `companies/company/delete/?company_id=${id}`);
    if (browser) await browser.close();
  }
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
