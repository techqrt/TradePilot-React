// SUPERSEDED 2026-12-09: the screen this suite checked changed (see docs/binding-log.md, K2.5). It no longer passes and was not rewritten.
// Use step11-ui-smoke.cjs (server figures, no sample panels) instead. Kept only as a record of what was checked before.
// UI smoke test for the Dashboard (/dashboard): the server counts and newest companies, and the sample panels marked as samples.
// READ-ONLY: it signs in as MANAGER and SALES and changes nothing. SIM = a labelled stand-in for the reads: UI logic only, NOT the
// server. ADMIN is not used.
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
const NEWEST = { limit: '5', page_num: '1', sort_by: 'createdAt', sort_order: 'desc' };
const sorted = (params) => Object.fromEntries(Object.entries(params).sort());
const KINDS = { COMPANY: 'Company', BRAND: 'Brand', BOTH: 'Both', UNRESOLVED: 'Unresolved' };

const signIn = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
let token = null;
const get = async (path, bearer = token) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${bearer}` } })).json()).data;
const truth = async (bearer = token) => {
  const [companies, contacts, everyone, mine, waiting] = await Promise.all([
    get('companies/company/get_all/?limit=5&sort_by=createdAt&sort_order=desc', bearer), get('companies/contact/get_all/?limit=1', bearer),
    get('notes-actions/action/count/', bearer), get('notes-actions/action/count/?assigned_to=me', bearer), get('notes-actions/suggestion/get_all/?state=SUGGESTED&limit=1', bearer)]);
  const open = (c) => c.byStatus.OPEN + c.byStatus.IN_PROGRESS;
  return { companies, numbers: { companies: companies.totalCount, contacts: contacts.totalCount, followups: open(everyone), suggestions: waiting.totalCount }, overdue: everyone.overdue, mine: open(mine) };
};
const WHICH = { 'companies/company/get_all/': 'companies', 'companies/contact/get_all/': 'contacts', 'notes-actions/action/count/': 'count', 'notes-actions/suggestion/get_all/': 'suggestions' };
function track(page) {
  const log = { reads: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; if (r.method() !== 'GET') { log.writes.push(`${r.method()} ${u.pathname}`); return; } const name = WHICH[u.pathname.replace('/api/v1/', '')] || u.pathname; const params = Object.fromEntries(u.searchParams); log.reads.push({ name: name === 'count' && params.assigned_to ? 'mine' : name, params, auth: r.headers().authorization }); });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  return log;
}
const tally = (log) => log.reads.reduce((all, r) => ({ ...all, [r.name]: (all[r.name] || 0) + 1 }), {});
const settled = async (page) => { await page.waitForTimeout(300); await page.waitForSelector('#dashboardLive[aria-busy="false"]', { timeout: 15000 }); await page.waitForTimeout(500); };
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
  await settled(page);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(700); };
const open = async (page) => { await go(page, '/settings'); await go(page, '/dashboard'); await settled(page); };
const n = (page, selector) => page.locator(selector).count();
const text = (page, selector) => page.locator(selector).innerText();
const value = async (page, name) => (await text(page, `[data-count="${name}"] .metric-number`)).trim();
const values = async (page) => { const out = {}; for (const name of ['companies', 'contacts', 'followups', 'suggestions']) out[name] = await value(page, name); return out; };
const local = (page, number) => page.evaluate((v) => v.toLocaleString(), number);

async function numbersDiffer(page, want, name) {
  const bad = [];
  for (const [key, number] of Object.entries(want.numbers)) { const got = await value(page, key); if (got !== (await local(page, number))) bad.push(`${key}:${got}≠${number}`); }
  const overdue = await text(page, '[data-count-note="overdue"]'); const mine = await text(page, '[data-count-note="mine"]');
  if (overdue !== `${want.overdue} overdue`) bad.push(`overdue:${overdue}`);
  if (mine !== `${want.mine} assigned to you`) bad.push(`mine:${mine}`);
  const greeting = await text(page, '#dashboardGreeting');
  const part = await page.evaluate(() => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'; });
  if (greeting !== `Good ${part}, ${name} ✦`) bad.push(`greeting:${greeting}`);
  return bad;
}

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  token = await signIn(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const me = await get('auth/me/');
  const before = await truth();
  console.log(`INFO  ${JSON.stringify(before.numbers)} overdue ${before.overdue}, mine ${before.mine}`);
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= real =================
  const first = tally(log);
  check('1  REAL: signing in lands on the dashboard, which asks once for companies, contacts, follow-up counts and waiting suggestions (the second "mine" count is the sidebar badge)', same(sorted(first), sorted({ companies: 1, contacts: 1, count: 1, mine: 2, suggestions: 1 })) && log.reads.every((r) => /^Bearer /.test(r.auth || '')), JSON.stringify(first));
  const sent = Object.fromEntries(log.reads.map((r) => [r.name, sorted(r.params)]));
  check('1  REAL: with these settings and no company id: newest five companies, one contact row, waiting suggestions only', same(sent.companies, sorted(NEWEST)) && same(sent.contacts, sorted({ limit: '1', page_num: '1' })) && same(sent.count, {}) && same(sent.mine, { assigned_to: 'me' }) && same(sent.suggestions, sorted({ state: 'SUGGESTED', limit: '1' })), JSON.stringify(sent));
  const wrong = await numbersDiffer(page, before, me.name);
  check('2  REAL: the greeting names the signed-in user, and the four counts, overdue and "assigned to you" equal the server', wrong.length === 0, wrong.join(', ') || JSON.stringify(await values(page)));
  const rows = await page.$$eval('#dashboardNewestTable tbody tr', (l) => l.map((tr) => ({ id: Number(tr.dataset.company), link: tr.querySelector('a').getAttribute('href'), cells: [...tr.querySelectorAll('td')].map((td) => td.innerText.trim()) })));
  const expected = await page.evaluate(({ list, kinds }) => list.map((c) => { const names = new Intl.DisplayNames(['en'], { type: 'region' }); const code = c.countryCode?.toUpperCase(); const flag = code ? String.fromCodePoint(...[...code].map((x) => 0x1f1e6 + x.charCodeAt(0) - 65)) : ''; return { id: c.companyId, link: `/company?id=${c.companyId}`, cells: [[c.displayName, c.primaryDomain].filter(Boolean).join('\n'), code ? `${flag} ${names.of(code)}` : 'Unknown', kinds[c.entityKind] || 'Unknown', c.ownerName || (c.ownerId ? `User #${c.ownerId}` : 'Unassigned'), new Date(c.createdAt).toLocaleDateString()] }; }), { list: before.companies.data, kinds: KINDS });
  check('3  REAL: "Newest companies" lists the server\'s five latest, newest first, with market, type, owner and date', same(rows, expected), same(rows, expected) ? rows.map((r) => r.id).join(',') : JSON.stringify({ rows, expected }));
  const badge = await page.$eval('section.page', (s) => ({ first: s.firstElementChild.className, notices: [...s.querySelectorAll('.alert-warning')].map((a) => a.innerText), inside: s.querySelectorAll('#dashboardSamples .alert-warning').length }));
  check('4  REAL: no whole-page "Demo data" badge; one notice, at the head of the sample panels, says they are made up', badge.first.includes('page-header') && badge.notices.length === 1 && badge.inside === 1 && /Demo data below/.test(badge.notices[0]) && /made-up samples/.test(badge.notices[0]), JSON.stringify(badge));
  const panels = await page.$$eval('#dashboardSamples .card', (l) => l.map((c) => c.querySelectorAll('.sample-tag').length));
  check('4  REAL: every sample panel (7) carries its own visible "Sample" tag, and the server section carries none', panels.length === 7 && panels.every((c) => c === 1) && (await page.locator('#dashboardSamples .sample-tag:visible').count()) === 7 && (await n(page, '#dashboardLive .sample-tag')) === 0, panels.join(','));
  const live = await text(page, '#dashboardLive'); const samples = await text(page, '#dashboardSamples');
  check('5  REAL: the sample figures and companies appear only under the notice; the old sample name is gone', ['2,846', '1.24M', '$4.82M', 'Westfield Home', 'Nordic Nest AB'].every((s) => samples.includes(s) && !live.includes(s)) && !/Aakash/.test(await text(page, 'section.page')));
  check('5  REAL: the sample accounts are no longer links to a company page, and the sample period box is off', (await n(page, '#dashboardSamples a')) === 0 && (await page.locator('#dashboardSamples select').isDisabled()));
  check('6  REAL: the server section comes before the samples', await page.evaluate(() => Boolean(document.getElementById('dashboardLive').compareDocumentPosition(document.getElementById('dashboardSamples')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await page.screenshot({ path: `${SCRATCH}/dashboard.png`, fullPage: true });
  log.reads.length = 0; await page.click('#dashboardRefresh'); await settled(page);
  check('7  REAL: "Refresh" reads each of the five once more', same(sorted(tally(log)), sorted({ companies: 1, contacts: 1, count: 1, mine: 1, suggestions: 1 })), JSON.stringify(tally(log)));
  const went = [];
  for (const [name, path] of [['companies', '/companies'], ['contacts', '/contacts'], ['followups', '/followups']]) { await open(page); await page.click(`[data-count="${name}"] a`); await page.waitForTimeout(700); went.push([name, new URL(page.url()).pathname === path]); }
  check('8  REAL: each count\'s "Open the list" goes to that list', went.every((w) => w[1]), went.map((w) => `${w[0]}:${w[1] ? 'ok' : 'NO'}`).join(' '));
  await open(page); const top = before.companies.data[0]; await page.click(`#dashboardNewestTable tr[data-company="${top.companyId}"] a`); await page.waitForSelector('#companyHeader h1', { timeout: 10000 });
  check('8  REAL: a newest company opens its page', page.url().endsWith(`/company?id=${top.companyId}`) && (await text(page, '#companyHeader h1')) === top.displayName);
  await page.click('.sidebar a[href="dashboard.html"]'); await settled(page);
  check('9  REAL: the sidebar "Overview" link opens the dashboard again', new URL(page.url()).pathname === '/dashboard' && (await value(page, 'companies')) === (await local(page, before.numbers.companies)));
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1400);
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, right: Math.max(...[...document.querySelectorAll('#dashboardLive .card')].map((c) => Math.round(c.getBoundingClientRect().right))) }));
  await page.screenshot({ path: `${SCRATCH}/dashboard-mobile.png`, fullPage: true });
  check('10 REAL: at 375px the cards fit and the page does not scroll sideways', fit.page <= fit.width && fit.right <= fit.width, JSON.stringify(fit));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);

  // ================= SIM =================
  const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
  const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error }) });
  const COMPANIES = '**/api/v1/companies/company/get_all/**'; const CONTACTS = '**/api/v1/companies/contact/get_all/**'; const COUNT = '**/api/v1/notes-actions/action/count/**'; const WAITING = '**/api/v1/notes-actions/suggestion/get_all/**';
  const page1 = (data, totalCount = data.length) => ({ presentPage: 1, totalPage: 1, totalCount, data });
  const counts = (open, prog, overdue) => ({ total: 9, byStatus: { DRAFT: 0, OPEN: open, IN_PROGRESS: prog, DONE: 0, CANCELLED: 0 }, overdue });
  let answers = {};
  const route = async (pattern, name) => { const handler = (r) => r.fulfill(typeof answers[name] === 'function' ? answers[name](r) : ok(answers[name])); await page.route(pattern, handler); return () => page.unroute(pattern, handler); };
  const offs = [await route(COMPANIES, 'companies'), await route(CONTACTS, 'contacts'), await route(COUNT, 'count'), await route(WAITING, 'waiting')];
  answers = { companies: page1([], 0), contacts: page1([], 0), count: counts(0, 0, 0), waiting: page1([], 0) };
  await open(page);
  check('11 SIM: real zeros read "0", and an empty company list says so, with a link to add one', same(await values(page), { companies: '0', contacts: '0', followups: '0', suggestions: '0' }) && (await text(page, '[data-count-note="overdue"]')) === '0 overdue' && /No companies yet/.test(await text(page, '#dashboardNewestEmpty')) && (await page.getAttribute('#dashboardNewestEmpty a', 'href')) === '/company-new' && (await n(page, '#dashboardNewestTable')) === 0);
  answers = { companies: { data: [] }, contacts: { totalCount: '28' }, count: { total: 1, byStatus: { OPEN: 3 } }, waiting: { totalCount: -1 } };
  await open(page);
  check('12 SIM: missing or wrong-shaped numbers read "Unknown", never 0', same(await values(page), { companies: 'Unknown', contacts: 'Unknown', followups: 'Unknown', suggestions: 'Unknown' }) && (await text(page, '[data-count-note="overdue"]')) === 'Unknown overdue' && (await text(page, '[data-count-note="mine"]')) === 'Unknown assigned to you', JSON.stringify(await values(page)));
  const odd = [{ companyId: 900001, displayName: '<img src=x onerror=window.hacked=1>', primaryDomain: '<script>window.hacked=2</script>', countryCode: null, entityKind: 'WEIRD', ownerId: null, ownerName: null, createdAt: null }, { companyId: 900002, displayName: 'verylongword'.repeat(20), primaryDomain: 'longdomain'.repeat(20), countryCode: 'IN', entityKind: 'BRAND', ownerId: 7, ownerName: null, createdAt: '2026-10-01T10:00:00Z' }];
  answers = { companies: page1(odd, 1234567), contacts: page1([], 2500), count: counts(1200, 34, 5), waiting: page1([], 1) };
  await open(page);
  const hostile = await text(page, '#dashboardNewestTable');
  check('13 SIM: hostile text stays text; unknown market, type and date read "Unknown", no owner "Unassigned"', (await n(page, '#dashboardLive img, #dashboardLive script')) === 0 && !(await page.evaluate(() => window.hacked)) && /<img src=x/.test(hostile) && (await page.$$eval('tr[data-company="900001"] td', (l) => l.slice(1).map((td) => td.innerText))).join('|') === 'Unknown|Unknown|Unassigned|Unknown' && /User #7/.test(hostile) && !/WEIRD|null|undefined|Invalid Date/.test(hostile));
  check('13 SIM: large numbers are grouped', same(await values(page), { companies: await local(page, 1234567), contacts: await local(page, 2500), followups: await local(page, 1234), suggestions: '1' }), JSON.stringify(await values(page)));
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1200);
  const wide = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth }));
  check('14 SIM: very long names do not widen the page at 375px', wide.page <= wide.width, JSON.stringify(wide));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);
  answers = { companies: page1(odd.slice(1), 7), contacts: () => fail(500, 'Server Error', ['no such table: contacts']), count: counts(2, 1, 1), waiting: page1([], 3) };
  await open(page);
  check('15 SIM: one failed read: only that count reads "Unknown", with a generic message and "Try again", no raw text', same(await values(page), { companies: '7', contacts: 'Unknown', followups: '3', suggestions: '3' }) && (await n(page, '#dashboardRetry')) === 1 && !/no such table/.test(await page.content()) && (await n(page, '[data-count="contacts"] a')) === 0 && (await n(page, '#dashboardNewestTable tbody tr')) === 1, JSON.stringify(await values(page)));
  answers.contacts = page1([], 4); await page.click('#dashboardRetry'); await settled(page);
  check('15 SIM: "Try again" clears the message and fills the number', (await value(page, 'contacts')) === '4' && (await n(page, '#dashboardError')) === 0);
  answers.companies = () => fail(500, 'Server Error', ['boom']);
  await page.click('#dashboardRefresh'); await settled(page);
  check('16 SIM: a failed company read: its count "Unknown", the list says it could not load, old rows are not left on screen', (await value(page, 'companies')) === 'Unknown' && (await n(page, '#dashboardNewestFailed')) === 1 && (await n(page, '#dashboardNewestTable')) === 0 && (await value(page, 'contacts')) === '4');
  answers = { companies: page1([], 1), contacts: page1([], 1), count: (r) => (new URL(r.request().url()).searchParams.get('assigned_to') ? fail(500, 'Server Error', ['x']) : ok(counts(1, 0, 0))), waiting: page1([], 1) };
  await open(page);
  check('17 SIM: if "assigned to you" cannot be read the follow-up card reads "Unknown", with no half figure', (await value(page, 'followups')) === 'Unknown' && (await n(page, '[data-count="followups"] .metric-note')) === 0);
  for (const off of offs) await off();
  const dead = (r) => r.abort(); for (const p of [COMPANIES, CONTACTS, COUNT, WAITING]) await page.route(p, dead);
  await open(page);
  check('18 SIM: server unreachable: every count "Unknown", one friendly message, the sample panels unchanged', same(Object.values(await values(page)), ['Unknown', 'Unknown', 'Unknown', 'Unknown']) && /Cannot reach the server/.test(await text(page, '#dashboardError')) && (await n(page, '#dashboardError')) === 1 && (await n(page, '#dashboardSamples .sample-tag')) === 7);
  for (const p of [COMPANIES, CONTACTS, COUNT, WAITING]) await page.unroute(p, dead);
  const slow = async (r) => { await sleep(2500); return r.fulfill(ok(page1([], 9))).catch(() => {}); };
  await page.route(CONTACTS, slow); await go(page, '/settings'); await go(page, '/dashboard'); await page.waitForTimeout(700);
  const waiting = { contacts: await value(page, 'contacts'), companies: await value(page, 'companies'), off: await page.locator('#dashboardRefresh').isDisabled() };
  check('19 SIM: a slow read shows "…" while the others are already filled, and "Refresh" waits', waiting.contacts === '…' && waiting.companies === (await local(page, before.numbers.companies)) && waiting.off, JSON.stringify(waiting));
  await go(page, '/settings'); await page.waitForTimeout(2500);
  check('19 SIM: leaving while it loads causes no error', log.errors.length === 0, log.errors.join(' | '));
  await page.unroute(CONTACTS, slow); await open(page);
  check('20 REAL: afterwards the real numbers return', (await numbersDiffer(page, await truth(), me.name)).length === 0);
  check('20 REAL: nothing was sent that changes data', log.writes.length === 0, log.writes.join(', '));
  check('20 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  const salesToken = await signIn(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const salesMe = await get('auth/me/', salesToken);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const salesWrong = await numbersDiffer(page, await truth(salesToken), salesMe.name);
  check('21 REAL SALES: their own name and "assigned to you", the same totals as the server gives them, and no change sent', salesWrong.length === 0 && log.writes.length === 0, salesWrong.join(', ') || (await text(page, '[data-count-note="mine"]')));
  consoleAll.push(...log.console); await ctx.close();
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('22 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await Promise.race([browser.close(), sleep(15000)]); // the installed Chrome has hung on close once
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
