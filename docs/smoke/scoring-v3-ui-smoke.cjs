// UI smoke test for list A item 4 (2026-12-11): the screens against scoring setup v3 (active on main since 2026-12-10: Data and evidence
// confidence weighs 0, minimum 6 dimensions that count) and the profile's score fields (backend b851357: nine filled from the current score,
// six retired). SAMPLE DATABASE ONLY: one throwaway company with one manual score (permanent, on a company deleted at the end). The v3 weights
// are a labelled stand-in (SIM) because the sample's own setup weighs every dimension.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const V3 = { PRODUCT_FIT: '18', SOURCING_FIT: '14', CHANNEL_FIT: '12', COMPANY_FIT: '10', GROWTH_TRIGGER: '10', DECISION_MAKER_ACCESS: '10', MARKET_FIT: '8', EXISTING_RELATIONSHIP_STRENGTH: '8', PRICE_FIT: '6', SUSTAINABILITY_FIT: '4', DATA_EVIDENCE_CONFIDENCE: '0' };
const RETIRED = ['volume_potential_score', 'strategic_value_score', 'buying_intent_score', 'lead_score', 'ideal_customer_fit_score', 'prospect_potential'].map((k) => `opportunity.${k}`);

let token = null;
const call = async (method, p, body) => { const r = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; };
const signIn = async (pg, email, password) => { await pg.goto(`${BASE}/login`); await pg.waitForSelector('#loginForm'); await pg.fill('#email', email); await pg.fill('#password', password); await pg.click('#loginForm button'); await pg.waitForURL('**/dashboard', { timeout: 10000 }); };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const browser = await chromium.launch();
  let CO = null;
  try {
    CO = (await call('POST', 'companies/company/create/', { display_name: `SMOKE-${Date.now()} scoring-v3-ui` })).json.data;
    const dims = ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'GROWTH_TRIGGER', 'DECISION_MAKER_ACCESS', 'DATA_EVIDENCE_CONFIDENCE'];
    const made = await call('POST', 'scoring/score/create_manual/', { company_id: CO.companyId, components: dims.map((d, i) => ({ dimension: d, value: 75 + i, rationale: `test ${d}` })) });
    check('0  setup: a throwaway company with one manual score (sample)', made.status === 201, `#${CO.companyId} score ${made.json?.data?.overallScore} ${made.json?.data?.priorityTier}`);

    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1200 } }); const page = await ctx.newPage();
    const posts = []; page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('create_manual')) posts.push(r.url()); });
    await sleep(6000);
    await signIn(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

    // ================= company page: score fields =================
    await page.goto(`${BASE}/company?id=${CO.companyId}`);
    await page.waitForSelector('#companyScores [data-score]', { timeout: 15000 }); await page.waitForSelector('#companyScoreList', { timeout: 15000 });
    const tiles = await page.$$eval('#companyScores [data-score]', (els) => els.map((e) => [e.dataset.score, e.innerText.replace(/\s+/g, ' ')]));
    const profile = (await call('GET', `profile/get/?company_id=${CO.companyId}`)).json.data.modules.flatMap((m) => m.fields);
    const val = (k) => profile.find((f) => f.fieldKey === k)?.value;
    check('1  REAL: the four tiles are Opportunity, Account fit, Buying signal, Research confidence with the server\'s values (no retired "Buying intent")', JSON.stringify(tiles.map((t) => t[0])) === JSON.stringify(['opportunity.opportunity_score', 'opportunity.account_fit_score', 'opportunity.buying_signal_score', 'opportunity.research_confidence']) && tiles.every(([k, text]) => (Number.isFinite(val(k)) ? text.includes(String(val(k))) : /Not scored yet/.test(text))) && val('opportunity.opportunity_score') === made.json.data.overallScore, JSON.stringify(tiles));
    const list = await page.locator('#companyScoreList').innerText();
    const listKeys = await page.$$eval('#companyScoreList [data-field-key]', (els) => els.map((e) => e.dataset.fieldKey));
    const tierWord = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }[made.json.data.priorityTier];
    check('2  REAL: the score list shows Sales Priority in words, the other current fields, and none of the six retired fields', listKeys.includes('opportunity.sales_priority') && !RETIRED.some((k) => listKeys.includes(k)) && new RegExp(`Sales Priority\\s+${tierWord}\\b`, 'i').test(list) && !/\bHIGH\b|\bMEDIUM\b|\bLOW\b/.test(list) && /From the company's current score/.test(list), listKeys.join());
    check('3  REAL: the recommended action group says the sales team fills it in (no longer "research")', /sales team/.test(await page.locator('#companyActionList').innerText()) && !/research has not recommended/.test(await page.locator('#companyActionList').innerText()));

    // SIM: a finished research run is named in words, not as its code.
    await page.route('**/api/v1/profile/get/**', async (r) => { const resp = await r.fetch(); const json = await resp.json(); json.data.modules.forEach((m) => m.fields.forEach((f) => { if (f.fieldKey === 'opportunity.research_status') { f.value = 'STOPPED_THRESHOLDS_MET'; f.verificationStatus = 'INFERRED'; } })); await r.fulfill({ response: resp, json }); });
    await page.reload(); await page.waitForSelector('#companyScoreList [data-field-key="opportunity.research_status"]', { timeout: 15000 });
    const status = await page.locator('#companyScoreList [data-field-key="opportunity.research_status"] .field-value').innerText();
    await page.unroute('**/api/v1/profile/get/**');
    check('4  SIM: Research Status STOPPED_THRESHOLDS_MET reads "Finished", like the research card', status === 'Finished', status);

    // ================= manual score form =================
    await page.goto(`${BASE}/opportunity-score-detail?id=${CO.companyId}`); await page.waitForSelector('#manualSetup', { timeout: 10000 });
    const sampleSetup = (await call('GET', 'scoring/config/get_all/?limit=100')).json.data.data.find((c) => c.status === 'ACTIVE');
    const w = await page.$$eval('[data-weight]', (els) => els.map((e) => [e.dataset.weight, e.innerText]));
    check('5  REAL: the form names the active setup and its minimum, and shows each dimension\'s weight from it', (await page.innerText('#manualSetup')).includes(`version ${sampleSetup.version}`) && /at least 6 of the dimensions that count; you have 0/.test(await page.innerText('#manualSetup')) && w.length === 11 && w.every(([k, t]) => t.includes(`Counts for ${Number(sampleSetup.weights[k])}%`)), JSON.stringify(w.slice(0, 2)));

    await page.route('**/api/v1/scoring/config/get_all/**', async (r) => { const resp = await r.fetch(); const json = await resp.json(); json.data.data.forEach((c) => { if (c.status === 'ACTIVE') { c.version = 3; c.weights = V3; c.minimumDataRules = { minimum_known_dimensions: 6 }; } }); await r.fulfill({ response: resp, json }); });
    await page.reload(); await page.waitForSelector('#manualSetup', { timeout: 10000 });
    const dec = await page.innerText('[data-weight="DATA_EVIDENCE_CONFIDENCE"]');
    check('6  SIM v3: the form says version 3; Product fit counts for 18%; Data and evidence confidence is "not counted (weight 0)"', /version 3/.test(await page.innerText('#manualSetup')) && /Counts for 18%/.test(await page.innerText('[data-weight="PRODUCT_FIT"]')) && /not counted \(weight 0\)/.test(dec), dec);
    const turnOn = async (key) => { await page.check(`#dim-${key}`); await page.fill(`#why-${key}`, `why ${key}`); };
    for (const key of ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'DATA_EVIDENCE_CONFIDENCE']) await turnOn(key);
    await page.click('#manualSave'); await page.waitForTimeout(400);
    check('7  SIM v3: six turned on including the weight-0 one count as 5: refused on screen, no confirmation, nothing sent', /now 5/.test(await page.innerText('#manualTooFew')) && /you have 5/.test(await page.innerText('#manualSetup')) && (await page.locator('#manualConfirm').count()) === 0 && posts.length === 0);
    await turnOn('CHANNEL_FIT');
    await page.click('#manualSave'); await page.waitForSelector('#manualConfirm');
    check('8  SIM v3: a sixth dimension that counts clears the warning and opens the confirmation (nothing sent yet)', (await page.locator('#manualTooFew').count()) === 0 && posts.length === 0);
    await page.click('#manualKeep');
    await page.unroute('**/api/v1/scoring/config/get_all/**');

    // SIM: the setup cannot be read: no setup line, no on-screen minimum (the server decides), no error box.
    await page.route('**/api/v1/scoring/config/get_all/**', (r) => r.abort());
    await page.reload(); await page.waitForSelector('#manualCompany'); await page.waitForTimeout(1200);
    check('9  SIM: when the setup cannot be read the form still works, with no setup line or weights and no error box', (await page.locator('#manualSetup, [data-weight]').count()) === 0 && (await page.locator('#individualScoreForm .alert-danger').count()) === 0);
    await page.unroute('**/api/v1/scoring/config/get_all/**');
    await ctx.close();
  } finally {
    if (CO?.companyId) { const r = await call('DELETE', `companies/company/delete/?company_id=${CO.companyId}`); console.log(`cleanup: throwaway company #${CO.companyId} deleted: HTTP ${r.status}`); }
    await Promise.race([browser.close(), sleep(15000)]);
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
