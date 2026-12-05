"""profiles.locale (W03)

Explicit SQL, written by hand.

- `profiles.locale`: the language the user chose, 'he' or 'en'. NULL means the user has not
  chosen a language yet, which is how the web app knows when to write the device's choice to
  the profile. Existing profiles get 'en', because the interface was English only.

No DEFAULT, so a new profile is born NULL. No GRANT and no new RLS: the column inherits the
table's grants and policies. The UPDATE touches every row of `profiles`, a small table, with
a short lock.

The downgrade drops the constraint and the column. The downgrade is blocked in production
(STUDYFLOW_ENV=production, migrations/env.py).
"""

from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE app.profiles "
        "ADD COLUMN locale text NULL, "
        "ADD CONSTRAINT profiles_locale_check CHECK (locale IN ('he', 'en'))"
    )
    op.execute("UPDATE app.profiles SET locale = 'en'")


def downgrade() -> None:
    op.execute("ALTER TABLE app.profiles DROP CONSTRAINT profiles_locale_check, DROP COLUMN locale")
