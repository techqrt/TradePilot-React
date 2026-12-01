// UI smoke test for the Follow-ups badge in the sidebar (GET notes-actions/action/count/?assigned_to=me). READ-ONLY.
//  REAL = against the actual backend, with the SMOKE actions #1 to #9 from actions-seed.sh (numbers are compared with direct API calls
//         for each role, so any data works; the "expected" values only matter for the printed note).
//  SIM  = a labelled stand-in for count only (errors, zero, large numbers, malformed data, changing numbers). Proves UI logic, NOT the server.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const COUNT = '**/api/v1/notes-actions/action/count/**';

const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
function track(page) {
  const log = { counts: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/action/count/')) log.counts.push({ method: r.method(), params: Object.fromEntries(u.searchParams), auth: r.headers().authorization }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const badge = (page) => page.evaluate(() => { const b = document.getElementById('followupsBadge'); return b ? { text: b.textContent, title: b.title, red: b.classList.contains('badge-count-overdue') } : null; });
const waitBadge = async (page, present = true) => { await page.waitForFunction((p) => !!document.getElementById('followupsBadge') === p, present, { timeout: 8000 }); };
const link = (page) => page.$eval('.sidebar a[href="followups.html"]', (a) => a.innerText.replace(/\s+/g, ' ').trim());
const sim = (data) => (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Actions counted', data }) });
const zero = { DRAFT: 0, OPEN: 0, IN_PROGRESS: 0, DONE: 0, CANCELLED: 0 };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const roles = [['ADMIN', E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD], ['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]];
  let first = true;

  // ================= REAL: one context per role =================
  for (const [who, email, password] of roles) {
    if (!first) await sleep(14000); else await sleep(10000);
    first = false;
    const api = await loginApi(email, password);
    const truth = (await (await fetch(`${API}/notes-actions/action/count/?assigned_to=me`, { headers: { Authorization: `Bearer ${api.accessToken}` } })).json()).data;
    const open = truth.byStatus.OPEN + truth.byStatus.IN_PROGRESS;
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const log = track(page);
    await uiLogin(page, email, password);
    if (open > 0) await waitBadge(page); else await sleep(1500);
    const b = await badge(page);
    // Sign-in lands on the dashboard, which makes two count requests of its own (everyone, and "me"); the badge makes one ("me").
    await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 10000 });
    const asked = log.counts.map((c) => c.params.assigned_to || 'everyone').sort();
    check(`1  REAL: ${who}: after sign-in the badge adds ONE "me" count to the dashboard's two (all GET with a bearer token)`, JSON.stringify(asked) === JSON.stringify(['everyone', 'me', 'me']) && log.counts.every((c) => c.method === 'GET' && c.auth?.startsWith('Bearer ')), JSON.stringify(log.counts.map((c) => c.params)));
    if (open > 0) {
      const label = `${open} open or in progress assigned to you`.replace('progress assigned', 'progress and assigned');
      check(`1  REAL: ${who}: the badge shows ${open} (OPEN ${truth.byStatus.OPEN} + IN_PROGRESS ${truth.byStatus.IN_PROGRESS}, what the API says), is ${truth.overdue > 0 ? 'RED' : 'not red'}, and the tooltip says so${truth.overdue > 0 ? ` with "${truth.overdue} overdue"` : ''}`,
        b && b.text === String(open) && b.red === (truth.overdue > 0) && b.title.startsWith(label) && (truth.overdue > 0 ? b.title.includes(`${truth.overdue} overdue`) : !/overdue/.test(b.title)), JSON.stringify(b));
    } else check(`1  REAL: ${who}: no open work, so NO badge at all (not "0")`, b === null);
    const sidebar = await link(page);
    check(`1  REAL: ${who}: the old hard-coded "12" is gone from the Follow-ups link`, !/\b12\b/.test(sidebar), sidebar);

    if (who === 'ADMIN') {
      const before = log.counts.length;
      await page.click('.sidebar a[href="companies.html"]'); await page.waitForURL('**/companies'); await sleep(900);
      check('2  REAL: going to another page asks again (the number refreshes on every page change)', log.counts.length === before + 1, `requests ${before} -> ${log.counts.length}`);
      const prospects = await page.$eval('.sidebar a[href="prospects.html"]', (a) => a.innerText.replace(/\s+/g, ' ').trim());
      check('2  REAL: the Prospects badge "128" is untouched (no endpoint for it; a known sample)', /128/.test(prospects), prospects);
    }
    if (who === 'SALES') {
      await page.screenshot({ path: `${E.TP_SCRATCH || '/tmp'}/followups-badge-sales.png`, clip: { x: 0, y: 0, width: 280, height: 620 } });
      await page.click('.sidebar a[href="followups.html"]'); await page.waitForSelector('#followupsTable tbody tr');
      await page.selectOption('[aria-label="Assigned to"]', 'me'); await sleep(1200);
      const statuses = await page.$$eval('#followupsTable tbody tr td:nth-child(6)', (tds) => tds.map((t) => t.innerText.trim()));
      const openRows = statuses.filter((s) => s === 'Open' || s === 'In progress').length;
      check('3  REAL: the badge equals the number of Open + In progress rows in the Follow-ups list filtered to "Assigned to me"', openRows === open && (await badge(page)).text === String(open), `rows ${openRows}, badge ${(await badge(page))?.text}`);
    }
    consoleAll.push(...log.console); await ctx.close();
  }

  // ================= SIM (own context, ADMIN) =================
  await sleep(14000);
  const ctx = await browser.newContext(); const page = await ctx.newPage(); const log = track(page);
  await page.route(COUNT, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: actions"]}' }));
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await sleep(1500);
  check('4  SIM: a 500 from count shows NO badge, no error text anywhere in the sidebar, and the app keeps working', (await badge(page)) === null && !/no such table|Something went wrong/.test(await page.locator('.sidebar').innerText()) && (await page.locator('.top-actions').count()) === 1);
  await page.click('.sidebar a[href="companies.html"]'); await page.waitForURL('**/companies');
  check('4  SIM: navigating still works while count keeps failing', (await page.locator('#companiesRoot').count()) === 1);
  await page.unroute(COUNT);
  await page.route(COUNT, (route) => route.abort());
  await page.click('.sidebar a[href="dashboard.html"]'); await page.waitForURL('**/dashboard'); await sleep(900);
  check('4  SIM: an unreachable server shows NO badge', (await badge(page)) === null);
  await page.unroute(COUNT);

  await page.route(COUNT, sim({ total: 3, overdue: 0, byStatus: { ...zero, DONE: 2, CANCELLED: 1 } }));
  await page.click('.sidebar a[href="companies.html"]'); await page.waitForURL('**/companies'); await sleep(900);
  check('5  SIM: no open or in-progress work (only done/cancelled) shows NO badge', (await badge(page)) === null);
  await page.unroute(COUNT);

  await page.route(COUNT, sim({ total: 150, overdue: 4, byStatus: { ...zero, OPEN: 120, IN_PROGRESS: 30 } }));
  await page.click('.sidebar a[href="dashboard.html"]'); await page.waitForURL('**/dashboard'); await waitBadge(page);
  let b = await badge(page);
  check('5  SIM: 150 open shows "99+", red, with the real number in the tooltip', b.text === '99+' && b.red && /150 open or in progress/.test(b.title) && /4 overdue/.test(b.title), JSON.stringify(b));
  await page.unroute(COUNT);

  await page.route(COUNT, sim({ total: 7, overdue: 0, byStatus: { ...zero, OPEN: 1, IN_PROGRESS: 1, DRAFT: 5 } }));
  await page.click('.sidebar a[href="companies.html"]'); await page.waitForURL('**/companies'); await sleep(900);
  b = await badge(page);
  check('5  SIM: drafts are NOT counted (1 open + 1 in progress = 2), and a badge with nothing overdue is not red', b && b.text === '2' && !b.red && !/overdue/.test(b.title), JSON.stringify(b));
  await page.unroute(COUNT);

  await page.route(COUNT, sim({ total: 1 }));
  await page.click('.sidebar a[href="dashboard.html"]'); await page.waitForURL('**/dashboard'); await sleep(900);
  check('6  SIM: a malformed answer (no byStatus) shows NO badge instead of "NaN" or a crash', (await badge(page)) === null);
  await page.unroute(COUNT);
  await page.route(COUNT, sim({ total: 1, overdue: 'x', byStatus: { ...zero, OPEN: 'many' } }));
  await page.click('.sidebar a[href="companies.html"]'); await page.waitForURL('**/companies'); await sleep(900);
  check('6  SIM: non-numeric counts show NO badge', (await badge(page)) === null);
  await page.unroute(COUNT);

  let n = 0;
  await page.route(COUNT, (route) => { n += 1; return sim({ total: n, overdue: 0, byStatus: { ...zero, OPEN: n } })(route); });
  await page.click('.sidebar a[href="dashboard.html"]'); await page.waitForURL('**/dashboard'); await waitBadge(page);
  const first1 = (await badge(page)).text;
  await page.click('.sidebar a[href="companies.html"]'); await page.waitForURL('**/companies'); await sleep(900);
  const second = (await badge(page)).text;
  check('7  SIM: the number changes when the server\'s answer changes (it re-reads on each page change instead of keeping the first value)', Number(second) > Number(first1), `${first1} -> ${second}`);
  await page.unroute(COUNT);

  await page.route(COUNT, async (route) => { await sleep(1500); return sim({ total: 2, overdue: 0, byStatus: { ...zero, OPEN: 2 } })(route); });
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
  const early = await badge(page);
  await waitBadge(page);
  check('7  SIM: on a first load, while the answer is pending there is NO badge (not the old sample "12", not 0); it appears when the answer arrives', early === null && (await badge(page)).text === '2', JSON.stringify(early));
  await page.route(COUNT, async (route) => { await sleep(1500); return sim({ total: 2, overdue: 0, byStatus: { ...zero, OPEN: 2 } })(route); });
  await page.click('.sidebar a[href="companies.html"]'); await page.waitForURL('**/companies');
  check('7  SIM: on a later refresh the last real number stays (no flicker) until the new answer replaces it', (await badge(page)) !== null && (await badge(page)).text === '2');
  await page.unroute(COUNT);
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('8  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
