#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/companies/contact/update/.
# WRITES DATA: it EDITS the owner's SMOKE test contacts in TARGETS (made by the contact-create tests in the SMOKE companies #26
# and #27), then RESTORES every one to the values it had before (only updatedAt differs afterwards). A snapshot of each record is
# taken first and the restore also runs on exit. NEVER put the owner's company-14 contacts (#1 to #12) or anything hand-made in TARGETS.
# A case EXPECTED to be rejected that answers 200 prints "!!! UNEXPECTED SUCCESS" (the server must never be assumed to reject).
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/contact/update/
SNAP=${TP_SCRATCH:-/tmp}/contact-snapshot
TARGETS=(${=TARGET_IDS:-15 16 17 18})   # 15: ADMIN-made in company 26 (every field), 16: SALES-made in 26 (name only), 17: ADMIN-made in 27 (SALES owns 27), 18: SALES-made in 27 (Do not contact)
UNTOUCHED=(${=WATCH_IDS:-19 20})            # only checked to be UNTOUCHED at the end (19 holds the email used for the duplicate test)
BASE=${BASE_ID:-15}
DUP_EMAIL_OWNER=${DUP_ID:-19}
TS=$(date +%s)
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
put() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL; sleep 0.25; }
getc() { curl -s -H "Authorization: Bearer $A" "$API/companies/contact/get/?contact_id=$1"; }
show() {
  echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-720
  [ "$3" = reject ] && echo "$2" | head -1 | grep -q ' 200 ' && echo "!!! UNEXPECTED SUCCESS: this case was expected to be rejected"
  echo
}
restore() {
  [ -z "$A" ] && return
  echo "################ RESTORE"
  for id in $TARGETS; do
    [ -f $SNAP-$id.json ] || continue
    body=$(python3 - $SNAP-$id.json <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))['data']
keys=[('contact_id','contactId'),('full_name','fullName'),('job_title','jobTitle'),('seniority','seniority'),('department','department'),('buying_role','buyingRole'),('influence_level','influenceLevel'),('email','email'),('phone','phone'),('linkedin_url','linkedinUrl'),('preferred_channel','preferredChannel'),('external_ref','externalRef'),('do_not_contact','doNotContact')]
print(json.dumps({k:d[v] for k,v in keys}))
PY
)
    curl -s -o /dev/null -w "restore #$id -> HTTP %{http_code}\n" -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d "$body" $URL; sleep 0.25
    python3 - $SNAP-$id.json <(getc $id) <<'PY'
import json,sys
b=json.load(open(sys.argv[1]))['data']; a=json.load(open(sys.argv[2]))['data']
diff={k:(b[k],a[k]) for k in b if b[k]!=a[k] and k!='updatedAt'}
print('   identical to the snapshot except updatedAt' if not diff else f'   !!! NOT RESTORED: {diff}')
PY
  done
  for id in $UNTOUCHED; do
    python3 - $SNAP-$id.json <(getc $id) <<'PY'
import json,sys
b=json.load(open(sys.argv[1]))['data']; a=json.load(open(sys.argv[2]))['data']
print('   watch #%s untouched: %s' % (b['contactId'], 'yes' if b==a else '!!! CHANGED'))
PY
  done
}
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
for id in $TARGETS $UNTOUCHED; do getc $id > $SNAP-$id.json; done
for id in $TARGETS; do echo "snapshot #$id: $(cat $SNAP-$id.json | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print(repr(d['fullName']),'| company',d['companyId'],'| createdBy',d['createdById'],'| email',d['email'],'| dnc',d['doNotContact'])")"; done
trap restore EXIT
LONG=$(python3 -c "print('x'*256)")
ORIG=$(cat $SNAP-$BASE.json | json "['data']['fullName']")
OTHER_EMAIL=$(cat $SNAP-$DUP_EMAIL_OWNER.json | json "['data']['email']")
B="\"contact_id\":$BASE"

echo; echo "################ auth, id and body shape (expected rejections)"
show "1 no token" "$(put '' "{$B,\"phone\":\"1\"}")" reject
show "2 garbage bearer" "$(put 'not.a.token' "{$B,\"phone\":\"1\"}")" reject
show "3 contact_id missing" "$(put $A '{"phone":"1"}')" reject
show "4 contact_id 0" "$(put $A '{"contact_id":0,"phone":"1"}')" reject
show "5 contact_id 'abc'" "$(put $A '{"contact_id":"abc","phone":"1"}')" reject
show "6 contact_id huge" "$(put $A '{"contact_id":99999999999999999999,"phone":"1"}')" reject
show "7 contact_id 999999 (never existed)" "$(put $A '{"contact_id":999999,"phone":"1"}')" reject
show "8 body is not JSON" "$(curl -s -i --max-time 8 -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d 'not json' $URL)" reject
show "9 body is a JSON list" "$(put $A '[1,2]')" reject
show "10 EMPTY update: only contact_id" "$(put $A "{$B}")" reject

echo "################ field validation on #$BASE (expected rejections; the restore undoes any that slip through)"
show "11 full_name empty" "$(put $A "{$B,\"full_name\":\"\"}")" reject
show "12 full_name null" "$(put $A "{$B,\"full_name\":null}")" reject
show "13 full_name only spaces" "$(put $A "{$B,\"full_name\":\"    \"}")" reject
show "14 full_name 256 chars" "$(put $A "{$B,\"full_name\":\"$LONG\"}")" reject
show "15 full_name is the number 5" "$(put $A "{$B,\"full_name\":5}")" reject
show "16 email 'not-an-email'" "$(put $A "{$B,\"email\":\"not-an-email\"}")" reject
show "17 email with a space" "$(put $A "{$B,\"email\":\"a b@example.com\"}")" reject
show "18 email 255 chars" "$(put $A "{$B,\"email\":\"$(python3 -c "print('a'*243+'@example.com')")\"}")" reject
show "19 email already used by contact #$DUP_EMAIL_OWNER of the SAME company, other capitals: expected 409" "$(put $A "{$B,\"email\":\"$(echo $OTHER_EMAIL | tr 'a-z' 'A-Z')\"}")" reject
show "20 linkedin_url 'not a url'" "$(put $A "{$B,\"linkedin_url\":\"not a url\"}")" reject
show "21 linkedin_url 'javascript:alert(1)'" "$(put $A "{$B,\"linkedin_url\":\"javascript:alert(1)\"}")" reject
show "22 linkedin_url 501 chars" "$(put $A "{$B,\"linkedin_url\":\"https://www.linkedin.com/in/$(python3 -c "print('a'*480)")\"}")" reject
show "23 seniority BOSS" "$(put $A "{$B,\"seniority\":\"BOSS\"}")" reject
show "24 department 'sales'" "$(put $A "{$B,\"department\":\"sales\"}")" reject
show "25 buying_role 'x'" "$(put $A "{$B,\"buying_role\":\"x\"}")" reject
show "26 influence_level 'HUGE'" "$(put $A "{$B,\"influence_level\":\"HUGE\"}")" reject
show "27 preferred_channel 'PIGEON'" "$(put $A "{$B,\"preferred_channel\":\"PIGEON\"}")" reject
show "28 phone 51 chars" "$(put $A "{$B,\"phone\":\"$(python3 -c "print('1'*51)")\"}")" reject
show "29 job_title 256 chars" "$(put $A "{$B,\"job_title\":\"$LONG\"}")" reject
show "30 external_ref 256 chars" "$(put $A "{$B,\"external_ref\":\"$LONG\"}")" reject
show "31 do_not_contact 'abc'" "$(put $A "{$B,\"do_not_contact\":\"abc\"}")" reject
show "32 do_not_contact null (a boolean cannot be cleared)" "$(put $A "{$B,\"do_not_contact\":null}")" reject
show "33 do_not_contact the text 'yes'" "$(put $A "{$B,\"do_not_contact\":\"yes\"}")" reject
echo "state of #$BASE after the rejection block (must still be the snapshot unless a case above says UNEXPECTED SUCCESS):"; getc $BASE | cut -c1-520; echo

echo "################ successful edits on #$BASE"
show "34 ADMIN changes EVERY field + injected system fields and a company move (company_id 27); mixed-case email; padded text" "$(put $A "{$B,\"full_name\":\"  $ORIG-edited-$TS  \",\"job_title\":\" Edited Title \",\"seniority\":\"DIRECTOR\",\"department\":\"QUALITY\",\"buying_role\":\"FINAL_APPROVER\",\"influence_level\":\"LOW\",\"email\":\" Edited.$TS@Example.com \",\"phone\":\"+44 20 7946 0000\",\"linkedin_url\":\"https://www.linkedin.com/in/edited-$TS\",\"preferred_channel\":\"CALL\",\"external_ref\":\"EDIT-$TS\",\"do_not_contact\":true,\"company_id\":27,\"data_origin\":\"IMPORT\",\"verification_status\":\"VERIFIED\",\"confidence\":99,\"created_by_id\":3}")"
show "35 PARTIAL: only phone (everything else must stay as in case 34)" "$(put $A "{$B,\"phone\":\"+44 20 7946 1111\"}")"
show "36 the SAME email as now (no change): must NOT be a 409 against itself" "$(put $A "{$B,\"email\":\"EDITED.$TS@example.com\"}")"
show "37 CLEAR with null: every nullable field (name and Do-not-contact untouched)" "$(put $A "{$B,\"job_title\":null,\"seniority\":null,\"department\":null,\"buying_role\":null,\"influence_level\":null,\"email\":null,\"phone\":null,\"linkedin_url\":null,\"preferred_channel\":null,\"external_ref\":null}")"
show "38 set text fields again, then in 39 clear them with empty strings" "$(put $A "{$B,\"job_title\":\"Again\",\"email\":\"again.$TS@example.com\",\"phone\":\"123\",\"linkedin_url\":\"https://www.linkedin.com/in/again\",\"external_ref\":\"AGAIN\"}")"
show "39 empty strings for job_title, email, phone, linkedin_url, external_ref" "$(put $A "{$B,\"job_title\":\"\",\"email\":\"\",\"phone\":\"\",\"linkedin_url\":\"\",\"external_ref\":\"\"}")"
show "40 enum cleared with an empty string (seniority '')" "$(put $A "{$B,\"seniority\":\"\"}")"
show "41 do_not_contact back to false" "$(put $A "{$B,\"do_not_contact\":false}")"
show "42 the SAME values again (no real change): does updatedAt move?" "$(put $A "{$B,\"do_not_contact\":false}")"
show "43 duplicate full name of #16 (allowed?)" "$(put $A "{$B,\"full_name\":\"$(cat $SNAP-16.json | json "['data']['fullName']")\"}")"

echo "################ who may edit"
show "44 SALES edits #15 (ADMIN added it, ADMIN owns company 26): expected 403" "$(put $S '{"contact_id":15,"external_ref":"by-sales"}')" reject
show "45 SALES edits #16 (SALES added it; ADMIN owns the company): expected 200" "$(put $S '{"contact_id":16,"external_ref":"by-sales-creator"}')"
show "46 SALES edits #17 (ADMIN added it; SALES owns company 27): expected 200" "$(put $S '{"contact_id":17,"external_ref":"by-sales-company-owner"}')"
show "47 MANAGER edits #15 (ADMIN added it): expected 200" "$(put $M '{"contact_id":15,"external_ref":"by-manager"}')"
show "48 MANAGER edits #18 (SALES added it): expected 200" "$(put $M '{"contact_id":18,"external_ref":"by-manager"}')"
show "49 ADMIN edits #18 and unticks Do not contact" "$(put $A '{"contact_id":18,"do_not_contact":false}')"
show "50 SALES edits #18 (added it) and ticks Do not contact again" "$(put $S '{"contact_id":18,"do_not_contact":true}')"
show "51 SALES tries to move #16 to company 26 -> 27 via company_id only plus a phone" "$(put $S '{"contact_id":16,"company_id":27,"phone":"moved?"}')"
echo "(the restore below puts every record back)"
