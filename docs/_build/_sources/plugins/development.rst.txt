Plugin-Entwicklung
==================

Das Flow Studio von luprunner ist vollständig plugin-basiert. Jeder Node-Typ
(HTTP-Request, Denkzeit, Transaktion, Check, ...) ist ein Plugin, das über
eine zentrale Registry registriert wird. Diese Anleitung zeigt, wie du eigene
Plugins erstellst.

Überblick
---------

.. list-table::
   :header-rows: 1

   * - Datei
     - Zweck
   * - ``src/shared/flow/plugins/plugin_api.js``
     - Plugin-Vertrag (``definePlugin``, ``PLUGIN_API_VERSION``)
   * - ``src/shared/flow/plugins/plugin_registry.js``
     - Registry (``pluginRegistry.register/get/getAll``)
   * - ``src/shared/flow/plugins/builtin/*.plugin.js``
     - Mitgelieferte Builtin-Plugins (Beispiele)
   * - ``src/shared/flow/plugins/index.js``
     - Registriert alle Builtin-Plugins

Plugin-Struktur
---------------

Jedes Plugin ist ein Objekt, das über ``definePlugin()`` validiert und
eingefroren wird. **Pflichtfelder:**

.. code-block:: javascript

   import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

   export default definePlugin({
     apiVersion: PLUGIN_API_VERSION,  // muss 1 sein
     type: 'mein.plugin',             // eindeutiger Typ (dot-notation)
     version: '1.0.0',
     category: 'flow',                // Paletten-Kategorie
     kind: 'step',                    // step | container | attachment | tool
     title: 'Mein Plugin',
     icon: 'zap',                     // Lucide-Icon-Name
     configSchema: { ... },           // JSON-Schema der Konfiguration
     compileK6(node, ctx) { ... }    // k6-Code generieren
   });

Kategorien (Paletten-Gruppen)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

+----------+----------------------------------+
| Kategorie| Bedeutung                        |
+==========+==================================+
| ``flow`` | Ablaufsteuerung & Blöcke        |
+----------+----------------------------------+
| ``request``| HTTP & Protokolle              |
+----------+----------------------------------+
| ``check``| Prüfungen & Assertions           |
+----------+----------------------------------+
| ``tools``| Tools & Extraktoren              |
+----------+----------------------------------+
| ``data`` | Testdaten & Variablen            |
+----------+----------------------------------+
| ``timing``| Denkzeit & Synchronisation     |
+----------+----------------------------------+
| ``general``| Dokumentation & Notizen        |
+----------+----------------------------------+
| ``code`` | Code & Debug                     |
+----------+----------------------------------+

Plugin-Arten (``kind``)
~~~~~~~~~~~~~~~~~~~~~~~

+---------------+--------------------------------------------------+
| Art           | Beschreibung                                     |
+===============+==================================================+
| ``step``      | Einfacher Schritt (z. B. HTTP-Request, Denkzeit) |
+---------------+--------------------------------------------------+
| ``container`` | Behält Kinder in Slots (z. B. Transaktion, If)  |
+---------------+--------------------------------------------------+
| ``attachment``| Hängt an einem anderen Node (z. B. Checks)      |
+---------------+--------------------------------------------------+
| ``tool``      | Werkzeug ohne direkte Code-Ausgabe              |
+---------------+--------------------------------------------------+

Optionale Felder
~~~~~~~~~~~~~~~~

.. code-block:: javascript

   {
     // Liefert Standardwerte für neue Nodes
     defaults: () => ({ mode: 'fixed', fixed_ms: 1000 }),

     // Anzeige-Zusammenfassung in der Node-Card
     summary: (config) => ({
       title: 'Denkzeit',
       badges: [{ icon: 'clock', label: '1.0 s' }]
     }),

     // Validierung der Konfiguration → [] oder [{severity, field, message}]
     validate: (config) => {
       if (config.fixed_ms < 0) {
         return [{ severity: 'error', field: 'fixed_ms', message: 'Muss ≥ 0 sein.' }];
       }
       return [];
     },

     // Variablen, die dieser Node erzeugt (für Lineage-Validierung)
     produces: (config) => [config.output_var],

     // Slots (nur bei kind: 'container')
     slots: [{ id: 'body', label: 'Inhalt' }]
   }

Der Compile-Context (``ctx``)
-----------------------------

Die ``compileK6(node, ctx)``-Methode generiert k6-Code über den Context:

.. list-table::
   :header-rows: 1

   * - Methode
     - Beschreibung
     - Beispiel
   * - ``ctx.line(code)``
     - Eine Zeile Code (mit Einrückung)
     - ``ctx.line('console.log("hi");')``
   * - ``ctx.block(header, fn, footer)``
     - Block mit Header, eingerücktem Body und Footer
     | ``ctx.block('if (x) {', () => ctx.line('y();'), '}')``
   * - ``ctx.slot(slotName)``
     | Kinder-Nodes eines
       Container-Slots rendern
     | ``ctx.slot('body')``
   * - ``ctx.runtime(name)``
     - Runtime-Funktion referenzieren
     - ``ctx.runtime('think')``

Beispiel 1: Einfaches Step-Plugin (Custom-Request-Header)
---------------------------------------------------------

Dieses Plugin setzt einen benutzerdefinierten Header für nachfolgende
Requests.

**Datei:** ``src/shared/flow/plugins/builtin/custom_header.plugin.js``

.. code-block:: javascript

   import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

   export default definePlugin({
     apiVersion: PLUGIN_API_VERSION,
     type: 'request.custom_header',
     version: '1.0.0',
     category: 'request',
     kind: 'step',
     title: 'Custom Header',
     description: 'Setzt einen benutzerdefinierten HTTP-Header für nachfolgende Requests.',
     icon: 'heading',

     configSchema: {
       type: 'object',
       properties: {
         name:  { type: 'string', title: 'Header-Name' },
         value: { type: 'string', title: 'Header-Wert' }
       },
       required: ['name']
     },

     defaults: () => ({
       name: 'X-Custom-Header',
       value: 'luprunner'
     }),

     summary: (c) => ({
       title: `Header: ${c.name || '?'}`,
       badges: [{ icon: 'heading', label: c.value || '' }]
     }),

     validate: (c) => {
       if (!c.name || c.name.trim().length === 0) {
         return [{ severity: 'error', field: 'name', message: 'Header-Name darf nicht leer sein.' }];
       }
       return [];
     },

     compileK6(node, ctx) {
       const { name, value } = node.config || {};
       ctx.line(`vars._headers = vars._headers || {};`);
       ctx.line(`vars._headers[${JSON.stringify(name)}] = ${JSON.stringify(value)};`);
     }
   });

Beispiel 2: Container-Plugin (Retry-Block)
------------------------------------------

Ein Container, der seine Kinder bei Fehlern wiederholt.

.. code-block:: javascript

   import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

   export default definePlugin({
     apiVersion: PLUGIN_API_VERSION,
     type: 'flow.retry',
     version: '1.0.0',
     category: 'flow',
     kind: 'container',
     title: 'Retry',
     description: 'Wiederholt die enthaltenen Schritte bei Fehlern.',
     icon: 'rotate-cw',

     slots: [
       { id: 'body', label: 'Wiederholter Block' }
     ],

     configSchema: {
       type: 'object',
       properties: {
         max_attempts: { type: 'integer', minimum: 1, title: 'Max. Versuche', default: 3 },
         delay_ms:     { type: 'integer', minimum: 0, title: 'Pause zwischen Versuchen (ms)' }
       }
     },

     defaults: () => ({ max_attempts: 3, delay_ms: 1000 }),

     summary: (c) => ({
       title: 'Retry',
       badges: [
         { icon: 'rotate-cw', label: `${c.max_attempts || 3}×` },
         { icon: 'clock', label: `${c.delay_ms || 0} ms` }
       ]
     }),

     compileK6(node, ctx) {
       const attempts = node.config?.max_attempts || 3;
       const delay = node.config?.delay_ms || 0;

       ctx.block(`for (let __attempt = 0; __attempt < ${attempts}; __attempt++) {`, () => {
         ctx.line(`try {`);
         ctx.indent++;
         ctx.slot('body');
         ctx.line(`break;`);
         ctx.indent--;
         ctx.block(`} catch (e) {`, () => {
           if (delay > 0) {
             ctx.line(`${ctx.runtime('think')}({ mode: 'fixed', fixed_ms: ${delay} });`);
           }
           ctx.line(`if (__attempt === ${attempts} - 1) throw e;`);
         }, `}`);
       }, `}`);
     }
   });

Plugin registrieren
-------------------

Füge dein Plugin in ``src/shared/flow/plugins/index.js`` hinzu:

.. code-block:: javascript

   import customHeaderPlugin from './builtin/custom_header.plugin.js';
   import retryPlugin from './builtin/flow_retry.plugin.js';

   export function registerBuiltinPlugins() {
     // ... bestehende Plugins ...
     pluginRegistry.register(customHeaderPlugin);
     pluginRegistry.register(retryPlugin);
   }

Nach der Registrierung steht das Plugin automatisch in der Flow-Studio-Palette
zur Verfügung und wird vom k6-Compiler verarbeitet.

Plugin im Test
--------------

Mit dem Node-Helfer ``tests/helpers/compile_flow.mjs`` kannst du dein Plugin
schnell testen:

.. code-block:: bash

   echo '{
     "meta": {"name": "Test"},
     "sections": {
       "action": [
         {"id": "n1", "type": "request.custom_header", "config": {"name": "X-Test", "value": "ok"}}
       ]
     }
   }' | node tests/helpers/compile_flow.mjs

Tipps & Best Practices
----------------------

#. **Eindeutige Typ-IDs** – Nutze ``domain.name``-Notation (z. B. ``request.custom_header``).
#. **Immer validieren** – Implementiere ``validate()`` für eine gute UX im Studio.
#. **Summary für Übersicht** – Eine gute ``summary()`` macht Nodes im Canvas lesbar.
#. **Runtime-Funktionen nutzen** – Für Denkzeiten, Pacing etc. nutze ``ctx.runtime('think')`` statt eigenen Implementierungen.
#. **Einrückung respektieren** – Nutze ``ctx.line()`` und ``ctx.block()`` statt roher Strings, damit die Einrückung stimmt.
