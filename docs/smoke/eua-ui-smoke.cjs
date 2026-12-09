// UI smoke test for "expected_updated_at" (do not overwrite someone else's change) on the five edit forms: company, contact, note, follow-up edit
// and follow-up status change. It WRITES to the SAMPLE database only (port 8001): one throwaway company with a contact, a note and two follow-ups.
// It refuses any other API address. REAL = the actual backend. A second writer (an API call) changes the record between the page loading it and the
// person saving. Needs the manager login (TP_MANAGER_EMAIL / TP_MANAGER_PASSWORD).
const { createRequire } = require('module');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const E = process.env;
if (!/:8001\//.test(API + '/')) { console.error('refusing to run: API_URL must be the sample backend on port 8001'); process.exit(2); }
const results = [];
const check = (name, ok, detail = '') => { results.push(Boolean(ok)); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const send = async (method, url, token, body, params) => (await (await fetch(`${API}/${url}${params ? '?' + new URLSearchParams(params) : ''}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json());
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const token = (await send('POST', 'auth/login/', null, { email: E.TP_MANAGER_EMAIL, password: E.TP_MANAGER_PASSWORD })).data.accessToken;
  const tag = String(Date.now()).slice(-7);
  const CO = (await send('POST', 'companies/company/create/', token, { display_name: `EUA-UI ${tag}` })).data.companyId;
  const CT = (await send('POST', 'companies/contact/create/', token, { company_id: CO, full_name: 'EUA Person', job_title: 'Buyer' })).data.contactId;
  const NT = (await send('POST', 'notes-actions/note/create/', token, { company_id: CO, contact_id: CT, content: 'first note' })).data.noteId;
  const mkAction = async (title) => (await send('POST', 'notes-actions/action/create/', token, { company_id: CO, action_type: 'FOLLOW_UP', title })).data.actionId;
  const [A1, A2, A3] = [await mkAction('one'), await mkAction('two'), await mkAction('three')];
  const get = async (url, params) => (await send('GET', url, token, null, params)).data;
  const timelineNote = async () => (await get('notes-actions/timeline/get_all/', { contact_id: CT, limit: 100 })).data.find((i) => i.kind === 'NOTE');

  const browser = await chromium.launch();
  await pause(7000);
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1400 } });
  const sent = [];
  await ctx.route('**/api/v1/**', (route) => { const r = route.request(); const p = new URL(r.url()).pathname; const ok = r.method() === 'PUT' && /\/(companies\/company\/update|companies\/contact\/update|notes-actions\/note\/update|notes-actions\/action\/update|notes-actions\/action\/update_status)\/$/.test(p); if (r.method() !== 'GET' && !/\/auth\//.test(p) && !ok) return route.abort(); if (ok) sent.push({ p, body: JSON.parse(r.postData() || '{}') }); return route.continue(); });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', E.TP_MANAGER_EMAIL); await page.fill('#password', E.TP_MANAGER_PASSWORD); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  const visit = async (url, ready) => { await page.goto(`${BASE}/settings`); await page.waitForTimeout(2000); await page.goto(`${BASE}${url}`); await page.waitForSelector(ready); await page.waitForTimeout(500); };

  const kinds = [
    { name: 'company', url: `/company?id=${CO}`, ready: '#companyEditButton:not([disabled])', open: '#companyEditButton', form: '#companyEditForm', field: '#companyName', type: 'Renamed by person', rival: () => send('PUT', 'companies/company/update/', token, { company_id: CO, external_ref: `rival-${tag}` }), read: async () => (await get('companies/company/get/', { company_id: CO })), key: 'displayName', idKey: 'company_id', id: CO, path: /companies\/company\/update/ },
    { name: 'contact', url: `/contact-detail?id=${CT}`, ready: '#contactEditButton:not([disabled])', open: '#contactEditButton', form: '#contactEditForm', field: '#contactJobTitle', type: 'Head of buying', rival: () => send('PUT', 'companies/contact/update/', token, { contact_id: CT, department: 'PROCUREMENT' }), read: async () => (await get('companies/contact/get/', { contact_id: CT })), key: 'jobTitle', idKey: 'contact_id', id: CT, path: /companies\/contact\/update/ },
    { name: 'follow-up edit', url: `/followup-detail?id=${A1}`, ready: '#followupEdit:not([disabled])', open: '#followupEdit', form: '#followupEditForm', field: '#followupEditTitle', type: 'Retitled by person', rival: () => send('PUT', 'notes-actions/action/update/', token, { action_id: A1, subject: `rival-${tag}` }), read: async () => (await get('notes-actions/action/get/', { action_id: A1 })), key: 'title', idKey: 'action_id', id: A1, path: /notes-actions\/action\/update\/$/ },
  ];
  let n = 0;
  for (const k of kinds) {
    n += 1;
    // normal save: the body carries the record's updatedAt string unchanged
    await visit(k.url, k.ready);
    const before = await k.read(); sent.length = 0;
    await page.click(k.open); await page.waitForSelector(k.form);
    await page.fill(k.field, `${k.type} 1`); await page.click(`${k.form} button[type=submit]`);
    await page.waitForTimeout(1200);
    const first = sent.find((s) => k.path.test(s.p));
    check(`${n}a REAL ${k.name}: a normal save sends the record's updatedAt UNCHANGED and is saved`, first && first.body.expected_updated_at === before.updatedAt && (await k.read())[k.key] === `${k.type} 1`, first && `${first.body.expected_updated_at} vs ${before.updatedAt}`);
    // stale: someone else changes it after the page loaded it
    await visit(k.url, k.ready);
    await page.click(k.open); await page.waitForSelector(k.form);
    const rivalAnswer = await k.rival();
    check(`${n}b REAL ${k.name}: the second writer's change was accepted by the server`, rivalAnswer.status === true, rivalAnswer.message);
    await page.fill(k.field, `${k.type} 2`); sent.length = 0;
    await page.dblclick(`${k.form} button[type=submit]`); await page.waitForSelector('#staleNotice'); await page.waitForTimeout(500);
    const putsMade = sent.filter((s) => k.path.test(s.p));
    check(`${n}c REAL ${k.name}: the 409 shows the notice, ONE request, nothing saved, Save is disabled, the typed text is kept`, putsMade.length === 1 && (await k.read())[k.key] === `${k.type} 1` && await page.locator(`${k.form} button[type=submit]`).isDisabled() && (await page.inputValue(k.field)) === `${k.type} 2` && /was not saved/.test(await page.locator('#staleNotice').innerText()));
    // reload the latest version, redo the change
    await page.click('#staleReload'); await page.waitForTimeout(1200);
    check(`${n}d REAL ${k.name}: "Reload the latest version" closes the form and shows the rival's change`, (await page.locator('#staleNotice').count()) === 0 && (await page.locator(k.form).count()) === 0);
    const latest = await k.read(); sent.length = 0;
    await page.click(k.open); await page.waitForSelector(k.form);
    await page.fill(k.field, `${k.type} 3`); await page.click(`${k.form} button[type=submit]`); await page.waitForTimeout(1200);
    const redo = sent.find((s) => k.path.test(s.p));
    check(`${n}e REAL ${k.name}: after the reload the change saves, carrying the NEW updatedAt`, redo && redo.body.expected_updated_at === latest.updatedAt && redo.body.expected_updated_at !== before.updatedAt && (await k.read())[k.key] === `${k.type} 3`);
  }

  // note
  n += 1;
  await visit(`/contact-detail?id=${CT}`, `[data-edit-note="${NT}"]:not([disabled])`);
  let item = await timelineNote(); sent.length = 0;
  await page.click(`[data-edit-note="${NT}"]`); await page.waitForSelector('#noteForm'); await page.fill('#noteContent', 'note edit 1'); await page.click('#noteSave'); await page.waitForTimeout(1200);
  const nfirst = sent.find((s) => /note\/update/.test(s.p));
  check(`${n}a REAL note: a normal save sends the note's updatedAt UNCHANGED and is saved`, nfirst && nfirst.body.expected_updated_at === item.updatedAt && (await timelineNote()).content === 'note edit 1', nfirst && nfirst.body.expected_updated_at);
  await visit(`/contact-detail?id=${CT}`, `[data-edit-note="${NT}"]:not([disabled])`);
  await page.click(`[data-edit-note="${NT}"]`); await page.waitForSelector('#noteForm');
  const rn = await send('PUT', 'notes-actions/note/update/', token, { note_id: NT, content: 'rival note text' });
  check(`${n}b REAL note: the second writer's change was accepted`, rn.status === true, rn.message);
  await page.fill('#noteContent', 'note edit 2'); sent.length = 0;
  await page.dblclick('#noteSave'); await page.waitForSelector('#staleNotice'); await page.waitForTimeout(500);
  check(`${n}c REAL note: the 409 shows the notice, ONE request, nothing saved, Save disabled`, sent.filter((s) => /note\/update/.test(s.p)).length === 1 && (await timelineNote()).content === 'rival note text' && await page.locator('#noteSave').isDisabled());
  await page.click('#staleReload'); await page.waitForTimeout(1200);
  check(`${n}d REAL note: reload closes the editor and the timeline shows the rival's text`, (await page.locator('#noteForm').count()) === 0 && /rival note text/.test(await page.locator('body').innerText()));
  item = await timelineNote(); sent.length = 0;
  await page.click(`[data-edit-note="${NT}"]`); await page.waitForSelector('#noteForm'); await page.fill('#noteContent', 'note edit 3'); await page.click('#noteSave'); await page.waitForTimeout(1200);
  const nredo = sent.find((s) => /note\/update/.test(s.p));
  check(`${n}e REAL note: after the reload it saves with the new updatedAt`, nredo && nredo.body.expected_updated_at === item.updatedAt && (await timelineNote()).content === 'note edit 3');

  // status change
  n += 1;
  await visit(`/followup-detail?id=${A2}`, '#followupChangeStatus:not([disabled])');
  const s0 = await get('notes-actions/action/get/', { action_id: A2 }); sent.length = 0;
  await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm');
  await page.check('#move-CANCELLED'); await page.click('#followupStatusForm button[type=submit]'); await page.waitForTimeout(1200);
  const sfirst = sent.find((s) => /update_status/.test(s.p));
  check(`${n}a REAL status: a normal move sends the follow-up's updatedAt UNCHANGED and is made`, sfirst && sfirst.body.expected_updated_at === s0.updatedAt && (await get('notes-actions/action/get/', { action_id: A2 })).status === 'CANCELLED');
  await visit(`/followup-detail?id=${A3}`, '#followupChangeStatus:not([disabled])');
  await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm');
  const rs = await send('PUT', 'notes-actions/action/update/', token, { action_id: A3, subject: `rival-${tag}` });
  check(`${n}b REAL status: the second writer's change was accepted`, rs.status === true, rs.message);
  await page.check('#move-CANCELLED'); sent.length = 0;
  await page.dblclick('#followupStatusForm button[type=submit]'); await page.waitForSelector('#staleNotice'); await page.waitForTimeout(500);
  check(`${n}c REAL status: the 409 shows the notice, ONE request, the follow-up did not move, Save disabled`, sent.filter((s) => /update_status/.test(s.p)).length === 1 && (await get('notes-actions/action/get/', { action_id: A3 })).status === 'DRAFT' && await page.locator('#followupStatusForm button[type=submit]').isDisabled());
  await page.click('#staleReload'); await page.waitForTimeout(1200);
  check(`${n}d REAL status: reload closes the form; the move can then be made`, (await page.locator('#staleNotice').count()) === 0 && (await page.locator('#followupStatusForm').count()) === 0);
  await page.click('#followupChangeStatus'); await page.waitForSelector('#followupStatusForm'); await page.check('#move-CANCELLED'); await page.click('#followupStatusForm button[type=submit]'); await page.waitForTimeout(1200);
  check(`${n}e REAL status: after the reload the move is made`, (await get('notes-actions/action/get/', { action_id: A3 })).status === 'CANCELLED');

  // a different 409 (duplicate email) is NOT treated as stale
  n += 1;
  const other = (await send('POST', 'companies/contact/create/', token, { company_id: CO, full_name: 'Other', email: `eua-${tag}@example.com` })).data.contactId;
  await visit(`/contact-detail?id=${CT}`, '#contactEditButton:not([disabled])');
  await page.click('#contactEditButton'); await page.waitForSelector('#contactEditForm'); await page.fill('#contactEmail', `eua-${tag}@example.com`); await page.click('#contactEditForm button[type=submit]'); await page.waitForTimeout(1200);
  check(`${n}  REAL contact: a duplicate-email 409 is shown beside the email box and is NOT the stale notice`, (await page.locator('#staleNotice').count()) === 0 && /already exists/i.test(await page.locator('#contactEditForm').innerText()), String(other));

  // cleanup
  await send('DELETE', 'companies/company/delete/', token, null, { company_id: CO });
  await browser.close();
  const passed = results.filter(Boolean).length; console.log(`\n${passed}/${results.length} checks passed`); process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error('SUITE ERROR', e); process.exit(1); });
