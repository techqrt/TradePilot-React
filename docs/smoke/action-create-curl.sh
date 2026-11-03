#!/bin/zsh
# Backend-only smoke test for POST /api/v1/notes-actions/action/create/.
# WRITES DATA: the cases marked CREATES make real follow-ups ("SMOKE-<ts> ...") in the SMOKE companies #26 and #27 (NEVER company 14).
# The owner chose to KEEP them active. Every id is appended to $TP_SCRATCH/created-actions.txt. A case EXPECTED to be rejected that
# answers 201 prints "!!! UNEXPECTED CREATE" (the server must never be assumed to reject).
API=http://127.0.0.1:8000/api/v1
URL=$API/notes-actions/action/create/
TS=$(date +%s)
LOG=${TP_SCRATCH:-/tmp}/created-actions.txt
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
iso() { python3 -c "import datetime,sys; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%SZ'))" "$1"; }
post() { local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1"); curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL; sleep 0.25; }
show() {
  echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | cut -c1-${4:-640}
  local id; id=$(echo "$2" | tail -1 | json "['data']['actionId']")
  if [ -n "$id" ] && [ "$id" != "None" ]; then
    echo "CREATED $id"; echo "$id $(date -u +%FT%TZ) $1" >> $LOG
    [ "$3" = reject ] && echo "!!! UNEXPECTED CREATE: this case was expected to be rejected"
  fi
  echo
}
A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
LONG=$(python3 -c "print('x'*256)")
OK='"action_type":"EMAIL","company_id":26'
T="SMOKE-$TS"

STAGE=${STAGE:-13}
if [[ $STAGE == *1* ]]; then
echo "################ rejections (nothing should be created)"
show "1 no token" "$(post '' "{$OK}")" reject
show "2 garbage bearer" "$(post 'not.a.token' "{$OK}")" reject
show "3 empty body {}" "$(post $A '{}')" reject
show "4 action_type missing" "$(post $A '{"company_id":26}')" reject
show "5 company_id missing" "$(post $A '{"action_type":"EMAIL"}')" reject
show "6 company_id 0" "$(post $A '{"action_type":"EMAIL","company_id":0}')" reject
show "7 company_id 'abc'" "$(post $A '{"action_type":"EMAIL","company_id":"abc"}')" reject
show "8 company_id 999999 (never existed)" "$(post $A '{"action_type":"EMAIL","company_id":999999}')" reject
show "9 company_id 7 (a deactivated company)" "$(post $A '{"action_type":"EMAIL","company_id":7}')" reject
show "10 contact_id 999999 (never existed)" "$(post $A "{$OK,\"contact_id\":999999}")" reject
show "11 contact #17 belongs to company 27, sent with company 26" "$(post $A "{$OK,\"contact_id\":17}")" reject
show "12 action_type BOGUS" "$(post $A '{"action_type":"BOGUS","company_id":26}')" reject
show "13 action_type lowercase email" "$(post $A '{"action_type":"email","company_id":26}')" reject
show "14 status IN_PROGRESS (not allowed on create)" "$(post $A "{$OK,\"status\":\"IN_PROGRESS\"}")" reject
show "15 status CANCELLED (not allowed on create)" "$(post $A "{$OK,\"status\":\"CANCELLED\"}")" reject
show "16 status OPEN without assignee and due date" "$(post $A "{$OK,\"status\":\"OPEN\"}")" reject
show "17 status OPEN with assignee but no due date" "$(post $A "{$OK,\"status\":\"OPEN\",\"assigned_to_id\":3}")" reject
show "18 status OPEN with due date but no assignee" "$(post $A "{$OK,\"status\":\"OPEN\",\"due_at\":\"$(iso 24)\"}")" reject
show "19 status DONE without an outcome" "$(post $A "{$OK,\"status\":\"DONE\"}")" reject
show "20 channel BOGUS" "$(post $A "{$OK,\"channel\":\"BOGUS\"}")" reject
show "21 priority BOGUS" "$(post $A "{$OK,\"priority\":\"BOGUS\"}")" reject
show "22 due_at 'not-a-date'" "$(post $A "{$OK,\"due_at\":\"not-a-date\"}")" reject
show "23 assigned_to_id 0" "$(post $A "{$OK,\"assigned_to_id\":0}")" reject
show "24 assigned_to_id 999999 (no such user)" "$(post $A "{$OK,\"assigned_to_id\":999999}")" reject
show "25 assigned_to_id 'abc'" "$(post $A "{$OK,\"assigned_to_id\":\"abc\"}")" reject
show "26 title 256 chars" "$(post $A "{$OK,\"title\":\"$LONG\"}")" reject
show "27 subject 501 chars" "$(post $A "{$OK,\"subject\":\"$(python3 -c "print('s'*501)")\"}")" reject
show "28 message 10001 chars" "$(post $A "{$OK,\"message\":\"$(python3 -c "print('m'*10001)")\"}")" reject
show "29 outcome_note 5001 chars" "$(post $A "{$OK,\"outcome_note\":\"$(python3 -c "print('n'*5001)")\"}")" reject
show "30 outcome BOGUS" "$(post $A "{$OK,\"outcome\":\"BOGUS\"}")" reject
show "31 response_sentiment BOGUS" "$(post $A "{$OK,\"response_sentiment\":\"BOGUS\"}")" reject
show "32 quotation_value on an EMAIL (belongs only to SEND_QUOTATION)" "$(post $A "{$OK,\"quotation_value\":\"100.00\"}")" reject
show "33 quotation_value 'abc' on SEND_QUOTATION" "$(post $A '{"action_type":"SEND_QUOTATION","company_id":26,"quotation_value":"abc"}')" reject
show "34 quotation_value 3 decimals on SEND_QUOTATION" "$(post $A '{"action_type":"SEND_QUOTATION","company_id":26,"quotation_value":"1.234"}')" reject
show "35 quotation_currency 'US' on SEND_QUOTATION" "$(post $A '{"action_type":"SEND_QUOTATION","company_id":26,"quotation_value":"10","quotation_currency":"US"}')" reject
show "36 completed_at on a DRAFT" "$(post $A "{$OK,\"completed_at\":\"$(iso -1)\"}")" reject
show "37 title is the number 5" "$(post $A "{$OK,\"title\":5}")" reject
show "38 body is not JSON" "$(curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $A" -d 'not json' $URL)" reject
show "39 body is a JSON list" "$(post $A '[1,2]')" reject
show "40 an action for contact #18 who is marked Do not contact (company 27): refused?" "$(post $A '{"action_type":"EMAIL","company_id":27,"contact_id":18}')" reject

fi
if [[ $STAGE == *2* ]]; then
NT="\"title\":\"$T masked\""
echo "################ rejections that the title rule masked in stage 1 (a title is sent now; any 201 is flagged)"
show "2.1 company_id 999999 (never existed), with a title" "$(post $A "{\"action_type\":\"EMAIL\",\"company_id\":999999,$NT}")" reject
show "2.2 company_id 7 (a deactivated company), with a title" "$(post $A "{\"action_type\":\"EMAIL\",\"company_id\":7,$NT}")" reject
show "2.3 contact_id 999999 (never existed), with a title" "$(post $A "{$OK,$NT,\"contact_id\":999999}")" reject
show "2.4 contact #17 belongs to company 27, sent with company 26, with a title" "$(post $A "{$OK,$NT,\"contact_id\":17}")" reject
show "2.5 status OPEN without assignee and due date, with a title" "$(post $A "{$OK,$NT,\"status\":\"OPEN\"}")" reject
show "2.6 status OPEN with assignee but no due date, with a title" "$(post $A "{$OK,$NT,\"status\":\"OPEN\",\"assigned_to_id\":3}")" reject
show "2.7 status OPEN with due date but no assignee, with a title" "$(post $A "{$OK,$NT,\"status\":\"OPEN\",\"due_at\":\"$(iso 24)\"}")" reject
show "2.8 assigned_to_id 999999 (no such user), with a title" "$(post $A "{$OK,$NT,\"assigned_to_id\":999999}")" reject
show "2.9 quotation_value on an EMAIL, with a title" "$(post $A "{$OK,$NT,\"quotation_value\":\"100.00\"}")" reject
show "2.10 completed_at on a DRAFT, with a title" "$(post $A "{$OK,$NT,\"completed_at\":\"$(iso -1)\"}")" reject
show "2.11 an email for contact #18 who is marked Do not contact (company 27), with a title: refused?" "$(post $A "{\"action_type\":\"EMAIL\",\"company_id\":27,\"contact_id\":18,$NT}")" reject
show "2.12 a CALL for contact #18 (Do not contact), with a title" "$(post $A "{\"action_type\":\"CALL\",\"company_id\":27,\"contact_id\":18,$NT}")" reject
show "2.13 title empty string" "$(post $A "{$OK,\"title\":\"\"}")" reject
show "2.14 title only spaces" "$(post $A "{$OK,\"title\":\"     \"}")" reject
show "2.15 title null" "$(post $A "{$OK,\"title\":null}")" reject
show "2.16 DONE with no outcome, with a title" "$(post $A "{$OK,$NT,\"status\":\"DONE\"}")" reject
show "2.17 due_at with no time zone (naive)" "$(post $A "{$OK,$NT,\"due_at\":\"2026-12-01T10:00:00\"}")" reject
fi
if [[ $STAGE == *3* ]]; then
echo "################ CREATES"
show "41 CREATES ADMIN DRAFT, only the two required fields" "$(post $A "{$OK}")"
show "42 CREATES SALES OPEN CALL HIGH, contact #16, due in 2 days, assigned to self, padded title" "$(post $S "{\"action_type\":\"CALL\",\"company_id\":26,\"contact_id\":16,\"title\":\"  $T Call back  \",\"subject\":\"Call back about samples\",\"message\":\"Talking points\",\"priority\":\"HIGH\",\"status\":\"OPEN\",\"assigned_to_id\":3,\"due_at\":\"$(iso 48)\"}")"
show "43 CREATES MANAGER DONE MEETING MEETING_BOOKED/POSITIVE (no title, no completed_at: defaults?)" "$(post $M '{"action_type":"MEETING","company_id":27,"contact_id":17,"status":"DONE","outcome":"MEETING_BOOKED","response_sentiment":"POSITIVE","outcome_note":"Booked for next week"}')"
show "44 CREATES SALES OPEN SEND_QUOTATION 2500.50 eur (lower-case currency), assigned to ADMIN, no contact" "$(post $S "{\"action_type\":\"SEND_QUOTATION\",\"company_id\":27,\"title\":\"$T Quotation\",\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$(iso 120)\",\"quotation_value\":\"2500.50\",\"quotation_currency\":\"eur\"}")"
show "45 CREATES ADMIN DRAFT with injected system fields (origin, created_by_id, source_suggestion_id, action_id, is_overdue, status_changed)" "$(post $A "{$OK,\"title\":\"$T Injected\",\"origin\":\"SUGGESTION\",\"created_by_id\":3,\"source_suggestion_id\":99,\"action_id\":12345,\"is_overdue\":true}")"
show "46 CREATES ADMIN type EMAIL with channel LINKEDIN (does the channel follow the type?)" "$(post $A "{$OK,\"title\":\"$T Channel\",\"channel\":\"LINKEDIN\"}")"
show "47 CREATES ADMIN type SEND_SAMPLE with channel WHATSAPP and explicit nulls for the rest" "$(post $A "{\"action_type\":\"SEND_SAMPLE\",\"company_id\":26,\"title\":\"$T Sample\",\"channel\":\"WHATSAPP\",\"contact_id\":null,\"subject\":null,\"message\":null,\"due_at\":null,\"assigned_to_id\":null,\"outcome\":null}")"
show "48 CREATES ADMIN OPEN with a due date in the PAST (allowed? it is born overdue)" "$(post $A "{$OK,\"title\":\"$T Born overdue\",\"status\":\"OPEN\",\"assigned_to_id\":1,\"due_at\":\"$(iso -5)\"}")"
show "49 CREATES ADMIN DONE with an explicit completed_at in the past and outcome NOT_APPLICABLE" "$(post $A "{$OK,\"title\":\"$T Done earlier\",\"status\":\"DONE\",\"outcome\":\"NOT_APPLICABLE\",\"completed_at\":\"$(iso -48)\"}")"
fi
echo "created ids are in $LOG"
