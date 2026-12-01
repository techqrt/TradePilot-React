#!/bin/zsh
# Backend-only smoke test for GET /api/v1/research/run/get_all/ ACROSS companies (the AI Research screen). READ-ONLY: only GET requests,
# apart from method checks on this read address that must answer 405. No run is started or cancelled. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
L=$API/research/run/get_all/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }

# t <title> <query> [token]
t() {
  local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$L?$2"); sleep 0.15
  echo "## $1  [?$2]"; printf '%s' "$r" | python3 -c "
import sys,json,collections
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'totalCount' in x:
  rows=x['data']; n=lambda k: dict(collections.Counter(r.get(k) for r in rows))
  print('HTTP',c,'page',x.get('presentPage'),'/',x.get('totalPage'),'total',x['totalCount'],'runs',[r.get('runId') for r in rows][:10],'| status',n('status'),'| companies',sorted({r.get('companyId') for r in rows if r.get('companyId')})[:10])
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:240])
"
}
t "1 no token" "" ""; t "2 garbage bearer" "" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$L")"; done
t "4 default" ""; t "5 limit 100" "limit=100"; t "6 limit 3 page 2" "limit=3&page_num=2"; t "7 past the end" "limit=3&page_num=99"; t "8 limit 0" "limit=0"; t "9 limit 101" "limit=101"; t "10 'page' ignored, observing" "limit=3&page=2"
t "11 oldest first" "sort_by=createdAt&sort_order=asc"; t "12 sort runId desc" "sort_by=runId&sort_order=desc"; t "13 sort status" "sort_by=status&sort_order=asc"; t "14 sort queriesUsed" "sort_by=queriesUsed&sort_order=desc"; t "15 sort companyName, observing" "sort_by=companyName"; t "16 sort unknown" "sort_by=bogus"; t "17 order bogus" "sort_order=sideways"
for s in PLANNED RUNNING STOPPED_THRESHOLDS_MET STOPPED_BUDGET STOPPED_NO_PROGRESS FAILED CANCELLED; do t "18 status $s" "status=$s&limit=100"; done
t "19 status bogus" "status=BOGUS"; t "20 status empty, observing" "status="; t "21 lane INTERACTIVE" "lane=INTERACTIVE&limit=100"; t "22 lane bogus" "lane=SLOW"
t "23 search a company name, observing" "search_key=Patagonia"; t "24 search lower case, observing" "search_key=patagonia"; t "25 search a stop reason, observing" "search_key=finished"; t "26 search an override reason, observing" "search_key=keyword"; t "27 search a run id, observing" "search_key=23"; t "28 search nothing" "search_key=zzzzqqqq"
t "29 from_date DD-MM-YY" "from_date=28-11-26"; t "30 from_date ISO" "from_date=2026-11-28"; t "31 company 50" "company_id=50"; t "32 deleted company #47" "company_id=47"; t "33 never existed" "company_id=999999"; t "34 company_id empty, observing" "company_id=&limit=100"; t "35 SALES reads" "limit=100" $S
t "36 generic filter bad value, observing" "filter_key=companyId&filter_value=abc"
echo "################ every run"
python3 -I - "$API" "$M" "$S" <<'EOF'
import sys,json,collections,urllib.request
api,m,s=sys.argv[1:4]
def get(p,tok=m):
    with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers={'Authorization':'Bearer '+tok}),timeout=30) as f: return json.load(f)['data']
def rows(e,tok=m):
    out=[]; n=1
    while True:
        d=get(f'{e}?limit=100&page_num={n}',tok); out+=d['data']
        if n>=d['totalPage']: return out
        n+=1
runs=rows('research/run/get_all/'); active={c['companyId']:c['displayName'] for c in rows('companies/company/get_all/')}
print('runs',len(runs),'| status',dict(collections.Counter(r['status'] for r in runs)),'| lane',dict(collections.Counter(r['lane'] for r in runs)))
print('newest first by default:',[r['createdAt'] for r in runs]==sorted((r['createdAt'] for r in runs),reverse=True))
print('every run belongs to an active company with that name:',all(active.get(r['companyId'])==r['companyName'] for r in runs))
print('SALES gets the same rows:',rows('research/run/get_all/',s)==runs)
print('filled:',{k:sum(r[k] not in (None,'') for r in runs) for k in ('stopReason','identityConfidenceAtStart','identityConfidenceAtEnd','identityOverrideReason','startedAt','finishedAt')})
print('keys',list(runs[0]))
for r in runs: print('  ',r['runId'],r['companyId'],r['companyName'],r['status'],r['stopReason'],r['identityConfidenceAtStart'],'->',r['identityConfidenceAtEnd'],f"{r['queriesUsed']}/{r['maxSourceQueries']}",r['requestedById'])
EOF
