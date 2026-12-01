#!/bin/zsh
# Backend-only smoke test for GET /api/v1/research/run/get/ (one run with its steps and cost), as used by the run details on the AI
# Research screen. READ-ONLY: only GET requests, apart from method checks on this read address that must answer 405. No run is started
# or cancelled. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
O=$API/research/run/get/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }

# t <title> <query> [token]
t() {
  local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$O?$2"); sleep 0.15
  echo "## $1  [?$2]"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'runId' in x: print('HTTP',c,'run',x['runId'],'company',x['companyId'],x['status'],'steps',len(x.get('steps') or []),'cost',x.get('cost'))
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:240])
"
}
t "1 no token" "run_id=1" ""; t "2 garbage bearer" "run_id=1" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$O?run_id=1")"; done
t "4 no run_id" ""; t "5 empty" "run_id="; t "6 abc" "run_id=abc"; t "7 zero" "run_id=0"; t "8 negative" "run_id=-1"; t "9 decimal" "run_id=1.5"
t "10 never existed" "run_id=999999"; t "11 huge" "run_id=99999999999999999999"; t "12 repeated, observing which wins" "run_id=999999&run_id=1"; t "13 SALES reads" "run_id=1" $S
t "14 unknown extra setting, observing" "run_id=1&bogus=1"

echo "################ every run"
python3 -I - "$API" "$M" "$S" <<'EOF'
import sys,json,collections,re,urllib.request,urllib.error
api,m,s=sys.argv[1:4]
def raw(p,tok=m):
    try:
        with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers={'Authorization':'Bearer '+tok}),timeout=30) as f: return f.status,json.load(f)
    except urllib.error.HTTPError as e: return e.code,json.load(e)
def rows():
    out=[]; n=1
    while True:
        d=raw(f'research/run/get_all/?limit=100&page_num={n}')[1]['data']; out+=d['data']
        if n>=d['totalPage']: return out
        n+=1
runs=rows(); ids=sorted(r['runId'] for r in runs); print('runs in the list:',ids)
problems=[]; step_status=collections.Counter(); failures=collections.Counter(); types=collections.Counter()
for r in sorted(runs,key=lambda r:r['runId']):
    code,body=raw(f"research/run/get/?run_id={r['runId']}"); d=body['data']
    steps=d.pop('steps'); cost=d.pop('cost')
    if code!=200: problems.append((r['runId'],'code',code))
    if d!=r: problems.append((r['runId'],'differs from list',{k:(r.get(k),d.get(k)) for k in set(r)|set(d) if r.get(k)!=d.get(k)}))
    pos=[x['position'] for x in steps]
    if len(set(pos))!=len(pos): problems.append((r['runId'],'repeated positions',pos))
    if len(set(x['stepId'] for x in steps))!=len(steps): problems.append((r['runId'],'repeated step ids'))
    if not re.fullmatch(r'\$\d+\.\d+',str(cost.get('estimatedUsd'))): problems.append((r['runId'],'cost text',cost))
    sd=raw(f"research/run/get/?run_id={r['runId']}",s)[1]['data']
    if sd!={**d,'steps':steps,'cost':cost}: problems.append((r['runId'],'SALES differs'))
    step_status.update(x['status'] for x in steps); failures.update(x['failureCode'] for x in steps); types.update(x['agentType'] for x in steps)
    print(f"  #{r['runId']} {r['companyName']} {r['status']} | steps {len(steps)} in order {pos==sorted(pos)} | sum of step searches {sum(x['queriesUsed'] for x in steps)} vs run {r['queriesUsed']} | cost {cost['estimatedUsd']} searches {cost['searches']} vs paid {r['groundedQueriesUsed']} unpriced {cost['unpricedCalls']} | no evidence {sum(not x['addedEvidence'] for x in steps)} | problems {sum(bool(x['failureCode']) for x in steps)}")
print('step status',dict(step_status)); print('failure codes',dict(failures)); print('step types',dict(types))
print('ids not in the list:')
for i in [i for i in range(1,max(ids)+1) if i not in ids]:
    code,body=raw(f'research/run/get/?run_id={i}')
    x=body.get('data') or {}
    print('  ',i,code,body.get('message'),x.get('companyId'),x.get('companyName'))
print('!!! problems:' if problems else 'no problems',*problems,sep='\n  ')
EOF
