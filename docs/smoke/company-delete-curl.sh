#!/bin/zsh
# Backend-only smoke test for DELETE /api/v1/companies/company/delete/?company_id=<n> (a soft delete, MANAGER or ADMIN).
# WRITES DATA and is NOT reversible through the API. It first CREATES its own throwaway companies ("SMOKE-<ts> company-delete N") with throwaway
# contacts and follow-ups, and deletes ONLY those; anything left is removed in a final sweep. It NEVER sends the id of an existing record: even the
# malformed ids are built from a throwaway id. It starts with a PROBE (one company, one follow-up) and stops there if the follow-up of a deleted
# company could not be removed afterwards. Created ids are appended to $TP_SCRATCH/created-{companies,contacts,actions}.txt.
# A case EXPECTED to be refused that answers 200/201 prints "!!! UNEXPECTED SUCCESS". ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
DEL=$API/companies/company/delete/
TS=$(date +%s)
TMP=${TP_SCRATCH:-/tmp}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']$3"; }
iso() { python3 -c "import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%SZ'))" "$1"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD "['accessToken']"); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD "['accessToken']")
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }
MID=$(curl -s -H "Authorization: Bearer $M" $API/auth/me/ | json "['data']['userId']")
SID=$(curl -s -H "Authorization: Bearer $S" $API/auth/me/ | json "['data']['userId']")

snap() { # <suffix> : every record that exists, to compare before and after
  G 'companies/company/get_all/?page_num=1&limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/companies-$1.txt
  G 'companies/contact/get_all/?page_num=1&limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/contacts-$1.txt
  G 'notes-actions/action/get_all/?page_num=1&limit=100&sort_by=actionId&sort_order=asc' | json "['data']" > $TMP/actions-$1.txt
}
totals() { echo "companies $(G 'companies/company/get_all/?limit=1' | json "['data']['totalCount']"), contacts $(G 'companies/contact/get_all/?limit=1' | json "['data']['totalCount']"), follow-ups $(G 'notes-actions/action/get_all/?limit=1' | json "['data']['totalCount']")"; }
counts() { G 'notes-actions/action/count/' | json "['data']"; }
snap before; echo "before: $(totals)"; echo "before: follow-up counts $(counts)"

COMPANIES=(); ACTIONS=()
mkco() { # <token> <label> <extra json fields> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "{\"display_name\":\"SMOKE-$TS company-delete $2\"${3:+,$3}}" $API/companies/company/create/); sleep 0.3
  NEW=$(echo "$r" | json "['data']['companyId']"); [[ -z "$NEW" || "$NEW" = None ]] && { echo "!!! could not create company $2: $r" | cut -c1-300; NEW=; return 1; }
  COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $2 (throwaway for the company delete tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $2"
}
mkct() { # <company> <label> <extra json fields> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"company_id\":$1,\"full_name\":\"SMOKE-$TS company-delete $2\"${3:+,$3}}" $API/companies/contact/create/); sleep 0.3
  NEW=$(echo "$r" | json "['data']['contactId']"); [[ -z "$NEW" || "$NEW" = None ]] && { echo "!!! could not create contact $2: $r" | cut -c1-300; NEW=; return 1; }
  echo "$NEW $(date -u +%FT%TZ) $2 (throwaway, company $1)" >> $TMP/created-contacts.txt; echo "made contact #$NEW  $2"
}
mkac() { # <company> <label> <extra json fields> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"action_type\":\"CALL\",\"company_id\":$1,\"title\":\"SMOKE-$TS company-delete $2\"${3:+,$3}}" $API/notes-actions/action/create/); sleep 0.3
  NEW=$(echo "$r" | json "['data']['actionId']"); [[ -z "$NEW" || "$NEW" = None ]] && { echo "!!! could not create follow-up $2: $r" | cut -c1-300; NEW=; return 1; }
  ACTIONS+=($NEW); echo "$NEW $(date -u +%FT%TZ) $2 (throwaway, company $1)" >> $TMP/created-actions.txt; echo "made follow-up #$NEW  $2"
}
dele() { local -a hdr; [[ -n "$1" ]] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X ${3:-DELETE} "${hdr[@]}" "$DEL$2"; }
# d <title> <token> <query> [reject] [method]
d() {
  local r; r=$(dele "$2" "$3" "${5:-DELETE}"); sleep 0.3
  echo "## $1"; echo "$r" | grep -i -E '^HTTP' | tr -d '\r'; printf '%s' "$r" | tail -n 1 | cut -c1-360; echo
  [[ "$4" = reject ]] && printf '%s' "$r" | head -n 1 | grep -q ' 200 ' && echo "!!! UNEXPECTED SUCCESS: this delete was expected to be refused"
}
rd() { curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $M" "$API/companies/company/get/?company_id=$1"; }
inlist() { G "companies/company/get_all/?limit=100&search_key=$TS%20company-delete" | python3 -c "import sys,json;print(sorted(c['companyId'] for c in json.load(sys.stdin)['data']['data']))"; }
# call <method> <url> [json] -> "HTTP <code> <message> <error>"
call() {
  local -a body; [[ -n "$3" ]] && body=(-H 'Content-Type: application/json' -d "$3")
  curl -s -w '\n%{http_code}' -X $1 -H "Authorization: Bearer $M" "${body[@]}" "$API/$2" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data'); extra=''
if isinstance(x,dict):
  if 'totalCount' in x: extra='totalCount=%s' % x['totalCount']
  elif 'actionId' in x: extra='status=%s companyId=%s companyName=%s contactId=%s contactName=%s overdue=%s' % tuple(x.get(k) for k in ('status','companyId','companyName','contactId','contactName','isOverdue'))
  elif 'byStatus' in x: extra=json.dumps(x)
print('HTTP',c,d.get('message'),d.get('error') or '',extra)"
}
rmac() { echo "remove follow-up #$1: $(call DELETE "notes-actions/action/delete/?action_id=$1")"; }
sweep() {
  for id in $ACTIONS; do [[ $(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $M" "$API/notes-actions/action/get/?action_id=$id") = 200 ]] && echo "sweep $(rmac $id)"; done
  for id in $COMPANIES; do [[ $(rd $id) = 200 ]] && echo "sweep company #$id: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$DEL?company_id=$id")"; done
}

echo; echo "################ PROBE: one company with one follow-up"
mkco $M "P probe" || exit 2; P=$NEW
mkac $P "P draft" || { sweep; exit 2; }; PF=$NEW
d "0 MANAGER deletes probe #$P" $M "?company_id=$P"
echo "probe follow-up after the delete: $(call GET "notes-actions/action/get/?action_id=$PF")"
echo "probe follow-up still in the list? $(call GET "notes-actions/action/get_all/?search_key=$TS%20company-delete")"
r=$(call DELETE "notes-actions/action/delete/?action_id=$PF"); echo "removing the probe follow-up: $r"
left=$(G "notes-actions/action/get_all/?search_key=$TS%20company-delete" | json "['data']['totalCount']")
[[ "$left" = 0 ]] || { echo "!!! a follow-up of a deleted company is still listed and could not be removed ($left); stopping here"; sweep; exit 3; }

echo; echo "################ setup: the other throwaways"
mkco $M "C1 refused cases" ; C1=$NEW
mkco $S "C2 created and owned by SALES" "\"owner_id\":$SID"; C2=$NEW
mkco $M "C3 with contacts and follow-ups" "\"owner_id\":$MID,\"primary_domain\":\"smoke-$TS-c3.example.com\",\"external_ref\":\"SMOKE-$TS-C3\""; C3=$NEW
mkco $M "C4 id in a JSON body" ; C4=$NEW
mkco $M "C5 repeated parameter" ; C5=$NEW
[[ ${#COMPANIES} -eq 6 ]] || { echo "!!! setup incomplete; sweeping"; sweep; exit 2; }
mkct $C3 "K1 with email" "\"email\":\"smoke-$TS-k1@example.com\""; K1=$NEW
mkct $C3 "K2 do not contact" "\"do_not_contact\":true"; K2=$NEW
mkac $C3 "F1 open overdue with contact" "\"contact_id\":$K1,\"status\":\"OPEN\",\"assigned_to_id\":$MID,\"due_at\":\"$(iso -2)\""; F1=$NEW
mkac $C3 "F2 draft" ; F2=$NEW
mkac $C3 "F3 done" "\"status\":\"DONE\",\"outcome\":\"INTERESTED\""; F3=$NEW
[[ -n "$K1" && -n "$K2" && -n "$F1" && -n "$F2" && -n "$F3" ]] || { echo "!!! setup incomplete; sweeping"; sweep; exit 2; }
echo "companies in the list: $(inlist)"

echo; echo "################ shape and validation, all aimed at throwaway #$C1 (every one must be refused)"
d "1 no token" "" "?company_id=$C1" reject
d "2 garbage bearer" "not.a.token" "?company_id=$C1" reject
d "3 company_id missing" $M "" reject
d "4 company_id=abc" $M "?company_id=abc" reject
d "5 company_id=0" $M "?company_id=0" reject
d "6 company_id=-$C1" $M "?company_id=-$C1" reject
d "7 company_id=$C1.5" $M "?company_id=$C1.5" reject
d "8 company_id=$C1 OR 1=1" $M "?company_id=$C1%20OR%201=1" reject
d "9 company_id=99999999999999999999 (huge)" $M "?company_id=99999999999999999999" reject
d "10 company_id=999999 (never existed)" $M "?company_id=999999" reject
d "11 POST instead of DELETE" $M "?company_id=$C1" reject POST
d "12 GET instead of DELETE" $M "?company_id=$C1" reject GET
echo "#$C1 after all of the above: read HTTP $(rd $C1)"

echo; echo "################ who may delete"
d "13 SALES deletes #$C1 (not theirs): schema says 403" $S "?company_id=$C1" reject
d "14 SALES deletes #$C2 (they created AND own it): schema says 403" $S "?company_id=$C2" reject
d "15 SALES deletes 999999 (never existed): 403 or 404, observing" $S "?company_id=999999" reject
echo "after the refused deletes: #$C1 HTTP $(rd $C1), #$C2 HTTP $(rd $C2)"

echo; echo "################ real deletes"
d "16 MANAGER deletes #$C2 (created and owned by SALES)" $M "?company_id=$C2"
d "17 MANAGER deletes #$C2 AGAIN" $M "?company_id=$C2" reject
d "18 MANAGER deletes #$C1" $M "?company_id=$C1"
echo "## 19 company_id in a JSON body instead of the query (#$C4), observing"
r=$(curl -s -i -X DELETE -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"company_id\":$C4}" $DEL); sleep 0.3
echo "$r" | grep -E '^HTTP' | tr -d '\r'; printf '%s' "$r" | tail -n 1 | cut -c1-240; echo; echo "   #$C4 afterwards: read HTTP $(rd $C4)"
d "20 repeated parameter ?company_id=999999&company_id=$C5, observing" $M "?company_id=999999&company_id=$C5"
echo "   #$C5 afterwards: read HTTP $(rd $C5)"

echo; echo "################ #$C3: before the delete"
echo "contacts of the company: $(call GET "companies/contact/get_all/?company_id=$C3")"
echo "follow-ups of the company: $(call GET "notes-actions/action/count/?company_id=$C3")"
echo "all follow-up counts: $(counts)"
d "21 MANAGER deletes #$C3 (2 contacts, 3 follow-ups)" $M "?company_id=$C3"

echo; echo "################ #$C3: the company afterwards"
echo "get:                 $(call GET "companies/company/get/?company_id=$C3")"
echo "update:              $(call PUT companies/company/update/ "{\"company_id\":$C3,\"external_ref\":\"x\"}")"
echo "profile:             $(call GET "profile/get/?company_id=$C3")"
echo "companies in the list: $(inlist)"

echo; echo "################ #$C3: its contacts afterwards"
echo "get K1:              $(call GET "companies/contact/get/?contact_id=$K1")"
echo "get K2:              $(call GET "companies/contact/get/?contact_id=$K2")"
echo "list by company:     $(call GET "companies/contact/get_all/?company_id=$C3")"
echo "list by search:      $(call GET "companies/contact/get_all/?search_key=$TS%20company-delete")"
echo "update K1:           $(call PUT companies/contact/update/ "{\"contact_id\":$K1,\"job_title\":\"x\"}")"
echo "delete K1:           $(call DELETE "companies/contact/delete/?contact_id=$K1")"
nr=$(call POST companies/contact/create/ "{\"company_id\":$C3,\"full_name\":\"SMOKE-$TS company-delete K3\"}"); echo "new contact:         $nr"
[[ "$nr" = "HTTP 201"* ]] && echo "!!! UNEXPECTED SUCCESS: a contact was created in a deleted company"

echo; echo "################ #$C3: its follow-ups afterwards"
for f in $F1 $F2 $F3; do echo "get #$f:             $(call GET "notes-actions/action/get/?action_id=$f")"; done
echo "list (search):       $(G "notes-actions/action/get_all/?limit=100&search_key=$TS%20company-delete" | python3 -c "import sys,json;print([(a['actionId'],a['status'],a['companyId'],a['companyName'],a['contactName']) for a in json.load(sys.stdin)['data']['data']])")"
echo "list by company:     $(call GET "notes-actions/action/get_all/?company_id=$C3")"
echo "list by contact:     $(call GET "notes-actions/action/get_all/?contact_id=$K1")"
echo "count by company:    $(call GET "notes-actions/action/count/?company_id=$C3")"
echo "count by contact:    $(call GET "notes-actions/action/count/?contact_id=$K1")"
echo "all follow-up counts: $(counts)"
echo "edit F1 subject:     $(call PUT notes-actions/action/update/ "{\"action_id\":$F1,\"subject\":\"after delete\"}")"
echo "re-send F1 contact:  $(call PUT notes-actions/action/update/ "{\"action_id\":$F1,\"contact_id\":$K1}")"
echo "F1 to IN_PROGRESS:   $(call PUT notes-actions/action/update_status/ "{\"action_id\":$F1,\"status\":\"IN_PROGRESS\"}")"
echo "F2 to OPEN:          $(call PUT notes-actions/action/update_status/ "{\"action_id\":$F2,\"status\":\"OPEN\",\"assigned_to_id\":$MID,\"due_at\":\"$(iso 48)\"}")"
nr=$(call POST notes-actions/action/create/ "{\"action_type\":\"CALL\",\"company_id\":$C3,\"title\":\"SMOKE-$TS company-delete F4\"}"); echo "new follow-up:       $nr"
[[ "$nr" = "HTTP 201"* ]] && echo "!!! UNEXPECTED SUCCESS: a follow-up was created for a deleted company (find it in the list and remove it)"
for f in $F1 $F2 $F3; do rmac $f; done

echo; echo "################ final sweep"
sweep
echo "companies in the list: $(inlist)"
echo "follow-ups named for this run still listed: $(G "notes-actions/action/get_all/?search_key=$TS%20company-delete" | json "['data']['totalCount']")"
snap after
for kind in companies contacts actions; do
  cmp -s $TMP/$kind-before.txt $TMP/$kind-after.txt && echo "every pre-existing record in $kind is IDENTICAL" || echo "!!! the $kind list differs from before"
done
echo "after: $(totals)"; echo "after: follow-up counts $(counts)"
