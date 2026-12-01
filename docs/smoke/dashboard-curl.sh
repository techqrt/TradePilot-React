#!/bin/zsh
# Backend-only smoke test for the reads behind the Dashboard: companies/company/get_all (total and newest 5), companies/contact/get_all
# (total), notes-actions/action/count (everyone, and assigned_to=me) and notes-actions/suggestion/get_all?state=SUGGESTED (total).
# READ-ONLY: only GET requests (and sign-ins). Each total is compared with the full lists behind it. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
READS=('companies/company/get_all/?limit=5&sort_by=createdAt&sort_order=desc' 'companies/contact/get_all/?limit=1' 'notes-actions/action/count/' 'notes-actions/action/count/?assigned_to=me' 'notes-actions/suggestion/get_all/?state=SUGGESTED&limit=1')

# code <token> <url>  -> "HTTP message"
code() {
  local -a hdr; [[ -n "$1" ]] && hdr=(-H "Authorization: Bearer $1")
  curl -s -g -w '\n%{http_code}' --max-time 15 "${hdr[@]}" "$2" | python3 -c "
import sys,json
b,c=sys.stdin.read().rsplit('\n',1)
try:
  d=json.loads(b); x=d.get('data') or {}
  extra=json.dumps(d.get('error'))[:160] if not d.get('status') else 'total %s'%x.get('totalCount',x.get('total'))+(' rows %d'%len(x['data']) if 'data' in x else ' %s overdue %s'%(x.get('byStatus'),x.get('overdue')))
  print(c,d.get('message'),extra)
except Exception: print(c,b[:160])"
}
for r in $READS; do
  echo "################ $r"
  echo "1 no token: $(code '' "$API/$r")"
  echo "2 garbage bearer: $(code not.a.token "$API/$r")"
  echo "3 MANAGER: $(code $M "$API/$r")"
  echo "4 SALES: $(code $S "$API/$r")"
done

echo "################ each total against the lists behind it"
python3 -I - "$API" "$M" "$S" <<'EOF'
import sys,json,collections,urllib.request
api,m,s=sys.argv[1:4]
def get(p,tok=m):
    with urllib.request.urlopen(urllib.request.Request(api+'/'+p,headers={'Authorization':'Bearer '+tok}),timeout=30) as f: return json.load(f)['data']
def rows(p,tok=m):
    out=[]; n=1; join='&' if '?' in p else '?'
    while True:
        d=get(f'{p}{join}limit=100&page_num={n}',tok); out+=d['data']
        if n>=d['totalPage']: return out
        n+=1
companies=rows('companies/company/get_all/'); active={c['companyId'] for c in companies}
newest=get('companies/company/get_all/?limit=5&sort_by=createdAt&sort_order=desc')
contacts=rows('companies/contact/get_all/')
per=sum(get(f'companies/contact/get_all/?company_id={c}&limit=1')['totalCount'] for c in active)
actions=rows('notes-actions/action/get_all/')
count=get('notes-actions/action/count/')
waiting=rows('notes-actions/suggestion/get_all/?state=SUGGESTED')
per_s=sum(get(f'notes-actions/suggestion/get_all/?company_id={c}&state=SUGGESTED&limit=1')['totalCount'] for c in active)
by=collections.Counter(a['status'] for a in actions)
ok={}
ok['company total equals the whole list']=newest['totalCount']==len(companies)
ok['newest 5 are the 5 latest by creation time']=[c['createdAt'] for c in newest['data']]==sorted((c['createdAt'] for c in companies),reverse=True)[:5]
ok['company ids are unique across pages']=len(active)==len(companies)
ok['contact total equals the sum over active companies']=get('companies/contact/get_all/?limit=1')['totalCount']==len(contacts)==per
ok['every contact belongs to an active company']=all(c['companyId'] in active for c in contacts)
ok['follow-up counts equal the list, status by status']=count['total']==len(actions) and all(count['byStatus'][k]==by.get(k,0) for k in count['byStatus'])
ok['overdue equals the overdue rows']=count['overdue']==sum(bool(a.get('isOverdue')) for a in actions)==get('notes-actions/action/get_all/?due=overdue&limit=1')['totalCount']
ok['every follow-up belongs to an active company']=all(a['companyId'] in active for a in actions)
for name,tok in (('MANAGER',m),('SALES',s)):
    mine=get('notes-actions/action/count/?assigned_to=me',tok); lst=rows('notes-actions/action/get_all/?assigned_to=me',tok); b=collections.Counter(a['status'] for a in lst)
    ok[f'{name} "assigned to me" counts equal that list']=mine['total']==len(lst) and all(mine['byStatus'][k]==b.get(k,0) for k in mine['byStatus']) and mine['overdue']==sum(bool(a.get('isOverdue')) for a in lst)
    print(f'{name} mine: open {mine["byStatus"]["OPEN"]} in progress {mine["byStatus"]["IN_PROGRESS"]} overdue {mine["overdue"]}')
ok['waiting suggestions: all are SUGGESTED, and equal the sum over active companies']=all(x['state']=='SUGGESTED' for x in waiting) and len(waiting)==per_s==get('notes-actions/suggestion/get_all/?state=SUGGESTED&limit=1')['totalCount']
ok['SALES gets the same totals']=get('companies/company/get_all/?limit=1',s)['totalCount']==len(companies) and get('companies/contact/get_all/?limit=1',s)['totalCount']==len(contacts) and get('notes-actions/action/count/',s)==count and get('notes-actions/suggestion/get_all/?state=SUGGESTED&limit=1',s)['totalCount']==len(waiting)
print(f'companies {len(companies)} | contacts {len(contacts)} | follow-ups {len(actions)} {dict(by)} overdue {count["overdue"]} | waiting suggestions {len(waiting)} across companies {sorted({x["companyId"] for x in waiting})}')
print('newest:',[(c['companyId'],c['displayName']) for c in newest['data']])
print('newest keys',list(newest['data'][0]))
for k,v in ok.items(): print('OK ' if v else '!!!',k)
EOF
