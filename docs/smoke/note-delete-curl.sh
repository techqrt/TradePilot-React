#!/bin/zsh
# Backend-only smoke test for DELETE /api/v1/notes-actions/note/delete/?note_id=<n> (a soft delete of a note).
# DELETES DATA: it deletes ONLY notes it created itself under its own throwaway companies ("SMOKE-<ts> note-delete N"). Every note id it sends was
# created by this run (also inside the malformed ids, so no malformed request can hit another record) or cannot exist. The companies are deleted at
# the end. Companies, contacts, follow-ups, notes and the history of every earlier company are compared before and after. Ids go to
# $TP_SCRATCH/created-companies.txt. A case EXPECTED to be refused that answers 200 prints "!!! UNEXPECTED DELETE". ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
ND=$API/notes-actions/note/delete/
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
  G 'companies/company/get_all/?limit=100&sort_by=companyId&sort_order=asc' | json "['data']" > $TMP/nd-companies-$1.txt
  G 'companies/contact/get_all/?limit=100&sort_by=contactId&sort_order=asc' | json "['data']" > $TMP/nd-contacts-$1.txt
  G 'notes-actions/action/get_all/?limit=100' | json "['data']" > $TMP/nd-actions-$1.txt
  G 'notes-actions/note/get_all/?limit=100' | json "['data']" > $TMP/nd-notes-$1.txt
  : > $TMP/nd-history-$1.txt
  for id in $EXISTING; do G "notes-actions/timeline/get_all/?company_id=$id&limit=100" | json "['data']" >> $TMP/nd-history-$1.txt; done
}
snap before; echo "before: ${#EXISTING} companies"

COMPANIES=()
sweep() { for id in $COMPANIES; do r=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$id"); [[ $r = 200 ]] && echo "deleted throwaway company #$id"; done; }
post() { # <token> <path> <json> <id key> -> sets NEW
  local r; r=$(curl -s -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" --data-binary "$3" $API/$2); sleep 0.15
  NEW=$(print -r -- "$r" | json "['data']['$4']"); [[ -z "$NEW" || "$NEW" = None ]] && { print -r -- "!!! setup failed at $2: $r" | cut -c1-300; sweep; exit 2; }
}
mkco() { post $M companies/company/create/ "{\"display_name\":\"SMOKE-$TS note-delete $1\",\"owner_id\":$MID}" companyId; COMPANIES+=($NEW); echo "$NEW $(date -u +%FT%TZ) $1 (throwaway for the note delete tests)" >> $TMP/created-companies.txt; echo "made company #$NEW  $1"; }

show() { printf '%s' "$1" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:200]); sys.exit()
print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:240] if d.get('error') else '', '' if 'data' not in d else 'data='+json.dumps(d['data'])[:80])
"; }
# d <title> <token> <query string> [reject]
d() {
  local -a hdr; [[ -n "$2" ]] && hdr=(-H "Authorization: Bearer $2")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 8 -X DELETE "${hdr[@]}" "$ND?$3"); sleep 0.15
  echo "## $1  [?$3]"; show "$r"
  [[ "$4" = reject && "${r##*$'\n'}" = 2* ]] && echo "!!! UNEXPECTED DELETE: this was expected to be refused"
}
state() { echo "   $1: #$2 get HTTP $(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $M" "$API/notes-actions/note/get/?note_id=$2")"; }

echo; echo "################ setup"
mkco A; A=$NEW; mkco B "deleted before the delete"; B=$NEW
contact() { post $M companies/contact/create/ "{\"company_id\":$1,\"full_name\":\"SMOKE-$TS $2\"}" contactId; }
contact $A Main; C1=$NEW; contact $A "Gone later"; C2=$NEW; contact $B "Other"; CB=$NEW
note() { post $1 notes-actions/note/create/ "{\"company_id\":${3:-$A},\"contact_id\":${4:-$C1},$2}" noteId; }
note $M '"content":"keep me while probing"'; K=$NEW
note $M '"content":"an older objection","note_type":"OBJECTION"'; OLD=$NEW
note $M '"content":"the newest objection","note_type":"OBJECTION"'; TOP=$NEW
note $S '"content":"written by sales"'; NS=$NEW
note $M '"content":"a thread"'; P=$NEW
note $S "\"content\":\"a reply by sales\",\"parent_note_id\":$P"; R=$NEW
note $M "\"content\":\"a reply by the manager\",\"parent_note_id\":$P"; R2=$NEW
note $M '"content":"on the contact deleted later"' $A $C2; N2=$NEW
note $M '"content":"for the body case"'; NB=$NEW
note $M '"content":"repeat first"'; X1=$NEW; note $M '"content":"repeat last"'; X2=$NEW
note $M '"content":"in the company deleted before"' $B $CB; NBCO=$NEW
echo "delete company $B: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/company/delete/?company_id=$B")"
echo "ids: A=$A C1=$C1 probe=$K objections older=$OLD newest=$TOP sales=$NS parent=$P replies=$R,$R2 onC2=$N2 body=$NB repeat=$X1,$X2 otherco=$NBCO"

echo; echo "################ access and shape (aimed at $K; all must be refused)"
d "1 no token" "" "note_id=$K" reject
d "2 garbage bearer" "not.a.token" "note_id=$K" reject
for method in GET POST PUT PATCH; do echo "## 3 $method: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X $method -H "Authorization: Bearer $M" "$ND?note_id=$K")"; done
d "4 no parameters" $M "" reject
d "5 empty" $M "note_id=" reject
d "6 abc" $M "note_id=abc" reject
d "7 zero" $M "note_id=0" reject
d "8 negative" $M "note_id=-$K" reject
d "9 decimal" $M "note_id=$K.5" reject
d "10 injection text" $M "note_id=$K%20OR%201=1" reject
d "11 never existed" $M "note_id=999999" reject
d "12 huge" $M "note_id=99999999999999999999" reject
d "13 wrong parameter name" $M "id=$K" reject
d "14 note of a deleted company" $M "note_id=$NBCO" reject
state "probe note after the refused requests" $K

echo; echo "################ who may delete"
d "15 SALES deletes the MANAGER's note" $S "note_id=$K" reject
d "16 MANAGER deletes the SALES note" $M "note_id=$NS" reject
state "sales note" $NS
d "17 SALES deletes their own note (on a MANAGER's company)" $S "note_id=$NS"
state "sales note" $NS

echo; echo "################ replies"
d "18 a note with replies" $M "note_id=$P" reject
d "19 SALES (not the author) on a note with replies, observing the order" $S "note_id=$P" reject
d "20 MANAGER deletes the SALES reply" $M "note_id=$R" reject
d "21 SALES deletes their reply" $S "note_id=$R"
d "22 the parent with one reply left" $M "note_id=$P" reject
d "23 the last reply" $M "note_id=$R2"
d "24 the parent now" $M "note_id=$P"
state "parent" $P

echo; echo "################ a normal delete and afterwards"
objection() { G "notes-actions/engagement/get/?company_id=$A" | json "['data']['fields']['objection']['value']"; }
echo "objection in the summary before: $(objection)"
d "25 delete the newest objection" $M "note_id=$TOP"
echo "objection in the summary after: $(objection)"
d "26 the same again" $M "note_id=$TOP" reject
d "27 SALES on a deleted note" $S "note_id=$TOP" reject
state "deleted" $TOP
echo "## 28 update a deleted note: HTTP $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"note_id\":$TOP,\"content\":\"x\"}" $API/notes-actions/note/update/)"
echo "## 29 reply to a deleted note: $(curl -s -w ' HTTP %{http_code}' -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"company_id\":$A,\"parent_note_id\":$TOP,\"content\":\"x\"}" $API/notes-actions/note/create/ | cut -c1-200)"
echo "history of C1 (note ids): $(G "notes-actions/timeline/get_all/?contact_id=$C1&limit=100&kind=NOTE" | python3 -c "import sys,json;print([r['id'] for r in json.load(sys.stdin)['data']['data']])")"
echo "list of company notes (ids): $(G "notes-actions/note/get_all/?company_id=$A&limit=100" | python3 -c "import sys,json;print([r['noteId'] for r in json.load(sys.stdin)['data']['data']])")"

echo; echo "################ deleted contact, quirks"
echo "delete contact $C2: $(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $M" "$API/companies/contact/delete/?contact_id=$C2")"
d "30 the note of a deleted contact, observing" $M "note_id=$N2"
r=$(curl -s -w '\n%{http_code}' -X DELETE -H 'Content-Type: application/json' -H "Authorization: Bearer $M" -d "{\"note_id\":$NB}" $ND); echo "## 31 id in a JSON body, no query, observing"; show "$r"; state "body note" $NB
d "32 repeated parameter (first $X1, last $X2), observing" $M "note_id=$X1&note_id=$X2"; state "first" $X1; state "last" $X2

echo; echo "################ cleanup"
sweep
d "33 after the company is deleted" $M "note_id=$K" reject
snap after
for kind in companies contacts actions notes history; do
  cmp -s $TMP/nd-$kind-before.txt $TMP/nd-$kind-after.txt && echo "pre-existing $kind are IDENTICAL" || echo "!!! pre-existing $kind differ from before"
done
