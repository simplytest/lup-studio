# Backlog & Spezifikation: Testdaten-Management Engine (`luprunner Data Subsystem`)

Dieses Dokument dient als zentrale, wachsende Anforderungssammlung und technische Spezifikation für das Testdaten-Management in `luprunner`. 

---

## 1. Import, Export & Quellen-Anbindung
* [ ] **Multi-Format Datei-Import:**
  * Import aus **CSV**, **TSV**, **Fixed-Position / Fixed-Width** (Spaltenstart- und Endpositionen).
  * Visuelle Feld- und Spaltenselektion vor dem eigentlichen Import (Mapping & Auslassen ungenutzter Spalten).
* [ ] **Export:** Selektiver Export gefilterter, partitionierter oder transformierter Datensätze in CSV/JSON.
* [ ] **SQL-Direktimport:**
  * Anbindung externer Relationaler Datenbanken (PostgreSQL, Oracle, Microsoft SQL Server, MySQL, SQLite).
  * Import via benutzerdefinierter SQL-Query direkt in den Master-Pool.
* [ ] **Manuelle Datenpflege & Zell-Editor:**
  * Web-basierte interaktive Datentabelle (Spreadsheet-Style).
  * Hinzufügen, Editieren und Löschen von Zeilen und Spalten auf Zellebene.

---

## 2. Spaltendefinition, Typisierung & Metadaten
* [ ] **Spalten-Typisierung:**
  * Unterstützte Typen: `STRING`, `INTEGER`, `DECIMAL`, `BOOLEAN`, `DATE`, `DATETIME`, `JSON`.
* [ ] **Constraints & Validierungsregeln:**
  * Maximale Feldlänge (`max_length`).
  * Eindeutigkeit (`unique` vs `not unique`).
  * Pflichtfeld-Prüfung (`nullable` / `not null`).
* [ ] **Automatische Schema-Erweiterung (Auto-Provisioning):**
  * Wird ein noch nicht existierender Spaltenname zur Laufzeit via API oder Skript (`put`) referenziert, legt das System automatisch eine Standard-Spalte mit Default-Werten an.

---

## 3. Virtuelle Spalten (Dynamische Funktions-Generatoren)
Virtuelle Spalten speichern keine statischen Daten im RAM/Redis, sondern berechnen Werte bei jedem Zugriff deterministisch oder zufällig:
* [ ] `Seq(start, stop, step, loop=true)`: Fortlaufende Zähler (z. B. Rechnungsnummern, Kundennummern).
* [ ] `Time()` / `Date(format)`: Aktuelle Zeitstempel oder Datumsangaben (z. B. ISO8601, RFC2822, UNIX-Epoch).
* [ ] `RandomInt(min, max)`: Zufallszahlen in einem definierten Wertebereich.
* [ ] `RandomString(length, charset)`: Zufallszeichenfolgen, Alphanumerika, Passwörter.
* [ ] `RandomChoice(list)`: Zufallsauswahl aus einer festen Werteliste.
* [ ] `UUID(version=4)`: Eindeutige Identifier.
* [ ] `Faker()` Integration: Optional für realistische synthetische Daten (Namen, IBANs, Adressen).

---

## 4. Spaltenbasierte Zugriffs-API & Virtuelle Zeilen
* [ ] **Selektiver Spaltenzugriff:**
  * Zugriff erfolgt über Spalten-Selektoren, z. B. `pool.get("email,tier,token")`.
  * Rückgabe erfolgt als typisierte Key-Value-Map bzw. JSON-Objekt.
* [ ] **Virtuelle Zeilen:**
  * Werden spezifische Spalten abgefragt, kombiniert die Engine die Werte zur Laufzeit zu einer virtuellen Zeile.
  * Ohne Spaltenangabe (`pool.get()`): Liefert alle im Pool definierten Spalten.
* [ ] **Asynchroner Spaltenlauf in Redis:**
  * Spalten können in Redis unabhängig voneinander als Ringpuffer/Listen geführt werden. Dadurch können Spaltenvektoren unterschiedlicher Längen asynchron zueinander rotieren.
* [ ] **Rotierender Lesezugriff (`get`):**
  * Liest Werte oben aus der Queue und hängt sie am Ende wieder an (Re-Queue / FIFO Ringpuffer).
* [ ] **Destruktiver Einmal-Konsum (`pop`):**
  * Liest und löscht die Werte permanent aus dem Puffer (z. B. für Einmal-Gutscheine, Transaktions-PINs).
* [ ] **Laufzeit-Schreibzugriff (`put`):**
  * `pool.put(column, value)`: Schreibt generierte Laufzeitergebnisse (z. B. erzeugte Buchungsnummern) zurück in den Pool.

---

## 5. Laufzeit-Puffer, Quoten & Multi-Agent Verteilung
* [ ] **Master-Redis zu Local-RAM-Redis Quoten:**
  * Atomare Aufteilung großer Pools auf die Agenten vor Start des Lasttests.
  * Verhinderung von Daten-Kollisionen bei parallelen Agenten ($50.000+$ VUs).
* [ ] **Latenzziel:**
  * Datenabrufzeit aus dem lokalen RAM-Redis für den k6-Runner $< 0{,}1\text{ ms}$.

---

## 6. Zukünftige Erweiterungen & Backlog (Hier ergänzen)
* [ ] *(Platzhalter für weitere Ideen: z. B. Daten-Maskierung / Anonymisierung bei Import)*
* [ ] *(Platzhalter für: Synchronisation von Abhängigkeiten zwischen zwei Pools, z. B. Parent-Child Beziehungen / Foreign Keys)*
* [ ] *(Platzhalter für: Checkpoint / Snapshot der Pool-Stände vor einem Testlauf zum einfachen Zurücksetzen)*
