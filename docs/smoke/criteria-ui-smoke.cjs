// UI smoke test for saved research criteria (research/criteria/*): the Research Criteria screen and the set picker before a run. It WRITES to the
// SAMPLE database only (port 8001): sets named "CUI <tag> ..." (all deleted at the end) and one throwaway company. It refuses any other API address.
// A research run is NEVER started: every research/run/create request is answered by a labelled stand-in (SIM) 409 and only its body is read.
// Needs the manager and sales logins (TP_MANAGER_*, TP_SALES_*).
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const E = process.env;
if (!/:8001\//.test(API + '/')) { console.error('refusing to run: API_URL must be the sample backend on port 8001'); process.exit(2); }
const results = [];
const check = (name, ok, detail = '') => { results.push(Boolean(ok)); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const send = async (method, url, token, body, params) => (await (await fetch(`${API}/${url}${params ? '?' + new URLSearchParams(params) : ''}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json());
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const login = async (email, password) => (await send('POST', 'auth/login/', null, { email, password })).data.accessToken;
  const mtoken = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const tag = String(Date.now()).slice(-7);
  const CO = (await send('POST', 'companies/company/create/', mtoken, { display_name: `CUI ${tag}` })).data.companyId;
  const mine = async () => (await send('GET', 'research/criteria/get_all/', mtoken, null, { search_key: `CUI ${tag}`, limit: 100 })).data.data;
  const browser = await chromium.launch();
  const open = async (email, password) => {
    await pause(7000);
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1400 } });
    const sent = []; const runBodies = [];
    await ctx.route('**/api/v1/**', (route) => {
      const r = route.request(); const p = new URL(r.url()).pathname;
      if (r.method() === 'POST' && /\/research\/run\/create\/$/.test(p)) { runBodies.push(JSON.parse(r.postData() || '{}')); return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Conflict', error: ['SIM stand-in: no run was started'] }) }); }
      const ok = /\/research\/criteria\/(create|update|delete)\/$/.test(p);
      if (r.method() !== 'GET' && !/\/auth\//.test(p) && !ok) return route.abort();
      if (ok) sent.push({ method: r.method(), p, url: r.url(), body: r.postData() ? JSON.parse(r.postData()) : null });
      return route.continue();
    });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000);
    return { ctx, page, sent, runBodies };
  };
  const m = await open(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const { page, sent } = m;
  await page.goto(`${BASE}/research-criteria`); await page.waitForSelector('#criteriaPanel'); await page.waitForTimeout(800);
  check('1  REAL: the screen opens with no "Demo data" badge', (await page.locator('.demo-badge, :text("Demo data")').count()) === 0);

  await page.click('#criteriaNew'); await page.waitForSelector('#criteriaForm');
  check('2  REAL: the form shows 12 questions from the server, three depths, a recency list, the sources with their state, and web search + website ticked by default', (await page.locator('#criteriaQuestions input').count()) === 12 && (await page.locator('#criteriaDepth option').count()) === 3 && (await page.locator('#criteriaSources input').count()) === 4 && (await page.locator('#criteriaSources input:checked').count()) === 2 && /Available|Switched off/.test(await page.locator('#criteriaSources').innerText()));
  // Since 2026-12-10 the server applies the threshold (enforced: true); the note follows the chosen option (list A item 3, 2026-12-11).
  const note = () => page.locator('#criteriaThresholdNote').innerText();
  const notes = {};
  for (const v of ['PREFER_CORROBORATED', 'TWO_INDEPENDENT', 'ANY_SOURCE']) { await page.selectOption('#criteriaThreshold', v); notes[v] = await note(); }
  check('3  REAL: the threshold note follows the choice and says what happens when a run ends (the server marks every choice applied)', /Nothing extra/.test(notes.ANY_SOURCE) && /two kinds of source/.test(notes.PREFER_CORROBORATED) && /every field the run found/.test(notes.TWO_INDEPENDENT) && Object.values(notes).every((t) => /verification status is never changed/.test(t) && !/not applied yet/.test(t)), JSON.stringify(notes));
  await page.route('**/api/v1/research/criteria/options/get/**', async (r) => { const resp = await r.fetch(); const json = await resp.json(); json.data.evidenceThresholds.forEach((t) => { t.enforced = false; }); await r.fulfill({ response: resp, json }); });
  await page.reload(); await page.waitForSelector('#criteriaPanel'); await page.waitForTimeout(800);
  await page.click('#criteriaNew'); await page.waitForSelector('#criteriaForm');
  check('3  SIM: a server that marks the threshold not applied gets the old "saved but not applied yet" note', /not applied yet/.test(await note()));
  await page.unroute('**/api/v1/research/criteria/options/get/**');
  await page.reload(); await page.waitForSelector('#criteriaPanel'); await page.waitForTimeout(800);
  await page.click('#criteriaNew'); await page.waitForSelector('#criteriaForm');
  await page.click('#criteriaSave');
  check('4  REAL: no name and no question is refused on screen with no request', /Give the set a name/.test(await page.locator('#criteriaNameError').innerText()) && /at least one question/.test(await page.locator('#criteriaQuestionsError').innerText()) && sent.length === 0);
  await page.fill('#criteriaName', `CUI ${tag} A`);
  await page.locator('#criteriaQuestions input').nth(0).check(); await page.locator('#criteriaQuestions input').nth(1).check();
  await page.uncheck('[data-source="LLM_WEB_SEARCH"]'); await page.uncheck('[data-source="WEBSITE_FETCH"]'); await page.click('#criteriaSave');
  check('5  REAL: with neither web search nor the website ticked it is refused on screen, no request', /web search or the website reader/.test(await page.locator('#criteriaSourcesError').innerText()) && sent.length === 0);
  await page.check('[data-source="WEBSITE_FETCH"]'); await page.selectOption('#criteriaDepth', 'DEEP_DIVE');
  await page.dblclick('#criteriaSave'); await page.waitForSelector('#criteriaNote'); await page.waitForTimeout(600);
  const made = (await mine()).find((s) => s.name === `CUI ${tag} A`);
  check('6  REAL: ONE request on a double click; body has the name, two questions, DEEP_DIVE, the default threshold and recency, the website source', sent.length === 1 && made && JSON.stringify(sent[0].body) === JSON.stringify({ name: `CUI ${tag} A`, questions: made.questions, sources: ['WEBSITE_FETCH'], depth: 'DEEP_DIVE', evidence_threshold: 'ANY_SOURCE', recency: 'MONTHS_24' }) && made.questions.length === 2);
  check('7  REAL: the list shows the set (2 of 12 questions, Deep dive, created by the manager) and the form is closed', /2 of 12/.test(await page.locator(`tr[data-criteria="${made.criteriaId}"]`).innerText()) && /Deep dive/i.test(await page.locator(`tr[data-criteria="${made.criteriaId}"]`).innerText()) && (await page.locator('#criteriaForm').count()) === 0);

  sent.length = 0;
  await page.click('#criteriaNew'); await page.fill('#criteriaName', `cui ${tag} a`); await page.locator('#criteriaQuestions input').nth(2).check(); await page.click('#criteriaSave'); await page.waitForTimeout(800);
  check('8  REAL: the same name in other letters is a 409 shown beside the name; the form stays open with its text', /already exists/.test(await page.locator('#criteriaNameError').innerText()) && (await page.inputValue('#criteriaName')) === `cui ${tag} a`);
  await page.click('#criteriaCancel');

  sent.length = 0;
  await page.click(`[data-edit="${made.criteriaId}"]`); await page.waitForSelector('#criteriaForm');
  check('9  REAL: an untouched edit form has Save disabled', await page.locator('#criteriaSave').isDisabled());
  await page.selectOption('#criteriaRecency', 'DAYS_90'); await page.click('#criteriaSave'); await page.waitForSelector('#criteriaNote'); await page.waitForTimeout(500);
  check('10 REAL: an edit sends ONLY what changed (the recency) and it is saved', sent.length === 1 && JSON.stringify(sent[0].body) === JSON.stringify({ criteria_id: made.criteriaId, recency: 'DAYS_90' }) && (await mine()).find((s) => s.criteriaId === made.criteriaId).recency === 'DAYS_90');

  // search and filter
  await send('POST', 'research/criteria/create/', mtoken, { name: `CUI ${tag} B`, questions: [made.questions[0]], sources: ['LLM_WEB_SEARCH'], depth: 'STANDARD' });
  await page.fill('#criteriaSearch', `CUI ${tag}`); await page.waitForTimeout(1200);
  check('11 REAL: search by name finds both sets', (await page.locator('#criteriaTable tbody tr').count()) === 2);
  await page.selectOption('#criteriaDepthFilter', 'STANDARD'); await page.waitForTimeout(900);
  check('12 REAL: the depth filter narrows it to the Standard one', (await page.locator('#criteriaTable tbody tr').count()) === 1 && /CUI .* B/.test(await page.locator('#criteriaTable').innerText()));
  await page.selectOption('#criteriaDepthFilter', ''); await page.waitForTimeout(900);

  // the picker before a run
  await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000);
  await page.goto(`${BASE}/company?id=${CO}`); await page.waitForSelector('#researchStart:not([disabled])', { timeout: 10000 });
  await page.click('#researchStart'); await page.waitForSelector('#researchCriteria');
  const names = await page.locator('#researchCriteria option').allInnerTexts();
  check('13 REAL: the run confirmation offers "None" first, then the saved sets', /None/.test(names[0]) && names.some((n) => n === `CUI ${tag} A`));
  await page.selectOption('#researchCriteria', String(made.criteriaId));
  check('14 REAL: choosing a set summarises it and says the run keeps its own copy', /2 of 12 questions, deep dive depth, last 90 days.*own copy/i.test(await page.locator('#researchCriteriaSummary').innerText()));
  await page.click('#researchYes'); await page.waitForTimeout(800);
  check('15 SIM: the run request carries the chosen set as a NUMBER (the server was NOT asked: stand-in 409)', m.runBodies.length === 1 && m.runBodies[0].criteria_id === made.criteriaId && m.runBodies[0].company_id === CO);
  await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000);
  await page.goto(`${BASE}/company?id=${CO}`); await page.waitForSelector('#researchStart:not([disabled])'); await page.click('#researchStart'); await page.waitForSelector('#researchCriteria'); await page.click('#researchYes'); await page.waitForTimeout(800);
  check('16 SIM: with "None" no criteria_id is sent', m.runBodies.length === 2 && !('criteria_id' in m.runBodies[1]));

  // Sales: sees, cannot change the manager's; can make and change their own
  const s = await open(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await s.page.goto(`${BASE}/research-criteria`); await s.page.waitForSelector('#criteriaTable'); await s.page.fill('#criteriaSearch', `CUI ${tag}`); await s.page.waitForTimeout(1200);
  check('17 REAL: Sales sees the manager\'s sets but Edit and Delete are disabled', (await s.page.locator('[data-edit]').count()) === 2 && (await s.page.locator('[data-edit]:not([disabled])').count()) === 0 && (await s.page.locator('[data-delete]:not([disabled])').count()) === 0);
  await s.page.click('#criteriaNew'); await s.page.fill('#criteriaName', `CUI ${tag} S`); await s.page.locator('#criteriaQuestions input').nth(0).check(); await s.page.click('#criteriaSave'); await s.page.waitForSelector('#criteriaNote'); await s.page.waitForTimeout(500);
  const smine = (await mine()).find((x) => x.name === `CUI ${tag} S`);
  check('18 REAL: Sales can save a set of their own and then change it', smine && smine.createdByName && (await s.page.locator(`[data-edit="${smine.criteriaId}"]:not([disabled])`).count()) === 1);
  await s.ctx.close();

  // delete
  sent.length = 0;
  await page.goto(`${BASE}/research-criteria`); await page.waitForSelector('#criteriaTable'); await page.fill('#criteriaSearch', `CUI ${tag} A`); await page.waitForTimeout(1200);
  await page.click(`[data-delete="${made.criteriaId}"]`); await page.waitForSelector('#criteriaDeleteConfirm');
  await page.click('#criteriaDeleteNo');
  check('19 REAL: "Keep it" sends nothing', sent.length === 0 && (await page.locator('#criteriaDeleteConfirm').count()) === 0);
  await page.click(`[data-delete="${made.criteriaId}"]`); await page.waitForSelector('#criteriaDeleteConfirm');
  await page.dblclick('#criteriaDeleteYes'); await page.waitForSelector('#criteriaNote'); await page.waitForTimeout(500);
  check('20 REAL: "Yes, delete" sends ONE request with the id in the address; the set is gone from the server', sent.length === 1 && sent[0].method === 'DELETE' && new URL(sent[0].url).searchParams.get('criteria_id') === String(made.criteriaId) && !(await mine()).some((x) => x.criteriaId === made.criteriaId));

  // cleanup
  for (const x of await mine()) await send('DELETE', 'research/criteria/delete/', mtoken, null, { criteria_id: x.criteriaId });
  await send('DELETE', 'companies/company/delete/', mtoken, null, { company_id: CO });
  await browser.close();
  const passed = results.filter(Boolean).length; console.log(`\n${passed}/${results.length} checks passed`); process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error('SUITE ERROR', e); process.exit(1); });
