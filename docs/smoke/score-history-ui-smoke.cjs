// UI smoke test for the score history on the company page (GET scoring/score/get_all/ with company_id, GET scoring/score/get/ per row).
// Sample database ONLY (port 8001): it creates a throwaway company ("HISTUI...") with six PERMANENT scores (scores cannot be deleted) and
// scores it once more from the screen, then deletes the company (soft). Run: . env9.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/score-history-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes PERMANENT scores and must only run against the sample database on port 8001'); process.exit(2); }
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
let manager;
const call = async (method, p, body, token = manager) => {
  const response = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};
const DIMS = ['COMPANY_FIT', 'PRODUCT_FIT', 'MARKET_FIT', 'SOURCING_FIT', 'PRICE_FIT', 'CHANNEL_FIT'];

(async () => {
  manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const managerName = (await call('GET', 'auth/me/')).json.data.name;
  const stamp = `HISTUI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Co` })).json.data.companyId;
  const ids = [];
  const manual = async (value) => { const r = await call('POST', 'scoring/score/create_manual/', { company_id: companyId, components: DIMS.map((dimension) => ({ dimension, value, rationale: `${stamp} ${dimension} reason` })), recommended_product: `${stamp} product` }); ids.push(r.json.data.scoreId); };
  const system = async () => { const r = await call('POST', 'scoring/score/create/', { company_id: companyId }); ids.push(r.json.data.scoreId); };
  // oldest to newest: system, manual 90, manual 20, system, manual 55 (CURRENT), system (newest, but not current)
  for (const step of [system, () => manual(90), () => manual(20), system, () => manual(55), system]) { await step(); await pause(1100); }
  const truth = (await call('GET', `scoring/score/get_all/?company_id=${companyId}&limit=100`)).json.data;
  const current = (await call('GET', `research/brief/get/?company_id=${companyId}`)).json.data.score.scoreId;
  console.log('scores', ids, 'current', current);

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1200 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const lists = [];
    const gets = [];
    page.on('request', (r) => {
      if (r.url().includes('/scoring/score/get_all/')) lists.push(new URL(r.url()).searchParams);
      if (r.url().includes('/scoring/score/get/')) gets.push(new URL(r.url()).searchParams.get('score_id'));
    });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto(`${BASE}/company?id=${companyId}`);
    await page.waitForSelector('#scoreHistoryToggle', { state: 'attached', timeout: 15000 });
    await page.locator('#companyScore').scrollIntoViewIfNeeded();
    await pause(800);
    check('1 the history is closed at first and nothing is asked for it', lists.length === 0 && await page.locator('#scoreHistoryList').count() === 0);

    await page.click('#scoreHistoryToggle');
    await page.waitForSelector('#scoreHistoryList');
    const p1 = lists[0];
    check('2 opening asks once for this company, page 1, 5 a page, no type', lists.length === 1 && p1.get('company_id') === String(companyId) && p1.get('page_num') === '1' && p1.get('limit') === '5' && !p1.has('scored_by_type') && !p1.has('page'), lists.map(String).join(' | '));
    const shown = await page.$$eval('#scoreHistoryList [data-history-score]', (els) => els.map((el) => Number(el.dataset.historyScore)));
    check('3 six scores counted, the five newest shown newest first like the server', (await page.locator('#scoreHistoryCount').innerText()) === '6 scores' && JSON.stringify(shown) === JSON.stringify(truth.data.slice(0, 5).map((x) => x.scoreId)), JSON.stringify(shown));
    const badges = await page.$$eval('#scoreHistoryList [data-current]', (els) => els.map((el) => Number(el.closest('[data-history-score]').dataset.historyScore)));
    check('4 "Current score" marks the score the brief names (the newest MANUAL one), not the newest row', JSON.stringify(badges) === JSON.stringify([current]) && current !== shown[0], `${badges} vs newest ${shown[0]}`);
    const rowText = async (id) => (await page.locator(`[data-history-score="${id}"]`).innerText()).replace(/\s+/g, ' ');
    const sys = await rowText(ids[5]);
    check('5 a server score with too little data reads "No overall score", never 0, and says it was calculated by the server', /No overall score/.test(sys) && !/\b0 \/ 100/.test(sys) && /Calculated by the server/.test(sys), sys);
    const man = await rowText(ids[4]);
    check('6 a score entered by a person shows its number, tier, who entered it and the product', /55 \/ 100/.test(man) && /priority/i.test(man) && man.includes(`Entered by a person (${managerName})`) && man.includes(`${stamp} product`), man);
    await page.click('#scoreHistory button:has-text("Next")');
    await page.waitForFunction((id) => document.querySelector(`[data-history-score="${id}"]`), ids[0]);
    check('7 Next shows the oldest score on page 2 ("Showing 6–6 of 6")', (await page.locator('#scoreHistoryRange').innerText()).includes('6–6 of 6') && lists.at(-1).get('page_num') === '2');
    await page.selectOption('#scoreHistoryType', 'MANUAL');
    await page.waitForFunction(() => document.querySelector('#scoreHistoryCount')?.textContent === '3 scores');
    const manualShown = await page.$$eval('#scoreHistoryList [data-history-score]', (els) => els.map((el) => Number(el.dataset.historyScore)));
    check('8 "Entered by a person" asks with scored_by_type=MANUAL from page 1 and lists the three manual scores', lists.at(-1).get('scored_by_type') === 'MANUAL' && lists.at(-1).get('page_num') === '1' && JSON.stringify(manualShown) === JSON.stringify([ids[4], ids[2], ids[1]]), JSON.stringify(manualShown));
    const before = gets.length;
    await page.click(`[data-history-score="${ids[1]}"] button:has-text("Show dimensions")`);
    await page.waitForSelector(`[data-history-dimensions="${ids[1]}"] [data-dimension]`);
    const dims = await page.$$eval(`[data-history-dimensions="${ids[1]}"] [data-dimension]`, (els) => els.map((el) => el.dataset.dimension));
    const dimText = (await page.locator(`[data-history-dimensions="${ids[1]}"]`).innerText()).replace(/\s+/g, ' ');
    const scoredCount = (dimText.match(/90 \/ 100/g) || []).length;
    const notScored = (dimText.match(/Not scored/g) || []).length;
    check('9 "Show dimensions" reads that one score: all 11 dimensions, the six entered at 90, the five left out read "Not scored" (not "Not enough data")', gets.slice(before).includes(String(ids[1])) && dims.length === 11 && scoredCount === 6 && notScored === 5 && !/Not enough data/.test(dimText), `${dims.length} dims, ${scoredCount} at 90, ${notScored} not scored`);
    await page.click(`[data-history-score="${ids[1]}"] button:has-text("Hide dimensions")`);
    check('10 "Hide dimensions" closes it', await page.locator(`[data-history-dimensions="${ids[1]}"]`).count() === 0);

    // a new score from the card reads the history again
    await page.selectOption('#scoreHistoryType', '');
    await page.waitForFunction(() => document.querySelector('#scoreHistoryCount')?.textContent === '6 scores');
    await page.click('#companyScoreStart'); await page.click('#scoreYes');
    await page.waitForSelector('#companyScoreSaved');
    await page.waitForFunction(() => document.querySelector('#scoreHistoryCount')?.textContent === '7 scores');
    check('11 "Score this company" adds a score and the open history reads 7 at once', true);

    // stand-ins
    await page.route('**/api/v1/scoring/score/get_all/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'x', error: ['Traceback secret'] }) }));
    await page.selectOption('#scoreHistoryType', 'SYSTEM');
    await page.waitForSelector('#scoreHistoryRetry');
    const errText = await page.locator('#scoreHistory').innerText();
    check('12 SIM (stand-in 500): a general error and "Try again", no server text', !/Traceback/.test(errText));
    await page.unroute('**/api/v1/scoring/score/get_all/**');
    await page.click('#scoreHistoryRetry');
    await page.waitForFunction(() => document.querySelector('#scoreHistoryCount')?.textContent === '4 scores');
    check('13 "Try again" reads it again (4 server scores)', true);
    await page.route('**/api/v1/scoring/score/get_all/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: { presentPage: 1, totalPage: 1, totalCount: 0, data: [] } }) }));
    await page.selectOption('#scoreHistoryType', 'MANUAL');
    await page.waitForSelector('#scoreHistoryEmpty');
    check('14 SIM (stand-in empty answer): "No scores of this kind."', (await page.locator('#scoreHistoryEmpty').innerText()) === 'No scores of this kind.');
    await page.unroute('**/api/v1/scoring/score/get_all/**');
    await page.click('#scoreHistoryToggle');
    check('15 "Hide score history" closes it', await page.locator('#scoreHistoryList').count() === 0);
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
    await call('DELETE', `companies/company/delete/?company_id=${companyId}`);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
