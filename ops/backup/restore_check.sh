#!/usr/bin/env bash
# Restore check for the daily backup (S21 Task 12).
#
# Usage: ops/backup/restore_check.sh <dir with app.dump, auth.dump and counts.tsv>
#
# The directory is the decrypted backup (`age -d` runs on the owner's machine with his private
# key, then `tar -xf`). The restore goes to a local scratch database only. It never touches
# anything but localhost.
#
# RESTORE_DATABASE_URL: an admin connection to the local server, default
# postgresql://localhost:5432/postgres. Anything that is not localhost / 127.0.0.1 / [::1]
# is refused.
set -euo pipefail

TARGET_DB="studyflow_restore_check"

die() {
  echo "restore check: $*" >&2
  exit 2
}

[ "$#" -eq 1 ] || die "usage: $0 <directory with app.dump, auth.dump and counts.tsv>"
dir="$1"
for f in app.dump auth.dump counts.tsv; do
  [ -s "$dir/$f" ] || die "$dir/$f is missing or empty"
done

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
shim="$here/../../api/tests/db/supabase_shim.sql"
[ -f "$shim" ] || die "cannot find $shim"

for tool in psql pg_restore sed; do
  command -v "$tool" > /dev/null || die "$tool is not on PATH (brew install postgresql@17)"
done

url="${RESTORE_DATABASE_URL:-postgresql://localhost:5432/postgres}"

# 1. Refuse any server that is not local. A host= / hostaddr= query parameter would override
# the host in the URL, so any query that mentions one is refused too.
case "$url" in
  postgresql://* | postgres://*) ;;
  *) die "RESTORE_DATABASE_URL must be a postgresql:// URL" ;;
esac
rest="${url#*://}"
authority="${rest%%[/?]*}"
[ "$authority" != "$rest" ] || die "RESTORE_DATABASE_URL must name a database (postgresql://localhost:5432/postgres)"
case "$rest" in
  *\?*) query="${rest#*\?}" ;;
  *) query="" ;;
esac
# libpq percent-decodes keywords in the query (?%68ost=...), so no '%' is allowed there, and a
# comma in the authority is a host list that falls through to the next host.
case "$query" in
  *%*) die "refusing RESTORE_DATABASE_URL with a percent-encoded query" ;;
  *host*) die "refusing RESTORE_DATABASE_URL with a host parameter" ;;
esac
case "$authority" in
  *,*) die "refusing RESTORE_DATABASE_URL with more than one host" ;;
esac
hostport="${authority##*@}"
if [[ "$hostport" == \[* ]]; then
  host="${hostport%%]*}]"
else
  host="${hostport%%:*}"
fi
case "$host" in
  localhost | 127.0.0.1 | "[::1]") ;;
  *) die "refusing to restore to a non-local server" ;;
esac

base="${url%%\?*}"
admin_url="$url"
target_url="${base%/*}/$TARGET_DB"
[ -z "$query" ] || target_url="$target_url?$query"

psql_admin() { psql "$admin_url" --no-psqlrc --quiet -v ON_ERROR_STOP=1 "$@"; }
psql_target() { psql "$target_url" --no-psqlrc --quiet -v ON_ERROR_STOP=1 "$@"; }

# Second guard: ask the server itself where we are connected, before anything is dropped.
server_addr_ok() {
  case "$1" in
    socket | 127.0.0.1 | ::1) return 0 ;;
    *) return 1 ;;
  esac
}
addr="$(psql_admin --tuples-only --no-align -c "SELECT coalesce(host(inet_server_addr()), 'socket')")"
server_addr_ok "$addr" || die "the server is at $addr, not local: refusing"

# 2. A fresh scratch database.
psql_admin -c "DROP DATABASE IF EXISTS $TARGET_DB WITH (FORCE)"
psql_admin -c "CREATE DATABASE $TARGET_DB"

# 3. The shim gives the roles (anon, authenticated, service_role), auth.uid() and the storage
# helpers that the app policies call. Its minimal auth.users is dropped right away: the real
# structure comes from auth.dump (step 4).
psql_target -f "$shim" > /dev/null
psql_target -c "DROP TABLE auth.users CASCADE"
# The app schema has an exclusion constraint on uuid, which needs btree_gist. Supabase keeps
# its extensions in the "extensions" schema, which the shim creates.
psql_target -c "CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions"

# 4. auth.users and auth.identities with their structure and data. pg_dump --table does not
# carry Supabase-only objects (functions, triggers' targets, types), so errors are possible
# here; the row counts in step 6 decide whether the data is all there. That is why this step
# runs psql without ON_ERROR_STOP, like the pg_restore it replaces ran without --exit-on-error.
#
# Both dumps go through plain SQL instead of pg_restore straight into the database: Supabase's
# server adds `ALTER TABLE ONLY <t> ALTER COLUMN <c> SET (pg_attver=<n>);` for every column, an
# attribute option that a regular Postgres rejects (and the CREATE TABLE fails with it).
# strip_pg_attver.sh drops exactly those lines and nothing else.
filter="$here/strip_pg_attver.sh"
[ -x "$filter" ] || die "cannot find $filter"
restore_sql() { # dump file -> SQL without the Supabase-only options
  pg_restore --no-owner --no-privileges -f - "$1" | "$filter"
}
if ! restore_sql "$dir/auth.dump" | psql_target -v ON_ERROR_STOP=0 > /dev/null 2> "$dir/.auth_restore.log"; then
  echo "restore check: restoring auth.dump failed (the counts decide):" >&2
fi
if [ -s "$dir/.auth_restore.log" ]; then
  echo "restore check: restoring auth.dump reported errors (the counts decide):" >&2
  sed 's/^/  /' "$dir/.auth_restore.log" >&2
fi
rm -f "$dir/.auth_restore.log"

# 5. The app schema: this one must restore without a single error (ON_ERROR_STOP, the
# equivalent of the old --exit-on-error). With pipefail a pg_restore failure fails it too.
# Exit 1 on failure, like the row-count failure below (psql itself exits 3 on ON_ERROR_STOP).
if ! restore_sql "$dir/app.dump" | psql_target -v ON_ERROR_STOP=1 > /dev/null; then
  echo "restore check: FAILED, app.dump did not restore without errors" >&2
  echo "restore check: the scratch database $TARGET_DB was kept for inspection; drop it when done" >&2
  exit 1
fi

# 6. Compare every table with counts.tsv.
tables=0
rows=0
gaps=""
while IFS=$'\t' read -r table expected; do
  [ -n "$table" ] || continue
  actual="$(psql_target --tuples-only --no-align -c "SELECT count(*) FROM $table" 2> /dev/null || echo missing)"
  tables=$((tables + 1))
  if [ "$actual" = "$expected" ]; then
    rows=$((rows + actual))
  else
    gaps="$gaps  $table: expected $expected, restored $actual"$'\n'
  fi
done < "$dir/counts.tsv"

if [ -n "$gaps" ]; then
  echo "restore check: FAILED, row counts differ:" >&2
  printf '%s' "$gaps" >&2
  echo "restore check: the scratch database $TARGET_DB was kept for inspection; drop it when done" >&2
  exit 1
fi
# The scratch database holds decrypted production data: drop it after a success. After a
# failure it stays (studyflow_restore_check) for inspection; drop it by hand when done.
psql_admin -c "DROP DATABASE IF EXISTS $TARGET_DB WITH (FORCE)"
echo "restore check: OK ($tables tables, $rows rows)"
