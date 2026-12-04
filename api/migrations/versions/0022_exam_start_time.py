"""exams.start_time and exams.exam_day_notified_at (S48)

Explicit SQL, written by hand.

- `exams.start_time`: the local start time of the exam, optional. With it the closure opens
  two hours after the start (at most 23:00); without it, at 19:00 (app.domain.closure).
- `exams.exam_day_notified_at`: when the exam-day morning reminder was claimed. The reminder
  (app/jobs/exam_day_notifications.py) reads it to skip an exam already reminded and writes
  it when it claims one; NULL until then.

Both columns are nullable with no default, so adding them needs no table rewrite and no
long lock, and no existing row changes. No GRANT: the columns inherit the table's grants. No
new table, so no new RLS.

The downgrade drops both columns. The downgrade is blocked in production
(STUDYFLOW_ENV=production, migrations/env.py).
"""

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE app.exams "
        "ADD COLUMN start_time time NULL, "
        "ADD COLUMN exam_day_notified_at timestamptz NULL"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE app.exams DROP COLUMN exam_day_notified_at, DROP COLUMN start_time")
