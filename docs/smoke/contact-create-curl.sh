#!/bin/zsh
# Backend-only smoke test for POST /api/v1/companies/contact/create/.
# WRITES DATA: the cases marked CREATES make real contacts ("SMOKE Contact ...") in the SMOKE companies #26 and #27 (NOT in company 14,
# whose 12 contacts other suites count). The owner chose to KEEP them active. Every id that comes back is printed as "CREATED <id>" and
# appended to $TP_SCRATCH/created-contacts.txt. A case that is EXPECTED to be rejected but answers 201 prints "!!! UNEXPECTED CREATE":
# the server must never be assumed to reject (a number was once accepted as a name).
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/contact/create/
C1=${COMPANY_A:-26}; C2=${COMPANY_B:-27}
TS=$(date +%s)
LOG=${TP_SCRATCH:-/tmp}/created-contacts.txt
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
post() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL; sleep 0.25; }
show() {
  echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-760
  local id; id=$(echo "$2" | tail -1 | json "['data']['contactId']")
  if [ -n "$id" ] && [ "$id" != "None" ]; then
    echo "CREATED $id"; echo "$id $(date -u +%FT%TZ) $1" >> $LOG
    [ "$3" = reject ] && echo "!!! UNEXPECTED CREATE: this case was expected to be rejected"
  fi
  echo
}
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
LONG=$(python3 -c "print('x'*256)")
OK="\"company_id\":$C1,\"full_name\":\"SMOKE Reject\""

echo "################ rejections (nothing should be created)"
show "1 no token" "$(post '' "{$OK}")" reject
show "2 garbage bearer" "$(post 'not.a.token' "{$OK}")" reject
show "3 empty body {}" "$(post $A '{}')" reject
show "4 company_id missing" "$(post $A '{"full_name":"SMOKE Reject"}')" reject
show "5 full_name missing" "$(post $A "{\"company_id\":$C1}")" reject
show "6 company_id 0" "$(post $A '{"company_id":0,"full_name":"SMOKE Reject"}')" reject
show "7 company_id 'abc'" "$(post $A '{"company_id":"abc","full_name":"SMOKE Reject"}')" reject
show "8 company_id 999999 (never existed)" "$(post $A '{"company_id":999999,"full_name":"SMOKE Reject"}')" reject
show "9 company_id 7 (a deactivated company)" "$(post $A '{"company_id":7,"full_name":"SMOKE Reject"}')" reject
show "10 full_name empty" "$(post $A "{\"company_id\":$C1,\"full_name\":\"\"}")" reject
show "11 full_name null" "$(post $A "{\"company_id\":$C1,\"full_name\":null}")" reject
show "12 full_name only spaces" "$(post $A "{\"company_id\":$C1,\"full_name\":\"     \"}")" reject
show "13 full_name 256 chars" "$(post $A "{\"company_id\":$C1,\"full_name\":\"$LONG\"}")" reject
show "14 full_name is the number 5" "$(post $A "{\"company_id\":$C1,\"full_name\":5}")" reject
show "15 email 'not-an-email'" "$(post $A "{$OK,\"email\":\"not-an-email\"}")" reject
show "16 email with a space inside" "$(post $A "{$OK,\"email\":\"a b@example.com\"}")" reject
show "17 email 255 chars" "$(post $A "{$OK,\"email\":\"$(python3 -c "print('a'*243+'@example.com')")\"}")" reject
show "18 linkedin_url 'not a url'" "$(post $A "{$OK,\"linkedin_url\":\"not a url\"}")" reject
show "19 linkedin_url 'javascript:alert(1)'" "$(post $A "{$OK,\"linkedin_url\":\"javascript:alert(1)\"}")" reject
show "20 linkedin_url 501 chars" "$(post $A "{$OK,\"linkedin_url\":\"https://www.linkedin.com/in/$(python3 -c "print('a'*480)")\"}")" reject
show "21 seniority BOSS" "$(post $A "{$OK,\"seniority\":\"BOSS\"}")" reject
show "22 department 'sales'" "$(post $A "{$OK,\"department\":\"sales\"}")" reject
show "23 buying_role 'x'" "$(post $A "{$OK,\"buying_role\":\"x\"}")" reject
show "24 influence_level 'HUGE'" "$(post $A "{$OK,\"influence_level\":\"HUGE\"}")" reject
show "25 preferred_channel 'PIGEON'" "$(post $A "{$OK,\"preferred_channel\":\"PIGEON\"}")" reject
show "26 phone 51 chars" "$(post $A "{$OK,\"phone\":\"$(python3 -c "print('1'*51)")\"}")" reject
show "27 job_title 256 chars" "$(post $A "{$OK,\"job_title\":\"$LONG\"}")" reject
show "28 external_ref 256 chars" "$(post $A "{$OK,\"external_ref\":\"$LONG\"}")" reject
show "29 do_not_contact 'abc'" "$(post $A "{$OK,\"do_not_contact\":\"abc\"}")" reject
show "30 do_not_contact the text 'yes'" "$(post $A "{$OK,\"do_not_contact\":\"yes\"}")" reject
show "31 body is not JSON" "$(curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d 'not json' $URL)" reject
show "32 body is a JSON list" "$(post $A '[1,2]')" reject

echo "################ CREATES"
E1="smoke.full.$TS@Example.com"
show "33 CREATES ADMIN, every field, mixed-case email, injected system fields (data_origin, verification_status, confidence, created_by_id)" "$(post $A "{\"company_id\":$C1,\"full_name\":\"  SMOKE Contact $TS Full  \",\"job_title\":\"Head of Sourcing\",\"seniority\":\"VP\",\"department\":\"SOURCING\",\"buying_role\":\"ECONOMIC_BUYER\",\"influence_level\":\"HIGH\",\"email\":\"$E1\",\"phone\":\"+1 555 0199\",\"linkedin_url\":\"https://www.linkedin.com/in/smoke-contact-$TS\",\"preferred_channel\":\"EMAIL\",\"external_ref\":\"CREF-$TS\",\"do_not_contact\":false,\"data_origin\":\"IMPORT\",\"verification_status\":\"VERIFIED\",\"confidence\":99,\"created_by_id\":3,\"contact_id\":12345}")"
show "34 CREATES SALES, name only, into ADMIN's company (is any role allowed?)" "$(post $S "{\"company_id\":$C1,\"full_name\":\"SMOKE Contact $TS Name Only\"}")"
show "35 MANAGER, SAME email as case 33 but different capitals, SAME company: expected 409" "$(post $M "{\"company_id\":$C1,\"full_name\":\"SMOKE Contact $TS Dup Email\",\"email\":\"SMOKE.FULL.$TS@example.com\"}")" reject
show "36 CREATES the SAME email in ANOTHER company (#$C2): allowed?" "$(post $A "{\"company_id\":$C2,\"full_name\":\"SMOKE Contact $TS Other Company\",\"email\":\"$E1\"}")"
show "37 CREATES explicit nulls and empty strings, do_not_contact true" "$(post $S "{\"company_id\":$C2,\"full_name\":\"SMOKE Contact $TS Nulls\",\"job_title\":null,\"seniority\":null,\"department\":null,\"buying_role\":null,\"influence_level\":null,\"email\":\"\",\"phone\":null,\"linkedin_url\":\"\",\"preferred_channel\":null,\"external_ref\":null,\"do_not_contact\":true}")"
show "38 CREATES email with surrounding spaces (trimmed?) and the SAME full name as case 33 in the same company (duplicate name allowed?)" "$(post $A "{\"company_id\":$C1,\"full_name\":\"SMOKE Contact $TS Full\",\"email\":\"  smoke.spaces.$TS@example.com  \"}")"
show "39 two contacts WITHOUT an email in one company (a missing email must not collide)" "$(post $A "{\"company_id\":$C1,\"full_name\":\"SMOKE Contact $TS No Email\"}")"
echo "created ids are in $LOG"
