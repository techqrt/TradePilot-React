#!/bin/zsh
# Backend-only smoke test for the creator's name on companies: createdByName in companies/company/get_all and companies/company/get.
# READ-ONLY: only GET requests (and sign-ins). ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }

python3 -I - "$API" "$M" "$S" <<'EOF'
import sys,json,collections,urllib.request,urllib.error
api,m,s=sys.argv[1:4]
def raw(p,tok=m):
    head={'Authorization':'Bearer '+tok} if tok else {}
    try:
        with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers=head),timeout=30) as f: return f.status,json.load(f)
    except urllib.error.HTTPError as e:
        try: return e.code,json.load(e)
        except Exception: return e.code,{}
def short(code,body):
    d=body.get('data')
    if body.get('status') and isinstance(d,dict) and 'data' in d: return f"{code} rows {len(d['data'])} of {d['totalCount']} keys {sorted(d['data'][0]) if d['data'] else []}"
    if body.get('status'): return f"{code} {json.dumps(d)[:200]}"
    return f"{code} {body.get('message')} {json.dumps(body.get('error'))[:200]}"
ok={}
for name,p in (('list','companies/company/get_all/?limit=1'),('one','companies/company/get/?company_id=50')):
    a,b=raw(p,''),raw(p,'not.a.token'); print(f'1 {name}, no token: {a[0]} | garbage bearer: {b[0]}')
    ok[f'{name}: 401 without a valid token']=a[0]==401 and b[0]==401
rows=[]; n=1
while True:
    d=raw(f'companies/company/get_all/?limit=100&page_num={n}')[1]['data']; rows+=d['data']
    if n>=d['totalPage']: break
    n+=1
print(f'2 {len(rows)} companies; creators:',dict(collections.Counter((r.get('createdById'),r.get('createdByName')) for r in rows)))
ok['every row has an integer createdById']=all(isinstance(r.get('createdById'),int) for r in rows)
ok['every row has a non-empty text createdByName']=all(isinstance(r.get('createdByName'),str) and r['createdByName'].strip() for r in rows)
names=collections.defaultdict(set)
for r in rows: names[r.get('createdById')].add(r.get('createdByName'))
ok['one name per creator id']=all(len(v)==1 for v in names.values())
bad=[]
for r in rows:
    code,body=raw(f"companies/company/get/?company_id={r['companyId']}")
    d=body.get('data') or {}
    if code!=200 or (d.get('createdById'),d.get('createdByName'))!=(r.get('createdById'),r.get('createdByName')): bad.append((r['companyId'],code,d.get('createdByName')))
ok['the single record gives the same creator as the list, for every company']=not bad
if bad: print('   differences:',bad)
for who,tok in (('MANAGER',m),('SALES',s)):
    me=raw('auth/me/',tok)[1]['data']
    own=names.get(me['userId'])
    print(f"3 {who} is user {me['userId']} named {me['name']!r}; companies show {own}")
    ok[f'{who}: the creator name equals the name of that account']=own in (None,{me['name']})
sales=raw('companies/company/get_all/?limit=100',s)[1]['data']['data']
ok['SALES sees the same creators']=[(r['companyId'],r.get('createdByName')) for r in sales]==[(r['companyId'],r.get('createdByName')) for r in rows][:100]
print('4 owner differs from creator, or no owner:',[(r['companyId'],r.get('createdByName'),r.get('ownerName')) for r in rows if r.get('ownerId')!=r.get('createdById')][:25])
print('5 values on the list:',short(*raw('companies/company/get_all/?limit=2&values=displayName,createdByName')))
print('6 values on one record:',short(*raw('companies/company/get/?company_id=50&values=createdByName')))
print('7 sort_by=createdByName:',short(*raw('companies/company/get_all/?limit=2&sort_by=createdByName')))
print('8 filter by creator:',short(*raw('companies/company/get_all/?limit=2&filter_key=createdById&filter_value=2')))
code,body=raw('companies/company/get_all/?limit=100&search_key=Sales')
print('9 search "Sales" (a creator name):',code,[(r['companyId'],r['displayName']) for r in body.get('data',{}).get('data',[])])
for k,v in ok.items(): print('OK ' if v else '!!!',k)
EOF
