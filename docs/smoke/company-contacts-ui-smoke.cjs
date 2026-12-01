// UI smoke test for the "Contacts" card on the company page (GET companies/contact/get_all/?company_id=<n>). READ-ONLY.
//  REAL = against the actual backend, using the owner-kept test company "SMOKE-<ts>-contacts" and its 12 contacts
//         (found by name through the API; if it does not exist the REAL part is skipped).
//  SIM  = a stand-in for the contact list only (the company itself is still the real one), to exercise empty, error,
//         loading, hostile data and company switching. SIM proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/companies/contact/get_all/**';
const BUYING_ROLE = { ECONOMIC_BUYER: 'Economic buyer', PROCUREMENT_BUYER: 'Procurement buyer', CATEGORY_BUYER: 'Category buyer', TECHNICAL_INFLUENCER: 'Technical influencer', FINAL_APPROVER: 'Final approver', EXECUTIVE: 'Executive', OTHER: 'Other' };

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { contact: [], company: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/contact/get_all/')) log.contact.push({ params: Object.fromEntries(u.searchParams), auth: r.headers().authorization });
    if (u.pathname.endsWith('/company/get/')) log.company.push(Object.fromEntries(u.searchParams));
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
const names = (page) => page.$$eval('#companyContacts [data-contact-id] b', (els) => els.map((e) => e.textContent));
const settle = async (page) => { await page.waitForTimeout(700); await page.waitForFunction(() => document.querySelector('#companyContacts [aria-busy="true"]') === null); };
const items = (page) => page.$$eval('#companyContacts [data-contact-id]', (els) => els.map((el) => ({
  id: Number(el.dataset.contactId), name: el.querySelector('b').textContent, sub: el.querySelector('small').textContent,
  mailto: el.querySelector('a[href^="mailto:"]')?.getAttribute('href') || null,
  linkedin: (() => { const a = el.querySelector('a[target="_blank"]'); return a ? { href: a.href, rel: a.rel } : null; })(),
  pill: el.querySelector('.pill')?.textContent, dnc: !!el.querySelector('.badge'), text: el.innerText.replace(/\s+/g, ' '),
})));
const simRows = (n) => Array.from({ length: n }, (_, i) => ({
  contactId: 900 + i, companyId: 14, companyName: 'Sim', fullName: `Sim Contact ${String(i + 1).padStart(2, '0')}`, jobTitle: 'Buyer', seniority: 'VP', department: 'SOURCING', buyingRole: 'ECONOMIC_BUYER',
  influenceLevel: 'HIGH', email: `c${i + 1}@example.com`, phone: null, linkedinUrl: `https://www.linkedin.com/in/c${i + 1}`, preferredChannel: 'EMAIL', dataOrigin: 'USER_ENTERED', externalRef: null,
  doNotContact: false, verificationStatus: 'USER_PROVIDED', confidence: null, lastVerifiedAt: null, createdById: 1, createdAt: '2026-10-10T10:00:00Z', updatedAt: '2026-10-10T10:00:00Z',
}));
const pageOf = (all, p) => { const limit = Number(p.get('limit') || 10); const page = Number(p.get('page_num') || 1); const totalPage = Math.max(1, Math.ceil(all.length / limit)); return { page, totalPage, rows: all.slice((page - 1) * limit, page * limit), total: all.length }; };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const login = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD }) });
  token = (await login.json()).data.accessToken;
  const found = (await call('companies/company/get_all/?search_key=-contacts&limit=100')).json.data.data.find((c) => /^SMOKE-\d+-contacts$/.test(c.displayName));
  const CID = found?.companyId;
  if (!CID) console.log('INFO  the kept test company "SMOKE-<ts>-contacts" does not exist: the REAL checks are skipped');

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL: the owner-kept company with 12 contacts =================
  if (CID) {
    await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 10000 }); log.contact.length = 0; log.company.length = 0; // the dashboard reads contacts too
    await go(page, `/company?id=${CID}`);
    await page.waitForSelector('#companyContacts [data-contact-id]', { timeout: 8000 });
    const truth1 = (await call(`companies/contact/get_all/?company_id=${CID}&page_num=1&limit=5&sort_by=createdAt&sort_order=desc`)).json.data;
    check('1  REAL: opening the company sends company/get AND ONE contact/get_all?company_id=<id>&page_num=1&limit=5 (newest first) with bearer', log.contact.length === 1 && JSON.stringify(Object.entries(log.contact[0].params).sort()) === JSON.stringify(Object.entries({ company_id: String(CID), page_num: '1', limit: '5', sort_by: 'createdAt', sort_order: 'desc' }).sort()) && log.contact[0].auth?.startsWith('Bearer ') && log.company.length === 1, JSON.stringify(log.contact.map((r) => r.params)));
    check('1  REAL: the card shows the 5 contacts the API returns, in the API\'s order, with "12 in total", "Showing 1–5 of 12" and "Page 1 of 3"', JSON.stringify(await names(page)) === JSON.stringify(truth1.data.map((c) => c.fullName)) && truth1.totalCount === 12 && /12 in total/.test(await page.locator('#companyContacts').innerText()) && /Showing 1–5 of 12/.test(await page.locator('#companyContactsRange').innerText()) && /Page 1 of 3/.test(await page.locator('#companyContacts').innerText()));
    const shown = await items(page); const problems = [];
    truth1.data.forEach((c, i) => {
      const it = shown[i];
      const sub = [c.jobTitle, c.buyingRole ? BUYING_ROLE[c.buyingRole] : null].filter(Boolean).join(' · ') || 'Unknown';
      if (it.id !== c.contactId) problems.push(`${i}:id`);
      if (it.sub !== sub) problems.push(`${i}:sub ${it.sub}/${sub}`);
      if (c.email ? it.mailto !== `mailto:${c.email}` : (it.mailto !== null || !/Unknown/.test(it.text))) problems.push(`${i}:email`);
      if (c.linkedinUrl ? !(it.linkedin && it.linkedin.href === c.linkedinUrl && /noopener/.test(it.linkedin.rel)) : it.linkedin !== null) problems.push(`${i}:linkedin`);
      if (it.pill !== 'User-provided') problems.push(`${i}:status ${it.pill}`);
      if (it.dnc !== (c.doNotContact === true)) problems.push(`${i}:dnc`);
    });
    check('2  REAL: each contact (name, title · role, mailto, safe LinkedIn link, "User-provided" badge, Do-not-contact) equals the API', problems.length === 0, problems.join('; ') || `${shown.length} contacts checked`);
    const pageText = await page.locator('.page').innerText();
    check('3  REAL: the sample people (James Davis / Sarah Miller cards) are gone from the card and no sample notice remains', (await page.locator('#companyContacts').innerText()).indexOf('James Davis') === -1 && (await page.locator('#companyDemoBadge').count()) === 0 && !/Demo data/.test(await page.locator('.page').innerText()) && /Contacts\s*\n?.*in total/.test(await page.locator('#companyContacts').innerText()));
    log.contact.length = 0;
    await page.click('#companyContacts button:has-text("Next")'); await settle(page);
    const truth2 = (await call(`companies/contact/get_all/?company_id=${CID}&page_num=2&limit=5&sort_by=createdAt&sort_order=desc`)).json.data;
    check('4  REAL: Next requests page_num=2 and shows the API\'s next 5; "Showing 6–10 of 12"', log.contact.at(-1)?.params.page_num === '2' && JSON.stringify(await names(page)) === JSON.stringify(truth2.data.map((c) => c.fullName)) && /Showing 6–10 of 12/.test(await page.locator('#companyContactsRange').innerText()));
    await page.click('#companyContacts button:has-text("Next")'); await settle(page);
    const truth3 = (await call(`companies/contact/get_all/?company_id=${CID}&page_num=3&limit=5&sort_by=createdAt&sort_order=desc`)).json.data;
    check('4  REAL: page 3 shows the last 2; Next is disabled; Previous goes back to page 2', JSON.stringify(await names(page)) === JSON.stringify(truth3.data.map((c) => c.fullName)) && truth3.data.length === 2 && (await page.locator('#companyContacts button:has-text("Next")').isDisabled()));
    await page.click('#companyContacts button:has-text("Previous")'); await settle(page);
    check('4  REAL: ...Previous returns to page 2', log.contact.at(-1)?.params.page_num === '2');
    const dncNames = (await call(`companies/contact/get_all/?company_id=${CID}&limit=100&filter_key=doNotContact&filter_value=true`)).json.data.data.map((c) => c.fullName);
    const onPage = [];
    await page.reload(); // back to page 1 of the card
    await page.waitForSelector('#companyContacts [data-contact-id]');
    for (let p = 1; p <= 3; p++) { (await items(page)).filter((it) => it.dnc).forEach((it) => onPage.push(it.name)); if (p < 3) { await page.click('#companyContacts button:has-text("Next")'); await settle(page); } }
    check('5  REAL: across the three pages the red "Do not contact" badge appears on exactly the contacts the API flags', JSON.stringify(onPage.sort()) === JSON.stringify([...dncNames].sort()) && dncNames.length === 2, `${onPage.join(', ')}`);
    await page.reload(); await page.waitForSelector('#companyContacts [data-contact-id]', { timeout: 8000 });
    check('6  REAL: a reload (session restored) shows the contacts again', (await names(page)).length === 5);
  }
  consoleAll.push(...log.console);

  // ================= REAL: not found / invalid =================
  log.contact.length = 0;
  await go(page, '/company?id=999999');
  await page.waitForSelector('#companyNotice');
  check('7  REAL: a company that does not exist: the contacts request answers 404 quietly (plain text in a hidden section, no red alert anywhere)', (await page.locator('.alert-danger').count()) === 0 && log.contact.length === 1 && (await page.locator('#companySections').isHidden()), `requests=${log.contact.length}`);
  log.contact.length = 0;
  await go(page, '/company?id=abc');
  check('7  REAL: an invalid link sends NO contacts request and shows no card', log.contact.length === 0 && (await page.locator('#companyContacts').count()) === 0);
  await ctx.close();

  // ================= SIM: stand-in for the contact list only =================
  if (CID) {
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await page.route(LIST, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Contacts fetched', data: { data: [], presentPage: 1, totalPage: 1, totalCount: 0 } }) }));
    await go(page, `/company?id=${CID}`);
    await page.waitForSelector('#companyContactsEmpty');
    check('8  SIM: a company with no contacts reads "No contacts for this company yet." with no pager', (await page.locator('#companyContactsRange').count()) === 0);
    await page.unroute(LIST);

    await page.route(LIST, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: contacts"]}' }));
    await page.reload(); // same URL: reload for a fresh mount (routes persist)
    await page.waitForSelector('#companyContacts button:has-text("Try again")');
    check('8  SIM: a 500 shows a generic error with "Try again" INSIDE the card; the company header stays; raw text never appears', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#companyContacts').innerText()) && (await page.locator('#companyHeader h1').count()) === 1);
    await page.unroute(LIST);
    await page.click('#companyContacts button:has-text("Try again")');
    await page.waitForSelector('#companyContacts [data-contact-id]');
    check('8  REAL: "Try again" recovers once the server answers (real contacts appear)', (await names(page)).length === 5);
    await page.route(LIST, (route) => route.abort());
    await page.reload(); // same URL: reload for a fresh mount (routes persist)
    await page.waitForSelector('#companyContacts button:has-text("Try again")');
    check('8  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('#companyContacts').innerText()));
    await page.unroute(LIST);
    await page.route(LIST, async (route) => { await sleep(900); route.continue(); });
    await page.reload(); // same URL: reload for a fresh mount (routes persist)
    await page.waitForSelector('#companyContacts >> text=Loading contacts', { timeout: 3000 });
    check('8  REAL: while the response is pending the card shows "Loading contacts…"', true);
    await page.waitForSelector('#companyContacts [data-contact-id]'); await page.unroute(LIST);

    // fixtures: hostile and incomplete data, paging, company switch, stale page
    const hostile = simRows(7);
    hostile[0] = { ...hostile[0], fullName: '<img src=x onerror="window.__xss=1">Hostile', jobTitle: null, buyingRole: null, email: 'not an email', linkedinUrl: 'javascript:window.__xss=2', verificationStatus: 'WEIRD', doNotContact: true };
    hostile[1] = { ...hostile[1], email: null, linkedinUrl: null, verificationStatus: 'CONFLICTING' };
    const byCompany = { [CID]: hostile, 15: simRows(12).map((c) => ({ ...c, fullName: c.fullName.replace('Sim', 'Other') })) };
    log.contact.length = 0;
    await page.route(LIST, (route) => {
      const p = new URL(route.request().url()).searchParams; const all = byCompany[p.get('company_id')] || [];
      const { page: pg, totalPage, rows, total } = pageOf(all, p);
      if (pg > totalPage) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"status":false,"message":"Validation Error","error":[{"page_num":["The given page number is greater than maximum available limit"]}]}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Contacts fetched', data: { data: rows, presentPage: pg, totalPage, totalCount: total } }) });
    });
    await page.reload(); // same URL: reload for a fresh mount (routes persist)
    await page.waitForSelector('#companyContacts [data-contact-id]');
    const first = (await items(page))[0]; const second = (await items(page))[1];
    const x = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#companyContacts img').length, js: [...document.querySelectorAll('#companyContacts a')].some((a) => a.href.startsWith('javascript:')) }));
    check('9  SIM: a hostile name is text; a stored javascript: LinkedIn URL is not a link; no script ran', first.name.includes('<img') && x.imgs === 0 && !x.js && x.flag === undefined, JSON.stringify(x));
    check('9  SIM: missing values read "Unknown"; an unrecognised status reads "Unknown" (no sixth label); an email that is not an email stays plain text', first.sub === 'Unknown' && first.pill === 'Unknown' && first.mailto === null && first.dnc === true, first.text);
    check('9  SIM: CONFLICTING shows "Conflicting"; a contact with no email and no LinkedIn shows "Unknown" and no links', second.pill === 'Conflicting' && second.mailto === null && second.linkedin === null && /Unknown/.test(second.text), second.text);

    // company switch: on page 2 of company CID, move to company 15 -> its own page 1
    await page.click('#companyContacts button:has-text("Next")'); await settle(page);
    check('10 SIM: page 2 of the first company shows its remaining 2 contacts', (await names(page)).length === 2 && log.contact.at(-1).params.page_num === '2');
    log.contact.length = 0;
    await go(page, '/company?id=15');
    await page.waitForFunction(() => document.querySelector('#companyContacts [data-contact-id] b')?.textContent.startsWith('Other'), null, { timeout: 5000 });
    check('10 SIM: switching to another company re-requests with ITS company_id and starts on page_num=1 (not page 2 of the old one)', log.contact.at(-1).params.company_id === '15' && log.contact.at(-1).params.page_num === '1' && (await names(page)).length === 5, JSON.stringify(log.contact.map((r) => r.params)));
    // stale page: the server answers 400 for page 2 -> back to page 1 (on the REAL company, so its section is visible)
    await page.unroute(LIST);
    await page.route(LIST, (route) => {
      const p = new URL(route.request().url()).searchParams;
      if (p.get('page_num') === '2') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"status":false,"message":"Validation Error","error":[{"page_num":["The given page number is greater than maximum available limit"]}]}' });
      const { page: pg, totalPage, rows, total } = pageOf(byCompany[15], p);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Contacts fetched', data: { data: rows, presentPage: pg, totalPage, totalCount: total } }) });
    });
    await go(page, `/company?id=${CID}`);
    await page.waitForSelector('#companyContacts [data-contact-id]');
    log.contact.length = 0;
    await page.click('#companyContacts button:has-text("Next")'); await settle(page); await sleep(300);
    check('10 SIM: a 400 "page number too large" returns to page 1 instead of showing an error', log.contact.at(-1).params.page_num === '1' && (await page.locator('#companyContacts .alert-danger').count()) === 0 && (await names(page)).length === 5, JSON.stringify(log.contact.map((r) => r.params.page_num)));
    await page.unroute(LIST);
    consoleAll.push(...log.console); await ctx.close();

    // ================= REAL: SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await go(page, `/company?id=${CID}`);
    await page.waitForSelector('#companyContacts [data-contact-id]', { timeout: 8000 });
    check('11 REAL: SALES sees the same company contacts (12 in total)', /12 in total/.test(await page.locator('#companyContacts').innerText()));
    consoleAll.push(...log.console); await ctx.close();
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('12 console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
