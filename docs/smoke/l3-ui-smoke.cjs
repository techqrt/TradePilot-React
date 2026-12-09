// UI smoke test for L3 (people correcting what is known): "Add a value" (POST evidence/claim/create/), gap close / set aside / reopen
// (PUT research/gap/close/) and conflict reopen (PUT evidence/conflict/reopen/). It WRITES to the SAMPLE database only (port 8001): one throwaway
// company with researched claims and gaps seeded by l4c-seed.py and l3-seed.py. It refuses any other API address. REAL = the actual backend; SIM =
// a labelled stand-in for one request (UI logic only, NOT the server). Needs BACKEND (path of ../tradepilot), manager and sales logins.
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
const send = async (method, url, token, body) => (await (await fetch(`${API}/${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json());
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const seed = (file, CO) => Object.fromEntries([...execSync(`cd "${BACKEND}" && DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=${CO} .venv/bin/python manage.py shell < "${path.resolve(__dirname, file)}"`, { shell: '/bin/bash' }).toString().matchAll(/^([A-Z0-9_]+)=(\d+)$/gm)].map((m) => [m[1], Number(m[2])]));

(async () => {
  const token = (await send('POST', 'auth/login/', null, { email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD })).data.accessToken;
  const CO = (await send('POST', 'companies/company/create/', token, { display_name: `L3-UI ${Date.now()}` })).data.companyId;
  const ids = { ...seed('l4c-seed.py', CO), ...seed('l3-seed.py', CO) };
  const read = async (url) => (await send('GET', url, token)).data;
  const conflicts = async () => (await read(`evidence/conflict/get_all/?company_id=${CO}&limit=100`)).data;
  const claims = async () => (await read(`evidence/claim/get_all/?company_id=${CO}&limit=100`)).data;
  const gapsNow = async () => Object.fromEntries((await read(`research/gap/get_all/?company_id=${CO}&limit=100`)).data.map((g) => [g.gapId, g]));
  // a decided conflict to reopen: the contact-person pair the seed made
  const pair = (await conflicts()).find((c) => c.fieldKey === 'people.contact_person');
  const pick = (await claims()).find((c) => c.claimId === ids.CONF_A);
  await send('PUT', 'evidence/conflict/resolve/', token, { conflict_id: pair.conflictId, claim_id: pick.claimId, note: 'Decided by the suite' });

  const browser = await chromium.launch();
  const open = async (email, password) => {
    await pause(7000); // the server allows about 10 sign-ins a minute per address
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1400 } });
    const writes = []; const sent = [];
    await ctx.route('**/api/v1/**', (route) => { const r = route.request(); const p = new URL(r.url()).pathname; const ok = (r.method() === 'POST' && /\/evidence\/claim\/create\/$/.test(p)) || (r.method() === 'PUT' && /\/(research\/gap\/close|evidence\/conflict\/reopen)\/$/.test(p)); if (r.method() !== 'GET' && !/\/auth\//.test(p) && !ok) { writes.push(`${r.method()} ${p}`); return route.abort(); } return route.continue(); });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on('request', (r) => { if (r.method() !== 'GET' && /\/(evidence\/claim\/create|research\/gap\/close|evidence\/conflict\/reopen)\//.test(r.url())) sent.push({ url: r.url(), body: r.postData() }); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    return { ctx, page, sent, writes };
  };
  const show = async (page) => { await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000); await page.goto(`${BASE}/company?id=${CO}`); await page.waitForSelector('#evidenceList'); await page.waitForSelector('#gapList'); await page.waitForTimeout(700); };

  // ---------- Sales: nothing offered
  let s = await open(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await show(s.page);
  check('1  REAL: Sales (not the creator or owner) sees no "Add a value", no gap actions, no conflict reopen', (await s.page.locator('#evidenceAddButton').count()) === 0 && (await s.page.locator('[data-gap-action]').count()) === 0 && (await s.page.locator('[data-reopen]').count()) === 0);
  await s.ctx.close();

  const m = await open(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const { page, sent } = m;
  await show(page);

  // ---------- A. add a value
  await page.click('#evidenceAddButton');
  const options = await page.locator('#evidenceAddField option').allInnerTexts();
  check('2  REAL: the field list holds research fields only (no sales field, no computed field)', options.length > 20 && !options.some((o) => /Negotiation Status|Opportunity Stage|Decision Maker Verification|Client Id/i.test(o)), `${options.length} options`);
  await page.click('#evidenceAddSave');
  check('3  REAL: no field chosen is refused on screen with no request', /Choose a field/.test(await page.locator('#evidenceAddProblem').innerText()) && sent.length === 0);
  await page.selectOption('#evidenceAddField', 'people.procurement_team_size');
  check('4  REAL: an empty field shows no conflict warning', (await page.locator('#evidenceAddWarning').count()) === 0);
  await page.fill('#evidenceAddValue', 'many'); await page.click('#evidenceAddSave');
  check('5  REAL: text in a number field is refused on screen with no request', /Enter a number/.test(await page.locator('#evidenceAddProblem').innerText()) && sent.length === 0);
  await page.fill('#evidenceAddValue', '12'); await page.fill('#evidenceAddNote', 'Seen on <b>LinkedIn</b>');
  await page.dblclick('#evidenceAddSave'); await page.waitForSelector('#evidenceAdded'); await page.waitForTimeout(800);
  check('6  REAL: ONE request on a double click; a real number, the note, nothing else', sent.length === 1 && JSON.stringify(JSON.parse(sent[0].body)) === JSON.stringify({ company_id: CO, field_key: 'people.procurement_team_size', value: 12, note: 'Seen on <b>LinkedIn</b>' }) && !/\?/.test(sent[0].url));
  const made = (await claims()).find((c) => c.fieldKey === 'people.procurement_team_size');
  check('7  REAL: the server holds it as USER_PROVIDED, from a person', made && made.verificationStatus === 'USER_PROVIDED' && made.sourceType === 'USER_ENTRY' && made.value === 12);
  check('8  REAL: the success note says it is yours and unverified; the entry is listed with a "User-provided" badge; the form is closed', /recorded as yours and not yet verified/.test(await page.locator('#evidenceAdded').innerText()) && (await page.locator(`#evidenceList li[data-claim="${made.claimId}"]`).count()) === 1 && /User-provided/i.test(await page.locator(`#evidenceList li[data-claim="${made.claimId}"]`).innerText()) && (await page.locator('#evidenceAddForm').count()) === 0);
  check('9  REAL: the note stays text (no bold element in the quote)', (await page.locator(`#evidenceList li[data-claim="${made.claimId}"] .claim-quote b`).count()) === 0);

  sent.length = 0;
  await page.click('#evidenceAddButton'); await page.selectOption('#evidenceAddField', 'company.business_type');
  check('10 REAL: a field research already filled warns that a different value opens a conflict and hides the value', /opens a conflict/.test(await page.locator('#evidenceAddWarning').innerText()) && /NO value/.test(await page.locator('#evidenceAddWarning').innerText()));
  const before = (await conflicts()).filter((c) => c.status === 'OPEN').length;
  await page.fill('#evidenceAddValue', 'Wholesaler'); await page.click('#evidenceAddSave'); await page.waitForSelector('#evidenceAdded'); await page.waitForTimeout(1200);
  const afterC = (await conflicts()).filter((c) => c.status === 'OPEN');
  check('11 REAL: the disagreeing value opened a conflict on the server and the page lists it, with a note in the success message', afterC.length === before + 1 && afterC.some((c) => c.fieldKey === 'company.business_type') && (await page.locator('#evidenceConflicts [data-conflict]').count()) === afterC.length && /now in conflict/.test(await page.locator('#evidenceAdded').innerText()));

  sent.length = 0;
  await page.click('#evidenceAddButton'); await page.selectOption('#evidenceAddField', 'geo.countries_served');
  check('12 REAL: a list field says items are added and takes one item per line', /items are added/i.test(await page.locator('#evidenceAddWarning').innerText()) && (await page.locator('textarea#evidenceAddValue').count()) === 1);
  await page.fill('#evidenceAddValue', 'Germany\n\nFrance\nGermany'); await page.click('#evidenceAddSave'); await page.waitForSelector('#evidenceAdded'); await page.waitForTimeout(600);
  check('13 REAL: the list goes as an array without blanks or repeats', sent.length === 1 && JSON.stringify(JSON.parse(sent[0].body).value) === JSON.stringify(['Germany', 'France']), sent[0] && sent[0].body);
  sent.length = 0;
  await page.click('#evidenceAddButton'); await page.selectOption('#evidenceAddField', 'people.decision_maker_seniority');
  check('14 REAL: a field with fixed choices offers a list of them', (await page.locator('select#evidenceAddValue option').count()) > 2);
  await page.focus('#evidenceAddValue'); await page.keyboard.press('Escape');
  check('15 REAL: Escape closes the form with no request', (await page.locator('#evidenceAddForm').count()) === 0 && sent.length === 0);

  // ---------- B. gaps
  const gapRow = (id) => page.locator(`#gapList li[data-gap="${id}"]`);
  check('16 REAL: open gaps offer "Mark as resolved" and "Set aside"; the company-level gap too', (await gapRow(ids.GAP_A).locator('[data-gap-action]').count()) === 2 && (await gapRow(ids.GAP_CO).locator('[data-gap-action]').count()) === 2);
  sent.length = 0;
  await gapRow(ids.GAP_A).locator('[data-gap-action="RESOLVED"]').click();
  check('17 REAL: the form opens, says it does not give the field a value, and holds the other gap buttons', /does not give the field a value/.test(await page.locator('#gapDecisionWarning').innerText()) && (await page.locator('[data-gap-action][disabled]').count()) > 0);
  await page.click('#gapDecisionSave');
  check('18 REAL: an empty note is refused on screen with no request', /Say what you checked/.test(await page.locator('#gapDecisionNoteError').innerText()) && sent.length === 0);
  await page.fill('#gapDecisionNote', 'Found 40 stores on the <b>website</b>'); await page.dblclick('#gapDecisionSave'); await page.waitForSelector('#gapSaved'); await page.waitForTimeout(800);
  check('19 REAL: ONE request on a double click with gap_id, status and the trimmed note', sent.length === 1 && JSON.stringify(JSON.parse(sent[0].body)) === JSON.stringify({ gap_id: ids.GAP_A, status: 'RESOLVED', note: 'Found 40 stores on the <b>website</b>' }));
  check('20 REAL: the server holds RESOLVED decided by the manager; the gap leaves the Open list', (await gapsNow())[ids.GAP_A].status === 'RESOLVED' && (await gapRow(ids.GAP_A).count()) === 0 && /marked as resolved/.test(await page.locator('#gapSaved').innerText()));
  await page.selectOption('#gapStatus', 'RESOLVED'); await page.waitForTimeout(400);
  const dec = await gapRow(ids.GAP_A).locator('[data-gap-decision]').innerText();
  check('21 REAL: under Resolved the gap shows who decided, when and the note as text; the only action is Reopen', /Decided by .* on .*: Found 40 stores on the <b>website<\/b>/.test(dec) && (await gapRow(ids.GAP_A).locator('[data-gap-action]').count()) === 1 && (await gapRow(ids.GAP_A).locator('[data-gap-action="OPEN"]').count()) === 1 && (await gapRow(ids.GAP_A).locator('b').count()) === 1, dec);
  await gapRow(ids.GAP_A).locator('[data-gap-action="OPEN"]').click(); await page.fill('#gapDecisionNote', 'Not enough after all'); await page.click('#gapDecisionSave'); await page.waitForSelector('#gapSaved'); await page.waitForTimeout(700);
  check('22 REAL: reopening works and the gap is open again with the last decision kept', (await gapsNow())[ids.GAP_A].status === 'OPEN' && /reopened/.test(await page.locator('#gapSaved').innerText()));
  await page.selectOption('#gapStatus', 'OPEN'); await page.waitForTimeout(400);
  check('23 REAL: back under Open it reads "Last decision" with the reopening note', /Last decision by .*Not enough after all/.test(await gapRow(ids.GAP_A).locator('[data-gap-decision]').innerText()));
  await gapRow(ids.GAP_B).locator('[data-gap-action="WONT_RESOLVE"]').click(); await page.fill('#gapDecisionNote', 'Not worth it'); await page.click('#gapDecisionSave'); await page.waitForSelector('#gapSaved'); await page.waitForTimeout(600);
  check('24 REAL: "Set aside" records WONT_RESOLVE', (await gapsNow())[ids.GAP_B].status === 'WONT_RESOLVE' && /set aside/.test(await page.locator('#gapSaved').innerText()));
  check('25 REAL: closing a gap did not give any field a value', !(await claims()).some((c) => c.fieldKey === 'people.procurement_team_size' && c.claimId !== made.claimId));

  // ---------- C. conflict reopen
  await page.locator('#conflictsDecided summary').click();
  const decided = page.locator('#conflictsDecided [data-decided]');
  check('26 REAL: the decided conflict offers "Reopen" to a manager', (await decided.count()) >= 1 && (await decided.locator('[data-reopen]').count()) >= 1);
  sent.length = 0;
  await decided.first().locator('[data-reopen]').click(); await page.click('#conflictReopenSave');
  check('27 REAL: a note is required (refused on screen, no request)', (await page.locator('#conflictReopenNoteError').count()) === 1 && sent.length === 0);
  await page.fill('#conflictReopenNote', 'Second thoughts <i>x</i>'); await page.dblclick('#conflictReopenSave'); await page.waitForSelector('#conflictReopened'); await page.waitForTimeout(900);
  const reopened = (await conflicts()).find((c) => c.conflictId === pair.conflictId);
  check('28 REAL: ONE request; the server holds the conflict OPEN with the earlier decision listed', sent.length === 1 && JSON.stringify(JSON.parse(sent[0].body)) === JSON.stringify({ conflict_id: pair.conflictId, note: 'Second thoughts <i>x</i>' }) && reopened.status === 'OPEN' && reopened.earlierDecisions.length === 1);
  const block = page.locator(`#evidenceConflicts [data-conflict="${pair.conflictId}"]`);
  check('29 REAL: the conflict is back among the open ones, showing its earlier decision and the reopening note as text', (await block.count()) === 1 && /Earlier decisions \(1\)/.test(await block.innerText()) && /Decided by the suite/.test(await block.innerText()) && /Second thoughts <i>x<\/i>/.test(await block.innerText()) && (await block.locator('i').count()) === 0);
  check('30 REAL: no other write left the browser', m.writes.length === 0, m.writes.join(','));

  // ---------- stand-ins
  const sim = async (pattern, status, body) => { const h = (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }); await page.route(pattern, h); return () => page.unroute(pattern, h); };
  sent.length = 0;
  let off = await sim('**/evidence/claim/create/**', 409, { status: false, message: 'x', error: ['This is a sales field: set it with profile/field/update'] });
  await page.click('#evidenceAddButton'); await page.selectOption('#evidenceAddField', 'company.business_type'); await page.fill('#evidenceAddValue', 'Z'); await page.click('#evidenceAddSave'); await page.waitForTimeout(700);
  check('31 SIM: a 409 on add shows the server\'s words and keeps the form for another try', /sales field/.test(await page.locator('#evidenceAddForm').innerText()) && (await page.locator('#evidenceAddSave').count()) === 1); await off();
  await page.click('#evidenceAddCancel');
  off = await sim('**/evidence/claim/create/**', 500, { status: false, message: 'x', error: ['Traceback raw'] });
  await page.click('#evidenceAddButton'); await page.selectOption('#evidenceAddField', 'company.business_type'); await page.fill('#evidenceAddValue', 'Z'); await page.click('#evidenceAddSave'); await page.waitForTimeout(700);
  const t = await page.locator('#evidenceAddForm').innerText();
  check('32 SIM: a server error on add shows a general message, never its text, says it may be saved, and offers only a reload', !/Traceback/.test(t) && /may already be saved/.test(t) && (await page.locator('#evidenceAddSave').count()) === 0); await off();
  await page.click('#evidenceAddCancel');
  off = await sim('**/research/gap/close/**', 409, { status: false, message: 'x', error: ['An open gap for the same field and reason already exists'] });
  await page.selectOption('#gapStatus', 'WONT_RESOLVE'); await page.waitForTimeout(300);
  await page.locator('[data-gap-action="OPEN"]').first().click(); await page.fill('#gapDecisionNote', 'again'); await page.click('#gapDecisionSave'); await page.waitForTimeout(700);
  check('33 SIM: a 409 on a gap shows the server\'s words and offers only a reload', /already exists/.test(await page.locator('#gapDecisionForm').innerText()) && (await page.locator('#gapDecisionReload').count()) === 1 && (await page.locator('#gapDecisionSave').count()) === 0); await off();
  await m.ctx.close(); await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed (throwaway company #${CO})`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
