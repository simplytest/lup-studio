"""Versioned, idempotent schema migration for the planning activity report."""

from sqlalchemy import text


MIGRATION_ID = "20261127_planning_activity_audit"


def apply_planning_activity_migration(engine) -> None:
    """Create or upgrade the planning activity table and record this migration."""
    with engine.begin() as connection:
        connection.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version VARCHAR(128) PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    updated_by UUID REFERENCES users(id) ON DELETE SET NULL
                )
                """
            )
        )
        already_applied = connection.execute(
            text("SELECT 1 FROM schema_migrations WHERE version = :version"),
            {"version": MIGRATION_ID},
        ).first()
        if already_applied:
            return

        connection.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS planning_activity_events (
                    id UUID PRIMARY KEY,
                    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
                    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
                    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
                    event_type VARCHAR(64) NOT NULL,
                    summary TEXT NOT NULL,
                    details JSONB NOT NULL DEFAULT '{}'::jsonb,
                    at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                )
                """
            )
        )

        connection.execute(
            text(
                """
                ALTER TABLE planning_activity_events
                    ADD COLUMN IF NOT EXISTS created_by UUID
                        REFERENCES users(id) ON DELETE SET NULL,
                    ADD COLUMN IF NOT EXISTS updated_by UUID
                        REFERENCES users(id) ON DELETE SET NULL,
                    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
                    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ
                """
            )
        )
        connection.execute(
            text(
                """
                UPDATE planning_activity_events
                SET created_at = COALESCE(created_at, at, now()),
                    updated_at = COALESCE(updated_at, at, now()),
                    created_by = COALESCE(created_by, actor_id),
                    updated_by = COALESCE(updated_by, actor_id)
                WHERE created_at IS NULL
                   OR updated_at IS NULL
                   OR (created_by IS NULL AND actor_id IS NOT NULL)
                   OR (updated_by IS NULL AND actor_id IS NOT NULL)
                """
            )
        )
        connection.execute(
            text(
                """
                ALTER TABLE planning_activity_events
                    ALTER COLUMN created_at SET NOT NULL,
                    ALTER COLUMN updated_at SET NOT NULL
                """
            )
        )
        connection.execute(
            text(
                """
                CREATE INDEX IF NOT EXISTS idx_planning_activity_project_at
                    ON planning_activity_events (project_id, at)
                """
            )
        )
        connection.execute(
            text(
                """
                CREATE INDEX IF NOT EXISTS ix_planning_activity_events_actor_id
                    ON planning_activity_events (actor_id)
                """
            )
        )
        connection.execute(
            text(
                """
                CREATE INDEX IF NOT EXISTS ix_planning_activity_events_event_type
                    ON planning_activity_events (event_type)
                """
            )
        )
        connection.execute(
            text(
                """
                INSERT INTO schema_migrations (version)
                VALUES (:version)
                ON CONFLICT (version) DO NOTHING
                """
            ),
            {"version": MIGRATION_ID},
        )
