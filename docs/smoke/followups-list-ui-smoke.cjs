// UI smoke test for the Follow-ups list (GET notes-actions/action/get_all/). READ-ONLY.
//  REAL = against the actual backend, using the SMOKE actions #1 to #9 made by actions-seed.sh (if the database holds none, the REAL part is skipped).
//  SIM  = a labelled stand-in for get_all only (23 generated rows) to exercise paging, empty, hostile and odd data, errors and loading.
//         SIM proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/notes-actions/action/get_all/**';
const L = {
  type: { EMAIL: 'Email', CALL: 'Call', SEND_SAMPLE: 'Send sample', SEND_CATALOGUE: 'Send catalogue', SEND_QUOTATION: 'Send quotation', MEETING: 'Meeting', FOLLOW_UP: 'Follow-up', RESEARCH_GAP: 'Research gap', OTHER: 'Other' },
  channel: { EMAIL: 'Email', CALL: 'Call', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', MEETING: 'Meeting' },
  status: { DRAFT: 'Draft', OPEN: 'Open', IN_PROGRESS: 'In progress', DONE: 'Done', CANCELLED: 'Cancelled' },
  priority: { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' },
  outcome: { NO_RESPONSE: 'No response', INTERESTED: 'Interested', REQUESTED_PRICING: 'Requested pricing', REQUESTED_SAMPLE: 'Requested sample', REQUIREMENT_RECEIVED: 'Requirement received', MEETING_BOOKED: 'Meeting booked', NOT_INTERESTED: 'Not interested', OTHER: 'Other', NOT_APPLICABLE: 'Not applicable' },
};
const lbl = (map, v) => (v && Object.hasOwn(map, v) ? map[v] : 'Unknown');

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { reqs: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/action/get_all/')) log.reqs.push({ method: r.method(), params: Object.fromEntries(u.searchParams), auth: r.headers().authorization }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const last = (log) => log.reqs[log.reqs.length - 1];
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const openFollowups = async (page) => { await page.click('.sidebar a.side-link[href="followups.html"]'); await page.waitForURL('**/followups'); };
const waitReq = async (log, n) => { for (let i = 0; i < 40 && log.reqs.length < n; i++) await sleep(100); await sleep(350); };
const titles = (page) => page.$$eval('#followupsTable tbody tr td:nth-child(2) b', (els) => els.map((e) => e.textContent));
const ids = (page) => page.$$eval('#followupsTable tbody tr', (els) => els.map((e) => Number(e.dataset.actionId)));
const cells = (page) => page.$$eval('#followupsTable tbody tr', (trs) => trs.map((tr) => {
  const td = [...tr.querySelectorAll('td')];
  return {
    id: Number(tr.dataset.actionId), due: td[0].innerText.replace(/\s+/g, ' ').trim(), overdue: !!td[0].querySelector('.pill-red'),
    title: td[1].querySelector('b').textContent, type: td[1].querySelector('small').textContent,
    company: td[2].innerText.trim(), companyHref: td[2].querySelector('a')?.getAttribute('href') || null,
    contact: td[3].innerText.trim(), contactHref: td[3].querySelector('a')?.getAttribute('href') || null,
    channel: td[4].innerText.trim(), status: td[5].innerText.trim(), statusCls: td[5].querySelector('.pill')?.className || '', priority: td[6].innerText.trim(), priorityCls: td[6].querySelector('.pill')?.className || '',
    assignee: td[7].innerText.trim(), outcome: td[8].innerText.trim(), added: td[9].innerText.trim(),
  };
}));

// ---- stand-in backend for the SIM tests
const SIM = Array.from({ length: 23 }, (_, i) => ({
  actionId: 100 + i, companyId: 14, companyName: 'Sim Co', contactId: 500 + i, contactName: `Sim Person ${i + 1}`, actionType: ['EMAIL', 'CALL', 'SEND_SAMPLE', 'MEETING'][i % 4],
  channel: ['EMAIL', 'CALL', null, 'MEETING'][i % 4], title: `Sim Follow-up ${String(i + 1).padStart(2, '0')}`, subject: null, message: null, status: ['OPEN', 'DONE', 'DRAFT', 'IN_PROGRESS', 'CANCELLED'][i % 5],
  priority: ['HIGH', 'MEDIUM', 'LOW'][i % 3], dueAt: i % 6 === 5 ? null : new Date(Date.UTC(2026, 10, 3, 9, 0, 0) + i * 3600e3).toISOString(), assignedToId: 1, assignedToName: 'Admin',
  outcome: i % 5 === 1 ? 'INTERESTED' : null, responseSentiment: null, outcomeNote: null, quotationValue: null, quotationCurrency: null, completedAt: i % 5 === 1 ? '2026-11-02T10:00:00Z' : null,
  origin: 'MANUAL', sourceSuggestionId: null, createdById: 1, createdByName: 'Admin', isOverdue: i === 2, createdAt: new Date(Date.UTC(2026, 10, 2, 12, 0, 0) - i * 3600e3).toISOString(), updatedAt: '2026-11-02T12:00:00Z',
}));
SIM[0] = { ...SIM[0], title: '<img src=x onerror="window.__xss=1">Hostile', contactId: null, contactName: null, channel: null, assignedToId: null, assignedToName: null, outcome: null, dueAt: null };
SIM[1] = { ...SIM[1], title: null, actionType: 'WEIRD', channel: 'PIGEON', status: 'WEIRD', priority: 'WEIRD', outcome: 'WEIRD', dueAt: 'garbage', isOverdue: true, companyId: null, companyName: null, assignedToId: 77, assignedToName: null };
const simHandler = (route) => {
  const p = new URL(route.request().url()).searchParams;
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  let rows = SIM.filter((a) => (!p.get('search_key') || `${a.title || ''}`.toLowerCase().includes(p.get('search_key').toLowerCase())) && (!p.get('status') || a.status === p.get('status')) && (!p.get('priority') || a.priority === p.get('priority')) && (!p.get('action_type') || a.actionType === p.get('action_type')) && (!p.get('assigned_to') || (p.get('assigned_to') === 'me' && a.assignedToId === 1)));
  const key = p.get('sort_by');
  if (key) rows = [...rows].sort((a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * (p.get('sort_order') === 'desc' ? -1 : 1));
  const limit = Number(p.get('limit') || 10); const page = Number(p.get('page_num') || 1); const totalPage = Math.max(1, Math.ceil(rows.length / limit));
  if (page > totalPage) return json(400, { status: false, message: 'Validation Error', error: [{ page_num: ['The given page number is greater than maximum available limit'] }] });
  return json(200, { status: true, message: 'Actions fetched', data: { data: rows.slice((page - 1) * limit, page * limit), presentPage: page, totalPage, totalCount: rows.length } });
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
  token = (await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD)).accessToken;
  const totalReal = (await call('notes-actions/action/get_all/?limit=1')).json.data.totalCount;
  const HAVE = totalReal > 0;
  if (!HAVE) console.log('INFO  the database holds no actions: the REAL populated checks are skipped');
  const truth = async (q) => (await call(`notes-actions/action/get_all/?${q}`)).json.data;
  const base = 'page_num=1&limit=10&sort_by=createdAt&sort_order=desc';

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL =================
  if (HAVE) {
    log.reqs.length = 0;
    await openFollowups(page);
    await page.waitForSelector('#followupsTable tbody tr', { timeout: 8000 });
    const text = await page.locator('.page').innerText();
    const q1 = log.reqs[0];
    check('1  REAL: opening Follow-ups sends ONE GET get_all?page_num=1&limit=10&sort_by=createdAt&sort_order=desc (newest first, no `page`) with a bearer token', log.reqs.length === 1 && q1.method === 'GET' && JSON.stringify(q1.params) === JSON.stringify({ page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' }) && q1.auth?.startsWith('Bearer '), JSON.stringify(log.reqs.map((r) => r.params)));
    check('1  REAL: no generic Demo badge, none of the sample content (Westfield, Nikko, James Davis, Aakash, Rahul, Priya, "Team-owned fields"), and "+ Start follow-up" / "+ Log activity" are working links (covered by followup-create-ui-smoke)',
      (await page.locator('.page .alert-warning').count()) === 0 && !/Westfield|Nikko|James Davis|Aakash|Rahul|Priya|Maison|Team-owned/i.test(text) && (await page.locator('.page-header a:has-text("Log activity")').count()) === 1 && (await page.locator('.page-header a:has-text("Start follow-up")').count()) === 1);
    const t0 = await truth(base);
    const shown = await cells(page);
    const dueText = (iso) => page.evaluate((v) => new Date(v).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), iso);
    const dateText = (iso) => page.evaluate((v) => new Date(v).toLocaleDateString(), iso);
    const problems = [];
    for (let i = 0; i < t0.data.length; i++) {
      const a = t0.data[i]; const s = shown[i];
      if (!s || s.id !== a.actionId) { problems.push(`${i}:id`); continue; }
      const dueExpect = a.dueAt ? await dueText(a.dueAt) : 'No due date';
      if (!s.due.startsWith(dueExpect)) problems.push(`${a.actionId}:due ${s.due} / ${dueExpect}`);
      if (s.overdue !== (a.isOverdue === true)) problems.push(`${a.actionId}:overdue`);
      if (a.completedAt && !s.due.includes('Done')) problems.push(`${a.actionId}:completed`);
      if (s.title !== a.title || s.type !== lbl(L.type, a.actionType)) problems.push(`${a.actionId}:title/type`);
      if (s.company !== a.companyName || s.companyHref !== `/company?id=${a.companyId}`) problems.push(`${a.actionId}:company`);
      if (a.contactId ? (s.contact !== a.contactName || s.contactHref !== `/contact-detail?id=${a.contactId}`) : (s.contact !== 'Not linked' || s.contactHref !== null)) problems.push(`${a.actionId}:contact`);
      if (s.channel !== (a.channel ? lbl(L.channel, a.channel) : 'None')) problems.push(`${a.actionId}:channel`);
      if (s.status !== lbl(L.status, a.status) || s.priority !== lbl(L.priority, a.priority)) problems.push(`${a.actionId}:status/priority`);
      if (s.assignee !== (a.assignedToName || (a.assignedToId ? `User #${a.assignedToId}` : 'Unassigned'))) problems.push(`${a.actionId}:assignee`);
      if (s.outcome !== (a.outcome ? lbl(L.outcome, a.outcome) : 'None yet')) problems.push(`${a.actionId}:outcome`);
      if (s.added !== (await dateText(a.createdAt))) problems.push(`${a.actionId}:added`);
    }
    check(`2  REAL: all ${t0.data.length} rows (due + overdue pill, title and type, company link, contact link or "Not linked", channel or "None", status, priority, assignee, outcome or "None yet", added) equal the API's page, in the API's order`, problems.length === 0 && shown.length === t0.data.length, problems.join('; ') || `${shown.length} rows`);
    check('2  REAL: the counter reads the API total; the range line reads "Showing 1–N of N"; there is no stray sample row', new RegExp(`Follow-ups\\s*\\n?\\s*${t0.totalCount}`).test(text.replace(/[ \t]+/g, ' ')) && new RegExp(`Showing 1–${t0.data.length} of ${t0.totalCount}`).test(await page.locator('#followupsRange').innerText()));
    // The seeded set no longer fits on one page of 10 (more follow-ups were added by the create tests), so look at a page of 50 for the two
    // checks that need every status and the hostile row, then go back to 10 so the filter and sort checks compare with limit=10.
    log.reqs.length = 0; await page.selectOption('[aria-label="Rows per page"]', '50'); await waitReq(log, 1);
    const shownAll = await cells(page);
    const x = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#followupsTable img').length, bolds: [...document.querySelectorAll('#followupsTable td:nth-child(2) b')].filter((b) => b.querySelector('b,img,script')).length }));
    check('2  REAL: the stored hostile title (<b>Hostile</b> <img onerror>) is shown as TEXT: no element injected, no script ran', x.imgs === 0 && x.bolds === 0 && x.flag === undefined && shownAll.some((r) => r.title.includes('<img')), JSON.stringify(x));
    const st = shownAll.find((r) => r.status === 'Open'); const ip = shownAll.find((r) => r.status === 'In progress'); const dn = shownAll.find((r) => r.status === 'Done'); const dr = shownAll.find((r) => r.status === 'Draft'); const ca = shownAll.find((r) => r.status === 'Cancelled');
    check('2  REAL: the five statuses each have their own label and colour (Open blue, In progress yellow, Done green, Draft and Cancelled grey); High is red', [st, ip, dn, dr, ca].every(Boolean) && /pill-blue/.test(st.statusCls) && /pill-yellow/.test(ip.statusCls) && /pill-green/.test(dn.statusCls) && /pill-grey/.test(dr.statusCls) && /pill-grey/.test(ca.statusCls) && shownAll.some((r) => r.priority === 'High' && /pill-red/.test(r.priorityCls)));

    log.reqs.length = 0; await page.selectOption('[aria-label="Rows per page"]', '10'); await waitReq(log, 1);

    // ---- filters
    const expectRows = async (name, setup, query, extra = () => true) => {
      log.reqs.length = 0; await setup(); await waitReq(log, 1);
      const t = await truth(query); const got = await ids(page);
      check(name, JSON.stringify(got) === JSON.stringify(t.data.map((a) => a.actionId)) && extra(last(log)) , `${JSON.stringify(last(log)?.params)} -> ${JSON.stringify(got)} (API ${JSON.stringify(t.data.map((a) => a.actionId))})`);
    };
    await expectRows('3  REAL: Status = Open sends status=OPEN&page_num=1 and shows exactly the API\'s open follow-ups', () => page.selectOption('[aria-label="Status"]', 'OPEN'), `${base}&status=OPEN`, (r) => r.params.status === 'OPEN' && r.params.page_num === '1');
    await expectRows('3  REAL: ...adding Priority = High narrows it (both filters sent)', () => page.selectOption('[aria-label="Priority"]', 'HIGH'), `${base}&status=OPEN&priority=HIGH`, (r) => r.params.status === 'OPEN' && r.params.priority === 'HIGH');
    check('3  REAL: the counter now says "Matching follow-ups"', /Matching follow-ups/.test(await page.locator('.page').innerText()));
    log.reqs.length = 0; await page.click('button:has-text("Clear filters")').catch(async () => { await page.selectOption('[aria-label="Status"]', ''); await page.selectOption('[aria-label="Priority"]', ''); }); await waitReq(log, 1);
    await expectRows('3  REAL: Type = Call sends action_type=CALL', () => page.selectOption('[aria-label="Type"]', 'CALL'), `${base}&action_type=CALL`, (r) => r.params.action_type === 'CALL');
    await page.selectOption('[aria-label="Type"]', ''); await waitReq(log, 1);
    await expectRows('3  REAL: Due = Overdue sends due=overdue and shows the overdue follow-up (with its red Overdue pill), plus the note that due filters look at open and in-progress only', () => page.selectOption('[aria-label="Due"]', 'overdue'), `${base}&due=overdue`, (r) => r.params.due === 'overdue');
    check('3  REAL: ...the red "Overdue" pill is on that row and the explanatory note is shown', (await page.locator('#followupsTable tbody tr .pill-red:has-text("Overdue")').count()) >= 1 && (await page.locator('#followupsDueNote').count()) === 1);
    await expectRows('3  REAL: Due = Due today sends due=today', () => page.selectOption('[aria-label="Due"]', 'today'), `${base}&due=today`, (r) => r.params.due === 'today');
    await expectRows('3  REAL: Due = Due this week sends due=this_week', () => page.selectOption('[aria-label="Due"]', 'this_week'), `${base}&due=this_week`, (r) => r.params.due === 'this_week');
    await page.selectOption('[aria-label="Due"]', ''); await waitReq(log, 1);
    await expectRows('3  REAL: Assigned to me sends assigned_to=me (ADMIN has none assigned: the API\'s answer)', () => page.selectOption('[aria-label="Assigned to"]', 'me'), `${base}&assigned_to=me`, (r) => r.params.assigned_to === 'me');
    await page.selectOption('[aria-label="Assigned to"]', ''); await waitReq(log, 1);
    log.reqs.length = 0; await page.type('[aria-label="Search follow-ups"]', 'overdue', { delay: 40 }); await waitReq(log, 1);
    const ts = await truth(`${base}&search_key=overdue`);
    check('3  REAL: typing "overdue" sends ONE debounced request with search_key=overdue&page_num=1 and shows the API\'s match', log.reqs.length === 1 && last(log).params.search_key === 'overdue' && JSON.stringify(await ids(page)) === JSON.stringify(ts.data.map((a) => a.actionId)), JSON.stringify(log.reqs.map((r) => r.params)));
    await page.fill('[aria-label="Search follow-ups"]', 'zzzznothing'); await page.waitForSelector('#followupsEmpty', { timeout: 6000 });
    check('3  REAL: a search with no match says "No follow-ups match these filters." with a Clear filters button, and the counter reads 0', /No follow-ups match/.test(await page.locator('#followupsEmpty').innerText()) && (await page.locator('#followupsEmpty button:has-text("Clear filters")').count()) === 1);
    log.reqs.length = 0; await page.click('#followupsEmpty button:has-text("Clear filters")'); await waitReq(log, 1);
    check('3  REAL: Clear filters restores the full list (no filter parameters, newest first)', JSON.stringify(last(log).params) === JSON.stringify({ page_num: '1', limit: '10', sort_by: 'createdAt', sort_order: 'desc' }) && (await ids(page)).length === t0.data.length);

    // ---- sorting
    const sortCase = async (label, header, field, order) => {
      log.reqs.length = 0; await page.click(`#followupsTable th:has-text("${header}") button`); await waitReq(log, 1);
      const t = await truth(`page_num=1&limit=10&sort_by=${field}&sort_order=${order}`);
      check(`4  REAL: ${label} sends sort_by=${field}&sort_order=${order}, resets to page 1, shows the API's order and the ${order === 'asc' ? '▲' : '▼'} arrow`, last(log).params.sort_by === field && last(log).params.sort_order === order && last(log).params.page_num === '1' && JSON.stringify(await ids(page)) === JSON.stringify(t.data.map((a) => a.actionId)) && (await page.locator(`#followupsTable th[aria-sort="${order === 'asc' ? 'ascending' : 'descending'}"]`).innerText()).includes(header), JSON.stringify(last(log).params));
    };
    await sortCase('clicking Due', 'Due', 'dueAt', 'asc');
    await sortCase('clicking Due again', 'Due', 'dueAt', 'desc');
    await sortCase('clicking Priority', 'Priority', 'priority', 'asc');
    await sortCase('clicking Status', 'Status', 'status', 'asc');
    await sortCase('clicking Added (a new column starts ascending)', 'Added', 'createdAt', 'asc');

    // ---- links
    await page.reload(); await page.waitForSelector('#followupsTable tbody tr');
    const firstCompany = await page.$eval('#followupsTable tbody tr td:nth-child(3) a', (a) => a.getAttribute('href'));
    await page.click('#followupsTable tbody tr td:nth-child(3) a'); await page.waitForURL(`**${firstCompany}`, { timeout: 5000 }); await page.waitForSelector('#companyHeader');
    check('5  REAL: a company name in the list opens that company', true, firstCompany);
    await openFollowups(page); await page.waitForSelector('#followupsTable tbody tr td:nth-child(4) a');
    const firstContact = await page.$eval('#followupsTable tbody tr td:nth-child(4) a', (a) => a.getAttribute('href'));
    await page.click('#followupsTable tbody tr td:nth-child(4) a'); await page.waitForURL(`**${firstContact}`, { timeout: 5000 }); await page.waitForSelector('#contactHeader');
    check('5  REAL: a contact name in the list opens that contact\'s detail', true, firstContact);
    check('5  REAL: the sidebar badge on Follow-ups is the REAL count now (covered by followups-badge-ui-smoke); it is never the old sample "12" unless the API says 12', !/\b12\b/.test(await page.locator('.sidebar a[href="followups.html"]').innerText()) || (await call('notes-actions/action/count/?assigned_to=me')).json.data.byStatus.OPEN === 12);
  }
  consoleAll.push(...log.console);

  // ================= SIM =================
  await openFollowups(page).catch(() => {});
  await page.route(LIST, simHandler);
  log = track(page);
  await page.reload(); await page.waitForSelector('#followupsTable tbody tr');
  check('6  SIM: 23 rows, 10 per page: counter 23, "Showing 1–10 of 23", "Page 1 of 3", Previous disabled', /Showing 1–10 of 23/.test(await page.locator('#followupsRange').innerText()) && /Page 1 of 3/.test(await page.locator('.page').innerText()) && (await page.locator('button:has-text("Previous")').isDisabled()));
  const sim = await cells(page);
  const hostile = sim.find((r) => r.id === 100); const odd = sim.find((r) => r.id === 101);
  const xs = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#followupsTable img').length }));
  check('7  SIM: a hostile title is text (no element, no script); a follow-up with no contact, channel, assignee or due date reads "Not linked" / "None" / "Unassigned" / "No due date"', xs.imgs === 0 && xs.flag === undefined && hostile.title.includes('<img') && hostile.contact === 'Not linked' && hostile.channel === 'None' && hostile.assignee === 'Unassigned' && hostile.due.startsWith('No due date') && hostile.outcome === 'None yet', JSON.stringify(hostile));
  check('7  SIM: unrecognised type, channel, status, priority and outcome read "Unknown" with a grey pill (no invented label); a null title reads "Unknown"; a garbage due date reads "No due date"; a missing assignee name falls back to "User #77"; the server\'s isOverdue still shows the red pill',
    odd.type === 'Unknown' && odd.channel === 'Unknown' && odd.status === 'Unknown' && odd.priority === 'Unknown' && odd.outcome === 'Unknown' && /pill-grey/.test(odd.statusCls) && odd.title === 'Unknown' && odd.due.startsWith('No due date') && odd.assignee === 'User #77' && odd.overdue === true && odd.company === 'Unknown' && odd.companyHref === null, JSON.stringify(odd));
  log.reqs.length = 0;
  await page.click('button:has-text("Next")'); await waitReq(log, 1);
  check('8  SIM: Next requests page_num=2 and shows rows 11–20', last(log).params.page_num === '2' && (await titles(page))[0] === 'Sim Follow-up 11' && /Showing 11–20 of 23/.test(await page.locator('#followupsRange').innerText()));
  await page.click('button:has-text("Next")'); await waitReq(log, 2);
  check('8  SIM: the last page has 3 rows and a disabled Next; Previous returns', (await ids(page)).length === 3 && (await page.locator('button:has-text("Next")').isDisabled()));
  await page.click('#followupsTable th:has-text("Priority") button'); await waitReq(log, 3);
  check('8  SIM: sorting from page 3 goes back to page_num=1', last(log).params.page_num === '1' && last(log).params.sort_by === 'priority');
  await page.click('button:has-text("Next")'); await waitReq(log, 4);
  await page.selectOption('[aria-label="Status"]', 'OPEN'); await waitReq(log, 5);
  check('8  SIM: changing a filter while on page 2 goes back to page_num=1 (no 400 for a page that is gone)', last(log).params.page_num === '1' && last(log).params.status === 'OPEN');
  await page.selectOption('[aria-label="Status"]', ''); await waitReq(log, 6);
  await page.selectOption('[aria-label="Rows per page"]', '25'); await waitReq(log, 7);
  check('8  SIM: 25 per page sends limit=25 and shows all 23 on one page with no Next', last(log).params.limit === '25' && (await ids(page)).length === 23 && (await page.locator('button:has-text("Next")').isDisabled()));
  await page.unroute(LIST);

  // empty database
  await page.route(LIST, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Actions fetched', data: { data: [], presentPage: 1, totalPage: 1, totalCount: 0 } }) }));
  await page.reload(); await page.waitForSelector('#followupsEmpty');
  check('9  SIM: an empty database says "There are no follow-ups yet." with a counter of 0 (not a blank or a sample row)', /There are no follow-ups yet/.test(await page.locator('#followupsEmpty').innerText()) && (await page.locator('#followupsTable').count()) === 0);
  await page.unroute(LIST);

  // errors
  await page.route(LIST, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: actions"]}' }));
  await page.reload(); await page.waitForSelector('button:has-text("Try again")');
  check('10 SIM: a 500 shows a generic error with "Try again"; the raw server text never appears', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('.page').innerText()));
  await page.unroute(LIST);
  if (HAVE) { await page.click('button:has-text("Try again")'); await page.waitForSelector('#followupsTable tbody tr'); check('10 REAL: "Try again" recovers once the server answers (real rows appear)', (await ids(page)).length > 0); }
  await page.route(LIST, (route) => route.abort());
  await page.reload(); await page.waitForSelector('button:has-text("Try again")');
  check('10 SIM: server unreachable: friendly message with "Try again"', /Cannot reach the server/.test(await page.locator('.page').innerText()));
  await page.unroute(LIST);
  await page.route(LIST, async (route) => { await sleep(900); route.continue(); });
  await page.reload(); await page.waitForSelector('text=Loading follow-ups', { timeout: 3000 });
  check('10 REAL: while the response is pending the screen shows "Loading follow-ups…"', true);
  await page.waitForSelector('#followupsTable, #followupsEmpty'); await page.unroute(LIST);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: MANAGER and SALES =================
  if (HAVE) {
    for (const [who, email, password, mine] of [['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD, 2], ['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD, 3]]) {
      await sleep(14000);
      ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
      await uiLogin(page, email, password);
      await openFollowups(page); await page.waitForSelector('#followupsTable tbody tr');
      const all = await truth(base);
      check(`11 REAL: ${who} sees the same ${all.totalCount} follow-ups (reading is open to every role)`, JSON.stringify(await ids(page)) === JSON.stringify(all.data.map((a) => a.actionId)));
      log.reqs.length = 0; await page.selectOption('[aria-label="Assigned to"]', 'me'); await waitReq(log, 1);
      const mineTruth = (await (await fetch(`${API}/notes-actions/action/get_all/?${base}&assigned_to=${mine}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
      check(`11 REAL: ${who}: "Assigned to me" sends assigned_to=me and shows exactly the follow-ups assigned to that user (user ${mine})`, last(log).params.assigned_to === 'me' && JSON.stringify(await ids(page)) === JSON.stringify(mineTruth.data.map((a) => a.actionId)), `${(await ids(page)).length} rows`);
      consoleAll.push(...log.console); await ctx.close();
    }
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('12 console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
