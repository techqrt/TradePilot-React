#!/bin/zsh
# Backend-only smoke test for POST /api/v1/auth/login/. Credentials come from env vars; tokens are redacted.
BASE=http://127.0.0.1:8000/api/v1/auth/login/
redact() { sed -E 's/("(accessToken|refreshToken)":")([^"]{8})[^"]*/\1\3…[redacted]/g'; }
call() {
  local label="$1" body="$2"
  local out; out=$(curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "$body" "$BASE")
  echo "## $label"
  echo "$out" | grep -i -E '^HTTP|^x-request-id|^retry-after' | tr -d '\r'
  echo "$out" | tail -1 | redact
  echo
}
call "1 happy path (ADMIN)" "{\"email\":\"$TP_ADMIN_EMAIL\",\"password\":\"$TP_ADMIN_PASSWORD\"}"
call "2 missing password" "{\"email\":\"$TP_ADMIN_EMAIL\"}"
call "3 malformed email + empty password" '{"email":"not-an-email","password":""}'
call "4 empty body" '{}'
call "5 wrong password (known email)" "{\"email\":\"$TP_ADMIN_EMAIL\",\"password\":\"definitely-wrong\"}"
call "6 unknown email" '{"email":"nobody-here@example.com","password":"definitely-wrong"}'
