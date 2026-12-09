// UI smoke test for the Evidence review screen (/evidence-review?id=<n>): company/get, profile/get, evidence/claim and conflict
// get_all and research/gap/get_all. READ-ONLY: it signs in as MANAGER and SALES and changes nothing; conflict/resolve is blocked in
// the browser. READ_ID (default 50) is a company with evidence and open conflicts, OTHER_ID (105) another, EMPTY_ID (14) one without
// evidence, GONE_ID (47) a deleted one. SIM = a labelled stand-in for a request: UI logic only, NOT the server. ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50); const OTHER = Number(E.OTHER_ID || 105); const NONE = Number(E.EMPTY_ID || 14); const GONE = Number(E.GONE_ID || 47);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const SAMPLE = /108 \/ 144|Corroborated facts|Importer and retailer|Category Buyer|Product catalogue PDF|Save review|144-FIELD/i;
const DATA = ['companies/company/get/', 'profile/get/', 'evidence/claim/get_all/', 'evidence/conflict/get_all/', 'research/gap/get_all/'];

let token = null;
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
const readAll = async (path) => { const rows = []; for (let page = 1; ; page += 1) { const d = await get(`${path}&limit=100&page_num=${page}`); rows.push(...d.data); if (page >= d.totalPage) return rows; } };
const truth = async (id) => {
  const [company, profile, claims, conflicts, gaps] = await Promise.all([get(`companies/company/get/?company_id=${id}`), get(`profile/get/?company_id=${id}`), readAll(`evidence/claim/get_all/?company_id=${id}`), readAll(`evidence/conflict/get_all/?company_id=${id}`), readAll(`research/gap/get_all/?company_id=${id}`)]);
  const fields = profile.modules.flatMap((m) => m.fields);
  const live = claims.filter((c) => c.supersededById === null);
  return { company, claims, live, conflicts, open: conflicts.filter((c) => c.status === 'OPEN'), tiles: {
    fields: `${fields.filter((f) => !(f.value === null || f.value === '' || (Array.isArray(f.value) && !f.value.length))).length} of ${fields.length}`,
    conflicts: String(conflicts.filter((c) => c.status === 'OPEN').length), gaps: String(gaps.filter((g) => g.status === 'OPEN').length), claims: String(live.length) } };
};
function track(page) {
  const log = { reads: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; const path = u.pathname.replace('/api/v1/', ''); if (r.method() === 'GET') log.reads.push({ path, params: Object.fromEntries(u.searchParams) }); else log.writes.push(`${r.method()} ${path}`); });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  return log;
}
const data = (log) => log.reads.filter((r) => DATA.includes(r.path));
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const settled = async (page) => { await page.waitForFunction(() => { const t = document.getElementById('reviewTiles'); const e = document.getElementById('companyEvidence'); return t && e && !t.textContent.includes('…') && !/Loading/.test(e.textContent); }, null, { timeout: 15000 }); await page.waitForTimeout(500); };
const open = async (page, id) => { await go(page, '/dashboard'); await go(page, `/evidence-review?id=${id}`); await settled(page); };
const text = (page, selector) => page.locator(selector).innerText();
const n = (page, selector) => page.locator(selector).count();
const pageText = (page) => text(page, 'section.page');
const tiles = (page) => page.$$eval('#reviewTiles [data-tile]', (l) => Object.fromEntries(l.map((e) => [e.dataset.tile, e.querySelector('b').textContent])));
const listed = (page) => page.$$eval('#evidenceList > li', (l) => l.map((li) => Number(li.dataset.claim)));
const walk = async (page) => { const ids = []; for (;;) { ids.push(...(await listed(page))); if (!(await n(page, '#evidenceNext:enabled'))) return ids; await page.click('#evidenceNext'); } };
const newest = (rows) => [...rows].sort((a, b) => b.claimId - a.claimId).map((c) => c.claimId);

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const real = await truth(R); const other = await truth(OTHER); const none = await truth(NONE);
  console.log(`INFO  #${R} ${real.company.displayName}: ${JSON.stringify(real.tiles)}`);
  const resolve = /\/evidence\/conflict\/resolve\//;
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.route(resolve, (r) => r.abort()); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= no company chosen =================
  log.reads.length = 0; await go(page, '/evidence-review'); await page.waitForSelector('#reviewChooser [data-company-id]', { timeout: 8000 });
  check('1  REAL: with no company: a chooser listing real companies, and none of the evidence reads', data(log).length === 0 && log.reads.filter((r) => r.path === 'companies/company/get_all/').length === 1 && (await n(page, '#reviewTiles, #companyEvidence, #reviewNote')) === 0, JSON.stringify(log.reads.map((r) => r.path)));
  check('1  REAL: no "Demo data" badge and none of the sample content or the old Save button', !/Demo data/.test(await pageText(page)) && !SAMPLE.test(await page.locator('section.page').innerHTML()));
  await page.fill('#contactCompanySearch', real.company.displayName); await page.waitForSelector(`#reviewChooser [data-company-id="${R}"]`, { timeout: 8000 });
  log.reads.length = 0; await page.click(`#reviewChooser [data-company-id="${R}"]`); await settled(page);
  check('2  REAL: searching and choosing a company opens its review at ?id=', new URL(page.url()).pathname === '/evidence-review' && new URL(page.url()).searchParams.get('id') === String(R));
  const reads = data(log);
  check('3  REAL: each of the five reads is sent with this company id, once per server page, never without one', DATA.every((p) => reads.some((r) => r.path === p && r.params.company_id === String(R))) && reads.every((r) => r.params.company_id === String(R)) && reads.filter((r) => r.path !== 'evidence/claim/get_all/').length === 4 && reads.filter((r) => r.path === 'evidence/claim/get_all/').length === Math.ceil(real.claims.length / 100), reads.map((r) => r.path.split('/')[1]).join(','));
  check('4  REAL: the company name and the four counts equal the server', (await text(page, '#reviewCompany h2')) === real.company.displayName && same(await tiles(page), real.tiles), JSON.stringify(await tiles(page)));
  await page.screenshot({ path: `${SCRATCH}/review.png`, fullPage: false });
  check('5  REAL: the evidence list is every entry in force, newest first, across its pages, without asking again', same(await walk(page), newest(real.live)) && data(log).length === reads.length, `${real.live.length}`);
  await page.check('#evidenceReplaced');
  check('5  REAL: "Include replaced values" adds the replaced ones', same(await walk(page), newest(real.claims)), `${real.claims.length}`);
  await page.uncheck('#evidenceReplaced');
  check('6  REAL: each open conflict is listed with its competing values; decided ones are folded away', same((await page.$$eval('#evidenceConflicts [data-conflict]', (l) => l.map((e) => Number(e.dataset.conflict)))).sort(), real.open.map((c) => c.conflictId).sort()) && (await n(page, '#conflictsDecided [data-decided]')) === real.conflicts.length - real.open.length, `${real.open.length} open`);
  const first = real.open[0];
  await page.click(`[data-conflict="${first.conflictId}"] [data-conflict-field]`);
  check('7  REAL: "Show evidence" on a conflict narrows the list to that field', same(await walk(page), newest(real.live.filter((c) => c.fieldKey === first.fieldKey))), first.fieldKey);
  await page.selectOption('#evidenceField', '');
  await page.click(`[data-decide="${first.conflictId}"]`); await page.waitForSelector('#conflictForm');
  const radios = await n(page, '#conflictForm [data-choice]'); await page.click('#conflictCancel');
  check('8  REAL: a manager can open a decision with every competing value and cancel it; nothing sent', radios === first.claimCount && (await n(page, '#conflictForm')) === 0 && log.writes.length === 0);
  log.reads.length = 0; await page.evaluate(() => window.dispatchEvent(new Event('tp:evidence-changed'))); await page.waitForTimeout(1500);
  check('9  REAL: when the evidence changes, counts and list are read again, each read once per page', DATA.slice(1).every((p) => log.reads.some((r) => r.path === p)) && log.reads.filter((r) => r.path !== 'evidence/claim/get_all/' && DATA.includes(r.path)).length === 4 && same(await tiles(page), real.tiles));
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1400);
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, right: Math.round(document.getElementById('companyEvidence').getBoundingClientRect().right) }));
  await page.screenshot({ path: `${SCRATCH}/review-mobile.png` });
  check('10 REAL: at 375px the screen fits and does not scroll sideways', fit.page <= fit.width && fit.right <= fit.width, JSON.stringify(fit));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);

  // ================= moving around =================
  await page.click('#reviewChange'); await page.waitForSelector('#reviewChooser');
  check('11 REAL: "Change company" goes back to the chooser', !page.url().includes('?id=') && (await n(page, '#reviewTiles, #companyEvidence')) === 0);
  log.reads.length = 0; await go(page, `/evidence-review?id=${OTHER}`); await settled(page);
  check('12 REAL: another company shows only its own name, counts and entries', (await text(page, '#reviewCompany h2')) === other.company.displayName && same(await tiles(page), other.tiles) && same(await walk(page), newest(other.live)) && data(log).every((r) => r.params.company_id === String(OTHER)), JSON.stringify(other.tiles));
  await go(page, `/evidence-review?id=${R}`); await settled(page);
  check('12 REAL: moving straight to another company resets the list filters', (await text(page, '#reviewCompany h2')) === real.company.displayName && (await page.inputValue('#evidenceField')) === '' && same(await listed(page), newest(real.live).slice(0, 8)));
  await open(page, NONE);
  check('13 REAL: a company without evidence: zero counts and plain wording', same(await tiles(page), none.tiles) && none.tiles.claims === '0' && (await text(page, '#evidenceEmpty')) === 'No evidence has been recorded for this company.', JSON.stringify(none.tiles));
  for (const [id, what] of [[999999, 'a company that does not exist'], [GONE, 'a deleted company']]) {
    log.reads.length = 0; await go(page, '/dashboard'); await go(page, `/evidence-review?id=${id}`); await page.waitForSelector('#reviewNote', { timeout: 8000 });
    check(`14 REAL: ${what}: says it was not found, offers the chooser, reads no evidence, no red error`, (await text(page, '#reviewNote')) === 'That company was not found. It may have been deleted.' && same(data(log).map((r) => r.path), ['companies/company/get/']) && (await n(page, '#reviewTiles, #companyEvidence, .alert-danger')) === 0, data(log).map((r) => r.path).join(','));
  }
  log.reads.length = 0; const notes = [];
  for (const bad of ['abc', '0', '-1', '1.5', '', '1%20OR%201=1', '99999999999999999999']) { await go(page, '/dashboard'); await go(page, `/evidence-review?id=${bad}`); notes.push((await text(page, '#reviewNote').catch(() => 'none')) === 'That is not a valid company link.'); }
  check('15 REAL: an invalid or empty link says so, offers the chooser and sends no company or evidence read', notes.every(Boolean) && data(log).length === 0, notes.join(','));

  // ================= entry points and links =================
  await go(page, `/company?id=${R}`); await page.waitForSelector('#evidenceReviewLink', { timeout: 15000 });
  await page.click('#evidenceReviewLink'); await settled(page);
  check('16 REAL: the company page\'s evidence card links to this review', page.url().endsWith(`/evidence-review?id=${R}`) && (await n(page, '#evidenceReviewLink')) === 0);
  await page.click('#reviewOpenCompany'); await page.waitForSelector('#companyHeader h1', { timeout: 8000 });
  check('17 REAL: "Open the company page" goes there', page.url().endsWith(`/company?id=${R}`));
  await go(page, '/workflow'); await page.click('a[href="evidence-review.html"]'); await page.waitForSelector('#reviewChooser');
  check('18 REAL: the workflow step opens this screen', new URL(page.url()).pathname === '/evidence-review');
  await page.click('a[href="opportunity-scoring.html"]'); await page.waitForTimeout(700);
  check('19 REAL: the scoring link opens the live scoring screen, with no "Demo data" badge', new URL(page.url()).pathname === '/opportunity-scoring' && !/Demo data/.test(await pageText(page)));

  // ================= SIM =================
  const ok = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: body }) });
  const boom = { status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Server Error', error: ['no such table: claims'] }) };
  const PROFILE = '**/api/v1/profile/get/**'; const COMPANY = '**/api/v1/companies/company/get/?**';
  const failing = (r) => r.fulfill(boom);
  await page.route(PROFILE, failing); await go(page, '/dashboard'); await go(page, `/evidence-review?id=${R}`); await page.waitForSelector('#reviewTilesFailed', { timeout: 15000 }); await page.waitForSelector('#evidenceList li');
  const partial = await tiles(page);
  check('20 SIM: if one read fails its count says "Unknown", the others and the list still show, no raw text', partial.fields === 'Unknown' && partial.claims === real.tiles.claims && partial.conflicts === real.tiles.conflicts && !/no such table/.test(await page.content()), JSON.stringify(partial));
  await page.unroute(PROFILE, failing); await page.click('#reviewTilesFailed button'); await settled(page);
  check('20 REAL: "Try again" then shows the real count', same(await tiles(page), real.tiles) && (await n(page, '#reviewTilesFailed')) === 0);
  await page.route(COMPANY, failing); log.reads.length = 0; await go(page, '/dashboard'); await go(page, `/evidence-review?id=${R}`); await page.waitForSelector('#reviewRetry', { timeout: 8000 });
  check('21 SIM: if the company cannot be read: generic error with "Try again", nothing else read or shown', !/no such table/.test(await page.content()) && (await n(page, '#reviewTiles, #companyEvidence')) === 0 && data(log).every((r) => r.path === 'companies/company/get/'));
  await page.unroute(COMPANY, failing); await page.click('#reviewRetry'); await settled(page);
  check('21 REAL: "Try again" then shows the review', same(await tiles(page), real.tiles));
  const dead = (r) => r.abort(); await page.route(COMPANY, dead); await go(page, '/dashboard'); await go(page, `/evidence-review?id=${R}`); await page.waitForSelector('#reviewRetry', { timeout: 8000 });
  check('21 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await pageText(page)));
  await page.unroute(COMPANY, dead);
  const hostile = (r) => r.fulfill(ok({ ...real.company, displayName: `<img src=x onerror=window.hacked=1> ${'verylongword'.repeat(20)}` }));
  await page.route(COMPANY, hostile); await page.setViewportSize({ width: 375, height: 800 }); await open(page, R); await page.waitForTimeout(1200);
  const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth }));
  check('22 SIM: a hostile, very long company name stays text and wraps at 375px', (await n(page, '#reviewCompany img')) === 0 && !(await page.evaluate(() => window.hacked)) && /<img/.test(await text(page, '#reviewCompany h2')) && wide.page <= wide.width, JSON.stringify(wide));
  await page.unroute(COMPANY, hostile); await page.setViewportSize({ width: 1280, height: 900 });
  check('23 REAL: nothing was sent that changes data', log.writes.length === 0, log.writes.join(', '));
  check('23 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); await ctx.route(resolve, (r) => r.abort()); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page, R); await page.waitForSelector('#conflictWho');
  check('24 REAL: SALES sees the same counts and conflicts, with no Decide button, and sends no change', same(await tiles(page), real.tiles) && (await n(page, '[data-decide]')) === 0 && /A manager or an admin can decide them/.test(await text(page, '#conflictWho')) && log.writes.length === 0);
  consoleAll.push(...log.console); await ctx.close();
  const after = await truth(R);
  check('25 REAL: the company\'s evidence, conflicts and counts are the same after the run', same(after.tiles, real.tiles) && same(after.claims, real.claims) && same(after.conflicts, real.conflicts));
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('26 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await Promise.race([browser.close(), sleep(15000)]); // the installed Chrome has hung on close once
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
