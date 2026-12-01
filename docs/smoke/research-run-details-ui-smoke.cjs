// UI smoke test for the run details on the AI Research screen (/research): GET research/run/get/. READ-ONLY: it signs in as MANAGER
// and SALES and changes nothing; research create and cancel are blocked in the browser (a run costs money). SIM = a labelled stand-in
// for the list or run request: UI logic only, NOT the server. ADMIN is not used.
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
const ONE = '**/api/v1/research/run/get/**';
const BLOCKED = /\/api\/v1\/research\/run\/(create|cancel)\//;
const STATUS = { PLANNED: 'Waiting to start', RUNNING: 'Running', STOPPED_THRESHOLDS_MET: 'Finished', STOPPED_BUDGET: 'Stopped: budget used up', STOPPED_NO_PROGRESS: 'Stopped: no further progress', FAILED: 'Failed', CANCELLED: 'Cancelled' };
const readable = (value) => { if (value === null || value === undefined || value === '') return 'Unknown'; const t = String(value); if (!/^[A-Z][A-Z0-9_]*$/.test(t)) return t; const w = t.replace(/_/g, ' ').toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };
const sentence = (value) => { const t = readable(value); return t.charAt(0).toUpperCase() + t.slice(1); };
const counted = (v, one, many) => `${v} ${v === 1 ? one : many}`;
const pct = (v) => (Number.isInteger(v) ? `${v}%` : 'Unknown');

let token = null;
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
const listAll = () => get('research/run/get_all/?limit=100');
function track(page) {
  const log = { lists: [], runs: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; if (r.method() !== 'GET') log.writes.push(`${r.method()} ${u.pathname}`); else if (u.pathname.endsWith('/research/run/get_all/')) log.lists.push(Object.fromEntries(u.searchParams)); else if (u.pathname.endsWith('/research/run/get/')) log.runs.push({ params: Object.fromEntries(u.searchParams), auth: r.headers().authorization }); });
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
const settled = async (page) => { await page.waitForTimeout(250); await page.waitForFunction(() => { const total = document.getElementById('researchRunTotal'); const busy = document.querySelector('#researchRuns [aria-busy="true"]'); const button = document.getElementById('researchRunRefresh'); const detail = document.querySelector('#researchRunDetail[aria-busy="true"]'); return total && total.textContent !== '…' && !busy && !detail && button && !button.disabled; }, null, { timeout: 15000 }); await page.waitForTimeout(250); };
const open = async (page) => { await go(page, '/dashboard'); await go(page, '/research'); await settled(page); };
const n = (page, selector) => page.locator(selector).count();
const text = (page, selector) => page.locator(selector).innerText();
const button = (page, id) => page.locator(`#researchRunTable tr[data-run="${id}"] .run-open`);
const detail = async (page, id) => { await button(page, id).click(); await settled(page); };
const fact = async (page, name) => ((await page.locator(`#researchRunDetail [data-run-fact="${name}"] dd`).count()) ? (await page.locator(`#researchRunDetail [data-run-fact="${name}"] dd`).innerText()).trim() : null);
const steps = (page) => page.$$eval('#researchRunDetail .research-step', (l) => l.map((li) => [Number(li.dataset.step), li.querySelector('b').textContent, li.querySelector('.pill').textContent, li.querySelector('small').textContent]));
const when = (page, iso) => (iso ? page.evaluate((value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), iso) : 'Unknown');

// Everything the panel shows for one run, compared with the server's own answer. Returns the names that differ.
async function differences(page, truth) {
  const want = {
    requested: await when(page, truth.createdAt), started: await when(page, truth.startedAt), finished: await when(page, truth.finishedAt),
    identity: `${pct(truth.identityConfidenceAtStart)} → ${pct(truth.identityConfidenceAtEnd)}`, override: truth.identityOverrideReason || null,
    searches: `${truth.queriesUsed} of ${truth.maxSourceQueries}`, paid: `${truth.groundedQueriesUsed} of ${truth.maxGroundedQueries}`, billed: String(truth.cost.searches), cost: truth.cost.estimatedUsd,
  };
  const bad = [];
  for (const [name, value] of Object.entries(want)) { const got = await fact(page, name); if (got !== (value === null ? null : value.trim())) bad.push(`${name}:${got}≠${value}`); }
  const wantSteps = [...truth.steps].sort((a, b) => a.position - b.position).map((s) => [s.stepId, readable(s.agentType), readable(s.status), [counted(s.attempts, 'attempt', 'attempts'), counted(s.queriesUsed, 'search', 'searches'), s.addedEvidence ? 'added evidence' : 'no evidence added', s.failureCode && `Problem: ${readable(s.failureCode)}`].filter(Boolean).join(' · ')]);
  if (!same(await steps(page), wantSteps)) bad.push('steps');
  const title = (await text(page, '#researchRunDetailTitle')).trim();
  if (title !== `Run #${truth.runId} · ${truth.companyName}`) bad.push(`title:${title}`);
  if ((await page.getAttribute('#researchRunDetailTitle a', 'href')) !== `/company?id=${truth.companyId}`) bad.push('link');
  if ((await text(page, '#researchRunDetail #researchStatus')).trim().toLowerCase() !== STATUS[truth.status].toLowerCase()) bad.push('status');
  if (truth.stopReason && (await text(page, '#researchRunDetail #researchStopReason')) !== sentence(truth.stopReason)) bad.push('reason');
  return bad;
}

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const before = await listAll();
  console.log(`INFO  ${before.totalCount} runs on the server`);
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.route(BLOCKED, (r) => r.abort()); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= real runs =================
  await open(page);
  const rows = (await get('research/run/get_all/?page_num=1&limit=10&sort_by=createdAt&sort_order=desc')).data;
  check('1  REAL: every row has a closed "Details" button; no panel and no run request until one is pressed', (await n(page, '#researchRunTable .run-open[aria-expanded="false"]')) === rows.length && (await n(page, '#researchRunDetail')) === 0 && log.runs.length === 0, `${rows.length} rows`);
  const columns = await page.$eval('#researchRunTable', (t) => ({ table: t.scrollWidth, room: t.parentElement.clientWidth }));
  check('1  REAL: at 1280px every column still fits without sideways scrolling', columns.table <= columns.room, JSON.stringify(columns));
  const top = rows[0];
  log.lists.length = 0; await detail(page, top.runId);
  check('2  REAL: "Details" asks the server for that one run (run_id only, bearer token) and does not re-read the list', log.runs.length === 1 && same(log.runs[0].params, { run_id: String(top.runId) }) && /^Bearer /.test(log.runs[0].auth || '') && log.lists.length === 0, JSON.stringify(log.runs.map((r) => r.params)));
  check('2  REAL: the button reads "Hide", is marked open, its row is highlighted, and the heading has keyboard focus', (await button(page, top.runId).innerText()) === 'Hide' && (await button(page, top.runId).getAttribute('aria-expanded')) === 'true' && (await n(page, `tr[data-run="${top.runId}"].table-active`)) === 1 && (await page.evaluate(() => document.activeElement?.id)) === 'researchRunDetailTitle');
  await page.screenshot({ path: `${SCRATCH}/research-details.png`, fullPage: true });
  await detail(page, top.runId);
  check('3  REAL: "Hide" closes it, with no further request', (await n(page, '#researchRunDetail')) === 0 && log.runs.length === 1 && (await button(page, top.runId).innerText()) === 'Details');
  const wrong = []; let split = 0; let skipped = 0;
  for (const row of rows) {
    await detail(page, row.runId);
    const truth = await get(`research/run/get/?run_id=${row.runId}`);
    const bad = await differences(page, truth);
    if (bad.length) wrong.push(`${row.runId}: ${bad.join(', ')}`);
    if (truth.cost.searches !== truth.groundedQueriesUsed) split += 1;
    skipped += truth.steps.filter((s) => s.status === 'SKIPPED').length;
    if ((await n(page, '#researchRunDetail')) !== 1 || (await n(page, '#researchRunTable .run-open[aria-expanded="true"]')) !== 1) wrong.push(`${row.runId}: more than one open`);
  }
  check('4  REAL: for every listed run, company, status, reason, times, identity, search counts, cost and every step match the server; only one is open at a time', wrong.length === 0, wrong.join(' | ') || `${rows.length} runs, ${skipped} skipped steps, ${split} with two different search counts`);
  await open(page); await detail(page, top.runId); await page.click('#researchRunClose'); await page.waitForTimeout(200);
  check('5  REAL: "Close" closes it and puts the keyboard back on that row\'s button', (await n(page, '#researchRunDetail')) === 0 && (await page.evaluate(() => document.activeElement?.closest('tr')?.dataset.run)) === String(top.runId));
  await page.keyboard.press('Enter'); await settled(page);
  const byKey = await n(page, '#researchRunDetail'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check('5  REAL: it opens from the keyboard and Escape closes it', byKey === 1 && (await n(page, '#researchRunDetail')) === 0);
  await page.setViewportSize({ width: 1280, height: 500 }); await page.waitForTimeout(300);
  const last = rows.at(-1); await detail(page, last.runId); await page.waitForTimeout(300);
  const seen = await page.$eval('#researchRunDetailTitle', (h) => { const box = h.getBoundingClientRect(); const bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0; return { top: Math.round(box.top), bar: Math.round(bar), height: window.innerHeight }; });
  check('6  REAL: opening the bottom row of a short window brings the panel into view, with space above its title', seen.top >= Math.max(seen.bar, 0) + 20 && seen.top < seen.height - 40, JSON.stringify(seen));
  await page.setViewportSize({ width: 1280, height: 900 });
  log.lists.length = 0; log.runs.length = 0; await page.click('#researchRunRefresh'); await settled(page);
  check('7  REAL: "Refresh" keeps the panel open and reads the list and that run once each', (await page.getAttribute('#researchRunDetail', 'data-run-id')) === String(last.runId) && log.lists.length === 1 && log.runs.length === 1 && log.runs[0].params.run_id === String(last.runId), `${log.lists.length}/${log.runs.length}`);
  const closes = [];
  for (const [name, act] of [['status', () => page.selectOption('#researchRunStatus', 'STOPPED_THRESHOLDS_MET')], ['sort', () => page.click('#researchRunTable th button:has-text("Searches used")')], ['rows', () => page.selectOption('#researchRunLimit', '25')]]) {
    await open(page); const first = (await page.$eval('#researchRunTable tbody tr', (tr) => tr.dataset.run)); await detail(page, first); await act(); await settled(page);
    closes.push([name, (await n(page, '#researchRunDetail')) === 0 && (await n(page, '#researchRunTable .run-open[aria-expanded="true"]')) === 0]);
  }
  check('8  REAL: changing the status filter, the sort or the rows per page closes the panel', closes.every((c) => c[1]), closes.map((c) => `${c[0]}:${c[1] ? 'ok' : 'NO'}`).join(' '));
  await open(page); await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1400); await detail(page, top.runId); await page.waitForTimeout(400);
  const fit = await page.evaluate(() => { const panel = document.getElementById('researchRunDetail'); const out = [...panel.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length; return { page: document.documentElement.scrollWidth, width: window.innerWidth, panel: panel.scrollWidth, room: panel.clientWidth, out }; });
  await page.screenshot({ path: `${SCRATCH}/research-details-mobile.png`, fullPage: true });
  check('9  REAL: at 375px the whole panel fits: nothing is cut off and the page does not scroll sideways', fit.page <= fit.width && fit.panel <= fit.room && fit.out === 0, JSON.stringify(fit));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);
  await open(page); await detail(page, top.runId); await page.click('#researchRunDetailTitle a'); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await page.waitForSelector('#researchRun', { timeout: 15000 });
  const latest = await get(`research/run/get/?run_id=${(await get(`research/run/get_all/?company_id=${top.companyId}&limit=1`)).data[0].runId}`);
  check('10 REAL: the panel\'s company link opens that company, whose research card shows both search counts too', page.url().endsWith(`/company?id=${top.companyId}`) && (await text(page, '#companyResearch [data-run-fact="paid"] dd')).trim() === `${latest.groundedQueriesUsed} of ${latest.maxGroundedQueries}` && (await text(page, '#companyResearch [data-run-fact="billed"] dd')).trim() === String(latest.cost.searches) && (await n(page, '#companyResearch #researchSteps .research-step')) === latest.steps.length);

  // ================= SIM =================
  const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
  const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error }) });
  const base = { runId: 900001, companyId: 14, companyName: 'Sim Co', status: 'STOPPED_THRESHOLDS_MET', stopReason: 'all planned steps finished', lane: 'INTERACTIVE', identityConfidenceAtStart: 40, identityConfidenceAtEnd: 96, queriesUsed: 7, maxSourceQueries: 20, groundedQueriesUsed: 3, maxGroundedQueries: 5, createdAt: '2026-10-01T10:00:00Z', startedAt: '2026-10-01T10:00:01Z', finishedAt: '2026-10-01T10:01:00Z' };
  const step = { stepId: 1, agentType: 'IDENTITY', position: 1, status: 'DONE', attempts: 1, queriesUsed: 1, addedEvidence: true, failureCode: '' };
  const cost = { estimatedUsd: '$0.047500', searches: 4, unpricedCalls: 0 };
  const list = [900001, 900002, 900003].map((runId) => ({ ...base, runId }));
  const listRoute = (r) => r.fulfill(ok({ presentPage: 1, totalPage: 1, totalCount: list.length, data: list }));
  await page.route(LIST, listRoute);
  const answers = {
    900001: { ...base, status: 'RUNNING', stopReason: null, finishedAt: null, steps: [{ ...step, stepId: 2, position: 2, status: 'PENDING', agentType: 'COMPANY', attempts: 0, queriesUsed: 0, addedEvidence: false }, step], cost: { ...cost, unpricedCalls: 2 } },
    900002: { ...base, runId: 900002, companyName: '<img src=x onerror=window.hacked=1>', stopReason: '<script>window.hacked=2</script>', identityOverrideReason: 'Because <b>I</b> said ' + 'verylongword'.repeat(25), steps: [{ ...step, agentType: '<i>odd</i>', failureCode: 'SOURCE_TIMEOUT' }], cost },
    900003: { runId: 900003, companyId: null, status: 'EXPLODED', steps: [] },
  };
  const oneRoute = (r) => r.fulfill(ok(answers[new URL(r.request().url()).searchParams.get('run_id')]));
  await page.route(ONE, oneRoute); await open(page); await detail(page, 900001); log.runs.length = 0; await page.waitForTimeout(7000);
  check('11 SIM: a running run says "Not yet" and to use Refresh, and is not checked again by itself', (await fact(page, 'finished')) === 'Not yet' && /use Refresh/.test(await text(page, '#researchRunStill')) && log.runs.length === 0);
  check('11 SIM: steps appear in position order, and calls without a price are mentioned', same((await steps(page)).map((s) => [s[1], s[2]]), [['Identity', 'Done'], ['Company', 'Pending']]) && /2 paid calls have no known price/.test(await text(page, '#researchRunDetail #researchCostNote')));
  await detail(page, 900002);
  const hostile = await text(page, '#researchRunDetail');
  check('12 SIM: hostile text stays text; a failure code is made readable', (await n(page, '#researchRunDetail img, #researchRunDetail script, #researchRunDetail i, #researchRunDetail dd b')) === 0 && !(await page.evaluate(() => window.hacked)) && /<img src=x/.test(hostile) && /<script>/i.test(hostile) && /<i>odd<\/i>/.test(hostile) && /Problem: Source timeout/.test(hostile));
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1200);
  const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth }));
  check('13 SIM: a very long word in a reason does not widen the page at 375px', wide.page <= wide.width, JSON.stringify(wide));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);
  await detail(page, 900003);
  const odd = await text(page, '#researchRunDetail');
  const unknown = []; for (const name of ['requested', 'started', 'finished', 'searches', 'paid', 'billed', 'cost']) unknown.push([name, await fact(page, name)]);
  check('14 SIM: missing values and an unknown status read "Unknown" (never 0); no raw code; no steps is said; no cost note or company link', unknown.every((u) => u[1] === 'Unknown') && (await fact(page, 'identity')) === 'Unknown → Unknown' && (await text(page, '#researchRunDetail #researchStatus')).toLowerCase() === 'unknown' && !/EXPLODED|NaN|null|undefined/.test(odd) && (await text(page, '#researchRunDetail #researchNoSteps')) === 'No steps yet.' && (await n(page, '#researchRunDetail #researchCostNote, #researchRunDetailTitle a')) === 0, JSON.stringify(unknown));
  await page.unroute(ONE, oneRoute);
  const slow = async (r) => { const id = new URL(r.request().url()).searchParams.get('run_id'); if (id === '900001') await sleep(2500); return r.fulfill(ok({ ...base, runId: Number(id), companyName: `Answer ${id}`, steps: [], cost })).catch(() => {}); };
  await page.route(ONE, slow); await open(page); await button(page, 900001).click(); await page.waitForTimeout(500);
  const waiting = await text(page, '#researchRunDetail');
  await button(page, 900002).click(); await page.waitForTimeout(3200);
  check('15 SIM: it says it is loading, and a slow answer for an earlier run never replaces the run opened after it', /Loading the run/.test(waiting) && /Answer 900002/.test(await text(page, '#researchRunDetail')) && !/Answer 900001/.test(await text(page, '#researchRunDetail')));
  await open(page); await button(page, 900001).click(); await page.waitForTimeout(300); await page.click('#researchRunClose'); await page.waitForTimeout(2800);
  check('15 SIM: closing while it loads leaves nothing behind', (await n(page, '#researchRunDetail')) === 0 && (await n(page, '.alert-danger')) === 0);
  await page.unroute(ONE, slow);
  const missing = (r) => r.fulfill(fail(404, 'Research run not found', ['Research run not found']));
  await page.route(ONE, missing); await open(page); await detail(page, 900001);
  check('16 SIM: a run that is gone gets a plain note and no red error', /was not found/.test(await text(page, '#researchRunGone')) && (await n(page, '#researchRunDetail .alert-danger, #researchRunDetailRetry')) === 0 && (await n(page, '#researchRunTable tbody tr')) === 3);
  await page.unroute(ONE, missing);
  const boom = (r) => r.fulfill(fail(500, 'Server Error', ['no such table: research_steps']));
  await page.route(ONE, boom); await open(page); await detail(page, 900001);
  check('17 SIM: a server failure shows a generic message and "Try again", no raw text; the list stays', !/no such table/.test(await page.content()) && (await n(page, '#researchRunDetailRetry')) === 1 && (await n(page, '#researchRunDetail [data-run-fact]')) === 0 && (await n(page, '#researchRunTable tbody tr')) === 3);
  await page.unroute(ONE, boom);
  const fine = (r) => r.fulfill(ok({ ...base, steps: [step], cost }));
  await page.route(ONE, fine); await page.click('#researchRunDetailRetry'); await settled(page);
  check('17 SIM: "Try again" then shows the run', (await fact(page, 'cost')) === '$0.047500' && (await n(page, '#researchRunDetailRetry')) === 0);
  await page.unroute(ONE, fine);
  const dead = (r) => r.abort(); await page.route(ONE, dead); await open(page); await detail(page, 900001);
  check('18 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await text(page, '#researchRunDetail')));
  await page.unroute(ONE, dead); await page.unroute(LIST, listRoute);
  check('19 REAL: nothing was sent that changes data; no run was asked to start or stop', log.writes.length === 0, log.writes.join(', '));
  check('19 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); await ctx.route(BLOCKED, (r) => r.abort()); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page); await detail(page, top.runId);
  const sales = await differences(page, await get(`research/run/get/?run_id=${top.runId}`));
  check('20 REAL: SALES can open the same details, and sends no change', sales.length === 0 && log.writes.length === 0, sales.join(', '));
  consoleAll.push(...log.console); await ctx.close();
  const after = await listAll();
  check('21 REAL: no run was started: the runs that existed before are identical', same(after.data.filter((r) => before.data.some((b) => b.runId === r.runId)), before.data), `${before.totalCount} before, ${after.totalCount} after`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('22 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await Promise.race([browser.close(), sleep(15000)]); // the installed Chrome has hung on close once
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
