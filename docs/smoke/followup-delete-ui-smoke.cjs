// UI smoke test for Delete follow-up (DELETE notes-actions/action/delete/?action_id=<n>, a soft delete).
// WRITES DATA and a deleted follow-up cannot be brought back through the API. The suite CREATES its own throwaway follow-ups ("SMOKE-<ts> delete-ui N" in the SMOKE
// companies 26/27, never company 14), deletes ONLY those, sweeps any it could not delete in a finally block, and finally checks that every follow-up that existed
// BEFORE the run is unchanged. Ids go to $TP_SCRATCH/created-actions.txt. Server errors are a labelled stand-in (SIM): UI logic only, NOT the server.
const { createRequire } = require('module');
const fs = require('fs');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = 'http://127.0.0.1:8000/api/v1';
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const DELETE_URL = '**/api/v1/notes-actions/action/delete/**';
const TS = Math.floor(Date.now() / 1000);
const LOG = `${E.TP_SCRATCH || '/tmp'}/created-actions.txt`;

let token = null;
const call = async (path) => { const r = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, json: await r.json() }; };
const loginApi = async (email, password) => (await (await fetch(`${API}/auth/login/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).data;
const get = async (id) => (await call(`notes-actions/action/get/?action_id=${id}`));
const all = async () => (await call('notes-actions/action/get_all/?page_num=1&limit=100&sort_by=actionId&sort_order=asc')).json.data;
const iso = (h) => new Date(Date.now() + h * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z');
const made = [];
async function make(t, label, body) {
  const r = await (await fetch(`${API}/notes-actions/action/create/`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const id = r.data?.actionId; if (!id) throw new Error(`could not create ${label}: ${JSON.stringify(r)}`);
  made.push(id); fs.appendFileSync(LOG, `${id} ${new Date().toISOString()} ${label} (throwaway for the delete UI test)\n`); return r.data;
}
function track(page) {
  const log = { dels: [], console: [] };
  page.on('request', (r) => { const u = new URL(r.url()); if (r.method() === 'DELETE' && u.pathname.endsWith('/action/delete/')) log.dels.push({ query: Object.fromEntries(u.searchParams), body: r.postData(), auth: r.headers().authorization }); });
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
const ready = (page) => page.waitForFunction(() => !/Loading your profile/.test(document.getElementById('followupDelete')?.title || ''));
const open = async (page, id) => { await go(page, `/followup-detail?id=${id}`); await page.waitForSelector('#followupHeader, #followupNotice'); await ready(page).catch(() => {}); };
const badgeText = (page) => page.locator('#followupsBadge').innerText().catch(() => '');
const myOpen = async (t) => { const c = (await (await fetch(`${API}/notes-actions/action/count/?assigned_to=me`, { headers: { Authorization: `Bearer ${t}` } })).json()).data; return c.byStatus.OPEN + c.byStatus.IN_PROGRESS; };

(async () => {
  await sleep(Number(E.START_DELAY_MS || 0));
  const browser = await chromium.launch();
  const consoleAll = [];
  const admin = await loginApi(E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD); token = admin.accessToken;
  const sales = await loginApi(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD); const manager = await loginApi(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const before = await all();
  console.log(`INFO  follow-ups before the run: ${before.totalCount} (they must all be unchanged at the end)`);
  const sweep = async () => { for (const id of made) { const r = await fetch(`${API}/notes-actions/action/delete/?action_id=${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }); if (r.status === 200) console.log(`SWEEP deleted leftover throwaway #${id}`); } };

  try {
    const D1 = await make(admin.accessToken, 'D1 ADMIN OPEN held by ADMIN', { action_type: 'EMAIL', company_id: 26, title: `SMOKE-${TS} delete-ui 1`, status: 'OPEN', assigned_to_id: admin.user.userId, due_at: iso(48) });
    const D2 = await make(admin.accessToken, 'D2 ADMIN OPEN held by SALES', { action_type: 'CALL', company_id: 26, title: `SMOKE-${TS} delete-ui 2`, status: 'OPEN', assigned_to_id: sales.user.userId, due_at: iso(48) });
    const D3 = await make(admin.accessToken, 'D3 ADMIN DONE', { action_type: 'MEETING', company_id: 27, title: `SMOKE-${TS} delete-ui 3`, status: 'DONE', outcome: 'INTERESTED' });
    const D4 = await make(admin.accessToken, 'D4 ADMIN DRAFT (SALES may not delete it)', { action_type: 'OTHER', company_id: 27, title: `SMOKE-${TS} delete-ui 4` });
    const D5 = await make(admin.accessToken, 'D5 ADMIN DRAFT (race)', { action_type: 'OTHER', company_id: 26, title: `SMOKE-${TS} delete-ui 5` });
    const D6 = await make(admin.accessToken, 'D6 ADMIN DRAFT (stand-in errors)', { action_type: 'OTHER', company_id: 26, title: `SMOKE-${TS} delete-ui 6` });
    console.log(`INFO  throwaways: #${made.join(', #')}`);

    let ctx = await browser.newContext(); let page = await ctx.newPage(); let log = track(page);
    await sleep(10000);
    await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);

    // ================= the button and the confirmation =================
    await open(page, D1.actionId);
    check('1  REAL: ADMIN sees a red-outlined "Delete" next to "Edit"; it is enabled', !(await page.locator('#followupDelete').isDisabled()) && /btn-outline-danger/.test(await page.locator('#followupDelete').getAttribute('class')));
    log.dels.length = 0; await page.click('#followupDelete'); await page.waitForSelector('#followupDeleteConfirm');
    check('1  REAL: clicking Delete sends NOTHING; it opens a confirmation that names the follow-up and its status and says it disappears from the list and the sidebar count and cannot be brought back from here; Edit, Change status and Delete are disabled meanwhile',
      log.dels.length === 0 && (await page.locator('#followupDeleteConfirm').innerText()).includes(D1.title) && /Open/.test(await page.locator('#followupDeleteConfirm').innerText()) && /cannot be brought back/.test(await page.locator('#followupDeleteConfirm').innerText()) && (await page.locator('#followupDelete').isDisabled()) && (await page.locator('#followupEdit').isDisabled()) && (await page.locator('#followupChangeStatus').isDisabled()));
    await page.click('#followupDeleteConfirm button:has-text("Keep it")');
    check('1  REAL: "Keep it" closes the confirmation, sends nothing, and the follow-up is still readable on the server', log.dels.length === 0 && (await page.locator('#followupDeleteConfirm').count()) === 0 && (await get(D1.actionId)).status === 200);

    // ================= D1: ADMIN deletes an open follow-up held by ADMIN =================
    const adminBefore = await myOpen(admin.accessToken);
    await page.click('#followupDelete'); await page.waitForSelector('#followupDeleteConfirm');
    log.dels.length = 0; await page.click('#followupDeleteYes');
    await page.waitForURL('**/followups', { timeout: 10000 }); await page.waitForSelector('#followupDeletedNote');
    check(`2  REAL D1: "Yes, delete" sends ONE DELETE to action/delete/?action_id=${D1.actionId} with a bearer token and NO body`, log.dels.length === 1 && log.dels[0].query.action_id === String(D1.actionId) && Object.keys(log.dels[0].query).length === 1 && !log.dels[0].body && log.dels[0].auth?.startsWith('Bearer '), JSON.stringify(log.dels.map((d) => ({ query: d.query, body: d.body, bearer: Boolean(d.auth?.startsWith('Bearer ')) }))));
    check('2  REAL D1: it lands on the Follow-ups list with "Follow-up deleted." and the follow-up is no longer in the list', (await page.locator('#followupsRoot').count()) === 1 && !(await page.locator('#followupsTable').innerText().catch(() => '')).includes(D1.title) && (await get(D1.actionId)).status === 404);
    await page.waitForFunction((n) => (document.getElementById('followupsBadge')?.textContent || '0') === String(n) || (n === 0 && !document.getElementById('followupsBadge')), Math.max(adminBefore - 1, 0), { timeout: 8000 }).catch(() => {});
    check('2  REAL D1: the sidebar badge went DOWN by one (it was open and held by the signed-in user)', ((await badgeText(page)) || '0') === String(Math.max(adminBefore - 1, 0)), `before ${adminBefore}`);
    await page.reload(); await page.waitForSelector('#followupsRoot');
    check('2  REAL D1: after a reload the "deleted" note is gone', (await page.locator('#followupDeletedNote').count()) === 0);
    await open(page, D1.actionId);
    check('2  REAL D1: opening the deleted follow-up\'s link now says it was not found (no red alert)', /was not found/.test(await page.locator('#followupNotice').innerText()) && (await page.locator('.alert-danger').count()) === 0);

    // ================= D5: someone else deletes it first (race) =================
    await open(page, D5.actionId); await page.click('#followupDelete'); await page.waitForSelector('#followupDeleteConfirm');
    await fetch(`${API}/notes-actions/action/delete/?action_id=${D5.actionId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    log.dels.length = 0; await page.click('#followupDeleteYes'); await page.waitForSelector('#followupDeleteGone');
    check('3  REAL D5: when someone else deleted it first, the server answers 404: the confirmation says it is already gone (no red error, no crash), offers "Back to follow-ups" and the delete button is disabled', /already gone/.test(await page.locator('#followupDeleteGone').innerText()) && (await page.locator('#followupDeleteYes').isDisabled()) && (await page.locator('#followupDeleteGone a[href="/followups"]').count()) === 1 && log.dels.length === 1);
    consoleAll.push(...log.console); await ctx.close();

    // ================= D2 (SALES assignee), D4 (SALES cannot) =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
    await open(page, D4.actionId);
    check('4  REAL: SALES on a follow-up ADMIN made and nobody holds: "Delete" is DISABLED and says why', (await page.locator('#followupDelete').isDisabled()) && /creator, the assignee, a manager or an admin/.test(await page.locator('#followupDelete').getAttribute('title')));
    const salesBefore = await myOpen(sales.accessToken);
    await open(page, D2.actionId); await page.click('#followupDelete'); await page.waitForSelector('#followupDeleteConfirm');
    log.dels.length = 0; await page.click('#followupDeleteYes'); await page.waitForURL('**/followups', { timeout: 10000 }); await page.waitForSelector('#followupDeletedNote');
    check('4  REAL D2: SALES (the ASSIGNEE, not the creator) deletes it: ONE DELETE, the note shows, the server answers 404 for it afterwards', log.dels.length === 1 && log.dels[0].query.action_id === String(D2.actionId) && (await get(D2.actionId)).status === 404);
    await page.waitForFunction((n) => (document.getElementById('followupsBadge')?.textContent || '0') === String(n) || (n === 0 && !document.getElementById('followupsBadge')), Math.max(salesBefore - 1, 0), { timeout: 8000 }).catch(() => {});
    check('4  REAL D2: SALES\' sidebar badge went down by one', ((await badgeText(page)) || '0') === String(Math.max(salesBefore - 1, 0)), `before ${salesBefore}`);
    consoleAll.push(...log.console); await ctx.close();

    // ================= D3 (MANAGER, a DONE one) =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
    await open(page, D3.actionId);
    check('5  REAL D3: a MANAGER may delete a DONE follow-up they neither made nor hold: the confirmation names it with its status "Done"', !(await page.locator('#followupDelete').isDisabled()) && await (async () => { await page.click('#followupDelete'); await page.waitForSelector('#followupDeleteConfirm'); return /Done/.test(await page.locator('#followupDeleteConfirm').innerText()); })());
    log.dels.length = 0; await page.click('#followupDeleteYes'); await page.waitForURL('**/followups', { timeout: 10000 }); await page.waitForSelector('#followupDeletedNote');
    check('5  REAL D3: it is deleted: ONE DELETE, the note shows, the server answers 404', log.dels.length === 1 && (await get(D3.actionId)).status === 404);
    consoleAll.push(...log.console); await ctx.close();

    // ================= SIM =================
    await sleep(14000);
    ctx = await browser.newContext(); page = await ctx.newPage(); log = track(page);
    await uiLogin(page, E.TP_ADMIN_EMAIL, E.TP_ADMIN_PASSWORD);
    await open(page, D6.actionId); await page.click('#followupDelete'); await page.waitForSelector('#followupDeleteConfirm');
    const sim = (status, json) => ({ status, contentType: 'application/json', body: JSON.stringify(json) });
    await page.route(DELETE_URL, (r) => r.fulfill(sim(403, { status: false, message: 'Only the creator, the assignee, a manager or an admin can change an action', error: ['Only the creator, the assignee, a manager or an admin can change an action'] })));
    await page.click('#followupDeleteYes'); await page.waitForSelector('#followupDeleteConfirm .alert-danger');
    check('6  SIM: a 403 shows the server\'s readable message in the confirmation; it stays open and the follow-up page is still there', /Only the creator, the assignee/.test(await page.locator('#followupDeleteConfirm .alert-danger').innerText()) && (await page.locator('#followupHeader').count()) === 1);
    await page.unroute(DELETE_URL);
    await page.route(DELETE_URL, (r) => r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['no such table: actions'] })));
    await page.click('#followupDeleteYes'); await page.waitForSelector('#followupDeleteConfirm .alert-danger');
    check('6  SIM: a 500 shows a generic message; the raw server text never appears; the button works again', !/no such table/.test(await page.content()) && /Something went wrong/.test(await page.locator('#followupDeleteConfirm .alert-danger').innerText()) && !(await page.locator('#followupDeleteYes').isDisabled()));
    await page.unroute(DELETE_URL);
    await page.route(DELETE_URL, (r) => r.abort());
    await page.click('#followupDeleteYes'); await page.waitForSelector('#followupDeleteConfirm .alert-danger');
    check('6  SIM: server unreachable: friendly message', /Cannot reach the server/.test(await page.locator('#followupDeleteConfirm .alert-danger').innerText()));
    await page.unroute(DELETE_URL);
    let hits = 0;
    await page.route(DELETE_URL, async (r) => { hits += 1; await sleep(1500); r.fulfill(sim(500, { status: false, message: 'Server Error', error: ['x'] })); });
    await page.click('#followupDeleteYes'); await page.click('#followupDeleteYes', { force: true, timeout: 800 }).catch(() => {});
    const pending = { label: await page.locator('#followupDeleteYes').innerText(), disabled: await page.locator('#followupDeleteYes').isDisabled(), keep: await page.locator('#followupDeleteConfirm button:has-text("Keep it")').isDisabled() };
    await page.waitForTimeout(2200);
    check('6  SIM: a double click sends ONE request; while pending the button reads "Deleting…" and both buttons are disabled', hits === 1 && pending.label === 'Deleting…' && pending.disabled && pending.keep, `requests=${hits} ${JSON.stringify(pending)}`);
    await page.unroute(DELETE_URL);
    await page.click('#followupDeleteConfirm button:has-text("Keep it")');
    check('6  SIM: after errors "Keep it" still closes the confirmation, and the real follow-up was never deleted', (await page.locator('#followupDeleteConfirm').count()) === 0 && (await get(D6.actionId)).status === 200);
    consoleAll.push(...log.console); await ctx.close();
  } finally {
    await sweep();
  }

  // ================= the originals are untouched =================
  const after = await all();
  const sameAll = JSON.stringify(after.data) === JSON.stringify(before.data);
  check(`7  every follow-up that existed before the run (${before.totalCount}) is IDENTICAL afterwards (same count, every field), and only the throwaways were removed`, sameAll && after.totalCount === before.totalCount, `${after.totalCount} now`);
  const leaks = consoleAll.filter((l) => /eyJ[A-Za-z0-9_-]{10,}/.test(l) || (E.TP_ADMIN_PASSWORD && l.includes(E.TP_ADMIN_PASSWORD)));
  check('8  console never printed a password or token', leaks.length === 0, leaks.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(2); });
