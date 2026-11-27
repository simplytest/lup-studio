# QuickPizza – Anforderungskatalog / Stories

**System:** QuickPizza (https://quickpizza.grafana.com)
**Zweck:** Web-Anwendung zur Generierung neuer Pizza-Kombinationen inkl. Bewertung,
Zutatenkatalog und Nutzerverwaltung.
**Quelle:** quickpizza-openapi.yaml (OpenAPI 3.0.3)

---

## Epic 1: Pizza-Empfehlung (Kernfunktion)

### Story 1.1 – Zufällige Pizza empfangen
- **Als** Nutzer
- **möchte ich** mit einem Klick eine zufällige Pizza-Empfehlung erhalten,
- **damit ich** neue spannende Pizza-Kombinationen entdecke.
- **Akzeptanzkriterien:**
  - `POST /api/pizza` liefert ein Pizza-Objekt mit `name`, `dough`, `ingredients[]`, `tool`, `calories`, `vegetarian`.
  - Antwortstatus `200` bei Erfolg.
  - Jede Antwort enthält eine eindeutige Pizza-ID.
- **Testpriorität:** Hoch

### Story 1.2 – Pizza-Empfehlung mit Einschränkungen
- **Als** Nutzer mit diätetischen Wünschen
- **möchte ich** die Empfehlung einschränken (max. Kalorien/Scheibe, vegetarisch,
  ausgeschlossene Zutaten/Werkzeuge, minimale/maximale Anzahl an Belägen),
- **damit die** generierte Pizza meinen Präferenzen entspricht.
- **Akzeptanzkriterien:**
  - Request-Body `Restrictions` mit `maxCaloriesPerSlice`, `mustBeVegetarian`,
    `excludedIngredients[]`, `excludedTools[]`, `maxNumberOfToppings`, `minNumberOfToppings`.
  - Antwort hält sich an alle übergebenen Einschränkungen.
- **Testpriorität:** Hoch

### Story 1.3 – Bestimmte Pizza per ID abrufen
- **Als** Nutzer
- **möchte ich** eine zuvor generierte Pizza per ID erneut abrufen,
- **um** die Details nachzuschlagen.
- **Akzeptanzkriterien:**
  - `GET /api/pizza/{id}` liefert das Pizza-Objekt zur ID.
  - `404`, falls die Pizza-ID nicht existiert.
- **Testpriorität:** Mittel

---

## Epic 2: Kataloge (Zutaten, Teige, Werkzeuge)

### Story 2.1 – Teige auflisten
- **Als** Nutzer
- **möchte ich** alle verfügbaren Teigarten sehen,
- **um** die Optionen zu verstehen.
- **Akzeptanzkriterien:**
  - `GET /api/doughs` liefert Array mit `doughs[]` (`id`, `name`, `caloriesPerSlice`).
- **Testpriorität:** Mittel

### Story 2.2 – Zutaten nach Typ auflisten
- **Als** Nutzer
- **möchte ich** Zutaten nach Typ filtern (olive_oil, tomato, mozzarella, topping),
- **um** gezielt nach Zutaten zu suchen.
- **Akzeptanzkriterien:**
  - `GET /api/ingredients/{type}` liefert `ingredients[]`.
  - `400`, falls der Typ nicht im Enum liegt.
- **Testpriorität:** Mittel

### Story 2.3 – Werkzeuge auflisten
- **Als** Nutzer
- **möchte ich** alle verfügbaren Pizzawerkzeuge sehen.
- **Akzeptanzkriterien:**
  - `GET /api/tools` liefert Array von Werkzeugnamen.
- **Testpriorität:** Niedrig

---

## Epic 3: Bewertungen (Ratings)

### Story 3.1 – Pizza bewerten
- **Als** angemeldeter Nutzer
- **möchte ich** eine Pizza mit 1–5 Sternen bewerten,
- **um** Feedback zu geben.
- **Akzeptanzkriterien:**
  - `POST /api/ratings` mit `{stars, pizza_id}` erzeugt eine Bewertung (`201`).
  - Antwort enthält die neue Bewertung mit `id`, `stars`, `pizza_id`.
  - `401` ohne gültigen Token.
- **Testpriorität:** Hoch

### Story 3.2 – Meine Bewertungen ansehen
- **Als** angemeldeter Nutzer
- **möchte ich** alle meine Bewertungen sehen.
- **Akzeptanzkriterien:**
  - `GET /api/ratings` liefert `ratings[]` des aktuellen Nutzers.
  - `401` ohne Token.
- **Testpriorität:** Mittel

### Story 3.3 – Einzelne Bewertung ändern & löschen
- **Als** Nutzer
- **möchte ich** eine bestehende Bewertung aktualisieren oder löschen.
- **Akzeptanzkriterien:**
  - `PUT /api/ratings/{id}` (komplett), `PATCH /api/ratings/{id}` (teilweise).
  - `DELETE /api/ratings/{id}` liefert `204`.
  - `404`, falls die Bewertung nicht existiert.
- **Testpriorität:** Mittel

### Story 3.4 – Alle Bewertungen löschen
- **Als** Nutzer
- **möchte ich** alle meine Bewertungen auf einmal entfernen.
- **Akzeptanzkriterien:**
  - `DELETE /api/ratings` liefert `204`.
- **Testpriorität:** Niedrig

---

## Epic 4: Nutzer & Authentifizierung

### Story 4.1 – Registrieren
- **Als** Gast
- **möchte ich** ein Benutzerkonto anlegen,
- **um** Bewertungen abzugeben.
- **Akzeptanzkriterien:**
  - `POST /api/users` mit `{username, password}` erzeugt einen Nutzer (`201`).
  - Benutzername max. 32 Zeichen.
  - `400`, falls der Benutzername bereits existiert oder Pflichtfelder fehlen.
- **Testpriorität:** Hoch

### Story 4.2 – Anmelden (Token)
- **Als** registrierter Nutzer
- **möchte ich** mich anmelden und ein Auth-Token erhalten,
- **um** geschützte Endpunkte aufzurufen.
- **Akzeptanzkriterien:**
  - `POST /api/users/token/login` mit `{username, password}` liefert `{token}` (`200`).
  - `401` bei falschen Anmeldedaten.
- **Testpriorität:** Hoch

### Story 4.3 – Abmelden
- **Als** Nutzer
- **möchte ich** mein Token ungültig machen.
- **Akzeptanzkriterien:**
  - `POST /api/users/token/logout` liefert `200`.
- **Testpriorität:** Niedrig

### Story 4.4 – CSRF-Token abrufen
- **Als** Frontend
- **brauche ich** ein CSRF-Token für sichere Formular-Requests.
- **Akzeptanzkriterien:**
  - `POST /api/csrf-token` liefert ein CSRF-Token.
- **Testpriorität:** Mittel

---

## Epic 5: System & Gesundheit

### Story 5.1 – Health-Check
- **Als** Betreiber
- **möchte ich** prüfen, ob der Dienst läuft.
- **Akzeptanzkriterien:**
  - `GET /healthz` und `GET /ready` liefern `200`.
- **Testpriorität:** Mittel

### Story 5.2 – Metriken abrufen
- **Als** Betreiber
- **möchte ich** Prometheus-Metriken abfragen.
- **Akzeptanzkriterien:**
  - `GET /metrics` liefert Metriken im Prometheus-Format.
- **Testpriorität:** Niedrig

---

## Epic 6: HTTP-Test-Endpunkte (httpbin-ähnlich)

> Diese Endpunkte dienen dem Testen des Lasttest-Tools selbst (diverse HTTP-Methoden,
> Status-Codes, Header, Cookies, Delays).

### Story 6.1 – HTTP-Methoden abdecken
- **Als** Lastentwickler
- **möchte ich** GET/POST/PUT/PATCH/DELETE gegen Test-Endpunkte fahren,
- **um** alle Methoden im Lasttest abzubilden.
- **Betroffene Endpunkte:** `/api/get`, `/api/post`, `/api/put`, `/api/patch`, `/api/delete`
- **Testpriorität:** Hoch (für Tool-Validierung)

### Story 6.2 – Status-Codes simulieren
- **Als** Lastentwickler
- **möchte ich** gezielt HTTP-Status-Codes zurückgeben,
- **um** Fehlerpfade zu testen.
- **Akzeptanzkriterien:**
  - `GET /api/status/{status}` gibt den gewünschten Status zurück.
- **Testpriorität:** Mittel

### Story 6.3 – Verzögerung simulieren
- **Als** Lastentwickler
- **möchte ich** eine künstliche Latenz erzeugen.
- **Akzeptanzkriterien:**
  - `GET /api/delay/{delay}` wartet `delay` ms vor der Antwort.
- **Testpriorität:** Mittel

### Story 6.4 – Header, Cookies, Basic Auth
- **Als** Lastentwickler
- **möchte ich** Header-/Cookie-/Auth-Verhalten testen.
- **Betroffene Endpunkte:** `/api/headers`, `/api/cookies`, `/api/basic-auth/{user}/{pass}`
- **Testpriorität:** Niedrig

---

## Querverweise / Hinweise

- Authentifizierung: Alle Endpunkte außer Registrierung, Login, Health, Metriken
  und den Test-Endpunkten benötigen ein Bearer-Token (`authToken` Security Scheme).
- Basis-URL Produktion: `https://quickpizza.grafana.com`
- Vollständiger API-Vertrag: `quickpizza-openapi.json` (OpenAPI 3.0.3)
