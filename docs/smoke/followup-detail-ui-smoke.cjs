// UI smoke test for the follow-up detail (GET notes-actions/action/get/?action_id=<n>). READ-ONLY.
//  REAL = against the actual backend: EVERY follow-up in the database is opened and compared field by field with a direct API call.
//  SIM  = a labelled stand-in for action/get only (odd data, errors, loading). Proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const ONE = '**/api/v1/notes-actions/action/get/**';
const L = {
  type: { EMAIL: 'Email', CALL: 'Call', SEND_SAMPLE: 'Send sample', SEND_CATALOGUE: 'Send catalogue', SEND_QUOTATION: 'Send quotation', MEETING: 'Meeting', FOLLOW_UP: 'Follow-up', RESEARCH_GAP: 'Research gap', OTHER: 'Other' },
  channel: { EMAIL: 'Email', CALL: 'Call', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', MEETING: 'Meeting' },
  status: { DRAFT: 'Draft', OPEN: 'Open', IN_PROGRESS: 'In progress', DONE: 'Done', CANCELLED: 'Cancelled' },
  priority: { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' },
  outcome: { NO_RESPONSE: 'No response', INTERESTED: 'Interested', REQUESTED_PRICING: 'Requested pricing', REQUESTED_SAMPLE: 'Requested sample', REQUIREMENT_RECEIVED: 'Requirement received', MEETING_BOOKED: 'Meeting booked', NOT_INTERESTED: 'Not interested', OTHER: 'Other', NOT_APPLICABLE: 'Not applicable' },
  sentiment: { POSITIVE: 'Positive', NEUTRAL: 'Neutral', NEGATIVE: 'Negative' },
};
const lbl = (map, v) => (v && Object.hasOwn(map, v) ? map[v] : 'Unknown');

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { gets: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/action/get/')) log.gets.push({ params: Object.fromEntries(u.searchParams), auth: r.headers().authorization }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const open = async (page, id) => { await go(page, `/followup-detail?id=${id}`); await page.waitForSelector('#followupHeader, #followupNotice', { timeout: 8000 }); };
const fmtDue = (page, iso) => page.evaluate((v) => new Date(v).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), iso);
const fmtDay = (page, iso) => page.evaluate((v) => new Date(v).toLocaleDateString(), iso);
const fmtMoney = (page, value, cur) => page.evaluate(([v, c]) => { if (typeof v !== 'number') return 'Unknown'; if (!/^[A-Za-z]{3}$/.test(c || '')) return v.toFixed(2); try { return new Intl.NumberFormat([], { style: 'currency', currency: c.toUpperCase() }).format(v); } catch { return `${v.toFixed(2)} ${c.toUpperCase()}`; } }, [value, cur]);
const readCard = (page, id) => page.evaluate((cid) => { const card = document.getElementById(cid); if (!card) return null; const rows = {}; card.querySelectorAll('.detail-list > div').forEach((r) => { rows[r.querySelector('span').textContent] = r.querySelector('b').textContent; }); return { rows, text: card.innerText }; }, id);
const readPage = (page) => page.evaluate(() => {
  const h = document.getElementById('followupHeader');
  return {
    title: h?.querySelector('h1')?.textContent, eyebrow: h?.querySelector('.eyebrow')?.textContent,
    companyHref: h?.querySelector('p a:nth-of-type(1)')?.getAttribute('href') || null, contactHref: h?.querySelector('p a:nth-of-type(2)')?.getAttribute('href') || null, sub: h?.querySelector('p')?.innerText.replace(/\s+/g, ' ').trim(),
    status: document.getElementById('followupStatus')?.textContent, statusCls: document.getElementById('followupStatus')?.className || '', overdue: !!document.getElementById('followupOverdue'),
    pills: [...(h?.querySelectorAll('.pill') || [])].map((p) => p.textContent),
    buttons: [...(h?.querySelectorAll('.profile-actions button') || [])].map((b) => ({ text: b.textContent, disabled: b.disabled, title: b.title })),
  };
});
const sim = (data) => (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Action fetched', data }) });
const base = (over = {}) => ({
  actionId: 900, companyId: 26, companyName: 'Sim Co', contactId: 15, contactName: 'Sim Person', actionType: 'EMAIL', channel: 'EMAIL', title: 'Sim follow-up', subject: null, message: null, status: 'OPEN', priority: 'MEDIUM',
  dueAt: '2026-11-10T09:00:00Z', assignedToId: 1, assignedToName: 'Admin', outcome: null, responseSentiment: null, outcomeNote: null, quotationValue: null, quotationCurrency: null, completedAt: null, origin: 'MANUAL',
  sourceSuggestionId: null, createdById: 1, createdByName: 'Admin', isOverdue: false, createdAt: '2026-11-02T07:00:00Z', updatedAt: '2026-11-02T07:00:00Z', ...over,
});

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  token = (await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD)).accessToken;
  const all = (await call('notes-actions/action/get_all/?page_num=1&limit=100&sort_by=actionId&sort_order=asc')).json.data;
  const rows = all.data;
  console.log(`INFO  follow-ups in the database: ${all.totalCount} (all are opened below)`);

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL: every follow-up equals the API =================
  if (rows.length) {
    log.gets.length = 0;
    await page.goto(`${BASE}/followup-detail?id=${rows[0].actionId}`); await page.waitForSelector('#followupHeader', { timeout: 10000 });
    check('1  REAL: opening /followup-detail?id=<n> sends exactly ONE action/get?action_id=<n> with a bearer token (a reload restored the session first)', log.gets.length === 1 && log.gets[0].params.action_id === String(rows[0].actionId) && Object.keys(log.gets[0].params).length === 1 && log.gets[0].auth?.startsWith('Bearer '), JSON.stringify(log.gets.map((g) => g.params)));
    const text0 = await page.locator('.page').innerText();
    check('1  REAL: no generic Demo badge; no sample content', (await page.locator('.page .alert-warning').count()) === 0 && !/Westfield|James Davis|Aakash/.test(text0));

    const problems = [];
    for (const row of rows) {
      const a = (await call(`notes-actions/action/get/?action_id=${row.actionId}`)).json.data;
      await open(page, a.actionId);
      await page.waitForFunction((t) => document.querySelector('#followupHeader h1')?.textContent === (t || 'Unknown'), a.title, { timeout: 5000 }).catch(() => {});
      const pg = await readPage(page); const sch = await readCard(page, 'followupSchedule'); const who = await readCard(page, 'followupWho'); const rec = await readCard(page, 'followupRecord');
      const t = `#${a.actionId}`;
      if (pg.title !== (a.title || 'Unknown')) problems.push(`${t}:title`);
      if (pg.eyebrow !== `FOLLOW-UP · ${lbl(L.type, a.actionType).toUpperCase()}`) problems.push(`${t}:eyebrow ${pg.eyebrow}`);
      if (pg.companyHref !== `/company?id=${a.companyId}`) problems.push(`${t}:company link`);
      if (a.contactId ? pg.contactHref !== `/contact-detail?id=${a.contactId}` : !/Not linked to a contact/.test(pg.sub)) problems.push(`${t}:contact`);
      if (pg.status !== lbl(L.status, a.status)) problems.push(`${t}:status`);
      const cls = { DRAFT: 'pill-grey', OPEN: 'pill-blue', IN_PROGRESS: 'pill-yellow', DONE: 'pill-green', CANCELLED: 'pill-grey' }[a.status];
      if (!pg.statusCls.includes(cls)) problems.push(`${t}:status colour`);
      if (!pg.pills.includes(`${lbl(L.priority, a.priority)} priority`)) problems.push(`${t}:priority pill`);
      if (pg.overdue !== (a.isOverdue === true)) problems.push(`${t}:overdue`);
      if (sch.rows.Due !== (a.dueAt ? await fmtDue(page, a.dueAt) : 'No due date')) problems.push(`${t}:due ${sch.rows.Due}`);
      if (sch.rows.Completed !== (a.completedAt ? await fmtDue(page, a.completedAt) : (a.status === 'DONE' ? 'Unknown' : 'Not done'))) problems.push(`${t}:completed`);
      if (sch.rows['Assigned to'] !== (a.assignedToName || (a.assignedToId ? `User #${a.assignedToId}` : 'Unassigned'))) problems.push(`${t}:assignee`);
      if (sch.rows.Priority !== lbl(L.priority, a.priority)) problems.push(`${t}:priority`);
      if (who.rows.Company !== a.companyName || who.rows.Contact !== (a.contactId ? a.contactName : 'Not linked') || who.rows.Type !== lbl(L.type, a.actionType) || who.rows.Channel !== (a.channel ? lbl(L.channel, a.channel) : 'None')) problems.push(`${t}:who`);
      if (rec.rows['Created by'] !== a.createdByName || rec.rows.Origin !== (a.origin === 'ACCEPTED_SUGGESTION' ? 'Accepted suggestion' : 'Manual') || rec.rows['From suggestion'] !== (a.sourceSuggestionId ? `Suggestion #${a.sourceSuggestionId}` : undefined) || rec.rows.Added !== await fmtDay(page, a.createdAt) || rec.rows['Last updated'] !== await fmtDay(page, a.updatedAt)) problems.push(`${t}:record`);
      const msg = await page.evaluate(() => document.getElementById('followupMessage').innerText);
      if (a.subject && !msg.includes(a.subject)) problems.push(`${t}:subject`);
      if (a.message && !msg.includes(a.message)) problems.push(`${t}:message`);
      if (!a.subject && !a.message && !/No message was drafted/.test(msg)) problems.push(`${t}:empty message`);
      const hasOutcome = a.status === 'DONE' || a.outcome || a.responseSentiment || a.outcomeNote;
      const out = await readCard(page, 'followupOutcome');
      if (Boolean(out) !== Boolean(hasOutcome)) problems.push(`${t}:outcome card presence`);
      if (out && (out.rows.Outcome !== (a.outcome ? lbl(L.outcome, a.outcome) : 'None yet') || out.rows['Their response'] !== (a.responseSentiment ? lbl(L.sentiment, a.responseSentiment) : 'Not recorded') || out.rows.Note !== (a.outcomeNote || 'None'))) problems.push(`${t}:outcome`);
      const hasQ = a.actionType === 'SEND_QUOTATION' || a.quotationValue !== null || a.quotationCurrency !== null;
      const q = await readCard(page, 'followupQuotation');
      if (Boolean(q) !== hasQ) problems.push(`${t}:quotation card presence`);
      if (q && (q.rows.Value !== await fmtMoney(page, a.quotationValue, a.quotationCurrency) || q.rows.Currency !== (a.quotationCurrency || 'Unknown'))) problems.push(`${t}:quotation ${q.rows.Value}`);
    }
    check(`2  REAL: all ${rows.length} follow-ups: title, type, company link, contact link or "Not linked", status (label and colour), priority, Overdue pill, due (viewer's zone) or "No due date", completed, assignee or "Unassigned", channel or "None", creator, origin, dates, subject and message, the Outcome card (shown only for done or with outcome data), the Quotation card (only for quotations or with quotation data) equal the API`, problems.length === 0, problems.slice(0, 8).join('; ') || `${rows.length} follow-ups checked`);

    // the interesting rows, by content
    const hostile = rows.find((r) => /Hostile/.test(r.title || ''));
    if (hostile) {
      await open(page, hostile.actionId);
      const x = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('.page img').length, scripts: document.querySelectorAll('.page script').length, boldInTitle: document.querySelectorAll('#followupHeader h1 b').length }));
      check('3  REAL: the stored hostile title, subject and message (<b>, <img onerror>, <script>) are shown as TEXT: no element injected, no script ran', x.imgs === 0 && x.scripts === 0 && x.boldInTitle === 0 && x.flag === undefined && /<script>/.test(await page.locator('#followupMessage').innerText()), JSON.stringify(x));
    }
    const quote = rows.find((r) => r.actionType === 'SEND_QUOTATION' && r.quotationValue !== null);
    if (quote) {
      await open(page, quote.actionId);
      check('3  REAL: a quotation shows its value as money in its currency (not a bare float) and its currency', (await readCard(page, 'followupQuotation')).rows.Value === await fmtMoney(page, quote.quotationValue, quote.quotationCurrency), (await readCard(page, 'followupQuotation')).rows.Value);
    }
    const currencyOnly = rows.find((r) => r.quotationValue === null && r.quotationCurrency);
    if (currencyOnly) { await open(page, currencyOnly.actionId); check('3  REAL: a currency with NO value shows the value as "Unknown", never 0', (await readCard(page, 'followupQuotation')).rows.Value === '2.00'.replace('2.00', 'Unknown')); }
    const open1 = await (async () => { await open(page, rows[0].actionId); return readPage(page); })();
    check('3  REAL: for ADMIN "Change status", "Edit" and "Delete" (covered by followup-status-, followup-edit- and followup-delete-ui-smoke) are all ENABLED', open1.buttons.length === 3 && open1.buttons.map((b) => b.text).join() === 'Change status,Edit,Delete' && open1.buttons.every((b) => !b.disabled), JSON.stringify(open1.buttons));

    // links
    await go(page, '/followups'); await page.waitForSelector('#followupsTable tbody tr');
    const firstHref = await page.$eval('#followupsTable tbody tr td:nth-child(2) a', (el) => el.getAttribute('href'));
    await page.click('#followupsTable tbody tr td:nth-child(2) a'); await page.waitForSelector('#followupHeader');
    check('4  REAL: a title in the Follow-ups list opens that follow-up\'s detail', page.url().endsWith(firstHref), firstHref);
    await page.click('#followupHeader p a:nth-of-type(1)'); await page.waitForSelector('#companyHeader');
    check('4  REAL: the company name in the header opens that company', /\/company\?id=\d+/.test(page.url()));
    await go(page, `/followup-detail?id=${rows.find((r) => r.contactId).actionId}`); await page.waitForSelector('#followupHeader');
    await page.click('#followupWho a[href^="/contact-detail"]'); await page.waitForSelector('#contactHeader');
    check('4  REAL: the contact name opens that contact\'s detail', /\/contact-detail\?id=\d+/.test(page.url()));
    await go(page, `/followup-detail?id=${rows[0].actionId}`); await page.waitForSelector('#followupHeader');
    await page.click('.back-link'); await page.waitForURL('**/followups', { timeout: 5000 });
    check('4  REAL: the back link returns to the Follow-ups list', (await page.locator('#followupsRoot').count()) === 1);
  }

  // ================= REAL: not found / invalid =================
  log.gets.length = 0;
  await open(page, 999999);
  check('5  REAL: a follow-up that does not exist: friendly message with a back button, no red alert', /was not found/.test(await page.locator('#followupNotice').innerText()) && (await page.locator('.alert-danger').count()) === 0 && log.gets.length === 1);
  for (const bad of ['abc', '0', '1.5', '99999999999999999999', '1%20OR%201=1']) {
    log.gets.length = 0; await open(page, bad);
    check(`5  REAL: id=${bad} is not a valid link: message, NO request`, log.gets.length === 0 && /not a valid follow-up link/.test(await page.locator('#followupNotice').innerText()));
  }
  log.gets.length = 0; await go(page, '/followup-detail'); await page.waitForSelector('#followupNotice');
  check('5  REAL: no id: "No follow-up selected", NO request', log.gets.length === 0 && /No follow-up selected/.test(await page.locator('#followupNotice').innerText()));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SIM =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await page.route(ONE, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: actions"]}' }));
  await go(page, '/followup-detail?id=1'); await page.waitForSelector('button:has-text("Try again")');
  check('6  SIM: a 500 shows a generic error with "Try again" and "Back to follow-ups"; the raw server text never appears', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('.page').innerText()) && (await page.locator('a:has-text("Back to follow-ups")').count()) === 1);
  await page.unroute(ONE);
  if (rows.length) { await page.click('button:has-text("Try again")'); await page.waitForSelector('#followupHeader', { timeout: 6000 }); check('6  REAL: "Try again" recovers once the server answers (the real follow-up appears)', true); }
  await page.route(ONE, (r) => r.abort());
  await page.reload(); await page.waitForSelector('button:has-text("Try again")');
  check('6  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('.page').innerText()));
  await page.unroute(ONE);
  await page.route(ONE, async (r) => { await sleep(900); r.continue(); });
  await page.reload(); await page.waitForSelector('text=Loading follow-up', { timeout: 3000 });
  check('6  REAL: while the response is pending the screen shows "Loading follow-up…"', true);
  await page.waitForSelector('#followupHeader'); await page.unroute(ONE);

  await page.route(ONE, sim(base({ title: '<img src=x onerror="window.__xss=1">Hostile', subject: '<script>window.__xss=2</script>', message: 'Line one\nLine two <b>not bold</b>\n\nLine four', companyName: '<b>Co</b>', contactName: null, contactId: null, channel: null })));
  await page.reload(); await page.waitForSelector('#followupHeader');
  const xs = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('.page img').length, bolds: [...document.querySelectorAll('.page b')].filter((b) => /not bold/.test(b.textContent)).length }));
  const msgEl = await page.evaluate(() => { const el = [...document.querySelectorAll('#followupMessage p')].find((p) => /Line one/.test(p.textContent)); return { text: el.textContent, ws: getComputedStyle(el).whiteSpace }; });
  check('7  SIM: a hostile title, company, subject and message are text (no element, no script); a message keeps its line breaks (pre-wrap)', xs.imgs === 0 && xs.flag === undefined && xs.bolds === 0 && msgEl.ws === 'pre-wrap' && msgEl.text === 'Line one\nLine two <b>not bold</b>\n\nLine four', JSON.stringify({ xs, ws: msgEl.ws }));
  await page.unroute(ONE);

  await page.route(ONE, sim(base({ title: null, actionType: 'WEIRD', channel: 'PIGEON', status: 'WEIRD', priority: 'WEIRD', outcome: 'WEIRD', responseSentiment: 'WEIRD', dueAt: 'garbage', completedAt: 'garbage', assignedToName: null, assignedToId: 77, createdByName: null, createdById: 5, origin: null, companyId: null, companyName: null, quotationValue: null, quotationCurrency: 'XX', isOverdue: true })));
  await page.reload(); await page.waitForSelector('#followupHeader');
  const pg = await readPage(page); const sch = await readCard(page, 'followupSchedule'); const rec = await readCard(page, 'followupRecord'); const who = await readCard(page, 'followupWho'); const q = await readCard(page, 'followupQuotation'); const out = await readCard(page, 'followupOutcome');
  check('7  SIM: odd data: a null title, unrecognised type/channel/status/priority/outcome/response and a missing company read "Unknown" (status grey, no invented label); garbage dates read "No due date"; a missing assignee name falls back to "User #77", a missing creator name to "User #5"; a missing origin to "Unknown"',
    pg.title === 'Unknown' && pg.status === 'Unknown' && pg.statusCls.includes('pill-grey') && pg.pills.includes('Unknown priority') && sch.rows.Due === 'No due date' && sch.rows['Assigned to'] === 'User #77' && rec.rows['Created by'] === 'User #5' && rec.rows.Origin === 'Unknown' && who.rows.Type === 'Unknown' && who.rows.Channel === 'Unknown' && who.rows.Company === 'Unknown' && out.rows.Outcome === 'Unknown' && out.rows['Their response'] === 'Unknown', JSON.stringify({ pg, sch: sch.rows }));
  check('7  SIM: a quotation with a currency "XX" and no value shows the value as "Unknown" (never 0) and keeps the currency text', q.rows.Value === 'Unknown' && q.rows.Currency === 'XX');
  await page.unroute(ONE);

  await page.route(ONE, sim(base({ status: 'DONE', completedAt: '2026-11-02T10:00:00Z', outcome: 'INTERESTED', responseSentiment: 'NEGATIVE', outcomeNote: 'Line A\nLine B', actionType: 'SEND_QUOTATION', quotationValue: 99999999999, quotationCurrency: 'jpy', sourceSuggestionId: 42 })));
  await page.reload(); await page.waitForSelector('#followupHeader');
  const rec2 = await readCard(page, 'followupRecord'); const q2 = await readCard(page, 'followupQuotation'); const out2 = await readCard(page, 'followupOutcome');
  check('7  SIM: a suggestion source is shown ("Suggestion #42"); a large yen amount is formatted as money (yen have no decimals) even when the stored code is lower case; a multi-line outcome note keeps its breaks; the done follow-up shows the Outcome card', rec2.rows['From suggestion'] === 'Suggestion #42' && /99,999,999,999|99.999.999.999|99999999999/.test(q2.rows.Value.replace(/\s/g, '')) && out2.text.includes('Line A') && out2.rows.Note.includes('Line B'), JSON.stringify(q2.rows));
  await page.unroute(ONE);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: MANAGER and SALES =================
  if (rows.length) {
    for (const [who, email, password] of [['MANAGER', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
      await sleep(14000);
      ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
      await uiLogin(page, email, password);
      await open(page, rows[0].actionId);
      check(`8  REAL: ${who} sees the same follow-up (reading is open to every role)`, (await page.locator('#followupHeader h1').innerText()) === (rows[0].title || 'Unknown'));
      consoleAll.push(...log.console); await ctx.close();
    }
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('9  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
