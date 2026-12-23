// UI smoke test for steps 4 to 8 of the backend research note: Client ID, product details, sales-angle suggestions, recent notices,
// registered owners, worked-out fields (years in business). READ-ONLY in the browser (every non-GET but /auth/ is aborted).
// SAMPLE database only (port 8001). Needs a company with values added through evidence/claim/create and docs/smoke/step48-seed.py (CO=<id>).
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const E = process.env, CO = E.CO;
if (!/:8001\//.test(API + '/') || !CO) { console.error('needs API_URL on :8001 and CO=<company id>'); process.exit(2); }
const results = [];
const check = (name, ok, detail = '') => { results.push(Boolean(ok)); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1200 } });
  const writes = [], errors = [];
  await ctx.route('**/api/v1/**', (route) => {
    const r = route.request(), p = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && !/\/auth\//.test(p)) { writes.push(`${r.method()} ${p}`); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(10000);
  page.on('response', (res) => { if (res.url().includes('/api/v1/') && res.status() >= 400) { const pth = new URL(res.url()).pathname; if (!/\/scoring\/fit\/config\/get\//.test(pth)) errors.push(`${res.status()} ${pth}`); }; });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard');
  await page.goto(`${BASE}/settings`); await page.waitForTimeout(1500);
  await page.goto(`${BASE}/company?id=${CO}`); await page.waitForSelector('#companyProfileRoot .field-card'); await page.waitForTimeout(2000);
  const card = (key) => page.locator(`#companyProfileRoot .field-card[data-field-key="${key}"]`);
  const text = async (key) => (await card(key).count()) ? (await card(key).innerText()) : '';

  // 1 Client ID
  const cid = await text('internal.client_id');
  check('1  Client ID is shown as the server made it', /client id/i.test(cid) && cid.includes(`TP-${String(CO).padStart(6, '0')}`), cid.replace(/\n/g, ' | '));
  check('1b Client ID has no Edit button', (await card('internal.client_id').locator('button:has-text("Edit")').count()) === 0);

  // 3 Product details (list)
  const pd = card('product.product_details');
  const items = await pd.locator('.field-value li').allInnerTexts();
  check('3  Product Details lists one line per product', items.length === 2 && items[0].startsWith('Linen cushion') && items[1].startsWith('Velvet throw'), items.join(' // '));
  check('3b the line is shown as written (pipes kept)', items[0].includes('|'));
  check('3c it carries a status badge', (await pd.locator('.pill, .badge, [class*="pill"]').count()) > 0);

  // 6 Recent notices, 7 Registered owners
  const notices = await card('events.recent_notices').locator('.field-value li').allInnerTexts();
  check('6  Recent notices lists "Type: title"', notices.length === 1 && notices[0].startsWith('Partnership:'), notices.join(' // '));
  const owners = await card('people.registered_owners').locator('.field-value li').allInnerTexts();
  check('7  Registered owners lists "Name, share"', owners.length === 1 && owners[0] === 'Jane Doe, 60%', owners.join(' // '));

  // 8 Worked-out fields
  const yib = card('company.years_in_business');
  const yt = await yib.innerText();
  check('8  Years in Business shows the worked-out number', /years in business/i.test(yt) && /\b11\b/.test(yt), yt.replace(/\n/g, ' | '));
  check('8b it is marked Inferred', /inferred/i.test(yt));
  check('8c it has no Edit button', (await yib.locator('button:has-text("Edit")').count()) === 0);
  check('8d Founded Year shows 2015, not 2,015', (await text('company.founded_year')).split('\n')[1] === '2015');
  const band = await text('company.employee_band');
  check('8e an empty band reads Unknown, not 0 or an error', /Unknown/i.test(band), band.replace(/\n/g, ' | '));

  // 5 Sales-angle suggestions
  await page.waitForSelector('#suggestionList li');
  const rows = await page.locator('#suggestionList li[data-suggestion]').allInnerTexts();
  const angles = rows.filter((t) => t.includes('Sales angle:'));
  check('5  both sales-angle suggestions appear', angles.length === 2, `${rows.length} rows`);
  check('5b they are labelled "Next action"', angles.every((t) => /Next action/.test(t)));
  check('5c the body states the match and the price', angles.some((t) => /Match 100%/.test(t) && /4\.50/.test(t)) && angles.some((t) => /has not entered a price/.test(t)));
  await page.selectOption('#suggestionType', 'NEXT_ACTION');
  await page.waitForTimeout(300);
  check('5d the type filter has "Next action" and finds both', (await page.locator('#suggestionList li[data-suggestion]').count()) === 2);
  check('5e Accept and Dismiss are offered (nothing clicked)', (await page.locator('#suggestionList button:has-text("Accept")').count()) >= 1 && (await page.locator('#suggestionList button:has-text("Dismiss")').count()) >= 1);

  check('9  no write request was attempted', writes.length === 0, writes.join(', '));
  check('10 no error answers from the server', errors.length === 0, errors.join(', '));
  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} checks passed`);
  process.exit(pass === results.length ? 0 : 1);
})();
