#!/bin/zsh
# Backend-only smoke test for GET /api/v1/auth/me/. Credentials come from env vars; tokens are never printed.
LOGIN=http://127.0.0.1:8000/api/v1/auth/login/
ME=http://127.0.0.1:8000/api/v1/auth/me/
token_of() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $LOGIN | python3 -c 'import sys,json; d=json.load(sys.stdin)["data"]; print(d["accessToken"], d["refreshToken"])'; }
call() {
  local label="$1"; shift
  local out; out=$(curl -s -i --max-time 8 "$@")
  echo "## $label"
  echo "$out" | grep -i -E '^HTTP|^x-request-id|^www-authenticate' | tr -d '\r'
  echo "$out" | tail -1
  echo
}
read ADMIN_ACCESS ADMIN_REFRESH <<< "$(token_of $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD)"
read SALES_ACCESS SALES_REFRESH <<< "$(token_of $TP_SALES_EMAIL $TP_SALES_PASSWORD)"
call "1 happy path ADMIN" $ME -H "Authorization: Bearer $ADMIN_ACCESS"
call "2 happy path SALES (role differs)" $ME -H "Authorization: Bearer $SALES_ACCESS"
call "3 values=email,role (optional param)" "$ME?values=email,role" -H "Authorization: Bearer $ADMIN_ACCESS"
call "4 values=nonsense (unknown field name)" "$ME?values=nonsense" -H "Authorization: Bearer $ADMIN_ACCESS"
call "5 no token" $ME
call "6 garbage token" $ME -H "Authorization: Bearer not.a.token"
call "7 wrong scheme (Token xxx)" $ME -H "Authorization: Token $ADMIN_ACCESS"
call "8 refresh token used as bearer" $ME -H "Authorization: Bearer $ADMIN_REFRESH"
