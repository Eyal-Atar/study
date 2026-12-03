#!/usr/bin/env bash
# Filter for restore_check.sh: reads a plain SQL dump on stdin, writes it to stdout without the
# Supabase-only attribute options.
#
# Supabase's Postgres writes, for every column, a line like
#   ALTER TABLE ONLY auth.users ALTER COLUMN id SET (pg_attver=25354408);
# `pg_attver` exists only on Supabase servers; a regular Postgres 17 rejects it with
# `unrecognized parameter "pg_attver"`. Only lines that match this shape exactly are removed:
# every other line, including any other ALTER TABLE, passes through unchanged.
# Note: a data row inside a COPY block that is character for character identical to the pattern
# would be deleted too. That is not realistic, and the row-count comparison in restore_check.sh
# would catch it.
set -euo pipefail
exec sed -E '/^ALTER TABLE ONLY [^[:space:]]+ ALTER COLUMN [^[:space:]]+ SET \(pg_attver=[0-9]+\);$/d'
