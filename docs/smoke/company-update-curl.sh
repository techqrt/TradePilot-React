#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/companies/company/update/.
# WRITES DATA: it EDITS the owner's SMOKE test companies listed in TARGETS, then RESTORES every one to the values it had
# before (only updatedAt differs afterwards). A snapshot of each record is taken first, and the restore also runs on exit.
# Never include the owner's hand-made company or any record that is not a SMOKE test record in TARGETS.
# A case EXPECTED to be rejected that answers 200 is printed as "!!! UNEXPECTED SUCCESS" (the server must never be assumed to reject).
API=http://127.0.0.1:8000/api/v1
URL=$API/companies/company/update/
SNAP=${TP_SCRATCH:-/tmp}/update-snapshot
TARGETS=(${=TARGET_IDS:-16 18 19 24 25})      # 16: owner SALES, 18: made by MANAGER, 19: made by SALES, 24: ADMIN's own, 25: SALES' own
BASE=${BASE_ID:-19}                           # the record used for the validation and field-semantics cases
TS=$(date +%s)
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
put() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL; sleep 0.25; }
getc() { curl -s -H "Authorization: Bearer $A" "$API/companies/company/get/?company_id=$1"; }
# show <title> <response> [reject]
show() {
  echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-640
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
print(json.dumps({k:d[v] for k,v in [('company_id','companyId'),('display_name','displayName'),('entity_kind','entityKind'),('primary_domain','primaryDomain'),('country_code','countryCode'),('owner_id','ownerId'),('external_ref','externalRef')]}))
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
}
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
for id in $TARGETS; do getc $id > $SNAP-$id.json; echo "snapshot #$id: $(cat $SNAP-$id.json | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print(d['displayName'],'| kind',d['entityKind'],'| owner',d['ownerId'],'| createdBy',d['createdById'])")"; done
trap restore EXIT
LONG=$(python3 -c "print('x'*256)")
ORIG=$(cat $SNAP-$BASE.json | json "['data']['displayName']")

echo; echo "################ auth, id and body shape (expected rejections)"
show "1 no token" "$(put '' "{\"company_id\":$BASE,\"external_ref\":\"x\"}")" reject
show "2 garbage bearer" "$(put 'not.a.token' "{\"company_id\":$BASE,\"external_ref\":\"x\"}")" reject
show "3 company_id missing" "$(put $A '{"external_ref":"x"}')" reject
show "4 company_id 0" "$(put $A '{"company_id":0,"external_ref":"x"}')" reject
show "5 company_id 'abc'" "$(put $A '{"company_id":"abc","external_ref":"x"}')" reject
show "6 company_id huge" "$(put $A '{"company_id":99999999999999999999,"external_ref":"x"}')" reject
show "7 company_id 999999 (never existed)" "$(put $A '{"company_id":999999,"external_ref":"x"}')" reject
show "8 company_id 7 (a deactivated SMOKE company: must not be editable or revived)" "$(put $A '{"company_id":7,"external_ref":"x"}')" reject
show "9 body is not JSON" "$(curl -s -i --max-time 8 -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d 'not json' $URL)" reject
show "10 body is a JSON list" "$(put $A '[1,2]')" reject

echo "################ field validation on #$BASE (expected rejections; the restore undoes any that slip through)"
show "11 display_name empty" "$(put $A "{\"company_id\":$BASE,\"display_name\":\"\"}")" reject
show "12 display_name null (cannot be cleared)" "$(put $A "{\"company_id\":$BASE,\"display_name\":null}")" reject
show "13 display_name only spaces" "$(put $A "{\"company_id\":$BASE,\"display_name\":\"    \"}")" reject
show "14 display_name 256 chars" "$(put $A "{\"company_id\":$BASE,\"display_name\":\"$LONG\"}")" reject
show "15 display_name is the number 5" "$(put $A "{\"company_id\":$BASE,\"display_name\":5}")" reject
show "16 entity_kind null" "$(put $A "{\"company_id\":$BASE,\"entity_kind\":null}")" reject
show "17 entity_kind BOSS" "$(put $A "{\"company_id\":$BASE,\"entity_kind\":\"BOSS\"}")" reject
show "18 country_code USA" "$(put $A "{\"company_id\":$BASE,\"country_code\":\"USA\"}")" reject
show "19 owner_id 0" "$(put $A "{\"company_id\":$BASE,\"owner_id\":0}")" reject
show "20 owner_id 999999 (no such user)" "$(put $A "{\"company_id\":$BASE,\"owner_id\":999999}")" reject
show "21 owner_id 'abc'" "$(put $A "{\"company_id\":$BASE,\"owner_id\":\"abc\"}")" reject
show "22 primary_domain 256 chars" "$(put $A "{\"company_id\":$BASE,\"primary_domain\":\"$LONG\"}")" reject
show "23 external_ref 256 chars" "$(put $A "{\"company_id\":$BASE,\"external_ref\":\"$LONG\"}")" reject
echo "state of #$BASE after the rejection block (must still be the snapshot unless a case above says UNEXPECTED SUCCESS):"; getc $BASE | cut -c1-400; echo

echo "################ successful edits on #$BASE"
show "24 EMPTY update: only company_id" "$(put $A "{\"company_id\":$BASE}")"
show "25 ADMIN changes EVERY field + injected system fields (trim, upper-case country, ignore the system fields)" "$(put $A "{\"company_id\":$BASE,\"display_name\":\"  $ORIG-edited-$TS  \",\"entity_kind\":\"COMPANY\",\"primary_domain\":\"edited.example.com\",\"country_code\":\"gb\",\"owner_id\":3,\"external_ref\":\"EDIT-$TS\",\"identity_confidence\":99,\"merged_into_id\":1,\"created_by_id\":1}")"
show "26 PARTIAL: only external_ref (everything else must stay as in case 25)" "$(put $A "{\"company_id\":$BASE,\"external_ref\":\"EDIT2-$TS\"}")"
show "27 CLEAR with null: domain, country, owner, external_ref (name and kind untouched)" "$(put $A "{\"company_id\":$BASE,\"primary_domain\":null,\"country_code\":null,\"owner_id\":null,\"external_ref\":null}")"
show "28 set them again, then CLEAR with empty strings" "$(put $A "{\"company_id\":$BASE,\"primary_domain\":\"again.example.com\",\"country_code\":\"fr\",\"external_ref\":\"AGAIN\"}")"
show "29 empty strings for domain, country, external_ref" "$(put $A "{\"company_id\":$BASE,\"primary_domain\":\"\",\"country_code\":\"\",\"external_ref\":\"\"}")"
show "30 the SAME values again (no real change): does updatedAt move?" "$(put $A "{\"company_id\":$BASE,\"entity_kind\":\"COMPANY\"}")"
show "31 duplicate name (same as company 24's): allowed?" "$(put $A "{\"company_id\":$BASE,\"display_name\":\"$(cat $SNAP-24.json | json "['data']['displayName']")\"}")"

echo "################ who may edit"
show "32 SALES edits #24 (made and owned by ADMIN): expected 403" "$(put $S '{"company_id":24,"external_ref":"by-sales"}')" reject
show "33 SALES edits #18 (made by MANAGER, no owner): expected 403" "$(put $S '{"company_id":18,"external_ref":"by-sales"}')" reject
show "34 SALES edits #25 (SALES made it AND owns it): expected 200" "$(put $S '{"company_id":25,"external_ref":"by-sales-creator"}')"
show "35 SALES edits #16 (ADMIN made it, SALES is the OWNER): expected 200" "$(put $S '{"company_id":16,"external_ref":"by-sales-owner"}')"
show "36 MANAGER edits #25 (made by SALES): expected 200" "$(put $M '{"company_id":25,"external_ref":"by-manager"}')"
show "37 MANAGER edits #24 (made by ADMIN): expected 200" "$(put $M '{"company_id":24,"external_ref":"by-manager"}')"
show "38 SALES edits #25 and hands the ownership to the ADMIN (owner_id 1)" "$(put $S '{"company_id":25,"owner_id":1}')"
show "39 SALES edits #25 again (still its creator, no longer its owner)" "$(put $S '{"company_id":25,"external_ref":"by-sales-after-handover"}')"
echo "(the restore below puts every record back)"
