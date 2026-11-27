#!/bin/zsh
# Backend-only smoke test for GET /api/v1/research/gap/get_all/ (what research still does not know about a company, and why).
# Read-only: only GET requests, apart from method checks on this read endpoint that must answer 405. Nothing is created or changed.
# READ_ID (default 50) is a company with real gaps; COMPANIES lists those compared with their profile. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
GL=$API/research/gap/get_all/
R=${READ_ID:-50}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }

# t <title> <query> [token]
t() {
  local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$GL?$2"); sleep 0.15
  echo "## $1  [?$2]"; printf '%s' "$r" | python3 -c "
import sys,json,collections
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'totalCount' in x:
  rows=x['data']; n=lambda k: dict(collections.Counter(r.get(k) for r in rows))
  print('HTTP',c,'page',x.get('presentPage'),'/',x.get('totalPage'),'total',x['totalCount'],'ids',[r.get('gapId') for r in rows][:8],'| status',n('status'),'| reason',n('reason'),'| companies',sorted({str(r.get('companyId')) for r in rows})[:8])
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
}
echo "################ access and parameters"
t "1 no token" "company_id=$R" ""; t "2 garbage bearer" "company_id=$R" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$GL?company_id=$R")"; done
t "4 no parameters" "limit=100"; t "5 company_id abc" "company_id=abc"; t "6 zero" "company_id=0"; t "7 never existed" "company_id=999999"; t "8 huge" "company_id=99999999999999999999"; t "9 deleted company #47" "company_id=47"; t "10 company_id empty, observing" "company_id=&limit=100"; t "11 repeated, observing" "company_id=999999&company_id=$R"
echo "################ company $R"
t "12 default" "company_id=$R"; t "13 limit 100" "company_id=$R&limit=100"; t "14 limit 10 page 2" "company_id=$R&limit=10&page_num=2"; t "15 past the end" "company_id=$R&limit=10&page_num=99"; t "16 limit 0" "company_id=$R&limit=0"; t "17 limit 101" "company_id=$R&limit=101"; t "18 'page' ignored, observing" "company_id=$R&limit=5&page=2"
t "19 oldest first" "company_id=$R&sort_by=createdAt&sort_order=asc&limit=5"; t "20 sort unknown" "company_id=$R&sort_by=bogus"; t "21 OPEN" "company_id=$R&status=OPEN&limit=100"; t "22 RESOLVED" "company_id=$R&status=RESOLVED&limit=100"; t "23 WONT_RESOLVE" "company_id=$R&status=WONT_RESOLVE"; t "24 status bogus" "company_id=$R&status=BOGUS"
t "25 reason CONFLICTING" "company_id=$R&reason=CONFLICTING&limit=100"; t "26 reason bogus" "company_id=$R&reason=BOGUS"; t "27 field_key" "company_id=$R&field_key=company.business_model"; t "28 field_key unknown, observing" "company_id=$R&field_key=no.such.field"; t "29 search" "company_id=$R&search_key=source&limit=100"; t "30 search nothing" "company_id=$R&search_key=zzzzqqqq"
t "31 from_date DD-MM-YY" "company_id=$R&from_date=01-01-26&limit=3"; t "32 from_date ISO" "company_id=$R&from_date=2026-01-01"; t "33 SALES reads" "company_id=$R&limit=100" $S
t "34 generic filter bad value, observing" "filter_key=companyId&filter_value=abc"; t "35 generic filter key alone, observing" "filter_key=companyId"; t "36 generic filter bad status, observing" "filter_key=status&filter_value=BOGUS"
echo "## 37 values=gapId,reason:"; G "research/gap/get_all/?company_id=$R&limit=1&values=gapId,reason" | cut -c1-200

echo "################ the rows"
for id in ${=COMPANIES:-$R 105 109 122 123}; do
  { G "research/gap/get_all/?company_id=$id&limit=100"; echo; G "profile/get/?company_id=$id"; } | python3 -c "
import sys,json,collections
a,b=sys.stdin.read().split('\n',1); d=json.loads(a); p=json.loads(b)
if not d.get('status'): print('company $id:',d.get('message')); sys.exit()
rows=d['data']['data']; fields=[f for m in p['data']['modules'] for f in m['fields']]
open_=[r for r in rows if r['status']=='OPEN']
listed=sorted(g['gapId'] for f in fields for g in (f.get('openGaps') or []))+sorted(g['gapId'] for g in (p['data'].get('companyGaps') or []))
print('company $id: pages',d['data']['totalPage'],'| gaps',len(rows),dict(collections.Counter(r['status'] for r in rows)),'| open by reason',dict(collections.Counter(r['reason'] for r in open_)))
print('   profile open gaps equal the list OPEN rows:',sorted(listed)==sorted(r['gapId'] for r in open_),'| without field',sum(r['fieldKey'] is None for r in rows),'| with recommendation',sum(bool(r['recommendedResearch']) for r in rows),'| with run',sum(r['runId'] is not None for r in rows),'| resolved by claim',sum(r['resolvedByClaimId'] is not None for r in rows),'| longest description',max([len(r['description'] or '') for r in rows] or [0]))
res=[f for f in fields if f['ownerType']=='RESEARCH']; empty=lambda f: f['value'] in (None,'',[])
c=collections.Counter('filled' if not empty(f) else 'conflict' if f['hasConflict'] else 'gap' if f['openGaps'] else 'withheld' if f['hasRestrictedEvidence'] else 'no reason' for f in res)
print('   research fields',len(res),dict(c))
"
done
echo "## 38 one open and one resolved row of $R:"; G "research/gap/get_all/?company_id=$R&limit=100" | python3 -c "
import sys,json
r=json.load(sys.stdin)['data']['data']
for s in ('OPEN','RESOLVED'):
  x=[g for g in r if g['status']==s]
  if x: print(json.dumps(x[0],ensure_ascii=False)[:700])
"
