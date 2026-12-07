// UI smoke test for K2.2 (docs/frontend-changes-k2.md): the Companies list with contact count and current score, the "Created by" filter and
// sorting by creator. READ-ONLY (signs in as SALES, creates and changes nothing). Written for the sample database (port 8001).
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };

(async () => {
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_SALES_EMAIL, password: E.TP_SALES_PASSWORD }) })).json();
  const get = async (path) => (await (await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${login.data.accessToken}` } })).json()).data;
  const all = (await get('companies/company/get_all/?limit=100&sort_by=createdAt&sort_order=desc')).data;
  const people = (await get('auth/user/get_all/?limit=100')).data;
  const byCreator = (id) => all.filter((c) => c.createdById === id);
  const maker = people.find((p) => byCreator(p.userId).length > 0 && byCreator(p.userId).length < all.length);
  const nobody = people.find((p) => byCreator(p.userId).length === 0);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1100 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const listCalls = []; const writes = [];
  page.on('request', (r) => {
    const u = new URL(r.url()); if (!u.pathname.startsWith('/api/v1/')) return;
    if (u.pathname.endsWith('/company/get_all/')) listCalls.push(u.searchParams);
    else if (r.method() !== 'GET' && !u.pathname.includes('/auth/')) writes.push(`${r.method()} ${u.pathname}`);
  });
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_SALES_EMAIL); await page.fill('#password', E.TP_SALES_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  const settle = async () => { await page.waitForTimeout(900); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]')); };
  await page.goto(`${BASE}/companies`); await page.waitForSelector('#companiesTable');
  listCalls.length = 0;
  await page.selectOption('select[aria-label="Rows per page"]', '100'); await settle();
  const last = () => listCalls[listCalls.length - 1];
  const rows = () => page.$$eval('#companiesTable tbody tr', (trs) => trs.map((t) => ({
    name: t.querySelector('td:first-child b').textContent, contacts: t.querySelector('[data-contacts]').textContent, score: t.querySelector('[data-score]').textContent,
  })));

  const heads = await page.$$eval('#companiesTable thead th', (list) => list.map((t) => t.textContent.trim().replace(/ [▲▼]$/, '')));
  check('1 the new Contacts and Current score columns are there', heads.includes('Contacts') && heads.includes('Current score'), heads.join(' | '));
  const shown = await rows();
  const wrong = all.filter((c) => { const row = shown.find((r) => r.name === c.displayName); return !row || row.contacts !== String(c.contactCount) || row.score !== (c.currentScore === null ? 'No score' : String(c.currentScore)); });
  check('2 every row shows the server\'s contact count and score', shown.length === all.length && wrong.length === 0, `${shown.length} rows, ${wrong.length} wrong`);
  check('3 a company with no score reads "No score", never 0', shown.some((r) => r.score === 'No score') && !shown.some((r) => r.score === '0'));
  check('4 a company without contacts reads 0', shown.some((r) => r.contacts === '0'));
  check('5 no created_by_id was sent before a person was chosen', listCalls.every((p) => !p.has('created_by_id')));

  const options = await page.$$eval('select[aria-label="Created by"] option', (list) => list.map((o) => o.textContent));
  check('6 "Created by" lists the people', options.length === people.length + 1, options.join(' | '));
  await page.selectOption('select[aria-label="Created by"]', String(maker.userId)); await settle();
  let now = await rows();
  check(`7 Created by ${maker.name}: only that person's companies, sent as created_by_id`, now.length === byCreator(maker.userId).length && now.every((r) => byCreator(maker.userId).some((c) => c.displayName === r.name)) && last().get('created_by_id') === String(maker.userId), `${now.length}`);
  check('8 the filter went back to page 1 and the counter says "Matching companies"', last().get('page_num') === '1' && (await page.textContent('.card.p-3 small')) === 'Matching companies' && Number(await page.textContent('.metric-number')) === now.length);
  const first = byCreator(maker.userId)[0];
  await page.fill('input[aria-label="Search companies"]', first.displayName); await page.waitForTimeout(500); await settle();
  now = await rows();
  check('9 the filter combines with the search', now.some((r) => r.name === first.displayName) && last().get('search_key') === first.displayName && last().get('created_by_id') === String(maker.userId), now.map((r) => r.name).join(', '));
  await page.fill('input[aria-label="Search companies"]', ''); await page.waitForTimeout(500); await settle();
  if (nobody) {
    await page.selectOption('select[aria-label="Created by"]', String(nobody.userId)); await settle();
    check('10 a person with no companies: empty state with Clear filters', await page.locator('#companiesEmpty button').isVisible());
    await page.click('#companiesEmpty button'); await settle();
  } else check('10 (skipped: everyone has companies)', true);
  check('11 Clear filters resets "Created by" and sends no parameter', (await page.inputValue('select[aria-label="Created by"]')) === '' && !last().has('created_by_id'));

  await page.click('#companiesTable thead button:has-text("Created by")'); await settle();
  const ids = async () => { const names = (await rows()).map((r) => r.name); return names.map((n) => all.find((c) => c.displayName === n)?.createdById); };
  let order = await ids();
  check('12 sort by creator ascending (sort_by=createdById)', last().get('sort_by') === 'createdById' && last().get('sort_order') === 'asc' && order.every((v, i) => i === 0 || order[i - 1] <= v), order.join(','));
  await page.click('#companiesTable thead button:has-text("Created by")'); await settle();
  order = await ids();
  check('13 and descending', last().get('sort_order') === 'desc' && order.every((v, i) => i === 0 || order[i - 1] >= v), order.join(','));
  const sortable = await page.$$eval('#companiesTable thead th button', (list) => list.map((b) => b.textContent.replace(/ [▲▼]$/, '')));
  check('14 contact count and score are not offered for sorting (the server refuses)', !sortable.includes('Contacts') && !sortable.includes('Current score'), sortable.join(' | '));

  await page.route('**/auth/user/get_all/**', (route) => route.abort());
  await page.goto(`${BASE}/companies`); await page.waitForSelector('#companiesTable'); await page.waitForTimeout(800);
  check('15 people list blocked: no "Created by" box, the table still works', (await page.locator('select[aria-label="Created by"]').count()) === 0 && (await page.locator('#companiesTable tbody tr').count()) > 0);
  check('16 no write request was sent', writes.length === 0, writes.join('; '));
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.log('ERROR', error.message); process.exit(1); });
