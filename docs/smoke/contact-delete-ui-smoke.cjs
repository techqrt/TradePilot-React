// UI smoke test for Delete contact (DELETE companies/contact/delete/?contact_id=<n>, a soft delete). Signs in as MANAGER and SALES.
// WRITES DATA and a deleted contact cannot be brought back through the API. The suite CREATES its own throwaway contacts ("SMOKE-<ts> delete-ui N" in the
// SMOKE companies 26/27, never company 14) and throwaway follow-ups linked to them, deletes ONLY those, sweeps what is left in a finally block, and checks
// that every contact and follow-up that existed BEFORE the run is unchanged. Ids go to $TP_SCRATCH/created-contacts.txt and created-actions.txt.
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
const DELETE_URL = '**/api/v1/companies/contact/delete/**';
const COUNT_URL = '**/api/v1/notes-actions/action/count/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const getContact = (id) => send(token, 'GET', `companies/contact/get/?contact_id=${id}`);
const getAction = (id) => send(token, 'GET', `notes-actions/action/get/?action_id=${id}`);
const allContacts = async () => (await send(token, 'GET', 'companies/contact/get_all/?page_num=1&limit=100&sort_by=contactId&sort_order=asc')).json.data;
const allActions = async () => (await send(token, 'GET', 'notes-actions/action/get_all/?page_num=1&limit=100&sort_by=actionId&sort_order=asc')).json.data;
const iso = (h) => new Date(Date.now() + h * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z');
const contacts = []; const actions = [];
async function makeContact(t, n, label, body) {
  const r = await send(t, 'POST', 'companies/contact/create/', { full_name: `SMOKE-${TS} delete-ui ${n}`, ...body });
  const id = r.json.data?.contactId; if (!id) throw new Error(`could not create ${label}: ${JSON.stringify(r.json)}`);
  contacts.push(id); fs.appendFileSync(`${SCRATCH}/created-contacts.txt`, `${id} ${new Date().toISOString()} ${label} (throwaway for the contact delete UI test)\n`); return r.json.data;
}
async function makeAction(t, label, body) {
  const r = await send(t, 'POST', 'notes-actions/action/create/', { action_type: 'CALL', title: `SMOKE-${TS} delete-ui ${label}`, ...body });
  const id = r.json.data?.actionId; if (!id) throw new Error(`could not create ${label}: ${JSON.stringify(r.json)}`);
  actions.push(id); fs.appendFileSync(`${SCRATCH}/created-actions.txt`, `${id} ${new Date().toISOString()} ${label} (throwaway for the contact delete UI test)\n`); return r.json.data;
}
function track(page) {
  const log = { dels: [], puts: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (r.method() === 'DELETE' && u.pathname.endsWith('/contact/delete/')) log.dels.push({ query: Object.fromEntries(u.searchParams), body: r.postData(), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
    if (r.method() === 'PUT') log.puts.push({ path: u.pathname, body: r.postData() });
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
  await go(page, `/contact-detail?id=${c.contactId}`);
  await page.waitForFunction((name) => document.querySelector('#contactHeader h1')?.textContent === name, c.fullName, { timeout: 8000 });
  await page.waitForFunction(() => !/Loading your profile|Checking whether/.test(`${document.getElementById('contactDeleteButton')?.title} ${document.getElementById('contactEditButton')?.title}`));
};
const confirmOpen = async (page) => { await page.click('#contactDeleteButton'); await page.waitForSelector('#contactDeleteConfirm'); await page.waitForFunction(() => !/Checking for linked/.test(document.getElementById('contactDeleteFollowups')?.textContent || '')); };
const linked = (page) => page.locator('#contactDeleteFollowups').innerText();
const yes = async (page) => { await page.click('#contactDeleteYes'); await page.waitForURL('**/contacts', { timeout: 10000 }); await page.waitForSelector('#contactsDeletedNote'); await page.waitForSelector('#contactsTable'); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const beforeC = await allContacts(); const beforeA = await allActions();
  console.log(`INFO  before the run: ${beforeC.totalCount} contacts, ${beforeA.totalCount} follow-ups (all must be unchanged at the end)`);
  const sweep = async () => {
    for (const id of actions) { const r = await send(token, 'DELETE', `notes-actions/action/delete/?action_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted throwaway follow-up #${id}`); }
    for (const id of contacts) { const r = await send(token, 'DELETE', `companies/contact/delete/?contact_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted leftover throwaway contact #${id}`); }
  };

  // Since 2026-12-11 (sample database): two throwaway companies stand in for main's #26 and #27 (B owned by SALES); deleted at the end.
  const makeCo = async (body) => (await send(token, 'POST', 'companies/company/create/', body)).json.data.companyId;
  const CO_A = await makeCo({ display_name: `SMOKE-${TS} contact-delete A` });
  const CO_B = await makeCo({ display_name: `SMOKE-${TS} contact-delete B`, owner_id: sales.user.userId });
  try {
    const D1 = await makeContact(manager.accessToken, 1, 'D1 MANAGER in A, with follow-ups', { company_id: CO_A, email: `smoke-${TS}-d1@example.com` });
    const D2 = await makeContact(sales.accessToken, 2, 'D2 SALES in A (SALES is the creator)', { company_id: CO_A });
    const D3 = await makeContact(manager.accessToken, 3, 'D3 MANAGER in B (SALES owns the company)', { company_id: CO_B });
    const D4 = await makeContact(manager.accessToken, 4, 'D4 Do not contact', { company_id: CO_B, do_not_contact: true });
    const D5 = await makeContact(manager.accessToken, 5, 'D5 race', { company_id: CO_A });
    const D6 = await makeContact(manager.accessToken, 6, 'D6 stand-in errors', { company_id: CO_A });
    const held = { company_id: CO_A, contact_id: D1.contactId, status: 'OPEN', assigned_to_id: manager.user.userId, due_at: iso(48) };
    const F1 = await makeAction(manager.accessToken, 'F1 open', held);
    const F2 = await makeAction(manager.accessToken, 'F2 draft', { company_id: CO_A, contact_id: D1.contactId });
    await makeAction(manager.accessToken, 'F3 done (not unfinished)', { company_id: CO_A, contact_id: D1.contactId, status: 'DONE', outcome: 'INTERESTED' });
    await makeAction(manager.accessToken, 'F4 one for D5', { company_id: CO_A, contact_id: D5.contactId });
    console.log(`INFO  throwaway contacts #${contacts.join(', #')}; follow-ups #${actions.join(', #')}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

    // control: with the contact alive, the status form does not block scheduling
    await go(page, `/followup-detail?id=${F2.actionId}`); await page.waitForSelector('#followupHeader');
    await page.waitForFunction(() => !document.getElementById('followupChangeStatus').disabled);
    await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm'); await page.check('#move-OPEN'); await page.waitForTimeout(900);
    check('0  REAL control: while the contact exists, "Open" on its draft follow-up is not blocked', (await page.locator('#followupStatusContactGone').count()) === 0 && !(await page.locator('#followupStatusForm button[type="submit"]').isDisabled()));

    // ================= the button and the confirmation =================
    await open(page, D1);
    check('1  REAL: MANAGER sees a red-outlined "Delete" next to "Edit"; it is enabled', !(await page.locator('#contactDeleteButton').isDisabled()) && /btn-outline-danger/.test(await page.locator('#contactDeleteButton').getAttribute('class')));
    log.dels.length = 0; await confirmOpen(page);
    const text = await page.locator('#contactDeleteConfirm').innerText();
    check('1  REAL: clicking Delete sends NOTHING; the confirmation names the contact and company and says it cannot be brought back; Edit and Delete are disabled meanwhile',
      log.dels.length === 0 && text.includes(D1.fullName) && text.includes(D1.companyName) && /cannot be brought back/.test(text) && (await page.locator('#contactDeleteButton').isDisabled()) && (await page.locator('#contactEditButton').isDisabled()));
    // Since step 1 (2026-12-07) an OPEN or IN-PROGRESS follow-up blocks the delete (server 409); drafts do not block, done ones do not count.
    check('1  REAL: the open follow-up BLOCKS it: "1 open or in-progress follow-up is linked", what to do, and "Yes, delete" disabled', /^1 open or in-progress follow-up is linked/.test(await linked(page)) && /cannot be deleted until it is finished, cancelled or given to someone else/.test(await linked(page)) && (await page.locator('#contactDeleteYes').isDisabled()), await linked(page));
    check('1  REAL: an ordinary contact gets no Do-not-contact warning', (await page.locator('#contactDeleteDnc').count()) === 0);
    await page.click('#contactDeleteConfirm button:has-text("Keep it")');
    check('1  REAL: "Keep it" closes it, sends nothing, and the contact is still on the server', log.dels.length === 0 && (await page.locator('#contactDeleteConfirm').count()) === 0 && (await getContact(D1.contactId)).status === 200);

    // ================= D1: delete, once its open follow-up is cancelled =================
    const cancelled = await send(manager.accessToken, 'PUT', 'notes-actions/action/update_status/', { action_id: F1.actionId, status: 'CANCELLED' });
    await page.reload(); await open(page, D1);
    await confirmOpen(page);
    check('1  REAL: after the open follow-up is cancelled (API), the confirmation no longer blocks and names the draft that stays', cancelled.status === 200 && /^No open or in-progress follow-ups are linked/.test(await linked(page)) && /1 draft is linked and will stay/.test(await linked(page)) && !(await page.locator('#contactDeleteYes').isDisabled()), await linked(page));
    log.dels.length = 0; await yes(page);
    check(`2  REAL D1: "Yes, delete" sends ONE DELETE to contact/delete/?contact_id=${D1.contactId} with a bearer token and NO body`, log.dels.length === 1 && log.dels[0].query.contact_id === String(D1.contactId) && Object.keys(log.dels[0].query).length === 1 && !log.dels[0].body && log.dels[0].bearer, JSON.stringify(log.dels));
    check('2  REAL D1: it lands on the Contacts list with "Contact deleted.", the name is gone from the list and the server answers 404', !(await page.locator('#contactsTable').innerText()).includes(D1.fullName) && (await getContact(D1.contactId)).status === 404);
    await page.reload(); await page.waitForSelector('#contactsTable');
    check('2  REAL D1: after a reload the "deleted" note is gone', (await page.locator('#contactsDeletedNote').count()) === 0);
    await go(page, `/company?id=${CO_A}`); await page.waitForSelector('#companyContacts [data-contact-id]');
    check('2  REAL D1: the company page\'s Contacts card no longer lists them', !(await page.locator('#companyContacts').innerText()).includes(D1.fullName));
    await go(page, `/contact-detail?id=${D1.contactId}`); await page.waitForSelector('#contactNotice');
    check('2  REAL D1: their old link says the contact was not found (no red alert)', /was not found/.test(await page.locator('#contactNotice').innerText()) && (await page.locator('.alert-danger').count()) === 0);

    // ================= what happens to the linked follow-ups =================
    await go(page, `/followup-detail?id=${F1.actionId}`); await page.waitForSelector('#followupHeader');
    check('3  REAL: the cancelled follow-up still exists and still shows the name', (await getAction(F1.actionId)).json.data.status === 'CANCELLED' && (await page.locator('#followupHeader').innerText()).includes(D1.fullName) && (await page.locator('#followupStatus').innerText()) === 'Cancelled');
    await go(page, `/followup-detail?id=${F2.actionId}`); await page.waitForSelector('#followupHeader');
    await page.waitForFunction(() => !document.getElementById('followupChangeStatus').disabled);
    await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm'); log.puts.length = 0; await page.check('#move-OPEN'); await page.waitForSelector('#followupStatusContactGone');
    check('3  REAL: scheduling its draft follow-up is now BLOCKED with "Contact deleted" and Save is disabled', /cannot be checked for Do not contact/.test(await page.locator('#followupStatusContactGone').innerText()) && (await page.locator('#followupStatusForm button[type="submit"]').isDisabled()) && log.puts.length === 0);
    await page.check('#move-CANCELLED');
    check('3  REAL: cancelling it is still allowed (no block, Save enabled); nothing was sent', (await page.locator('#followupStatusContactGone').count()) === 0 && !(await page.locator('#followupStatusForm button[type="submit"]').isDisabled()) && log.puts.length === 0);
    await page.click('#followupStatusForm button:has-text("Cancel")');
    await page.click('#followupEdit'); await page.waitForSelector('#followupEditForm');
    await page.waitForFunction(() => !/Loading contacts/.test(document.getElementById('followupEditContact')?.closest('div')?.textContent || ''));
    const kept = await page.$eval('#followupEditContact', (s) => ({ value: s.value, label: s.selectedOptions[0]?.textContent }));
    await page.fill('#followupEditSubject', 'kept after delete'); log.puts.length = 0; await page.click('#followupEditForm button[type="submit"]'); await page.waitForSelector('#followupUpdatedNote');
    const sent = JSON.parse(log.puts[0].body);
    check('3  REAL: editing it still works: the deleted contact stays selected, only the subject is sent, and the link is kept', kept.value === String(D1.contactId) && kept.label === D1.fullName && log.puts.length === 1 && JSON.stringify(Object.keys(sent).filter((k) => k !== 'expected_updated_at').sort()) === '["action_id","subject"]' && (await getAction(F2.actionId)).json.data.contactId === D1.contactId, JSON.stringify(sent));

    // ================= D4: Do not contact =================
    await open(page, D4); await confirmOpen(page);
    check('4  REAL D4: a Do-not-contact contact gets the red warning that deleting removes it, and "No open or in-progress follow-ups"', /could be added again without it/.test(await page.locator('#contactDeleteDnc').innerText()) && /^No open or in-progress follow-ups are linked/.test(await linked(page)));
    log.dels.length = 0; await yes(page);
    check('4  REAL D4: it is deleted (one DELETE, 404 afterwards)', log.dels.length === 1 && (await getContact(D4.contactId)).status === 404);

    // ================= D5: someone else deletes it first =================
    await open(page, D5); await confirmOpen(page);
    check('5  REAL D5: one linked draft reads in the singular and does not block', /1 draft is linked and will stay/.test(await linked(page)) && !(await page.locator('#contactDeleteYes').isDisabled()), await linked(page));
    await send(token, 'DELETE', `companies/contact/delete/?contact_id=${D5.contactId}`);
    log.dels.length = 0; await page.click('#contactDeleteYes'); await page.waitForSelector('#contactDeleteGone');
    check('5  REAL D5: when someone else deleted it first the confirmation says it is already gone (no red error), links back, and disables the delete button', /already gone/.test(await page.locator('#contactDeleteGone').innerText()) && (await page.locator('#contactDeleteYes').isDisabled()) && (await page.locator('#contactDeleteGone a[href="/contacts"]').count()) === 1 && (await page.locator('.alert-danger').count()) === 0 && log.dels.length === 1);

    // ================= SIM (no delete request reaches the server) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(DELETE_URL, (r) => r.abort());
    const withDelete = async (handler, fn) => { await page.route(DELETE_URL, handler); try { await fn(); } finally { await page.unroute(DELETE_URL, handler); } };
    await open(page, D6); await confirmOpen(page);
    const alert = '#contactDeleteConfirm .alert-danger';
    await withDelete((r) => r.fulfill(sim(403, { status: false, message: 'Only the person who created this record, a manager or an admin can do this', error: ['Only the person who created this record, a manager or an admin can do this'] })), async () => {
      await page.click('#contactDeleteYes'); await page.waitForSelector(alert);
      check('6  SIM: a 403 shows the server\'s readable message; the confirmation stays open', /Only the person who created this record/.test(await page.locator(alert).innerText()) && (await page.locator('#contactHeader').count()) === 1);
    });
    await withDelete((r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: contacts'] })), async () => {
      await page.click('#contactDeleteYes'); await page.waitForFunction(() => /Something went wrong/.test(document.querySelector('#contactDeleteConfirm .alert-danger')?.textContent || ''));
      check('6  SIM: a 500 shows a generic message, never the raw server text, and the button works again', !/no such table/.test(await page.content()) && !(await page.locator('#contactDeleteYes').isDisabled()));
    });
    await page.click('#contactDeleteYes'); await page.waitForFunction(() => /Cannot reach the server/.test(document.querySelector('#contactDeleteConfirm .alert-danger')?.textContent || ''));
    check('6  SIM: server unreachable: friendly message', true);
    let hits = 0;
    await withDelete(async (r) => { hits += 1; await sleep(1500); await r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); }, async () => {
      await page.click('#contactDeleteYes'); await page.click('#contactDeleteYes', { force: true, timeout: 800 }).catch(() => {});
      const pending = { label: await page.locator('#contactDeleteYes').innerText(), disabled: await page.locator('#contactDeleteYes').isDisabled(), keep: await page.locator('#contactDeleteConfirm button:has-text("Keep it")').isDisabled() };
      await page.waitForTimeout(2200);
      check('6  SIM: a double click sends ONE request; while pending the button reads "Deleting…" and both buttons are disabled', hits === 1 && pending.label === 'Deleting…' && pending.disabled && pending.keep, `requests=${hits} ${JSON.stringify(pending)}`);
    });
    await page.click('#contactDeleteConfirm button:has-text("Keep it")');
    const onlyContactCount = (handler) => (r) => (new URL(r.request().url()).searchParams.has('contact_id') ? handler(r) : r.continue());
    const slow = onlyContactCount(async (r) => { await sleep(1500); await r.continue(); });
    await page.route(COUNT_URL, slow); await page.click('#contactDeleteButton'); await page.waitForSelector('#contactDeleteConfirm');
    const checking = { text: await linked(page), disabled: await page.locator('#contactDeleteYes').isDisabled() };
    await page.waitForFunction(() => /No open or in-progress/.test(document.getElementById('contactDeleteFollowups').textContent));
    check('7  SIM: while linked follow-ups are being counted it says so and "Yes, delete" waits', /Checking for linked/.test(checking.text) && checking.disabled && !(await page.locator('#contactDeleteYes').isDisabled()));
    await page.unroute(COUNT_URL, slow); await page.click('#contactDeleteConfirm button:has-text("Keep it")');
    for (const [label, reply] of [['a 500', sim(500, { status: false, message: 'Server Error', error: ['secret detail'] })], ['a malformed answer', sim(200, { status: true, message: 'ok', data: {} })]]) {
      const handler = onlyContactCount((r) => r.fulfill(reply));
      await page.route(COUNT_URL, handler); await confirmOpen(page);
      check(`7  SIM: ${label} from the count says it could not check (never "none"), and deleting stays possible`, /^Could not check for linked follow-ups/.test(await linked(page)) && !/secret detail/.test(await page.content()) && !(await page.locator('#contactDeleteYes').isDisabled()), await linked(page));
      await page.unroute(COUNT_URL, handler); await page.click('#contactDeleteConfirm button:has-text("Keep it")');
    }
    check('7  REAL: after all the stand-ins the contact was never deleted', (await getContact(D6.contactId)).status === 200);
    consoleAll.push(...log.console); await ctx.close();

    // ================= REAL: SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, D3);
    check('8  REAL D3: SALES owns the company but did not add the contact: "Edit" is enabled, "Delete" is DISABLED and says who may', !(await page.locator('#contactEditButton').isDisabled()) && (await page.locator('#contactDeleteButton').isDisabled()) && /Only the person who added this contact, a manager or an admin/.test(await page.locator('#contactDeleteButton').getAttribute('title')));
    await open(page, D6);
    check('8  REAL D6: SALES, neither creator nor owner: "Delete" is disabled', await page.locator('#contactDeleteButton').isDisabled());
    await open(page, D2); await confirmOpen(page); log.dels.length = 0; await yes(page);
    check('8  REAL D2: SALES deletes a contact they added: one DELETE, the note shows, 404 afterwards', log.dels.length === 1 && log.dels[0].query.contact_id === String(D2.contactId) && (await getContact(D2.contactId)).status === 404);
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    await sweep();
    for (const id of [CO_A, CO_B]) console.log(`DELETE throwaway company #${id}: HTTP ${(await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`)).status}`);
  }

  const afterC = await allContacts(); const afterA = await allActions();
  check(`9  every contact (${beforeC.totalCount}) and follow-up (${beforeA.totalCount}) that existed before the run is IDENTICAL afterwards`, JSON.stringify(afterC.data) === JSON.stringify(beforeC.data) && JSON.stringify(afterA.data) === JSON.stringify(beforeA.data), `${afterC.totalCount} contacts, ${afterA.totalCount} follow-ups now`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((p) => p && l.includes(p)));
  check('10 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
