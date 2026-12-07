// UI smoke test for step 10: Entity Resolution (/entity-resolution): the list, one company's registry candidates (confirm, reject, GLEIF
// lookup), other names, relationships, and merging two companies. Sample database ONLY (port 8001). The candidates are seeded straight into the
// throwaway sample database by step10-seed.py (the API cannot create them); everything else goes through the app. It creates throwaway
// companies ("S10UI ...") and performs 3 real, permanent merges between them; all remaining throwaways are deleted at the end.
const { createRequire } = require('module');
const { execSync } = require('child_process');
const path = require('path');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const BACKEND = process.env.BACKEND_DIR || path.resolve(process.cwd(), '../tradepilot');
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const tokens = {};
const call = async (who, method, p, body) => {
  const r = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${tokens[who]}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
const created = [];

(async () => {
  for (const [who, email, password] of [['manager', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['sales', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
    tokens[who] = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
  }
  const tag = `S10UI${String(Date.now()).slice(-7)}`;
  const make = async (who, name, extra = {}) => { const id = (await call(who, 'POST', 'companies/company/create/', { display_name: name, ...extra })).json.data.companyId; created.push(id); return id; };
  const CO = await make('manager', `${tag} Alpha`, { country_code: 'DE', owner_id: 3 });
  const OT = await make('manager', `${tag} Other`, { owner_id: 3 });
  const MO = await make('manager', `${tag} ManagerOnly`);
  const MG1 = await make('manager', `${tag} Keep`); const MG2 = await make('manager', `${tag} Dupe`);
  const MG3 = await make('manager', `${tag} Gone`); const MG4 = await make('manager', `${tag} Stay`);
  execSync(`cd "${BACKEND}" && DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=${CO} OTHER=${OT} TAG=${tag} .venv/bin/python manage.py shell < "${path.resolve(__dirname, 'step10-seed.py')}"`, { stdio: 'pipe', shell: '/bin/bash' });
  // data for the first merge: a shared email (stays behind, Do-not-contact carried), a unique contact and a note on the duplicate
  await call('manager', 'POST', 'companies/contact/create/', { company_id: MG1, full_name: 'Shared Person', email: `shared-${tag}@x.example` });
  await call('manager', 'POST', 'companies/contact/create/', { company_id: MG2, full_name: 'Shared Person Dup', email: `shared-${tag}@x.example`, do_not_contact: true });
  const uniq = (await call('manager', 'POST', 'companies/contact/create/', { company_id: MG2, full_name: 'Unique Person', email: `uniq-${tag}@x.example` })).json.data.contactId;
  await call('manager', 'POST', 'notes-actions/note/create/', { company_id: MG2, contact_id: uniq, content: 'A note on the duplicate' });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1700 } });
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/v1/')) calls.push({ method: r.method(), path: u.pathname.replace('/api/v1/', ''), body: r.postData(), q: u.searchParams }); });
  const hits = (p, method) => calls.filter((c) => c.path === p && (!method || c.method === method));
  const signIn = async (pg, email, password) => { await pg.goto(`${BASE}/login`); await pg.waitForSelector('#loginForm'); await pg.fill('#email', email); await pg.fill('#password', password); await pg.click('#loginForm button'); await pg.waitForURL('**/dashboard', { timeout: 10000 }); };
  await signIn(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const entities = async () => (await call('manager', 'GET', `companies/legal_entity/get/?company_id=${CO}`)).json.data.legalEntities;
  const link = async (n) => (await entities()).find((e) => e.legalName.includes(n) || e.legalEntityId === n)?.linkType;
  const card = (n) => page.locator(`[data-entity]:has-text("${n}")`);

  // ---------- the list
  calls.length = 0;
  await page.goto(`${BASE}/entity-resolution`); await page.waitForSelector('#resolutionTable'); await page.waitForTimeout(600);
  const text1 = await page.locator('main').innerText();
  const apiList = (await call('manager', 'GET', 'companies/resolution/get_all/?limit=10&sort_by=displayName&sort_order=asc')).json.data;
  const names = await page.$$eval('#resolutionTable tbody tr', (r) => r.map((x) => x.querySelector('td b').innerText));
  check('1 the list is the server\'s (same companies and order) and has no sample matches', JSON.stringify(names) === JSON.stringify(apiList.data.map((x) => x.displayName)) && !/Westfield Home LLC|94%|CSV row/.test(text1) && !/Demo data/.test(text1), `${JSON.stringify(names)} vs ${JSON.stringify(apiList.data.map((x) => x.displayName))} demo=${/Demo data/.test(text1)}`);
  await page.fill('#resolutionSearch', tag); await page.waitForTimeout(900);
  await page.selectOption('#resolutionState', 'NEEDS_REVIEW'); await page.waitForTimeout(800);
  const reviewRows = await page.$$eval('#resolutionTable tbody tr', (r) => r.map((x) => [x.dataset.company, x.dataset.state]));
  check('2 the Needs review filter is sent as state=NEEDS_REVIEW and shows only the seeded company', calls.some((c) => c.path === 'companies/resolution/get_all/' && c.q.get('state') === 'NEEDS_REVIEW') && reviewRows.length === 1 && reviewRows[0][0] === String(CO) && reviewRows[0][1] === 'NEEDS_REVIEW', JSON.stringify(reviewRows));
  const row = await page.locator('#resolutionTable tbody tr').first().innerText();
  check('3 the row shows the candidate count and no confirmed entity yet', /\b2\b/.test(row) && /Needs review/.test(row));
  await page.selectOption('#resolutionState', ''); await page.waitForTimeout(700);
  calls.length = 0;
  await page.click('#resolutionTable thead th button:has-text("Candidates")'); await page.waitForTimeout(800);
  check('4 sorting by Candidates asks for sort_by=candidateCount&sort_order=desc', calls.some((c) => c.q.get('sort_by') === 'candidateCount' && c.q.get('sort_order') === 'desc'));

  // ---------- the detail
  calls.length = 0;
  await page.fill('#resolutionSearch', `${tag} Alpha`); await page.waitForTimeout(900);
  await page.click(`[data-open="${CO}"]`); await page.waitForSelector('#identityDetail'); await page.waitForTimeout(800);
  check('5 Review opens the company (address holds it) and shows Needs review with unknown confidence', page.url().endsWith(`?company=${CO}`) && (await page.innerText('#identityName')) === `${tag} Alpha` && /Needs review/.test(await page.innerText('#identityState')) && (await page.innerText('#identityConfidence')) === 'Unknown');
  const e1 = card(`${tag} Alpha ${''}`.trim());
  const reasons = async (n) => page.$$eval(`[data-entity]:has-text("${n}") [data-reason]`, (l) => Object.fromEntries(l.map((x) => [x.dataset.reason, [x.dataset.tone, x.innerText]])));
  const r1 = await reasons('GmbH'); const r2 = await reasons('Completely Different');
  check('6 the match reasons say matches / differs and show nothing-to-compare as "not known" (never a mismatch)', r1.nameMatches[0] === 'good' && r1.entityActive[0] === 'good' && r1.countryMatches[0] === 'none' && /not known/.test(r1.countryMatches[1]) && r2.nameMatches[0] === 'bad' && r2.entityActive[0] === 'bad' && r2.registrationIssued[0] === 'none', JSON.stringify(r1));
  const entText = await page.innerText('#identityEntities');
  check('7 registry facts, the registry parent and no match percentage are shown', /Big Parent Holding AG/.test(entText) && /Handelsregister/.test(entText) && /1 Test Str, Berlin/.test(entText) && !/\d+\s?%/.test(entText));
  const aliasText = await page.innerText('#identityAliases');
  check('8 the other names are listed with their kind', /Trading/.test(aliasText) && /seed10\.example/.test(aliasText) && (await page.locator('#identityAliases tbody tr').count()) === 2);
  const relText = await page.innerText('#identityRelationships');
  check('9 relationships read as sentences from the subject\'s side, name a counterparty that is not in the list, and say where each is recorded', new RegExp(`${tag} Alpha is the parent of ${tag} Other`).test(relText) && /Some Unlisted Brand/.test(relText) && /not in the company list/.test(relText) && /The other company/.test(relText) && /This company/.test(relText) && /is a retail partner of/.test(relText));

  // ---------- confirm / reject
  await card('GmbH').locator('[data-act="confirm"]').click();
  check('10 the confirm form explains the effect (95, nothing copied into the profile) and Cancel sends nothing', /95/.test(await card('GmbH').locator('[data-role="effect"]').innerText()) && /Nothing is copied into the profile/.test(await card('GmbH').locator('[data-role="effect"]').innerText()));
  calls.length = 0;
  await card('GmbH').locator('[data-act="cancel"]').click();
  check('11 Cancel closes it and sends nothing', hits('companies/legal_entity/confirm/').length === 0 && (await card('GmbH').locator('[data-act="send"]').count()) === 0);
  await card('GmbH').locator('[data-act="confirm"]').click(); await card('GmbH').locator('textarea').fill('  matches the website  ');
  await card('GmbH').locator('[data-act="send"]').dblclick(); await page.waitForTimeout(900);
  const conf = hits('companies/legal_entity/confirm/', 'PUT'); const cb = conf[0] && JSON.parse(conf[0].body);
  check('12 a double click confirms once, sending the ids and the trimmed note', conf.length === 1 && cb.company_id === CO && typeof cb.legal_entity_id === 'number' && cb.note === 'matches the website', JSON.stringify(cb));
  check('13 the entity is Confirmed (with who and the note), the company is Resolved and confidence is 95', (await link('GmbH')) === 'PRIMARY' && /Confirmed/.test(await card('GmbH').innerText()) && /matches the website/.test(await card('GmbH').innerText()) && /Resolved/.test(await page.innerText('#identityState')) && (await page.innerText('#identityConfidence')) === '95');
  await card('Completely Different').locator('[data-act="confirm"]').click(); await card('Completely Different').locator('[data-act="send"]').click(); await page.waitForTimeout(900);
  check('14 confirming another entity moves the confirmation (the first goes back to Candidate)', (await link('GmbH')) === 'CANDIDATE' && (await link('Completely Different')) === 'PRIMARY' && /Candidate/.test(await card('GmbH').innerText()));
  calls.length = 0;
  await card('Completely Different').locator('[data-act="reject"]').click();
  check('15 rejecting the confirmed one warns that identity confidence is cleared', /confidence is cleared/.test(await card('Completely Different').locator('[data-role="effect"]').innerText()));
  await card('Completely Different').locator('[data-act="send"]').click(); await page.waitForTimeout(900);
  const rej = hits('companies/legal_entity/reject/', 'PUT');
  check('16 it is rejected (no note sent when none is typed), the company is back to Needs review and confidence is Unknown', rej.length === 1 && !('note' in JSON.parse(rej[0].body)) && (await link('Completely Different')) === 'REJECTED' && /Needs review/.test(await page.innerText('#identityState')) && (await page.innerText('#identityConfidence')) === 'Unknown');
  check('17 a rejected entity can only be confirmed later, not rejected again', (await card('Completely Different').locator('[data-act="reject"]').count()) === 0 && (await card('Completely Different').locator('[data-act="confirm"]').count()) === 1);
  // a stale view: someone else confirms, then this page tries to confirm too
  await call('manager', 'PUT', 'companies/legal_entity/confirm/', { company_id: CO, legal_entity_id: (await entities()).find((e) => e.legalName.includes('GmbH')).legalEntityId });
  await card('GmbH').locator('[data-act="confirm"]').click(); await card('GmbH').locator('[data-act="send"]').click(); await page.waitForTimeout(800);
  check('18 a stale confirm shows the server\'s plain reason and keeps the form open', /already confirmed/.test(await card('GmbH').innerText()) && (await card('GmbH').locator('[data-act="send"]').count()) === 1);
  await card('GmbH').locator('[data-act="cancel"]').click();

  // ---------- lookup
  calls.length = 0;
  await page.click('#identityLookup'); await page.waitForSelector('#lookupFailed');
  check('19 a lookup the server refuses (GLEIF switched off) shows its reason plainly, no raw JSON', /switched off/i.test(await page.innerText('#lookupFailed')) && hits('companies/legal_entity/lookup/', 'PUT').length === 1);
  let mode = '503';
  await page.route('**/companies/legal_entity/lookup/**', (route) => (mode === '503' ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"status":false,"message":"raw 503 text","error":["raw"]}' }) : route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":true,"message":"ok","data":{"companyId":1,"legalEntities":[]}}' })));
  await page.click('#identityLookup'); await page.waitForSelector('#lookupFailed'); await page.waitForTimeout(300);
  check('20 STAND-IN: a 503 says GLEIF cannot be asked right now and offers trying again (no raw text)', /cannot be asked right now/.test(await page.innerText('#lookupFailed')) && !/raw/.test(await page.innerText('#lookupFailed')) && (await page.locator('#identityLookup').isEnabled()));
  mode = 'empty'; await page.click('#identityLookup'); await page.waitForSelector('#lookupDone');
  check('21 STAND-IN: an empty answer says no entity has exactly that name and many companies have no LEI', /no entity with exactly this name/.test(await page.innerText('#lookupDone')) && /Many companies have no LEI/.test(await page.innerText('#lookupDone')));
  await page.unroute('**/companies/legal_entity/lookup/**');

  // ---------- roles
  const sctx = await browser.newContext({ viewport: { width: 1500, height: 1700 } });
  const sp = await sctx.newPage();
  await signIn(sp, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await sp.goto(`${BASE}/entity-resolution?company=${MO}`); await sp.waitForSelector('#identityDetail'); await sp.waitForTimeout(800);
  check('22 a Sales user who neither created nor owns the company sees it read-only (explained, no decision buttons, lookup disabled)', (await sp.locator('#identityReadOnly').count()) === 1 && (await sp.locator('[data-act="confirm"]').count()) === 0 && (await sp.locator('#identityLookup').isDisabled()));
  check('23 a Sales user sees no merge section', (await sp.locator('#mergeCompany').count()) === 0);
  await sp.goto(`${BASE}/entity-resolution?company=${CO}`); await sp.waitForSelector('#identityDetail'); await sp.waitForTimeout(800);
  check('24 a Sales user who owns the company can decide', (await sp.locator('[data-act="confirm"]').count()) >= 1 && (await sp.locator('[data-act="confirm"]').first().isEnabled()));
  await sp.goto(`${BASE}/entity-resolution?company=abc`); await sp.waitForSelector('#resolutionBadId');
  check('25 an invalid company link shows a note', true);
  await sp.goto(`${BASE}/entity-resolution?company=99999999`); await sp.waitForSelector('#identityLoadError');
  check('26 an unknown company says so plainly', /not found/.test(await sp.innerText('#identityLoadError')));

  // ---------- merge
  await page.goto(`${BASE}/entity-resolution?company=${MG1}`); await page.waitForSelector('#mergeCompany'); await page.waitForTimeout(500);
  await page.click('#mergeOpen');
  check('27 a manager sees the merge section; nothing is previewed until a second company is chosen', (await page.locator('#mergePreview').count()) === 0 && hits('companies/company/merge_preview/').length === 0);
  calls.length = 0;
  await page.fill('#contactCompanySearch, #mergeCompany input[type=search]', `${tag} Dupe`).catch(async () => { await page.locator('#mergeCompany input').first().fill(`${tag} Dupe`); });
  await page.waitForTimeout(1000);
  await page.locator(`#mergeCompany button:has-text("${tag} Dupe"), #mergeCompany [role=option]:has-text("${tag} Dupe"), #mergeCompany li:has-text("${tag} Dupe")`).first().click();
  await page.waitForSelector('#mergePreview'); await page.waitForTimeout(400);
  const apiPrev = (await call('manager', 'GET', `companies/company/merge_preview/?survivor_id=${MG1}&duplicate_id=${MG2}`)).json.data;
  const prev = await page.innerText('#mergePreview');
  check('28 the preview equals the server\'s (1 contact moves, 1 stays behind with its Do-not-contact flag copied, 1 note moves) and the request named survivor and duplicate correctly', apiPrev.contactsMoving === 1 && apiPrev.contactsStayingBehind === 1 && apiPrev.doNotContactCarried === 1 && /1 contact moves/.test(prev) && /1 contact stays behind/.test(prev) && /Do-not-contact flag is/.test(prev) && /1 note moves/.test(prev) && hits('companies/company/merge_preview/').some((c) => c.q.get('survivor_id') === String(MG1) && c.q.get('duplicate_id') === String(MG2)), prev.replace(/\s+/g, ' ').slice(0, 160));
  check('29 it says plainly that a merge cannot be undone and the button waits for a ticked box', /cannot be undone/.test(await page.innerText('#mergeWarning')) && (await page.locator('#mergeRun').isDisabled()));
  await page.click('#mergeSwap'); await page.waitForTimeout(800);
  check('30 "Swap" reverses the roles and asks the server for the reversed preview', hits('companies/company/merge_preview/').some((c) => c.q.get('survivor_id') === String(MG2) && c.q.get('duplicate_id') === String(MG1)) && /Dupe/.test(await page.innerText('#mergeRun')));
  await page.click('#mergeSwap'); await page.waitForSelector('#mergePreview'); await page.waitForTimeout(600);
  // blockers (a research run in progress cannot be created on the sample database: stand-in)
  await page.route('**/companies/company/merge_preview/**', async (route) => { const r = await route.fetch(); const j = await r.json(); j.data.blockers = ['A research run is in progress for this company']; await route.fulfill({ response: r, json: j }); });
  await page.click('#mergeSwap'); await page.click('#mergeSwap'); await page.waitForSelector('#mergeBlockers'); await page.waitForTimeout(300);
  check('31 STAND-IN: a blocker is shown and the merge cannot be ticked or run', /research run is in progress/.test(await page.innerText('#mergeBlockers')) && (await page.locator('#mergeUnderstood').isDisabled()) && (await page.locator('#mergeRun').isDisabled()));
  await page.unroute('**/companies/company/merge_preview/**');
  await page.click('#mergeSwap'); await page.click('#mergeSwap'); await page.waitForSelector('#mergePreview'); await page.waitForTimeout(600);
  const before = { survivor: (await call('manager', 'GET', `companies/contact/get_all/?company_id=${MG1}&limit=50`)).json.data.totalCount };
  calls.length = 0;
  await page.check('#mergeUnderstood');
  check('32 ticking the box enables the merge, and nothing has been merged yet', (await page.locator('#mergeRun').isEnabled()) && (await call('manager', 'GET', `companies/company/get/?company_id=${MG2}`)).status === 200 && hits('companies/company/merge/').length === 0);
  await page.dblclick('#mergeRun'); await page.waitForSelector('#mergeDone'); await page.waitForTimeout(500);
  const merges = hits('companies/company/merge/', 'PUT'); const mb = merges[0] && JSON.parse(merges[0].body);
  check('33 a double click merges once, with the survivor and duplicate ids', merges.length === 1 && mb.survivor_id === MG1 && mb.duplicate_id === MG2, JSON.stringify(mb));
  check('34 the merged-away company answers 404', (await call('manager', 'GET', `companies/company/get/?company_id=${MG2}`)).status === 404);
  const sc = (await call('manager', 'GET', `companies/contact/get_all/?company_id=${MG1}&limit=50`)).json.data.data;
  check('35 the survivor\'s contacts: the unique one arrived and the shared one now carries Do-not-contact', sc.some((c) => c.fullName === 'Unique Person') && sc.find((c) => c.fullName === 'Shared Person')?.doNotContact === true && sc.length === before.survivor + 1, sc.map((c) => c.fullName).join('|'));
  const al = (await call('manager', 'GET', `companies/alias/get_all/?company_id=${MG1}`)).json.data.data;
  check('36 the hidden company\'s name was saved on the survivor as another name', al.some((a) => a.value === `${tag} Dupe`));
  check('37 the done message names both companies and links to the survivor', /is now hidden/.test(await page.innerText('#mergeDone')) && (await page.locator('#mergeToSurvivor').getAttribute('href')) === `/company?id=${MG1}`);
  check('38 merged and hidden companies drop out of the resolution list', !(await call('manager', 'GET', `companies/resolution/get_all/?search_key=${tag}&limit=100`)).json.data.data.some((c) => c.companyId === MG2));
  // the current company is the one hidden
  await page.goto(`${BASE}/entity-resolution?company=${MG3}`); await page.waitForSelector('#mergeCompany'); await page.click('#mergeOpen');
  await page.locator('#mergeCompany input').first().fill(`${tag} Stay`); await page.waitForTimeout(1000);
  await page.locator(`#mergeCompany button:has-text("${tag} Stay"), #mergeCompany [role=option]:has-text("${tag} Stay"), #mergeCompany li:has-text("${tag} Stay")`).first().click();
  await page.waitForSelector('#mergePreview'); await page.click('#mergeSwap'); await page.waitForSelector('#mergePreview'); await page.waitForTimeout(600);
  const prevSwap = hits('companies/company/merge_preview/').at(-1);
  check('39 with the other company kept, this one is the hidden duplicate in the request', prevSwap.q.get('survivor_id') === String(MG4) && prevSwap.q.get('duplicate_id') === String(MG3));
  await page.check('#mergeUnderstood'); await page.click('#mergeRun'); await page.waitForSelector('#mergeDone'); await page.waitForTimeout(500);
  check('40 after hiding the company being viewed, the page shows only the result (no stale sections)', (await page.locator('#identityEntities').count()) === 0 && (await page.locator('#mergeToSurvivor').getAttribute('href')) === `/company?id=${MG4}`);
  await page.reload(); await page.waitForSelector('#identityLoadError');
  check('41 reloading the hidden company says it was not found (deleted or merged)', /not found/.test(await page.innerText('#identityLoadError')));
  // the same company twice
  await page.goto(`${BASE}/entity-resolution?company=${MG4}`); await page.waitForSelector('#mergeCompany'); await page.click('#mergeOpen');
  await page.locator('#mergeCompany input').first().fill(`${tag} Stay`); await page.waitForTimeout(1000);
  calls.length = 0;
  await page.locator(`#mergeCompany button:has-text("${tag} Stay"), #mergeCompany [role=option]:has-text("${tag} Stay"), #mergeCompany li:has-text("${tag} Stay")`).first().click(); await page.waitForTimeout(600);
  check('42 choosing the same company is refused on screen with no preview request', (await page.locator('#mergeSame').count()) === 1 && hits('companies/company/merge_preview/').length === 0);
  // the company page link
  await page.goto(`${BASE}/company?id=${CO}`); await page.waitForSelector('#identityReview');
  check('43 the company page\'s identity card links to the screen', (await page.locator('#identityReview').getAttribute('href')) === `/entity-resolution?company=${CO}`);

  await browser.close();
  for (const id of created) await call('manager', 'DELETE', `companies/company/delete/?company_id=${id}`);
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} checks passed`);
  process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
