/**
 * cluster_monitor.template.js
 * Barrel/Re-Export-Modul der Template-Funktionen des Lasttest-Clusters.
 */

export { SPEED_PRESETS, renderClusterSidebarTemplate } from './templates/cluster_sidebar.template.js';
export { renderAgentPropertiesPanel } from './templates/cluster_tree.template.js';
export { renderClusterMonitorTemplate } from './templates/cluster_main.template.js';
export { renderConsoleHistoryEntry, renderLogLines } from './templates/cluster_console.template.js';
