#!/bin/zsh
# Backend-only smoke test for GET /api/v1/scoring/score/get_all/ and /get/ (a company's latest score), plus a look at the scoring
# setups (config/get_all). READ-ONLY: only GET requests, apart from method checks on the two read addresses, which must answer 405.
# score/create and config/activate are NEVER called. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
LIST=$API/scoring/score/get_all/
ONE=$API/scoring/score/get/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }

# t <title> <url> [token]
t() {
  local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$2"); sleep 0.15
  echo "## $1  [${2#$API/}]"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,'not JSON:',b[:200]); sys.exit()
x=d.get('data')
if d.get('status') and isinstance(x,dict) and 'data' in x: print('HTTP',c,'rows',len(x['data']),'of',x.get('totalCount'),'page',x.get('presentPage'),'/',x.get('totalPage'),'companies',sorted({r.get('companyId') for r in x['data']}))
elif d.get('status'): print('HTTP',c,json.dumps(x)[:300])
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
}
echo "################ the scoring setups"
curl -s --max-time 15 -H "Authorization: Bearer $M" $API/scoring/config/get_all/ | python3 -c "
import sys,json
for c in json.load(sys.stdin)['data']['data']: print({k:v for k,v in c.items() if k!='formulaDescription'}); print('  formula:',c.get('formulaDescription'))
"
for u in $LIST "$ONE?score_id=1"; do
  t "1 no token" $u ""; t "2 garbage bearer" $u "not.a.token"
  for method in POST PUT PATCH DELETE; do echo "## 3 $method on ${u#$API/}: HTTP $(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X $method -H "Authorization: Bearer $M" "$u")"; done
done
echo "################ get_all"
t "4 everything" "$LIST?limit=100"; t "5 latest of one company" "$LIST?company_id=50&limit=1"; t "6 SALES reads" "$LIST?company_id=50&limit=1" $S
t "7 company that never existed" "$LIST?company_id=999999&limit=1"; t "8 deactivated company" "$LIST?company_id=13&limit=1"; t "9 huge" "$LIST?company_id=99999999999999999999&limit=1"
for bad in abc 0 -1 1.5; do t "10 company_id $bad" "$LIST?company_id=$bad&limit=1"; done
t "11 empty company_id, observing" "$LIST?company_id=&limit=1"; t "12 repeated, observing which wins" "$LIST?company_id=999999&company_id=50&limit=1"
t "13 limit 0" "$LIST?limit=0"; t "14 limit 101" "$LIST?limit=101"; t "15 page past the end" "$LIST?company_id=50&limit=1&page_num=2"
t "16 sort newest first" "$LIST?company_id=50&limit=1&sort_by=computedAt&sort_order=desc"; t "17 bad sort_by" "$LIST?sort_by=bogus"; t "18 bad tier" "$LIST?priority_tier=BOGUS"
t "19 generic filter, bad value, observing" "$LIST?filter_key=companyId&filter_value=abc"; t "20 generic filter, no value, observing" "$LIST?filter_key=companyId"
t "21 unknown extra setting, observing" "$LIST?company_id=50&bogus=1"
echo "################ get"
t "22 no score_id" "$ONE"; t "23 empty" "$ONE?score_id="; for bad in abc 0 -1 1.5; do t "24 score_id $bad" "$ONE?score_id=$bad"; done
t "25 never existed" "$ONE?score_id=999999"; t "26 huge" "$ONE?score_id=99999999999999999999"; t "27 SALES, never existed" "$ONE?score_id=999999" $S

echo "################ every stored score against its own detail"
python3 -I - "$API" "$M" "$S" <<'EOF'
import sys,json,urllib.request
api,m,s=sys.argv[1:4]
def get(p,tok=m):
    with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers={'Authorization':'Bearer '+tok}),timeout=30) as f: return json.load(f)['data']
rows=[]; n=1
while True:
    d=get(f'scoring/score/get_all/?limit=100&page_num={n}'); rows+=d['data']
    if n>=d['totalPage']: break
    n+=1
print('stored scores:',len(rows))
for r in rows:
    d=get(f"scoring/score/get/?score_id={r['scoreId']}"); comps=d.pop('components')
    print(r['scoreId'],r['companyId'],r['overallScore'],r['priorityTier'],'| list equals detail',d==r,'| SALES equal',get(f"scoring/score/get/?score_id={r['scoreId']}",s)=={**d,'components':comps})
    for c in comps: print('    ',c['dimension'],c['value'],c['weightUsed'],len(c['evidenceClaimIds']),(c['rationale'] or c['insufficientDataReason'])[:120])
EOF
