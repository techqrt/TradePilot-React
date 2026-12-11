// UI smoke test for Edit company (PUT companies/company/update/).
// WRITES DATA: it really EDITS one SMOKE test company (default #19, made by the SALES user, no owner) and RESTORES it in a
// finally block (snapshot taken first; only updatedAt differs afterwards). Everything about errors is a labelled stand-in (SIM)
// that proves UI logic only, NOT the server. Never point TARGET_ID at a record that is not a SMOKE test record.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
// Since 2026-12-11 this suite runs against the throwaway SAMPLE database only (it writes data); it refuses anything else.
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
// Since 2026-12-11 (sample database): the suite makes its own two throwaway companies and deletes them at the end.
let TARGET;       // made by SALES, no owner
let OTHER;        // made and owned by ADMIN
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const UPDATE = '**/api/v1/companies/company/update/**';
const TS = Math.floor(Date.now() / 1000);

let token = null;
const call = async (path, init = {}) => { const r = await fetch(`${API}/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } }); return { status: r.status, json: await r.json() }; };
const truthOf = async (id) => (await call(`companies/company/get/?company_id=${id}`)).json.data;
function track(page) {
  const log = { puts: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (r.method() === 'PUT' && u.pathname.endsWith('/company/update/')) log.puts.push({ body: JSON.parse(r.postData() || '{}'), auth: r.headers().authorization }); });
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
const openCompany = async (page, id) => { await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader'); await page.waitForFunction(() => document.querySelector('#companyEditButton')?.title !== 'Loading your profile…'); };
const startEdit = async (page) => { await page.click('#companyEditButton'); await page.waitForSelector('#companyEditForm'); };
const save = (page) => page.click('#companyEditForm button[type="submit"]');
const errText = (page, id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const pageText = (page) => page.locator('.page').innerText().then((t) => t.replace(/[ \t]+/g, ' '));
const fillAll = async (page, v) => { for (const [id, value] of Object.entries(v)) { if (id === 'companyKind' || id === 'companyOwner') await page.selectOption(`#${id}`, value); else await page.fill(`#${id}`, value); } };
// Since L3 part 4 (2026-12-09) every save also sends the record's updatedAt as expected_updated_at (a version check): compared separately.
const body = (log) => { const sent = log.puts[0]?.body; if (!sent) return sent; const { expected_updated_at: ignored, ...rest } = sent; return rest; };
const versionSent = (log) => typeof log.puts[0]?.body?.expected_updated_at === 'string';
const fact = (text, label, value) => new RegExp(`${label}\\s+${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text);

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
  const admin = await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  token = admin.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const make = async (as, body) => (await (await fetch(`${API}/companies/company/create/`, { method: 'POST', headers: { Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).data.companyId;
  TARGET = await make(sales.accessToken, { display_name: `SMOKE-${TS} edit target` });
  OTHER = await make(admin.accessToken, { display_name: `SMOKE-${TS} edit other`, owner_id: admin.user.userId });
  const before = await truthOf(TARGET);
  const otherBefore = await truthOf(OTHER);
  console.log(`INFO  editing #${TARGET} "${before.displayName}" (createdBy ${before.createdById}, owner ${before.ownerId}); #${OTHER} is only opened, never saved`);
  const restore = async () => {
    const r = await call('companies/company/update/', { method: 'PUT', body: JSON.stringify({ company_id: TARGET, display_name: before.displayName, entity_kind: before.entityKind, primary_domain: before.primaryDomain, country_code: before.countryCode, owner_id: before.ownerId, external_ref: before.externalRef }) });
    const after = await truthOf(TARGET);
    const diff = Object.keys(before).filter((k) => k !== 'updatedAt' && before[k] !== after[k]);
    console.log(`RESTORE #${TARGET}: HTTP ${r.status}; ${diff.length ? '!!! NOT RESTORED: ' + diff.join(', ') : 'identical to the snapshot except updatedAt'}`);
    const otherAfter = await truthOf(OTHER);
    console.log(`CHECK #${OTHER} untouched: ${JSON.stringify(otherBefore) === JSON.stringify(otherAfter) ? 'yes' : '!!! CHANGED'}`);
  };

  try {
    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);

    // ================= REAL: who sees an enabled Edit button (SALES) =================
    await openCompany(page, OTHER);
    const otherBtn = { disabled: await page.locator('#companyEditButton').isDisabled(), title: await page.locator('#companyEditButton').getAttribute('title') };
    check(`1  REAL: SALES on #${OTHER} (made and owned by someone else): Edit is DISABLED and says why (only the creator, the owner, a manager or an admin)`, otherBtn.disabled && /created this company, its owner, a manager or an admin/.test(otherBtn.title), JSON.stringify(otherBtn));
    await openCompany(page, TARGET);
    check(`1  REAL: SALES on #${TARGET} (SALES made it): Edit is ENABLED`, !(await page.locator('#companyEditButton').isDisabled()));

    // ================= REAL: the form =================
    await startEdit(page);
    await page.waitForFunction(() => document.querySelectorAll('#companyOwner option').length > 2, null, { timeout: 10000 }).catch(() => {}); // the people list
    const prefill = await page.evaluate(() => ({ name: document.getElementById('companyName').value, domain: document.getElementById('companyDomain').value, country: document.getElementById('companyCountry').value, kind: document.getElementById('companyKind').value, ref: document.getElementById('companyExternalRef').value, owner: document.getElementById('companyOwner').value, ownerOptions: [...document.querySelectorAll('#companyOwner option')].map((o) => o.textContent), kinds: [...document.querySelectorAll('#companyKind option')].map((o) => o.value) }));
    check('2  REAL: the form opens prefilled with exactly what the server holds (name, domain, country, type, reference), type has no "Not set" (it can never be cleared)',
      prefill.name === before.displayName && prefill.domain === (before.primaryDomain || '') && prefill.country === (before.countryCode || '') && prefill.kind === before.entityKind && prefill.ref === (before.externalRef || '') && !prefill.kinds.includes(''), JSON.stringify(prefill));
    // Since step 2 (2026-12-07) the owner is a people picker: "Keep current owner (...)", then every active person, then "Remove the owner" if there is one.
    check(`2  REAL: the owner defaults to "Keep current owner (${before.ownerId ? before.ownerName : 'Unassigned'})", lists the people (${sales.user.name} among them) and, with no owner, no "Remove the owner"`,
      prefill.owner === 'keep' && prefill.ownerOptions[0].includes(before.ownerId ? before.ownerName : 'Unassigned') && prefill.ownerOptions.some((o) => o.startsWith(sales.user.name)) && !prefill.ownerOptions.includes('Remove the owner'), JSON.stringify(prefill.ownerOptions));
    const parts2 = { save: await page.locator('#companyEditForm button[type="submit"]').isDisabled(), edit: await page.locator('#companyEditButton').isDisabled(), factsHidden: !/Identity confidence/.test(await page.locator('#companyHeader').innerText()) };
    // The header's facts are what the form replaces (other cards lower on the page may also mention identity confidence).
    check('2  REAL: Save is disabled while nothing has changed (and says so); Edit is disabled while editing; the facts are hidden', parts2.save && parts2.edit && parts2.factsHidden, JSON.stringify(parts2));
    log.puts.length = 0;
    await page.fill('#companyName', 'changed'); await page.fill('#companyName', before.displayName);
    check('3  REAL: changing a field and typing the original back makes Save disabled again', await page.locator('#companyEditForm button[type="submit"]').isDisabled());
    await page.fill('#companyExternalRef', 'whatever'); await page.click('#companyEditForm button:has-text("Cancel")');
    check('3  REAL: Cancel closes the form, sends nothing, and the page shows the stored values again', log.puts.length === 0 && (await page.locator('#companyEditForm').count()) === 0 && /Identity confidence/.test(await pageText(page)) && !/whatever/.test(await pageText(page)));

    // ================= REAL: rejected on the screen, NO request =================
    const noPut = async (name, set, field, rx) => {
      await startEdit(page); log.puts.length = 0; await set(); await save(page).catch(() => {}); await page.waitForTimeout(300);
      const message = await errText(page, field);
      check(`4  REAL: ${name}: message on the field, NO request`, log.puts.length === 0 && rx.test(message), `${message} | puts=${log.puts.length}`);
      await page.click('#companyEditForm button:has-text("Cancel")');
    };
    await noPut('the name emptied', () => page.fill('#companyName', ''), 'companyName', /This field is required/);
    await noPut('the name only spaces', () => page.fill('#companyName', '     '), 'companyName', /This field is required/);
    await noPut('the name 256 characters', () => page.fill('#companyName', 'x'.repeat(256)), 'companyName', /no more than 255/);
    await noPut('domain is a web address', () => page.fill('#companyDomain', 'https://x.com/a'), 'companyDomain', /domain only/);
    await noPut('country "U1"', () => page.fill('#companyCountry', 'U1'), 'companyCountry', /two-letter/);
    await noPut('external reference 256 characters', () => page.fill('#companyExternalRef', 'r'.repeat(256)), 'companyExternalRef', /no more than 255/);

    // ================= REAL: edit one field =================
    await startEdit(page); log.puts.length = 0;
    const ref1 = `EDIT-${TS}`;
    await page.fill('#companyExternalRef', `  ${ref1}  `);
    check('5  REAL: after one change Save becomes enabled', !(await page.locator('#companyEditForm button[type="submit"]').isDisabled()));
    await save(page); await page.waitForSelector('#companyUpdatedNote', { timeout: 10000 });
    const t1 = await truthOf(TARGET);
    check('5  REAL: changing ONLY the external reference sends ONE PUT with a bearer and exactly {company_id, external_ref (trimmed)} plus the version check expected_updated_at', log.puts.length === 1 && log.puts[0].auth?.startsWith('Bearer ') && JSON.stringify(body(log)) === JSON.stringify({ company_id: TARGET, external_ref: ref1 }) && versionSent(log), JSON.stringify(log.puts[0]?.body));
    check('5  REAL: the form closes, "Company updated." shows, the page shows the new reference, and the server changed ONLY that field (and updatedAt)',
      (await page.locator('#companyEditForm').count()) === 0 && fact(await pageText(page), 'External reference', ref1) && t1.externalRef === ref1 && Object.keys(before).filter((k) => !['externalRef', 'updatedAt'].includes(k)).every((k) => t1[k] === before[k]) && t1.updatedAt !== before.updatedAt);
    await page.reload(); await page.waitForSelector('#companyHeader');
    check('5  REAL: after a reload the saved reference is still shown and the "updated" note is gone (the page reflects the server)', fact(await pageText(page), 'External reference', ref1) && (await page.locator('#companyUpdatedNote').count()) === 0);

    // ================= REAL: edit everything =================
    await page.waitForFunction(() => document.querySelector('#companyEditButton')?.title !== 'Loading your profile…');
    await startEdit(page);
    check('6  REAL: reopening the form shows the NEW saved reference, not the old one', (await page.inputValue('#companyExternalRef')) === ref1);
    log.puts.length = 0;
    const name2 = `${before.displayName}-edited-${TS}`;
    await fillAll(page, { companyName: `  ${name2}  `, companyDomain: ' edited.example.com ', companyCountry: 'gb', companyKind: 'BOTH', companyOwner: String(sales.user.userId) });
    await save(page); await page.waitForSelector('#companyUpdatedNote', { timeout: 10000 });
    const t2 = await truthOf(TARGET); const text2 = await pageText(page);
    check('6  REAL: changing name, domain, country, type and owner sends ONLY those: trimmed name, trimmed domain, country in capitals, BOTH, owner_id = the signed-in user (the unchanged reference is NOT sent)',
      JSON.stringify(body(log)) === JSON.stringify({ company_id: TARGET, display_name: name2, entity_kind: 'BOTH', primary_domain: 'edited.example.com', country_code: 'GB', owner_id: sales.user.userId }), JSON.stringify(body(log)));
    check('6  REAL: the page shows what the server stored (name, United Kingdom, Both, domain, owner name) and the server agrees',
      t2.displayName === name2 && t2.countryCode === 'GB' && t2.entityKind === 'BOTH' && t2.primaryDomain === 'edited.example.com' && t2.ownerId === sales.user.userId && text2.includes(name2) && /United Kingdom/.test(text2) && /Both/.test(text2) && text2.includes('edited.example.com') && fact(text2, 'Owner', sales.user.name) && t2.externalRef === ref1, `${t2.displayName} ${t2.countryCode} ${t2.ownerName}`);

    // ================= REAL: clear fields and the owner =================
    await startEdit(page);
    const ownerOptions = await page.$$eval('#companyOwner option', (o) => o.map((x) => x.value));
    check('7  REAL: now that the signed-in user owns it, the choices are "keep", the OTHER people and "remove" (the owner is not listed twice)', ownerOptions[0] === 'keep' && ownerOptions.at(-1) === 'none' && !ownerOptions.includes(String(sales.user.userId)), JSON.stringify(ownerOptions));
    log.puts.length = 0;
    await fillAll(page, { companyDomain: '', companyCountry: '', companyExternalRef: '', companyOwner: 'none' });
    await save(page); await page.waitForSelector('#companyUpdatedNote', { timeout: 10000 });
    const t3 = await truthOf(TARGET); const text3 = await pageText(page);
    check('7  REAL: emptying domain, country and reference and removing the owner sends null for each (name and type are not sent)',
      JSON.stringify(body(log)) === JSON.stringify({ company_id: TARGET, primary_domain: null, country_code: null, external_ref: null, owner_id: null }), JSON.stringify(body(log)));
    check('7  REAL: the server cleared them, kept the name and type, and the page says Unknown / Unassigned (not blank, not 0)', t3.primaryDomain === null && t3.countryCode === null && t3.externalRef === null && t3.ownerId === null && t3.displayName === name2 && t3.entityKind === 'BOTH' && fact(text3, 'Owner', 'Unassigned') && fact(text3, 'External reference', 'Unknown'));

    // ================= SIM: server answers on the real company page =================
    const simBody = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await startEdit(page);
    await page.fill('#companyName', 'SIM name');
    await page.route(UPDATE, (r) => r.fulfill(simBody(400, { status: false, message: 'Validation Error', error: [{ display_name: ['This field may not be blank.'], country_code: ['This value does not match the required pattern.'] }] })));
    await save(page); await page.waitForTimeout(500);
    check('8  SIM: server field errors (400) appear next to those fields, no red banner, typed values kept, Save still usable', /may not be blank/.test(await errText(page, 'companyName')) && /required pattern/.test(await errText(page, 'companyCountry')) && (await page.locator('#companyEditForm .alert-danger').count()) === 0 && (await page.inputValue('#companyName')) === 'SIM name' && !(await page.locator('#companyEditForm button[type="submit"]').isDisabled()));
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(simBody(400, { status: false, message: 'Validation Error', error: [{ owner_id: ['No active user has this id'] }] })));
    await page.selectOption('#companyOwner', 'keep'); await save(page); await page.waitForTimeout(500);
    check('8  SIM: a 400 on owner_id shows next to the Account owner choice', /No active user/.test(await errText(page, 'companyOwner')));
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(simBody(403, { status: false, message: 'Only the person who created this record, the sales owner of its company, a manager or an admin can change it', error: ['Only the person who created this record, the sales owner of its company, a manager or an admin can change it'] })));
    await save(page); await page.waitForSelector('#companyEditForm .alert-danger');
    check('8  SIM: a 403 from the server shows its readable message in the form, keeps the typed values and keeps the form open', /can change it/.test(await page.locator('#companyEditForm .alert-danger').innerText()) && (await page.inputValue('#companyName')) === 'SIM name');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(simBody(404, { status: false, message: 'Company not found', error: ['Company not found'] })));
    await save(page); await page.waitForSelector('#companyEditForm .alert-danger');
    check('8  SIM: a 404 (the company was deactivated meanwhile) says "Company not found" in the form and keeps the typed values', /Company not found/.test(await page.locator('#companyEditForm .alert-danger').innerText()) && (await page.inputValue('#companyName')) === 'SIM name');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(simBody(500, { status: false, message: 'Server Error', error: ['no such table: companies'] })));
    await save(page); await page.waitForSelector('#companyEditForm .alert-danger');
    check('8  SIM: a 500 shows a generic message, the raw server text never appears, the typed values stay', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#companyEditForm .alert-danger').innerText()) && (await page.inputValue('#companyName')) === 'SIM name');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.abort());
    await save(page); await page.waitForSelector('#companyEditForm .alert-danger');
    check('8  SIM: server unreachable: friendly message, form and values kept', /Cannot reach the server/.test(await page.locator('#companyEditForm .alert-danger').innerText()) && (await page.inputValue('#companyName')) === 'SIM name');
    await page.unroute(UPDATE);
    let hits = 0;
    await page.route(UPDATE, async (r) => { hits += 1; await sleep(1500); r.fulfill(simBody(500, { status: false, message: 'Server Error', error: ['x'] })); });
    await page.click('#companyEditForm button[type="submit"]'); await page.click('#companyEditForm button[type="submit"]', { force: true, timeout: 800 }).catch(() => {});
    const pending = { label: await page.locator('#companyEditForm button[type="submit"]').innerText(), disabled: await page.locator('#companyEditForm button[type="submit"]').isDisabled() };
    await page.waitForTimeout(2200);
    check('8  SIM: a double click sends ONE request; while pending the button reads "Saving…" and is disabled', hits === 1 && pending.label === 'Saving…' && pending.disabled, `requests=${hits} ${JSON.stringify(pending)}`);
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(simBody(200, { status: true, message: 'Company updated', data: { ...t3, displayName: 'SIM RENAMED BY SERVER', updatedAt: '2026-11-01T00:00:00Z' } })));
    await save(page); await page.waitForSelector('#companyUpdatedNote');
    check('8  SIM: the page shows what the SERVER answered (a different name than typed), not what was typed', (await page.locator('#companyHeader h1').innerText()) === 'SIM RENAMED BY SERVER');
    await page.unroute(UPDATE);
    consoleAll.push(...log.console); await ctx.close();

    // ================= REAL: ADMIN and MANAGER may open the editor on someone else's company =================
    for (const [who, email, password] of [['ADMIN', E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD], ['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD]]) {
      await sleep(14000);
      ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
      await uiLogin(page, email, password);
      await openCompany(page, TARGET);
      const enabled = !(await page.locator('#companyEditButton').isDisabled());
      if (enabled) { await startEdit(page); }
      check(`9  REAL: ${who} can edit a company made by SALES (Edit enabled, form opens prefilled with the server values); nothing saved`, enabled && (await page.inputValue('#companyName')) === name2 && log.puts.length === 0);
      consoleAll.push(...log.console); await ctx.close();
    }
  } finally {
    if (TARGET) await restore();
    for (const id of [TARGET, OTHER].filter(Boolean)) console.log(`DELETE throwaway #${id}: HTTP ${(await call(`companies/company/delete/?company_id=${id}`, { method: 'DELETE' })).status}`);
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('10 console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
