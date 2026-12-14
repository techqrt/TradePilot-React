// UI smoke test for Settings > "Commercial fit setup" (GET scoring/fit/config/get/ by id, PUT scoring/fit/config/activate/). Sample database ONLY (port 8001).
// Seed first: FIT_VERSIONS=1 FIT_FLAWED=1 through docs/smoke/fit-config-seed.py (one ready draft, one whose weights add up to 90, one with no description).
// The suite ACTIVATES the ready draft: the active setup is retired for good (throwaway sample database only).
// Run: . $S/envS.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/fit-setup-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite activates a fit setup and must only run against the sample database on port 8001'); process.exit(2); }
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
  const list = async () => {
    const found = [];
    for (let id = 1; id <= 40; id += 1) {
      const r = await fetch(`${API}/scoring/fit/config/get/?fit_config_id=${id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.status === 200) found.push((await r.json()).data);
    }
    return found.sort((a, b) => b.version - a.version);
  };
  const configs = await list();
  const active = configs.find((c) => c.status === 'ACTIVE');
  const drafts = configs.filter((c) => c.status === 'DRAFT');
  const readyDraft = drafts.find((c) => Math.abs(sum(c.weights) - 100) < 0.001 && (c.description || '').trim());
  const badWeights = drafts.find((c) => Math.abs(sum(c.weights) - 100) >= 0.001);
  const noText = drafts.find((c) => !(c.description || '').trim());
  if (!active || !readyDraft || !badWeights || !noText) { console.log('STOP: need an ACTIVE setup and the drafts from fit-config-seed.py (FIT_FLAWED=1)'); process.exit(2); }

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1600 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await signIn(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await page.goto(`${BASE}/settings`);
    await page.waitForSelector('#fitSetupList');
    const versions = await page.$$eval('#fitSetupList [data-fit-config] b:first-child', (els) => els.map((e) => Number(e.textContent.replace('Version ', ''))));
    check('1 Sales sees every version, newest first, and which one is active', versions.length === configs.length && versions.every((v, i, a) => i === 0 || a[i - 1] > v)
      && (await page.locator('#fitSetupActive').innerText()).includes(`version ${active.version}`), JSON.stringify(versions));
    check('2 Sales has no Activate button', await page.locator('#fitSetupCard [data-fit-activate]').count() === 0);
    await page.click(`[data-fit-toggle="${active.fitConfigId}"]`);
    const details = await page.locator(`[data-fit-details="${active.fitConfigId}"]`).innerText();
    check('3 details: the rules text, five weights with a 100% total, wanted sizes and prices, the minimum',
      details.includes((active.description || '').trim().slice(0, 25)) && (await page.locator(`[data-fit-details="${active.fitConfigId}"] tr`).count()) === 6
      && (await page.locator(`[data-fit-total="${active.fitConfigId}"]`).innerText()) === '100%' && details.includes(active.wantedBands[0]) && details.includes(active.wantedPricePositions[0])
      && details.includes(`at least ${active.minimumKnownCriteria} of the five`), details.slice(0, 220));
    await ctx.close();

    await pause(8000);
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 1600 } });
    const p = await ctx2.newPage();
    p.setDefaultTimeout(15000);
    const activations = [];
    p.on('request', (r) => { if (r.url().includes('/scoring/fit/config/activate/')) activations.push(JSON.parse(r.postData() || '{}')); });
    await signIn(p, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await p.goto(`${BASE}/settings`);
    await p.waitForSelector('#fitSetupList');
    check('4 Admin: Activate only on drafts', await p.locator('#fitSetupCard [data-fit-activate]').count() === drafts.length && await p.locator(`[data-fit-activate="${active.fitConfigId}"]`).count() === 0);
    check('5 weights adding up to 90% block Activate and say why', await p.locator(`[data-fit-activate="${badWeights.fitConfigId}"]`).isDisabled()
      && /add up to 90%/.test(await p.locator(`[data-fit-blocked="${badWeights.fitConfigId}"]`).innerText()));
    check('6 no description blocks Activate and says why', await p.locator(`[data-fit-activate="${noText.fitConfigId}"]`).isDisabled()
      && /no description/.test(await p.locator(`[data-fit-blocked="${noText.fitConfigId}"]`).innerText()));
    await p.click(`[data-fit-activate="${readyDraft.fitConfigId}"]`);
    const text = await p.locator('#fitActivateConfirm').innerText();
    check('7 the confirmation names both versions, says it cannot be undone, waits for the tick', text.includes(`Activate fit setup version ${readyDraft.version}?`)
      && text.includes(`Version ${active.version} stops being used`) && /cannot be undone/.test(text) && await p.locator('#fitActivateYes').isDisabled());
    await p.click('#fitActivateNo');
    check('8 "Keep the current setup" closes it; nothing sent', await p.locator('#fitActivateConfirm').count() === 0 && activations.length === 0);

    await p.route('**/api/v1/scoring/fit/config/activate/', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Conflict', error: ['Only a DRAFT fit config can be activated'] }) }));
    await p.click(`[data-fit-activate="${readyDraft.fitConfigId}"]`); await p.check('#fitActivateSure'); await p.click('#fitActivateYes');
    await p.waitForSelector('#fitActivateConfirm .alert');
    check('9 SIM (stand-in 409): the server\'s reason is shown', /Only a DRAFT/.test(await p.locator('#fitActivateConfirm').innerText()));
    await p.unroute('**/api/v1/scoring/fit/config/activate/');
    await p.route('**/api/v1/scoring/fit/config/activate/', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["Traceback secret"]}' }));
    await p.click('#fitActivateYes');
    await p.waitForSelector('#fitActivateMaybe');
    check('10 SIM (stand-in 500): "may have been activated", no server text, Yes disabled', !/Traceback/.test(await p.locator('#fitActivateConfirm').innerText()) && await p.locator('#fitActivateYes').isDisabled());
    await p.unroute('**/api/v1/scoring/fit/config/activate/');
    await p.click('#fitActivateNo');
    const stand = activations.length;
    const still = (await list()).find((c) => c.fitConfigId === active.fitConfigId).status;
    check('11 the stand-ins changed nothing on the server', still === 'ACTIVE', still);

    await p.click(`[data-fit-activate="${readyDraft.fitConfigId}"]`); await p.check('#fitActivateSure');
    await p.locator('#fitActivateYes').dblclick();
    await p.waitForSelector('#fitSetupDone');
    await p.waitForSelector('#fitSetupList');
    await pause(500);
    check('12 a double click sends ONE request with the id as a number', activations.length === stand + 1 && activations.at(-1).fit_config_id === readyDraft.fitConfigId, JSON.stringify(activations.slice(stand)));
    check('13 the list is read again: new version active, old retired, no Activate on either', (await p.locator('#fitSetupActive').innerText()).includes(`version ${readyDraft.version}`)
      && /Retired/.test(await p.locator(`[data-fit-config="${active.fitConfigId}"]`).innerText()) && await p.locator(`[data-fit-activate="${readyDraft.fitConfigId}"]`).count() === 0);
    const after = await list();
    check('14 the server agrees', after.find((c) => c.fitConfigId === readyDraft.fitConfigId).status === 'ACTIVE' && after.find((c) => c.fitConfigId === active.fitConfigId).status === 'RETIRED');
    await ctx2.close();
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
