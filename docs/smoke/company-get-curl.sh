#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/companies/company/get/. Only GET requests are sent.
# COMPANY_ID (optional): the id of an ACTIVE company, to also run the happy-path and `values` cases.
# Without it only the no-data cases run (auth, validation, 404).
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/company/get/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 "${hdr[@]}" "$URL$2"; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${3:-500}; echo; }

A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
show "1 no token" "$(get '' '?company_id=1')"
show "2 garbage bearer" "$(get 'not.a.token' '?company_id=1')" 200
show "3 company_id missing" "$(get $A '')"
show "4 company_id=abc" "$(get $A '?company_id=abc')"
show "5 company_id=0" "$(get $A '?company_id=0')"
show "6 company_id=-1" "$(get $A '?company_id=-1')"
show "7 company_id=1.5" "$(get $A '?company_id=1.5')"
show "8 company_id=1 OR 1=1" "$(get $A '?company_id=1%20OR%201=1')"
show "9 company_id=99999999999999999999 (huge)" "$(get $A '?company_id=99999999999999999999')"
show "10 company_id=999999 (never existed)" "$(get $A '?company_id=999999')"
show "11 company_id=7 (one of the deactivated SMOKE companies)" "$(get $A '?company_id=7')"
show "12 MANAGER, nonexistent id" "$(get $M '?company_id=999999')"
show "13 SALES, nonexistent id" "$(get $S '?company_id=999999')"
show "14 nonexistent id + values=nonsense (which error wins?)" "$(get $A '?company_id=999999&values=nonsense')"
show "15 company_id repeated (?company_id=999999&company_id=7)" "$(get $A '?company_id=999999&company_id=7')"
if [ -n "$COMPANY_ID" ]; then
  echo "=============== with an ACTIVE company: $COMPANY_ID ==============="
  show "16 ADMIN" "$(get $A "?company_id=$COMPANY_ID")" 900
  show "17 MANAGER" "$(get $M "?company_id=$COMPANY_ID")" 300
  show "18 SALES" "$(get $S "?company_id=$COMPANY_ID")" 300
  show "19 values=companyId,displayName" "$(get $A "?company_id=$COMPANY_ID&values=companyId,displayName")"
  show "20 values=nonsense" "$(get $A "?company_id=$COMPANY_ID&values=nonsense")"
fi
