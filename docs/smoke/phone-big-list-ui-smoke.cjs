// UI smoke: phone width (375px) of the profile cards with researched data, and a very long list (120 entries) with "Show all".
// Sample database ONLY (port 8001). READ-ONLY in the browser: every non-GET except /auth/ is aborted and counted.
// Makes one throwaway company through the API (claims + a stand-in match list in the browser) and deletes it at the end.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: sample database on port 8001 only'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const api = async (method, path, token, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const longTitle = 'Cotton Canvas Tote Bag Large Eco Friendly Reusable Shopping Carry Everyday Use; colors: natural, black, olive green, navy blue; size: 40 x 35 x 12 cm; material: 100% organic cotton canvas 12 oz; price: ₹ 450';
(async () => {
  const manager = (await api('POST', 'auth/login/', null, { email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD })).json.data.accessToken;
  const company = (await api('POST', 'companies/company/create/', manager, { display_name: `PHONE ${Date.now()}` })).json.data.companyId;
  const add = (field, value) => api('POST', 'evidence/claim/create/', manager, { company_id: company, field_key: field, value, note: 'phone test' });
  await add('product.product_details', [longTitle, ...Array.from({ length: 119 }, (_, i) => `Item ${i + 2}; colors: red, blue; size: M; price: ₹ ${100 + i}`)]);
  await add('events.recent_notices', ['Funding: a very long notice text with a-very-long-unbroken-word-' + 'x'.repeat(80)]);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const page = await ctx.newPage();
  const writes = []; const errors = [];
  const rows = [{ matchId: 1, runId: 1, title: longTitle, matchLevel: 'SECONDARY', matchPercent: null, capabilityId: 4, capabilityName: 'Cotton Bags', rationale: `${longTitle} is the same kind as Tanshu's Cotton Bags. No spec could be compared yet.`, verificationStatus: 'INFERRED', createdAt: new Date().toISOString() }];
  await ctx.route('**/api/v1/**', (route) => {
    const r = route.request(); const p = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && !p.includes('/auth/')) { writes.push(`${r.method()} ${p}`); return route.abort(); }
    if (p.endsWith('/research/match/get_all/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: { data: rows, totalCount: 1, page: 1, limit: 100, nextPageUrl: null } }) });
    return route.continue();
  });
  page.on('response', (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400 && !r.url().includes('/scoring/fit/config/get/')) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  const overflow = () => page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
  try {
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto(`${BASE}/company?id=${company}`);
    const card = page.locator('[data-field-key="product.product_details"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-field-key="product.product_details"] li').length > 0, null, { timeout: 20000 });
    await page.locator('#companyMatchRoot .match-title').first().waitFor({ timeout: 15000 }).catch(() => {});
    check('120 entries: 10 shown and the button says "Show all 120"', (await card.locator('li').count()) === 10 && (await card.locator('button.list-toggle').innerText()) === 'Show all 120');
    await card.locator('button.list-toggle').click();
    check('"Show all" opens all 120', (await card.locator('li').count()) === 120);
    await card.locator('button.list-toggle').click();
    check('"Show fewer" returns to 10', (await card.locator('li').count()) === 10);
    const o = await overflow();
    check('phone width: the page does not scroll sideways', o.doc <= o.win + 1, `${o.doc} vs ${o.win}`);
    const box = await card.boundingBox();
    check('phone width: the product card stays inside the screen', box && box.x >= 0 && box.x + box.width <= 376, JSON.stringify(box));
    const notice = page.locator('[data-field-key="events.recent_notices"]');
    const nb = await notice.boundingBox();
    check('phone width: a very long unbroken word stays inside its card', nb && nb.x + nb.width <= 376 && (await notice.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)), JSON.stringify(nb));
    const matchCard = page.locator('#companyMatchRoot');
    check('phone width: the match card shows the whole long title', (await matchCard.innerText()).includes('Cotton Canvas Tote Bag Large Eco Friendly Reusable Shopping Carry Everyday Use'));
    const mb = await matchCard.boundingBox();
    check('phone width: the match card stays inside the screen', mb && mb.x >= 0 && mb.x + mb.width <= 376 && (await matchCard.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)), JSON.stringify(mb));
    await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/phone-company.png` : '/private/tmp/claude-501/s/467694239601/scratchpad/phone-company.png', fullPage: false });
    check('the browser attempted no writes', writes.length === 0, writes.join(', '));
    check('no error answers from the server', errors.length === 0, errors.join(', '));
  } finally {
    await browser.close();
    await api('DELETE', `companies/company/delete/?company_id=${company}`, manager);
  }
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})();
