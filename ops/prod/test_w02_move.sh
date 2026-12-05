#!/usr/bin/env bash
# Tests for ops/prod/w02-move.sh (the W02 move to the WhatsNext apps). Nothing here reaches the
# cloud: fly, gh, curl and open are stubs in a temporary directory at the front of PATH, which log
# their argv to calls.log and their stdin to stdin.<n>.log (n = the line of that call in
# calls.log). Every secret value in the stubs is fake and marked FAKE-..., so a leak is a grep.
# The script runs under /bin/bash (3.2 on macOS) on purpose, to keep it compatible.
# Usage: ops/prod/test_w02_move.sh
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/w02-move.sh"
fail=0
check() { # name, expected, actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1"; printf 'expected:\n%s\nactual:\n%s\n' "$2" "$3"; fail=1; fi
}

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
stubs="$tmp/bin"
mkdir -p "$stubs"
log="$tmp/calls.log"

# ---------- stubs ----------
# Shared logger: one argv line per call; stdin is saved only for the commands that read it.
cat > "$stubs/_log" <<'EOF'
# sourced by the stubs: $1 = tool name, rest = argv
tool="$1"; shift
printf '%s %s\n' "$tool" "$*" >> "$STUB_DIR/calls.log"
n=$(wc -l < "$STUB_DIR/calls.log" | tr -d ' ')
EOF

cat > "$stubs/fly" <<'EOF'
#!/bin/bash
. "$(dirname "$0")/_log" fly "$@"
args=" $* "
case "$args" in
  *" auth whoami "*) echo "someone@example.com" ;;
  *" apps list "*)
    if [ "${STUB_APPS_LIST_FAIL:-0}" = 1 ]; then echo "Error: not authenticated" >&2; exit 1; fi
    if [ "${STUB_APPS_EXIST:-0}" = 1 ]; then
      echo '[{"Name":"studyflow-api"},{"Name":"studyflow-worker"},{"Name":"whatsnext-api"},{"Name":"whatsnext-worker"}]'
    else
      echo '[{"Name":"studyflow-api"},{"Name":"studyflow-worker"}]'
    fi ;;
  *" apps create "*) [ "${STUB_CREATE_FAIL:-0}" = 1 ] && exit 1; echo "created" ;;
  *" ssh console "*" -a studyflow-api "*|*" ssh console -a studyflow-api "*)
    printf 'DATABASE_URL=postgresql://studyflow_api.ref:FAKE-DBPW@host:5432/postgres\r\n'
    if [ "${STUB_API_BADVAL:-0}" = 1 ]; then
      echo 'SUPABASE_URL=https://ref.supabase.co/FAKE-"quoted'
    else
      echo 'SUPABASE_URL=https://ref.supabase.co'
    fi
    echo 'SENTRY_DSN=https://FAKE-DSN@o1.ingest.de.sentry.io/2'
    echo 'SUPABASE_URL_X=FAKE-x'
    echo 'RATE_LIMIT_IP_PER_MINUTE=60'
    echo 'CORS_ORIGINS=["https://old.example"]'
    echo 'SENTRY_ENVIRONMENT=production'
    echo 'SENTRY_RELEASE=abc'
    echo 'CLIENT_IP_HEADER=Fly-Client-IP'
    echo 'FLY_ALLOC_ID=x'
    echo 'PATH=/usr/bin'
    echo 'HOME=/home/app' ;;
  *" ssh console "*" -a studyflow-worker "*|*" ssh console -a studyflow-worker "*)
    for line in \
      'WORKER_DATABASE_URL=postgresql://postgres.ref:FAKE-OWNERPW@host:5432/postgres' \
      'SUPABASE_URL=https://ref.supabase.co' \
      'SUPABASE_SECRET_KEY=FAKE-SBKEY' \
      'ANTHROPIC_API_KEY=FAKE-ANTKEY' \
      'VAPID_PRIVATE_KEY=FAKE-VPRIV' \
      'VAPID_PUBLIC_KEY=FAKE-VPUB' \
      'VAPID_SUBJECT=mailto:FAKE-someone@example.com' \
      'WORKER_HEARTBEAT_URL=https://uptime.betterstack.com/api/v1/heartbeat/FAKE-HB' \
      'AI_MODEL_ANALYSIS=claude-sonnet-5-5' \
      'FLY_REGION=lhr'; do
      [ "${line%%=*}" = "${STUB_WORKER_DROP:-}" ] && continue
      [ "${line%%=*}" = "${STUB_WORKER_EMPTY:-}" ] && line="${line%%=*}="
      if [ "${STUB_WORKER_BADVAL:-0}" = 1 ] && [ "${line%%=*}" = VAPID_SUBJECT ]; then
        line='VAPID_SUBJECT=mailto:FAKE-back\slash'
      fi
      printf '%s\n' "$line"
    done ;;
  *" status "*)
    [ "${STUB_STATUS_FAIL:-0}" = 1 ] && { echo "Error: unavailable" >&2; exit 1; }
    if [ "${STUB_WORKER_STARTED:-1}" = 1 ]; then
      echo '{"Name":"studyflow-worker","Machines":[{"id":"m1","state":"started"}]}'
    else
      echo '{"Name":"studyflow-worker","Machines":[{"id":"m1","state":"stopped"}]}'
    fi ;;
  *" secrets import "*)
    # Like a careless error message, this stub echoes what it got to stderr: the script must
    # not let that reach the screen.
    cat > "$STUB_DIR/stdin.$n.log"
    cat "$STUB_DIR/stdin.$n.log" >&2
    [ "${STUB_IMPORT_FAIL:-0}" = 1 ] && exit 1 ;;
esac
exit 0
EOF

cat > "$stubs/gh" <<'EOF'
#!/bin/bash
. "$(dirname "$0")/_log" gh "$@"
case " $* " in
  *" secret set "*) cat > "$STUB_DIR/stdin.$n.log" ;;
esac
exit 0
EOF

for t in curl open; do
  # shellcheck disable=SC2016 # the $ expressions belong to the stub, not to this shell
  printf '#!/bin/bash\n. "$(dirname "$0")/_log" %s "$@"\nexit 0\n' "$t" > "$stubs/$t"
done
chmod +x "$stubs"/fly "$stubs"/gh "$stubs"/curl "$stubs"/open

# run <command> [VAR=value ...]: runs the script with the stubs; sets rc, out (stdout) and err.
run() {
  local cmd="$1"; shift
  rm -f "$tmp"/calls.log "$tmp"/stdin.*.log
  : > "$log"
  rc=0
  env STUB_DIR="$tmp" W02_SLEEP=0 PATH="$stubs:$PATH" "$@" /bin/bash "$script" "$cmd" \
    > "$tmp/out" 2> "$tmp/err" < /dev/null || rc=$?
  out="$(cat "$tmp/out")"
  err="$(cat "$tmp/err")"
}
calls() { cat "$log"; }
called() { grep -c -- "$1" "$log" || true; } # count of calls matching a pattern
stdin_of() { # stdin of the first call matching the pattern (fixed string)
  local n
  n="$(grep -n -F -- "$1" "$log" | head -n 1 | cut -d: -f1)"
  if [ -n "$n" ] && [ -f "$tmp/stdin.$n.log" ]; then cat "$tmp/stdin.$n.log"; fi
}
nonzero() { if [ "$1" -ne 0 ]; then echo yes; else echo "no (rc=$1)"; fi; }

SITE=https://whatsnext-x1.pages.dev

# ---------- 1. syntax and shellcheck ----------
if /bin/bash -n "$script" 2> "$tmp/syntax"; then check "bash -n w02-move.sh" "" ""; else check "bash -n w02-move.sh" "" "$(cat "$tmp/syntax")"; fi
if command -v shellcheck > /dev/null; then
  check "shellcheck on both files" "" "$(shellcheck -s bash "$script" "$here/test_w02_move.sh" 2>&1 || true)"
else
  echo "skip shellcheck (not installed)"
fi

# ---------- 2. prepare without NEW_SITE ----------
run prepare
check "prepare without NEW_SITE exits non-zero" yes "$(nonzero "$rc")"
check "prepare without NEW_SITE calls no fly secrets" 0 "$(called 'fly secrets')"

# ---------- 3. NEW_SITE must be https://<name>.pages.dev ----------
for bad_site in https://evil.example.com http://whatsnext.pages.dev https://whatsnext.pages.dev/ "https://whatsnext.pages.dev.evil.com" "https://a.b.pages.dev"; do
  run prepare NEW_SITE="$bad_site"
  check "prepare refuses NEW_SITE=$bad_site" yes "$(nonzero "$rc")"
  check "prepare with NEW_SITE=$bad_site calls no fly secrets" 0 "$(called 'fly secrets')"
done

# ---------- 4. apps are created only when missing ----------
run prepare NEW_SITE="$SITE"
check "prepare (valid) exits 0" 0 "$rc"
check "prepare creates whatsnext-api when missing" 1 "$(called '^fly apps create whatsnext-api$')"
check "prepare creates whatsnext-worker when missing" 1 "$(called '^fly apps create whatsnext-worker$')"
api_in="$(stdin_of 'fly secrets import --stage -a whatsnext-api')"
worker_in="$(stdin_of 'fly secrets import --stage -a whatsnext-worker')"
calls_all="$(calls)"
out_all="$out$err"
run prepare NEW_SITE="$SITE" STUB_APPS_EXIST=1
check "prepare with existing apps exits 0" 0 "$rc"
check "prepare does not create existing apps" 0 "$(called 'apps create')"
run prepare NEW_SITE="$SITE" STUB_CREATE_FAIL=1
check "prepare stops when apps create fails" yes "$(nonzero "$rc")"
check "a failed apps create imports nothing" 0 "$(called 'secrets import')"
check "a failed apps create suggests NEW_API_APP=whatsnext-api-2" 1 "$(printf '%s\n' "$out$err" | grep -c 'NEW_API_APP=whatsnext-api-2' || true)"

# ---------- 5. API secrets: exactly the allowlist, plus the new CORS_ORIGINS ----------
expected_api="$(printf '%s\n' \
  'DATABASE_URL="postgresql://studyflow_api.ref:FAKE-DBPW@host:5432/postgres"' \
  'SUPABASE_URL="https://ref.supabase.co"' \
  'SENTRY_DSN="https://FAKE-DSN@o1.ingest.de.sentry.io/2"' \
  'RATE_LIMIT_IP_PER_MINUTE="60"' \
  "CORS_ORIGINS='[\"$SITE\"]'")"
check "API import stdin is exactly the allowlist and the new CORS" "$expected_api" "$api_in"
check "API import stdin has no carriage return" 0 "$(printf '%s' "$api_in" | tr -cd '\r' | wc -c | tr -d ' ')"
check "API import stdin has no excluded names" 0 "$(printf '%s\n' "$api_in" | grep -cE '^(SENTRY_ENVIRONMENT|SENTRY_RELEASE|CLIENT_IP_HEADER|FLY_[A-Z_]*|PATH|HOME)=' || true)"
check "API import stdin has no SUPABASE_URL_X (prefix of an allowed name)" 0 "$(printf '%s\n' "$api_in" | grep -c 'SUPABASE_URL_X' || true)"
check "API import stdin has no old CORS origin" 0 "$(printf '%s\n' "$api_in" | grep -c 'old.example' || true)"

# ---------- 6. worker secrets: the allowlist only ----------
expected_worker="$(printf '%s\n' \
  'WORKER_DATABASE_URL="postgresql://postgres.ref:FAKE-OWNERPW@host:5432/postgres"' \
  'SUPABASE_URL="https://ref.supabase.co"' \
  'SUPABASE_SECRET_KEY="FAKE-SBKEY"' \
  'ANTHROPIC_API_KEY="FAKE-ANTKEY"' \
  'VAPID_PRIVATE_KEY="FAKE-VPRIV"' \
  'VAPID_PUBLIC_KEY="FAKE-VPUB"' \
  'VAPID_SUBJECT="mailto:FAKE-someone@example.com"' \
  'WORKER_HEARTBEAT_URL="https://uptime.betterstack.com/api/v1/heartbeat/FAKE-HB"')"
check "worker import stdin is exactly the allowlist" "$expected_worker" "$worker_in"
check "worker import stdin has no AI_MODEL_ANALYSIS or FLY_REGION" 0 "$(printf '%s\n' "$worker_in" | grep -cE '^(AI_MODEL_ANALYSIS|FLY_REGION)=' || true)"

# ---------- 7. no fake value in argv, stdout or stderr ----------
check "no fake value in any argv" 0 "$(printf '%s\n' "$calls_all" | grep -c FAKE- || true)"
check "no fake value in stdout or stderr" 0 "$(printf '%s\n' "$out_all" | grep -c FAKE- || true)"
check "prepare prints the next step" 1 "$(printf '%s\n' "$out_all" | grep -c 'ops/prod/w02-move.sh cutover' || true)"
check "prepare summary names WORKER_HEARTBEAT_URL" 1 "$(printf '%s\n' "$out_all" | grep -c 'WORKER_HEARTBEAT_URL' || true)"

# ---------- 8. a missing required worker secret stops the worker import ----------
run prepare NEW_SITE="$SITE" STUB_WORKER_DROP=ANTHROPIC_API_KEY
check "missing ANTHROPIC_API_KEY exits non-zero" yes "$(nonzero "$rc")"
check "missing ANTHROPIC_API_KEY prints the name" 1 "$(printf '%s\n' "$out$err" | grep -c 'ANTHROPIC_API_KEY' || true)"
check "missing ANTHROPIC_API_KEY: no worker import" 0 "$(called 'secrets import --stage -a whatsnext-worker')"
check "missing ANTHROPIC_API_KEY: no fake value printed" 0 "$(printf '%s\n' "$out$err" | grep -c FAKE- || true)"

# ---------- 9. a value with a double quote or a backslash is refused ----------
run prepare NEW_SITE="$SITE" STUB_API_BADVAL=1
check "API value with a double quote exits non-zero" yes "$(nonzero "$rc")"
check "API value with a double quote: no API import" 0 "$(called 'secrets import --stage -a whatsnext-api')"
check "API value with a double quote prints the name" 1 "$(printf '%s\n' "$out$err" | grep -c 'SUPABASE_URL' || true)"
check "API value with a double quote: no fake value printed" 0 "$(printf '%s\n' "$out$err" | grep -c FAKE- || true)"
run prepare NEW_SITE="$SITE" STUB_WORKER_BADVAL=1
check "worker value with a backslash exits non-zero" yes "$(nonzero "$rc")"
check "worker value with a backslash: no worker import" 0 "$(called 'secrets import --stage -a whatsnext-worker')"
check "worker value with a backslash prints the name" 1 "$(printf '%s\n' "$out$err" | grep -c 'VAPID_SUBJECT' || true)"
check "worker value with a backslash: no fake value printed" 0 "$(printf '%s\n' "$out$err" | grep -c FAKE- || true)"

# ---------- 10. the old worker must be running ----------
run prepare NEW_SITE="$SITE" STUB_WORKER_STARTED=0
check "stopped old worker exits non-zero" yes "$(nonzero "$rc")"
check "stopped old worker: no ssh to the worker" 0 "$(called 'ssh console -a studyflow-worker')"
check "stopped old worker: no worker import" 0 "$(called 'secrets import --stage -a whatsnext-worker')"
check "stopped old worker: prints the scale command" 1 "$(printf '%s\n' "$out$err" | grep -c -F 'fly scale count worker=1 --app studyflow-worker' || true)"
check "stopped old worker: does not run fly scale" 0 "$(called '^fly scale')"

check "prepare: no fly secrets call goes to an old app" 0 "$(printf '%s\n' "$calls_all" | grep -cE '^fly secrets .*studyflow-' || true)"

# ---------- review fixes ----------
# A failed import stops, and what the tool printed on stderr does not reach the screen.
run prepare NEW_SITE="$SITE" STUB_IMPORT_FAIL=1
check "a failed secrets import exits non-zero" yes "$(nonzero "$rc")"
check "a failed secrets import prints no fake value" 0 "$(printf '%s\n' "$out$err" | grep -c FAKE- || true)"
# A failing fly status must not count as "the old worker is running" (fail closed).
run prepare NEW_SITE="$SITE" STUB_STATUS_FAIL=1
check "a failing fly status exits non-zero" yes "$(nonzero "$rc")"
check "a failing fly status: no ssh to the worker" 0 "$(called 'ssh console -a studyflow-worker')"
check "a failing fly status: no worker import" 0 "$(called 'secrets import --stage -a whatsnext-worker')"
# A failing fly apps list is not "the app is missing": stop, create nothing, no -2 advice.
run prepare NEW_SITE="$SITE" STUB_APPS_LIST_FAIL=1
check "a failing fly apps list exits non-zero" yes "$(nonzero "$rc")"
check "a failing fly apps list creates no app" 0 "$(called 'apps create')"
check "a failing fly apps list gives no -2 advice" 0 "$(printf '%s\n' "$out$err" | grep -c -- '-2' || true)"
check "a failing fly apps list imports nothing" 0 "$(called 'secrets import')"
# A required name with an empty value counts as missing.
run prepare NEW_SITE="$SITE" STUB_WORKER_EMPTY=VAPID_SUBJECT
check "an empty required value exits non-zero" yes "$(nonzero "$rc")"
check "an empty required value prints the name" 1 "$(printf '%s\n' "$out$err" | grep -c 'VAPID_SUBJECT' || true)"
check "an empty required value: no worker import" 0 "$(called 'secrets import --stage -a whatsnext-worker')"
# Tracing is switched off inside the script, so bash -x cannot print values.
rm -f "$tmp"/calls.log "$tmp"/stdin.*.log; : > "$log"
env STUB_DIR="$tmp" W02_SLEEP=0 PATH="$stubs:$PATH" NEW_SITE="$SITE" /bin/bash -x "$script" prepare \
  > "$tmp/out" 2> "$tmp/err" < /dev/null || true
check "bash -x prints no fake value" 0 "$(cat "$tmp/out" "$tmp/err" | grep -c FAKE- || true)"

# ---------- 11. prepare never touches GitHub or the old side ----------
check "prepare never sets a gh secret, gh variable, scales or deploys" 0 \
  "$(printf '%s\n' "$calls_all" | grep -cE '^gh (secret set|variable set|workflow run)|^fly scale' || true)"

# ---------- placeholders for Task 2, and usage ----------
for c in sentry cutover verify rollback; do
  run "$c" NEW_SITE="$SITE"
  check "$c is not implemented yet (exit 2)" 2 "$rc"
done
run ""
check "no command prints usage and exits 2" 2 "$rc"
check "usage lists the five commands" 5 "$(printf '%s\n' "$out$err" | grep -cE '^ +(prepare|sentry|cutover|verify|rollback)' || true)"
run bogus
check "an unknown command exits 2" 2 "$rc"

# ---------- 12. secret scan over ops/prod/*.sh (test files excluded) ----------
scan_secrets() {
  local f
  for f in "$here"/*.sh; do
    case "$(basename "$f")" in test_*) continue ;; esac
    grep -nHE 'sb_secret_[A-Za-z0-9]|sk-ant-[A-Za-z0-9]|sntrys_[A-Za-z0-9]|AGE-SECRET-KEY-|-----BEGIN|FlyV1 |fm2_|betterstack\.com/api/v1/heartbeat/[A-Za-z0-9]|postgres(ql)?://[^ ]*:[^$@<{ ]+@' "$f" || true
  done
}
check "no secret pattern in ops/prod/*.sh" "" "$(scan_secrets)"

exit "$fail"
