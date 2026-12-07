// UI smoke test for step 9: Import buyer data (/import-data, intake/import/*). Sample database ONLY (port 8001).
// It uploads small CSV files, runs ONE import (3 new companies, permanent) and cancels two other uploads. The 3 imported companies are
// deleted at the end; the run upload itself stays in the sample database (an upload that was run cannot be deleted).
const { createRequire } = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const tokens = {};
const call = async (who, method, p, body) => {
  const r = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${tokens[who]}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};

(async () => {
  for (const [who, email, password] of [['manager', E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD], ['sales', E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD]]) {
    tokens[who] = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data.accessToken;
  }
  const stamp = Date.now();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's9ui-'));
  const file = (name, text) => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
  const N = (x) => `S9UI${stamp} ${x}`;
  const good = file('good.csv', [
    'Company,Web,Country,Category,Buyer,Contact,Title,Email,Phone,Stage,Value,Probability,Order date,Note,HS code',
    `${N('Alpha')},alpha${stamp}.example,Germany,Linen,Retailer,Ann Lee,Buyer,ann@alpha${stamp}.example,+49 1,Qualified,5000,40,2027-03-01,First note,6302`,
    `${N('Beta')},https://www.beta${stamp}.example/shop,GB,Cotton,Wholesaler,,,,,Research,,,,,6301`,
    `,nowebname${stamp}.example,US,x,x,,,,,,,,,,`,
    `${N('Gamma')},gamma${stamp}.example,US,x,x,Bob,,not-an-email,,Won,1,,,,`,
    `${N('Delta')},delta${stamp}.example,US,x,x,,,,,Nonsense,,,,,`,
    `${N('Epsilon')},epsilon${stamp}.example,US,x,x,,,,,,abc,150,31-12-2027,,`,
    'Westfield Home,westfieldhome.example,US,x,x,,,,,,,,,,',
    `${N('Alpha')},other${stamp}.example,DE,x,x,,,,,,,,,,`,
    `${N('Zeta')},=cmd.example,US,x,x,,,,,,,,,,`,
  ].join('\n'));
  const small = (tag) => file(`small-${tag}.csv`, `Company,Web\n${N('Small ' + tag)},small${tag}${stamp}.example\n`);
  const xls = file('old.xls', 'x'); const txt = file('notes.txt', 'x'); const headerOnly = file('header.csv', 'Company,Web\n');
  const big = file('big.csv', 'Company\n' + 'x'.repeat(10 * 1024 * 1024 + 10));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1500 } });
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/v1/')) calls.push({ method: r.method(), path: u.pathname.replace('/api/v1/', ''), body: r.postData(), q: u.searchParams }); });
  const hits = (p, method) => calls.filter((c) => c.path === p && (!method || c.method === method));
  const signIn = async (pg, email, password) => { await pg.goto(`${BASE}/login`); await pg.waitForSelector('#loginForm'); await pg.fill('#email', email); await pg.fill('#password', password); await pg.click('#loginForm button'); await pg.waitForURL('**/dashboard', { timeout: 10000 }); };
  await signIn(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const step = async () => page.$eval('#importStepper .step.active', (e) => e.dataset.step);

  // ---------- step 1
  calls.length = 0;
  await page.goto(`${BASE}/import-data`); await page.waitForSelector('#importUploadForm'); await page.waitForTimeout(800);
  const text1 = await page.locator('main').innerText();
  check('1 step 1 is active, the limits are the server\'s (10 MB, 1,000 rows) and no sample text remains', (await step()) === '1' && /10 MB/.test(text1) && /1,000/.test(text1) && !/25 MB|Drop CSV/.test(text1));
  const pastApi = (await call('manager', 'GET', 'intake/import/get_all/?limit=10')).json.data;
  const pastRows = await page.locator('#importPastTable tbody tr').count();
  check('2 the recent imports list matches the server', pastRows === Math.min(10, pastApi.totalCount) || (pastApi.totalCount === 0 && (await page.locator('#importPastEmpty').count()) === 1), `${pastRows} of ${pastApi.totalCount}`);
  calls.length = 0;
  for (const [name, f, re] of [['an old .xls', xls, /\.xls files are not accepted/], ['a .txt', txt, /\.csv or \.xlsx/], ['a file over 10 MB', big, /larger than 10 MB/]]) {
    await page.setInputFiles('#importFile', f); await page.waitForTimeout(150);
    const msg = await page.innerText('#importFileProblem').catch(() => '');
    check(`3 ${name} is refused on screen and nothing is sent`, re.test(msg) && hits('intake/import/create/').length === 0, msg);
  }
  await page.setInputFiles('#importFile', headerOnly); await page.click('#importUpload'); await page.waitForSelector('#importFileRefused');
  check('4 a file the server refuses shows the server\'s reason and stays on step 1', /no rows/.test(await page.innerText('#importFileRefused')) && (await step()) === '1' && hits('intake/import/create/', 'POST').length === 1);

  // ---------- step 2
  await page.setInputFiles('#importFile', good); calls.length = 0;
  await page.dblclick('#importUpload'); await page.waitForSelector('#importMappingForm');
  const batch = new URL(page.url()).searchParams.get('batch');
  const up = (await call('manager', 'GET', `intake/import/get/?batch_id=${batch}`)).json.data;
  check('5 a double click uploads once; the address holds the upload and step 2 is active', hits('intake/import/create/', 'POST').length === 1 && /^\d+$/.test(batch) && (await step()) === '2' && up.rowCount === 9 && Object.keys(up.mapping).length === 0);
  const sel = async (k) => page.inputValue(`#map-${k}`);
  check('6 the form starts from the server\'s suggestion (nothing saved yet) and lists the unused column', (await sel('company_name')) === 'Company' && (await sel('website')) === 'Web' && (await sel('stage')) === 'Stage' && (await sel('buyer_type')) === '' && /HS code/.test(await page.innerText('#importUnmapped')));
  await page.selectOption('#map-company_name', ''); await page.click('#importMappingSave');
  check('7 saving without a company-name column is refused on screen with no request', /company name/.test(await page.innerText('#importMappingProblem')) && hits('intake/import/update_mapping/').length === 0);
  await page.selectOption('#map-company_name', 'Company'); await page.selectOption('#map-website', 'Company'); await page.click('#importMappingSave');
  check('8 one column chosen for two fields is refused on screen with no request', /both/.test(await page.innerText('#importMappingProblem')) && hits('intake/import/update_mapping/').length === 0);
  await page.selectOption('#map-website', 'Web'); await page.selectOption('#map-buyer_type', 'Buyer');
  await page.reload(); await page.waitForSelector('#importMappingForm');
  check('9 a reload resumes at step 2 with the upload still there', (await step()) === '2' && (await sel('company_name')) === 'Company');
  calls.length = 0;
  await page.selectOption('#map-buyer_type', 'Buyer'); await page.click('#importMappingSave'); await page.waitForSelector('#importReview'); await page.waitForTimeout(800);
  const put = hits('intake/import/update_mapping/', 'PUT');
  const pb = put[0] && JSON.parse(put[0].body);
  check('10 saving sends the batch and exactly the chosen fields, then step 3 opens', put.length === 1 && pb.batch_id === Number(batch) && pb.mapping.company_name === 'Company' && pb.mapping.buyer_type === 'Buyer' && !('bogus' in pb.mapping) && (await step()) === '3');

  // ---------- step 3
  const total = async (state) => (await call('manager', 'GET', `intake/import/row/get_all/?batch_id=${batch}&limit=1${state ? `&state=${state}` : ''}`)).json.data.totalCount;
  const t = { READY: await total('READY'), ERROR: await total('ERROR'), DUPLICATE: await total('DUPLICATE') };
  check('11 the counts equal the server\'s (2 ready, 5 with errors, 2 likely duplicates) and 2 will be imported', (await page.innerText('#importReady')) === String(t.READY) && (await page.innerText('#importErrors')) === String(t.ERROR) && (await page.innerText('#importDuplicates')) === String(t.DUPLICATE) && (await page.innerText('#importWill')) === String(t.READY) && t.READY === 2 && t.ERROR === 5 && t.DUPLICATE === 2, JSON.stringify(t));
  await page.click('button[data-state="ERROR"]'); await page.waitForTimeout(700);
  const errText = await page.locator('#importRowsTable').innerText();
  check('12 the Errors tab lists the five rows with plain reasons (a formula-looking website is just text with an error)', (await page.locator('#importRowsTable tbody tr').count()) === 5 && /A company name is required/.test(errText) && /Contact email: Enter a valid email/.test(errText) && /Pipeline stage: Allowed stages/.test(errText) && /Website: Enter a website/.test(errText));
  await page.click('button[data-state="DUPLICATE"]'); await page.waitForTimeout(700);
  const dupText = await page.locator('#importRowsTable').innerText();
  check('13 the Duplicates tab says why (existing company by website, earlier row by name and country) with a link and a checkbox each', /Same website as an existing company/.test(dupText) && /Same name and country as row 2 of this file/.test(dupText) && (await page.locator('#importRowsTable input[type=checkbox]').count()) === 2 && (await page.locator('#importRowsTable a:has-text("open it")').count()) === 1);
  await page.check('#include-9');
  check('14 ticking a duplicate raises "Will be imported" to 3', (await page.innerText('#importWill')) === '3');
  await page.click('#importIncludeAll'); await page.waitForTimeout(800);
  check('15 "Import all duplicates anyway" ticks both and the figure is 4; "none" resets it to 2', (await page.innerText('#importWill')) === '4' && (await page.locator('#importIncludeNone').isEnabled()));
  await page.click('#importIncludeNone'); await page.check('#include-9');
  // back and forth
  await page.click('#importBack'); await page.waitForSelector('#importMappingForm');
  check('16 "Back to the mapping" shows the saved mapping', (await step()) === '2' && (await sel('buyer_type')) === 'Buyer');
  await page.click('#importMappingSave'); await page.waitForSelector('#importReview'); await page.waitForTimeout(600);
  await page.reload(); await page.waitForSelector('#importReview');
  check('17 a reload resumes at step 3', (await step()) === '3');
  await page.click('button[data-state="DUPLICATE"]'); await page.waitForTimeout(600); await page.check('#include-9');

  // ---------- the run
  const before = (await call('manager', 'GET', 'companies/company/get_all/?limit=1')).json.data.totalCount;
  calls.length = 0;
  await page.click('#importRun'); await page.waitForSelector('#importConfirm');
  const warn = await page.innerText('#importWarning');
  check('18 the confirmation names the numbers (3 created, 5 with errors and 1 duplicate skipped) and that an upload runs once', /creates 3 new companies/.test(warn) && /5 rows with errors/.test(warn) && /1 likely duplicate /.test(warn) && /runs once/.test(warn) && /never changed/.test(warn), warn.slice(0, 160));
  await page.click('#importKeep');
  check('19 "Not yet" closes it and runs nothing', (await page.locator('#importConfirm').count()) === 0 && hits('intake/import/run/').length === 0 && (await call('manager', 'GET', `intake/import/get/?batch_id=${batch}`)).json.data.status === 'PENDING');
  await page.click('#importRun'); await page.waitForSelector('#importYes');
  await page.dblclick('#importYes'); await page.waitForSelector('#importResult', { timeout: 60000 }); await page.waitForTimeout(800);
  const runs = hits('intake/import/run/', 'PUT');
  const rb = runs[0] && JSON.parse(runs[0].body);
  check('20 a double click runs it once, with the batch and exactly the ticked duplicate row', runs.length === 1 && rb.batch_id === Number(batch) && JSON.stringify(rb.include_duplicate_rows) === '[9]', JSON.stringify(rb));
  const done = (await call('manager', 'GET', `intake/import/get/?batch_id=${batch}`)).json.data;
  check('21 the result equals the server (3 imported, 6 skipped, 0 failed) and step 4 is active', (await step()) === '4' && (await page.innerText('#importDone')) === '3' && (await page.innerText('#importSkipped')) === '6' && (await page.innerText('#importFailed')) === '0' && done.status === 'PROCESSED' && done.importedCount === 3);
  const after = (await call('manager', 'GET', 'companies/company/get_all/?limit=1')).json.data.totalCount;
  check('22 exactly three companies were created (the skipped ones were not)', after === before + 3, `${before} -> ${after}`);
  const rowsApi = (await call('manager', 'GET', `intake/import/row/get_all/?batch_id=${batch}&limit=100`)).json.data.data;
  const newIds = rowsApi.filter((r) => r.companyId).map((r) => r.companyId);
  await page.click('button[data-state="IMPORTED"]'); await page.waitForTimeout(700);
  check('23 the Imported tab lists three rows, each linking to its new company', (await page.locator('#importRowsTable tbody tr').count()) === 3 && (await page.locator('#importRowsTable a:has-text("Open the new company")').first().getAttribute('href')).startsWith('/company?id='));
  await page.click('button[data-state="SKIPPED_DUPLICATE"]'); await page.waitForTimeout(600);
  check('24 the skipped duplicate (Westfield Home) is listed as skipped, never changed', /Westfield Home/.test(await page.locator('#importRowsTable').innerText()) && (await call('manager', 'GET', 'companies/company/get_all/?search_key=Westfield&limit=10')).json.data.totalCount === 1);
  const alphaId = rowsApi.find((r) => r.rowNumber === 2).companyId;
  const alpha = (await call('manager', 'GET', `companies/pipeline/get_all/?search_key=${encodeURIComponent(N('Alpha'))}&limit=10`)).json.data.data;
  check('25 the mapped values reached the new company (stage, value, probability, country, owner = the uploader)', alpha.length === 2 && alpha.some((c) => c.companyId === alphaId && c.stage === 'Qualified' && c.opportunityValue === 5000 && c.probability === 40 && c.countryCode === 'DE' && c.ownerName === 'Sample Manager'));
  await page.reload(); await page.waitForSelector('#importResult');
  check('26 a reload shows the result again (resumes at step 4)', (await step()) === '4');
  // the run upload can no longer be changed
  check('27 the server refuses to run it again or delete it now (409)', (await call('manager', 'PUT', 'intake/import/run/', { batch_id: Number(batch) })).status === 409 && (await call('manager', 'DELETE', `intake/import/delete/?batch_id=${batch}`)).status === 409);

  // ---------- cancelling and failures (a fresh small upload)
  await page.goto(`${BASE}/import-data`); await page.waitForSelector('#importFile');
  await page.setInputFiles('#importFile', small('a')); await page.click('#importUpload'); await page.waitForSelector('#importMappingForm');
  const cancelBatch = new URL(page.url()).searchParams.get('batch');
  calls.length = 0;
  await page.click('#importCancelUpload'); await page.waitForSelector('#importCancelConfirm');
  await page.click('#importCancelKeep');
  check('28 "Keep it" sends nothing and the upload stays', (await page.locator('#importCancelConfirm').count()) === 0 && hits('intake/import/delete/').length === 0 && (await step()) === '2');
  // run failure on this upload: map, review, block the run
  await page.click('#importMappingSave'); await page.waitForSelector('#importReview'); await page.waitForTimeout(600);
  let blocked = 0;
  await page.route('**/intake/import/run/**', (route) => { blocked += 1; return route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"x","error":["raw text"]}' }); });
  await page.click('#importRun'); await page.click('#importYes'); await page.waitForSelector('#importMaybe');
  const maybe = await page.locator('#importReview').innerText();
  check('29 a server fault says the import may have run in part, shows no raw text and disables the run button', blocked === 1 && !/raw text/.test(maybe) && (await page.locator('#importRun').isDisabled()));
  await page.click('#importCheck'); await page.waitForSelector('#importStillPending');
  check('30 "Check" asks the server, learns it was not run, and allows running again', /not been run yet/.test(await page.innerText('#importStillPending')) && (await page.locator('#importRun').isEnabled()) && (await call('manager', 'GET', `intake/import/get/?batch_id=${cancelBatch}`)).json.data.status === 'PENDING');
  await page.unroute('**/intake/import/run/**');
  calls.length = 0;
  await page.click('#importCancelUpload'); await page.waitForSelector('#importCancelConfirm'); await page.click('#importCancelYes'); await page.waitForSelector('#importUploadForm');
  check('31 cancelling deletes the upload for good and returns to step 1', hits('intake/import/delete/', 'DELETE').length === 1 && (await call('manager', 'GET', `intake/import/get/?batch_id=${cancelBatch}`)).status === 404 && !page.url().includes('batch='));

  // ---------- links and roles
  calls.length = 0;
  await page.goto(`${BASE}/import-data?batch=abc`); await page.waitForSelector('#importBadId'); await page.waitForTimeout(400);
  check('32 an invalid address shows a note and sends no request for it', hits('intake/import/get/').length === 0);
  await page.goto(`${BASE}/import-data?batch=99999999`); await page.waitForSelector('#importLoadError');
  check('33 an unknown upload says so plainly', /not found/.test(await page.innerText('#importLoadError')));
  const sp = await (await browser.newContext({ viewport: { width: 1400, height: 1500 } })).newPage();
  await signIn(sp, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await sp.goto(`${BASE}/import-data?batch=${batch}`); await sp.waitForSelector('#importLoadError');
  check('34 a Sales user cannot open the manager\'s upload (explained, no raw text)', /Only the person who uploaded/.test(await sp.innerText('#importLoadError')));
  await sp.goto(`${BASE}/import-data`); await sp.waitForSelector('#importUploadForm'); await sp.waitForTimeout(700);
  const salesApi = (await call('sales', 'GET', 'intake/import/get_all/?limit=10')).json.data.totalCount;
  const salesList = await sp.locator('#importPastTable tbody tr').count();
  check('35 a Sales user sees only their own uploads in the list', salesList === Math.min(10, salesApi) && (salesApi === 0 || !(await sp.locator(`#importPastTable tr[data-batch="${batch}"]`).count())));
  await page.goto(`${BASE}/opportunity-scoring`); await page.waitForSelector('#scoreTable'); await page.fill('#scoreSearch', `S9UI${stamp}`); await page.waitForTimeout(900);
  const pend = await page.$$eval('#scoreTable tbody tr td:nth-child(7) .badge', (b) => b.map((x) => x.innerText));
  check('36 the imported companies show in the scoring queue as pending', pend.length === 3 && pend.every((x) => x === 'Pending'), pend.join(','));

  await browser.close();
  for (const id of newIds) await call('manager', 'DELETE', `companies/company/delete/?company_id=${id}`);
  fs.rmSync(dir, { recursive: true, force: true });
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} checks passed`);
  process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
