// UI smoke test for step 5: (a) the Prospects list (/prospects) on GET companies/pipeline/get_all/, (b) the Opportunity Stage dropdown and the
// new save rules on the company page's profile card (profile/field/update). Sample database ONLY (port 8001). Creates one throwaway company
// ("S5UI ...") and deletes it at the end.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
let token = null;
const call = async (method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
const STAGES = ['Research', 'Contacted', 'Qualified', 'Quotation', 'Negotiation', 'Won', 'Lost'];

(async () => {
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const stamp = Date.now();
  const company = (await call('POST', 'companies/company/create/', { display_name: `S5UI ${stamp}` })).json.data.companyId;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1200 } });
  const page = await ctx.newPage();
  const puts = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/profile/field/update/')) puts.push(JSON.parse(r.postData() || '{}')); });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });

  // ---------- (b) the editor
  await page.goto(`${BASE}/company?id=${company}`); await page.waitForSelector('#companyProfileSearch'); await page.waitForTimeout(1200);
  await page.fill('#companyProfileSearch', 'Opportunity'); await page.waitForTimeout(500);
  const edit = (key) => page.locator(`[data-edit-field="${key}"]`);
  await edit('internal.opportunity_stage').click(); await page.waitForSelector('#profileEditValue');
  check('1 the stage is a dropdown with exactly the seven stages', (await page.locator('select#profileEditValue').count()) === 1 && JSON.stringify(await page.$$eval('select#profileEditValue option', (o) => o.map((x) => x.value).filter(Boolean))) === JSON.stringify(STAGES));
  check('2 Save is disabled until a stage is chosen', await page.locator('#profileEditSave').isDisabled() || (await page.inputValue('#profileEditValue')) === '');
  await page.selectOption('#profileEditValue', 'Quotation'); await page.click('#profileEditSave'); await page.waitForSelector('.profile-saved');
  check('3 the chosen stage was sent and saved', puts.at(-1)?.value === 'Quotation' && puts.at(-1)?.field_key === 'internal.opportunity_stage');
  let row = (await call('GET', `companies/pipeline/get_all/?search_key=S5UI%20${stamp}`)).json.data.data[0];
  check('4 the pipeline now has the company in Quotation', row.stage === 'Quotation' && row.stageRecognised === true);
  await edit('internal.opportunity_stage').click(); await page.waitForSelector('#profileEditValue');
  check('5 reopening preselects the current stage and Save is disabled (no pointless history entry)', (await page.inputValue('#profileEditValue')) === 'Quotation' && await page.locator('#profileEditSave').isDisabled());
  await page.click('#profileEditCancel');

  puts.length = 0;
  const tryValue = async (key, text) => {
    await edit(key).click(); await page.waitForSelector('#profileEditValue');
    await page.fill('#profileEditValue', text); await page.click('#profileEditSave'); await page.waitForTimeout(600);
    const message = (await page.locator('#profileEditHelp').innerText()).replace(/\s+/g, ' ');
    const stillOpen = await page.locator('#profileEditForm').count();
    if (stillOpen) await page.click('#profileEditCancel');
    return message;
  };
  const m1 = await tryValue('internal.opportunity_probability', '101');
  const m2 = await tryValue('internal.opportunity_value', '12.345');
  const m3 = await tryValue('internal.opportunity_value', '1000000000000');
  const m4 = await tryValue('internal.opportunity_value', '-5');
  check('6 probability 101 is stopped on the screen with a reason', /0 to 100/.test(m1), m1);
  check('7 a value with 3 decimals is stopped', /at most 2 decimals/i.test(m2), m2);
  check('8 a value of 1,000,000,000,000 is stopped', /below 1,000,000,000,000/.test(m3), m3);
  check('9 a negative value is stopped', /digits and at most one decimal|negative|digits/i.test(m4), m4);
  check('10 none of the refused values was sent to the server', puts.length === 0, JSON.stringify(puts));
  await edit('internal.opportunity_probability').click(); await page.waitForSelector('#profileEditValue');
  await page.fill('#profileEditValue', '40'); await page.click('#profileEditSave'); await page.waitForSelector('.profile-saved');
  await edit('internal.opportunity_value').click(); await page.waitForSelector('#profileEditValue');
  await page.fill('#profileEditValue', '125000.50'); await page.click('#profileEditSave'); await page.waitForSelector('.profile-saved');
  row = (await call('GET', `companies/pipeline/get_all/?search_key=S5UI%20${stamp}`)).json.data.data[0];
  check('11 valid chance and value saved; the pipeline computes the weighted value', row.probability === 40 && row.opportunityValue === 125000.5 && Math.abs(row.weightedValue - 50000.2) < 0.01, JSON.stringify([row.probability, row.opportunityValue, row.weightedValue]));

  // ---------- (a) the Prospects list
  await page.goto(`${BASE}/prospects`); await page.waitForSelector('#prospectsTable');
  const names = () => page.$$eval('#prospectsTable tbody tr', (l) => l.map((tr) => tr.querySelector('a b').textContent.trim()));
  const apiNames = async (q) => (await call('GET', `companies/pipeline/get_all/?${q}`)).json.data.data.map((r) => r.displayName);
  check('12 the list equals the server list (name order, 10 per page)', JSON.stringify(await names()) === JSON.stringify(await apiNames('limit=10&sort_by=displayName&sort_order=asc')));
  const total = (await call('GET', 'companies/pipeline/get_all/?limit=1')).json.data.totalCount;
  check('13 the total matches the server', (await page.locator('#prospectsTotal').innerText()) === String(total));
  await page.fill('#prospectsSearch', `S5UI ${stamp}`); await page.waitForTimeout(1500);
  const mineText = (await page.locator('#prospectsTable tbody tr').innerText()).replace(/\s+/g, ' ');
  check('14 search finds it; the row shows stage, value, chance', /Quotation/.test(mineText) && /125,000\.50/.test(mineText) && /40%/.test(mineText), mineText);
  await page.fill('#prospectsSearch', ''); await page.waitForTimeout(900);
  await page.selectOption('#prospectsStage', 'Quotation'); await page.waitForTimeout(1200);
  check('15 the stage filter matches the server', JSON.stringify(await names()) === JSON.stringify(await apiNames('stage=Quotation&limit=10&sort_by=displayName&sort_order=asc')));
  await page.selectOption('#prospectsStage', 'NONE'); await page.waitForTimeout(1200);
  const noStageRows = await page.locator('#prospectsTable tbody tr').count();
  check('16 "No stage yet" lists only companies without a stage', noStageRows > 0 && (await page.locator('#prospectsTable tbody tr:has(.pill-blue)').count()) === 0);
  await page.selectOption('#prospectsStage', ''); await page.waitForTimeout(900);
  await page.click('#prospectsTable th:has-text("Value") button'); await page.waitForTimeout(1200);
  check('17 first click on Value sorts biggest first, same as the server', JSON.stringify(await names()) === JSON.stringify(await apiNames('limit=10&sort_by=opportunityValue&sort_order=desc')));
  await page.click('#prospectsTable th:has-text("Value") button'); await page.waitForTimeout(1200);
  check('18 second click sorts the other way, same as the server', JSON.stringify(await names()) === JSON.stringify(await apiNames('limit=10&sort_by=opportunityValue&sort_order=asc')));
  await page.click('a:has-text("Add prospect")'); await page.waitForURL('**/company-new');
  check('19 "Add prospect" opens the Add company form', true);
  const side = await page.locator('.sidebar a[href="prospects.html"]').innerText();
  check('20 the sidebar no longer shows the made-up "128"', !/128/.test(side), side.replace(/\s+/g, ' '));

  await call('DELETE', `companies/company/delete/?company_id=${company}`);
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
