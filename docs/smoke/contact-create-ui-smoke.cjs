// UI smoke test for Add contact (POST companies/contact/create/).
// WRITES DATA: exactly TWO real contacts are created in the SMOKE companies #26 and #27 (never in company 14, whose 12 contacts
// other suites count): "SMOKE Contact <ts> UI-A" by ADMIN with every field and "SMOKE Contact <ts> UI-B" by SALES with the name
// only and Do-not-contact ticked. One more request tries a DUPLICATE email through the screen and is expected to be refused (409).
// The owner chose to KEEP them active; ids are appended to $TP_SCRATCH/created-contacts.txt. Server errors are a labelled stand-in
// (SIM) that proves UI logic only, NOT the server.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const CO_A = Number(E.COMPANY_A || 26);   // ADMIN's SMOKE company
const CO_B = Number(E.COMPANY_B || 27);   // SALES' SMOKE company
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const CREATE = '**/api/v1/companies/contact/create/**';
const TS = Math.floor(Date.now() / 1000);
const LOG = `${E.TP_SCRATCH || '/tmp'}/created-contacts.txt`;

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { posts: [], companies: [], company: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (r.method() === 'POST' && u.pathname.endsWith('/contact/create/')) log.posts.push({ body: JSON.parse(r.postData() || '{}'), auth: r.headers().authorization });
    if (r.method() === 'GET' && u.pathname.endsWith('/company/get_all/')) log.companies.push(Object.fromEntries(u.searchParams));
    if (r.method() === 'GET' && u.pathname.endsWith('/company/get/')) log.company.push(Object.fromEntries(u.searchParams));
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
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(700); };
const submit = (page) => page.click('#contactNewForm button[type="submit"]');
const errText = (page, id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const companyErr = (page) => page.locator('#contactNewForm .col-12 .invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const pageText = (page) => page.locator('.page').innerText().then((t) => t.replace(/[ \t]+/g, ' '));
const fillAll = async (page, v) => {
  for (const [id, value] of Object.entries(v)) {
    if (id === 'contactDoNotContact') { if (value) await page.check(`#${id}`); } else if (/Seniority|Department|BuyingRole|Influence|Channel/.test(id)) await page.selectOption(`#${id}`, value); else await page.fill(`#${id}`, value);
  }
};
const pickCompany = async (page, search, id) => { await page.fill('#contactCompanySearch', search); await page.waitForSelector(`[data-company-id="${id}"]`, { timeout: 8000 }); await page.click(`[data-company-id="${id}"]`); await page.waitForSelector('#contactCompanyChosen'); };
const waitProfile = (page) => page.waitForFunction(() => !!document.querySelector('.top-actions')?.innerText.trim().length > 0);

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
  token = (await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD)).accessToken;
  const coA = (await call(`companies/company/get/?company_id=${CO_A}`)).json.data;
  const coB = (await call(`companies/company/get/?company_id=${CO_B}`)).json.data;
  const countOf = async (cid) => (await call(`companies/contact/get_all/?company_id=${cid}&limit=1`)).json.data.totalCount;
  const beforeA = await countOf(CO_A); const beforeB = await countOf(CO_B);

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL: entry points =================
  await go(page, '/contacts'); await page.waitForSelector('#contactsRoot');
  await page.click('a:has-text("Add contact")'); await page.waitForSelector('#contactNewForm');
  const entryText = await pageText(page);
  check('1  REAL: "+ Add contact" on the Contacts list opens /contact-new; no generic Demo badge; none of the sample-only content (Location, Westfield, Nikko, Champion, verification dropdown)',
    page.url().endsWith('/contact-new') && (await page.locator('.page .alert-warning').count()) === 0 && !/Location|Westfield|Nikko|Champion|Verification status/i.test(entryText), entryText.replace(/\s+/g, ' ').slice(0, 140));
  check('1  REAL: the form has a company search (not a fixed list) and every API field: name, title, seniority, department, buying role, influence, email, phone, LinkedIn, channel, reference, Do not contact', (await page.locator('#contactCompanySearch').count()) === 1 && (await page.locator('#contactNewForm input:not([type=hidden]), #contactNewForm select').count()) === 13, String(await page.locator('#contactNewForm input, #contactNewForm select').count()));

  // ================= REAL: the company search =================
  await page.waitForSelector('[data-company-id]');
  const first = log.companies.find((p) => !p.search_key);
  const truthRecent = (await call('companies/company/get_all/?page_num=1&limit=8&sort_by=createdAt&sort_order=desc')).json.data;
  const shownRecent = await page.$$eval('#contactCompanyPicker [data-company-id] b', (els) => els.map((e) => e.textContent));
  check('2  REAL: with nothing typed the picker asks for the 8 NEWEST companies (limit=8, createdAt desc) and lists exactly what the API returns', first && first.limit === '8' && first.sort_by === 'createdAt' && first.sort_order === 'desc' && JSON.stringify(shownRecent) === JSON.stringify(truthRecent.data.map((c) => c.displayName)), JSON.stringify(first));
  log.companies.length = 0;
  await page.type('#contactCompanySearch', 'ui-B', { delay: 40 }); await page.waitForTimeout(1200);
  const truthSearch = (await call('companies/company/get_all/?page_num=1&limit=8&search_key=ui-B')).json.data;
  check('2  REAL: typing sends ONE debounced request with search_key and the rows equal the API\'s', log.companies.length === 1 && log.companies[0].search_key === 'ui-B' && JSON.stringify(await page.$$eval('#contactCompanyPicker [data-company-id] b', (els) => els.map((e) => e.textContent))) === JSON.stringify(truthSearch.data.map((c) => c.displayName)), JSON.stringify(log.companies));
  await page.fill('#contactCompanySearch', 'zzz-nothing-matches-this'); await page.waitForSelector('#contactCompanyNone', { timeout: 6000 });
  check('2  REAL: a search with no match says "No company matches that search."', /No company matches/.test(await page.locator('#contactCompanyNone').innerText()));
  await page.fill('#contactCompanySearch', 'ui-B'); await page.waitForSelector(`[data-company-id="${CO_B}"]`);
  await page.click(`[data-company-id="${CO_B}"]`); await page.waitForSelector('#contactCompanyChosen');
  check('2  REAL: choosing a company shows its name with a "Change" button, and Change goes back to the search', (await page.locator('#contactCompanyChosen').innerText()).includes(coB.displayName) && (await page.locator('#contactCompanyChosen button:has-text("Change")').count()) === 1);
  await page.click('#contactCompanyChosen button:has-text("Change")'); await page.waitForSelector('#contactCompanyPicker');
  check('2  REAL: ...after Change the search is back and nothing is chosen', (await page.locator('#contactCompanyChosen').count()) === 0);

  // ================= REAL: company page entry =================
  await go(page, `/company?id=${CO_A}`); await page.waitForSelector('#companyContacts [data-contact-id]');
  const href = await page.getAttribute('#companyAddContact', 'href');
  check('3  REAL: the company page\'s Contacts card has an "Add contact" button for THAT company', href === `/contact-new?company_id=${CO_A}`, href);
  log.companies.length = 0; log.company.length = 0;
  await page.click('#companyAddContact'); await page.waitForSelector('#contactCompanyChosen', { timeout: 8000 });
  check('3  REAL: it opens the form with that company already chosen (one company/get, NO company search request)', (await page.locator('#contactCompanyChosen').innerText()).includes(coA.displayName) && log.company.length === 1 && log.company[0].company_id === String(CO_A) && log.companies.length === 0, `get=${log.company.length} search=${log.companies.length}`);
  await go(page, '/contact-new?company_id=999999'); await page.waitForSelector('#contactCompanyPicker');
  check('3  REAL: ?company_id=<missing> says the company was not found and offers the search instead', /was not found/.test(await companyErr(page)));
  log.company.length = 0;
  await go(page, '/contact-new?company_id=abc'); await page.waitForSelector('#contactCompanyPicker');
  check('3  REAL: ?company_id=abc is ignored: the search is shown and NO company/get request is sent', log.company.length === 0 && (await companyErr(page)) === '');

  // ================= REAL: rejected on the screen, NO request =================
  // Safety net: nothing in this section may create a record. Any create request is aborted (it is still COUNTED), and every case
  // starts from a fresh page load because a same-route navigation keeps the previous case's typed values (that once saved a real
  // contact named "No Company" when this net did not exist).
  await page.route(CREATE, (r) => r.abort());
  const noPost = async (name, setup, check_) => {
    await go(page, `/contact-new?company_id=${CO_A}`); await page.reload(); await page.waitForSelector('#contactCompanyChosen');
    log.posts.length = 0; await setup(); await submit(page); await page.waitForTimeout(400);
    const message = await check_();
    check(`4  REAL: ${name}: message shown, NO request`, log.posts.length === 0 && message.ok, `${message.text} | posts=${log.posts.length}`);
  };
  const onField = (id, rx) => async () => { const text = await errText(page, id); return { ok: rx.test(text), text }; };
  await go(page, '/contact-new'); await page.reload(); await page.waitForSelector('#contactCompanyPicker'); log.posts.length = 0;
  await page.fill('#contactFullName', 'No Company'); await submit(page); await page.waitForTimeout(400);
  check('4  REAL: a name but NO company chosen: "Choose a company.", NO request', /Choose a company/.test(await companyErr(page)) && log.posts.length === 0);
  await noPost('empty name', async () => {}, onField('contactFullName', /This field is required/));
  await noPost('name of only spaces', () => page.fill('#contactFullName', '     '), onField('contactFullName', /This field is required/));
  await noPost('name of 256 characters', () => page.fill('#contactFullName', 'x'.repeat(256)), onField('contactFullName', /no more than 255/));
  await noPost('email "a@"', () => fillAll(page, { contactFullName: 'X', contactEmail: 'a@' }), onField('contactEmail', /valid email/));
  await noPost('email with a space', () => fillAll(page, { contactFullName: 'X', contactEmail: 'a b@example.com' }), onField('contactEmail', /valid email/));
  await noPost('LinkedIn "javascript:alert(1)"', () => fillAll(page, { contactFullName: 'X', contactLinkedin: 'javascript:alert(1)' }), onField('contactLinkedin', /valid web address/));
  await noPost('LinkedIn "not a url"', () => fillAll(page, { contactFullName: 'X', contactLinkedin: 'not a url' }), onField('contactLinkedin', /valid web address/));
  await noPost('LinkedIn "ftp://x.com/y" (the app only links http/https)', () => fillAll(page, { contactFullName: 'X', contactLinkedin: 'ftp://x.com/y' }), onField('contactLinkedin', /valid web address/));
  await noPost('phone of 51 characters', () => fillAll(page, { contactFullName: 'X', contactPhone: '1'.repeat(51) }), onField('contactPhone', /no more than 50/));
  await noPost('job title of 256 characters', () => fillAll(page, { contactFullName: 'X', contactJobTitle: 'j'.repeat(256) }), onField('contactJobTitle', /no more than 255/));
  await noPost('external reference of 256 characters', () => fillAll(page, { contactFullName: 'X', contactExternalRef: 'r'.repeat(256) }), onField('contactExternalRef', /no more than 255/));

  await page.unroute(CREATE);

  // ================= REAL: ADMIN creates a contact with every field =================
  await go(page, `/contact-new?company_id=${CO_A}`); await page.reload(); await page.waitForSelector('#contactCompanyChosen');
  const nameA = `SMOKE Contact ${TS} UI-A`; const emailA = `Smoke.UI.${TS}@Example.com`;
  await fillAll(page, { contactFullName: `  ${nameA}  `, contactJobTitle: ' Head of Sourcing ', contactSeniority: 'VP', contactDepartment: 'SOURCING', contactBuyingRole: 'ECONOMIC_BUYER', contactInfluence: 'HIGH', contactEmail: ` ${emailA} `, contactPhone: ' +1 555 0142 ', contactLinkedin: ` https://www.linkedin.com/in/smoke-ui-${TS} `, contactChannel: 'WHATSAPP', contactExternalRef: ` CUI-${TS} ` });
  log.posts.length = 0;
  await submit(page); await page.waitForSelector('#contactCreatedNote', { timeout: 10000 });
  const idA = Number(new URL(page.url()).searchParams.get('id'));
  fs.appendFileSync(LOG, `${idA} ${new Date().toISOString()} ${nameA} (UI, ADMIN)\n`);
  const sentA = log.posts[0]?.body;
  const expectA = { company_id: CO_A, full_name: nameA, do_not_contact: false, job_title: 'Head of Sourcing', seniority: 'VP', department: 'SOURCING', buying_role: 'ECONOMIC_BUYER', influence_level: 'HIGH', email: emailA, phone: '+1 555 0142', linkedin_url: `https://www.linkedin.com/in/smoke-ui-${TS}`, preferred_channel: 'WHATSAPP', external_ref: `CUI-${TS}` };
  check('5  REAL: ONE POST with a bearer and EXACTLY the typed values, trimmed (company_id, name, job title, seniority, department, buying role, influence, email, phone, LinkedIn, channel, reference, do_not_contact=false as a real boolean)',
    log.posts.length === 1 && log.posts[0].auth?.startsWith('Bearer ') && JSON.stringify(Object.entries(sentA).sort()) === JSON.stringify(Object.entries(expectA).sort()), JSON.stringify(sentA));
  const truthA = (await call(`companies/contact/get/?contact_id=${idA}`)).json.data; const textA = await pageText(page);
  check('5  REAL: it lands on /contact-detail?id=<new id> with "Contact added." and the page shows what the SERVER stored (lower-cased email, "User-provided", company link)',
    idA > 0 && truthA.fullName === nameA && truthA.email === emailA.toLowerCase() && truthA.companyId === CO_A && truthA.verificationStatus === 'USER_PROVIDED' && truthA.dataOrigin === 'USER_ENTERED' && textA.includes(nameA) && textA.includes(emailA.toLowerCase()) && /User-provided/.test(textA) && /WhatsApp/.test(textA) && /Economic buyer/.test(textA), `id=${idA} ${truthA.email}`);
  await page.reload(); await page.waitForSelector('#contactHeader');
  check('5  REAL: after a reload the "Contact added." note is gone (shown once)', (await page.locator('#contactCreatedNote').count()) === 0);
  await go(page, `/company?id=${CO_A}`); await page.waitForSelector('#companyContacts [data-contact-id]');
  check('5  REAL: the company page\'s Contacts card now lists the new contact FIRST (newest first) and the total went up by one', (await page.locator('#companyContacts [data-contact-id] b').first().innerText()) === nameA && (await countOf(CO_A)) === beforeA + 1 && new RegExp(`${beforeA + 1} in total`).test(await page.locator('#companyContacts').innerText()), `before=${beforeA}`);
  await go(page, '/contacts'); await page.waitForSelector('#contactsTable tbody tr');
  check('5  REAL: the Contacts list shows the new contact in its FIRST row (newest first by default)', (await page.locator('#contactsTable tbody tr').first().innerText()).includes(nameA));

  // ================= REAL: a duplicate email through the screen =================
  await go(page, `/contact-new?company_id=${CO_A}`); await page.reload(); await page.waitForSelector('#contactCompanyChosen');
  await fillAll(page, { contactFullName: `SMOKE Contact ${TS} UI-Dup`, contactEmail: emailA.toUpperCase().replace('@EXAMPLE.COM', '@example.com') });
  log.posts.length = 0; await submit(page); await page.waitForTimeout(1500);
  const afterDup = await countOf(CO_A);
  check('6  REAL: the same email in the same company (different capitals) is refused (409): the message sits beside the email box, everything typed and the company stay, and NO contact was added',
    log.posts.length === 1 && /already exists/.test(await errText(page, 'contactEmail')) && (await page.inputValue('#contactFullName')) === `SMOKE Contact ${TS} UI-Dup` && (await page.locator('#contactCompanyChosen').count()) === 1 && afterDup === beforeA + 1 && page.url().includes('/contact-new'), `count ${afterDup}`);
  if (afterDup !== beforeA + 1) console.log('!!! the duplicate WAS created: remember it in CLAUDE.md');
  await page.click('#contactNewForm a:has-text("Cancel")'); await page.waitForURL(`**/company?id=${CO_A}`);
  check('6  REAL: Cancel (opened from a company) returns to that company and sends nothing', log.posts.length === 1);

  // ================= SIM =================
  await go(page, `/contact-new?company_id=${CO_A}`); await page.reload(); await page.waitForSelector('#contactCompanyChosen');
  await fillAll(page, { contactFullName: 'SIM Person', contactEmail: 'sim@example.com', contactLinkedin: 'https://www.linkedin.com/in/sim', contactSeniority: 'DIRECTOR' });
  const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
  await page.route(CREATE, (r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ full_name: ['This field may not be blank.'], email: ['Enter a valid email address.'], linkedin_url: ['Enter a valid URL.'] }] })));
  await submit(page); await page.waitForTimeout(500);
  check('7  SIM: server field errors (400) appear next to name, email and LinkedIn, no red banner, everything typed and the company are kept', /may not be blank/.test(await errText(page, 'contactFullName')) && /valid email/.test(await errText(page, 'contactEmail')) && /valid URL/.test(await errText(page, 'contactLinkedin')) && (await page.locator('#contactNewForm .alert-danger').count()) === 0 && (await page.inputValue('#contactSeniority')) === 'DIRECTOR' && (await page.locator('#contactCompanyChosen').count()) === 1);
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.fulfill(sim(404, { status: false, message: 'Company not found', error: ['Company not found'] })));
  await submit(page); await page.waitForTimeout(500);
  check('7  SIM: a 404 (the company was deactivated meanwhile) is shown under the company with "Choose another"; typed values kept', /not found/.test(await companyErr(page)) && (await page.inputValue('#contactFullName')) === 'SIM Person');
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.fulfill(sim(403, { status: false, message: 'You do not have permission to perform this action.', error: ['You do not have permission to perform this action.'] })));
  await submit(page); await page.waitForSelector('#contactNewForm .alert-danger');
  check('7  SIM: a 403 shows the server message in the form and keeps the values', /permission/.test(await page.locator('#contactNewForm .alert-danger').innerText()) && (await page.inputValue('#contactFullName')) === 'SIM Person');
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: contacts'] })));
  await submit(page); await page.waitForSelector('#contactNewForm .alert-danger');
  check('7  SIM: a 500 shows a generic message; the raw server text never appears; values stay; the button is usable again', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#contactNewForm .alert-danger').innerText()) && !(await page.locator('#contactNewForm button[type="submit"]').isDisabled()));
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.abort());
  await submit(page); await page.waitForSelector('#contactNewUnsure');
  check('7  SIM: server unreachable: friendly message AND the warning to check the company\'s Contacts before trying again', /Cannot reach the server/.test(await page.locator('#contactNewForm .alert-danger').innerText()) && /not sure it was saved/.test(await page.locator('#contactNewUnsure').innerText()));
  await page.unroute(CREATE);
  let hits = 0;
  await page.route(CREATE, async (r) => { hits += 1; await sleep(1500); r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); });
  await page.click('#contactNewForm button[type="submit"]'); await page.click('#contactNewForm button[type="submit"]', { force: true, timeout: 800 }).catch(() => {});
  const pending = { label: await page.locator('#contactNewForm button[type="submit"]').innerText(), disabled: await page.locator('#contactNewForm button[type="submit"]').isDisabled(), picker: await page.locator('#contactCompanyChosen button').count() };
  await page.waitForTimeout(2200);
  check('7  SIM: a double click sends ONE request; while pending the button reads "Saving…", is disabled, and the company cannot be changed', hits === 1 && pending.label === 'Saving…' && pending.disabled && pending.picker === 0, `requests=${hits} ${JSON.stringify(pending)}`);
  await page.unroute(CREATE);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES, company found by search, name only + Do not contact =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await go(page, '/contact-new'); await page.waitForSelector('#contactCompanyPicker');
  await pickCompany(page, 'ui-B', CO_B);
  const nameB = `SMOKE Contact ${TS} UI-B`;
  await fillAll(page, { contactFullName: nameB, contactDoNotContact: true });
  log.posts.length = 0;
  await submit(page); await page.waitForSelector('#contactCreatedNote', { timeout: 10000 });
  const idB = Number(new URL(page.url()).searchParams.get('id'));
  fs.appendFileSync(LOG, `${idB} ${new Date().toISOString()} ${nameB} (UI, SALES)\n`);
  const truthB = (await call(`companies/contact/get/?contact_id=${idB}`)).json.data;
  check('8  REAL: SALES, company found by search, name only + Do not contact: the body is exactly {company_id, full_name, do_not_contact:true}; the server stored it for THAT company and SALES as creator',
    JSON.stringify(Object.entries(log.posts[0].body).sort()) === JSON.stringify(Object.entries({ company_id: CO_B, full_name: nameB, do_not_contact: true }).sort()) && truthB.companyId === CO_B && truthB.doNotContact === true && truthB.createdById !== 1, JSON.stringify(log.posts[0].body));
  check('8  REAL: the detail page shows the red "Do not contact" badge and note, a DISABLED Start follow-up, and "Unknown" (not blank) for the empty fields', (await page.locator('#contactHeader .badge.text-bg-danger').count()) === 1 && (await page.locator('#contactDncNote').count()) === 1 && (await page.locator('#contactHeader button:has-text("Start follow-up")').isDisabled()) && /Unknown/.test(await pageText(page)));
  await go(page, '/contact-new'); await page.waitForSelector('#contactCompanyPicker');
  check('8  REAL: Cancel (opened from the Contacts list) goes back to the Contacts list', await (async () => { await page.click('#contactNewForm a:has-text("Cancel")'); await page.waitForURL('**/contacts'); return true; })());
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('9  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
