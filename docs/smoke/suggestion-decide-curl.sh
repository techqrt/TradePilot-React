#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/notes-actions/suggestion/accept/ and dismiss/ : the REFUSALS only.
# Both decisions are permanent (accept also creates a follow-up), so every request here either has no valid sign-in or names a
# suggestion that does not exist (999999999), is empty, or is not an id at all. No value is sent that the server could turn into a
# real id (no true, no 1.5). Every suggestion and follow-up is compared before and after. ADMIN is not used.
API=http://127.0.0.1:8000/api/v1
AC=$API/notes-actions/suggestion/accept/
DI=$API/notes-actions/suggestion/dismiss/
NOPE=999999999
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }

snapshot() {
  python3 -I - "$API" "$M" <<'EOF'
import sys,json,urllib.request
api,tok=sys.argv[1:3]
def rows(p):
    out=[]; n=1
    while True:
        with urllib.request.urlopen(urllib.request.Request(f'{api}/{p}?limit=100&page_num={n}',headers={'Authorization':'Bearer '+tok}),timeout=30) as f: d=json.load(f)['data']
        out+=d['data']
        if n>=d['totalPage']: return out
        n+=1
print(json.dumps({'suggestions':{r['suggestionId']:r for r in rows('notes-actions/suggestion/get_all/')},'actions':{r['actionId']:{k:v for k,v in r.items() if k!='isOverdue'} for r in rows('notes-actions/action/get_all/')}},sort_keys=True))
EOF
}
BEFORE=$(snapshot) || { echo "!!! could not read the starting state"; exit 2; }
print -r -- "$BEFORE" | python3 -c "
import sys,json,collections
d=json.load(sys.stdin); s=d['suggestions']
print('start: suggestions',len(s),dict(collections.Counter(r['state'] for r in s.values())),'| follow-ups',len(d['actions']),'| id $NOPE exists:', '$NOPE' in s)
sys.exit('$NOPE' in s)" || exit 2

# u <title> <url> <json body or -> [token] [method]
u() {
  local tok=${4-$M} method=${5-PUT}; local -a a; [[ -n "$tok" ]] && a+=(-H "Authorization: Bearer $tok")
  [[ "$3" != "-" ]] && a+=(-H 'Content-Type: application/json' -d "$3")
  local r; r=$(curl -s -g -w '\n%{http_code}' --max-time 15 -X $method "${a[@]}" "$2"); sleep 0.2
  echo "## $1"; printf '%s' "$r" | python3 -c "
import sys,json
s=sys.stdin.read(); b,c=s.rsplit('\n',1)
try: d=json.loads(b)
except Exception: print('HTTP',c,b[:160]); sys.exit()
if str(c).startswith('2'): print('!!! UNEXPECTED SUCCESS HTTP',c,b[:400])
else: print('HTTP',c,d.get('message'),json.dumps(d.get('error'))[:300])
"
}
for pair in "accept $AC" "dismiss $DI"; do
  name=${pair%% *}; url=${pair#* }
  echo "################ $name"
  base="{\"suggestion_id\":$NOPE,\"decision_reason\":\"smoke\"}"
  u "1 no token" $url $base ""; u "2 garbage bearer" $url $base "not.a.token"
  for method in GET POST PATCH DELETE; do u "3 $method" $url $base $M $method; done
  u "4 no body" $url -; u "5 empty object" $url '{}'; u "6 a list instead of an object" $url "[$NOPE]"; u "7 broken JSON" $url '{"suggestion_id":'
  u "8 id null" $url '{"suggestion_id":null,"decision_reason":"smoke"}'; u "9 id abc" $url '{"suggestion_id":"abc","decision_reason":"smoke"}'
  u "10 id zero" $url '{"suggestion_id":0,"decision_reason":"smoke"}'; u "11 id negative" $url '{"suggestion_id":-1,"decision_reason":"smoke"}'
  u "12 never existed (manager)" $url $base; u "13 never existed (sales)" $url $base $S
  u "14 huge id" $url '{"suggestion_id":99999999999999999999,"decision_reason":"smoke"}'
  u "15 id in the address, no body, observing" "$url?suggestion_id=$NOPE&decision_reason=smoke" -
done
echo "################ dismiss: the reason"
u "16 reason missing" $DI "{\"suggestion_id\":$NOPE}"; u "17 reason empty" $DI "{\"suggestion_id\":$NOPE,\"decision_reason\":\"\"}"
u "18 reason only spaces" $DI "{\"suggestion_id\":$NOPE,\"decision_reason\":\"   \"}"; u "19 reason null" $DI "{\"suggestion_id\":$NOPE,\"decision_reason\":null}"
u "20 reason 5001 characters" $DI "{\"suggestion_id\":$NOPE,\"decision_reason\":\"$(printf 'x%.0s' {1..5001})\"}"
u "21 reason 5000 characters" $DI "{\"suggestion_id\":$NOPE,\"decision_reason\":\"$(printf 'x%.0s' {1..5000})\"}"
u "22 reason a number, observing" $DI "{\"suggestion_id\":$NOPE,\"decision_reason\":5}"
echo "################ accept: the optional values"
A() { u "$1" $AC "{\"suggestion_id\":$NOPE,$2}"; }
A "23 assignee abc" '"assigned_to_id":"abc"'; A "24 assignee zero" '"assigned_to_id":0'; A "25 assignee never existed" '"assigned_to_id":999999'; A "26 assignee null" '"assigned_to_id":null'
A "27 due_at not a date" '"due_at":"soon"'; A "28 due_at date only" '"due_at":"2027-01-01"'; A "29 due_at without a zone, observing" '"due_at":"2027-01-01T10:00:00"'; A "30 due_at null" '"due_at":null'; A "31 due_at empty" '"due_at":""'
A "32 priority bogus" '"priority":"URGENT"'; A "33 priority null" '"priority":null'; A "34 title empty" '"title":""'; A "35 title null" '"title":null'
A "36 title 256 characters" "\"title\":\"$(printf 'x%.0s' {1..256})\""; A "37 message 10001 characters" "\"message\":\"$(printf 'x%.0s' {1..10001})\""; A "38 message empty" '"message":""'; A "39 message null" '"message":null'

AFTER=$(snapshot)
[[ "$BEFORE" == "$AFTER" ]] && echo "OK: every suggestion and follow-up is identical before and after" || echo "!!! SOMETHING CHANGED (the owner may also be using the app: compare before reporting)"
