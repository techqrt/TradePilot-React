#!/bin/zsh
# Backend-only smoke test for GET /api/v1/evidence/claim/get_all/ (the evidence behind a company's profile). Read-only on existing records. To see
# replaced and cleared values it CREATES one temporary company ("SMOKE-<ts> evidence 1"), writes sales fields there, and deletes it at the end
# (which hides its claims). Claims, conflicts and companies that existed before are compared afterwards. READ_ID (default 50) is a company with
# real research claims. Ids go to $TP_SCRATCH/created-companies.txt. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
EC=$API/evidence/claim/get_all/
TS=$(date +%s)
TMP=${TP_SCRATCH:-/tmp}
R=${READ_ID:-50}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }
snap() { G 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/ec-companies-$1.txt; G 'evidence/claim/get_all/?limit=100&sort_by=claimId' | json "['data']" > $TMP/ec-claims-$1.txt; G 'evidence/conflict/get_all/?limit=100' | json "['data']" > $TMP/ec-conflicts-$1.txt; }
snap before

# t <title> <query> [token]
t() {
  local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$EC?$2"); sleep 0.15
  echo "## $1  [?$2]"; printf '%s' "$r" | python3 -c "
import sys,json,collections
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'data' in x:
  rows=x['data']; print('HTTP',c,'page',x.get('presentPage'),'/',x.get('totalPage'),'total',x.get('totalCount'),'rows',len(rows),'ids',[r.get('claimId') for r in rows][:8],'| statuses',dict(collections.Counter(r.get('verificationStatus') for r in rows)),'superseded',sum(bool(r.get('supersededById')) for r in rows))
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:240])
"
}
echo "################ access and parameters"
t "1 no token" "company_id=$R" ""; t "2 garbage bearer" "company_id=$R" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$EC?company_id=$R")"; done
t "4 no parameters (all claims)" "limit=5"; t "5 company_id abc" "company_id=abc"; t "6 zero" "company_id=0"; t "7 never existed" "company_id=999999"; t "8 huge" "company_id=99999999999999999999"; t "9 deleted company #47" "company_id=47"; t "10 company_id empty, observing" "company_id=&limit=3"
echo "################ reading company $R"
t "11 default" "company_id=$R"; t "12 limit 100" "company_id=$R&limit=100"; t "13 page 2 of 30" "company_id=$R&limit=30&page_num=2"; t "14 past the end" "company_id=$R&limit=30&page_num=99"; t "15 limit 0" "company_id=$R&limit=0"; t "16 limit 101" "company_id=$R&limit=101"; t "17 'page' ignored, observing" "company_id=$R&limit=5&page=2"
t "18 newest first" "company_id=$R&sort_by=createdAt&sort_order=desc&limit=5"; t "19 sort unknown" "company_id=$R&sort_by=bogus"; t "20 current_only" "company_id=$R&current_only=true&limit=100"; t "21 status UNVERIFIED" "company_id=$R&verification_status=UNVERIFIED&limit=100"; t "22 status bogus" "company_id=$R&verification_status=BOGUS"; t "23 source type" "company_id=$R&source_type=NEWS_PRESS&limit=100"; t "24 field_key" "company_id=$R&field_key=company.business_model"; t "25 field_key unknown, observing" "company_id=$R&field_key=no.such.field"; t "26 conflict set 2" "conflict_set_id=2"
t "27 restricted, MANAGER" "company_id=$R&include_restricted=true&limit=100"; t "28 restricted, SALES: expected 403" "company_id=$R&include_restricted=true" $S; t "29 SALES reads" "company_id=$R&limit=100" $S; t "30 generic filter bad value, observing" "filter_key=companyId&filter_value=abc"
echo "## 31 one real claim:"; G "evidence/claim/get_all/?company_id=$R&limit=1" | python3 -c "import sys,json;print(json.dumps(json.load(sys.stdin)['data']['data'][0],ensure_ascii=False)[:900])"
echo "## 32 how long are the texts, how many URLs are not http(s)?"; G "evidence/claim/get_all/?company_id=$R&limit=100" | python3 -c "
import sys,json
r=json.load(sys.stdin)['data']['data']
print('longest supportingEvidence',max(len(x['supportingEvidence'] or '') for x in r),'| longest value',max(len(json.dumps(x['value'])) for x in r),'| value types',sorted({type(x['value']).__name__ for x in r}),'| urls not http(s):',[x['sourceUrl'] for x in r if x['sourceUrl'] and not x['sourceUrl'].startswith(('http://','https://'))][:3],'| compliance',sorted({str(x['complianceStatus']) for x in r}))"

echo "################ replaced and cleared values (temporary company)"
MID=$(curl -s -H "Authorization: Bearer $M" $API/auth/me/ | json "['data']['userId']")
NEW=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"display_name\":\"SMOKE-$TS evidence 1\",\"owner_id\":$MID}" $API/companies/company/create/ | json "['data']['companyId']")
[[ -z "$NEW" || "$NEW" = None ]] && { echo "!!! could not create the temporary company"; exit 2; }
echo "$NEW $(date -u +%FT%TZ) evidence claim test (throwaway)" >> $TMP/created-companies.txt; echo "made company #$NEW"
t "33 a company with no claims" "company_id=$NEW"
up() { curl -s -o /dev/null -w '%{http_code} ' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"company_id\":$NEW,\"field_key\":\"internal.po_status\",\"value\":\"$1\"}" $API/profile/field/update/; }
echo "writes: $(up first) $(up second) $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"company_id\":$NEW,\"field_key\":\"internal.po_status\"}" $API/profile/field/clear/)"
t "34 history" "company_id=$NEW"; t "35 current only" "company_id=$NEW&current_only=true"
G "evidence/claim/get_all/?company_id=$NEW" | python3 -c "import sys,json
for c in json.load(sys.stdin)['data']['data']: print('   claim',c['claimId'],json.dumps(c['value']),c['sourceType'],c['verificationStatus'],'superseded by',c['supersededById'],'url',c['sourceUrl'],'ai',c['isAiGenerated'],'enteredBy',c['enteredById'])"
echo "delete: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$NEW")"
t "36 after deletion" "company_id=$NEW"
snap after
for kind in companies claims conflicts; do cmp -s $TMP/ec-$kind-before.txt $TMP/ec-$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! $kind differ from before"; done
