#!/bin/zsh
# Backend-only smoke test for PUT /api/v1/auth/user/update_password/.
# WARNING: this really changes the password of TP_MANAGER_EMAIL, then changes it back.
# The temporary password is generated here, written to $TP_SCRATCH/manager-temp-password (mode 600)
# BEFORE the change, and only removed after the original password is verified to work again.
# Tokens and passwords are never printed; tokens appear as 8-hex SHA-256 fingerprints.
API=http://127.0.0.1:8000/api/v1
URL=$API/auth/user/update_password/
ORIG="$TP_MANAGER_PASSWORD"
sleep "${START_DELAY_S:-0}"  # let a previous 429 window pass
KEEP="${TP_SCRATCH:-/tmp}/manager-temp-password"
TEMP="$(python3 -c 'import secrets; print(secrets.token_urlsafe(18)+"!aZ9")')"
umask 077; printf '%s\n' "$TEMP" > "$KEEP"
fp() { printf '%s' "$1" | shasum -a 256 | cut -c1-8; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
status_of() { echo "$1" | head -1 | tr -d '\r' | awk '{print $2}'; }
body_of() { echo "$1" | tail -1 | sed -E 's/("(accessToken|refreshToken)":")[^"]*/\1…[redacted]/g'; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id|^retry-after' | tr -d '\r'; body_of "$2"; echo; }
login() { curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$TP_MANAGER_EMAIL\",\"password\":\"$1\"}" $API/auth/login/; }
refresh() { curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "{\"refresh\":\"$1\"}" $API/auth/refresh/; }
me() { curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $1" $API/auth/me/; }
# put <bearer> <json-body>. The endpoint allows about 5 authenticated calls a minute per user
# (400s count, unauthenticated 401s do not), so authenticated calls are paced 13 s apart.
# A 429 is retried once after Retry-After, and says so.
raw_put() {
  local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1")
  curl -s -i --max-time 8 -X PUT -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL
}
put() {
  [ -n "$1" ] && sleep 13
  local out; out=$(raw_put "$1" "$2")
  if [ "$(status_of "$out")" = "429" ]; then
    local wait; wait=$(echo "$out" | grep -i '^retry-after' | tr -d '\r' | awk '{print $2}'); echo "   (429 hit, waiting ${wait:-60}s then retrying once)" >&2
    sleep "${wait:-60}"; out=$(raw_put "$1" "$2")
  fi
  echo "$out"
}
payload() { python3 -c 'import json,sys; print(json.dumps({"current_password":sys.argv[1],"new_password":sys.argv[2]}))' "$1" "$2"; }

L1=$(login "$ORIG"); A1=$(echo "$L1" | tail -1 | json "['data']['accessToken']"); R1=$(echo "$L1" | tail -1 | json "['data']['refreshToken']")
L2=$(login "$ORIG"); A2=$(echo "$L2" | tail -1 | json "['data']['accessToken']"); R2=$(echo "$L2" | tail -1 | json "['data']['refreshToken']")
[ -z "$A1" ] && { echo "login failed, aborting before changing anything"; rm -f "$KEEP"; exit 1; }
echo "session#1 access=$(fp $A1) refresh=$(fp $R1) | session#2 (other device) access=$(fp $A2) refresh=$(fp $R2)"; echo

show "1 no token" "$(put '' "$(payload "$ORIG" 'Whatever-123-xyz')")"
show "2 empty body" "$(put $A1 '{}')"
show "4 only new_password" "$(put $A1 '{"new_password":"Whatever-123-xyz"}')"
show "6 WRONG current password (valid-looking new)" "$(put $A1 "$(payload 'definitely-wrong-current' 'Brand-New-Pw-7391!')")"
show "7 new == current" "$(put $A1 "$(payload "$ORIG" "$ORIG")")"
show "8 too short new" "$(put $A1 "$(payload "$ORIG" 'Ab1!')")"
show "9 common password" "$(put $A1 "$(payload "$ORIG" 'password123')")"
show "10 numeric only" "$(put $A1 "$(payload "$ORIG" '83927461509182')")"
show "11 similar to the email" "$(put $A1 "$(payload "$ORIG" 'manager@tradepilot.local')")"
LONG=$(python3 -c "print('Aa1!'*40)"); show "12 longer than 128 chars" "$(put $A1 "$(payload "$ORIG" "$LONG")")"

echo "=============== HAPPY PATH: ORIGINAL -> TEMP (password really changes now) ==============="
out=$(put $A1 "$(payload "$ORIG" "$TEMP")"); show "13 change password" "$out"
if [ "$(status_of "$out")" = "200" ]; then
  N=$(echo "$out" | tail -1); NA=$(echo "$N" | json "['data']['accessToken']"); NR=$(echo "$N" | json "['data']['refreshToken']")
  echo "   response pair: access=$(fp $NA) refresh=$(fp $NR) expiresIn=$(echo "$N" | json "['data']['expiresIn']") tokenType=$(echo "$N" | json "['data']['tokenType']")"
  echo "   new pair differs from this session's old pair: access $([ "$NA" != "$A1" ] && echo yes || echo NO), refresh $([ "$NR" != "$R1" ] && echo yes || echo NO)"; echo
  echo "## 14 what died / what lives"
  echo "   new access on /me:            HTTP $(me $NA)"
  echo "   old access A1 (this session): HTTP $(me $A1)"
  echo "   OTHER session access A2:      HTTP $(me $A2)"
  echo "   old refresh R1 (this session):HTTP $(status_of "$(refresh $R1)")"
  echo "   OTHER session refresh R2:     HTTP $(status_of "$(refresh $R2)")"
  echo "   login with the OLD password:  HTTP $(status_of "$(login "$ORIG")")"
  echo "   login with the NEW password:  HTTP $(status_of "$(login "$TEMP")")"
  r=$(refresh $NR); echo "   new refresh NR works:         HTTP $(status_of "$r")"
  if [ "$(status_of "$r")" = "200" ]; then NA=$(echo "$r" | tail -1 | json "['data']['accessToken']"); fi; echo

  echo "=============== RESTORE: TEMP -> ORIGINAL ==============="
  out=$(put $NA "$(payload "$TEMP" "$ORIG")"); show "15 change back" "$out"
  echo "   login with the ORIGINAL password again: HTTP $(status_of "$(login "$ORIG")")"
  if [ "$(status_of "$(login "$ORIG")")" = "200" ]; then rm -f "$KEEP"; echo "   RESTORED. Temporary password file removed."; LAST=$(echo "$out" | tail -1 | json "['data']['accessToken']")
  else echo "   !!! RESTORE FAILED. The MANAGER password is currently the one saved in $KEEP"; exit 2; fi
else
  echo "   password was NOT changed; nothing to restore"; rm -f "$KEEP"; LAST=$A1
fi

