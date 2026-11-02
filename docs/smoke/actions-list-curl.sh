#!/bin/zsh
# Backend-only, READ-ONLY smoke test for GET /api/v1/notes-actions/action/get_all/ (and /count/ for cross-checks). Only GET requests.
# Needs the SMOKE actions created by actions-seed.sh (ids 1 to 9) for the populated cases; without them only the auth/validation cases are meaningful.
API=http://127.0.0.1:8000/api/v1
URL=$API/notes-actions/action/get_all/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
get() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 "${hdr[@]}" "$URL$2"; }
# brief <title> <response>: status line, request id, then total/ids/names for a list or the raw tail for an error
brief() {
  echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'
  echo "$2" | tail -1 | python3 -c "
import sys,json
t=sys.stdin.read()
try:
    d=json.loads(t)
except Exception:
    print(t[:300]); sys.exit()
if d.get('status') and isinstance(d.get('data'),dict) and 'data' in d['data']:
    p=d['data']; print('  page',p['presentPage'],'of',p['totalPage'],'| total',p['totalCount'],'| next' if p.get('nextPageUrl') else '| no next','|',[(a.get('actionId'),a.get('status'),a.get('priority'),(a.get('dueAt') or '-')[5:16]) if 'status' in a else a for a in p['data']][:12])
else:
    print(' ',t[:340])
"
  echo
}
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
echo "################ auth and roles"
brief "1 no token" "$(get '' '')"
brief "2 garbage bearer" "$(get 'not.a.token' '')"
brief "3 ADMIN default" "$(get $A '')"
brief "4 MANAGER default" "$(get $M '')"
brief "5 SALES default (does a SALES user see everyone's actions?)" "$(get $S '')"
echo "################ paging"
brief "6 limit=3 page_num=1" "$(get $A '?limit=3&page_num=1')"
brief "7 limit=3 page_num=2" "$(get $A '?limit=3&page_num=2')"
brief "8 limit=3 page_num=3" "$(get $A '?limit=3&page_num=3')"
brief "9 limit=3 page_num=4 (past the end)" "$(get $A '?limit=3&page_num=4')"
brief "10 limit=3 page=2 (the prompt's name: ignored?)" "$(get $A '?limit=3&page=2')"
brief "11 limit=0" "$(get $A '?limit=0')"
brief "12 limit=101" "$(get $A '?limit=101')"
brief "13 limit=abc" "$(get $A '?limit=abc')"
brief "14 page_num=0" "$(get $A '?page_num=0')"
echo "################ order"
brief "15 default order (newest first?)" "$(get $A '?limit=20')"
brief "16 sort_by=dueAt asc" "$(get $A '?limit=20&sort_by=dueAt&sort_order=asc')"
brief "17 sort_by=dueAt desc" "$(get $A '?limit=20&sort_by=dueAt&sort_order=desc')"
brief "18 sort_by=priority asc" "$(get $A '?limit=20&sort_by=priority&sort_order=asc')"
brief "19 sort_by=status desc" "$(get $A '?limit=20&sort_by=status&sort_order=desc')"
brief "20 sort_by=createdAt asc" "$(get $A '?limit=20&sort_by=createdAt&sort_order=asc')"
brief "21 sort_by=nonsense" "$(get $A '?sort_by=nonsense')"
brief "22 sort_order=sideways" "$(get $A '?sort_by=dueAt&sort_order=sideways')"
echo "################ filters (single)"
for s in OPEN IN_PROGRESS DONE DRAFT CANCELLED BOGUS open; do brief "status=$s" "$(get $A "?limit=20&status=$s")"; done
for p in HIGH MEDIUM LOW BOGUS; do brief "priority=$p" "$(get $A "?limit=20&priority=$p")"; done
for t in CALL EMAIL MEETING SEND_SAMPLE SEND_QUOTATION FOLLOW_UP OTHER BOGUS; do brief "action_type=$t" "$(get $A "?limit=20&action_type=$t")"; done
for c in CALL EMAIL MEETING BOGUS; do brief "channel=$c" "$(get $A "?limit=20&channel=$c")"; done
for o in INTERESTED NO_RESPONSE BOGUS; do brief "outcome=$o" "$(get $A "?limit=20&outcome=$o")"; done
brief "company_id=26" "$(get $A '?limit=20&company_id=26')"
brief "company_id=27" "$(get $A '?limit=20&company_id=27')"
brief "company_id=14 (the owner's contacts company: no actions)" "$(get $A '?limit=20&company_id=14')"
brief "company_id=999999 (never existed)" "$(get $A '?company_id=999999')"
brief "company_id=7 (a deactivated company: 404 per the schema)" "$(get $A '?company_id=7')"
brief "company_id=abc" "$(get $A '?company_id=abc')"
brief "contact_id=15" "$(get $A '?limit=20&contact_id=15')"
brief "contact_id=999999" "$(get $A '?limit=20&contact_id=999999')"
brief "assigned_to=me as SALES" "$(get $S '?limit=20&assigned_to=me')"
brief "assigned_to=me as MANAGER" "$(get $M '?limit=20&assigned_to=me')"
brief "assigned_to=3" "$(get $A '?limit=20&assigned_to=3')"
brief "assigned_to=abc" "$(get $A '?assigned_to=abc')"
brief "assigned_to=999999" "$(get $A '?assigned_to=999999')"
echo "################ due filters"
for d in overdue today this_week bogus; do brief "due=$d" "$(get $A "?limit=20&due=$d")"; done
brief "due_from=2026-11-02T00:00:00Z due_to=2026-11-06T00:00:00Z" "$(get $A '?limit=20&due_from=2026-11-02T00:00:00Z&due_to=2026-11-06T00:00:00Z')"
brief "due_from only" "$(get $A '?limit=20&due_from=2026-11-04T00:00:00Z')"
brief "due_from=not-a-date" "$(get $A '?due_from=not-a-date')"
brief "due_from=2026-11-04 (date only)" "$(get $A '?limit=20&due_from=2026-11-04')"
brief "due_from after due_to" "$(get $A '?due_from=2026-12-01T00:00:00Z&due_to=2026-11-01T00:00:00Z')"
echo "################ created dates (DD-MM-YY)"
brief "from_date=01-11-26" "$(get $A '?limit=20&from_date=01-11-26')"
brief "from_date=03-11-26 (after all of them)" "$(get $A '?limit=20&from_date=03-11-26')"
brief "to_date=01-11-26 (before all of them)" "$(get $A '?limit=20&to_date=01-11-26')"
brief "from_date=2026-11-01 (ISO: a 400 like the companies list?)" "$(get $A '?from_date=2026-11-01')"
echo "################ search and the filter pair"
brief "search_key=overdue" "$(get $A '?limit=20&search_key=overdue')"
brief "search_key=Hostile (hostile title)" "$(get $A '?limit=20&search_key=Hostile')"
brief "search_key=zzzznothing" "$(get $A '?limit=20&search_key=zzzznothing')"
brief "search_key=SMOKE-ts (title prefix)" "$(get $A '?limit=20&search_key=SMOKE-')"
brief "filter_key=status filter_value=DONE" "$(get $A '?limit=20&filter_key=status&filter_value=DONE')"
brief "filter_key=priority filter_value=HIGH" "$(get $A '?limit=20&filter_key=priority&filter_value=HIGH')"
brief "filter_key=createdById filter_value=3" "$(get $A '?limit=20&filter_key=createdById&filter_value=3')"
brief "filter_key=origin filter_value=USER_ENTERED" "$(get $A '?limit=20&filter_key=origin&filter_value=USER_ENTERED')"
brief "filter_key=status only (half pair)" "$(get $A '?limit=20&filter_key=status')"
brief "filter_value=DONE only (half pair)" "$(get $A '?limit=20&filter_value=DONE')"
brief "filter_key=bogus filter_value=1" "$(get $A '?filter_key=bogus&filter_value=1')"
brief "filter_key=status filter_value=BOGUS" "$(get $A '?filter_key=status&filter_value=BOGUS')"
brief "filter_key=companyId filter_value=abc" "$(get $A '?filter_key=companyId&filter_value=abc')"
echo "################ combinations and values"
brief "status=OPEN + assigned_to=3 + priority=HIGH" "$(get $A '?limit=20&status=OPEN&assigned_to=3&priority=HIGH')"
brief "status=OPEN + company_id=27" "$(get $A '?limit=20&status=OPEN&company_id=27')"
brief "values=actionId,title" "$(get $A '?limit=2&values=actionId,title')"
brief "values=nonsense" "$(get $A '?values=nonsense')"
echo "################ one full row (default list, first item)"
get $A '?limit=1' | tail -1 | python3 -c "import sys,json;print(json.dumps(json.load(sys.stdin)['data']['data'][0],indent=1))"
echo "################ count cross-check (does count agree with the list for the same filters?)"
for q in "" "?status=OPEN" "?company_id=26" "?due=overdue" "?assigned_to=3" "?priority=HIGH"; do
  l=$(get $A "$q" | tail -1 | json "['data']['totalCount']"); c=$(curl -s -H "Authorization: Bearer $A" "$API/notes-actions/action/count/$q" | json "['data']['total']")
  echo "list total=$l  count total=$c   for '${q:-(none)}'"
done
curl -s -H "Authorization: Bearer $A" "$API/notes-actions/action/count/" | cut -c1-300; echo
