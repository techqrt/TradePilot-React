// UI smoke test: source links on the company page's profile cards, and the product list in the "Product Categories" card.
// READ-ONLY in the browser (every non-GET is aborted). SAMPLE database only (port 8001). Needs a company seeded with
// profile-source-seed.py (CO=<id>), and the manager login. It also CLICKS each source link and fetches the page it points to.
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
  const writes = [];
  let blockClaims = false;
  await ctx.route('**/api/v1/**', (route) => {
    const r = route.request(), p = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && !/\/auth\//.test(p)) { writes.push(`${r.method()} ${p}`); return route.abort(); }
    if (blockClaims && /\/evidence\/claim\/get_all\//.test(p)) return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(10000);
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard');
  const show = async () => { await page.goto(`${BASE}/settings`); await page.waitForTimeout(1500); await page.goto(`${BASE}/company?id=${CO}`); await page.waitForSelector('.field-card'); await page.waitForTimeout(1500); };
  await show();
  const card = (key) => page.locator(`#companyBriefFacts .field-card[data-field-key="${key}"]`);
  const profileCard = (key) => page.locator(`#companyProfileRoot .field-card[data-field-key="${key}"]`);

  // Product list in the brief's Primary Product Category card
  const prim = card('product.primary_product_category');
  check('1  the brief card is now titled "Product Categories"', (await prim.locator('.field-label').textContent()) === 'Product Categories');
  const items = await prim.locator('.field-value li').allInnerTexts();
  check('2  it lists every product category, "Accessories" first', items.join('|') === 'Accessories|Pet Bowls|Placemats|Toy Baskets|Treat Jars', items.join('|'));
  check('3  the single primary value "Pet bowls" is not shown there', !(await prim.innerText()).includes('Pet bowls'));
  const pp = profileCard('product.primary_product_category');
  check('3b the profile card keeps its own primary value untouched', (await pp.locator('.field-label').textContent()) === 'Primary Product Category' && (await pp.innerText()).includes('Pet bowls'));

  // Source links
  const links = await page.locator('.field-card .profile-source a').evaluateAll((as) => as.map((a) => ({ href: a.href, text: a.textContent, rel: a.rel, target: a.target, key: a.closest('.field-card').dataset.fieldKey, inBrief: Boolean(a.closest('#companyBriefFacts')) })));
  check('4  source links appear on cards that have claims', links.length >= 2, links.map((l) => l.key).join(', '));
  check('5  every link opens in a new tab, noopener, http(s) only', links.every((l) => l.target === '_blank' && /noopener/.test(l.rel) && /^https?:/.test(l.href)));
  const type = links.find((l) => l.key === 'company.business_type');
  check('6  Business Type shows its own source title', type && type.text === 'Directory entry', type && type.text);
  check('7  the product card shows the LIST claim\'s source, not the primary one', links.find((l) => l.inBrief && l.key === 'product.primary_product_category')?.text === 'Park Life Designs shop' && links.find((l) => !l.inBrief && l.key === 'product.primary_product_category')?.text === 'Park Life Designs home page');
  const noClaim = await page.locator('.field-card:not(:has(.profile-source))').count();
  check('8  cards without a claim show no source line', noClaim > 50, `${noClaim} cards`);

  // Click each distinct link and read the page it leads to
  for (const l of [...new Map(links.map((x) => [x.href, x])).values()]) {
    const locator = page.locator(`.field-card .profile-source a[href="${l.href}"]`).first();
    const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 15000 }).catch(() => null), locator.click()]);
    let status = 'no tab opened', title = '';
    if (popup) { await popup.waitForURL(/^https?:/, { timeout: 15000 }).catch(() => {}); await popup.waitForLoadState('load', { timeout: 15000 }).catch(() => {}); title = await popup.title().catch(() => ''); const url = popup.url(); status = `opened ${url}`; await popup.close(); }
    let http = 'n/a';
    try { const res = await fetch(l.href, { redirect: 'follow' }); http = res.status; } catch (e) { http = `error ${e.cause?.code || e.message}`; }
    check(`9  click "${l.text}" opens ${l.href}`, popup && http === 200, `${status}; page title "${title}"; HTTP ${http}`);
  }
  check('10 nothing was written', writes.length === 0, writes.join('; '));

  // Claims unreadable: the profile still shows, no source lines
  blockClaims = true; await show();
  check('11 claims blocked: profile card still shows, with no source line and no error', (await page.locator('.field-card').count()) > 50 && (await page.locator('.profile-source').count()) === 0 && (await page.locator('#companyProfileRoot .alert-danger').count()) === 0 && (await card('product.primary_product_category').locator('.field-label').textContent()) === 'Product Categories');
  await browser.close();
  const passed = results.filter(Boolean).length; console.log(`\n${passed}/${results.length} checks passed`); process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
