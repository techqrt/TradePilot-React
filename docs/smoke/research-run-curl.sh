#!/bin/zsh
# Backend-only smoke test for the research runs: GET research/run/get_all/ and get/, and the REFUSALS of POST research/run/create/.
# SAFE BY CONSTRUCTION: a research run costs money, so this script never sends a real company id to create. Every create request carries no company,
# a malformed id, or an id that never existed (999999), so no request can start a run. It compares the number of runs before and after.
# An optional RUN_ID=<n> also reads one existing run. Reads only otherwise. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
CR=$API/research/run/create/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
runs() { curl -s -H "Authorization: Bearer $M" "$API/research/run/get_all/?limit=1" | json "['data']['totalCount']"; }
before=$(runs); echo "runs before: $before"

show() { printf '%s' "$1" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'totalCount' in x: print('HTTP',c,d.get('message'),'page',x.get('presentPage'),'/',x.get('totalPage'),'total',x['totalCount'],'ids',[r.get('runId') for r in x['data']])
elif x: print('HTTP',c,d.get('message'),json.dumps(x)[:1500])
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:240])
"; }
# g <title> <path?query> [token]
g() { local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok"); local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$API/$2"); sleep 0.15; echo "## $1  [$2]"; show "$r"; }
# c <title> <json body> [token]   -- never with a real company id
c() { local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok"); local r; r=$(curl -s -w '\n%{http_code}' --max-time 15 -X POST -H 'Content-Type: application/json' "${hdr[@]}" --data-binary "$2" $CR); sleep 0.15; echo "## $1"; show "$r"; [[ "${r##*$'\n'}" = 2* ]] && echo "!!! UNEXPECTED RUN CREATED"; }

L=research/run/get_all/; O=research/run/get/
echo; echo "################ list"
g "1 no token" "$L" ""; g "2 garbage bearer" "$L" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" $API/$L)"; done
g "4 plain" "$L"; g "5 SALES" "$L" $S; g "6 company 50" "$L?company_id=50&limit=1"; g "7 company never existed" "$L?company_id=999999"; g "8 company abc" "$L?company_id=abc"; g "9 company deleted (#47)" "$L?company_id=47"
g "10 limit 0" "$L?limit=0"; g "11 limit 101" "$L?limit=101"; g "12 page 2 of nothing, observing" "$L?page_num=2"; g "13 status unknown" "$L?status=BOGUS"; g "14 sort unknown, observing" "$L?sort_by=bogus"
g "15 generic filter with a bad value, observing" "$L?filter_key=companyId&filter_value=abc"

echo; echo "################ one run"
g "16 no token" "$O?run_id=1" ""; g "17 missing" "$O"; g "18 abc" "$O?run_id=abc"; g "19 zero" "$O?run_id=0"; g "20 never existed" "$O?run_id=999999"; g "21 huge" "$O?run_id=99999999999999999999"
for method in POST PUT DELETE; do echo "## 22 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$API/$O?run_id=1")"; done
[[ -n "$RUN_ID" ]] && { g "23 the run" "$O?run_id=$RUN_ID"; g "24 the run, as SALES" "$O?run_id=$RUN_ID" $S; }

echo; echo "################ create: refusals only"
c "30 no token" '{"company_id":999999}' ""; c "31 garbage bearer" '{"company_id":999999}' "not.a.token"
for method in GET PUT PATCH DELETE; do echo "## 32 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" $CR)"; done
c "33 empty body" '{}'; c "34 body is a list" '[{"company_id":999999}]'; c "35 broken JSON" '{"company_id":'
c "36 company_id null" '{"company_id":null}'; c "37 abc" '{"company_id":"abc"}'; c "38 zero" '{"company_id":0}'; c "39 negative" '{"company_id":-1}'
c "40 never existed" '{"company_id":999999}'; c "41 huge" '{"company_id":99999999999999999999}'; c "42 never existed, as SALES" '{"company_id":999999}' $S
c "43 reason too long (company never existed)" "{\"company_id\":999999,\"identity_override_reason\":\"$(printf 'r%.0s' {1..1001})\"}"
c "44 reason a list (company never existed)" '{"company_id":999999,"identity_override_reason":["x"]}'

echo; after=$(runs); echo "runs after: $after"; [[ "$before" = "$after" ]] && echo "no run was created" || echo "!!! the number of runs CHANGED"
