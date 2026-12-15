// READ-ONLY sweep of every route in src/routes.js in a real browser as the given user: no non-GET request is allowed (all aborted except sign-in),
// and for each page it records console errors, HTTP 4xx/5xx answers, error alerts on screen, raw "undefined"/"[object Object]"/"NaN" text and a missing page title.
// Run: SWEEP_EMAIL=... SWEEP_PASSWORD=... BASE_URL=http://localhost:5176 node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/route-sweep-ui-smoke.cjs
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5176';
const API = process.env.API_URL || 'http://127.0.0.1:8000/api/v1';
const { SWEEP_EMAIL: EMAIL, SWEEP_PASSWORD: PASSWORD } = process.env;
const routes = JSON.parse(fs.readFileSync('src/routes.js', 'utf8').replace(/^[^\[]*/, '').replace(/;\s*$/, ''));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })).json()).data.accessToken;
  const get = async (p) => (await (await fetch(`${API}/${p}`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
  const company = (await get('companies/company/get_all/?limit=1&sort_by=createdAt&sort_order=asc')).data[0];
  const contact = (await get('companies/contact/get_all/?limit=1')).data[0];
  const action = (await get('notes-actions/action/get_all/?limit=1')).data[0];
  const ids = { company: company?.companyId, contact: contact?.contactId, action: action?.actionId };
  const query = { company: `?id=${ids.company}`, 'contact-detail': `?id=${ids.contact}`, 'followup-detail': `?id=${ids.action}`, 'evidence-review': `?id=${ids.company}`, 'opportunity-score-detail': `?id=${ids.company}`, 'reset-password': '?uid=x&token=y' };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const writes = [];
  await ctx.route('**/api/v1/**', (route) => { const r = route.request(); if (r.method() !== 'GET' && !/\/auth\/(login|refresh)\//.test(r.url())) { writes.push(r.method() + ' ' + r.url()); return route.abort(); } return route.continue(); });
  const page = await ctx.newPage(); page.setDefaultTimeout(20000);
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', EMAIL); await page.fill('#password', PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 25000 });
  let bad = 0;
  for (const r of routes) {
    if (['/login', '/register', '/forgot-password'].includes(r.path)) continue;
    const problems = []; const seen = [];
    const onResp = (res) => { if (res.url().includes('/api/v1/') && res.status() >= 400 && !/auth\/refresh/.test(res.url())) seen.push(`${res.status()} ${res.request().method()} ${res.url().replace(/^.*\/api\/v1\//, '')}`); };
    const onErr = (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console: ' + m.text().slice(0, 140)); };
    const onPage = (e) => problems.push('pageerror: ' + String(e).slice(0, 140));
    page.on('response', onResp); page.on('console', onErr); page.on('pageerror', onPage);
    await page.goto(`${BASE}${r.path}${query[r.name] || ''}`, { waitUntil: 'load' });
    await pause(2500);
    const text = await page.locator('body').innerText();
    if (/undefined|\[object Object\]|NaN\b/.test(text)) problems.push('raw text: ' + (text.match(/.{0,30}(undefined|\[object Object\]|NaN\b).{0,30}/) || [''])[0].replace(/\s+/g, ' '));
    const alerts = await page.locator('.alert-danger').allInnerTexts();
    if (alerts.length) problems.push('alert: ' + alerts.map((a) => a.replace(/\s+/g, ' ').slice(0, 100)).join(' | '));
    if (!(await page.title())) problems.push('no title');
    if (page.url().indexOf('/login') > -1) problems.push('bounced to login');
    page.off('response', onResp); page.off('console', onErr); page.off('pageerror', onPage);
    const demo = await page.locator('text=Demo data').count();
    const all = [...problems, ...seen.map((s) => 'http ' + s)];
    if (all.length) bad += 1;
    console.log(`${all.length ? 'FAIL' : 'ok  '} ${r.path}${demo ? '  [Demo data badge]' : ''}${all.length ? '\n      ' + all.join('\n      ') : ''}`);
  }
  console.log(`writes attempted (all blocked): ${writes.length}`); if (writes.length) console.log(writes.join('\n'));
  console.log(`${routes.length} routes, ${bad} with problems`);
  await Promise.race([browser.close(), pause(10000)]);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
