#!/bin/zsh
# Backend-only smoke test for GET /api/v1/dictionary/field/get_all/. READ-ONLY (GET requests, plus one POST expected to answer 405).
# Prints each case's HTTP code and a short result, then checks the shape of every field and that MANAGER and SALES get the same list.
API=http://127.0.0.1:8000/api/v1
LIST=$API/dictionary/field/get_all/
TMP=${TP_SCRATCH:-/tmp}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
brief() { python3 -c "
import sys,json
raw=sys.stdin.read()
try: d=json.loads(raw)
except Exception: print('  non-JSON:',raw[:160]); sys.exit()
x=d.get('data')
if d.get('status') and isinstance(x,dict) and 'data' in x:
    r=x['data']
    print('  page',x['presentPage'],'/',x['totalPage'],'total',x['totalCount'],'rows',len(r),'first',[f.get('fieldKey',f) for f in r[:3]],'next' if x.get('nextPageUrl') else '')
else: print(' ',json.dumps({k:d.get(k) for k in ('message','error')})[:300])
"; }
# c <title> <query> [token]
c() { local t=${3-$M}; local -a hdr; [[ -n "$t" ]] && hdr=(-H "Authorization: Bearer $t"); local out; out=$(curl -s -g --max-time 8 -w $'\n%{http_code}' "${hdr[@]}" "$LIST$2"); echo "## $1 -> HTTP ${out##*$'\n'}"; print -r -- "${out%$'\n'*}" | brief; sleep 0.15; }

c "1 no token" "" ""
c "2 garbage bearer" "" "not.a.token"
c "3 defaults" ""
c "4 limit=100 page 1" "?limit=100"
c "5 limit=100 page 2" "?limit=100&page_num=2"
c "6 page past the end" "?limit=100&page_num=3"
c "7 page= instead of page_num" "?limit=100&page=2"
c "8 limit=101" "?limit=101"
c "9 limit=0" "?limit=0"
c "10 limit=abc" "?limit=abc"
c "11 page_num=0" "?page_num=0"
c "12 module=PEOPLE_DECISION_MAKERS" "?module=PEOPLE_DECISION_MAKERS"
c "13 module=NOPE" "?module=NOPE"
c "14 owner_type=SALES" "?owner_type=SALES&limit=100"
c "15 owner_type=nope" "?owner_type=nope"
c "16 dictionary_status=APPROVED" "?dictionary_status=APPROVED"
c "17 dictionary_status=DRAFT" "?dictionary_status=DRAFT"
c "18 dictionary_status=DEPRECATED" "?dictionary_status=DEPRECATED"
c "19 search_key=email" "?search_key=email&limit=100"
c "20 search_key=zzzz" "?search_key=zzzz-none"
c "21 sort_by=sortOrder asc" "?sort_by=sortOrder&sort_order=asc"
c "22 sort_by=label desc" "?sort_by=label&sort_order=desc"
c "23 sort_by=nope" "?sort_by=nope"
c "24 sort_order=sideways" "?sort_by=label&sort_order=sideways"
c "25 filter dataType=EMAIL" "?filter_key=dataType&filter_value=EMAIL&limit=100"
c "26 filter dataType=NOPE" "?filter_key=dataType&filter_value=NOPE"
c "27 filter_key alone" "?filter_key=module"
c "28 filter_value alone" "?filter_value=SALES"
c "29 filter_key=uiGroup (not listed)" "?filter_key=uiGroup&filter_value=x"
c "30 filter_key=nope" "?filter_key=nope&filter_value=x"
c "31 from_date DD-MM-YY" "?from_date=01-01-20"
c "32 from_date ISO" "?from_date=2020-01-01"
c "33 values=fieldKey,label" "?values=fieldKey,label"
c "34 values=nope" "?values=nope"
echo "## 35 POST -> HTTP $(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $M" $LIST)"
c "36 SALES defaults" "" $S

echo; echo "################ shape of every field (both pages)"
for who in M S; do t=${(P)who}; for p in 1 2; do curl -s -H "Authorization: Bearer $t" "$LIST?limit=100&page_num=$p" > $TMP/dict-$who-$p.json; done; done
python3 - "$TMP" <<'EOF'
import json, sys, collections as C
tmp=sys.argv[1]
def load(w): return [f for p in (1,2) for f in json.load(open(f'{tmp}/dict-{w}-{p}.json'))['data']['data']]
m,s=load('M'),load('S')
print('fields',len(m),'| unique ids',len({f['fieldDefinitionId'] for f in m}),'| unique keys',len({f['fieldKey'] for f in m}),'| MANAGER == SALES:',m==s)
print('key sets:',C.Counter(tuple(sorted(f)) for f in m).most_common(1)[0][1],'of',len(m),'share:',sorted(m[0]))
for k in ('module','uiGroup','dataType','cardinality','ownerType','dictionaryStatus','version','allowUserEntry','isRequiredForStop','requiredConfidence','minSourceCategories','approvedById'):
    print(f'{k}:',dict(C.Counter(f[k] for f in m)))
print('types of enumValues:',dict(C.Counter(type(f['enumValues']).__name__ for f in m)))
for f in [f for f in m if f['enumValues']][:4]: print('  ',f['fieldKey'],f['dataType'],json.dumps(f['enumValues'])[:220])
print('description: empty',sum(not f['description'] for f in m),'longest',max(len(f['description'] or '') for f in m))
print('sample:',json.dumps(m[0])[:700])
print('default order is by sortOrder:',[f['sortOrder'] for f in m]==sorted(f['sortOrder'] for f in m),'| unique sortOrder',len({f['sortOrder'] for f in m}))
groups=[];[groups.append(f['uiGroup']) for f in sorted(m,key=lambda f:(f['sortOrder'],f['fieldDefinitionId'])) if f['uiGroup'] not in groups];print('groups in sort order:',groups)
prof=None
EOF
