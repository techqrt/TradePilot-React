#!/bin/zsh
# Backend-only smoke test for DELETE /api/v1/notes-actions/action/delete/?action_id=<n> (a soft delete).
# WRITES DATA and is NOT reversible through the API. It first CREATES its own throwaway follow-ups ("SMOKE-<ts> delete-test N", in the SMOKE company 26/27,
# never company 14) and deletes ONLY those; any it could not delete are removed in a final sweep. It NEVER touches an existing follow-up.
# Created ids are appended to $TP_SCRATCH/created-actions.txt (marked as deleted). A case EXPECTED to be refused that answers 200 prints "!!! UNEXPECTED SUCCESS".
API=http://127.0.0.1:8000/api/v1
DEL=$API/notes-actions/action/delete/
TS=$(date +%s)
LOG=${TP_SCRATCH:-/tmp}/created-actions.txt
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
iso() { python3 -c "import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%SZ'))" "$1"; }
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
CREATED=()
make() { # <token> <label> <json> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "$3" $API/notes-actions/action/create/); sleep 0.3
  NEW=$(echo "$r" | json "['data']['actionId']"); [ "$NEW" = "None" -o -z "$NEW" ] && { echo "!!! could not create $2: $r" | cut -c1-300; NEW=; return; }
  CREATED+=($NEW); echo "$NEW $(date -u +%FT%TZ) $2 (throwaway for the delete tests)" >> $LOG; echo "made #$NEW  $2"
}
status() { curl -s -o /dev/null -w "  -> move #$2 to $3: HTTP %{http_code}\n" -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "{\"action_id\":$2,\"status\":\"$3\"}" $API/notes-actions/action/update_status/; sleep 0.3; }
dele() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X DELETE "${hdr[@]}" "$DEL$2"; }
# d <title> <token> <query> [reject]
d() {
  local r; r=$(dele "$2" "$3"); sleep 0.3
  echo "## $1"; echo "$r" | grep -i -E '^HTTP' | tr -d '\r'; printf '%s' "$r" | tail -n 1 | cut -c1-360
  echo
  [ "$4" = reject ] && printf '%s' "$r" | head -n 1 | grep -q ' 200 ' && echo "!!! UNEXPECTED SUCCESS: this delete was expected to be refused"
}
counts() { curl -s -H "Authorization: Bearer $1" "$API/notes-actions/action/count/$2" | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print('total',d['total'],'byStatus',d['byStatus'],'overdue',d['overdue'])"; }
rd() { curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $A" "$API/notes-actions/action/get/?action_id=$1"; }
inlist() { curl -s -H "Authorization: Bearer $A" "$API/notes-actions/action/get_all/?limit=100&search_key=delete-test-$TS" | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print([a['actionId'] for a in d['data']])"; }
NAME() { echo "SMOKE-$TS delete-test $1"; }

echo "################ setup: throwaway follow-ups"
make $A "T1 ADMIN DRAFT" "{\"action_type\":\"EMAIL\",\"company_id\":26,\"title\":\"$(NAME 1)\"}"; T1=$NEW
make $S "T2 SALES OPEN assigned to SALES" "{\"action_type\":\"CALL\",\"company_id\":26,\"contact_id\":16,\"title\":\"$(NAME 2)\",\"status\":\"OPEN\",\"assigned_to_id\":3,\"due_at\":\"$(iso 48)\"}"; T2=$NEW
make $M "T3 MANAGER DRAFT" "{\"action_type\":\"OTHER\",\"company_id\":27,\"title\":\"$(NAME 3)\"}"; T3=$NEW
make $A "T4 ADMIN DONE (logged)" "{\"action_type\":\"CALL\",\"company_id\":27,\"title\":\"$(NAME 4)\",\"status\":\"DONE\",\"outcome\":\"INTERESTED\"}"; T4=$NEW
make $A "T5 ADMIN OPEN assigned to SALES" "{\"action_type\":\"MEETING\",\"company_id\":26,\"title\":\"$(NAME 5)\",\"status\":\"OPEN\",\"assigned_to_id\":3,\"due_at\":\"$(iso -2)\"}"; T5=$NEW
make $A "T6 ADMIN OPEN then IN_PROGRESS" "{\"action_type\":\"FOLLOW_UP\",\"company_id\":26,\"title\":\"$(NAME 6)\",\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$(iso 24)\"}"; T6=$NEW; [ -n "$T6" ] && status $A $T6 IN_PROGRESS
make $A "T7 ADMIN DRAFT, nobody else may touch it" "{\"action_type\":\"EMAIL\",\"company_id\":27,\"title\":\"$(NAME 7)\"}"; T7=$NEW
make $A "T8 ADMIN OPEN SEND_QUOTATION 100 USD" "{\"action_type\":\"SEND_QUOTATION\",\"company_id\":27,\"title\":\"$(NAME 8)\",\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$(iso 24)\",\"quotation_value\":\"100.00\",\"quotation_currency\":\"USD\"}"; T8=$NEW
echo "created: $CREATED"; echo
echo "before: all    -> $(counts $A '')"; echo "before: SALES me-> $(counts $S '?assigned_to=me')"; echo "before: company 26 -> $(counts $A '?company_id=26')"; echo "in the list now: $(inlist)"; echo

echo "################ shape and validation (every one of these must be refused)"
d "1 no token" "" "?action_id=$T1" reject
d "2 garbage bearer" "not.a.token" "?action_id=$T1" reject
d "3 action_id missing" $A "" reject
d "4 action_id=abc" $A "?action_id=abc" reject
d "5 action_id=0" $A "?action_id=0" reject
d "6 action_id=-1" $A "?action_id=-1" reject
d "7 action_id=1.5" $A "?action_id=1.5" reject
d "8 action_id=1 OR 1=1" $A "?action_id=1%20OR%201=1" reject
d "9 action_id=99999999999999999999 (huge)" $A "?action_id=99999999999999999999" reject
d "10 action_id=999999 (never existed)" $A "?action_id=999999" reject
r=$(curl -s -i -X DELETE -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d "{\"action_id\":$T1}" $DEL); echo "## 11 action_id in a JSON body instead of the query (must not delete)"; echo "$r" | grep -E '^HTTP' | tr -d '\r'; printf '%s' "$r" | tail -n 1 | cut -c1-200; echo; echo "$r" | head -n 1 | grep -q ' 200 ' && echo "!!! UNEXPECTED SUCCESS"
echo "################ who may delete"
d "12 SALES deletes #$T7 (ADMIN made it, unassigned): expected 403" $S "?action_id=$T7" reject
d "13 SALES deletes #$T3 (MANAGER made it, unassigned): expected 403" $S "?action_id=$T3" reject
echo "state of #$T7 and #$T3 after the refused deletes (must still be readable): $(rd $T7) $(rd $T3)"; echo

echo "################ real deletes"
d "14 ADMIN deletes #$T1 (a draft, creator ADMIN)" $A "?action_id=$T1"
echo "   read it: HTTP $(rd $T1) | in the list: $(inlist)"
d "15 ADMIN deletes #$T1 AGAIN (already deleted)" $A "?action_id=$T1" reject
d "16 SALES (creator and assignee) deletes #$T2 (OPEN)" $S "?action_id=$T2"
d "17 SALES (the ASSIGNEE, not the creator) deletes #$T5 (OPEN, overdue)" $S "?action_id=$T5"
d "18 MANAGER (neither creator nor assignee) deletes #$T3 (a draft)" $M "?action_id=$T3"
d "19 ADMIN deletes #$T4 (DONE)" $A "?action_id=$T4"
d "20 ADMIN deletes #$T6 (IN_PROGRESS)" $A "?action_id=$T6"
d "21 ADMIN deletes #$T8 (an OPEN quotation)" $A "?action_id=$T8"
echo "################ what the server does afterwards"
echo "after: all     -> $(counts $A '')"; echo "after: SALES me-> $(counts $S '?assigned_to=me')"; echo "after: company 26 -> $(counts $A '?company_id=26')"
echo "in the list now (only #$T7 should remain): $(inlist)"
for id in $T1 $T2 $T5 $T6 $T7; do echo "read #$id: HTTP $(rd $id)"; done
echo "update on a deleted #$T1: $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d "{\"action_id\":$T1,\"subject\":\"x\"}" $API/notes-actions/action/update/)"
echo "update_status on a deleted #$T1: $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d "{\"action_id\":$T1,\"status\":\"OPEN\"}" $API/notes-actions/action/update_status/)"
echo "get_all filtered by contact 16 still lists the seeded/other ones only: $(curl -s -H "Authorization: Bearer $A" "$API/notes-actions/action/get_all/?contact_id=16&limit=100" | python3 -c "import sys,json;print([a['actionId'] for a in json.load(sys.stdin)['data']['data']])")"
echo; echo "################ final sweep: delete the one left for the 403 test"
d "22 ADMIN deletes #$T7" $A "?action_id=$T7"
echo "after the sweep: in the list: $(inlist) | all -> $(counts $A '')"
