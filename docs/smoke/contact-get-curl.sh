#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/companies/contact/get/. Only GET requests are sent.
# CONTACT_ID (optional): the id of an ACTIVE contact, to also run the happy-path and `values` cases.
# Without it only the no-data cases run (auth, validation, 404).
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/contact/get/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 "${hdr[@]}" "$URL$2"; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${3:-500}; echo; }

A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
show "1 no token" "$(get '' '?contact_id=1')"
show "2 garbage bearer" "$(get 'not.a.token' '?contact_id=1')" 200
show "3 contact_id missing" "$(get $A '')"
show "4 contact_id=abc" "$(get $A '?contact_id=abc')"
show "5 contact_id=0" "$(get $A '?contact_id=0')"
show "6 contact_id=-1" "$(get $A '?contact_id=-1')"
show "7 contact_id=1.5" "$(get $A '?contact_id=1.5')"
show "8 contact_id=1 OR 1=1" "$(get $A '?contact_id=1%20OR%201=1')"
show "9 contact_id=99999999999999999999 (huge)" "$(get $A '?contact_id=99999999999999999999')"
show "10 contact_id=999999 (never existed)" "$(get $A '?contact_id=999999')"
show "11 MANAGER, nonexistent id" "$(get $M '?contact_id=999999')"
show "12 SALES, nonexistent id" "$(get $S '?contact_id=999999')"
show "13 nonexistent id + values=nonsense (which error wins?)" "$(get $A '?contact_id=999999&values=nonsense')"
show "14 contact_id repeated (?contact_id=999999&contact_id=1)" "$(get $A '?contact_id=999999&contact_id=1')"
if [ -n "$CONTACT_ID" ]; then
  echo "=============== with an ACTIVE contact: $CONTACT_ID ==============="
  show "15 ADMIN" "$(get $A "?contact_id=$CONTACT_ID")" 900
  show "16 MANAGER" "$(get $M "?contact_id=$CONTACT_ID")" 300
  show "17 SALES" "$(get $S "?contact_id=$CONTACT_ID")" 300
  show "18 values=contactId,fullName" "$(get $A "?contact_id=$CONTACT_ID&values=contactId,fullName")"
  show "19 values=nonsense" "$(get $A "?contact_id=$CONTACT_ID&values=nonsense")"
  show "20 values=fullName,nonsense" "$(get $A "?contact_id=$CONTACT_ID&values=fullName,nonsense")"
fi
