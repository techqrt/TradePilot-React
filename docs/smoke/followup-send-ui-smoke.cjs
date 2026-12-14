// UI smoke test for "Send email" on the follow-up detail (PUT notes-actions/action/send/). Sample database ONLY (port 8001). The sample server runs in DEBUG
// without a mail server, so every email is WRITTEN TO A FILE in ../tradepilot/sent_emails/ and nothing leaves the machine. It creates its own throwaway company,
// contacts and follow-ups and deletes the company at the end. Server failures (503, a dropped answer, a changed record) are labelled stand-ins.
// Run: . envS.sh; node -r ./docs/smoke/use-installed-chrome.cjs docs/smoke/followup-send-ui-smoke.cjs
const { createRequire } = require('module');
const fs = require('fs');
const path = require('path');
const req = createRequire(process.cwd() + '/package.json');
const { chromium } = req('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5175';
const API = process.env.API_URL || 'http://127.0.0.1:8001/api/v1';
const MAIL = process.env.MAIL_DIR || path.resolve(process.cwd(), '../tradepilot/sent_emails');
if (!API.includes(':8001')) { console.log('STOP: this suite writes data and must only run against the sample database on port 8001'); process.exit(2); }
const E = process.env;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (token, method, p, body) => {
  const response = await fetch(`${API}/${p}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, json: await response.json().catch(() => ({})) };
};
const token = async (email, password) => {
  for (let i = 0; i < 10; i += 1) { const r = await api(null, 'POST', 'auth/login/', { email, password }); if (r.status === 200) return r.json.data.accessToken; await pause(7000); }
  throw new Error('could not sign in');
};
const files = () => (fs.existsSync(MAIL) ? fs.readdirSync(MAIL).map((f) => path.join(MAIL, f)) : []);
const signIn = async (page, email, password) => {
  await page.goto(`${BASE}/login`); await page.waitForSelector('#loginForm');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('#loginForm button');
  await page.waitForURL('**/dashboard', { timeout: 20000 });
};
const text = async (page, sel) => (await page.textContent(sel).catch(() => '')) || '';
const open = async (page, id) => { await page.goto(`${BASE}/followup-detail?id=${id}`); await page.waitForSelector('#followupHeader', { timeout: 15000 }); await pause(400); };

(async () => {
  const mgr = await token(E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD);
  const mgrMe = (await api(mgr, 'GET', 'auth/me/')).json.data;
  const salesTok = await token(E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  const salesMe = (await api(salesTok, 'GET', 'auth/me/')).json.data;
  const st = Date.now();
  const company = (await api(mgr, 'POST', 'companies/company/create/', { display_name: `SENDUI-${st}` })).json.data.companyId;
  const contact = async (body) => (await api(mgr, 'POST', 'companies/contact/create/', { company_id: company, ...body })).json.data.contactId;
  const cOk = await contact({ full_name: 'Mail Target', email: `mt${st}@example.com` });
  const cNoEmail = await contact({ full_name: 'No Email Person' });
  const cLate = await contact({ full_name: 'Flagged Later', email: `fl${st}@example.com` });
  const due = new Date(Date.now() + 86400000).toISOString();
  const mk = async (extra) => {
    const body = { company_id: company, action_type: 'EMAIL', channel: 'EMAIL', status: 'OPEN', priority: 'MEDIUM', title: 'Send test', subject: 'Hello there', message: 'Line one\nLine two', contact_id: cOk, assigned_to_id: mgrMe.userId, due_at: due, ...extra };
    Object.keys(body).forEach((k) => body[k] === undefined && delete body[k]);
    const r = await api(mgr, 'POST', 'notes-actions/action/create/', body);
    if (r.status !== 201) throw new Error('create ' + r.status + JSON.stringify(r.json.error));
    return r.json.data.actionId;
  };
  const real = await mk({}); const forStand = await mk({}); const forSales = await mk({ assigned_to_id: salesMe.userId });
  const draft = await mk({ status: 'DRAFT', assigned_to_id: undefined, due_at: undefined }); const call = await mk({ channel: 'CALL', action_type: 'CALL' });
  const done = await mk({ status: 'DONE', outcome: 'OTHER', assigned_to_id: undefined, due_at: undefined });
  const nosub = await mk({ subject: undefined }); const nocontact = await mk({ contact_id: undefined });
  const noEmail = await mk({ contact_id: cNoEmail }); const late = await mk({ contact_id: cLate });
  await api(mgr, 'PUT', 'companies/contact/update/', { contact_id: cLate, do_not_contact: true });
  const forSalesReadonly = await mk({}); // manager's own, not assigned to sales

  const browser = await chromium.launch();
  const newPage = async () => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage(); const sends = []; page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('action/send')) sends.push(r.postData()); }); return { ctx, page, sends }; };
  const A = await newPage(); await signIn(A.page, E.TP_MANAGER_EMAIL, E.TP_MANAGER_PASSWORD); const page = A.page;

  // buttons
  await open(page, real);
  check('1 an open email follow-up has "Send email"', await page.isVisible('#followupSend') && !(await page.isDisabled('#followupSend')));
  for (const [id, label] of [[draft, 'a draft'], [call, 'a call follow-up'], [done, 'a done follow-up']]) { await open(page, id); check(`2 ${label} has no "Send email"`, !(await page.isVisible('#followupSend'))); }
  await open(page, nosub); check('3 no subject: the button is disabled and says why', await page.isDisabled('#followupSend') && /subject and a message/.test(await page.getAttribute('#followupSend', 'title')));
  await open(page, nocontact); check('4 no contact: the button is disabled and says why', await page.isDisabled('#followupSend') && /contact/.test(await page.getAttribute('#followupSend', 'title')));

  // confirmation
  await open(page, real);
  await page.click('#followupSend'); await page.waitForSelector('#followupSendConfirm'); await page.waitForSelector('#followupSendTo');
  check('5 clicking Send email only opens the confirmation (no request)', A.sends.length === 0);
  check('6 it names the recipient and email', (await text(page, '#followupSendTo')).includes('Mail Target') && (await text(page, '#followupSendTo')).includes(`mt${st}@example.com`));
  check('7 it shows the subject and the message with its line break', (await text(page, '#followupSendSubject')) === 'Hello there' && (await page.$eval('#followupSendMessage', (e) => e.innerText)).includes('Line one\nLine two'));
  check('8 it says it cannot be unsent', /cannot be unsent/.test(await text(page, '#followupSendConfirm')));
  check('9 the other buttons are held while it is open', await page.isDisabled('#followupChangeStatus') && await page.isDisabled('#followupEdit') && await page.isDisabled('#followupDelete'));
  await page.click('#followupSendConfirm .btn-light'); await pause(300);
  check('10 "Keep it" closes it, nothing sent', !(await page.isVisible('#followupSendConfirm')) && A.sends.length === 0);

  // blocked by the contact
  for (const [id, label, re] of [[noEmail, 'no email address', /no email address/], [late, 'Do not contact', /Do not contact/]]) {
    await open(page, id); await page.click('#followupSend'); await page.waitForSelector('#followupSendBlocked');
    check(`11 a contact with ${label}: blocked, Yes disabled`, re.test(await text(page, '#followupSendBlocked')) && await page.isDisabled('#followupSendYes'));
  }

  // stand-ins
  await open(page, forStand); await page.click('#followupSend'); await page.waitForSelector('#followupSendTo');
  await page.route('**/notes-actions/action/send/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Service unavailable', error: ['Email is not set up'] }) }));
  await page.click('#followupSendYes'); await pause(1200);
  check('12 STAND-IN 503: says nothing was changed and offers another try', /Nothing was changed/.test(await text(page, '#followupSendConfirm')) && !(await page.isDisabled('#followupSendYes')));
  await page.unroute('**/notes-actions/action/send/**');
  await page.route('**/notes-actions/action/send/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'Server Error', error: ['boom'] }) }));
  await page.click('#followupSendYes'); await page.waitForSelector('#followupSendUnknown');
  check('13 STAND-IN 500: "may have been sent", Yes disabled, Check offered', await page.isDisabled('#followupSendYes') && await page.isVisible('#followupSendCheck'));
  await page.unroute('**/notes-actions/action/send/**');
  await open(page, forStand); await page.click('#followupSend'); await page.waitForSelector('#followupSendTo');
  await page.route('**/notes-actions/action/send/**', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: false, message: 'This record was changed since you loaded it. Reload it and try again', error: ['This record was changed since you loaded it. Reload it and try again'] }) }));
  await page.click('#followupSendYes'); await page.waitForSelector('#staleNotice');
  check('14 STAND-IN changed-since: the reload notice shows and Yes is disabled', await page.isDisabled('#followupSendYes'));
  await page.unroute('**/notes-actions/action/send/**');
  await page.click('#staleReload'); await page.waitForSelector('#followupHeader'); await pause(500);
  check('15 reloading shows the follow-up again, still open and unsent', /Open/.test(await text(page, '#followupStatus')) && !(await page.isVisible('#followupSentNote')));

  // the real send, double click
  await open(page, real); const before = new Set(files()); A.sends.length = 0;
  await page.click('#followupSend'); await page.waitForSelector('#followupSendTo');
  await page.dblclick('#followupSendYes'); await page.waitForSelector('#followupSentNote', { timeout: 15000 });
  check('16 a double click sent ONE request', A.sends.length === 1, String(A.sends.length));
  check('17 the request carries the id and expected_updated_at only', (() => { const b = JSON.parse(A.sends[0]); return b.action_id === real && typeof b.expected_updated_at === 'string' && Object.keys(b).length === 2; })());
  check('18 the page says the email was sent and the follow-up is Done', /Email sent to Mail Target/.test(await text(page, '#followupSentNote')) && /Done/.test(await text(page, '#followupStatus')));
  check('19 outcome "No response" and "Sent by email" show', /No response/.test(await text(page, '#followupOutcome')) && /Sent by email/.test(await text(page, '#followupSchedule')));
  check('20 "Send email" is gone', !(await page.isVisible('#followupSend')));
  await pause(800);
  const fresh = files().filter((f) => !before.has(f));
  const mail = fresh.length ? fs.readFileSync(fresh[0], 'utf8') : '';
  check('21 exactly one mail was written, to the contact, as written', fresh.length === 1 && mail.includes(`To: mt${st}@example.com`) && mail.includes('Subject: Hello there') && mail.includes('Line one') && mail.includes('Line two'));
  check('22 Reply-To is the sender', /Reply-To: manager@/.test(mail));
  await page.reload(); await page.waitForSelector('#followupHeader'); await pause(500);
  check('23 after a reload "Sent by email" is still shown', /Sent by email/.test(await text(page, '#followupSchedule')));
  // reopen keeps sentAt
  await api(mgr, 'PUT', 'notes-actions/action/update_status/', { action_id: real, status: 'OPEN', outcome_note: 'reopened for test', assigned_to_id: mgrMe.userId, due_at: due });
  await page.reload(); await page.waitForSelector('#followupHeader'); await pause(500);
  check('24 a reopened follow-up keeps "Sent by email" and can be sent again (button back)', /Sent by email/.test(await text(page, '#followupSchedule')) && await page.isVisible('#followupSend'));

  // the assignee (sales) can send; a person who is neither cannot
  const S = await newPage(); await pause(7000); await signIn(S.page, E.TP_SALES_EMAIL, E.TP_SALES_PASSWORD);
  await open(S.page, forSalesReadonly);
  check('25 a person who is neither creator nor assignee: the button is disabled', await S.page.isDisabled('#followupSend') && /Only the creator/.test(await S.page.getAttribute('#followupSend', 'title')));
  await open(S.page, forSales); check('26 the assignee can use the button', !(await S.page.isDisabled('#followupSend')));
  await S.page.click('#followupSend'); await S.page.waitForSelector('#followupSendTo'); await S.page.click('#followupSendYes'); await S.page.waitForSelector('#followupSentNote', { timeout: 15000 });
  check('27 the assignee sent it: Done, finished by Sales', /Done/.test(await text(S.page, '#followupStatus')) && new RegExp(`Finished by`).test(await text(S.page, '#followupSchedule')));

  await api(mgr, 'DELETE', `companies/company/delete/?company_id=${company}`);
  await browser.close();
  console.log(`${results.filter(Boolean).length}/${results.length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
