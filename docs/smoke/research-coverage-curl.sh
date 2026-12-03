#!/bin/zsh
# Backend-only smoke test for GET /api/v1/research/coverage/get/ (a company's source coverage). READ-ONLY: only GET requests, apart
# from method checks on the same read address, which must answer 405. Every company's answer is compared with the endpoints the
# app already uses. Needs TP_ADMIN_*, TP_MANAGER_* and TP_SALES_*.
API=http://127.0.0.1:8000/api/v1
URL=$API/research/coverage/get/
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

echo "################ every company's coverage against the other endpoints"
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
KEYS={'companyId','companyName','layers','layersFound','layersTotal','fieldsWithEvidence','fieldsBelowMinimumCategories','openGapsByReason'}
dictionary={f['fieldKey']:f for f in every('dictionary/field/get_all/')}
print('dictionary fields:',len(dictionary),'| minimum source categories asked:',sorted({f.get('minSourceCategories') for f in dictionary.values()},key=str))
companies=every('companies/company/get_all/'); bad=[]; layer_names=None; totals=dict(found=0,below=0,evidence=0,gaps=0); types=set(); needed=set()
for c in companies:
    i=c['companyId']; d=get(f'research/coverage/get/?company_id={i}')
    def check(name,ok,detail=''):
        if not ok: bad.append((i,name,detail))
    check('keys',set(d)==KEYS,sorted(d)); check('name',d['companyName']==c['displayName'])
    names=[(l['layer'],tuple(l['sourceTypes'])) for l in d['layers']]; layer_names=layer_names or names; check('same layers',names==layer_names)
    claims=every(f'evidence/claim/get_all/?company_id={i}&current_only=true')
    for l in d['layers']:
        types.update(l['sourceTypes']); rows=[x for x in claims if x['sourceType'] in l['sourceTypes']]
        fields=sum(len({x['fieldKey'] for x in rows if x['sourceType']==t}) for t in l['sourceTypes'])
        latest=max((x['createdAt'] for x in rows),default=None)
        check('layer '+l['layer'],(l['status'],l['claimCount'],l['fieldCount'],l['latestEvidenceAt'])==('FOUND' if rows else 'NOT_FOUND',len(rows),fields,latest),(l['status'],l['claimCount'],l['fieldCount'],l['latestEvidenceAt'],len(rows),fields,latest))
    unmapped={x['sourceType'] for x in claims}-types
    check('every claim source type belongs to a layer',not unmapped,unmapped)
    check('layer totals',(d['layersFound'],d['layersTotal'])==(sum(l['status']=='FOUND' for l in d['layers']),len(d['layers'])))
    gaps={}
    for g in every(f'research/gap/get_all/?company_id={i}&status=OPEN'): gaps[g['reason']]=gaps.get(g['reason'],0)+1
    check('open gaps by reason',{g['reason']:g['count'] for g in d['openGapsByReason']}==gaps and len(d['openGapsByReason'])==len(gaps),(d['openGapsByReason'],gaps))
    fields={f['fieldKey']:f for mod in get(f'profile/get/?company_id={i}')['modules'] for f in mod['fields']}
    stored={k for k,f in fields.items() if f['claimCount']>0}
    check('fields with evidence = profile fields with a claim',d['fieldsWithEvidence']==len(stored),(d['fieldsWithEvidence'],len(stored)))
    for b in d['fieldsBelowMinimumCategories']:
        needed.add(b['categoriesNeeded']); k=b['fieldKey']; current={x['sourceType'] for x in claims if x['fieldKey']==k}
        check('below: '+k,k in stored and b['label']==fields[k]['label'] and b['categoriesFound']<b['categoriesNeeded']==dictionary[k]['minSourceCategories'] and b['categoriesFound']<=len(current),(b,sorted(current)))
    below={b['fieldKey'] for b in d['fieldsBelowMinimumCategories']}
    for k in stored-below:
        check('not listed but short of sources: '+k,len({x['sourceType'] for x in claims if x['fieldKey']==k})>=dictionary[k]['minSourceCategories'],k)
    check('SALES and ADMIN see the same',get(f'research/coverage/get/?company_id={i}',s)==d==get(f'research/coverage/get/?company_id={i}',a))
    totals['found']+=d['layersFound']; totals['below']+=len(below); totals['evidence']+=d['fieldsWithEvidence']; totals['gaps']+=sum(gaps.values())
    if below: print(f"company {i}: layers {d['layersFound']}/{d['layersTotal']}, fields with evidence {d['fieldsWithEvidence']}, below minimum {[(b['fieldKey'],b['categoriesFound'],b['categoriesNeeded']) for b in d['fieldsBelowMinimumCategories']][:4]}")
    time.sleep(0.1)
print('companies compared:',len(companies),'| totals:',totals,'| categories needed seen:',needed)
print('layers:',[n for n,_ in layer_names]); print('source types in layers:',len(types))
print('differences:',len(bad))
for x in bad[:25]: print('  !!!',x)
EOF
