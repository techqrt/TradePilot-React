#!/bin/zsh
# Backend-only smoke test for GET /api/v1/notes-actions/engagement/get/?company_id=<n> (the derived engagement summary). The endpoint is read-only, but
# to learn how each value is worked out this script CREATES temporary data: throwaway companies ("SMOKE-<ts> engagement N") with a contact, follow-ups
# and notes, reading the summary after each step. It deletes both companies at the end (which hides everything under them) and deletes only ids it
# created. Companies, contacts, follow-ups, notes and every earlier summary are compared before and after. Ids go to $TP_SCRATCH/created-companies.txt.
# ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
EG=$API/notes-actions/engagement/get/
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
  G 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/eg-companies-$1.txt
  G 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/eg-contacts-$1.txt
  G 'notes-actions/action/get_all/?limit=100' | json "['data']" > $TMP/eg-actions-$1.txt
  G 'notes-actions/note/get_all/?limit=100' | json "['data']" > $TMP/eg-notes-$1.txt
  : > $TMP/eg-summaries-$1.txt
  for id in $EXISTING; do G "notes-actions/engagement/get/?company_id=$id" | json "['data']" >> $TMP/eg-summaries-$1.txt; done
}
snap before; echo "before: ${#EXISTING} companies"

COMPANIES=()
sweep() { for id in $COMPANIES; do r=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$id"); [[ $r = 200 ]] && echo "deleted throwaway company #$id"; done; }
post() { # <token> <path> <json> <id key> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" --data-binary "$3" $API/$2); sleep 0.15
  NEW=$(print -r -- "$r" | json "['data']['$4']"); [[ -z "$NEW" || "$NEW" = None ]] && { print -r -- "!!! setup failed at $2: $r" | cut -c1-400; sweep; exit 2; }
}
mkco() { post $M companies/company/create/ "{\"display_name\":\"SMOKE-$TS engagement $1\",\"owner_id\":$MID}" companyId; COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $1 (throwaway for the engagement tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $1"; }
act() { post $M notes-actions/action/create/ "{\"company_id\":$A,$1}" actionId; echo "  + follow-up $NEW: $1"; }
note() { post ${2:-$M} notes-actions/note/create/ "{\"company_id\":$A,$1}" noteId; echo "  + note $NEW: $(print -r -- $1 | cut -c1-120)"; }
# show -> only the values that differ from an empty summary
show() { G "notes-actions/engagement/get/?company_id=${1:-$A}" | python3 -c "
import sys,json
f=json.load(sys.stdin)['data']['fields']
for k,v in f.items():
  val=v['value']
  if val in (None,False,0) and not v['sourceActionIds'] and not v['sourceNoteIds']: continue
  s=json.dumps(val,ensure_ascii=False)
  if len(s)>90: s=s[:70]+'… (%d chars)'%len(val)
  print('     =',k.ljust(20),s,'a',v['sourceActionIds'],'n',v['sourceNoteIds'])
"; }

echo; echo "################ setup and step by step"
mkco A; A=$NEW; mkco "E deleted before the read"; E=$NEW
post $M companies/contact/create/ "{\"company_id\":$A,\"full_name\":\"SMOKE-$TS Person\"}" contactId; C=$NEW
echo "-- step 0: empty company"; show
echo "full empty answer:"; G "notes-actions/engagement/get/?company_id=$A" | python3 -c "
import sys,json
d=json.load(sys.stdin); print(d['status'],d['message'],list(d['data']))
for k,v in d['data']['fields'].items(): print('  ',k,json.dumps(v))"

echo "-- step 1: a draft with a due date"; act "\"action_type\":\"OTHER\",\"title\":\"draft with date\",\"due_at\":\"2027-01-05T09:00:00Z\""; show
echo "-- step 2: open, due later"; act "\"action_type\":\"FOLLOW_UP\",\"title\":\"open later\",\"status\":\"OPEN\",\"assigned_to_id\":$SID,\"due_at\":\"2027-03-01T09:00:00Z\""; LATER=$NEW; show
echo "-- step 3: open, due earlier (past)"; act "\"action_type\":\"CALL\",\"title\":\"open earlier\",\"status\":\"OPEN\",\"assigned_to_id\":$MID,\"due_at\":\"2026-02-01T09:00:00Z\""; EARLY=$NEW; show
echo "-- step 4: done without a channel"; act "\"action_type\":\"OTHER\",\"title\":\"no channel\",\"status\":\"DONE\",\"outcome\":\"INTERESTED\",\"completed_at\":\"2026-01-02T10:00:00Z\""; show
echo "-- step 5: done email, outcome NOT_APPLICABLE"; act "\"action_type\":\"EMAIL\",\"status\":\"DONE\",\"outcome\":\"NOT_APPLICABLE\",\"completed_at\":\"2026-01-03T10:00:00Z\""; show
echo "-- step 6: done whatsapp, interested, positive"; act "\"action_type\":\"FOLLOW_UP\",\"channel\":\"WHATSAPP\",\"status\":\"DONE\",\"outcome\":\"INTERESTED\",\"response_sentiment\":\"POSITIVE\",\"completed_at\":\"2026-01-04T10:00:00Z\",\"contact_id\":$C"; show
echo "-- step 7: a newer done call, NOT_APPLICABLE (does it hide the earlier response?)"; act "\"action_type\":\"CALL\",\"status\":\"DONE\",\"outcome\":\"NOT_APPLICABLE\",\"completed_at\":\"2026-01-05T10:00:00Z\""; show
echo "-- step 8: open meeting"; act "\"action_type\":\"MEETING\",\"title\":\"plant visit\",\"status\":\"OPEN\",\"assigned_to_id\":$MID,\"due_at\":\"2027-02-10T09:00:00Z\""; MEET=$NEW; show
echo "-- step 9: done meeting"; act "\"action_type\":\"MEETING\",\"status\":\"DONE\",\"outcome\":\"MEETING_BOOKED\",\"completed_at\":\"2026-01-06T10:00:00Z\""; show
echo "-- step 10: outcomes requested sample / requirement received"; act "\"action_type\":\"CALL\",\"status\":\"DONE\",\"outcome\":\"REQUESTED_SAMPLE\",\"completed_at\":\"2026-01-07T10:00:00Z\""; act "\"action_type\":\"EMAIL\",\"status\":\"DONE\",\"outcome\":\"REQUIREMENT_RECEIVED\",\"completed_at\":\"2026-01-08T10:00:00Z\""; show
echo "-- step 11: open quotation with a value (not yet sent)"; act "\"action_type\":\"SEND_QUOTATION\",\"title\":\"quote draft\",\"status\":\"OPEN\",\"assigned_to_id\":$MID,\"due_at\":\"2027-04-01T09:00:00Z\",\"quotation_value\":\"999\",\"quotation_currency\":\"usd\""; show
echo "-- step 12: sample sent and quotation sent with a value"; act "\"action_type\":\"SEND_SAMPLE\",\"status\":\"DONE\",\"outcome\":\"NOT_APPLICABLE\",\"completed_at\":\"2026-01-09T10:00:00Z\""; act "\"action_type\":\"SEND_QUOTATION\",\"status\":\"DONE\",\"outcome\":\"NO_RESPONSE\",\"completed_at\":\"2026-01-10T10:00:00Z\",\"quotation_value\":\"125000.50\",\"quotation_currency\":\"EUR\""; Q=$NEW; show
echo "-- step 13: a newer quotation without a value"; act "\"action_type\":\"SEND_QUOTATION\",\"status\":\"DONE\",\"outcome\":\"NO_RESPONSE\",\"completed_at\":\"2026-01-11T10:00:00Z\""; Q2=$NEW; show
echo "-- step 13b: ... then one with a value and no currency would be refused; one with a currency only"; act "\"action_type\":\"SEND_QUOTATION\",\"status\":\"DONE\",\"outcome\":\"NO_RESPONSE\",\"completed_at\":\"2026-01-12T10:00:00Z\",\"quotation_currency\":\"INR\""; Q3=$NEW; show
echo "-- step 14: notes: requirement, objection, sample feedback"; note "\"note_type\":\"REQUIREMENT\",\"content\":\"Needs 10 t per month\""; note "\"note_type\":\"OBJECTION\",\"content\":\"first objection\""; OB1=$NEW
note "\"note_type\":\"OBJECTION\",\"verification_status\":\"CONFLICTING\",\"content\":\"line one\\nline two <img src=x onerror=alert(1)> é ₹\",\"contact_id\":$C" $S; OB2=$NEW; note "\"note_type\":\"SAMPLE_FEEDBACK\",\"content\":\"$(printf 'fine %.0s' {1..999})\""; show
echo "-- step 15: a general note and a reply of type OBJECTION"; note "\"note_type\":\"GENERAL\",\"content\":\"general\""; note "\"note_type\":\"OBJECTION\",\"parent_note_id\":$OB1,\"content\":\"an objection written as a reply\""; REPLY=$NEW; show
echo "-- step 16: delete the newest objections"; for n in $REPLY $OB2; do who=$M; [[ $n = $OB2 ]] && who=$S; echo "  delete note $n: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $who" "$API/notes-actions/note/delete/?note_id=$n")"; done; show
echo "-- step 17: cancel the earliest open follow-up"; echo "  cancel $EARLY: $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"action_id\":$EARLY,\"status\":\"CANCELLED\"}" $API/notes-actions/action/update_status/)"; show
echo "-- step 18: the meeting in progress, and cancelled"; echo "  start: $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"action_id\":$MEET,\"status\":\"IN_PROGRESS\"}" $API/notes-actions/action/update_status/)"; show
echo "  cancel: $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"action_id\":$MEET,\"status\":\"CANCELLED\"}" $API/notes-actions/action/update_status/)"; show
echo "-- step 19: delete the newest quotations"; for a in $Q3 $Q2; do echo "  delete $a: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/notes-actions/action/delete/?action_id=$a")"; done; show
echo "-- the profile's copy of the same dictionary fields:"; G "profile/get/?company_id=$A" | python3 -c "
import sys,json
keys=['internal.outreach_attempts','internal.quotation_sent','internal.objection','internal.next_action','internal.sample_sent','internal.last_contact_date']
for m in json.load(sys.stdin)['data']['modules']:
  for f in m['fields']:
    if f['fieldKey'] in keys: print('  ',f['fieldKey'],f['ownerType'],f['dataType'],'value',json.dumps(f['value']),'status',f['verificationStatus'])"
G 'dictionary/field/get_all/?limit=100&owner_type=DERIVED' | python3 -c "
import sys,json
for f in json.load(sys.stdin)['data']['data']:
  if f['fieldKey'].startswith('internal.'): print('   dict',f['fieldKey'],f['dataType'],repr(f['label']),f.get('enumValues'))"

# t <title> <query> [token]
t() {
  local tok=${3-$M}; local -a hdr; [[ -n "$tok" ]] && hdr=(-H "Authorization: Bearer $tok")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 8 "${hdr[@]}" "$EG?$2"); sleep 0.15
  echo "## $1  [?$2]"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'fields' in x: print('HTTP',c,d.get('message'),'company',x['companyId'],'fields',len(x['fields']),'attempts',x['fields']['outreachAttempts']['value'])
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:220])
"
}
echo; echo "################ access and parameters"
t "1 no token" "company_id=$A" ""; t "2 garbage bearer" "company_id=$A" "not.a.token"
for method in POST PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$EG?company_id=$A")"; done
t "4 no parameters" ""; t "5 empty" "company_id="; t "6 abc" "company_id=abc"; t "7 zero" "company_id=0"; t "8 negative" "company_id=-1"; t "9 decimal" "company_id=$A.5"
t "10 never existed" "company_id=999999"; t "11 huge" "company_id=99999999999999999999"
echo "delete E: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$E")"
t "12 deleted company" "company_id=$E"
t "13 repeated (E then A), observing" "company_id=$E&company_id=$A"
t "14 contact_id added, observing" "company_id=$A&contact_id=$C"
t "15 contact_id only" "contact_id=$C"
t "16 unknown parameters, observing" "company_id=$A&values=x&limit=0&filter_key=companyId&filter_value=abc"
t "17 SALES reads" "company_id=$A" $S
[[ "$(G "notes-actions/engagement/get/?company_id=$A" | json "['data']")" = "$(curl -s -H "Authorization: Bearer $S" "$EG?company_id=$A" | json "['data']")" ]] && echo "## 17b SALES gets the identical answer" || echo "## 17b SALES answer DIFFERS"

echo; echo "################ after deleting the contact"
echo "delete contact: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/contact/delete/?contact_id=$C")"; show

echo; echo "################ cleanup"
sweep
t "18 company after its deletion" "company_id=$A"
snap after
for kind in companies contacts actions notes summaries; do
  cmp -s $TMP/eg-$kind-before.txt $TMP/eg-$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! pre-existing $kind differ from before"
done
