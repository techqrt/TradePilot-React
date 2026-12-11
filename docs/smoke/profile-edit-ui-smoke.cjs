// UI smoke test for editing the sales-owned profile fields (PUT profile/field/update/). Signs in as MANAGER and SALES.
// WRITES DATA: every saved value stays in the server's history. The suite CREATES its own throwaway companies ("SMOKE-<ts> profile-edit-ui N") and
// writes only there. It deletes them all in a finally block EXCEPT the one marked KEEP, which stays active with filled fields for the owner to look at
// (it is deleted too if any check fails, or when KEEP=no is set). Companies and profiles that existed before the run are compared afterwards. Ids go to
// $TP_SCRATCH/created-companies.txt. SIM = a labelled stand-in (every update request is intercepted there and never reaches the server): UI logic only.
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
const UPDATE_URL = '**/api/v1/profile/field/update/**';
const COMPANY_URL = '**/api/v1/companies/company/get/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';
// Since 2026-12-11 (list A item 1) every sales-owned field a person may fill is editable: one value of TEXT, LONG_TEXT, NUMBER, DECIMAL, DATE
// or ENUM, or a LIST. Sales Owner is the company's owner and is changed on the company. The set is read from the server, not fixed.
const editableKeys = (profile) => profile.modules.flatMap((m) => m.fields).filter((f) => f.ownerType === 'SALES' && f.allowUserEntry === true && f.fieldKey !== 'internal.sales_owner'
  && ((f.cardinality === 'ONE' && ['TEXT', 'LONG_TEXT', 'NUMBER', 'DECIMAL', 'DATE', 'ENUM'].includes(f.dataType)) || (f.dataType === 'LIST' && f.cardinality === 'MANY'))).map((f) => f.fieldKey);
let EDITABLE = [];
const K = (name) => `internal.${name}`;

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const profileOf = async (id) => (await send(token, 'GET', `profile/get/?company_id=${id}`)).json.data;
const serverField = async (id, key) => (await profileOf(id)).modules.flatMap((m) => m.fields).find((f) => f.fieldKey === key);
const companyList = async () => (await send(token, 'GET', 'companies/company/get_all/?page_num=1&limit=100&sort_by=companyId&sort_order=asc')).json.data.data;
const companies = [];
async function makeCompany(t, n, label, body = {}) {
  const r = await send(t, 'POST', 'companies/company/create/', { display_name: `SMOKE-${TS} profile-edit-ui ${n}`, ...body });
  const c = r.json.data; if (!c?.companyId) throw new Error(`could not create ${label}: ${JSON.stringify(r.json)}`);
  companies.push(c.companyId); fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${c.companyId} ${new Date().toISOString()} ${label} (profile edit UI test)\n`); return c;
}
function track(page) {
  const log = { puts: [], console: [] };
  page.on('request', (r) => { if (r.method() === 'PUT') log.puts.push({ path: new URL(r.url()).pathname, body: r.postData(), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) }); });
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
  await page.waitForSelector('#companyProfile [data-edit-field]');
  await page.waitForFunction(() => !/Checking whether/.test(document.querySelector('#companyProfile [data-edit-field]').title));
};
const card = (key) => `#companyProfile [data-field-key="${key}"]`;
const editButton = (key) => `[data-edit-field="${key}"]`;
const start = async (page, key) => { await page.click(editButton(key)); await page.waitForSelector(`${card(key)} #profileEditForm`); };
const shown = (page, key) => page.locator(`${card(key)} .field-value`).innerText();
// The stage is a dropdown of the seven stages since step 5 (2026-12-07): choose it instead of typing.
const type = async (page, text) => ((await page.$eval('#profileEditValue', (box) => box.tagName)) === 'SELECT' ? page.selectOption('#profileEditValue', text) : page.fill('#profileEditValue', text));
const saveDisabled = (page) => page.locator('#profileEditSave').isDisabled();
const problem = (page) => page.locator('#profileEditHelp [role="alert"]').innerText();
const saveOk = async (page, key) => { await page.click('#profileEditSave'); await page.waitForSelector(`${card(key)} .profile-saved`, { timeout: 8000 }); };
const set = async (page, key, text) => { await start(page, key); await type(page, text); await saveOk(page, key); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const before = await companyList();
  const beforeProfiles = []; for (const c of before) beforeProfiles.push(await profileOf(c.companyId));
  console.log(`INFO  before the run: ${before.length} companies (their records and profiles must be unchanged at the end)`);
  let keep = null;

  try {
    const P1 = await makeCompany(token, 1, 'P1 MANAGER created and owns', { owner_id: manager.user.userId });
    const P2 = await makeCompany(sales.accessToken, 2, 'P2 SALES created, MANAGER owns', { owner_id: manager.user.userId });
    const P3 = await makeCompany(token, '3 KEEP', 'P3 KEEP: MANAGER created, SALES owns', { owner_id: sales.user.userId });
    const P4 = await makeCompany(token, 4, 'P4 deleted while editing', { owner_id: manager.user.userId });
    console.log(`INFO  throwaway companies #${companies.join(', #')} (KEEP is #${P3.companyId})`);
    EDITABLE = editableKeys(await profileOf(P1.companyId));
    console.log(`INFO  ${EDITABLE.length} editable sales fields in this dictionary`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

    // ================= where the buttons are =================
    await open(page, P1);
    const buttons = await page.$$eval('#companyProfile [data-edit-field]', (list) => list.map((b) => b.dataset.editField));
    check('1  REAL: exactly the editable sales-owned fields have an Edit button (not Sales Owner, no research field), all enabled for a manager', JSON.stringify([...buttons].sort()) === JSON.stringify([...EDITABLE].sort()) && (await page.locator('#companyProfile [data-edit-field]:disabled').count()) === 0, `${buttons.length}`);
    check('1  REAL: the card no longer says values cannot be edited', /Only the fields the sales team fills in have an Edit button/.test(await page.locator('#companyProfile').innerText()) && !/cannot be edited/.test(await page.locator('#companyProfile').innerText()));

    // ================= open and close =================
    const po = K('po_status');
    await start(page, po);
    check('2  REAL: Edit opens one box in that card, empty, Save disabled; every other Edit button is disabled; nothing sent', (await page.locator('#profileEditForm').count()) === 1 && (await page.inputValue('#profileEditValue')) === '' && (await saveDisabled(page)) && (await page.locator('#companyProfile [data-edit-field]:not([disabled])').count()) === 0 && log.puts.length === 0);
    const look = await page.$eval('#profileEditSave', (b) => ({ background: getComputedStyle(b).backgroundColor, color: getComputedStyle(b).color }));
    check('2  REAL: the disabled Save button is readable (a coloured background behind its white label)', look.background !== 'rgba(0, 0, 0, 0)' && look.background !== look.color, JSON.stringify(look));
    await type(page, '    ');
    check('2  REAL: only spaces in an empty field is not a change', await saveDisabled(page));
    await type(page, 'not saved'); await page.click('#profileEditCancel');
    const afterCancel = (await page.locator('#profileEditForm').count()) === 0 && (await shown(page, po)) === 'Unknown';
    await start(page, po); await type(page, 'also not saved'); await page.press('#profileEditValue', 'Escape');
    check('2  REAL: Cancel and Escape close it, keep "Unknown" and send nothing', afterCancel && (await page.locator('#profileEditForm').count()) === 0 && log.puts.length === 0 && (await serverField(P1.companyId, po)).claimCount === 0);

    // ================= text =================
    const neg = K('negotiation_status');
    const known0 = await page.locator('#companyProfileCount').innerText();
    log.puts.length = 0; await set(page, neg, '  Waiting for samples  ');
    const body = JSON.parse(log.puts[0]?.body || '{}');
    check('3  REAL text: ONE PUT with a bearer token, a numeric company_id, the field key and the trimmed value', log.puts.length === 1 && log.puts[0].path.endsWith('/profile/field/update/') && log.puts[0].bearer && body.company_id === P1.companyId && body.field_key === neg && body.value === 'Waiting for samples' && Object.keys(body).length === 3, JSON.stringify(body));
    const cardText = await page.locator(card(neg)).innerText();
    const server = await serverField(P1.companyId, neg);
    check('3  REAL text: the card shows the server\'s answer: value, "User provided", 1 claim, "Saved."', (await shown(page, neg)) === 'Waiting for samples' && /user.provided/i.test(cardText) && /1 claim/.test(cardText) && /Saved\./.test(cardText) && server.value === 'Waiting for samples' && server.verificationStatus === 'USER_PROVIDED', cardText.replace(/\n/g, ' | '));
    check('3  REAL: the "fields have information" count went up by one', parseInt(await page.locator('#companyProfileCount').innerText(), 10) === parseInt(known0, 10) + 1, `${known0} -> ${await page.locator('#companyProfileCount').innerText()}`);
    log.puts.length = 0; await start(page, neg);
    const reopen = { value: await page.inputValue('#profileEditValue'), disabled: await saveDisabled(page), savedGone: (await page.locator('.profile-saved').count()) === 0 };
    await type(page, 'Waiting for samples   ');
    const spaces = await saveDisabled(page);
    await type(page, '');
    const blankEnabled = !(await saveDisabled(page)); await page.click('#profileEditSave');
    check('4  REAL: reopening is prefilled with Save disabled (also with extra spaces); blanking a value is refused with an explanation; nothing sent', reopen.value === 'Waiting for samples' && reopen.disabled && reopen.savedGone && spaces && blankEnabled && /use “Clear value”/.test(await problem(page)) && log.puts.length === 0);
    await type(page, 'z'.repeat(256)); await page.click('#profileEditSave');
    check('4  REAL: 256 characters are refused on the screen; nothing sent', /at most 255/.test(await problem(page)) && log.puts.length === 0);
    await type(page, 'Samples approved'); await saveOk(page, neg);
    check('4  REAL: a real change replaces the value (one PUT)', log.puts.length === 1 && (await shown(page, neg)) === 'Samples approved' && (await serverField(P1.companyId, neg)).value === 'Samples approved');

    // ================= number =================
    const prob = K('opportunity_probability');
    log.puts.length = 0; await start(page, prob);
    const refused = [];
    for (const bad of ['101', '-1', 'abc', '5e1', '50%']) { await type(page, bad); await page.click('#profileEditSave'); refused.push(await problem(page)); }
    check('5  REAL probability: 101, -1, text, 5e1 and 50% are refused on the screen (the server accepts 101 and -1); nothing sent', /0 to 100/.test(refused[0]) && /0 to 100/.test(refused[1]) && refused.slice(2).every((t) => /Enter a number/.test(t)) && log.puts.length === 0, refused.join(' / '));
    await type(page, '50.5'); await saveOk(page, prob);
    check('5  REAL probability: 50.5 is sent as a JSON number and shown', JSON.parse(log.puts[0].body).value === 50.5 && (await shown(page, prob)) === '50.5');
    await set(page, prob, '0');
    check('5  REAL probability: 0 is sent as the number 0 and shown as 0, not "Unknown"', JSON.parse(log.puts[1].body).value === 0 && (await shown(page, prob)) === '0' && (await serverField(P1.companyId, prob)).value === 0);
    log.puts.length = 0; await start(page, prob); await type(page, '0.0');
    check('5  REAL probability: 0.0 for a stored 0 is not a change', await saveDisabled(page));
    await page.click('#profileEditCancel');

    // ================= amounts =================
    const value = K('opportunity_value');
    await start(page, value);
    const bad = [];
    for (const text of ['1,000', '-5', 'abc', '1e5', '.5']) { await type(page, text); await page.click('#profileEditSave'); bad.push(await problem(page)); }
    check('6  REAL amount: separators, negatives, text, exponents and ".5" are refused; nothing sent', bad.every((t) => /Enter an amount/.test(t)) && log.puts.length === 0);
    await type(page, '00125000.50'); await saveOk(page, value);
    check('6  REAL amount: sent as TEXT without extra zeros ("125000.5") and shown as stored', JSON.parse(log.puts[0].body).value === '125000.5' && (await shown(page, value)) === '125000.5');
    log.puts.length = 0; await start(page, value); await type(page, '125000.500');
    check('6  REAL amount: the same amount written differently is not a change', await saveDisabled(page));
    await page.click('#profileEditCancel');
    const first = K('first_order_value');
    // Since step 5 (2026-12-07) amounts have at most 2 decimals and stay below 1,000,000,000,000 (server rule, checked on screen first).
    log.puts.length = 0; await start(page, first); await type(page, '12345678901234.567891');
    if (!(await saveDisabled(page))) { await page.click('#profileEditSave'); await page.waitForTimeout(600); }
    const tooBig = { invalid: await page.locator('#profileEditValue.is-invalid').count(), message: await page.locator('#profileEditForm').innerText(), sent: log.puts.length };
    check('6  REAL amount: more than 2 decimals or 1,000,000,000,000 and above is refused on screen, nothing sent', tooBig.sent === 0 && tooBig.invalid === 1, JSON.stringify(tooBig).slice(0, 300));
    await page.click('#profileEditCancel');
    await set(page, first, '999999999999.99');
    check('6  REAL amount: the largest allowed amount keeps every digit, to the server and back', (await shown(page, first)) === '999999999999.99' && (await serverField(P1.companyId, first)).value === '999999999999.99' && log.puts.every((p) => JSON.parse(p.body).value !== '12345678901234.567891'), await shown(page, first));

    // ================= date =================
    const date = K('expected_order_date');
    log.puts.length = 0; await start(page, date);
    const isDate = (await page.getAttribute('#profileEditValue', 'type')) === 'date';
    await type(page, '2027-03-15'); await saveOk(page, date);
    const local = await page.evaluate(() => new Date(2027, 2, 15).toLocaleDateString());
    check('7  REAL date: a date box; sent as 2027-03-15; shown as that calendar day', isDate && JSON.parse(log.puts[0].body).value === '2027-03-15' && (await shown(page, date)) === local, await shown(page, date));

    // ================= several lines and markup saved through the API =================
    const customer = K('customer_status');
    await send(token, 'PUT', 'profile/field/update/', { company_id: P1.companyId, field_key: customer, value: 'line one\r\nline two <img src=x onerror=window.hacked=1>' });
    await page.reload(); await page.waitForSelector('#companyProfile [data-edit-field]'); log.puts.length = 0;
    check('8  REAL: after a reload the saved values are still there', (await shown(page, neg)) === 'Samples approved' && (await shown(page, value)) === '125000.5' && (await shown(page, prob)) === '0');
    check('8  REAL: markup saved through the API is shown as text, never run', /<img src=x/.test(await shown(page, customer)) && (await page.locator(`${card(customer)} img`).count()) === 0 && !(await page.evaluate(() => window.hacked)));
    await start(page, customer);
    check('8  REAL: the box keeps both lines of a multi-line value and it counts as unchanged', (await page.inputValue('#profileEditValue')).split('\n').length === 2 && (await saveDisabled(page)));
    await page.screenshot({ path: `${SCRATCH}/profile-edit-desktop.png` });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1200);
    await page.locator('#profileEditForm').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => { const b = document.getElementById('profileEditForm').getBoundingClientRect(); return { right: Math.round(b.right), page: document.documentElement.scrollWidth, width: window.innerWidth }; });
    await page.screenshot({ path: `${SCRATCH}/profile-edit-mobile.png` });
    check('8  REAL: at 375px the box fits and the page does not scroll sideways', fits.right <= fits.width && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(600);
    await page.click('#profileEditCancel');

    // ================= the company disappears while editing =================
    await open(page, P4); await start(page, po); await type(page, 'too late');
    await send(token, 'DELETE', `companies/company/delete/?company_id=${P4.companyId}`);
    await page.click('#profileEditSave'); await page.waitForSelector('#profileEditForm .alert-danger');
    check('9  REAL: saving to a company someone else just deleted shows "Company not found" in the card and keeps the typed text', /Company not found/.test(await page.locator('#profileEditForm .alert-danger').innerText()) && (await page.inputValue('#profileEditValue')) === 'too late');

    // ================= SIM (no update request reaches the server) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(UPDATE_URL, (r) => r.abort());
    const withUpdate = async (handler, fn) => { await page.route(UPDATE_URL, handler); try { await fn(); } finally { await page.unroute(UPDATE_URL, handler); } };
    await open(page, P1);
    check('10 SIM: opening another company starts with no box open', (await page.locator('#profileEditForm').count()) === 0);
    await start(page, po); await type(page, 'stand-in');
    const alert = '#profileEditForm .alert-danger';
    const forbidden = 'Only the person who created this record, the sales owner of its company, a manager or an admin can change it';
    await withUpdate((r) => r.fulfill(sim(403, { status: false, message: forbidden, error: [forbidden] })), async () => {
      await page.click('#profileEditSave'); await page.waitForSelector(alert);
      check('10 SIM: a 403 shows the server\'s readable message once; the box stays open with the text', (await page.locator(alert).innerText()).trim() === forbidden && (await page.inputValue('#profileEditValue')) === 'stand-in');
    });
    await withUpdate((r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [`${po}: must not be empty`] })), async () => {
      await page.click('#profileEditSave'); await page.waitForFunction(() => /must not be empty/.test(document.querySelector('#profileEditForm .alert-danger')?.textContent || ''));
      check('10 SIM: a 400 is shown without the technical field key in front', !(await page.locator(alert).innerText()).includes(po), (await page.locator(alert).innerText()).replace(/\n/g, ' '));
    });
    await withUpdate((r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ value: ['This field may not be null.'] }] })), async () => {
      await page.click('#profileEditSave'); await page.waitForFunction(() => /may not be null/.test(document.getElementById('profileEditHelp').textContent));
      check('10 SIM: a field error for the value appears under the box', await page.locator('#profileEditValue.is-invalid').count() === 1);
    });
    await withUpdate((r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: claims'] })), async () => {
      await page.click('#profileEditSave'); await page.waitForFunction(() => /Something went wrong/.test(document.querySelector('#profileEditForm .alert-danger')?.textContent || ''));
      check('10 SIM: a 500 shows a generic message, never the raw server text', !/no such table/.test(await page.content()));
    });
    await page.click('#profileEditSave'); await page.waitForFunction(() => /Cannot reach the server/.test(document.querySelector('#profileEditForm .alert-danger')?.textContent || ''));
    check('10 SIM: server unreachable: friendly message', true);
    let hits = 0;
    await withUpdate(async (r) => { hits += 1; await sleep(1500); await r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); }, async () => {
      await page.click('#profileEditSave'); await page.click('#profileEditSave', { force: true, timeout: 800 }).catch(() => {});
      const pending = { label: await page.locator('#profileEditSave').innerText(), save: await saveDisabled(page), cancel: await page.locator('#profileEditCancel').isDisabled(), box: await page.locator('#profileEditValue').isDisabled() };
      await page.waitForTimeout(2200);
      check('10 SIM: a double click sends ONE request; while pending it reads "Saving…" and the box and buttons are disabled', hits === 1 && pending.label === 'Saving…' && pending.save && pending.cancel && pending.box, `requests=${hits} ${JSON.stringify(pending)}`);
    });
    await page.click('#profileEditCancel');
    check('10 REAL: after all the stand-ins nothing was stored in that field', (await shown(page, po)) === 'Unknown' && (await serverField(P1.companyId, po)).claimCount === 0);
    await page.unroute(UPDATE_URL);

    // ================= fill the company that stays =================
    await open(page, P3);
    for (const [key, text] of [['opportunity_stage', 'Quotation'], ['opportunity_value', '125000.50'], ['opportunity_probability', '40'], ['expected_order_date', '2027-03-15'], ['negotiation_status', 'Waiting for sample approval']]) await set(page, K(key), text);
    const kept = (await profileOf(P3.companyId)).modules.flatMap((m) => m.fields).filter((f) => f.claimCount > 0);
    check('11 REAL: five fields saved on the company that stays', kept.length === 5, kept.map((f) => f.fieldKey.replace('internal.', '')).join(', '));
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, P1);
    check('12 REAL SALES on a company that is not theirs: all Edit buttons are disabled and say who may', (await page.locator('#companyProfile [data-edit-field]:disabled').count()) === EDITABLE.length && /created this company, its owner, a manager or an admin/.test(await page.getAttribute(editButton(po), 'title')));
    await page.click(editButton(po), { force: true, timeout: 800 }).catch(() => {});
    check('12 REAL SALES: clicking a disabled button opens nothing', (await page.locator('#profileEditForm').count()) === 0 && log.puts.length === 0);
    await open(page, P2);
    const creator = (await page.locator('#companyProfile [data-edit-field]:not([disabled])').count()) === EDITABLE.length;
    log.puts.length = 0; await set(page, po, 'by the creator');
    check('12 REAL SALES, creator but not owner: enabled, and the save works', creator && log.puts.length === 1 && (await serverField(P2.companyId, po)).value === 'by the creator');
    await open(page, P3);
    const owner = (await page.locator('#companyProfile [data-edit-field]:not([disabled])').count()) === EDITABLE.length;
    await set(page, K('customer_status'), 'Prospect');
    check('12 REAL SALES, owner but not creator: enabled, and the save works', owner && (await serverField(P3.companyId, K('customer_status'))).value === 'Prospect');

    const slow = async (r) => { await sleep(1800); await r.continue(); };
    await page.route(COMPANY_URL, slow); await page.reload();
    // The sections stay hidden until the header has its company, so wait for the button to exist rather than to be visible.
    await page.waitForSelector('#companyProfile [data-edit-field]', { state: 'attached' });
    const waiting = { disabled: await page.locator(editButton(po)).isDisabled(), title: await page.getAttribute(editButton(po), 'title') };
    await page.waitForFunction(() => !document.querySelector('[data-edit-field="internal.po_status"]').disabled, null, { timeout: 9000 });
    check('13 SIM SALES: while the company is being checked the buttons wait', waiting.disabled && /Checking whether/.test(waiting.title), JSON.stringify(waiting));
    await page.unroute(COMPANY_URL, slow);
    await open(page, P1);
    const failing = (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] }));
    await page.route(COMPANY_URL, failing);
    await page.evaluate(() => window.dispatchEvent(new Event('tp:company-changed')));
    await page.waitForFunction(() => !document.querySelector('[data-edit-field="internal.po_status"]')?.disabled, null, { timeout: 9000 }).catch(() => {});
    check('13 SIM SALES: if the check itself fails the buttons are enabled, so the server decides', (await page.locator('#companyProfile [data-edit-field]:not([disabled])').count()) === EDITABLE.length);
    await page.unroute(COMPANY_URL, failing);
    log.puts.length = 0; await start(page, po); await type(page, 'refused by the server'); await page.click('#profileEditSave'); await page.waitForSelector('#profileEditForm .alert-danger');
    check('13 REAL SALES: and the server does refuse it (403, readable), storing nothing new', log.puts.length === 1 && /Only the person who created this record/.test(await page.locator('#profileEditForm .alert-danger').innerText()) && (await serverField(P1.companyId, po)).claimCount === 0);
    consoleAll.push(...log.console); await ctx.close();
    if (results.every(Boolean) && E.KEEP !== 'no') keep = P3.companyId;
  } finally {
    for (const id of companies) {
      if (id === keep) continue;
      const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted throwaway company #${id}`);
    }
  }

  const after = await companyList();
  const others = after.filter((c) => c.companyId !== keep);
  const afterProfiles = []; for (const c of others) afterProfiles.push(await profileOf(c.companyId));
  check(`14 every one of the ${before.length} companies and profiles that existed before the run is IDENTICAL afterwards`, JSON.stringify(others) === JSON.stringify(before) && JSON.stringify(afterProfiles) === JSON.stringify(beforeProfiles), `${after.length} companies now`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((p) => p && l.includes(p)));
  check('15 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  if (keep && results.every(Boolean)) console.log(`INFO  kept for the owner: company #${keep} "SMOKE-${TS} profile-edit-ui 3 KEEP"`);
  else if (keep) { await send(token, 'DELETE', `companies/company/delete/?company_id=${keep}`); console.log(`SWEEP deleted #${keep} because a check failed`); }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
