/**
 * Status-Bar Komponente (Ganz unten wie in VS Code)
 * Zeigt Git-Branch, uncommitted Changes, Codierung und Datum/Uhrzeit.
 */

export class StatusBar {
  constructor() {
    this.branch = 'main';
    this.changesCount = 2; // Beispiel: 2 uncommitted changes
    this.timer = null;
  }

  render(container) {
    container.innerHTML = `
      <footer class="h-6 bg-[#101014] border-t border-[#27272a] px-3 flex items-center justify-between text-[11px] text-slate-400 select-none shrink-0 font-mono z-30">
        <!-- Linke Seite: Git Branch & Changes -->
        <div class="flex items-center space-x-3">
          <!-- Git Branch -->
          <button class="flex items-center space-x-1 hover:text-white transition cursor-pointer px-1.5 py-0.5 rounded hover:bg-slate-800" title="Aktiver Git Branch (Klicken zum Wechseln)">
            <i data-lucide="git-branch" class="w-3 h-3 text-indigo-400"></i>
            <span class="font-semibold text-slate-300" id="status-git-branch">${this.branch}</span>
          </button>

          <!-- Anzahl der Änderungen -->
          <button class="flex items-center space-x-1 hover:text-white transition cursor-pointer px-1.5 py-0.5 rounded hover:bg-slate-800" title="Ungespeicherte / uncommittete Änderungen im Repository">
            <i data-lucide="git-commit" class="w-3 h-3 text-amber-400"></i>
            <span class="text-amber-400 font-semibold" id="status-git-changes">${this.changesCount} Änderungen</span>
          </button>
        </div>

        <!-- Rechte Seite: Engine, UTF-8 & Aktuelles Datum/Uhrzeit -->
        <div class="flex items-center space-x-3 text-slate-400">
          <span class="hover:text-slate-200 cursor-default">k6 / JS</span>
          <span class="text-slate-600">|</span>
          <span class="hover:text-slate-200 cursor-default">UTF-8</span>
          <span class="text-slate-600">|</span>
          <!-- Aktuelles Datum & Uhrzeit live -->
          <div class="flex items-center space-x-1 text-slate-300">
            <i data-lucide="clock" class="w-3 h-3 text-slate-500"></i>
            <span id="status-live-datetime">--.--.----, --:--:--</span>
          </div>
        </div>
      </footer>
    `;

    this.startClock();
    if (window.lucide) window.lucide.createIcons();
  }

  startClock() {
    const updateTime = () => {
      const el = document.getElementById('status-live-datetime');
      if (!el) return;
      const now = new Date();
      // Format: DD.MM.YYYY, HH:mm:ss
      el.textContent = now.toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    };

    updateTime();
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(updateTime, 1000);
  }

  setGitStatus(branch, changesCount) {
    this.branch = branch;
    this.changesCount = changesCount;
    const branchEl = document.getElementById('status-git-branch');
    const changesEl = document.getElementById('status-git-changes');
    if (branchEl) branchEl.textContent = this.branch;
    if (changesEl) changesEl.textContent = `${this.changesCount} Änderungen`;
  }
}
