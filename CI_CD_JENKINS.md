# CI/CD & Jenkins Integration für luprunner

luprunner unterstützt das automatisierte, nicht-interaktive Anstoßen von Lasttest-Läufen direkt aus CI/CD-Pipelines wie **Jenkins**, **GitLab CI** oder **GitHub Actions**.

---

## 1. Funktionsweise

1. **Konfigurationsdatei (`luprun.json`):**
   Das Repository oder das Projekt enthält eine versionierte `luprun.json`, die Skript, Lastprofil (VUs, Dauer), Umgebungs-Variablen und SLA-Schwellenwerte definiert.
2. **CLI / API-Trigger:**
   Jenkins ruft das mitgelieferte CLI-Tool `./bin/luprun-ci` oder direkt die REST-API `POST /api/v1/ci/run` mit einem API-Key auf.
3. **Ausführung & SLA-Bewertung:**
   Der luprunner Controller führt den Lasttest entweder lokal oder auf den registrierten Docker-Agenten aus. Nach Testende werden die SLAs (z. B. `p95 < 500ms`, `error_rate <= 1%`) automatisiert geprüft.
4. **JUnit-XML Report & Exit Code:**
   * Bei Erfolg (alle SLAs erfüllt): Exit Code `0`.
   * Bei SLA-Verletzung: Exit Code `1` (Pipeline bricht ab).
   * Ein standardkonformer JUnit-XML-Bericht (`junit_report.xml`) wird generiert und von Jenkins per `junit '**/junit_report.xml'` visualisiert.

---

## 2. Struktur der `luprun.json`

```json
{
  "version": "1.0",
  "name": "Checkout Lasttest Regression",
  "project": "E-Commerce",
  "script": "tests/checkout.js",
  "engine": "k6",
  "execution_mode": "local",
  "load_profile": {
    "vus": 50,
    "duration": "2m",
    "ramp_up": "15s"
  },
  "cluster": {
    "enabled": false,
    "agents_count": 1
  },
  "slas": [
    {
      "metric": "http_req_duration_p95",
      "operator": "<",
      "threshold": 500,
      "unit": "ms"
    },
    {
      "metric": "error_rate",
      "operator": "<=",
      "threshold": 1.0,
      "unit": "%"
    }
  ],
  "env": {
    "TARGET_URL": "https://staging.internal.app"
  }
}
```

---

## 3. Jenkins Declarative Pipeline Beispiel

In Jenkins wird das Secret `luprunner-ci-api-token` als Secret Text hinterlegt:

```groovy
pipeline {
    agent any

    environment {
        LUPRUNNER_CONTROLLER_URL = 'http://luprunner-controller:8000'
        LUPRUNNER_CI_API_KEY     = credentials('luprunner-ci-api-token')
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Luprun Lasttest Ausführung') {
            steps {
                sh """
                    ./bin/luprun-ci \\
                        --config luprun.json \\
                        --controller "\${LUPRUNNER_CONTROLLER_URL}" \\
                        --api-key "\${LUPRUNNER_CI_API_KEY}" \\
                        --junit-out target/test-results/junit.xml
                """
            }
        }
    }

    post {
        always {
            junit allowEmptyResults: true, testResults: 'target/test-results/*.xml'
        }
    }
}
```

---

## 4. Direkter API-Aufruf (cURL Fallback)

Falls kein Python auf dem Jenkins-Build-Agenten vorhanden ist, kann der Lauf direkt per `curl` ausgelöst werden:

```bash
# Test synchron ausführen und auf Fertigstellung warten
curl -X POST "http://<controller-ip>:8000/api/v1/ci/run" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: <api-key>" \
  -d '{
    "config": {
      "project": "Demo",
      "script": "tests/demo.js",
      "load_profile": { "vus": 10, "duration": "30s" }
    },
    "wait": true
  }'
```
