/**
 * index.js
 * Zentraler Einstiegspunkt für die Builtin-Plugins des Flow Studios.
 * Registriert alle Kern-Plugins in der globalen Plugin-Registry.
 */

import { pluginRegistry } from './plugin_registry.js';

import transactionPlugin from './builtin/transaction.plugin.js';
import httpRequestPlugin from './builtin/http_request.plugin.js';
import thinkTimePlugin from './builtin/think_time.plugin.js';
import dataFetchPlugin from './builtin/data_fetch.plugin.js';
import dataReleasePlugin from './builtin/data_release.plugin.js';
import flowStartPlugin from './builtin/flow_start.plugin.js';
import flowStopPlugin from './builtin/flow_stop.plugin.js';
import flowIfPlugin from './builtin/flow_if.plugin.js';
import notePlugin from './builtin/note.plugin.js';
import extractorJsonPlugin from './builtin/extractor_json.plugin.js';
import extractorRegexPlugin from './builtin/extractor_regex.plugin.js';
import checkStatusPlugin from './builtin/check_status.plugin.js';
import checkDurationPlugin from './builtin/check_duration.plugin.js';
import checkBodyPlugin from './builtin/check_body.plugin.js';

export function registerBuiltinPlugins() {
  // Ablaufsteuerung & Dokumentation (Start / Stop / If / Transaktion / Notiz)
  pluginRegistry.register(flowStartPlugin);
  pluginRegistry.register(flowStopPlugin);
  pluginRegistry.register(flowIfPlugin);
  pluginRegistry.register(transactionPlugin);
  pluginRegistry.register(notePlugin);

  // HTTP: Einheitlicher All-in-One HTTP-Request Baustein
  pluginRegistry.register(httpRequestPlugin);

  // Tools & Satelliten: Extraktoren & Validatoren
  pluginRegistry.register(extractorJsonPlugin);
  pluginRegistry.register(extractorRegexPlugin);
  pluginRegistry.register(checkStatusPlugin);
  pluginRegistry.register(checkDurationPlugin);
  pluginRegistry.register(checkBodyPlugin);

  // Abwärtskompatibilität für alte Flow-Modelle (GET, POST, PUT, DELETE, PATCH)
  const legacyMethods = ['get', 'post', 'put', 'delete', 'patch'];
  for (const m of legacyMethods) {
    pluginRegistry.register({
      ...httpRequestPlugin,
      type: `http.${m}`,
      title: `${m.toUpperCase()} Request`,
      category: '_compat', // Versteckt in der Palette, nur HTTP Request sichtbar
      defaults: () => ({
        ...httpRequestPlugin.defaults(),
        method: m.toUpperCase()
      })
    });
  }

  // Denkzeiten & Daten
  pluginRegistry.register(thinkTimePlugin);
  pluginRegistry.register(dataFetchPlugin);
  pluginRegistry.register(dataReleasePlugin);
}
