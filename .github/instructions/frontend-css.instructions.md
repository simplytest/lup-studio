---
name: Frontend CSS Guidelines
description: "Use when creating or changing frontend views, templates, components, or styles. Defines the shared CSS classes and prevents duplicate one-off styling."
applyTo: "src/frontend/**/*.{js,html,css}"
---

# Frontend CSS Guidelines

## Ziel

Frontend-Elemente gleicher Art sehen gleich aus und verwenden dieselben CSS-Klassen. CSS bleibt zentral und knapp; neue Views erfinden keine eigenen Varianten für dieselbe Komponente.

## Verbindliche Komponentenklassen

- Alle Aktionsbuttons verwenden `btn`, unabhängig von ihrer Aktion oder ihrem Ziel. Keine Klassen wie `btn-open-har`, `btn-import-js` oder `btn-save` und keine zusätzlichen Farbvarianten für gewöhnliche Aktionen. Tab-Steuerungen verwenden stattdessen `tab`.
- Alle Tab-Steuerungen verwenden `tab`, nicht zusätzlich `btn`.
- Alle Badges verwenden `badge`.
- Alle Text-, Auswahl- und Mehrzeilenfelder verwenden `field`.
- Wiederkehrende, visuell gerahmte Inhaltsbereiche verwenden `panel`.
- Für gemeinsame Zustände ausschließlich `is-active`, `is-disabled`, `is-success`, `is-warning` und `is-error` verwenden, sofern der Zustand visuell dargestellt werden muss.

Icons und Beschriftungen ändern nicht die Komponentenklasse. Ein icon-only Button bleibt `btn`; sein Inhalt und ein zugänglicher Name unterscheiden ihn.

## Arbeitsregeln

- Vor dem Hinzufügen einer Klasse zuerst `src/frontend/styles/main.css` nach einer passenden bestehenden Komponente durchsuchen und diese wiederverwenden.
- Neue Styles gehören in `src/frontend/styles/main.css`. Keine Inline-Styles und keine neuen Tailwind-Utility-Klassen in Templates.
- CSS-Klassen dienen dem Styling. JavaScript-Verhalten wird über IDs oder `data-*`-Attribute gebunden, nicht über Styling-Klassen.
- Keine Aktions-, View- oder Dateityp-spezifischen CSS-Klassen anlegen. Unterschiede über Inhalt, Attribute und gemeinsamen Zustand ausdrücken.
- Eine gemeinsame Komponente nur dann um eine Klasse erweitern, wenn sich Layout oder Interaktion tatsächlich unterscheidet und sich das nicht mit Inhalt oder Zustand abbilden lässt. Vorher bestehende Komponenten erweitern statt eine parallele Klasse anzulegen.
- Bei Änderungen an einer View die dort neu bearbeiteten Elemente auf diese Klassen umstellen. Keine großflächige Migration anderer Views beginnen, wenn sie nicht zum Auftrag gehört.