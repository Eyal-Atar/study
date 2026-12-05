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
# The SC2034 directives below (unused variable) are for names that the commands of Task 2 use.
# shellcheck disable=SC2034
OLD_SITE=https://studyflow-app-3qx.pages.dev
# shellcheck disable=SC2034
OLD_PAGES_PROJECT=studyflow-app

NEW_SITE="${NEW_SITE:-}"
NEW_API_APP="${NEW_API_APP:-whatsnext-api}"
NEW_WORKER_APP="${NEW_WORKER_APP:-whatsnext-worker}"
# shellcheck disable=SC2034
NEW_PAGES_PROJECT="${NEW_PAGES_PROJECT:-whatsnext}"
# shellcheck disable=SC2034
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
    elif fly apps create "$app" > /dev/null; then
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

not_yet() { bad "הפקודה $1 לא ממומשת עדיין"; exit 2; }

case "${1:-}" in
  prepare) cmd_prepare ;;
  sentry | cutover | verify | rollback) not_yet "$1" ;;
  *) usage; exit 2 ;;
esac
