#!/bin/zsh
# Backend-only smoke test for POST /api/v1/auth/refresh/. Credentials come from env vars.
# Tokens are never printed: only an 8-hex fingerprint (SHA-256 prefix) so rotation is visible.
API=http://127.0.0.1:8000/api/v1
fp() { printf '%s' "$1" | shasum -a 256 | cut -c1-8; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
post_refresh() { curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "$1" $API/auth/refresh/; }
show() {
  local label="$1" out="$2"
  echo "## $label"
  echo "$out" | grep -i -E '^HTTP|^x-request-id' | tr -d '\r'
  echo "$out" | tail -1 | sed -E 's/("(accessToken|refreshToken)":")[^"]*/\1…[redacted]/g'
  echo
}

LOGIN=$(curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$TP_ADMIN_EMAIL\",\"password\":\"$TP_ADMIN_PASSWORD\"}" $API/auth/login/)
A1=$(echo "$LOGIN" | json "['data']['accessToken']"); R1=$(echo "$LOGIN" | json "['data']['refreshToken']")
echo "login: access fp=$(fp $A1) refresh fp=$(fp $R1)"; echo

out=$(post_refresh "{\"refresh\":\"$R1\"}"); show "1 happy path: refresh R1" "$out"
body=$(echo "$out" | tail -1)
A2=$(echo "$body" | json "['data']['accessToken']"); R2=$(echo "$body" | json "['data']['refreshToken']")
echo "   new pair: access fp=$(fp $A2) refresh fp=$(fp $R2) expiresIn=$(echo "$body" | json "['data']['expiresIn']") tokenType=$(echo "$body" | json "['data']['tokenType']")"
echo "   rotated? access changed: $([ "$A1" != "$A2" ] && echo yes || echo NO)  refresh changed: $([ "$R1" != "$R2" ] && echo yes || echo NO)"; echo

echo "## 2 new access token works on auth/me/"
curl -s -o /dev/null -w "HTTP %{http_code}\n" -H "Authorization: Bearer $A2" $API/auth/me/; echo
echo "## 2b old access token A1 after refresh (informational: stays valid until it expires?)"
curl -s -o /dev/null -w "HTTP %{http_code}\n" -H "Authorization: Bearer $A1" $API/auth/me/; echo

out=$(post_refresh "{\"refresh\":\"$R1\"}"); show "3 REUSE of the old refresh token R1 (must die)" "$out"

out=$(post_refresh "{\"refresh\":\"$R2\"}"); show "4 is the NEW token R2 still good after R1 was reused? (token-family behaviour)" "$out"
body=$(echo "$out" | tail -1); R3=$(echo "$body" | json "['data']['refreshToken']")

out=$(post_refresh '{}'); show "5 missing field" "$out"
out=$(post_refresh '{"refresh":""}'); show "6 blank refresh" "$out"
out=$(post_refresh '{"refresh":"not-a-token"}'); show "7 garbage refresh" "$out"
out=$(post_refresh "{\"refresh\":\"$A1\"}"); show "8 ACCESS token sent as refresh" "$out"
LONG=$(python3 -c "print('x'*2001)"); out=$(post_refresh "{\"refresh\":\"$LONG\"}"); show "9 refresh longer than 2000 chars" "$out"
out=$(curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $A2" -d "{\"refresh\":\"${R3:-x}\"}" $API/auth/refresh/); show "10 valid refresh R3 while sending a (live) Authorization header too" "$out"
