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
import flowIfPlugin from './builtin/flow_if.plugin.js';
import flowStopPlugin from './builtin/flow_stop.plugin.js';

export function registerBuiltinPlugins() {
  pluginRegistry.register(transactionPlugin);
  pluginRegistry.register(httpRequestPlugin);
  pluginRegistry.register(thinkTimePlugin);
  pluginRegistry.register(dataFetchPlugin);
  pluginRegistry.register(dataReleasePlugin);
  pluginRegistry.register(flowIfPlugin);
  pluginRegistry.register(flowStopPlugin);
}
