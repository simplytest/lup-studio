# Technical Specification: Silk-Performer-Inspired Workload Definition & Engine Mapping

## 1. Philosophie & Kernprinzipien

Diese Spezifikation beschreibt das Lastmodellierungs- und Konfigurationsframework. Es trennt strikt zwischen:
- **Atomaren Testskripten:** Reine funktionale Abläufe (Login, Suche, Kauf) ohne harte Lastangaben.
- **Benutzergruppen (User Groups):** Bündelung von Skripten mit spezifischem Nutzerverhalten (Pacing, Think Times, Datapool-Queues).
- **Workload-Profilen:** Zeitabhängige Lastkurven (Ramp-Up, Haltezeit, Spikes, Ramp-Down).

---

## 2. Die zwei Konfigurationsmodi

### Modus 1: Standard Lasttesttypen (Global Envelope + Transaction Mix)
* **Konzept:** Eine globale VU-Hüllkurve steuert die Gesamtlast. Skripte werden prozentual aufgeteilt.
* **Typen:** Baseline (1 VU), Load Test (konstant), Stress Test (schrittweise Steigerung bis Sättigung), Spike Test (abrupte Spitzen).
* **Beispiel:** 1.000 Gesamt-VUs $\rightarrow$ 60 % Suche (600 VUs), 30 % Warenkorb (300 VUs), 10 % Checkout (100 VUs).

### Modus 2: Extended Multi-Track Profile (Fein granular)
* **Konzept:** Jede Benutzergruppe besitzt eine völlig eigenständige Zeitachse mit individuellem Start-Offset, eigenem Ramp-Up, Dauer und Spikes (analog zu Audiospuren in einer DAW).
* **Berechnung der Gesamtkapazität:**
  $$
  \text{TotalVUs}(t) = \sum_{k=1}^{N} \text{Group}_k(t)
  $$

---

## 3. Datenmodell: `workload_profile.json`

Dieses Datenmodell wird entweder im UI-Designer grafisch erzeugt oder als YAML/JSON verwaltet:

```json
{
  "workload_id": "profile-peak-season-2026",
  "mode": "extended",
  "total_duration_sec": 1800,
  "global_infrastructure": {
    "redis_url": "redis://redis-cluster.internal:6379/0",
    "central_influx_url": "http://influx-central.internal:8086",
    "central_influx_org": "performance",
    "central_influx_bucket": "load_metrics_central"
  },
  "user_groups": [
    {
      "group_name": "Standard_Shopper",
      "script_reference": "scripts/browse_catalog.js",
      "target_engine": "k6",
      "schedule": {
        "start_offset_sec": 0,
        "stages": [
          { "duration_sec": 180, "target_vus": 150 },
          { "duration_sec": 1200, "target_vus": 150 },
          { "duration_sec": 120, "target_vus": 0 }
        ]
      },
      "runtime_parameters": {
        "think_time_sec": 2.5,
        "redis_queue_key": "standard_user_pool",
        "browser_cache_enabled": true
      }
    },
    {
      "group_name": "Flash_Sale_Spike",
      "script_reference": "scripts/buy_deal.js",
      "target_engine": "k6",
      "schedule": {
        "start_offset_sec": 600,
        "stages": [
          { "duration_sec": 30, "target_vus": 500 },
          { "duration_sec": 180, "target_vus": 500 },
          { "duration_sec": 30, "target_vus": 0 }
        ]
      },
      "runtime_parameters": {
        "think_time_sec": 0.2,
        "redis_queue_key": "deal_accounts",
        "browser_cache_enabled": false
      }
    }
  ]
}
```

---

## 4. Engine-Mapping & Code-Transformation

Der Compiler übersetzt das neutrale Datenmodell dynamisch in die native Syntax der Ziel-Engine:

### 4.1 Transformation für Grafana k6
Jede Benutzergruppe wird auf ein unabhängiges Szenario in den `options` abgebildet:

```javascript
import { standardShopperFlow } from './scripts/browse_catalog.js';
import { flashSaleFlow } from './scripts/buy_deal.js';

export const options = {
  scenarios: {
    Standard_Shopper: {
      executor: 'ramping-vus',
      exec: 'runStandardShopper',
      startTime: '0s',
      stages: [
        { duration: '180s', target: 150 },
        { duration: '1200s', target: 150 },
        { duration: '120s', target: 0 },
      ],
      env: { THINK_TIME: '2.5', REDIS_QUEUE: 'standard_user_pool' },
    },
    Flash_Sale_Spike: {
      executor: 'ramping-vus',
      exec: 'runFlashSale',
      startTime: '600s',
      stages: [
        { duration: '30s', target: 500 },
        { duration: '180s', target: 500 },
        { duration: '30s', target: 0 },
      ],
      env: { THINK_TIME: '0.2', REDIS_QUEUE: 'deal_accounts' },
    },
  },
};

export function runStandardShopper() { standardShopperFlow(); }
export function runFlashSale() { flashSaleFlow(); }
```

### 4.2 Transformation für Apache JMeter
Jede Gruppe wird als eigenständige `<UltimateThreadGroup>` im Master-`.jmx`-Dokument instanziiert:
- `start_offset_sec` $\rightarrow$ `StartThreadsTime`
- `duration_sec` $\rightarrow$ `HoldThreadsForTime`
- Einbindung des neutralen Testskripts über `<IncludeController>` (zeigt auf atomare JMX-Fragmente).
- Testdaten-Anbindung via `jp@gc - Redis Data Set` Element.