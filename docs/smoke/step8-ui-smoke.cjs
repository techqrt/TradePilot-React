// UI smoke test for step 8: entering a score by hand (/opportunity-score-detail?id=<company>, POST scoring/score/create_manual/).
// Sample database ONLY (port 8001). Creates throwaway companies ("S8UI ...") and saves 2 permanent manual scores on them (one as the
// manager, one as a Sales user), then deletes the companies (their scores are hidden with them).
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const tokens = {};
const call = async (who, method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${tokens[who]}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
const created = [];

(async () => {
  for (const [who, email, password] of [['manager', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['sales', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
    tokens[who] = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
  }
  const stamp = Date.now();
  const make = async (who, name) => { const id = (await call(who, 'POST', 'companies/company/create/', { display_name: name })).json.data.companyId; created.push(id); return id; };
  const A = await make('manager', `S8UI A ${stamp}`);
  const S = await make('sales', `S8UI S ${stamp}`);
  const scoreCount = async (id) => (await call('manager', 'GET', `scoring/score/get_all/?company_id=${id}&limit=1`)).json.data.totalCount;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1400 } });
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/v1/')) calls.push({ method: r.method(), path: u.pathname.replace('/api/v1/', ''), body: r.postData() }); });
  const posts = () => calls.filter((c) => c.path === 'scoring/score/create_manual/');
  const signIn = async (p, email, password) => { await p.goto(`${BASE}/login`); await p.waitForSelector('#loginForm'); await p.fill('#email', email); await p.fill('#password', password); await p.click('#loginForm button'); await p.waitForURL('**/dashboard', { timeout: 10000 }); };
  const setRange = (p, key, value) => p.evaluate(([k, v]) => { const el = document.querySelector(`#range-${k}`); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, [key, value]);
  const turnOn = async (p, key, value, why) => { await p.check(`#dim-${key}`); await setRange(p, key, value); await p.fill(`#why-${key}`, why); };
  await signIn(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ---------- opening
  await page.goto(`${BASE}/opportunity-score-detail?id=${A}`); await page.waitForSelector('#manualCompany'); await page.waitForTimeout(600);
  const body0 = await page.locator('main').innerText();
  check('1 the page names the company, shows 0 of 11 scored and no sample content', (await page.innerText('#manualCompany')) === `S8UI A ${stamp}` && /0 of 11 dimensions scored/.test(body0) && !/Demo data|Westfield|TV-0001|\d\d\/100/.test(body0));
  check('2 a company that was never scored says so', /no score yet/.test(await page.innerText('#manualCurrent')));
  check('3 an unscored dimension has no slider and reads "Not scored" (never 0)', (await page.locator('input[type=range]').count()) === 0 && (await page.innerText('#val-COMPANY_FIT')) === 'Not scored');
  for (const bad of ['abc', '0', '1.5', '99999999999999999999']) {
    calls.length = 0;
    await page.goto(`${BASE}/opportunity-score-detail?id=${bad}`); await page.waitForSelector('#manualBadId');
    if (calls.some((c) => c.path === 'companies/company/get/')) check(`4 invalid id ${bad} sends no request`, false);
  }
  check('4 invalid ids show a note and send no company request', true);
  await page.goto(`${BASE}/opportunity-score-detail?id=999999`); await page.waitForSelector('#manualNotFound');
  check('5 a company that does not exist says so plainly', /not found/.test(await page.innerText('#manualNotFound')));

  // ---------- form rules (nothing may be sent)
  await page.goto(`${BASE}/opportunity-score-detail?id=${A}`); await page.waitForSelector('#manualCompany'); calls.length = 0;
  await page.click('#manualSave');
  check('6 saving with nothing scored asks for a dimension and sends nothing', (await page.locator('#manualNone').count()) === 1 && posts().length === 0 && (await page.locator('#manualConfirm').count()) === 0);
  await page.check('#dim-COMPANY_FIT');
  check('7 turning a dimension on starts the slider at 50 and shows the box for the rationale', (await page.innerText('#val-COMPANY_FIT')) === '50/100' && (await page.locator('#why-COMPANY_FIT').count()) === 1);
  await page.click('#manualSave');
  check('8 a dimension without a rationale is refused on screen', /Explain/.test(await page.innerText('#whyerr-COMPANY_FIT')) && posts().length === 0 && (await page.locator('#manualConfirm').count()) === 0);
  await page.fill('#why-COMPANY_FIT', 'x'.repeat(2001)); await page.click('#manualSave');
  check('9 a rationale over 2000 characters is refused on screen', /2000/.test(await page.innerText('#whyerr-COMPANY_FIT')) && posts().length === 0);
  await page.uncheck('#dim-COMPANY_FIT'); await page.waitForTimeout(200);
  check('10 turning a dimension off hides its slider and takes it out of the count', (await page.locator('#range-COMPANY_FIT').count()) === 0 && /0 of 11/.test(await page.innerText('#manualCount')));

  // ---------- too few dimensions: the server refuses, nothing saved
  // Since 2026-12-11 the form reads the active setup and stops too few dimensions itself; to see the SERVER's refusal the setup read is
  // blocked here (the form then leaves the decision to the server, as it does when the setup cannot be read).
  await page.route('**/api/v1/scoring/config/get_all/**', (r) => r.abort());
  await page.reload(); await page.waitForSelector('#manualCompany'); await page.waitForTimeout(800);
  const before = await scoreCount(A);
  for (const [i, key] of ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT'].entries()) await turnOn(page, key, 60 + i, ` why ${i} `);
  await page.click('#manualSave'); await page.waitForSelector('#manualConfirm');
  check('11 the confirmation says the score is permanent and becomes the current one', /cannot be edited or deleted/.test(await page.innerText('#manualWarning')) && /5 of 11/.test(await page.innerText('#manualWarning')));
  await page.click('#manualKeep');
  check('12 "Keep editing" closes the confirmation and sends nothing', (await page.locator('#manualConfirm').count()) === 0 && posts().length === 0);
  await page.click('#manualSave'); await page.waitForSelector('#manualConfirm'); await page.click('#manualYes'); await page.waitForSelector('#manualServerMessage');
  const msg = await page.innerText('#manualServerMessage');
  check('13 too few dimensions: the server\'s own reason is shown, "Nothing was saved", no score added', /Nothing was saved/.test(msg) && /at least/.test(msg) && (await scoreCount(A)) === before && posts().length === 1, msg.slice(0, 120));
  check('14 the form stays editable after a refusal and the server text is the only text shown (no raw JSON)', (await page.locator('#manualSave').isEnabled()) && !/\{|\[object/.test(msg));
  // With the active setup readable the screen itself refuses five dimensions (the sample's setup needs 6), before any confirmation.
  await page.unroute('**/api/v1/scoring/config/get_all/**');
  await page.reload(); await page.waitForSelector('#manualSetup'); await page.waitForTimeout(500);
  for (const [i, key] of ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT'].entries()) await turnOn(page, key, 60 + i, ` why ${i} `);
  calls.length = 0;
  await page.click('#manualSave'); await page.waitForTimeout(400);
  check('14b with the active setup known, five dimensions are refused on screen ("at least 6"), no confirmation, nothing sent', /at least 6 dimensions/.test(await page.innerText('#manualTooFew')) && (await page.locator('#manualConfirm').count()) === 0 && posts().length === 0 && /needs at least 6 of the dimensions that count; you have 5/.test(await page.innerText('#manualSetup')));

  // ---------- a good save, with a double click
  await turnOn(page, 'CHANNEL_FIT', 70, '  channel why  ');
  await page.fill('#manualProduct', '  Cushion covers  '); await page.selectOption('#manualAction', 'SEND_SAMPLE'); await page.fill('#manualPitch', '  Lead with linen  ');
  calls.length = 0;
  await page.click('#manualSave'); await page.waitForSelector('#manualYes');
  await page.dblclick('#manualYes'); await page.waitForSelector('#manualSaved'); await page.waitForTimeout(600);
  const sent = posts();
  const b = sent[0] && JSON.parse(sent[0].body);
  check('15 a double click sends exactly one request', sent.length === 1);
  check('16 the body has the company, six whole-number dimensions, trimmed text and no overall score or tier', b && b.company_id === A && b.components.length === 6 && b.components.every((c) => Number.isInteger(c.value) && c.rationale === c.rationale.trim() && c.rationale) && b.recommended_product === 'Cushion covers' && b.recommended_next_action === 'SEND_SAMPLE' && b.pitch_angle === 'Lead with linen' && !('overall_score' in b) && !('priority_tier' in b) && !('scored_by_type' in b), JSON.stringify(b).slice(0, 160));
  const list = (await call('manager', 'GET', `scoring/score/get_all/?company_id=${A}`)).json.data;
  const saved = (await call('manager', 'GET', `scoring/score/get/?score_id=${list.data[0].scoreId}`)).json.data;
  const dimMap = Object.fromEntries(saved.components.map((c) => [c.dimension, c.value]));
  check('17 the server holds a MANUAL score with the values typed (companies 60-64, channel 70)', list.totalCount === before + 1 && saved.scoredByType === 'MANUAL' && dimMap.COMPANY_FIT === 60 && dimMap.PRICE_FIT === 64 && dimMap.CHANNEL_FIT === 70 && saved.recommendedProduct === 'Cushion covers', JSON.stringify(dimMap));
  check('18 the page says it is saved, shows the score and links to the company', new RegExp(`Score saved: ${saved.overallScore}`).test(await page.innerText('#manualSaved')) && (await page.locator('#manualToCompany').getAttribute('href')) === `/company?id=${A}`);
  check('19 the form is locked after saving, so a second click cannot add another score', (await page.locator('#manualSave').isDisabled()) && (await page.locator('#dim-COMPANY_FIT').isDisabled()));
  check('20 the "current score" line now shows the saved score', new RegExp(`Current score: ${saved.overallScore}`).test(await page.innerText('#manualCurrent')) || new RegExp(`Current score:\\s*${saved.overallScore}`).test((await page.innerText('#manualCurrent')).replace(/\s+/g, ' ')));

  // ---------- where it shows up
  await page.goto(`${BASE}/company?id=${A}`); await page.waitForSelector('#companyScoreOverall'); await page.waitForTimeout(800);
  check('21 the company page shows it as the current score with who entered it and the recommendation', (await page.innerText('#companyScoreOverall')).startsWith(String(saved.overallScore)) && /Entered by a person/.test(await page.innerText('#companyScoreFacts')) && /Cushion covers/.test(await page.innerText('#companyScoreAdvice')));
  check('22 the company page links to the entry form', (await page.locator('#companyScoreEnter').getAttribute('href')) === `/opportunity-score-detail?id=${A}`);
  await page.goto(`${BASE}/opportunity-scoring`); await page.waitForSelector('#scoreTable'); await page.fill('#scoreSearch', `S8UI A ${stamp}`); await page.waitForTimeout(900);
  const row = await page.locator('#scoreTable tbody tr').first().innerText();
  check('23 the queue shows the manual score and its Enter a score link opens the form', new RegExp(String(saved.overallScore)).test(row) && /Entered by a person/.test(row) && (await page.locator(`a[data-score-company="${A}"]`).getAttribute('href')) === `/opportunity-score-detail?id=${A}`);

  // ---------- failures on the second company (nothing blocked is ever written)
  await page.goto(`${BASE}/opportunity-score-detail?id=${S}`); await page.waitForSelector('#manualCompany');
  for (const key of ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'CHANNEL_FIT']) await turnOn(page, key, 40, 'why');
  let mode = '500'; let blocked = 0;
  await page.route('**/scoring/score/create_manual/**', (route) => { blocked += 1; return mode === '500' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["raw text"]}' }) : route.fulfill({ status: 409, contentType: 'application/json', body: '{"status":false,"message":"Conflict","error":["No scoring config is ACTIVE; an ADMIN must approve one"]}' }); });
  await page.click('#manualSave'); await page.click('#manualYes'); await page.waitForSelector('#manualMaybe');
  const t500 = await page.locator('#manualScore').innerText();
  check('24 a server fault says the score may have been saved, shows no raw text and locks the form', blocked === 1 && !/raw text/.test(t500) && (await page.locator('#manualSave').isDisabled()));
  await page.reload(); await page.waitForSelector('#manualCompany');
  for (const key of ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'CHANNEL_FIT']) await turnOn(page, key, 40, 'why');
  mode = '409';
  await page.click('#manualSave'); await page.click('#manualYes'); await page.waitForSelector('#manualNoSetup');
  check('25 "no scoring setup is active" is explained in plain words and the form stays editable', /Nothing was saved/.test(await page.innerText('#manualNoSetup')) && (await page.locator('#manualSave').isEnabled()));
  await page.unroute('**/scoring/score/create_manual/**');
  check('26 nothing was written by the blocked attempts', (await scoreCount(S)) === 0);

  // ---------- Sales
  const sctx = await browser.newContext({ viewport: { width: 1400, height: 1400 } });
  const sp = await sctx.newPage();
  await signIn(sp, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await sp.goto(`${BASE}/opportunity-score-detail?id=${A}`); await sp.waitForSelector('#manualMayNot');
  check('27 a Sales user who neither created nor owns the company cannot save (explained, button disabled)', await sp.locator('#manualSave').isDisabled());
  await sp.goto(`${BASE}/opportunity-score-detail?id=${S}`); await sp.waitForSelector('#manualCompany'); await sp.waitForTimeout(500);
  for (const key of ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'CHANNEL_FIT']) await turnOn(sp, key, 80, 'sales why');
  await sp.click('#manualSave'); await sp.click('#manualYes'); await sp.waitForSelector('#manualSaved');
  const sl = (await call('manager', 'GET', `scoring/score/get_all/?company_id=${S}`)).json.data;
  check('28 a Sales user can score a company they created', sl.totalCount === 1 && sl.data[0].scoredByType === 'MANUAL' && sl.data[0].overallScore === 80);

  await browser.close();
  for (const id of created) await call('manager', 'DELETE', `companies/company/delete/?company_id=${id}`);
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} checks passed`);
  process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
