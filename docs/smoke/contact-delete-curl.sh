#!/bin/zsh
# Backend-only smoke test for DELETE /api/v1/companies/contact/delete/?contact_id=<n> (a soft delete).
# WRITES DATA and is NOT reversible through the API. It first CREATES its own throwaway contacts ("SMOKE-<ts> delete-test N", in the SMOKE companies 26/27,
# never company 14) and one throwaway follow-up, and deletes ONLY those; anything left is removed in a final sweep. It NEVER sends the id of an existing record:
# even the malformed ids are built from a throwaway id. Created ids are appended to $TP_SCRATCH/created-contacts.txt.
# A case EXPECTED to be refused that answers 200 prints "!!! UNEXPECTED SUCCESS". ADMIN is optional and not used.
# Since 2026-12-11: the throwaway SAMPLE database only (it writes data).
API=${API_URL:-http://127.0.0.1:8001/api/v1}
case "$API" in *:8001*) ;; *) echo 'STOP: sample database (port 8001) only'; exit 2;; esac
DEL=$API/companies/contact/delete/
TS=$(date +%s)
LOG=${TP_SCRATCH:-/tmp}/created-contacts.txt
TMP=${TP_SCRATCH:-/tmp}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']$3"; }
iso() { python3 -c "import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%SZ'))" "$1"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD "['accessToken']"); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD "['accessToken']")
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }
SID=$(curl -s -H "Authorization: Bearer $S" $API/auth/me/ | json "['data']['userId']")
# Since 2026-12-11 (sample database): two throwaway companies stand in for main's #26 (A) and #27 (B, owned by SALES); deleted at the end.
CA=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"display_name\":\"SMOKE-$TS contact-delete-curl A\"}" $API/companies/company/create/ | json "['data']['companyId']")
CB=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"display_name\":\"SMOKE-$TS contact-delete-curl B\",\"owner_id\":$SID}" $API/companies/company/create/ | json "['data']['companyId']")
O26=$(G "companies/company/get/?company_id=$CA" | json "['data']['ownerId']"); O27=$(G "companies/company/get/?company_id=$CB" | json "['data']['ownerId']")
echo "precondition: SALES is user $SID; company A #$CA owner=$O26, company B #$CB owner=$O27"
[[ "$O27" = "$SID" && "$O26" != "$SID" ]] || { echo "!!! the ownership these tests rely on does not hold; stopping before any write"; exit 2; }
G 'companies/contact/get_all/?page_num=1&limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/contacts-before.txt
G 'notes-actions/action/get_all/?page_num=1&limit=100&sort_by=actionId&sort_order=asc' | json "['data']" > $TMP/actions-before.txt
echo "before: contacts total $(G 'companies/contact/get_all/?limit=1' | json "['data']['totalCount']"), follow-ups total $(G 'notes-actions/action/get_all/?limit=1' | json "['data']['totalCount']")"

CREATED=()
make() { # <token> <label> <json> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "$3" $API/companies/contact/create/); sleep 0.3
  NEW=$(echo "$r" | json "['data']['contactId']"); [[ -z "$NEW" || "$NEW" = None ]] && { echo "!!! could not create $2: $r" | cut -c1-300; NEW=; return; }
  CREATED+=($NEW); echo "$NEW $(date -u +%FT%TZ) $2 (throwaway for the delete tests)" >> $LOG; echo "made contact #$NEW  $2"
}
name() { echo "SMOKE-$TS delete-test $1"; }
dele() { local -a hdr; [[ -n "$1" ]] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X ${4:-DELETE} "${hdr[@]}" "$DEL$2"; }
# d <title> <token> <query> [reject] [method]
d() {
  local r; r=$(dele "$2" "$3" "" "${5:-DELETE}"); sleep 0.3
  echo "## $1"; echo "$r" | grep -i -E '^HTTP' | tr -d '\r'; printf '%s' "$r" | tail -n 1 | cut -c1-360; echo
  [[ "$4" = reject ]] && printf '%s' "$r" | head -n 1 | grep -q ' 200 ' && echo "!!! UNEXPECTED SUCCESS: this delete was expected to be refused"
}
rd() { curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $M" "$API/companies/contact/get/?contact_id=$1"; }
inlist() { G "companies/contact/get_all/?limit=100&search_key=$TS%20delete-test" | python3 -c "import sys,json;print(sorted(c['contactId'] for c in json.load(sys.stdin)['data']['data']))"; }
ctotal() { G "companies/contact/get_all/?limit=1&company_id=$1" | json "['data']['totalCount']"; }

echo; echo "################ setup: throwaway contacts"
make $M "T1 MANAGER in 26 (SALES: not creator, not owner)" "{\"company_id\":$CA,\"full_name\":\"$(name 1)\"}"; T1=$NEW
make $S "T2 SALES in 26 (SALES is the creator)" "{\"company_id\":$CA,\"full_name\":\"$(name 2)\"}"; T2=$NEW
make $M "T3 MANAGER in 27 (SALES owns the company, did not add it)" "{\"company_id\":$CB,\"full_name\":\"$(name 3)\"}"; T3=$NEW
make $S "T4 SALES in 26 (a MANAGER deletes it)" "{\"company_id\":$CA,\"full_name\":\"$(name 4)\"}"; T4=$NEW
make $M "T5 MANAGER in 26 with an email and a linked follow-up" "{\"company_id\":$CA,\"full_name\":\"$(name 5)\",\"email\":\"smoke-$TS-t5@example.com\"}"; T5=$NEW
make $M "T6 MANAGER in 27 (id in a JSON body)" "{\"company_id\":$CB,\"full_name\":\"$(name 6)\"}"; T6=$NEW
make $M "T7 MANAGER in 27 (repeated parameter)" "{\"company_id\":$CB,\"full_name\":\"$(name 7)\"}"; T7=$NEW
[[ ${#CREATED} -eq 7 ]] || { echo "!!! setup incomplete; sweeping"; for id in $CREATED; do dele $M "?contact_id=$id" >/dev/null; done; exit 2; }
echo "created: $CREATED | in the list: $(inlist) | company A: $(ctotal $CA), company B: $(ctotal $CB)"

echo; echo "################ shape and validation, all aimed at throwaway #$T1 (every one must be refused)"
d "1 no token" "" "?contact_id=$T1" reject
d "2 garbage bearer" "not.a.token" "?contact_id=$T1" reject
d "3 contact_id missing" $M "" reject
d "4 contact_id=abc" $M "?contact_id=abc" reject
d "5 contact_id=0" $M "?contact_id=0" reject
d "6 contact_id=-$T1" $M "?contact_id=-$T1" reject
d "7 contact_id=$T1.5" $M "?contact_id=$T1.5" reject
d "8 contact_id=$T1 OR 1=1" $M "?contact_id=$T1%20OR%201=1" reject
d "9 contact_id=99999999999999999999 (huge)" $M "?contact_id=99999999999999999999" reject
d "10 contact_id=999999 (never existed)" $M "?contact_id=999999" reject
d "11 POST instead of DELETE" $M "?contact_id=$T1" reject POST
d "12 GET instead of DELETE" $M "?contact_id=$T1" reject GET
echo "#$T1 after all of the above: read HTTP $(rd $T1)"

echo; echo "################ who may delete"
d "13 SALES deletes #$T1 (not creator, not company owner): schema says 403" $S "?contact_id=$T1" reject
d "14 SALES deletes #$T3 (owns the company, did not add it): schema says 403" $S "?contact_id=$T3" reject
echo "after the refused deletes: #$T1 HTTP $(rd $T1), #$T3 HTTP $(rd $T3)"

echo; echo "################ real deletes"
d "15 SALES deletes #$T2 (their own)" $S "?contact_id=$T2"
d "16 SALES deletes #$T2 AGAIN" $S "?contact_id=$T2" reject
d "17 MANAGER deletes #$T4 (added by SALES)" $M "?contact_id=$T4"
d "18 MANAGER deletes #$T3" $M "?contact_id=$T3"
echo "## 19 contact_id in a JSON body instead of the query (#$T6), observing"
r=$(curl -s -i -X DELETE -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"contact_id\":$T6}" $DEL); sleep 0.3
echo "$r" | grep -E '^HTTP' | tr -d '\r'; printf '%s' "$r" | tail -n 1 | cut -c1-240; echo; echo "   #$T6 afterwards: read HTTP $(rd $T6)"
d "20 repeated parameter ?contact_id=999999&contact_id=$T7, observing" $M "?contact_id=999999&contact_id=$T7"
echo "   #$T7 afterwards: read HTTP $(rd $T7)"

echo; echo "################ what the server does afterwards"
echo "read #$T2: HTTP $(rd $T2) | body: $(G "companies/contact/get/?contact_id=$T2")"
echo "update on deleted #$T2: $(curl -s -w ' HTTP %{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"contact_id\":$T2,\"job_title\":\"x\"}" $API/companies/contact/update/)"
echo "in the list: $(inlist) | company A: $(ctotal $CA), company B: $(ctotal $CB)"

echo; echo "################ a follow-up linked to a deleted contact"
fr=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"action_type\":\"CALL\",\"company_id\":$CA,\"contact_id\":$T5,\"title\":\"$(name F1)\",\"status\":\"OPEN\",\"assigned_to_id\":2,\"due_at\":\"$(iso 48)\"}" $API/notes-actions/action/create/)
F1=$(echo "$fr" | json "['data']['actionId']"); [[ -z "$F1" || "$F1" = None ]] && { echo "!!! could not create the follow-up: $fr"; F1=; } || { echo "$F1 $(date -u +%FT%TZ) throwaway follow-up for the contact delete test" >> ${TP_SCRATCH:-/tmp}/created-actions.txt; echo "made follow-up #$F1 for contact #$T5"; }
act() { G "notes-actions/action/get/?action_id=$F1" | python3 -c "import sys,json;d=json.load(sys.stdin);a=d.get('data') or {};print(d['status'],d.get('message'),'status=',a.get('status'),'contactId=',a.get('contactId'),'contactName=',a.get('contactName'),'overdue=',a.get('isOverdue'))"; }
mine() { G 'notes-actions/action/count/?assigned_to=me' | json "['data']['byStatus']"; }
put() { curl -s -w ' HTTP %{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "$2" $API/notes-actions/action/$1/ | python3 -c "import sys;s=sys.stdin.read();b,c=s.rsplit(' HTTP ',1);import json;d=json.loads(b);a=d.get('data') or {};print('HTTP',c,d.get('message'),d.get('error','') or '', 'contactId=',a.get('contactId'),'contactName=',a.get('contactName'))"; }
if [[ -n "$F1" ]]; then
  echo "before: $(act) | MANAGER's own counts $(mine)"
  d "21 MANAGER deletes #$T5 while it has an OPEN follow-up (refused since 2026-12-07: 409)" $M "?contact_id=$T5" reject
  echo "cancel the follow-up first: $(put update_status "{\"action_id\":$F1,\"status\":\"CANCELLED\"}")"
  d "21b MANAGER deletes #$T5 now that its follow-up is cancelled" $M "?contact_id=$T5"
  echo "after: read follow-up: $(act)"
  echo "after: MANAGER's own counts $(mine)"
  echo "after: follow-up in the list? $(G "notes-actions/action/get_all/?limit=100&search_key=$TS%20delete-test" | python3 -c "import sys,json;print([(a['actionId'],a['contactId'],a['contactName']) for a in json.load(sys.stdin)['data']['data']])")"
  echo "after: list filtered by the deleted contact: $(G "notes-actions/action/get_all/?contact_id=$T5" | cut -c1-200)"
  echo "after: edit only the subject:        $(put update "{\"action_id\":$F1,\"subject\":\"after delete\"}")"
  echo "after: re-send the same contact_id:  $(put update "{\"action_id\":$F1,\"contact_id\":$T5}")"
  echo "after: move it to IN_PROGRESS:       $(put update_status "{\"action_id\":$F1,\"status\":\"IN_PROGRESS\"}")"
  echo "after: remove the contact from it:   $(put update "{\"action_id\":$F1,\"contact_id\":null}")"
  nr=$(curl -s -w ' HTTP %{http_code}' -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"action_type\":\"CALL\",\"company_id\":$CA,\"contact_id\":$T5,\"title\":\"$(name F2)\"}" $API/notes-actions/action/create/)
  echo "after: a NEW follow-up for the deleted contact: $(echo "$nr" | cut -c1-240)"
  F2=$(echo "${nr% HTTP *}" | json "['data']['actionId']"); [[ -n "$F2" && "$F2" != None ]] && echo "!!! UNEXPECTED CREATE: follow-up #$F2 for a deleted contact (swept below)"
  make $M "T8 re-uses T5's email in the same company" "{\"company_id\":$CA,\"full_name\":\"$(name 8)\",\"email\":\"smoke-$TS-t5@example.com\"}"; T8=$NEW
  for f in $F1 $F2; do [[ -n "$f" && "$f" != None ]] && echo "sweep follow-up #$f: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/notes-actions/action/delete/?action_id=$f")"; done
fi

echo; echo "################ final sweep (throwaway contacts still active)"
for id in $CREATED; do [[ $(rd $id) = 200 ]] && echo "sweep contact #$id: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$DEL?contact_id=$id")"; done
echo "in the list: $(inlist) | company A: $(ctotal $CA), company B: $(ctotal $CB)"
G 'companies/contact/get_all/?page_num=1&limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/contacts-after.txt
G 'notes-actions/action/get_all/?page_num=1&limit=100&sort_by=actionId&sort_order=asc' | json "['data']" > $TMP/actions-after.txt
cmp -s $TMP/contacts-before.txt $TMP/contacts-after.txt && echo "every pre-existing contact is IDENTICAL (total $(G 'companies/contact/get_all/?limit=1' | json "['data']['totalCount']"))" || echo "!!! the contacts list differs from before"
cmp -s $TMP/actions-before.txt $TMP/actions-after.txt && echo "every pre-existing follow-up is IDENTICAL (total $(G 'notes-actions/action/get_all/?limit=1' | json "['data']['totalCount']"))" || echo "!!! the follow-ups list differs from before"
for c in $CA $CB; do echo "delete throwaway company #$c: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$c")"; done
