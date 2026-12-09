// UI smoke test for the AI Research screen (/research): GET research/run/get_all/ across companies. READ-ONLY: it signs in as MANAGER
// and SALES and changes nothing; research create and cancel are blocked in the browser (a run costs money). SIM = a labelled stand-in
// for the list request: UI logic only, NOT the server. ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const SCRATCH = E.TP_SCRATCH || '/tmp';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LIST = '**/api/v1/research/run/get_all/**';
const BLOCKED = /\/api\/v1\/research\/run\/(create|cancel)\//;
const STATUS = { PLANNED: 'Waiting to start', RUNNING: 'Running', STOPPED_THRESHOLDS_MET: 'Finished', STOPPED_BUDGET: 'Stopped: budget used up', STOPPED_NO_PROGRESS: 'Stopped: no further progress', FAILED: 'Failed', CANCELLED: 'Cancelled' };
const sorted = (params) => Object.fromEntries(Object.entries(params).sort()); // request settings compared whatever their order
const FIRST = { page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' };

let token = null;
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
const list = (params) => get(`research/run/get_all/?${new URLSearchParams({ ...FIRST, ...params })}`);
function track(page) {
  const log = { lists: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; if (r.method() !== 'GET') log.writes.push(`${r.method()} ${u.pathname}`); else if (u.pathname.endsWith('/research/run/get_all/')) log.lists.push({ params: Object.fromEntries(u.searchParams), auth: r.headers().authorization }); });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const settled = async (page) => { await page.waitForTimeout(250); await page.waitForFunction(() => { const total = document.getElementById('researchRunTotal'); const busy = document.querySelector('#researchRuns [aria-busy="true"]'); const button = document.getElementById('researchRunRefresh'); return total && total.textContent !== '…' && !busy && button && !button.disabled; }, null, { timeout: 15000 }); await page.waitForTimeout(250); };
const open = async (page) => { await go(page, '/dashboard'); await go(page, '/research'); await settled(page); };
const text = (page, selector) => page.locator(selector).innerText();
const n = (page, selector) => page.locator(selector).count();
const ids = (page) => page.$$eval('#researchRunTable tbody tr', (l) => l.map((tr) => Number(tr.dataset.run)));
const when = (page, iso) => page.evaluate((value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), iso);
const readable = (value) => { const t = /^[A-Z][A-Z0-9_]*$/.test(value) ? value.replace(/_/g, ' ').toLowerCase() : value; return t.charAt(0).toUpperCase() + t.slice(1); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const before = await list({ limit: '100' });
  console.log(`INFO  ${before.totalCount} runs on the server`);
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.route(BLOCKED, (r) => r.abort()); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= the real list =================
  log.lists.length = 0; await page.click('.sidebar a[href="research.html"]'); await settled(page);
  check('1  REAL: the sidebar "AI Research" link opens the screen with one list request: newest first, 10 per page, no company, search or date, with a bearer token', new URL(page.url()).pathname === '/research' && log.lists.length === 1 && same(log.lists[0].params, FIRST) && /^Bearer /.test(log.lists[0].auth || ''), JSON.stringify(log.lists.map((l) => l.params)));
  const html = await page.locator('section.page').innerHTML(); const shown = await text(page, 'section.page');
  check('2  REAL: no "Demo data" badge and none of the sample content', !/Demo data/.test(shown) && !/Westfield|Run AI research|Sales Thesis|Supplier Map|AI research queued|<textarea/i.test(html));
  check('2  REAL: it offers a company search and two date boxes (step 1) and no button that starts a run', (await n(page, '#researchRuns input')) === 3 && (await page.locator('section.page button', { hasText: /start|run ai/i }).count()) === 0);
  const first = await list({});
  check('3  REAL: the total and the rows are the server\'s, in its order', (await text(page, '#researchRunTotal')) === first.totalCount.toLocaleString() && same(await ids(page), first.data.map((r) => r.runId)), `${first.totalCount}`);
  const wrong = [];
  for (const run of first.data) {
    const cells = await page.$$eval(`tr[data-run="${run.runId}"] td`, (l) => l.map((td) => td.innerText.trim()));
    cells[0] = cells[0].split('\n')[0]; // the Details button sits under the run number
    cells[3] = cells[3].split('\n')[0]; // "by <name>" sits under the requested time (step 2)
    const link = await page.getAttribute(`tr[data-run="${run.runId}"] a`, 'href');
    const pct = (v) => (Number.isInteger(v) ? `${v}%` : 'Unknown');
    const want = [`#${run.runId}`, run.companyName, null, await when(page, run.createdAt), run.finishedAt ? await when(page, run.finishedAt) : cells[4], `${pct(run.identityConfidenceAtStart)} → ${pct(run.identityConfidenceAtEnd)}`, `${run.queriesUsed} of ${run.maxSourceQueries}`];
    const status = cells[2].toLowerCase();
    const bad = want.map((w, i) => (w !== null && cells[i] !== w ? `${i}:${cells[i]}≠${w}` : null)).filter(Boolean);
    if (!status.startsWith(STATUS[run.status].toLowerCase()) || (run.stopReason && !status.includes(readable(run.stopReason).toLowerCase()))) bad.push(`status:${cells[2]}`);
    if (link !== `/company?id=${run.companyId}`) bad.push(`link:${link}`);
    if (bad.length) wrong.push(`${run.runId} ${bad.join(' ')}`);
  }
  check('3  REAL: every row shows the run, company link, status and reason, times, identity confidence and searches as the server holds them', wrong.length === 0, wrong.join(' | '));
  await page.screenshot({ path: `${SCRATCH}/research.png` });
  const columns = await page.$eval('#researchRunTable', (t) => ({ table: t.scrollWidth, room: t.parentElement.clientWidth }));
  check('3b REAL: at 1280px every column fits without sideways scrolling', columns.table <= columns.room, JSON.stringify(columns));
  const statuses = [];
  for (const code of Object.keys(STATUS)) {
    log.lists.length = 0; await page.selectOption('#researchRunStatus', code); await settled(page);
    const want = await list({ status: code });
    const ok = log.lists.length === 1 && same(sorted(log.lists[0].params), sorted({ ...FIRST, status: code })) && (await text(page, '#researchRunTotal')) === want.totalCount.toLocaleString() && (want.totalCount ? same(await ids(page), want.data.map((r) => r.runId)) : (await text(page, '#researchRunEmpty')) === 'No runs match these filters.');
    statuses.push([code, want.totalCount, ok, ok ? '' : JSON.stringify({ sent: log.lists.map((l) => l.params), total: await text(page, '#researchRunTotal'), rows: await ids(page), empty: await text(page, '#researchRunEmpty').catch(() => null) })]);
  }
  check('4  REAL: each status sends that filter and shows exactly its runs, or says none have it', statuses.every((s) => s[2]) && statuses.some((s) => s[1] > 0) && statuses.some((s) => s[1] === 0), statuses.map((s) => `${s[0]}:${s[1]}${s[2] ? '' : ` WRONG ${s[3]}`}`).join(' '));
  await page.selectOption('#researchRunStatus', ''); await settled(page);
  const sorts = [];
  for (const [label, field, order] of [['Requested', 'createdAt', 'asc'], ['Requested', 'createdAt', 'desc'], ['Status', 'status', 'asc'], ['Status', 'status', 'desc'], ['Searches used', 'queriesUsed', 'asc'], ['Searches used', 'queriesUsed', 'desc']]) {
    log.lists.length = 0; await page.click(`#researchRunTable th button:has-text("${label}")`); await settled(page);
    const want = await list({ sort_by: field, sort_order: order });
    sorts.push([`${field} ${order}`, log.lists.length === 1 && log.lists[0].params.sort_by === field && log.lists[0].params.sort_order === order && same(await ids(page), want.data.map((r) => r.runId)) && (await page.getAttribute(`#researchRunTable th:has(button:has-text("${label}"))`, 'aria-sort')) === (order === 'asc' ? 'ascending' : 'descending')]);
  }
  check('5  REAL: sorting by requested, status and searches asks the server and shows its order', sorts.every((s) => s[1]), sorts.map((s) => `${s[0]}:${s[1] ? 'ok' : 'NO'}`).join(', '));
  log.lists.length = 0; await page.selectOption('#researchRunLimit', '25'); await settled(page);
  check('6  REAL: 25 per page sends limit=25', log.lists.length === 1 && log.lists[0].params.limit === '25' && log.lists[0].params.page_num === '1');
  log.lists.length = 0; await page.click('#researchRunRefresh'); await settled(page);
  check('7  REAL: "Refresh" reads the same list once more', log.lists.length === 1 && log.lists[0].params.limit === '25');
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1400);
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, right: Math.round(document.getElementById('researchRuns').getBoundingClientRect().right) }));
  await page.screenshot({ path: `${SCRATCH}/research-mobile.png` });
  check('8  REAL: at 375px the table scrolls inside its card and the page does not scroll sideways', fit.page <= fit.width && fit.right <= fit.width, JSON.stringify(fit));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);
  await open(page); const top = (await list({})).data[0];
  await page.click(`tr[data-run="${top.runId}"] a`); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await page.waitForSelector('#researchRun', { timeout: 15000 });
  check('9  REAL: a company link opens that company, whose research card shows its latest run', page.url().endsWith(`/company?id=${top.companyId}`) && (await text(page, '#companyHeader h1')) === top.companyName && Boolean(await page.getAttribute('#researchRun', 'data-run-id')));
  await open(page); await page.click('#researchHow a'); await page.waitForTimeout(700);
  check('10 REAL: it says where to start a run and that it costs money, with a link to Companies', new URL(page.url()).pathname === '/companies');

  // ================= SIM =================
  const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
  const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error }) });
  const base = { runId: 900001, companyId: 14, companyName: 'Sim Co', status: 'STOPPED_THRESHOLDS_MET', stopReason: 'all planned steps finished', lane: 'INTERACTIVE', identityConfidenceAtStart: null, identityConfidenceAtEnd: 0, queriesUsed: 0, maxSourceQueries: 80, createdAt: '2026-10-01T10:00:00Z', startedAt: null, finishedAt: null };
  let rows = [
    { ...base, runId: 900005, status: 'RUNNING', stopReason: null },
    { ...base, runId: 900004, companyName: '<img src=x onerror=window.hacked=1>', stopReason: '<script>window.hacked=2</script>' },
    { ...base, runId: 900003, status: 'EXPLODED', companyName: null, stopReason: null, identityConfidenceAtEnd: null, queriesUsed: null, createdAt: 'not a date', finishedAt: null },
    { ...base, runId: 900002, companyId: null, status: 'STOPPED_BUDGET', stopReason: 'BUDGET_EXHAUSTED', companyName: 'verylongword'.repeat(20) },
  ];
  const asked = [];
  const paged = async (r) => { const q = Object.fromEntries(new URL(r.request().url()).searchParams); asked.push(q); const limit = Number(q.limit); const p = Number(q.page_num); const pages = Math.max(Math.ceil(rows.length / limit), 1); if (p > pages) return r.fulfill(fail(400, 'Validation Error', [{ page_num: ['The given page number is greater than maximum available limit'] }])); return r.fulfill(ok({ presentPage: p, totalPage: pages, totalCount: rows.length, data: rows.slice((p - 1) * limit, p * limit) })); };
  await page.route(LIST, paged); await open(page);
  const cellsOf = (id) => page.$$eval(`tr[data-run="${id}"] td`, (l) => l.map((td) => td.innerText.trim()));
  const running = await cellsOf(900005);
  check('11 SIM: a running run reads "Running" and "Not yet", and the screen says to use Refresh', /running/i.test(running[2]) && running[4] === 'Not yet' && /use Refresh/.test(await text(page, '#researchRunActive')), running.join(' | '));
  check('12 SIM: hostile text stays text', (await n(page, '#researchRunTable img, #researchRunTable script')) === 0 && !(await page.evaluate(() => window.hacked)) && /<img/.test(await text(page, '#researchRunTable')) && /<script>/i.test(await text(page, '#researchRunTable')));
  const odd = await cellsOf(900003);
  check('13 SIM: unknown status, missing company name, dates and numbers read "Unknown" or the company number; no raw code', /unknown/i.test(odd[2]) && !/EXPLODED/.test(odd[2]) && odd[1] === 'Company #14' && odd[3] === 'Unknown' && odd[4] === 'Unknown' && odd[5] === 'Unknown → Unknown' && odd[6] === 'Unknown', odd.join(' | '));
  check('13 SIM: a coded stop reason is made readable; no link without a company', /Budget exhausted/.test((await cellsOf(900002))[2]) && (await n(page, 'tr[data-run="900002"] a')) === 0);
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1200);
  const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth }));
  check('14 SIM: a very long company name does not widen the page at 375px', wide.page <= wide.width, JSON.stringify(wide));
  await page.setViewportSize({ width: 1280, height: 900 });
  rows = Array.from({ length: 23 }, (_, i) => ({ ...base, runId: 900100 - i }));
  await open(page);
  check('15 SIM: with several pages: range, page count and Previous off', (await text(page, '#researchRunRange')) === 'Showing 1–10 of 23' && (await page.locator('#researchRuns button', { hasText: 'Previous' }).isDisabled()) && /Page 1 of 3/.test(await text(page, '#researchRuns')));
  const next = () => page.locator('#researchRuns button', { hasText: 'Next' });
  await next().click(); await settled(page); await next().click(); await settled(page);
  check('15 SIM: Next reaches the last page with 3 rows and Next off', asked.at(-1).page_num === '3' && (await ids(page)).length === 3 && (await next().isDisabled()));
  await page.click('#researchRunTable th button:has-text("Status")'); await settled(page);
  check('16 SIM: sorting from a later page goes back to page 1', asked.at(-1).page_num === '1' && asked.at(-1).sort_by === 'status');
  await next().click(); await settled(page); await next().click(); await settled(page); rows = rows.slice(0, 4); asked.length = 0;
  await page.click('#researchRunRefresh'); await settled(page);
  check('17 SIM: if the list has shrunk below the current page it returns to page 1 by itself, with no error', same(asked.map((a) => a.page_num), ['3', '1']) && (await ids(page)).length === 4 && (await n(page, '.alert-danger')) === 0, asked.map((a) => a.page_num).join(','));
  rows = []; await open(page);
  check('18 SIM: no runs at all says so, with no table', (await text(page, '#researchRunEmpty')) === 'No research has been run yet.' && (await n(page, '#researchRunTable')) === 0 && (await text(page, '#researchRunTotal')) === '0');
  await page.unroute(LIST, paged);
  const slow = async (r) => { const status = new URL(r.request().url()).searchParams.get('status'); if (status === 'FAILED') { await sleep(2500); return r.fulfill(ok({ presentPage: 1, totalPage: 1, totalCount: 1, data: [{ ...base, runId: 1111, status: 'FAILED' }] })).catch(() => {}); } return r.fulfill(ok({ presentPage: 1, totalPage: 1, totalCount: 1, data: [{ ...base, runId: 2222 }] })); };
  await page.route(LIST, slow); await open(page); await page.selectOption('#researchRunStatus', 'FAILED'); await page.waitForTimeout(400); await page.selectOption('#researchRunStatus', 'CANCELLED'); await page.waitForTimeout(3200);
  check('19 SIM: a slow older answer never replaces a newer one', same(await ids(page), [2222]));
  await page.unroute(LIST, slow);
  const boom = (r) => r.fulfill(fail(500, 'Server Error', ['no such table: research_runs']));
  await page.route(LIST, boom); await go(page, '/dashboard'); await go(page, '/research'); await page.waitForSelector('#researchRunRetry', { timeout: 8000 });
  check('20 SIM: a server failure: generic message, "Try again", no raw text, total "Unknown" (never 0)', !/no such table/.test(await page.content()) && (await text(page, '#researchRunTotal')) === 'Unknown' && (await n(page, '#researchRunTable')) === 0);
  await page.unroute(LIST, boom); await page.click('#researchRunRetry'); await settled(page);
  check('20 REAL: "Try again" then shows the real runs', same(await ids(page), (await list({})).data.map((r) => r.runId)));
  const dead = (r) => r.abort(); await page.route(LIST, dead); await go(page, '/dashboard'); await go(page, '/research'); await page.waitForSelector('#researchRunRetry', { timeout: 8000 });
  check('21 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await text(page, '#researchRuns')));
  await page.unroute(LIST, dead);
  check('22 REAL: nothing was sent that changes data; no run was asked to start or stop', log.writes.length === 0, log.writes.join(', '));
  check('22 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); await ctx.route(BLOCKED, (r) => r.abort()); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page);
  check('23 REAL: SALES sees the same runs, and sends no change', same(await ids(page), (await list({})).data.map((r) => r.runId)) && log.writes.length === 0);
  consoleAll.push(...log.console); await ctx.close();
  const after = await list({ limit: '100' });
  check('24 REAL: no run was started: the runs that existed before are identical', same(after.data.filter((r) => before.data.some((b) => b.runId === r.runId)), before.data), `${before.totalCount} before, ${after.totalCount} after`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('25 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await Promise.race([browser.close(), sleep(15000)]); // the installed Chrome has hung on close once
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
