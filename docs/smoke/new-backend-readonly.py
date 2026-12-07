#!/usr/bin/env python3
"""Read-only check of the backend features added in December 2026, against docs/frontend-changes-*.md.

Safe by design: GET requests, plus write requests that can only be refused (an id that never existed, an empty body, no file).
Every write probe prints what the server answered; none of them can create or change a record if the server behaves as its notes say.
Needs TP_ADMIN_*, TP_MANAGER_*, TP_SALES_* in the environment. Run: python3 -I docs/smoke/new-backend-readonly.py
"""
import json, os, sys, time, urllib.request, urllib.error, urllib.parse

API = os.environ.get('API', 'http://127.0.0.1:8000/api/v1/')
NOPE = 999999999  # an id that never existed
results = []


def call(method, path, tok=None, params=None, body=None, raw=None, ctype=None):
    url = API + path + ('?' + urllib.parse.urlencode(params) if params else '')
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    headers = {'Authorization': 'Bearer ' + tok} if tok else {}
    if data is not None:
        headers['Content-Type'] = ctype or 'application/json'
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=40) as f:
            code, text = f.status, f.read().decode()
    except urllib.error.HTTPError as e:
        code, text = e.code, e.read().decode()
    except Exception as e:  # noqa: BLE001
        return 0, {'message': str(e)}
    try:
        return code, json.loads(text)
    except ValueError:
        return code, {'message': 'not JSON: ' + text[:120]}


def data(r):
    return r[1].get('data') if isinstance(r[1], dict) else None


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('  ok   ' if ok else '  DIFF ') + name + ('' if ok else '  <- ' + str(detail)[:300]))


def section(title):
    print('\n## ' + title)


def login(prefix):
    email, pw = os.environ.get(f'TP_{prefix}_EMAIL'), os.environ.get(f'TP_{prefix}_PASSWORD')
    code, body = call('POST', 'auth/login/', body={'email': email, 'password': pw})
    tok = (body.get('data') or {}).get('accessToken') if code == 200 else None
    print(f'{prefix} sign-in: HTTP {code}')
    return tok, (body.get('data') or {}).get('user', {}) if code == 200 else {}


A, au = login('ADMIN'); M, mu = login('MANAGER'); S, su = login('SALES')
if not (A and M and S):
    sys.exit('!!! could not sign in with all three roles')

section('0. Which data is this server holding?')
r = call('GET', 'companies/company/get_all/', M, {'limit': 100})
names = [c['displayName'] for c in data(r)['data']]
total = data(r)['totalCount']
print(f'  companies: {total}; first names: {names[:6]}')
sample_like = any('Westfield' in n for n in names)
print('  sample data present (Westfield Home found):', sample_like)
company_ids = [c['companyId'] for c in data(r)['data']]
cid = next((c['companyId'] for c in data(r)['data'] if c['displayName'] == 'TanshuVaidik'), company_ids[0])

section('1. Section 1 fixes (docs/frontend-changes-section-1.md): refusals only')
for path in ['evidence/claim/get_all/', 'evidence/conflict/get_all/', 'research/gap/get_all/', 'notes-actions/suggestion/get_all/', 'scoring/score/get_all/', 'research/run/get_all/']:
    c, b = call('GET', path, M, {'company_id': ''})
    check(f'empty company_id on {path} -> 400', c == 400, (c, b.get('message')))
for path, p in [('companies/contact/get_all/', {'filter_key': 'doNotContact', 'filter_value': 'abc'}),
                ('notes-actions/action/get_all/', {'filter_key': 'companyId', 'filter_value': 'abc'}),
                ('evidence/claim/get_all/', {'company_id': cid, 'filter_key': 'conflictSetId', 'filter_value': 'abc'}),
                ('scoring/score/get_all/', {'filter_key': 'configId', 'filter_value': 'abc'}),
                ('research/run/get_all/', {'filter_key': 'runId', 'filter_value': 'abc'})]:
    c, b = call('GET', path, M, p)
    check(f'bad filter value on {path} -> 400, not 500', c == 400, (c, b.get('message')))
c, b = call('GET', 'research/run/get_all/', M, {'search_key': 'zzzznomatch'})
check('run list applies search_key (no match -> 0 rows)', c == 200 and data((c, b))['totalCount'] == 0, (c, data((c, b)) and data((c, b)).get('totalCount')))
c, b = call('GET', 'research/run/get_all/', M, {'from_date': '01-01-30'})
check('run list applies from_date (future -> 0 rows)', c == 200 and data((c, b))['totalCount'] == 0, (c, data((c, b)) and data((c, b)).get('totalCount')))

print('  -- writes that must be refused (a company that never existed, nothing can be saved):')
probes = [
    ('POST', 'notes-actions/note/create/', {'company_id': NOPE, 'content': 'x'}, None, 'note/create reads the address'),
    ('PUT', 'profile/field/clear/', {'company_id': NOPE, 'field_key': 'internal.po_status'}, None, 'profile/field/clear reads the address'),
    ('PUT', 'evidence/conflict/resolve/', {'conflict_id': NOPE, 'note': 'x', 'accept_as_unresolved': 'true'}, None, 'conflict/resolve reads the address'),
    ('PUT', 'notes-actions/suggestion/dismiss/', {'suggestion_id': NOPE, 'decision_reason': 'x'}, None, 'suggestion/dismiss reads the address'),
    ('POST', 'scoring/score/create/', {'company_id': NOPE}, None, 'score/create reads the address'),
    ('POST', 'research/run/create/', {'company_id': NOPE}, None, 'run/create reads the address'),
]
for m, path, params, _, what in probes:
    c, b = call(m, path, M, params=params)
    check(f'{what}: address-only request is 400 (not 404/200)', c == 400, (c, b.get('message')))
c, b = call('DELETE', 'notes-actions/note/delete/', M, body={'note_id': NOPE})
check('delete with the id only in a JSON body is 400', c == 400, (c, b.get('message')))
c, b = call('PUT', 'companies/company/update/', M, body={'company_id': NOPE, 'display_name': 5})
check('a number as a company name is 400', c == 400, (c, b.get('message'), b.get('error')))
c, b = call('PUT', 'companies/contact/update/', M, body={'contact_id': NOPE, 'do_not_contact': 'yes'})
check('"yes" as do_not_contact is 400', c == 400, (c, b.get('message'), b.get('error')))
c, b = call('PUT', 'notes-actions/action/update/', M, body={'action_id': NOPE, 'due_at': '2027-01-31T10:00:00'})
check('a time without a zone is 400', c == 400, (c, b.get('message'), b.get('error')))
c, b = call('PUT', 'companies/company/restore/', M, body={'company_id': NOPE})
check('restore of an unknown company is 404', c == 404, (c, b.get('message')))
c, b = call('PUT', 'companies/company/restore/', S, body={'company_id': NOPE})
check('restore by SALES is 403', c == 403, (c, b.get('message')))
c, b = call('PUT', 'companies/company/restore/', M, body={'company_id': cid})
check('restore of a company that is not deleted is 409', c == 409, (c, b.get('message')))

section('2. Users (frontend-changes-users.md)')
c, b = call('GET', 'auth/user/get_all/', S, {'limit': 100}); d = data((c, b))
rows_s = d['data'] if d else []
check('SALES reads the user list', c == 200 and rows_s, (c, b.get('message')))
check('SALES sees only userId, name, role', rows_s and all(set(x) == {'userId', 'name', 'role'} for x in rows_s), rows_s[:1])
check('sorted by name', [x['name'].lower() for x in rows_s] == sorted(x['name'].lower() for x in rows_s), [x['name'] for x in rows_s][:6])
c, b = call('GET', 'auth/user/get_all/', A, {'limit': 100}); d = data((c, b)); rows_a = d['data'] if d else []
check('ADMIN sees email, isActive, lastLogin and inactive accounts', rows_a and {'email', 'isActive', 'lastLogin'} <= set(rows_a[0]), rows_a[:1])
print(f'  active (SALES view): {len(rows_s)}; all (ADMIN view): {len(rows_a)}; inactive: {sum(1 for x in rows_a if not x.get("isActive"))}')
c, b = call('GET', 'auth/user/get_all/', A, {'filter_key': 'isActive', 'filter_value': 'false'}); d = data((c, b))
check('ADMIN pending registrations filter', c == 200 and all(not x['isActive'] for x in d['data']), (c, b.get('message')))
c, b = call('GET', 'auth/user/get_all/', S, {'filter_key': 'isActive', 'filter_value': 'false'})
print('  (observed) SALES asking for inactive people:', c, (data((c, b)) or {}).get('totalCount'))
c, b = call('GET', 'auth/user/get_all/', M, {'role': 'SALES'}); d = data((c, b))
check('role filter', c == 200 and all(x['role'] == 'SALES' for x in d['data']), (c, b.get('message')))
c, b = call('GET', 'auth/user/get_all/', M, {'search_key': rows_s[0]['name'][:3]}); d = data((c, b))
check('name search', c == 200 and d['totalCount'] >= 1, (c, b.get('message')))
other = next(x for x in rows_a if x['role'] == 'SALES')
for who, tok in [('SALES', S), ('MANAGER', M)]:
    c, b = call('PUT', 'auth/user/update/', tok, body={'target_user_id': other['userId'], 'role': other['role']})
    check(f'{who} cannot change another person (403)', c == 403, (c, b.get('message')))
c, b = call('PUT', 'auth/user/update/', A, body={'target_user_id': NOPE, 'name': 'x'})
check('ADMIN update of an unknown person is 404', c == 404, (c, b.get('message')))
c, b = call('PUT', 'auth/user/update/', A, body={'user_id': au.get('userId'), 'name': 'x'})
check('the old parameter name user_id is refused', c == 400, (c, b.get('message'), b.get('error')))
c, b = call('PUT', 'auth/user/update/', A, body={'target_user_id': au['userId'], 'role': 'SALES'})
check('nobody can change their own role (409)', c == 409, (c, b.get('message')))
c, b = call('PUT', 'auth/user/update/', A, body={'target_user_id': au['userId'], 'is_active': False})
check('nobody can deactivate themselves (409)', c == 409, (c, b.get('message')))
for who, tok in [('SALES', S), ('MANAGER', M)]:
    c, b = call('PUT', 'auth/user/reset_password/', tok, body={'target_user_id': NOPE, 'new_password': 'Aa1!aaaaaaaaaaaa'})
    check(f'{who} cannot reset a password (403)', c == 403, (c, b.get('message')))
c, b = call('PUT', 'auth/user/reset_password/', A, body={'target_user_id': NOPE, 'new_password': 'Aa1!aaaaaaaaaaaa'})
check('ADMIN reset for an unknown person is 404', c == 404, (c, b.get('message')))
c, b = call('GET', 'companies/contact/get_all/', M, {'limit': 5}); d = data((c, b))
check('contacts carry createdByName', c == 200 and d['data'] and 'createdByName' in d['data'][0], (c, d and d['data'][:1]))
c, b = call('GET', 'research/run/get_all/', M, {'limit': 5}); d = data((c, b))
check('research runs carry requestedByName', c == 200 and d['data'] and 'requestedByName' in d['data'][0], (c, d and d['data'][:1]))

section('3. Pipeline (frontend-changes-pipeline.md)')
STAGES = ['Research', 'Contacted', 'Qualified', 'Quotation', 'Negotiation', 'Won', 'Lost']
c, b = call('GET', 'companies/pipeline/get_all/', S, {'limit': 100}); d = data((c, b))
check('pipeline list reads (SALES)', c == 200, (c, b.get('message')))
prow = d['data'] if d else []
need = {'stage', 'opportunityValue', 'probability', 'weightedValue', 'currency', 'expectedOrderDate', 'poStatus', 'customerStatus', 'latestScore', 'priorityTier', 'scoredAt', 'scoreConfigVersion'}
check('row fields as listed in the note', prow and need <= set(prow[0]), sorted(need - set(prow[0])) if prow else 'no rows')
if prow: print('  one row:', json.dumps(prow[0])[:700])
check('same companies as the company list', d and d['totalCount'] == total, (d and d['totalCount'], total))
c, b = call('GET', 'companies/pipeline/summary/get/', S); sm = data((c, b))
check('summary reads', c == 200 and sm, (c, b.get('message')))
if sm:
    print('  summary keys:', sorted(sm)); print('  stages:', [(g.get('stage'), g.get('count')) for g in sm['stages']], 'noStage', sm['noStage'], 'unrecognised', sm['unrecognised'])
    check('seven stages in order', [g.get('stage') for g in sm['stages']] == STAGES, [g.get('stage') for g in sm['stages']])
    check('totalCompanies = company list total', sm['totalCompanies'] == total, (sm['totalCompanies'], total))
    cnt = sum(g['count'] for g in sm['stages']) + sm['noStage']['count'] + sm['unrecognised']['count']
    check('stage counts add up to totalCompanies', cnt == sm['totalCompanies'], (cnt, sm['totalCompanies']))
    for g in sm['stages']:
        c, b = call('GET', 'companies/pipeline/get_all/', S, {'stage': g['stage'], 'limit': 1})
        check(f"stage filter {g['stage']} matches the summary count", c == 200 and data((c, b))['totalCount'] == g['count'], (c, data((c, b)) and data((c, b))['totalCount'], g['count']))
    for key in ('NONE', 'UNRECOGNISED'):
        c, b = call('GET', 'companies/pipeline/get_all/', S, {'stage': key, 'limit': 1})
        want = sm['noStage' if key == 'NONE' else 'unrecognised']['count']
        check(f'stage filter {key} matches the summary', c == 200 and data((c, b))['totalCount'] == want, (c, b.get('message')))
    staged = [x for x in prow if x['stage']]
    wsum = sum(x['weightedValue'] or 0 for x in prow if x.get('weightedValue') is not None)
    print('  sum of weightedValue over this page:', wsum, '| summary weighted total:', sum(float(g['weightedValue'] or 0) for g in sm['stages']))
for p in [{'stage': 'banana'}, {'sort_by': 'nope'}, {'filter_key': 'stage', 'filter_value': 'Won'}, {'limit': 101}]:
    c, b = call('GET', 'companies/pipeline/get_all/', S, p)
    print('  (observed)', p, '->', c, b.get('message'))
for sb in ['displayName', 'opportunityValue', 'probability', 'expectedOrderDate', 'latestScore']:
    for so in ('asc', 'desc'):
        c, b = call('GET', 'companies/pipeline/get_all/', S, {'sort_by': sb, 'sort_order': so, 'limit': 100}); d = data((c, b))
        ok = c == 200
        if ok and sb != 'displayName':
            key = {'opportunityValue': 'opportunityValue', 'probability': 'probability', 'expectedOrderDate': 'expectedOrderDate', 'latestScore': 'latestScore'}[sb]
            vals = [x[key] for x in d['data']]
            known = [float(v) if not isinstance(v, str) or v[:1].isdigit() and sb != 'expectedOrderDate' else v for v in vals if v is not None]
            tail_null = all(v is None for v in vals[len(known):]) if len(known) < len(vals) else True
            order_ok = known == sorted(known, reverse=(so == 'desc'))
            ok = ok and order_ok and tail_null
        check(f'sort {sb} {so} (unknown values last)', ok, (c, b.get('message')))
c, b = call('GET', 'companies/pipeline/get_all/', S, {'owner_id': su.get('userId'), 'limit': 100}); d = data((c, b))
check('owner filter', c == 200 and all(x.get('ownerId') == su.get('userId') for x in d['data']), (c, b.get('message')))
c, b = call('GET', 'companies/pipeline/get_all/', S, {'country_code': 'US', 'limit': 100}); d = data((c, b))
check('country filter', c == 200 and all((x.get('countryCode') or '').upper() == 'US' for x in d['data']), (c, b.get('message')))

print('  -- saving rules (probes on a company that never existed; the field rules decide before the lookup only if the note is right):')
for fk, val in [('internal.opportunity_stage', 'banana'), ('internal.opportunity_probability', 101), ('internal.opportunity_value', -10), ('internal.opportunity_value', 1.234)]:
    c, b = call('PUT', 'profile/field/update/', M, body={'company_id': NOPE, 'field_key': fk, 'value': val})
    print(f'  (observed) {fk} = {val!r} on an unknown company ->', c, b.get('message'), json.dumps(b.get('error'))[:160])

section('4. Scoring queue and manual scores (frontend-changes-scoring.md)')
c, b = call('GET', 'scoring/queue/get_all/', S, {'limit': 100}); d = data((c, b)); qrows = d['data'] if d else []
check('queue reads', c == 200, (c, b.get('message')))
need = {'state', 'currentScore', 'currentScoreType', 'systemScore'}
check('queue row fields', qrows and need <= set(qrows[0]), sorted(need - set(qrows[0])) if qrows else 'no rows')
if qrows: print('  one row:', json.dumps(qrows[0])[:600])
check('queue has one row per company', d and d['totalCount'] == total, (d and d['totalCount'], total))
c, b = call('GET', 'scoring/queue/summary/get/', S); qs = data((c, b))
check('queue summary reads', c == 200 and qs, (c, b.get('message')))
if qs:
    print('  summary:', qs)
    check('records = scored + pending', qs['records'] == qs['scored'] + qs['pending'], qs)
    for st in ('SCORED', 'PENDING'):
        c, b = call('GET', 'scoring/queue/get_all/', S, {'state': st, 'limit': 1})
        check(f'state {st} matches the summary', c == 200 and data((c, b))['totalCount'] == qs[st.lower()], (c, data((c, b)) and data((c, b))['totalCount'], qs[st.lower()]))
    sc = [x['currentScore'] for x in qrows if x['state'] == 'SCORED' and x['currentScore'] is not None]
    if sc and len(qrows) == qs['records']:
        check('average of scored rows matches averageScore', abs(sum(sc) / len(sc) - float(qs['averageScore'])) < 0.06, (sum(sc) / len(sc), qs['averageScore']))
for sb in ('displayName', 'currentScore', 'scoredAt'):
    c, b = call('GET', 'scoring/queue/get_all/', S, {'sort_by': sb, 'sort_order': 'desc', 'limit': 100})
    check(f'queue sort {sb}', c == 200, (c, b.get('message')))
c, b = call('GET', 'scoring/queue/get_all/', S, {'filter_key': 'state', 'filter_value': 'SCORED'}); print('  (observed) filter_key on the queue ->', c, b.get('message'))
c, b = call('GET', 'scoring/queue/get_all/', S, {'category': 'furniture', 'limit': 100}); print('  (observed) category=furniture ->', c, data((c, b)) and data((c, b))['totalCount'])
pm = {x['companyId']: x for x in prow}
diff = [(q['companyId'], q['currentScore'], pm[q['companyId']]['latestScore']) for q in qrows if q['companyId'] in pm and q['currentScore'] != pm[q['companyId']]['latestScore']]
check('queue and pipeline agree on the current score', not diff, diff[:3])
c, b = call('GET', 'scoring/score/get_all/', S, {'company_id': cid, 'limit': 1}); d = data((c, b))
check('score list rows carry scoredByName and the three recommendation fields', c == 200 and (not d['data'] or {'scoredByName', 'recommendedProduct', 'recommendedNextAction', 'pitchAngle'} <= set(d['data'][0])), (c, d and d['data'][:1]))
c, b = call('GET', 'research/brief/get/', S, {'company_id': cid}); d = data((c, b))
check('brief score has scoredByType and systemScore (when a score exists)', c == 200 and (d['score'] is None or {'scoredByType', 'systemScore'} <= set(d['score'])), (c, d and d['score']))
c, b = call('GET', 'scoring/config/get_all/', A); d = data((c, b))
print('  scoring setups:', c, [(x.get('version'), x.get('status')) for x in (d['data'] if d else [])] if d and 'data' in d else b.get('message'))
c, b = call('POST', 'scoring/score/create_manual/', S, body={'company_id': NOPE, 'components': []})
print('  (observed) create_manual, unknown company, SALES ->', c, b.get('message'))
c, b = call('POST', 'scoring/score/create_manual/', M, body={'company_id': NOPE, 'components': [{'dimension': 'COMPANY_FIT', 'value': 101, 'rationale': 'x'}]})
print('  (observed) create_manual, value 101 on an unknown company ->', c, b.get('message'), json.dumps(b.get('error'))[:160])

section('5. Tanshu setup (frontend-changes-tanshu.md)')
c, b = call('GET', 'tanshu/profile/get/', S); tp = data((c, b))
check('company profile reads (SALES)', c == 200, (c, b.get('message')))
print('  profile:', json.dumps(tp)[:400])
c, b = call('GET', 'tanshu/capability/get_all/', S, {'limit': 100}); d = data((c, b)); caps = d['data'] if d else []
check('capabilities read (SALES)', c == 200, (c, b.get('message')))
print(f'  capabilities: {len(caps)}', [(x.get("category"), x.get("productName")) for x in caps][:6])
if caps:
    c, b = call('GET', 'tanshu/capability/get/', S, {'capability_id': caps[0]['capabilityId']})
    check('one capability reads', c == 200, (c, b.get('message')))
    print('  one capability:', json.dumps(data((c, b)))[:500])
c, b = call('GET', 'tanshu/capability/get/', S, {'capability_id': NOPE}); check('unknown capability is 404', c == 404, (c, b.get('message')))
c, b = call('POST', 'tanshu/capability/create/', S, body={}); check('SALES cannot create (403)', c == 403, (c, b.get('message')))
c, b = call('POST', 'tanshu/capability/create/', M, body={}); check('MANAGER with an empty body is 400 (nothing saved)', c == 400, (c, b.get('message'), b.get('error')))
c, b = call('POST', 'tanshu/capability/create/', M, body={'category': 'x', 'product_name': 'y', 'price_min': 5}); check('a price without a currency is 400 (nothing saved)', c == 400, (c, b.get('message'), b.get('error')))
c, b = call('PUT', 'tanshu/capability/update/', S, body={'capability_id': NOPE, 'category': 'x'}); check('SALES cannot update (403)', c == 403, (c, b.get('message')))
c, b = call('PUT', 'tanshu/capability/update/', M, body={'capability_id': NOPE, 'category': 'x'}); check('update of an unknown capability is 404', c == 404, (c, b.get('message')))
c, b = call('DELETE', 'tanshu/capability/delete/', S, {'capability_id': NOPE}); check('SALES cannot delete (403)', c == 403, (c, b.get('message')))
c, b = call('DELETE', 'tanshu/capability/delete/', M, {'capability_id': NOPE}); check('delete of an unknown capability is 404', c == 404, (c, b.get('message')))
c, b = call('PUT', 'tanshu/profile/update/', S, body={'company_name': 'x'}); check('SALES cannot update the profile (403)', c == 403, (c, b.get('message')))

section('6. Import (frontend-changes-import.md): refusals and reads only, no file is uploaded')
c, b = call('POST', 'intake/import/create/', S, body={'file': 'x'}); check('a JSON body gets 415', c == 415, (c, b.get('message')))
bound = '----tpcheck'
c, b = call('POST', 'intake/import/create/', S, raw=(f'--{bound}\r\nContent-Disposition: form-data; name="other"\r\n\r\nx\r\n--{bound}--\r\n').encode(), ctype=f'multipart/form-data; boundary={bound}')
check('a form with no file is 400', c == 400, (c, b.get('message'), b.get('error')))
c, b = call('GET', 'intake/import/get_all/', S); d = data((c, b)); check('past imports read', c == 200, (c, b.get('message')))
print('  past imports (SALES view):', d and d.get('totalCount'), '| (ADMIN view):', data(call('GET', 'intake/import/get_all/', A)) and data(call('GET', 'intake/import/get_all/', A)).get('totalCount'))
c, b = call('GET', 'intake/import/get/', S, {'batch_id': NOPE}); check('unknown batch is 404', c == 404, (c, b.get('message')))
c, b = call('GET', 'intake/import/row/get_all/', S, {'batch_id': NOPE}); check('rows of an unknown batch is 404', c == 404, (c, b.get('message')))
c, b = call('PUT', 'intake/import/update_mapping/', S, body={'batch_id': NOPE, 'mapping': {}}); check('mapping of an unknown batch is 404', c == 404, (c, b.get('message')))
c, b = call('PUT', 'intake/import/run/', S, body={'batch_id': NOPE}); check('run of an unknown batch is 404', c == 404, (c, b.get('message')))
c, b = call('DELETE', 'intake/import/delete/', S, {'batch_id': NOPE}); check('delete of an unknown batch is 404', c == 404, (c, b.get('message')))

section('7. Entity resolution (frontend-changes-resolution.md)')
c, b = call('GET', 'companies/resolution/get_all/', S, {'limit': 100}); d = data((c, b)); rr = d['data'] if d else []
check('resolution list reads', c == 200, (c, b.get('message')))
need = {'state', 'candidateCount', 'identityConfidence', 'importFileName', 'importRowNumber'}
check('row fields', rr and need <= set(rr[0]), sorted(need - set(rr[0])) if rr else 'no rows')
if rr: print('  one row:', json.dumps(rr[0])[:500])
check('same companies as the company list', d and d['totalCount'] == total, (d and d['totalCount'], total))
print('  states:', {s: sum(1 for x in rr if x['state'] == s) for s in ('RESOLVED', 'NEEDS_REVIEW', 'NO_CANDIDATES')})
for st in ('RESOLVED', 'NEEDS_REVIEW', 'NO_CANDIDATES'):
    c, b = call('GET', 'companies/resolution/get_all/', S, {'state': st, 'limit': 100})
    check(f'state filter {st}', c == 200 and all(x['state'] == st for x in data((c, b))['data']), (c, b.get('message')))
for sb in ('displayName', 'createdAt', 'candidateCount', 'identityConfidence'):
    c, b = call('GET', 'companies/resolution/get_all/', S, {'sort_by': sb, 'sort_order': 'desc'}); check(f'sort {sb}', c == 200, (c, b.get('message')))
c, b = call('GET', 'companies/resolution/get_all/', S, {'filter_key': 'state', 'filter_value': 'RESOLVED'}); print('  (observed) filter_key on the list ->', c, b.get('message'))
for who, tok in [('SALES', S), ('MANAGER', M)]:
    c, b = call('GET', 'companies/legal_entity/get/', tok, {'company_id': cid}); d = data((c, b))
    check(f'candidates read ({who})', c == 200, (c, b.get('message')))
ents = (d or {}).get('legalEntities') or (d or {}).get('data') or []
print('  candidate response keys:', sorted(d) if isinstance(d, dict) else type(d).__name__, '| entities:', len(ents))
ex = next((x for x in rr if x['candidateCount']), None)
if ex:
    c, b = call('GET', 'companies/legal_entity/get/', S, {'company_id': ex['companyId']}); d = data((c, b))
    print('  a company with candidates ->', ex['companyId'], ex['displayName'], json.dumps(d)[:900])
for path in ('companies/alias/get_all/', 'companies/relationship/get_all/', 'companies/provider_data/get/', 'companies/legal_entity/data/get/'):
    c, b = call('GET', path, S, {'company_id': cid}); d = data((c, b))
    check(f'{path} reads', c == 200, (c, b.get('message')))
    print('   ', path, json.dumps(d)[:260])
for path in ('companies/alias/get_all/', 'companies/relationship/get_all/', 'companies/legal_entity/get/'):
    c, b = call('GET', path, S, {'company_id': NOPE}); check(f'{path} unknown company is 404', c == 404, (c, b.get('message')))
c, b = call('PUT', 'companies/legal_entity/lookup/', S, body={'company_id': NOPE}); check('lookup of an unknown company is 404 (GLEIF is not asked)', c == 404, (c, b.get('message')))
for act in ('confirm', 'reject'):
    c, b = call('PUT', f'companies/legal_entity/{act}/', S, body={'company_id': NOPE, 'legal_entity_id': NOPE}); check(f'{act} on an unknown company is 404', c == 404, (c, b.get('message')))

section('8. Merge (docs/frontend-changes-merge.md in the backend folder): preview only')
c, b = call('GET', 'companies/company/merge_preview/', S, {'survivor_id': NOPE, 'duplicate_id': NOPE})
check('SALES cannot preview a merge (403)', c == 403, (c, b.get('message')))
c, b = call('GET', 'companies/company/merge_preview/', M, {'survivor_id': NOPE, 'duplicate_id': NOPE})
check('MANAGER preview of unknown companies is 404', c == 404, (c, b.get('message')))
c, b = call('GET', 'companies/company/merge_preview/', M, {'survivor_id': cid, 'duplicate_id': cid})
check('the same company twice is 409 (preview only)', c == 409, (c, b.get('message')))
c, b = call('GET', 'companies/company/merge_preview/', S, {'survivor_id': NOPE, 'duplicate_id': NOPE})
print('  (observed) preview, unknown ids, SALES ->', c, b.get('message'), json.dumps(b.get('error'))[:200])
c, b = call('PUT', 'companies/company/merge/', S, body={'survivor_id': NOPE, 'duplicate_id': NOPE})
check('SALES cannot merge (403)', c == 403, (c, b.get('message')))
c, b = call('PUT', 'companies/company/merge/', M, body={'survivor_id': NOPE, 'duplicate_id': NOPE})
check('MANAGER merge of unknown companies is 404 (nothing merged)', c == 404, (c, b.get('message')))

section('Summary')
bad = [r for r in results if not r[1]]
print(f'{len(results) - len(bad)} of {len(results)} checks as the notes say; {len(bad)} differ')
for n, _, d in bad: print('  DIFF:', n, '|', str(d)[:260])
