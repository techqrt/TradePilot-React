#!/bin/zsh
# Backend-only smoke test for GET evidence/conflict/get_all/ and the REFUSALS of PUT evidence/conflict/resolve/.
# SAFE BY CONSTRUCTION: a decision cannot be undone, so every resolve request sent here names a conflict that does not exist (999999 or a
# huge number), no conflict at all, or a value that cannot be turned into a real id (never "true", never a decimal of a real id). Nothing can
# be decided. Conflicts, claims and companies are compared before and after. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
CL=$API/evidence/conflict/get_all/
RS=$API/evidence/conflict/resolve/
TMP=${TP_SCRATCH:-/tmp}
R=${READ_ID:-50}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }
snap() { G 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/cf-companies-$1.txt; G 'evidence/claim/get_all/?limit=100&sort_by=claimId' | json "['data']" > $TMP/cf-claims-$1.txt; G 'evidence/conflict/get_all/?limit=100' | json "['data']" > $TMP/cf-conflicts-$1.txt; }
snap before

show() { printf '%s' "$1" | python3 -c "
import sys,json,collections
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'totalCount' in x:
  rows=x['data']; print('HTTP',c,'page',x.get('presentPage'),'/',x.get('totalPage'),'total',x['totalCount'],'ids',[r.get('conflictId') for r in rows],'| statuses',dict(collections.Counter(r.get('status') for r in rows)),'| companies',sorted({str(r.get('companyId')) for r in rows}))
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260], '' if x is None else 'data='+json.dumps(x)[:200])
"; }
# t <title> <query> [token]
t() { local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok"); local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$CL?$2"); sleep 0.15; echo "## $1  [?$2]"; show "$r"; }

echo "################ list: access and parameters"
t "1 no token" "company_id=$R" ""; t "2 garbage bearer" "company_id=$R" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$CL?company_id=$R")"; done
t "4 no parameters" ""; t "5 company_id abc" "company_id=abc"; t "6 zero" "company_id=0"; t "7 never existed" "company_id=999999"; t "8 huge" "company_id=99999999999999999999"; t "9 deleted company #47" "company_id=47"; t "10 company_id empty, observing" "company_id="; t "11 repeated, observing" "company_id=999999&company_id=$R"
echo "################ list: company $R"
t "12 default" "company_id=$R"; t "13 limit 2 page 2" "company_id=$R&limit=2&page_num=2"; t "14 past the end" "company_id=$R&limit=2&page_num=99"; t "15 limit 0" "company_id=$R&limit=0"; t "16 limit 101" "company_id=$R&limit=101"; t "17 'page' ignored, observing" "company_id=$R&limit=2&page=2"
t "18 oldest first" "company_id=$R&sort_by=createdAt&sort_order=asc"; t "19 sort unknown" "company_id=$R&sort_by=bogus"; t "20 OPEN" "company_id=$R&status=OPEN"; t "21 RESOLVED" "company_id=$R&status=RESOLVED"; t "22 status bogus" "company_id=$R&status=BOGUS"; t "23 field_key" "company_id=$R&field_key=company.business_model"; t "24 field_key unknown, observing" "company_id=$R&field_key=no.such.field"; t "25 SALES reads" "company_id=$R" $S; t "26 generic filter bad value, observing" "filter_key=companyId&filter_value=abc"
echo "## 27 one real conflict:"; G "evidence/conflict/get_all/?company_id=$R&limit=1" | python3 -c "import sys,json;print(json.dumps(json.load(sys.stdin)['data']['data'][0],ensure_ascii=False))"
echo "## 28 its claims: $(G "evidence/claim/get_all/?conflict_set_id=1" | python3 -c "import sys,json;print([(c['claimId'],c['conflictSetId'],c['supersededById']) for c in json.load(sys.stdin)['data']['data']])")"

echo "################ resolve: refusals only (no existing conflict is ever named)"
# c <title> <json body> [token] [query]
c() { local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok"); local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" --data-binary "$2" "$RS$4"); sleep 0.15; echo "## $1"; show "$r"; [[ "${r##*$'\n'}" = 2* ]] && echo "!!! UNEXPECTED DECISION"; }
OK='{"conflict_id":999999,"claim_id":999999,"note":"smoke"}'
c "30 no token" "$OK" ""; c "31 garbage bearer" "$OK" "not.a.token"
for method in GET POST PATCH DELETE; do echo "## 32 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" $RS)"; done
c "33 SALES" "$OK" $S; c "34 SALES, empty body" '{}' $S
c "35 empty body" '{}'; c "36 body is a list" '[1]'; c "37 broken JSON" '{"conflict_id":'
c "38 conflict_id null" '{"conflict_id":null,"note":"smoke","accept_as_unresolved":true}'; c "39 abc" '{"conflict_id":"abc","note":"smoke","accept_as_unresolved":true}'; c "40 zero" '{"conflict_id":0,"note":"smoke","accept_as_unresolved":true}'; c "41 negative" '{"conflict_id":-999999,"note":"smoke","accept_as_unresolved":true}'; c "42 decimal" '{"conflict_id":999999.5,"note":"smoke","accept_as_unresolved":true}'; c "43 huge" '{"conflict_id":99999999999999999999,"note":"smoke","accept_as_unresolved":true}'
c "44 never existed, choose" "$OK"; c "45 never existed, accept" '{"conflict_id":999999,"accept_as_unresolved":true,"note":"smoke"}'
echo "---- is the rest checked before the lookup? (400 = yes, 404 = after it)"
c "46 no note" '{"conflict_id":999999,"accept_as_unresolved":true}'; c "47 note empty" '{"conflict_id":999999,"accept_as_unresolved":true,"note":""}'; c "48 note blank" '{"conflict_id":999999,"accept_as_unresolved":true,"note":"   "}'; c "49 note null" '{"conflict_id":999999,"accept_as_unresolved":true,"note":null}'
c "50 note 5001" "{\"conflict_id\":999999,\"accept_as_unresolved\":true,\"note\":\"$(printf 'n%.0s' {1..5001})\"}"; c "51 note 5000" "{\"conflict_id\":999999,\"accept_as_unresolved\":true,\"note\":\"$(printf 'n%.0s' {1..5000})\"}"
c "52 neither choice" '{"conflict_id":999999,"note":"smoke"}'; c "53 both choices" '{"conflict_id":999999,"claim_id":999999,"accept_as_unresolved":true,"note":"smoke"}'; c "54 accept false, no claim" '{"conflict_id":999999,"accept_as_unresolved":false,"note":"smoke"}'
c "55 claim_id abc" '{"conflict_id":999999,"claim_id":"abc","note":"smoke"}'; c "56 claim_id zero" '{"conflict_id":999999,"claim_id":0,"note":"smoke"}'; c "57 accept is text" '{"conflict_id":999999,"accept_as_unresolved":"maybe","note":"smoke"}'
c "58 never existed, address only, no body" '' $M "?conflict_id=999999&accept_as_unresolved=true&note=smoke"

echo; snap after
for kind in companies claims conflicts; do cmp -s $TMP/cf-$kind-before.txt $TMP/cf-$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! $kind differ from before"; done
