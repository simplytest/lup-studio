/**
 * plugin_registry.js
 * Verwaltet alle registrierten Flow-Plugins (Builtin, Projekt, Global).
 * Bietet Paletten-Gruppierung, Lookup und Validierung.
 */

class PluginRegistry {
  constructor() {
    this._plugins = new Map();
    this._listeners = new Set();
  }

  /**
   * Registriert ein neues Plugin
   */
  register(plugin) {
    if (!plugin || !plugin.type) {
      throw new Error('Ungültiges Plugin übergeben.');
    }
    if (this._plugins.has(plugin.type)) {
      console.warn(`Plugin '${plugin.type}' existiert bereits und wird überschrieben.`);
    }
    this._plugins.set(plugin.type, plugin);
    this._notify();
    return plugin;
  }

  /**
   * Liefert ein Plugin anhand seines Typs
   */
  get(type) {
    return this._plugins.get(type) || null;
  }

  /**
   * Prüft, ob ein Plugin existiert
   */
  has(type) {
    return this._plugins.has(type);
  }

  /**
   * Liefert alle registrierten Plugins als Array
   */
  getAll() {
    return Array.from(this._plugins.values());
  }

  /**
   * Liefert alle Plugins gruppiert nach Kategorien für die visuelle Tool-Palette
   */
  getPaletteCategories() {
    const categories = [
      { id: 'flow', title: 'Ablaufsteuerung & Blöcke', icon: 'git-branch', items: [] },
      { id: 'request', title: 'HTTP & Protokolle', icon: 'globe', items: [] },
      { id: 'data', title: 'Testdaten & Variablen', icon: 'database', items: [] },
      { id: 'timing', title: 'Denkzeit & Synchronisation', icon: 'clock', items: [] },
      { id: 'check', title: 'Prüfungen & Assertions', icon: 'check-circle', items: [] },
      { id: 'code', title: 'Code & Debug', icon: 'terminal', items: [] }
    ];

    const catMap = new Map(categories.map(c => [c.id, c]));

    for (const plugin of this._plugins.values()) {
      const cat = catMap.get(plugin.category);
      if (cat) {
        cat.items.push({
          type: plugin.type,
          title: plugin.title,
          description: plugin.description,
          icon: plugin.icon,
          kind: plugin.kind
        });
      }
    }

    return categories.filter(c => c.items.length > 0);
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _notify() {
    for (const listener of this._listeners) {
      try {
        listener(this.getAll());
      } catch (err) {
        console.error('Fehler in Plugin-Registry Listener:', err);
      }
    }
  }
}

export const pluginRegistry = new PluginRegistry();
