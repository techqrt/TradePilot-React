#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/profile/field/clear/ {company_id, field_key} (empty a SALES-owned profile field).
# WRITES DATA: every accepted clear (and every value set up for it) stays in the history. It writes ONLY on its own throwaway companies
# ("SMOKE-<ts> profile-clear N") and deletes all of them at the end (which hides their history). Companies that already existed are compared before and
# after (list and profiles). Created ids go to $TP_SCRATCH/created-companies.txt. A case EXPECTED to be refused that answers 200 prints
# "!!! UNEXPECTED SUCCESS". ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
CL=$API/profile/field/clear/
UP=$API/profile/field/update/
TS=$(date +%s)
TMP=${TP_SCRATCH:-/tmp}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']$3"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD "['accessToken']"); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD "['accessToken']")
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }
MID=$(curl -s -H "Authorization: Bearer $M" $API/auth/me/ | json "['data']['userId']")
SID=$(curl -s -H "Authorization: Bearer $S" $API/auth/me/ | json "['data']['userId']")

snap() { # <suffix>
  G 'companies/company/get_all/?page_num=1&limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/companies-$1.txt
  : > $TMP/profiles-$1.txt
  for id in $EXISTING; do G "profile/get/?company_id=$id" | json "['data']" >> $TMP/profiles-$1.txt; done
}
EXISTING=($(G 'companies/company/get_all/?limit=100' | python3 -c "import sys,json;print(' '.join(str(c['companyId']) for c in json.load(sys.stdin)['data']['data']))"))
claims() { G 'evidence/claim/get_all/?limit=1' | json "['data']['totalCount']"; }
snap before; echo "before: ${#EXISTING} companies, $(claims) claims"

COMPANIES=()
mkco() { # <token> <label> <extra json> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "{\"display_name\":\"SMOKE-$TS profile-clear $2\"${3:+,$3}}" $API/companies/company/create/); sleep 0.3
  NEW=$(echo "$r" | json "['data']['companyId']"); [[ -z "$NEW" || "$NEW" = None ]] && { echo "!!! could not create $2: $r" | cut -c1-300; return 1; }
  COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $2 (throwaway for the profile clear tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $2"
}
sweep() { for id in $COMPANIES; do r=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$id"); [[ $r = 200 ]] && echo "deleted throwaway company #$id"; done; }

body() { print -r -- "{\"company_id\":$1,\"field_key\":\"internal.$2\"}"; }
seed() { # <company> <field> <json value>
  local r; r=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" --data-binary "{\"company_id\":$1,\"field_key\":\"internal.$2\",\"value\":$3}" $UP); sleep 0.2
  [[ $r = 200 ]] || echo "!!! could not set $2 on #$1: HTTP $r"
}
# c <title> <token> <json body> [reject]   -> prints status, message, errors and the returned field
c() {
  local -a hdr; [[ -n "$2" ]] && hdr=(-H "Authorization: Bearer $2")
  local r; r=$(curl -s -w '\n%{http_code}' --max-time 8 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" --data-binary "$3" $CL); sleep 0.25
  echo "## $1"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:300]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'fieldKey' in x:
  print('HTTP',c,d.get('message'),'|',x.get('fieldKey'),'value=',json.dumps(x.get('value'),ensure_ascii=False),'status=',x.get('verificationStatus'),'conf=',x.get('confidence'),'claims=',x.get('claimCount'),'conflict=',x.get('hasConflict'),'restricted=',x.get('hasRestrictedEvidence'),'verified=',x.get('lastVerifiedAt'),'gaps=',x.get('openGaps'))
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
  [[ "$4" = reject && "${r##*$'\n'}" = 2* ]] && echo "!!! UNEXPECTED SUCCESS: this clear was expected to be refused"
}
field() { G "profile/get/?company_id=$1" | python3 -c "
import sys,json
d=json.load(sys.stdin)
for m in d['data']['modules']:
  for f in m['fields']:
    if f['fieldKey']=='internal.$2': print({k:f[k] for k in ('value','verificationStatus','confidence','claimCount','hasConflict','lastVerifiedAt','openGaps')})
"; }
history() { G "evidence/claim/get_all/?company_id=$1&field_key=internal.$2&limit=100" | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print(d['totalCount'],'claims:',[(c.get('claimId'),c.get('value'),'superseded by',c.get('supersededById'),c.get('verificationStatus'),c.get('sourceType')) for c in d['data']])"; }

echo; echo "################ setup"
mkco $M "A MANAGER created and owns" "\"owner_id\":$MID" || { sweep; exit 2; }; A=$NEW
mkco $S "B SALES created and owns" "\"owner_id\":$SID" || { sweep; exit 2; }; B=$NEW
mkco $M "C MANAGER created, SALES owns" "\"owner_id\":$SID" || { sweep; exit 2; }; C=$NEW
mkco $S "D SALES created, MANAGER owns" "\"owner_id\":$MID" || { sweep; exit 2; }; D=$NEW
mkco $M "E deleted before the clear" "\"owner_id\":$MID" || { sweep; exit 2; }; E=$NEW
seed $A po_status '"PO expected"'; seed $A negotiation_status '"Waiting for samples"'; seed $A opportunity_value 125000.5
seed $A repeat_order_potential '"for the query string case"'; seed $A opportunity_probability 0; seed $A expected_order_date '"2027-03-15"'; seed $A customer_status '"Prospect"'
for id in $B $C $D $E; do seed $id po_status '"value to clear"'; done
seed $B negotiation_status '"for the manager"'
echo "delete E: $(curl -s -w ' HTTP %{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$E")"
updatedBefore=$(G "companies/company/get/?company_id=$A" | json "['data']['updatedAt']")

echo; echo "################ shape and access (aimed at A=#$A PO Status, which HAS a value; all must be refused)"
c "1 no token" "" "$(body $A po_status)" reject
c "2 garbage bearer" "not.a.token" "$(body $A po_status)" reject
for method in POST PATCH GET DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "$(body $A po_status)" $CL)"; done
c "4 empty body" $M "{}" reject
c "5 field_key missing" $M "{\"company_id\":$A}" reject
c "6 company_id missing" $M "{\"field_key\":\"internal.po_status\"}" reject
c "7 field_key empty" $M "{\"company_id\":$A,\"field_key\":\"\"}" reject
c "8 field_key null" $M "{\"company_id\":$A,\"field_key\":null}" reject
c "9 field_key unknown" $M "{\"company_id\":$A,\"field_key\":\"internal.no_such_field\"}" reject
c "10 field_key too long" $M "{\"company_id\":$A,\"field_key\":\"$(printf 'k%.0s' {1..300})\"}" reject
c "11 field_key is a list" $M "{\"company_id\":$A,\"field_key\":[\"internal.po_status\"]}" reject
c "12 company_id abc" $M "{\"company_id\":\"abc\",\"field_key\":\"internal.po_status\"}" reject
c "13 company_id 0" $M "$(body 0 po_status)" reject
c "14 company_id never existed" $M "$(body 999999 po_status)" reject
c "15 company_id huge" $M "$(body 99999999999999999999 po_status)" reject
c "16 company_id null" $M "$(body null po_status)" reject
c "17 deleted company E" $M "$(body $E po_status)" reject
c "18 body is a list" $M "[$(body $A po_status)]" reject
c "19 broken JSON" $M "{\"company_id\":$A," reject
c "20 empty text body" $M "" reject
echo "## 20b query string, no body, observing (the server ACCEPTS it and clears the field): HTTP $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "Authorization: Bearer $M" "$CL?company_id=$A&field_key=internal.repeat_order_potential")"
echo "after the refused requests, A's PO Status: $(field $A po_status)"

echo; echo "################ which fields (A)"
ftype() { G "dictionary/field/get_all/?limit=1&owner_type=$1" | json "['data']['data'][0]['fieldKey']"; }
for o in RESEARCH DERIVED SYSTEM; do k=$(ftype $o); c "21 a $o field ($k), empty: expected 403" $M "{\"company_id\":$A,\"field_key\":\"$k\"}" reject; done
c "22 Sales Owner (it has a value: the owner's name)" $M "$(body $A sales_owner)" reject
echo "A owner after 22: $(G "companies/company/get/?company_id=$A" | json "['data']['ownerId']") (was $MID)"
c "23 a field that never had a value: expected 409" $M "$(body $A first_order_value)" reject

echo; echo "################ who may clear (SALES token)"
c "24 SALES on A (not creator, not owner), field with a value: expected 403" $S "$(body $A po_status)" reject
c "25 SALES on A, empty field: 403 or 409, observing the order" $S "$(body $A first_order_value)" reject
echo "A's PO Status after SALES tries: $(field $A po_status)"
c "26 SALES on B (creator and owner)" $S "$(body $B po_status)"
c "27 SALES on C (owner only)" $S "$(body $C po_status)"
c "28 SALES on D (creator only)" $S "$(body $D po_status)"
c "29 MANAGER on B (neither)" $M "$(body $B negotiation_status)"

echo; echo "################ clearing each type (A)"
echo "PO Status before: $(field $A po_status)"
c "30 TEXT" $M "$(body $A po_status)"
echo "profile/get afterwards: $(field $A po_status)"
echo "history: $(history $A po_status)"
c "31 the same field again: expected 409" $M "$(body $A po_status)" reject
echo "history after the refused repeat: $(history $A po_status | cut -c1-12)"
c "32 DECIMAL" $M "$(body $A opportunity_value)"
c "33 NUMBER holding zero" $M "$(body $A opportunity_probability)"
c "34 DATE" $M "$(body $A expected_order_date)"
c "35 extra keys, observing (a value, a status, a user)" $M "{\"company_id\":$A,\"field_key\":\"internal.customer_status\",\"value\":\"must not be stored\",\"verification_status\":\"VERIFIED\",\"created_by_id\":1}"
echo "customer status afterwards: $(field $A customer_status)"
c "36 company_id as text, observing" $M "{\"company_id\":\"$A\",\"field_key\":\"internal.negotiation_status\"}"
echo "negotiation status afterwards: $(field $A negotiation_status)"

echo; echo "################ set again after clearing, then clear again"
seed $A po_status '"second value"'
echo "after set: $(field $A po_status)"
c "37 clear the new value" $M "$(body $A po_status)"
echo "history: $(history $A po_status)"
echo "## 38 update with value null is still refused: $(curl -s -w ' HTTP %{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"company_id\":$A,\"field_key\":\"internal.po_status\",\"value\":null}" $UP | cut -c1-200)"

echo; echo "################ afterwards"
echo "company updatedAt: before $updatedBefore  after $(G "companies/company/get/?company_id=$A" | json "['data']['updatedAt']")"
G "profile/get/?company_id=$A" | python3 -c "
import sys,json
d=json.load(sys.stdin)['data']
fs=[f for m in d['modules'] for f in m['fields'] if f['fieldKey'].startswith('internal.') and f['ownerType']=='SALES']
print('company gaps:',d.get('companyGaps'))
for f in fs: print(' ',f['fieldKey'],json.dumps(f['value']),f['verificationStatus'],'claims',f['claimCount'])
"

echo; echo "################ cleanup"
sweep
echo "claims visible now: $(claims)"
c "39 clear on deleted A" $M "$(body $A sales_owner)" reject
snap after
for kind in companies profiles; do
  cmp -s $TMP/$kind-before.txt $TMP/$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! pre-existing $kind differ from before"
done
