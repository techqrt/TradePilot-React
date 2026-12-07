// UI smoke test for step 6: the Tanshu Setup screen (/tanshu-setup) on tanshu/profile/* and tanshu/capability/*. Sample database ONLY (port 8001).
// It snapshots the Tanshu profile and restores it at the end, and creates then deletes its own capability ("S6UI ...").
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
  const before = (await call('GET', 'tanshu/profile/get/')).json.data;
  const stamp = Date.now();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 2200 } });
  const page = await ctx.newPage();
  const sent = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/v1/tanshu/') && r.method() !== 'GET') sent.push({ m: r.method(), p: u.pathname.replace('/api/v1/', ''), search: u.search, body: r.postData() ? JSON.parse(r.postData()) : null }); });
  const login = async (p, email, password) => { await p.goto(`${BASE}/login`); await p.waitForSelector('#loginForm'); await p.fill('#email', email); await p.fill('#password', password); await p.click('#loginForm button'); await p.waitForURL('**/dashboard', { timeout: 10000 }); };
  await login(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  await page.goto(`${BASE}/tanshu-setup`); await page.waitForSelector('#tanshuProfileForm'); await page.waitForSelector('#capabilityTable');

  check('1 the form shows the saved profile and there is no "Save draft"', (await page.inputValue('#tanshu_companyName')) === (before.companyName || '') && (await page.inputValue('#tanshu_targetMarkets')) === (before.targetMarkets || []).join('\n') && (await page.locator('text=Save draft').count()) === 0);
  check('2 Save is disabled until something changes', await page.locator('#tanshuProfileSave').isDisabled());
  check('3 it says who saved last (or that nothing was saved)', /Last saved|Nothing has been saved/.test(await page.locator('#tanshuProfileMeta').innerText()));
  await page.fill('#tanshu_website', 'tanshu.example'); await page.click('#tanshuProfileSave'); await page.waitForTimeout(400);
  check('4 a web address without http(s) is stopped on screen, nothing sent', /starting with http/.test(await page.locator('#tanshuProfileForm .invalid-feedback').first().innerText()) && sent.length === 0);
  await page.fill('#tanshu_website', 'https://tanshu.example');
  await page.fill('#tanshu_targetMarkets', Array.from({ length: 51 }, (_, i) => `M${i}`).join('\n')); await page.click('#tanshuProfileSave'); await page.waitForTimeout(400);
  check('5 51 list items are stopped on screen, nothing sent', (await page.locator('#tanshuProfileForm .invalid-feedback').allInnerTexts()).some((t) => /at most 50/.test(t)) && sent.length === 0);
  await page.fill('#tanshu_targetMarkets', ' Germany \n\nFrance\nGermany\n');
  await page.fill('#tanshu_companyName', `S6UI ${stamp}`);
  await page.click('#tanshuProfileSave'); await page.waitForSelector('#tanshuProfileSaved');
  const put = sent.find((s) => s.p === 'tanshu/profile/update/');
  check('6 only the changed fields are sent, the list cleaned (trim, blanks, repeats)', put && JSON.stringify(Object.keys(put.body).sort()) === JSON.stringify(['company_name', 'target_markets', 'website'].filter((k) => k !== 'website' || before.website !== 'https://tanshu.example').sort()) && JSON.stringify(put.body.target_markets) === JSON.stringify(['Germany', 'France']), JSON.stringify(put?.body));
  const after = (await call('GET', 'tanshu/profile/get/')).json.data;
  check('7 the server holds the saved profile', after.companyName === `S6UI ${stamp}` && JSON.stringify(after.targetMarkets) === JSON.stringify(['Germany', 'France']) && after.website === 'https://tanshu.example');
  check('8 the form shows the server\'s saved list and Save is disabled again', (await page.inputValue('#tanshu_targetMarkets')) === 'Germany\nFrance' && await page.locator('#tanshuProfileSave').isDisabled());
  sent.length = 0;
  await page.fill('#tanshu_website', ''); await page.fill('#tanshu_targetMarkets', ''); await page.click('#tanshuProfileSave'); await page.waitForSelector('#tanshuProfileSaved');
  const cleared = sent.find((s) => s.p === 'tanshu/profile/update/')?.body;
  check('9 clearing the website sends "" and clearing a list sends []', cleared && cleared.website === '' && Array.isArray(cleared.target_markets) && cleared.target_markets.length === 0 && !('company_name' in cleared), JSON.stringify(cleared));

  // ---- capabilities
  sent.length = 0;
  await page.click('#capabilityAdd'); await page.waitForSelector('#capabilityForm');
  await page.waitForTimeout(300);
  check('10 an empty product form is refused on screen (nothing changed, so Save is disabled)', await page.locator('#capabilitySave').isDisabled() && sent.length === 0);
  await page.fill('#cap_productName', `S6UI Sheets ${stamp}`); await page.fill('#cap_priceMin', '2.50');
  await page.click('#capabilitySave'); await page.waitForTimeout(300);
  const errs = await page.locator('#capabilityForm .invalid-feedback').allInnerTexts();
  check('11 category is required and a price needs a currency', errs.some((t) => /required/.test(t)) && errs.some((t) => /needs a currency/.test(t)) && sent.length === 0, errs.join(' | '));
  await page.fill('#cap_category', 'Bedding'); await page.fill('#cap_priceCurrency', 'usd'); await page.fill('#cap_priceMax', '1');
  await page.click('#capabilitySave'); await page.waitForTimeout(300);
  check('12 a low price above the high one is refused on screen', (await page.locator('#capabilityForm .invalid-feedback').allInnerTexts()).some((t) => /cannot be above the highest/.test(t)) && sent.length === 0);
  await page.fill('#cap_priceMax', '9'); await page.fill('#cap_materials', 'Cotton\nLinen'); await page.fill('#cap_differentiators', 'GOTS certified'); await page.fill('#cap_moqMin', '500'); await page.fill('#cap_leadTimeDays', '45');
  await page.click('#capabilitySave'); await page.waitForSelector('#capabilityNote');
  const created = sent.find((s) => s.p === 'tanshu/capability/create/')?.body;
  check('13 a product is created with only the filled fields, currency upper-cased', created && created.price_currency === 'USD' && created.moq_min === 500 && created.lead_time_days === 45 && JSON.stringify(created.materials) === JSON.stringify(['Cotton', 'Linen']) && !('description' in created) && created.differentiators === 'GOTS certified', JSON.stringify(created));
  await page.fill('#capabilitySearch', `S6UI Sheets ${stamp}`); await page.waitForTimeout(1200);
  const row = page.locator('#capabilityTable tbody tr');
  const rowText = (await row.innerText()).replace(/\s+/g, ' ');
  check('14 search finds it; the row shows minimum order, price and lead time', (await row.count()) === 1 && /500/.test(rowText) && /2\.5 to 9 USD/.test(rowText) && /45 days/.test(rowText), rowText);
  const id = Number(await row.getAttribute('data-capability'));
  sent.length = 0;
  await row.locator('.cap-edit').click(); await page.waitForSelector('#capabilityForm');
  check('15 Edit opens prefilled and Save is disabled until a change', (await page.inputValue('#cap_productName')) === `S6UI Sheets ${stamp}` && (await page.inputValue('#cap_priceMin')) === '2.5' && await page.locator('#capabilitySave').isDisabled());
  await page.fill('#cap_description', 'Percale'); await page.fill('#cap_priceMin', ''); await page.fill('#cap_priceMax', ''); await page.fill('#cap_priceCurrency', '');
  await page.click('#capabilitySave'); await page.waitForSelector('#capabilityNote');
  const upd = sent.find((s) => s.p === 'tanshu/capability/update/')?.body;
  check('16 an update sends only what changed and clears the price as null', upd && upd.capability_id === id && upd.description === 'Percale' && upd.price_min === null && upd.price_max === null && upd.price_currency === null && !('product_name' in upd) && !('materials' in upd), JSON.stringify(upd));
  const saved = (await call('GET', `tanshu/capability/get/?capability_id=${id}`)).json.data;
  check('17 the server holds the update', saved.description === 'Percale' && saved.priceMin === null && saved.priceCurrency === null && saved.moqMin === 500);
  sent.length = 0;
  await page.locator('#capabilityTable tr[data-capability] .cap-delete').click(); await page.waitForSelector('#capabilityDelete');
  check('18 Delete asks first and sends nothing', sent.length === 0);
  await page.click('#capabilityDeleteYes'); await page.waitForSelector('#capabilityNote');
  const del = sent.find((s) => s.m === 'DELETE');
  check('19 the id goes in the address and the product is gone', del && del.search === `?capability_id=${id}` && (await call('GET', `tanshu/capability/get/?capability_id=${id}`)).status === 404, JSON.stringify(del));

  // ---- a Sales user reads only
  const sp = await (await browser.newContext({ viewport: { width: 1400, height: 1800 } })).newPage();
  await login(sp, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await sp.goto(`${BASE}/tanshu-setup`); await sp.waitForSelector('#tanshuProfileForm'); await sp.waitForSelector('#capabilityTable');
  check('20 a Sales user sees the profile and products but cannot change them', (await sp.locator('#tanshuReadOnly').count()) === 1 && (await sp.locator('#tanshuProfileSave, #capabilityAdd, .cap-edit, .cap-delete').count()) === 0 && await sp.locator('#tanshu_companyName').isDisabled());

  // ---- a failed profile read
  await ctx.route('**/api/v1/tanshu/profile/get/**', (r) => r.abort());
  await page.goto(`${BASE}/tanshu-setup`); await page.waitForSelector('#tanshuProfileRetry');
  check('21 a failed profile read shows an error and a retry, and no empty form that could overwrite it', (await page.locator('#tanshuProfileForm').count()) === 0);
  await ctx.unroute('**/api/v1/tanshu/profile/get/**');

  // restore the profile
  await call('PUT', 'tanshu/profile/update/', { company_name: before.companyName || '', website: before.website || '', overview: before.overview || '', target_customer_types: before.targetCustomerTypes, target_markets: before.targetMarkets, sales_strengths: before.salesStrengths || '', sourcing_strengths: before.sourcingStrengths || '' });
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
