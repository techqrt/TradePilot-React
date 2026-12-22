// UI smoke test for the "Product match with Tanshu" card on the company page (GET research/match/get_all/). Sample database ONLY
// (port 8001), READ-ONLY: every non-GET request is aborted and counted. Needs rows from docs/smoke/match-seed.py: MATCH_CO=<company id>.
// A second throwaway company (no matches) is created and deleted for the empty case; the 500 case is a labelled stand-in.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: sample database on port 8001 only'); process.exit(2); }
const E = process.env;
const CO = E.MATCH_CO;
if (!CO) { console.log('STOP: set MATCH_CO to the seeded company id'); process.exit(2); }
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const api = async (method, path, token, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
const signIn = async (email, password) => (await api('POST', 'auth/login/', null, { email, password })).json.data.accessToken;

(async () => {
  const manager = await signIn(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const empty = (await api('POST', 'companies/company/create/', manager, { display_name: `MATCHEMPTY ${Date.now()}` })).json.data.companyId;
  const browser = await chromium.launch();
  const login = async (p, email, password) => { await p.goto(`${BASE}/login`); await p.waitForSelector('#loginForm'); await p.fill('#email', email); await p.fill('#password', password); await p.click('#loginForm button'); await p.waitForURL('**/dashboard', { timeout: 10000 }); };
  const open = async (p, id) => { await p.goto(`${BASE}/company?id=${id}`); await p.waitForSelector('#companyMatch', { state: 'attached' }); await p.waitForFunction(() => !/Loading product matches/.test(document.querySelector('#companyMatch')?.innerText || ''), null, { timeout: 10000 }); };
  const run = async (who, email, password, full) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 2400 } });
    const page = await ctx.newPage();
    const writes = []; const matchReads = [];
    await ctx.route('**/api/v1/**', (route) => {
      const r = route.request();
      if (r.method() !== 'GET' && !new URL(r.url()).pathname.includes('/auth/')) { writes.push(`${r.method()} ${new URL(r.url()).pathname}`); return route.abort(); }
      if (new URL(r.url()).pathname.endsWith('/research/match/get_all/')) matchReads.push(new URL(r.url()).search);
      return route.continue();
    });
    try {
      await login(page, email, password);
      await open(page, CO);
      const text = await page.locator('#companyMatch').innerText();
      check(`${who}: the card says it is a recommendation and that colours are not compared`, /recommendation/i.test(text) && /Colours are not compared/.test(text));
      const titles = await page.locator('#matchList .match-title').allInnerTexts();
      check(`${who}: only the NEWEST run's five products show, best match first, no percent last`, JSON.stringify(titles) === JSON.stringify(['Cotton cushion cover', 'Quilted bedspread', 'Ceramic planter', 'Garden gnome <b>statue</b>', 'Velvet throw']) && !text.includes('OLDRUN'), titles.join(' | '));
      const totals = await page.locator('#matchTotals').innerText();
      check(`${who}: totals line counts each level and names the run`, /5 products/.test(totals) && /1 primary match/.test(totals) && /2 secondary match/.test(totals) && /2 other/.test(totals) && /research run #\d+/.test(totals), totals);
      const pct = await page.locator('#matchList .match-percent').allInnerTexts();
      check(`${who}: percents 100%, 67%, 20%, a real 0%, and "Not compared" for none (never 0%)`, JSON.stringify(pct) === JSON.stringify(['100%', '67%', '20%', '0%', 'Not compared']), pct.join(' | '));
      check(`${who}: a product with no Tanshu match says so`, (await page.locator('li[data-match] .match-tanshu').nth(3).innerText()).includes('None: Tanshu has no such product'));
      check(`${who}: every row carries the "Inferred" badge`, (await page.locator('#matchList li .pill:has-text("Inferred")').count()) === 5);
      check(`${who}: server text is shown as text (the <b> stays visible, not bold)`, (await page.locator('#matchList .match-title b').count()) === 0);
      await page.selectOption('#matchLevel', 'OTHER');
      check(`${who}: the level filter shows the 2 "Other" products`, (await page.locator('#matchList li').count()) === 2);
      await page.selectOption('#matchLevel', '');
      await page.fill('#matchSearch', 'velvet');
      check(`${who}: search finds one product`, (await page.locator('#matchList li').count()) === 1);
      await page.fill('#matchSearch', 'zzzz');
      check(`${who}: no match says so`, (await page.locator('#matchNoMatch').count()) === 1);
      await page.fill('#matchSearch', '');
      check(`${who}: the range line and pager`, /Showing 1–5 of 5/.test(await page.locator('#matchRange').innerText()) && await page.locator('#matchNext').isDisabled() && await page.locator('#matchPrevious').isDisabled());
      check(`${who}: reads one company's rows only (company_id, no run_id)`, matchReads.length >= 1 && matchReads.every((q) => new RegExp(`company_id=${CO}\\b`).test(q) && !/run_id/.test(q)), matchReads.join(' ; '));
      if (full) {
        await open(page, empty);
        check('empty company: says no matches are recorded, no error', (await page.locator('#matchEmpty').count()) === 1 && (await page.locator('#companyMatch .alert').count()) === 0);
        // Stand-in: the server answers 500 to the matches read.
        await page.route('**/research/match/get_all/**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'x', error: ['raw secret text'] }) }));
        await open(page, CO);
        const err = await page.locator('#companyMatch').innerText();
        check('STAND-IN 500: a general error with "Try again", the raw server text is never shown', (await page.locator('#companyMatch .section-retry').count()) === 1 && !/raw secret/.test(err));
      }
      check(`${who}: nothing was written`, writes.length === 0, writes.join(', '));
    } finally { await ctx.close(); }
  };
  try {
    await run('manager', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD, true);
    await run('sales', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD, false);
  } finally {
    await api('DELETE', `companies/company/delete/?company_id=${empty}`, manager);
    await browser.close().catch(() => {});
  }
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
