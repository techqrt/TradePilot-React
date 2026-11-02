#!/bin/zsh
# WRITES DATA (owner-approved, KEPT ACTIVE): creates a fixed set of SMOKE follow-up actions through the API so the Follow-ups screen
# can be tested against real rows. action/create and action/update_status are NOT bound in the UI yet, so this is plain curl. Everything
# is attached to the SMOKE companies #26 and #27 and their SMOKE contacts, NEVER company 14. Every id is appended to
# $TP_SCRATCH/created-actions.txt. Run it ONCE; running it again adds another set. To remove them: DELETE action/delete/?action_id= (soft delete).
API=http://127.0.0.1:8000/api/v1
TS=$(date +%s)
LOG=${TP_SCRATCH:-/tmp}/created-actions.txt
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
iso() { python3 -c "import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%SZ'))" "$1"; }
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
create() { # <token> <label> <json body>
  local r; r=$(curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "$3" $API/notes-actions/action/create/); sleep 0.3
  local code; code=$(echo "$r" | head -1 | tr -d '\r'); local id; id=$(echo "$r" | tail -1 | json "['data']['actionId']")
  echo "## $2: $code"; echo "$r" | tail -1 | cut -c1-420
  if [ -n "$id" ] && [ "$id" != "None" ]; then echo "$id $(date -u +%FT%TZ) $2" >> $LOG; echo "CREATED $id"; LAST=$id; else echo "!!! NOT CREATED"; LAST=; fi; echo
}
status() { # <token> <id> <status>
  echo "## move #$2 to $3: $(curl -s -o /dev/null -w '%{http_code}' --max-time 8 -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "{\"action_id\":$2,\"status\":\"$3\"}" $API/notes-actions/action/update_status/)"; sleep 0.3
}
create $A "1 ADMIN OPEN EMAIL HIGH overdue, assigned SALES" "{\"company_id\":26,\"contact_id\":15,\"action_type\":\"EMAIL\",\"title\":\"SMOKE-$TS Overdue quotation chase\",\"subject\":\"Chasing the quotation\",\"message\":\"Hello, just checking in.\",\"priority\":\"HIGH\",\"status\":\"OPEN\",\"assigned_to_id\":3,\"due_at\":\"$(iso -30)\"}"
create $S "2 SALES OPEN CALL MEDIUM due in 1 hour, assigned SALES" "{\"company_id\":26,\"contact_id\":16,\"action_type\":\"CALL\",\"title\":\"SMOKE-$TS Call about samples\",\"priority\":\"MEDIUM\",\"status\":\"OPEN\",\"assigned_to_id\":3,\"due_at\":\"$(iso 1)\"}"
create $M "3 MANAGER OPEN MEETING LOW due in 3 days, assigned MANAGER" "{\"company_id\":27,\"contact_id\":17,\"action_type\":\"MEETING\",\"title\":\"SMOKE-$TS Review meeting\",\"priority\":\"LOW\",\"status\":\"OPEN\",\"assigned_to_id\":2,\"due_at\":\"$(iso 72)\"}"
create $S "4 SALES DRAFT SEND_SAMPLE with hostile text, no due date" "{\"company_id\":27,\"contact_id\":18,\"action_type\":\"SEND_SAMPLE\",\"title\":\"SMOKE-$TS <b>Hostile</b> draft <img src=x onerror=window.__xss=1>\",\"subject\":\"<script>window.__xss=2</script>\",\"message\":\"<script>window.__xss=3</script>\",\"priority\":\"MEDIUM\"}"
create $S "5 SALES DONE CALL INTERESTED/POSITIVE" "{\"company_id\":27,\"contact_id\":23,\"action_type\":\"CALL\",\"title\":\"SMOKE-$TS Intro call\",\"status\":\"DONE\",\"outcome\":\"INTERESTED\",\"response_sentiment\":\"POSITIVE\",\"outcome_note\":\"Asked for samples\"}"
create $A "6 ADMIN DONE EMAIL NO_RESPONSE, no title" "{\"company_id\":26,\"contact_id\":19,\"action_type\":\"EMAIL\",\"status\":\"DONE\",\"outcome\":\"NO_RESPONSE\"}"
create $A "7 ADMIN OPEN SEND_QUOTATION HIGH 1500.00 USD due in 10 days, no contact" "{\"company_id\":27,\"action_type\":\"SEND_QUOTATION\",\"title\":\"SMOKE-$TS Quotation\",\"priority\":\"HIGH\",\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$(iso 240)\",\"quotation_value\":\"1500.00\",\"quotation_currency\":\"usd\"}"
create $S "8 SALES OPEN FOLLOW_UP LOW due tomorrow -> IN_PROGRESS" "{\"company_id\":26,\"contact_id\":20,\"action_type\":\"FOLLOW_UP\",\"title\":\"SMOKE-$TS Second touch\",\"priority\":\"LOW\",\"status\":\"OPEN\",\"assigned_to_id\":3,\"due_at\":\"$(iso 24)\"}"
[ -n "$LAST" ] && status $S $LAST IN_PROGRESS
create $M "9 MANAGER OPEN OTHER due in 2 days -> CANCELLED" "{\"company_id\":26,\"action_type\":\"OTHER\",\"title\":\"SMOKE-$TS Dropped task\",\"priority\":\"MEDIUM\",\"status\":\"OPEN\",\"assigned_to_id\":2,\"due_at\":\"$(iso 48)\"}"
[ -n "$LAST" ] && status $M $LAST CANCELLED
echo "created ids are in $LOG"
