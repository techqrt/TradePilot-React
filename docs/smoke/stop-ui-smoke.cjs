// UI smoke test for "Stop research" (PUT research/run/cancel/) on the company page and on AI Research, the new research start warning
// (a finished run saves a score; a run can be stopped), the Add company note about automatic research, and the redirects of the old
// duplicate screens (add-company, add-contact, start-followup). Sample database ONLY (port 8001): research is switched off there, so the
// active runs are SEEDED straight into sample.sqlite3 by docs/smoke/cancel-seed.py (no worker runs them, nothing is paid for). Every
// research/run/create/ request is aborted in the browser, so no run can be started.
// Run: . env9.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/stop-ui-smoke.cjs
const { createRequire } = require('module');
const { execSync } = require('child_process');
const path = require('path');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const BACKEND = path.resolve(process.cwd(), '../tradepilot');
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const login = async (email, password) => {
  for (let i = 0; i < 10; i += 1) {
    const response = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (response.status === 200) return (await response.json()).data.accessToken;
    await new Promise((r) => setTimeout(r, 7000));
  }
  throw new Error('could not sign in');
};
const call = async (method, p, body, token) => {
  const response = await fetch(`${API}/${p}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json() };
};
const seed = (runs) => {
  const out = execSync(`.venv/bin/python manage.py shell < ${path.resolve(process.cwd(), 'docs/smoke/cancel-seed.py')}`,
    { cwd: BACKEND, env: { ...process.env, DB_ENGINE: 'sqlite3', DB_NAME: 'sample.sqlite3', DEBUG: 'true', RUNS: runs }, encoding: 'utf8' });
  return Object.fromEntries([...out.matchAll(/^(\d+):\w+=(\d+)$/gm)].map((m) => [m[1], Number(m[2])]));
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  await pause(7000);
  const sales = await login(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const managerId = (await call('GET', 'auth/me/', null, manager)).json.data.userId;
  const salesId = (await call('GET', 'auth/me/', null, sales)).json.data.userId;
  const companies = (await call('GET', 'companies/company/get_all/?limit=100', null, manager)).json.data.data;
  // Sales owns one company it did not ask research for; another it CREATED but does not own (creating is not enough to stop a run).
  const owned = companies.find((c) => c.ownerId === salesId);
  const createdOnly = companies.find((c) => c.createdById === salesId && c.ownerId !== salesId);
  const plain = companies.filter((c) => c !== owned && c !== createdOnly).slice(0, 4);
  if (!owned || !createdOnly || plain.length < 4) { console.log('STOP: the sample database lacks the companies this suite needs'); process.exit(2); }
  const [mgrCo, conflictCo, listCo, finishedCo] = plain;
  const runs = seed([`${mgrCo.companyId}:RUNNING:${managerId}`, `${conflictCo.companyId}:RUNNING:${managerId}`, `${listCo.companyId}:RUNNING:${managerId}`,
    `${finishedCo.companyId}:STOPPED_THRESHOLDS_MET:${managerId}`, `${owned.companyId}:RUNNING:${managerId}`, `${createdOnly.companyId}:PLANNED:${managerId}`].join(','));
  console.log('seeded runs', runs);

  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 } });
    const cancels = [];
    let creates = 0;
    await ctx.route('**/api/v1/research/run/create/**', (route) => { creates += 1; route.abort(); });
    ctx.on('request', (r) => { if (r.url().includes('/research/run/cancel/')) cancels.push({ method: r.method(), body: r.postData(), url: r.url() }); });
    const page = await ctx.newPage();
    page.on('response', (r) => { if (r.url().includes('/auth/refresh/') && r.status() !== 200) console.log('NOTE refresh answered', r.status()); });
    page.setDefaultTimeout(9000);
    const signIn = async (email, password) => {
      await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
      await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
      await page.waitForURL('**/dashboard', { timeout: 15000 });
    };
    const research = async (companyId) => { await page.goto(`${BASE}/company?id=${companyId}`); await page.waitForSelector('#researchRun', { state: 'attached', timeout: 15000 }); await page.locator('#companyResearch').scrollIntoViewIfNeeded(); };
    const status = async () => (await page.locator('#companyResearch #researchStatus').innerText()).trim();

    await signIn(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    // 1 manager on an active run: button, confirmation, "Keep it running" sends nothing
    await research(mgrCo.companyId);
    await page.waitForSelector('#researchStop:not([disabled])');
    check('1 an active run shows an enabled "Stop research" for a manager', await page.locator('#researchStop').isEnabled());
    await page.click('#researchStop');
    const text = await page.locator('#researchStopText').innerText();
    check('2 the confirmation says what stopping means (skipped steps, kept findings, paid searches, no score, cannot resume)',
      /not started are skipped/.test(text) && /stays saved/.test(text) && /still paid for/.test(text) && /no score/.test(text) && /cannot be resumed/.test(text), text);
    await page.click('#researchStopKeep');
    await pause(400);
    check('3 "Keep it running" closes it and sends nothing', cancels.length === 0 && await page.locator('#researchStopConfirm').count() === 0 && await page.locator('#researchStop').count() === 1);
    // 4 stop it with a double click: one request, the card shows Cancelled at once
    await page.click('#researchStop');
    await page.locator('#researchStopYes').dblclick();
    await page.waitForSelector('#researchStopped');
    await pause(500);
    check('4 a double click on "Yes, stop it" sends ONE PUT with only the run id in the body', cancels.length === 1 && cancels[0].method === 'PUT' && cancels[0].body === JSON.stringify({ run_id: runs[mgrCo.companyId] }) && !cancels[0].url.includes('run_id='), JSON.stringify(cancels));
    check('5 the card shows Cancelled, "Research stopped.", and no Stop button or spinner', await status() === 'Cancelled' && await page.locator('#researchStop').count() === 0 && await page.locator('#companyResearch .spinner-border').count() === 0, await status());
    const server = (await call('GET', `research/run/get/?run_id=${runs[mgrCo.companyId]}`, null, manager)).json.data;
    check('6 the server holds the run as CANCELLED, stopped by a person', server.status === 'CANCELLED' && server.stopReason === 'cancelled by a person', `${server.status} ${server.stopReason}`);
    // 7 the start warning (no run is started: create is aborted)
    await page.waitForSelector('#researchStart:not([disabled])');
    await page.click('#researchStart');
    const warning = await page.locator('#researchWarning').innerText();
    check('7 the start warning says a finished run saves a score and the run can be stopped', /saves a new profile score/.test(warning) && /can stop the run/.test(warning) && !/cannot be stopped/.test(warning), warning);
    await page.click('#researchCancel');
    // 8 the run ended elsewhere before the click: a 409 is handled quietly by reading the run again
    await research(conflictCo.companyId);
    await page.waitForSelector('#researchStop:not([disabled])');
    await call('PUT', 'research/run/cancel/', { run_id: runs[conflictCo.companyId] }, manager);
    await page.click('#researchStop'); await page.click('#researchStopYes');
    await page.waitForFunction(() => document.querySelector('#companyResearch #researchStatus')?.textContent.trim() === 'Cancelled');
    check('8 a run that already ended elsewhere (409) just shows Cancelled after a re-read, with no red error', await page.locator('#companyResearch .alert-danger').count() === 0 && await page.locator('#researchStop').count() === 0);
    // 9 a finished run has no Stop button
    await research(finishedCo.companyId);
    await page.waitForSelector('#researchRun');
    check('9 a finished run has no "Stop research"', await page.locator('#researchStop').count() === 0 && await status() === 'Finished');
    // 10 AI Research: stop from the run details, the list follows
    await page.goto(`${BASE}/research`); await page.waitForSelector(`#researchRunTable tr[data-run="${runs[listCo.companyId]}"]`);
    await page.click(`#researchRunTable tr[data-run="${runs[listCo.companyId]}"] .run-open`);
    await page.waitForSelector('#researchRunDetail #researchStop:not([disabled])');
    await page.click('#researchStop'); await page.click('#researchStopYes');
    await page.waitForSelector('#researchRunDetail #researchStopped');
    await page.waitForFunction((id) => /Cancelled/.test(document.querySelector(`#researchRunTable tr[data-run="${id}"]`)?.textContent || ''), runs[listCo.companyId]);
    check('10 AI Research: Stop in the run details cancels it, the details and the list row read Cancelled', (await page.locator('#researchRunDetail #researchStatus').innerText()).trim() === 'Cancelled');
    // 11 the Add company note
    await page.goto(`${BASE}/company-new`); await page.waitForSelector('#companyNewResearchNote');
    check('11 Add company says saving may start a paid research run that can be stopped', /may start a research run/.test(await page.locator('#companyNewResearchNote').innerText()));
    // 12 to 14 redirects keep the query
    // Wait for each page to finish loading before the next goto: leaving while the session swap (single-use refresh token) is in flight
    // throws away the new token, and the next page is then signed out (a test-timing trap, seen 2026-12-10).
    await page.goto(`${BASE}/add-company`); await page.waitForURL('**/company-new'); await page.waitForSelector('#companyNewResearchNote');
    check('12 /add-company opens /company-new', new URL(page.url()).pathname === '/company-new');
    await page.goto(`${BASE}/add-contact?company_id=${mgrCo.companyId}`); await page.waitForURL('**/contact-new?company_id=*');
    await page.waitForSelector('#contactNewForm', { timeout: 20000 }).catch(async () => console.log('DEBUG', page.url(), (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 400)));
    const chosen = await page.waitForSelector('#contactCompanyChosen', { timeout: 20000 }).then(() => page.locator('#contactCompanyChosen').innerText()).catch(async () => `NOT CHOSEN: ${(await page.locator('#contactNewForm').innerText()).slice(0, 160)}`);
    check('13 /add-contact?company_id= opens /contact-new with that company chosen', chosen.includes(mgrCo.displayName), `${page.url()} ${chosen.replace(/\s+/g, ' ')}`);
    await page.goto(`${BASE}/start-followup?company_id=${mgrCo.companyId}`); await page.waitForURL('**/followup-new?company_id=*'); await page.waitForSelector('#followupNewForm');
    check('14 /start-followup?company_id= opens /followup-new with the same address part', new URL(page.url()).search === `?company_id=${mgrCo.companyId}`, page.url());

    // Sales: owner may stop, and so may the creator (since backend b072743)
    await page.goto(`${BASE}/settings`); await pause(2000);
    await page.click('a[href="login.html"]'); await page.waitForURL('**/login'); await pause(7000);
    await signIn(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await research(createdOnly.companyId);
    await page.waitForSelector('#researchStop');
    await page.waitForFunction(() => !/Checking/.test(document.querySelector('#researchStop')?.title || ''));
    const stopTitle = await page.locator('#researchStop').getAttribute('title');
    // Since backend b072743 the company's creator may stop a run someone else asked for (before it: 403).
    check('15 Sales on a company it created but does not own: Stop is ENABLED (creator may cancel since b072743)', !(await page.locator('#researchStop').isDisabled()), stopTitle);
    await research(owned.companyId);
    await page.waitForSelector('#researchStop:not([disabled])');
    let failOnce = true;
    await page.route('**/api/v1/research/run/cancel/**', (route) => { if (failOnce) { failOnce = false; route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'boom', error: ['Traceback secret'] }) }); } else route.continue(); });
    await page.click('#researchStop'); await page.click('#researchStopYes');
    await page.waitForSelector('#researchStopMaybe');
    const alertText = await page.locator('#researchStopConfirm').innerText();
    check('16 SIM (stand-in 500): a general error, "may already have stopped", a Try again button, no server text', /Try again/.test(alertText) && !/Traceback/.test(alertText), alertText.replace(/\s+/g, ' ').slice(0, 200));
    await page.click('#researchStopYes');
    await page.waitForSelector('#researchStopped');
    check('17 Sales as the company owner stops it with "Try again"', await status() === 'Cancelled');
    check('18 no research run was started at any point', creates === 0, String(creates));
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
    // leave nothing active behind
    for (const id of Object.values(runs)) await call('PUT', 'research/run/cancel/', { run_id: id }, manager);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
