#!/usr/bin/env bash
# WARNING: runs only in Eyal's own terminal, on his Mac. Never run it from an agent session: it
# moves production secrets between Fly apps and changes production settings, and an agent never
# handles a secret or changes the cloud.
#
# What it is: the W02 move of production to the apps named WhatsNext
# (docs/plans/2026-12-05-w02-cloud-rename.md). Fly app names and Cloudflare Pages project names
# are also their addresses and cannot be renamed, so new apps are built next to the old ones, on
# the same Supabase. The secrets are copied from the running old machines (`fly ssh console -C
# printenv`), filtered to an exact allowlist of names, and piped straight into `fly secrets import
# --stage` of the new apps. No value reaches the screen, a file or a command line; only names are
# printed. The database password of studyflow_api is NOT changed (that would cut off the old API,
# which people use), so the database part of prod-secrets.sh must never be used here.
#
# Commands, in this order:
#   prepare   build the new side (create the apps, copy the secrets); the old side is untouched
#   sentry    point GitHub at the renamed Sentry organization (after the rename in Sentry)
#   cutover   switch GitHub to the new side, stop the old worker, then deploy
#   verify    check the new side
#   rollback  go back to the old side if something failed
# Deleting the old apps is a manual last step, days later.
#
# Environment:
#   NEW_SITE           required for prepare, cutover and verify: the actual address of the new
#                      Pages project, https://<name>.pages.dev
#   NEW_API_APP        default whatsnext-api (if the name is taken: whatsnext-api-2)
#   NEW_WORKER_APP     default whatsnext-worker (if the name is taken: whatsnext-worker-2)
#   NEW_PAGES_PROJECT  default whatsnext
#   FLY_ORG            default personal: the Fly organization the new apps are created in
#   NEW_SENTRY_ORG, NEW_SENTRY_PROJECT_WEB
#                      required for sentry: the new slugs (whatsnext, whatsnext-web)
# The same NEW_* values go to every command of one move.
#
# Usage: NEW_SITE=https://whatsnext.pages.dev ops/prod/w02-move.sh prepare
#
# Written for /bin/bash 3.2 (macOS) so shellcheck can check it.
set -euo pipefail
# Tracing is forbidden here: under bash -x every command line, including the ones that hold the
# fetched secret lines, would be printed. So it is switched off even if the caller asked for it.
set +x
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

# Identifiers of the old deployment (not secrets).
OLD_API_APP=studyflow-api
OLD_WORKER_APP=studyflow-worker
OLD_SITE=https://studyflow-app-3qx.pages.dev
OLD_PAGES_PROJECT=studyflow-app

NEW_SITE="${NEW_SITE:-}"
NEW_API_APP="${NEW_API_APP:-whatsnext-api}"
NEW_WORKER_APP="${NEW_WORKER_APP:-whatsnext-worker}"
NEW_PAGES_PROJECT="${NEW_PAGES_PROJECT:-whatsnext}"
FLY_ORG="${FLY_ORG:-personal}"
SLEEP="${W02_SLEEP:-5}"

# The secrets that are copied: exactly these names (space separated, bash 3.2 has no maps).
API_KEYS="DATABASE_URL SUPABASE_URL SENTRY_DSN RATE_LIMIT_IP_PER_MINUTE RATE_LIMIT_USER_PER_MINUTE RATE_LIMIT_USER_WRITES_PER_MINUTE"
API_REQUIRED="DATABASE_URL SUPABASE_URL"
WORKER_KEYS="WORKER_DATABASE_URL SUPABASE_URL SUPABASE_SECRET_KEY ANTHROPIC_API_KEY VAPID_PRIVATE_KEY VAPID_PUBLIC_KEY VAPID_SUBJECT WORKER_HEARTBEAT_URL WORKER_HEARTBEAT_SECONDS AI_MONTHLY_ALERT_USD AI_PARALLEL_ANALYSES SENTRY_DSN"
WORKER_REQUIRED="WORKER_DATABASE_URL SUPABASE_URL SUPABASE_SECRET_KEY ANTHROPIC_API_KEY VAPID_PRIVATE_KEY VAPID_PUBLIC_KEY VAPID_SUBJECT"

ok()   { printf '\033[32m✓\033[0m %s\n' "$1"; }
bad()  { printf '\033[31m✗\033[0m %s\n' "$1" >&2; }
step() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }
die()  { bad "$1"; exit 1; }

usage() {
  cat <<'EOF'
שימוש: NEW_SITE=https://<name>.pages.dev ops/prod/w02-move.sh <פקודה>
הפקודות, לפי הסדר:
  prepare   בונה את הצד החדש (אפליקציות וסודות) בלי לגעת בישן
  sentry    מעדכן את GitHub אחרי שינוי השם ב-Sentry
  cutover   מעביר את GitHub לצד החדש, עוצר את ה-worker הישן ומפעיל פריסה
  verify    בודק את הצד החדש
  rollback  מחזיר לצד הישן אם משהו נכשל
EOF
}

require_site() {
  [ -n "$NEW_SITE" ] || die "חסר NEW_SITE (הכתובת בפועל של פרויקט ה-Pages החדש, https://<name>.pages.dev)"
  [[ "$NEW_SITE" =~ ^https://[a-z0-9-]+\.pages\.dev$ ]] \
    || die "NEW_SITE לא בתבנית https://<name>.pages.dev (בלי / בסוף): $NEW_SITE"
}

# in_app_list <apps-json> <name>: prints yes or no. Fails (non-zero) if the JSON cannot be read,
# so that "could not ask" is never taken for "the app does not exist".
in_app_list() {
  printf '%s' "$1" | python3 -c '
import json, sys
name = sys.argv[1]
apps = json.load(sys.stdin) or []
print("yes" if any((a.get("Name") or a.get("name")) == name for a in apps) else "no")' "$2"
}

# started_count <app>: how many machines of the app are in state "started". Fails (non-zero) if
# fly or the JSON fails; callers must stop then, never treat it as a number.
started_count() {
  local json
  json="$(fly status -a "$1" --json)" || return 1
  printf '%s' "$json" | python3 -c '
import json, sys
d = json.load(sys.stdin) or {}
ms = d.get("Machines") or d.get("machines") or []
print(sum(1 for m in ms if (m.get("state") or m.get("State")) == "started"))'
}

# started_or_die <app>: started_count, or stop the script with a clear message.
started_or_die() {
  local n
  n="$(started_count "$1")" || die "לא הצלחתי לבדוק את המכונות של $1 (fly status)"
  [[ "$n" =~ ^[0-9]+$ ]] || die "תשובה לא צפויה מ-fly status על $1"
  printf '%s' "$n"
}

# fetch_env <old-app> <keys> <required>: puts the NAME=VALUE lines of the allowed keys from the
# running machine's environment into the global FETCHED (never printed; callers unset it right
# after use). Checks only names: a missing required name, or a value with " or \ (it could not
# travel inside NAME="VALUE"), stops the script and prints the name alone.
fetch_env() {
  local app="$1" keys="$2" required="$3" pattern name names missing="" badvals=""
  pattern="^($(printf '%s' "$keys" | tr ' ' '|'))="
  FETCHED="$(fly ssh console -a "$app" -q -C printenv | tr -d '\r' | { grep -E "$pattern" || true; })" \
    || die "לא הצלחתי לקרוא את הסביבה של $app (fly ssh console)"
  # Only names with a non-empty value count as present: NAME= is missing.
  names=" $(printf '%s\n' "$FETCHED" | { grep -E '^[A-Z_]+=.' || true; } | cut -d= -f1 | tr '\n' ' ') "
  for name in $required; do
    case "$names" in *" $name "*) ;; *) missing="$missing $name" ;; esac
  done
  badvals="$(printf '%s\n' "$FETCHED" | grep -E '^[A-Z_]+=.*["\\]' | cut -d= -f1 | tr '\n' ' ' || true)"
  if [ -n "$missing" ] || [ -n "$badvals" ]; then
    unset FETCHED
    [ -z "$missing" ] || bad "חסרים ב-$app שמות חובה:$missing"
    [ -z "$badvals" ] || bad "ב-$app יש ערך עם \" או \\ ואי אפשר להעביר אותו כמו שהוא: $badvals"
    exit 1
  fi
}

# to_import: NAME=VALUE lines on stdin -> NAME="VALUE" lines, the format of `fly secrets import`.
to_import() { sed 's/^\([A-Z_]*\)=\(.*\)$/\1="\2"/'; }

# stage <new-app> <lines>: pipes the lines into the app's staged secrets. Only the exit code of
# fly is kept: its stdout and stderr are dropped, since an error message could quote a value.
stage() {
  printf '%s\n' "$2" | fly secrets import --stage -a "$1" > /dev/null 2>&1 \
    || die "שמירת הסודות ב-$1 נכשלה (הפלט של fly מוסתר כי הוא עלול להכיל ערכים; לבדוק עם fly secrets list -a $1)"
  ok "הסודות נשמרו ב-$1 (stage, ייכנסו בפריסה הבאה)"
}

names_of() { printf '%s\n' "$1" | cut -d= -f1 | tr '\n' ' '; }

cmd_prepare() {
  local lines api_names worker_names app var apps_json found n
  require_site
  fly auth whoami > /dev/null 2>&1 || die "fly לא מחובר: להריץ fly auth login"
  gh auth status > /dev/null 2>&1 || die "gh לא מחובר: להריץ gh auth login"

  step "1. האפליקציות החדשות ב-Fly"
  apps_json="$(fly apps list --json)" || die "לא הצלחתי לקרוא את רשימת האפליקציות (fly apps list). לבדוק חיבור ו-fly auth whoami"
  for app in "$NEW_API_APP" "$NEW_WORKER_APP"; do
    found="$(in_app_list "$apps_json" "$app")" || die "לא הצלחתי לקרוא את רשימת האפליקציות של fly"
    if [ "$found" = yes ]; then
      ok "$app כבר קיימת"
    # The output is shown (no secret in it): with no --org fly would ask, and a hidden question
    # looks like a hang.
    elif fly apps create "$app" --org "$FLY_ORG"; then
      ok "$app נוצרה"
    else
      if [ "$app" = "$NEW_API_APP" ]; then var=NEW_API_APP; else var=NEW_WORKER_APP; fi
      die "יצירת $app נכשלה (אולי השם תפוס). להריץ שוב עם $var=$app-2"
    fi
  done

  step "2. הסודות של ה-API ($OLD_API_APP ← $NEW_API_APP)"
  fetch_env "$OLD_API_APP" "$API_KEYS" "$API_REQUIRED"
  lines="$(printf '%s\n' "$FETCHED" | to_import)
CORS_ORIGINS='[\"$NEW_SITE\"]'"
  unset FETCHED
  api_names="$(names_of "$lines")"
  stage "$NEW_API_APP" "$lines"
  unset lines

  step "3. הסודות של ה-worker ($OLD_WORKER_APP ← $NEW_WORKER_APP)"
  n="$(started_or_die "$OLD_WORKER_APP")" || exit 1
  if [ "$n" -lt 1 ]; then
    bad "ל-$OLD_WORKER_APP אין מכונה שרצה, ולכן אין ממנה סודות להעתיק."
    printf 'להפעיל אותה ולהריץ שוב:\n  fly scale count worker=1 --app %s\n' "$OLD_WORKER_APP" >&2
    exit 1
  fi
  fetch_env "$OLD_WORKER_APP" "$WORKER_KEYS" "$WORKER_REQUIRED"
  lines="$(printf '%s\n' "$FETCHED" | to_import)"
  unset FETCHED
  worker_names="$(names_of "$lines")"
  stage "$NEW_WORKER_APP" "$lines"
  unset lines

  step "סיכום"
  echo "שמות הסודות שהועתקו (בלי ערכים):"
  echo "  $NEW_API_APP: $api_names"
  echo "  $NEW_WORKER_APP: $worker_names"
  echo
  ok "הצד החדש מוכן. השלב הבא: ops/prod/w02-move.sh cutover"
}

require_auth() {
  fly auth whoami > /dev/null 2>&1 || die "fly לא מחובר: להריץ fly auth login"
  gh auth status > /dev/null 2>&1 || die "gh לא מחובר: להריץ gh auth login"
}

# confirm: true only if the answer on stdin is exactly yes.
confirm() {
  local answer=""
  printf 'להמשיך? להקליד yes: '
  read -r answer || true
  [ "$answer" = yes ]
}

# secrets_json <app>: `fly secrets list --json` of the app (names and digests, never values).
secrets_json() { fly secrets list -a "$1" --json; }

# secret_names <json>: the names, space separated.
secret_names() {
  printf '%s' "$1" | python3 -c '
import json, sys
print(" ".join((s.get("Name") or s.get("name") or "") for s in (json.load(sys.stdin) or [])))'
}

# secret_digests <json>: one "NAME DIGEST" line per secret.
secret_digests() {
  printf '%s' "$1" | python3 -c '
import json, sys
for s in json.load(sys.stdin) or []:
    print(s.get("Name") or s.get("name") or "", s.get("Digest") or s.get("digest") or "-")'
}

# require_names <app> <names>: stops (before anything changes) if one of the names is not a
# secret of the app.
require_names() {
  local json have name missing=""
  json="$(secrets_json "$1")" || die "לא הצלחתי לקרוא את רשימת הסודות של $1 (fly secrets list)"
  have=" $(secret_names "$json") " || die "לא הצלחתי לקרוא את רשימת הסודות של $1"
  for name in $2; do
    case "$have" in *" $name "*) ;; *) missing="$missing $name" ;; esac
  done
  [ -z "$missing" ] || die "חסרים ב-$1:$missing. להריץ קודם את prepare"
  ok "כל סודות החובה קיימים ב-$1"
}

# What to do after a failure in the middle of a command that changes GitHub; set by the command.
RETRY_HINT=""

# set_token <app> <github-secret>: a new deploy token of the app, into GitHub. The token is held
# in a shell variable (never argv, a file or the screen), so a failed or empty fly tokens create
# never overwrites the GitHub secret with nothing.
set_token() {
  local tok
  tok="$(fly tokens create deploy -a "$1" -n "github-actions-$1" -x 8760h)" || tok=""
  if [ -z "$tok" ]; then
    unset tok
    die "יצירת token ל-$1 נכשלה, ו-$2 לא שונה. $RETRY_HINT"
  fi
  printf '%s' "$tok" | gh secret set "$2" > /dev/null || { unset tok; die "שמירת $2 נכשלה. $RETRY_HINT"; }
  unset tok
  ok "$2 עודכן (token של $1)"
}

# set_vars <api-app> <worker-app> <pages-project> <api-url> <site>: the five deploy variables.
set_vars() {
  gh variable set FLY_APP_API -b "$1" > /dev/null || die "עדכון FLY_APP_API נכשל. $RETRY_HINT"
  gh variable set FLY_APP_WORKER -b "$2" > /dev/null || die "עדכון FLY_APP_WORKER נכשל. $RETRY_HINT"
  gh variable set CF_PAGES_PROJECT -b "$3" > /dev/null || die "עדכון CF_PAGES_PROJECT נכשל. $RETRY_HINT"
  gh variable set VITE_API_URL -b "$4" > /dev/null || die "עדכון VITE_API_URL נכשל. $RETRY_HINT"
  gh variable set WEB_URL -b "$5" > /dev/null || die "עדכון WEB_URL נכשל. $RETRY_HINT"
  ok "משתני הפריסה ב-GitHub מצביעים על $1, $2, $3"
}

# stop_worker <app>: scales the worker group to 0 and waits (up to 24 rounds) until no machine
# is started. A failed fly scale is not trusted either way: only fly status decides, so a worker
# app without machines counts as stopped and a worker that kept running does not.
stop_worker() {
  local i=0 n
  fly scale count worker=0 --app "$1" --yes > /dev/null || bad "fly scale על $1 החזיר שגיאה; בודק את המצב בפועל"
  while [ "$i" -lt 24 ]; do
    if n="$(started_count "$1")" && [ "$n" = 0 ]; then return 0; fi
    sleep "$SLEEP"
    i=$((i + 1))
  done
  return 1
}

# start_worker <app>: scales the worker group to 1 and waits (up to 24 rounds) until a machine is
# started.
start_worker() {
  local i=0 n
  fly scale count worker=1 --app "$1" --yes > /dev/null || bad "fly scale על $1 החזיר שגיאה; בודק את המצב בפועל"
  while [ "$i" -lt 24 ]; do
    if n="$(started_count "$1")" && [ "$n" -ge 1 ]; then return 0; fi
    sleep "$SLEEP"
    i=$((i + 1))
  done
  return 1
}

# active_runs: the ids of deploy.yml runs that are not completed (queued, in_progress, waiting...),
# one per line. Fails if gh fails, so "could not ask" is never taken for "none".
active_runs() {
  local json
  json="$(gh run list --workflow deploy.yml -L 20 --json databaseId,status)" || return 1
  printf '%s' "$json" | python3 -c '
import json, sys
for r in json.load(sys.stdin) or []:
    if r.get("status") != "completed":
        print(r.get("databaseId"))'
}

# refuse_if_active <command>: stops (before anything changes) if a deploy.yml run is live, and
# prints the cancel commands as instructions; it never cancels a run itself.
refuse_if_active() {
  local active id
  active="$(active_runs)" || die "לא הצלחתי לבדוק את ריצות הפריסה (gh run list). לא שיניתי כלום."
  if [ -n "$active" ]; then
    bad "יש ריצת פריסה שעוד לא הסתיימה, ו-$1 עכשיו עלול להשאיר שני workers. לחכות שתסתיים, או לבטל ולהריץ שוב:"
    for id in $active; do printf '  gh run cancel %s\n' "$id" >&2; done
    exit 1
  fi
}

# latest_run: the id of the newest deploy.yml run (may be empty).
latest_run() { gh run list --workflow deploy.yml -L 1 --json databaseId -q '.[0].databaseId'; }

cmd_sentry() {
  local v="" org="${NEW_SENTRY_ORG:-}" project="${NEW_SENTRY_PROJECT_WEB:-}"
  [[ "$org" =~ ^[a-z0-9-]+$ ]] || { bad "חסר NEW_SENTRY_ORG (ה-slug החדש של הארגון, כמו whatsnext)"; exit 2; }
  [[ "$project" =~ ^[a-z0-9-]+$ ]] || { bad "חסר NEW_SENTRY_PROJECT_WEB (ה-slug החדש של פרויקט האתר, כמו whatsnext-web)"; exit 2; }
  gh auth status > /dev/null 2>&1 || die "gh לא מחובר: להריץ gh auth login"

  # After the organization slug changes, the old auth token may still carry the old slug, and the
  # source map upload then fails quietly (it does not fail the build). Hence a new token.
  step "1. token חדש ל-Sentry"
  open "https://$org.sentry.io/settings/auth-tokens/" || true
  printf 'Sentry: Organization Token חדש בשם github-actions (Enter = לדלג): '
  read -rs v || true
  echo
  if [ -z "$v" ]; then
    echo "דילגתי על ה-token"
  elif [[ "$v" == sntrys_* ]]; then
    printf '%s' "$v" | gh secret set SENTRY_AUTH_TOKEN > /dev/null || { unset v; die "שמירת SENTRY_AUTH_TOKEN נכשלה"; }
    ok "SENTRY_AUTH_TOKEN נשמר"
  else
    bad "ה-token לא מתחיל ב-sntrys_, דילגתי"
  fi
  unset v

  step "2. המשתנים ב-GitHub"
  gh variable set SENTRY_ORG -b "$org" > /dev/null || die "עדכון SENTRY_ORG נכשל"
  gh variable set SENTRY_PROJECT_WEB -b "$project" > /dev/null || die "עדכון SENTRY_PROJECT_WEB נכשל"
  ok "SENTRY_ORG=$org, SENTRY_PROJECT_WEB=$project"
  echo "ה-DSN לא משתנה, ולכן אין עוד מה לעדכן."
}

cmd_cutover() {
  local prev id i=0
  require_site
  require_auth
  # A deploy still running (e.g. the regular one before the move) could bring the old worker back
  # after it was stopped. So no cutover while a run is live.
  refuse_if_active cutover

  step "1. הסודות באפליקציות החדשות"
  require_names "$NEW_API_APP" "$API_REQUIRED CORS_ORIGINS"
  require_names "$NEW_WORKER_APP" "$WORKER_REQUIRED"

  step "2. מה יקרה"
  echo "  - ב-GitHub: tokens חדשים FLY_API_TOKEN_API ו-FLY_API_TOKEN_WORKER, והמשתנים"
  echo "    FLY_APP_API=$NEW_API_APP, FLY_APP_WORKER=$NEW_WORKER_APP, CF_PAGES_PROJECT=$NEW_PAGES_PROJECT,"
  echo "    VITE_API_URL=https://$NEW_API_APP.fly.dev, WEB_URL=$NEW_SITE"
  echo "  - עצירת $OLD_WORKER_APP (האתר הישן וה-API הישן ממשיכים לרוץ)"
  echo "  - פריסה של main לצד החדש"
  confirm || die "בוטל. לא שיניתי כלום."
  # The id of the newest run before the dispatch, so the run watched later is the new one. Read
  # now, before anything changes: without it every run would look new.
  prev="$(latest_run)" || die "לא הצלחתי לקרוא את ריצות הפריסה (gh run list). לא שיניתי כלום."
  RETRY_HINT="להריץ שוב ops/prod/w02-move.sh cutover, או לחזור עם ops/prod/w02-move.sh rollback"

  step "3. GitHub"
  set_token "$NEW_API_APP" FLY_API_TOKEN_API
  set_token "$NEW_WORKER_APP" FLY_API_TOKEN_WORKER
  set_vars "$NEW_API_APP" "$NEW_WORKER_APP" "$NEW_PAGES_PROJECT" "https://$NEW_API_APP.fly.dev" "$NEW_SITE"

  # Never two workers: the old one is stopped, and confirmed stopped, before the new one deploys.
  step "4. עצירת ה-worker הישן"
  stop_worker "$OLD_WORKER_APP" \
    || die "$OLD_WORKER_APP לא נעצר, ולכן לא פרסתי. לבדוק fly status -a $OLD_WORKER_APP; לחזור: ops/prod/w02-move.sh rollback"
  ok "$OLD_WORKER_APP נעצר"
  echo "cutover-at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "שמור את הזמן הזה: הוא נדרש לניקוי המנויים הישנים (צעד 14)"

  step "5. פריסה"
  gh workflow run deploy.yml --ref main -f target=all > /dev/null || die "הפעלת הפריסה נכשלה. לחזור: ops/prod/w02-move.sh rollback"
  id=""
  while [ "$i" -lt 24 ]; do
    sleep "$SLEEP"
    id="$(latest_run)" || id=""
    if [ -n "$id" ] && [ "$id" != "$prev" ]; then break; fi
    id=""
    i=$((i + 1))
  done
  [ -n "$id" ] || die "לא מצאתי את ריצת הפריסה החדשה. קודם לבדוק gh run list --workflow deploy.yml (ריצה פעילה: לחכות או gh run cancel), ורק אז ops/prod/w02-move.sh rollback"
  # gh run watch can fail while the run goes on (network, Ctrl-C), and a rollback during a live run
  # would end with two workers. Hence: look at the run first.
  gh run watch "$id" --exit-status > /dev/null \
    || die "המעקב אחרי הפריסה נכשל (ריצה $id). קודם לבדוק את המצב: gh run view $id. אם היא עדיין רצה, לחכות או gh run cancel $id; אם נכשלה: ops/prod/w02-move.sh rollback"
  ok "הפריסה הצליחה"
  echo "השלב הבא: NEW_SITE=$NEW_SITE ops/prod/w02-move.sh verify"
}

VERIFY_FAILED=0
pass() { ok "$1"; }
miss() { printf '\033[31m✗\033[0m %s\n' "$1"; VERIFY_FAILED=1; }

# machines_check <app> <expected started count> <text>
machines_check() {
  local n
  if n="$(started_count "$1")" && [ "$n" = "$2" ]; then pass "$3"; else miss "$3 (נמצאו: ${n:-?})"; fi
}

# digest_report <old-app> <new-app> <keys>: information only, never fails.
digest_report() {
  local old new name o d
  if ! old="$(secrets_json "$1")" || ! new="$(secrets_json "$2")"; then
    echo "  $2: לא הצלחתי להשוות (fly secrets list)"
    return 0
  fi
  old="$(secret_digests "$old")" || old=""
  new="$(secret_digests "$new")" || new=""
  for name in $3; do
    d="$(printf '%s\n' "$new" | awk -v k="$name" '$1 == k { print $2 }')"
    [ -n "$d" ] || continue
    o="$(printf '%s\n' "$old" | awk -v k="$name" '$1 == k { print $2 }')"
    if [ "$o" = "$d" ]; then echo "  $2 $name: זהה"; else echo "  $2 $name: שונה"; fi
  done
}

cmd_verify() {
  local api="https://$NEW_API_APP.fly.dev" headers csp connect acao
  require_site
  VERIFY_FAILED=0

  step "בדיקות"
  if curl -fsS --retry 3 "$api/health/ready" > /dev/null 2>&1; then
    pass "ה-API החדש עונה ב-/health/ready"
  else
    miss "ה-API החדש לא עונה ב-$api/health/ready"
  fi

  headers="$(curl -fsSI "$NEW_SITE" 2> /dev/null | tr -d '\r')" || headers=""
  csp="$(printf '%s\n' "$headers" | grep -i '^content-security-policy:' | head -n 1 | cut -d: -f2- || true)"
  connect="$(printf '%s' "$csp" | tr ';' '\n' | grep -E '^[[:space:]]*connect-src([[:space:]]|$)' || true)"
  connect=" $(printf '%s' "$connect" | tr -s '[:space:]' ' ') "
  case "$connect" in
    *" $api "*) pass "CSP: ה-connect-src של האתר החדש כולל את $api" ;;
    *) miss "CSP: ה-connect-src של האתר החדש לא כולל את $api" ;;
  esac

  acao="$(curl -sS -o /dev/null -D - -X OPTIONS -H "Origin: $NEW_SITE" -H "Access-Control-Request-Method: GET" "$api/me" 2> /dev/null \
    | tr -d '\r' | grep -i '^access-control-allow-origin:' | head -n 1 | cut -d: -f2- \
    | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' || true)"
  if [ "$acao" = "$NEW_SITE" ]; then
    pass "CORS: ה-API החדש מתיר את $NEW_SITE"
  else
    miss "CORS: access-control-allow-origin הוא '${acao}' ולא $NEW_SITE"
  fi

  machines_check "$NEW_API_APP" 1 "ל-$NEW_API_APP מכונה אחת שרצה"
  machines_check "$NEW_WORKER_APP" 1 "ל-$NEW_WORKER_APP מכונה אחת שרצה"
  machines_check "$OLD_WORKER_APP" 0 "ל-$OLD_WORKER_APP אין מכונה שרצה"

  if curl -fsS "https://$OLD_API_APP.fly.dev/health/ready" > /dev/null 2>&1; then
    pass "ה-API הישן עדיין חי (עד המחיקה)"
  else
    miss "ה-API הישן לא עונה, והאתר הישן תלוי בו"
  fi
  if curl -fsSI "$OLD_SITE" > /dev/null 2>&1; then
    pass "האתר הישן עדיין עונה ($OLD_SITE, עד המחיקה)"
  else
    miss "האתר הישן לא עונה ($OLD_SITE)"
  fi

  step "מידע: האם הסודות זהים בין הישנה לחדשה (לפי digest)"
  digest_report "$OLD_API_APP" "$NEW_API_APP" "$API_KEYS"
  digest_report "$OLD_WORKER_APP" "$NEW_WORKER_APP" "$WORKER_KEYS"
  echo "אם כולם \"שונה\", כנראה Fly מחשב digest לכל אפליקציה בנפרד, והבדיקות של /health/ready והמכונות הן הקובעות."

  step "בדיקות ידניות שנשארו"
  echo "  - כניסה עם Google באתר החדש ($NEW_SITE)"
  echo "  - בקונסול של הדפדפן אין שגיאת CSP"
  echo "  - התקנה בטלפון (הוסף למסך הבית)"
  echo "  - הפעלת תזכורות וקבלת תזכורת אחת"

  if [ "$VERIFY_FAILED" -ne 0 ]; then die "יש בדיקות שנכשלו"; fi
  ok "כל הבדיקות האוטומטיות עברו"
}

cmd_rollback() {
  require_auth
  # A deploy run that is still going would create a machine for the new worker after the old one
  # starts: two workers. So no rollback while a run is live.
  refuse_if_active rollback
  RETRY_HINT="להריץ שוב ops/prod/w02-move.sh rollback"
  step "חזרה לצד הישן"
  echo "  - עצירת $NEW_WORKER_APP, ורק אחרי שנעצר הפעלת $OLD_WORKER_APP"
  echo "  - ב-GitHub: tokens חדשים ל-$OLD_API_APP ול-$OLD_WORKER_APP, והמשתנים חוזרים ל-$OLD_API_APP,"
  echo "    $OLD_WORKER_APP, $OLD_PAGES_PROJECT, https://$OLD_API_APP.fly.dev, $OLD_SITE"
  echo "  - בלי פריסה: האתר הישן וה-API הישן לא נעצרו"
  confirm || die "בוטל. לא שיניתי כלום."

  # In this order, so two workers never run.
  stop_worker "$NEW_WORKER_APP" \
    || die "$NEW_WORKER_APP לא נעצר, ולכן לא הפעלתי את $OLD_WORKER_APP. לבדוק fly status -a $NEW_WORKER_APP ולהריץ שוב"
  ok "$NEW_WORKER_APP נעצר"
  start_worker "$OLD_WORKER_APP" \
    || die "$OLD_WORKER_APP לא עלה (אין מכונה ב-started). לבדוק fly status -a $OLD_WORKER_APP; GitHub עוד לא הוחזר. $RETRY_HINT"
  ok "$OLD_WORKER_APP פועל שוב"

  set_token "$OLD_API_APP" FLY_API_TOKEN_API
  set_token "$OLD_WORKER_APP" FLY_API_TOKEN_WORKER
  set_vars "$OLD_API_APP" "$OLD_WORKER_APP" "$OLD_PAGES_PROJECT" "https://$OLD_API_APP.fly.dev" "$OLD_SITE"
  ok "האתר הישן לא הושפע. הצד החדש נשאר בלי worker, ואפשר לתקן ולהריץ cutover שוב"
}

case "${1:-}" in
  prepare) cmd_prepare ;;
  sentry) cmd_sentry ;;
  cutover) cmd_cutover ;;
  verify) cmd_verify ;;
  rollback) cmd_rollback ;;
  *) usage; exit 2 ;;
esac
