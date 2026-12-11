// REAL-DATA smoke test for the Contacts list (GET companies/contact/get_all/).
// WRITES DATA. It creates ONE company `SMOKE-<ts>-contacts` and TWELVE contacts `SMOKE Person NN` through the API,
// then verifies the UI against direct API calls ("ground truth").
// Since 2026-12-11 it runs on the throwaway SAMPLE database only and DELETES its company at the end (which hides the
// twelve contacts with it). The ids are saved to $TP_SCRATCH/smoke-contacts.json until the delete succeeded.
// Filters: since K2.1 (2026-12-07) the screen has one box per field (they combine), sent as dedicated parameters.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
// Since 2026-12-11 this suite runs against the throwaway SAMPLE database only (it writes data); it refuses anything else.
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const TS = Date.now();
const KEEP = `${E.TP_SCRATCH || '/tmp'}/smoke-contacts.json`;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

let token = null;
const call = async (method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* none */ }
  return { status: r.status, json };
};
// The screen lists newest first by default; ask the API for the same order unless a case says otherwise.
const list = async (params) => (await call('GET', `companies/contact/get_all/?${new URLSearchParams({ sort_by: 'createdAt', sort_order: 'desc', ...params })}`)).json.data;

const LABELS = {
  seniority: { C_LEVEL: 'C-level', VP: 'VP', DIRECTOR: 'Director', MANAGER: 'Manager', OTHER: 'Other' },
  buyingRole: { ECONOMIC_BUYER: 'Economic buyer', PROCUREMENT_BUYER: 'Procurement buyer', CATEGORY_BUYER: 'Category buyer', TECHNICAL_INFLUENCER: 'Technical influencer', FINAL_APPROVER: 'Final approver', EXECUTIVE: 'Executive', OTHER: 'Other' },
  department: { EXECUTIVE: 'Executive', PROCUREMENT: 'Procurement', SOURCING: 'Sourcing', PRODUCT: 'Product', CATEGORY: 'Category', QUALITY: 'Quality', OTHER: 'Other' },
};
const created = { company: null, contacts: [] };
const save = () => fs.writeFileSync(KEEP, JSON.stringify({ NOTE: 'Sample-database test records; the suite deletes the company at the end. If this file exists, the delete did not happen.', ...created }, null, 1), { mode: 0o600 });

async function setup() {
  const co = await call('POST', 'companies/company/create/', { display_name: `SMOKE-${TS}-contacts`, entity_kind: 'COMPANY', primary_domain: `smoke-contacts-${TS}.example.com`, country_code: 'US', owner_id: 1 });
  if (co.status !== 201 && co.status !== 200) throw new Error(`setup: company create answered HTTP ${co.status}`);
  created.company = { companyId: co.json.data.companyId, displayName: co.json.data.displayName };
  save();
  const seniority = ['C_LEVEL', 'VP', 'DIRECTOR', 'MANAGER', null, 'OTHER'];
  const roles = ['ECONOMIC_BUYER', 'PROCUREMENT_BUYER', 'CATEGORY_BUYER', 'TECHNICAL_INFLUENCER', 'FINAL_APPROVER', 'EXECUTIVE', null];
  const departments = ['EXECUTIVE', 'PROCUREMENT', 'SOURCING', 'PRODUCT', null, 'QUALITY'];
  const influence = ['HIGH', 'MEDIUM', 'LOW', null];
  const channels = ['EMAIL', 'CALL', 'LINKEDIN', 'WHATSAPP', 'MEETING', null];
  for (let i = 0; i < 12; i++) {
    const n = String(i + 1).padStart(2, '0');
    const body = { company_id: created.company.companyId, full_name: i === 3 ? `SMOKE Person ${n} <b>bold</b>` : `SMOKE Person ${n}` };
    if (i % 4 !== 3) body.job_title = `Test Buyer ${n}`;
    if (seniority[i % 6]) body.seniority = seniority[i % 6];
    if (roles[i % 7]) body.buying_role = roles[i % 7];
    if (departments[i % 6]) body.department = departments[i % 6];
    if (influence[i % 4]) body.influence_level = influence[i % 4];
    if (channels[i % 6]) body.preferred_channel = channels[i % 6];
    if (i % 5 !== 4) body.email = `smoke-person-${n}-${TS}@example.com`;
    if (i % 3 !== 2) body.phone = `+1 555 01${n}`;
    if (i % 2 === 0) body.linkedin_url = `https://www.linkedin.com/in/smoke-person-${n}`;
    if (i === 2 || i === 7) body.do_not_contact = true;
    const r = await call('POST', 'companies/contact/create/', body);
    if (r.status !== 201 && r.status !== 200) throw new Error(`setup: contact #${n} answered HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
    created.contacts.push({ contactId: r.json.data.contactId, fullName: r.json.data.fullName });
    save();
    await sleep(120);
  }
}

const rowNames = (page) => page.$$eval('#contactsTable tbody tr td:first-child b', (els) => els.map((e) => e.textContent));
const rowCells = (page) => page.$$eval('#contactsTable tbody tr', (trs) => trs.map((tr) => ({ cells: [...tr.children].map((td) => td.innerText.replace(/\s+/g, ' ').trim()), pill: tr.querySelector('.pill')?.textContent, dnc: !!tr.querySelector('.badge'), mailto: tr.querySelector('a[href^="mailto:"]')?.getAttribute('href') || null, company: tr.querySelector('a[href^="/company?id="]')?.getAttribute('href') || null, linkedin: tr.querySelector('a[target="_blank"]')?.href || null })));
const settle = async (page) => { await page.waitForTimeout(800); await page.waitForFunction(() => document.querySelector('#contactsTable')?.getAttribute('aria-busy') !== 'true' || !document.querySelector('#contactsTable')); };
const searchFor = async (page, text) => { await page.fill('[aria-label="Search contacts"]', text); await settle(page); };
const sameOrder = async (page, truth) => JSON.stringify(await rowNames(page)) === JSON.stringify(truth.data.map((c) => c.fullName));
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  try {
    token = (await call('POST', 'auth/login/', { email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD })).json.data.accessToken;
    await setup();
    check('0  setup: 1 company and 12 contacts created (201 each)', created.contacts.length === 12, `${created.company.displayName} (id ${created.company.companyId})`);
    const PREFIX = 'SMOKE Person';

    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const reqs = []; page.on('request', (r) => { if (r.url().includes('/companies/contact/get_all/')) reqs.push(Object.fromEntries(new URL(r.url()).searchParams)); });
    const consoleLines = []; page.on('console', (m) => consoleLines.push(m.text()));
    await sleep(14000);
    await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await page.click('.sidebar a.side-link[href="contacts.html"]'); await page.waitForURL('**/contacts');
    await page.waitForSelector('#contactsTable');
    await searchFor(page, PREFIX);

    const truth1 = await list({ search_key: PREFIX, limit: 10, page_num: 1 });
    const header = (await page.locator('.page').innerText()).replace(/\s+/g, ' ');
    check('1  REAL: the search finds all 12; the counter says "Matching contacts 12" like the API (totalCount 12)', truth1.totalCount === 12 && /Matching contacts 12/.test(header), `API totalCount=${truth1.totalCount}`);
    check('1  REAL: page 1 shows exactly the 10 rows the API returns, in the API\'s order; "Showing 1–10 of 12", "Page 1 of 2"', (await sameOrder(page, truth1)) && /Showing 1–10 of 12/.test(await page.locator('#contactsRange').innerText()) && /Page 1 of 2/.test(header));
    console.log(`INFO  real values: verificationStatus=${[...new Set(truth1.data.map((c) => c.verificationStatus))]} dataOrigin=${[...new Set(truth1.data.map((c) => c.dataOrigin))]} confidence=${[...new Set(truth1.data.map((c) => c.confidence))]} lastVerifiedAt=${[...new Set(truth1.data.map((c) => c.lastVerifiedAt))]}`);

    // ---- every cell equals the API ----
    const rows = await rowCells(page); const problems = [];
    truth1.data.forEach((c, i) => {
      const r = rows[i]; const [person, company, role, email, phone, , confidence, source, added] = r.cells;
      if (!person.startsWith(c.fullName)) problems.push(`${i}:name`);
      if (!person.includes(c.jobTitle || 'Unknown')) problems.push(`${i}:jobTitle`);
      if (!company.startsWith(c.companyName || 'Unknown') || !company.includes(`Owner: ${c.companyOwnerName || 'Unassigned'}`)) problems.push(`${i}:company ${company}/${c.companyName}`);
      if (r.company !== `/company?id=${c.companyId}`) problems.push(`${i}:companyLink`);
      if (!role.startsWith(c.buyingRole ? LABELS.buyingRole[c.buyingRole] : 'Unknown')) problems.push(`${i}:role ${role}`);
      if (c.seniority && !role.includes(LABELS.seniority[c.seniority])) problems.push(`${i}:seniority`);
      if (c.department && !role.includes(LABELS.department[c.department])) problems.push(`${i}:department`);
      if (email !== (c.email || 'Unknown')) problems.push(`${i}:email ${email}`);
      if (c.email ? r.mailto !== `mailto:${c.email}` : r.mailto !== null) problems.push(`${i}:mailto`);
      if (phone !== (c.phone || 'Unknown')) problems.push(`${i}:phone ${phone}`);
      if (r.pill !== 'User-provided' && c.verificationStatus === 'USER_PROVIDED') problems.push(`${i}:status ${r.pill}`);
      if (r.dnc !== (c.doNotContact === true)) problems.push(`${i}:dnc`);
      if (confidence !== (Number.isInteger(c.confidence) ? String(c.confidence) : 'Unknown')) problems.push(`${i}:confidence ${confidence}`);
      if (!source || source === 'Unknown') problems.push(`${i}:source`);
      if (added !== new Date(c.createdAt).toLocaleDateString()) problems.push(`${i}:added`);
      if (c.linkedinUrl ? !r.linkedin?.startsWith('https://www.linkedin.com/in/smoke-person-') : r.linkedin !== null) problems.push(`${i}:linkedin`);
    });
    check('2  REAL: every cell of every row (person, title, company + link + owner, role, email + mailto, phone, status badge, Do-not-contact, confidence, source, date, LinkedIn) equals the API', problems.length === 0, problems.join('; ') || `${truth1.data.length} rows checked`);
    check('2  REAL: contacts stamped by the API show the "User-provided" badge, the only status a person can create', truth1.data.every((c) => c.verificationStatus === 'USER_PROVIDED') && rows.every((r) => r.pill === 'User-provided'), `${[...new Set(rows.map((r) => r.pill))]}`);
    const dncApi = truth1.data.filter((c) => c.doNotContact).length;
    check('2  REAL: exactly the contacts with doNotContact=true carry the red "Do not contact" badge', dncApi >= 1 && rows.filter((r) => r.dnc).length === dncApi, `API says ${dncApi} on this page`);
    const hostile = rows.some((r, i) => truth1.data[i].fullName.includes('<b>') && r.cells[0].includes('<b>bold</b>'));
    const stored = (await rowNames(page)).concat((await (async () => { await page.click('button:has-text("Next")'); await settle(page); const n = await rowNames(page); await page.click('button:has-text("Previous")'); await settle(page); return n; })()));
    check('3  REAL: a stored name containing markup ("<b>bold</b>") is shown as text, not rendered', (hostile || stored.some((n) => n.includes('<b>bold</b>'))) && (await page.locator('#contactsTable b b').count()) === 0);

    // ---- paging ----
    reqs.length = 0;
    await page.click('button:has-text("Next")'); await settle(page);
    const truth2 = await list({ search_key: PREFIX, limit: 10, page_num: 2 });
    check('4  REAL: Next requests page_num=2 and shows the 2 remaining rows exactly as the API returns them; "Showing 11–12 of 12"; Next disabled', reqs.at(-1)?.page_num === '2' && truth2.data.length === 2 && (await sameOrder(page, truth2)) && /Showing 11–12 of 12/.test(await page.locator('#contactsRange').innerText()) && (await page.locator('button:has-text("Next")').isDisabled()));

    // ---- sorting ----
    for (const [label, header2, sortBy] of [['Person', 'Person', 'fullName'], ['Role (seniority)', 'Role', 'seniority'], ['Added', 'Added', 'createdAt']]) {
      for (const order of ['asc', 'desc']) {
        const th = page.locator(`th:has(button:has-text("${header2}")) button`);
        const active = (await page.locator(`th:has(button:has-text("${header2}"))`).getAttribute('aria-sort')) !== 'none';
        reqs.length = 0;
        if (order === 'asc' && !active) await th.click(); else if (order === 'desc') await th.click();
        await settle(page);
        const truth = await list({ search_key: PREFIX, limit: 10, page_num: 1, sort_by: sortBy, sort_order: order });
        check(`5  REAL: sort ${label} ${order} equals the API's order for sort_by=${sortBy}&sort_order=${order}, back on page 1`, (await sameOrder(page, truth)) && reqs.at(-1)?.sort_by === sortBy && reqs.at(-1)?.sort_order === order && reqs.at(-1)?.page_num === '1');
      }
    }

    // ---- one box per field (K2.1): every field against the API's dedicated parameter, then two combined ----
    const BOX = { seniority: 'Seniority', department: 'Department', buyingRole: 'Buying role', influenceLevel: 'Influence', preferredChannel: 'Preferred channel', doNotContact: 'Contact permission' };
    const PARAM = { seniority: 'seniority', department: 'department', buyingRole: 'buying_role', influenceLevel: 'influence_level', preferredChannel: 'preferred_channel', doNotContact: 'do_not_contact' };
    const filterCases = [[['seniority', 'VP']], [['seniority', 'C_LEVEL']], [['buyingRole', 'ECONOMIC_BUYER']], [['department', 'PROCUREMENT']], [['influenceLevel', 'HIGH']], [['preferredChannel', 'EMAIL']], [['doNotContact', 'true']], [['doNotContact', 'false']], [['influenceLevel', 'HIGH'], ['doNotContact', 'false']], [['seniority', 'VP'], ['department', 'PROCUREMENT']]];
    for (const pairs of filterCases) {
      reqs.length = 0;
      for (const [key, value] of pairs) { await page.selectOption(`[aria-label="${BOX[key]}"]`, value); await settle(page); }
      const params = Object.fromEntries(pairs.map(([key, value]) => [PARAM[key], value]));
      const truth = await list({ search_key: PREFIX, limit: 10, ...params });
      const shown = (await rowNames(page)).sort();
      const sent = reqs.at(-1) || {};
      const sentOk = pairs.every(([key, value]) => sent[PARAM[key]] === value) && !('filter_key' in sent);
      const name = pairs.map(([k, v]) => `${k}=${v}`).join(' + ');
      check(`6  REAL: filter ${name}: dedicated parameters sent, count and rows equal the API (${truth.totalCount})`, sentOk && (truth.totalCount > 0 ? JSON.stringify(shown) === JSON.stringify(truth.data.map((c) => c.fullName).sort()) : (await page.locator('#contactsEmpty').count()) === 1), `API says ${truth.totalCount}; sent ${JSON.stringify(sent)}`);
      for (const [key] of pairs) { await page.selectOption(`[aria-label="${BOX[key]}"]`, ''); }
      await settle(page);
    }
    await searchFor(page, 'SMOKE Person 07');
    check('6  REAL: a precise name search returns exactly that contact', (await rowNames(page)).join() === 'SMOKE Person 07', (await rowNames(page)).join());

    // ---- the company link goes to the bound company detail ----
    await page.click('#contactsTable tbody tr a[href^="/company?id="]'); await page.waitForURL(/\/company\?id=\d+/);
    await page.waitForSelector('#companyHeader', { timeout: 8000 });
    check('7  REAL: the company link opens the bound company detail for that company (header shows its name)', (await page.locator('h1').innerText()) === created.company.displayName, await page.locator('h1').innerText());
    consoleLines.push(); await ctx.close();

    // ---- SALES sees the same rows ----
    await sleep(14000);
    const ctx2 = await browser.newContext(); const page2 = await ctx2.newPage();
    await uiLogin(page2, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await page2.click('.sidebar a.side-link[href="contacts.html"]'); await page2.waitForURL('**/contacts'); await page2.waitForSelector('#contactsTable');
    await page2.fill('[aria-label="Search contacts"]', PREFIX); await settle(page2);
    check('8  REAL: SALES sees the same 12 contacts', (await page2.locator('.page').innerText()).replace(/\s+/g, ' ').includes('Matching contacts 12'));
    await ctx2.close();

    const leaks = consoleLines.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
    check('9  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  } finally {
    if (created.company && token) {
      const d = await call('DELETE', `companies/company/delete/?company_id=${created.company.companyId}`);
      if (d.status === 200) { fs.rmSync(KEEP, { force: true }); console.log(`cleanup: company #${created.company.companyId} deleted (its ${created.contacts.length} contacts are hidden with it)`); }
      else console.log(`!!! cleanup: company delete answered HTTP ${d.status}; ids kept in ${KEEP}`);
    }
    await browser.close();
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
