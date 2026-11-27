// UI smoke test for the conflicts on the company page (GET evidence/conflict/get_all/, PUT evidence/conflict/resolve/).
// A DECISION CANNOT BE UNDONE. Every resolve request from the browser is BLOCKED, except at most ONE real one, and only when
// DECIDE="<conflictId>:<claimId>" is set with the owner's approval: it must carry exactly that choice. Without DECIDE nothing real is
// sent. SIM = labelled stand-in answers (they never reach the server): UI logic only, NOT the server. READ_ID (default 50) is the
// company with real conflicts. ADMIN is not used.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const R = Number(E.READ_ID || 50);
const [DID, DCLAIM] = (E.DECIDE || '').split(':').map(Number);
const NOTE = 'Test approved by the owner: the fuller address.';
const SCRATCH = E.TP_SCRATCH || '/tmp';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/evidence/conflict/get_all/**';
const RESOLVE = '**/api/v1/evidence/conflict/resolve/**';
const CLAIMS = '**/api/v1/evidence/claim/get_all/**';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let token = null;
const send = async (method, path, body) => { const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
const get = async (path) => (await send('GET', path)).json.data;
const all = async (path) => { const rows = []; for (let page = 1; ; page += 1) { const d = await get(`${path}${path.includes('?') ? '&' : '?'}limit=100&page_num=${page}`); rows.push(...d.data); if (page >= d.totalPage) return rows; } };
const snapshot = async () => ({
  companies: await all('companies/company/get_all/?sort_by=companyId&sort_order=asc'),
  claims: await all('evidence/claim/get_all/?sort_by=claimId&sort_order=asc'),
  conflicts: await all('evidence/conflict/get_all/'),
  profile: (await get(`profile/get/?company_id=${R}`)).modules.flatMap((m) => m.fields),
});
function track(page) {
  const log = { reads: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/') || u.pathname.includes('/auth/')) return; if (r.method() === 'GET') log.reads.push({ path: u.pathname.replace('/api/v1/', ''), params: Object.fromEntries(u.searchParams) }); else log.writes.push({ method: r.method(), path: u.pathname.replace('/api/v1/', ''), query: u.search, body: r.postDataJSON() }); });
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
const open = async (page, id) => { await go(page, '/dashboard'); await go(page, `/company?id=${id}`); await page.waitForSelector('#companyHeader h1', { timeout: 8000 }); await page.waitForFunction(() => { const e = document.getElementById('companyEvidence'); return e && !/Loading/.test(e.textContent); }, null, { timeout: 15000 }); await page.waitForTimeout(500); };
const text = (page, selector) => page.locator(selector).innerText();
const n = (page, selector) => page.locator(selector).count();
const openIds = (page) => page.$$eval('#evidenceConflicts [data-conflict]', (l) => l.map((e) => Number(e.dataset.conflict)));
const sameInstant = (page, selector) => page.evaluate((s) => { const b = document.querySelector(s); b.click(); b.click(); b.click(); }, selector);
// Waits for the profile card to have been read again.
const settled = async (page) => { await page.waitForTimeout(1500); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const manager = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = manager.data.accessToken;
  const before = await snapshot();
  const ofR = before.conflicts.filter((c) => c.companyId === R);
  const openNow = ofR.filter((c) => c.status === 'OPEN');
  console.log(`INFO  #${R}: ${openNow.length} open conflicts (${openNow.map((c) => c.conflictId).join(',')}), ${ofR.length - openNow.length} decided; real decision: ${DID ? `conflict ${DID}, claim ${DCLAIM}` : 'none'}`);
  const claimsFor = (cid, claims = before.claims) => claims.filter((c) => c.conflictSetId === cid && c.supersededById === null);

  let allowed = Boolean(DID); const real = []; const blocked = [];
  const guard = async (ctx) => ctx.route(RESOLVE, async (route) => {
    const r = route.request(); const body = r.postDataJSON();
    if (allowed && r.method() === 'PUT' && new URL(r.url()).search === '' && same(body, { conflict_id: DID, claim_id: DCLAIM, note: NOTE })) { allowed = false; real.push(body); await route.continue(); return; }
    blocked.push(body); await route.abort();
  });

  // ================= MANAGER =================
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await guard(ctx); let page = await ctx.newPage(); let log = track(page);
  await sleep(6000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  log.reads.length = 0; await open(page, R);
  const listReads = log.reads.filter((r) => r.path === 'evidence/conflict/get_all/');
  check('1  REAL: one conflict read, always with this company id and 100 per page', listReads.length === 1 && same(listReads[0].params, { company_id: String(R), page_num: '1', limit: '100' }), JSON.stringify(listReads.map((r) => r.params)));
  check('2  REAL: the open conflicts shown are exactly the server\'s, with the right count in the heading', same(await openIds(page), openNow.map((c) => c.conflictId)) && (await text(page, '#evidenceConflicts > b')).startsWith(`${openNow.length} field`), (await openIds(page)).join(','));
  const wrong = [];
  for (const conflict of openNow) {
    const box = page.locator(`[data-conflict="${conflict.conflictId}"]`); const t = await box.innerText();
    const shown = await box.locator('[data-competing]').evaluateAll((l) => l.map((e) => [Number(e.dataset.competing), e.querySelector('.claim-source a')?.getAttribute('href') || null]));
    const want = claimsFor(conflict.conflictId);
    if (!t.includes(conflict.fieldLabel) || !same(shown.map((s) => s[0]).sort(), want.map((c) => c.claimId).sort()) || !want.every((c) => [].concat(c.value).every((v) => t.includes(String(v)))) || !shown.every(([id, href]) => href === (want.find((c) => c.claimId === id).sourceUrl || null))) wrong.push(conflict.conflictId);
  }
  check('3  REAL: each lists its field, competing values and their source links as the server holds them', openNow.length > 0 && wrong.length === 0, wrong.join(','));
  check('4  REAL: a manager has a "Decide" button on each, and nothing else claims it cannot be done', (await n(page, '#evidenceConflicts [data-decide]:enabled')) === openNow.length && !/not possible/.test(await text(page, '#companyEvidence')) && /One at a time/.test(await text(page, '#conflictWho')));
  await page.locator('#evidenceConflicts').screenshot({ path: `${SCRATCH}/conflicts-open.png` });

  const target = openNow.find((c) => c.conflictId === DID) || openNow[0];
  const choices = claimsFor(target.conflictId);
  await page.click(`[data-decide="${target.conflictId}"]`);
  check('5  REAL: "Decide" opens a form with every competing value and "leave unresolved", nothing chosen, a warning that it cannot be undone, and sends nothing', same(await page.$$eval('#conflictForm [data-choice]', (l) => l.map((e) => Number(e.dataset.choice))), choices.map((c) => c.claimId)) && (await n(page, '#conflictUnresolved')) === 1 && (await n(page, '#conflictForm input:checked')) === 0 && /cannot be undone/.test(await text(page, '#conflictWarning')) && log.writes.length === 0);
  check('5  REAL: while it is open the other "Decide" buttons wait', (await n(page, '#evidenceConflicts [data-decide]:disabled')) === openNow.length);
  await page.click('#conflictSave'); await page.waitForSelector('#conflictChoiceError');
  check('6  REAL: saving with nothing filled asks for a choice and a reason', /Choose a value/.test(await text(page, '#conflictChoiceError')) && /Say why/.test(await text(page, '#conflictNoteError')));
  await page.check(`#conflictClaim${choices[0].claimId}`); await page.fill('#conflictNote', '   '); await page.click('#conflictSave'); await page.waitForTimeout(250);
  check('6  REAL: a reason of spaces is refused', /Say why/.test(await text(page, '#conflictNoteError')) && (await n(page, '#conflictChoiceError')) === 0);
  await page.fill('#conflictNote', 'n'.repeat(5001)); await page.click('#conflictSave'); await page.waitForTimeout(250);
  check('6  REAL: a reason over 5,000 characters is refused', /5,000/.test(await text(page, '#conflictNoteError')) && log.writes.length === 0);
  await page.locator('#conflictForm').screenshot({ path: `${SCRATCH}/conflicts-form.png` });
  await page.click('#conflictCancel');
  check('7  REAL: "Cancel" closes it', (await n(page, '#conflictForm')) === 0 && (await n(page, '[data-decide]:enabled')) === openNow.length);
  await page.click(`[data-decide="${target.conflictId}"]`);
  check('7  REAL: opening again starts empty', (await n(page, '#conflictForm input:checked')) === 0 && (await page.inputValue('#conflictNote')) === '');
  await page.focus('#conflictNote'); await page.keyboard.press('Escape');
  check('7  REAL: Escape closes it too; nothing was sent in all of this', (await n(page, '#conflictForm')) === 0 && log.writes.length === 0 && blocked.length === 0);
  await page.click(`[data-conflict-field="${target.fieldKey}"]`);
  check('8  REAL: "Show evidence" filters the evidence to that field', (await page.inputValue('#evidenceField')) === target.fieldKey && (await n(page, '#evidenceList > li')) >= 2);
  await page.selectOption('#evidenceField', '');
  await page.setViewportSize({ width: 375, height: 800 }); await page.click(`[data-decide="${target.conflictId}"]`); await page.waitForTimeout(900);
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, width: window.innerWidth, right: Math.round(document.getElementById('conflictForm').getBoundingClientRect().right) }));
  await page.locator('#conflictForm').screenshot({ path: `${SCRATCH}/conflicts-mobile.png` });
  check('9  REAL: at 375px the open form fits and the page does not scroll sideways', fit.page <= fit.width && fit.right <= fit.width, JSON.stringify(fit));
  await page.click('#conflictCancel'); await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);

  // ================= the one real decision =================
  if (DID) {
    const chosen = before.claims.find((c) => c.claimId === DCLAIM);
    if (!openNow.some((c) => c.conflictId === DID) || chosen?.conflictSetId !== DID) throw new Error('the approved conflict is not open or the claim is not one of its values');
    const fieldBefore = before.profile.find((f) => f.fieldKey === chosen.fieldKey);
    check('10 REAL: before: the profile shows no value for the field and marks the conflict', fieldBefore.value === null && fieldBefore.hasConflict === true && (await n(page, `#companyProfile [data-field-key="${chosen.fieldKey}"] .badge.text-bg-danger`)) === 1);
    await page.click(`[data-decide="${DID}"]`); await page.check(`#conflictClaim${DCLAIM}`); await page.fill('#conflictNote', `  ${NOTE}  `);
    log.reads.length = 0; log.writes.length = 0;
    await sameInstant(page, '#conflictSave');
    await page.waitForSelector('#conflictSaved', { timeout: 10000 }); await settled(page);
    check('11 REAL: three same-instant clicks send exactly ONE request, in the body, with the trimmed reason and the chosen claim', real.length === 1 && blocked.length === 0 && log.writes.length === 1 && same(log.writes[0], { method: 'PUT', path: 'evidence/conflict/resolve/', query: '', body: { conflict_id: DID, claim_id: DCLAIM, note: NOTE } }), JSON.stringify(log.writes));
    const now = await snapshot(); const decided = now.conflicts.find((c) => c.conflictId === DID);
    check('12 REAL: the server now holds it as RESOLVED, with that claim, the reason, the manager and a time', decided.status === 'RESOLVED' && decided.selectedClaimId === DCLAIM && decided.resolutionNote === NOTE && decided.resolvedById === manager.data.user.userId && Boolean(decided.resolvedAt), `${decided.status} claim ${decided.selectedClaimId} by ${decided.resolvedById}`);
    const field = now.profile.find((f) => f.fieldKey === chosen.fieldKey);
    check('12 REAL: the profile field now has the chosen value and no conflict', same(field.value, chosen.value) && field.hasConflict === false, `${JSON.stringify(field.value)} status ${field.verificationStatus} claims ${field.claimCount}`);
    const changedFields = now.profile.filter((f) => !same(f, before.profile.find((x) => x.fieldKey === f.fieldKey))).map((f) => f.fieldKey);
    const changedClaims = now.claims.filter((c) => !same(c, before.claims.find((x) => x.claimId === c.claimId)));
    check('13 REAL: no other conflict, profile field or claim of another conflict changed; no claim was added or removed', now.conflicts.filter((c) => c.conflictId !== DID).every((c) => same(c, before.conflicts.find((x) => x.conflictId === c.conflictId))) && changedFields.every((k) => k === chosen.fieldKey) && now.claims.length === before.claims.length && changedClaims.every((c) => c.conflictSetId === DID), `fields ${changedFields.join(',')}; claims changed ${changedClaims.map((c) => c.claimId).join(',') || 'none'}`);
    for (const c of changedClaims) { const old = before.claims.find((x) => x.claimId === c.claimId); console.log(`INFO  claim ${c.claimId}: ${Object.keys(c).filter((k) => !same(c[k], old[k])).map((k) => `${k} ${JSON.stringify(old[k])} -> ${JSON.stringify(c[k])}`).join('; ')}`); }
    const otherCompanies = now.companies.filter((c) => !same(c, before.companies.find((x) => x.companyId === c.companyId)));
    check('13 REAL: no other company changed', now.companies.length === before.companies.length && otherCompanies.every((c) => c.companyId === R), otherCompanies.map((c) => `#${c.companyId}`).join(',') || 'no company record changed');
    check('14 REAL: the screen says so and re-read the list, claims and profile once each', /your choice is saved/.test(await text(page, '#conflictSaved')) && count(log, 'evidence/conflict/get_all/') === 1 && count(log, 'profile/get/') === 1 && count(log, 'evidence/claim/get_all/') === Math.ceil(now.claims.filter((c) => c.companyId === R).length / 100), `conflicts ${count(log, 'evidence/conflict/get_all/')}, profile ${count(log, 'profile/get/')}, claims ${count(log, 'evidence/claim/get_all/')}`);
    check('14 REAL: one open conflict fewer, no form left', same(await openIds(page), openNow.filter((c) => c.conflictId !== DID).map((c) => c.conflictId)) && (await n(page, '#conflictForm')) === 0);
    const card = await text(page, `#companyProfile [data-field-key="${chosen.fieldKey}"]`);
    check('15 REAL: without reloading, the profile shows the chosen value and no conflict mark', card.includes(String(chosen.value)) && !/Open conflict/.test(card), card.replace(/\n/g, ' | '));
    await page.click('#conflictsDecided summary');
    const entry = await text(page, `[data-decided="${DID}"]`);
    check('16 REAL: "Decided conflicts" shows the field, "Resolved", the chosen value, the reason and "by you"', entry.includes(decided.fieldLabel) && /Resolved/i.test(entry) && entry.includes(String(chosen.value)) && entry.includes(NOTE) && /by you/.test(entry), entry.replace(/\n/g, ' | '));
    await page.selectOption('#evidenceField', chosen.fieldKey);
    check('16 REAL: the evidence marks the chosen entry, and none of that field is in an open conflict', /Chosen in the conflict/i.test(await text(page, `#evidenceList > li[data-claim="${DCLAIM}"]`)) && (await n(page, '#evidenceList .pill-red')) === 0);
    await page.locator('#companyEvidence').screenshot({ path: `${SCRATCH}/conflicts-decided.png` });
    await open(page, R);
    check('17 REAL: after opening the page again it is the same', (await openIds(page)).length === openNow.length - 1 && (await n(page, `[data-decided="${DID}"]`)) === 1 && (await n(page, '#conflictSaved')) === 0);
    const again = await send('PUT', 'evidence/conflict/resolve/', { conflict_id: DID, claim_id: DCLAIM, note: NOTE });
    const unchanged = (await all('evidence/conflict/get_all/')).find((c) => c.conflictId === DID);
    check('18 REAL: sending the same decision again is refused (409) and changes nothing', again.status === 409 && same(unchanged, decided), `HTTP ${again.status} ${again.json.message}`);
  }

  // ================= SIM =================
  const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data }) });
  const rows = (list) => ok({ presentPage: 1, totalPage: 1, totalCount: list.length, data: list });
  const fail = (status, message, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message, error }) });
  const claim = { companyId: R, fieldDefinitionId: 1, fieldKey: 'x.y', fieldLabel: 'Sim field', value: 'first value', sourceType: 'NEWS_PRESS', sourceTitle: 't', sourceUrl: 'https://example.com/a', sourcePublisher: 'example.com', sourceDate: null, retrievedAt: null, complianceStatus: null, supportingEvidence: '', confidence: null, verificationStatus: 'UNVERIFIED', conflictSetId: 901, supersededById: null, isAiGenerated: false, extractedBy: '', researchRunId: null, createdAt: '2026-10-01T10:00:00Z' };
  const simClaims = [{ ...claim, claimId: 9001 }, { ...claim, claimId: 9002, value: '<img src=x onerror=window.hacked=1>', sourceUrl: 'javascript:window.hacked=2', sourceTitle: 'bad link' }];
  const conflict = { conflictId: 901, companyId: R, fieldDefinitionId: 1, fieldKey: 'x.y', fieldLabel: '<b>Sim</b> field', status: 'OPEN', selectedClaimId: null, resolutionNote: '', resolvedById: null, resolvedAt: null, claimCount: 3, createdAt: '2026-10-01T10:00:00Z', updatedAt: '2026-10-01T10:00:00Z' };
  let list = [conflict]; let answer = null; const sent = [];
  const listStand = (r) => r.fulfill(rows(list));
  const claimStand = (r) => r.fulfill(rows(simClaims));
  const resolveStand = async (r) => { sent.push(r.request().postDataJSON()); await sleep(400); if (answer === 'dead') await r.abort(); else await r.fulfill(answer); };
  await page.route(LIST, listStand); await page.route(CLAIMS, claimStand); await page.route(RESOLVE, resolveStand);
  const start = async () => { list = [conflict]; await open(page, R); await page.click('[data-decide="901"]'); };
  const fill = async (choice) => { await page.check(choice); await page.fill('#conflictNote', 'because'); };

  await start();
  check('19 SIM: hostile text stays text, a javascript: address is not a link', (await n(page, '#evidenceConflicts img, #evidenceConflicts a[href^="javascript"], #evidenceConflicts b b')) === 0 && !(await page.evaluate(() => window.hacked)) && /<b>Sim<\/b> field/.test(await text(page, '#evidenceConflicts')));
  check('19 SIM: a competing value that is not listed is announced', /1 competing value is not listed here/.test(await text(page, '.conflict-unlisted')));
  const decidedAnswer = { ...conflict, status: 'ACCEPTED_AS_UNRESOLVED', resolutionNote: '<script>window.hacked=3</script>', resolvedById: 999999, resolvedAt: '2026-10-02T10:00:00Z' };
  answer = ok(decidedAnswer); await fill('#conflictUnresolved'); list = [decidedAnswer];
  await sameInstant(page, '#conflictSave'); await page.waitForTimeout(150); // validation runs before the request
  check('20 SIM: while saving, the buttons and choices wait', (await n(page, '#conflictSave:disabled')) === 1 && (await n(page, '#conflictCancel:disabled')) === 1 && (await n(page, '#conflictUnresolved:disabled')) === 1);
  await page.waitForSelector('#conflictSaved'); await page.waitForTimeout(600); await page.click('#conflictsDecided summary');
  check('20 SIM: "leave unresolved" sends one request without a claim id', sent.length === 1 && same(Object.keys(sent[0]).sort(), ['accept_as_unresolved', 'conflict_id', 'note']) && sent[0].accept_as_unresolved === true, JSON.stringify(sent));
  check('20 SIM: it moves to "Decided" as "Left unresolved", by another user; its reason stays text', /left unresolved/.test(await text(page, '#conflictSaved')) && (await n(page, '#evidenceConflicts')) === 0 && /Left unresolved/i.test(await text(page, '[data-decided="901"]')) && /by another user/.test(await text(page, '[data-decided="901"]')) && /<script>/.test(await text(page, '[data-decided="901"]')) && !(await page.evaluate(() => window.hacked)));
  const tryWith = async (response) => { answer = response; await start(); await fill('#conflictClaim9001'); await page.click('#conflictSave'); await page.waitForTimeout(900); return text(page, '#conflictForm'); };
  let t = await tryWith(fail(409, 'This conflict has already been decided', ['This conflict has already been decided']));
  check('21 SIM: already decided (409): the message, "Reload", no second save', /already been decided/.test(t) && (await n(page, '#conflictReload')) === 1 && (await n(page, '#conflictSave')) === 0);
  list = [{ ...decidedAnswer, resolvedById: manager.data.user.userId }]; log.reads.length = 0; await page.click('#conflictReload'); await page.waitForTimeout(900);
  check('21 SIM: "Reload" reads the conflicts again and shows the decision', count(log, 'evidence/claim/get_all/') >= 1 && (await n(page, '#conflictForm')) === 0 && (await n(page, '[data-decided="901"]')) === 1);
  t = await tryWith(fail(404, 'Conflict not found', ['Conflict not found']));
  check('22 SIM: gone (404): the message and "Reload"', /Conflict not found/.test(t) && (await n(page, '#conflictReload')) === 1 && (await n(page, '#conflictSave')) === 0);
  t = await tryWith(fail(403, 'Forbidden access', ['You do not have permission to perform this action.']));
  check('22 SIM: not allowed (403): the message; the entries are kept', /do not have permission/.test(t) && (await page.inputValue('#conflictNote')) === 'because' && (await n(page, '#conflictClaim9001:checked')) === 1 && (await n(page, '#conflictSave:enabled')) === 1);
  t = await tryWith(fail(400, 'Validation Error', [{ note: ['Sim note problem'], claim_id: ['Sim claim problem'], non_field_errors: ['Sim other problem'] }]));
  check('23 SIM: field errors appear beside their fields, others in the alert', /Sim note problem/.test(await text(page, '#conflictNoteError')) && /Sim claim problem/.test(await text(page, '#conflictChoiceError')) && /Sim other problem/.test(await text(page, '#conflictForm .alert-danger')));
  t = await tryWith(fail(500, 'Server Error', ['no such table: conflicts']));
  check('24 SIM: server failure: generic message, "may already be saved", only "Reload"; no raw text', /may already be saved/.test(t) && !/no such table/.test(await page.content()) && (await n(page, '#conflictReload')) === 1 && (await n(page, '#conflictSave')) === 0);
  t = await tryWith('dead');
  check('24 SIM: no answer: the same', /Cannot reach the server/.test(t) && /may already be saved/.test(t) && (await n(page, '#conflictSave')) === 0);
  await go(page, '/company?id=999999'); await page.waitForTimeout(600); await open(page, R);
  check('25 SIM: leaving the company closes the form and any message', (await n(page, '#conflictForm, #conflictSaved')) === 0);
  list = [{ ...conflict, status: 'SOMETHING_NEW' }]; await open(page, R); await page.click('#conflictsDecided summary');
  check('26 SIM: an unrecognised status reads "Unknown" and cannot be decided', /Unknown/i.test(await text(page, '[data-decided="901"]')) && !/SOMETHING_NEW/.test(await page.content()) && (await n(page, '[data-decide]')) === 0);
  list = []; await open(page, R);
  check('26 SIM: with no conflicts there is no warning and no decided list', (await n(page, '#evidenceConflicts, #conflictsDecided')) === 0 && (await n(page, '#evidenceList li')) === 2);
  const broken = (r) => r.fulfill(fail(500, 'Server Error', ['no such table: conflicts']));
  await page.unroute(LIST, listStand); await page.unroute(CLAIMS, claimStand); await page.route(LIST, broken); await open(page, R);
  check('27 SIM: if the conflicts fail to load: a message with "Try again"; the evidence still shows', (await n(page, '#companyEvidence .section-retry')) === 1 && (await n(page, '#evidenceList li')) > 0 && !/no such table/.test(await page.content()));
  await page.unroute(LIST, broken); await page.click('#companyEvidence .section-retry'); await page.waitForTimeout(900);
  check('27 REAL: "Try again" then shows the real conflicts', (await openIds(page)).length === openNow.length - (DID ? 1 : 0));
  await page.unroute(RESOLVE, resolveStand);
  check('28 REAL: no script error on the page', log.errors.length === 0, log.errors.join(' | '));
  consoleAll.push(...log.console); await ctx.close();

  // ================= SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); await guard(ctx); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(page, R);
  check('29 REAL: SALES sees the same open conflicts, no "Decide" button, and is told who can', (await openIds(page)).length === openNow.length - (DID ? 1 : 0) && (await n(page, '[data-decide]')) === 0 && /A manager or an admin can decide/.test(await text(page, '#conflictWho')) && log.writes.length === 0);
  consoleAll.push(...log.console); await ctx.close();

  const end = await snapshot();
  // Records added while the test ran (the backend is shared) are reported, not counted as a change.
  const changed = (rows, old, key, skip) => old.filter((x) => x[key] !== skip && !same(x, rows.find((y) => y[key] === x[key]))).map((x) => x[key]);
  const added = (rows, old, key) => rows.filter((y) => !old.some((x) => x[key] === y[key])).map((y) => y[key]);
  const diff = [changed(end.conflicts, before.conflicts, 'conflictId', DID), changed(end.companies, before.companies, 'companyId', R)];
  console.log(`INFO  added by others during the run: companies [${added(end.companies, before.companies, 'companyId')}], conflicts [${added(end.conflicts, before.conflicts, 'conflictId')}]`);
  check('30 afterwards every other conflict and company that existed before is as it was', diff.every((d) => d.length === 0), `changed conflicts [${diff[0]}], companies [${diff[1]}]; ${end.conflicts.filter((c) => c.companyId === R && c.status === 'OPEN').length} open on #${R}`);
  check(`31 real decisions sent from the browser: ${DID ? 1 : 0}; nothing else got past the guard`, real.length === (DID ? 1 : 0) && blocked.length === 0, `real ${real.length}, blocked ${blocked.length}`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((x) => x && l.includes(x)));
  check('32 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
