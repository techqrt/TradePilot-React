// UI smoke test for the contact detail (GET companies/contact/get/?contact_id=<n>). READ-ONLY.
//  REAL = against the actual backend, using the owner-kept test contacts "SMOKE Person 01..12" (found by name through the
//         API; if they do not exist the REAL part is skipped).
//  SIM  = a labelled stand-in for contact/get only, to exercise a 500, an unreachable server, loading and hostile data.
//         SIM proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const ONE = '**/api/v1/companies/contact/get/**';
const L = {
  seniority: { C_LEVEL: 'C-level', VP: 'VP', DIRECTOR: 'Director', MANAGER: 'Manager', OTHER: 'Other' },
  buyingRole: { ECONOMIC_BUYER: 'Economic buyer', PROCUREMENT_BUYER: 'Procurement buyer', CATEGORY_BUYER: 'Category buyer', TECHNICAL_INFLUENCER: 'Technical influencer', FINAL_APPROVER: 'Final approver', EXECUTIVE: 'Executive', OTHER: 'Other' },
  department: { EXECUTIVE: 'Executive', PROCUREMENT: 'Procurement', SOURCING: 'Sourcing', PRODUCT: 'Product', CATEGORY: 'Category', QUALITY: 'Quality', OTHER: 'Other' },
  influenceLevel: { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' },
  preferredChannel: { EMAIL: 'Email', CALL: 'Call', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', MEETING: 'Meeting' },
};
const lbl = (map, v) => (v && map[v]) || 'Unknown';

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { contact: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/contact/get/')) log.contact.push({ params: Object.fromEntries(u.searchParams), auth: r.headers().authorization }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(600); };
// what the screen shows, as a { Label: text } map plus the hero
const read = (page) => page.evaluate(() => {
  const d = {};
  document.querySelectorAll('.detail-list > div').forEach((row) => { d[row.querySelector('span').textContent] = { text: row.querySelector('b').textContent, mailto: row.querySelector('a[href^="mailto:"]')?.getAttribute('href') || null, link: (() => { const a = row.querySelector('a[target="_blank"]'); return a ? { href: a.href, rel: a.rel } : null; })() }; });
  const hero = document.querySelector('#contactHeader');
  return {
    d, name: hero?.querySelector('h1')?.textContent, sub: hero?.querySelector('p')?.textContent.replace(/\s+/g, ' ').trim(),
    companyHref: hero?.querySelector('p a')?.getAttribute('href') || null, pill: hero?.querySelector('.pill')?.textContent, dnc: !!hero?.querySelector('.badge.text-bg-danger'),
    dncNote: !!document.querySelector('#contactDncNote'), avatar: hero?.querySelector('.avatar')?.textContent,
    followup: (() => { const b = [...document.querySelectorAll('#contactHeader .profile-actions > *')].find((e) => /Start follow-up/.test(e.textContent)); return b ? { tag: b.tagName, disabled: b.disabled === true, href: b.getAttribute('href') } : null; })(),
    editDisabled: [...document.querySelectorAll('#contactHeader button')].find((b) => b.textContent === 'Edit')?.disabled,
  };
});
const dateText = (iso) => (iso ? new Date(iso).toLocaleDateString() : 'Unknown');
const simContact = (over = {}) => ({
  contactId: 900, companyId: 14, companyName: 'Sim Co', fullName: 'Sim Contact', jobTitle: 'Buyer', seniority: 'VP', department: 'SOURCING', buyingRole: 'ECONOMIC_BUYER', influenceLevel: 'HIGH',
  email: 'sim@example.com', phone: '+1 555 0000', linkedinUrl: 'https://www.linkedin.com/in/sim', preferredChannel: 'EMAIL', dataOrigin: 'USER_ENTERED', externalRef: null, doNotContact: false,
  verificationStatus: 'USER_PROVIDED', confidence: null, lastVerifiedAt: null, createdById: 1, createdAt: '2026-10-10T10:00:00Z', updatedAt: '2026-10-10T10:00:00Z', ...over,
});
const fulfill = (route, contact) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Contact fetched', data: contact }) });

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const login = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_ADMIN_EMAIL, password: E.TP_ADMIN_PASSWORD }) });
  token = (await login.json()).data.accessToken;
  const kept = (await call('companies/contact/get_all/?search_key=SMOKE%20Person&limit=100&sort_by=contactId&sort_order=asc')).json.data.data.filter((c) => /^SMOKE Person \d\d/.test(c.fullName));
  console.log(`INFO  owner-kept contacts found: ${kept.length}`);

  let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

  // ================= REAL: every kept contact equals the API =================
  if (kept.length) {
    const first = kept[0];
    log.contact.length = 0;
    await page.goto(`${BASE}/contact-detail?id=${first.contactId}`);
    await page.waitForSelector('#contactHeader', { timeout: 10000 });
    check('1  REAL: opening /contact-detail?id=<n> sends exactly ONE contact/get?contact_id=<n> with a bearer token (the reload restored the session)', log.contact.length === 1 && log.contact[0].params.contact_id === String(first.contactId) && Object.keys(log.contact[0].params).length === 1 && log.contact[0].auth?.startsWith('Bearer '), JSON.stringify(log.contact.map((r) => r.params)));

    const problems = [];
    for (const k of kept) {
      const truth = (await call(`companies/contact/get/?contact_id=${k.contactId}`)).json.data;
      await go(page, `/contact-detail?id=${k.contactId}`);
      await page.waitForFunction((name) => document.querySelector('#contactHeader h1')?.textContent === name, truth.fullName, { timeout: 5000 }).catch(() => {});
      const s = await read(page); const t = `#${k.contactId}`;
      if (s.name !== truth.fullName) problems.push(`${t}:name ${s.name}`);
      if (s.sub !== `${truth.jobTitle || 'Unknown'} · ${truth.companyName}`) problems.push(`${t}:sub ${s.sub}`);
      if (s.companyHref !== `/company?id=${truth.companyId}`) problems.push(`${t}:company link`);
      if (s.pill !== 'User-provided') problems.push(`${t}:status ${s.pill}`);
      if (truth.email ? s.d.Email.mailto !== `mailto:${truth.email}` : (s.d.Email.mailto !== null || s.d.Email.text !== 'Unknown')) problems.push(`${t}:email`);
      if ((s.d.Phone.text) !== (truth.phone || 'Unknown')) problems.push(`${t}:phone ${s.d.Phone.text}`);
      if (truth.linkedinUrl ? !(s.d.LinkedIn.link && s.d.LinkedIn.link.href === truth.linkedinUrl && /noopener/.test(s.d.LinkedIn.link.rel)) : s.d.LinkedIn.text !== 'Unknown') problems.push(`${t}:linkedin`);
      for (const [row, key] of [['Preferred channel', 'preferredChannel'], ['Seniority', 'seniority'], ['Department', 'department'], ['Buying role', 'buyingRole'], ['Influence', 'influenceLevel']]) {
        if (s.d[row].text !== lbl(L[key], truth[key])) problems.push(`${t}:${row} ${s.d[row].text}`);
      }
      if (s.d['Data origin'].text !== 'User entered') problems.push(`${t}:origin ${s.d['Data origin'].text}`);
      if (s.d['External reference'].text !== (truth.externalRef || 'Unknown')) problems.push(`${t}:extref`);
      if (s.d.Confidence.text !== 'Unknown' || s.d['Last verified'].text !== 'Unknown') problems.push(`${t}:confidence/verified`);
      if (s.d.Added.text !== dateText(truth.createdAt) || s.d['Last updated'].text !== dateText(truth.updatedAt)) problems.push(`${t}:dates`);
      if (s.dnc !== (truth.doNotContact === true) || s.dncNote !== s.dnc) problems.push(`${t}:dnc`);
      if (s.dnc ? !(s.followup?.tag === 'BUTTON' && s.followup.disabled) : !(s.followup?.tag === 'A' && /^\/followup-new\?contact_id=\d+&company_id=\d+$/.test(s.followup.href || ''))) problems.push(`${t}:follow-up button`);
      if (s.editDisabled !== false) problems.push(`${t}:edit`); // Edit is live: ADMIN may edit any contact (the edit form is covered by contact-edit-ui-smoke)
    }
    check(`2  REAL: all ${kept.length} kept contacts: name, title · company link, status badge, mailto, phone, safe LinkedIn, channel, seniority, department, buying role, influence, origin, reference, confidence, dates, Do-not-contact (badge + note + disabled Start follow-up) equal the API`, problems.length === 0, problems.join('; ') || `${kept.length} contacts, 17 fields each`);

    const html4 = kept.find((c) => /<b>/.test(c.fullName));
    if (html4) {
      await go(page, `/contact-detail?id=${html4.contactId}`);
      await page.waitForFunction(() => /bold/.test(document.querySelector('#contactHeader h1')?.textContent || ''));
      check('3  REAL: a stored name containing <b>bold</b> is shown as TEXT (no bold element created inside the heading)', (await page.locator('#contactHeader h1 b').count()) === 0 && /<b>bold<\/b>/.test(await page.locator('#contactHeader h1').innerText()));
    }
    const dnc = (await call(`companies/contact/get_all/?company_id=${first.companyId}&limit=100&filter_key=doNotContact&filter_value=true`)).json.data.data;
    check('3  REAL: two kept contacts are flagged Do-not-contact (so check 2 covered the red badge and the disabled button on real data)', dnc.length === 2);

    // no sample content left
    await go(page, `/contact-detail?id=${first.contactId}`);
    await page.waitForSelector('#contactHeader');
    const text = await page.locator('.page').innerText();
    await page.waitForSelector('#contactTimeline #timelineList, #contactTimeline #timelineEmpty');
    const whole = await page.locator('.page').innerText();
    check('4  REAL: nothing on the page is sample data any more: the live history card is there, with no demo notice or badge; "James Davis" and the old sample entries are gone', (await page.locator('#contactTimeline').count()) === 1 && /Engagement timeline/.test(whole) && !/Demo data|James Davis|westfieldhome|enriched from Apollo|Opened introduction email/.test(`${text} ${whole}`) && (await page.locator('#contactDemoSections, .page .alert-warning').count()) === 0);

    // links
    await page.click('#contactHeader p a'); await page.waitForURL(`**/company?id=${first.companyId}`, { timeout: 5000 });
    check('5  REAL: the company name in the hero opens that company', true);
    await page.waitForSelector('#companyContacts [data-contact-id]');
    const firstLink = await page.$eval('#companyContacts [data-contact-id] a', (a) => ({ href: a.getAttribute('href'), text: a.textContent }));
    await page.click('#companyContacts [data-contact-id] a'); await page.waitForURL('**/contact-detail?id=*', { timeout: 5000 });
    await page.waitForSelector('#contactHeader');
    check('5  REAL: a name in the company page\'s Contacts card opens that contact\'s detail', (await page.locator('#contactHeader h1').innerText()) === firstLink.text && page.url().endsWith(firstLink.href), `${firstLink.href}`);
    await go(page, '/contacts'); await page.waitForSelector('#contactsRoot table tbody tr');
    const rowLink = await page.$eval('#contactsRoot tbody tr a[href^="/contact-detail"]', (a) => ({ href: a.getAttribute('href'), text: a.textContent }));
    await page.click('#contactsRoot tbody tr a[href^="/contact-detail"]'); await page.waitForSelector('#contactHeader');
    check('5  REAL: a name in the Contacts list opens that contact\'s detail', (await page.locator('#contactHeader h1').innerText()) === rowLink.text && page.url().endsWith(rowLink.href), rowLink.href);
    await page.click('.back-link'); await page.waitForURL('**/contacts', { timeout: 5000 });
    check('5  REAL: "Contacts" back link returns to the list', (await page.locator('#contactsRoot').count()) === 1);
  }
  consoleAll.push(...log.console);

  // ================= REAL: not found / invalid =================
  log.contact.length = 0;
  await go(page, '/contact-detail?id=999999');
  await page.waitForSelector('#contactNotice');
  check('6  REAL: a contact that does not exist: friendly message with a back button, no red alert, no history card', /was not found/.test(await page.locator('#contactNotice').innerText()) && (await page.locator('.alert-danger').count()) === 0 && (await page.locator('#contactTimeline').count()) === 0 && log.contact.length === 1);
  for (const bad of ['abc', '0', '1.5', '99999999999999999999', '1%20OR%201=1']) {
    log.contact.length = 0;
    await go(page, `/contact-detail?id=${bad}`);
    check(`6  REAL: id=${bad} is not a valid link: message, NO request`, log.contact.length === 0 && /not a valid contact link/.test(await page.locator('#contactNotice').innerText()));
  }
  log.contact.length = 0;
  await go(page, '/contact-detail');
  check('6  REAL: no id: "No contact selected", NO request', log.contact.length === 0 && /No contact selected/.test(await page.locator('#contactNotice').innerText()));
  await ctx.close();

  // ================= SIM =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
  await page.route(ONE, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: contacts"]}' }));
  await go(page, '/contact-detail?id=1');
  await page.waitForSelector('button:has-text("Try again")');
  const body500 = await page.content();
  check('7  SIM: a 500 shows a generic error with "Try again" and "Back to contacts"; raw server text never appears; no history card', !/no such table/.test(body500) && /Something went wrong/.test(await page.locator('.page').innerText()) && (await page.locator('a:has-text("Back to contacts")').count()) === 1 && (await page.locator('#contactTimeline').count()) === 0);
  await page.unroute(ONE);
  await page.click('button:has-text("Try again")');
  await page.waitForSelector('#contactHeader', { timeout: 6000 });
  check('7  REAL: "Try again" recovers once the server answers (real contact appears)', (await page.locator('#contactHeader h1').innerText()).length > 0);
  await page.route(ONE, (route) => route.abort());
  await page.reload();
  await page.waitForSelector('button:has-text("Try again")');
  check('7  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('.page').innerText()));
  await page.unroute(ONE);
  await page.route(ONE, async (route) => { await sleep(900); route.continue(); });
  await page.reload();
  await page.waitForSelector('text=Loading contact', { timeout: 3000 });
  check('7  REAL: while the response is pending the screen shows "Loading contact…"', true);
  await page.waitForSelector('#contactHeader'); await page.unroute(ONE);

  // hostile / incomplete data
  await page.route(ONE, (route) => fulfill(route, simContact({
    fullName: '<img src=x onerror="window.__xss=1">Hostile', jobTitle: null, companyName: '<b>Co</b>', seniority: 'GALACTIC', buyingRole: null, department: null, influenceLevel: null,
    email: 'not an email', phone: null, linkedinUrl: 'javascript:window.__xss=2', preferredChannel: 'PIGEON', dataOrigin: null, verificationStatus: 'WEIRD', doNotContact: true, confidence: 7, lastVerifiedAt: '2026-09-01T00:00:00Z',
  })));
  await page.reload(); await page.waitForSelector('#contactHeader');
  let s = await read(page);
  const x = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#contactHeader img, .detail-list img').length, js: [...document.querySelectorAll('.page a')].some((a) => a.href.startsWith('javascript:')), bolds: document.querySelectorAll('#contactHeader b, .detail-list b b').length }));
  check('8  SIM: a hostile name and company are text; a stored javascript: LinkedIn URL is plain text (no link); no script ran', s.name.includes('<img') && x.imgs === 0 && !x.js && x.flag === undefined && s.d.LinkedIn.link === null && s.d.LinkedIn.text === 'javascript:window.__xss=2', JSON.stringify(x));
  check('8  SIM: unrecognised enum values and a missing title/origin read "Unknown"; an unrecognised status reads "Unknown" (no sixth label); a non-email stays plain text', ['Seniority', 'Department', 'Buying role', 'Influence', 'Preferred channel', 'Data origin', 'Phone'].every((k) => s.d[k].text === 'Unknown') && s.pill === 'Unknown' && s.d.Email.mailto === null && s.d.Email.text === 'not an email' && /^Unknown ·/.test(s.sub), JSON.stringify(s.d));
  check('8  SIM: a confidence number shows as a bare number (scale unknown) and a last-verified date shows', s.d.Confidence.text === '7' && s.d['Last verified'].text === dateText('2026-09-01T00:00:00Z'));
  await page.unroute(ONE);

  await page.route(ONE, (route) => fulfill(route, simContact({ verificationStatus: 'CONFLICTING', doNotContact: false, linkedinUrl: null, email: null, companyId: null, companyName: null })));
  await page.reload(); await page.waitForSelector('#contactHeader');
  s = await read(page);
  check('9  SIM: CONFLICTING shows "Conflicting"; no email/LinkedIn read "Unknown" without links; a missing company reads "Unknown" without a link; an ordinary contact has no DNC badge/note and an active Start follow-up', s.pill === 'Conflicting' && s.d.Email.text === 'Unknown' && s.d.LinkedIn.text === 'Unknown' && s.companyHref === null && !s.dnc && !s.dncNote && s.followup.tag === 'A', JSON.stringify({ pill: s.pill, sub: s.sub }));
  await page.unroute(ONE);

  // switching id refetches
  const seen = [];
  await page.route(ONE, (route) => { const id = new URL(route.request().url()).searchParams.get('contact_id'); seen.push(id); fulfill(route, simContact({ contactId: Number(id), fullName: `Sim ${id}` })); });
  await go(page, '/contact-detail?id=31'); await page.waitForFunction(() => document.querySelector('#contactHeader h1')?.textContent === 'Sim 31');
  await go(page, '/contact-detail?id=32'); await page.waitForFunction(() => document.querySelector('#contactHeader h1')?.textContent === 'Sim 32');
  check('9  SIM: moving from one contact to another requests the new contact_id and shows it', JSON.stringify(seen.slice(-2)) === JSON.stringify(['31', '32']), seen.join(','));
  await page.unroute(ONE);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES =================
  if (kept.length) {
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await go(page, `/contact-detail?id=${kept[0].contactId}`);
    await page.waitForSelector('#contactHeader', { timeout: 8000 });
    check('10 REAL: SALES sees the same contact', (await page.locator('#contactHeader h1').innerText()) === kept[0].fullName);
    consoleAll.push(...log.console); await ctx.close();
  }

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('11 console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
