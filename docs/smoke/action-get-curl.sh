#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/notes-actions/action/get/. Only GET requests are sent.
# Uses the SMOKE follow-ups from actions-seed.sh and the create tests (ids 1 to 25) for the populated cases.
API=http://127.0.0.1:8000/api/v1
URL=$API/notes-actions/action/get/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 "${hdr[@]}" "$URL$2"; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${3:-400}; echo; }
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
show "1 no token" "$(get '' '?action_id=1')"
show "2 garbage bearer" "$(get 'not.a.token' '?action_id=1')" 200
show "3 action_id missing" "$(get $A '')"
show "4 action_id=abc" "$(get $A '?action_id=abc')"
show "5 action_id=0" "$(get $A '?action_id=0')"
show "6 action_id=-1" "$(get $A '?action_id=-1')"
show "7 action_id=1.5" "$(get $A '?action_id=1.5')"
show "8 action_id=1 OR 1=1" "$(get $A '?action_id=1%20OR%201=1')"
show "9 action_id=99999999999999999999 (huge)" "$(get $A '?action_id=99999999999999999999')"
show "10 action_id=999999 (never existed)" "$(get $A '?action_id=999999')"
show "11 MANAGER, nonexistent id" "$(get $M '?action_id=999999')"
show "12 SALES, nonexistent id" "$(get $S '?action_id=999999')"
show "13 nonexistent id + values=nonsense (which error wins?)" "$(get $A '?action_id=999999&values=nonsense')"
show "14 action_id repeated (?action_id=999999&action_id=1)" "$(get $A '?action_id=999999&action_id=1')" 120
show "15 values=actionId,title" "$(get $A '?action_id=1&values=actionId,title')"
show "16 values=nonsense" "$(get $A '?action_id=1&values=nonsense')"
show "17 values=title,nonsense" "$(get $A '?action_id=1&values=title,nonsense')"
echo "################ roles: the same row for ADMIN, MANAGER and SALES (creator is ADMIN; #1 is assigned to SALES)"
for r in "ADMIN:$A" "MANAGER:$M" "SALES:$S"; do n=${r%%:*}; t=${r#*:}; echo "$n: $(get $t '?action_id=1' | tail -1 | json "['data']['title'],"+"d['data']['status']" )"; done
echo
echo "################ the unusual seeded rows (full JSON)"
for id in 1 4 5 6 7 8 9 10 17 22 25; do echo "--- #$id"; get $A "?action_id=$id" | tail -1 | python3 -c "
import sys,json
d=json.load(sys.stdin)
print(json.dumps(d['data'],indent=None) if d.get('status') else d)" | cut -c1-900; done
echo
echo "################ field types across all 25 rows (does anything come back null or odd?)"
python3 - <<PY
import json,subprocess
rows=[]
for i in range(1,26):
    out=subprocess.run(['curl','-s','-H','Authorization: Bearer $A','$URL?action_id=%d'%i],capture_output=True,text=True).stdout
    d=json.loads(out)
    rows.append(d['data'] if d.get('status') else None)
print('loaded',sum(1 for r in rows if r),'of 25')
keys=sorted({k for r in rows if r for k in r})
for k in keys:
    types={}
    for r in rows:
        if r: types[type(r[k]).__name__]=types.get(type(r[k]).__name__,0)+1
    print(' ',k,types)
PY
