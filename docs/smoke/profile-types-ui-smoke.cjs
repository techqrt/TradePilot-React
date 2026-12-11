// UI smoke test for the newer sales-owned profile field types (PUT profile/field/update/, profile/field/clear/), list A item 1, 2026-12-11:
// a choice (ENUM, `internal.lead_source`, choices from the dictionary's enumValues), long text (LONG_TEXT, `opportunity.sales_thesis`) and a
// list (LIST of MANY, `opportunity.likely_objections`). The server ADDS to a list and cannot take an item away (not even "clear"), so the
// screen offers adding only. SAMPLE DATABASE ONLY: it creates one throwaway company and deletes it at the end. SIM = a labelled stand-in.
// Needs the sample's dictionary approved: docs/smoke/dictionary-sample-seed.py.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const TS = Math.floor(Date.now() / 1000);
const ENUM = 'internal.lead_source';
const LONG = 'opportunity.sales_thesis';
const LIST = 'opportunity.likely_objections';
const DERIVED = 'opportunity.opportunity_score';

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const serverField = async (id, key) => (await send(token, 'GET', `profile/get/?company_id=${id}`)).json.data.modules.flatMap((m) => m.fields).find((f) => f.fieldKey === key);
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const card = (key) => `#companyProfile [data-field-key="${key}"]`;
const open = async (page, c) => {
  await page.goto(`${BASE}/company?id=${c.companyId}`);
  await page.waitForFunction((name) => document.querySelector('#companyHeader h1')?.textContent === name, c.displayName, { timeout: 10000 });
  await page.waitForSelector(`#companyProfile [data-edit-field="${ENUM}"]`, { timeout: 10000 });
  await page.waitForFunction((key) => !document.querySelector(`[data-edit-field="${key}"]`)?.disabled, ENUM, { timeout: 10000 });
};
const start = async (page, key) => { await page.click(`[data-edit-field="${key}"]`); await page.waitForSelector(`${card(key)} #profileEditForm`); };
const saved = async (page, key) => { await page.click('#profileEditSave'); await page.waitForSelector(`${card(key)} .profile-saved`, { timeout: 8000 }); return page.locator(`${card(key)} .profile-saved`).innerText(); };
const shown = (page, key) => page.locator(`${card(key)} .field-value`).innerText();
const problem = (page) => page.locator('#profileEditHelp [role="alert"]').innerText();

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  let CO = null;
  try {
    const made = await send(sales.accessToken, 'POST', 'companies/company/create/', { display_name: `SMOKE-${TS} profile-types-ui` });
    CO = made.json.data; if (!CO?.companyId) throw new Error(`setup: ${JSON.stringify(made.json)}`);
    console.log(`INFO  throwaway company #${CO.companyId} (created by Sales)`);
    const choices = (await serverField(CO.companyId, ENUM)).enumValues;
    check('0  setup: the sample dictionary has the lead source choices and the three types', Array.isArray(choices) && choices.length >= 2 && (await serverField(CO.companyId, LONG)).dataType === 'LONG_TEXT' && (await serverField(CO.companyId, LIST)).cardinality === 'MANY', JSON.stringify(choices));

    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const puts = []; const consoleLines = [];
    page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/api/v1/profile/')) puts.push({ path: new URL(r.url()).pathname, body: JSON.parse(r.postData() || '{}') }); });
    page.on('console', (m) => consoleLines.push(m.text()));
    await sleep(8000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await open(page, CO);

    // ================= which fields can be edited =================
    const buttons = await page.$$eval('#companyProfile [data-edit-field]', (els) => els.map((e) => e.dataset.editField));
    check('1  REAL: the choice, long-text and list fields have an Edit button; the server-filled score field has none', [ENUM, LONG, LIST].every((k) => buttons.includes(k)) && !buttons.includes(DERIVED), `${buttons.length} Edit buttons`);

    // ================= a choice (ENUM) =================
    await start(page, ENUM);
    const options = await page.$$eval('#profileEditValue option', (els) => els.map((o) => [o.value, o.textContent]));
    const tag = await page.$eval('#profileEditValue', (e) => e.tagName);
    check('2  REAL: a choice field is a dropdown of exactly the dictionary\'s choices, in its order, with readable names and a "Choose one" first', tag === 'SELECT' && options[0][1] === 'Choose one' && JSON.stringify(options.slice(1).map((o) => o[0])) === JSON.stringify(choices) && options.some((o) => o[0] === 'TRADE_FAIR' && o[1] === 'Trade fair') && options.some((o) => o[0] === 'MANUAL_ENTRY' && o[1] === 'Manual entry'), JSON.stringify(options));
    check('2  REAL: Save waits until a choice is made; no "Clear value" on an empty field', (await page.locator('#profileEditSave').isDisabled()) && (await page.locator('#profileEditClear').count()) === 0);
    await page.selectOption('#profileEditValue', 'REFERRAL');
    puts.length = 0;
    const note1 = await saved(page, ENUM);
    check('3  REAL: saving sends ONE update with the code ("REFERRAL") and a numeric company id; the card reads "Referral" and the server holds REFERRAL', puts.length === 1 && puts[0].path.endsWith('/profile/field/update/') && puts[0].body.value === 'REFERRAL' && puts[0].body.company_id === CO.companyId && (await shown(page, ENUM)) === 'Referral' && (await serverField(CO.companyId, ENUM)).value === 'REFERRAL' && /Saved\./.test(note1), JSON.stringify(puts));
    await start(page, ENUM);
    check('4  REAL: reopened, the dropdown shows the saved choice, Save is disabled until it changes, "Clear value" is there', (await page.inputValue('#profileEditValue')) === 'REFERRAL' && (await page.locator('#profileEditSave').isDisabled()) && (await page.locator('#profileEditClear').count()) === 1);
    await page.click('#profileEditClear'); await page.waitForSelector('#profileClearConfirm');
    const asked = await page.locator('#profileClearValue').innerText();
    puts.length = 0;
    await page.click('#profileClearYes'); await page.waitForSelector(`${card(ENUM)} .profile-saved`, { timeout: 8000 });
    check('4  REAL: clearing names the choice by its readable name ("Referral"), sends clear/, and the field reads "Unknown"', asked === 'Referral' && puts.length === 1 && puts[0].path.endsWith('/profile/field/clear/') && (await shown(page, ENUM)) === 'Unknown' && (await serverField(CO.companyId, ENUM)).value === null, asked);

    // SIM: the server refuses the value (as it would for a choice taken off the list meanwhile): its message shows without the field key.
    await start(page, ENUM); await page.selectOption('#profileEditValue', 'OTHER');
    const refusal = 'internal.lead_source: "OTHER" is not allowed; allowed values: IMPORT, MANUAL_ENTRY';
    await page.route('**/api/v1/profile/field/update/**', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Validation Error', error: [refusal] }) }));
    await page.click('#profileEditSave'); await page.waitForSelector('#profileEditForm .alert-danger', { timeout: 8000 });
    const alertText = await page.locator('#profileEditForm .alert-danger').innerText();
    await page.unroute('**/api/v1/profile/field/update/**');
    check('5  SIM: a refused choice shows the server\'s words without the field key, and the form stays open', /"OTHER" is not allowed/.test(alertText) && !alertText.includes('internal.lead_source') && (await page.locator('#profileEditForm').count()) === 1, alertText.replace(/\n/g, ' | '));
    await page.click('#profileEditCancel');

    // SIM: a stored code that is no longer on the list stays visible as a labelled choice and is not sent again.
    await page.route('**/api/v1/profile/get/**', async (r) => {
      const resp = await r.fetch(); const json = await resp.json();
      json.data.modules.forEach((m) => m.fields.forEach((f) => { if (f.fieldKey === ENUM) { f.value = 'COLD_CALL'; f.verificationStatus = 'USER_PROVIDED'; f.claimCount = 1; } }));
      await r.fulfill({ response: resp, json });
    });
    await open(page, CO);
    const oldShown = await shown(page, ENUM);
    await start(page, ENUM);
    const first = await page.$eval('#profileEditValue option', (o) => [o.value, o.textContent]);
    check('6  SIM: an old code no longer on the list is shown in words ("Cold call") and kept as a labelled first option; Save stays disabled', oldShown === 'Cold call' && first[0] === 'COLD_CALL' && /no longer a choice/.test(first[1]) && (await page.inputValue('#profileEditValue')) === 'COLD_CALL' && (await page.locator('#profileEditSave').isDisabled()), `${oldShown} / ${first}`);
    await page.click('#profileEditCancel');
    await page.unroute('**/api/v1/profile/get/**');
    await open(page, CO);

    // ================= long text =================
    await start(page, LONG);
    const rows = await page.$eval('#profileEditValue', (e) => [e.tagName, e.rows]);
    const hint = await page.locator('#profileEditHelp').innerText();
    check('7  REAL: long text gets a six-line text box and says it takes up to 20,000 characters with line breaks', rows[0] === 'TEXTAREA' && rows[1] === 6 && /20,000 characters/.test(hint) && /Line breaks are kept/.test(hint), `${rows} / ${hint}`);
    puts.length = 0;
    await page.fill('#profileEditValue', 'x'.repeat(20001));
    await page.click('#profileEditSave');
    check('8  REAL: 20,001 characters are refused on screen with the count; nothing sent', /at most 20,000 characters \(this has 20,001\)/.test(await problem(page)) && puts.length === 0, await problem(page));
    await page.fill('#profileEditValue', `${'é'.repeat(19999)}😀`);
    const note2 = await saved(page, LONG);
    check('8  REAL: 20,000 characters ending in an emoji (one character for the server, two for a browser) are accepted and saved', puts.length === 1 && /Saved\./.test(note2) && [...(await serverField(CO.companyId, LONG)).value].length === 20000);
    await start(page, LONG);
    await page.fill('#profileEditValue', '  Why they buy:\n\nprice and speed.  ');
    puts.length = 0;
    await saved(page, LONG);
    const longShown = await shown(page, LONG);
    check('9  REAL: several lines are saved trimmed with the blank line kept, and the card shows them on separate lines', puts[0]?.body.value === 'Why they buy:\n\nprice and speed.' && (await serverField(CO.companyId, LONG)).value === 'Why they buy:\n\nprice and speed.' && longShown === 'Why they buy:\n\nprice and speed.', JSON.stringify(longShown));

    // ================= a list =================
    await start(page, LIST);
    const listHint = await page.locator('#profileEditHelp').innerText();
    check('10 REAL: a list says it is empty, asks for one item per line, says items cannot be removed yet, and has "Add to the list" and no "Clear value"', /The list is empty\./.test(await page.locator('#profileListStored').innerText()) && /One item per line/.test(listHint) && /cannot be removed or changed yet/.test(listHint) && (await page.locator('#profileEditSave').innerText()) === 'Add to the list' && (await page.locator('#profileEditClear').count()) === 0 && (await page.locator('#profileEditSave').isDisabled()));
    await page.fill('#profileEditValue', 'Price too high\n\n  MOQ  \nprice   TOO high');
    puts.length = 0;
    const note3 = await saved(page, LIST);
    const items1 = await page.$$eval(`${card(LIST)} .field-value li`, (els) => els.map((e) => e.textContent));
    check('11 REAL: it sends ONE update with the new items trimmed, blank lines and a same-meaning repeat left out; the card lists them; the note counts the skipped one', puts.length === 1 && JSON.stringify(puts[0].body.value) === '["Price too high","MOQ"]' && JSON.stringify(items1) === '["Price too high","MOQ"]' && /1 item was already in the list/.test(note3) && JSON.stringify((await serverField(CO.companyId, LIST)).value) === '["Price too high","MOQ"]', `${JSON.stringify(puts.map((p) => p.body.value))} / ${note3}`);
    await start(page, LIST);
    await page.locator(card(LIST)).scrollIntoViewIfNeeded();
    await page.locator(card(LIST)).screenshot({ path: `${E.TP_SCRATCH || '/tmp'}/profile-types-list-desktop.png` });
    const storedNow = await page.locator('#profileListStored').innerText();
    check('12 REAL: reopened, the stored items are listed above an EMPTY box (the box is only for new items)', /In the list now \(2\)/.test(storedNow) && /Price too high/.test(storedNow) && (await page.inputValue('#profileEditValue')) === '', storedNow);
    puts.length = 0;
    await page.fill('#profileEditValue', 'moq');
    await page.click('#profileEditSave');
    check('13 REAL: typing only items already there (in other letters) is refused on screen; nothing sent', (await problem(page)) === 'Every item is already in the list.' && puts.length === 0);
    await page.fill('#profileEditValue', `ok\n${'y'.repeat(256)}`);
    await page.click('#profileEditSave');
    check('13 REAL: an item over 255 characters is refused on screen with its length; nothing sent', /at most 255 characters per item \(one item has 256\)/.test(await problem(page)) && puts.length === 0, await problem(page));
    await page.fill('#profileEditValue', 'MOQ\nLead time');
    await saved(page, LIST);
    const items2 = await page.$$eval(`${card(LIST)} .field-value li`, (els) => els.map((e) => e.textContent));
    check('14 REAL: adding "MOQ" and "Lead time" sends only "Lead time"; the server and the card now hold three items', puts.length === 1 && JSON.stringify(puts[0].body.value) === '["Lead time"]' && JSON.stringify(items2) === '["Price too high","MOQ","Lead time"]' && (await serverField(CO.companyId, LIST)).value.length === 3, JSON.stringify(items2));
    await ctx.close();

    // ================= SALES, the company's creator =================
    await sleep(8000);
    const ctx2 = await browser.newContext(); const page2 = await ctx2.newPage();
    await uiLogin(page2, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page2, CO);
    await start(page2, LIST);
    await page2.setViewportSize({ width: 375, height: 800 }); await page2.waitForTimeout(800);
    const fits = await page2.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth }));
    check('15 REAL: SALES (the creator) can open the list editor too; at 375px the page does not scroll sideways', (await page2.locator('#profileListStored').count()) === 1 && fits.page <= fits.width, JSON.stringify(fits));
    await page2.locator(card(LIST)).scrollIntoViewIfNeeded();
    await page2.locator(card(LIST)).screenshot({ path: `${E.TP_SCRATCH || '/tmp'}/profile-types-list-mobile.png` });
    await ctx2.close();

    const leaks = consoleLines.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_MANAGER_PASSWORD && l.includes(E.TP_MANAGER_PASSWORD)));
    check('16 the console never printed a token or password', leaks.length === 0, leaks.join(' | '));
  } finally {
    if (CO?.companyId) { const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${CO.companyId}`); console.log(`cleanup: throwaway company #${CO.companyId} deleted: HTTP ${r.status}`); }
    await Promise.race([browser.close(), sleep(15000)]);
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
