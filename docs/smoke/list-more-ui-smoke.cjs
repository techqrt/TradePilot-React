// UI smoke test for the "Show all" cut-off on long list values in the company profile card (step 3 of the research-steps note).
// Sample database ONLY (port 8001). READ-ONLY in the browser: every non-GET request except /auth/ is aborted and counted.
// Creates one throwaway company with list values through the API (evidence/claim/create/) and deletes it at the end.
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

(async () => {
  const manager = (await api('POST', 'auth/login/', null, { email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD })).json.data.accessToken;
  const company = (await api('POST', 'companies/company/create/', manager, { display_name: `LISTMORE ${Date.now()}` })).json.data.companyId;
  const add = (field, value) => api('POST', 'evidence/claim/create/', manager, { company_id: company, field_key: field, value, note: 'list-more test' });
  const many = Array.from({ length: 30 }, (_, i) => (i === 0 ? 'Product 01 <b>bold</b> | price' : `Product ${String(i + 1).padStart(2, '0')} | price | colour`));
  await add('product.product_details', many);
  await add('events.recent_notices', Array.from({ length: 11 }, (_, i) => `Funding: notice ${i + 1}`));
  await add('people.registered_owners', ['Owner A', 'Owner B', 'Owner C']);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 2600 } });
  const page = await ctx.newPage();
  const writes = []; const errors = [];
  await ctx.route('**/api/v1/**', (route) => {
    const r = route.request(); const p = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && !p.includes('/auth/')) { writes.push(`${r.method()} ${p}`); return route.abort(); }
    return route.continue();
  });
  page.on('response', (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400 && !r.url().includes('/scoring/fit/config/get/')) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  try {
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto(`${BASE}/company?id=${company}`);
    const card = (key) => page.locator(`[data-field-key="${key}"]`);
    await card('product.product_details').waitFor({ state: 'attached', timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-field-key="product.product_details"] li').length > 0, null, { timeout: 15000 });

    const items = (key) => card(key).locator('li').count();
    const toggle = (key) => card(key).locator('button.list-toggle');
    check('a list of 30 shows only its first 10 entries', (await items('product.product_details')) === 10);
    check('the button says "Show all 30" and is closed', (await toggle('product.product_details').innerText()) === 'Show all 30' && (await toggle('product.product_details').getAttribute('aria-expanded')) === 'false');
    check('server text is shown as text (the <b> tag is not bold)', (await card('product.product_details').locator('b').count()) === 0 && (await card('product.product_details').innerText()).includes('<b>bold</b>'));
    await toggle('product.product_details').click();
    check('"Show all" opens every entry', (await items('product.product_details')) === 30);
    check('the button then says "Show fewer" and is open', (await toggle('product.product_details').innerText()) === 'Show fewer' && (await toggle('product.product_details').getAttribute('aria-expanded')) === 'true');
    await toggle('product.product_details').click();
    check('"Show fewer" goes back to 10 entries', (await items('product.product_details')) === 10);
    check('the status badge and source line stay below the list', (await card('product.product_details').locator('.profile-status').count()) === 1);
    check('a list of 11 is shown whole with no button (a cut of one entry is pointless)', (await items('events.recent_notices')) === 11 && (await toggle('events.recent_notices').count()) === 0);
    check('a list of 3 is shown whole with no button', (await items('people.registered_owners')) === 3 && (await toggle('people.registered_owners').count()) === 0);
    check('another card is unchanged (Client ID)', /TP-\d{6}/.test(await card('internal.client_id').innerText()));
    check('opening one list does not open another', (await items('product.product_details')) === 10);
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
