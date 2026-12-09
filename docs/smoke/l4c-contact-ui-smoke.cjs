// UI smoke test for "Mark as verified" on the contact page (PUT companies/contact/verify/, backlog item L4c, contact half). It WRITES to the
// SAMPLE database only (port 8001): one throwaway company with four contacts and two confirmed claims; it verifies ONE contact through the
// screen, then edits that contact's email through the screen. It refuses any other API address. REAL = the actual backend; SIM = a labelled
// stand-in for the verify request (UI logic only, NOT the server). Needs BACKEND (the path of ../tradepilot) and manager and sales logins.
const { createRequire } = require('module');
const { execSync } = require('child_process');
const path = require('path');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const BACKEND = process.env.BACKEND || path.resolve(process.cwd(), '../tradepilot');
const E = process.env;
if (!/:8001\//.test(API + '/')) { console.error('refusing to run: API_URL must be the sample backend on port 8001'); process.exit(2); }
const results = [];
const check = (name, ok, detail = '') => { results.push(Boolean(ok)); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const send = async (method, url, token, body) => (await (await fetch(`${API}/${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json());
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const token = (await send('POST', 'auth/login/', null, { email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD })).data.accessToken;
  const tag = String(Date.now()).slice(-7);
  const CO = (await send('POST', 'companies/company/create/', token, { display_name: `L4CC-UI ${tag}` })).data.companyId;
  const mk = async (body) => (await send('POST', 'companies/contact/create/', token, { company_id: CO, ...body })).data.contactId;
  const emailOk = `ok.${tag}@example.com`;
  const c = { ok: await mk({ full_name: 'Verifiable Person', email: emailOk }), noEvidence: await mk({ full_name: 'No Evidence Person', email: `none.${tag}@example.com` }), bare: await mk({ full_name: 'Bare Person' }) };
  const seeded = execSync(`cd "${BACKEND}" && DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=${CO} FIELD=people.email_1 VALUE=${emailOk} .venv/bin/python manage.py shell < "${path.resolve(__dirname, 'l4c-contact-seed.py')}"`, { shell: '/bin/bash' }).toString();
  const claim = Number(seeded.match(/CLAIM=(\d+)/)[1]);
  const confirmed = await send('POST', 'evidence/claim/verify/', token, { claim_id: claim, note: 'checked by the suite' });
  const getContact = async (id) => (await (await fetch(`${API}/companies/contact/get/?contact_id=${id}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;

  const browser = await chromium.launch();
  const open = async (email, password) => {
    await pause(7000); // the server allows about 10 sign-ins a minute per address
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1200 } });
    const writes = []; const puts = [];
    await ctx.route('**/api/v1/**', (route) => { const r = route.request(); const p = new URL(r.url()).pathname; const ok = r.method() === 'PUT' && /\/companies\/contact\/(verify|update)\/$/.test(p); if (r.method() !== 'GET' && !/\/auth\//.test(p) && !ok) { writes.push(`${r.method()} ${p}`); return route.abort(); } return route.continue(); });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on('request', (r) => { if (r.method() === 'PUT' && /\/companies\/contact\/(verify|update)\//.test(r.url())) puts.push({ url: r.url(), body: r.postData() }); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    return { ctx, page, puts, writes };
  };
  const show = async (page, id) => { await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000); await page.goto(`${BASE}/contact-detail?id=${id}`); await page.waitForSelector('#contactHeader'); await page.waitForTimeout(500); };
  const header = async (page) => (await page.locator('#contactHeader').innerText()).replace(/\s+/g, ' ');

  check('0  setup: the claim naming the contact\'s email is confirmed on the server', confirmed.status !== false, confirmed.message);
  const s = await open(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await show(s.page, c.ok);
  check('1  REAL: Sales sees no verify button', (await s.page.locator('#contactVerifyButton').count()) === 0);
  await s.ctx.close();

  const m = await open(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const { page, puts } = m;
  await show(page, c.bare);
  check('2  REAL: a contact with no email or phone has the button disabled, with the reason', (await page.locator('#contactVerifyButton').isDisabled()) && /no email or phone/.test(await page.locator('#contactVerifyButton').getAttribute('title')));
  await show(page, c.noEvidence);
  check('3  REAL: the button reads "Mark as verified" for an unverified contact', (await page.locator('#contactVerifyButton').innerText()) === 'Mark as verified');
  await page.click('#contactVerifyButton');
  check('4  REAL: the panel explains the evidence rule and holds the other buttons', /verified<\/b> value|verified value/.test(await page.locator('#contactVerifyHelp').innerText()) && /confirm the claim/i.test(await page.locator('#contactVerifyHelp').innerText()) && (await page.locator('#contactVerifyButton').isDisabled()) && (await page.locator('#contactEditButton').count()) === 1);
  await page.keyboard.press('Escape'); await page.click('#contactVerifyCancel');
  check('5  REAL: Cancel sends nothing', puts.length === 0 && (await page.locator('#contactVerifyPanel').count()) === 0);
  await page.click('#contactVerifyButton'); await page.click('#contactVerifySave'); await page.waitForTimeout(800);
  check('6  REAL: a contact with no verified evidence: the server\'s 409 words are shown, nothing changes, and it can be tried again after the claim is confirmed', /No verified evidence names this contact/.test(await page.locator('#contactVerifyPanel').innerText()) && puts.length === 1 && /User-provided/i.test(await header(page)) && (await page.locator('#contactVerifySave').count()) === 1, (await header(page)));
  await page.click('#contactVerifyCancel');

  await show(page, c.ok); puts.length = 0;
  await page.click('#contactVerifyButton'); await page.dblclick('#contactVerifySave'); await page.waitForSelector('#contactVerifiedNote'); await page.waitForTimeout(600);
  check('7  REAL: ONE request on a double click, id in the body only', puts.length === 1 && JSON.stringify(JSON.parse(puts[0].body)) === JSON.stringify({ contact_id: c.ok }) && !/\?/.test(puts[0].url), puts[0] && puts[0].url);
  const after = await getContact(c.ok);
  check('8  REAL: the server holds VERIFIED with a time', after.verificationStatus === 'VERIFIED' && after.lastVerifiedAt);
  check('9  REAL: the page shows the Verified badge, the success note, a closed panel and the new "Last verified" date', /Verified/.test(await header(page)) && (await page.locator('#contactVerifyPanel').count()) === 0 && /Contact verified/.test(await page.locator('#contactVerifiedNote').innerText()) && !/Last verified\s*Unknown/.test((await page.locator('#contactDetails, #contactRecord, section.page').first().innerText()).replace(/\s+/g, ' ')));
  check('10 REAL: the button now reads "Renew verification"', (await page.locator('#contactVerifyButton').innerText()) === 'Renew verification');

  // edit the email: the badge goes back
  puts.length = 0;
  await page.click('#contactEditButton'); await page.fill('#contactEmail', `changed.${tag}@example.com`);
  await page.click('#contactEditForm button[type="submit"]'); await page.waitForSelector('#contactUpdatedNote'); await page.waitForTimeout(600);
  const edited = await getContact(c.ok);
  check('11 REAL: after changing the email the server has USER_PROVIDED and no verified time', edited.verificationStatus === 'USER_PROVIDED' && edited.lastVerifiedAt === null);
  check('12 REAL: the page shows the badge going back, with a note saying why', !/\bVerified\b/.test((await page.locator('#contactHeader .status-pill, #contactHeader .pill').first().innerText())) && /verification was removed/.test(await page.locator('#contactVerifiedNote').innerText()));
  check('13 REAL: no other write left the browser', m.writes.length === 0, m.writes.join(','));

  // ---- stand-ins ----
  const sim = async (status, body) => { const h = (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }); await page.route('**/companies/contact/verify/**', h); return () => page.unroute('**/companies/contact/verify/**', h); };
  await show(page, c.noEvidence);
  let off = await sim(500, { status: false, message: 'x', error: ['Traceback raw text'] });
  await page.click('#contactVerifyButton'); await page.click('#contactVerifySave'); await page.waitForTimeout(700);
  const t500 = await page.locator('#contactVerifyPanel').innerText();
  check('14 SIM: a server error shows a general message, never its text, says it may be saved, and offers only Close', !/Traceback/.test(t500) && /may already be saved/.test(t500) && (await page.locator('#contactVerifySave').count()) === 0); await off();
  await page.click('#contactVerifyCancel');
  off = await sim(404, { status: false, message: 'x', error: ['Contact not found'] });
  await page.click('#contactVerifyButton'); await page.click('#contactVerifySave'); await page.waitForTimeout(700);
  check('15 SIM: a 404 shows the message and offers only Close', /Contact not found/.test(await page.locator('#contactVerifyPanel').innerText()) && (await page.locator('#contactVerifySave').count()) === 0); await off();
  await m.ctx.close(); await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed (throwaway company #${CO})`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
