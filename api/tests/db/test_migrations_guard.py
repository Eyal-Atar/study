from collections.abc import Iterator

import psycopg
import pytest
from alembic import command
from alembic.script import ScriptDirectory

from tests.db.support import admin_database_url, alembic_config, create_database, drop_database

GUARD_DB = "studyflow_migrations_guard_test"


@pytest.fixture
def guard_url() -> Iterator[str]:
    admin_url = admin_database_url()
    url = create_database(admin_url, GUARD_DB)
    try:
        yield url
    finally:
        drop_database(admin_url, GUARD_DB)


def _state(url: str) -> tuple[list[tuple[str]], int, bool]:
    with psycopg.connect(url, autocommit=True) as conn:
        versions = conn.execute("SELECT version_num FROM app.alembic_version").fetchall()
        tables = conn.execute(
            "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'app'"
        ).fetchone()
        usage = conn.execute(
            "SELECT has_schema_privilege('authenticated', 'app', 'USAGE')"
        ).fetchone()
        assert tables is not None and usage is not None
        return versions, tables[0], usage[0]


def test_downgrade_is_blocked_in_production(
    guard_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("STUDYFLOW_ENV", raising=False)
    config = alembic_config(guard_url)
    head = ScriptDirectory.from_config(config).get_current_head()
    command.upgrade(config, "head")
    before = _state(guard_url)
    assert before[0] == [(head,)]

    monkeypatch.setenv("STUDYFLOW_ENV", "production")
    with pytest.raises(Exception, match="downgrade is blocked in production"):
        command.downgrade(config, "-1")

    assert _state(guard_url) == before


def test_upgrade_works_in_production(guard_url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDYFLOW_ENV", "production")
    config = alembic_config(guard_url)
    head = ScriptDirectory.from_config(config).get_current_head()
    command.upgrade(config, "head")
    assert _state(guard_url)[0] == [(head,)]


def test_downgrade_works_in_development(guard_url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDYFLOW_ENV", "development")
    config = alembic_config(guard_url)
    command.upgrade(config, "head")
    command.downgrade(config, "-1")
    command.upgrade(config, "head")
