import json
from typing import List, Dict, Any, Optional
from urllib.parse import urlparse


class BrowserScriptGenerator:
    """
    Wandelt aufgezeichnete DOM-Events (Klicks, Formular-Eingaben, Assertions, Navigationen)
    in ein sauberes, Playwright-kompatibles Grafana k6 Browser-Skript (k6/browser) um.
    """

    @staticmethod
    def generate_script(
        events: List[Dict[str, Any]],
        script_name: str = "user_flow.browser.js",
        target_url: str = "",
        vus: int = 1,
        iterations: int = 1
    ) -> str:
        safe_url = target_url or "https://example.com"
        if safe_url and not safe_url.startswith("http://") and not safe_url.startswith("https://"):
            safe_url = f"https://{safe_url}"

        # 1. Events nach Transaktionen gruppieren
        groups: Dict[str, List[Dict[str, Any]]] = {}
        first_nav_url = safe_url

        for evt in (events or []):
            etype = evt.get("type", "")
            payload = evt.get("payload") or {}
            tx = payload.get("transaction") or "01_Startseite"

            if etype == "navigation" and payload.get("url"):
                if not first_nav_url or first_nav_url == "https://example.com":
                    first_nav_url = payload.get("url")

            if tx not in groups:
                groups[tx] = []
            groups[tx].append(evt)

        # Fallback wenn keine Events erfasst wurden
        if not groups:
            groups["01_Startseite"] = [
                {
                    "type": "navigation",
                    "payload": {"url": first_nav_url}
                }
            ]

        # 2. Transaktions-Blöcke in k6/browser Syntax generieren
        group_code_blocks = []

        group_keys = list(groups.keys())
        recorded_sleeps: Dict[str, float] = {}
        for idx, tx_name in enumerate(group_keys):
            tx_events = groups[tx_name]
            recorded_sec = 1.0

            if idx < len(group_keys) - 1:
                next_tx_name = group_keys[idx + 1]
                next_tx_events = groups[next_tx_name]
                end_ts = tx_events[-1].get("timestamp")
                next_start_ts = next_tx_events[0].get("timestamp")
                if end_ts and next_start_ts and next_start_ts > end_ts:
                    diff = next_start_ts - end_ts
                    if diff > 10000:
                        diff = diff / 1000.0
                    recorded_sec = round(min(max(diff, 0.1), 60.0), 2)
            recorded_sleeps[tx_name] = recorded_sec

        for tx_name, tx_events in groups.items():
            tx_lines = [
                f"    // -----------------------------------------------------------------",
                f"    // Transaktion: {tx_name}",
                f"    // -----------------------------------------------------------------",
                f"    await group('{tx_name}', async () => {{"
            ]

            nav_done = False
            for evt in tx_events:
                etype = evt.get("type", "")
                payload = evt.get("payload") or {}

                if etype == "navigation":
                    url = payload.get("url") or first_nav_url
                    tx_lines.append(f"      await page.goto('{url}');")
                    tx_lines.append(f"      await page.waitForLoadState('networkidle');")
                    nav_done = True

                elif etype == "dom_input":
                    sel = payload.get("selector", "")
                    val = payload.get("value", "")
                    is_pw = payload.get("isPassword", False)
                    clean_sel = sel.replace("'", "\\'")

                    if clean_sel:
                        if is_pw:
                            tx_lines.append(f"      await page.locator('{clean_sel}').fill('{val}'); // Passwortfeld")
                        else:
                            clean_val = str(val).replace("'", "\\'")
                            tx_lines.append(f"      await page.locator('{clean_sel}').fill('{clean_val}');")

                elif etype == "dom_click":
                    sel = payload.get("selector", "")
                    txt = payload.get("text", "")
                    clean_sel = sel.replace("'", "\\'")

                    if clean_sel:
                        comment = f" // Klick auf '{txt[:30]}'" if txt else ""
                        tx_lines.append(f"      await page.locator('{clean_sel}').click();{comment}")

                elif etype == "assertion_add":
                    sel = payload.get("selector", "")
                    expected_text = payload.get("text", "")
                    clean_sel = sel.replace("'", "\\'")
                    clean_text = expected_text.replace("'", "\\'").strip()

                    if clean_sel:
                        tx_lines.append(f"      await page.waitForSelector('{clean_sel}', {{ state: 'visible', timeout: 5000 }});")
                        tx_lines.append(f"      const el_{len(tx_lines)} = page.locator('{clean_sel}');")
                        tx_lines.append(f"      check(page, {{")
                        tx_lines.append(f"        'Sichtbar ({clean_text or clean_sel})': async () => await el_{len(tx_lines)}.isVisible(),")
                        tx_lines.append(f"      }});")

                elif etype == "note_add":
                    note_txt = (payload.get("note") or "").strip()
                    if note_txt:
                        tx_lines.append(f"      // 💬 Notiz: {note_txt}")

            # Denkzeit des Nutzers
            group_sleep = recorded_sleeps.get(tx_name, 1.0)
            tx_lines.append(f"      // Denkzeit des Nutzers (Modus konfigurierbar in SLEEP_CONFIG)")
            tx_lines.append(f"      sleep(getSleepTime({group_sleep}));")
            tx_lines.append(f"    }});")
            tx_lines.append("")

            group_code_blocks.append("\n".join(tx_lines))

        all_groups_code = "\n".join(group_code_blocks)

        script = f"""// =====================================================================
// luprunner Studio – k6 Browser End-to-End Testskript ({script_name})
// Ziel-URL: {first_nav_url}
// Aufgezeichnete Benutzer-Events: {len(events)}
// Engine: Grafana k6 Browser API (Playwright-kompatibel)
// =====================================================================
import {{ browser }} from 'k6/browser';
import {{ check, group, sleep }} from 'k6';

export const options = {{
  scenarios: {{
    browser_scenario: {{
      executor: 'shared-iterations',
      vus: {vus},
      iterations: {iterations},
      options: {{
        browser: {{
          type: 'chromium',
        }},
      }},
    }},
  }},
  thresholds: {{
    checks: ['rate==1.0'],
    browser_web_vital_fcp: ['p(95)<2500'],
    browser_web_vital_lcp: ['p(95)<3000'],
  }},
}};

// =====================================================================
// DENKZEIT-STRATEGIE (THINK TIME)
// Modi:
//   - 'fixed'     : Feste Schlafdauer (z. B. fixedDuration: 1.0s)
//   - 'recorded'  : Bei der Aufzeichnung gemessene Zeitspanne
//   - 'random'    : Zufällige Denkzeit zwischen randomMin und randomMax
// =====================================================================
export const SLEEP_CONFIG = {{
  mode: 'fixed', // 'fixed' | 'recorded' | 'random'
  fixedDuration: 1.0,
  randomMin: 0.5,
  randomMax: 3.0,
  maxRecordedLimit: 15.0, // Schutz vor zu langen Pausen während der Aufzeichnung
}};

export function getSleepTime(recordedSeconds = 1.0) {{
  switch (SLEEP_CONFIG.mode) {{
    case 'recorded':
      return Math.min(Math.max(recordedSeconds || SLEEP_CONFIG.fixedDuration, 0.1), SLEEP_CONFIG.maxRecordedLimit);
    case 'random':
      return Number((SLEEP_CONFIG.randomMin + Math.random() * (SLEEP_CONFIG.randomMax - SLEEP_CONFIG.randomMin)).toFixed(2));
    case 'fixed':
    default:
      return SLEEP_CONFIG.fixedDuration;
  }}
}}

export default async function () {{
  const page = await browser.newPage();

  try {{
{all_groups_code}
  }} finally {{
    await page.close();
  }}
}}
"""
        return script
