// UI smoke test for product specifications on Tanshu Setup (tanshu/capability/* `specifications`). Sample database ONLY (port 8001).
// It creates its own capability ("SPECUI ...") and deletes it at the end; the brochure products are only read.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const signIn = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
let token = null;
const call = async (method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};

(async () => {
  token = await signIn(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const stamp = Date.now();
  const name = `SPECUI ${stamp}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 2400 } });
  const page = await ctx.newPage();
  const sent = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/v1/tanshu/') && r.method() !== 'GET') sent.push({ m: r.method(), p: u.pathname.replace('/api/v1/', ''), body: r.postData() ? JSON.parse(r.postData()) : null }); });
  const login = async (p, email, password) => { await p.goto(`${BASE}/login`); await p.waitForSelector('#loginForm'); await p.fill('#email', email); await p.fill('#password', password); await p.click('#loginForm button'); await p.waitForURL('**/dashboard', { timeout: 10000 }); };
  let capId = null;
  try {
    await login(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await page.goto(`${BASE}/tanshu-setup`); await page.waitForSelector('#capabilityTable');
    const brochure = await page.locator('#capabilityTable .cap-spec').count();
    check('1 brochure products show their specifications under the product', brochure > 0, `${brochure} lines`);
    const notEntered = await page.locator('#capabilityTable tbody tr td:has-text("Not entered")').count();
    check('2 a product with no price, order size or lead time says "Not entered", never 0', notEntered > 0 && (await page.locator('#capabilityTable').innerText()).split('\n').every((l) => !/^\s*0\s*$/.test(l)), `${notEntered} cells`);

    await page.click('#capabilityAdd'); await page.waitForSelector('#capabilityForm');
    const keys = ['colors', 'sizes', 'shapes', 'features', 'construction', 'filling', 'finishes'];
    check('3 the form has the seven specification boxes', (await Promise.all(keys.map((k) => page.locator(`#cap_spec_${k}`).count()))).every((n) => n === 1));
    await page.fill('#cap_productName', name); await page.fill('#cap_category', 'SPECUI');
    await page.fill('#cap_spec_colors', ' Red \n\nBlue\nRed\n'); await page.fill('#cap_spec_features', 'Washable');
    sent.length = 0;
    await page.click('#capabilitySave'); await page.waitForSelector('#capabilityNote');
    const post = sent.find((s) => s.p === 'tanshu/capability/create/')?.body;
    check('4 create sends only the filled lists, cleaned (trim, blanks, repeats)', post && JSON.stringify(post.specifications) === JSON.stringify({ colors: ['Red', 'Blue'], features: ['Washable'] }), JSON.stringify(post?.specifications));
    capId = (await call('GET', `tanshu/capability/get_all/?search_key=${encodeURIComponent(name)}`)).json.data.data[0]?.capabilityId;
    const stored = (await call('GET', `tanshu/capability/get_all/?search_key=${encodeURIComponent(name)}`)).json.data.data[0];
    check('5 the server holds them', stored && JSON.stringify(stored.specifications) === JSON.stringify({ colors: ['Red', 'Blue'], features: ['Washable'] }));
    await page.fill('#capabilitySearch', name); await page.waitForTimeout(700);
    const row = page.locator(`tr[data-capability="${capId}"]`);
    const rowText = await row.innerText();
    check('6 the row shows Colors and Features, and "Not entered" for price, order size and lead time', /Colors: Red, Blue/.test(rowText) && /Features: Washable/.test(rowText) && (rowText.match(/Not entered/g) || []).length === 3, rowText.replace(/\s+/g, ' '));

    await row.locator('.cap-edit').click(); await page.waitForSelector('#capabilityForm');
    check('7 edit shows the saved lists, and Save is disabled until something changes', (await page.inputValue('#cap_spec_colors')) === 'Red\nBlue' && await page.locator('#capabilitySave').isDisabled());
    sent.length = 0;
    await page.fill('#cap_description', 'only the description'); await page.click('#capabilitySave'); await page.waitForSelector('#capabilityNote');
    const put1 = sent.find((s) => s.p === 'tanshu/capability/update/')?.body;
    check('8 changing something else leaves `specifications` out (the server keeps them)', put1 && !('specifications' in put1) && put1.description === 'only the description', JSON.stringify(put1));
    const keep = (await call('GET', `tanshu/capability/get_all/?search_key=${encodeURIComponent(name)}`)).json.data.data[0];
    check('9 and they are still stored', JSON.stringify(keep.specifications) === JSON.stringify({ colors: ['Red', 'Blue'], features: ['Washable'] }));

    await page.fill('#capabilitySearch', ''); await page.fill('#capabilitySearch', name); await page.waitForTimeout(700);
    await page.locator(`tr[data-capability="${capId}"] .cap-edit`).click(); await page.waitForSelector('#capabilityForm');
    sent.length = 0;
    await page.fill('#cap_spec_sizes', 'S\nM'); await page.click('#capabilitySave'); await page.waitForSelector('#capabilityNote');
    const put2 = sent.find((s) => s.p === 'tanshu/capability/update/')?.body;
    check('10 adding a list sends the whole object (the server replaces it)', put2 && JSON.stringify(put2.specifications) === JSON.stringify({ colors: ['Red', 'Blue'], sizes: ['S', 'M'], features: ['Washable'] }), JSON.stringify(put2?.specifications));

    await page.fill('#capabilitySearch', ''); await page.fill('#capabilitySearch', name); await page.waitForTimeout(700);
    await page.locator(`tr[data-capability="${capId}"] .cap-edit`).click(); await page.waitForSelector('#capabilityForm');
    sent.length = 0;
    await page.fill('#cap_spec_colors', Array.from({ length: 51 }, (_, i) => `C${i}`).join('\n')); await page.click('#capabilitySave'); await page.waitForTimeout(400);
    check('11 51 items in one box are stopped on screen, nothing sent', (await page.locator('#capabilityForm .invalid-feedback').allInnerTexts()).some((t) => /at most 50/.test(t)) && sent.length === 0);
    await page.fill('#cap_spec_colors', ''); await page.fill('#cap_spec_sizes', ''); await page.fill('#cap_spec_features', '');
    await page.click('#capabilitySave'); await page.waitForSelector('#capabilityNote');
    const put3 = sent.find((s) => s.p === 'tanshu/capability/update/')?.body;
    check('12 emptying every box sends {} and clears them', put3 && JSON.stringify(put3.specifications) === '{}', JSON.stringify(put3));
    const cleared = (await call('GET', `tanshu/capability/get_all/?search_key=${encodeURIComponent(name)}`)).json.data.data[0];
    check('13 the server holds none', JSON.stringify(cleared.specifications) === '{}');

    // a SALES user reads the specifications but cannot change them
    const salesCtx = await browser.newContext({ viewport: { width: 1400, height: 2400 } });
    const sp = await salesCtx.newPage();
    await login(sp, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await sp.goto(`${BASE}/tanshu-setup`); await sp.waitForSelector('#capabilityTable');
    check('14 Sales sees the specification lines and no Add or Edit', (await sp.locator('#capabilityTable .cap-spec').count()) > 0 && (await sp.locator('#capabilityAdd').count()) === 0 && (await sp.locator('.cap-edit').count()) === 0);
  } finally {
    if (capId) { const r = await call('DELETE', `tanshu/capability/delete/?capability_id=${capId}`); console.log('cleanup delete', r.status); }
    await browser.close();
  }
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
