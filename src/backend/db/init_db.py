import sys
from pathlib import Path

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent.parent.parent))

from src.backend.db.connection import engine, Base
import src.backend.db.models  # Lädt alle Tabellenmodelle

def init_database():
    print("🔌 Verbinde mit PostgreSQL (Port 5434)...")
    Base.metadata.create_all(bind=engine)
    print("✅ Alle PostgreSQL-Tabellen erfolgreich angelegt:")
    for table_name in Base.metadata.tables.keys():
        print(f"   - {table_name}")

if __name__ == "__main__":
    init_database()
