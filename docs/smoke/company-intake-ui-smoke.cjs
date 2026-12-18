// UI smoke test for the optional brand / contact / notes / objective fields on Add company.
// WRITES DATA: sample database only (port 8001). It deletes the companies it creates (MANAGER login).
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const TS = Math.floor(Date.now() / 1000);

const login = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;

(async () => {
  const manager = await login(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const sales = { email: E.TP_SALES_EMAIL, password: E.TP_SALES_PASSWORD };
  const call = async (path, method = 'GET') => (await fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${manager.accessToken}` } })).json();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const posts = [];
  const errors = [];
  const made = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/company/create/')) posts.push(JSON.parse(r.postData())); });
  try {
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', sales.email); await page.fill('#password', sales.password); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard');
    const open = async () => { await page.goto(`${BASE}/company-new`); await page.waitForSelector('#companyNewForm'); await page.waitForSelector('#companyOwner:not([disabled])'); posts.length = 0; };
    const save = () => page.click('#companyNewForm button[type="submit"]');
    const message = (id) => page.locator(`#${id}`).locator('xpath=..').locator('.invalid-feedback').allInnerTexts().then((t) => t.join(' '));

    await open();
    const ids = ['companyBrand', 'companyContactName', 'companyContactEmail', 'companyContactPhone', 'companyNotesType', 'companyNotes', 'companyObjective'];
    check('1  the seven new fields are on the form', (await Promise.all(ids.map((id) => page.locator(`#${id}`).count()))).every((n) => n === 1));
    const rejected = async (name, values, id, text) => {
      await open();
      await page.fill('#companyName', 'X');
      for (const [field, value] of Object.entries(values)) { if (field === 'companyNotesType') await page.selectOption(`#${field}`, value); else await page.fill(`#${field}`, value); }
      await save(); await page.waitForTimeout(400);
      const shown = await message(id);
      check(`2  ${name}: message on the field, no request`, posts.length === 0 && text.test(shown), `${shown} | posts=${posts.length}`);
    };
    await rejected('email without a contact name', { companyContactEmail: 'a@b.com' }, 'companyContactName', /contact's name/);
    await rejected('phone without a contact name', { companyContactPhone: '123' }, 'companyContactName', /contact's name/);
    await rejected('bad email', { companyContactName: 'J', companyContactEmail: 'nope' }, 'companyContactEmail', /valid email/);
    await rejected('notes type without notes', { companyNotesType: 'ENQUIRY' }, 'companyNotes', /Write the notes/);
    await rejected('phone of 51 characters', { companyContactName: 'J', companyContactPhone: '1'.repeat(51) }, 'companyContactPhone', /50 characters/);
    await rejected('objective of 1001 characters', { companyObjective: 'x'.repeat(1001) }, 'companyObjective', /1,000 characters/);

    await open();
    await page.fill('#companyName', `INTAKE-ui plain ${TS}`); await save();
    await page.waitForSelector('#companyCreatedNote');
    made.push(Number(new URL(page.url()).searchParams.get('id')));
    check('3  name only: the body is unchanged from before (name and owner only)', posts.length === 1 && Object.keys(posts[0]).join() === 'display_name,owner_id', JSON.stringify(posts[0]));

    await open();
    await page.fill('#companyName', `Park Life Designs ${TS}`);
    await page.fill('#companyBrand', '  Park Life '); await page.fill('#companyContactName', 'Jo Sample');
    await page.fill('#companyContactEmail', 'jo@parklifedesigns.com'); await page.fill('#companyContactPhone', '+1 512 555 0100');
    await page.selectOption('#companyNotesType', 'MEETING_NOTES'); await page.fill('#companyNotes', 'Wants pet bowl samples.');
    await page.fill('#companyObjective', 'Find the buyer');
    await page.dblclick('#companyNewForm button[type="submit"]');
    await page.waitForSelector('#companyCreatedNote');
    const id = Number(new URL(page.url()).searchParams.get('id')); made.push(id);
    const { owner_id, ...body } = posts[0] || {};
    check('4  one POST with every field, trimmed', posts.length === 1 && owner_id > 0 && JSON.stringify(body) === JSON.stringify({ display_name: `Park Life Designs ${TS}`, brand_name: 'Park Life', contact_name: 'Jo Sample', contact_email: 'jo@parklifedesigns.com', contact_phone: '+1 512 555 0100', notes_type: 'MEETING_NOTES', notes_text: 'Wants pet bowl samples.', research_objective: 'Find the buyer' }), JSON.stringify(posts));
    await page.waitForFunction(() => document.querySelector('#companyContactsRoot')?.innerText.includes('Jo Sample') && document.querySelector('#companyTimelineRoot')?.innerText.includes('Wants pet bowl samples.'), null, { timeout: 10000 }).then(
      () => check('4  the company page shows the contact and the note', true),
      () => check('4  the company page shows the contact and the note', false));
    check('5  no page errors', errors.length === 0, errors.join(' | '));
  } catch (error) {
    check('suite finished', false, error.message.split('\n')[0]);
  } finally {
    for (const id of made) await call(`companies/company/delete/?company_id=${id}`, 'DELETE');
    await browser.close();
    console.log(`${results.filter(Boolean).length}/${results.length}  deleted ${made.join(', ')}`);
  }
})();
