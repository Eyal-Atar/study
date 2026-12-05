#!/bin/zsh
# WARNING: runs only in Eyal's own terminal (an interactive zsh on his Mac). Never run it from an
# agent session: it reads secrets hidden from the keyboard, and an agent never types a secret.
#
# What it is: the script that stored the production secrets of WhatsNext (first stored for StudyFlow on 2-3.12.2026), copied
# here from ~/studyflow-manager/prod-secrets.sh so it is versioned (docs/ops/production.md,
# section 2). It reads each value hidden (or generates it), and pipes it straight to `fly secrets
# import --stage` or `gh secret set`, so no value reaches the screen, the shell history or a
# command line. It also checks the owner password against the database before storing it, and sets
# a new password for the studyflow_api role itself (ALTER ROLE through the owner connection).
#
# WARNING (step 1): the database step sets a NEW password for studyflow_api. Any other API app that
# still runs with the old password is disconnected at once. Never run step 1 while two APIs are
# running (for example during a move).
#
# Required environment: VAPID_CONTACT, the mailto: address that goes in VAPID_SUBJECT, e.g.
#   VAPID_CONTACT="mailto:you@example.com" ops/prod/prod-secrets.sh
# The REF and POOLER below are the identifiers of the Supabase project (not secrets); change them
# if the project is rebuilt. The app names, the site and the Sentry organization are read from the
# GitHub variables FLY_APP_API, FLY_APP_WORKER, WEB_URL and SENTRY_ORG, so they follow a move.
#
# Safe to run again: an empty answer skips that item and leaves what is already stored.
#
# Database passwords: psql never gets a password on its command line. The URLs it connects to
# have no password, and the password goes in PGPASSWORD as a prefix assignment of that one
# command (not exported). The URLs that are stored in Fly do contain the password; they travel
# through stdin only. The ALTER ROLE statement carries the new password as text on psql's stdin;
# Supabase does not log statements by default, and the password is not changed to SCRAM here.
emulate -L zsh
setopt pipefail
[[ "$VAPID_CONTACT" == mailto:?* ]] || { print -u2 "VAPID_CONTACT must be set to a mailto: address (see the header)"; exit 1; }
cd "${0:A:h}/../.." || exit 1

REF=welolpmeasambuexgnxv
POOLER=aws-1-eu-west-1.pooler.supabase.com:5432
API_APP=$(gh variable get FLY_APP_API)
WORKER_APP=$(gh variable get FLY_APP_WORKER)
SITE=$(gh variable get WEB_URL)
SENTRY_ORG=$(gh variable get SENTRY_ORG)
for v in API_APP WORKER_APP SITE SENTRY_ORG; do
  [[ -n "${(P)v}" ]] || { print -u2 "המשתנה ב-GitHub ריק או חסר (gh variable get): $v. לא מתחיל."; exit 1; }
done
unset v
PSQL=/opt/homebrew/opt/postgresql@17/bin/psql
AGE_KEY=~/studyflow-manager/backups/age-key.txt

ok()   { print -P "%F{green}✓%f $1"; }
bad()  { print -P "%F{red}✗%f $1"; }
step() { print; print -P "%B== $1 ==%b"; }
ask()  { local __v; read -rs "__v?$2 (Enter = לדלג): "; print; typeset -g "$1=$__v"; }
enc()  { python3 -c 'import sys,urllib.parse; print(urllib.parse.quote(sys.stdin.read(), safe=""), end="")'; }
dbok() { printf 'select 1;' | PGPASSWORD="$2" $PSQL "$1" -tAq -o /dev/null 2>/dev/null; } # url (no password), password
stage() { fly secrets import --stage -a "$1" >/dev/null && ok "נשמר ב-Fly ($1)" || bad "שמירה ב-Fly נכשלה ($1)"; }

api_lines=()
worker_lines=()

# ---------- 1. Database ----------
step "1. מסד הנתונים"
print "שימו לב: צעד המסד מגדיר סיסמה חדשה ל-studyflow_api. כל אפליקציית API אחרת שעדיין רצה עם הסיסמה הישנה מתנתקת מיד. לא מריצים אותו כשיש שני API (למשל בזמן מעבר)."
ask PW "סיסמת המסד (postgres) של פרויקט ה-Supabase"
if [[ -n "$PW" ]]; then
  OWNER_BARE="postgresql://postgres.$REF@$POOLER/postgres"   # no password: this is what psql gets
  if dbok "$OWNER_BARE" "$PW"; then
    ok "סיסמת ה-owner עובדת"
    worker_lines+=("WORKER_DATABASE_URL=\"postgresql://postgres.$REF:$(printf '%s' "$PW" | enc)@$POOLER/postgres\"")
    # A fresh password for the API's own role, set straight through the owner connection.
    API_PW=$(openssl rand -base64 48 | tr -d '/+=\n' | cut -c1-32)
    if printf "ALTER ROLE studyflow_api PASSWORD '%s';" "$API_PW" | PGPASSWORD="$PW" $PSQL "$OWNER_BARE" -q -v ON_ERROR_STOP=1 >/dev/null 2>&1; then
      sleep 3
      if dbok "postgresql://studyflow_api.$REF@$POOLER/postgres" "$API_PW"; then
        ok "לתפקיד studyflow_api יש סיסמה חדשה, והיא עובדת"
        api_lines+=("DATABASE_URL=\"postgresql://studyflow_api.$REF:$API_PW@$POOLER/postgres\"")
      else
        bad "studyflow_api לא מצליח להתחבר עם הסיסמה החדשה (אולי ה-pooler עוד לא התעדכן: להריץ שוב)"
      fi
    else
      bad "ALTER ROLE studyflow_api נכשל"
    fi
    unset API_PW
  else
    bad "הסיסמה לא עובדת. מדלג על המסד"
  fi
  unset PW OWNER_BARE
fi

# ---------- 2. VAPID (reminders) ----------
step "2. מפתחות התזכורות (VAPID)"
if fly secrets list -a $WORKER_APP 2>/dev/null | grep -q VAPID_PRIVATE_KEY; then
  ok "כבר קיימים ב-worker, לא נוגע"
else
  VAPID=$(cd api && uv run --quiet python -c "import base64 as b; from cryptography.hazmat.primitives.asymmetric import ec; from cryptography.hazmat.primitives.serialization import Encoding as E, PublicFormat as F; k = ec.generate_private_key(ec.SECP256R1()); e = lambda r: b.urlsafe_b64encode(r).decode().rstrip('='); print(e(k.private_numbers().private_value.to_bytes(32, 'big'))); print(e(k.public_key().public_bytes(E.X962, F.UncompressedPoint)))")
  VPRIV=${VAPID[(f)1]}; VPUB=${VAPID[(f)2]}; unset VAPID
  if [[ -n "$VPRIV" && -n "$VPUB" ]]; then
    worker_lines+=("VAPID_PRIVATE_KEY=\"$VPRIV\"" "VAPID_PUBLIC_KEY=\"$VPUB\"")
    gh variable set VITE_VAPID_PUBLIC_KEY -b "$VPUB" >/dev/null && ok "נוצר זוג חדש; המפתח הציבורי נשמר גם ב-GitHub"
  else
    bad "יצירת VAPID נכשלה"
  fi
  unset VPRIV VPUB
fi

# ---------- 3. Backup encryption key ----------
step "3. מפתח ההצפנה של הגיבוי (age)"
if [[ ! -f $AGE_KEY ]]; then
  mkdir -p ${AGE_KEY:h} && age-keygen -o $AGE_KEY 2>/dev/null && chmod 600 $AGE_KEY && ok "נוצר $AGE_KEY (נשאר רק במחשב הזה; לגבות אותו במנהל הסיסמאות)"
else
  ok "קיים כבר"
fi
gh variable set BACKUP_AGE_RECIPIENT -b "$(age-keygen -y $AGE_KEY)" >/dev/null && ok "המפתח הציבורי נשמר ב-GitHub"

# ---------- 4. Fly deploy tokens ----------
step "4. tokens של Fly לפריסה מ-GitHub"
for pair in "$API_APP FLY_API_TOKEN_API" "$WORKER_APP FLY_API_TOKEN_WORKER"; do
  app=${pair%% *}; name=${pair##* }
  if gh secret list | grep -q "^$name"; then ok "$name כבר קיים"; continue; fi
  fly tokens create deploy -a $app -n "github-actions-$app" -x 8760h 2>/dev/null | gh secret set $name >/dev/null \
    && ok "$name נוצר ונשמר" || bad "$name נכשל"
done

# ---------- 5. Keys from the services' pages ----------
step "5. מפתחות מהדפים של השירותים"
print "לכל מפתח נפתח הדף שלו בדפדפן. מעתיקים ומדביקים כאן."

open "https://supabase.com/dashboard/project/$REF/settings/api-keys"
ask V "Supabase: המפתח הסודי (sb_secret_..., ב-Secret keys, לחיצה על העין ואז העתקה)"
[[ -n "$V" ]] && { [[ "$V" == sb_secret_* ]] && worker_lines+=("SUPABASE_SECRET_KEY=\"$V\"") || bad "לא מתחיל ב-sb_secret_, דילגתי"; }

open "https://platform.claude.com/settings/keys"
ask V "Anthropic: מפתח חדש בשם whatsnext-production (sk-ant-...)"
[[ -n "$V" ]] && { [[ "$V" == sk-ant-* ]] && worker_lines+=("ANTHROPIC_API_KEY=\"$V\"") || bad "לא מתחיל ב-sk-ant-, דילגתי"; }

open "https://$SENTRY_ORG.sentry.io/settings/projects/"
ask V "Sentry: ה-DSN של פרויקט ה-API (Settings ← Projects ← הפרויקט של ה-API ← Client Keys)"
if [[ -n "$V" ]]; then
  if [[ "$V" == https://*sentry.io/* ]]; then api_lines+=("SENTRY_DSN=\"$V\""); worker_lines+=("SENTRY_DSN=\"$V\""); else bad "לא נראה כמו DSN, דילגתי"; fi
fi

if ! gh secret list | grep -q '^CLOUDFLARE_API_TOKEN'; then
  open "https://dash.cloudflare.com/profile/api-tokens"
  ask V "Cloudflare: token חדש (Create Token ← Custom ← Account / Cloudflare Pages / Edit)"
  [[ -n "$V" ]] && printf '%s' "$V" | gh secret set CLOUDFLARE_API_TOKEN >/dev/null && ok "CLOUDFLARE_API_TOKEN נשמר"
else ok "CLOUDFLARE_API_TOKEN כבר קיים"; fi

if ! gh secret list | grep -q '^SENTRY_AUTH_TOKEN'; then
  open "https://$SENTRY_ORG.sentry.io/settings/auth-tokens/"
  ask V "Sentry: Organization Token חדש (Create New Token, שם github-actions; sntrys_...)"
  [[ -n "$V" ]] && printf '%s' "$V" | gh secret set SENTRY_AUTH_TOKEN >/dev/null && ok "SENTRY_AUTH_TOKEN נשמר"
else ok "SENTRY_AUTH_TOKEN כבר קיים"; fi
unset V

# ---------- 6. Public settings and saving ----------
step "6. הגדרות ציבוריות ושמירה ב-Fly"
api_lines+=("SUPABASE_URL=\"https://$REF.supabase.co\"" "CORS_ORIGINS='[\"$SITE\"]'")
worker_lines+=("SUPABASE_URL=\"https://$REF.supabase.co\"" "VAPID_SUBJECT=\"$VAPID_CONTACT\"" "AI_MONTHLY_ALERT_USD=\"15\"")
print -l -- $api_lines | stage $API_APP
print -l -- $worker_lines | stage $WORKER_APP
api_lines=(); worker_lines=()

step "סיכום"
print "שמות הסודות ב-Fly (בלי ערכים):"
print -n "  $API_APP: "; fly secrets list -a $API_APP --json 2>/dev/null | python3 -c 'import json,sys; print(", ".join(sorted(s["name"] if "name" in s else s["Name"] for s in json.load(sys.stdin))))'
print -n "  $WORKER_APP: "; fly secrets list -a $WORKER_APP --json 2>/dev/null | python3 -c 'import json,sys; print(", ".join(sorted(s["name"] if "name" in s else s["Name"] for s in json.load(sys.stdin))))'
print "סודות ב-GitHub:"; gh secret list | awk '{print "  " $1}'
print; ok "גמרתי. אפשר לחזור לשיחה."
