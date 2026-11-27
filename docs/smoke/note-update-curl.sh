#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/notes-actions/note/update/ {note_id, ...only what changes} (edit a note).
# WRITES DATA: it creates and edits notes ONLY under its own throwaway companies ("SMOKE-<ts> note-update N") and deletes those companies at the end,
# which hides everything under them. Every note id it sends was created by this run (or cannot exist). Companies, contacts, follow-ups, notes and the
# history of every earlier company are compared before and after. Ids go to $TP_SCRATCH/created-companies.txt. A case EXPECTED to be refused that
# answers 200 prints "!!! UNEXPECTED SUCCESS". ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
NU=$API/notes-actions/note/update/
TS=$(date +%s)
TMP=${TP_SCRATCH:-/tmp}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']$3"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD "['accessToken']"); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD "['accessToken']")
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
G() { curl -s -H "Authorization: Bearer $M" "$API/$1"; }
MID=$(curl -s -H "Authorization: Bearer $M" $API/auth/me/ | json "['data']['userId']")

EXISTING=($(G 'companies/company/get_all/?limit=100' | python3 -c "import sys,json;print(' '.join(str(c['companyId']) for c in json.load(sys.stdin)['data']['data']))"))
snap() { # <suffix>
  G 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/nu-companies-$1.txt
  G 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/nu-contacts-$1.txt
  G 'notes-actions/action/get_all/?limit=100' | json "['data']" > $TMP/nu-actions-$1.txt
  G 'notes-actions/note/get_all/?limit=100' | json "['data']" > $TMP/nu-notes-$1.txt
  : > $TMP/nu-history-$1.txt
  for id in $EXISTING; do G "notes-actions/timeline/get_all/?company_id=$id&limit=100" | json "['data']" >> $TMP/nu-history-$1.txt; done
}
snap before; echo "before: ${#EXISTING} companies"

COMPANIES=()
sweep() { for id in $COMPANIES; do r=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$id"); [[ $r = 200 ]] && echo "deleted throwaway company #$id"; done; }
post() { # <token> <path> <json> <id key> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" --data-binary "$3" $API/$2); sleep 0.15
  NEW=$(print -r -- "$r" | json "['data']['$4']"); [[ -z "$NEW" || "$NEW" = None ]] && { print -r -- "!!! setup failed at $2: $r" | cut -c1-300; sweep; exit 2; }
}
mkco() { post $M companies/company/create/ "{\"display_name\":\"SMOKE-$TS note-update $1\",\"owner_id\":$MID}" companyId; COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $1 (throwaway for the note update tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $1"; }

# u <title> <token> <json body> [reject]
u() {
  local -a hdr; [[ -n "$2" ]] && hdr=(-H "Authorization: Bearer $2")
  local r; r=$(curl -s -w '\n%{http_code}' --max-time 8 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" --data-binary "$3" $NU); sleep 0.15
  echo "## $1"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:300]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'noteId' in x:
  v=json.dumps(x.get('content'),ensure_ascii=False); v=v if len(v)<80 else v[:50]+'… (%d chars)'%len(x['content'])
  print('HTTP',c,d.get('message'),'| #',x['noteId'],'company',x['companyId'],'contact',x.get('contactId'),'action',x.get('actionId'),'parent',x.get('parentNoteId'),x.get('noteType'),x.get('verificationStatus'),'by',x.get('createdByName'),'| content=',v)
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
  [[ "$4" = reject && "${r##*$'\n'}" = 2* ]] && echo "!!! UNEXPECTED SUCCESS: this edit was expected to be refused"
}
get() { G "notes-actions/note/get/?note_id=$1" | python3 -c "
import sys,json
d=json.load(sys.stdin); x=d.get('data') or {}
print({k:(v if k!='content' or len(v)<60 else v[:40]+'…') for k,v in x.items() if k in ('content','noteType','verificationStatus','contactId','createdById','createdAt','updatedAt','replyCount','parentNoteId')} or d.get('message'))"; }

echo; echo "################ setup"
mkco A; A=$NEW; mkco B; B=$NEW
contact() { post $M companies/contact/create/ "{\"company_id\":$1,\"full_name\":\"SMOKE-$TS $2\"}" contactId; }
contact $A Main; C1=$NEW; contact $A "Gone later"; C2=$NEW; contact $B "Other company"; CB=$NEW
note() { post $1 notes-actions/note/create/ "$2" noteId; }
note $M "{\"company_id\":$A,\"contact_id\":$C1,\"content\":\"first text\"}"; N=$NEW
note $S "{\"company_id\":$A,\"contact_id\":$C1,\"content\":\"written by sales\",\"note_type\":\"MEETING\"}"; NS=$NEW
note $M "{\"company_id\":$A,\"contact_id\":$C1,\"parent_note_id\":$N,\"content\":\"a reply\"}"; NR=$NEW
note $M "{\"company_id\":$A,\"contact_id\":$C2,\"content\":\"on the contact deleted later\"}"; N2=$NEW
note $M "{\"company_id\":$A,\"contact_id\":$C1,\"content\":\"deleted note\"}"; ND=$NEW
echo "delete note $ND: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/notes-actions/note/delete/?note_id=$ND")"
echo "ids: A=$A B=$B C1=$C1 N=$N sales=$NS reply=$NR onC2=$N2 deleted=$ND"
echo "N before: $(get $N)"
body() { print -r -- "{\"note_id\":$N,$1}"; }

echo; echo "################ access and shape (aimed at N; all must be refused)"
u "1 no token" "" "$(body '"content":"x"')" reject
u "2 garbage bearer" "not.a.token" "$(body '"content":"x"')" reject
for method in POST PATCH GET DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "$(body '"content":"x"')" $NU)"; done
u "4 empty body" $M "{}" reject
u "5 body is a list" $M "[$(body '"content":"x"')]" reject
u "6 broken JSON" $M "{\"note_id\":$N," reject
u "7 note_id missing" $M '{"content":"x"}' reject
u "8 note_id abc" $M '{"note_id":"abc","content":"x"}' reject
u "9 note_id 0" $M '{"note_id":0,"content":"x"}' reject
u "10 note_id never existed" $M '{"note_id":999999,"content":"x"}' reject
u "11 note_id huge" $M '{"note_id":99999999999999999999,"content":"x"}' reject
u "12 deleted note" $M "{\"note_id\":$ND,\"content\":\"x\"}" reject

echo; echo "################ who may edit"
u "13 SALES edits the MANAGER's note" $S "$(body '"content":"by sales"')" reject
u "14 SALES on a note that is not theirs, nothing to change" $S "{\"note_id\":$N}" reject
u "15 MANAGER edits the SALES note" $M "{\"note_id\":$NS,\"content\":\"by manager\"}" reject
u "16 SALES edits their own note (on a MANAGER's company)" $S "{\"note_id\":$NS,\"content\":\"sales edited it\"}"
echo "N after the refused requests: $(get $N)"

echo; echo "################ nothing to change, content"
u "17 only note_id, observing" $M "{\"note_id\":$N}"
u "18 content null" $M "$(body '"content":null')" reject
u "19 content empty" $M "$(body '"content":""')" reject
u "20 content blank" $M "$(body '"content":" \n\t "')" reject
u "21 content 5001" $M "$(body "\"content\":\"$(printf 'y%.0s' {1..5001})\"")" reject
u "22 content list" $M "$(body '"content":["a"]')" reject
u "23 content boolean" $M "$(body '"content":true')" reject
u "24 content a number, observing" $M "$(body '"content":7')"
u "25 spaces, lines, markup, unicode" $M "$(body '"content":"  \nline one\nline two <img src=x onerror=alert(1)> é ₹ 😀\n  "')"
u "26 5000 emoji" $M "$(body "\"content\":\"$(python3 -c 'print("😀"*5000,end="")')\"")"
u "27 the same text again, observing" $M "$(body '"content":"stable text"')"
echo "after 27: $(get $N)"; u "27b identical to stored, observing" $M "$(body '"content":"stable text"')"; echo "after 27b: $(get $N)"

echo; echo "################ type and status (the other fields must stay)"
u "28 type only" $M "$(body '"note_type":"OBJECTION"')"
u "29 type unknown" $M "$(body '"note_type":"RUMOUR"')" reject
u "30 type null" $M "$(body '"note_type":null')" reject
u "31 type empty" $M "$(body '"note_type":""')" reject
u "32 status CONFLICTING only" $M "$(body '"verification_status":"CONFLICTING"')"
u "33 content only, status must stay CONFLICTING" $M "$(body '"content":"still conflicting"')"
u "34 status back to USER_PROVIDED" $M "$(body '"verification_status":"USER_PROVIDED"')"
u "35 status VERIFIED without a claim" $M "$(body '"verification_status":"VERIFIED"')" reject
u "36 status INFERRED" $M "$(body '"verification_status":"INFERRED"')" reject
u "37 status null" $M "$(body '"verification_status":null')" reject
u "38 status empty" $M "$(body '"verification_status":""')" reject
u "39 one good and one bad field (nothing may change)" $M "$(body '"content":"half","note_type":"RUMOUR"')" reject
echo "after 39: $(get $N)"

echo; echo "################ links and extra keys (the screen never sends these)"
u "40 contact of another company" $M "$(body "\"contact_id\":$CB")" reject
u "41 company_id, parent, author in the body, observing (must be ignored)" $M "$(body "\"content\":\"injected\",\"company_id\":$B,\"parent_note_id\":$NS,\"created_by_id\":3,\"createdById\":3,\"createdAt\":\"2020-01-01T00:00:00Z\"")"
u "42 contact null, observing (removes the link)" $M "$(body '"contact_id":null')"
u "43 contact back" $M "$(body "\"contact_id\":$C1")"
u "44 edit the reply" $M "{\"note_id\":$NR,\"content\":\"the reply, edited\"}"
u "45 note_id as text, observing" $M "{\"note_id\":\"$N\",\"content\":\"text id\"}"
echo "## 46 everything in the address, no body, observing: $(curl -s -w ' HTTP %{http_code}' -X PUT -H "Authorization: Bearer $M" "$NU?note_id=$N&content=from-the-address" | cut -c1-160)"
echo "N after 46: $(get $N)"
echo "## 47 form encoded, observing: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "Authorization: Bearer $M" --data "note_id=$N&content=form+edit" $NU)"

echo; echo "################ after deleting the note's contact"
echo "delete contact $C2: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/contact/delete/?contact_id=$C2")"
u "48 edit the note of a deleted contact (text only), observing" $M "{\"note_id\":$N2,\"content\":\"edited after the contact went\"}"

echo; echo "################ the history afterwards"
G "notes-actions/timeline/get_all/?contact_id=$C1&limit=100&kind=NOTE" | python3 -c "
import sys,json
for r in json.load(sys.stdin)['data']['data']: print('  ',r['id'],r['occurredAt'],r['noteType'],r['verificationStatus'],'actor',r['actorId'],repr(r['content'][:30]))"
echo "N: $(get $N)"

echo; echo "################ cleanup"
sweep
u "49 after the company is deleted" $M "$(body '"content":"x"')" reject
snap after
for kind in companies contacts actions notes history; do
  cmp -s $TMP/nu-$kind-before.txt $TMP/nu-$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! pre-existing $kind differ from before"
done
