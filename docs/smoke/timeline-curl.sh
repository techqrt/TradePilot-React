#!/bin/zsh
# Backend-only smoke test for GET /api/v1/notes-actions/timeline/get_all/ (a company's or contact's history). The endpoint is read-only, but to see
# notes this script CREATES temporary data: two throwaway companies ("SMOKE-<ts> timeline N") with contacts, follow-ups and notes. It deletes both
# companies at the end, which hides everything under them. It deletes only ids it created itself. Companies, contacts, follow-ups and the history of
# every company that already existed are compared before and after. Created ids go to $TP_SCRATCH/created-companies.txt. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
TL=$API/notes-actions/timeline/get_all/
TS=$(date +%s)
TMP=${TP_SCRATCH:-/tmp}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']$3"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD "['accessToken']"); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD "['accessToken']")
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }
MID=$(curl -s -H "Authorization: Bearer $M" $API/auth/me/ | json "['data']['userId']")
SID=$(curl -s -H "Authorization: Bearer $S" $API/auth/me/ | json "['data']['userId']")

EXISTING=($(G 'companies/company/get_all/?limit=100' | python3 -c "import sys,json;print(' '.join(str(c['companyId']) for c in json.load(sys.stdin)['data']['data']))"))
snap() { # <suffix>
  G 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/tl-companies-$1.txt
  G 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/tl-contacts-$1.txt
  G 'notes-actions/action/get_all/?limit=100' | json "['data']" > $TMP/tl-actions-$1.txt
  G 'notes-actions/note/get_all/?limit=100' | json "['data']" > $TMP/tl-notes-$1.txt
  : > $TMP/tl-history-$1.txt
  for id in $EXISTING; do G "notes-actions/timeline/get_all/?company_id=$id&limit=100" | json "['data']" >> $TMP/tl-history-$1.txt; done
}
snap before; echo "before: ${#EXISTING} companies"

COMPANIES=()
post() { # <token> <path> <json> <id key> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" --data-binary "$3" $API/$2); sleep 0.15
  NEW=$(print -r -- "$r" | json "['data']['$4']"); [[ -z "$NEW" || "$NEW" = None ]] && { print -r -- "!!! setup failed at $2: $r" | cut -c1-300; sweep; exit 2; }
}
sweep() { for id in $COMPANIES; do r=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$id"); [[ $r = 200 ]] && echo "deleted throwaway company #$id"; done; }
mkco() { post $M companies/company/create/ "{\"display_name\":\"SMOKE-$TS timeline $1\",\"owner_id\":$MID}" companyId; COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $1 (throwaway for the timeline tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $1"; }

echo; echo "################ setup"
mkco A; A=$NEW; mkco "E deleted before the read"; E=$NEW
post $M companies/contact/create/ "{\"company_id\":$A,\"full_name\":\"SMOKE-$TS Main\"}" contactId; C1=$NEW
post $M companies/contact/create/ "{\"company_id\":$A,\"full_name\":\"SMOKE-$TS Gone later\"}" contactId; C2=$NEW
post $M companies/contact/create/ "{\"company_id\":$A,\"full_name\":\"SMOKE-$TS No history\"}" contactId; C3=$NEW
AC=notes-actions/action/create/
post $M $AC "{\"company_id\":$A,\"contact_id\":$C1,\"action_type\":\"CALL\",\"status\":\"DONE\",\"outcome\":\"INTERESTED\",\"completed_at\":\"2026-01-15T10:00:00Z\",\"title\":\"logged long ago\"}" actionId; DONE=$NEW
post $M $AC "{\"company_id\":$A,\"contact_id\":$C1,\"action_type\":\"EMAIL\",\"status\":\"OPEN\",\"assigned_to_id\":$SID,\"due_at\":\"2026-01-20T09:00:00Z\",\"title\":\"open and overdue\",\"priority\":\"HIGH\",\"channel\":\"EMAIL\"}" actionId; OPEN=$NEW
post $S $AC "{\"company_id\":$A,\"contact_id\":$C1,\"action_type\":\"MEETING\",\"title\":\"draft to cancel\"}" actionId; CANC=$NEW
echo "cancel: $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"action_id\":$CANC,\"status\":\"CANCELLED\"}" $API/notes-actions/action/update_status/)"
post $M $AC "{\"company_id\":$A,\"contact_id\":$C1,\"action_type\":\"OTHER\",\"title\":\"deleted follow-up\"}" actionId; DELA=$NEW
post $M $AC "{\"company_id\":$A,\"action_type\":\"OTHER\",\"title\":\"company only follow-up\"}" actionId; COA=$NEW
post $M $AC "{\"company_id\":$A,\"contact_id\":$C2,\"action_type\":\"OTHER\",\"title\":\"follow-up of the contact deleted later\"}" actionId; C2A=$NEW
NC=notes-actions/note/create/
post $M $NC "{\"company_id\":$A,\"contact_id\":$C1,\"content\":\"line one\\nline two <img src=x onerror=alert(1)> é ₹\"}" noteId; N1=$NEW
post $S $NC "{\"company_id\":$A,\"contact_id\":$C1,\"note_type\":\"MEETING\",\"content\":\"written by sales\"}" noteId; N2=$NEW
post $M $NC "{\"company_id\":$A,\"contact_id\":$C1,\"parent_note_id\":$N2,\"content\":\"a reply\"}" noteId; N3=$NEW
post $M $NC "{\"company_id\":$A,\"contact_id\":$C1,\"note_type\":\"OBJECTION\",\"verification_status\":\"CONFLICTING\",\"content\":\"contradicts what we knew\"}" noteId; N4=$NEW
post $M $NC "{\"company_id\":$A,\"contact_id\":$C1,\"action_id\":$DONE,\"note_type\":\"CALL\",\"content\":\"about the logged call\"}" noteId; N5=$NEW
post $M $NC "{\"company_id\":$A,\"contact_id\":$C1,\"content\":\"this note is deleted\"}" noteId; DELN=$NEW
post $M $NC "{\"company_id\":$A,\"content\":\"company only note\"}" noteId; CON=$NEW
post $M $NC "{\"company_id\":$A,\"contact_id\":$C2,\"content\":\"note of the contact deleted later\"}" noteId; C2N=$NEW
post $M $NC "{\"company_id\":$A,\"contact_id\":$C1,\"content\":\"$(printf 'long %.0s' {1..999})\"}" noteId; LONG=$NEW
echo "delete note: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/notes-actions/note/delete/?note_id=$DELN")  delete follow-up: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/notes-actions/action/delete/?action_id=$DELA")  delete company E: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$E")"
echo "ids: A=$A C1=$C1 C2=$C2 C3=$C3 actions done=$DONE open=$OPEN cancelled=$CANC deleted=$DELA company=$COA  notes $N1 $N2 reply=$N3 $N4 $N5 deleted=$DELN company=$CON long=$LONG"

# t <title> <query> [token]  -> status, message, errors, then one line per row
t() {
  local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 8 "${hdr[@]}" "$TL?$2"); sleep 0.15
  echo "## $1  [?$2]"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict):
  print('HTTP',c,'page',x.get('presentPage'),'/',x.get('totalPage'),'total',x.get('totalCount'),'rows',[(r['kind'][0],r['id']) for r in x['data']])
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:220])
"
}

echo; echo "################ access and shape"
t "1 no token" "contact_id=$C1" ""
t "2 garbage bearer" "contact_id=$C1" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$TL?contact_id=$C1")"; done
t "4 no parameters" ""
t "5 contact_id abc" "contact_id=abc"; t "6 contact_id 0" "contact_id=0"; t "7 contact_id -1" "contact_id=-1"; t "8 contact_id 1.5" "contact_id=$C1.5"
t "9 contact_id never existed" "contact_id=999999"; t "10 contact_id huge" "contact_id=99999999999999999999"; t "11 contact_id empty" "contact_id="
t "12 company_id abc" "company_id=abc"; t "13 company_id never existed" "company_id=999999"; t "14 company_id huge" "company_id=99999999999999999999"
t "15 deleted company E" "company_id=$E"

echo; echo "################ the history"
t "16 contact C1 (newest first)" "contact_id=$C1&limit=100"
t "17 company A" "company_id=$A&limit=100"
t "18 C1 with its own company" "company_id=$A&contact_id=$C1&limit=100"
t "19 C1 with ANOTHER existing company" "company_id=26&contact_id=$C1&limit=100"
t "20 contact with no history" "contact_id=$C3"
t "21 contact C2 before its deletion" "contact_id=$C2"
t "22 repeated contact_id (C3 then C1), observing" "contact_id=$C3&contact_id=$C1&limit=3"
echo "full rows for C1:"; G "notes-actions/timeline/get_all/?contact_id=$C1&limit=100" | python3 -c "
import sys,json
for r in json.load(sys.stdin)['data']['data']:
  r={k:v for k,v in r.items() if v is not None and k not in('companyId','contactId','contactName')}
  if len(r.get('content') or '')>80: r['content']=r['content'][:50]+'… (%d chars)'%len(r['content'])
  print(' ',json.dumps(r,ensure_ascii=False))"

echo; echo "################ filters, order, paging (C1)"
t "23 kind NOTE" "contact_id=$C1&kind=NOTE&limit=100"; t "24 kind ACTION" "contact_id=$C1&kind=ACTION&limit=100"; t "25 kind SUGGESTION_DECISION" "contact_id=$C1&kind=SUGGESTION_DECISION"
t "26 kind nonsense" "contact_id=$C1&kind=BOGUS"; t "27 kind lower case, observing" "contact_id=$C1&kind=note"; t "28 kind empty, observing" "contact_id=$C1&kind=&limit=100"
t "29 sort asc" "contact_id=$C1&sort_order=asc&limit=100"; t "30 sort nonsense" "contact_id=$C1&sort_order=sideways&limit=3"
t "31 limit 4 page 1" "contact_id=$C1&limit=4"; t "32 limit 4 page 2" "contact_id=$C1&limit=4&page_num=2"; t "33 limit 4 page 3" "contact_id=$C1&limit=4&page_num=3"
t "34 past the end" "contact_id=$C1&limit=4&page_num=9"; t "35 page past end on an empty history, observing" "contact_id=$C3&page_num=2"
t "36 'page' instead of page_num, observing" "contact_id=$C1&limit=4&page=2"
t "37 limit 0" "contact_id=$C1&limit=0"; t "38 limit 101" "contact_id=$C1&limit=101"; t "39 limit abc" "contact_id=$C1&limit=abc"; t "40 page_num 0" "contact_id=$C1&page_num=0"; t "41 page_num abc" "contact_id=$C1&page_num=abc"
t "42 no limit (the default), observing" "contact_id=$C1"
today=$(date -u +%d-%m-%y)
t "43 from today" "contact_id=$C1&from_date=$today&limit=100"; t "44 to 15-01-26 (both ends included)" "contact_id=$C1&to_date=15-01-26&limit=100"
t "45 from=to=15-01-26" "contact_id=$C1&from_date=15-01-26&to_date=15-01-26"; t "46 from after to, observing" "contact_id=$C1&from_date=$today&to_date=01-01-26"
t "47 ISO date" "contact_id=$C1&from_date=2026-01-15"; t "48 impossible date" "contact_id=$C1&from_date=31-02-26"
t "49 unknown parameters, observing" "contact_id=$C1&search_key=zzz&sort_by=title&filter_key=companyId&filter_value=abc&limit=3"
t "50 values, observing" "contact_id=$C1&values=title,bogus&limit=2"

echo; echo "################ roles"
t "51 SALES reads C1" "contact_id=$C1&limit=100" $S

echo; echo "################ after deleting contact C2"
echo "delete C2: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/contact/delete/?contact_id=$C2")"
t "52 deleted contact" "contact_id=$C2"
t "53 company A still lists what C2 had? observing" "company_id=$A&limit=100"
G "notes-actions/timeline/get_all/?company_id=$A&limit=100" | python3 -c "
import sys,json
for r in json.load(sys.stdin)['data']['data']:
  if r['id'] in ($C2A,$C2N): print('  ',r['kind'],r['id'],'contactId',r['contactId'],'contactName',r['contactName'])"

echo; echo "################ cleanup"
sweep
t "54 contact of a deleted company" "contact_id=$C1"
snap after
for kind in companies contacts actions notes history; do
  cmp -s $TMP/tl-$kind-before.txt $TMP/tl-$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! pre-existing $kind differ from before"
done
