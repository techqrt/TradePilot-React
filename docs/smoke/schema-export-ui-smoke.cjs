// UI smoke test for "Export schema" on the field schema screen: a CSV made in the browser from dictionary/field/get_all (no server call
// of its own). Read-only: it only downloads files. Default: the sample server (port 8001 behind the dev server on 5175).
// Run: . env9.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/schema-export-ui-smoke.cjs
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// A small CSV reader for quoted cells (every cell is quoted by the app).
const parse = (text) => text.replace(/^﻿/, '').split('\r\n').map((line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replaceAll('""', '"')));

(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1200 }, acceptDownloads: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const lists = [];
    page.on('request', (r) => { if (r.url().includes('/api/v1/') && !/auth|count|get_all\/\?.*assigned|dashboard|suggestion|company|contact/.test(r.url())) lists.push(r.url()); });
    await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
    await page.fill('#email', E.TP_SALES_EMAIL); await page.fill('#password', E.TP_SALES_PASSWORD); await page.click('#loginForm button');
    await page.waitForURL('**/dashboard', { timeout: 20000 });
    await page.goto(`${BASE}/schema`);
    await page.waitForSelector('#schemaCount');
    const save = async () => {
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#schemaExport')]);
      const raw = fs.readFileSync(await download.path(), 'utf8');
      return { name: download.suggestedFilename(), raw, rows: parse(raw) };
    };
    const screenKeys = async () => page.$$eval('[data-field-key]', (els) => els.map((e) => e.dataset.fieldKey));
    const before = lists.length;
    const all = await save();
    const keys = await screenKeys();
    check('1 the page header has no dead button; Export is in the panel and enabled', await page.locator('.page-header button').count() === 0 && !(await page.locator('#schemaExport').isDisabled()));
    check('2 "tanshu-field-schema.csv" starts with a byte-order mark and the column names', all.name === 'tanshu-field-schema.csv' && all.raw.startsWith('﻿')
      && all.rows[0].join('|') === 'Group|No.|Field|Key|Filled by|Data type|Several values|User entry allowed|Status|Choices', all.rows[0].join('|'));
    check('3 one row per field, in screen order', all.rows.length - 1 === keys.length && all.rows.slice(1).map((r) => r[3]).join() === keys.join(), `${all.rows.length - 1} rows, ${keys.length} on screen`);
    check('4 exporting asked the server nothing', lists.length === before, lists.slice(before).join(' '));
    const first = await page.locator('[data-field-key]').first();
    const firstText = await first.innerText();
    const row = all.rows[1];
    check('5 a row holds what the screen shows (group, number, label, owner, type)', firstText.includes(`${row[1]}. ${row[2]}`) && firstText.includes(row[4]) && firstText.includes(row[5]), row.join(' | '));

    const group = await page.$eval('#schemaGroupFilter option:nth-child(2)', (o) => o.value);
    await page.selectOption('#schemaGroupFilter', group);
    const part = await save();
    const shown = await screenKeys();
    check('6 filtered: "tanshu-field-schema-filtered.csv" with only the fields shown', part.name === 'tanshu-field-schema-filtered.csv' && part.rows.length - 1 === shown.length && part.rows.slice(1).every((r) => r[0] === group), `${part.rows.length - 1} vs ${shown.length}`);
    await page.check('#schemaNotes');
    const withNotes = await save();
    check('7 with "Show design notes" ticked the file gets a Design notes column; untick and it is gone', withNotes.rows[0].at(-1) === 'Design notes' && part.rows[0].at(-1) === 'Choices');
    await page.selectOption('#schemaGroupFilter', '');
    await page.fill('#schemaSearch', 'zzzz-nothing-matches');
    check('8 nothing shown: Export is disabled', await page.locator('#schemaExport').isDisabled());

    // stand-in: a field whose texts start like spreadsheet formulas
    const field = { fieldDefinitionId: 1, fieldKey: '=cmd|key', label: '=HYPERLINK("http://x","click")', uiGroup: '+Group', module: 'm', ownerType: 'SALES', dataType: 'ENUM', cardinality: 'ONE',
      allowUserEntry: true, dictionaryStatus: 'APPROVED', enumValues: ['@SUM(A1)', 'B'], description: '-2+3', sortOrder: 1 };
    await page.route('**/api/v1/dictionary/field/get_all/**', (route) => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ status: true, message: 'ok', data: { data: [field], totalCount: 1, totalPage: 1, presentPage: 1 } }) }));
    await page.goto(`${BASE}/settings`); await page.waitForSelector('#myNameForm');
    await page.goto(`${BASE}/schema`); await page.waitForSelector('[data-field-key]');
    await page.check('#schemaNotes');
    const evil = await save();
    const r = evil.rows[1];
    check('9 SIM (stand-in field): cells starting with = + - @ get a leading quote mark, quotes doubled correctly', r[0] === "'+Group" && r[2] === `'=HYPERLINK("http://x","click")` && r[3] === "'=cmd|key" && r[9] === "'@SUM(A1); B" && r[10] === "'-2+3", r.join(' | '));
    await page.unroute('**/api/v1/dictionary/field/get_all/**');
  } finally {
    await Promise.race([browser.close(), pause(15000)]);
  }
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
