#!/bin/zsh
# Backend-only smoke test for POST /api/v1/auth/user/create/.
# SAFE MODE (default): every request is built so that NO user can be created, even if a server rule
# were missing: each case carries a deliberately INVALID field (role BOSS, or an invalid
# password/email/name), and the only otherwise-valid body reuses an email that already exists.
# KNOWN TRADE-OFF: field errors from the serializer (role, email, name, lengths) short-circuit the
# view-level password rules, so a role guard HIDES the password-strength messages. Those messages
# (too short / too common / entirely numeric / too similar to the Email) were observed in an
# unguarded run and are recorded in docs/binding-log.md; they cannot be re-tested here without
# risking a real user.
# LESSON: an earlier version paired a valid name and role with a password it ASSUMED the server would
# reject ('jordan.rivera' for 'jordan.rivera@example.com'); the server accepted it and created user #4.
# Never rely on an assumption about what the server will reject.
# CREATE MODE (ALLOW_CREATE=yes): ALSO creates ONE real user with a timestamped throwaway email
# and prints it, so it can be cleaned up. There is no delete endpoint; the owner must remove it.
# Tokens and passwords are never printed; tokens appear as 8-hex SHA-256 fingerprints.
API=http://127.0.0.1:8000/api/v1
URL=$API/auth/user/create/
fp() { printf '%s' "$1" | shasum -a 256 | cut -c1-8; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(d$1)" 2>/dev/null; }
status_of() { echo "$1" | head -1 | tr -d '\r' | awk '{print $2}'; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id|^retry-after' | tr -d '\r'; echo "$2" | tail -1 | sed -E 's/("(accessToken|refreshToken)":")[^"]*/\1…[redacted]/g'; echo; }
login() { curl -s -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/ | json "['data']['accessToken']"; }
post() { # bearer, json
  local -a hdr; [ -n "$1" ] && hdr=(-H "Authorization: Bearer $1")
  sleep 2; curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' "${hdr[@]}" -d "$2" $URL
}
body() { python3 -c 'import json,sys; print(json.dumps(dict(zip(["email","name","password","role"],sys.argv[1:])) if False else {k:v for k,v in (("email",sys.argv[1]),("name",sys.argv[2]),("password",sys.argv[3]),("role",sys.argv[4])) if v != "__omit__"}))' "$@"; }
STRONG='Tr4de-Pilot-Zq81!'   # passes the password rules; used only where creation cannot happen
EXISTING=manager@tradepilot.local
FRESH="smoke-nobody-$(date +%s)@example.com"   # never created in safe mode (always paired with an invalid field)

A=$(login $TP_ADMIN_EMAIL $TP_ADMIN_PASSWORD); M=$(login $TP_MANAGER_EMAIL $TP_MANAGER_PASSWORD); S=$(login $TP_SALES_EMAIL $TP_SALES_PASSWORD)
echo "admin access=$(fp $A) manager access=$(fp $M) sales access=$(fp $S)"; echo

show "1 no token" "$(post '' "$(body $FRESH 'Smoke Nobody' 1 SALES)")"
show "2 SALES token (invalid password on purpose: nothing can be created)" "$(post $S "$(body $FRESH 'Smoke Nobody' 1 SALES)")"
show "3 MANAGER token (same)" "$(post $M "$(body $FRESH 'Smoke Nobody' 1 SALES)")"
show "4 garbage bearer" "$(post 'not.a.token' "$(body $FRESH 'Smoke Nobody' 1 SALES)")"
show "5 ADMIN: empty body" "$(post $A '{}')"
show "6 ADMIN: email only" "$(post $A "{\"email\":\"$FRESH\"}")"
show "7 ADMIN: invalid email" "$(post $A "$(body 'not-an-email' 'Smoke Nobody' 1 SALES)")"
show "8 ADMIN: blank name" "$(post $A "$(body $FRESH '' 1 SALES)")"
LONGNAME=$(python3 -c "print('N'*256)"); show "9 ADMIN: name of 256 chars" "$(post $A "$(body $FRESH "$LONGNAME" 1 SALES)")"
show "10 ADMIN: role BOSS (invalid password too)" "$(post $A "$(body $FRESH 'Smoke Nobody' 1 BOSS)")"
show "11 ADMIN: role lowercase 'admin' (invalid password too)" "$(post $A "$(body $FRESH 'Smoke Nobody' 1 admin)")"
show "12 ADMIN: password too short (+ role BOSS guard)" "$(post $A "$(body $FRESH 'Smoke Nobody' 'Ab1!' BOSS)")"
show "13 ADMIN: password too common (+ role BOSS guard)" "$(post $A "$(body $FRESH 'Smoke Nobody' 'password123' BOSS)")"
show "14 ADMIN: password all digits (+ role BOSS guard)" "$(post $A "$(body $FRESH 'Smoke Nobody' '83927461509182' BOSS)")"
show "15 ADMIN: password identical to the email (+ role BOSS guard; password rules are skipped, see header)" "$(post $A "$(body $FRESH 'Smoke Nobody' "$FRESH" BOSS)")"
show "16 ADMIN: password longer than 128 (+ role BOSS guard)" "$(post $A "$(body $FRESH 'Smoke Nobody' "$(python3 -c "print('Aa1!'*40)")" BOSS)")"
show "17 ADMIN: DUPLICATE email (existing MANAGER), otherwise valid" "$(post $A "$(body $EXISTING 'Duplicate Attempt' "$STRONG" SALES)")"

if [ "$ALLOW_CREATE" = "yes" ]; then
  NEWMAIL="smoke-$(date +%s)@example.com"
  echo "=============== CREATE MODE: creating ONE user: $NEWMAIL (role default) ==============="
  out=$(post $A "$(body $NEWMAIL 'Smoke Test User' "$STRONG" __omit__)"); show "18 happy path, role omitted (default?)" "$out"
  if [ "$(status_of "$out")" = "201" ] || [ "$(status_of "$out")" = "200" ]; then
    echo "   CREATED: $NEWMAIL  (password is the STRONG constant in this script)"; echo
    echo "## 19 can the new user sign in right away?"
    curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$NEWMAIL\",\"password\":\"$STRONG\"}" $API/auth/login/ | grep -i -E '^HTTP' | tr -d '\r'; echo
    show "20 create the SAME email again" "$(post $A "$(body $NEWMAIL 'Smoke Test User' "$STRONG" SALES)")"
  fi
else
  echo "(safe mode: no user was created. Set ALLOW_CREATE=yes to run the creating cases.)"
fi
