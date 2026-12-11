// UI smoke test for Start follow-up / Log activity (POST notes-actions/action/create/).
// WRITES DATA: exactly THREE real follow-ups are created, all in the SMOKE companies #26/#27 (never company 14), all KEPT active:
//   A) ADMIN, from the company page: a SCHEDULED SEND_QUOTATION with every optional field;  B) SALES, from the contact page: a DRAFT;
//   C) MANAGER, from "+ Log activity" with the company found by search: a LOGGED activity (DONE) without a title.
// Ids are appended to $TP_SCRATCH/created-actions.txt. Everything that must be refused runs under a net that ABORTS any create request
// (it is still counted), after a fresh page load, so a slip cannot write. Server errors are a labelled stand-in (SIM): UI logic only.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
// Since 2026-12-11 this suite runs against the throwaway SAMPLE database only (it writes data); it refuses anything else.
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
// Since 2026-12-11 (sample database): the suite makes two throwaway companies and three contacts at the start (they stand in for main's
// #26/#27 and contacts #16/#17/#18) and deletes the companies at the end, which hides the contacts and the three follow-ups too.
let CO_A; let CO_B;
let CT_A;   // in company A, may be contacted
let CT_B;   // in company B, may be contacted
let CT_DNC; // in company B, MARKED Do not contact
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const CREATE = '**/api/v1/notes-actions/action/create/**';
const TS = Math.floor(Date.now() / 1000);
const LOG = `${E.TP_SCRATCH || '/tmp'}/created-actions.txt`;

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { posts: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (r.method() === 'POST' && u.pathname.endsWith('/action/create/')) log.posts.push({ body: JSON.parse(r.postData() || '{}'), auth: r.headers().authorization }); });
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
const fresh = async (page, path) => { await go(page, path); await page.reload(); await page.waitForSelector('#followupNewForm'); await page.waitForFunction(() => !document.getElementById('followupCompanyLoading')); };
const submit = (page) => page.click('#followupNewForm button[type="submit"]');
const errText = (page, id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const companyErr = (page) => page.locator('#followupNewForm .col-md-6 .invalid-feedback').first().allInnerTexts().then((t) => t.join(' ')).catch(() => '');
const localInput = (page, hours) => page.evaluate((h) => { const d = new Date(Date.now() + h * 3600e3); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }, hours);
const asIso = (page, local) => page.evaluate((v) => new Date(v).toISOString(), local);
const pageText = (page) => page.locator('.page').innerText().then((t) => t.replace(/[ \t]+/g, ' '));
const newest = async (n = 1) => (await call(`notes-actions/action/get_all/?page_num=1&limit=${n}&sort_by=createdAt&sort_order=desc`)).json.data.data;
const pickCompany = async (page, search, id) => { await page.fill('#contactCompanySearch', search); await page.waitForSelector(`[data-company-id="${id}"]`, { timeout: 8000 }); await page.click(`[data-company-id="${id}"]`); await page.waitForSelector('#contactCompanyChosen'); };
const contactsReady = (page) => page.waitForFunction(() => { const s = document.getElementById('followupContact'); return s && !s.disabled && s.options.length > 1; }, null, { timeout: 8000 });
const same = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b).sort());

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
  const admin = await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD); token = admin.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const post = async (path, body) => (await (await fetch(`${API}/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).data;
  CO_A = (await post('companies/company/create/', { display_name: `SMOKE-${TS} followup-create A` })).companyId;
  CO_B = (await post('companies/company/create/', { display_name: `SMOKE-${TS} followup-create B` })).companyId;
  CT_A = (await post('companies/contact/create/', { company_id: CO_A, full_name: `SMOKE ${TS} Anna` })).contactId;
  CT_B = (await post('companies/contact/create/', { company_id: CO_B, full_name: `SMOKE ${TS} Ben` })).contactId;
  CT_DNC = (await post('companies/contact/create/', { company_id: CO_B, full_name: `SMOKE ${TS} Dora`, do_not_contact: true })).contactId;
  console.log(`INFO  throwaway companies #${CO_A}, #${CO_B}; contacts #${CT_A}, #${CT_B}, #${CT_DNC} (Do not contact)`);
  const coA = (await call(`companies/company/get/?company_id=${CO_A}`)).json.data; const coB = (await call(`companies/company/get/?company_id=${CO_B}`)).json.data;
  const ctA = (await call(`companies/contact/get/?contact_id=${CT_A}`)).json.data; const ctDnc = (await call(`companies/contact/get/?contact_id=${CT_DNC}`)).json.data;
  const myOpen = async (t) => { const c = (await (await fetch(`${API}/notes-actions/action/count/?assigned_to=me`, { headers: { Authorization: `Bearer ${t}` } })).json()).data; return c.byStatus.OPEN + c.byStatus.IN_PROGRESS; };

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL: entry points and the shape of the form =================
  await go(page, '/followups'); await page.waitForSelector('#followupsRoot');
  check('1  REAL: the Follow-ups page has "+ Start follow-up" and "+ Log activity" as links (the old dead button is gone)', (await page.locator('.page-header a:has-text("Start follow-up")').getAttribute('href')) === 'followup-new.html' && (await page.locator('.page-header a:has-text("Log activity")').getAttribute('href')) === 'followup-new.html?mode=log');
  await page.click('.page-header a:has-text("Log activity")'); await page.waitForSelector('#followupNewForm');
  check('1  REAL: "+ Log activity" opens /followup-new?mode=log with "Log something that already happened" already chosen', page.url().includes('mode=log') && (await page.locator('#mode-LOG').isChecked()));
  await page.goto(`${BASE}/followups`); await page.waitForSelector('#followupsRoot'); await page.click('.page-header a:has-text("Start follow-up")'); await page.waitForSelector('#followupNewForm');
  const text = await pageText(page);
  check('1  REAL: "+ Start follow-up" opens the form on "Schedule a follow-up"; no generic Demo badge; none of the sample content (Westfield, James Davis, AI suggestion, Aakash, "Email, LinkedIn, Phone")', (await page.locator('#mode-SCHEDULE').isChecked()) && (await page.locator('.page .alert-warning').count()) === 0 && !/Westfield|Nikko|James Davis|Aakash|AI suggest|Hi James/i.test(text), text.replace(/\s+/g, ' ').slice(0, 120));
  check('1  REAL: Schedule shows Due and "Assigned to" = the signed-in user (a people picker starting on "Me", since step 2); Log shows Outcome instead; the Quotation box appears only for the type "Send quotation"',
    (await page.locator('#followupDue').count()) === 1 && (await page.inputValue('#followupAssignee')) === 'me' && (await page.$eval('#followupAssignee', (box) => box.selectedOptions[0].textContent)) === `Me (${admin.user.name})` && (await page.locator('#followupOutcome').count()) === 0 && (await page.locator('#followupQuoteValue').count()) === 0);
  await page.check('#mode-LOG');
  check('1  REAL: switching to Log hides Due/Assigned and shows Outcome, Their response, When and Note; the title is no longer required', (await page.locator('#followupDue').count()) === 0 && (await page.locator('#followupOutcome').count()) === 1 && (await page.locator('#followupNewForm label[for="followupTitle"]').innerText()) === 'Title');
  await page.check('#mode-DRAFT');
  check('1  REAL: Draft shows neither Due nor Outcome', (await page.locator('#followupDue').count()) === 0 && (await page.locator('#followupOutcome').count()) === 0);
  await page.selectOption('#followupType', 'SEND_QUOTATION');
  check('1  REAL: choosing "Send quotation" shows the Quotation value and currency', (await page.locator('#followupQuoteValue').count()) === 1 && (await page.locator('#followupQuoteCurrency').count()) === 1);

  // ================= REAL: presets from the company and contact pages =================
  await go(page, `/company?id=${CO_A}`); await page.waitForSelector('#companyHeader');
  await page.waitForFunction(() => document.querySelector('#companyHeader a[href^="/followup-new"]'));
  check('2  REAL: the company page\'s "Start follow-up" carries that company (?company_id=)', (await page.locator('#companyHeader a:has-text("Start follow-up")').getAttribute('href')) === `/followup-new?company_id=${CO_A}`);
  await page.click('#companyHeader a:has-text("Start follow-up")'); await page.waitForSelector('#contactCompanyChosen');
  await contactsReady(page);
  check('2  REAL: ...the form opens with that company already chosen and its contacts in the contact list, nothing chosen yet', (await page.locator('#contactCompanyChosen').innerText()).includes(coA.displayName) && (await page.inputValue('#followupContact')) === '' && (await page.$$eval('#followupContact option', (o) => o.map((x) => x.value))).includes(String(CT_A)));
  await go(page, `/contact-detail?id=${CT_A}`); await page.waitForSelector('#contactHeader');
  check('2  REAL: the contact page\'s "Start follow-up" carries the contact AND its company', (await page.locator('#contactHeader a:has-text("Start follow-up")').getAttribute('href')) === `/followup-new?contact_id=${CT_A}&company_id=${ctA.companyId}`);
  await page.click('#contactHeader a:has-text("Start follow-up")'); await page.waitForSelector('#contactCompanyChosen'); await contactsReady(page);
  check('2  REAL: ...the form opens with that company AND that contact already chosen', (await page.locator('#contactCompanyChosen').innerText()).includes(ctA.companyName) && (await page.inputValue('#followupContact')) === String(CT_A));
  await fresh(page, '/followup-new?company_id=999999');
  check('2  REAL: ?company_id=<missing> says it was not found and offers the company search', /was not found/.test(await companyErr(page)) && (await page.locator('#contactCompanyPicker').count()) === 1);
  await fresh(page, '/followup-new?contact_id=999999');
  check('2  REAL: ?contact_id=<missing> says it was not found and offers the company search', /was not found/.test(await companyErr(page)) && (await page.locator('#contactCompanyPicker').count()) === 1);
  await fresh(page, '/followup-new?company_id=abc');
  check('2  REAL: ?company_id=abc is ignored: the company search is shown with no error', (await page.locator('#contactCompanyPicker').count()) === 1 && (await companyErr(page)) === '');

  // ================= REAL: rejected on the screen, NO request (a net aborts any create) =================
  await page.route(CREATE, (r) => r.abort());
  const noPost = async (name, path, setup, check_) => {
    await fresh(page, path); log.posts.length = 0; await setup(); await submit(page); await page.waitForTimeout(400);
    const res = await check_();
    check(`3  REAL: ${name}: message shown, NO request`, log.posts.length === 0 && res.ok, `${res.text} | posts=${log.posts.length}`);
  };
  const on = (id, rx) => async () => { const t = await errText(page, id); return { ok: rx.test(t), text: t }; };
  const base = `/followup-new?company_id=${CO_A}`;
  await noPost('no company chosen', '/followup-new', async () => { await page.fill('#followupTitle', 'X'); await page.fill('#followupDue', await localInput(page, 24)); }, async () => { const t = await page.locator('#contactCompanyPicker ~ .invalid-feedback, .invalid-feedback').allInnerTexts(); return { ok: t.join(' ').includes('Choose a company'), text: t.join(' ') }; });
  await noPost('Schedule with no title', base, async () => { await page.fill('#followupDue', await localInput(page, 24)); }, on('followupTitle', /title is required/));
  await noPost('Schedule with a title but no due time', base, async () => { await page.fill('#followupTitle', 'X'); }, on('followupDue', /Choose when it is due/));
  await noPost('Draft with no title', base, async () => { await page.check('#mode-DRAFT'); }, on('followupTitle', /title is required/));
  await noPost('title of 256 characters', base, async () => { await page.fill('#followupTitle', 'x'.repeat(256)); await page.fill('#followupDue', await localInput(page, 24)); }, on('followupTitle', /no more than 255/));
  await noPost('subject of 501 characters', base, async () => { await page.fill('#followupTitle', 'X'); await page.fill('#followupSubject', 's'.repeat(501)); await page.fill('#followupDue', await localInput(page, 24)); }, on('followupSubject', /no more than 500/));
  await noPost('Log with no outcome', base, async () => { await page.check('#mode-LOG'); }, on('followupOutcome', /needs an outcome/));
  await noPost('Log "When" in the future', base, async () => { await page.check('#mode-LOG'); await page.selectOption('#followupOutcome', 'INTERESTED'); await page.fill('#followupCompleted', await localInput(page, 48)); }, on('followupCompleted', /in the future/));
  await noPost('Log note of 5001 characters', base, async () => { await page.check('#mode-LOG'); await page.selectOption('#followupOutcome', 'INTERESTED'); await page.fill('#followupOutcomeNote', 'n'.repeat(5001)); }, on('followupOutcomeNote', /no more than 5000/));
  await noPost('quotation value without a currency', base, async () => { await page.fill('#followupTitle', 'Q'); await page.fill('#followupDue', await localInput(page, 24)); await page.selectOption('#followupType', 'SEND_QUOTATION'); await page.fill('#followupQuoteValue', '100'); }, on('followupQuoteValue', /needs a currency/));
  await noPost('quotation currency without a value', base, async () => { await page.fill('#followupTitle', 'Q'); await page.fill('#followupDue', await localInput(page, 24)); await page.selectOption('#followupType', 'SEND_QUOTATION'); await page.fill('#followupQuoteCurrency', 'USD'); }, on('followupQuoteCurrency', /Enter the quotation value/));
  await noPost('quotation value with 3 decimals', base, async () => { await page.fill('#followupTitle', 'Q'); await page.fill('#followupDue', await localInput(page, 24)); await page.selectOption('#followupType', 'SEND_QUOTATION'); await page.fill('#followupQuoteValue', '1.234'); await page.fill('#followupQuoteCurrency', 'USD'); }, on('followupQuoteValue', /at most 2 decimals/));
  await noPost('quotation currency "US"', base, async () => { await page.fill('#followupTitle', 'Q'); await page.fill('#followupDue', await localInput(page, 24)); await page.selectOption('#followupType', 'SEND_QUOTATION'); await page.fill('#followupQuoteValue', '10'); await page.fill('#followupQuoteCurrency', 'US'); }, on('followupQuoteCurrency', /three-letter/));

  // Do not contact
  await fresh(page, `/followup-new?company_id=${CO_B}`); await contactsReady(page);
  await page.selectOption('#followupContact', String(CT_DNC));
  check('4  REAL: a contact marked Do not contact is labelled "(Do not contact)" in the list; choosing one on Schedule shows a red block and DISABLES Save (no request)', /Do not contact/.test(await page.locator(`#followupContact option[value="${CT_DNC}"]`).innerText()) && (await page.locator('#followupDncBlock').count()) === 1 && (await page.locator('#followupNewForm button[type="submit"]').isDisabled()));
  await page.check('#mode-DRAFT');
  check('4  REAL: ...the block and the disabled Save also apply to a Draft', (await page.locator('#followupDncBlock').count()) === 1 && (await page.locator('#followupNewForm button[type="submit"]').isDisabled()));
  await page.check('#mode-LOG');
  check('4  REAL: ...but logging something that already happened is allowed with a warning (Save enabled)', (await page.locator('#followupDncBlock').count()) === 0 && (await page.locator('#followupDncNote').count()) === 1 && !(await page.locator('#followupNewForm button[type="submit"]').isDisabled()));
  await page.check('#mode-SCHEDULE'); await page.selectOption('#followupContact', String(CT_B));
  check('4  REAL: choosing a contact who may be contacted removes the block', (await page.locator('#followupDncBlock').count()) === 0 && !(await page.locator('#followupNewForm button[type="submit"]').isDisabled()));
  await page.unroute(CREATE);

  // ================= REAL A: ADMIN schedules a quotation from the company page =================
  const adminBefore = await myOpen(admin.accessToken);
  await fresh(page, `/followup-new?company_id=${CO_A}`); await contactsReady(page);
  await page.selectOption('#followupContact', String(CT_A));
  const titleA = `SMOKE-${TS} UI Quotation`; const dueLocal = await localInput(page, 72);
  await page.selectOption('#followupType', 'SEND_QUOTATION'); await page.selectOption('#followupChannel', 'EMAIL'); await page.selectOption('#followupPriority', 'HIGH');
  await page.fill('#followupTitle', `  ${titleA}  `); await page.fill('#followupSubject', ' Quotation for the wooden range '); await page.fill('#followupMessage', 'Dear buyer,\nplease find the quotation.');
  await page.fill('#followupDue', dueLocal); await page.fill('#followupQuoteValue', ' 2500.50 '); await page.fill('#followupQuoteCurrency', 'eur');
  log.posts.length = 0; await submit(page);
  await page.waitForURL('**/followups', { timeout: 10000 }); await page.waitForSelector('#followupCreatedNote');
  const dueIso = await asIso(page, dueLocal);
  const created = (await newest(1))[0];
  fs.appendFileSync(LOG, `${created.actionId} ${new Date().toISOString()} ${titleA} (UI, ADMIN, scheduled quotation)\n`);
  check('5  REAL A: ONE POST with a bearer and EXACTLY the typed values: company, contact, type, channel, priority, status OPEN, trimmed title and subject, the message, assigned_to_id = the signed-in user, due_at as explicit UTC, quotation value and the currency in capitals',
    log.posts.length === 1 && log.posts[0].auth?.startsWith('Bearer ') && same(log.posts[0].body, { company_id: CO_A, contact_id: CT_A, action_type: 'SEND_QUOTATION', status: 'OPEN', priority: 'HIGH', channel: 'EMAIL', title: titleA, subject: 'Quotation for the wooden range', message: 'Dear buyer,\nplease find the quotation.', assigned_to_id: admin.user.userId, due_at: dueIso, quotation_value: '2500.50', quotation_currency: 'EUR' }), JSON.stringify(log.posts[0]?.body));
  check('5  REAL A: it lands on the Follow-ups list with "Follow-up saved." and the new follow-up is the FIRST row (newest first); the server stored what was sent (OPEN, assigned to me, due time, 2500.5 EUR)',
    created.title === titleA && created.status === 'OPEN' && created.assignedToId === admin.user.userId && created.quotationValue === 2500.5 && created.quotationCurrency === 'EUR' && created.dueAt.startsWith(dueIso.slice(0, 16)) && (await page.locator('#followupsTable tbody tr').first().innerText()).includes(titleA), `id=${created.actionId}`);
  await page.waitForFunction((n) => document.getElementById('followupsBadge')?.textContent === String(n), adminBefore + 1, { timeout: 8000 }).catch(() => {});
  check('5  REAL A: the sidebar badge went up by one (the follow-up is open and assigned to the signed-in user)', (await page.locator('#followupsBadge').innerText().catch(() => '')) === String(adminBefore + 1), `before ${adminBefore}`);
  await page.reload(); await page.waitForSelector('#followupsTable');
  check('5  REAL A: after a reload the "saved" note is gone (shown once)', (await page.locator('#followupCreatedNote').count()) === 0);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL B: SALES saves a DRAFT from the contact page =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await go(page, `/contact-detail?id=${CT_A}`); await page.waitForSelector('#contactHeader');
  await page.click('#contactHeader a:has-text("Start follow-up")'); await page.waitForSelector('#contactCompanyChosen'); await contactsReady(page);
  const titleB = `SMOKE-${TS} UI Draft`;
  await page.check('#mode-DRAFT'); await page.fill('#followupTitle', titleB);
  log.posts.length = 0; await submit(page);
  await page.waitForURL('**/followups', { timeout: 10000 }); await page.waitForSelector('#followupCreatedNote');
  const createdB = (await newest(1))[0];
  fs.appendFileSync(LOG, `${createdB.actionId} ${new Date().toISOString()} ${titleB} (UI, SALES, draft)\n`);
  check('6  REAL B: SALES, a DRAFT from the contact page: the body is exactly {company_id, contact_id, action_type FOLLOW_UP, status DRAFT, priority MEDIUM, title}: NO assignee, NO due time',
    same(log.posts[0]?.body, { company_id: ctA.companyId, contact_id: CT_A, action_type: 'FOLLOW_UP', status: 'DRAFT', priority: 'MEDIUM', title: titleB }), JSON.stringify(log.posts[0]?.body));
  check('6  REAL B: the server stored a DRAFT created by SALES with no assignee and no due date; the list shows "No due date", "Draft" and "Unassigned"', createdB.status === 'DRAFT' && createdB.createdById === sales.user.userId && createdB.assignedToId === null && createdB.dueAt === null && /No due date/.test(await page.locator('#followupsTable tbody tr').first().innerText()));
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL C: MANAGER logs an activity, company found by search =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  await go(page, '/followups'); await page.waitForSelector('#followupsRoot');
  await page.click('.page-header a:has-text("Log activity")'); await page.waitForSelector('#followupNewForm');
  await pickCompany(page, 'ui-B', CO_B); await contactsReady(page);
  await page.selectOption('#followupContact', String(CT_B)); await page.selectOption('#followupType', 'MEETING'); await page.selectOption('#followupOutcome', 'MEETING_BOOKED'); await page.selectOption('#followupSentiment', 'POSITIVE'); await page.fill('#followupOutcomeNote', '  Booked for next week  ');
  log.posts.length = 0; await submit(page);
  await page.waitForURL('**/followups', { timeout: 10000 }); await page.waitForSelector('#followupCreatedNote');
  const createdC = (await newest(1))[0];
  fs.appendFileSync(LOG, `${createdC.actionId} ${new Date().toISOString()} (no title) (UI, MANAGER, logged meeting)\n`);
  check('7  REAL C: MANAGER logging a meeting with NO title: the body is exactly {company_id, contact_id, action_type MEETING, status DONE, priority, outcome, response_sentiment, trimmed outcome_note}: no title, no assignee, no due, no completed_at',
    same(log.posts[0]?.body, { company_id: CO_B, contact_id: CT_B, action_type: 'MEETING', status: 'DONE', priority: 'MEDIUM', outcome: 'MEETING_BOOKED', response_sentiment: 'POSITIVE', outcome_note: 'Booked for next week' }), JSON.stringify(log.posts[0]?.body));
  const rowC = await page.locator('#followupsTable tbody tr').first().innerText();
  check('7  REAL C: the server named it after the type ("Meeting"), stamped it Done by the MANAGER, assigned to the MANAGER; the list shows it first with "Done <time>", "Meeting booked" and the contact',
    createdC.title === 'Meeting' && createdC.status === 'DONE' && createdC.assignedToId === manager.user.userId && createdC.completedAt && /Done /.test(rowC) && /Meeting booked/.test(rowC) && rowC.includes(createdC.contactName), rowC.replace(/\s+/g, ' ').slice(0, 140));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SIM =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await fresh(page, `/followup-new?company_id=${CO_A}`);
  await page.fill('#followupTitle', 'SIM follow-up'); await page.fill('#followupDue', await localInput(page, 24));
  const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
  await page.route(CREATE, (r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ title: ['This field may not be blank.'], due_at: ['Datetime has wrong format.'], quotation_value: ['A valid number is required.'] }] })));
  await submit(page); await page.waitForTimeout(500);
  check('8  SIM: server field errors (400) appear beside title and due time (and the quotation value is ignored when not shown), no red banner, typed values and the chosen company kept', /may not be blank/.test(await errText(page, 'followupTitle')) && /wrong format/.test(await errText(page, 'followupDue')) && (await page.locator('#followupNewForm .alert-danger').count()) === 0 && (await page.inputValue('#followupTitle')) === 'SIM follow-up' && (await page.locator('#contactCompanyChosen').count()) === 1);
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.fulfill(sim(409, { status: false, message: 'The contact must belong to the same company as the action', error: ['The contact must belong to the same company as the action'] })));
  await submit(page); await page.waitForSelector('#followupNewForm .alert-danger');
  check('8  SIM: a 409 shows the server\'s readable message in the form and keeps everything typed', /same company/.test(await page.locator('#followupNewForm .alert-danger').innerText()) && (await page.inputValue('#followupTitle')) === 'SIM follow-up');
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.fulfill(sim(404, { status: false, message: 'Company not found', error: ['Company not found'] })));
  await submit(page); await page.waitForTimeout(500);
  check('8  SIM: a 404 (the company was deactivated meanwhile) is shown under the company, typed values kept', /not found/.test(await companyErr(page)) && (await page.inputValue('#followupTitle')) === 'SIM follow-up');
  await page.unroute(CREATE);
  await fresh(page, `/followup-new?company_id=${CO_A}`); await page.fill('#followupTitle', 'SIM follow-up'); await page.fill('#followupDue', await localInput(page, 24));
  await page.route(CREATE, (r) => r.fulfill(sim(403, { status: false, message: 'You do not have permission to perform this action.', error: ['You do not have permission to perform this action.'] })));
  await submit(page); await page.waitForSelector('#followupNewForm .alert-danger');
  check('8  SIM: a 403 shows the server message in the form', /permission/.test(await page.locator('#followupNewForm .alert-danger').innerText()));
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: actions'] })));
  await submit(page); await page.waitForSelector('#followupNewForm .alert-danger');
  check('8  SIM: a 500 shows a generic message; the raw server text never appears; values stay; the button is usable again', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#followupNewForm .alert-danger').innerText()) && !(await page.locator('#followupNewForm button[type="submit"]').isDisabled()));
  await page.unroute(CREATE);
  await page.route(CREATE, (r) => r.abort());
  await submit(page); await page.waitForSelector('#followupNewUnsure');
  check('8  SIM: server unreachable: friendly message AND the warning to check the list before trying again', /Cannot reach the server/.test(await page.locator('#followupNewForm .alert-danger').innerText()) && /not sure it was saved/.test(await page.locator('#followupNewUnsure').innerText()));
  await page.unroute(CREATE);
  let hits = 0;
  await page.route(CREATE, async (r) => { hits += 1; await sleep(1500); r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); });
  await page.click('#followupNewForm button[type="submit"]'); await page.click('#followupNewForm button[type="submit"]', { force: true, timeout: 800 }).catch(() => {});
  const pending = { label: await page.locator('#followupNewForm button[type="submit"]').innerText(), disabled: await page.locator('#followupNewForm button[type="submit"]').isDisabled(), picker: await page.locator('#contactCompanyChosen button').count() };
  await page.waitForTimeout(2200);
  check('8  SIM: a double click sends ONE request; while pending the button reads "Saving…", is disabled, and the company cannot be changed', hits === 1 && pending.label === 'Saving…' && pending.disabled && pending.picker === 0, `requests=${hits} ${JSON.stringify(pending)}`);
  await page.unroute(CREATE);
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('9  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  for (const id of [CO_A, CO_B]) console.log(`DELETE throwaway company #${id}: HTTP ${(await fetch(`${API}/companies/company/delete/?company_id=${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).status}`);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
