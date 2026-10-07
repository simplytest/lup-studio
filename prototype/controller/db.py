import sqlite3
import json
import uuid
from pathlib import Path
from typing import Dict, Any, List, Optional
from datetime import datetime

DB_FILE = Path(__file__).parent / "data" / "luprunner_dev.db"

def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    DB_FILE.parent.mkdir(parents=True, exist_ok=True)
    with get_db() as conn:
        cursor = conn.cursor()
        
        # 1. Projects Table
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS projects (
            project_id TEXT PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            description TEXT,
            global_config TEXT DEFAULT '{}',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        """)
        
        # 2. Project Scripts Table
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS project_scripts (
            script_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            name TEXT NOT NULL,
            folder TEXT DEFAULT '',
            content_js TEXT NOT NULL,
            script_options TEXT DEFAULT '{}',
            raw_har_content TEXT,
            version INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
            UNIQUE(project_id, folder, name)
        );
        """)
        try:
            cursor.execute("ALTER TABLE project_scripts ADD COLUMN folder TEXT DEFAULT ''")
        except Exception:
            pass

        # 2.1 Project Folders Table
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS project_folders (
            folder_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            name TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE,
            UNIQUE(project_id, name)
        );
        """)

        # 2.2 Project Releases Table (DB as Single Point of Truth for Execution)
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS project_releases (
            release_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            version TEXT NOT NULL,
            git_commit_hash TEXT,
            release_notes TEXT,
            snapshot_data TEXT NOT NULL,
            created_by TEXT DEFAULT 'Tester',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
        );
        """)

        # 3. Test Runs Table
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS test_runs (
            run_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            scenario_name TEXT NOT NULL,
            status TEXT NOT NULL,
            target_vus INTEGER NOT NULL,
            duration_seconds INTEGER NOT NULL,
            agent_count INTEGER DEFAULT 1,
            total_requests INTEGER DEFAULT 0,
            total_errors INTEGER DEFAULT 0,
            avg_latency_ms REAL DEFAULT 0.0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(project_id)
        );
        """)

        # 4. Data Pools Table
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS data_pools (
            pool_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            name TEXT NOT NULL,
            pool_type TEXT DEFAULT 'UNIQUE_CONSUME',
            total_records INTEGER DEFAULT 0,
            sample_data TEXT DEFAULT '[]',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
        );
        """)

        # 5. Project Backlog Table
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS project_backlog (
            item_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            status TEXT DEFAULT 'TODO', -- TODO, IN_PROGRESS, DONE
            category TEXT DEFAULT 'REQUIREMENT', -- REQUIREMENT, SCRIPT_ISSUE, NOTE
            priority TEXT DEFAULT 'MEDIUM', -- HIGH, MEDIUM, LOW
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
        );
        """)

        # Seed default project if empty
        cursor.execute("SELECT COUNT(*) FROM projects")
        if cursor.fetchone()[0] == 0:
            demo_project_id = str(uuid.uuid4())
            default_config = {
                "baseUrl": "https://httpbin.org",
                "defaultHeaders": {
                    "User-Agent": "luprunner-k6-agent/1.0",
                    "Accept": "application/json"
                },
                "env": {
                    "ENVIRONMENT": "staging",
                    "LOG_LEVEL": "debug"
                }
            }
            cursor.execute("""
                INSERT INTO projects (project_id, name, description, global_config)
                VALUES (?, ?, ?, ?)
            """, (demo_project_id, "E-Commerce Webshop", "Demo-Projekt mit Authentifizierung und Checkout", json.dumps(default_config)))
            
            # Seed default demo scripts
            demo_script_1 = """import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '10s',
  thresholds: {
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  // 1. Startseite aufrufen
  const res1 = http.get('https://httpbin.org/get?user=test_shopper');
  check(res1, {
    'status is 200': (r) => r.status === 200,
    'latency < 400ms': (r) => r.timings.duration < 400,
  });

  sleep(1);

  // 2. Artikel in den Warenkorb legen
  const payload = JSON.stringify({ itemId: 'sku_10293', quantity: 2 });
  const params = {
    headers: { 'Content-Type': 'application/json' },
  };

  const res2 = http.post('https://httpbin.org/post', payload, params);
  check(res2, {
    'cart added 200': (r) => r.status === 200,
    'sku verified': (r) => r.json().json.itemId === 'sku_10293',
  });

  sleep(1);
}
"""
            cursor.execute("""
                INSERT INTO project_scripts (script_id, project_id, name, content_js, script_options)
                VALUES (?, ?, ?, ?, ?)
            """, (str(uuid.uuid4()), demo_project_id, "checkout_flow.js", demo_script_1, json.dumps({"target_vus": 100, "duration": "5m"})))

            # Seed demo data pools
            sample_customers = [
                {"account_id": "ACC_10091", "email": "customer1@example.com", "tier": "GOLD", "token": "tok_live_8f7a9"},
                {"account_id": "ACC_10092", "email": "customer2@example.com", "tier": "SILVER", "token": "tok_live_4b2c1"},
                {"account_id": "ACC_10093", "email": "customer3@example.com", "tier": "PLATINUM", "token": "tok_live_9d1e3"},
                {"account_id": "ACC_10094", "email": "customer4@example.com", "tier": "BASIC", "token": "tok_live_3f5e2"},
                {"account_id": "ACC_10095", "email": "customer5@example.com", "tier": "GOLD", "token": "tok_live_7a8b9"}
            ]
            cursor.execute("""
                INSERT INTO data_pools (pool_id, project_id, name, pool_type, total_records, sample_data)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (str(uuid.uuid4()), demo_project_id, "customer_accounts.csv", "UNIQUE_CONSUME", 50000, json.dumps(sample_customers)))

            sample_vouchers = [
                {"voucher_code": "DISCOUNT_50_OFF", "category": "ELECTRONICS", "max_uses": 1},
                {"voucher_code": "SUMMER_SALE_2026", "category": "ALL", "max_uses": 1},
                {"voucher_code": "WELCOME_BONUS", "category": "NEW_USERS", "max_uses": 1}
            ]
            cursor.execute("""
                INSERT INTO data_pools (pool_id, project_id, name, pool_type, total_records, sample_data)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (str(uuid.uuid4()), demo_project_id, "promo_vouchers.csv", "UNIQUE_CONSUME", 25000, json.dumps(sample_vouchers)))

            # Seed demo backlog items
            backlog_items = [
                ("Warenkorb-CSRF Token korrelieren", "Token aus dem HTML Response extrahieren und an POST /checkout übergeben.", "IN_PROGRESS", "SCRIPT_ISSUE", "HIGH"),
                ("Gutscheincode-Validierung testen", "Prüfen ob promo_vouchers.csv bei 50k VUs ohne Kollision konsumiert werden.", "TODO", "REQUIREMENT", "HIGH"),
                ("Session-Timeout auf 15 Minuten prüfen", "Untersuchen wie k6 auf 401 Unauthorized reagiert bei langen Soak-Tests.", "TODO", "NOTE", "MEDIUM")
            ]
            for title, desc, stat, cat, prio in backlog_items:
                cursor.execute("""
                    INSERT INTO project_backlog (item_id, project_id, title, description, status, category, priority)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (str(uuid.uuid4()), demo_project_id, title, desc, stat, cat, prio))

        conn.commit()

init_db()
