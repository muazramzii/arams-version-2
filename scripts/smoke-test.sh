#!/usr/bin/env bash
# Checks a running stack from the outside. usage: scripts/smoke-test.sh [base-url]
B=${1:-http://localhost:8080}; fail=0
ok(){ if [ "$2" = "$3" ]; then echo "ok   $1 ($2)"; else echo "FAIL $1: got '$2' want '$3'"; fail=1; fi; }
code(){ curl -s -o /dev/null -w '%{http_code}' "$@"; }
ok "SPA served" "$(code $B/)" 200
ok "client route falls back to the SPA" "$(code $B/research/5)" 200
ok "missing asset is a real 404" "$(code $B/assets/nope.js)" 404
ok "API health" "$(code $B/up)" 200
ok "API refuses anonymous" "$(code $B/api/v1/auth/me)" 401
ok "CSP header present" "$(curl -sI $B/ | grep -ci '^content-security-policy')" 1
ok "PHP version hidden" "$(curl -sI $B/up | grep -ci '^x-powered-by')" 0
for u in lecturer tdpp admin; do
  T=$(curl -s -X POST $B/api/v1/auth/login -H 'Content-Type: application/json' -H 'Accept: application/json' -d "{\"email\":\"$u@uthm.edu.my\",\"password\":\"arams-local-dev-only\"}" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
  ok "$u can log in and load their profile" "$(code -H "Authorization: Bearer $T" -H 'Accept: application/json' $B/api/v1/auth/me)" 200
done
exit $fail
