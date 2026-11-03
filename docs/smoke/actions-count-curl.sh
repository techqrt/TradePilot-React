#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/notes-actions/action/count/. Only GET requests.
# Needs the SMOKE actions #1 to #9 made by actions-seed.sh for the populated expectations (without them only the zero/validation cases are meaningful).
API=http://127.0.0.1:8000/api/v1
URL=$API/notes-actions/action/count/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 "${hdr[@]}" "$URL$2"; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${3:-330}; echo; }
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
show "1 no token" "$(get '' '')"
show "2 garbage bearer" "$(get 'not.a.token' '')" 200
show "3 ADMIN, everything" "$(get $A '')"
show "4 MANAGER, everything (same numbers as ADMIN?)" "$(get $M '')"
show "5 SALES, everything (same numbers?)" "$(get $S '')"
show "6 ADMIN assigned_to=me" "$(get $A '?assigned_to=me')"
show "7 MANAGER assigned_to=me" "$(get $M '?assigned_to=me')"
show "8 SALES assigned_to=me" "$(get $S '?assigned_to=me')"
show "9 ADMIN assigned_to=3 (the SALES user's id)" "$(get $A '?assigned_to=3')"
show "10 assigned_to=abc" "$(get $A '?assigned_to=abc')"
show "11 assigned_to=999999 (no such user)" "$(get $A '?assigned_to=999999')"
show "12 SALES assigned_to=me&due=overdue" "$(get $S '?assigned_to=me&due=overdue')"
show "13 status=OPEN (does byStatus show only OPEN, or still all five?)" "$(get $A '?status=OPEN')"
show "14 status=BOGUS" "$(get $A '?status=BOGUS')"
show "15 due=bogus" "$(get $A '?due=bogus')"
show "16 company_id=26" "$(get $A '?company_id=26')"
show "17 company_id=999999 (never existed)" "$(get $A '?company_id=999999')"
show "18 company_id=7 (a deactivated company)" "$(get $A '?company_id=7')"
show "19 priority=HIGH" "$(get $A '?priority=HIGH')"
show "20 search_key=overdue" "$(get $A '?search_key=overdue')"
show "21 limit=1 page_num=5 (paging params on a count: ignored?)" "$(get $A '?limit=1&page_num=5')"
echo "################ does the count agree with the list for assigned_to=me?"
for r in "ADMIN:$A" "MANAGER:$M" "SALES:$S"; do
  n=${r%%:*}; t=${r#*:}
  l=$(curl -s -H "Authorization: Bearer $t" "$API/notes-actions/action/get_all/?assigned_to=me&limit=100" | python3 -c "
import sys,json
d=json.load(sys.stdin)['data']['data']
by={}
for a in d: by[a['status']]=by.get(a['status'],0)+1
print(len(d), by, 'overdue', sum(1 for a in d if a['isOverdue']))")
  c=$(curl -s -H "Authorization: Bearer $t" "$URL?assigned_to=me" | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print(d['total'],d['byStatus'],'overdue',d['overdue'])")
  echo "$n  list: $l"; echo "$n count: $c"
done
