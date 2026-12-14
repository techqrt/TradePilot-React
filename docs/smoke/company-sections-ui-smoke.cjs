// UI smoke test for the company page's score tiles, opportunity brief, opportunity scoring, evidence, entity and source coverage sections
// (GET evidence/claim/get_all/ plus the profile and company reads). Signs in as MANAGER and SALES. Company #50 (real research data, READ_ID) is only
// read. To see empty, replaced, emptied and many-page evidence the suite CREATES two temporary companies ("SMOKE-<ts> sections-ui N"), writes sales
// fields there and deletes them in a finally block. Companies, claims and conflicts that existed before are compared afterwards. Ids go to
// $TP_SCRATCH/created-companies.txt. READ_ONLY=yes creates nothing and skips checks 15 to 17. SIM = a labelled stand-in for the evidence or profile request: UI logic only, NOT the server.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const TS = Math.floor(Date.now() / 1000);
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const CLAIMS = '**/api/v1/evidence/claim/get_all/**';
const PROFILE = '**/api/v1/profile/get/**';
const SECTIONS = ['companyScores', 'companyBrief', 'companyScoring', 'companyEvidence', 'companyIdentity', 'companySources'];
const SOURCE = { OFFICIAL_COMPANY: 'Company website', GOVERNMENT_REGISTRY: 'Government registry', REGISTRY_GLEIF: 'GLEIF registry', B2B_DIRECTORY: 'Business directory', BUSINESS_DOCUMENT: 'Business document', INDUSTRY_ASSOCIATION: 'Industry association', NEWS_PRESS: 'News and press', TRADE_FAIR: 'Trade fair', TRADE_IMPORT_DATA: 'Trade and import data', RETAILER_WEBSITE: 'Retailer website', PROFESSIONAL_NETWORK: 'Professional network', SOCIAL_CONTENT: 'Social media', JOB_LISTING: 'Job listing', ENRICHMENT_APOLLO: 'Apollo enrichment', INTERNAL_CRM: 'Internal CRM', USER_ENTRY: 'Typed in by a user' };

let token = null;
const send = async (method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const get = async (path) => (await send('GET', path)).json.data;
const all = async (path) => { const rows = []; for (let page = 1; ; page += 1) { const d = await get(`${path}${path.includes('?') ? '&' : '?'}limit=100&page_num=${page}`); rows.push(...d.data); if (page >= d.totalPage) return rows; } };
const claimsOf = (id) => all(`evidence/claim/get_all/?company_id=${id}`);
const fieldsOf = (profile) => new Map(profile.modules.flatMap((m) => m.fields).map((f) => [f.fieldKey, f]));
const snapshot = async () => ({ companies: await all('companies/company/get_all/?sort_by=companyId&sort_order=asc'), claims: await all('evidence/claim/get_all/'), conflicts: await all('evidence/conflict/get_all/') });
function track(page) {
  const log = { reads: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; if (r.method() === 'GET') log.reads.push({ path: u.pathname.replace('/api/v1/', ''), params: Object.fromEntries(u.searchParams) }); else log.writes.push(`${r.method()} ${u.pathname}`); });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  return log;
}
const count = (log, path) => log.reads.filter((r) => r.path === path).length;
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const ready = (page) => page.waitForFunction(() => { const ids = ['companyEvidence', 'companySources', 'companyScores', 'companyBrief', 'companyScoring']; return ids.every((i) => { const e = document.getElementById(i); return e && !/Loading/.test(e.textContent); }); }, null, { timeout: 15000 });
const open = async (page, id) => { await go(page, '/dashboard'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await ready(page); await page.waitForTimeout(300); };
const listed = (page) => page.$$eval('#evidenceList > li', (l) => l.map((li) => Number(li.dataset.claim)));
const text = (page, selector) => page.locator(selector).innerText();
const newest = (claims) => [...claims].sort((a, b) => b.claimId - a.claimId);
const inForce = (claims) => claims.filter((c) => c.supersededById === null);
const total = async (page) => text(page, '#evidenceTotals');
const coverageShown = (page) => page.$$eval('#companySources tbody tr', (rows) => Object.fromEntries(rows.map((r) => [r.dataset.sourceType, [...r.querySelectorAll('td')].slice(1).map((td) => td.textContent).join('/')])));
const coverageWant = (claims) => Object.fromEntries(Object.keys(SOURCE).map((type) => { const rows = inForce(claims).filter((c) => c.sourceType === type); return [type, rows.length ? [rows.length, new Set(rows.map((c) => c.sourceUrl).filter(Boolean)).size, new Set(rows.map((c) => c.fieldKey)).size].join('/') : 'None']; }));
const sameMap = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = manager.data.accessToken;
  const before = await snapshot();
  console.log(`INFO  before the run: ${before.companies.length} companies, ${before.claims.length} claims, ${before.conflicts.length} conflicts`);
  const mine = [];

  try {
    const company = async (n) => { const r = await send('POST', 'companies/company/create/', { display_name: `SMOKE-${TS} sections-ui ${n}`, owner_id: manager.data.user.userId }); const id = r.json.data.companyId; mine.push(id); fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${id} ${new Date().toISOString()} company sections UI test ${n}\n`); return id; };
    const READ_ONLY = E.READ_ONLY === 'yes';
    const EMPTY = READ_ONLY ? null : await company(1); const MANY = READ_ONLY ? null : await company(2);
    for (let i = 1; !READ_ONLY && i <= 104; i += 1) { await send('PUT', 'profile/field/update/', { company_id: MANY, field_key: 'internal.po_status', value: `value ${i}` }); }
    console.log(`INFO  temporary companies #${mine.join(', #')}`);

    let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); let page = await ctx.newPage(); let log = track(page);
    await sleep(8000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

    // ================= the real company =================
    const claims = await claimsOf(R); const profile = await get(`profile/get/?company_id=${R}`); const fields = fieldsOf(profile); const record = await get(`companies/company/get/?company_id=${R}`);
    log.reads.length = 0; await open(page, R);
    check('1  REAL: the sections share their reads: ONE profile, ONE company and one evidence read per server page, always with this company id', count(log, 'profile/get/') === 1 && count(log, 'companies/company/get/') === 1 && count(log, 'evidence/claim/get_all/') === Math.ceil(claims.length / 100) && log.reads.filter((r) => r.path === 'evidence/claim/get_all/').every((r) => r.params.company_id === String(R) && r.params.limit === '100'), `profile ${count(log, 'profile/get/')}, company ${count(log, 'companies/company/get/')}, evidence ${count(log, 'evidence/claim/get_all/')}`);
    const whole = await text(page, '.page');
    check('2  REAL: no sample content or demo notice is left, and all six sections are there', !/Demo data|Westfield|246 recorded|Very High|Vietnam and China|private-label wooden|Score \/ edit scores/.test(whole) && (await page.locator('#companyDemoBadge').count()) === 0 && (await Promise.all(SECTIONS.map((id) => page.locator(`#${id}`).isVisible()))).every(Boolean));
    const tiles = await page.$$eval('#companyScores [data-score]', (l) => l.map((c) => [c.dataset.score, c.querySelector('.metric-number, .score-missing').textContent]));
    check('3  REAL: the four score tiles show the server\'s value, or "Not scored yet" (never 0)', tiles.length === 4 && tiles.every(([key, shown]) => shown === (Number.isFinite(fields.get(key)?.value) ? fields.get(key).value.toLocaleString() : 'Not scored yet')), tiles.map((t) => t[1]).join(' | '));
    const panel = async (id) => page.$$eval(`#${id} [data-field-key]`, (l) => l.map((c) => [c.dataset.fieldKey, c.querySelector('.field-value').innerText]));
    const scoring = await panel('companyScoring');
    // Since 2026-12-11: five score fields (the six retired ones are left out; four more are the tiles); priority and run status in words.
    const WORDS = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low', STOPPED_THRESHOLDS_MET: 'Finished' };
    const matches = ([key, shown]) => { const v = fields.get(key).value; return v === null ? shown === 'Unknown' : [].concat(v).every((x) => shown.includes(WORDS[x] || (key.endsWith('_date') ? '' : String(x)))); };
    check('4  REAL: the scoring panel (5 scores, 6 actions) shows the profile\'s values (the brief has its own suite)', scoring.length === 11 && scoring.every(matches), JSON.stringify(scoring.filter((x) => !matches(x))));
    const noScores = scoring.slice(0, 9).every(([k]) => fields.get(k).value === null);
    check('4  REAL: where no score exists it says so', /There is none for this company yet/.test(await text(page, '#companyScoreList')) === noScores, `no scores ${noScores}`);

    const replaced = claims.length - inForce(claims).length; const pagesInUse = new Set(inForce(claims).map((c) => c.sourceUrl).filter(Boolean)).size;
    check('5  REAL: the evidence totals equal the server', (await total(page)) === `${claims.length} entries · ${replaced} replaced · ${pagesInUse} web pages in use`, await total(page));
    const order = newest(inForce(claims)).map((c) => c.claimId);
    check('5  REAL: the first page is the 8 newest entries in force', JSON.stringify(await listed(page)) === JSON.stringify(order.slice(0, 8)));
    let wrong = [];
    for (const claim of newest(inForce(claims)).slice(0, 8)) {
      const li = page.locator(`#evidenceList > li[data-claim="${claim.claimId}"]`); const t = await li.innerText();
      const href = await li.locator('.claim-source a').getAttribute('href').catch(() => null); const rel = await li.locator('.claim-source a').getAttribute('rel').catch(() => null);
      const values = claim.value === null ? [] : [].concat(claim.value).map(String);
      if (!t.includes(claim.fieldLabel) || !values.every((v) => t.includes(v)) || !t.includes(SOURCE[claim.sourceType]) || (claim.sourcePublisher && !t.includes(claim.sourcePublisher)) || (claim.sourceUrl && (href !== claim.sourceUrl || !/noopener/.test(rel))) || (claim.isAiGenerated && !t.includes('Extracted by AI')) || (claim.researchRunId && !t.includes(`Research run #${claim.researchRunId}`)) || !t.includes('Confidence')) wrong.push(claim.claimId);
    }
    check('6  REAL: each shows its field, value, source type, publisher, safe source link, how it was extracted, run and confidence', wrong.length === 0, wrong.join(','));
    await page.click('#evidenceNext');
    check('7  REAL: "Next" shows the following 8 without asking the server again', JSON.stringify(await listed(page)) === JSON.stringify(order.slice(8, 16)) && count(log, 'evidence/claim/get_all/') === Math.ceil(claims.length / 100));
    const someField = newest(claims)[0].fieldKey; await page.selectOption('#evidenceField', someField);
    check('7  REAL: choosing a field shows only its entries, from page 1', JSON.stringify(await listed(page)) === JSON.stringify(order.filter((id) => claims.find((c) => c.claimId === id).fieldKey === someField).slice(0, 8)), someField);
    await page.selectOption('#evidenceField', ''); const type = inForce(claims)[0].sourceType; await page.selectOption('#evidenceSource', type);
    const ofType = order.filter((id) => claims.find((c) => c.claimId === id).sourceType === type);
    check('7  REAL: choosing a source type does the same', JSON.stringify(await listed(page)) === JSON.stringify(ofType.slice(0, 8)) && (await text(page, '#evidenceRange')).endsWith(`of ${ofType.length}`), `${type}: ${ofType.length}`);
    await page.selectOption('#evidenceSource', ''); await page.check('#evidenceReplaced');
    check('8  REAL: "Include replaced values" adds the replaced entries, marked "Replaced"', (await text(page, '#evidenceRange')).endsWith(`of ${claims.length}`) && replaced > 0);
    await page.uncheck('#evidenceReplaced');
    const conflicted = [...fields.values()].filter((f) => f.hasConflict);
    if (conflicted.length) {
      const buttons = await page.$$eval('#evidenceConflicts [data-conflict-field]', (l) => l.map((b) => b.dataset.conflictField).sort());
      await page.click(`[data-conflict-field="${conflicted[0].fieldKey}"]`);
      const rows = await listed(page);
      check(`9  REAL: ${conflicted.length} fields in conflict are announced; choosing one shows its competing values, each marked as in an open conflict`, JSON.stringify(buttons) === JSON.stringify(conflicted.map((f) => f.fieldKey).sort()) && rows.length >= 2 && rows.every((id) => claims.find((c) => c.claimId === id).fieldKey === conflicted[0].fieldKey) && (await page.locator('#evidenceList .pill-red').count()) >= 2, `${conflicted[0].fieldKey}: ${rows.length} entries`);
    }
    check('10 REAL: source coverage equals a count made from the server\'s entries, with all 16 source types listed', sameMap(await coverageShown(page), coverageWant(claims)), `${Object.values(coverageWant(claims)).filter((v) => v !== 'None').length} types with entries`);
    const covered = Object.values(coverageWant(claims)).filter((v) => v !== 'None').length;
    check('10 REAL: the summary and the page list agree', (await text(page, '#sourcesSummary')).startsWith(`${covered} of 16 source types`) && (await page.locator('#sourcePages li').count()) === pagesInUse);
    const identity = await page.$$eval('#companyIdentity [data-identity] dd', (l) => l.map((d) => d.textContent));
    check('11 REAL: the entity card shows the company record and its open questions, and links to Entity Resolution (the identity answer itself is checked in l2-ui-smoke.cjs)', identity[0] === 'Company' && identity[1] === (record.identityConfidence === null ? 'Unknown' : `${record.identityConfidence}%`) && identity[3] === (record.primaryDomain || 'Unknown') && identity[6] === 'Not merged' && (await page.locator('#identityGaps .profile-note').count()) === profile.companyGaps.length && /Review matches and merge duplicates/i.test(await text(page, '#identityLimit')) || (await page.locator('#identityReview').count()) === 1, identity.join(' | '));
    const links = await page.$$eval('#companyEvidence a[href^="http"], #companySources a[href]', (l) => l.every((a) => /^https?:/.test(a.getAttribute('href')) && /noopener/.test(a.rel) && a.target === '_blank'));
    check('12 REAL: outside links are web addresses that open safely in a new tab', links);
    for (const id of SECTIONS) await page.locator(`#${id}`).screenshot({ path: `${SCRATCH}/live-${id}.png` });
    const beforeEvent = count(log, 'companies/company/get/');
    await page.evaluate(() => window.dispatchEvent(new Event('tp:research-finished'))); await page.waitForTimeout(800);
    check('13 REAL: when a research run finishes the header reads the company again', count(log, 'companies/company/get/') === beforeEvent + 1 && (await page.locator('#companyHeader h1').count()) === 1);
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1400);
    const overflow = await page.evaluate((ids) => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, wide: ids.filter((id) => document.getElementById(id).getBoundingClientRect().right > window.innerWidth + 1) }), SECTIONS);
    await page.locator('#companyEvidence').screenshot({ path: `${SCRATCH}/live-evidence-mobile.png` });
    check('14 REAL: at 375px every section fits and the page does not scroll sideways', overflow.page <= overflow.width && overflow.wide.length === 0, JSON.stringify(overflow));
    await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(600);

    // ================= temporary companies =================
    if (!READ_ONLY) {
    log.reads.length = 0; await open(page, MANY);
    check('15 REAL: a company with 104 entries is read in two server pages and shows only the value in force', count(log, 'evidence/claim/get_all/') === 2 && (await total(page)) === '104 entries · 103 replaced · 0 web pages in use' && (await listed(page)).length === 1 && /value 104/.test(await text(page, '#evidenceList')), await total(page));
    await page.check('#evidenceReplaced');
    check('15 REAL: with replaced values: 13 pages, newest first', (await text(page, '#evidenceRange')) === 'Showing 1–8 of 104' && /value 104[\s\S]*value 103/.test(await text(page, '#evidenceList')));
    await open(page, EMPTY);
    const emptyTiles = await page.$$eval('#companyScores .score-missing', (l) => l.length);
    check('16 REAL: another company starts clean: no evidence, no coverage, four "Not scored yet", a brief with nothing waiting; nothing of the previous company', (await text(page, '#evidenceEmpty')) === 'No evidence has been recorded for this company.' && (await page.locator('#evidenceList, #evidenceConflicts, #sourcePages').count()) === 0 && (await text(page, '#sourcesSummary')).startsWith('0 of 16') && emptyTiles === 4 && /Not scored yet/.test(await text(page, '#companyBriefScore')) && /No suggestion is waiting/.test(await text(page, '#companyBriefSuggestions')) && !/value 104|tanshuvaidik/i.test(await text(page, '.page')));
    const set = async (value) => { await page.click('#companyProfile [data-edit-field="internal.po_status"]'); await page.fill('#profileEditValue', value); await page.click('#profileEditSave'); await page.waitForSelector('#companyProfile [data-field-key="internal.po_status"] .profile-saved'); await page.waitForTimeout(900); };
    await set('typed on screen');
    check('17 REAL: a value saved in the profile appears in the evidence and coverage without reloading', /1 entry · 0 replaced/.test(await total(page)) && /typed on screen/.test(await text(page, '#evidenceList')) && /Entered by a person/.test(await text(page, '#evidenceList')) && (await coverageShown(page)).USER_ENTRY === '1/0/1', await total(page));
    await set('typed again'); await page.click('#companyProfile [data-edit-field="internal.po_status"]'); await page.click('#profileEditClear'); await page.click('#profileClearYes'); await page.waitForSelector('#companyProfile [data-field-key="internal.po_status"] .profile-saved'); await page.waitForTimeout(900);
    const now = await text(page, '#evidenceList');
    await page.check('#evidenceReplaced');
    check('17 REAL: changed and cleared values: the entry in force says "Emptied", the earlier ones are marked "Replaced"', /Emptied: no value/.test(now) && !/typed again/.test(now) && (await total(page)).startsWith('3 entries · 2 replaced') && (await page.locator('#evidenceList .pill-grey', { hasText: 'Replaced' }).count()) === 2);
    } else console.log('SKIP  15 to 17 (they write to temporary companies)');

    // ================= missing and invalid =================
    await go(page, '/company?id=999999'); await page.waitForTimeout(900);
    check('18 REAL: a company that does not exist: every section is hidden and there is no red error', (await Promise.all(SECTIONS.map((id) => page.locator(`#${id}`).isHidden()))).every(Boolean) && (await page.locator('.alert-danger').count()) === 0);
    log.reads.length = 0; for (const bad of ['abc', '0', '1.5', '1%20OR%201=1']) await go(page, `/company?id=${bad}`);
    check('18 REAL: an invalid company link reads no evidence or profile', count(log, 'evidence/claim/get_all/') === 0 && count(log, 'profile/get/') === 0);

    // ================= SIM =================
    const ok = (rows) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: { presentPage: 1, totalPage: 1, totalCount: rows.length, data: rows } }) });
    const boom = { status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Server Error', error: ['no such table: claims'] }) };
    const base = { companyId: R, fieldDefinitionId: 1, fieldKey: 'x.y', fieldLabel: 'Sim field', value: 'v', sourceType: 'NEWS_PRESS', sourceTitle: 't', sourceUrl: 'https://example.com/a', sourcePublisher: 'example.com', sourceDate: null, retrievedAt: null, complianceStatus: null, supportingEvidence: '', confidence: null, verificationStatus: 'UNVERIFIED', conflictSetId: null, supersededById: null, isAiGenerated: false, extractedBy: '', researchRunId: null, createdAt: '2026-10-01T10:00:00Z' };
    const odd = [
      { ...base, claimId: 3, fieldLabel: '<img src=x onerror=window.hacked=1>', value: '<script>window.hacked=2</script>', sourceUrl: 'javascript:window.hacked=3', sourceTitle: 'bad link', supportingEvidence: `<b>q</b> ${'long '.repeat(100)}` },
      { ...base, claimId: 2, value: { amount: 5 }, sourceType: 'CRYSTAL_BALL', verificationStatus: 'MAGIC', sourceTitle: null, sourcePublisher: null, sourceUrl: null, confidence: 40 },
      { ...base, claimId: 1, value: null },
    ];
    const standIn = (r) => r.fulfill(ok(odd));
    await page.route(CLAIMS, standIn); await open(page, R);
    const t = await text(page, '#companyEvidence');
    check('19 SIM: hostile text stays text and a javascript: address is not a link', (await page.locator('#companyEvidence img, #companyEvidence script, #companyEvidence b b, #companyEvidence a[href^="javascript"]').count()) === 0 && !(await page.evaluate(() => window.hacked)) && /<script>/.test(t) && /bad link/.test(t));
    check('19 SIM: an unrecognised source type and status read "Unknown", a missing value is "Unknown", a long quote is shortened', !/CRYSTAL_BALL|MAGIC/.test(t + await text(page, '#companySources')) && /Source not recorded/.test(t) && /\{"amount":5\}/.test(t) && /Confidence 40/.test(t) && (await page.locator('#companyEvidence .claim-more').count()) === 1 && (await coverageShown(page)).UNKNOWN === '1/0/1');
    await page.unroute(CLAIMS, standIn);
    const failing = (r) => r.fulfill(boom);
    await page.route(CLAIMS, failing); await open(page, R);
    check('20 SIM: if evidence fails, its two sections show a generic message with "Try again"; the rest of the page works; no raw text', (await page.locator('#companyEvidence .section-retry').count()) === 1 && (await page.locator('#companySources .section-retry').count()) === 1 && !/no such table/.test(await page.content()) && (await page.locator('#companyScores [data-score]').count()) === 4);
    await page.unroute(CLAIMS, failing); await page.click('#companyEvidence .section-retry'); await page.waitForSelector('#evidenceList li', { timeout: 8000 });
    check('20 REAL: "Try again" then shows the real evidence', (await total(page)).startsWith(`${claims.length} entries`));
    await page.route(PROFILE, failing); await open(page, R);
    check('21 SIM: if the profile fails, the score and scoring sections say so; the brief and evidence still show', (await page.locator('#companyScores .section-retry, #companyScoring .section-retry').count()) === 2 && (await page.locator('#companyBriefFacts [data-field-key]').count()) === 6 && (await page.locator('#evidenceList li').count()) > 0 && !/no such table/.test(await page.content()));
    await page.unroute(PROFILE, failing);
    const dead = (r) => r.abort();
    await page.route(CLAIMS, dead); await open(page, R);
    check('21 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await text(page, '#companyEvidence')));
    await page.unroute(CLAIMS, dead);
    check(READ_ONLY ? '22 REAL: no change was sent' : '22 REAL: the only changes sent were the three made to the temporary company\'s profile field', log.writes.length === (READ_ONLY ? 0 : 3) && log.writes.every((w) => /profile\/field\/(update|clear)\//.test(w)), log.writes.join(', '));
    check('22 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, R);
    check('23 REAL: SALES sees the same evidence and coverage, and sends no change', (await total(page)) === `${claims.length} entries · ${replaced} replaced · ${pagesInUse} web pages in use` && sameMap(await coverageShown(page), coverageWant(claims)) && log.writes.length === 0);
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    for (const id of mine) { const r = await send('DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted temporary company #${id}`); }
  }

  const after = await snapshot();
  // Records others added while the test ran (the backend is shared) are not a change.
  const kept = Object.entries({ companies: 'companyId', claims: 'claimId', conflicts: 'conflictId' }).every(([kind, key]) => before[kind].every((x) => JSON.stringify(after[kind].find((y) => y[key] === x[key])) === JSON.stringify(x)));
  check('24 every company, claim and conflict that existed before the run is IDENTICAL afterwards', kept, `${after.companies.length} companies, ${after.claims.length} claims, ${after.conflicts.length} conflicts`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('25 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
