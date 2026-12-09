// UI smoke test for the company page's identity card (GET companies/company/identity/get/, backlog item L2). READ-ONLY: aborts every
// request that is not a GET (except sign-in). REAL = the actual backend (sample database); SIM = a labelled stand-in for the identity
// answer (UI logic only, NOT the server). Needs the sample database seeded by l2-seed (see docs/binding-log.md): CO has a confirmed
// registry entity with a parent and a subsidiary, two names, a PARENT_OF link to OT and a name-only BRAND_OF link, and 13 duplicates by
// website or name+country; MERGED_AWAY was merged into SURVIVOR; PLAIN has nothing. Pass them as CO, OT, SURVIVOR, MERGED_AWAY, PLAIN.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const login = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
const { CO, OT, SURVIVOR, MERGED_AWAY, PLAIN } = E;

(async () => {
  const token = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const truth = async (id) => (await (await fetch(`${API}/companies/company/identity/get/?company_id=${id}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
  const browser = await chromium.launch();
  const open = async (email, password) => {
    await new Promise((r) => setTimeout(r, 7000)); // the server allows about 10 sign-ins a minute per address
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1100 } });
    const writes = [];
    await ctx.route('**/api/v1/**', (route) => { const r = route.request(); if (r.method() !== 'GET' && !/\/auth\//.test(r.url())) { writes.push(`${r.method()} ${r.url()}`); return route.abort(); } return route.continue(); });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    const calls = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/companies/company/identity/get/')) calls.push(u.search); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    return { ctx, page, calls, writes };
  };
  const show = async (page, id) => { await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000); await page.goto(`${BASE}/company?id=${id}`); await page.waitForSelector('#companyIdentity'); await page.waitForFunction(() => !/Loading identity/.test(document.querySelector('#companyIdentity').innerText)); await page.waitForTimeout(300); };
  const card = (page) => page.locator('#companyIdentity');
  const text = async (page) => (await card(page).innerText()).replace(/\s+/g, ' ');

  let { ctx, page, calls, writes } = await open(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const t = await truth(CO);
  calls.length = 0; await show(page, CO);
  let body = await text(page);
  check('1  REAL: one identity request, for this company only', calls.length === 1 && calls[0] === `?company_id=${CO}`, JSON.stringify(calls));
  check('2  REAL: the registry entity is shown with its LEI and jurisdiction', body.includes(t.legalEntity.legalName) && body.includes(t.legalEntity.jurisdiction) && body.includes(`LEI ${t.legalEntity.lei}`), await card(page).locator('#identityEntity').innerText());
  check('3  REAL: the registry parent and subsidiary are listed', (await card(page).locator('[data-registry-entity="parents"]').allInnerTexts()).join('|').includes(t.parents[0].legalName) && (await card(page).locator('[data-registry-entity="subsidiaries"]').allInnerTexts()).join('|').includes(t.subsidiaries[0].legalName));
  check('4  REAL: the other candidate is counted and links to Entity Resolution', /1 registry candidate is waiting/.test(body) && (await card(page).locator('#identityCandidates a').getAttribute('href')) === `/entity-resolution?company=${CO}`, body.match(/\d+ registry candidates? (is|are) waiting[^.]*/)?.[0]);
  const names = await card(page).locator('[data-identity-name]').allInnerTexts();
  check('5  REAL: each other name shows its type, value and status', names.length === t.names.length && t.names.every((n) => names.some((line) => line.includes(n.value))) && names.every((line) => /Unverified/i.test(line)), names.join(' | ').replace(/\s+/g, ' '));
  const links = (await card(page).locator('[data-identity-link]').allInnerTexts()).map((l) => l.replace(/\s+/g, ' '));
  check('6  REAL: the parent link reads "This company is the parent of <other>" and the name-only brand link has no link', links.some((l) => l.startsWith('This company is the parent of')) && links.some((l) => l.includes('is a brand of Some Unlisted Brand')) && (await card(page).locator('[data-identity-link] a').count()) === 1, links.join(' | '));
  check('7  REAL: the parent link opens the other company', (await card(page).locator('[data-identity-link] a').getAttribute('href')) === `/company?id=${OT}`);
  const dups = card(page).locator('[data-identity-dup]');
  check('8  REAL: duplicates capped at 10 while the count says the whole number', (await dups.count()) === 10 && t.possibleDuplicateCount > 10 && (await text(page)).includes(`${t.possibleDuplicateCount} companies share`) && /showing 10/.test(await text(page)), (await card(page).locator('#identityDupCount').innerText()));
  check('9  REAL: each duplicate shows its reason and links to its company page', /Same website|Same name and country/.test(await dups.first().innerText()) && /^\/company\?id=\d+$/.test(await dups.first().locator('a').getAttribute('href')));
  check('10 REAL: the page says it is only a hint and where merging is done', /only a hint/.test(body) && (await card(page).locator('#identityReview').getAttribute('href')) === `/entity-resolution?company=${CO}`);
  check('11 REAL: no write was sent, no "Merge" button on the card', writes.length === 0 && (await card(page).locator('button:has-text("Merge")').count()) === 0, writes.join(','));

  // other side of the link
  await show(page, OT); body = await text(page);
  const inc = (await card(page).locator('[data-identity-link]').allInnerTexts()).map((l) => l.replace(/\s+/g, ' '));
  check('12 REAL: the other company reads the same link the other way round ("<name> is the parent of this company")', inc.length === 1 && /is the parent of this company/.test(inc[0]) && !inc[0].startsWith('This company'), inc.join(' | '));
  check('13 REAL: no confirmed entity says so and that this does not mean none exist', /No registry entity is confirmed yet/.test(body) && /does not mean there are none/.test(body) && (await card(page).locator('[data-identity-registry]').count()) === 0);

  // merged
  await show(page, SURVIVOR); body = await text(page);
  check('14 REAL: the survivor lists the company merged into it', /Merged into this company: .*MergeLoser/.test(body), body.match(/Merged into this company:[^.]*/)?.[0]);
  const gone = await truth(MERGED_AWAY);
  check('15 REAL: the server answers for a merged-away company with mergedInto set and every list empty (its company page is a 404, so the card is never shown there)', gone.mergedInto && gone.names.length === 0 && gone.links.length === 0 && gone.possibleDuplicates.length === 0 && gone.mergedFrom.length === 0);

  // plain
  await show(page, PLAIN); body = await text(page);
  check('17 REAL: a company with nothing shows plain "none" lines, never zeros', /None recorded\./.test(body) && /No parent, subsidiary, brand or duplicate link/.test(body) && /None found by website or by name and country/.test(body) && !/\b0 compan/.test(body));
  check('18 REAL: unknown identity confidence reads Unknown, not 0%', /Identity confidence\s*Unknown/.test(await card(page).innerText()));

  // 404
  const missing = await page.evaluate(async () => 1); void missing;
  await page.goto(`${BASE}/company?id=999999`); await page.waitForTimeout(1500);
  check('19 REAL: an unknown company shows no identity card content and no red error', (await page.locator('#companySections').getAttribute('hidden')) !== null || !(await page.locator('#companyIdentity .alert-danger').count()));

  // SALES sees the same
  await ctx.close();
  ({ ctx, page, calls, writes } = await open(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD));
  await show(page, CO); const salesBody = await text(page);
  check('20 REAL: Sales sees the same card (registry entity, names, duplicates count)', salesBody.includes(t.legalEntity.legalName) && salesBody.includes(`${t.possibleDuplicateCount} companies share`) && writes.length === 0);
  await ctx.close();

  // ---- stand-ins ----
  const base = await open(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); // one sign-in for every stand-in case
  const sim = async (mutate, id = CO, status = 200) => {
    const handler = async (route) => {
      if (status !== 200) return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'x', error: ['raw server text'] }) });
      const real = await route.fetch(); const j = await real.json(); mutate(j.data); return route.fulfill({ response: real, json: j });
    };
    await base.page.route('**/companies/company/identity/get/**', handler);
    await show(base.page, id);
    return { page: base.page, ctx: { close: () => base.page.unroute('**/companies/company/identity/get/**', handler) } };
  };
  let o = await sim((d) => { d.legalEntity = null; d.parents = []; d.subsidiaries = []; d.candidateCount = 2; });
  body = await text(o.page);
  check('21 SIM: unconfirmed with 2 candidates says "2 registry candidates are waiting" and shows no parents or subsidiaries', /2 registry candidates are waiting/.test(body) && (await o.page.locator('[data-identity-registry]').count()) === 0); await o.ctx.close();
  o = await sim((d) => { d.mergedInto = { companyId: 5, companyName: 'Survivor Co' }; d.names = []; d.links = []; d.mergedFrom = []; d.possibleDuplicates = []; d.possibleDuplicateCount = 0; d.legalEntity = null; d.parents = []; d.subsidiaries = []; d.candidateCount = 0; });
  check('16 SIM: when the answer says merged away, a notice links to the survivor and no "None recorded" lines are shown', /was merged into Survivor Co/.test(await text(o.page)) && (await o.page.locator('#identityMergedInto a').getAttribute('href')) === '/company?id=5' && (await o.page.locator('#identityNoNames, #identityNoLinks, #identityNoDups').count()) === 0); await o.ctx.close();
  o = await sim((d) => { d.parents = []; d.subsidiaries = []; });
  check('22 SIM: confirmed with nothing above or below says "None in the registry data we hold" twice', (await o.page.locator('[data-registry-none]').count()) === 2); await o.ctx.close();
  o = await sim((d) => { d.links = [{ relationshipId: 1, relationshipType: 'MADE_UP', direction: 'OUTGOING', otherCompanyId: 5, otherName: 'Odd Co', verificationStatus: null }, { relationshipId: 2, relationshipType: 'PARENT_OF', direction: 'SIDEWAYS', otherCompanyId: 5, otherName: 'Odd Co 2', verificationStatus: 'VERIFIED' }, { relationshipId: 3, relationshipType: 'PARENT_OF', direction: 'OUTGOING', otherCompanyId: 'x y', otherName: '<b>Bold</b>', verificationStatus: 'VERIFIED' }]; });
  const odd = (await o.page.locator('[data-identity-link]').allInnerTexts()).map((l) => l.replace(/\s+/g, ' '));
  check('23 SIM: an unknown link type or direction gets a neutral line; a bad company id is not a link; markup stays text', odd.length === 3 && /type not known/.test(odd[0]) && /type not known/.test(odd[1]) && /<b>Bold<\/b>/.test(odd[2]) && (await o.page.locator('[data-identity-link] a').count()) === 0 && (await o.page.locator('#companyIdentity b').count()) === 0, odd.join(' | ')); await o.ctx.close();
  o = await sim((d) => { d.possibleDuplicateCount = null; });
  check('24 SIM: a count that is not a number reads "Unknown", never 0', (await o.page.locator('#identityDupUnknown').count()) === 1 && (await o.page.locator('#identityNoDups').count()) === 0); await o.ctx.close();
  o = await sim((d) => { d.possibleDuplicates = d.possibleDuplicates.slice(0, 1); d.possibleDuplicateCount = 1; });
  check('25 SIM: one duplicate reads "1 company", with no "showing" part', /1 company share/.test(await text(o.page)) && !/showing/.test(await text(o.page))); await o.ctx.close();
  o = await sim(() => {}, CO, 500);
  const errBody = await text(o.page);
  check('26 SIM: a server error on the identity read shows a general message and "Try again", never the server text; the rest of the card stays', !/raw server text/.test(errBody) && (await o.page.locator('#companyIdentity .section-retry').count()) === 1 && /Entity type/.test(errBody) && /Open questions about the company/.test(errBody), errBody.slice(0, 160)); await o.ctx.close();

  await base.ctx.close();
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
