// UI smoke test for Edit contact (PUT companies/contact/update/).
// WRITES DATA: it really EDITS one SMOKE test contact (default #16, added by the SALES user, in SMOKE company 26 owned by ADMIN) and
// RESTORES it in a finally block (snapshot first; only updatedAt differs afterwards). The other SMOKE contacts (#15, #17, #18, #19)
// are only opened and must be unchanged at the end. NEVER point TARGET_ID at one of the owner's company-14 contacts (#1 to #12).
// Server errors are a labelled stand-in (SIM) that proves UI logic only, NOT the server. One REAL request tries a DUPLICATE email
// and is expected to be refused (409); if it were accepted, the restore undoes it.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const TARGET = Number(E.TARGET_ID || 16);     // added by SALES, company 26 (owned by ADMIN)
const NOT_MINE = Number(E.NOT_MINE_ID || 15); // added by ADMIN, company 26 (owned by ADMIN)
const CO_OWNED = Number(E.CO_OWNED_ID || 17); // added by ADMIN, company 27 (owned by SALES)
const DUP_OWNER = Number(E.DUP_ID || 19);     // holds the email used for the duplicate attempt (company 26)
const WATCH = [NOT_MINE, CO_OWNED, 18, DUP_OWNER];
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const UPDATE = '**/api/v1/companies/contact/update/**';
const TS = Math.floor(Date.now() / 1000);

let token = null;
const call = async (path, init = {}) => { const r = await fetch(`${API}/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } }); return { status: r.status, json: await r.json() }; };
const truthOf = async (id) => (await call(`companies/contact/get/?contact_id=${id}`)).json.data;
function track(page) {
  const log = { puts: [], company: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (r.method() === 'PUT' && u.pathname.endsWith('/contact/update/')) log.puts.push({ body: JSON.parse(r.postData() || '{}'), auth: r.headers().authorization });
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
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(600); };
const open = async (page, id) => { await go(page, `/contact-detail?id=${id}`); await page.waitForSelector('#contactHeader'); await page.waitForFunction(() => !/Loading your profile/.test(document.querySelector('#contactEditButton')?.title || '')); };
const settled = (page) => page.waitForFunction(() => !/Checking whether/.test(document.querySelector('#contactEditButton')?.title || ''), null, { timeout: 8000 });
const startEdit = async (page) => { await page.click('#contactEditButton'); await page.waitForSelector('#contactEditForm'); };
const save = (page) => page.click('#contactEditForm button[type="submit"]');
const errText = (page, id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));
const pageText = (page) => page.locator('.page').innerText().then((t) => t.replace(/[ \t]+/g, ' '));
const SELECTS = /Seniority|Department|BuyingRole|Influence|Channel/;
const fillAll = async (page, v) => { for (const [id, value] of Object.entries(v)) { if (id === 'contactDoNotContact') { await (value ? page.check(`#${id}`) : page.uncheck(`#${id}`)); } else if (SELECTS.test(id)) await page.selectOption(`#${id}`, value); else await page.fill(`#${id}`, value); } };
const detail = (text, label, value) => new RegExp(`${label}\\s+${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text);
const sameBody = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b).sort());

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
  const admin = await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  token = admin.accessToken;
  const before = await truthOf(TARGET);
  const watchBefore = {}; for (const id of WATCH) watchBefore[id] = await truthOf(id);
  const dupEmail = watchBefore[DUP_OWNER].email;
  console.log(`INFO  editing #${TARGET} "${before.fullName}" (added by ${before.createdById}, company ${before.companyId}); ${WATCH.join(', ')} are only opened, never saved`);
  const restore = async () => {
    const r = await call('companies/contact/update/', { method: 'PUT', body: JSON.stringify({ contact_id: TARGET, full_name: before.fullName, job_title: before.jobTitle, seniority: before.seniority, department: before.department, buying_role: before.buyingRole, influence_level: before.influenceLevel, email: before.email, phone: before.phone, linkedin_url: before.linkedinUrl, preferred_channel: before.preferredChannel, external_ref: before.externalRef, do_not_contact: before.doNotContact }) });
    const after = await truthOf(TARGET);
    const diff = Object.keys(before).filter((k) => k !== 'updatedAt' && before[k] !== after[k]);
    console.log(`RESTORE #${TARGET}: HTTP ${r.status}; ${diff.length ? '!!! NOT RESTORED: ' + diff.join(', ') : 'identical to the snapshot except updatedAt'}`);
    for (const id of WATCH) console.log(`CHECK #${id} untouched: ${JSON.stringify(watchBefore[id]) === JSON.stringify(await truthOf(id)) ? 'yes' : '!!! CHANGED'}`);
  };

  try {
    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await sleep(10000);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);

    // ================= REAL: who sees an enabled Edit button (SALES) =================
    log.company.length = 0;
    await open(page, TARGET);
    check(`1  REAL: SALES on #${TARGET} (SALES added it): Edit is ENABLED at once, with NO company lookup`, !(await page.locator('#contactEditButton').isDisabled()) && log.company.length === 0, `lookups=${log.company.length}`);
    log.company.length = 0;
    await open(page, NOT_MINE); await settled(page);
    const nm = { disabled: await page.locator('#contactEditButton').isDisabled(), title: await page.locator('#contactEditButton').getAttribute('title') };
    check(`1  REAL: SALES on #${NOT_MINE} (added by ADMIN, in a company ADMIN owns): after ONE company lookup Edit is DISABLED and says why`, nm.disabled && /added this contact, the owner of its company, a manager or an admin/.test(nm.title) && log.company.length === 1 && log.company[0].company_id === String(watchBefore[NOT_MINE].companyId), JSON.stringify({ ...nm, lookups: log.company.length }));
    log.company.length = 0;
    await open(page, CO_OWNED); await settled(page);
    check(`1  REAL: SALES on #${CO_OWNED} (added by ADMIN, but in a company SALES OWNS): Edit is ENABLED once the owner is known`, !(await page.locator('#contactEditButton').isDisabled()) && log.company.length === 1, `lookups=${log.company.length}`);

    // ================= REAL: the form =================
    await open(page, TARGET); await startEdit(page);
    const pre = await page.evaluate(() => { const v = (id) => document.getElementById(id).value; return { name: v('contactFullName'), title: v('contactJobTitle'), sen: v('contactSeniority'), dep: v('contactDepartment'), role: v('contactBuyingRole'), inf: v('contactInfluence'), email: v('contactEmail'), phone: v('contactPhone'), li: v('contactLinkedin'), ch: v('contactChannel'), ref: v('contactExternalRef'), dnc: document.getElementById('contactDoNotContact').checked, company: document.getElementById('contactEditCompany').innerText }; });
    check('2  REAL: the form opens prefilled with exactly what the server holds (all 12 fields) and shows the company as text that cannot be changed',
      pre.name === before.fullName && pre.title === (before.jobTitle || '') && pre.sen === (before.seniority || '') && pre.dep === (before.department || '') && pre.role === (before.buyingRole || '') && pre.inf === (before.influenceLevel || '') && pre.email === (before.email || '') && pre.phone === (before.phone || '') && pre.li === (before.linkedinUrl || '') && pre.ch === (before.preferredChannel || '') && pre.ref === (before.externalRef || '') && pre.dnc === before.doNotContact && pre.company.includes(before.companyName) && /cannot be moved/.test(pre.company), JSON.stringify(pre).slice(0, 220));
    check('2  REAL: Save is disabled while nothing has changed (and says so); Edit is disabled while editing; the three cards are hidden; no company picker is offered', (await page.locator('#contactEditForm button[type="submit"]').isDisabled()) && (await page.locator('#contactEditButton').isDisabled()) && (await page.locator('#contactDetails').count()) === 0 && (await page.locator('#contactCompanySearch').count()) === 0);
    log.puts.length = 0;
    await page.fill('#contactFullName', 'changed'); await page.fill('#contactFullName', before.fullName);
    await page.selectOption('#contactSeniority', 'VP'); await page.selectOption('#contactSeniority', before.seniority || '');
    check('3  REAL: changing fields and putting the original values back makes Save disabled again', await page.locator('#contactEditForm button[type="submit"]').isDisabled());
    await page.fill('#contactPhone', 'whatever'); await page.click('#contactEditForm button:has-text("Cancel")');
    check('3  REAL: Cancel closes the form, sends nothing, and the page shows the stored values again', log.puts.length === 0 && (await page.locator('#contactEditForm').count()) === 0 && (await page.locator('#contactDetails').count()) === 1 && !/whatever/.test(await pageText(page)));

    // ================= REAL: rejected on the screen, NO request (and a net that aborts any update) =================
    await page.route(UPDATE, (r) => r.abort());
    const noPut = async (name, set, id, rx) => {
      await page.reload(); await page.waitForSelector('#contactHeader'); await page.waitForFunction(() => !/Loading your profile/.test(document.querySelector('#contactEditButton')?.title || ''));
      await startEdit(page); log.puts.length = 0; await set(); await save(page).catch(() => {}); await page.waitForTimeout(300);
      const message = await errText(page, id);
      check(`4  REAL: ${name}: message on the field, NO request`, log.puts.length === 0 && rx.test(message), `${message} | puts=${log.puts.length}`);
    };
    await noPut('the name emptied', () => page.fill('#contactFullName', ''), 'contactFullName', /This field is required/);
    await noPut('the name only spaces', () => page.fill('#contactFullName', '     '), 'contactFullName', /This field is required/);
    await noPut('the name 256 characters', () => page.fill('#contactFullName', 'x'.repeat(256)), 'contactFullName', /no more than 255/);
    await noPut('email "a@"', () => page.fill('#contactEmail', 'a@'), 'contactEmail', /valid email/);
    await noPut('LinkedIn "javascript:alert(1)"', () => page.fill('#contactLinkedin', 'javascript:alert(1)'), 'contactLinkedin', /valid web address/);
    await noPut('LinkedIn "ftp://x.com/y"', () => page.fill('#contactLinkedin', 'ftp://x.com/y'), 'contactLinkedin', /valid web address/);
    await noPut('phone of 51 characters', () => page.fill('#contactPhone', '1'.repeat(51)), 'contactPhone', /no more than 50/);
    await noPut('job title of 256 characters', () => page.fill('#contactJobTitle', 'j'.repeat(256)), 'contactJobTitle', /no more than 255/);
    await noPut('external reference of 256 characters', () => page.fill('#contactExternalRef', 'r'.repeat(256)), 'contactExternalRef', /no more than 255/);
    await page.unroute(UPDATE);
    await page.reload(); await page.waitForSelector('#contactHeader'); await page.waitForFunction(() => !/Loading your profile/.test(document.querySelector('#contactEditButton')?.title || ''));

    // ================= REAL: change one field =================
    await startEdit(page); log.puts.length = 0;
    const phone1 = `+1 555 ${String(TS).slice(-4)}`;
    await page.fill('#contactPhone', `  ${phone1}  `);
    await save(page); await page.waitForSelector('#contactUpdatedNote', { timeout: 10000 });
    const t1 = await truthOf(TARGET);
    check('5  REAL: changing ONLY the phone sends ONE PUT with a bearer and exactly {contact_id, phone (trimmed)}', log.puts.length === 1 && log.puts[0].auth?.startsWith('Bearer ') && sameBody(log.puts[0].body, { contact_id: TARGET, phone: phone1 }), JSON.stringify(log.puts[0]?.body));
    check('5  REAL: the form closes, "Contact updated." shows, the page shows the new phone, and the server changed ONLY that field (and updatedAt)',
      (await page.locator('#contactEditForm').count()) === 0 && detail(await pageText(page), 'Phone', phone1) && t1.phone === phone1 && Object.keys(before).filter((k) => !['phone', 'updatedAt'].includes(k)).every((k) => t1[k] === before[k]) && t1.updatedAt !== before.updatedAt);
    await page.reload(); await page.waitForSelector('#contactHeader');
    check('5  REAL: after a reload the saved phone is still shown and the "updated" note is gone', detail(await pageText(page), 'Phone', phone1) && (await page.locator('#contactUpdatedNote').count()) === 0);

    // ================= REAL: change everything =================
    await page.waitForFunction(() => !/Loading your profile/.test(document.querySelector('#contactEditButton')?.title || ''));
    await startEdit(page);
    check('6  REAL: reopening the form shows the NEW saved phone, not the old one', (await page.inputValue('#contactPhone')) === phone1);
    const name2 = `${before.fullName} edited ${TS}`; const email2 = `Edited.${TS}@Example.com`;
    const v2 = { contactFullName: `  ${name2}  `, contactJobTitle: ' Edited Title ', contactSeniority: 'DIRECTOR', contactDepartment: 'QUALITY', contactBuyingRole: 'FINAL_APPROVER', contactInfluence: 'LOW', contactEmail: ` ${email2} `, contactPhone: '+44 20 7946 0000', contactLinkedin: ` https://www.linkedin.com/in/edited-${TS} `, contactChannel: 'CALL', contactExternalRef: ` EDIT-${TS} `, contactDoNotContact: true };
    await fillAll(page, v2);
    log.puts.length = 0;
    await save(page); await page.waitForSelector('#contactUpdatedNote', { timeout: 10000 });
    const t2 = await truthOf(TARGET); const text2 = await pageText(page);
    check('6  REAL: changing every field sends ONLY the fields that differ, trimmed (email as typed; the unchanged phone is changed too here), and do_not_contact as a real boolean',
      sameBody(log.puts[0]?.body, { contact_id: TARGET, full_name: name2, job_title: 'Edited Title', seniority: 'DIRECTOR', department: 'QUALITY', buying_role: 'FINAL_APPROVER', influence_level: 'LOW', email: email2, phone: '+44 20 7946 0000', linkedin_url: `https://www.linkedin.com/in/edited-${TS}`, preferred_channel: 'CALL', external_ref: `EDIT-${TS}`, do_not_contact: true }), JSON.stringify(log.puts[0]?.body));
    check('6  REAL: the page shows what the SERVER stored (lower-cased email, Director, Quality, Final approver, Low, Call, reference) and the server agrees',
      t2.fullName === name2 && t2.email === email2.toLowerCase() && t2.seniority === 'DIRECTOR' && t2.doNotContact === true && t2.companyId === before.companyId && text2.includes(name2) && text2.includes(email2.toLowerCase()) && detail(text2, 'Seniority', 'Director') && detail(text2, 'Department', 'Quality') && detail(text2, 'Buying role', 'Final approver') && detail(text2, 'Influence', 'Low') && detail(text2, 'Preferred channel', 'Call') && detail(text2, 'External reference', `EDIT-${TS}`));
    check('6  REAL: ticking Do not contact shows the red badge and note, and disables Start follow-up, straight after the save', (await page.locator('#contactHeader .badge.text-bg-danger').count()) === 1 && (await page.locator('#contactDncNote').count()) === 1 && (await page.locator('#contactHeader button:has-text("Start follow-up")').isDisabled()));

    // ================= REAL: email in other capitals is NOT a change; duplicate email is refused =================
    await startEdit(page);
    await page.fill('#contactEmail', email2.toUpperCase().replace('@EXAMPLE.COM', '@example.com'));
    check('7  REAL: typing the current email in other capitals is NOT a change (the server lower-cases it): Save stays disabled', await page.locator('#contactEditForm button[type="submit"]').isDisabled());
    await page.fill('#contactEmail', dupEmail.toUpperCase().replace('@EXAMPLE.COM', '@example.com'));
    log.puts.length = 0; await save(page); await page.waitForTimeout(1500);
    const tDup = await truthOf(TARGET);
    check('7  REAL: another contact\'s email in the SAME company (other capitals) is refused (409): the message sits beside the email box, the form and everything typed stay open, the stored email is unchanged',
      log.puts.length === 1 && /already exists/.test(await errText(page, 'contactEmail')) && (await page.locator('#contactEditForm').count()) === 1 && tDup.email === t2.email, `stored email ${tDup.email}`);
    await page.click('#contactEditForm button:has-text("Cancel")');

    // ================= REAL: clear fields =================
    await startEdit(page); log.puts.length = 0;
    await fillAll(page, { contactJobTitle: '', contactSeniority: '', contactDepartment: '', contactBuyingRole: '', contactInfluence: '', contactEmail: '', contactPhone: '', contactLinkedin: '', contactChannel: '', contactExternalRef: '', contactDoNotContact: false });
    await save(page); await page.waitForSelector('#contactUpdatedNote', { timeout: 10000 });
    const t3 = await truthOf(TARGET); const text3 = await pageText(page);
    check('8  REAL: emptying everything and unticking Do not contact sends null for each cleared field (enums as null, never ""), do_not_contact false, and NOT the name',
      sameBody(log.puts[0]?.body, { contact_id: TARGET, job_title: null, seniority: null, department: null, buying_role: null, influence_level: null, email: null, phone: null, linkedin_url: null, preferred_channel: null, external_ref: null, do_not_contact: false }), JSON.stringify(log.puts[0]?.body));
    check('8  REAL: the server cleared them and kept the name; the page says Unknown (not blank, not 0); the red badge and note are gone and Start follow-up is a link again',
      ['jobTitle', 'seniority', 'department', 'buyingRole', 'influenceLevel', 'email', 'phone', 'linkedinUrl', 'preferredChannel', 'externalRef'].every((k) => t3[k] === null) && t3.fullName === name2 && t3.doNotContact === false && detail(text3, 'Seniority', 'Unknown') && detail(text3, 'Phone', 'Unknown') && (await page.locator('#contactHeader .badge.text-bg-danger').count()) === 0 && (await page.locator('#contactDncNote').count()) === 0 && (await page.locator('#contactHeader a:has-text("Start follow-up")').count()) === 1);

    // ================= SIM: server answers =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await startEdit(page);
    await page.fill('#contactFullName', 'SIM name');
    await page.route(UPDATE, (r) => r.fulfill(sim(400, { status: false, message: 'Validation Error', error: [{ full_name: ['This field may not be blank.'], email: ['Enter a valid email address.'], linkedin_url: ['Enter a valid URL.'] }] })));
    await save(page); await page.waitForTimeout(500);
    check('9  SIM: server field errors (400) appear beside name, email and LinkedIn, no red banner, typed values kept, Save still usable', /may not be blank/.test(await errText(page, 'contactFullName')) && /valid email/.test(await errText(page, 'contactEmail')) && /valid URL/.test(await errText(page, 'contactLinkedin')) && (await page.locator('#contactEditForm .alert-danger').count()) === 0 && (await page.inputValue('#contactFullName')) === 'SIM name' && !(await page.locator('#contactEditForm button[type="submit"]').isDisabled()));
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(403, { status: false, message: 'Only the person who created this record, the sales owner of its company, a manager or an admin can change it', error: ['Only the person who created this record, the sales owner of its company, a manager or an admin can change it'] })));
    await save(page); await page.waitForSelector('#contactEditForm .alert-danger');
    check('9  SIM: a 403 shows the server\'s readable message in the form, keeps the typed values and the form open', /can change it/.test(await page.locator('#contactEditForm .alert-danger').innerText()) && (await page.inputValue('#contactFullName')) === 'SIM name');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(404, { status: false, message: 'Contact not found', error: ['Contact not found'] })));
    await save(page); await page.waitForSelector('#contactEditForm .alert-danger');
    check('9  SIM: a 404 (deactivated meanwhile) says "Contact not found" in the form and keeps the typed values', /Contact not found/.test(await page.locator('#contactEditForm .alert-danger').innerText()) && (await page.inputValue('#contactFullName')) === 'SIM name');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: contacts'] })));
    await save(page); await page.waitForSelector('#contactEditForm .alert-danger');
    check('9  SIM: a 500 shows a generic message; the raw server text never appears; typed values stay', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#contactEditForm .alert-danger').innerText()) && (await page.inputValue('#contactFullName')) === 'SIM name');
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.abort());
    await save(page); await page.waitForSelector('#contactEditForm .alert-danger');
    check('9  SIM: server unreachable: friendly message, form and values kept', /Cannot reach the server/.test(await page.locator('#contactEditForm .alert-danger').innerText()) && (await page.inputValue('#contactFullName')) === 'SIM name');
    await page.unroute(UPDATE);
    let hits = 0;
    await page.route(UPDATE, async (r) => { hits += 1; await sleep(1500); r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); });
    await page.click('#contactEditForm button[type="submit"]'); await page.click('#contactEditForm button[type="submit"]', { force: true, timeout: 800 }).catch(() => {});
    const pending = { label: await page.locator('#contactEditForm button[type="submit"]').innerText(), disabled: await page.locator('#contactEditForm button[type="submit"]').isDisabled() };
    await page.waitForTimeout(2200);
    check('9  SIM: a double click sends ONE request; while pending the button reads "Saving…" and is disabled', hits === 1 && pending.label === 'Saving…' && pending.disabled, `requests=${hits} ${JSON.stringify(pending)}`);
    await page.unroute(UPDATE);
    await page.route(UPDATE, (r) => r.fulfill(sim(200, { status: true, message: 'Contact updated', data: { ...t3, fullName: 'SIM RENAMED BY SERVER', updatedAt: '2026-11-01T00:00:00Z' } })));
    await save(page); await page.waitForSelector('#contactUpdatedNote');
    check('9  SIM: the page shows what the SERVER answered (a different name than typed), not what was typed', (await page.locator('#contactHeader h1').innerText()) === 'SIM RENAMED BY SERVER');
    await page.unroute(UPDATE);
    consoleAll.push(...log.console); await ctx.close();

    // ================= REAL: ADMIN and MANAGER =================
    for (const [who, email, password] of [['ADMIN', E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD], ['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD]]) {
      await sleep(14000);
      ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
      await uiLogin(page, email, password);
      log.company.length = 0;
      await open(page, TARGET);
      const enabled = !(await page.locator('#contactEditButton').isDisabled());
      if (enabled) await startEdit(page);
      check(`10 REAL: ${who} can edit a contact SALES added (Edit enabled with no company lookup; the form opens with the server values); nothing saved`, enabled && log.company.length === 0 && (await page.inputValue('#contactFullName')) === name2 && log.puts.length === 0, `lookups=${log.company.length}`);
      consoleAll.push(...log.console); await ctx.close();
    }
  } finally {
    await restore();
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('11 console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
