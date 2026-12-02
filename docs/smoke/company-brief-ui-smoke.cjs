// UI smoke test for the company page's "Opportunity brief" card (GET research/brief/get/). READ-ONLY: it signs in as ADMIN, MANAGER
// and SALES and lets nothing but reads reach the server (the "score" and "dismiss" requests used to check re-reading are answered by
// a stand-in).
//  REAL = against the actual backend. READ_ID (default 50) has a score and waiting suggestions; companies with filled facts and with
//         contacts are found from the server.
//  SIM  = a labelled stand-in for the brief, shaped like the server's own answers: it proves UI logic, NOT the server.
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
const BRIEF = '**/api/v1/research/brief/get/**';
const stopped = []; const consoleAll = []; const errors = [];
let token = '';
const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;

async function session(browser, email, password) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/api/v1/**', (route) => {
    const r = route.request(); const path = new URL(r.url()).pathname;
    if (r.method() === 'GET' || /\/auth\/(login|refresh|logout)\/$/.test(path)) return route.continue();
    stopped.push(`${r.method()} ${path}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  const log = { briefs: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/api/v1/research/brief/get/') log.briefs.push({ method: r.method(), params: Object.fromEntries(u.searchParams), auth: r.headers().authorization?.startsWith('Bearer ') });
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
const settled = (page) => page.waitForFunction(() => { const e = document.getElementById('companyBrief'); return e && !/Loading brief/.test(e.textContent); }, null, { timeout: 15000 });
const open = async (page, id) => { await go(page, '/settings'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 10000 }); await settled(page); await page.waitForTimeout(300); };
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const n = (page, selector) => page.locator(selector).count();
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const facts = (page) => page.$$eval('#companyBriefFacts [data-field-key]', (list) => list.map((c) => ({
  key: c.dataset.fieldKey, label: c.querySelector('.field-label').textContent, value: c.querySelector('.field-value').innerText.trim(),
  status: c.querySelector('.profile-status')?.innerText.trim() || '', foot: [...c.querySelectorAll('.profile-note')].map((e) => e.textContent).join(' '),
})));
const STATUS = { VERIFIED: 'Verified', USER_PROVIDED: 'User-provided', INFERRED: 'Inferred', UNVERIFIED: 'Unverified', CONFLICTING: 'Conflicting' };
const ROLE_CHECK = (shown, text_) => shown.toLowerCase().includes(String(text_).toLowerCase());
const empty = (v) => v === null || v === '' || (Array.isArray(v) && !v.length);

// Compares the card with the server's brief. Returns the differences.
async function differences(page, brief) {
  const out = [];
  const shown = await facts(page);
  if (shown.map((f) => f.key).join() !== brief.facts.map((f) => f.fieldKey).join()) out.push(`facts shown: ${shown.map((f) => f.key)}`);
  for (const fact of brief.facts) {
    const row = shown.find((f) => f.key === fact.fieldKey);
    if (!row) continue;
    if (row.label !== fact.label) out.push(`${fact.fieldKey} label ${row.label}`);
    if (empty(fact.value)) { if (row.value !== 'Unknown') out.push(`${fact.fieldKey} value "${row.value}" for nothing`); }
    else if (fact.fieldKey === 'company.country') { if (!row.value.includes(new Intl.DisplayNames(['en'], { type: 'region' }).of(fact.value))) out.push(`country ${row.value}`); }
    else if (![].concat(fact.value).every((v) => ROLE_CHECK(row.value, v))) out.push(`${fact.fieldKey} value "${row.value}"`);
    const status = fact.verificationStatus ? STATUS[fact.verificationStatus] : empty(fact.value) ? '' : 'Unknown';
    if (row.status !== status) out.push(`${fact.fieldKey} status "${row.status}" expected "${status}"`);
    if (fact.claimCount > 0 && !row.foot.includes(`${fact.claimCount} claim`)) out.push(`${fact.fieldKey} claim count: ${row.foot}`);
  }
  if ((await text(page, '#companyBriefNote')) !== brief.note) out.push('note');
  if ((await n(page, '#companyBriefRecommendations li')) !== brief.opportunities.length) out.push('recommendation count');
  if (!brief.opportunities.length && !/No product recommendation is stored/.test(await text(page, '#companyBriefRecommendations'))) out.push('recommendation empty message');
  const suggested = await page.$$eval('#companyBriefSuggestions [data-brief-suggestion]', (l) => l.map((e) => [Number(e.dataset.briefSuggestion), e.firstElementChild.textContent]));
  if (JSON.stringify(suggested) !== JSON.stringify(brief.suggestions.map((s) => [s.suggestionId, s.title]))) out.push(`suggestions ${JSON.stringify(suggested)}`);
  if (!brief.suggestions.length && !/No suggestion is waiting/.test(await text(page, '#companyBriefSuggestions'))) out.push('suggestion empty message');
  const people = await page.$$eval('#companyBriefContacts [data-brief-contact]', (l) => l.map((e) => [Number(e.dataset.briefContact), e.querySelector('a').textContent, e.querySelector('a').getAttribute('href')]));
  if (JSON.stringify(people) !== JSON.stringify(brief.keyContacts.map((c) => [c.contactId, c.fullName, `/contact-detail?id=${c.contactId}`]))) out.push(`contacts ${JSON.stringify(people)}`);
  if (!brief.keyContacts.length && !/No contact to show/.test(await text(page, '#companyBriefContacts'))) out.push('contact empty message');
  const score = await text(page, '#companyBriefScore');
  const wanted = brief.score ? (brief.score.overallScore === null ? 'No overall score' : `${brief.score.overallScore} / 100`) : 'Not scored yet.';
  if (!score.startsWith(wanted)) out.push(`score "${score}" expected "${wanted}"`);
  const counts = `${brief.openConflicts} open conflict${brief.openConflicts === 1 ? '' : 's'} · ${brief.openGaps} open research gap${brief.openGaps === 1 ? '' : 's'}`;
  if ((await text(page, '#companyBriefOpen')) !== counts) out.push(`counts "${await text(page, '#companyBriefOpen')}"`);
  return out;
}

const ok = (data, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error: [error] }) });
const fact = (fieldKey, value, verificationStatus = null, claimCount = 0) => ({ fieldKey, label: `Label ${fieldKey}`, value, verificationStatus, confidence: null, claimCount });
const hostile = '<img src=x onerror="window.__xss=1">';
const sim = {
  companyId: R, companyName: 'Sim', identityConfidence: 50, note: 'Stand-in note.',
  facts: [
    fact('company.business_model', 'Brand owner', 'VERIFIED', 1), fact('product.primary_product_category', ['Bags', 'Caps'], 'INFERRED', 2),
    fact('company.country', 'DE', 'USER_PROVIDED', 1), fact('events.buying_trigger', hostile, 'MAGIC', 1),
    fact('opportunity.recommended_sales_angle', null, 'CONFLICTING', 2), fact('opportunity.key_customer_pain_point', null),
  ],
  score: { scoreId: 5, overallScore: null, priorityTier: 'URGENT', configVersion: 3, computedAt: '2026-12-01T10:00:00Z' },
  opportunities: [
    { kind: 'TOP_OPPORTUNITY', rank: 1, title: 'Canvas bags', rationale: `${'why '.repeat(120)}END`, gapDescription: null, verificationStatus: 'INFERRED', claimCount: 1, label: 'Recommendation' },
    { kind: 'WHITE_SPACE', rank: null, title: hostile, rationale: hostile, gapDescription: 'x'.repeat(260), verificationStatus: 'INFERRED', claimCount: 0, label: 'Recommendation' },
    { kind: 'SOMETHING', rank: null, title: '', rationale: '', gapDescription: null, verificationStatus: 'NOPE', claimCount: null, label: 'Recommendation' },
  ],
  suggestions: [{ suggestionId: 1, suggestionType: 'NEXT_ACTION', title: 'Call them', priorityHint: 'HIGH', confidence: null, verificationStatus: 'INFERRED', label: 'Recommendation' },
    { suggestionId: 2, suggestionType: 'ODD', title: '', priorityHint: null, confidence: null, verificationStatus: null, label: 'Recommendation' }],
  keyContacts: [{ contactId: 9001, fullName: hostile, jobTitle: null, buyingRole: null }],
  openConflicts: 1, openGaps: 1,
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const companies = (await get('companies/company/get_all/?limit=100')).data;
  const briefs = new Map();
  for (const c of companies) briefs.set(c.companyId, await get(`research/brief/get/?company_id=${c.companyId}`));
  const filled = [...briefs.values()].filter((b) => b.companyId !== R).sort((a, b) => b.facts.filter((f) => !empty(f.value)).length - a.facts.filter((f) => !empty(f.value)).length)[0];
  const peopled = [...briefs.values()].sort((a, b) => b.keyContacts.length - a.keyContacts.length)[0];
  const bare = [...briefs.values()].find((b) => !b.score && !b.suggestions.length && !b.keyContacts.length);
  const everyone = [];
  for (let p = 1; ; p += 1) { const d = await get(`companies/contact/get_all/?company_id=${peopled.companyId}&limit=100&page_num=${p}`); everyone.push(...d.data); if (p >= d.totalPage) break; }
  console.log(`INFO  #${R} brief; most filled facts #${filled.companyId}; most contacts #${peopled.companyId} (${everyone.length}, do-not-contact ${everyone.filter((c) => c.doNotContact).length}); bare #${bare?.companyId}`);
  const browser = await chromium.launch();

  // ================= REAL: MANAGER =================
  let { ctx, page, log } = await session(browser, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  log.briefs.length = 0;
  await open(page, R);
  check(`1  REAL: opening the company sends ONE GET research/brief/get/?company_id=${R} with a bearer`, log.briefs.length === 1 && log.briefs[0].method === 'GET' && JSON.stringify(log.briefs[0].params) === JSON.stringify({ company_id: String(R) }) && log.briefs[0].auth, JSON.stringify(log.briefs.map((b) => b.params)));
  let card = await text(page, '#companyBrief');
  check('2  REAL: titled "Opportunity brief" (not "AI"), with the server\'s note that no model wrote it', /^Opportunity brief/.test(card) && !/AI opportunity brief/.test(card) && /No model wrote this text/.test(card));
  let diff = await differences(page, briefs.get(R));
  check(`3  REAL: #${R}: six facts, recommendations, suggestions, contacts, score and counts as the server sends them`, diff.length === 0, diff.join(' | '));
  const place = await page.evaluate(() => { const s = document.getElementById('companyBriefRoot'); return { inside: document.getElementById('companySections').contains(s), visible: s.offsetHeight > 0 }; });
  check('4  REAL: the card sits inside the company sections, with no button of its own except opening long text', place.inside && place.visible && (await n(page, '#companyBrief button:not(.brief-more)')) === 0, JSON.stringify(place));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/brief-page-1440.png`, clip: await page.locator('#companyBrief').evaluate((e) => { const row = e.closest('.row.g-3').getBoundingClientRect(); return { x: row.x, y: row.y + window.scrollY, width: row.width, height: row.height }; }), fullPage: true });
  for (const width of [1440, 1200, 992, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(350);
    const inside = await page.$$eval('#companyBrief .field-value, #companyBrief .field-label, #companyBrief .brief-item, #companyBrief .pill', (els) => els.every((e) => { const c = document.getElementById('companyBrief').getBoundingClientRect(); const b = e.getBoundingClientRect(); return b.left >= c.left - 1 && b.right <= c.right + 1; }));
    check(`5  REAL: at ${width} wide everything stays inside the card and the page does not scroll sideways`, inside && (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
    if (SHOTS && width === 390) await page.locator('#companyBrief').screenshot({ path: `${SHOTS}/brief-390.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, filled.companyId); diff = await differences(page, filled);
  check(`6  REAL: #${filled.companyId} (the other company with the most facts filled): matches the server`, diff.length === 0, diff.join(' | '));
  await open(page, peopled.companyId); diff = await differences(page, peopled);
  card = await text(page, '#companyBrief');
  const hidden = everyone.filter((c) => c.doNotContact);
  const shownIds = await page.$$eval('#companyBrief [data-brief-contact]', (l) => l.map((e) => Number(e.dataset.briefContact)));
  check(`7  REAL: #${peopled.companyId}: at most 5 contacts, none marked Do not contact, no email or phone in the brief`, diff.length === 0 && shownIds.length <= 5 && hidden.every((c) => !shownIds.includes(c.contactId)) && everyone.every((c) => (!c.email || !card.includes(c.email)) && (!c.phone || !card.includes(c.phone))), diff.join(' | ') || `${shownIds.length} shown, ${hidden.length} do-not-contact`);
  if (shownIds.length) {
    await page.click(`#companyBrief [data-brief-contact="${shownIds[0]}"] a`); await page.waitForTimeout(700);
    check('8  REAL: a contact name opens that contact', page.url().endsWith(`/contact-detail?id=${shownIds[0]}`), page.url());
  } else check('8  REAL: a contact name opens that contact', false, 'no contact to click');
  if (bare) {
    await open(page, bare.companyId); diff = await differences(page, bare);
    check(`9  REAL: #${bare.companyId} with nothing stored says so everywhere ("Not scored yet.", no suggestion, no contact)`, diff.length === 0, diff.join(' | '));
  }
  await go(page, '/settings'); await go(page, '/company?id=999999'); await page.waitForSelector('#companyNotice'); await page.waitForTimeout(500);
  check('10 REAL: a company that does not exist: the card stays hidden with the other sections, no error box', (await page.locator('#companyBrief').isHidden()) && (await n(page, '.page .alert-danger:visible')) === 0);
  log.briefs.length = 0;
  await go(page, '/settings'); await go(page, '/company?id=abc'); await page.waitForSelector('#companyNotice'); await page.waitForTimeout(400);
  check('10 REAL: an invalid link asks for no brief', log.briefs.length === 0);

  // ================= SIM =================
  await page.route(BRIEF, (route) => route.fulfill(ok(sim)));
  await open(page, R);
  let shown = await facts(page);
  const of = (key) => shown.find((f) => f.key === key);
  check('11 SIM: facts: text, a list, a country name; an unknown status reads "Unknown"; a conflict with no value reads "Unknown" + "Conflicting"; nothing known has no status', of('company.business_model').value === 'Brand owner' && /Bags\s+Caps/.test(of('product.primary_product_category').value) && /Germany/.test(of('company.country').value) && of('events.buying_trigger').status === 'Unknown' && of('opportunity.recommended_sales_angle').value === 'Unknown' && of('opportunity.recommended_sales_angle').status === 'Conflicting' && of('opportunity.key_customer_pain_point').status === '', JSON.stringify(shown.map((f) => [f.value, f.status])));
  let part = await text(page, '#companyBriefRecommendations');
  check('12 SIM: recommendations: "Top opportunity 1", "White space", an unknown kind "Unknown"; status, evidence counts, gap', /Recommendations, not confirmed buyer interest/.test(part) && /Top opportunity 1: Canvas bags/.test(part) && /1 evidence entry/.test(part) && /White space: <img/.test(part) && /0 evidence entries/.test(part) && /Gap: xxx/.test(part) && /Unknown: Unknown/.test(part) && /Evidence count unknown/.test(part), part.slice(0, 160));
  check('12 SIM: a long reason is shortened and can be opened', !/why END/.test(part) && (await page.click('#companyBriefRecommendations li:first-child .brief-more'), /why END/.test(await text(page, '#companyBriefRecommendations'))));
  check('13 SIM: hostile text is shown as text; nothing injected, nothing run', (await n(page, '#companyBrief img')) === 0 && (await page.evaluate(() => window.__xss)) === undefined);
  part = await text(page, '#companyBriefSuggestions');
  check('14 SIM: suggestions: type, priority, "Untitled suggestion", unknown type reads "Unknown"', /Call them Next action High priority Inferred/.test(part) && /Untitled suggestion Unknown Unknown/.test(part), part);
  check('14 SIM: no overall score: "No overall score · Priority unknown · setup version 3"; "1 open conflict · 1 open research gap"; a contact without a role reads "Unknown"', /^No overall score · Priority unknown · setup version 3/.test(await text(page, '#companyBriefScore')) && (await text(page, '#companyBriefOpen')) === '1 open conflict · 1 open research gap' && / Unknown$/.test(await text(page, '#companyBriefContacts')));
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(350);
    check(`15 SIM: long unbroken text wraps at ${width} wide`, (await sideways(page)) <= 0, `overflow ${await sideways(page)}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.unroute(BRIEF);
  await page.route(BRIEF, (route) => route.fulfill(ok({ ...sim, facts: null, opportunities: null, suggestions: undefined, keyContacts: {}, score: undefined, openConflicts: null, openGaps: -1, note: '' })));
  await open(page, R);
  card = await text(page, '#companyBrief');
  check('16 SIM: parts the server leaves out or garbles read "Unknown", never "none" or 0', !/No product recommendation|No suggestion is waiting|No contact to show|Not scored yet|\b0 open/.test(card) && /Unknown number of open conflicts · Unknown number of open research gaps/.test(card) && (card.match(/Unknown/g) || []).length >= 6, card.slice(0, 200));
  await page.unroute(BRIEF);
  await page.route(BRIEF, async (route) => { await sleep(1500); await route.fulfill(ok(sim)); });
  await go(page, '/settings'); await go(page, `/company?id=${R}`); await page.waitForSelector('#companyBrief', { state: 'attached' });
  check('17 SIM: while loading it says so and shows nothing else', /Loading brief/.test(await page.locator('#companyBrief').textContent()) && (await n(page, '#companyBriefFacts')) === 0);
  await settled(page);
  await go(page, `/company?id=${peopled.companyId}`); await page.waitForTimeout(300);
  check('17 SIM: moving to another company never shows the previous brief while loading', (await n(page, '#companyBriefFacts')) === 0);
  await settled(page); await page.unroute(BRIEF);
  await page.route(BRIEF, (route) => route.fulfill(fail(500, 'Server Error', "Field 'company_id' expected a number but got 'abc'.")));
  await open(page, R);
  check('18 SIM: a server error: general message and "Try again", never the raw text; the other sections still work', /Something went wrong/.test(await text(page, '#companyBrief')) && !/expected a number/.test(await page.content()) && (await n(page, '#companyBrief .section-retry')) === 1 && (await n(page, '#companyScore')) === 1);
  await page.unroute(BRIEF);
  await page.click('#companyBrief .section-retry'); await settled(page); await page.waitForTimeout(300);
  diff = await differences(page, briefs.get(R));
  check('18 REAL: "Try again" then shows the server\'s brief', diff.length === 0, diff.join(' | '));
  await page.route(BRIEF, (route) => route.abort()); await open(page, R);
  check('19 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await text(page, '#companyBrief')));
  await page.unroute(BRIEF);
  await page.route(BRIEF, (route) => route.fulfill(fail(404, 'Company not found', 'Company not found'))); await open(page, R);
  check('19 SIM: a 404 for the brief is a quiet "company was not found"', /This company was not found/.test(await text(page, '#companyBrief')) && (await n(page, '#companyBrief .alert-danger')) === 0);
  await page.unroute(BRIEF);

  // ================= the brief is read again after a score or a suggestion decision (both requests answered by a stand-in) =================
  const SCORE = '**/api/v1/scoring/score/create/**';
  let standIns = 0;
  await page.route(SCORE, (route) => { standIns += 1; return route.fulfill(ok({ scoreId: 999 }, 201)); });
  await open(page, R);
  await page.waitForSelector('#companyScoreStart:not([disabled])', { timeout: 15000 });
  log.briefs.length = 0;
  await page.click('#companyScoreStart'); await page.click('#scoreYes'); await page.waitForSelector('#companyScoreSaved'); await page.waitForTimeout(900);
  check('20 SIM: after a score is saved the brief is read again, once', standIns === 1 && log.briefs.length === 1, `${log.briefs.length} read(s)`);
  await page.unroute(SCORE);
  const DISMISS = '**/api/v1/notes-actions/suggestion/dismiss/**';
  let dismissed = 0;
  await page.route(DISMISS, (route) => { dismissed += 1; return route.fulfill(ok({ suggestionId: 1, state: 'DISMISSED' })); });
  await open(page, R);
  await page.waitForSelector('#companySuggestions .suggestion-dismiss', { timeout: 15000 });
  log.briefs.length = 0;
  await page.locator('#companySuggestions .suggestion-dismiss').first().click();
  await page.fill('#suggestionReason', 'stand-in only'); await page.click('#companySuggestions form[data-decision] button[type="submit"]'); await page.waitForTimeout(1500);
  check('20 SIM: after a suggestion is decided the brief is read again, once', dismissed === 1 && log.briefs.length === 1, `${dismissed} stand-in, ${log.briefs.length} read(s)`);
  await page.unroute(DISMISS);
  await ctx.close();

  // ================= REAL: SALES and ADMIN =================
  for (const [role, email, password] of [['SALES', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD], ['ADMIN', E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD]]) {
    await sleep(14000);
    ({ ctx, page } = await session(browser, email, password));
    await open(page, R); diff = await differences(page, briefs.get(R));
    check(`21 REAL: ${role} sees the same brief`, diff.length === 0, diff.join(' | '));
    await ctx.close();
  }

  const after = await get(`research/brief/get/?company_id=${R}`);
  check('22 nothing but reads reached the server, and the brief is unchanged', stopped.length === 0 && JSON.stringify(after) === JSON.stringify(briefs.get(R)), stopped.join(', '));
  const secrets = [E.TP_ADMIN_PASSWORD, E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].filter(Boolean);
  check('23 no page errors, and the console never printed a password or token', errors.length === 0 && !consoleAll.some((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || secrets.some((s) => l.includes(s))), errors.join(' | '));
  await Promise.race([browser.close(), sleep(15000)]);
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
