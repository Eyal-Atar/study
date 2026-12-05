#!/bin/zsh
# WARNING: runs only in Eyal's own terminal. Never run it from an agent session: it reads secrets
# hidden from the keyboard.
#
# What it is: the script that stored the two Better Stack heartbeat URLs on 3.12.2026, copied
# here from ~/studyflow-manager/heartbeats.sh (docs/ops/production.md, section 2). The worker's
# URL goes to Fly (this restarts the worker), the backup's to GitHub. The URL itself is the
# secret. The Better Stack team and heartbeat ids below are identifiers, not secrets. The
# worker's app name is read from the GitHub variable FLY_APP_WORKER, never written here.
cd "${0:A:h}/../.." || exit 1
ok()  { print -P "%F{green}✓%f $1"; }
bad() { print -P "%F{red}✗%f $1"; }
WORKER_APP=$(gh variable get FLY_APP_WORKER) && [[ -n "$WORKER_APP" ]] || { bad "המשתנה FLY_APP_WORKER ריק או חסר ב-GitHub"; exit 1; }
open "https://uptime.betterstack.com/team/t645613/heartbeats/547438"
read -rs "v?ה-URL של ה-heartbeat 'whatsnext worker' (Copy בדף שנפתח; Enter = לדלג): "; print
if [[ -n "$v" ]]; then
  if [[ "$v" == https://*betterstack.com/* ]]; then
    print "WORKER_HEARTBEAT_URL=\"$v\"" | fly secrets import -a "$WORKER_APP" >/dev/null && ok "נשמר ב-worker (ה-worker מופעל מחדש)" || bad "השמירה ב-Fly נכשלה"
  else bad "לא נראה כמו URL של heartbeat, דילגתי"; fi
fi
open "https://uptime.betterstack.com/team/t645613/heartbeats/547439"
read -rs "v?ה-URL של ה-heartbeat 'whatsnext daily backup' (Enter = לדלג): "; print
if [[ -n "$v" ]]; then
  if [[ "$v" == https://*betterstack.com/* ]]; then
    printf '%s' "$v" | gh secret set BACKUP_HEARTBEAT_URL >/dev/null && ok "BACKUP_HEARTBEAT_URL נשמר ב-GitHub" || bad "השמירה ב-GitHub נכשלה"
  else bad "לא נראה כמו URL של heartbeat, דילגתי"; fi
fi
unset v
ok "גמרתי. אפשר לחזור לשיחה."
