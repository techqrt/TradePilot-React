// UI smoke test for the field schema screen (GET dictionary/field/get_all/). READ-ONLY. Signs in as MANAGER and SALES.
//  REAL = against the actual backend, compared field by field with direct API calls.
//  SIM  = a labelled stand-in for dictionary/field/get_all only, for states the real data cannot show. It proves UI logic, NOT the server.
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const SHOTS = E.TP_SCRATCH || '/tmp';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const LIST = '**/api/v1/dictionary/field/get_all/**';
const TYPE = { TEXT: 'Text', LONG_TEXT: 'Long text', NUMBER: 'Number', DECIMAL: 'Decimal', BOOLEAN: 'Yes/No', DATE: 'Date', DATETIME: 'Date and time', EMAIL: 'Email', PHONE: 'Phone', URL: 'URL', COUNTRY: 'Country', ENUM: 'Choice', LIST: 'List' };
const OWNER = { RESEARCH: 'Research', SALES: 'Sales team', DERIVED: 'Derived', SYSTEM: 'System' };

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
const apiAll = async (query = '') => {
  const first = (await call(`dictionary/field/get_all/?limit=100&page_num=1&sort_by=sortOrder${query}`)).json.data;
  const out = [...first.data];
  for (let p = 2; p <= first.totalPage; p += 1) out.push(...(await call(`dictionary/field/get_all/?limit=100&page_num=${p}&sort_by=sortOrder${query}`)).json.data.data);
  return out;
};
function track(page) {
  const log = { list: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/v1/dictionary/')) log.list.push({ path: u.pathname, params: Object.fromEntries(u.searchParams), bearer: Boolean(r.headers().authorization?.startsWith('Bearer ')) }); });
  page.on('console', (m) => log.console.push(m.text()));
  return log;
}
const uiLogin = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.top-actions')?.innerText.length > 3);
};
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(500); };
const read = (page) => page.$$eval('#schemaRoot [data-field-key]', (rows) => rows.map((row) => ({
  key: row.getAttribute('data-field-key'), group: row.closest('[data-schema-group]').getAttribute('data-schema-group'),
  label: row.querySelector('.schema-label').textContent, keyText: row.querySelector('.schema-sub').textContent,
  meta: [...row.querySelectorAll('.schema-meta > *')].map((e) => e.textContent),
  subs: [...row.querySelectorAll('.schema-main .schema-sub')].slice(1).map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
  note: row.querySelector('.schema-note')?.textContent ?? null,
})));
const keys = async (page) => (await read(page)).map((r) => r.key);
const count = async (page) => (await page.locator('#schemaCount').innerText()).split(' · ')[0]; // the export line follows the count
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const simField = (n, over = {}) => ({ fieldDefinitionId: n, fieldKey: `sim.field_${n}`, label: `Sim field ${n}`, module: 'COMPANY_PROFILE', uiGroup: 'Sim group', dataType: 'TEXT', cardinality: 'ONE', enumValues: null, ownerType: 'RESEARCH', allowUserEntry: false, description: '', dictionaryStatus: 'APPROVED', sortOrder: n, version: 1, ...over });
const envelope = (rows, presentPage = 1, totalPage = 1, totalCount = rows.length) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: true, message: 'Fields fetched', data: { presentPage, totalPage, totalCount, data: rows } }) });

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  token = (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD }) })).json()).data.accessToken;
  const truth = await apiAll();
  const groupOrder = [...new Set(truth.map((f) => f.uiGroup || 'Other'))];
  const expected = groupOrder.flatMap((g) => truth.filter((f) => (f.uiGroup || 'Other') === g));
  console.log(`INFO  dictionary: ${truth.length} fields in ${groupOrder.length} groups`);

  let ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } }); let page = await ctx.newPage(); let log = track(page);
  await sleep(8000);
  await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);

  // ================= REAL =================
  log.list.length = 0;
  await page.click('.sidebar a[href="schema.html"]'); await page.waitForSelector('#schemaCount');
  const pages = Math.ceil(truth.length / 100);
  check(`1  REAL: the sidebar link opens the screen; it sends ${pages} dictionary requests (page_num 1..${pages}, limit 100, sorted by sortOrder) with a bearer token`, log.list.length === pages && log.list.every((r) => r.path.endsWith('/field/get_all/') && r.bearer && r.params.limit === '100' && r.params.sort_by === 'sortOrder' && r.params.sort_order === 'asc') && same(log.list.map((r) => r.params.page_num).sort(), Array.from({ length: pages }, (_, i) => String(i + 1))), JSON.stringify(log.list.map((r) => r.params)));
  const rows = await read(page);
  check(`2  REAL: all ${truth.length} fields are shown exactly once, in ${groupOrder.length} groups in dictionary order`, rows.length === truth.length && new Set(rows.map((r) => r.key)).size === truth.length && same(rows.map((r) => r.key), expected.map((f) => f.fieldKey)) && same(await page.$$eval('[data-schema-group]', (e) => e.map((s) => s.getAttribute('data-schema-group'))), groupOrder));
  const wrong = [];
  const position = {};
  expected.forEach((f, i) => {
    const r = rows[i]; const g = f.uiGroup || 'Other'; position[g] = (position[g] || 0) + 1;
    const meta = [OWNER[f.ownerType], `${TYPE[f.dataType]}${f.cardinality === 'MANY' && f.dataType !== 'LIST' ? ' · several values' : ''}`, ...(f.allowUserEntry ? ['User entry allowed'] : [])];
    if (!r || r.key !== f.fieldKey || r.group !== g || r.label !== `${position[g]}. ${f.label}` || r.keyText !== f.fieldKey || !same(r.meta, meta) || r.subs.length !== (f.enumValues?.length ? 1 : 0)) wrong.push(f.fieldKey);
  });
  check('3  REAL: for every field the number, label, key, owner, data type and "User entry allowed" equal the API; choices appear only where the API has them', wrong.length === 0, wrong.slice(0, 5).join(', ') || `${truth.length} fields checked`);
  const heads = await page.$$eval('.schema-group-header', (e) => e.map((h) => h.textContent));
  check('3  REAL: each group header carries its own field count', same(heads, groupOrder.map((g) => `${g}${truth.filter((f) => (f.uiGroup || 'Other') === g).length} fields`)));
  check('4  REAL: the counter, title and sidebar come from the server count: no "144" anywhere on the page, no Demo badge, Export is enabled (2026-12-11)', (await count(page)) === `${truth.length} fields in ${groupOrder.length} groups` && (await page.locator('.page h1').innerText()) === 'Field schema' && !/144/.test(await page.locator('.react-app-shell').innerText()) && (await page.locator('.page .alert-warning').count()) === 0 && !(await page.locator('#schemaExport').isDisabled()) && (await page.locator('.page-header button').count()) === 0);
  const verification = truth.find((f) => f.fieldKey === 'people.decision_maker_verification');
  const badges = await page.$$eval('[data-field-key="people.decision_maker_verification"] .pill', (e) => e.map((b) => b.textContent));
  check('5  REAL: the verification field lists its five choices as status badges; another choice field lists readable names', verification?.enumValues.length === 5 && badges.length === 5 && !badges.includes('Unknown') && /Choices: C-level, VP, Director, Manager, Other/.test(await page.locator('[data-field-key="people.decision_maker_seniority"]').innerText()), badges.join(', '));
  await page.screenshot({ path: `${SHOTS}/schema-desktop.png` });

  check('6  REAL: design notes are hidden by default', (await page.locator('.schema-note').count()) === 0);
  log.list.length = 0;
  await page.check('#schemaNotes');
  const noted = await read(page);
  check('6  REAL: "Show design notes" shows exactly the API descriptions', noted.every((r, i) => r.note === (expected[i].description || null)), `${noted.filter((r) => r.note).length} notes`);
  await page.uncheck('#schemaNotes');

  const bad = [];
  for (const term of ['email', 'score', 'internal.', 'WHY', '  Quotation ']) {
    const api = await apiAll(`&search_key=${encodeURIComponent(term.trim())}`);
    await page.fill('#schemaSearch', term);
    const shown = await keys(page);
    if (!same([...shown].sort(), api.map((f) => f.fieldKey).sort())) bad.push(`${term}: ui ${shown.length} api ${api.length}`);
  }
  check('7  REAL: searching by name or key shows the same fields as the server\'s search_key', bad.length === 0, bad.join('; ') || '5 terms');
  await page.fill('#schemaSearch', 'zzzz-none');
  check('7  REAL: no match: "No fields match." and "0 of N fields"', (await page.locator('#schemaNoMatch').count()) === 1 && (await count(page)) === `0 of ${truth.length} fields` && (await page.locator('[data-schema-group]').count()) === 0);
  await page.fill('#schemaSearch', '');
  const owners = [];
  for (const owner of await page.$$eval('#schemaOwnerFilter option', (o) => o.map((x) => x.value).filter(Boolean))) {
    const api = await apiAll(`&owner_type=${owner}`);
    await page.selectOption('#schemaOwnerFilter', owner);
    if (!same([...await keys(page)].sort(), api.map((f) => f.fieldKey).sort()) || (await count(page)) !== (api.length === truth.length ? '' : `${api.length} of ${truth.length} fields`)) owners.push(owner);
  }
  check('8  REAL: each "filled by" choice shows the same fields as the server\'s owner_type filter', owners.length === 0, owners.join(', '));
  await page.selectOption('#schemaOwnerFilter', '');
  const group = groupOrder[1];
  await page.selectOption('#schemaGroupFilter', group);
  check('8  REAL: picking a group shows only that group', same(await keys(page), expected.filter((f) => f.uiGroup === group).map((f) => f.fieldKey)));
  await page.selectOption('#schemaOwnerFilter', 'DERIVED'); await page.fill('#schemaSearch', 'e');
  const combined = expected.filter((f) => f.uiGroup === group && f.ownerType === 'DERIVED' && (f.label.toLowerCase().includes('e') || f.fieldKey.includes('e')));
  const header = combined.length ? await page.locator('.schema-group-header').innerText() : '';
  check('8  REAL: the three filters combine, numbering keeps the position in the group, and the header says "n of m fields"', same(await keys(page), combined.map((f) => f.fieldKey)) && (!combined.length || (header.includes(`${combined.length} of ${expected.filter((f) => f.uiGroup === group).length} fields`) && (await read(page))[0].label.startsWith(`${expected.filter((f) => f.uiGroup === group).findIndex((f) => f.fieldKey === combined[0].fieldKey) + 1}. `))), `${combined.length} fields`);
  check('8  REAL: none of the filters sent a request', log.list.length === 0, String(log.list.length));

  log.list.length = 0;
  await go(page, '/companies'); await go(page, '/schema'); await page.waitForSelector('#schemaCount');
  check('9  REAL: leaving and coming back reads the dictionary again and starts with no filters', log.list.length === pages && (await page.inputValue('#schemaSearch')) === '' && (await keys(page)).length === truth.length);
  await page.reload(); await page.waitForSelector('#schemaCount');
  check('9  REAL: a reload shows the schema again', (await keys(page)).length === truth.length);
  await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(400);
  await page.check('#schemaNotes');
  const wide = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, out: [...document.querySelectorAll('#schemaRoot *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length }));
  check('10 REAL: at 375px wide, with notes shown, nothing sticks out', wide.doc <= 375 && wide.out === 0, JSON.stringify(wide));
  await page.screenshot({ path: `${SHOTS}/schema-mobile.png` });
  await page.setViewportSize({ width: 1400, height: 1000 });

  const slow = async (route) => { await sleep(1200); await route.continue(); };
  await page.route(LIST, slow); await page.reload();
  await page.waitForSelector('text=Loading the field schema', { timeout: 4000 });
  check('11 REAL: while pending it says "Loading the field schema…"', true);
  await page.waitForSelector('#schemaCount', { timeout: 10000 }); await page.unroute(LIST, slow);

  // ================= SIM =================
  const open = async (handler) => { await page.route(LIST, handler); await go(page, '/companies'); await go(page, '/schema'); };
  const done = (handler) => page.unroute(LIST, handler);
  const e500 = (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":false,"message":"Server Error","error":["no such table: field_definition"]}' });
  await open(e500); await page.waitForSelector('button:has-text("Try again")');
  check('12 SIM: a 500 shows a generic message with "Try again"; the raw server text never appears', /Something went wrong/.test(await page.locator('#schemaRoot').innerText()) && !/no such table/.test(await page.content()));
  await done(e500); await page.click('#schemaRoot button:has-text("Try again")'); await page.waitForSelector('#schemaCount');
  check('12 REAL: "Try again" recovers once the server answers', (await keys(page)).length === truth.length);
  const second = (route) => (new URL(route.request().url()).searchParams.get('page_num') === '2' ? e500(route) : route.fulfill(envelope([simField(1)], 1, 2, 101)));
  await open(second); await page.waitForSelector('button:has-text("Try again")');
  check('12 SIM: if the SECOND page fails, the screen shows the error, never a partial schema', (await page.locator('[data-field-key]').count()) === 0);
  await done(second);
  const down = (route) => route.abort();
  await open(down); await page.waitForSelector('button:has-text("Try again")');
  check('12 SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('#schemaRoot').innerText()));
  await done(down);
  const seen = [];
  const three = (route) => { const p = Number(new URL(route.request().url()).searchParams.get('page_num')); seen.push(p); return route.fulfill(envelope([simField(p * 10, { uiGroup: p === 3 ? 'Second' : 'First' })], p, 3, 3)); };
  await open(three); await page.waitForSelector('#schemaCount');
  check('13 SIM: three pages are all read and joined', same([...seen].sort(), [1, 2, 3]) && (await keys(page)).length === 3 && (await count(page)) === '3 fields in 2 groups');
  await done(three);
  const empty = (route) => route.fulfill(envelope([]));
  await open(empty); await page.waitForSelector('#schemaEmpty');
  check('13 SIM: an empty dictionary says so, with no filters', (await page.locator('#schemaSearch').count()) === 0);
  await done(empty);
  const odd = (route) => route.fulfill(envelope([
    simField(2, { label: '<img src=x onerror="window.__xss=1">Hostile', uiGroup: '<b>Group</b>', description: '<script>window.__xss=2</script>', dataType: 'HOLOGRAM', ownerType: 'ROBOT', enumValues: ['<i>one</i>', 'LOW'] }),
    simField(1, { uiGroup: null, dataType: null, ownerType: null, cardinality: 'MANY', dictionaryStatus: 'DRAFT' }),
    simField(3, { uiGroup: null, dataType: 'TEXT', cardinality: 'MANY', enumValues: [], allowUserEntry: true, dictionaryStatus: 'DEPRECATED' }),
  ]));
  await open(odd); await page.waitForSelector('#schemaCount'); await page.check('#schemaNotes');
  const o = await read(page);
  const x = await page.evaluate(() => ({ flag: window.__xss, injected: document.querySelectorAll('#schemaRoot img, #schemaRoot script, #schemaRoot i, .schema-label b').length }));
  check('14 SIM: hostile label, group, note and choice are text; nothing runs', x.flag === undefined && x.injected === 0 && o.some((r) => r.label.includes('<img') && r.group === '<b>Group</b>' && r.note.includes('<script>') && r.subs[0].includes('<i>one</i>, Low')), JSON.stringify(x));
  const [first, hostile, third] = [o.find((r) => r.key === 'sim.field_1'), o.find((r) => r.key === 'sim.field_2'), o.find((r) => r.key === 'sim.field_3')];
  check('14 SIM: missing group reads "Other", missing owner/type read "Unknown", unlisted ones show as sent, Draft/Deprecated and "several values" show', first.group === 'Other' && first.meta[0] === 'Unknown' && first.meta[1] === 'Unknown · several values' && first.meta.includes('Draft') && hostile.meta[0] === 'ROBOT' && hostile.meta[1] === 'HOLOGRAM' && third.meta.includes('Deprecated') && third.meta.includes('User entry allowed') && third.subs.length === 0, JSON.stringify([first.meta, hostile.meta, third.meta]));
  check('14 SIM: groups follow the sort order, not the order received', same(o.map((r) => r.key), ['sim.field_1', 'sim.field_3', 'sim.field_2']), o.map((r) => r.key).join(', '));
  await done(odd);
  consoleAll.push(...log.console); await ctx.close();

  // ================= REAL: SALES =================
  await sleep(14000);
  ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
  await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await go(page, '/schema'); await page.waitForSelector('#schemaCount');
  check('15 REAL: SALES sees the same schema', same(await keys(page), expected.map((f) => f.fieldKey)));
  consoleAll.push(...log.console); await ctx.close();

  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || [E.TP_MANAGER_PASSWORD, E.TP_SALES_PASSWORD].some((p) => p && l.includes(p)));
  check('16 console never printed a password or token', leaks.length === 0, `${leaks.length} lines`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
