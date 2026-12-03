// UI smoke test for the server's source coverage inside the company page's "Research source coverage" card
// (GET research/coverage/get/). READ-ONLY: it signs in as ADMIN, MANAGER and SALES and lets nothing but reads reach the server.
//  REAL = against the actual backend. READ_ID (default 50) has research evidence; a second such company and one without evidence
//         are found from the server.
//  SIM  = a labelled stand-in for the coverage request, shaped like the server's own answers: it proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50);
const SHOTS = E.TP_SCRATCH || '';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const COVERAGE = '**/api/v1/research/coverage/get/**';
const CLAIMS = '**/api/v1/evidence/claim/get_all/**';
const stopped = []; const consoleAll = []; const errors = [];
let token = '';
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
const GAPS = { UNKNOWN: 'Unknown', AMBIGUOUS: 'Ambiguous', RESTRICTED: 'Restricted source', CONFLICTING: 'Sources disagree', UNAVAILABLE: 'Unavailable', BELOW_THRESHOLD: 'Below the confidence threshold', NEEDS_VERIFICATION: 'Needs verification' };

async function session(browser, email, password) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/api/v1/**', (route) => {
    const r = route.request(); const path = new URL(r.url()).pathname;
    if (r.method() === 'GET' || /\/auth\/(login|refresh|logout)\/$/.test(path)) return route.continue();
    stopped.push(`${r.method()} ${path}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  const log = { reads: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/api/v1/research/coverage/get/') log.reads.push({ method: r.method(), params: Object.fromEntries(u.searchParams), auth: r.headers().authorization?.startsWith('Bearer ') });
  });
  page.on('console', (m) => consoleAll.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 15000 });
  return { ctx, page, log };
}
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(400); };
// The page titles listed in this card are the sites' own words ("Loading …" among them), so the app's two messages are named.
const settled = (page) => page.waitForFunction(() => { const e = document.getElementById('companySources'); return e && !/Loading sources…|Loading source coverage…/.test(e.textContent); }, null, { timeout: 15000 });
const open = async (page, id) => { await go(page, '/settings'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 10000 }); await settled(page); await page.waitForTimeout(300); };
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const n = (page, selector) => page.locator(selector).count();
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const expand = (page) => page.evaluate(() => { document.getElementById('sourceLayers').open = true; });

// Compares what the card shows with the server's answer. Returns the differences.
async function differences(page, data) {
  const out = [];
  await expand(page);
  const summary = await text(page, '#sourceLayers summary');
  if (summary !== `${data.layersFound} of ${data.layersTotal} source layers have evidence`) out.push(`summary ${summary}`);
  const layers = await page.$$eval('#sourceLayers [data-layer]', (l) => l.map((li) => [li.children[0].textContent, li.children[1].textContent]));
  const dates = await page.evaluate((list) => list.map((iso) => (iso ? new Date(iso).toLocaleDateString() : 'Unknown')), data.layers.map((l) => l.latestEvidenceAt));
  const want = data.layers.map((l, i) => [l.layer, l.status === 'FOUND' ? `${l.claimCount} ${l.claimCount === 1 ? 'entry' : 'entries'}, latest ${dates[i]}` : 'None stored']);
  if (JSON.stringify(layers) !== JSON.stringify(want)) out.push(`layers ${JSON.stringify(layers.filter((x, i) => String(x) !== String(want[i])))}`);
  const short = await page.$$eval('#sourceShort [data-short-field]', (l) => l.map((li) => [li.dataset.shortField, li.textContent]));
  const shortWant = data.fieldsBelowMinimumCategories.map((f) => [f.fieldKey, `${f.label}: ${f.categoriesFound} of ${f.categoriesNeeded} needed`]);
  if (JSON.stringify(short) !== JSON.stringify(shortWant)) out.push(`short ${JSON.stringify(short)}`);
  const none = data.fieldsWithEvidence === 0 ? 'No field has evidence yet.' : 'No field with evidence is short of sources.';
  if (!shortWant.length && !(await text(page, '#sourceShort')).includes(none)) out.push('short empty message');
  const count = `${data.fieldsWithEvidence} ${data.fieldsWithEvidence === 1 ? 'field has' : 'fields have'} evidence.`;
  if ((await text(page, '#sourceFieldCount')) !== count) out.push(`count ${await text(page, '#sourceFieldCount')}`);
  const gaps = await page.$$eval('#sourceGaps [data-gap-reason]', (l) => l.map((li) => [li.dataset.gapReason, li.children[0].textContent, li.children[1].textContent]));
  const gapsWant = data.openGapsByReason.map((g) => [g.reason, GAPS[g.reason] || 'Unknown', String(g.count)]);
  if (JSON.stringify(gaps) !== JSON.stringify(gapsWant)) out.push(`gaps ${JSON.stringify(gaps)}`);
  if (!gapsWant.length && !/No open research gap/.test(await text(page, '#sourceGaps'))) out.push('gap empty message');
  return out;
}

const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error: [error] }) });
const hostile = '<img src=x onerror="window.__xss=1">';
const sim = {
  companyId: R, companyName: 'Sim', layersFound: 1, layersTotal: 3, fieldsWithEvidence: 1,
  layers: [
    { layer: hostile, sourceTypes: ['NEWS_PRESS'], status: 'FOUND', claimCount: 1, fieldCount: 2, latestEvidenceAt: null },
    { layer: 'x'.repeat(200), sourceTypes: [], status: 'NOT_FOUND', claimCount: 0, fieldCount: 0, latestEvidenceAt: null },
    { layer: '', sourceTypes: [], status: 'MAYBE', claimCount: null, fieldCount: 0, latestEvidenceAt: null },
  ],
  fieldsBelowMinimumCategories: [{ fieldKey: 'a.b', label: hostile, categoriesFound: 0, categoriesNeeded: 3 }, { fieldKey: 'c.d', label: '', categoriesFound: null, categoriesNeeded: -1 }],
  openGapsByReason: [{ reason: 'NEW_REASON', count: 2 }, { reason: 'RESTRICTED', count: null }],
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const companies = (await get('companies/company/get_all/?limit=100')).data;
  const all = new Map();
  for (const c of companies) all.set(c.companyId, await get(`research/coverage/get/?company_id=${c.companyId}`));
  const rich = [...all.values()].filter((d) => d.companyId !== R).sort((a, b) => b.fieldsWithEvidence - a.fieldsWithEvidence)[0];
  const bare = [...all.values()].find((d) => d.fieldsWithEvidence === 0 && !d.openGapsByReason.length);
  const dictionary = [];
  for (let p = 1; ; p += 1) { const d = await get(`dictionary/field/get_all/?limit=100&page_num=${p}`); dictionary.push(...d.data); if (p >= d.totalPage) break; }
  const strict = dictionary.filter((f) => f.minSourceCategories > 1);
  console.log(`INFO  #${R}; most evidence otherwise #${rich.companyId}; bare #${bare?.companyId}; fields asking for more than one kind of source: ${strict.map((f) => `${f.fieldKey} (${f.minSourceCategories})`).join(', ')}`);
  const browser = await chromium.launch();

  // ================= REAL: MANAGER =================
  let { ctx, page, log } = await session(browser, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  log.reads.length = 0;
  await open(page, R);
  check(`1  REAL: opening the company sends ONE GET research/coverage/get/?company_id=${R} with a bearer`, log.reads.length === 1 && log.reads[0].method === 'GET' && JSON.stringify(log.reads[0].params) === JSON.stringify({ company_id: String(R) }) && log.reads[0].auth, JSON.stringify(log.reads.map((x) => x.params)));
  check('2  REAL: the card keeps its table of 16 source types and its list of web pages, with the server\'s coverage below', (await n(page, '#companySources tbody tr')) === 16 && (await n(page, '#sourcePages li')) > 0 && (await page.evaluate(() => { const a = document.getElementById('sourcePages'); const b = document.getElementById('sourceCoverage'); return b && document.getElementById('companySources').contains(b) && Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); })));
  check('3  REAL: the layer list starts closed, under "N of 12 source layers have evidence"', !(await page.locator('#sourceLayers [data-layer]').first().isVisible()) && /^\d+ of 12 source layers have evidence$/.test(await text(page, '#sourceLayers summary')));
  await page.click('#sourceLayers summary');
  check('3  REAL: opening it shows the layers and says what "None stored" means', (await page.locator('#sourceLayers [data-layer]').first().isVisible()) && /not that the source was checked and found empty/.test(await text(page, '#sourceLayers')));
  let diff = await differences(page, all.get(R));
  check(`4  REAL: #${R}: layers, fields short of sources, field count and gaps by reason as the server sends them`, diff.length === 0, diff.join(' | '));
  if (SHOTS) await page.locator('#companySources').screenshot({ path: `${SHOTS}/coverage-1440.png` });
  for (const width of [1440, 1200, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(350);
    const inside = await page.$$eval('#sourceCoverage .brief-item, #sourceCoverage .brief-heading, #sourceCoverage .brief-note', (els) => els.every((e) => { const c = document.getElementById('companySources').getBoundingClientRect(); const b = e.getBoundingClientRect(); return b.left >= c.left - 1 && b.right <= c.right + 1; }));
    check(`5  REAL: at ${width} wide the coverage stays inside the card and the page does not scroll sideways`, inside && (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
    if (SHOTS && width === 390) await page.locator('#sourceCoverage').screenshot({ path: `${SHOTS}/coverage-390.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, rich.companyId); diff = await differences(page, rich);
  check(`6  REAL: #${rich.companyId}: matches the server`, diff.length === 0, diff.join(' | '));
  if (bare) {
    await open(page, bare.companyId); diff = await differences(page, bare);
    check(`7  REAL: #${bare.companyId} without evidence: "0 of 12", "No field has evidence yet.", "No open research gap."`, diff.length === 0 && /^0 of 12/.test(await text(page, '#sourceLayers summary')), diff.join(' | '));
  } else check('7  REAL: a company without evidence', false, 'none found');
  log.reads.length = 0; await open(page, R);
  await page.evaluate(() => window.dispatchEvent(new Event('tp:evidence-changed'))); await page.waitForTimeout(900);
  check('8  REAL: when the evidence changes the coverage is read once more', log.reads.length === 2, `${log.reads.length} reads`);
  await go(page, '/settings'); await go(page, '/company?id=999999'); await page.waitForSelector('#companyNotice'); await page.waitForTimeout(500);
  check('9  REAL: a company that does not exist: the card stays hidden, no error box', (await page.locator('#companySources').isHidden()) && (await n(page, '.page .alert-danger:visible')) === 0);
  log.reads.length = 0; await go(page, '/settings'); await go(page, '/company?id=abc'); await page.waitForSelector('#companyNotice'); await page.waitForTimeout(400);
  check('9  REAL: an invalid link asks for no coverage', log.reads.length === 0);

  // ================= SIM =================
  await page.route(COVERAGE, (route) => route.fulfill(ok(sim)));
  await open(page, R); await expand(page);
  let part = await text(page, '#sourceCoverage');
  check('10 SIM: a found layer without a date reads "latest Unknown"; an unknown state reads "Unknown", never "None stored"', /1 entry, latest Unknown/.test(part) && (await page.$$eval('#sourceLayers [data-layer]', (l) => l[2]?.textContent)) === 'UnknownUnknown', part.slice(0, 200));
  check('10 SIM: a real 0 is shown as 0; missing or impossible numbers read "Unknown"', /0 of 3 needed/.test(part) && /Unknown: Unknown of Unknown needed/.test(part) && /Restricted source Unknown/.test(part) && /Unknown 2/.test(part) && /1 field has evidence/.test(part) && !/NEW_REASON|MAYBE/.test(part), part);
  check('11 SIM: hostile text is shown as text; nothing injected, nothing run', (await n(page, '#sourceCoverage img')) === 0 && (await page.evaluate(() => window.__xss)) === undefined);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(350);
    check(`12 SIM: long unbroken text wraps at ${width} wide`, (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.unroute(COVERAGE);
  await page.route(COVERAGE, (route) => route.fulfill(ok({ ...sim, layers: null, layersFound: null, fieldsBelowMinimumCategories: {}, openGapsByReason: undefined, fieldsWithEvidence: null })));
  await open(page, R); await expand(page);
  part = await text(page, '#sourceCoverage');
  check('13 SIM: parts the server leaves out or garbles read "Unknown", never "none" or 0', /Source layers: unknown/.test(part) && /Number of fields with evidence unknown/.test(part) && !/No open research gap|short of sources|No field has evidence|\b0 /.test(part), part);
  await page.unroute(COVERAGE);
  await page.route(COVERAGE, async (route) => { await sleep(1500); await route.fulfill(ok(sim)); });
  await go(page, '/settings'); await go(page, `/company?id=${R}`); await page.waitForSelector('#sourceCoverage', { state: 'attached' });
  check('14 SIM: while loading it says so and shows no number', /Loading source coverage/.test(await page.locator('#sourceCoverage').textContent()) && (await n(page, '#sourceLayers')) === 0);
  await settled(page);
  await go(page, `/company?id=${rich.companyId}`); await page.waitForTimeout(300);
  check('14 SIM: moving to another company never shows the previous coverage while loading', (await n(page, '#sourceLayers')) === 0);
  await settled(page); await page.unroute(COVERAGE);
  await page.route(COVERAGE, (route) => route.fulfill(fail(500, 'Server Error', "Field 'company_id' expected a number but got 'abc'.")));
  await open(page, R);
  check('15 SIM: a server error: general message and "Try again" under the table, which still shows; no raw text', /Something went wrong/.test(await text(page, '#sourceCoverage')) && (await n(page, '#sourceCoverage .section-retry')) === 1 && (await n(page, '#companySources tbody tr')) === 16 && !/expected a number/.test(await page.content()));
  await page.unroute(COVERAGE);
  await page.click('#sourceCoverage .section-retry'); await settled(page); await page.waitForTimeout(300);
  diff = await differences(page, all.get(R));
  check('15 REAL: "Try again" then shows the server\'s answer', diff.length === 0, diff.join(' | '));
  await page.route(CLAIMS, (route) => route.abort()); await open(page, R);
  diff = await differences(page, all.get(R));
  check('16 SIM: if the evidence list fails, the coverage still shows', diff.length === 0 && /Cannot reach the server/.test(await text(page, '#companySources')) && (await n(page, '#companySources tbody tr')) === 0, diff.join(' | '));
  await page.unroute(CLAIMS);
  await page.route(COVERAGE, (route) => route.abort()); await open(page, R);
  check('17 SIM: server unreachable for coverage: friendly message', /Cannot reach the server/.test(await text(page, '#sourceCoverage')));
  await page.unroute(COVERAGE);
  await page.route(COVERAGE, (route) => route.fulfill(fail(404, 'Company not found', 'Company not found'))); await open(page, R);
  check('17 SIM: a 404 is a quiet "company was not found"', /This company was not found/.test(await text(page, '#sourceCoverage')) && (await n(page, '#sourceCoverage .alert-danger')) === 0);
  await ctx.close();

  // ================= REAL: SALES and ADMIN =================
  for (const [role, email, password] of [['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD], ['ADMIN', E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD]]) {
    await sleep(14000);
    ({ ctx, page } = await session(browser, email, password));
    await open(page, R); diff = await differences(page, all.get(R));
    check(`18 REAL: ${role} sees the same coverage`, diff.length === 0, diff.join(' | '));
    await ctx.close();
  }

  check('19 nothing but reads reached the server, and the coverage is unchanged', stopped.length === 0 && JSON.stringify(await get(`research/coverage/get/?company_id=${R}`)) === JSON.stringify(all.get(R)), stopped.join(', '));
  const secrets = [E.TP_ADMIN_PASSWORD, E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].filter(Boolean);
  check('20 no page errors, and the console never printed a password or token', errors.length === 0 && !consoleAll.some((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || secrets.some((s) => l.includes(s))), errors.join(' | '));
  await Promise.race([browser.close(), sleep(15000)]);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
