// UI smoke test for the company page's "Research gaps" card (GET research/gap/get_all/). READ-ONLY: it signs in as MANAGER and SALES
// and creates, changes and deletes nothing. READ_ID (default 50) is a company with real gaps (some resolved), OTHER_ID (105) another,
// EMPTY_ID (14) one without any. SIM = a labelled stand-in for a request: UI logic only, NOT the server. ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50); const OTHER = Number(E.OTHER_ID || 105); const NONE = Number(E.EMPTY_ID || 14);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const GAPS = '**/api/v1/research/gap/get_all/**';
const PROFILE = '**/api/v1/profile/get/**';
const REASON = { UNKNOWN: 'Unknown', AMBIGUOUS: 'Ambiguous', RESTRICTED: 'Restricted source', CONFLICTING: 'Sources disagree', UNAVAILABLE: 'Unavailable', BELOW_THRESHOLD: 'Below the confidence threshold', NEEDS_VERIFICATION: 'Needs verification' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let token = null;
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
const gapsOf = async (id) => { const rows = []; for (let page = 1; ; page += 1) { const d = await get(`research/gap/get_all/?company_id=${id}&limit=100&page_num=${page}`); rows.push(...d.data); if (page >= d.totalPage) return rows; } };
const newest = (rows) => [...rows].sort((a, b) => b.gapId - a.gapId);
const open_ = (rows) => rows.filter((g) => g.status === 'OPEN');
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
const open = async (page, id) => { await go(page, '/dashboard'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await page.waitForFunction(() => { const e = document.getElementById('companyGaps'); return e && !/Loading/.test(e.textContent); }, null, { timeout: 15000 }); await page.waitForTimeout(500); };
const listed = (page) => page.$$eval('#gapList > li', (l) => l.map((li) => Number(li.dataset.gap)));
const text = (page, selector) => page.locator(selector).innerText();
const n = (page, selector) => page.locator(selector).count();
const range = (page) => text(page, '#gapRange');
// Walks every page of the list and returns the ids in order.
const walk = async (page) => { const ids = []; for (;;) { ids.push(...await listed(page)); if (!(await n(page, '#gapNext:enabled'))) return ids; await page.click('#gapNext'); } };
const coverageWant = (profile) => {
  const f = profile.modules.flatMap((m) => m.fields).filter((x) => x.ownerType === 'RESEARCH'); const empty = (x) => x.value === null || x.value === '' || (Array.isArray(x.value) && !x.value.length);
  const c = { total: f.length, filled: 0, conflict: 0, gap: 0, restricted: 0, none: 0 };
  f.forEach((x) => { c[!empty(x) ? 'filled' : x.hasConflict ? 'conflict' : x.openGaps.length ? 'gap' : x.hasRestrictedEvidence ? 'restricted' : 'none'] += 1; });
  const parts = [c.gap && `${c.gap} with an open gap`, c.conflict && `${c.conflict} in conflict`, c.restricted && `${c.restricted} withheld (restricted source)`, c.none && `${c.none} with no recorded reason`].filter(Boolean);
  return `${c.filled} of ${c.total} research fields have a value.${parts.length ? ` Without one: ${parts.join(', ')}.` : ''}`;
};
const rowWrong = async (page, gaps, ids) => {
  const wrong = [];
  for (const id of ids) {
    const g = gaps.find((x) => x.gapId === id); const t = await text(page, `#gapList > li[data-gap="${id}"]`);
    const want = [g.fieldLabel || g.fieldKey || 'About the company', g.description, g.recommendedResearch, g.runId && `Research run #${g.runId}`, g.resolvedByClaimId && `Answered by evidence entry #${g.resolvedByClaimId}`].filter(Boolean);
    const reason = (await text(page, `#gapList > li[data-gap="${id}"] .gap-reason`)).toLowerCase();
    if (!want.every((w) => t.includes(w)) || reason !== REASON[g.reason].toLowerCase() || (await n(page, `#gapList > li[data-gap="${id}"] .gap-status`)) !== (g.status === 'OPEN' ? 0 : 1)) wrong.push(id);
  }
  return wrong;
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = manager.data.accessToken;

  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= the real company =================
  const gaps = await gapsOf(R); const profile = await get(`profile/get/?company_id=${R}`);
  const openIds = newest(open_(gaps)).map((g) => g.gapId); const closed = gaps.length - openIds.length;
  console.log(`INFO  #${R}: ${gaps.length} gaps, ${openIds.length} open, ${closed} closed`);
  log.reads.length = 0; await open(page, R);
  const reads = log.reads.filter((r) => r.path === 'research/gap/get_all/');
  check('1  REAL: one gap read per server page, with this company id and 100 per page; the profile is still read only once', reads.length === Math.ceil(gaps.length / 100) && reads.every((r) => same(Object.keys(r.params).sort(), ['company_id', 'limit', 'page_num']) && r.params.company_id === String(R) && r.params.limit === '100') && count(log, 'profile/get/') === 1, `gaps ${reads.length}, profile ${count(log, 'profile/get/')}`);
  check('2  REAL: the open and closed totals equal the server', (await text(page, '#gapTotals')) === `${openIds.length} open · ${closed} closed`, await text(page, '#gapTotals'));
  check('3  REAL: the research field summary equals a count made from the server\'s profile', (await text(page, '#gapCoverage')) === coverageWant(profile), await text(page, '#gapCoverage'));
  check('4  REAL: it starts with the open gaps, newest first, 8 per page', (await page.inputValue('#gapStatus')) === 'OPEN' && same(await listed(page), openIds.slice(0, 8)) && (await range(page)) === `Showing 1–${Math.min(8, openIds.length)} of ${openIds.length}`, await range(page));
  const options = await page.$$eval('#gapReason option', (l) => l.slice(1).map((o) => [o.value, o.textContent]));
  const wantReasons = [...new Set(open_(gaps).map((g) => g.reason))].map((r) => [r, `${REASON[r]} (${open_(gaps).filter((g) => g.reason === r).length})`]);
  check('5  REAL: the reason list offers exactly the reasons present, with their counts', same([...options].sort(), [...wantReasons].sort()) && (await page.$eval('#gapReason option', (o) => o.textContent)) === `All reasons (${openIds.length})`, options.map((o) => o[1]).join(' | '));
  let wrong = await rowWrong(page, gaps, openIds.slice(0, 8));
  await page.locator('#companyGaps').screenshot({ path: `${SCRATCH}/gaps-open.png` });
  const walked = await walk(page);
  wrong = wrong.concat(await rowWrong(page, gaps, await listed(page)));
  check('6  REAL: each gap shows its field (or "About the company"), reason, text, suggested step and run as the server holds them', wrong.length === 0, wrong.join(','));
  check('7  REAL: paging reaches every open gap once, in order, without asking the server again', same(walked, openIds) && count(log, 'research/gap/get_all/') === Math.ceil(gaps.length / 100));
  const general = open_(gaps).filter((g) => !g.fieldKey);
  await page.selectOption('#gapStatus', 'OPEN'); await page.fill('#gapSearch', 'about the company');
  check('8  REAL: gaps about the company itself are labelled so and can be found', same(await listed(page), newest(general).map((g) => g.gapId).slice(0, 8)) && general.length > 0, `${general.length}`);
  const reason = open_(gaps)[0].reason; await page.fill('#gapSearch', ''); await page.selectOption('#gapReason', reason);
  const ofReason = openIds.filter((id) => gaps.find((g) => g.gapId === id).reason === reason);
  check('9  REAL: choosing a reason shows only its gaps, from page 1', same(await walk(page), ofReason), `${reason}: ${ofReason.length}`);
  await page.selectOption('#gapReason', ''); const word = gaps.find((g) => g.fieldLabel && g.status === 'OPEN').fieldLabel;
  await page.fill('#gapSearch', `  ${word.toUpperCase()}  `);
  const found = openIds.filter((id) => { const g = gaps.find((x) => x.gapId === id); return [g.fieldLabel || g.fieldKey || 'About the company', g.description, g.recommendedResearch].some((s) => String(s || '').toLowerCase().includes(word.toLowerCase())); });
  check('10 REAL: searching a field name ignores capitals and spaces', same(await walk(page), found) && found.length > 0, `"${word}": ${found.length}`);
  await page.fill('#gapSearch', 'zzzzqqqq');
  check('10 REAL: nothing found says so', (await text(page, '#gapNoMatch')) === 'No gaps match.' && (await n(page, '#gapList li, #gapRange')) === 0);
  await page.fill('#gapSearch', ''); await page.selectOption('#gapStatus', 'RESOLVED');
  const resolved = newest(gaps.filter((g) => g.status === 'RESOLVED')).map((g) => g.gapId);
  check('11 REAL: "Resolved" shows the resolved gaps, each marked and naming the evidence that answered it', resolved.length > 0 && same(await walk(page), resolved) && (await rowWrong(page, gaps, resolved.slice(0, 8))).length === 0 && /Answered by evidence entry #\d+/.test(await text(page, '#gapList')), `${resolved.length}`);
  await page.selectOption('#gapStatus', '');
  check('11 REAL: "All statuses" shows every gap', same(await walk(page), newest(gaps).map((g) => g.gapId)), `${gaps.length}`);
  await page.selectOption('#gapStatus', 'WONT_RESOLVE');
  check('11 REAL: a status with nothing says so', gaps.some((g) => g.status === 'WONT_RESOLVE') || (await n(page, '#gapNoMatch')) === 1);
  await page.selectOption('#gapStatus', 'OPEN'); await page.selectOption('#gapReason', reason); await page.selectOption('#gapStatus', '');
  check('12 REAL: changing the status clears the reason', (await page.inputValue('#gapReason')) === '');
  log.reads.length = 0; await page.evaluate(() => window.dispatchEvent(new Event('tp:evidence-changed'))); await page.waitForTimeout(1200);
  check('13 REAL: when the evidence changes the gaps are read again, once', count(log, 'research/gap/get_all/') === Math.ceil(gaps.length / 100) && (await n(page, '#gapList li')) > 0);
  const valued = new Set(profile.modules.flatMap((m) => m.fields).filter((f) => !(f.value === null || f.value === '' || (Array.isArray(f.value) && !f.value.length))).map((f) => f.fieldKey));
  await page.selectOption('#gapStatus', ''); const marked = []; for (;;) { marked.push(...await page.$$eval('#gapList > li', (l) => l.filter((li) => li.querySelector('.gap-has-value')).map((li) => Number(li.dataset.gap)))); if (!(await n(page, '#gapNext:enabled'))) break; await page.click('#gapNext'); }
  const wantMarked = openIds.filter((id) => valued.has(gaps.find((g) => g.gapId === id).fieldKey));
  check('13b REAL: exactly the open gaps whose field has a value in the profile are marked "Field has a value"', same(marked, wantMarked), `${marked.length} marked: ${marked.join(',')}`);
  await page.selectOption('#gapStatus', 'OPEN');
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1400);
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, right: Math.round(document.getElementById('companyGaps').getBoundingClientRect().right) }));
  await page.locator('#companyGaps').screenshot({ path: `${SCRATCH}/gaps-mobile.png` });
  check('14 REAL: at 375px the card fits and the page does not scroll sideways', fit.page <= fit.width && fit.right <= fit.width, JSON.stringify(fit));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);

  // ================= other companies =================
  await page.selectOption('#gapStatus', ''); await page.fill('#gapSearch', 'a');
  const otherGaps = await gapsOf(OTHER); const otherProfile = await get(`profile/get/?company_id=${OTHER}`);
  log.reads.length = 0; await go(page, `/company?id=${OTHER}`); await page.waitForTimeout(1500);
  check('15 REAL: moving straight to another company shows only its gaps, with the filters reset', count(log, 'research/gap/get_all/') === 1 && (await page.inputValue('#gapStatus')) === 'OPEN' && (await page.inputValue('#gapSearch')) === '' && same(await listed(page), newest(open_(otherGaps)).map((g) => g.gapId).slice(0, 8)) && (await text(page, '#gapCoverage')) === coverageWant(otherProfile), `#${OTHER}: ${otherGaps.length}`);
  const noneGaps = await gapsOf(NONE); await open(page, NONE);
  check('16 REAL: a company without gaps says so, with no filters or counts', noneGaps.length === 0 && (await text(page, '#gapsEmpty')) === 'No research gaps are recorded for this company.' && (await n(page, '#gapList, #gapStatus, #gapCoverage, #gapTotals')) === 0);
  await go(page, '/company?id=999999'); await page.waitForTimeout(900);
  check('17 REAL: a company that does not exist: the card is hidden and there is no red error', (await page.locator('#companyGaps').isHidden()) && (await n(page, '.alert-danger')) === 0);
  log.reads.length = 0; for (const bad of ['abc', '0', '1.5', '', '1%20OR%201=1']) await go(page, `/company?id=${bad}`);
  check('17 REAL: an invalid or empty company link reads no gaps', count(log, 'research/gap/get_all/') === 0 && (await n(page, '#companyGaps')) === 0);

  // ================= SIM =================
  const ok = (rows, page_ = 1, pages = 1) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: { presentPage: page_, totalPage: pages, totalCount: rows.length, data: rows } }) });
  const boom = { status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Server Error', error: ['no such table: gaps'] }) };
  const base = { companyId: R, fieldDefinitionId: 1, fieldKey: 'x.y', fieldLabel: 'Sim field', description: 'd', reason: 'UNKNOWN', recommendedResearch: 'r', status: 'OPEN', runId: 1, resolvedByClaimId: null, createdAt: '2026-10-01T10:00:00Z' };
  const odd = [
    { ...base, gapId: 3, fieldLabel: '<img src=x onerror=window.hacked=1>', description: '<script>window.hacked=2</script>', recommendedResearch: `<a href="javascript:window.hacked=3">go</a> ${'x'.repeat(300)}` },
    { ...base, gapId: 2, fieldLabel: null, fieldKey: null, reason: 'BRAND_NEW', status: 'OPEN', description: '', recommendedResearch: '', runId: null },
    { ...base, gapId: 1, status: 'SOMETHING', reason: 'RESTRICTED' },
  ];
  const standIn = (r) => r.fulfill(ok(odd));
  await page.route(GAPS, standIn); await open(page, R);
  const t = await text(page, '#gapList');
  check('18 SIM: hostile text stays text', (await n(page, '#gapList img, #gapList script, #gapList a')) === 0 && !(await page.evaluate(() => window.hacked)) && /<script>/.test(t));
  const second = await text(page, '#gapList > li[data-gap="2"]');
  check('18 SIM: an unrecognised reason reads "Unknown"; missing text, step and run leave nothing behind', !/BRAND_NEW/.test(await text(page, '#companyGaps')) && !(await page.$$eval('#gapReason option', (l) => l.some((o) => /BRAND_NEW/.test(o.textContent)))) && /About the company\s*Unknown/i.test(second) && !/Suggested next step|Research run/.test(second), second.replace(/\n/g, ' | '));
  await page.selectOption('#gapStatus', '');
  check('18 SIM: an unrecognised status reads "Unknown" and counts as closed', /Unknown/i.test(await text(page, '#gapList > li[data-gap="1"] .gap-status')) && !/SOMETHING/.test(await page.content()) && (await text(page, '#gapTotals')) === '2 open · 1 closed');
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(900);
  check('18 SIM: a very long word wraps at 375px', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.unroute(GAPS, standIn);
  const asked = [];
  const paged = (r) => { const p = Number(new URL(r.request().url()).searchParams.get('page_num')); asked.push(p); return r.fulfill(ok([{ ...base, gapId: p }], p, 3)); };
  await page.route(GAPS, paged); await open(page, R);
  check('19 SIM: when the server has several pages, all are read and joined', same([...asked].sort(), [1, 2, 3]) && same(await listed(page), [3, 2, 1]), JSON.stringify(asked));
  await page.unroute(GAPS, paged);
  const halfway = (r) => (new URL(r.request().url()).searchParams.get('page_num') === '2' ? r.fulfill(boom) : r.fulfill(ok([{ ...base, gapId: 9 }], 1, 2)));
  await page.route(GAPS, halfway); await open(page, R);
  check('19 SIM: if one page fails nothing partial is shown', (await n(page, '#companyGaps .section-retry')) === 1 && (await n(page, '#gapList, #gapTotals')) === 0);
  await page.unroute(GAPS, halfway);
  await page.route(GAPS, (r) => r.fulfill(boom)); await open(page, R);
  check('20 SIM: a failed read: generic message with "Try again", no raw text; the rest of the page works', (await n(page, '#companyGaps .section-retry')) === 1 && !/no such table/.test(await page.content()) && (await n(page, '#evidenceList li')) > 0);
  await page.unroute(GAPS); await page.click('#companyGaps .section-retry'); await page.waitForSelector('#gapList li', { timeout: 8000 });
  check('20 REAL: "Try again" then shows the real gaps', (await text(page, '#gapTotals')) === `${openIds.length} open · ${closed} closed`);
  const failing = (r) => r.fulfill(boom);
  await page.route(PROFILE, failing); await open(page, R);
  check('21 SIM: if the profile fails the gaps still show, only without the field summary', (await n(page, '#gapList li')) > 0 && (await n(page, '#gapCoverage')) === 0);
  await page.unroute(PROFILE, failing);
  const dead = (r) => r.abort();
  await page.route(GAPS, dead); await open(page, R);
  check('21 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await text(page, '#companyGaps')));
  await page.unroute(GAPS, dead);
  check('22 REAL: nothing was sent that changes data', log.writes.length === 0, log.writes.join(', '));
  check('22 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page, R);
  check('23 REAL: SALES sees the same gaps and totals, and sends no change', same(await listed(page), openIds.slice(0, 8)) && (await text(page, '#gapTotals')) === `${openIds.length} open · ${closed} closed` && log.writes.length === 0);
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('24 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await Promise.race([browser.close(), sleep(15000)]); // the installed Chrome has hung on close once
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
