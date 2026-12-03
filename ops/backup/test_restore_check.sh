#!/usr/bin/env bash
# Tests for ops/backup/strip_pg_attver.sh (the pg_attver filter): its input/output cases, and an
# end-to-end check on the local Postgres that SQL with injected pg_attver lines is rejected as is
# and restores once filtered. It does not run restore_check.sh itself.
# Usage: ops/backup/test_restore_check.sh   (needs psql, pg_dump, pg_restore 17 and a local server)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
filter="$here/strip_pg_attver.sh"
fail=0
check() { # name, expected, actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1"; printf 'expected:\n%s\nactual:\n%s\n' "$2" "$3"; fail=1; fi
}

# 1. The filter removes exactly the pg_attver lines and nothing else.
input=$'CREATE TABLE app.t (id uuid);\nALTER TABLE ONLY auth.users ALTER COLUMN id SET (pg_attver=25354408);\nALTER TABLE ONLY app.t ALTER COLUMN "weird col" SET (pg_attver=1);\nALTER TABLE ONLY app.t ALTER COLUMN id SET (n_distinct=5);\nALTER TABLE ONLY app.t ALTER COLUMN id SET (pg_attver=abc);\nALTER TABLE ONLY app.t ALTER COLUMN id SET (pg_attver=7); -- trailing\nCOPY app.t (id) FROM stdin;'
expected=$'CREATE TABLE app.t (id uuid);\nALTER TABLE ONLY app.t ALTER COLUMN "weird col" SET (pg_attver=1);\nALTER TABLE ONLY app.t ALTER COLUMN id SET (n_distinct=5);\nALTER TABLE ONLY app.t ALTER COLUMN id SET (pg_attver=abc);\nALTER TABLE ONLY app.t ALTER COLUMN id SET (pg_attver=7); -- trailing\nCOPY app.t (id) FROM stdin;'
# A quoted column name with a space does not match \S+, so it must stay (and fail loudly later).
check "filter removes only exact pg_attver lines" "$expected" "$(printf '%s\n' "$input" | "$filter")"
check "filter passes input without matches" "a" "$(printf 'a\n' | "$filter")"
check "filter on empty input" "" "$(printf '' | "$filter")"

# 2. End to end: a real dump whose SQL gains pg_attver lines restores through the filter, and
# does not without it.
command -v pg_dump > /dev/null && command -v psql > /dev/null || { echo "skip end to end (no postgres tools)"; exit "$fail"; }
url="${RESTORE_DATABASE_URL:-postgresql://localhost:5432/postgres}"
# Refuse anything that is not local before a database is dropped.
hostport="${url#*://}"; hostport="${hostport%%[/?]*}"; hostport="${hostport##*@}"
case "$hostport" in
  localhost | localhost:* | 127.0.0.1 | 127.0.0.1:* | "[::1]" | "[::1]":*) ;;
  *) echo "refusing to run the end to end test against a non-local server" >&2; exit 2 ;;
esac
case "$url" in *\?*host* | *\?*%*) echo "refusing a URL with a host parameter" >&2; exit 2 ;; esac
src=studyflow_restore_test_src
dst=studyflow_restore_test_dst
tmp="$(mktemp -d)"
cleanup() {
  psql "$url" --no-psqlrc -q -c "DROP DATABASE IF EXISTS $src WITH (FORCE)" -c "DROP DATABASE IF EXISTS $dst WITH (FORCE)" > /dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT
psql "$url" --no-psqlrc -q -c "DROP DATABASE IF EXISTS $src WITH (FORCE)" -c "DROP DATABASE IF EXISTS $dst WITH (FORCE)" -c "CREATE DATABASE $src" -c "CREATE DATABASE $dst"
base="${url%/*}"
psql "$base/$src" --no-psqlrc -q -c "CREATE TABLE t (id int primary key, name text); INSERT INTO t VALUES (1,'a'),(2,'b')"
dump="$tmp/x.dump"
pg_dump -Fc "$base/$src" -f "$dump"
sql="$(pg_restore --no-owner --no-privileges -f - "$dump")"
injected="$(printf '%s\n' "$sql" | awk '{print} /^CREATE TABLE public.t/ {intable=1} intable && /^\);/ {print "ALTER TABLE ONLY public.t ALTER COLUMN id SET (pg_attver=123);"; print "ALTER TABLE ONLY public.t ALTER COLUMN name SET (pg_attver=124);"; intable=0}')"
if printf '%s\n' "$injected" | psql "$base/$dst" --no-psqlrc -q -v ON_ERROR_STOP=1 > /dev/null 2>&1; then
  check "unfiltered SQL with pg_attver is rejected" "rejected" "accepted"
else
  check "unfiltered SQL with pg_attver is rejected" "rejected" "rejected"
fi
psql "$url" --no-psqlrc -q -c "DROP DATABASE $dst WITH (FORCE)" -c "CREATE DATABASE $dst"
printf '%s\n' "$injected" | "$filter" | psql "$base/$dst" --no-psqlrc -q -v ON_ERROR_STOP=1 > /dev/null
check "filtered SQL restores both rows" "2" "$(psql "$base/$dst" --no-psqlrc -tA -c 'SELECT count(*) FROM t')"
exit "$fail"
