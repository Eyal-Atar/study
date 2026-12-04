"""The personal pace on app.profiles and focused_minutes on app.blocks (S48)

Explicit SQL, written by hand.

- `profiles.pace_percent` (50-100) and `pace_measured_at`: the share of the planned core work
  the student really did over the last 14 study days, measured by the server at most once a
  week. Both are NULL until the first measurement, so a number nobody measured never looks
  like the student's own; `profiles_pace_measured_together` keeps the two in step.
- `profiles.preferred_window`: the window (morning, afternoon, evening, night) where the
  student finishes the largest share of what is planned, NULL until there is enough history.
- `blocks.focused_minutes` (1-600): the minutes the student really worked in a block, NULL
  when unknown.

The planner does not read any of these (S48 decision of 3.12.2026): they feed the exam
screen and the settings only. All four columns are nullable with no default, so adding them
needs no table rewrite; the CHECK constraints are verified against the existing rows (all
NULL) under a short lock, as docs/ops/production.md says. No GRANT: the columns inherit the table's
grants, and the application writes the pace as the owner of the connection it holds, never
from a request body. No new table, so no new RLS.

The downgrade drops the constraints and the four columns. The downgrade is blocked in
production (STUDYFLOW_ENV=production, migrations/env.py).
"""

from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE app.profiles "
        "ADD COLUMN pace_percent smallint NULL "
        "CONSTRAINT profiles_pace_percent_check CHECK (pace_percent BETWEEN 50 AND 100), "
        "ADD COLUMN pace_measured_at timestamptz NULL, "
        "ADD COLUMN preferred_window text NULL "
        "CONSTRAINT profiles_preferred_window_check "
        "CHECK (preferred_window IN ('morning', 'afternoon', 'evening', 'night')), "
        "ADD CONSTRAINT profiles_pace_measured_together "
        "CHECK ((pace_percent IS NULL) = (pace_measured_at IS NULL))"
    )
    op.execute(
        "ALTER TABLE app.blocks "
        "ADD COLUMN focused_minutes smallint NULL "
        "CONSTRAINT blocks_focused_minutes_check CHECK (focused_minutes BETWEEN 1 AND 600)"
    )


def downgrade() -> None:
    op.execute(
        "ALTER TABLE app.blocks DROP CONSTRAINT blocks_focused_minutes_check, "
        "DROP COLUMN focused_minutes"
    )
    op.execute(
        "ALTER TABLE app.profiles DROP CONSTRAINT profiles_pace_measured_together, "
        "DROP CONSTRAINT profiles_preferred_window_check, "
        "DROP CONSTRAINT profiles_pace_percent_check, "
        "DROP COLUMN preferred_window, DROP COLUMN pace_measured_at, DROP COLUMN pace_percent"
    )
