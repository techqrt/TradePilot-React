#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/notes-actions/action/update_status/.
# WRITES DATA and the moves are NOT fully reversible (IN_PROGRESS cannot go back to OPEN; DONE/CANCELLED reopen only with a reason).
# It moves ONLY the owner-approved test leftovers #10 to #22 (made by action-create-curl.sh) and leaves each wherever it ends up. It NEVER touches
# #1 to #9 (the seeded set) or #23 to #25 (the UI-test set). The run is a fixed sequence: each case assumes the state the previous ones left,
# so run it ONCE (a second run finds different statuses). A case EXPECTED to be refused that answers 200 prints "!!! UNEXPECTED SUCCESS".
API=http://127.0.0.1:8000/api/v1
URL=$API/notes-actions/action/update_status/
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
iso() { python3 -c "import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%SZ'))" "$1"; }
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
put() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL; sleep 0.3; }
# mv <title> <token> <body> [reject]
mv() {
  local r; r=$(put "$2" "$3")
  echo "## $1"; echo "$r" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'
  echo "$r" | tail -1 | python3 -c "
import sys,json
t=sys.stdin.read()
try: d=json.loads(t)
except Exception: print(' ',t[:300]); sys.exit()
if d.get('status'):
    a=d['data']; print('  ->',d['message'],'|',{k:a[k] for k in ('actionId','status','outcome','responseSentiment','outcomeNote','completedAt','dueAt','assignedToId','isOverdue')})
else: print('  ',d['message'],'|',d['error'])"
  [ "$4" = reject ] && echo "$r" | head -1 | grep -q ' 200 ' && echo "!!! UNEXPECTED SUCCESS: this move was expected to be refused"
  echo
}
st() { curl -s -H "Authorization: Bearer $A" "$API/notes-actions/action/get/?action_id=$1" | python3 -c "import sys,json;a=json.load(sys.stdin)['data'];print('#%d'%a['actionId'],a['status'],'creator',a['createdById'],'assignee',a['assignedToId'],'due',a['dueAt'],'outcome',a['outcome'])"; }
echo "################ starting states of the leftovers"; for i in 10 11 12 13 14 15 16 17 18 19 20 21 22; do st $i; done; echo
DUE=$(iso 72)

echo "################ shape and validation (every one of these must be refused)"
mv "1 no token" "" '{"action_id":10,"status":"OPEN"}' reject
mv "2 garbage bearer" "not.a.token" '{"action_id":10,"status":"OPEN"}' reject
mv "3 empty body" $A '{}' reject
mv "4 action_id missing" $A '{"status":"OPEN"}' reject
mv "5 status missing" $A '{"action_id":10}' reject
mv "6 action_id 0" $A '{"action_id":0,"status":"OPEN"}' reject
mv "7 action_id 'abc'" $A '{"action_id":"abc","status":"OPEN"}' reject
mv "8 action_id 999999 (never existed)" $A '{"action_id":999999,"status":"OPEN"}' reject
mv "9 status BOGUS" $A '{"action_id":10,"status":"BOGUS"}' reject
mv "10 status lowercase open" $A '{"action_id":10,"status":"open"}' reject
mv "11 status DRAFT (nothing moves TO draft)" $A '{"action_id":11,"status":"DRAFT"}' reject
mv "12 outcome BOGUS" $A '{"action_id":11,"status":"DONE","outcome":"BOGUS"}' reject
mv "13 response_sentiment BOGUS" $A '{"action_id":11,"status":"DONE","outcome":"INTERESTED","response_sentiment":"BOGUS"}' reject
mv "14 assigned_to_id 0" $A "{\"action_id\":10,\"status\":\"OPEN\",\"assigned_to_id\":0,\"due_at\":\"$DUE\"}" reject
mv "15 assigned_to_id 999999 (no such user)" $A "{\"action_id\":10,\"status\":\"OPEN\",\"assigned_to_id\":999999,\"due_at\":\"$DUE\"}" reject
mv "16 due_at 'not-a-date'" $A '{"action_id":10,"status":"OPEN","assigned_to_id":1,"due_at":"not-a-date"}' reject
mv "17 outcome_note 5001 chars" $A "{\"action_id\":11,\"status\":\"DONE\",\"outcome\":\"INTERESTED\",\"outcome_note\":\"$(python3 -c "print('n'*5001)")\"}" reject
mv "18 body not JSON" $A 'not json' reject
mv "19 body a JSON list" $A '[1,2]' reject

echo "################ illegal moves and missing prerequisites (409/400 expected; nothing may move)"
mv "20 #10 DRAFT -> DONE with an outcome (a draft cannot be finished)" $A '{"action_id":10,"status":"DONE","outcome":"INTERESTED"}' reject
mv "21 #10 DRAFT -> IN_PROGRESS" $A '{"action_id":10,"status":"IN_PROGRESS"}' reject
mv "22 #10 DRAFT -> OPEN, nothing else sent (no assignee, no due)" $A '{"action_id":10,"status":"OPEN"}' reject
mv "23 #10 DRAFT -> OPEN with an assignee but no due time" $A '{"action_id":10,"status":"OPEN","assigned_to_id":1}' reject
mv "24 #10 DRAFT -> OPEN with a due time but no assignee" $A "{\"action_id\":10,\"status\":\"OPEN\",\"due_at\":\"$DUE\"}" reject
mv "25 #11 OPEN -> OPEN (the same status)" $A '{"action_id":11,"status":"OPEN"}' reject
mv "26 #11 OPEN -> DONE without an outcome" $A '{"action_id":11,"status":"DONE"}' reject
mv "27 #12 DONE -> CANCELLED" $A '{"action_id":12,"status":"CANCELLED"}' reject
mv "28 #12 DONE -> IN_PROGRESS" $A '{"action_id":12,"status":"IN_PROGRESS"}' reject
mv "29 #12 DONE -> DONE" $A '{"action_id":12,"status":"DONE","outcome":"INTERESTED"}' reject
mv "30 #12 DONE -> OPEN with NO reason" $A "{\"action_id\":12,\"status\":\"OPEN\",\"due_at\":\"$DUE\"}" reject
mv "31 #12 DONE -> OPEN with an empty reason" $A "{\"action_id\":12,\"status\":\"OPEN\",\"due_at\":\"$DUE\",\"outcome_note\":\"\"}" reject
mv "32 #12 DONE -> OPEN with a reason of only spaces" $A "{\"action_id\":12,\"status\":\"OPEN\",\"due_at\":\"$DUE\",\"outcome_note\":\"     \"}" reject

echo "################ who may move a follow-up (403 expected where the caller is neither creator, assignee, MANAGER nor ADMIN)"
mv "33 SALES moves #16 (ADMIN made it, unassigned, a draft) DRAFT -> CANCELLED" $S '{"action_id":16,"status":"CANCELLED"}' reject
mv "34 SALES moves #17 (ADMIN made it and holds it) OPEN -> IN_PROGRESS" $S '{"action_id":17,"status":"IN_PROGRESS"}' reject

echo "################ legal moves (the sequence leaves #10, #11, #12, #13, #14, #15, #17 in new states)"
mv "35 ADMIN: #10 DRAFT -> OPEN, assigning to ADMIN with a due time" $A "{\"action_id\":10,\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$DUE\"}"
mv "36 ADMIN: #10 OPEN -> IN_PROGRESS" $A '{"action_id":10,"status":"IN_PROGRESS"}'
mv "37 ADMIN: #10 IN_PROGRESS -> OPEN (not allowed: no way back)" $A '{"action_id":10,"status":"OPEN"}' reject
mv "38 ADMIN: #10 IN_PROGRESS -> DONE with outcome INTERESTED, POSITIVE and a note" $A '{"action_id":10,"status":"DONE","outcome":"INTERESTED","response_sentiment":"POSITIVE","outcome_note":"Asked for the catalogue"}'
mv "39 ADMIN: #10 DONE -> OPEN with a reason (what happens to the outcome and the completion time?)" $A '{"action_id":10,"status":"OPEN","outcome_note":"Reopened: the buyer called back"}'
mv "40 SALES (creator and assignee): #11 OPEN -> CANCELLED" $S '{"action_id":11,"status":"CANCELLED"}'
mv "41 SALES: #11 CANCELLED -> OPEN with a reason (due time still set?)" $S '{"action_id":11,"status":"OPEN","outcome_note":"Plans changed back"}'
mv "42 SALES (creator): #13 OPEN -> DONE, outcome NOT_APPLICABLE (it is assigned to ADMIN)" $S '{"action_id":13,"status":"DONE","outcome":"NOT_APPLICABLE"}'
mv "43 MANAGER (not creator, not assignee): #14 DRAFT -> CANCELLED" $M '{"action_id":14,"status":"CANCELLED"}'
mv "44 ADMIN: #15 DRAFT -> OPEN with assignee SALES and a due time" $A "{\"action_id\":15,\"status\":\"OPEN\",\"assigned_to_id\":3,\"due_at\":\"$DUE\"}"
mv "45 SALES (the new assignee but not the creator): #15 OPEN -> IN_PROGRESS" $S '{"action_id":15,"status":"IN_PROGRESS"}'
mv "46 ADMIN (assignee): #17 (born overdue) OPEN -> IN_PROGRESS: still overdue?" $A '{"action_id":17,"status":"IN_PROGRESS"}'
mv "47 MANAGER (creator): #12 DONE -> OPEN with a reason AND a new due time" $M "{\"action_id\":12,\"status\":\"OPEN\",\"due_at\":\"$DUE\",\"outcome_note\":\"Follow-up meeting needed\"}"
mv "48 ADMIN: #18 DONE -> OPEN with a reason only (no due time sent: does the old state suffice?)" $A '{"action_id":18,"status":"OPEN","outcome_note":"Reopened for a second touch"}'
mv "49 ADMIN: #19 DRAFT -> OPEN for a contact marked Do not contact (does the server care?)" $A "{\"action_id\":19,\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$DUE\"}"
mv "50 ADMIN: #20 DRAFT -> OPEN with a due time in the PAST" $A "{\"action_id\":20,\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$(iso -5)\"}"
mv "51 ADMIN: #21 DRAFT -> CANCELLED with an outcome_note (is a note allowed on a cancel?)" $A '{"action_id":21,"status":"CANCELLED","outcome_note":"Not needed any more"}'
mv "52 ADMIN: #22 DRAFT -> OPEN with an injected created_by_id and completed_at" $A "{\"action_id\":22,\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$DUE\",\"created_by_id\":3,\"completed_at\":\"$(iso -1)\"}"
echo "################ final states"; for i in 10 11 12 13 14 15 16 17 18 19 20 21 22; do st $i; done
echo "(the seeded #1 to #9 and #23 to #25 were not touched)"; for i in 1 9 23 24 25; do st $i; done
