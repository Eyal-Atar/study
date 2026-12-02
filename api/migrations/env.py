import os
from collections.abc import Collection, Mapping
from logging.config import fileConfig
from pathlib import Path
from typing import Any

import psycopg
from alembic import context
from alembic.runtime.migration import MigrationContext, MigrationInfo
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, text

config = context.config

# The CLI shows the "Running upgrade" lines. When pytest passes the URL in, it owns logging
# (caplog), so leave it alone.
if config.config_file_name is not None and "database_url" not in config.attributes:
    fileConfig(config.config_file_name, disable_existing_loggers=False)


class _MigrationSettings(BaseSettings):
    # An environment variable wins over api/.env.
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    migration_database_url: str

    @field_validator("migration_database_url")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        # An empty string would make psycopg fall back to libpq defaults (PG* variables or
        # the local socket), i.e. possibly an unintended server.
        if not value.strip():
            raise ValueError("MIGRATION_DATABASE_URL must not be empty")
        return value


def _database_url() -> str:
    url = config.attributes.get("database_url")
    if url is None:
        url = _MigrationSettings().model_dump()["migration_database_url"]
    return str(url)


def _block_downgrade_in_production(
    ctx: MigrationContext,
    step: MigrationInfo,
    heads: Collection[Any],
    run_args: Mapping[str, Any],
) -> None:
    # A downgrade in production deletes data (dropped tables and columns), and 0001's
    # downgrade also revokes the roles' memberships on the whole cluster. Roll forward with a
    # new migration instead. The check runs per step inside the single migration transaction
    # (transaction_per_migration is False), so raising here rolls everything back and the
    # database stays as it was.
    if os.environ.get("STUDYFLOW_ENV") == "production" and not step.is_upgrade:
        raise RuntimeError(
            f"Migration downgrade is blocked in production (step {step.up_revision_id} -> "
            f"{step.down_revision_ids}); roll forward with a new migration"
        )


def run_migrations_online() -> None:
    # psycopg opens the connection itself, so the URL (postgresql://) or a key=value conninfo
    # string goes to it unchanged; SQLAlchemy only needs to know the driver.
    url = _database_url()
    engine = create_engine("postgresql+psycopg://", creator=lambda: psycopg.connect(url))
    try:
        with engine.connect() as connection:
            connection.execute(text("CREATE SCHEMA IF NOT EXISTS app"))
            connection.commit()
            context.configure(
                connection=connection,
                target_metadata=None,
                version_table_schema="app",
                on_version_apply=_block_downgrade_in_production,
            )
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


if context.is_offline_mode():
    raise RuntimeError("Offline mode is not supported: run migrations against a database")
run_migrations_online()
