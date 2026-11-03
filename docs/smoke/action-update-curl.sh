#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/notes-actions/action/update/.
# WRITES DATA: it EDITS the owner-approved test leftovers in TARGETS (made by action-create-curl.sh), then RESTORES every one to the values it had
# before (only updatedAt differs afterwards). A snapshot of each is taken first and the restore also runs on exit. The STATUS is never touched
# (that is update_status). NEVER put #1 to #9, #23 to #25 or any follow-up of company 14 in TARGETS.
# A case EXPECTED to be refused that answers 200 prints "!!! UNEXPECTED SUCCESS" (the server must never be assumed to reject).
API=http://127.0.0.1:8000/api/v1
URL=$API/notes-actions/action/update/
SNAP=${TP_SCRATCH:-/tmp}/action-snapshot
TARGETS=(${=TARGET_IDS:-11 12 13 15 17 22})   # 11 SALES-made/held IN_PROGRESS call; 12 MANAGER-made OPEN meeting; 13 SALES-made CANCELLED quotation; 15 ADMIN-made DONE held by SALES; 17 ADMIN IN_PROGRESS; 22 ADMIN OPEN quotation (currency only)
TS=$(date +%s)
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
iso() { python3 -c "import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%SZ'))" "$1"; }
put() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 10 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL; sleep 0.3; }
getc() { curl -s -H "Authorization: Bearer $A" "$API/notes-actions/action/get/?action_id=$1"; }
FIELDS="'actionId','actionType','status','title','subject','message','priority','channel','contactId','dueAt','assignedToId','outcome','responseSentiment','outcomeNote','quotationValue','quotationCurrency','completedAt'"
# up <title> <token> <body> [reject]
up() {
  local r; r=$(put "$2" "$3")
  echo "## $1"; echo "$r" | grep -i -E '^HTTP' | tr -d '\r'
  printf '%s' "$r" | tail -n 1 | python3 -c "
import sys,json
t=sys.stdin.read()
try: d=json.loads(t)
except Exception: print('  (no JSON body) ',t[:200]); sys.exit()
if d.get('status'):
    a=d['data']; print('  ->',d['message'],'|',{k:a[k] for k in ($FIELDS)})
else: print('  ',d['message'],'|',d['error'])"
  [ "$4" = reject ] && printf '%s' "$r" | head -n 1 | grep -q ' 200 ' && echo "!!! UNEXPECTED SUCCESS: this request was expected to be refused"
  echo
}
restore() {
  [ -z "$A" ] && return
  echo "################ RESTORE"
  for id in $TARGETS; do
    [ -f $SNAP-$id.json ] || continue
    body=$(python3 - $SNAP-$id.json <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))['data']
b={'action_id':d['actionId'],'action_type':d['actionType'],'title':d['title'],'priority':d['priority'],'channel':d['channel'],'contact_id':d['contactId'],'subject':d['subject'],'message':d['message'],'due_at':d['dueAt'],'assigned_to_id':d['assignedToId'],'outcome':d['outcome'],'response_sentiment':d['responseSentiment'],'outcome_note':d['outcomeNote'],'quotation_value':None if d['quotationValue'] is None else str(d['quotationValue']),'quotation_currency':d['quotationCurrency']}
print(json.dumps(b))
PY
)
    curl -s -o /dev/null -w "restore #$id -> HTTP %{http_code}\n" -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d "$body" $URL; sleep 0.3
    python3 - $SNAP-$id.json <(getc $id) <<'PY'
import json,sys
b=json.load(open(sys.argv[1]))['data']; a=json.load(open(sys.argv[2]))['data']
diff={k:(b[k],a[k]) for k in b if b[k]!=a[k] and k!='updatedAt'}
print('   identical to the snapshot except updatedAt' if not diff else f'   !!! NOT RESTORED: {diff}')
PY
  done
}
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
for id in $TARGETS; do getc $id > $SNAP-$id.json; echo "snapshot #$id: $(python3 -c "import json;d=json.load(open('$SNAP-$id.json'))['data'];print(d['status'],d['actionType'],repr(d['title']),'| creator',d['createdById'],'assignee',d['assignedToId'],'company',d['companyId'],'contact',d['contactId'])")"; done
trap restore EXIT
LONG=$(python3 -c "print('x'*256)")
B="\"action_id\":11"
DUE=$(iso 96)

echo; echo "################ shape and validation (every one of these must be refused)"
up "1 no token" "" "{$B,\"subject\":\"x\"}" reject
up "2 garbage bearer" "not.a.token" "{$B,\"subject\":\"x\"}" reject
up "3 empty body" $A '{}' reject
up "4 action_id missing" $A '{"subject":"x"}' reject
up "5 action_id 0" $A '{"action_id":0,"subject":"x"}' reject
up "6 action_id 'abc'" $A '{"action_id":"abc","subject":"x"}' reject
up "7 action_id 999999 (never existed)" $A '{"action_id":999999,"subject":"x"}' reject
up "8 EMPTY update: only action_id" $A "{$B}" reject
up "9 body not JSON" $A 'not json' reject
up "10 body a JSON list" $A '[1,2]' reject
up "11 title empty" $A "{$B,\"title\":\"\"}" reject
up "12 title null (cannot be cleared)" $A "{$B,\"title\":null}" reject
up "13 title only spaces" $A "{$B,\"title\":\"    \"}" reject
up "14 title 256 chars" $A "{$B,\"title\":\"$LONG\"}" reject
up "15 title is the number 5" $A "{$B,\"title\":5}" reject
up "16 action_type BOGUS" $A "{$B,\"action_type\":\"BOGUS\"}" reject
up "17 action_type null" $A "{$B,\"action_type\":null}" reject
up "18 priority BOGUS" $A "{$B,\"priority\":\"BOGUS\"}" reject
up "19 priority null (cannot be cleared)" $A "{$B,\"priority\":null}" reject
up "20 channel BOGUS" $A "{$B,\"channel\":\"BOGUS\"}" reject
up "21 subject 501 chars" $A "{$B,\"subject\":\"$(python3 -c "print('s'*501)")\"}" reject
up "22 message 10001 chars" $A "{$B,\"message\":\"$(python3 -c "print('m'*10001)")\"}" reject
up "23 outcome_note 5001 chars" $A "{$B,\"outcome_note\":\"$(python3 -c "print('n'*5001)")\"}" reject
up "24 due_at 'not-a-date'" $A "{$B,\"due_at\":\"not-a-date\"}" reject
up "25 assigned_to_id 0" $A "{$B,\"assigned_to_id\":0}" reject
up "26 assigned_to_id 999999 (no such user)" $A "{$B,\"assigned_to_id\":999999}" reject
up "27 assigned_to_id 'abc'" $A "{$B,\"assigned_to_id\":\"abc\"}" reject
up "28 contact_id 999999 (never existed)" $A "{$B,\"contact_id\":999999}" reject
up "29 contact #17 belongs to company 27, this follow-up is company 26" $A "{$B,\"contact_id\":17}" reject
up "30 outcome BOGUS" $A "{$B,\"outcome\":\"BOGUS\"}" reject
up "31 response_sentiment BOGUS" $A "{$B,\"response_sentiment\":\"BOGUS\"}" reject
up "32 quotation_value on a CALL (belongs only to SEND_QUOTATION)" $A "{$B,\"quotation_value\":\"10.00\",\"quotation_currency\":\"USD\"}" reject
up "33 quotation_value 'abc' on the quotation #13" $A '{"action_id":13,"quotation_value":"abc"}' reject
up "34 quotation_value 3 decimals on #13" $A '{"action_id":13,"quotation_value":"1.234"}' reject
up "35 quotation_currency 'US' on #13" $A '{"action_id":13,"quotation_currency":"US"}' reject
up "36 #13 quotation: clear the currency but keep the value (a value needs a currency)" $A '{"action_id":13,"quotation_currency":null}' reject
up "37 #13: change the TYPE away from SEND_QUOTATION while it holds a quotation value" $A '{"action_id":13,"action_type":"EMAIL"}' reject
up "38 #11 (in progress): clear the due time (a scheduled action needs one)" $A "{$B,\"due_at\":null}" reject
up "39 #11 (in progress): clear the assignee (a scheduled action needs one)" $A "{$B,\"assigned_to_id\":null}" reject

echo "################ who may edit"
up "40 SALES edits #17 (ADMIN made it and holds it): expected 403" $S '{"action_id":17,"subject":"by sales"}' reject
up "41 SALES edits #12 (MANAGER made and holds it): expected 403" $S '{"action_id":12,"subject":"by sales"}' reject
up "42 SALES edits #15 (ADMIN made it; SALES is the ASSIGNEE): expected 200" $S '{"action_id":15,"outcome_note":"by sales assignee"}'
up "43 SALES edits #13 (SALES made it, ADMIN holds it): expected 200" $S '{"action_id":13,"subject":"by sales creator"}'
up "44 MANAGER edits #17 (not creator, not assignee): expected 200" $M '{"action_id":17,"subject":"by manager"}'

echo "################ what an edit does (on #11, SALES' own IN_PROGRESS call)"
up "45 SALES: change title (padded), subject, message, priority, channel and due time at once; inject status, company_id, created_by_id, origin" $S "{$B,\"title\":\"  Edited $TS  \",\"subject\":\"Edited subject\",\"message\":\"Line 1\\nLine 2\",\"priority\":\"HIGH\",\"channel\":\"WHATSAPP\",\"due_at\":\"$DUE\",\"status\":\"DONE\",\"company_id\":27,\"created_by_id\":1,\"origin\":\"SUGGESTION\"}"
up "46 PARTIAL: only the message (everything else must stay as in case 45)" $S "{$B,\"message\":\"Only the message changed\"}"
up "47 CLEAR with null: subject, message, channel, contact" $S "{$B,\"subject\":null,\"message\":null,\"channel\":null,\"contact_id\":null}"
up "48 set them again, then in 49 clear subject and message with empty strings" $S "{$B,\"subject\":\"S2\",\"message\":\"M2\",\"contact_id\":16}"
up "49 empty strings for subject and message" $S "{$B,\"subject\":\"\",\"message\":\"\"}"
up "50 the SAME values again (nothing changes): does it answer 200?" $S "{$B,\"priority\":\"HIGH\"}"
up "51 change the TYPE EMAIL<->CALL (does the channel follow?)" $S "{$B,\"action_type\":\"EMAIL\"}"
up "52 a due time in the PAST on an in-progress follow-up" $S "{$B,\"due_at\":\"$(iso -3)\"}"
up "53 #11 outcome and sentiment on a follow-up that is NOT done (allowed?)" $S "{$B,\"outcome\":\"INTERESTED\",\"response_sentiment\":\"POSITIVE\"}"
up "54 #11 clear outcome and sentiment with null" $S "{$B,\"outcome\":null,\"response_sentiment\":null}"
echo "################ on a DONE and a CANCELLED follow-up"
up "55 ADMIN edits the DONE #15: title and outcome" $A "{\"action_id\":15,\"title\":\"Done but retitled\",\"outcome\":\"NOT_INTERESTED\"}"
up "56 ADMIN edits the DONE #15: clear the outcome (a done action needs one)" $A '{"action_id":15,"outcome":null}' reject
up "57 ADMIN edits the CANCELLED #13: title" $A '{"action_id":13,"title":"Cancelled but retitled"}'
echo "################ quotation (on #13, a CANCELLED SEND_QUOTATION held by ADMIN) and #22 (currency only)"
up "58 #13: new value and a lower-case currency" $A '{"action_id":13,"quotation_value":"99.5","quotation_currency":"gbp"}'
up "59 #13: clear BOTH value and currency" $A '{"action_id":13,"quotation_value":null,"quotation_currency":null}'
up "60 #22: add the missing value to the currency-only quotation" $A '{"action_id":22,"quotation_value":"10"}'
up "61 #22: clear the currency only (the value is left): refused?" $A '{"action_id":22,"quotation_currency":null}' reject
up "62 #12 (open, contact #17 in company 27): switch the contact to #18 who is marked Do not contact: does the server care?" $M '{"action_id":12,"contact_id":18}'
echo "(the restore below puts every touched follow-up back)"
