#!/bin/zsh
# Backend-only smoke test for POST /api/v1/companies/company/create/.
# WRITES DATA: the cases marked CREATES make real companies (named SMOKE-<ts>-create-*), about 4 of them. The owner chose to
# KEEP them active. Never run this without the owner's go-ahead. Every id that comes back is printed as "CREATED <id>" and
# appended to $TP_SCRATCH/created-companies.txt. A case that is EXPECTED to be rejected but answers 201 is printed as
# "!!! UNEXPECTED CREATE" because the server must never be assumed to reject.
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/company/create/
TS=$(date +%s)
LOG=${TP_SCRATCH:-/tmp}/created-companies.txt
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
post() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL; }
# show <title> <response> [expect: reject|create]
show() {
  echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-700
  local id; id=$(echo "$2" | tail -1 | json "['data']['companyId']")
  if [ -n "$id" ] && [ "$id" != "None" ]; then
    echo "CREATED $id"; echo "$id $(date -u +%FT%TZ) $1" >> $LOG
    [ "$3" = reject ] && echo "!!! UNEXPECTED CREATE: this case was expected to be rejected"
  fi
  echo
}

A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
ME=$(curl -s -H "Authorization: Bearer $S" $API/auth/me/ | json "['data']['userId']")
LONG=$(python3 -c "print('x'*256)")

echo "################ rejections (nothing should be created)"
show "1 no token" "$(post '' '{"display_name":"x"}')" reject
show "2 garbage bearer" "$(post 'not.a.token' '{"display_name":"x"}')" reject
show "3 empty body {}" "$(post $A '{}')" reject
show "4 display_name missing, other fields present" "$(post $A '{"primary_domain":"a.com"}')" reject
show "5 display_name empty string" "$(post $A '{"display_name":""}')" reject
show "6 display_name null" "$(post $A '{"display_name":null}')" reject
show "7 display_name number 5" "$(post $A '{"display_name":5}')" reject
show "8 display_name 256 chars" "$(post $A "{\"display_name\":\"$LONG\"}")" reject
show "9 entity_kind BOSS" "$(post $A '{"display_name":"SMOKE-reject","entity_kind":"BOSS"}')" reject
show "10 entity_kind lowercase company" "$(post $A '{"display_name":"SMOKE-reject","entity_kind":"company"}')" reject
show "11 country_code USA" "$(post $A '{"display_name":"SMOKE-reject","country_code":"USA"}')" reject
show "12 country_code U1" "$(post $A '{"display_name":"SMOKE-reject","country_code":"U1"}')" reject
show "13 owner_id 0" "$(post $A '{"display_name":"SMOKE-reject","owner_id":0}')" reject
show "14 owner_id 999999 (no such user)" "$(post $A '{"display_name":"SMOKE-reject","owner_id":999999}')" reject
show "15 owner_id 'abc'" "$(post $A '{"display_name":"SMOKE-reject","owner_id":"abc"}')" reject
show "16 primary_domain 256 chars" "$(post $A "{\"display_name\":\"SMOKE-reject\",\"primary_domain\":\"$LONG\"}")" reject
show "17 external_ref 256 chars" "$(post $A "{\"display_name\":\"SMOKE-reject\",\"external_ref\":\"$LONG\"}")" reject
show "18 body is not JSON" "$(curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d 'not json' $URL)" reject
show "19 body is a JSON list" "$(post $A '[1,2]')" reject
show "20 display_name only spaces" "$(post $A '{"display_name":"     "}')" reject

echo "################ CREATES"
NAME_A="SMOKE-$TS-create-A"
show "21 CREATES ADMIN, all fields, lowercase country 'de', plus injected system fields" "$(post $A "{\"display_name\":\"  $NAME_A  \",\"entity_kind\":\"BRAND\",\"primary_domain\":\"smoke-a.example.com\",\"country_code\":\"de\",\"owner_id\":$ME,\"external_ref\":\"REF-$TS\",\"identity_confidence\":99,\"merged_into_id\":1,\"created_by_id\":3,\"company_id\":12345}")"
show "22 CREATES SALES, name only" "$(post $S "{\"display_name\":\"SMOKE-$TS-create-B\"}")"
show "23 CREATES MANAGER, SAME name as case 21 (is a duplicate name a 409?)" "$(post $M "{\"display_name\":\"$NAME_A\"}")"
show "24 CREATES SALES, explicit nulls and empty strings for the optional fields" "$(post $S "{\"display_name\":\"SMOKE-$TS-create-C\",\"entity_kind\":null,\"primary_domain\":null,\"country_code\":\"\",\"owner_id\":null,\"external_ref\":null}")"
echo "created ids are in $LOG"
