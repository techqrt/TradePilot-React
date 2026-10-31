#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/companies/company/get_all/.
# It sends only GET requests: nothing in the database changes. Tokens are never printed.
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/company/get_all/
status_of() { echo "$1" | head -1 | tr -d '\r' | awk '{print $2}'; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { # bearer, query-string-or-empty
  local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1")
  curl -s -i --max-time 8 "${hdr[@]}" "$URL$2"
}
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${3:-700}; echo; }

A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
show "1 ADMIN, defaults" "$(get $A '')" 1200
show "2 MANAGER, defaults" "$(get $M '')" 300
show "3 SALES, defaults" "$(get $S '')" 300
show "4 no token" "$(get '' '')"
show "5 garbage bearer" "$(get 'not.a.token' '')" 300
show "6 limit=1" "$(get $A '?limit=1')" 900
show "7 limit=0" "$(get $A '?limit=0')"
show "8 limit=101" "$(get $A '?limit=101')"
show "9 limit=abc" "$(get $A '?limit=abc')"
show "10 page_num=0" "$(get $A '?page_num=0')"
show "11 page_num=999 (past the end)" "$(get $A '?page_num=999')"
show "12 page=2 (the name my prompt assumed; is it ignored?)" "$(get $A '?limit=1&page=2')" 500
show "13 search_key=zzzz-no-such-company" "$(get $A '?search_key=zzzz-no-such-company')"
show "14 country_code=US" "$(get $A '?country_code=US')" 500
show "15 country_code=USA (3 letters)" "$(get $A '?country_code=USA')"
show "16 entity_kind=BRAND" "$(get $A '?entity_kind=BRAND')" 500
show "17 entity_kind=NOPE" "$(get $A '?entity_kind=NOPE')"
show "18 sort_by=displayName&sort_order=desc" "$(get $A '?sort_by=displayName&sort_order=desc&limit=3')" 700
show "19 sort_by=notAField" "$(get $A '?sort_by=notAField')"
show "20 sort_order=sideways" "$(get $A '?sort_by=displayName&sort_order=sideways')"
show "21 from_date=31-12-26 (DD-MM-YY)" "$(get $A '?from_date=31-12-26')" 500
show "22 from_date=2026-12-31 (ISO, wrong format?)" "$(get $A '?from_date=2026-12-31')"
show "23 values=companyId,displayName" "$(get $A '?values=companyId,displayName&limit=2')" 500
show "24 values=nonsense" "$(get $A '?values=nonsense')"
show "25 owner_id=1" "$(get $A '?owner_id=1')" 500
show "26 filter_key=countryCode&filter_value=DE" "$(get $A '?filter_key=countryCode&filter_value=DE')" 500
