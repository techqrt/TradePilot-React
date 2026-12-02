#!/bin/zsh
# Backend-only smoke test for GET /api/v1/research/brief/get/ (the company page's opportunity brief). READ-ONLY: only GET requests,
# apart from method checks on the same read address, which must answer 405. Every company's brief is compared with the endpoints
# the app already uses. Needs TP_ADMIN_*, TP_MANAGER_* and TP_SALES_*.
API=http://127.0.0.1:8000/api/v1
URL=$API/research/brief/get/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
for tok in "$A" "$M" "$S"; do [[ -z "$tok" || "$tok" = None ]] && { echo "!!! could not sign in"; exit 2; }; done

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
if d.get('status'): print('HTTP',c,d.get('message'),'| company',x.get('companyId'),'keys',','.join(x))
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
}
t "1 no token" "$URL?company_id=50" ""; t "2 garbage bearer" "$URL?company_id=50" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X $method -H "Authorization: Bearer $M" "$URL?company_id=50")"; done
t "4 ADMIN reads" "$URL?company_id=50" $A; t "5 MANAGER reads" "$URL?company_id=50"; t "6 SALES reads" "$URL?company_id=50" $S
t "7 no company_id" "$URL"; t "8 empty" "$URL?company_id="; for bad in abc 0 -1 1.5; do t "9 company_id $bad" "$URL?company_id=$bad"; done
t "10 never existed" "$URL?company_id=999999"; t "11 deactivated company" "$URL?company_id=13"; t "12 huge" "$URL?company_id=99999999999999999999"
t "13 repeated, observing which wins" "$URL?company_id=999999&company_id=50"; t "14 unknown extra setting, observing" "$URL?company_id=50&bogus=1"

echo "################ every company's brief against the other endpoints"
python3 -I - "$API" "$M" "$S" "$A" <<'EOF'
import sys,json,time,urllib.request
api,m,s,a=sys.argv[1:5]
def get(p,tok=m):
    with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers={'Authorization':'Bearer '+tok}),timeout=30) as f: return json.load(f)['data']
def every(p):
    rows,n=[],1
    while True:
        d=get(f'{p}{"&" if "?" in p else "?"}limit=100&page_num={n}'); rows+=d['data']
        if n>=d['totalPage']: return rows
        n+=1
FACTS=['company.business_model','product.primary_product_category','company.country','events.buying_trigger','opportunity.recommended_sales_angle','opportunity.key_customer_pain_point']
KEYS={'companyId','companyName','identityConfidence','facts','score','opportunities','suggestions','keyContacts','openConflicts','openGaps','note'}
companies=every('companies/company/get_all/'); bad=[]; notes=set(); kinds={}; statuses=set(); totals=dict(opportunities=0,suggestions=0,contacts=0,scores=0,facts=0)
for c in companies:
    i=c['companyId']; b=get(f'research/brief/get/?company_id={i}'); notes.add(b['note'])
    def check(name,ok,detail=''):
        if not ok: bad.append((i,name,detail))
    check('keys',set(b)==KEYS,sorted(b))
    check('name and confidence',(b['companyName'],b['identityConfidence'])==(c['displayName'],c['identityConfidence']))
    fields={f['fieldKey']:f for mod in get(f'profile/get/?company_id={i}')['modules'] for f in mod['fields']}
    check('facts',b['facts']==[{k:fields[x][k] for k in ('fieldKey','label','value','verificationStatus','confidence','claimCount')} for x in FACTS if x in fields],b['facts'])
    latest=get(f'scoring/score/get_all/?company_id={i}&limit=1')['data']
    check('score',b['score']==({k:latest[0][k] for k in ('scoreId','overallScore','priorityTier','configVersion','computedAt')} if latest else None),b['score'])
    sug=sorted(every(f'notes-actions/suggestion/get_all/?company_id={i}&state=SUGGESTED'),key=lambda r:(r['generatedAt'],r['suggestionId']),reverse=True)[:3]
    check('suggestions',[x['suggestionId'] for x in b['suggestions']]==[x['suggestionId'] for x in sug] and all(x[k]==y[k] for x,y in zip(b['suggestions'],sug) for k in ('suggestionType','title','priorityHint','confidence','verificationStatus')),[x['suggestionId'] for x in b['suggestions']])
    people=every(f'companies/contact/get_all/?company_id={i}')
    want=sorted((p for p in people if not p['doNotContact']),key=lambda p:(p['fullName'],p['contactId']))[:5]
    check('contacts',b['keyContacts']==[{k:p[k] for k in ('contactId','fullName','jobTitle','buyingRole')} for p in want],[x['contactId'] for x in b['keyContacts']])
    check('open conflicts',b['openConflicts']==len(every(f'evidence/conflict/get_all/?company_id={i}&status=OPEN')))
    check('open gaps',b['openGaps']==len(every(f'research/gap/get_all/?company_id={i}&status=OPEN')))
    check('SALES and ADMIN see the same',get(f'research/brief/get/?company_id={i}',s)==b==get(f'research/brief/get/?company_id={i}',a))
    for o in b['opportunities']:
        kinds[o['kind']]=kinds.get(o['kind'],0)+1; statuses.add(o['verificationStatus'])
        check('opportunity shape',set(o)=={'kind','rank','title','rationale','gapDescription','verificationStatus','claimCount','label'} and o['label']=='Recommendation',o)
    totals['opportunities']+=len(b['opportunities']); totals['suggestions']+=len(b['suggestions']); totals['contacts']+=len(b['keyContacts']); totals['scores']+=bool(b['score']); totals['facts']+=sum(f['value'] not in (None,'',[]) for f in b['facts'])
    if b['opportunities'] or b['score']: print(f"company {i}: facts with a value {sum(f['value'] not in (None,'',[]) for f in b['facts'])}/6, score {b['score'] and b['score']['overallScore']}, opportunities {[(o['kind'],o['rank']) for o in b['opportunities']]}, suggestions {len(b['suggestions'])}, contacts {len(b['keyContacts'])}, conflicts {b['openConflicts']}, gaps {b['openGaps']}")
    time.sleep(0.1)
print('companies compared:',len(companies),'| totals:',totals,'| opportunity kinds:',kinds,'| their statuses:',statuses)
print('notes:',notes)
sample=get('research/brief/get/?company_id=50'); print(json.dumps({k:sample[k] for k in ('facts','opportunities','suggestions','keyContacts')},indent=1)[:3500])
print('differences:',len(bad))
for x in bad[:20]: print('  !!!',x)
EOF
