#!/bin/zsh
# Backend-only smoke test for POST /api/v1/scoring/score/create/. REFUSALS ONLY: every request here must be refused, so nothing is
# ever saved. A score is permanent. Guard: the script stops before sending anything to a real company id if a scoring setup is
# ACTIVE. config/activate is NEVER called. ADMIN is not used.
# OWN_SALES (default 48) is a company owned by the SALES account; OTHER (default 50) is one it neither created nor owns.
API=http://127.0.0.1:8000/api/v1
CREATE=$API/scoring/score/create/
OWN_SALES=${OWN_SALES:-48}; OTHER=${OTHER:-50}
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
[[ -z "$M" || -z "$S" || "$M" = None || "$S" = None ]] && { echo "!!! could not sign in"; exit 2; }
active() { curl -s --max-time 15 -H "Authorization: Bearer $M" "$API/scoring/config/get_all/?status=ACTIVE" | json "['data']['totalCount']"; }
stored() { curl -s --max-time 15 -H "Authorization: Bearer $M" "$API/scoring/score/get_all/?limit=1" | json "['data']['totalCount']"; }
A=$(active); BEFORE=$(stored)
echo "active setups: $A, stored scores before: $BEFORE"
[[ "$A" != 0 ]] && { echo "!!! a scoring setup is active (or unreadable): not sending anything"; exit 2; }
FAILS=0
# t <title> <want> <body or -> [token] [url]
t() {
  local tok=${4-$M} url=${5:-$CREATE}; local -a args; [[ -n "$tok" ]] && args+=(-H "Authorization: Bearer $tok")
  [[ "$3" != - ]] && args+=(-H 'Content-Type: application/json' --data-raw "$3")
  local r code body; r=$(curl -s -w '\n%{http_code}' --max-time 20 -X POST "${args[@]}" "$url"); sleep 0.2
  code=${r##*$'\n'}; body=${r%$'\n'*}
  local mark=OK; [[ "$code" != "$2" ]] && { mark=DIFF; FAILS=$((FAILS+1)); }
  [[ "$code" = 201 ]] && echo '!!! UNEXPECTED CREATE'
  echo "$mark  $1 -> $code $(printf '%s' "$body" | python3 -c 'import sys,json
try: d=json.load(sys.stdin); print(d.get("message"), json.dumps(d.get("error"))[:170])
except Exception: print("(not JSON)")')"
}
t "1 no token" 401 '{"company_id":999999}' ""
t "2 garbage bearer" 401 '{"company_id":999999}' "not.a.token"
for method in GET PUT PATCH DELETE; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X $method -H "Authorization: Bearer $M" "$CREATE?company_id=999999"); mark=OK; [[ $code != 405 ]] && { mark=DIFF; FAILS=$((FAILS+1)); }; echo "$mark  3 $method -> $code"
done
t "4 no body" 400 -
t "5 empty object" 400 '{}'
for bad in '"abc"' '""' 'null' '0' '-1' '1.5' '[999999]' 'true'; do t "6 company_id $bad" 400 "{\"company_id\":$bad}"; done
t "7 not JSON" 400 'company_id=999999{'
t "8 never existed (MANAGER)" 404 '{"company_id":999999}'
t "9 never existed (SALES)" 404 '{"company_id":999999}' $S
t "10 huge" 404 '{"company_id":99999999999999999999}'
t "11 deactivated company" 404 '{"company_id":13}'
t "12 injected score fields, never existed" 404 '{"company_id":999999,"overall_score":100,"priority_tier":"HIGH","scored_by_type":"MANUAL"}'
t "13 address only, no body, never existed (observing)" 404 - $M "$CREATE?company_id=999999"
t "14 SALES, a company it neither created nor owns" 403 "{\"company_id\":$OTHER}" $S
[[ "$(active)" = 0 ]] || { echo "!!! a setup became active during the run: stopping"; exit 2; }
t "15 MANAGER, real company, no active setup" 409 "{\"company_id\":$OTHER}"
t "16 SALES, own company, no active setup" 409 "{\"company_id\":$OWN_SALES}" $S
AFTER=$(stored); echo "stored scores after: $AFTER, active setups after: $(active)"
[[ "$AFTER" = "$BEFORE" ]] || { echo "!!! the number of scores changed"; exit 1; }
echo "differences: $FAILS"
exit $((FAILS > 0))
