#!/bin/zsh
# Backend-only smoke test for the reads behind the Evidence review screen: companies/company/get, profile/get, evidence/claim/get_all,
# evidence/conflict/get_all and research/gap/get_all. READ-ONLY: only GET requests (and sign-ins). resolve is never called.
# COMPANIES (default "50 105 14") are read and their five answers compared with each other. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
ENDPOINTS=(companies/company/get profile/get evidence/claim/get_all evidence/conflict/get_all research/gap/get_all)

# code <token> <url>  -> "HTTP message"
code() {
  local -a hdr; [[ -n "$1" ]] && hdr=(-H "Authorization: Bearer $1")
  curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$2" | python3 -c "
import sys,json
b,c=sys.stdin.read().rsplit('\n',1)
try: d=json.loads(b); print(c,d.get('message'),'' if d.get('status') else json.dumps(d.get('error'))[:160])
except Exception: print(c,b[:160])"
}
for e in $ENDPOINTS; do
  echo "################ $e"
  echo "1 no token: $(code '' "$API/$e/?company_id=50")"
  echo "2 garbage bearer: $(code not.a.token "$API/$e/?company_id=50")"
  echo "3 company_id abc: $(code $M "$API/$e/?company_id=abc")"
  echo "4 never existed: $(code $M "$API/$e/?company_id=999999")"
  echo "5 deleted company #47: $(code $M "$API/$e/?company_id=47")"
  echo "6 SALES reads #50: $(code $S "$API/$e/?company_id=50")"
done

echo "################ the five answers agree"
python3 -I - "$API" "$M" "$S" ${=COMPANIES:-50 105 14} <<'EOF'
import sys,json,urllib.request,collections
api,m,s=sys.argv[1:4]
def get(p,tok=m):
    with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers={'Authorization':'Bearer '+tok}),timeout=30) as f: return json.load(f)['data']
def rows(e,c,tok=m):
    out=[]; n=1
    while True:
        d=get(f'{e}/get_all/?company_id={c}&limit=100&page_num={n}',tok); out+=d['data']
        if n>=d['totalPage']: return out
        n+=1
for c in map(int,sys.argv[4:]):
    name=get(f'companies/company/get/?company_id={c}')['displayName']
    fields=[f for mod in get(f'profile/get/?company_id={c}')['modules'] for f in mod['fields']]
    claims=rows('evidence/claim',c); conflicts=rows('evidence/conflict',c); gaps=rows('research/gap',c)
    live=[x for x in claims if x['supersededById'] is None]
    open_=[x for x in conflicts if x['status']=='OPEN']
    value=lambda f: f['value'] not in (None,'',[])
    ok={'profile conflict marks equal the open conflicts': sorted(f['fieldKey'] for f in fields if f['hasConflict'])==sorted(x['fieldKey'] for x in open_),
        'each open conflict has its claims in the list': all(sum(k['conflictSetId']==x['conflictId'] for k in live)==x['claimCount'] for x in open_),
        'profile open gaps equal the open gap rows': sum(len(f['openGaps']) for f in fields)+len(get(f'profile/get/?company_id={c}').get('companyGaps') or [])==sum(g['status']=='OPEN' for g in gaps),
        'every row belongs to this company': all(x['companyId']==c for x in claims+conflicts+gaps),
        'SALES gets the same rows': rows('evidence/claim',c,s)==claims and rows('evidence/conflict',c,s)==conflicts and rows('research/gap',c,s)==gaps}
    print(f"#{c} {name}: fields with a value {sum(map(value,fields))}/{len(fields)} | claims {len(claims)} ({len(live)} in force) | conflicts {len(conflicts)} ({len(open_)} open) | open gaps {sum(g['status']=='OPEN' for g in gaps)}")
    print('   compliance',dict(collections.Counter(str(x['complianceStatus']) for x in live)),'| status',dict(collections.Counter(x['verificationStatus'] for x in live)))
    for k,v in ok.items(): print('   ','OK ' if v else '!!!',k)
EOF
