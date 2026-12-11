// UI smoke test for lead source (list A item 2, 2026-12-11; backend note docs/frontend-changes-lead-source.md): the import's new `lead_source`
// field (codes read from the field dictionary) and the dashboard's "Prospects by source" (companies/dashboard/get/ prospectsBySource), which
// replaced the dashboard's last sample chart. The profile dropdown itself is tested in profile-types-ui-smoke.cjs.
// SAMPLE DATABASE ONLY: it imports three throwaway companies (as Sales) and deletes them at the end. SIM = a labelled stand-in.
const { createRequire } = require('module');
const fs = require('fs'); const os = require('os'); const path = require('path');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const TS = Math.floor(Date.now() / 1000);
const CODES = ['IMPORT', 'MANUAL_ENTRY', 'RESEARCH', 'TRADE_FAIR', 'REFERRAL', 'OTHER'];
const NAMES = ['Import', 'Manual entry', 'Research', 'Trade fair', 'Referral', 'Other'];

const tokens = {};
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
const call = async (who, method, p, body) => { const r = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${tokens[who]}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; };
const dashboard = async () => (await call('manager', 'GET', 'companies/dashboard/get/')).json.data.prospectsBySource;
const leadSource = async (id) => (await call('manager', 'GET', `profile/get/?company_id=${id}`)).json.data.modules.flatMap((m) => m.fields).find((f) => f.fieldKey === 'internal.lead_source').value;
const signIn = async (pg, email, password) => { await pg.goto(`${BASE}/login`); await pg.waitForSelector('#loginForm'); await pg.fill('#email', email); await pg.fill('#password', password); await pg.click('#loginForm button'); await pg.waitForURL('**/dashboard', { timeout: 10000 }); };
const bars = (page) => page.$$eval('#dashboardSourceBars [data-source]', (rows) => rows.map((r) => [r.dataset.source, r.innerText.replace(/\s+/g, ' ').trim()]));

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  tokens.manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  tokens.sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const browser = await chromium.launch();
  const imported = [];
  try {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const consoleLines = []; page.on('console', (m) => consoleLines.push(m.text()));
    await sleep(6000);
    await signIn(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await page.waitForSelector('#dashboardSourceBars', { timeout: 10000 });

    // ================= dashboard =================
    const truth = await dashboard();
    const rows = await bars(page);
    const intro = await page.locator('#dashboardSources').innerText();
    check('1  REAL: "Prospects by source" lists the six choices in the server\'s order by name, then "Not set"', JSON.stringify(rows.map((r) => r[0])) === JSON.stringify([...truth.bySource.map((b) => b.value), 'NOT_SET']) && NAMES.every((n, i) => rows[i][1].startsWith(n)) && rows[6][1].startsWith('Not set'), JSON.stringify(rows));
    check('1  REAL: every count equals the server\'s, and the line above names the period and the total', truth.bySource.every((b, i) => rows[i][1].includes(String(b.count))) && rows[6][1].includes(String(truth.notSet)) && intro.includes(`last ${truth.days} days`) && intro.includes(`: ${truth.total.toLocaleString()}.`), intro.split('\n')[1]);
    const main = await page.locator('main').innerText();
    check('2  REAL: the dashboard has no sample panel, "Sample" tag or "Demo data" note left', (await page.locator('#dashboardSamples, .sample-tag').count()) === 0 && !/Demo data|Buyer discovery/.test(main));

    // SIM: an older server without the block, and a period with no companies.
    const sim = async (patch) => {
      await page.route('**/api/v1/companies/dashboard/get/**', async (r) => { const resp = await r.fetch(); const json = await resp.json(); patch(json.data); await r.fulfill({ response: resp, json }); });
      await page.goto(`${BASE}/settings`); await page.waitForTimeout(500); await page.goto(`${BASE}/dashboard`); await page.waitForSelector('#dashboardSources', { timeout: 10000 });
      const text = await page.locator('#dashboardSources').innerText();
      await page.unroute('**/api/v1/companies/dashboard/get/**');
      return text;
    };
    const missing = await sim((d) => { delete d.prospectsBySource; });
    check('3  SIM: without the block the card says it is not available (no zeros made up)', /Not available from the server/.test(missing) && !/Not set/.test(missing), missing.replace(/\n/g, ' | '));
    const empty = await sim((d) => { d.prospectsBySource = { days: 30, since: d.prospectsBySource.since, total: 0, bySource: CODES.map((value) => ({ value, count: 0 })), notSet: 0 }; });
    const widths = await page.$$eval('.source-bar-fill', (els) => els.map((e) => e.style.width));
    check('3  SIM: a period with no companies shows zeros, no percent and empty bars (no "NaN")', !/NaN|Infinity/.test(empty) && /: 0\./.test(empty) && !/%/.test(empty) && widths.every((w) => w === '0%'), widths.join());

    // ================= import =================
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leadui-'));
    const N = (n) => `LSUI ${TS} ${n}`;
    const file = path.join(dir, 'lead.csv');
    fs.writeFileSync(file, `Company,Prospect source\n${N('A')},TRADE_FAIR\n${N('B')},\n${N('C')},Trade fair\n${N('D')},REFERRAL\n`);
    await page.goto(`${BASE}/import-data`); await page.waitForSelector('#importUploadForm'); await page.waitForTimeout(600);
    await page.setInputFiles('#importFile', file); await page.click('#importUpload'); await page.waitForSelector('#importMappingForm');
    await page.waitForFunction(() => !/Loading the codes/.test(document.querySelector('#importLeadSourceCodes')?.textContent || 'Loading the codes'), null, { timeout: 8000 });
    const order = await page.$$eval('#importMappingForm tr[data-field]', (trs) => trs.map((t) => t.dataset.field));
    const codesText = await page.locator('#importLeadSourceCodes').innerText();
    check('4  REAL: the mapping has a "Lead source" row after "Expected order date", preselected with the "Prospect source" column the server suggested', order.indexOf('lead_source') === order.indexOf('expected_order_date') + 1 && (await page.inputValue('#map-lead_source')) === 'Prospect source' && /Lead source/.test(await page.locator('tr[data-field="lead_source"]').innerText()), order.join());
    check('4  REAL: it lists the codes read from the field dictionary, each with its name, and says an empty cell becomes IMPORT', CODES.every((c, i) => codesText.includes(`${c} (${NAMES[i]})`)) && /empty cell is saved as IMPORT/.test(await page.locator('tr[data-field="lead_source"]').innerText()), codesText);
    await page.click('#importMappingSave'); await page.waitForSelector('#importReview'); await page.waitForTimeout(800);
    await page.click('button[data-state="ERROR"]'); await page.waitForTimeout(700);
    const errText = await page.locator('#importRowsTable').innerText();
    check('5  REAL: the row with "Trade fair" (words, not the code) is an error named "Lead source" with the server\'s list of codes', /LSUI .* C/.test(errText) && /Lead source: "Trade fair" is not allowed; allowed values: IMPORT/.test(errText) && (await page.locator('#importRowsTable tbody tr').count()) === 1, errText.replace(/\n/g, ' | '));
    await page.click('#importRun'); await page.waitForSelector('#importYes'); await page.click('#importYes');
    await page.waitForSelector('#importResult', { timeout: 60000 }); await page.waitForTimeout(600);
    const batch = new URL(page.url()).searchParams.get('batch');
    const rowsApi = (await call('sales', 'GET', `intake/import/row/get_all/?batch_id=${batch}&limit=100`)).json.data.data;
    const byName = Object.fromEntries(rowsApi.filter((r) => r.companyId).map((r) => [r.values.Company, r.companyId]));
    imported.push(...Object.values(byName));
    check('6  REAL: three companies were imported; their lead sources are TRADE_FAIR, IMPORT (empty cell) and REFERRAL', imported.length === 3 && (await leadSource(byName[N('A')])) === 'TRADE_FAIR' && (await leadSource(byName[N('B')])) === 'IMPORT' && (await leadSource(byName[N('D')])) === 'REFERRAL', JSON.stringify(byName));
    await page.goto(`${BASE}/company?id=${byName[N('A')]}`);
    await page.waitForSelector('#companyProfile [data-field-key="internal.lead_source"] .field-value', { timeout: 10000 });
    check('7  REAL: the imported company\'s profile shows "Trade fair"', (await page.locator('#companyProfile [data-field-key="internal.lead_source"] .field-value').innerText()) === 'Trade fair');

    await page.goto(`${BASE}/dashboard`); await page.waitForSelector('#dashboardSourceBars', { timeout: 10000 });
    const after = await dashboard(); const rows2 = await bars(page);
    const at = (rs, code) => rs.find((r) => r[0] === code)[1];
    const grew = (code) => after.bySource.find((b) => b.value === code).count === truth.bySource.find((b) => b.value === code).count + 1;
    check('8  REAL: after the import the dashboard counts one more for Import, Trade fair and Referral, as the server does', grew('IMPORT') && grew('TRADE_FAIR') && grew('REFERRAL') && after.bySource.every((b) => at(rows2, b.value).includes(String(b.count))) && after.total === truth.total + 3, `${JSON.stringify(after.bySource.map((b) => b.count))} total ${after.total}`);
    await page.locator('#dashboardSources').screenshot({ path: `${E.TP_SCRATCH || '/tmp'}/lead-source-dashboard.png` });

    // SIM: the dictionary cannot be read: the import still works and says the server names the codes.
    await page.route('**/api/v1/dictionary/field/get_all/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Server Error', error: ['x'] }) }));
    const file2 = path.join(dir, 'lead2.csv'); fs.writeFileSync(file2, `Company,Lead source\n${N('E')},OTHER\n`);
    await page.goto(`${BASE}/import-data`); await page.waitForSelector('#importUploadForm'); await page.waitForTimeout(600);
    await page.setInputFiles('#importFile', file2); await page.click('#importUpload'); await page.waitForSelector('#importMappingForm');
    await page.waitForFunction(() => !/Loading the codes/.test(document.querySelector('#importLeadSourceCodes')?.textContent || ''), null, { timeout: 8000 });
    check('9  SIM: when the codes cannot be read, the mapping says the server will name them, shows no error box, and Save stays usable', /could not be read; the server will name them/.test(await page.locator('#importLeadSourceCodes').innerText()) && (await page.locator('#importMappingForm .alert-danger').count()) === 0 && (await page.locator('#importMappingSave').isEnabled()));
    await page.unroute('**/api/v1/dictionary/field/get_all/**');
    await page.click('#importCancelUpload'); await page.waitForSelector('#importCancelConfirm'); await page.click('#importCancelYes'); await page.waitForSelector('#importUploadForm');
    await ctx.close();
    const leaks = consoleLines.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_SALES_PASSWORD && l.includes(E.TP_SALES_PASSWORD)));
    check('10 the console never printed a token or password', leaks.length === 0, leaks.join(' | '));
  } finally {
    for (const id of imported) { const r = await call('manager', 'DELETE', `companies/company/delete/?company_id=${id}`); console.log(`cleanup: imported company #${id} deleted: HTTP ${r.status}`); }
    await Promise.race([browser.close(), sleep(15000)]);
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
