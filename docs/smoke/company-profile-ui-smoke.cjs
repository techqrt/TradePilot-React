// UI smoke test for the company profile on the company page (GET profile/get/?company_id=<n>). NOTHING IS WRITTEN.
//  REAL = against the actual backend (companies found through the API). Signs in as MANAGER and SALES.
//  SIM  = a stand-in for profile/get (and, in one case, for company/update, which never reaches the server). The real data
//         holds only the Sales Owner value, so other value types, statuses, conflicts, gaps and restricted evidence can
//         only be exercised this way. SIM proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const PROFILE = '**/api/v1/profile/get/**';

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
function track(page) {
  const log = { profile: [], writes: [], console: [], errors: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/profile/get/')) log.profile.push({ method: r.method(), params: Object.fromEntries(u.searchParams), auth: r.headers().authorization });
    if (u.pathname.startsWith('/api/v1/') && r.method() !== 'GET' && !u.pathname.includes('/auth/')) log.writes.push(`${r.method()} ${u.pathname}`);
  });
  page.on('console', (m) => log.console.push(m.text()));
  page.on('pageerror', (e) => log.errors.push(e.message));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(600); };
const ready = (page) => page.waitForSelector('#companyProfile .field-card', { timeout: 8000 });
const cards = (page) => page.$$eval('#companyProfile .field-card', (els) => els.map((el) => ({
  key: el.dataset.fieldKey,
  group: el.closest('[data-profile-group]').dataset.profileGroup,
  label: el.querySelector('.field-label').textContent,
  value: el.querySelector('.field-value').innerText.trim(),
  pills: [...el.querySelectorAll('.pill')].map((p) => p.textContent),
  badges: [...el.querySelectorAll('.badge')].map((b) => b.textContent),
  links: [...el.querySelectorAll('a')].map((a) => ({ href: a.getAttribute('href'), rel: a.rel, target: a.target })),
  items: [...el.querySelectorAll('li')].map((li) => li.textContent),
  text: el.innerText.replace(/\s+/g, ' '),
})));
const flat = (profile) => profile.modules.flatMap((m) => m.fields).sort((a, b) => a.fieldDefinitionId - b.fieldDefinitionId);
const groupOrder = (profile) => [...new Set(flat(profile).map((f) => f.uiGroup))];
const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Profile fetched', data }) });

let nextId = 1;
const field = (patch) => {
  const id = nextId++;
  return {
    fieldDefinitionId: id, fieldKey: `sim.f${id}`, label: `Sim ${id}`, uiGroup: 'Sim group', dataType: 'TEXT', cardinality: 'ONE', ownerType: 'RESEARCH', enumValues: null,
    allowUserEntry: true, dictionaryStatus: 'APPROVED', value: null, verificationStatus: null, confidence: null, lastVerifiedAt: null, hasConflict: false, conflictSetId: null,
    claimCount: 0, hasRestrictedEvidence: false, openGaps: [], ...patch,
  };
};
const simFields = [
  field({ fieldKey: 'sim.zero', label: 'Zero', dataType: 'NUMBER', value: 0, verificationStatus: 'VERIFIED', confidence: 0, claimCount: 1, lastVerifiedAt: '2026-03-05T10:00:00Z' }),
  field({ fieldKey: 'sim.false', label: 'False', dataType: 'BOOLEAN', value: false, verificationStatus: 'INFERRED' }),
  field({ fieldKey: 'sim.list', label: 'List', dataType: 'LIST', cardinality: 'MANY', value: ['Germany', 'France'], verificationStatus: 'UNVERIFIED', claimCount: 3 }),
  field({ fieldKey: 'sim.emptylist', label: 'Empty list', dataType: 'LIST', cardinality: 'MANY', value: [] }),
  field({ fieldKey: 'sim.url', label: 'Good url', dataType: 'URL', value: 'https://example.com/a', verificationStatus: 'USER_PROVIDED' }),
  field({ fieldKey: 'sim.badurl', label: 'Bad url', dataType: 'URL', value: 'javascript:window.__xss=2', verificationStatus: 'CONFLICTING', hasConflict: true, conflictSetId: 4 }),
  field({ fieldKey: 'sim.email', label: 'Email', dataType: 'EMAIL', value: 'a@example.com' }),
  field({ fieldKey: 'sim.bademail', label: 'Bad email', dataType: 'EMAIL', value: 'not an email', verificationStatus: 'WEIRD' }),
  field({ fieldKey: 'sim.country', label: 'Country', dataType: 'COUNTRY', value: 'DE' }),
  field({ fieldKey: 'sim.enum', label: 'Enum', dataType: 'ENUM', value: 'C_LEVEL', enumValues: ['C_LEVEL'] }),
  field({ fieldKey: 'sim.newenum', label: 'New enum', dataType: 'ENUM', value: 'SOMETHING_NEW' }),
  field({ fieldKey: 'people.decision_maker_verification', label: 'Decision-Maker Verification', dataType: 'ENUM', value: 'INFERRED', verificationStatus: 'USER_PROVIDED' }),
  field({ fieldKey: 'sim.date', label: 'Date', dataType: 'DATE', value: '2026-03-05' }),
  field({ fieldKey: 'sim.datetime', label: 'Datetime', dataType: 'DATETIME', value: '2026-03-05T10:30:00Z' }),
  field({ fieldKey: 'sim.long', label: 'Long', dataType: 'LONG_TEXT', value: 'first line\nsecond line <img src=x onerror="window.__xss=1">' }),
  field({ fieldKey: 'sim.object', label: 'Object list', dataType: 'LIST', cardinality: 'MANY', value: [{ name: 'Ann', role: 'Buyer' }] }),
  field({ fieldKey: 'sim.restricted', label: 'Restricted', hasRestrictedEvidence: true, claimCount: 1 }),
  field({ fieldKey: 'sim.gap', label: 'Gap', openGaps: [{ gapId: 1, reason: 'BELOW_THRESHOLD', description: 'only a weak source' }, { gapId: 2, reason: 'BRAND_NEW_REASON', description: '' }] }),
  field({ fieldKey: 'sim.draft', label: 'Draft', dictionaryStatus: 'DRAFT' }),
  field({ fieldKey: 'sim.nogroup', label: 'No group', uiGroup: null }),
];
const simProfile = (companyId, name, fields = simFields, companyGaps = []) => ({ companyId, companyName: name, companyGaps, modules: [{ module: 'SIM', fields }] });

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = []; const errorsAll = []; const writesAll = [];
  const login = await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) });
  token = (await login.json()).data.accessToken;
  const companies = (await call('companies/company/get_all/?limit=100&sort_by=createdAt&sort_order=asc')).json.data.data;
  const A = companies.find((c) => /^SMOKE-\d+-contacts$/.test(c.displayName)) || companies[0];
  const B = companies.find((c) => c.companyId !== A.companyId && c.ownerName && c.ownerName !== A.ownerName) || companies.find((c) => c.companyId !== A.companyId);
  const truthA = (await call(`profile/get/?company_id=${A.companyId}`)).json.data;
  const truthB = (await call(`profile/get/?company_id=${B.companyId}`)).json.data;

  let ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); let page = await ctx.newPage(); let log = track(page);
  await sleep(10000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= REAL =================
  await go(page, `/company?id=${A.companyId}`); await ready(page); await sleep(300);
  check('1  REAL: opening a company sends ONE GET profile/get?company_id=<id> with bearer', log.profile.length === 1 && log.profile[0].method === 'GET' && JSON.stringify(log.profile[0].params) === JSON.stringify({ company_id: String(A.companyId) }) && log.profile[0].auth?.startsWith('Bearer '), JSON.stringify(log.profile.map((r) => r.params)));
  const shown = await cards(page); const fields = flat(truthA);
  check('2  REAL: every field the API returns is shown once', shown.length === fields.length && new Set(shown.map((c) => c.key)).size === fields.length, `ui=${shown.length} api=${fields.length}`);
  const groups = await page.$$eval('#companyProfile [data-profile-group]', (els) => els.map((el) => [el.dataset.profileGroup, el.querySelectorAll('.field-card').length]));
  check('2  REAL: groups follow the dictionary order with the API\'s field counts', JSON.stringify(groups) === JSON.stringify(groupOrder(truthA).map((g) => [g, fields.filter((f) => f.uiGroup === g).length])), JSON.stringify(groups));
  const problems = [];
  fields.forEach((f) => {
    const c = shown.find((item) => item.key === f.fieldKey);
    if (!c) { problems.push(`${f.fieldKey}:missing`); return; }
    if (c.label !== f.label || c.group !== f.uiGroup) problems.push(`${f.fieldKey}:label/group`);
    if (f.value === null && (c.value !== 'Unknown' || c.pills.length !== 0)) problems.push(`${f.fieldKey}:unknown ${c.value} ${c.pills}`);
    if (f.value !== null && c.value !== String(f.value)) problems.push(`${f.fieldKey}:value ${c.value}/${f.value}`);
    if (f.verificationStatus === 'USER_PROVIDED' && c.pills.join() !== 'User-provided') problems.push(`${f.fieldKey}:status ${c.pills}`);
  });
  check('3  REAL: label, value and status of every field equal the API (unresearched = "Unknown", no status badge)', problems.length === 0, problems.slice(0, 5).join('; ') || `${fields.length} fields compared`);
  const owner = shown.find((c) => c.key === 'internal.sales_owner');
  check('3  REAL: "Sales Owner" shows the company owner with "User-provided"', owner?.value === A.ownerName && owner.pills.join() === 'User-provided', `${owner?.value} / ${A.ownerName}`);
  const known = fields.filter((f) => f.value !== null || f.verificationStatus || f.claimCount > 0 || f.openGaps.length || f.hasConflict || f.hasRestrictedEvidence).length;
  check('4  REAL: the counter reads "<known> of <total> fields have information"', (await page.locator('#companyProfileCount').innerText()) === `${known} of ${fields.length} fields have information`, await page.locator('#companyProfileCount').innerText());
  const profileText = await page.locator('#companyProfile').innerText();
  const notice = await page.locator('#companyDemoBadge').innerText();
  check('5  REAL: the sample profile is gone (no Westfield values, no "Not researched", no unwired tabs) and the notice says the profile is real', !/Westfield|James Davis|Not researched/.test(profileText) && (await page.locator('#profileFields, [data-detail-tab]').count()) === 0 && /Only the header above, the Contacts card, the engagement summary and the company profile come from the server/.test(notice) && !/144-field/.test(notice), notice);

  log.profile.length = 0;
  await page.fill('#companyProfileSearch', 'EMAIL');
  const byEmail = fields.filter((f) => f.label.toLowerCase().includes('email')).map((f) => f.fieldKey);
  check('6  REAL: search (any letter case) keeps exactly the fields whose name matches', JSON.stringify((await cards(page)).map((c) => c.key).sort()) === JSON.stringify([...byEmail].sort()) && byEmail.length > 1, `${byEmail.length} fields`);
  const group = groupOrder(truthA)[1];
  await page.fill('#companyProfileSearch', ''); await page.selectOption('#companyProfileGroup', group);
  check('6  REAL: choosing a group shows only that group', (await cards(page)).every((c) => c.group === group) && (await cards(page)).length === fields.filter((f) => f.uiGroup === group).length, group);
  await page.selectOption('#companyProfileGroup', ''); await page.check('#companyProfileKnown');
  const only = await cards(page);
  check('6  REAL: "Only fields with information" leaves just the fields that have some', only.length === known && only.every((c) => c.value !== 'Unknown' || c.text.length > 0), only.map((c) => c.key).join(','));
  await page.fill('#companyProfileSearch', 'zzzz-nothing');
  check('6  REAL: no match shows "No fields match."', (await page.locator('#companyProfileNoMatch').count()) === 1 && (await cards(page)).length === 0);
  await page.fill('#companyProfileSearch', ''); await page.uncheck('#companyProfileKnown');
  check('6  REAL: clearing the filters brings every field back, with no new request', (await cards(page)).length === fields.length && log.profile.length === 0);

  await page.fill('#companyProfileSearch', 'owner'); log.profile.length = 0;
  await go(page, `/company?id=${B.companyId}`);
  await page.waitForFunction((n) => document.querySelector('[data-field-key="internal.sales_owner"] .field-value')?.innerText === n, flat(truthB).find((f) => f.fieldKey === 'internal.sales_owner').value, { timeout: 8000 });
  check('7  REAL: moving to another company reads ITS profile once and resets the filters', log.profile.length === 1 && log.profile[0].params.company_id === String(B.companyId) && (await page.inputValue('#companyProfileSearch')) === '' && (await cards(page)).length === flat(truthB).length, `${A.ownerName} -> ${B.ownerName}`);

  await page.reload(); await ready(page);
  check('8  REAL: a reload (session restored) shows the profile again', (await cards(page)).length === flat(truthB).length);

  await page.screenshot({ path: `${E.TP_SCRATCH}/profile-desktop.png`, fullPage: false });
  await page.locator('#companyProfile').screenshot({ path: `${E.TP_SCRATCH}/profile-card.png` });
  await page.setViewportSize({ width: 375, height: 800 }); await sleep(400);
  const widths = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, card: document.querySelector('#companyProfile').getBoundingClientRect().width, over: [...document.querySelectorAll('#companyProfile *')].filter((el) => el.getBoundingClientRect().right > document.querySelector('#companyProfile').getBoundingClientRect().right + 1).length }));
  check('9  REAL: at phone width (375px) nothing in the profile sticks out of its card', widths.over === 0, JSON.stringify(widths));
  await page.setViewportSize({ width: 1400, height: 900 });

  log.profile.length = 0;
  await go(page, '/company?id=999999'); await page.waitForSelector('#companyNotice'); await sleep(500);
  check('10 REAL: a company that does not exist: profile answers 404 quietly in the hidden section, no red alert', (await page.locator('.alert-danger').count()) === 0 && (await page.locator('#companyDemoSections').isHidden()) && log.profile.length === 1 && (await page.locator('#companyProfile .field-card').count()) === 0, `requests=${log.profile.length}`);
  log.profile.length = 0;
  await go(page, '/company?id=abc');
  check('10 REAL: an invalid link sends NO profile request and shows no card', log.profile.length === 0 && (await page.locator('#companyProfile').count()) === 0);

  // ================= SIM =================
  await page.route(PROFILE, (route) => route.fulfill(ok(simProfile(A.companyId, 'Sim', simFields, [{ gapId: 9, reason: 'NEEDS_VERIFICATION', description: 'confirm the legal name' }]))));
  await go(page, `/company?id=${A.companyId}`); await ready(page);
  const sim = Object.fromEntries((await cards(page)).map((c) => [c.key, c]));
  check('11 SIM: 0 shows "0" (with confidence 0, claim count and verified date) and false shows "No", never "Unknown"', sim['sim.zero'].value === '0' && /1 claim · Confidence 0 · Last verified/.test(sim['sim.zero'].text) && sim['sim.zero'].pills.join() === 'Verified' && sim['sim.false'].value === 'No' && sim['sim.false'].pills.join() === 'Inferred', `${sim['sim.zero'].text} | ${sim['sim.false'].text}`);
  check('11 SIM: a list shows one item per entry; an empty list reads "Unknown"; objects are shown as text', JSON.stringify(sim['sim.list'].items) === '["Germany","France"]' && /3 claims/.test(sim['sim.list'].text) && sim['sim.emptylist'].value === 'Unknown' && sim['sim.object'].items[0] === 'name: Ann · role: Buyer', JSON.stringify(sim['sim.object'].items));
  check('11 SIM: only an http(s) URL is a link (safe rel); javascript: stays text', sim['sim.url'].links[0]?.href === 'https://example.com/a' && /noopener/.test(sim['sim.url'].links[0].rel) && sim['sim.badurl'].links.length === 0 && /javascript:/.test(sim['sim.badurl'].value));
  check('11 SIM: an email is a mailto link; a non-email stays text; an unrecognised status reads "Unknown"', sim['sim.email'].links[0]?.href === 'mailto:a@example.com' && sim['sim.email'].pills.join() === 'Unknown' && sim['sim.bademail'].links.length === 0 && sim['sim.bademail'].pills.join() === 'Unknown');
  check('11 SIM: country, enum, date and datetime are readable; an unknown enum is shown as sent', /Germany/.test(sim['sim.country'].value) && sim['sim.enum'].value === 'C-level' && sim['sim.newenum'].value === 'SOMETHING_NEW' && /2026/.test(sim['sim.date'].value) && !/2026-03-05/.test(sim['sim.date'].value) && !/T10:30/.test(sim['sim.datetime'].value), [sim['sim.country'].value, sim['sim.date'].value, sim['sim.datetime'].value].join(' | '));
  const dmv = sim['people.decision_maker_verification'];
  check('11 SIM: the verification-valued field shows its value as a status badge, plus the entry\'s own status', JSON.stringify(dmv.pills) === '["Inferred","User-provided"]' && /Entry status/i.test(dmv.text), dmv.text);
  check('12 SIM: conflict, restricted (withheld), gaps and draft are each marked', sim['sim.badurl'].badges.includes('Open conflict') && sim['sim.badurl'].pills.join() === 'Conflicting' && sim['sim.restricted'].value === 'Withheld (restricted source)' && sim['sim.restricted'].badges.includes('Restricted evidence') && /Research gap: Below the confidence threshold\. only a weak source/.test(sim['sim.gap'].text) && /BRAND_NEW_REASON/.test(sim['sim.gap'].text) && sim['sim.draft'].badges.includes('Draft field'), `${sim['sim.restricted'].text} | ${sim['sim.gap'].text}`);
  check('12 SIM: company-level gaps are listed above the fields; a field with no group sits under "Other"', /Needs verification\. confirm the legal name/.test(await page.locator('#companyProfileGaps').innerText()) && sim['sim.nogroup'].group === 'Other');
  const x = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#companyProfile img').length, js: [...document.querySelectorAll('#companyProfile a')].some((a) => a.href.startsWith('javascript:')) }));
  check('13 SIM: hostile text is text (line breaks kept); no element injected, no script ran', x.imgs === 0 && !x.js && x.flag === undefined && /first line\nsecond line <img/.test(sim['sim.long'].value), JSON.stringify(x));
  await page.check('#companyProfileKnown');
  const kept = (await cards(page)).map((c) => c.key);
  check('13 SIM: "Only fields with information" keeps 0, false, restricted and gap fields, and drops empty ones', ['sim.zero', 'sim.false', 'sim.restricted', 'sim.gap'].every((k) => kept.includes(k)) && !kept.includes('sim.emptylist') && !kept.includes('sim.draft') && !kept.includes('sim.nogroup'), kept.join(','));
  await page.unroute(PROFILE);

  await page.route(PROFILE, (route) => route.fulfill(ok(simProfile(A.companyId, 'Sim', [])))); await page.reload();
  await page.waitForSelector('#companyProfileEmpty');
  check('14 SIM: an empty field dictionary says so, with no filters and no "0 of 0"', (await page.locator('#companyProfileSearch, #companyProfileCount').count()) === 0);
  await page.unroute(PROFILE);

  await page.route(PROFILE, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: profile"]}' }));
  await page.reload(); await page.waitForSelector('#companyProfile button:has-text("Try again")');
  check('15 SIM: a 500 shows a generic error inside the card; the header stays; raw text never appears', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#companyProfile').innerText()) && (await page.locator('#companyHeader h1').count()) === 1);
  await page.unroute(PROFILE);
  await page.click('#companyProfile button:has-text("Try again")'); await ready(page);
  check('15 REAL: "Try again" recovers once the server answers', (await cards(page)).length === fields.length);
  await page.route(PROFILE, (route) => route.abort()); await page.reload(); await page.waitForSelector('#companyProfile button:has-text("Try again")');
  check('15 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('#companyProfile').innerText()));
  await page.unroute(PROFILE);
  await page.route(PROFILE, async (route) => { await sleep(900); route.continue(); }); await page.reload();
  await page.waitForSelector('#companyProfile >> text=Loading profile', { timeout: 3000 });
  check('15 REAL: while the response is pending the card shows "Loading profile…"', true);
  await ready(page); await page.unroute(PROFILE);

  // a slow answer for the previous company must never appear on the next one
  await page.route(PROFILE, async (route) => {
    const id = new URL(route.request().url()).searchParams.get('company_id');
    if (id === String(A.companyId)) { await sleep(1500); return route.fulfill(ok(simProfile(A.companyId, 'Old', [field({ fieldKey: 'sim.old', label: 'Old' })]))).catch(() => {}); }
    return route.fulfill(ok(simProfile(B.companyId, 'New', [field({ fieldKey: 'sim.new', label: 'New' })])));
  });
  await page.reload(); await page.waitForSelector('#companyHeader h1');
  await go(page, `/company?id=${B.companyId}`); await sleep(1800);
  check('16 SIM: a late answer for the previous company is ignored', JSON.stringify((await cards(page)).map((c) => c.key)) === '["sim.new"]', JSON.stringify((await cards(page)).map((c) => c.key)));
  await page.unroute(PROFILE);

  // saving the company re-reads the profile. The PUT is answered by the stand-in and never reaches the server.
  await page.route('**/api/v1/companies/company/update/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Company updated', data: { ...B, externalRef: 'sim-ref' } }) }));
  await go(page, `/company?id=${A.companyId}`); await go(page, `/company?id=${B.companyId}`); await ready(page); await sleep(300);
  log.profile.length = 0; writesAll.push(...log.writes); log.writes.length = 0;
  await page.click('#companyEditButton'); await page.fill('#companyExternalRef', 'sim-ref'); await page.click('#companyHeaderRoot button[type="submit"]');
  await page.waitForSelector('#companyUpdatedNote', { timeout: 5000 }); await sleep(700); await ready(page);
  check('17 SIM: after a company is saved the profile is read again (once), and stays on screen', log.profile.length === 1 && log.profile[0].params.company_id === String(B.companyId) && (await cards(page)).length === flat(truthB).length && log.writes.length === 1, `profile=${log.profile.length} writes=${log.writes.join(',')}`);
  await page.unroute('**/api/v1/companies/company/update/**');
  const after = (await call(`companies/company/get/?company_id=${B.companyId}`)).json.data;
  check('17 REAL: the company on the server is unchanged by that stand-in save', after.updatedAt === B.updatedAt && after.externalRef === B.externalRef);
  consoleAll.push(...log.console); errorsAll.push(...log.errors); await ctx.close();

  // ================= REAL: SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await go(page, `/company?id=${A.companyId}`); await ready(page);
  check('18 REAL: SALES sees the same profile', (await cards(page)).length === fields.length && (await cards(page)).find((c) => c.key === 'internal.sales_owner').value === A.ownerName);
  consoleAll.push(...log.console); errorsAll.push(...log.errors); writesAll.push(...log.writes); await ctx.close();

  check('19 apart from sign-in, the browser sent no write request (the one stand-in save is checked above)', writesAll.length === 0, writesAll.join(', '));
  check('19 no uncaught page error', errorsAll.length === 0, errorsAll.join(' | '));
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((p) => p && l.includes(p)));
  check('19 console never printed a password or token', leaks.length === 0, `${leaks.length}`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
