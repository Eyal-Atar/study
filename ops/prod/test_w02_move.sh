#!/usr/bin/env bash
# Tests for ops/prod/w02-move.sh (the W02 move to the WhatsNext apps). Nothing here reaches the
# cloud: fly, gh, curl and open are stubs in a temporary directory at the front of PATH, which log
# their argv to calls.log and their stdin to stdin.<key>.log (key = the call's argv with every
# other character than a letter or digit turned into _; the two sides of a pipe run at the same
# time, so a line number would race). Every secret value in the stubs is fake and marked FAKE-..., so a leak is a grep.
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
key=$(printf '%s %s' "$tool" "$*" | tr -c 'A-Za-z0-9' '_')
# app = the value after -a or --app
app=""; prev=""
for a in "$@"; do
  if [ "$prev" = -a ] || [ "$prev" = --app ]; then app="$a"; fi
  prev="$a"
done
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
    # Per app; fly scale (below) writes started.<app> or stopped.<app>, so the change shows up
    # in the next status.
    if [ -f "$STUB_DIR/started.$app" ]; then
      printf '{"Name":"%s","Machines":[{"id":"m1","state":"started"}]}\n' "$app"
    elif [ -f "$STUB_DIR/stopped.$app" ] || { [ "$app" = studyflow-worker ] && [ "${STUB_WORKER_STARTED:-1}" = 0 ]; }; then
      printf '{"Name":"%s","Machines":[{"id":"m1","state":"stopped"}]}\n' "$app"
    elif [ "$app" = whatsnext-api ] && [ "${STUB_NEW_API_MACHINES:-1}" = 2 ]; then
      printf '{"Name":"%s","Machines":[{"id":"m1","state":"started"},{"id":"m2","state":"started"}]}\n' "$app"
    else
      printf '{"Name":"%s","Machines":[{"id":"m1","state":"started"}]}\n' "$app"
    fi ;;
  *" scale count worker=0 "*)
    [ "${STUB_SCALE_NOOP:-0}" = 1 ] || { rm -f "$STUB_DIR/started.$app"; touch "$STUB_DIR/stopped.$app"; } ;;
  *" scale count worker=1 "*)
    [ "${STUB_SCALE_UP_NOOP:-0}" = 1 ] || { rm -f "$STUB_DIR/stopped.$app"; touch "$STUB_DIR/started.$app"; } ;;
  *" tokens create "*)
    [ "${STUB_TOKEN_FAIL:-0}" = 1 ] && { echo "Error: unauthorized" >&2; exit 1; }
    [ "${STUB_TOKEN_EMPTY:-0}" = 1 ] && exit 0
    echo "FAKE-TOKEN" ;;
  *" secrets list "*)
    case "$app" in
      *-api) names="DATABASE_URL SUPABASE_URL SENTRY_DSN CORS_ORIGINS" ;;
      *) names="WORKER_DATABASE_URL SUPABASE_URL SUPABASE_SECRET_KEY ANTHROPIC_API_KEY VAPID_PRIVATE_KEY VAPID_PUBLIC_KEY VAPID_SUBJECT WORKER_HEARTBEAT_URL" ;;
    esac
    sep=""; printf '['
    for name in $names; do
      case "$app" in whatsnext-*) [ "$name" = "${STUB_SECRETS_DROP:-}" ] && continue ;; esac
      digest="d-$name"
      if [ "$app" = whatsnext-api ] && [ "$name" = CORS_ORIGINS ]; then digest="d-new"; fi
      printf '%s{"Name":"%s","Digest":"%s"}' "$sep" "$name" "$digest"; sep=","
    done
    echo ']' ;;
  *" secrets import "*)
    # Like a careless error message, this stub echoes what it got to stderr: the script must
    # not let that reach the screen.
    cat > "$STUB_DIR/stdin.$key.log"
    cat "$STUB_DIR/stdin.$key.log" >&2
    [ "${STUB_IMPORT_FAIL:-0}" = 1 ] && exit 1 ;;
esac
exit 0
EOF

cat > "$stubs/gh" <<'EOF'
#!/bin/bash
. "$(dirname "$0")/_log" gh "$@"
case " $* " in
  *" secret set "*) cat > "$STUB_DIR/stdin.$key.log" ;;
  *" variable set "*) [ "$3" = "${STUB_VAR_FAIL:-}" ] && exit 1 ;;
  *" run list "*" databaseId,status "*)
    [ "${STUB_RUN_LIST_FAIL:-0}" = 1 ] && exit 1
    printf '[{"databaseId":99,"status":"%s"},{"databaseId":98,"status":"completed"}]\n' "${STUB_RUN_STATUS:-completed}" ;;
  *" run list "*)
    [ "${STUB_RUN_LIST_FAIL:-0}" = 1 ] && exit 1
    # A new id on every call, so the script can tell its own run from the previous one.
    # (counts only the calls that ask for the newest id, not the status listing)
    id=$((100 + $(grep -c '^gh run list .* -q ' "$STUB_DIR/calls.log")))
    case " $* " in *" -q "*) echo "$id" ;; *) printf '[{"databaseId":%s}]\n' "$id" ;; esac ;;
  *" run watch "*) [ "${STUB_RUN_FAIL:-0}" = 1 ] && exit 1 ;;
esac
exit 0
EOF

cat > "$stubs/curl" <<'EOF'
#!/bin/bash
. "$(dirname "$0")/_log" curl "$@"
case " $* " in
  *" -X OPTIONS "*)
    printf 'HTTP/2 200\r\naccess-control-allow-origin: %s\r\nvary: Origin\r\n\r\n' "${STUB_ACAO:-https://whatsnext-x1.pages.dev}" ;;
  *"/health/ready "*)
    [ "${STUB_READY_FAIL:-0}" = 1 ] && exit 22
    echo '{"status":"ok"}' ;;
  *" -fsSI https://studyflow-app-3qx.pages.dev "*)
    [ "${STUB_OLD_SITE_FAIL:-0}" = 1 ] && exit 22
    printf 'HTTP/2 200\r\ncontent-type: text/html\r\n\r\n' ;;
  *" -fsSI "*)
    printf 'HTTP/2 200\r\ncontent-type: text/html\r\n'
    if [ "${STUB_CSP:-}" != none ]; then
      printf "Content-Security-Policy: default-src 'self'; connect-src 'self' https://ref.supabase.co %s; img-src 'self' data:\r\n" "${STUB_CSP_API:-https://whatsnext-api.fly.dev}"
    fi
    printf '\r\n' ;;
esac
exit 0
EOF

cat > "$stubs/open" <<'EOF'
#!/bin/bash
. "$(dirname "$0")/_log" open "$@"
exit 0
EOF
chmod +x "$stubs"/fly "$stubs"/gh "$stubs"/curl "$stubs"/open

# run <command> [VAR=value ...]: runs the script with the stubs; sets rc, out (stdout) and err.
# The script's stdin is the global input (for one run; reset after). Every run's calls are also
# appended to all.log, for the checks that span all the commands.
input=""
run() {
  local cmd="$1"; shift
  rm -f "$tmp"/calls.log "$tmp"/stdin.*.log "$tmp"/stopped.* "$tmp"/started.*
  : > "$log"
  printf '%s' "$input" > "$tmp/in"
  input=""
  rc=0
  env STUB_DIR="$tmp" W02_SLEEP=0 PATH="$stubs:$PATH" "$@" /bin/bash "$script" "$cmd" \
    > "$tmp/out" 2> "$tmp/err" < "$tmp/in" || rc=$?
  out="$(cat "$tmp/out")"
  err="$(cat "$tmp/err")"
  cat "$log" >> "$tmp/all.log"
}
# relevant_calls <regex>: the calls matching an extended regex, in order.
relevant_calls() { grep -E -- "$1" "$log" || true; }
# line_of <fixed string>: the line number of the first matching call (0 if none).
line_of() { local n; n="$(grep -n -F -- "$1" "$log" | head -n 1 | cut -d: -f1 || true)"; echo "${n:-0}"; }
has() { printf '%s\n' "$out$err" | grep -c -E -- "$1" || true; } # count of output lines matching
calls() { cat "$log"; }
called() { grep -c -- "$1" "$log" || true; } # count of calls matching a pattern
stdin_of() { # stdin of the call with exactly this argv ("tool args...")
  local key
  key="$(printf '%s' "$1" | tr -c 'A-Za-z0-9' '_')"
  if [ -f "$tmp/stdin.$key.log" ]; then cat "$tmp/stdin.$key.log"; fi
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
check "prepare creates whatsnext-api when missing, in the personal org" 1 "$(called '^fly apps create whatsnext-api --org personal$')"
check "prepare creates whatsnext-worker when missing, in the personal org" 1 "$(called '^fly apps create whatsnext-worker --org personal$')"
check "prepare shows the output of fly apps create" 2 "$(printf '%s\n' "$out" | grep -c '^created$' || true)"
api_in="$(stdin_of 'fly secrets import --stage -a whatsnext-api')"
worker_in="$(stdin_of 'fly secrets import --stage -a whatsnext-worker')"
calls_all="$(calls)"
out_all="$out$err"
run prepare NEW_SITE="$SITE" FLY_ORG=team-x
check "prepare passes FLY_ORG to fly apps create" 2 "$(called 'apps create .* --org team-x$')"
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

# ================= Task 2: sentry, cutover, verify, rollback =================
GH_WRITES='^gh (secret set|variable set|workflow run)|^fly scale|^fly tokens'
# For order checks: fly tokens create runs at the same time as gh secret set (one pipe), so its
# line may land on either side; it is checked on its own.
ORDERED='^gh (secret set|variable set|workflow run)|^fly scale'

# ---------- cutover refuses while a deploy run is live ----------
for st in in_progress queued; do
  input=yes
  run cutover NEW_SITE="$SITE" STUB_RUN_STATUS="$st"
  check "cutover with a $st deploy run exits 1" 1 "$rc"
  check "cutover with a $st deploy run changes nothing" "" "$(relevant_calls "$GH_WRITES")"
  check "cutover with a $st deploy run prints gh run cancel" 1 "$(has 'gh run cancel 99')"
  check "cutover with a $st deploy run does not cancel it itself" 0 "$(called '^gh run cancel')"
  check "cutover with a $st deploy run does not ask" 0 "$(has 'yes')"
done

# ---------- T2.1 cutover without "yes" does nothing ----------
input=no
run cutover NEW_SITE="$SITE"
check "cutover without yes exits non-zero" yes "$(nonzero "$rc")"
check "cutover without yes changes nothing" "" "$(relevant_calls "$GH_WRITES")"
run cutover NEW_SITE=https://evil.example.com
check "cutover with a bad NEW_SITE exits non-zero" yes "$(nonzero "$rc")"
check "cutover with a bad NEW_SITE calls nothing" "" "$(calls)"

# ---------- T2.2 a missing secret in a new app stops before the question ----------
input=yes
run cutover NEW_SITE="$SITE" STUB_SECRETS_DROP=ANTHROPIC_API_KEY
check "cutover with a missing worker secret exits non-zero" yes "$(nonzero "$rc")"
check "cutover with a missing worker secret names it" 1 "$(has 'ANTHROPIC_API_KEY')"
check "cutover with a missing worker secret changes nothing" "" "$(relevant_calls "$GH_WRITES")"
check "cutover with a missing worker secret does not ask" 0 "$(has 'yes')"
input=yes
run cutover NEW_SITE="$SITE" STUB_SECRETS_DROP=CORS_ORIGINS
check "cutover without CORS_ORIGINS in the new API exits non-zero" yes "$(nonzero "$rc")"
check "cutover without CORS_ORIGINS changes nothing" "" "$(relevant_calls "$GH_WRITES")"

# ---------- T2.3 cutover: GitHub first, then stop the old worker, only then deploy ----------
input=yes
run cutover NEW_SITE="$SITE"
check "cutover exits 0" 0 "$rc"
expected_cutover="$(printf '%s\n' \
  'gh secret set FLY_API_TOKEN_API' \
  'gh secret set FLY_API_TOKEN_WORKER' \
  'gh variable set FLY_APP_API -b whatsnext-api' \
  'gh variable set FLY_APP_WORKER -b whatsnext-worker' \
  'gh variable set CF_PAGES_PROJECT -b whatsnext' \
  'gh variable set VITE_API_URL -b https://whatsnext-api.fly.dev' \
  "gh variable set WEB_URL -b $SITE" \
  'fly scale count worker=0 --app studyflow-worker --yes' \
  'gh workflow run deploy.yml --ref main -f target=all')"
check "cutover calls, in order" "$expected_cutover" "$(relevant_calls "$ORDERED")"
check "cutover creates a deploy token for the new API" 1 "$(called '^fly tokens create deploy -a whatsnext-api -n github-actions-whatsnext-api -x 8760h$')"
check "cutover creates a deploy token for the new worker" 1 "$(called '^fly tokens create deploy -a whatsnext-worker -n github-actions-whatsnext-worker -x 8760h$')"
scale_line="$(line_of 'fly scale count worker=0 --app studyflow-worker --yes')"
stopped_line="$(grep -n "fly status -a studyflow-worker" "$log" | tail -n 1 | cut -d: -f1 || true)"
deploy_line="$(line_of 'gh workflow run deploy.yml')"
check "the old worker is stopped before the deploy" yes "$(if [ "$scale_line" -gt 0 ] && [ "$scale_line" -lt "$deploy_line" ]; then echo yes; else echo no; fi)"
check "the stop is confirmed by fly status before the deploy" yes "$(if [ "${stopped_line:-0}" -gt "$scale_line" ] && [ "$stopped_line" -lt "$deploy_line" ]; then echo yes; else echo no; fi)"
check "cutover watches its own new run" 1 "$(called '^gh run watch 102 --exit-status$')"
check "cutover touches no old app's secrets" 0 "$(called '^fly secrets .*studyflow-')"

# ---------- T2.4 tokens travel through the pipe only ----------
check "cutover: no fake value in argv" 0 "$(called FAKE-)"
check "cutover: no fake value printed" 0 "$(has FAKE-)"
check "FLY_API_TOKEN_API gets the token on stdin" FAKE-TOKEN "$(stdin_of 'gh secret set FLY_API_TOKEN_API')"
check "FLY_API_TOKEN_WORKER gets the token on stdin" FAKE-TOKEN "$(stdin_of 'gh secret set FLY_API_TOKEN_WORKER')"

# ---------- T2.5 the cutover time is printed ----------
check "cutover prints cutover-at in UTC ISO 8601" 1 "$(has '^cutover-at: [0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$')"

# The old worker does not stop: no deploy, no cutover-at.
input=yes
run cutover NEW_SITE="$SITE" STUB_SCALE_NOOP=1
check "cutover with a worker that does not stop exits non-zero" yes "$(nonzero "$rc")"
check "cutover with a worker that does not stop does not deploy" 0 "$(called '^gh workflow run')"
check "cutover with a worker that does not stop prints no cutover-at" 0 "$(has '^cutover-at:')"
# A failed deploy points to rollback.
input=yes
run cutover NEW_SITE="$SITE" STUB_RUN_FAIL=1
check "cutover with a failed deploy exits non-zero" yes "$(nonzero "$rc")"
check "cutover with a failed deploy points to rollback" 1 "$(has 'w02-move.sh rollback')"
check "cutover with a failed watch says to check the run first" 1 "$(has 'gh run view 102')"

# ---------- fix round: partial failures, empty tokens, the run list ----------
# A failed variable update stops before the worker is touched, and says what to do next.
input=yes
run cutover NEW_SITE="$SITE" STUB_VAR_FAIL=WEB_URL
check "cutover with a failed variable exits non-zero" yes "$(nonzero "$rc")"
check "cutover with a failed variable does not stop the old worker" 0 "$(called '^fly scale')"
check "cutover with a failed variable does not deploy" 0 "$(called '^gh workflow run')"
check "cutover with a failed variable says: cutover again or rollback" 1 "$(has 'w02-move.sh cutover.*w02-move.sh rollback')"
# A failed or empty fly tokens create never reaches gh secret set.
input=yes
run cutover NEW_SITE="$SITE" STUB_TOKEN_FAIL=1
check "cutover with a failed token exits non-zero" yes "$(nonzero "$rc")"
check "cutover with a failed token sets no GitHub secret" 0 "$(called '^gh secret set')"
check "cutover with a failed token says: cutover again or rollback" 1 "$(has 'w02-move.sh cutover.*w02-move.sh rollback')"
input=yes
run cutover NEW_SITE="$SITE" STUB_TOKEN_EMPTY=1
check "cutover with an empty token exits non-zero" yes "$(nonzero "$rc")"
check "cutover with an empty token sets no GitHub secret" 0 "$(called '^gh secret set')"
input=yes
run rollback STUB_TOKEN_EMPTY=1
check "rollback with an empty token sets no GitHub secret" 0 "$(called '^gh secret set')"
check "rollback with an empty token says: rollback again" 1 "$(has 'w02-move.sh rollback')"
# If the newest run cannot be read before the dispatch, stop before anything changes.
input=yes
run cutover NEW_SITE="$SITE" STUB_RUN_LIST_FAIL=1
check "cutover with a failing gh run list exits non-zero" yes "$(nonzero "$rc")"
check "cutover with a failing gh run list changes nothing" "" "$(relevant_calls "$GH_WRITES")"

# ---------- T2.6 sentry ----------
input='sntrys_FAKE-x'
run sentry NEW_SENTRY_ORG=whatsnext NEW_SENTRY_PROJECT_WEB=whatsnext-web
check "sentry exits 0" 0 "$rc"
check "sentry opens the token page of the new org" 1 "$(called '^open https://whatsnext.sentry.io/settings/auth-tokens/$')"
check "sentry sets SENTRY_AUTH_TOKEN from stdin only" sntrys_FAKE-x "$(stdin_of 'gh secret set SENTRY_AUTH_TOKEN')"
check "sentry sets SENTRY_ORG" 1 "$(called '^gh variable set SENTRY_ORG -b whatsnext$')"
check "sentry sets SENTRY_PROJECT_WEB" 1 "$(called '^gh variable set SENTRY_PROJECT_WEB -b whatsnext-web$')"
check "sentry: no token in argv" 0 "$(called FAKE-)"
check "sentry: no token printed" 0 "$(has FAKE-)"
input='not-a-token'
run sentry NEW_SENTRY_ORG=whatsnext NEW_SENTRY_PROJECT_WEB=whatsnext-web
check "sentry with a wrong token sets no secret" 0 "$(called '^gh secret set')"
check "sentry with a wrong token says it skipped" 1 "$(has 'sntrys_.*דילגתי')"
check "sentry with a wrong token still sets the variables" 2 "$(called '^gh variable set SENTRY_')"
input=''
run sentry NEW_SENTRY_ORG=whatsnext NEW_SENTRY_PROJECT_WEB=whatsnext-web
check "sentry with Enter sets no secret" 0 "$(called '^gh secret set')"
run sentry NEW_SENTRY_PROJECT_WEB=whatsnext-web
check "sentry without NEW_SENTRY_ORG exits 2" 2 "$rc"
check "sentry without NEW_SENTRY_ORG calls nothing" "" "$(calls)"
run sentry NEW_SENTRY_ORG=Whats.Next NEW_SENTRY_PROJECT_WEB=whatsnext-web
check "sentry with a bad org slug exits 2" 2 "$rc"
check "sentry with a bad org slug calls nothing" "" "$(calls)"

# ---------- T2.7 verify ----------
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0
check "verify on a healthy move exits 0" 0 "$rc"
check "verify prints no failed check" 0 "$(has '✗')"
check "verify prints at least seven passed checks" yes "$(if [ "$(has '✓')" -ge 7 ]; then echo yes; else echo no; fi)"
check "verify reports the digest comparison" yes "$(if [ "$(has 'זהה|שונה')" -ge 1 ]; then echo yes; else echo no; fi)"
check "verify changes nothing" "" "$(relevant_calls "$GH_WRITES")"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0 STUB_CSP_API=https://studyflow-api.fly.dev
check "verify with a CSP without the new API exits non-zero" yes "$(nonzero "$rc")"
check "verify marks the CSP check" 1 "$(has '✗.*CSP')"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0 STUB_CSP_API=https://whatsnext-api.fly.dev.evil.com
check "verify does not accept a longer host in the CSP" yes "$(nonzero "$rc")"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0 STUB_CSP=none
check "verify without a CSP header exits non-zero" yes "$(nonzero "$rc")"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0 STUB_ACAO=https://studyflow-app-3qx.pages.dev
check "verify with a wrong allow-origin exits non-zero" yes "$(nonzero "$rc")"
check "verify marks the CORS check" 1 "$(has '✗.*CORS')"
run verify NEW_SITE="$SITE"
check "verify with the old worker still running exits non-zero" yes "$(nonzero "$rc")"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0 STUB_NEW_API_MACHINES=2
check "verify with two API machines exits non-zero" yes "$(nonzero "$rc")"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0 STUB_READY_FAIL=1
check "verify with a failing /health/ready exits non-zero" yes "$(nonzero "$rc")"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0
check "verify asks the old site" 1 "$(called '^curl -fsSI https://studyflow-app-3qx.pages.dev$')"
run verify NEW_SITE="$SITE" STUB_WORKER_STARTED=0 STUB_OLD_SITE_FAIL=1
check "verify with the old site down exits non-zero" yes "$(nonzero "$rc")"
check "verify marks the old site check" 1 "$(has '✗.*studyflow-app-3qx.pages.dev')"
run verify
check "verify without NEW_SITE exits non-zero" yes "$(nonzero "$rc")"

# ---------- T2.8 rollback ----------
input=yes
run rollback
check "rollback exits 0" 0 "$rc"
expected_rollback="$(printf '%s\n' \
  'fly scale count worker=0 --app whatsnext-worker --yes' \
  'fly scale count worker=1 --app studyflow-worker --yes' \
  'gh secret set FLY_API_TOKEN_API' \
  'gh secret set FLY_API_TOKEN_WORKER' \
  'gh variable set FLY_APP_API -b studyflow-api' \
  'gh variable set FLY_APP_WORKER -b studyflow-worker' \
  'gh variable set CF_PAGES_PROJECT -b studyflow-app' \
  'gh variable set VITE_API_URL -b https://studyflow-api.fly.dev' \
  'gh variable set WEB_URL -b https://studyflow-app-3qx.pages.dev')"
check "rollback calls, in order" "$expected_rollback" "$(relevant_calls "$ORDERED")"
check "rollback creates a deploy token for the old API" 1 "$(called '^fly tokens create deploy -a studyflow-api -n github-actions-studyflow-api -x 8760h$')"
check "rollback creates a deploy token for the old worker" 1 "$(called '^fly tokens create deploy -a studyflow-worker -n github-actions-studyflow-worker -x 8760h$')"
check "rollback does not deploy" 0 "$(called '^gh workflow run')"
check "rollback: tokens on stdin only" 0 "$(called FAKE-)"
check "rollback: the API token goes through stdin" FAKE-TOKEN "$(stdin_of 'gh secret set FLY_API_TOKEN_API')"
input=no
run rollback
check "rollback without yes exits non-zero" yes "$(nonzero "$rc")"
check "rollback without yes changes nothing" "" "$(relevant_calls "$GH_WRITES")"
input=yes
run rollback STUB_SCALE_NOOP=1
check "rollback does not start the old worker while the new one runs" 0 "$(called 'worker=1')"

# A deploy run that is still going would create a new worker machine after the old one starts.
for st in in_progress queued; do
  input=yes
  run rollback STUB_RUN_STATUS="$st"
  check "rollback with a $st deploy run exits non-zero" yes "$(nonzero "$rc")"
  check "rollback with a $st deploy run changes nothing" "" "$(relevant_calls "$GH_WRITES")"
  check "rollback with a $st deploy run prints gh run cancel" 1 "$(has 'gh run cancel 99')"
  check "rollback with a $st deploy run does not cancel it itself" 0 "$(called '^gh run cancel')"
done
input=yes
run rollback STUB_RUN_LIST_FAIL=1
check "rollback with a failing gh run list exits non-zero" yes "$(nonzero "$rc")"
check "rollback with a failing gh run list changes nothing" "" "$(relevant_calls "$GH_WRITES")"
# The old worker is confirmed started; if it does not come up, stop with a clear message.
input=yes
run rollback STUB_WORKER_STARTED=0
check "rollback with a stopped old worker exits 0" 0 "$rc"
up_line="$(line_of 'fly scale count worker=1 --app studyflow-worker --yes')"
last_status="$(grep -n 'fly status -a studyflow-worker' "$log" | tail -n 1 | cut -d: -f1 || true)"
check "rollback checks fly status after starting the old worker" yes "$(if [ "${last_status:-0}" -gt "$up_line" ] && [ "$up_line" -gt 0 ]; then echo yes; else echo no; fi)"
input=yes
run rollback STUB_WORKER_STARTED=0 STUB_SCALE_UP_NOOP=1
check "rollback with an old worker that does not start exits non-zero" yes "$(nonzero "$rc")"
check "rollback with an old worker that does not start names it" yes "$(if [ "$(has 'studyflow-worker')" -ge 1 ]; then echo yes; else echo no; fi)"
check "rollback with an old worker that does not start leaves GitHub" 0 "$(called '^gh (secret|variable) set')"

# ---------- T2.9 nothing is ever destroyed or deleted ----------
check "no command destroys or deletes anything" 0 "$(grep -c 'destroy\|delete' "$tmp/all.log" || true)"

# ---------- usage ----------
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

# ---------- T3. prod-secrets.sh and heartbeats.sh read the names from GitHub ----------
for f in prod-secrets.sh heartbeats.sh; do
  if zsh -n "$here/$f" 2> "$tmp/syntax"; then check "zsh -n $f" "" ""; else check "zsh -n $f" "" "$(cat "$tmp/syntax")"; fi
  check "no old cloud name in $f" "" "$(grep -nE 'studyflow-api|studyflow-worker|studyflow-app-3qx|studyflow-gs' "$here/$f" || true)"
  check "$f does not cd to ~/studyflow" 0 "$(grep -c 'cd ~/studyflow' "$here/$f" || true)"
done
check "prod-secrets.sh reads FLY_APP_API, FLY_APP_WORKER, WEB_URL and SENTRY_ORG from GitHub" 4 "$(grep -cE 'gh variable get (FLY_APP_API|FLY_APP_WORKER|WEB_URL|SENTRY_ORG)\)' "$here/prod-secrets.sh" || true)"
check "heartbeats.sh reads FLY_APP_WORKER from GitHub" 1 "$(grep -c 'gh variable get FLY_APP_WORKER' "$here/heartbeats.sh" || true)"
check "heartbeats.sh uses the new Better Stack names" 2 "$(grep -cE "'whatsnext (worker|daily backup)" "$here/heartbeats.sh" || true)"
check "prod-secrets.sh warns about the studyflow_api password" 1 "$(grep -c 'כל אפליקציית API אחרת' "$here/prod-secrets.sh" || true)"

exit "$fail"
