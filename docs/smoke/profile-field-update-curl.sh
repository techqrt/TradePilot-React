#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/profile/field/update/ {company_id, field_key, value} (set a SALES-owned profile field).
# WRITES DATA: every accepted value becomes a USER_PROVIDED claim that stays as history. It writes ONLY on its own throwaway companies
# ("SMOKE-<ts> profile-update N") and deletes all of them at the end (which hides their claims). Companies that already existed are compared before and
# after (list and profiles). Created ids go to $TP_SCRATCH/created-companies.txt. A case EXPECTED to be refused that answers 200 prints
# "!!! UNEXPECTED SUCCESS". NaN / Infinity are deliberately NOT sent (a stored one could break reads). ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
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
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "{\"display_name\":\"SMOKE-$TS profile-update $2\"${3:+,$3}}" $API/companies/company/create/); sleep 0.3
  NEW=$(echo "$r" | json "['data']['companyId']"); [[ -z "$NEW" || "$NEW" = None ]] && { echo "!!! could not create $2: $r" | cut -c1-300; return 1; }
  COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $2 (throwaway for the profile update tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $2"
}
sweep() { for id in $COMPANIES; do r=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$id"); [[ $r = 200 ]] && echo "deleted throwaway company #$id"; done; }

# u <title> <token> <json body> [reject]   -> prints status, message, errors and the returned field
u() {
  local -a hdr; [[ -n "$2" ]] && hdr=(-H "Authorization: Bearer $2")
  local r; r=$(curl -s -w '\n%{http_code}' --max-time 8 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" --data-binary "$3" $UP); sleep 0.25
  echo "## $1"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:300]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'fieldKey' in x:
  v=json.dumps(x.get('value'),ensure_ascii=False); v=v if len(v)<90 else v[:60]+'… (%d chars)'%len(x.get('value'))
  print('HTTP',c,d.get('message'),'| value=',v,'type=',type(x.get('value')).__name__,'status=',x.get('verificationStatus'),'conf=',x.get('confidence'),'claims=',x.get('claimCount'),'conflict=',x.get('hasConflict'),'verified=',x.get('lastVerifiedAt'))
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
  [[ "$4" = reject && "${r##*$'\n'}" = 2* ]] && echo "!!! UNEXPECTED SUCCESS: this update was expected to be refused"
}
body() { print -r -- "{\"company_id\":$1,\"field_key\":\"internal.$2\",\"value\":$3}"; }
field() { G "profile/get/?company_id=$1" | python3 -c "
import sys,json
d=json.load(sys.stdin)
for m in d['data']['modules']:
  for f in m['fields']:
    if f['fieldKey']=='internal.$2': print({k:f[k] for k in ('value','verificationStatus','confidence','claimCount','hasConflict','lastVerifiedAt')})
"; }
health() { echo "   health: profile/get #$1 HTTP $(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $M" "$API/profile/get/?company_id=$1"), claims list HTTP $(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $M" "$API/evidence/claim/get_all/?limit=100")"; }

echo; echo "################ setup"
mkco $M "A MANAGER created and owns" "\"owner_id\":$MID" || { sweep; exit 2; }; A=$NEW
mkco $S "B SALES created and owns" "\"owner_id\":$SID" || { sweep; exit 2; }; B=$NEW
mkco $M "C MANAGER created, SALES owns" "\"owner_id\":$SID" || { sweep; exit 2; }; C=$NEW
mkco $S "D SALES created, MANAGER owns" "\"owner_id\":$MID" || { sweep; exit 2; }; D=$NEW
mkco $M "E deleted before the update" || { sweep; exit 2; }; E=$NEW
echo "delete E: $(curl -s -w ' HTTP %{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$E")"
updatedBefore=$(G "companies/company/get/?company_id=$A" | json "['data']['updatedAt']")

echo; echo "################ shape and access (aimed at A=#$A; all must be refused)"
u "1 no token" "" "$(body $A po_status '"x"')" reject
u "2 garbage bearer" "not.a.token" "$(body $A po_status '"x"')" reject
for method in POST PATCH GET; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "$(body $A po_status '"x"')" $UP)"; done
u "4 empty body" $M "{}" reject
u "5 value missing" $M "{\"company_id\":$A,\"field_key\":\"internal.po_status\"}" reject
u "6 value null" $M "$(body $A po_status null)" reject
u "7 field_key missing" $M "{\"company_id\":$A,\"value\":\"x\"}" reject
u "8 field_key empty" $M "{\"company_id\":$A,\"field_key\":\"\",\"value\":\"x\"}" reject
u "9 field_key unknown" $M "{\"company_id\":$A,\"field_key\":\"internal.no_such_field\",\"value\":\"x\"}" reject
u "10 field_key too long" $M "{\"company_id\":$A,\"field_key\":\"$(printf 'k%.0s' {1..300})\",\"value\":\"x\"}" reject
u "11 company_id abc" $M "{\"company_id\":\"abc\",\"field_key\":\"internal.po_status\",\"value\":\"x\"}" reject
u "12 company_id 0" $M "$(body 0 po_status '"x"')" reject
u "13 company_id never existed" $M "$(body 999999 po_status '"x"')" reject
u "14 company_id huge" $M "$(body 99999999999999999999 po_status '"x"')" reject
u "15 deleted company E" $M "$(body $E po_status '"x"')" reject
u "16 body is a list" $M "[$(body $A po_status '"x"')]" reject
u "17 broken JSON" $M "{\"company_id\":$A," reject

echo; echo "################ which fields"
ftype() { G "dictionary/field/get_all/?limit=1&owner_type=$1" | json "['data']['data'][0]['fieldKey']"; }
for o in RESEARCH DERIVED SYSTEM; do k=$(ftype $o); u "18 a $o field ($k): expected 403" $M "{\"company_id\":$A,\"field_key\":\"$k\",\"value\":\"x\"}" reject; done
u "19 Sales Owner: expected 409" $M "$(body $A sales_owner '"Somebody"')" reject

echo; echo "################ who may set (SALES token)"
u "20 SALES on A (not creator, not owner): expected 403" $S "$(body $A po_status '"x"')" reject
u "21 SALES on B (creator and owner)" $S "$(body $B po_status '"by sales on B"')"
u "22 SALES on C (owner only)" $S "$(body $C po_status '"by sales owner"')"
u "23 SALES on D (creator only)" $S "$(body $D po_status '"by sales creator"')"
u "24 MANAGER on B (neither)" $M "$(body $B po_status '"manager replaces"')"
echo "after the refused updates, A's PO Status: $(field $A po_status)"

echo; echo "################ TEXT (negotiation_status)"
u "25 plain text" $M "$(body $A negotiation_status '"Waiting for samples"')"
u "26 the same text again" $M "$(body $A negotiation_status '"Waiting for samples"')"
u "27 replaced" $M "$(body $A negotiation_status '"Samples approved"')"
u "28 surrounding spaces, observing" $M "$(body $A negotiation_status '"   padded   "')"
u "29 empty string, observing" $M "$(body $A negotiation_status '""')"
u "30 only spaces, observing" $M "$(body $A negotiation_status '"    "')"
u "31 unicode, lines and markup" $M "$(body $A negotiation_status '"line 1\nline 2 <img src=x onerror=alert(1)> é ₹"')"
u "32 a number for text, observing" $M "$(body $A customer_status 5)"
u "33 a boolean for text, observing" $M "$(body $A customer_status true)"
u "34 a list for text" $M "$(body $A customer_status '["a","b"]')" reject
u "35 an object for text" $M "$(body $A customer_status '{"a":1}')" reject
u "36 5000 characters, observing" $M "$(body $A repeat_order_potential "\"$(printf 'y%.0s' {1..5000})\"")"

echo; echo "################ DECIMAL (opportunity_value)"
u "37 number" $M "$(body $A opportunity_value 125000.5)"
u "38 number as text, observing" $M "$(body $A opportunity_value '"2500.75"')"
u "39 zero" $M "$(body $A opportunity_value 0)"
u "40 negative, observing" $M "$(body $A opportunity_value -5)"
u "41 many decimals, observing" $M "$(body $A opportunity_value 1234567.891234567)"
u "42 large, observing" $M "$(body $A opportunity_value 1000000000000000)"
u "43 text abc" $M "$(body $A opportunity_value '"abc"')" reject
u "44 thousands separator, observing" $M "$(body $A opportunity_value '"1,000"')"
u "45 boolean" $M "$(body $A opportunity_value true)" reject
u "46 empty string" $M "$(body $A opportunity_value '""')" reject
u "47 list" $M "$(body $A opportunity_value '[1]')" reject
u "48 object with currency, observing" $M "$(body $A first_order_value '{"amount":10,"currency":"USD"}')"
health $A

echo; echo "################ NUMBER (opportunity_probability)"
u "49 forty" $M "$(body $A opportunity_probability 40)"
u "50 zero" $M "$(body $A opportunity_probability 0)"
u "51 hundred" $M "$(body $A opportunity_probability 100)"
u "52 over 100, observing (the dictionary note says 0 to 100)" $M "$(body $A opportunity_probability 101)"
u "53 negative, observing" $M "$(body $A opportunity_probability -1)"
u "54 fraction, observing" $M "$(body $A opportunity_probability 50.5)"
u "55 number as text, observing" $M "$(body $A opportunity_probability '"55"')"
u "56 text abc" $M "$(body $A opportunity_probability '"abc"')" reject
u "57 boolean" $M "$(body $A opportunity_probability false)" reject
health $A

echo; echo "################ DATE (expected_order_date)"
u "58 ISO date" $M "$(body $A expected_order_date '"2027-03-15"')"
u "59 a past date, observing" $M "$(body $A expected_order_date '"2020-01-01"')"
u "60 DD-MM-YY" $M "$(body $A expected_order_date '"15-03-27"')" reject
u "61 slashes" $M "$(body $A expected_order_date '"15/03/2027"')" reject
u "62 impossible day" $M "$(body $A expected_order_date '"2027-02-30"')" reject
u "63 date and time, observing" $M "$(body $A expected_order_date '"2027-03-15T10:00:00Z"')"
u "64 compact, observing" $M "$(body $A expected_order_date '"20270315"')"
u "65 number" $M "$(body $A expected_order_date 20270315)" reject
u "66 empty string" $M "$(body $A expected_order_date '""')" reject
health $A

echo; echo "################ extra keys in the body, observing (must not be believed)"
u "67 injected status, confidence and user" $M "{\"company_id\":$A,\"field_key\":\"internal.po_status\",\"value\":\"injected\",\"verification_status\":\"VERIFIED\",\"confidence\":99,\"created_by_id\":1,\"verificationStatus\":\"VERIFIED\"}"

echo; echo "################ afterwards"
echo "A PO Status via profile/get: $(field $A po_status)"
echo "A negotiation via profile/get: $(field $A negotiation_status | cut -c1-240)"
echo "A history (claims for negotiation status): $(G "evidence/claim/get_all/?company_id=$A&field_key=internal.negotiation_status&limit=100" | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print(d['totalCount'],'claims;',[(c.get('claimId'),str(c.get('value'))[:18],c.get('supersededById'),c.get('verificationStatus'),c.get('sourceType')) for c in d['data']])")"
echo "one claim, all fields: $(G "evidence/claim/get_all/?company_id=$A&field_key=internal.po_status&limit=1&current_only=true" | cut -c1-900)"
echo "company updatedAt: before $updatedBefore  after $(G "companies/company/get/?company_id=$A" | json "['data']['updatedAt']")"

echo; echo "################ cleanup"
sweep
echo "claims visible now: $(claims)"
echo "update on deleted A: $(curl -s -w ' HTTP %{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "$(body $A po_status '"x"')" $UP)"
snap after
for kind in companies profiles; do
  cmp -s $TMP/$kind-before.txt $TMP/$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! pre-existing $kind differ from before"
done
