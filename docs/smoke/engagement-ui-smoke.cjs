// UI smoke test for the engagement summary on the company page (GET notes-actions/engagement/get/?company_id=<n>). The screen only reads, but to have
// values to show the suite CREATES temporary data: three throwaway companies ("SMOKE-<ts> engagement-ui N") with follow-ups and notes, and deletes
// them all in a finally block (which hides everything under them). It deletes only records it created. Companies, follow-ups, notes and the summaries
// of the companies that existed before are compared afterwards. Ids go to $TP_SCRATCH/created-companies.txt. SIM = a labelled stand-in for the
// engagement request only: UI logic, NOT the server.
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
const ENGAGEMENT = '**/api/v1/notes-actions/engagement/get/**';
const TS = Math.floor(Date.now() / 1000);
const SCRATCH = E.TP_SCRATCH || '/tmp';
const MARKUP = 'line one\nline two <img src=x onerror=window.hacked=1> é ₹';
const LONG = `${'fine '.repeat(998)}END`;
const OUTCOME = { NO_RESPONSE: 'No response', INTERESTED: 'Interested', REQUESTED_PRICING: 'Requested pricing', REQUESTED_SAMPLE: 'Requested sample', REQUIREMENT_RECEIVED: 'Requirement received', MEETING_BOOKED: 'Meeting booked', NOT_INTERESTED: 'Not interested', OTHER: 'Other' };
const CHANNEL = { EMAIL: 'Email', CALL: 'Call', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', MEETING: 'Meeting' };
const SENTIMENT = { POSITIVE: 'Positive', NEUTRAL: 'Neutral', NEGATIVE: 'Negative' };
const STATUS = { DRAFT: 'Draft', OPEN: 'Open', IN_PROGRESS: 'In progress', DONE: 'Done', CANCELLED: 'Cancelled' };

let token = null;
const send = async (t, method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const made = async (path, body, key) => { const r = await send(token, 'POST', path, body); const id = r.json.data?.[key]; if (!id) throw new Error(`could not create ${path}: ${JSON.stringify(r.json).slice(0, 300)}`); await sleep(60); return id; };
const truth = async (id) => (await send(token, 'GET', `notes-actions/engagement/get/?company_id=${id}`)).json.data;
const snapshot = async (ids) => {
  const out = {};
  for (const [name, path] of [['companies', 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc'], ['followups', 'notes-actions/action/get_all/?limit=100'], ['notes', 'notes-actions/note/get_all/?limit=100']]) out[name] = (await send(token, 'GET', path)).json.data.data;
  out.summaries = []; for (const id of ids || out.companies.map((c) => c.companyId)) out.summaries.push(await truth(id));
  return out;
};
function track(page) {
  const log = { reads: [], writes: [], console: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/engagement/get/')) log.reads.push({ params: Object.fromEntries(u.searchParams), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) });
    if (u.pathname.startsWith('/api/v1/') && !u.pathname.includes('/auth/') && r.method() !== 'GET') log.writes.push(`${r.method()} ${u.pathname}`);
  });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const settled = async (page) => { await page.waitForTimeout(250); await page.waitForFunction(() => { const card = document.querySelector('#companyEngagement'); return card && !/Loading engagement/.test(card.textContent); }, null, { timeout: 9000 }); };
const open = async (page, id) => { await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await settled(page); };
// what the card shows: { fieldName: { value, source, link } }
const rows = (page) => page.$$eval('#companyEngagement [data-engagement]', (list) => Object.fromEntries(list.map((r) => [r.dataset.engagement, { value: r.querySelector('.engagement-value').textContent, source: r.querySelector('.engagement-source')?.textContent || '', link: r.querySelector('.engagement-source a')?.getAttribute('href') || null }])));
const card = (page) => page.locator('#companyEngagement').innerText();
const when = (page, iso) => page.evaluate((v) => new Date(v).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), iso);
// every row computed here from the server's answer, independently of the app's code
async function expected(page, summary) {
  const out = {};
  for (const [name, field] of Object.entries(summary.fields)) {
    const v = field.value; let value;
    if (v === null) value = 'Unknown';
    else if (/Date$/.test(name)) value = await when(page, v);
    else if (name === 'lastContactChannel') value = CHANNEL[v];
    else if (name === 'responseSentiment') value = SENTIMENT[v];
    else if (name === 'meetingStatus') value = STATUS[v];
    else if (['responseStatus', 'emailStatus', 'linkedinStatus', 'whatsappStatus'].includes(name)) value = OUTCOME[v];
    else if (typeof v === 'boolean') value = v ? 'Yes' : 'No';
    else if (name === 'quotationValue') value = await page.evaluate((q) => new Intl.NumberFormat([], { style: 'currency', currency: q.currency }).format(Number(q.amount)), v);
    else value = String(v).length > 280 ? `${String(v).slice(0, 280)}…` : String(v);
    const a = field.sourceActionIds; const n = field.sourceNoteIds;
    const parts = [a.length === 1 ? 'View follow-up' : a.length > 1 ? `From ${a.length} follow-ups` : '', n.length === 1 ? 'From a note' : n.length > 1 ? `From ${n.length} notes` : ''].filter(Boolean);
    out[name] = { value, source: parts.join(' · '), link: a.length === 1 ? `/followup-detail?id=${a[0]}` : null };
  }
  return out;
}
const differences = (shown, want) => Object.keys({ ...shown, ...want }).filter((k) => JSON.stringify(shown[k]) !== JSON.stringify(want[k])).map((k) => `${k}: ${JSON.stringify(shown[k])} != ${JSON.stringify(want[k])}`).join('; ').slice(0, 600);

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); token = manager.accessToken;
  await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const before = await snapshot();
  const existing = before.companies.map((c) => c.companyId);
  console.log(`INFO  before the run: ${existing.length} companies, ${before.followups.length} follow-ups, ${before.notes.length} notes`);
  const mine = [];

  try {
    const company = async (n) => { const id = await made('companies/company/create/', { display_name: `SMOKE-${TS} engagement-ui ${n}`, owner_id: manager.user.userId }, 'companyId'); mine.push(id); fs.appendFileSync(`${SCRATCH}/created-companies.txt`, `${id} ${new Date().toISOString()} engagement UI test ${n}\n`); return id; };
    const F = await company('full'); const N = await company('nothing'); const O = await company('open only');
    const action = (companyId, body) => made('notes-actions/action/create/', { company_id: companyId, ...body }, 'actionId');
    const done = (type, day, outcome, extra = {}) => action(F, { action_type: type, status: 'DONE', outcome, completed_at: `2026-01-${day}T10:00:00Z`, ...extra });
    await done('EMAIL', '03', 'NOT_APPLICABLE');
    await done('FOLLOW_UP', '04', 'INTERESTED', { channel: 'WHATSAPP', response_sentiment: 'POSITIVE' });
    await done('MEETING', '05', 'MEETING_BOOKED');
    await done('CALL', '06', 'REQUESTED_SAMPLE');
    await done('SEND_SAMPLE', '07', 'NOT_APPLICABLE');
    await done('SEND_QUOTATION', '08', 'NO_RESPONSE', { quotation_value: '125000.50', quotation_currency: 'EUR' });
    const last = await done('EMAIL', '09', 'REQUIREMENT_RECEIVED');
    await action(F, { action_type: 'FOLLOW_UP', title: 'chase <b>the</b> buyer', status: 'OPEN', assigned_to_id: manager.user.userId, due_at: '2027-03-01T09:00:00Z' });
    const note = (type, content) => made('notes-actions/note/create/', { company_id: F, note_type: type, content }, 'noteId');
    await note('REQUIREMENT', 'Needs 10 t per month'); await note('OBJECTION', MARKUP); await note('SAMPLE_FEEDBACK', LONG);
    const onlyOpen = await action(O, { action_type: 'CALL', title: 'first call', status: 'OPEN', assigned_to_id: manager.user.userId, due_at: '2027-05-01T09:00:00Z' });
    console.log(`INFO  throwaway companies #${mine.join(', #')}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

    // ================= the full company =================
    log.reads.length = 0; await open(page, F);
    check('1  REAL: opening a company sends ONE engagement request with only company_id and a bearer token', log.reads.length === 1 && log.reads[0].bearer && JSON.stringify(log.reads[0].params) === JSON.stringify({ company_id: String(F) }), JSON.stringify(log.reads.map((r) => r.params)));
    const summary = await truth(F);
    let shown = await rows(page);
    const want = await expected(page, summary);
    check('2  REAL: all 20 values and their source lines equal the server\'s answer', Object.keys(shown).length === 20 && differences(shown, want) === '', differences(shown, want) || '20 rows');
    check('2  REAL: and they are the values the records should give', shown.outreachAttempts.value === '5' && // the sample and the quotation have no channel, so they are not outreach
       shown.lastContactChannel.value === 'Email' && shown.responseStatus.value === 'Requirement received' && shown.responseSentiment.value === 'Unknown' && shown.whatsappStatus.value === 'Interested' && shown.linkedinStatus.value === 'Unknown' && shown.meetingStatus.value === 'Done' && shown.sampleRequested.value === 'Yes' && shown.sampleSent.value === 'Yes' && shown.quotationSent.value === 'Yes' && /125,000\.50/.test(shown.quotationValue.value) && shown.requirementReceived.value === 'Needs 10 t per month' && shown.nextAction.value === 'chase <b>the</b> buyer', `${shown.outreachAttempts.value} / ${shown.quotationValue.value}`);
    const groups = await page.$$eval('#companyEngagement [data-engagement-group]', (list) => list.map((s) => s.dataset.engagementGroup));
    check('2  REAL: five groups in order', JSON.stringify(groups) === JSON.stringify(['Outreach', 'Responses', 'Meetings and next step', 'Samples and quotations', 'From notes']), groups.join(' | '));
    const objection = await page.locator('[data-engagement="objection"] .engagement-value').innerText();
    check('3  REAL: a note keeps its lines and its markup is shown as text, never run; so is a title with markup', objection === MARKUP && (await page.locator('#companyEngagement img, #companyEngagement .engagement-value b').count()) === 0 && !(await page.evaluate(() => window.hacked)), JSON.stringify(objection));
    const feedback = page.locator('[data-engagement="sampleFeedback"]');
    await feedback.locator('.engagement-more').click();
    const full = await feedback.locator('.engagement-value').textContent();
    await feedback.locator('.engagement-more').click();
    check('3  REAL: a long note starts shortened, opens in full and closes again', full === LONG && (await feedback.locator('.engagement-value').textContent()) === want.sampleFeedback.value, `${want.sampleFeedback.value.length} then ${full.length} characters`);
    check('4  REAL: the notice names the engagement summary among the real sections', /Only the header above, the Contacts card, the engagement summary and the company profile come from the server/.test(await page.locator('#companyDemoBadge').innerText()));
    await page.locator('#companyEngagement').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await page.locator('#companyEngagement').screenshot({ path: `${SCRATCH}/engagement-desktop.png` });
    await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(1300);
    await page.locator('#companyEngagement').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const fits = await page.evaluate(() => { const box = document.getElementById('companyEngagement').getBoundingClientRect(); return { right: Math.round(box.right), outside: [...document.querySelectorAll('#companyEngagement .engagement-row > *')].filter((e) => e.getBoundingClientRect().right > box.right + 1).length, page: document.documentElement.scrollWidth, width: window.innerWidth }; });
    await page.locator('#companyEngagement').screenshot({ path: `${SCRATCH}/engagement-mobile.png` });
    check('4  REAL: at 375px the card and every row fit and the page does not scroll sideways', fits.right <= fits.width && fits.outside === 0 && fits.page <= fits.width, JSON.stringify(fits));
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(600);
    await page.click('[data-engagement="lastContactDate"] a'); await page.waitForURL(`**/followup-detail?id=${last}`, { timeout: 5000 }); await page.waitForSelector('#followupDetailRoot .card');
    check('5  REAL: "View follow-up" opens the follow-up the value came from', page.url().endsWith(`/followup-detail?id=${last}`));

    // ================= nothing / only an open follow-up =================
    await open(page, N);
    check('6  REAL: a company with nothing recorded says so, with no rows of zeros', (await page.locator('#engagementEmpty').innerText()) === 'No outreach, meeting, next step or note has been recorded for this company yet.' && (await page.locator('#companyEngagement [data-engagement]').count()) === 0);
    await open(page, O); shown = await rows(page);
    check('6  REAL: with only an open follow-up: it is the next step; attempts 0, the yes/no values "No", the rest "Unknown"', differences(shown, await expected(page, await truth(O))) === '' && shown.nextAction.value === 'first call' && shown.nextAction.link === `/followup-detail?id=${onlyOpen}` && shown.outreachAttempts.value === '0' && shown.quotationSent.value === 'No' && shown.quotationValue.value === 'Unknown' && shown.lastContactDate.value === 'Unknown');
    await send(token, 'PUT', 'notes-actions/action/update_status/', { action_id: onlyOpen, status: 'DONE', outcome: 'NOT_INTERESTED' });
    await go(page, `/company?id=${F}`); await settled(page); await open(page, O); shown = await rows(page);
    check('7  REAL: after the follow-up is finished, coming back shows the new values', shown.outreachAttempts.value === '1' && shown.responseStatus.value === 'Not interested' && shown.nextAction.value === 'Unknown' && differences(shown, await expected(page, await truth(O))) === '');

    // ================= existing data, read only =================
    for (const id of [26, 27].filter((c) => existing.includes(c))) {
      await open(page, id);
      const diff = differences(await rows(page), await expected(page, await truth(id)));
      check(`8  REAL, existing company #${id}: the card equals the server`, diff === '', diff || '20 rows');
    }

    await open(page, F);
    const inside = await page.evaluate(() => ['companyContactsRoot', 'opportunityScoringPanel', 'companyEngagementRoot', 'companyProfileRoot', 'companyEvidence', 'entityResolutionDetails', 'sourceCoverageGrid'].filter((id) => !document.getElementById('companyDemoSections').contains(document.getElementById(id))));
    check('8  REAL: every section below the header sits in the block that is hidden until a company loads, and all show for a real one', inside.length === 0 && (await page.locator('#opportunityScoringPanel').isVisible()) && (await page.locator('#companyProfile').isVisible()), inside.join(' '));

    // ================= switching, not found, invalid =================
    await open(page, F);
    const slow = async (r) => { await sleep(1500); await r.continue(); };
    await page.route(ENGAGEMENT, slow);
    await go(page, `/company?id=${N}`);
    const pending = { text: await card(page), rows: await page.locator('#companyEngagement [data-engagement]').count() };
    await settled(page);
    check('9  REAL: while another company loads it says "Loading engagement…" and never shows the previous company\'s values', /Loading engagement/.test(pending.text) && pending.rows === 0 && !/Needs 10 t/.test(pending.text));
    await page.unroute(ENGAGEMENT, slow);
    let first = true;
    const overtaken = async (r) => { if (first) { first = false; await sleep(1500); } await r.continue().catch(() => {}); };
    await page.route(ENGAGEMENT, overtaken);
    await go(page, `/company?id=${F}`); await go(page, `/company?id=${N}`); await page.waitForTimeout(2000); await settled(page);
    check('9  REAL: a slow answer for the company just left never replaces the current one', (await page.locator('#engagementEmpty').count()) === 1 && (await page.locator('#companyEngagement [data-engagement]').count()) === 0);
    await page.unroute(ENGAGEMENT, overtaken);
    await go(page, '/company?id=999999'); await page.waitForTimeout(900);
    const lower = ['#companyDemoSections', '#companyEngagement', '#companyProfile', '#opportunityScoringPanel', '#companyEvidence', '#entityResolutionDetails', '#sourceCoverageGrid'];
    const stillShown = []; for (const id of lower) if (await page.locator(id).isVisible()) stillShown.push(id);
    check('10 REAL: a company that does not exist: every section below the message is hidden (card, profile and samples), and no red error', stillShown.length === 0 && (await page.locator('.alert-danger').count()) === 0 && (await page.locator('#companyNotice').isVisible()), stillShown.join(' '));
    log.reads.length = 0;
    for (const bad of ['abc', '0', '1.5', '1%20OR%201=1']) await go(page, `/company?id=${bad}`);
    check('10 REAL: an invalid company link sends no engagement request', log.reads.length === 0 && (await page.locator('#companyEngagement').count()) === 0);

    // ================= SIM =================
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    const odd = (value, a = [], n = []) => ({ fieldKey: null, value, sourceActionIds: a, sourceNoteIds: n });
    const real = (await truth(F)).fields;
    const strange = Object.fromEntries(Object.keys(real).map((k) => [k, odd(null)]));
    Object.assign(strange, {
      firstOutreachDate: odd('not a date', [1]), lastContactChannel: odd('PIGEON', [1]), outreachAttempts: odd('many'), responseStatus: odd('SHRUG', [1, 2]), responseSentiment: odd('ECSTATIC'), meetingStatus: odd('LOST'),
      sampleRequested: odd('yes'), sampleSent: odd(null), quotationValue: odd({ amount: 'lots', currency: 'EUR' }, [1]), objection: odd({ secret: 'x' }, [], [1, 2]), nextAction: odd('<img src=x onerror=window.hacked=2>', [1], [2]),
    });
    delete strange.sampleFeedback;
    let answer = strange;
    const standIn = (r) => r.fulfill(sim(200, { status: true, message: 'Engagement summary fetched', data: { companyId: F, companyName: 'x', fields: answer } }));
    await page.route(ENGAGEMENT, standIn);
    await open(page, F); shown = await rows(page);
    const unknown = ['firstOutreachDate', 'lastContactChannel', 'outreachAttempts', 'responseStatus', 'responseSentiment', 'meetingStatus', 'sampleRequested', 'sampleSent', 'quotationValue', 'objection', 'sampleFeedback'];
    check('11 SIM: unrecognised codes, wrong types and a missing field read "Unknown" (never 0, "No" or raw data)', unknown.every((k) => shown[k]?.value === 'Unknown') && !/PIGEON|SHRUG|ECSTATIC|LOST|many|lots|secret|NaN|\[object/.test(await card(page)), unknown.filter((k) => shown[k]?.value !== 'Unknown').map((k) => `${k}=${shown[k]?.value}`).join(', '));
    check('11 SIM: several sources are counted, follow-ups and notes together; hostile text stays text', shown.responseStatus.source === 'From 2 follow-ups' && shown.objection.source === 'From 2 notes' && shown.nextAction.source === 'View follow-up · From a note' && shown.nextAction.value.startsWith('<img') && (await page.locator('#companyEngagement img').count()) === 0 && !(await page.evaluate(() => window.hacked)));
    answer = { ...Object.fromEntries(Object.keys(real).map((k) => [k, odd(null)])), outreachAttempts: odd(0), sampleRequested: odd(false), sampleSent: odd(false), quotationSent: odd(false) };
    await open(page, N); await open(page, F);
    check('11 SIM: zeros and "no" without any source count as nothing recorded', (await page.locator('#engagementEmpty').count()) === 1);
    await page.unroute(ENGAGEMENT, standIn);
    const failing = (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: engagement'] }));
    await page.route(ENGAGEMENT, failing);
    await open(page, N); await page.waitForSelector('#engagementRetry');
    check('12 SIM: a 500 stays inside the card, generic message and "Try again"; the rest of the page stays; raw server text never appears', /Something went wrong/.test(await card(page)) && !/no such table/.test(await page.content()) && (await page.locator('#companyProfile').count()) === 1 && (await page.locator('#companyHeader h1').count()) === 1);
    await page.unroute(ENGAGEMENT, failing);
    await page.click('#engagementRetry'); await settled(page);
    check('12 REAL: "Try again" then shows the real answer', (await page.locator('#engagementEmpty').count()) === 1);
    const dead = (r) => r.abort();
    await page.route(ENGAGEMENT, dead);
    await open(page, F); await page.waitForSelector('#engagementRetry');
    check('12 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await card(page)));
    await page.unroute(ENGAGEMENT, dead);
    check('13 REAL: the page sent nothing but reads', log.writes.length === 0, log.writes.join(', '));
    consoleAll.push(...log.console); await ctx.close();

    // ================= SALES =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, F);
    const salesDiff = differences(await rows(page), await expected(page, await truth(F)));
    check('14 REAL: SALES sees the same summary', salesDiff === '' && log.writes.length === 0, salesDiff);
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    for (const id of mine) { const r = await send(token, 'DELETE', `companies/company/delete/?company_id=${id}`); if (r.status === 200) console.log(`SWEEP deleted throwaway company #${id}`); }
  }

  const after = await snapshot(existing);
  check('15 every company, follow-up, note and engagement summary that existed before the run is IDENTICAL afterwards', JSON.stringify(after) === JSON.stringify(before), `${after.companies.length} companies, ${after.followups.length} follow-ups, ${after.notes.length} notes`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('16 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
