#!/bin/zsh
# Backend-only smoke test for POST /api/v1/auth/logout/. Credentials come from env vars.
# Tokens are never printed: only an 8-hex fingerprint (SHA-256 prefix).
API=http://127.0.0.1:8000/api/v1
fp() { printf '%s' "$1" | shasum -a 256 | cut -c1-8; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/; }
show() { # label, full curl -i output
  echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'; echo "$2" | tail -1 | sed -E 's/("(accessToken|refreshToken)":")[^"]*/\1…[redacted]/g'; echo
}
logout() { # bearer, refresh-json-body
  if [ -n "$1" ]; then curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" -d "$2" $API/auth/logout/
  else curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "$2" $API/auth/logout/; fi
}
refresh() { curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "{\"refresh\":\"$1\"}" $API/auth/refresh/; }

L=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); A1=$(echo "$L" | json "['data']['accessToken']"); R1=$(echo "$L" | json "['data']['refreshToken']")
S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD); AS=$(echo "$S" | json "['data']['accessToken']"); RS=$(echo "$S" | json "['data']['refreshToken']")
B=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); AB=$(echo "$B" | json "['data']['accessToken']"); RB=$(echo "$B" | json "['data']['refreshToken']")
echo "admin#1 access fp=$(fp $A1) refresh fp=$(fp $R1) | sales refresh fp=$(fp $RS) | admin#2 refresh fp=$(fp $RB)"; echo

show "1 happy path: ADMIN bearer + ADMIN refresh R1" "$(logout $A1 "{\"refresh\":\"$R1\"}")"
show "2 refresh with the now-revoked R1 (must be 401)" "$(refresh $R1)"
echo "## 3 access token A1 after logout (documented: stays valid until it expires)"; curl -s -o /dev/null -w "HTTP %{http_code}\n" -H "Authorization: Bearer $A1" $API/auth/me/; echo
show "4 logout AGAIN with the already revoked R1" "$(logout $A1 "{\"refresh\":\"$R1\"}")"
show "5 missing field" "$(logout $AB '{}')"
show "6 blank refresh" "$(logout $AB '{"refresh":""}')"
show "7 garbage refresh (valid bearer)" "$(logout $AB '{"refresh":"not-a-token"}')"
show "8 access token sent as the refresh value" "$(logout $AB "{\"refresh\":\"$AB\"}")"
LONG=$(python3 -c "print('x'*2001)"); show "9 refresh longer than 2000 chars" "$(logout $AB "{\"refresh\":\"$LONG\"}")"
show "10 NO Authorization header, valid refresh RB" "$(logout '' "{\"refresh\":\"$RB\"}")"
show "11 garbage bearer, valid refresh RB" "$(logout 'not.a.token' "{\"refresh\":\"$RB\"}")"
show "12 someone else's refresh: ADMIN bearer + SALES refresh" "$(logout $AB "{\"refresh\":\"$RS\"}")"
show "13 ...was the SALES refresh left alone? refresh RS must still work" "$(refresh $RS)"
show "14 RB untouched by the failed attempts above? logout with RB now succeeds" "$(logout $AB "{\"refresh\":\"$RB\"}")"
