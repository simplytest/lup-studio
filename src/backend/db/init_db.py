import sys
from pathlib import Path
from sqlalchemy import text

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent.parent.parent))

from src.backend.db.connection import engine, Base
from src.backend.db.planning_activity_migration import apply_planning_activity_migration
import src.backend.db.models  # Lädt alle Tabellenmodelle

def init_database():
    print("🔌 Verbinde mit PostgreSQL (Port 5434)...")
    Base.metadata.create_all(bind=engine)
    apply_planning_activity_migration(engine)
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ"))
        conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_workspace_path VARCHAR(2048)"))
        conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS trash_archive_path VARCHAR(2048)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_projects_deleted_at ON projects (deleted_at)"))
    print("✅ Alle PostgreSQL-Tabellen erfolgreich angelegt:")
    for table_name in Base.metadata.tables.keys():
        print(f"   - {table_name}")

if __name__ == "__main__":
    init_database()
