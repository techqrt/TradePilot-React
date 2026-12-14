// UI smoke test for the researched field company.employee_band (backend 6b48cfc): an ENUM of eight employee-count bands owned by RESEARCH, so a person
// cannot edit it on the profile (no Edit button) but can "Add a value" in the evidence card. Sample database ONLY (port 8001); run
// docs/smoke/dictionary-sample-seed.py first so the row is approved there. The research that fills it cannot run on the sample server (it costs money), so
// the value is added by hand: it is USER_PROVIDED, not the researched one. Creates its own throwaway company and deletes it at the end.
// Run: . envS.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/employee-band-ui-smoke.cjs
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const BANDS = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5001-10000', '10001+'];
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

(async () => {
  const token = await loginToken(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const field = (await call(token, 'GET', 'dictionary/field/get_all/?search_key=employee_band&limit=10')).json.data.data.find((f) => f.fieldKey === 'company.employee_band');
  check('1 the dictionary holds company.employee_band: ENUM, RESEARCH, approved, eight bands in order', Boolean(field) && field.dataType === 'ENUM' && field.ownerType === 'RESEARCH' && field.dictionaryStatus === 'APPROVED' && JSON.stringify(field.enumValues) === JSON.stringify(BANDS), JSON.stringify(field?.enumValues));
  const company = (await call(token, 'POST', 'companies/company/create/', { display_name: `BAND-${Date.now()}` })).json.data.companyId;
  const profileField = async () => (await call(token, 'GET', `profile/get/?company_id=${company}`)).json.data.modules.find((m) => m.fields.some((f) => f.fieldKey === 'company.employee_band')).fields.find((f) => f.fieldKey === 'company.employee_band');
  const empty = await profileField();
  check('2 a new company has the field with no value', empty.value === null && empty.dataType === 'ENUM' && empty.ownerType === 'RESEARCH');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  const writes = []; page.on('request', (r) => { if (['PUT', 'POST'].includes(r.method()) && r.url().includes('/evidence/')) writes.push(r.postData() || ''); });
  await page.goto(`${BASE}/login`); await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD);
  await page.click('#loginForm button'); await page.waitForURL('**/dashboard', { timeout: 20000 });
  await page.goto(`${BASE}/company?id=${company}`); await page.waitForSelector('#companyProfileRoot', { timeout: 20000 }); await pause(2500);
  const card = () => page.$$eval('[data-field-key="company.employee_band"], .profile-field', (els) => els.filter((e) => /Employee Count Band/i.test(e.textContent)).map((e) => e.innerText.replace(/\s+/g, ' ')).slice(0, 1)[0] || '');
  check('3 the profile shows "Employee Count Band" as Unknown, with no Edit button (research-owned)', /employee count band/i.test(await card()) && /Unknown/.test(await card()) && !/\bEdit\b/.test(await card()), (await card()).slice(0, 120));

  await page.click('#evidenceAddButton'); await page.waitForSelector('#evidenceAddForm');
  const fieldOptions = await page.$$eval('#evidenceAddField option', (os) => os.map((o) => ({ v: o.value, t: o.textContent.trim() })));
  check('4 the Add a value form offers the band field', fieldOptions.some((o) => o.v === 'company.employee_band'));
  await page.selectOption('#evidenceAddField', 'company.employee_band'); await pause(300);
  const choices = await page.$$eval('#evidenceAddValue option', (os) => os.map((o) => o.value).filter(Boolean));
  check('5 its value is a drop-down of exactly the eight bands, in order', JSON.stringify(choices) === JSON.stringify(BANDS), choices.join(' | '));
  await page.click('#evidenceAddSave'); await pause(400);
  check('6 saving with no band chosen is refused on screen, no request', /Enter a value/.test(await page.textContent('#evidenceAddForm')) && writes.length === 0);
  await page.selectOption('#evidenceAddValue', '51-200'); await page.fill('#evidenceAddNote', 'Seen in the annual report');
  await page.click('#evidenceAddSave'); await pause(2500);
  check('7 one request was sent with the chosen band', writes.length === 1 && /"value":"51-200"/.test(writes[0]) && /company\.employee_band/.test(writes[0]), writes[0]);
  const saved = await profileField();
  check('8 the server holds 51-200, entered by a person (USER_PROVIDED)', saved.value === '51-200' && saved.verificationStatus === 'USER_PROVIDED', `${saved.value} ${saved.verificationStatus}`);
  await page.reload(); await page.waitForSelector('#companyProfileRoot'); await pause(2500);
  check('9 after a reload the profile shows "51-200" as the value, still no Edit button', /51-200/.test(await card()) && !/\bEdit\b/.test(await card()), (await card()).slice(0, 140));
  const bad = await call(token, 'POST', 'evidence/claim/create/', { company_id: company, field_key: 'company.employee_band', value: '1,000 people', note: 'x' });
  check('10 the server refuses a value that is not one of the bands (400)', bad.status === 400, JSON.stringify(bad.json.error));
  const all = await call(token, 'GET', `evidence/claim/get_all/?company_id=${company}&field_key=company.employee_band&limit=100`);
  check('11 the evidence card list holds the one claim for this field', all.json.data.data.length === 1, String(all.json.data.data.length));
  await call(token, 'DELETE', `companies/company/delete/?company_id=${company}`);
  await browser.close();
  console.log(`${results.filter(Boolean).length}/${results.length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
