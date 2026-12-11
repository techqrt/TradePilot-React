// UI smoke test for Delete company (DELETE companies/company/delete/?company_id=<n>, a soft delete, MANAGER or ADMIN). Signs in as MANAGER and SALES.
// WRITES DATA and a deleted company (with its contacts and follow-ups) cannot be brought back through the API. The suite CREATES its own throwaway
// companies ("SMOKE-<ts> company-delete-ui N") with throwaway contacts and follow-ups, deletes ONLY those, sweeps what is left in a finally block, and
// checks that every company, contact and follow-up that existed BEFORE the run is unchanged. Ids go to $TP_SCRATCH/created-{companies,contacts,actions}.txt.
// SIM = a labelled stand-in (every delete request is intercepted there and never reaches the server): UI logic only, NOT the server.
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
const DELETE_URL = '**/api/v1/companies/company/delete/**';
const COUNT_URL = '**/api/v1/notes-actions/action/count/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const getCompany = (id) => send(token, 'GET', `companies/company/get/?company_id=${id}`);
const everything = async () => {
  const list = async (path, key) => (await send(token, 'GET', `${path}?page_num=1&limit=100&sort_by=${key}&sort_order=asc`)).json.data;
  return { companies: await list('companies/company/get_all/', 'companyId'), contacts: await list('companies/contact/get_all/', 'contactId'), actions: await list('notes-actions/action/get_all/', 'actionId') };
};
const iso = (h) => new Date(Date.now() + h * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z');
const companies = []; const actions = [];
const logId = (file, id, label) => fs.appendFileSync(`${SCRATCH}/${file}`, `${id} ${new Date().toISOString()} ${label} (throwaway for the company delete UI test)\n`);
async function make(t, path, key, file, label, body) {
  const r = await send(t, 'POST', path, body);
  const id = r.json.data?.[key]; if (!id) throw new Error(`could not create ${label}: ${JSON.stringify(r.json)}`);
  logId(file, id, label); return r.json.data;
}
const makeCompany = async (t, n, label, body = {}) => { const c = await make(t, 'companies/company/create/', 'companyId', 'created-companies.txt', label, { display_name: `SMOKE-${TS} company-delete-ui ${n}`, ...body }); companies.push(c.companyId); return c; };
const makeContact = (n, label, body) => make(token, 'companies/contact/create/', 'contactId', 'created-contacts.txt', label, { full_name: `SMOKE-${TS} company-delete-ui person ${n}`, ...body });
const makeAction = async (label, body) => { const a = await make(token, 'notes-actions/action/create/', 'actionId', 'created-actions.txt', label, { action_type: 'CALL', title: `SMOKE-${TS} company-delete-ui ${label}`, ...body }); actions.push(a.actionId); return a; };
function track(page) {
  const log = { dels: [], reads: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (r.method() === 'DELETE') log.dels.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), body: r.postData(), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
    if (r.method() === 'GET' && u.searchParams.has('company_id') && /contact\/get_all|action\/count/.test(u.pathname)) log.reads.push(`${u.pathname}?${u.searchParams}`);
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
const open = async (page, c) => {
  await go(page, `/company?id=${c.companyId}`);
  await page.waitForFunction((name) => document.querySelector('#companyHeader h1')?.textContent === name, c.displayName, { timeout: 8000 });
  await page.waitForFunction(() => document.getElementById('companyDeleteButton')?.title !== 'Loading your profile…');
};
const confirmOpen = async (page) => { await page.click('#companyDeleteButton'); await page.waitForSelector('#companyDeleteConfirm'); await page.waitForFunction(() => !/Checking its contacts/.test(document.getElementById('companyDeleteAttached')?.textContent || '')); };
const attached = (page) => page.locator('#companyDeleteAttached').innerText();
const yes = async (page) => { await page.click('#companyDeleteYes'); await page.waitForURL('**/companies', { timeout: 10000 }); await page.waitForSelector('#companiesDeletedNote'); await page.waitForSelector('#companiesTable'); };
const badge = async (page) => { await page.waitForTimeout(900); return (await page.locator('#followupsBadge').count()) ? Number(await page.locator('#followupsBadge').innerText()) : 0; };
const search = async (page, path, labelText, term) => { await go(page, path); await page.fill(`input[aria-label="${labelText}"]`, term); await page.waitForTimeout(1300); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const before = await everything();
  console.log(`INFO  before the run: ${before.companies.totalCount} companies, ${before.contacts.totalCount} contacts, ${before.actions.totalCount} follow-ups (all must be unchanged at the end)`);
  const sweep = async () => {
    for (const id of actions) { const r = await send(token, 'DELETE', `notes-actions/action/delete/?action_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted leftover throwaway follow-up #${id}`); }
    for (const id of companies) { const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted leftover throwaway company #${id}`); }
  };

  try {
    const U1 = await makeCompany(token, 1, 'U1 with contacts and follow-ups', { owner_id: manager.user.userId, primary_domain: `smoke-${TS}-u1.example.com` });
    const U2 = await makeCompany(token, 2, 'U2 empty');
    const U3 = await makeCompany(token, 3, 'U3 race');
    const U4 = await makeCompany(token, 4, 'U4 stand-in errors');
    const U5 = await makeCompany(sales.accessToken, 5, 'U5 created and owned by SALES', { owner_id: sales.user.userId });
    const K1 = await makeContact(1, 'U1 contact', { company_id: U1.companyId });
    await makeContact(2, 'U1 Do-not-contact', { company_id: U1.companyId, do_not_contact: true });
    const F1 = await makeAction('F1 open overdue', { company_id: U1.companyId, contact_id: K1.contactId, status: 'OPEN', assigned_to_id: manager.user.userId, due_at: iso(-2) });
    await makeAction('F2 draft', { company_id: U1.companyId });
    await makeAction('F3 done', { company_id: U1.companyId, status: 'DONE', outcome: 'INTERESTED' });
    console.log(`INFO  throwaway companies #${companies.join(', #')}; follow-ups #${actions.join(', #')}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

    // ================= the button and the confirmation =================
    await open(page, U1);
    const badgeBefore = await badge(page);
    check('1  REAL: MANAGER sees a red-outlined "Delete" next to "Edit"; it is enabled', !(await page.locator('#companyDeleteButton').isDisabled()) && /btn-outline-danger/.test(await page.locator('#companyDeleteButton').getAttribute('class')));
    log.dels.length = 0; log.reads.length = 0; await confirmOpen(page);
    const text = await page.locator('#companyDeleteConfirm').innerText();
    check('1  REAL: clicking Delete sends NOTHING; the confirmation names the company and says it can be undone right after (since step 1, 2026-12-07: restore); Edit and Delete are disabled meanwhile',
      log.dels.length === 0 && text.includes(U1.displayName) && text.includes(U1.primaryDomain) && /can undo the delete right after it/.test(text) && (await page.locator('#companyDeleteButton').isDisabled()) && (await page.locator('#companyEditButton').isDisabled()));
    check('1  REAL: it says what goes with it, from the server: 2 contacts and 3 follow-ups (2 unfinished)', /^2 contacts and 3 follow-ups will disappear with it \(2 of the follow-ups unfinished/.test(await attached(page)), await attached(page));
    check('1  REAL: it warns that 1 contact is marked Do not contact', /^1 contact marked Do not contact\./.test(await page.locator('#companyDeleteDnc').innerText()) && /those warnings are hidden too|that warning is hidden too/.test(await page.locator('#companyDeleteDnc').innerText()));
    check('1  REAL: all three counts were asked for THIS company only', log.reads.filter((r) => r.includes(`company_id=${U1.companyId}`) && /limit=1|action\/count/.test(r)).length >= 3 && log.reads.some((r) => /filter_key=doNotContact&filter_value=true/.test(r)), String(log.reads.length));
    await page.screenshot({ path: `${SCRATCH}/company-delete-desktop.png`, fullPage: false });
    await page.setViewportSize({ width: 375, height: 800 });
    const overflow = await page.evaluate(() => { const box = document.getElementById('companyDeleteConfirm').getBoundingClientRect(); return { right: Math.round(box.right), width: window.innerWidth }; });
    await page.locator('#companyDeleteConfirm').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SCRATCH}/company-delete-mobile.png` });
    check('1  REAL: at 375px the confirmation fits the screen', overflow.right <= overflow.width, JSON.stringify(overflow));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.click('#companyDeleteConfirm button:has-text("Keep it")');
    check('1  REAL: "Keep it" closes it, sends nothing, and the company is still on the server', log.dels.length === 0 && (await page.locator('#companyDeleteConfirm').count()) === 0 && (await getCompany(U1.companyId)).status === 200);

    // ================= U1: delete =================
    await confirmOpen(page); log.dels.length = 0; await yes(page);
    check(`2  REAL U1: "Yes, delete" sends ONE DELETE to company/delete/?company_id=${U1.companyId} with a bearer token and NO body`, log.dels.length === 1 && log.dels[0].path.endsWith('/company/delete/') && log.dels[0].query.company_id === String(U1.companyId) && Object.keys(log.dels[0].query).length === 1 && !log.dels[0].body && log.dels[0].bearer, JSON.stringify(log.dels));
    check('2  REAL U1: it lands on the Companies list with "Company deleted.", the name is gone from the list and the server answers 404', !(await page.locator('#companiesTable').innerText()).includes(U1.displayName) && (await getCompany(U1.companyId)).status === 404);
    const badgeAfter = await badge(page);
    check('2  REAL U1: the sidebar Follow-ups badge drops by the 1 unfinished open follow-up that was mine', badgeBefore - badgeAfter === 1, `${badgeBefore} -> ${badgeAfter}`);
    await page.reload(); await page.waitForSelector('#companiesTable');
    check('2  REAL U1: after a reload the "deleted" note is gone', (await page.locator('#companiesDeletedNote').count()) === 0);

    // ================= what the user finds afterwards =================
    await go(page, `/company?id=${U1.companyId}`); await page.waitForSelector('#companyNotice');
    check('3  REAL: the old company link says it was not found (no red alert) and shows none of the sections', /was not found/.test(await page.locator('#companyNotice').innerText()) && (await page.locator('.alert-danger').count()) === 0 && (await page.locator('#companySections').isHidden()));
    await go(page, `/contact-detail?id=${K1.contactId}`); await page.waitForSelector('#contactNotice');
    check('3  REAL: its contact\'s link says the contact was not found', /was not found/.test(await page.locator('#contactNotice').innerText()));
    await go(page, `/followup-detail?id=${F1.actionId}`); await page.waitForSelector('#followupNotice');
    check('3  REAL: its follow-up\'s link says the follow-up was not found', /was not found/.test(await page.locator('#followupNotice').innerText()));
    await search(page, '/contacts', 'Search contacts', `SMOKE-${TS} company-delete-ui person`); await page.waitForSelector('#contactsEmpty');
    await search(page, '/followups', 'Search follow-ups', `SMOKE-${TS} company-delete-ui`); await page.waitForSelector('#followupsEmpty');
    check('3  REAL: searching the Contacts and Follow-ups lists finds none of its records', true);

    // ================= U2: nothing attached =================
    await open(page, U2); await confirmOpen(page);
    check('4  REAL U2: an empty company says it has no contacts or follow-ups, with no Do-not-contact warning', (await attached(page)) === 'It has no contacts or follow-ups.' && (await page.locator('#companyDeleteDnc').count()) === 0);
    log.dels.length = 0; await yes(page);
    check('4  REAL U2: it is deleted (one DELETE, 404 afterwards)', log.dels.length === 1 && (await getCompany(U2.companyId)).status === 404);

    // ================= U3: someone else deletes it first =================
    await open(page, U3); await confirmOpen(page);
    await send(token, 'DELETE', `companies/company/delete/?company_id=${U3.companyId}`);
    log.dels.length = 0; await page.click('#companyDeleteYes'); await page.waitForSelector('#companyDeleteGone');
    check('5  REAL U3: when someone else deleted it first the confirmation says it is already gone (no red error), links back, and disables the delete button', /already gone/.test(await page.locator('#companyDeleteGone').innerText()) && (await page.locator('#companyDeleteYes').isDisabled()) && (await page.locator('#companyDeleteGone a[href="/companies"]').count()) === 1 && (await page.locator('#companyDeleteConfirm .alert-danger').count()) === 0 && log.dels.length === 1);

    // ================= SIM (no delete request reaches the server) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(DELETE_URL, (r) => r.abort());
    const withDelete = async (handler, fn) => { await page.route(DELETE_URL, handler); try { await fn(); } finally { await page.unroute(DELETE_URL, handler); } };
    await open(page, U4); await confirmOpen(page);
    const alert = '#companyDeleteConfirm .alert-danger';
    await withDelete((r) => r.fulfill(sim(403, { status: false, message: 'Forbidden access', error: ['You do not have permission to perform this action.'] })), async () => {
      await page.click('#companyDeleteYes'); await page.waitForSelector(alert);
      check('6  SIM: a 403 shows the server\'s readable message; the confirmation stays open', /You do not have permission/.test(await page.locator(alert).innerText()) && (await page.locator('#companyHeader').count()) === 1);
    });
    await withDelete((r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: companies'] })), async () => {
      await page.click('#companyDeleteYes'); await page.waitForFunction(() => /Something went wrong/.test(document.querySelector('#companyDeleteConfirm .alert-danger')?.textContent || ''));
      check('6  SIM: a 500 shows a generic message, never the raw server text, and the button works again', !/no such table/.test(await page.content()) && !(await page.locator('#companyDeleteYes').isDisabled()));
    });
    await page.click('#companyDeleteYes'); await page.waitForFunction(() => /Cannot reach the server/.test(document.querySelector('#companyDeleteConfirm .alert-danger')?.textContent || ''));
    check('6  SIM: server unreachable: friendly message', true);
    let hits = 0;
    await withDelete(async (r) => { hits += 1; await sleep(1500); await r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); }, async () => {
      await page.click('#companyDeleteYes'); await page.click('#companyDeleteYes', { force: true, timeout: 800 }).catch(() => {});
      const pending = { label: await page.locator('#companyDeleteYes').innerText(), disabled: await page.locator('#companyDeleteYes').isDisabled(), keep: await page.locator('#companyDeleteConfirm button:has-text("Keep it")').isDisabled() };
      await page.waitForTimeout(2200);
      check('6  SIM: a double click sends ONE request; while pending the button reads "Deleting…" and both buttons are disabled', hits === 1 && pending.label === 'Deleting…' && pending.disabled && pending.keep, `requests=${hits} ${JSON.stringify(pending)}`);
    });
    await page.click('#companyDeleteConfirm button:has-text("Keep it")');
    const onlyCompanyCount = (handler) => (r) => (new URL(r.request().url()).searchParams.has('company_id') ? handler(r) : r.continue());
    const slow = onlyCompanyCount(async (r) => { await sleep(1500); await r.continue(); });
    await page.route(COUNT_URL, slow); await page.click('#companyDeleteButton'); await page.waitForSelector('#companyDeleteConfirm');
    const checking = { text: await attached(page), disabled: await page.locator('#companyDeleteYes').isDisabled() };
    await page.waitForFunction(() => /It has no contacts/.test(document.getElementById('companyDeleteAttached').textContent));
    check('7  SIM: while its records are being counted it says so and "Yes, delete" waits', /Checking its contacts/.test(checking.text) && checking.disabled && !(await page.locator('#companyDeleteYes').isDisabled()));
    await page.unroute(COUNT_URL, slow); await page.click('#companyDeleteConfirm button:has-text("Keep it")');
    for (const [label, reply] of [['a 500', sim(500, { status: false, message: 'Server Error', error: ['secret detail'] })], ['a malformed answer', sim(200, { status: true, message: 'ok', data: {} })]]) {
      const handler = onlyCompanyCount((r) => r.fulfill(reply));
      await page.route(COUNT_URL, handler); await confirmOpen(page);
      check(`7  SIM: ${label} from a count says it could not check (never "none"), and deleting stays possible`, /^Could not check its contacts and follow-ups/.test(await attached(page)) && !/secret detail/.test(await page.content()) && !(await page.locator('#companyDeleteYes').isDisabled()), await attached(page));
      await page.unroute(COUNT_URL, handler); await page.click('#companyDeleteConfirm button:has-text("Keep it")');
    }
    check('7  REAL: after all the stand-ins the company was never deleted', (await getCompany(U4.companyId)).status === 200);
    consoleAll.push(...log.console); await ctx.close();

    // ================= REAL: SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, U5);
    check('8  REAL U5: SALES created and owns it: "Edit" is enabled, "Delete" is DISABLED and says who may', !(await page.locator('#companyEditButton').isDisabled()) && (await page.locator('#companyDeleteButton').isDisabled()) && (await page.locator('#companyDeleteButton').getAttribute('title')) === 'Only a manager or an admin can delete a company.');
    await page.click('#companyDeleteButton', { force: true, timeout: 800 }).catch(() => {});
    check('8  REAL U5: clicking the disabled button opens nothing and sends nothing', (await page.locator('#companyDeleteConfirm').count()) === 0 && log.dels.length === 0 && (await getCompany(U5.companyId)).status === 200);
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    await sweep();
  }

  const after = await everything();
  for (const kind of ['companies', 'contacts', 'actions']) {
    check(`9  every one of the ${before[kind].totalCount} ${kind} that existed before the run is IDENTICAL afterwards`, JSON.stringify(after[kind].data) === JSON.stringify(before[kind].data), `${after[kind].totalCount} now`);
  }
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((p) => p && l.includes(p)));
  check('10 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
