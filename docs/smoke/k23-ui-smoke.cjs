// UI smoke test for K2.3 (docs/frontend-changes-k2.md): the Follow-ups search also covers the message, contact name and company name,
// and sorting by due date puts undated follow-ups last both ways. Sample database ONLY (port 8001). It creates its own throwaway
// company, contact and three follow-ups ("K23UI...") as the Manager and deletes the company at the end.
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
  const response = await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};

(async () => {
  const login = await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json();
  token = login.data.accessToken;
  const stamp = `K23UI${Date.now()}`;
  const companyId = (await call('POST', 'companies/company/create/', { display_name: `${stamp} Zebracorp` })).json.data.companyId;
  let browser;
  try {
    const contactId = (await call('POST', 'companies/contact/create/', { company_id: companyId, full_name: `${stamp} Okapi` })).json.data.contactId;
    const make = async (extra) => (await call('POST', 'notes-actions/action/create/', { company_id: companyId, action_type: 'FOLLOW_UP', ...extra })).status;
    const made = [
      await make({ title: `${stamp} early`, due_at: '2027-02-01T10:00:00Z', contact_id: contactId, subject: `${stamp}heron`, message: `first line\n${stamp}lynx` }),
      await make({ title: `${stamp} late`, due_at: '2027-05-01T10:00:00Z' }),
      await make({ title: `${stamp} undated` }),
    ];
    check('1 three throwaway follow-ups created (one undated)', made.every((s) => s === 201), made.join(','));

    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(8000);
    const lists = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/notes-actions/action/get_all/')) lists.push(u.searchParams); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 10000 });
    await page.goto(`${BASE}/followups`);
    const box = page.locator('input[aria-label="Search follow-ups"]');
    await box.waitFor();
    const settle = async () => { await page.waitForTimeout(900); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]')); };
    const titles = () => page.$$eval('#followupsTable tbody tr td:nth-child(2) b', (list) => list.map((b) => b.textContent));
    const search = async (text) => { await box.fill(text); await settle(); return (await page.locator('#followupsTable').count()) ? titles() : []; };

    check('2 the placeholder names the wider search', (await box.getAttribute('placeholder')) === 'Search text, contact or company', await box.getAttribute('placeholder'));
    const fits = await box.evaluate((el) => { const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(el).font; return [Math.ceil(c.measureText(el.placeholder).width), el.clientWidth]; });
    check('3 the placeholder fits in the box at 1280px', fits[0] <= fits[1], `text ${fits[0]}px, box ${fits[1]}px`);

    const byMessage = await search(`${stamp}lynx`);
    check('4 a word only in the message finds the follow-up', byMessage.length === 1 && byMessage[0] === `${stamp} early`, byMessage.join(' | '));
    check('5 it was sent as search_key', lists.at(-1).get('search_key') === `${stamp}lynx`);
    const bySubject = await search(`${stamp}heron`);
    check('6 the subject still matches', bySubject.length === 1 && bySubject[0] === `${stamp} early`, bySubject.join(' | '));
    const byContact = await search(`${stamp} Okapi`);
    check('7 the contact name finds the follow-up', byContact.length === 1 && byContact[0] === `${stamp} early`, byContact.join(' | '));
    const byCompany = await search(`${stamp} Zebracorp`);
    check('8 the company name finds all three', byCompany.length === 3, byCompany.join(' | '));
    check('9 a word found nowhere shows the empty state', (await search(`${stamp}nothing`)).length === 0 && await page.locator('#followupsEmpty').isVisible());

    await search(stamp);
    const due = page.locator('#followupsTable thead th').first().locator('button');
    await due.click(); await settle();
    const ascending = await titles();
    check('10 Due ascending: earliest, latest, then undated last', ascending.join() === [`${stamp} early`, `${stamp} late`, `${stamp} undated`].join() && lists.at(-1).get('sort_order') === 'asc', ascending.join(' | '));
    await due.click(); await settle();
    const descending = await titles();
    check('11 Due descending: latest, earliest, undated still last', descending.join() === [`${stamp} late`, `${stamp} early`, `${stamp} undated`].join() && lists.at(-1).get('sort_order') === 'desc', descending.join(' | '));
    const lastCell = await page.locator('#followupsTable tbody tr').last().locator('td').first().innerText();
    check('12 the undated row says "No due date"', lastCell.includes('No due date'), lastCell);
  } finally {
    if (browser) await browser.close();
    check('13 the throwaway company was deleted', (await call('DELETE', `companies/company/delete/?company_id=${companyId}`)).status === 200);
    console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
    process.exitCode = results.every(Boolean) ? 0 : 1;
  }
})().catch((e) => { console.error(e); process.exit(1); });
