#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/companies/contact/get_all/. Only GET requests: nothing changes.
# COMPANY_ID (optional): an ACTIVE company id, to also test the company_id filter on a real company.
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/contact/get_all/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 "${hdr[@]}" "$URL$2"; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${3:-420}; echo; }
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
show "1 ADMIN defaults" "$(get $A '')" 600
show "2 MANAGER defaults" "$(get $M '')" 200
show "3 SALES defaults" "$(get $S '')" 200
show "4 no token" "$(get '' '')"
show "5 garbage bearer" "$(get 'not.a.token' '')" 120
show "6 limit=0" "$(get $A '?limit=0')"
show "7 limit=101" "$(get $A '?limit=101')"
show "8 limit=abc" "$(get $A '?limit=abc')"
show "9 page_num=0" "$(get $A '?page_num=0')"
show "10 page_num=999" "$(get $A '?page_num=999')"
show "11 page=2 (wrong name, ignored?)" "$(get $A '?limit=1&page=2')" 200
show "12 search_key=zzzz" "$(get $A '?search_key=zzzz')" 200
show "13 company_id=999999 (no such company)" "$(get $A '?company_id=999999')"
show "14 company_id=7 (deactivated SMOKE company)" "$(get $A '?company_id=7')"
show "15 company_id=abc" "$(get $A '?company_id=abc')"
show "16 company_id=0" "$(get $A '?company_id=0')"
show "17 filter_key=buyingRole&filter_value=ECONOMIC_BUYER" "$(get $A '?filter_key=buyingRole&filter_value=ECONOMIC_BUYER')" 200
show "18 filter_key=buyingRole&filter_value=NOPE" "$(get $A '?filter_key=buyingRole&filter_value=NOPE')"
show "19 filter_key=notAKey&filter_value=x" "$(get $A '?filter_key=notAKey&filter_value=x')"
show "20 filter_key only (no value)" "$(get $A '?filter_key=seniority')"
show "21 filter_value only (no key)" "$(get $A '?filter_value=VP')"
show "22 filter_key=doNotContact&filter_value=true" "$(get $A '?filter_key=doNotContact&filter_value=true')" 200
show "23 filter_key=doNotContact&filter_value=maybe" "$(get $A '?filter_key=doNotContact&filter_value=maybe')"
show "24 filter_key=seniority&filter_value=VP" "$(get $A '?filter_key=seniority&filter_value=VP')" 200
show "25 filter_key=companyId&filter_value=999999" "$(get $A '?filter_key=companyId&filter_value=999999')" 200
show "26 sort_by=fullName&sort_order=desc" "$(get $A '?sort_by=fullName&sort_order=desc')" 200
show "27 sort_by=email (not a documented sort field)" "$(get $A '?sort_by=email')"
show "28 sort_order=sideways" "$(get $A '?sort_by=fullName&sort_order=sideways')"
show "29 from_date=31-12-26" "$(get $A '?from_date=31-12-26')" 200
show "30 from_date=2026-12-31" "$(get $A '?from_date=2026-12-31')"
show "31 values=contactId,fullName" "$(get $A '?values=contactId,fullName')" 200
show "32 values=nonsense" "$(get $A '?values=nonsense')"
if [ -n "$COMPANY_ID" ]; then
  echo "=============== with an ACTIVE company: $COMPANY_ID ==============="
  show "33 company_id=$COMPANY_ID" "$(get $A "?company_id=$COMPANY_ID")" 700
fi
