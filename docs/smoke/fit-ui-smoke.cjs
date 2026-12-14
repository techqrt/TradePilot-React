// UI smoke test for the company page's "Commercial fit" card (backend cfc1f58: GET scoring/fit/score/get_all/, GET scoring/fit/config/get/, POST scoring/fit/score/create/).
// Sample database ONLY (port 8001). It needs an ACTIVE fit setup there: add drafts with docs/smoke/fit-config-seed.py and activate one as the sample admin
// (PUT scoring/fit/config/activate/ {fit_config_id}); the suite stops with a hint when none is active. It creates throwaway companies, calculates fit scores for them
// (permanent, but only on the throwaway sample) and deletes the companies at the end. "No setup" and server failures are labelled stand-ins.
// Run: . envS.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/fit-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (token, method, p, body) => {
  const r = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const loginToken = async (email, password) => {
  for (let i = 0; i < 10; i += 1) {
    const r = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (r.status === 200) return (await r.json()).data.accessToken;
    await pause(7000);
  }
  throw new Error('could not sign in');
};
const text = async (page, sel) => ((await page.textContent(sel).catch(() => '')) || '').replace(/\s+/g, ' ');
const open = async (page, id) => { await page.goto(`${BASE}/company?id=${id}`); await page.waitForSelector('#companyFit', { timeout: 20000 }); await page.waitForFunction(() => !document.querySelector('#companyFit')?.textContent.includes('Loading the fit'), null, { timeout: 15000 }); await pause(500); };

(async () => {
  const mgr = await loginToken(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const config = await call(mgr, 'GET', 'scoring/fit/config/get/');
  if (config.status !== 200) { console.log('STOP: no ACTIVE fit setup on the sample. Run fit-config-seed.py and activate a draft as the sample admin first.'); process.exit(2); }
  const cfg = config.json.data;
  const sales = await loginToken(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const st = Date.now();
  const mk = async (tok, name, country) => (await call(tok, 'POST', 'companies/company/create/', { display_name: `${name}-${st}`, country_code: country })).json.data.companyId;
  const claim = (company, field, value) => call(mgr, 'POST', 'evidence/claim/create/', { company_id: company, field_key: field, value, note: 'fit ui test' });
  const empty = await mk(mgr, 'FITE', undefined); const good = await mk(mgr, 'FITG', 'DE'); const bad = await mk(mgr, 'FITB', 'FR'); const others = await mk(mgr, 'FITO', 'DE'); const salesOwn = await mk(sales, 'FITS', 'DE');
  await call(mgr, 'PUT', 'tanshu/profile/update/', { target_markets: ['DE', 'US'] });
  const band = cfg.wantedBands[0]; const price = cfg.wantedPricePositions[0];
  for (const [c, b, p, t] of [[good, band, price, 'Retailer'], [bad, '1-10', 'Budget', 'Manufacturer']]) { await claim(c, 'company.employee_band', b); await claim(c, 'brand.price_positioning', p); await claim(c, 'company.business_type', t); }

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage();
  const posts = []; page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('scoring/fit/score/create')) posts.push(r.postData()); });
  await page.goto(`${BASE}/login`); await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD);
  await page.click('#loginForm button'); await page.waitForURL('**/dashboard', { timeout: 20000 });

  // 1. nothing calculated yet
  await open(page, empty);
  check('1 the page has a Profile score card AND a separate Commercial fit card', await page.isVisible('#companyScore') && await page.isVisible('#companyFit'));
  check('2 the card says what fit means and that it is never added to the other scores', /never added together/.test(await text(page, '#fitMeaning')) && /Tanshu wants/.test(await text(page, '#fitMeaning')));
  check('3 a company with no fit score says so, and offers "Check fit"', /has not been calculated yet/.test(await text(page, '#fitEmpty')) && !(await page.isDisabled('#fitCheck')));
  await page.click('#fitRulesToggle'); await page.waitForSelector('#fitRules');
  const rules = await text(page, '#fitRules');
  check('4 "Show the rules" lists the version, approver, weights, wanted sizes and prices and the minimum', rules.includes(`version ${cfg.version}`) && rules.includes('Market (country) 30%') && rules.includes(cfg.wantedBands[0]) && rules.includes(cfg.wantedPricePositions[0]) && new RegExp(`At least ${cfg.minimumKnownCriteria} of the five`).test(rules), rules.slice(0, 160));
  await page.click('#fitRulesToggle'); await pause(200);
  check('5 "Hide the rules" closes them', !(await page.isVisible('#fitRules')));

  // 2. calculate for a company with nothing known
  posts.length = 0;
  await page.dblclick('#fitCheck'); await page.waitForSelector('#fitSaved', { timeout: 15000 });
  check('6 a double click sent ONE request with only the company id', posts.length === 1 && JSON.parse(posts[0]).company_id === Number(empty) && Object.keys(JSON.parse(posts[0])).length === 1, posts.join(' '));
  check('7 nothing known: "No fit score", never 0', (await text(page, '#fitOverall')) === 'No fit score');
  const rows = await page.$$eval('#fitCriteria li', (els) => els.map((e) => ({ key: e.dataset.criterion, text: e.innerText.replace(/\s+/g, ' ') })));
  check('8 five criteria, every one "Not known" and not counted', rows.length === 5 && rows.every((r) => /Not known/.test(r.text) && /Not counted/.test(r.text)), rows.map((r) => r.key).join(','));
  check('9 the explanation says only 0 of 5 are known', /Only 0 of 5 criteria are known/.test(await text(page, '#companyFit')));

  // 3. a good match
  await open(page, good);
  await page.click('#fitCheck'); await page.waitForSelector('#fitSaved', { timeout: 15000 });
  const goodRows = await page.$$eval('#fitCriteria li', (els) => Object.fromEntries(els.map((e) => [e.dataset.criterion, e.innerText.replace(/\s+/g, ' ')])));
  check('10 a matching company: overall 100 from four known criteria', (await text(page, '#fitOverall')) === '100' && /4 of 5 known/.test(await text(page, '#companyFit')));
  check('11 known criteria read "Matches" with their renormalised share; category stays "Not known"', /Matches/.test(goodRows.MARKET) && /Counts for 40%/.test(goodRows.MARKET) && /Not known/.test(goodRows.CATEGORY) && /Matches/.test(goodRows.SIZE) && /Counts for 20%/.test(goodRows.SIZE), goodRows.MARKET);
  await page.reload(); await page.waitForSelector('#companyFit'); await pause(2500);
  check('12 after a reload the newest stored score shows (summary, from the list)', (await text(page, '#fitOverall')) === '100' && /Fit setup version/.test(await text(page, '#fitFacts')) && /Calculated/.test(await text(page, '#fitFacts')));
  check('13 the stored summary has no criteria list and says how to see them', !(await page.isVisible('#fitCriteria')) && /Press "Check fit"/.test(await text(page, '#fitCriteriaNote')));

  // 4. a bad match: 0 is a real answer
  await open(page, bad);
  await page.click('#fitCheck'); await page.waitForSelector('#fitSaved', { timeout: 15000 });
  const badRows = await page.$$eval('#fitCriteria li', (els) => Object.fromEntries(els.map((e) => [e.dataset.criterion, e.innerText.replace(/\s+/g, ' ')])));
  check('14 a company that does not match: "Does not match" and the overall number is 0 (shown as 0, not as "no score")', (await text(page, '#fitOverall')) === '0' && /Does not match/.test(badRows.MARKET), `${await text(page, '#fitOverall')} | ${badRows.MARKET}`);
  await page.click('#fitCriteria li[data-criterion="MARKET"] summary'); await pause(200);
  check('15 "Why" gives the reason for a criterion', /FR|market|country/i.test(await text(page, '#fitCriteria li[data-criterion="MARKET"] .score-why')), await text(page, '#fitCriteria li[data-criterion="MARKET"] .score-why'));

  // 5. permissions
  const salesCtx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); const sp = await salesCtx.newPage();
  await pause(7000);
  await sp.goto(`${BASE}/login`); await sp.fill('#email', E.TP_SALES_EMAIL); await sp.fill('#password', E.TP_SALES_PASSWORD); await sp.click('#loginForm button'); await sp.waitForURL('**/dashboard', { timeout: 20000 });
  await open(sp, others);
  check('16 Sales on a company they neither made nor own: the button is disabled and says why', await sp.isDisabled('#fitCheck') && /Only the person who created/.test(await sp.getAttribute('#fitCheck', 'title')));
  check('17 Sales can still read the latest fit and the rules there', await sp.isEnabled('#fitRulesToggle'));
  await open(sp, salesOwn); await sp.click('#fitCheck'); await sp.waitForSelector('#fitSaved', { timeout: 15000 });
  check('18 Sales on their own company can calculate the fit', await sp.isVisible('#fitCriteria'));
  await salesCtx.close();

  // 6. stand-ins
  await open(page, others);
  await page.route('**/scoring/fit/config/get/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'No fit config is ACTIVE', error: ['No fit config is ACTIVE'] }) }));
  await page.reload(); await page.waitForSelector('#fitNoSetup', { timeout: 15000 });
  check('19 STAND-IN no active setup: the card says so and "Check fit" is disabled, rules unavailable', await page.isDisabled('#fitCheck') && await page.isDisabled('#fitRulesToggle'));
  await page.unroute('**/scoring/fit/config/get/**');
  await page.reload(); await page.waitForSelector('#fitCheck'); await pause(1500);
  await page.route('**/scoring/fit/score/create/**', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Conflict', error: ['No fit config is ACTIVE; an ADMIN must approve one before a company can be fit-scored'] }) }));
  await page.click('#fitCheck'); await page.waitForSelector('#fitNoSetupAnswer', { timeout: 15000 });
  check('20 STAND-IN 409 no setup on create: plain words, nothing shown as saved', !(await page.isVisible('#fitSaved')));
  await page.unroute('**/scoring/fit/score/create/**');
  await page.route('**/scoring/fit/score/create/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Server Error', error: ['boom raw text'] }) }));
  await page.click('#fitCheck'); await page.waitForSelector('#fitFailure', { timeout: 15000 });
  check('21 STAND-IN 500 on create: a general message, no raw server text, nothing shown as saved', !/boom raw text/.test(await text(page, '#fitFailure')) && !(await page.isVisible('#fitSaved')));
  await page.unroute('**/scoring/fit/score/create/**');

  const count = (await call(mgr, 'GET', `scoring/fit/score/get_all/?company_id=${others}`)).json.data.totalCount;
  check('22 the failed and refused tries stored nothing', count === 0, String(count));
  for (const c of [empty, good, bad, others, salesOwn]) await call(mgr, 'DELETE', `companies/company/delete/?company_id=${c}`);
  await browser.close();
  console.log(`${results.filter(Boolean).length}/${results.length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
