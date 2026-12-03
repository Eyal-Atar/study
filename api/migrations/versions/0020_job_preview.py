"""A draft plan on the job row: app.jobs.preview and preview_expected (S59)

Explicit SQL, written by hand.

While the worker still analyses the exams, it can publish a draft of the first days (S59
phase B). The draft lives on the job row, which the worker already writes as the schema
owner and the browser already reads every two seconds.

- `jobs.preview jsonb`: the draft, NULL when there is none. `jobs_preview_size` demands a
  JSON object of at most 32 KB (pg_column_size), so a bug in the worker cannot grow a row
  without limit. The shape inside (`v`, `days`, `blocks`) is the worker's job, not the
  database's. It holds task titles, which are user content; RLS on app.jobs already limits
  the row to its owner.
- `jobs.preview_expected boolean NOT NULL DEFAULT false`: the server decides whether a
  draft will come at all (the exam is far enough away), and the browser reads the answer
  instead of repeating the rule. A constant default fills the existing rows without an
  UPDATE (a metadata-only change in Postgres 11 and later); `preview` is nullable with no
  default, also metadata only.

No GRANT: `authenticated` has SELECT on all of app.jobs and INSERT only on
(user_id, kind, payload) (0005), so it reads both columns and cannot write either. No new
table, so no new RLS.

The downgrade drops the constraint and the two columns. The downgrade is blocked in
production (STUDYFLOW_ENV=production, migrations/env.py).
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE app.jobs ADD COLUMN preview jsonb")
    op.execute("ALTER TABLE app.jobs ADD COLUMN preview_expected boolean NOT NULL DEFAULT false")
    op.execute(
        "ALTER TABLE app.jobs ADD CONSTRAINT jobs_preview_size CHECK ("
        "preview IS NULL OR (jsonb_typeof(preview) = 'object' "
        "AND pg_column_size(preview) <= 32768))"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE app.jobs DROP CONSTRAINT jobs_preview_size")
    op.execute("ALTER TABLE app.jobs DROP COLUMN preview_expected")
    op.execute("ALTER TABLE app.jobs DROP COLUMN preview")
