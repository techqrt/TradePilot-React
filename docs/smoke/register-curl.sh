#!/bin/zsh
# Backend-only smoke test for POST /api/v1/auth/register/ (public, no Authorization header).
# BUDGET: the server allows 5 registrations an HOUR per address, and the UI tests and the owner's manual
# tests share that budget. This script sends exactly 3 registration requests:
#   1. a NEW email asking for role ADMIN      (CREATES one inactive user; only with ALLOW_CREATE=yes)
#   2. an EXISTING email (the leftover test user jordan.rivera@example.com): the doc says nothing changes
#   3. an invalid body (invalid email): certain to be rejected, so nothing can be created
# then proves, with sign-in attempts (not registrations), that neither account became usable.
# There is no delete endpoint: the user from step 1 stays in the database and must be removed by the owner.
API=http://127.0.0.1:8000/api/v1
URL=$API/auth/register/
STRONG='Tr4de-Pilot-Zq81!'
EXISTING=jordan.rivera@example.com
NEWMAIL="smoke-reg-$(date +%s)@example.com"
status_of() { echo "$1" | head -1 | tr -d '\r' | awk '{print $2}'; }
show() { echo "## $1"; echo "$2" | grep -i -E '^HTTP|^x-request-id|^retry-after' | tr -d '\r'; echo "$2" | tail -1; echo; }
reg() { curl -s -i --max-time 8 -X POST -H 'Content-Type: application/json' -d "$1" $URL; }
login_status() { curl -s -o /dev/null -w "%{http_code}" -X POST -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" $API/auth/login/; }

if [ "$ALLOW_CREATE" = "yes" ]; then
  one=$(reg "{\"email\":\"$NEWMAIL\",\"name\":\"Smoke Register\",\"password\":\"$STRONG\",\"role\":\"ADMIN\"}")
  show "1 NEW email $NEWMAIL asking for role ADMIN" "$one"
else
  echo "(ALLOW_CREATE is not 'yes': step 1 skipped)"; one=""
fi
sleep 2
two=$(reg "{\"email\":\"$EXISTING\",\"name\":\"Duplicate Attempt\",\"password\":\"$STRONG\",\"role\":\"SALES\"}")
show "2 EXISTING email $EXISTING (already registered)" "$two"
sleep 2
three=$(reg '{"email":"not-an-email","name":"","password":"1","role":"BOSS"}')
show "3 invalid body (cannot create anything)" "$three"

if [ -n "$one" ]; then
  echo "## 4 identical responses for a new and an already-registered email?"
  A=$(echo "$one" | tail -1); B=$(echo "$two" | tail -1)
  echo "   status codes: new=$(status_of "$one") existing=$(status_of "$two")"
  echo "   bodies byte-identical: $([ "$A" = "$B" ] && echo YES || echo NO)"; echo
  echo "## 5 can the NEW account (which asked for ADMIN) sign in?  (must be 401: inactive until an ADMIN activates it)"
  echo "   HTTP $(login_status $NEWMAIL "$STRONG")"
fi
echo "## 6 was the EXISTING account changed? (its password must NOT have become the one sent in step 2)"
echo "   login with the password sent in step 2: HTTP $(login_status $EXISTING "$STRONG")   (must be 401)"
echo "   login with the old weak password:       HTTP $(login_status $EXISTING 'jordan.rivera')   (must be 401, it was replaced earlier)"
[ -n "$one" ] && echo && echo "LEFT IN THE DATABASE for the owner to delete: $NEWMAIL (inactive)"
