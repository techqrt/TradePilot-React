#!/bin/zsh
# Backend-only smoke test for GET /api/v1/notes-actions/suggestion/get_all/ and get/ (the recommendations research produced).
# Read-only: only GET requests, apart from method checks on these two read addresses that must answer 405. accept/ and dismiss/ are
# never called. READ_ID (default 50) is a company with real suggestions. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
SL=$API/notes-actions/suggestion/get_all/
SG=$API/notes-actions/suggestion/get/
R=${READ_ID:-50}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }

# call <url> <title> <query> [token]
call() {
  local tok=${4-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$1?$3"); sleep 0.15
  echo "## $2  [?$3]"; printf '%s' "$r" | python3 -c "
import sys,json,collections
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'totalCount' in x:
  rows=x['data']; n=lambda k: dict(collections.Counter(r.get(k) for r in rows))
  print('HTTP',c,'page',x.get('presentPage'),'/',x.get('totalPage'),'total',x['totalCount'],'ids',[r.get('suggestionId') for r in rows][:8],'| state',n('state'),'| type',n('suggestionType'),'| companies',sorted({str(r.get('companyId')) for r in rows})[:8])
elif isinstance(x,dict): print('HTTP',c,'suggestion',x.get('suggestionId'),'company',x.get('companyId'),'claims',x.get('evidenceClaimIds'),'keys',len(x))
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
}
t() { call $SL "$@"; }
g() { call $SG "$@"; }
echo "################ list: access and parameters"
t "1 no token" "company_id=$R" ""; t "2 garbage bearer" "company_id=$R" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$SL?company_id=$R")"; done
t "4 no parameters" "limit=100"; t "5 company_id abc" "company_id=abc"; t "6 zero" "company_id=0"; t "7 never existed" "company_id=999999"; t "8 huge" "company_id=99999999999999999999"; t "9 deleted company #47" "company_id=47"; t "10 company_id empty, observing" "company_id=&limit=100"; t "11 repeated, observing" "company_id=999999&company_id=$R"
echo "################ list: company $R"
t "12 default" "company_id=$R"; t "13 limit 100" "company_id=$R&limit=100"; t "14 limit 3 page 2" "company_id=$R&limit=3&page_num=2"; t "15 past the end" "company_id=$R&limit=3&page_num=99"; t "16 limit 0" "company_id=$R&limit=0"; t "17 limit 101" "company_id=$R&limit=101"; t "18 'page' ignored, observing" "company_id=$R&limit=3&page=2"
t "19 oldest first" "company_id=$R&sort_by=generatedAt&sort_order=asc"; t "20 sort unknown" "company_id=$R&sort_by=bogus"; t "21 SUGGESTED" "company_id=$R&state=SUGGESTED"; t "22 ACCEPTED" "company_id=$R&state=ACCEPTED"; t "23 state bogus" "company_id=$R&state=BOGUS"; t "24 type RESEARCH_GAP" "company_id=$R&suggestion_type=RESEARCH_GAP"; t "25 type bogus" "company_id=$R&suggestion_type=BOGUS"
t "26 min_confidence 50" "company_id=$R&min_confidence=50"; t "27 min_confidence 101" "company_id=$R&min_confidence=101"; t "28 min_confidence abc" "company_id=$R&min_confidence=abc"; t "29 contact never existed, observing" "company_id=$R&contact_id=999999"; t "30 contact of another company, observing" "company_id=$R&contact_id=1"; t "31 search" "company_id=$R&search_key=identity"; t "32 verification INFERRED" "company_id=$R&verification_status=INFERRED"; t "33 SALES reads" "company_id=$R&limit=100" $S
t "34 generic filter bad value, observing" "filter_key=companyId&filter_value=abc"; t "35 generic filter key alone, observing" "filter_key=companyId"
echo "################ get"
FIRST=$(G "notes-actions/suggestion/get_all/?company_id=$R&limit=1" | json "['data']['data'][0]['suggestionId']")
g "36 no token" "suggestion_id=$FIRST" ""; for method in POST PUT PATCH DELETE; do echo "## 37 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$SG?suggestion_id=$FIRST")"; done
g "38 missing" ""; g "39 abc" "suggestion_id=abc"; g "40 zero" "suggestion_id=0"; g "41 never existed" "suggestion_id=999999"; g "42 huge" "suggestion_id=99999999999999999999"; g "43 one real" "suggestion_id=$FIRST"; g "44 SALES reads" "suggestion_id=$FIRST" $S; g "45 repeated, observing" "suggestion_id=999999&suggestion_id=$FIRST"; g "46 values" "suggestion_id=$FIRST&values=suggestionId,title"

echo "################ every suggestion"
python3 -I - "$API" "$M" <<'EOF'
import sys,json,collections,urllib.request
api,tok=sys.argv[1:3]
def get(p):
    with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers={'Authorization':'Bearer '+tok}),timeout=30) as f: return json.load(f)['data']
rows=[]; page=1
while True:
    d=get(f'notes-actions/suggestion/get_all/?limit=100&page_num={page}'); rows+=d['data']
    if page>=d['totalPage']: break
    page+=1
print('total',len(rows),'| companies',dict(collections.Counter(r['companyId'] for r in rows)))
for k in ('state','suggestionType','verificationStatus','priorityHint','suggestedWindow','label','generatedBy','confidence','contactId'):
    print(' ',k,dict(collections.Counter(str(r.get(k))[:60] for r in rows)))
print('  filled: rationale',sum(bool(r['rationale']) for r in rows),'missingInformation',sum(bool(r['missingInformation']) for r in rows),'run',sum(r['researchRunId'] is not None for r in rows),'claims>0',sum(r['evidenceClaimCount']>0 for r in rows),'| longest body',max(len(r['body']) for r in rows),'rationale',max(len(r['rationale']) for r in rows))
bad=[]
for r in rows:
    one=get(f"notes-actions/suggestion/get/?suggestion_id={r['suggestionId']}")
    ids=one['evidenceClaimIds']
    claims=[]; p=1
    while True:
        d=get(f"evidence/claim/get_all/?company_id={r['companyId']}&limit=100&page_num={p}"); claims+=d['data']
        if p>=d['totalPage']: break
        p+=1
    have={c['claimId']:c for c in claims}
    missing=[i for i in ids if i not in have]
    cats=len({have[i]['sourceType'] for i in ids if i in have})
    if len(ids)!=r['evidenceClaimCount'] or missing or cats!=r['evidenceSourceCategoryCount'] or {k:v for k,v in one.items() if k not in ('evidenceClaimIds',)}!={k:v for k,v in r.items() if k not in ('evidenceClaimIds',)}:
        bad.append((r['suggestionId'],len(ids),r['evidenceClaimCount'],'missing',missing,cats,r['evidenceSourceCategoryCount'],sorted(set(one)^set(r))))
print('suggestions whose get differs from the list, or cites claims the claim list does not show:',len(bad))
for b in bad[:12]: print('  ',b)
for t in sorted({r['suggestionType'] for r in rows}):
    r=[x for x in rows if x['suggestionType']==t][0]; print('---',json.dumps(r,ensure_ascii=False)[:900])
EOF
