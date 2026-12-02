"""The planner's phases and layers: task kinds, source, gap and optional, block why (S47)

Explicit SQL, written by hand.

The domain already knows what the database does not (S47 branch A): two more task kinds
(`recall`, `final_review`), a task source for tasks the planner creates (`plan`),
`Task.gap_days`, `Task.optional` and `PlannedBlock.why`. This migration adds them. There
is no new table: app.tasks and app.blocks already have RLS (0002).

- `tasks_kind_valid` and `tasks_source_valid` are replaced by the same lists with the new
  values. A CHECK cannot be altered, so each is dropped and added again; the existing rows
  all satisfy the wider lists.
- `tasks.gap_days smallint NOT NULL DEFAULT 0`, with `tasks_gap_days_range` (0 to 60): the
  minimum calendar days after the task's dependency. A constant default fills the existing
  rows without an UPDATE (a metadata-only change in Postgres 11 and later).
- `tasks.optional boolean NOT NULL DEFAULT false`: a task of the optional layer.
- `blocks.why jsonb`: why the planner put the block there. NULL for every existing block.
  `blocks_why_shape` demands a JSON object with a `code` key; the database does not check
  the code values or the numbers next to it, that is the domain's job.

No GRANT: 0002 gives `authenticated` privileges on the whole of app.tasks and app.blocks,
and no later migration narrowed them to columns (0004 narrows only plan_versions), so the
new columns are covered. No change to xp_events: XP depends only on focus and minutes.

The downgrade deletes first the tasks the old CHECKs would refuse: kinds `recall` and
`final_review` and source `plan` (their blocks go with them, ON DELETE CASCADE, and a task
that depended on one gets depends_on_task_id = NULL). That includes the general review of
a second sitting (`final_review` with source 'ai'). Then it drops the new constraints and
columns and restores the two CHECKs of 0002. The downgrade is blocked in production
(STUDYFLOW_ENV=production, migrations/env.py).
"""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE app.tasks DROP CONSTRAINT tasks_kind_valid")
    op.execute(
        "ALTER TABLE app.tasks ADD CONSTRAINT tasks_kind_valid CHECK ("
        "kind IN ('learn', 'practice', 'review', 'simulation', 'simulation_review', 'custom', "
        "'recall', 'final_review'))"
    )
    op.execute("ALTER TABLE app.tasks DROP CONSTRAINT tasks_source_valid")
    op.execute(
        "ALTER TABLE app.tasks ADD CONSTRAINT tasks_source_valid "
        "CHECK (source IN ('ai', 'user', 'plan'))"
    )
    op.execute(
        "ALTER TABLE app.tasks "
        "ADD COLUMN gap_days smallint NOT NULL DEFAULT 0, "
        "ADD COLUMN optional boolean NOT NULL DEFAULT false, "
        "ADD CONSTRAINT tasks_gap_days_range CHECK (gap_days BETWEEN 0 AND 60)"
    )
    op.execute(
        "ALTER TABLE app.blocks "
        "ADD COLUMN why jsonb, "
        "ADD CONSTRAINT blocks_why_shape "
        "CHECK (why IS NULL OR (jsonb_typeof(why) = 'object' AND why ? 'code'))"
    )


def downgrade() -> None:
    op.execute("DELETE FROM app.tasks WHERE kind IN ('recall', 'final_review') OR source = 'plan'")
    op.execute("ALTER TABLE app.blocks DROP CONSTRAINT blocks_why_shape")
    op.execute("ALTER TABLE app.blocks DROP COLUMN why")
    op.execute("ALTER TABLE app.tasks DROP CONSTRAINT tasks_gap_days_range")
    op.execute("ALTER TABLE app.tasks DROP COLUMN optional")
    op.execute("ALTER TABLE app.tasks DROP COLUMN gap_days")
    op.execute("ALTER TABLE app.tasks DROP CONSTRAINT tasks_source_valid")
    op.execute(
        "ALTER TABLE app.tasks ADD CONSTRAINT tasks_source_valid CHECK (source IN ('ai', 'user'))"
    )
    op.execute("ALTER TABLE app.tasks DROP CONSTRAINT tasks_kind_valid")
    op.execute(
        "ALTER TABLE app.tasks ADD CONSTRAINT tasks_kind_valid CHECK ("
        "kind IN ('learn', 'practice', 'review', 'simulation', 'simulation_review', 'custom'))"
    )
