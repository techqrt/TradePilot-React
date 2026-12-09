// UI smoke test for "Confirm this value" on the evidence list (POST evidence/claim/verify/, backlog item L4c, claim half). It WRITES to the
// SAMPLE database only (port 8001): it makes one throwaway company, seeds researched claims into it with l4c-seed.py, and confirms ONE of
// them through the screen. It refuses any other API address. REAL = the actual backend; SIM = a labelled stand-in for the verify request
// (UI logic only, NOT the server). Needs BACKEND (path of ../tradepilot) and the manager and sales logins.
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
const post = async (url, token, body) => (await (await fetch(`${API}/${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json());
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const token = (await post('auth/login/', null, { email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD })).data.accessToken;
  const CO = (await post('companies/company/create/', token, { display_name: `L4C-UI ${Date.now()}` })).data.companyId;
  const seeded = execSync(`cd "${BACKEND}" && DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=${CO} .venv/bin/python manage.py shell < "${path.resolve(__dirname, 'l4c-seed.py')}"`, { shell: '/bin/bash' }).toString();
  const ids = Object.fromEntries([...seeded.matchAll(/^([A-Z0-9_]+)=(\d+)$/gm)].map((m) => [m[1], Number(m[2])]));
  const claimsOf = async () => (await (await fetch(`${API}/evidence/claim/get_all/?company_id=${CO}&limit=100`, { headers: { Authorization: `Bearer ${token}` } })).json()).data.data;

  const browser = await chromium.launch();
  const open = async (email, password) => {
    await pause(7000); // the server allows about 10 sign-ins a minute per address
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1200 } });
    const writes = [];
    await ctx.route('**/api/v1/**', (route) => { const r = route.request(); const verify = /\/evidence\/claim\/verify\/$/.test(new URL(r.url()).pathname); if (r.method() !== 'GET' && !/\/auth\//.test(r.url()) && !verify) { writes.push(`${r.method()} ${r.url()}`); return route.abort(); } return route.continue(); });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    const posts = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/evidence\/claim\/verify\//.test(r.url())) posts.push({ url: r.url(), body: r.postData() }); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    return { ctx, page, posts, writes };
  };
  const show = async (page, url = `/company?id=${CO}`) => { await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000); await page.goto(`${BASE}${url}`); await page.waitForSelector('#evidenceList'); await page.waitForTimeout(600); };
  const row = (page, id) => page.locator(`#evidenceList li[data-claim="${id}"]`);
  const buttons = (page) => page.locator('#evidenceList .claim-confirm');

  // SALES first: no button
  let s = await open(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await show(s.page);
  check('1  REAL: Sales sees no "Confirm this value" button', (await buttons(s.page).count()) === 0 && (await s.page.locator('#evidenceList li').count()) >= 4);
  await s.ctx.close();

  const m = await open(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const { page, posts } = m;
  await show(page);
  const offered = await page.locator('#evidenceList li:has(.claim-confirm)').evaluateAll((l) => l.map((x) => Number(x.getAttribute('data-claim'))));
  check('2  REAL: the button is on exactly the two confirmable claims (not the one with no quoted line, not the two in a conflict, not a restricted one)', JSON.stringify(offered.sort()) === JSON.stringify([ids.OK, ids.OK2].sort()), `${offered} vs ${ids.OK},${ids.OK2}`);
  check('3  REAL: the restricted claim is not listed at all', (await row(page, ids.RESTRICTED).count()) === 0);

  await row(page, ids.OK).locator('.claim-confirm').click();
  check('4  REAL: the form opens under that claim, and every other Confirm button is held', (await row(page, ids.OK).locator('#claimVerifyForm').count()) === 1 && (await page.locator('#evidenceList .claim-confirm[disabled]').count()) === 1);
  await page.click('#claimVerifySave');
  check('5  REAL: an empty note is refused on screen with no request', /Say what you checked/.test(await page.locator('#claimVerifyNoteError').innerText()) && posts.length === 0);
  await page.fill('#claimVerifyNote', '   '); await page.click('#claimVerifySave');
  check('6  REAL: a blank note is refused with no request', (await page.locator('#claimVerifyNoteError').count()) === 1 && posts.length === 0);
  await page.fill('#claimVerifyNote', 'x'.repeat(5001)); await page.click('#claimVerifySave');
  check('7  REAL: 5,001 characters is refused with no request, and the counter shows it', /5,000 characters or fewer/.test(await page.locator('#claimVerifyNoteError').innerText()) && /5,001 \/ 5,000/.test(await page.locator('#claimVerifyCount').innerText()) && posts.length === 0);
  check('8  REAL: the form says it cannot be undone and that two source kinds are still needed', /cannot be undone/.test(await page.locator('#claimVerifyWarning').innerText()) && /two different kinds/.test(await page.locator('#claimVerifyWarning').innerText()));
  await page.keyboard.press('Escape');
  check('9  REAL: Escape closes the form with no request', (await page.locator('#claimVerifyForm').count()) === 0 && posts.length === 0);

  await row(page, ids.OK).locator('.claim-confirm').click();
  await page.fill('#claimVerifyNote', 'Read the About page: it says <b>retailer</b>.');
  await page.dblclick('#claimVerifySave'); await page.waitForSelector('#claimConfirmed'); await page.waitForTimeout(800);
  check('10 REAL: ONE request on a double click, with only claim_id and the trimmed note', posts.length === 1 && JSON.stringify(JSON.parse(posts[0].body)) === JSON.stringify({ claim_id: ids.OK, note: 'Read the About page: it says <b>retailer</b>.' }) && !/\?/.test(posts[0].url), posts[0] && posts[0].url);
  const after = await claimsOf();
  const old = after.find((c) => c.claimId === ids.OK); const made = after.find((c) => c.supersedes === undefined && c.claimId !== ids.OK && c.fieldKey === 'company.business_type' && c.verificationStatus === 'VERIFIED');
  check('11 REAL: the server now holds a VERIFIED claim and the old one points at it', made && old.supersededById === made.claimId && made.enteredById);
  check('12 REAL: a success note names the field; the list shows the new verified entry and hides the replaced one', /Confirmed: .* is now verified/.test(await page.locator('#claimConfirmed').innerText()) && (await row(page, made.claimId).count()) === 1 && /Verified/i.test(await row(page, made.claimId).innerText()) && (await row(page, ids.OK).count()) === 0);
  check('13 REAL: the note text stays text (no bold element) in the quoted line', (await row(page, made.claimId).locator('.claim-quote b').count()) === 0 && /<b>retailer<\/b>/.test(await row(page, made.claimId).innerText()));
  check('14 REAL: the confirmed entry offers no Confirm button any more; the other claim still does', (await row(page, made.claimId).locator('.claim-confirm').count()) === 0 && (await row(page, ids.OK2).locator('.claim-confirm').count()) === 1);
  check('15 REAL: no other write left the browser', m.writes.length === 0, m.writes.join(','));

  // ---- stand-ins for the verify request ----
  const sim = async (status, body) => {
    const handler = (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    await page.route('**/evidence/claim/verify/**', handler);
    return () => page.unroute('**/evidence/claim/verify/**', handler);
  };
  posts.length = 0;
  let off = await sim(409, { status: false, message: 'x', error: ['This claim is part of a conflict. Decide the conflict first'] });
  await row(page, ids.OK2).locator('.claim-confirm').click(); await page.fill('#claimVerifyNote', 'checked'); await page.click('#claimVerifySave'); await page.waitForTimeout(700);
  check('16 SIM: a 409 shows the server\'s words, offers a reload and no second Save', /part of a conflict/.test(await page.locator('#claimVerifyForm').innerText()) && (await page.locator('#claimVerifyReload').count()) === 1 && (await page.locator('#claimVerifySave').count()) === 0 && posts.length === 1); await off();
  await page.locator('#claimVerifyCancel').click();
  off = await sim(500, { status: false, message: 'x', error: ['Traceback raw text'] });
  await row(page, ids.OK2).locator('.claim-confirm').click(); await page.fill('#claimVerifyNote', 'checked'); await page.click('#claimVerifySave'); await page.waitForTimeout(700);
  const t500 = await page.locator('#claimVerifyForm').innerText();
  check('17 SIM: a server error shows a general message, never its text, says it may be saved, and offers only a reload', !/Traceback/.test(t500) && /may already be saved/.test(t500) && (await page.locator('#claimVerifySave').count()) === 0); await off();
  await page.locator('#claimVerifyCancel').click();
  off = await sim(400, { status: false, message: 'x', error: [{ note: ['Ensure this field has no more than 5000 characters.'] }] });
  await row(page, ids.OK2).locator('.claim-confirm').click(); await page.fill('#claimVerifyNote', 'checked'); await page.click('#claimVerifySave'); await page.waitForTimeout(700);
  check('18 SIM: a 400 on the note shows under the note and keeps the form open for another try', /5000 characters/.test(await page.locator('#claimVerifyNoteError').innerText()) && (await page.locator('#claimVerifySave').count()) === 1); await off();
  await page.locator('#claimVerifyCancel').click();
  check('19 REAL: the other claim was never confirmed by the stand-ins', (await claimsOf()).find((c) => c.claimId === ids.OK2).supersededById === null);

  // the evidence review screen reuses the card
  await show(page, `/evidence-review?id=${CO}`);
  check('20 REAL: the evidence review screen offers the same button on the remaining claim', (await buttons(page).count()) === 1);
  await m.ctx.close(); await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed (throwaway company #${CO})`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
