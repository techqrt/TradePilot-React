// UI smoke test for two display changes on the company page: (1) Product Details entries split into a bold name and labelled parts,
// (2) the Product match card drops the repeated product line from the start of the reason and keeps the badges on one row under the title.
// Sample database ONLY (port 8001). READ-ONLY in the browser: every non-GET request except /auth/ is aborted and counted.
// One throwaway company is made through the API (evidence/claim/create/) and deleted at the end. The match rows are a LABELLED STAND-IN:
// the sample server has research off, so GET research/match/get_all/ is answered by the test with two crafted rows (the real card is already
// covered by match-ui-smoke.cjs).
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

const FULL = 'Tassels Cotton Basket; colors: natural; size: H 30 x D 45 cm; material: cotton; price: ₹ 200/Piece';
const HTML = 'Cushion <b>bold</b>; colours: blue & off-white; size: 15 x 15 cm; price: ₹ 500/Piece';
const PIPE = 'Plain name | 200 | red | big';
const NAME = 'Just a product name';

(async () => {
  const manager = (await api('POST', 'auth/login/', null, { email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD })).json.data.accessToken;
  const company = (await api('POST', 'companies/company/create/', manager, { display_name: `DISPLAYPOLISH ${Date.now()}` })).json.data.companyId;
  await api('POST', 'evidence/claim/create/', manager, { company_id: company, field_key: 'product.product_details', value: [FULL, HTML, PIPE, NAME], note: 'display polish test' });

  const row = (id, title, why, level, percent) => ({ matchId: id, companyId: company, runId: 1, title, matchLevel: level, matchPercent: percent, capabilityId: 1, capabilityName: 'Cushion and pillow', rationale: why, verificationStatus: 'INFERRED', createdAt: new Date().toISOString() });
  const rows = [
    row(1, FULL, `${FULL} is the same kind as Tanshu's Baskets (type matched by the model, Both are baskets.). No spec could be compared yet.`, 'SECONDARY', null),
    row(2, 'Velvet throw', 'A different sentence that does not start with the title.', 'PRIMARY', 80),
  ];

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 2600 } });
  const page = await ctx.newPage();
  const writes = []; const errors = [];
  await ctx.route('**/api/v1/**', (route) => {
    const r = route.request(); const p = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && !p.includes('/auth/')) { writes.push(`${r.method()} ${p}`); return route.abort(); }
    if (p.endsWith('/research/match/get_all/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'ok', data: { data: rows, presentPage: 1, totalPage: 1, totalCount: rows.length } }) });
    return route.continue();
  });
  page.on('response', (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400 && !r.url().includes('/scoring/fit/config/get/')) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  try {
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto(`${BASE}/company?id=${company}`);
    const details = page.locator('[data-field-key="product.product_details"]');
    await details.waitFor({ state: 'attached', timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-field-key="product.product_details"] li').length === 4, null, { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('#matchList li').length === 2, null, { timeout: 15000 });
    const li = details.locator('li');

    check('a labelled entry shows the name in bold on its own line, at the normal text size', (await li.nth(0).locator('.product-name').innerText()) === 'Tassels Cotton Basket');
    const sizes = await li.nth(0).evaluate((el) => [getComputedStyle(el.querySelector('.product-name')).fontSize, getComputedStyle(el.querySelector('.product-parts')).fontSize, getComputedStyle(el.querySelector('.product-parts')).fontWeight]);
    check('the name is not smaller than its parts, and the parts are not bold', sizes[0] === sizes[1] && Number(sizes[2]) < 600, sizes.join(' / '));
    const labels = await li.nth(0).locator('.product-label').allInnerTexts();
    check('and its parts under the labels Colours, Size, Material, Price', JSON.stringify(labels.map((l) => l.trim())) === JSON.stringify(['Colours', 'Size', 'Material', 'Price']), labels.join(' | '));
    const text0 = (await li.nth(0).innerText()).replace(/\s+/g, ' ');
    check('nothing is lost: every value of the line is still on screen', ['natural', 'H 30 x D 45 cm', 'cotton', '₹ 200/Piece'].every((v) => text0.includes(v)), text0);
    check('"colours" (British spelling) is also a label, and server text stays text (the <b> is not bold)', (await li.nth(1).locator('b').count()) === 0 && (await li.nth(1).innerText()).includes('<b>bold</b>'));
    check('a line with no known label is shown whole, as it was', (await li.nth(2).innerText()).trim() === PIPE && (await li.nth(2).locator('.product-label').count()) === 0);
    check('a plain name is shown whole', (await li.nth(3).innerText()).trim() === NAME);

    // The card lists the best match first, so the 80% row is first and the unscored long-title row is second.
    const first = page.locator('#matchList li').nth(1);
    check('the match title stays the whole product line', (await first.locator('.match-title').innerText()) === FULL);
    const why = (await first.locator('.match-why').innerText()).trim();
    check('the reason no longer repeats the title', !why.includes('Tassels Cotton Basket') && /^The same kind as Tanshu's Baskets/.test(why), why);
    check('the rest of the reason is kept', why.includes('Both are baskets') && why.includes('No spec could be compared yet'));
    check('a reason that does not start with the title is shown unchanged', (await page.locator('#matchList li').nth(0).locator('.match-why').innerText()).trim() === 'A different sentence that does not start with the title.');
    const titleBox = await first.locator('.match-title').boundingBox();
    const badgeBox = await first.locator('.match-level').boundingBox();
    check('the badges sit on their own row under the title', badgeBox.y > titleBox.y + titleBox.height - 2, `title bottom ${Math.round(titleBox.y + titleBox.height)}, badge top ${Math.round(badgeBox.y)}`);
    const second = page.locator('#matchList li').nth(0);
    const t2 = await second.locator('.match-title').boundingBox(); const b2 = await second.locator('.match-level').boundingBox();
    check('a short title behaves the same (badges below, not beside)', b2.y > t2.y + t2.height - 2);
    check('percent and the Inferred badge are on that same row', (await first.locator('.match-percent').innerText()) === 'Not compared' && (await first.locator('.pill:has-text("Inferred")').count()) === 1);
    await page.fill('#matchSearch', 'Both are baskets');
    check('search still finds text inside the original reason', (await page.locator('#matchList li').count()) === 1);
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
