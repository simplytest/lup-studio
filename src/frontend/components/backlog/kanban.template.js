/**
 * kanban.template.js
 * Reine HTML-Templates für das Kanban-Board, Tasks, Kommentare & Verlauf.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 */

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderKanbanTabTemplate({
  tasks = [],
  editingTask = null,
  isEditing = false,
  scripts = []
}) {
  if (isEditing && editingTask) {
    return renderTaskInlineEditorTemplate({ task: editingTask, isNew: !editingTask.id, scripts });
  }

  return renderKanbanBoardTemplate({ tasks, scripts });
}

export function renderKanbanBoardTemplate({ tasks = [], scripts = [] }) {
  const columns = [
    { id: 'backlog', title: 'Backlog', icon: 'inbox', badge: 'badge-slate' },
    { id: 'todo', title: 'To Do', icon: 'clipboard-list', badge: 'badge-indigo' },
    { id: 'in_progress', title: 'In Progress', icon: 'clock', badge: 'badge-amber' },
    { id: 'done', title: 'Done / Freigegeben', icon: 'check-circle-2', badge: 'badge-emerald' }
  ];

  return `
    <div class="h-full flex flex-col space-y-4 select-none animate-fadeIn">
      <!-- HEADER & ACTIONS -->
      <div class="flex items-center justify-between shrink-0">
        <div>
          <h3 class="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
            <span>Lasttest-Backlog &amp; Aufgaben (Kanban)</span>
            <span class="badge badge-slate text-[10px] px-2 py-0.5">${tasks.length} Tasks</span>
          </h3>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Verwalten Sie Anforderungen, Lasttest-Aufgaben, Status-Änderungen und Kommentare.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-create-task" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Neuer Task</span>
          </button>
        </div>
      </div>

      <!-- KANBAN SPALTEN (4 SPALTEN GRID) -->
      <div class="flex-1 grid grid-cols-4 gap-3.5 overflow-hidden min-h-0">
        ${columns.map(col => {
          const colTasks = tasks.filter(t => (t.status || 'backlog') === col.id);
          return `
            <div class="kanban-column flex flex-col bg-[var(--bg-subtle)]/70 border border-[var(--border-color)] rounded-xl overflow-hidden min-h-0 transition-colors" data-status="${col.id}">
              <!-- SPALTEN-HEADER -->
              <div class="px-3.5 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
                <div class="flex items-center gap-2">
                  <i data-lucide="${col.icon}" class="w-3.5 h-3.5 text-slate-400"></i>
                  <span class="text-xs font-bold text-[var(--text-main)]">${col.title}</span>
                </div>
                <span class="badge ${col.badge} text-[10px] font-mono">${colTasks.length}</span>
              </div>

              <!-- TASK LISTE / DROPZONE -->
              <div class="kanban-dropzone flex-1 overflow-y-auto p-2.5 space-y-2.5 transition-colors min-h-[120px]" data-status="${col.id}">
                ${colTasks.length === 0 ? `
                  <div class="py-8 text-center text-[11px] text-[var(--text-muted)] italic border border-dashed border-[var(--border-color)]/60 rounded-lg pointer-events-none">
                    Keine Einträge (Drag &amp; Drop hierher)
                  </div>
                ` : colTasks.map(task => renderTaskCard(task, scripts)).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderTaskCard(task, scripts = []) {
  const prioBadge = getPriorityBadge(task.priority);
  const typeBadge = getTypeBadge(task.type);
  const commentsCount = Array.isArray(task.comments) ? task.comments.length : 0;
  const historyCount = Array.isArray(task.history) ? task.history.length : 0;
  const taskScriptIds = new Set();
  if (Array.isArray(task.script_ids)) {
    task.script_ids.forEach(id => taskScriptIds.add(String(id)));
  }
  if (task.script_id) {
    taskScriptIds.add(String(task.script_id));
  }

  const linkedScripts = [];
  taskScriptIds.forEach(id => {
    const s = scripts.find(sc => String(sc.id) === String(id));
    if (s) {
      linkedScripts.push(s);
    } else {
      linkedScripts.push({ id, name: `Skript #${id}` });
    }
  });

  return `
    <div class="kanban-card group p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-indigo-500/50 shadow-xs cursor-grab active:cursor-grabbing transition space-y-2 select-none" data-task-id="${task.id}" draggable="true">
      <div class="flex items-center justify-between gap-1 pointer-events-none">
        <span class="badge ${typeBadge} text-[9px] uppercase font-mono">${escapeHtml(task.type || 'Task')}</span>
        <div class="flex items-center gap-1">
          <span class="badge ${prioBadge} text-[9px] uppercase font-mono">${escapeHtml(task.priority || 'Normal')}</span>
        </div>
      </div>

      <h5 class="text-xs font-bold text-[var(--text-main)] group-hover:text-indigo-400 transition leading-snug">
        ${escapeHtml(task.title)}
      </h5>

      ${task.description ? `
        <p class="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-relaxed">
          ${escapeHtml(task.description)}
        </p>
      ` : ''}

      <!-- VERKNÜPFTE SKRIPTE CHIPS (N:M BACKLINKS) -->
      ${linkedScripts.length > 0 ? `
        <div class="pt-0.5 flex flex-wrap gap-1 items-center" onclick="event.stopPropagation()">
          ${linkedScripts.map(s => `
            <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-600 hover:text-white transition cursor-pointer" data-action="open-script" data-script-id="${s.id}" title="${escapeHtml(s.name)} im Code-Editor öffnen">
              <i data-lucide="file-code" class="w-3 h-3"></i>
              <span class="truncate max-w-[120px]">${escapeHtml(s.name)}</span>
              <i data-lucide="arrow-up-right" class="w-2.5 h-2.5 opacity-80"></i>
            </span>
          `).join('')}
        </div>
      ` : ''}

      <!-- KARTEN-FUSSZEILE MIT METADATEN & SPALTEN-NAVIGATION -->
      <div class="pt-2 border-t border-[var(--border-color)]/50 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
        <div class="flex items-center gap-2">
          ${commentsCount > 0 ? `
            <span class="flex items-center gap-1 text-slate-400 font-mono" title="${commentsCount} Kommentare">
              <i data-lucide="message-square" class="w-3 h-3"></i>
              <span>${commentsCount}</span>
            </span>
          ` : ''}
          ${historyCount > 0 ? `
            <span class="flex items-center gap-1 text-slate-400 font-mono" title="${historyCount} Verlaufseinträge">
              <i data-lucide="history" class="w-3 h-3"></i>
              <span>${historyCount}</span>
            </span>
          ` : ''}
        </div>

        <!-- SCHNELLE STATUSWECHSEL PFEILE -->
        <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition" onclick="event.stopPropagation()">
          <button class="btn-move-task btn btn-icon btn-xs p-1 rounded hover:bg-slate-700/40 text-slate-400 hover:text-white" data-task-id="${task.id}" data-dir="left" title="In vorherige Spalte verschieben">
            <i data-lucide="chevron-left" class="w-3 h-3"></i>
          </button>
          <button class="btn-move-task btn btn-icon btn-xs p-1 rounded hover:bg-slate-700/40 text-slate-400 hover:text-white" data-task-id="${task.id}" data-dir="right" title="In nächste Spalte verschieben">
            <i data-lucide="chevron-right" class="w-3 h-3"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderTaskInlineEditorTemplate({ task = {}, isNew = false, scripts = [] }) {
  const title = escapeHtml(task.title || '');
  const description = escapeHtml(task.description || '');
  const status = task.status || 'backlog';
  const priority = task.priority || 'medium';
  const type = task.type || 'story';
  const assignee = escapeHtml(task.assignee || '');
  const comments = Array.isArray(task.comments) ? task.comments : [];
  const history = Array.isArray(task.history) ? task.history : [];

  const taskScriptIds = new Set();
  if (Array.isArray(task.script_ids)) {
    task.script_ids.forEach(id => taskScriptIds.add(String(id)));
  }
  if (task.script_id) {
    taskScriptIds.add(String(task.script_id));
  }

  const linkedScripts = [];
  taskScriptIds.forEach(id => {
    const s = scripts.find(sc => String(sc.id) === String(id));
    if (s) {
      linkedScripts.push(s);
    } else {
      linkedScripts.push({ id, name: `Skript #${id}` });
    }
  });

  const availableScripts = (scripts || []).filter(s => !taskScriptIds.has(String(s.id)));

  return `
    <div class="max-w-3xl mx-auto space-y-5 animate-fadeIn">
      <!-- HEADER MIT ZURÜCK BUTTON -->
      <div class="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
        <div class="flex items-center gap-2.5">
          <button id="btn-back-to-kanban" class="btn btn-secondary btn-xs flex items-center gap-1 text-[var(--text-muted)] hover:text-white">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            <span>Zurück zum Board</span>
          </button>
          <span class="text-xs font-bold text-[var(--text-main)]">
            ${isNew ? 'Neuen Lasttest-Task anlegen' : `Task Details: ${title}`}
          </span>
        </div>
        <div class="flex items-center gap-2">
          ${!isNew ? `
            <button id="btn-delete-active-task" class="btn btn-secondary btn-sm text-rose-400 hover:bg-rose-500/10">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              <span>Löschen</span>
            </button>
          ` : ''}
          <button id="btn-save-task" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Task Speichern</span>
          </button>
        </div>
      </div>

      <!-- FORMULAR & DETAILS -->
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 space-y-4">
        <!-- 1. TITEL -->
        <div class="space-y-1">
          <label class="block text-[11px] font-semibold text-[var(--text-main)]">Titel der Anforderung / des Tasks *</label>
          <input type="text" id="task-title" value="${title}" placeholder="z. B. Lasttest für Checkout-API mit 2.000 VUs" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500 font-sans">
        </div>

        <!-- 2. SPALTE, PRIORITÄT, TYP -->
        <div class="grid grid-cols-3 gap-3">
          <div class="space-y-1">
            <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Status / Spalte</label>
            <select id="task-status" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-sans cursor-pointer">
              <option value="backlog" ${status === 'backlog' ? 'selected' : ''}>Backlog</option>
              <option value="todo" ${status === 'todo' ? 'selected' : ''}>To Do</option>
              <option value="in_progress" ${status === 'in_progress' ? 'selected' : ''}>In Progress</option>
              <option value="done" ${status === 'done' ? 'selected' : ''}>Done / Freigegeben</option>
            </select>
          </div>

          <div class="space-y-1">
            <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Priorität</label>
            <select id="task-priority" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-sans cursor-pointer">
              <option value="low" ${priority === 'low' ? 'selected' : ''}>Niedrig (Low)</option>
              <option value="medium" ${priority === 'medium' ? 'selected' : ''}>Mittel (Medium)</option>
              <option value="high" ${priority === 'high' ? 'selected' : ''}>Hoch (High)</option>
              <option value="critical" ${priority === 'critical' ? 'selected' : ''}>Kritisch (Blocker)</option>
            </select>
          </div>

          <div class="space-y-1">
            <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Typ</label>
            <select id="task-type" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-sans cursor-pointer">
              <option value="story" ${type === 'story' ? 'selected' : ''}>User Story / NFR</option>
              <option value="scenario" ${type === 'scenario' ? 'selected' : ''}>Lasttest-Szenario</option>
              <option value="tuning" ${type === 'tuning' ? 'selected' : ''}>Performance-Tuning</option>
              <option value="bug" ${type === 'bug' ? 'selected' : ''}>Engpass / SLA-Breach</option>
            </select>
          </div>
        </div>

        <!-- 2b. VERKNÜPFTE LASTTEST-SKRIPTE (N:M BACKLINKS) -->
        <div class="space-y-2 p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-color)]">
          <div class="flex items-center justify-between">
            <label class="block text-[11px] font-semibold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="file-code" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Verknüpfte Lasttest-Skripte (${linkedScripts.length})</span>
            </label>
            <span class="text-[10px] text-[var(--text-muted)] font-mono">N:M Beziehung</span>
          </div>

          <!-- LISTE DER BEREITS VERKNÜPFTEN SKRIPTE -->
          <div class="flex flex-wrap gap-1.5 min-h-[30px] items-center p-2 rounded bg-[var(--bg-app)] border border-[var(--border-color)]">
            ${linkedScripts.length > 0 ? linkedScripts.map(s => `
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-mono shadow-xs">
                <i data-lucide="file-code" class="w-3 h-3 text-indigo-400"></i>
                <span class="truncate max-w-[150px] font-medium">${escapeHtml(s.name)}</span>
                <button type="button" class="text-indigo-400 hover:text-white ml-1 p-0.5 cursor-pointer" data-action="open-script" data-script-id="${s.id}" title="${escapeHtml(s.name)} im Code-Editor öffnen">
                  <i data-lucide="arrow-up-right" class="w-3 h-3"></i>
                </button>
                <button type="button" class="text-rose-400 hover:text-rose-200 ml-0.5 p-0.5 cursor-pointer" data-action="unlink-script" data-script-id="${s.id}" title="Verknüpfung mit '${escapeHtml(s.name)}' entfernen">
                  <i data-lucide="x" class="w-3 h-3"></i>
                </button>
              </span>
            `).join('') : `
              <span class="text-[11px] text-[var(--text-muted)] italic px-1">Keine Lasttest-Skripte verknüpft</span>
            `}
          </div>

          <!-- SKRIPT HINZUFÜGEN SELECT -->
          ${availableScripts.length > 0 ? `
            <div class="flex items-center gap-2 pt-1">
              <select id="task-add-script-select" class="flex-1 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-sans cursor-pointer focus:outline-none focus:border-indigo-500">
                <option value="">-- Weiteres Lasttest-Skript verknüpfen... --</option>
                ${availableScripts.map(s => `
                  <option value="${s.id}">${escapeHtml(s.name)}</option>
                `).join('')}
              </select>
              <button type="button" id="btn-add-script-link" class="btn btn-secondary btn-sm flex items-center gap-1 text-indigo-400 hover:text-white" title="Ausgewähltes Skript verknüpfen">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span class="text-xs font-medium">Verknüpfen</span>
              </button>
            </div>
          ` : `
            <p class="text-[10px] text-[var(--text-muted)] pt-0.5">Alle verfügbaren Skripte des Projekts sind verknüpft.</p>
          `}
          <p class="text-[10px] text-[var(--text-muted)]">
            Ein Task kann mehrere Skripte besitzen und ein Skript kann mit mehreren Tasks verknüpft sein (N:M).
          </p>
        </div>

        <!-- 3. BESCHREIBUNG -->
        <div class="space-y-1">
          <label class="block text-[11px] font-semibold text-[var(--text-main)]">Beschreibung / Akzeptanzkriterien</label>
          <textarea id="task-description" rows="3" placeholder="Spezifikation der Lasttests, betroffene Endpunkte, Voraussetzungen..." class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500 font-sans">${description}</textarea>
        </div>

        <!-- 4. KOMMENTARE & HISTORIE -->
        <div class="pt-3 border-t border-[var(--border-color)] grid grid-cols-2 gap-4">
          <!-- KOMMENTARE -->
          <div class="space-y-2">
            <div class="text-[11px] font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="message-square" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Kommentare (${comments.length})</span>
            </div>

            <div class="space-y-2 max-h-48 overflow-y-auto p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] text-xs">
              ${comments.length === 0 ? `
                <div class="text-[11px] text-[var(--text-muted)] italic text-center py-3">Noch keine Kommentare vorhanden.</div>
              ` : comments.map(c => `
                <div class="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]/60 space-y-1">
                  <div class="flex items-center justify-between text-[10px] text-[var(--text-muted)] font-mono">
                    <strong class="text-slate-300 font-sans">${escapeHtml(c.author || 'User')}</strong>
                    <span>${c.timestamp ? new Date(c.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                  </div>
                  <div class="text-[11px] text-[var(--text-main)] leading-relaxed">${escapeHtml(c.text)}</div>
                </div>
              `).join('')}
            </div>

            <!-- NEUER KOMMENTAR EINGABE -->
            <div class="flex items-center gap-1.5 pt-1">
              <input type="text" id="input-task-comment" placeholder="Kommentar hinzufügen..." class="flex-1 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs focus:outline-none focus:border-indigo-500 font-sans">
              <button id="btn-add-task-comment" class="btn btn-secondary btn-xs px-2.5 py-1">Senden</button>
            </div>
          </div>

          <!-- VERLAUF / HISTORY -->
          <div class="space-y-2">
            <div class="text-[11px] font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="history" class="w-3.5 h-3.5 text-amber-400"></i>
              <span>Aktivitäts-Verlauf (${history.length})</span>
            </div>

            <div class="space-y-1.5 max-h-56 overflow-y-auto p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[11px] font-mono text-[var(--text-muted)]">
              ${history.length === 0 ? `
                <div class="italic text-center py-3 text-[var(--text-muted)] font-sans">Noch keine Änderungen protokolliert.</div>
              ` : history.map(h => `
                <div class="flex items-start gap-1.5 py-0.5 border-b border-[var(--border-color)]/30 last:border-0">
                  <span class="text-slate-400 shrink-0 text-[10px]">[${h.timestamp ? new Date(h.timestamp).toLocaleDateString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}]</span>
                  <span class="text-[var(--text-main)] font-sans text-xs">${escapeHtml(h.action || '')}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function getPriorityBadge(prio) {
  switch (prio) {
    case 'critical': return 'badge-rose';
    case 'high': return 'badge-amber';
    case 'low': return 'badge-slate';
    case 'medium':
    default:
      return 'badge-indigo';
  }
}

function getTypeBadge(type) {
  switch (type) {
    case 'scenario': return 'badge-purple';
    case 'tuning': return 'badge-emerald';
    case 'bug': return 'badge-rose';
    case 'story':
    default:
      return 'badge-slate';
  }
}
