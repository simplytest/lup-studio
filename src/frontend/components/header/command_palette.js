/**
 * command_palette.js
 * Controller für die VS-Code-Style Befehlszeile & Schnellsuche (Quick Open).
 * Strikte Clean-Code-Trennung: Reiner Controller für State, Tastaturevents und Aktionen.
 */

import { renderCommandPaletteTemplate } from './command_palette.template.js';

export const PALETTE_CATEGORIES = [
  { id: 'script', prefix: ':s', name: 'Skripte', description: 'Lasttest-Skripte im Projekt (:s oder :script)', icon: 'file-code-2' },
  { id: 'agent', prefix: ':a', name: 'Agenten', description: 'Cluster-Agenten & Gruppen (:a oder :agent)', icon: 'server' },
  { id: 'task', prefix: ':t', name: 'Tasks', description: 'Backlog-Aufgaben & SLAs (:t oder :task)', icon: 'check-square' },
  { id: 'view', prefix: ':v', name: 'Ansichten', description: 'Zu einer Ansicht springen (:v oder :view)', icon: 'layout' },
  { id: 'cmd', prefix: ':c', name: 'Befehle', description: 'LuP Studio Aktionen ausführen (:c oder >)', icon: 'zap' }
];

export class CommandPalette {
  constructor({
    dataProvider = () => ({}),
    onSelectScript = null,
    onSelectAgent = null,
    onSelectGroup = null,
    onSelectTask = null,
    onSelectView = null,
    onExecuteCommand = null
  } = {}) {
    this.dataProvider = dataProvider;
    this.onSelectScript = onSelectScript;
    this.onSelectAgent = onSelectAgent;
    this.onSelectGroup = onSelectGroup;
    this.onSelectTask = onSelectTask;
    this.onSelectView = onSelectView;
    this.onExecuteCommand = onExecuteCommand;

    this.isOpen = false;
    this.query = '';
    this.activeCategory = null; // null oder ein Category-Objekt
    this.selectedIndex = 0;
    this.filteredResults = [];

    this.container = null;
    this.ensureContainer();
    this.bindGlobalKeyboard();
  }

  ensureContainer() {
    let el = document.getElementById('command-palette-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'command-palette-root';
      document.body.appendChild(el);
    }
    this.container = el;
  }

  bindGlobalKeyboard() {
    window.addEventListener('keydown', (e) => {
      // ⌘P (Mac) oder Strg+P (Windows/Linux) öffnet die Palette
      if ((e.metaKey || e.ctrlKey) && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        e.stopPropagation();
        if (this.isOpen) {
          this.close();
        } else {
          this.open();
        }
        return;
      }

      // F1 oder ⌘⇧P öffnet Palette direkt mit Befehlen (:c)
      if (e.key === 'F1' || ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'p' || e.key === 'P'))) {
        e.preventDefault();
        e.stopPropagation();
        this.open(':c ');
        return;
      }

      if (!this.isOpen) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.selectNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.selectPrev();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.executeSelected();
      }
    });
  }

  open(initialQuery = '') {
    this.isOpen = true;
    this.query = initialQuery;
    this.selectedIndex = 0;
    this.parseCategoryFromQuery();
    this.updateResults();
    this.render();

    // Autofokus auf Input
    requestAnimationFrame(() => {
      const input = this.container?.querySelector('#command-palette-input');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    });
  }

  close() {
    this.isOpen = false;
    this.query = '';
    this.activeCategory = null;
    this.selectedIndex = 0;
    this.filteredResults = [];
    this.render();
  }

  parseCategoryFromQuery() {
    const raw = this.query.trim().toLowerCase();
    
    // Prüfe auf Prefix wie :s, :script, :a, :agent, :t, :task, :v, :view, :c, :cmd, >
    if (raw.startsWith(':s ') || raw.startsWith(':script ') || raw.startsWith('script:')) {
      this.activeCategory = PALETTE_CATEGORIES.find(c => c.id === 'script') || null;
      this.query = this.query.replace(/^(:s|:script|script:)\s*/i, '');
    } else if (raw.startsWith(':a ') || raw.startsWith(':agent ') || raw.startsWith('agent:')) {
      this.activeCategory = PALETTE_CATEGORIES.find(c => c.id === 'agent') || null;
      this.query = this.query.replace(/^(:a|:agent|agent:)\s*/i, '');
    } else if (raw.startsWith(':t ') || raw.startsWith(':task ') || raw.startsWith('task:') || raw.startsWith('backlog:')) {
      this.activeCategory = PALETTE_CATEGORIES.find(c => c.id === 'task') || null;
      this.query = this.query.replace(/^(:t|:task|task:|backlog:)\s*/i, '');
    } else if (raw.startsWith(':v ') || raw.startsWith(':view ') || raw.startsWith('view:')) {
      this.activeCategory = PALETTE_CATEGORIES.find(c => c.id === 'view') || null;
      this.query = this.query.replace(/^(:v|:view|view:)\s*/i, '');
    } else if (raw.startsWith(':c ') || raw.startsWith(':cmd ') || raw.startsWith('> ') || raw.startsWith('>')) {
      this.activeCategory = PALETTE_CATEGORIES.find(c => c.id === 'cmd') || null;
      this.query = this.query.replace(/^(:c|:cmd|>)\s*/i, '');
    }
  }

  setCategory(catId) {
    const cat = PALETTE_CATEGORIES.find(c => c.id === catId);
    this.activeCategory = cat || null;
    this.query = '';
    this.selectedIndex = 0;
    this.updateResults();
    this.render();

    requestAnimationFrame(() => {
      const input = this.container?.querySelector('#command-palette-input');
      if (input) input.focus();
    });
  }

  clearCategory() {
    this.activeCategory = null;
    this.selectedIndex = 0;
    this.updateResults();
    this.render();

    requestAnimationFrame(() => {
      const input = this.container?.querySelector('#command-palette-input');
      if (input) input.focus();
    });
  }

  updateResults() {
    const data = this.dataProvider() || {};
    const scripts = data.scripts || [];
    const agents = data.agents || [];
    const groups = data.groups || [];
    const tasks = data.tasks || [];
    const q = (this.query || '').trim().toLowerCase();

    // 1. FALL: Benutzer hat genau ":" getippt -> Liste der Kategorien zur Schnellauswahl anbieten
    if (this.query.trim() === ':' && !this.activeCategory) {
      this.filteredResults = PALETTE_CATEGORIES.map(cat => ({
        id: `cat-${cat.id}`,
        type: 'category-pick',
        category: cat.id,
        categoryLabel: 'Kategorie',
        title: `${cat.prefix}  ${cat.name}`,
        subtitle: cat.description,
        icon: cat.icon,
        iconColor: 'tone-primary-fg',
        badge: cat.prefix,
        badgeClass: 'tone-primary-bg-strong tone-primary-fg border tone-primary-bd',
        data: { catId: cat.id }
      }));
      this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filteredResults.length - 1));
      return;
    }

    const items = [];
    const targetCat = this.activeCategory ? this.activeCategory.id : null;

    // --- SKRIPTE ---
    if (!targetCat || targetCat === 'script') {
      scripts.forEach(s => {
        const title = s.name || 'Unbenanntes Skript';
        const engine = (s.engine_type || 'k6').toUpperCase();
        const subtitle = `Lasttest-Skript • ${engine}`;
        if (!q || title.toLowerCase().includes(q) || engine.toLowerCase().includes(q)) {
          items.push({
            id: `script-${s.id}`,
            type: 'script',
            categoryLabel: 'Skript',
            title,
            subtitle,
            icon: 'file-code-2',
            iconColor: 'tone-primary-fg',
            badge: engine,
            badgeClass: 'tone-primary-bg-strong tone-primary-fg border tone-primary-bd',
            data: { script: s }
          });
        }
      });
    }

    // --- AGENTEN & GRUPPEN ---
    if (!targetCat || targetCat === 'agent') {
      agents.forEach(a => {
        const title = a.hostname || a.id || a.agent_id || 'Agent';
        const ip = a.ip_address || '';
        const grp = a.group_name || 'Default Group';
        const status = a.status || 'OFFLINE';
        const subtitle = `IP: ${ip} • Gruppe: ${grp} • Status: ${status}`;
        if (!q || title.toLowerCase().includes(q) || ip.toLowerCase().includes(q) || grp.toLowerCase().includes(q)) {
          items.push({
            id: `agent-${a.id || a.agent_id}`,
            type: 'agent',
            categoryLabel: 'Agent',
            title,
            subtitle,
            icon: 'server',
            iconColor: status === 'IDLE' ? 'tone-success-fg' : 'tone-warning-fg',
            badge: status,
            badgeClass: status === 'IDLE' ? 'tone-success-bg-strong tone-success-fg border tone-success-bd' : 'tone-warning-bg-strong tone-warning-fg border tone-warning-bd',
            data: { agent: a }
          });
        }
      });

      // Gruppen
      groups.forEach(g => {
        const gName = typeof g === 'object' ? g.name : g;
        if (!gName) return;
        const title = `Gruppe: ${gName}`;
        const subtitle = `Cluster Agenten-Gruppe`;
        if (!q || gName.toLowerCase().includes(q)) {
          items.push({
            id: `group-${gName}`,
            type: 'group',
            categoryLabel: 'Gruppe',
            title,
            subtitle,
            icon: 'folder-git-2',
            iconColor: 'tone-accent-fg',
            badge: '1:1',
            badgeClass: 'tone-accent-bg-strong tone-accent-fg border tone-accent-bd',
            data: { groupName: gName }
          });
        }
      });
    }

    // --- BACKLOG TASKS ---
    if (!targetCat || targetCat === 'task') {
      tasks.forEach(t => {
        const title = `#${t.id}: ${t.title || 'Aufgabe'}`;
        const status = (t.status || 'BACKLOG').toUpperCase();
        const prio = (t.priority || 'medium').toUpperCase();
        const subtitle = `Status: ${status} • Priorität: ${prio}`;
        if (!q || title.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)) {
          items.push({
            id: `task-${t.id}`,
            type: 'task',
            categoryLabel: 'Task',
            title,
            subtitle,
            icon: 'check-square',
            iconColor: 'tone-info-fg',
            badge: prio,
            badgeClass: 'tone-info-bg-strong tone-info-fg border tone-info-bd',
            data: { task: t }
          });
        }
      });
    }

    // --- ANSICHTEN (VIEWS) ---
    if (!targetCat || targetCat === 'view') {
      const views = [
        { id: 'explorer', name: 'Projekt-Explorer & Skripte', subtitle: 'Dateibaum, Skripte & Begleitdateien', icon: 'folder-tree' },
        { id: 'agents', name: 'Cluster Monitor & Agenten', subtitle: 'Lasttest-Agenten, Gruppen & Status', icon: 'server' },
        { id: 'backlog', name: 'Backlog & Anforderungen', subtitle: 'Kanban-Board, Tasks & SLA-Kriterien', icon: 'check-square' },
        { id: 'datapools', name: 'Datenpools & Testdaten', subtitle: 'CSV / JSON Datenverwaltung', icon: 'database' },
        { id: 'controller', name: 'Loadtest Controller', subtitle: 'Verteilte Lasttest-Ausführung', icon: 'play-circle' },
        { id: 'calendar', name: 'Kalender & Reservierungen', subtitle: 'Cluster-Buchungen & Zeitplaner', icon: 'calendar' },
        { id: 'search', name: 'Globale Textsuche', subtitle: 'Projektdateien durchsuchen', icon: 'search' },
        { id: 'stands', name: 'Stände & Team-Stand', subtitle: 'Teststände, Referenzstände & Arbeitskopie', icon: 'layers' },
        { id: 'settings', name: 'Einstellungen & Profil', subtitle: 'Benutzerkonto & Konfiguration', icon: 'settings' }
      ];

      views.forEach(v => {
        if (!q || v.name.toLowerCase().includes(q) || v.subtitle.toLowerCase().includes(q) || v.id.includes(q)) {
          items.push({
            id: `view-${v.id}`,
            type: 'view',
            categoryLabel: 'Ansicht',
            title: v.name,
            subtitle: v.subtitle,
            icon: v.icon,
            iconColor: 'tone-info-fg',
            badge: 'VIEW',
            badgeClass: 'tone-info-bg-strong tone-info-fg border tone-info-bd',
            data: { viewId: v.id }
          });
        }
      });
    }

    // --- BEFEHLE & AKTIONEN ---
    if (!targetCat || targetCat === 'cmd') {
      const commands = [
        { id: 'new-workspace', name: 'Neuen Workspace anlegen', subtitle: 'Erstellt ein neues Projekt/Workspace', icon: 'folder-plus' },
        { id: 'new-script', name: 'Neues Skript anlegen', subtitle: 'Erstellt ein neues Lasttest-Skript', icon: 'plus-circle' },
        { id: 'new-flow', name: 'Neuen Flow anlegen', subtitle: 'Erstellt einen neuen Flow (.flow.json)', icon: 'workflow' },
        { id: 'new-request-collection', name: 'Neue Request-Sammlung anlegen', subtitle: 'Erstellt einen neuen Stapel (.requests.json)', icon: 'layers' },
        { id: 'new-folder', name: 'Neuen Ordner anlegen', subtitle: 'Erstellt einen neuen Ordner im Explorer', icon: 'folder-plus' },
        { id: 'rename-workspace', name: 'Workspace umbenennen', subtitle: 'Aktiven Workspace umbenennen', icon: 'pencil' },
        { id: 'clone-workspace', name: 'Workspace klonen', subtitle: 'Arbeitskopie des Workspace anlegen', icon: 'copy' },
        { id: 'sync-workspace', name: 'Workspace synchronisieren', subtitle: 'Workspace mit Git abgleichen', icon: 'refresh-cw' },
        { id: 'delete-workspace', name: 'Workspace löschen', subtitle: 'Aktiven Workspace unwiderruflich löschen', icon: 'trash-2' },
        { id: 'import-script', name: 'Skript importieren', subtitle: 'Skript-Datei aus dem Dateisystem importieren', icon: 'file-up' },
        { id: 'import-har', name: 'HAR importieren', subtitle: 'HAR-Datei aus dem Dateisystem importieren', icon: 'file-up' },
        { id: 'open-recorder', name: 'HAR Traffic aufzeichnen (Recorder)', subtitle: 'Browser-Aktivitäten als HAR mitschneiden', icon: 'circle-dot' },
        { id: 'open-har-studio', name: 'HAR Studio öffnen', subtitle: 'HAR-Aufzeichnungen analysieren & konvertieren', icon: 'activity' },
        { id: 'new-task', name: 'Neuen Backlog-Task anlegen', subtitle: 'Erstellt eine neue Anforderung im Backlog', icon: 'plus-square' },
        { id: 'refresh-cluster', name: 'Cluster-Agenten aktualisieren', subtitle: 'Polling für Test-Agenten sofort ausführen', icon: 'refresh-cw' },
        { id: 'toggle-theme', name: 'Theme umschalten (Hell / Dunkel)', subtitle: 'Farbschema der Benutzeroberfläche wechseln', icon: 'sun-moon' },
        { id: 'open-output', name: 'Ausgabe- & Log-Panel öffnen', subtitle: 'Unteres Panel für Logs und Konsolenausgaben einblenden', icon: 'terminal' },
        { id: 'open-help', name: 'Hilfe & Tastaturkürzel', subtitle: 'Übersicht aller Shortcuts und Funktionen', icon: 'help-circle' }
      ];

      commands.forEach(cmd => {
        if (!q || cmd.name.toLowerCase().includes(q) || cmd.subtitle.toLowerCase().includes(q)) {
          items.push({
            id: `cmd-${cmd.id}`,
            type: 'cmd',
            categoryLabel: 'Befehl',
            title: cmd.name,
            subtitle: cmd.subtitle,
            icon: cmd.icon,
            iconColor: 'tone-warning-fg',
            badge: 'CMD',
            badgeClass: 'tone-warning-bg-strong tone-warning-fg border tone-warning-bd',
            data: { commandId: cmd.id }
          });
        }
      });
    }

    this.filteredResults = items;
    this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filteredResults.length - 1));
  }

  selectNext() {
    if (this.filteredResults.length === 0) return;
    this.selectedIndex = (this.selectedIndex + 1) % this.filteredResults.length;
    this.render();
    this.scrollToSelected();
  }

  selectPrev() {
    if (this.filteredResults.length === 0) return;
    this.selectedIndex = (this.selectedIndex - 1 + this.filteredResults.length) % this.filteredResults.length;
    this.render();
    this.scrollToSelected();
  }

  scrollToSelected() {
    const resultsContainer = this.container?.querySelector('#command-palette-results');
    const selectedEl = this.container?.querySelector(`[data-result-index="${this.selectedIndex}"]`);
    if (resultsContainer && selectedEl) {
      selectedEl.scrollIntoView({ block: 'nearest' });
    }
  }

  executeSelected() {
    if (this.filteredResults.length === 0) return;
    const item = this.filteredResults[this.selectedIndex];
    if (!item) return;

    if (item.type === 'category-pick') {
      this.setCategory(item.data.catId);
      return;
    }

    this.close();

    switch (item.type) {
      case 'script':
        this.onSelectScript?.(item.data.script);
        break;
      case 'agent':
        this.onSelectAgent?.(item.data.agent);
        break;
      case 'group':
        this.onSelectGroup?.(item.data.groupName);
        break;
      case 'task':
        this.onSelectTask?.(item.data.task);
        break;
      case 'view':
        this.onSelectView?.(item.data.viewId);
        break;
      case 'cmd':
        this.onExecuteCommand?.(item.data.commandId);
        break;
    }
  }

  render() {
    if (!this.container) return;

    this.container.innerHTML = renderCommandPaletteTemplate({
      isOpen: this.isOpen,
      query: this.query,
      activeCategory: this.activeCategory,
      results: this.filteredResults,
      selectedIndex: this.selectedIndex,
      categories: PALETTE_CATEGORIES
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  bindEvents() {
    if (!this.isOpen) return;

    // Klick auf Backdrop schließt die Palette
    const backdrop = this.container.querySelector('#command-palette-backdrop');
    const modal = this.container.querySelector('#command-palette-modal');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (!modal || !modal.contains(e.target)) {
          this.close();
        }
      });
    }

    // Input-Feld Events
    const input = this.container.querySelector('#command-palette-input');
    if (input) {
      input.addEventListener('input', (e) => {
        this.query = e.target.value;
        this.parseCategoryFromQuery();
        this.selectedIndex = 0;
        this.updateResults();
        this.render();

        const newInput = this.container.querySelector('#command-palette-input');
        if (newInput) {
          newInput.focus();
          newInput.setSelectionRange(this.query.length, this.query.length);
        }
      });
    }

    // Klick auf Kategorie-Filter Chip
    this.container.querySelectorAll('.btn-palette-category-chip').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const catId = btn.getAttribute('data-category-id');
        if (this.activeCategory && this.activeCategory.id === catId) {
          this.clearCategory();
        } else {
          this.setCategory(catId);
        }
      });
    });

    // Kategorie aufheben Button
    const btnClearCat = this.container.querySelector('#btn-palette-clear-category');
    if (btnClearCat) {
      btnClearCat.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clearCategory();
      });
    }

    // Klick auf ein Resultat
    this.container.querySelectorAll('.palette-result-item').forEach(itemEl => {
      itemEl.addEventListener('click', () => {
        const idx = parseInt(itemEl.getAttribute('data-result-index'), 10);
        if (!isNaN(idx)) {
          this.selectedIndex = idx;
          this.executeSelected();
        }
      });
    });
  }
}
