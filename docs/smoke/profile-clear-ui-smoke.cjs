// UI smoke test for emptying a sales-owned profile field (PUT profile/field/clear/). Signs in as MANAGER and SALES.
// WRITES DATA: every clear stays in the server's history. The suite CREATES its own throwaway companies ("SMOKE-<ts> profile-clear-ui N"), writes only
// there and deletes ALL of them in a finally block. Companies and profiles that existed before the run are compared afterwards. Ids go to
// $TP_SCRATCH/created-companies.txt. SIM = a labelled stand-in (the clear request is intercepted and never reaches the server): UI logic only.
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
const CLEAR_URL = '**/api/v1/profile/field/clear/**';
const COMPANY_URL = '**/api/v1/companies/company/get/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const K = (name) => `internal.${name}`;
// Since 2026-12-11 (list A item 1) every sales-owned field a person may fill is editable: one value of TEXT, LONG_TEXT, NUMBER, DECIMAL, DATE
// or ENUM, or a LIST. Sales Owner is the company's owner and is changed on the company. The set is read from the server, not fixed.
const editableKeys = (profile) => profile.modules.flatMap((m) => m.fields).filter((f) => f.ownerType === 'SALES' && f.allowUserEntry === true && f.fieldKey !== 'internal.sales_owner'
  && ((f.cardinality === 'ONE' && ['TEXT', 'LONG_TEXT', 'NUMBER', 'DECIMAL', 'DATE', 'ENUM'].includes(f.dataType)) || (f.dataType === 'LIST' && f.cardinality === 'MANY'))).map((f) => f.fieldKey);
const MARKUP = 'line one\nline two <img src=x onerror=window.hacked=1>';

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const profileOf = async (id) => (await send(token, 'GET', `profile/get/?company_id=${id}`)).json.data;
const serverField = async (id, key) => (await profileOf(id)).modules.flatMap((m) => m.fields).find((f) => f.fieldKey === key);
const companyList = async () => (await send(token, 'GET', 'companies/company/get_all/?page_num=1&limit=100&sort_by=companyId&sort_order=asc')).json.data.data;
const companies = [];
async function makeCompany(t, n, label, body = {}, values = {}) {
  const r = await send(t, 'POST', 'companies/company/create/', { display_name: `SMOKE-${TS} profile-clear-ui ${n}`, ...body });
  const c = r.json.data; if (!c?.companyId) throw new Error(`could not create ${label}: ${JSON.stringify(r.json)}`);
  companies.push(c.companyId); fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${c.companyId} ${new Date().toISOString()} ${label} (profile clear UI test)\n`);
  for (const [key, value] of Object.entries(values)) {
    const s = await send(token, 'PUT', 'profile/field/update/', { company_id: c.companyId, field_key: K(key), value });
    if (s.status !== 200) throw new Error(`could not set ${key} on ${label}`);
  }
  return c;
}
function track(page) {
  const log = { puts: [], console: [] };
  page.on('request', (r) => { if (r.method() === 'PUT') { const u = new URL(r.url()); log.puts.push({ path: u.pathname, query: u.search, body: r.postData(), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) }); } });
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
const ask = async (page, key) => { await start(page, key); await page.click('#profileEditClear'); await page.waitForSelector(`${card(key)} #profileClearConfirm`); };
const shown = (page, key) => page.locator(`${card(key)} .field-value`).innerText();
const text = (page, key) => page.locator(card(key)).innerText();
const yes = async (page, key) => { await page.click('#profileClearYes'); await page.waitForSelector(`${card(key)} .profile-saved`, { timeout: 8000 }); };
const knownCount = async (page) => parseInt(await page.locator('#companyProfileCount').innerText(), 10);

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const before = await companyList();
  const beforeProfiles = []; for (const c of before) beforeProfiles.push(await profileOf(c.companyId));
  console.log(`INFO  before the run: ${before.length} companies (their records and profiles must be unchanged at the end)`);

  try {
    const P1 = await makeCompany(token, 1, 'P1 MANAGER created and owns', { owner_id: manager.user.userId }, {
      po_status: MARKUP, opportunity_probability: 0, expected_order_date: '2027-03-15', opportunity_value: '125000.5', customer_status: 'Prospect', negotiation_status: 'Waiting',
    });
    const P2 = await makeCompany(sales.accessToken, 2, 'P2 SALES created, MANAGER owns', { owner_id: manager.user.userId }, { po_status: 'P2 value' });
    const P3 = await makeCompany(token, 3, 'P3 MANAGER created, SALES owns', { owner_id: sales.user.userId }, { po_status: 'P3 value' });
    const P4 = await makeCompany(token, 4, 'P4 deleted while confirming', { owner_id: manager.user.userId }, { po_status: 'P4 value' });
    console.log(`INFO  throwaway companies #${companies.join(', #')}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await open(page, P1);
    const po = K('po_status'); const empty = K('first_order_value');

    // ================= where the button is =================
    check('1  REAL: no card shows "Clear value" until its editor is open', (await page.locator('#profileEditClear').count()) === 0);
    await start(page, empty);
    check('1  REAL: the editor of an empty field has no "Clear value"', (await page.locator('#profileEditClear').count()) === 0);
    await page.click('#profileEditCancel');
    await start(page, po);
    check('1  REAL: the editor of a field with a value has "Clear value"', (await page.locator('#profileEditClear').isEnabled()));

    // ================= the confirmation sends nothing =================
    await page.fill('#profileEditValue', '');
    await page.click('#profileEditSave');
    check('2  REAL: saving an emptied box is refused and points to "Clear value"; nothing sent', /use “Clear value”/.test(await page.locator('#profileEditHelp').innerText()) && log.puts.length === 0);
    await page.fill('#profileEditValue', 'typed but not saved');
    await page.click('#profileEditClear'); await page.waitForSelector('#profileClearConfirm');
    const asked = await page.locator('#profileClearConfirm').innerText();
    check('2  REAL: it shows the stored value (not the typed one) as text, says the history is kept, and sends nothing', /line one\s+line two <img src=x/.test(await page.locator('#profileClearValue').innerText()) && !/typed but not saved/.test(asked) && /keeps the old one in its history/.test(asked) && (await page.locator(`${card(po)} img`).count()) === 0 && !(await page.evaluate(() => window.hacked)) && log.puts.length === 0);
    check('2  REAL: the safe button "Keep it" has the focus; other Edit buttons stay disabled', (await page.evaluate(() => document.activeElement?.id)) === 'profileClearKeep' && (await page.locator('#companyProfile [data-edit-field]:not([disabled])').count()) === 0);
    await page.screenshot({ path: `${SCRATCH}/profile-clear-desktop.png` });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1200);
    await page.locator('#profileClearConfirm').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => { const b = document.getElementById('profileClearConfirm').getBoundingClientRect(); return { right: Math.round(b.right), page: document.documentElement.scrollWidth, width: window.innerWidth }; });
    await page.screenshot({ path: `${SCRATCH}/profile-clear-mobile.png` });
    check('2  REAL: at 375px the confirmation fits and the page does not scroll sideways', fits.right <= fits.width && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(600);
    await page.click('#profileClearKeep');
    const back = (await page.locator('#profileClearConfirm').count()) === 0 && (await page.inputValue('#profileEditValue')) === 'typed but not saved';
    await page.click('#profileEditClear'); await page.press('#profileClearKeep', 'Escape');
    check('3  REAL: "Keep it" and Escape go back to the box with the typed text; nothing sent, value unchanged', back && (await page.locator('#profileEditForm').count()) === 1 && log.puts.length === 0 && (await serverField(P1.companyId, po)).value === MARKUP);

    // ================= clearing =================
    const known0 = await knownCount(page);
    await page.click('#profileEditClear'); await yes(page, po);
    const body = JSON.parse(log.puts[0]?.body || '{}');
    check('4  REAL: ONE PUT to clear/ with a bearer token, no query string, a numeric company_id and the field key only', log.puts.length === 1 && log.puts[0].path.endsWith('/profile/field/clear/') && log.puts[0].query === '' && log.puts[0].bearer && body.company_id === P1.companyId && body.field_key === po && Object.keys(body).length === 2, JSON.stringify(body));
    const server = await serverField(P1.companyId, po);
    const after = await text(page, po);
    check('4  REAL: the card shows the server\'s answer: "Unknown", "The value was cleared.", "User provided", "Cleared."', (await shown(page, po)) === 'Unknown' && /The value was cleared\./.test(after) && /user.provided/i.test(after) && /Cleared\./.test(after) && server.value === null && server.claimCount === 1, after.replace(/\n/g, ' | '));
    check('4  REAL: the "fields have information" count went down by one', (await knownCount(page)) === known0 - 1, `${known0} -> ${await knownCount(page)}`);
    log.puts.length = 0; await start(page, po);
    check('5  REAL: reopening the cleared field gives an empty box, Save disabled and no "Clear value"', (await page.inputValue('#profileEditValue')) === '' && (await page.locator('#profileEditSave').isDisabled()) && (await page.locator('#profileEditClear').count()) === 0);
    await page.fill('#profileEditValue', 'typed again'); await page.click('#profileEditSave'); await page.waitForSelector(`${card(po)} .profile-saved`);
    check('5  REAL: a new value can be saved afterwards; the cleared note goes away', (await shown(page, po)) === 'typed again' && /Saved\./.test(await text(page, po)) && !/was cleared/.test(await text(page, po)) && (await knownCount(page)) === known0);

    const prob = K('opportunity_probability'); const date = K('expected_order_date'); const value = K('opportunity_value');
    await ask(page, prob);
    const zero = await page.locator('#profileClearValue').innerText(); log.puts.length = 0; await yes(page, prob);
    check('6  REAL: a stored 0 can be cleared (the box showed "0"); it then reads "Unknown"', zero === '0' && (await shown(page, prob)) === 'Unknown' && (await serverField(P1.companyId, prob)).value === null);
    await ask(page, date);
    const day = await page.locator('#profileClearValue').innerText(); await yes(page, date);
    const local = await page.evaluate(() => new Date(2027, 2, 15).toLocaleDateString());
    await ask(page, value);
    const amount = await page.locator('#profileClearValue').innerText(); await yes(page, value);
    check('6  REAL: a date (shown as its calendar day) and an amount clear the same way', day === local && amount === '125000.5' && (await shown(page, date)) === 'Unknown' && (await shown(page, value)) === 'Unknown' && log.puts.length === 3 && (await serverField(P1.companyId, date)).value === null && (await serverField(P1.companyId, value)).value === null, `${day} / ${amount}`);
    check('6  REAL: only the field last changed says "Cleared."', (await page.locator('.profile-saved').count()) === 1);
    await page.check('#companyProfileKnown');
    const visible = { cleared: await page.locator(card(prob)).count(), filled: await page.locator(card(po)).count() };
    check('7  REAL: "Only fields with information" hides cleared fields and keeps filled ones', visible.cleared === 0 && visible.filled === 1, JSON.stringify(visible));
    await page.uncheck('#companyProfileKnown');
    await page.reload(); await page.waitForSelector('#companyProfile [data-edit-field]');
    check('7  REAL: after a reload the cleared fields are still cleared and the others still filled', (await shown(page, prob)) === 'Unknown' && /was cleared/.test(await text(page, prob)) && (await shown(page, K('customer_status'))) === 'Prospect' && (await page.locator('.profile-saved').count()) === 0);

    // ================= out of date =================
    const neg = K('negotiation_status');
    await ask(page, neg);
    await send(token, 'PUT', 'profile/field/clear/', { company_id: P1.companyId, field_key: neg });
    log.puts.length = 0; await page.click('#profileClearYes'); await page.waitForSelector('#profileClearStale');
    check('8  REAL: cleared by someone else meanwhile: the server\'s "no value to clear" with a reload button, no second "Yes, clear"', /no value to clear/.test(await page.locator('#profileClearStale').innerText()) && (await page.locator('#profileClearYes').count()) === 0 && (await page.locator('#profileClearReload').count()) === 1);
    await page.click('#profileClearReload');
    await page.waitForFunction(() => /was cleared/.test(document.querySelector('[data-field-key="internal.negotiation_status"]')?.innerText || ''), null, { timeout: 8000 });
    check('8  REAL: reloading closes the box and shows the field as it is now', (await page.locator('#profileClearConfirm').count()) === 0 && (await shown(page, neg)) === 'Unknown' && log.puts.length === 1);

    await open(page, P4); await ask(page, po);
    await send(token, 'DELETE', `companies/company/delete/?company_id=${P4.companyId}`);
    await page.click('#profileClearYes'); await page.waitForSelector('#profileClearConfirm .alert-danger');
    check('9  REAL: clearing on a company someone else just deleted shows "Company not found"', /Company not found/.test(await page.locator('#profileClearConfirm .alert-danger').innerText()));

    // ================= SIM (no clear request reaches the server) =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(CLEAR_URL, (r) => r.abort());
    const withClear = async (handler, fn) => { await page.route(CLEAR_URL, handler); try { await fn(); } finally { await page.unroute(CLEAR_URL, handler); } };
    await open(page, P1);
    check('10 SIM: opening another company starts with no box open', (await page.locator('#profileClearConfirm, #profileEditForm').count()) === 0);
    await ask(page, po);
    const alert = '#profileClearConfirm .alert-danger';
    const forbidden = 'Only the person who created this record, the sales owner of its company, a manager or an admin can change it';
    await withClear((r) => r.fulfill(sim(403, { status: false, message: forbidden, error: [forbidden] })), async () => {
      await page.click('#profileClearYes'); await page.waitForSelector(alert);
      check('10 SIM: a 403 shows the server\'s readable message once; the confirmation stays', (await page.locator(alert).innerText()).trim() === forbidden && (await page.locator('#profileClearYes').isEnabled()));
    });
    await withClear((r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: claims'] })), async () => {
      await page.click('#profileClearYes'); await page.waitForFunction(() => /Something went wrong/.test(document.querySelector('#profileClearConfirm .alert-danger')?.textContent || ''));
      check('10 SIM: a 500 shows a generic message, never the raw server text', !/no such table/.test(await page.content()));
    });
    await page.click('#profileClearYes'); await page.waitForFunction(() => /Cannot reach the server/.test(document.querySelector('#profileClearConfirm .alert-danger')?.textContent || ''));
    check('10 SIM: server unreachable: friendly message', true);
    let hits = 0;
    await withClear(async (r) => { hits += 1; await sleep(1500); await r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); }, async () => {
      await page.click('#profileClearYes'); await page.click('#profileClearYes', { force: true, timeout: 800 }).catch(() => {});
      const pending = { label: await page.locator('#profileClearYes').innerText(), yes: await page.locator('#profileClearYes').isDisabled(), keep: await page.locator('#profileClearKeep').isDisabled() };
      await page.waitForTimeout(2200);
      check('10 SIM: a double click sends ONE request; while pending it reads "Clearing…" and both buttons are disabled', hits === 1 && pending.label === 'Clearing…' && pending.yes && pending.keep, `requests=${hits} ${JSON.stringify(pending)}`);
    });
    await page.click('#profileClearKeep'); await page.click('#profileEditCancel');
    check('10 REAL: after all the stand-ins the value is still stored', (await shown(page, po)) === 'typed again' && (await serverField(P1.companyId, po)).value === 'typed again');
    await page.unroute(CLEAR_URL);
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, P1);
    await page.click(editButton(po), { force: true, timeout: 800 }).catch(() => {});
    check('11 REAL SALES on a company that is not theirs: Edit is disabled, so nothing can be cleared', (await page.locator('#companyProfile [data-edit-field]:disabled').count()) === editableKeys(await profileOf(P1.companyId)).length && (await page.locator('#profileEditClear').count()) === 0 && log.puts.length === 0);
    await open(page, P2); log.puts.length = 0; await ask(page, po); await yes(page, po);
    check('11 REAL SALES, creator but not owner: the clear works', log.puts.length === 1 && (await serverField(P2.companyId, po)).value === null);
    await open(page, P3); await ask(page, po); await yes(page, po);
    check('11 REAL SALES, owner but not creator: the clear works', (await serverField(P3.companyId, po)).value === null);
    await open(page, P1);
    const failing = (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] }));
    await page.route(COMPANY_URL, failing);
    await page.evaluate(() => window.dispatchEvent(new Event('tp:company-changed')));
    await page.waitForFunction(() => !document.querySelector('[data-edit-field="internal.po_status"]')?.disabled, null, { timeout: 9000 });
    log.puts.length = 0; await ask(page, po); await page.click('#profileClearYes'); await page.waitForSelector('#profileClearConfirm .alert-danger');
    check('12 REAL SALES, if the permission check fails the server still refuses the clear (403, readable) and keeps the value', log.puts.length === 1 && /Only the person who created this record/.test(await page.locator('#profileClearConfirm .alert-danger').innerText()) && (await serverField(P1.companyId, po)).value === 'typed again');
    await page.unroute(COMPANY_URL, failing);
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    for (const id of companies) {
      const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted throwaway company #${id}`);
    }
  }

  const after = await companyList();
  const afterProfiles = []; for (const c of after) afterProfiles.push(await profileOf(c.companyId));
  check(`13 every one of the ${before.length} companies and profiles that existed before the run is IDENTICAL afterwards`, JSON.stringify(after) === JSON.stringify(before) && JSON.stringify(afterProfiles) === JSON.stringify(beforeProfiles), `${after.length} companies now`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((p) => p && l.includes(p)));
  check('14 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
