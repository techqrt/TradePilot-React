// UI smoke test for Settings > "Scoring setup" (GET scoring/config/get_all/, PUT scoring/config/activate/). Sample database ONLY (port
// 8001). Seed drafts first with docs/smoke/scoring-config-seed.py (a ready one, one whose weights add up to 90, one with no formula). The
// suite ACTIVATES the newest ready draft: the setup that was active is retired for good (on the throwaway sample database only).
// Run: . env9.sh; TP_ADMIN_EMAIL=... TP_ADMIN_PASSWORD=... node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/scoring-setup-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite activates a scoring setup and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const login = async (email, password) => {
  for (let i = 0; i < 10; i += 1) {
    const response = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (response.status === 200) return (await response.json()).data.accessToken;
    await pause(7000);
  }
  throw new Error('could not sign in');
};
const signIn = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 20000 });
};
const sum = (w) => Object.values(w).reduce((a, b) => a + Number(b), 0);

(async () => {
  const token = await login(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const list = async () => (await (await fetch(`${API}/scoring/config/get_all/?limit=100`, { headers: { Authorization: `Bearer ${token}` } })).json()).data.data;
  const configs = await list();
  const active = configs.find((c) => c.status === 'ACTIVE');
  const drafts = configs.filter((c) => c.status === 'DRAFT');
  const readyDraft = drafts.find((c) => Math.abs(sum(c.weights) - 100) < 0.001 && c.formulaDescription.trim());
  const badWeights = drafts.find((c) => Math.abs(sum(c.weights) - 100) >= 0.001);
  const noFormula = drafts.find((c) => !c.formulaDescription.trim());
  if (!readyDraft || !badWeights || !noFormula) { console.log('STOP: run docs/smoke/scoring-config-seed.py first'); process.exit(2); }

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1600 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await signIn(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await page.goto(`${BASE}/settings`);
    await page.waitForSelector('#scoringSetupList');
    const versions = await page.$$eval('#scoringSetupList [data-config] b:first-child', (els) => els.map((e) => Number(e.textContent.replace('Version ', ''))));
    check('1 Sales sees every version, newest first, and which one is active', versions.length === configs.length && versions.every((v, i, a) => i === 0 || a[i - 1] > v)
      && (await page.locator('#scoringSetupActive').innerText()).includes(`version ${active.version}`), JSON.stringify(versions));
    check('2 Sales has no Activate button', await page.locator('#scoringSetupCard [data-activate]').count() === 0);
    await page.click(`[data-config-toggle="${active.configId}"]`);
    const details = await page.locator(`[data-config-details="${active.configId}"]`).innerText();
    check('3 details: the formula, eleven weights with a 100% total, the priority levels and the minimum data', details.includes(active.formulaDescription.trim().slice(0, 30))
      && (await page.locator(`[data-config-details="${active.configId}"] tr`).count()) === 12 && (await page.locator(`[data-weight-total="${active.configId}"]`).innerText()) === '100%'
      && details.includes(`High: ${active.priorityThresholds.HIGH} or more`) && details.includes(`at least ${active.minimumDataRules.minimum_known_dimensions} of the 11`), details.slice(0, 200));
    await ctx.close();

    await pause(8000);
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 1600 } });
    const p = await ctx2.newPage();
    p.setDefaultTimeout(15000);
    const activations = [];
    p.on('request', (r) => { if (r.url().includes('/scoring/config/activate/')) activations.push(JSON.parse(r.postData() || '{}')); });
    await signIn(p, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await p.goto(`${BASE}/settings`);
    await p.waitForSelector('#scoringSetupList');
    check('4 Admin: Activate only on drafts', await p.locator('#scoringSetupCard [data-activate]').count() === drafts.length && await p.locator(`[data-activate="${active.configId}"]`).count() === 0);
    check('5 a draft whose weights add up to 90% cannot be activated and says why', await p.locator(`[data-activate="${badWeights.configId}"]`).isDisabled()
      && /add up to 90%/.test(await p.locator(`[data-config-blocked="${badWeights.configId}"]`).innerText()));
    check('6 a draft with no formula cannot be activated and says why', await p.locator(`[data-activate="${noFormula.configId}"]`).isDisabled()
      && /no description/.test(await p.locator(`[data-config-blocked="${noFormula.configId}"]`).innerText()));
    await p.click(`[data-activate="${readyDraft.configId}"]`);
    const text = await p.locator('#activateConfirm').innerText();
    check('7 the confirmation names both versions, says it cannot be undone, and waits for the tick', text.includes(`Activate version ${readyDraft.version}?`) && text.includes(`Version ${active.version} stops being used`)
      && /cannot be undone/.test(text) && await p.locator('#activateYes').isDisabled());
    await p.click('#activateNo');
    check('8 "Keep the current setup" closes it; nothing sent', await p.locator('#activateConfirm').count() === 0 && activations.length === 0);

    await p.route('**/api/v1/scoring/config/activate/', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Conflict', error: ['Only a DRAFT scoring config can be activated'] }) }));
    await p.click(`[data-activate="${readyDraft.configId}"]`); await p.check('#activateSure'); await p.click('#activateYes');
    await p.waitForSelector('#activateConfirm .alert');
    check('9 SIM (stand-in 409): the server\'s reason is shown in the confirmation', /Only a DRAFT/.test(await p.locator('#activateConfirm').innerText()));
    await p.unroute('**/api/v1/scoring/config/activate/');
    await p.route('**/api/v1/scoring/config/activate/', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await p.click('#activateYes');
    await p.waitForSelector('#activateMaybe');
    check('10 SIM (stand-in 500): "it may have been activated", no server text, Yes disabled', !/Traceback/.test(await p.locator('#activateConfirm').innerText()) && await p.locator('#activateYes').isDisabled());
    await p.unroute('**/api/v1/scoring/config/activate/');
    await p.click('#activateNo');
    const stand = activations.length;
    const still = (await list()).find((c) => c.configId === active.configId).status;
    check('11 the stand-ins changed nothing on the server', still === 'ACTIVE', still);

    await p.click(`[data-activate="${readyDraft.configId}"]`); await p.check('#activateSure');
    await p.locator('#activateYes').dblclick();
    await p.waitForSelector('#scoringSetupDone');
    await p.waitForSelector('#scoringSetupList');
    await pause(500);
    check('12 a double click sends ONE request with the id as a number', activations.length === stand + 1 && activations.at(-1).config_id === readyDraft.configId, JSON.stringify(activations.slice(stand)));
    check('13 the list is read again: the new version active, the old one retired, no Activate on either', (await p.locator('#scoringSetupActive').innerText()).includes(`version ${readyDraft.version}`)
      && /Retired/.test(await p.locator(`[data-config="${active.configId}"]`).innerText()) && await p.locator(`[data-activate="${readyDraft.configId}"]`).count() === 0);
    const after = await list();
    check('14 the server agrees', after.find((c) => c.configId === readyDraft.configId).status === 'ACTIVE' && after.find((c) => c.configId === active.configId).status === 'RETIRED');
    await ctx2.close();
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
