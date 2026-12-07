// UI smoke test for K2.1 (docs/frontend-changes-k2.md): the Contacts list with the company's country and sales owner, and several filters at once.
// Sample database ONLY (port 8001). It creates its own throwaway company "K21UI <stamp>" with three contacts and deletes the company at the end
// (which hides the contacts too). Signs in as SALES for the screen; MANAGER only for the setup through the API.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: sample database on port 8001 only'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
let token = null;
const call = async (method, path, body) => {
  const response = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json().catch(() => null) };
};

(async () => {
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const people = (await call('GET', 'auth/user/get_all/?limit=100')).json.data.data;
  const sales = people.find((p) => p.role === 'SALES'); const me = (await call('GET', 'auth/me/')).json.data; const manager = { userId: me.userId };
  const stamp = Date.now(); const tag = `K21UI${stamp}`;
  const company = (await call('POST', 'companies/company/create/', { display_name: `${tag} Co`, country_code: 'DE', owner_id: sales.userId })).json.data;
  const bare = (await call('POST', 'companies/company/create/', { display_name: `${tag} Bare` })).json.data;
  const mk = async (body) => (await call('POST', 'companies/contact/create/', body)).json.data.contactId;
  await mk({ company_id: company.companyId, full_name: `${tag} Alpha`, seniority: 'VP', department: 'PROCUREMENT', buying_role: 'ECONOMIC_BUYER', influence_level: 'HIGH', preferred_channel: 'EMAIL' });
  await mk({ company_id: company.companyId, full_name: `${tag} Beta`, seniority: 'VP', department: 'SOURCING', influence_level: 'LOW', preferred_channel: 'CALL' });
  await mk({ company_id: bare.companyId, full_name: `${tag} Gamma`, seniority: 'MANAGER', department: 'PROCUREMENT', influence_level: 'HIGH', do_not_contact: true });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1100 } });
  const page = await ctx.newPage();
  const listCalls = []; const writes = [];
  page.on('request', (r) => {
    const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/')) return;
    if (u.pathname.endsWith('/contact/get_all/')) listCalls.push(u.searchParams);
    else if (r.method() !== 'GET' && !u.pathname.includes('/auth/')) writes.push(`${r.method()} ${u.pathname}`);
  });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_SALES_EMAIL); await page.fill('#password', E.TP_SALES_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  await page.goto(`${BASE}/contacts`); await page.waitForSelector('#contactsTable');
  page.setDefaultTimeout(8000);
  const settle = async () => { await page.waitForTimeout(900); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]')); };
  const names = () => page.$$eval('#contactsTable tbody tr td:first-child a', (list) => list.map((a) => a.textContent.trim()));
  const search = async (text) => { await page.fill('input[aria-label="Search contacts"]', text); await settle(); await page.waitForTimeout(500); await settle(); };
  const pick = async (label, value) => { await page.selectOption(`select[aria-label="${label}"]`, value); await settle(); };
  const last = () => listCalls[listCalls.length - 1];

  await search(tag);
  let rows = await names();
  check('1 three throwaway contacts found by search', rows.length === 3, rows.join(', '));
  const rowText = (name) => page.$$eval('#contactsTable tbody tr', (trs, n) => trs.find((t) => t.textContent.includes(n))?.querySelector('td:nth-child(2)').textContent, name);
  const alphaCell = await rowText('Alpha'); const gammaCell = await rowText('Gamma');
  check("2 company country and sales owner shown (Germany, owner = Sales)", /Germany/.test(alphaCell) && alphaCell.includes(`Owner: ${sales.name}`), alphaCell);
  check('3 a company with no country or owner reads Unknown / Unassigned, not blank', /Unknown/.test(gammaCell) && gammaCell.includes('Owner: Unassigned'), gammaCell);

  const controls = await page.$$eval('#contactsFilters select', (list) => list.map((s) => s.getAttribute('aria-label')));
  check('4 eight filter boxes incl. Added by', ['Seniority', 'Department', 'Buying role', 'Influence', 'Preferred channel', 'Source', 'Contact permission', 'Added by'].every((l) => controls.includes(l)), controls.join(' | '));
  check('5 no filter parameters were sent before one was chosen', listCalls.every((p) => !p.has('filter_key') && ![...p.keys()].some((k) => ['seniority', 'department', 'buying_role', 'influence_level', 'preferred_channel', 'data_origin', 'do_not_contact', 'created_by_id'].includes(k))));

  await pick('Seniority', 'VP');
  rows = await names();
  check('6 Seniority VP alone: two people, sent as seniority=VP (no filter_key)', rows.length === 2 && last().get('seniority') === 'VP' && !last().has('filter_key'), rows.join(', '));
  await pick('Department', 'PROCUREMENT');
  rows = await names();
  check('7 VP + Procurement together: one person, both parameters sent', rows.length === 1 && rows[0].includes('Alpha') && last().get('seniority') === 'VP' && last().get('department') === 'PROCUREMENT', rows.join(', '));
  check('8 the filter change went back to page 1', last().get('page_num') === '1');
  await pick('Influence', 'LOW');
  check('9 VP + Procurement + Low influence: nobody, the empty state offers Clear filters', await page.locator('#contactsEmpty').isVisible() && await page.locator('#contactsEmpty button').isVisible());
  await page.click('#contactsEmpty button'); await settle(); await page.waitForTimeout(600); await settle();
  const afterClear = await page.$$eval('#contactsFilters select', (list) => list.map((s) => s.value));
  check('10 Clear filters empties every box and the search', afterClear.every((v) => v === '') && (await page.inputValue('input[aria-label="Search contacts"]')) === '');
  await search(tag);
  await pick('Contact permission', 'true');
  rows = await names();
  check('11 Contact permission "Do not contact": only the flagged person, with the red badge', rows.length === 1 && rows[0].includes('Gamma') && (await page.locator('#contactsTable .text-bg-danger').count()) === 1 && last().get('do_not_contact') === 'true', rows.join(', '));
  await pick('Contact permission', '');
  check('12 choosing "any" again stops sending the parameter', !last().has('do_not_contact'));
  await pick('Influence', 'HIGH');
  rows = await names();
  check('13 Influence High finds two people in two companies', rows.length === 2, rows.join(', '));
  await page.fill('input[aria-label="Search contacts"]', `${tag} Gamma`); await page.waitForTimeout(900); await settle();
  rows = await names();
  check('14 search and a filter combine (Gamma + High)', rows.length === 1 && last().get('search_key') === `${tag} Gamma` && last().get('influence_level') === 'HIGH', rows.join(', '));
  await page.click('#contactsClearFilters'); await settle(); await search(tag);

  const addedBy = await page.$$eval('select[aria-label="Added by"] option', (list) => list.map((o) => ({ v: o.value, t: o.textContent })));
  check('15 Added by lists the people from the user list', addedBy.length > 2 && addedBy.some((o) => o.v === String(manager.userId)), addedBy.map((o) => o.t).join(' | '));
  await pick('Added by', String(manager.userId));
  rows = await names();
  check('16 Added by Manager: all three (the setup made them), sent as created_by_id', rows.length === 3 && last().get('created_by_id') === String(manager.userId), rows.join(', '));
  await pick('Added by', String(sales.userId));
  rows = await names();
  check('17 Added by Sales: none of them', rows.length === 0 && await page.locator('#contactsEmpty').isVisible());
  const truth = (await call('GET', `companies/contact/get_all/?created_by_id=${sales.userId}&limit=1`)).json.data.totalCount;
  await page.click('#contactsClearFilters'); await settle();
  await pick('Added by', String(sales.userId));
  const metric = await page.textContent('.metric-number');
  check('18 the counter matches the server for Added by Sales (without the search)', Number(metric.replace(/,/g, '')) === truth, `${metric} vs ${truth}`);

  // Blocked people list: the filters still work, only "Added by" is missing
  await page.route('**/auth/user/get_all/**', (route) => route.abort());
  await page.goto(`${BASE}/contacts`); await page.waitForSelector('#contactsTable'); await page.waitForTimeout(800);
  const labels2 = await page.$$eval('#contactsFilters select', (list) => list.map((s) => s.getAttribute('aria-label')));
  check('19 people list blocked: "Added by" is left out, the other seven filters and the table still work', !labels2.includes('Added by') && labels2.length === 7 && (await page.locator('#contactsTable tbody tr').count()) > 0, labels2.join(' | '));
  await page.unroute('**/auth/user/get_all/**');

  check('20 the screen sent no write request', writes.length === 0, writes.join('; '));
  await browser.close();

  // cleanup: delete the throwaway companies (hides their contacts) and the three stray contacts from the curl check
  await call('DELETE', `companies/company/delete/?company_id=${company.companyId}`);
  await call('DELETE', `companies/company/delete/?company_id=${bare.companyId}`);
  const left = (await call('GET', `companies/contact/get_all/?search_key=${tag}`)).json.data.totalCount;
  check('21 cleanup: the throwaway contacts are gone', left === 0, `${left} left`);
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.log('ERROR', error); process.exit(1); });
