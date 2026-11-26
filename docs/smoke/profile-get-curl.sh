#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/profile/get/. Only GET requests (and sign-ins) are sent.
# Needs TP_MANAGER_*, TP_SALES_*; TP_ADMIN_* is optional (skipped with a note when unset).
# Uses companies 14, 23 and 26 (active) and 7 (deactivated by an earlier test).
API=http://127.0.0.1:8000/api/v1
URL=$API/profile/get/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { [ -n "$1" ] || return; curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 15 "${hdr[@]}" "$URL$2"; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${3:-300}; echo; }
A=$(login "$TP_ADMIN_EMAIL" "$TP_ADMIN_PASSWORD"); M=$(login "$TP_MANAGER_EMAIL" "$TP_MANAGER_PASSWORD"); S=$(login "$TP_SALES_EMAIL" "$TP_SALES_PASSWORD")
[ -n "$M" ] || { echo "MANAGER sign-in failed"; exit 1; }
[ -n "$A" ] || echo "(no ADMIN token: ADMIN cases are NOT verified in this run)"
show "1 no token" "$(get '' '?company_id=14')"
show "2 garbage bearer" "$(get 'not.a.token' '?company_id=14')" 200
show "3 company_id missing" "$(get $M '')"
show "4 company_id=abc" "$(get $M '?company_id=abc')"
show "5 company_id=0" "$(get $M '?company_id=0')"
show "6 company_id=-1" "$(get $M '?company_id=-1')"
show "7 company_id=1.5" "$(get $M '?company_id=1.5')"
show "8 company_id=1 OR 1=1" "$(get $M '?company_id=1%20OR%201=1')"
show "9 huge id" "$(get $M '?company_id=99999999999999999999')"
show "10 never existed" "$(get $M '?company_id=999999')"
show "11 deactivated company 7" "$(get $M '?company_id=7')"
show "12 SALES, never existed" "$(get $S '?company_id=999999')"
show "13 repeated id (999999 then 14): which wins?" "$(get $M '?company_id=999999&company_id=14')" 120
show "14 repeated id (14 then 999999)" "$(get $M '?company_id=14&company_id=999999')" 120
show "15 unknown parameter values=nonsense" "$(get $M '?company_id=14&values=nonsense')" 120
show "16 include_restricted=true as SALES" "$(get $S '?company_id=14&include_restricted=true')" 120
show "17 POST is not allowed" "$(curl -s -i --max-time 8 -X POST -H "Authorization: Bearer $M" -H 'Content-Type: application/json' -d '{}' "$URL?company_id=14")" 200
echo "################ shape and consistency, per role and company"
TP_A="$A" TP_M="$M" TP_S="$S" URL="$URL" python3 -I - <<'PY'
import json, os, urllib.request
URL = os.environ['URL']
STATUSES = {'VERIFIED', 'USER_PROVIDED', 'INFERRED', 'UNVERIFIED', 'CONFLICTING'}
KEYS = {'fieldDefinitionId','fieldKey','label','uiGroup','dataType','cardinality','ownerType','enumValues','allowUserEntry',
        'dictionaryStatus','value','verificationStatus','confidence','lastVerifiedAt','hasConflict','conflictSetId',
        'claimCount','hasRestrictedEvidence','openGaps'}
def get(token, cid):
    req = urllib.request.Request(f'{URL}?company_id={cid}', headers={'Authorization': f'Bearer {token}'})
    with urllib.request.urlopen(req, timeout=15) as res:
        return json.load(res)
seen = {}
for role, token in (('ADMIN', os.environ['TP_A']), ('MANAGER', os.environ['TP_M']), ('SALES', os.environ['TP_S'])):
    if not token:
        continue
    for cid in (14, 23, 26):
        body = get(token, cid)
        d = body['data']
        fields = [f for m in d['modules'] for f in m['fields']]
        bad = [f['fieldKey'] for f in fields if set(f) != KEYS]
        statuses = {}
        for f in fields:
            statuses[str(f['verificationStatus'])] = statuses.get(str(f['verificationStatus']), 0) + 1
        unknown = set(statuses) - STATUSES - {'None'}
        keys = [f['fieldKey'] for f in fields]
        valued = [(f['fieldKey'], f['value']) for f in fields if f['value'] is not None]
        flags = sum(1 for f in fields if f['hasConflict'] or f['hasRestrictedEvidence'] or f['openGaps'] or f['claimCount'])
        print(f"{role:7} company {cid}: top={sorted(d)} modules={len(d['modules'])} fields={len(fields)} duplicateKeys={len(keys)-len(set(keys))} "
              f"oddShape={len(bad)} statuses={statuses} unknownStatus={unknown or 'none'} values={valued} flagged={flags} companyGaps={len(d['companyGaps'])}")
        seen.setdefault(cid, []).append(json.dumps(d, sort_keys=True))
for cid, rows in seen.items():
    print(f'company {cid}: identical for every role that was run: {len(set(rows)) == 1}')
d = get(os.environ['TP_M'], 14)['data']
print('module order:', [m['module'] for m in d['modules']])
groups = []
for m in d['modules']:
    for f in m['fields']:
        if f['uiGroup'] not in groups:
            groups.append(f['uiGroup'])
print('uiGroups (first-seen order):', [(g, sum(1 for m in d['modules'] for f in m['fields'] if f['uiGroup'] == g)) for g in groups])
print('enum fields:', [(f['fieldKey'], f['enumValues']) for m in d['modules'] for f in m['fields'] if f['dataType'] == 'ENUM'])
sales = [f for m in d['modules'] for f in m['fields'] if f['fieldKey'] == 'internal.sales_owner'][0]
print('sales owner field:', json.dumps(sales))
PY
