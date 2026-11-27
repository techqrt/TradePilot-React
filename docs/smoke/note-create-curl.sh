#!/bin/zsh
# Backend-only smoke test for POST /api/v1/notes-actions/note/create/ (write a note).
# WRITES DATA: it creates notes ONLY under its own throwaway companies ("SMOKE-<ts> note-create N") and deletes those companies at the end, which hides
# everything under them. No case uses an existing record's id. Companies, contacts, follow-ups, notes and the history of every earlier company are
# compared before and after. Ids go to $TP_SCRATCH/created-companies.txt. A case EXPECTED to be refused that answers 201 prints "!!! UNEXPECTED
# CREATE". ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
NC=$API/notes-actions/note/create/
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
  G 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/nc-companies-$1.txt
  G 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/nc-contacts-$1.txt
  G 'notes-actions/action/get_all/?limit=100' | json "['data']" > $TMP/nc-actions-$1.txt
  G 'notes-actions/note/get_all/?limit=100' | json "['data']" > $TMP/nc-notes-$1.txt
  : > $TMP/nc-history-$1.txt
  for id in $EXISTING; do G "notes-actions/timeline/get_all/?company_id=$id&limit=100" | json "['data']" >> $TMP/nc-history-$1.txt; done
}
snap before; echo "before: ${#EXISTING} companies"

COMPANIES=()
sweep() { for id in $COMPANIES; do r=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$id"); [[ $r = 200 ]] && echo "deleted throwaway company #$id"; done; }
post() { # <path> <json> <id key> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" --data-binary "$2" $API/$1); sleep 0.15
  NEW=$(print -r -- "$r" | json "['data']['$3']"); [[ -z "$NEW" || "$NEW" = None ]] && { print -r -- "!!! setup failed at $1: $r" | cut -c1-300; sweep; exit 2; }
}
mkco() { post companies/company/create/ "{\"display_name\":\"SMOKE-$TS note-create $1\",\"owner_id\":$MID}" companyId; COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $1 (throwaway for the note create tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $1"; }

# n <title> <token> <json body> [reject]
n() {
  local -a hdr; [[ -n "$2" ]] && hdr=(-H "Authorization: Bearer $2")
  local r; r=$(curl -s -w '\n%{http_code}' --max-time 8 -X POST -H 'Content-Type: application/json' "${hdr[@]}" --data-binary "$3" $NC); sleep 0.15
  echo "## $1"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:300]); sys.exit()
x=d.get('data')
if isinstance(x,dict) and 'noteId' in x:
  v=json.dumps(x.get('content'),ensure_ascii=False); v=v if len(v)<90 else v[:60]+'… (%d chars)'%len(x['content'])
  print('HTTP',c,d.get('message'),'| #',x['noteId'],'company',x['companyId'],'contact',x.get('contactId'),'action',x.get('actionId'),x.get('noteType'),x.get('verificationStatus'),'by',x.get('createdByName'),'| content=',v)
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:260])
"
  [[ "$4" = reject && "${r##*$'\n'}" = 2* ]] && echo "!!! UNEXPECTED CREATE: this note was expected to be refused"
}
q() { print -r -- "{\"company_id\":$A,\"contact_id\":$C1,$1}"; }

echo; echo "################ setup"
mkco A; A=$NEW; mkco B; B=$NEW; mkco "E deleted before the write"; E=$NEW
contact() { post companies/contact/create/ "{\"company_id\":$1,\"full_name\":\"SMOKE-$TS $2\"${3:+,$3}}" contactId; }
contact $A Main; C1=$NEW; contact $A "Do not contact" '"do_not_contact":true'; DNC=$NEW; contact $A "Gone"; CG=$NEW; contact $B "Other company"; CB=$NEW
act() { post notes-actions/action/create/ "{\"company_id\":$1,\"action_type\":\"OTHER\",\"title\":\"$2\"}" actionId; }
act $A "same company"; AA=$NEW; act $B "other company"; AB=$NEW
echo "delete contact $CG: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/contact/delete/?contact_id=$CG")  delete company E: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$E")"
updatedBefore=$(G "companies/contact/get/?contact_id=$C1" | json "['data']['updatedAt']")

echo; echo "################ access and shape (all must be refused)"
n "1 no token" "" "$(q '"content":"x"')" reject
n "2 garbage bearer" "not.a.token" "$(q '"content":"x"')" reject
for method in GET PUT PATCH DELETE; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "$(q '"content":"x"')" $NC)"; done
n "4 empty body" $M "{}" reject
n "5 body is a list" $M "[$(q '"content":"x"')]" reject
n "6 broken JSON" $M "{\"company_id\":$A," reject
n "7 company_id missing" $M '{"content":"x"}' reject
n "8 company_id abc" $M '{"company_id":"abc","content":"x"}' reject
n "9 company_id 0" $M '{"company_id":0,"content":"x"}' reject
n "10 company_id never existed" $M '{"company_id":999999,"content":"x"}' reject
n "11 company_id huge" $M '{"company_id":99999999999999999999,"content":"x"}' reject
n "12 deleted company" $M "{\"company_id\":$E,\"content\":\"x\"}" reject

echo; echo "################ content"
n "13 missing" $M "$(q '"note_type":"GENERAL"')" reject
n "14 null" $M "$(q '"content":null')" reject
n "15 empty" $M "$(q '"content":""')" reject
n "16 only spaces and lines" $M "$(q '"content":"  \n\t  "')" reject
n "17 list" $M "$(q '"content":["a"]')" reject
n "18 object" $M "$(q '"content":{"a":1}')" reject
n "19 boolean" $M "$(q '"content":true')" reject
n "20 a number, observing" $M "$(q '"content":5')"
n "21 surrounding spaces and lines, observing" $M "$(q '"content":"\n\n  padded  \n\n"')"
n "22 lines, markup, unicode" $M "$(q '"content":"line one\nline two\r\nthree <img src=x onerror=alert(1)> é ₹ 😀"')"
n "23 exactly 5000" $M "$(q "\"content\":\"$(printf 'y%.0s' {1..5000})\"")"
n "24 5001" $M "$(q "\"content\":\"$(printf 'y%.0s' {1..5001})\"")" reject
n "25 5000 emoji (counting), observing" $M "$(q "\"content\":\"$(python3 -c 'print("😀"*5000,end="")')\"")"
n "26 5001 where the extra is surrounding space, observing" $M "$(q "\"content\":\"$(printf 'y%.0s' {1..5000}) \"")"
n "27 a null character, observing" $M "$(q '"content":"a\u0000b"')"

echo; echo "################ type and status"
n "28 no type (default)" $M "$(q '"content":"default type"')"
for t in CALL MEETING EMAIL WHATSAPP REQUIREMENT OBJECTION SAMPLE_FEEDBACK GENERAL; do n "29 type $t" $M "$(q "\"content\":\"type $t\",\"note_type\":\"$t\"")"; done
n "30 type unknown" $M "$(q '"content":"x","note_type":"RUMOUR"')" reject
n "31 type lower case" $M "$(q '"content":"x","note_type":"call"')" reject
n "32 type null" $M "$(q '"content":"x","note_type":null')" reject
n "33 type empty" $M "$(q '"content":"x","note_type":""')" reject
n "34 status USER_PROVIDED" $M "$(q '"content":"x","verification_status":"USER_PROVIDED"')"
n "35 status CONFLICTING" $M "$(q '"content":"x","verification_status":"CONFLICTING"')"
n "36 status VERIFIED without a claim" $M "$(q '"content":"x","verification_status":"VERIFIED"')" reject
n "37 status INFERRED" $M "$(q '"content":"x","verification_status":"INFERRED"')" reject
n "38 status UNVERIFIED" $M "$(q '"content":"x","verification_status":"UNVERIFIED"')" reject
n "39 status null" $M "$(q '"content":"x","verification_status":null')" reject
n "40 status empty" $M "$(q '"content":"x","verification_status":""')" reject

echo; echo "################ links"
base="\"company_id\":$A,\"content\":\"links\""
n "41 no contact (company note)" $M "{$base}"
n "42 contact null" $M "{$base,\"contact_id\":null}"
n "43 contact abc" $M "{$base,\"contact_id\":\"abc\"}" reject
n "44 contact 0" $M "{$base,\"contact_id\":0}" reject
n "45 contact never existed" $M "{$base,\"contact_id\":999999}" reject
n "46 contact of another company" $M "{$base,\"contact_id\":$CB}" reject
n "47 deleted contact" $M "{$base,\"contact_id\":$CG}" reject
n "48 do-not-contact contact, observing" $M "{$base,\"contact_id\":$DNC}"
n "49 follow-up of this company" $M "{$base,\"contact_id\":$C1,\"action_id\":$AA}"
n "50 follow-up of another company" $M "{$base,\"contact_id\":$C1,\"action_id\":$AB}" reject
n "51 follow-up never existed" $M "{$base,\"action_id\":999999}" reject
n "52 claim never existed (about)" $M "{$base,\"about_claim_id\":999999}" reject
n "53 claim never existed (evidence)" $M "{$base,\"evidence_claim_ids\":[999999]}" reject
n "54 parent never existed" $M "{$base,\"parent_note_id\":999999}" reject

echo; echo "################ extra keys, repeats, ids as text"
n "55 injected system fields, observing" $M "$(q '"content":"injected","created_by_id":3,"createdById":3,"note_id":1,"noteId":1,"created_at":"2020-01-01T00:00:00Z","createdAt":"2020-01-01T00:00:00Z","status":false')"
n "56 the same note twice (first)" $M "$(q '"content":"identical"')"
n "57 the same note twice (second), observing" $M "$(q '"content":"identical"')"
n "58 ids as text, observing" $M "{\"company_id\":\"$A\",\"contact_id\":\"$C1\",\"content\":\"text ids\"}"
echo "## 59 everything in the address, no body, observing: $(curl -s -w ' HTTP %{http_code}' -X POST -H "Authorization: Bearer $M" "$NC?company_id=$A&contact_id=$C1&content=from-the-address" | cut -c1-200)"
echo "## 60 form encoded, observing: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $M" --data "company_id=$A&contact_id=$C1&content=form+note" $NC)"

echo; echo "################ who may write"
n "61 SALES on a MANAGER's company" $S "$(q '"content":"by sales"')"

echo; echo "################ afterwards"
G "notes-actions/timeline/get_all/?contact_id=$C1&limit=100&kind=NOTE" | python3 -c "
import sys,json
d=json.load(sys.stdin)['data']; print('notes in the contact history:',d['totalCount'],'newest:',d['data'][0]['content'],'by',d['data'][0]['actorName'])"
echo "contact updatedAt: before $updatedBefore  after $(G "companies/contact/get/?contact_id=$C1" | json "['data']['updatedAt']")"

echo; echo "################ cleanup"
sweep
n "62 after the company is deleted" $M "$(q '"content":"x"')" reject
snap after
for kind in companies contacts actions notes history; do
  cmp -s $TMP/nc-$kind-before.txt $TMP/nc-$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! pre-existing $kind differ from before"
done
