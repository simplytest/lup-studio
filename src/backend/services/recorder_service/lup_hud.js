/**
 * LuP Studio In-Browser Recording HUD & Event Tracker
 * 
 * Wird in die Chromium-Session injiziert.
 * Kapselung via Shadow DOM (Closed Mode) für 100%ige CSS/JS-Isolation.
 * Bietet schwebendes LuP-Dock mit:
 * - Drag & Drop Positionierung
 * - REC-Status & Live-Timer
 * - Transaktions-Start (+ Gruppe)
 * - Element-Assertion / Check (+ Check)
 * - Request / Action Counter
 * - Beenden & Speichern
 */

(function () {
  if (window.self !== window.top) return; // Nicht in eingebetteten iframes ausführen
  if (window.__LUP_RECORDER_INITIALIZED__) return;
  window.__LUP_RECORDER_INITIALIZED__ = true;

  let initialTx = 'start';
  let initialActionCount = 0;
  let initialPaused = false;
  try {
    const hostName = window.location.hostname.replace(/^www\./, '');
    if (hostName) {
      initialTx = `${hostName} - start`;
    }
    const savedTx = sessionStorage.getItem('__lup_active_tx');
    if (savedTx) {
      initialTx = savedTx;
    }
    const savedCount = sessionStorage.getItem('__lup_action_count');
    if (savedCount !== null) {
      initialActionCount = parseInt(savedCount, 10) || 0;
    }
    const savedPaused = sessionStorage.getItem('__lup_is_paused');
    if (savedPaused === 'true') {
      initialPaused = true;
    }
  } catch (_) {}

  let initialFlowsCount = 0;
  try {
    const savedFlows = sessionStorage.getItem('__lup_flows_count');
    if (savedFlows !== null) {
      initialFlowsCount = parseInt(savedFlows, 10) || 0;
    }
  } catch (_) {}

  const STATE = {
    activeTransaction: initialTx,
    startTime: Date.now(),
    requestCount: 0,
    flowsCount: initialFlowsCount,
    actionCount: initialActionCount,
    isPaused: initialPaused,
    pausedAt: null,
    inspecting: false,
    sessionUrl: window.location.href,
    serverPort: 9100
  };

  // 1. Host Container erstellen
  const host = document.createElement('div');
  host.id = 'lup-recording-dock-host';
  host.style.cssText = 'all: initial; position: fixed !important; z-index: 2147483647 !important; top: 16px !important; right: 20px !important; display: block !important; pointer-events: auto !important; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important; background: transparent !important;';

  // Position aus vorheriger Seite wiederherstellen
  try {
    const savedPos = sessionStorage.getItem('__lup_hud_pos');
    if (savedPos) {
      const pos = JSON.parse(savedPos);
      if (pos.top) host.style.top = pos.top;
      if (pos.left) {
        host.style.left = pos.left;
        host.style.right = 'auto';
      }
    }
  } catch (_) {}

  const shadow = host.attachShadow({ mode: 'open' });

  // 2. Isolierte Styles im Shadow DOM
  const style = document.createElement('style');
  style.textContent = `
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    .lup-dock {
      position: relative;
      display: flex;
      align-items: center;
      gap: 6px;
      background: rgba(15, 23, 42, 0.18);
      backdrop-filter: blur(12px) saturate(180%);
      -webkit-backdrop-filter: blur(12px) saturate(180%);
      border: 1px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18), 0 0 0 1px rgba(99, 102, 241, 0.1);
      border-radius: 9999px;
      padding: 4px 10px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 11px;
      color: #f1f5f9;
      user-select: none;
      transition: background 0.2s, box-shadow 0.2s, border-color 0.2s;
    }
    .lup-dock:hover {
      background: rgba(15, 23, 42, 0.35);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(99, 102, 241, 0.25);
    }
    .lup-dock.is-paused {
      border-color: rgba(245, 158, 11, 0.5);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2), 0 0 16px rgba(245, 158, 11, 0.25);
    }
    .lup-drag {
      cursor: grab;
      display: flex;
      align-items: center;
      opacity: 0.5;
      padding: 2px 2px 2px 0;
    }
    .lup-drag:hover {
      opacity: 1;
    }
    .lup-drag:active {
      cursor: grabbing;
    }
    .lup-logo {
      display: flex;
      align-items: center;
      color: #e2e8f0;
    }
    .lup-logo svg {
      width: 16px;
      height: 16px;
    }
    .lup-divider {
      width: 1px;
      height: 14px;
      background: rgba(255, 255, 255, 0.14);
    }
    .lup-status {
      display: flex;
      align-items: center;
      padding: 2px;
    }
    .lup-pulse {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #f43f5e;
      box-shadow: 0 0 8px rgba(244, 63, 94, 0.8);
      animation: lupPulse 1.4s infinite;
      transition: all 0.2s;
    }
    .lup-pulse.is-paused {
      background: #f59e0b;
      box-shadow: 0 0 8px rgba(245, 158, 11, 0.8);
      animation: none;
    }
    @keyframes lupPulse {
      0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.7); }
      70% { transform: scale(1.15); box-shadow: 0 0 0 6px rgba(244, 63, 94, 0); }
      100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(244, 63, 94, 0); }
    }
    .lup-timer {
      font-family: monospace;
      font-size: 11px;
      color: #94a3b8;
      font-weight: 600;
    }
    .lup-counter {
      display: flex;
      align-items: center;
      gap: 4px;
      background: rgba(99, 102, 241, 0.12);
      border: 1px solid rgba(99, 102, 241, 0.25);
      padding: 2px 7px;
      border-radius: 9999px;
      color: #c7d2fe;
      font-size: 11px;
      font-weight: 700;
      font-family: monospace;
      line-height: 1;
    }
    .lup-counter svg {
      width: 11px;
      height: 11px;
      color: #818cf8;
    }
    @keyframes lupBump {
      0% { transform: scale(1); }
      50% { transform: scale(1.35); color: #38bdf8; }
      100% { transform: scale(1); }
    }
    .lup-bump {
      display: inline-block;
      animation: lupBump 0.25s ease-out;
    }
    .lup-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: #e2e8f0;
      border-radius: 6px;
      cursor: pointer;
      font-size: 11px;
      font-weight: 500;
      transition: all 0.15s;
    }
    .lup-btn-icon {
      width: 24px;
      height: 24px;
      padding: 0;
    }
    .lup-btn:hover {
      background: rgba(255, 255, 255, 0.15);
      border-color: rgba(99, 102, 241, 0.4);
      color: #fff;
    }
    .lup-btn-primary {
      background: rgba(99, 102, 241, 0.2);
      border-color: rgba(99, 102, 241, 0.4);
      color: #c7d2fe;
    }
    .lup-btn-primary:hover {
      background: rgba(99, 102, 241, 0.38);
      border-color: rgba(99, 102, 241, 0.7);
      color: #ffffff;
    }
    .lup-btn-note {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.28);
      color: #fbbf24;
    }
    .lup-btn-note:hover {
      background: rgba(245, 158, 11, 0.28);
      border-color: rgba(245, 158, 11, 0.55);
      color: #ffffff;
    }
    .lup-btn-note.has-note {
      background: rgba(245, 158, 11, 0.3);
      border-color: rgba(245, 158, 11, 0.7);
      box-shadow: 0 0 6px rgba(245, 158, 11, 0.4);
    }
    .lup-btn-pause {
      background: rgba(245, 158, 11, 0.15);
      border-color: rgba(245, 158, 11, 0.35);
      color: #fcd34d;
    }
    .lup-btn-pause:hover {
      background: rgba(245, 158, 11, 0.3);
      border-color: rgba(245, 158, 11, 0.6);
      color: #ffffff;
    }
    .lup-btn-pause.is-resuming {
      background: rgba(16, 185, 129, 0.2);
      border-color: rgba(16, 185, 129, 0.45);
      color: #6ee7b7;
    }
    .lup-btn-pause.is-resuming:hover {
      background: rgba(16, 185, 129, 0.35);
      border-color: rgba(16, 185, 129, 0.7);
      color: #ffffff;
    }
    .lup-btn-stop {
      background: rgba(225, 29, 72, 0.18);
      border-color: rgba(225, 29, 72, 0.4);
      color: #fda4af;
    }
    .lup-btn-stop:hover {
      background: rgba(225, 29, 72, 0.38);
      border-color: rgba(225, 29, 72, 0.8);
      color: #ffffff;
    }
    .lup-tx-badge {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 2px 7px;
      border-radius: 6px;
      background: rgba(99, 102, 241, 0.1);
      border: 1px solid rgba(99, 102, 241, 0.22);
      color: #c7d2fe;
      max-width: 140px;
    }
    .lup-tx-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
      font-size: 10px;
    }
    .lup-popover {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      background: rgba(15, 23, 42, 0.8);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 8px;
      box-shadow: 0 14px 30px rgba(0,0,0,0.5);
      padding: 10px;
      width: 270px;
      display: none;
      flex-direction: column;
      gap: 8px;
      z-index: 10;
    }
    .lup-popover.is-open {
      display: flex;
    }
    .lup-input {
      background: rgba(10, 12, 18, 0.85);
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 4px;
      padding: 6px 9px;
      color: #fff;
      font-size: 11px;
      outline: none;
      font-family: inherit;
      transition: border-color 0.15s;
    }
    .lup-input:focus {
      border-color: #6366f1;
    }
    .lup-toast {
      position: absolute;
      bottom: calc(100% + 8px);
      left: 50%;
      transform: translateX(-50%);
      background: rgba(15, 23, 42, 0.9);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 10px;
      color: #f1f5f9;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.2s, transform 0.2s;
      z-index: 20;
    }
    .lup-toast.is-visible {
      opacity: 1;
      transform: translateX(-50%) translateY(-2px);
    }
  `;
  shadow.appendChild(style);

  // 3. HTML Markup im Shadow DOM
  const wrapper = document.createElement('div');
  wrapper.className = `lup-dock ${initialPaused ? 'is-paused' : ''}`;
  wrapper.innerHTML = `
    <!-- TOAST NOTIFICATION -->
    <div class="lup-toast" id="lup-toast-msg"></div>

    <!-- DRAG HANDLE -->
    <div class="lup-drag" id="lup-drag-handle" title="Ziehen zum Verschieben">
      <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
        <circle cx="2" cy="2" r="1.5" />
        <circle cx="8" cy="2" r="1.5" />
        <circle cx="2" cy="7" r="1.5" />
        <circle cx="8" cy="7" r="1.5" />
        <circle cx="2" cy="12" r="1.5" />
        <circle cx="8" cy="12" r="1.5" />
      </svg>
    </div>

    <!-- LOGO (ICON ONLY) -->
    <div class="lup-logo" title="LuP Studio Recorder">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="9" stroke="url(#lupGlow)" />
        <path d="M12 7v5l3 3" stroke="#818cf8" />
        <defs>
          <linearGradient id="lupGlow" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop stop-color="#6366f1" />
            <stop offset="1" stop-color="#f43f5e" />
          </linearGradient>
        </defs>
      </svg>
    </div>

    <div class="lup-divider"></div>

    <!-- STATUS & TIMER -->
    <div class="lup-status" id="lup-status-wrap" title="${initialPaused ? 'Aufzeichnung pausiert' : 'Aufnahme läuft'}">
      <div class="lup-pulse ${initialPaused ? 'is-paused' : ''}" id="lup-status-pulse"></div>
    </div>
    <span class="lup-timer" id="lup-timer-text">00:00</span>

    <div class="lup-divider"></div>

    <!-- HAR REQUESTS (LIVE) -->
    <div class="lup-counter" id="lup-har-badge" title="Aufgezeichnete HTTP / HAR Requests (Live)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="2" y1="12" x2="22" y2="12"></line>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
      </svg>
      <span id="lup-har-count">${initialFlowsCount}</span>
      <span style="font-size: 10px; opacity: 0.7; margin-left: 2px;">HAR</span>
    </div>

    <!-- SCHRITTE-ZÄHLER (LIVE) -->
    <div class="lup-counter" id="lup-counter-badge" title="Aufgezeichnete Interaktions-Schritte (Klicks, Eingaben)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
        <path d="m13 13 6 6"/>
      </svg>
      <span id="lup-step-count">${initialActionCount}</span>
      <span style="font-size: 10px; opacity: 0.7; margin-left: 2px;">Steps</span>
    </div>

    <div class="lup-divider"></div>

    <!-- AKTIVE TRANSAKTION -->
    <div class="lup-tx-badge" title="Aktuelle Transaktionsgruppe">
      <span>🚩</span>
      <span class="lup-tx-name" id="lup-current-tx-name">${initialTx}</span>
    </div>

    <!-- ACTION: NEUE TRANSAKTION (ICON ONLY) -->
    <button class="lup-btn lup-btn-primary lup-btn-icon" id="lup-btn-new-tx" title="Neue Transaktionsgruppe starten (+)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="12" y1="5" x2="12" y2="19"></line>
        <line x1="5" y1="12" x2="19" y2="12"></line>
      </svg>
    </button>

    <!-- ACTION: NOTIZ / KOMMENTAR (ICON ONLY) -->
    <button class="lup-btn lup-btn-note lup-btn-icon" id="lup-btn-note" title="Notiz / Kommentar vor nächster Aktion hinzufügen (💬)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        <line x1="9" y1="9" x2="15" y2="9"></line>
        <line x1="9" y1="13" x2="13" y2="13"></line>
      </svg>
    </button>

    <!-- ACTION: ASSERTION / CHECK (ICON ONLY) -->
    <button class="lup-btn lup-btn-icon" id="lup-btn-check" title="Klick-Check oder Text auf der Seite prüfen (🎯)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <circle cx="12" cy="12" r="6"></circle>
        <circle cx="12" cy="12" r="2"></circle>
      </svg>
    </button>

    <div class="lup-divider"></div>

    <!-- ACTION: PAUSE / RESUME BUTTON -->
    <button class="lup-btn lup-btn-pause lup-btn-icon ${initialPaused ? 'is-resuming' : ''}" id="lup-btn-pause" title="${initialPaused ? 'Aufzeichnung fortsetzen (▶)' : 'Aufzeichnung pausieren (⏸)'}">
      ${initialPaused ? `
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="5 3 19 12 5 21 5 3"></polygon>
        </svg>
      ` : `
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
          <rect x="6" y="4" width="4" height="16" rx="1"></rect>
          <rect x="14" y="4" width="4" height="16" rx="1"></rect>
        </svg>
      `}
    </button>

    <!-- ACTION: STOPP BUTTON (ICON ONLY) -->
    <button class="lup-btn lup-btn-stop lup-btn-icon" id="lup-btn-stop" title="Aufzeichnung abschließen und im LuP Studio öffnen (⏹)">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
        <rect x="5" y="5" width="14" height="14" rx="2"></rect>
      </svg>
    </button>

    <!-- POPOVER: NEUE TRANSAKTION -->
    <div class="lup-popover" id="lup-popover-tx">
      <span style="font-weight: 600; color: #e2e8f0; font-size: 11px;">Neue Transaktion / Gruppe:</span>
      <input type="text" class="lup-input" id="lup-input-tx-name" placeholder="z. B. 02_Login oder 03_Warenkorb">
      <div style="display: flex; justify-content: flex-end; gap: 6px;">
        <button class="lup-btn" id="lup-btn-cancel-tx">Abbrechen</button>
        <button class="lup-btn lup-btn-primary" id="lup-btn-confirm-tx">Starten</button>
      </div>
    </div>

    <!-- POPOVER: NOTIZ / KOMMENTAR -->
    <div class="lup-popover" id="lup-popover-note">
      <span style="font-weight: 600; color: #fbbf24; font-size: 11px;">💬 Notiz vor der nächsten Aktion:</span>
      <input type="text" class="lup-input" id="lup-input-note-text" placeholder="z. B. Nach Preisprüfung auf Warenkorb klicken">
      <div style="display: flex; justify-content: flex-end; gap: 6px;">
        <button class="lup-btn" id="lup-btn-cancel-note">Abbrechen</button>
        <button class="lup-btn lup-btn-primary" id="lup-btn-confirm-note">Speichern</button>
      </div>
    </div>
  `;
  shadow.appendChild(wrapper);

  function showToast(text, duration = 2200) {
    const toast = shadow.querySelector('#lup-toast-msg');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('is-visible');
    setTimeout(() => {
      toast.classList.remove('is-visible');
    }, duration);
  }

  function mountHud() {
    try {
      const target = document.body || document.documentElement;
      if (target && !target.contains(host)) {
        target.appendChild(host);
        console.log('🚀 [LuP Studio HUD] Aktiv!');
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHud);
  } else {
    mountHud();
  }

  // Für SPAs: Bei DOM-Änderungen sicherstellen, dass Host im DOM verbleibt
  try {
    const observer = new MutationObserver(() => mountHud());
    const obsTarget = document.body || document.documentElement;
    if (obsTarget) {
      observer.observe(obsTarget, { childList: true });
    }
  } catch (_) {}

  // 4. Timer Aktualisierung
  setInterval(() => {
    if (STATE.isPaused) return;
    const elapsedSec = Math.floor((Date.now() - STATE.startTime) / 1000);
    const m = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    const s = String(elapsedSec % 60).padStart(2, '0');
    const timerEl = shadow.querySelector('#lup-timer-text');
    if (timerEl) timerEl.textContent = `${m}:${s}`;
  }, 1000);

  // 5. Drag & Drop Logik
  const dragHandle = shadow.querySelector('#lup-drag-handle');
  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;

  dragHandle.addEventListener('mousedown', (e) => {
    isDragging = true;
    offsetX = e.clientX - host.getBoundingClientRect().left;
    offsetY = e.clientY - host.getBoundingClientRect().top;
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const newLeft = e.clientX - offsetX;
    const newTop = e.clientY - offsetY;
    host.style.left = `${Math.max(10, Math.min(window.innerWidth - 300, newLeft))}px`;
    host.style.top = `${Math.max(10, Math.min(window.innerHeight - 60, newTop))}px`;
    host.style.right = 'auto';

    try {
      sessionStorage.setItem('__lup_hud_pos', JSON.stringify({
        top: host.style.top,
        left: host.style.left
      }));
    } catch (_) {}
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  // 6a. Transaktions-Popover Handler
  const btnNewTx = shadow.querySelector('#lup-btn-new-tx');
  const popoverTx = shadow.querySelector('#lup-popover-tx');
  const inputTx = shadow.querySelector('#lup-input-tx-name');
  const btnConfirmTx = shadow.querySelector('#lup-btn-confirm-tx');
  const btnCancelTx = shadow.querySelector('#lup-btn-cancel-tx');
  const labelTx = shadow.querySelector('#lup-current-tx-name');

  btnNewTx.addEventListener('click', () => {
    popoverNote.classList.remove('is-open');
    popoverTx.classList.toggle('is-open');
    if (popoverTx.classList.contains('is-open')) {
      inputTx.value = '';
      setTimeout(() => inputTx.focus(), 50);
    }
  });

  btnCancelTx.addEventListener('click', () => {
    popoverTx.classList.remove('is-open');
  });

  const commitTransaction = (name) => {
    if (!name || !name.trim()) return;
    STATE.activeTransaction = name.trim();
    labelTx.textContent = STATE.activeTransaction;
    popoverTx.classList.remove('is-open');

    try {
      sessionStorage.setItem('__lup_active_tx', STATE.activeTransaction);
    } catch (_) {}

    // Signal an LuP Recorder Backend senden
    sendRecorderEvent('transaction_start', {
      transaction_name: STATE.activeTransaction,
      timestamp: Date.now()
    });

    showToast(`🚩 Transaktion: ${STATE.activeTransaction}`);
  };

  btnConfirmTx.addEventListener('click', () => commitTransaction(inputTx.value));
  inputTx.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commitTransaction(inputTx.value);
    if (e.key === 'Escape') popoverTx.classList.remove('is-open');
  });

  // 6b. Notiz-Popover Handler
  const btnNote = shadow.querySelector('#lup-btn-note');
  const popoverNote = shadow.querySelector('#lup-popover-note');
  const inputNote = shadow.querySelector('#lup-input-note-text');
  const btnConfirmNote = shadow.querySelector('#lup-btn-confirm-note');
  const btnCancelNote = shadow.querySelector('#lup-btn-cancel-note');

  btnNote.addEventListener('click', () => {
    popoverTx.classList.remove('is-open');
    popoverNote.classList.toggle('is-open');
    if (popoverNote.classList.contains('is-open')) {
      inputNote.value = '';
      setTimeout(() => inputNote.focus(), 50);
    }
  });

  btnCancelNote.addEventListener('click', () => {
    popoverNote.classList.remove('is-open');
  });

  const commitNote = (noteText) => {
    if (!noteText || !noteText.trim()) return;
    const cleanNote = noteText.trim();
    popoverNote.classList.remove('is-open');

    // Signal an LuP Recorder Backend senden
    sendRecorderEvent('note_add', {
      note: cleanNote,
      transaction: STATE.activeTransaction,
      timestamp: Date.now()
    });

    btnNote.classList.add('has-note');
    btnNote.title = `Aktive Notiz: "${cleanNote}"`;
    showToast(`💬 Notiz hinzugefügt: "${cleanNote.slice(0, 30)}..."`);
    setTimeout(() => {
      btnNote.classList.remove('has-note');
    }, 3000);
  };

  btnConfirmNote.addEventListener('click', () => commitNote(inputNote.value));
  inputNote.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commitNote(inputNote.value);
    if (e.key === 'Escape') popoverNote.classList.remove('is-open');
  });

  // 6c. Pause / Resume Handler
  const btnPause = shadow.querySelector('#lup-btn-pause');
  const statusPulse = shadow.querySelector('#lup-status-pulse');
  const statusWrap = shadow.querySelector('#lup-status-wrap');

  function updatePauseUI() {
    if (STATE.isPaused) {
      btnPause.classList.add('is-resuming');
      btnPause.title = 'Aufzeichnung fortsetzen (▶)';
      btnPause.innerHTML = `
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="5 3 19 12 5 21 5 3"></polygon>
        </svg>
      `;
      statusPulse.classList.add('is-paused');
      wrapper.classList.add('is-paused');
      if (statusWrap) statusWrap.title = 'Aufzeichnung pausiert (⏸)';
    } else {
      btnPause.classList.remove('is-resuming');
      btnPause.title = 'Aufzeichnung pausieren (⏸)';
      btnPause.innerHTML = `
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
          <rect x="6" y="4" width="4" height="16" rx="1"></rect>
          <rect x="14" y="4" width="4" height="16" rx="1"></rect>
        </svg>
      `;
      statusPulse.classList.remove('is-paused');
      wrapper.classList.remove('is-paused');
      if (statusWrap) statusWrap.title = 'Aufnahme läuft (🔴)';
    }
  }

  btnPause.addEventListener('click', () => {
    STATE.isPaused = !STATE.isPaused;
    try {
      sessionStorage.setItem('__lup_is_paused', STATE.isPaused ? 'true' : 'false');
    } catch (_) {}

    if (STATE.isPaused) {
      STATE.pausedAt = Date.now();
      sendRecorderEvent('recording_pause', {
        timestamp: Date.now(),
        transaction: STATE.activeTransaction
      });
      showToast('⏸️ Aufzeichnung pausiert');
    } else {
      if (STATE.pausedAt) {
        STATE.startTime += (Date.now() - STATE.pausedAt);
        STATE.pausedAt = null;
      }
      sendRecorderEvent('recording_resume', {
        timestamp: Date.now(),
        transaction: STATE.activeTransaction
      });
      showToast('▶️ Aufzeichnung fortgesetzt');
    }

    updatePauseUI();
  });

  // 7. Check / Assertion Tool (Fadenkreuz Element Picker)
  const btnCheck = shadow.querySelector('#lup-btn-check');
  btnCheck.addEventListener('click', () => {
    enableElementInspection();
  });

  function enableElementInspection() {
    STATE.inspecting = true;
    document.body.style.cursor = 'crosshair';

    let lastTarget = null;
    const highlightOutline = (e) => {
      if (host.contains(e.target)) return;
      if (lastTarget && lastTarget !== e.target) {
        lastTarget.style.outline = '';
      }
      lastTarget = e.target;
      lastTarget.style.outline = '2px solid #6366f1';
    };

    const handleSelect = (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (lastTarget) lastTarget.style.outline = '';
      document.body.style.cursor = '';
      document.removeEventListener('mouseover', highlightOutline, true);
      document.removeEventListener('click', handleSelect, true);
      STATE.inspecting = false;

      const targetText = (e.target.innerText || e.target.textContent || '').trim().slice(0, 80);
      const selector = getCssSelector(e.target);

      sendRecorderEvent('assertion_add', {
        type: 'text_contains',
        text: targetText,
        selector: selector,
        transaction: STATE.activeTransaction,
        timestamp: Date.now()
      });

      showToast(`🎯 Check erfasst: "${targetText.slice(0, 25)}..."`);
    };

    document.addEventListener('mouseover', highlightOutline, true);
    document.addEventListener('click', handleSelect, true);
  }

  // 8. Stopp Handler
  const btnStop = shadow.querySelector('#lup-btn-stop');
  btnStop.addEventListener('click', () => {
    btnStop.disabled = true;
    btnStop.style.opacity = '0.7';
    btnStop.innerHTML = '<span style="font-size: 11px;">⏳</span>';

    // 1. Proxy Signal
    sendRecorderEvent('stop_recording', {
      timestamp: Date.now(),
      final_transaction: STATE.activeTransaction
    });

    if (typeof window.__lup_event_sink !== 'function') {
      try {
        fetch('/__lup_recorder_stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stopped_by: 'hud' }),
          keepalive: true
        }).catch(() => {});
      } catch (_) {}
    }

    setTimeout(() => {
      try {
        window.close();
      } catch (_) {}
    }, 350);
  });

  // Helper: Schritt-Zähler inkrementieren & UI animieren
  function registerStepAction() {
    if (STATE.isPaused) return;
    STATE.actionCount++;
    try {
      sessionStorage.setItem('__lup_action_count', String(STATE.actionCount));
    } catch (_) {}
    const el = shadow.querySelector('#lup-step-count');
    if (el) {
      el.textContent = String(STATE.actionCount);
      el.classList.remove('lup-bump');
      void el.offsetWidth;
      el.classList.add('lup-bump');
    }
  }

  // Helper: Live HAR Request-Zähler aktualisieren & UI animieren
  function updateHarCount(count) {
    if (typeof count !== 'number') return;
    STATE.flowsCount = count;
    try {
      sessionStorage.setItem('__lup_flows_count', String(count));
    } catch (_) {}
    const el = shadow.querySelector('#lup-har-count');
    if (el && el.textContent !== String(count)) {
      el.textContent = String(count);
      el.classList.remove('lup-bump');
      void el.offsetWidth;
      el.classList.add('lup-bump');
    }
  }

  // Global für CDP-Push bereitstellen
  window.__lup_set_har_count = updateHarCount;

  // Live HAR-Status periodisch beim Proxy oder Performance-API (CDP-Modus) anfragen
  async function pollRecorderStatus() {
    // Im CDP-Modus: Keine HTTP-Aufrufe an localhost durchführen (verhindert Chrome PNA Permission-Dialog)
    if (typeof window.__lup_event_sink === 'function') {
      try {
        const perfEntries = performance.getEntriesByType('resource');
        if (perfEntries && perfEntries.length) {
          updateHarCount(perfEntries.length + 1);
        }
      } catch (_) {}
      return;
    }

    // Im Proxy-Modus: Interzeptierten Same-Origin Endpoint aufrufen
    try {
      const res = await fetch('/__lup_recorder_status', { cache: 'no-store' }).catch(() => null);
      if (res && res.ok) {
        const data = await res.json();
        if (typeof data.flows_count === 'number') {
          updateHarCount(data.flows_count);
        }
      }
    } catch (_) {}
  }
  setInterval(pollRecorderStatus, 1200);
  pollRecorderStatus();

  // 9. DOM Event Capture (Klicks, Navigationen) - unblockierend & passiv
  document.addEventListener('click', (e) => {
    if (!e.target || host.contains(e.target) || STATE.inspecting || STATE.isPaused) return;
    const target = (e.target.closest && e.target.closest('button, a, input, select, textarea, [role="button"], label')) || e.target;
    if (host.contains(target)) return;
    const text = (target.textContent || target.value || '').trim().slice(0, 50);

    sendRecorderEvent('dom_click', {
      tag: (target.tagName || '').toLowerCase(),
      selector: getCssSelector(target),
      text: text,
      transaction: STATE.activeTransaction,
      timestamp: Date.now()
    });
  }, { capture: true, passive: true });

  // 10. Formulare & Eingaben erfassen (Input & Change)
  document.addEventListener('change', (e) => {
    if (!e.target || host.contains(e.target) || STATE.inspecting || STATE.isPaused) return;
    const target = e.target;
    const tagName = (target.tagName || '').toLowerCase();
    if (!['input', 'textarea', 'select'].includes(tagName)) return;

    const val = target.type === 'checkbox' ? target.checked : (target.value || '');
    const isPassword = target.type === 'password';

    sendRecorderEvent('dom_input', {
      tag: tagName,
      type: target.type || 'text',
      selector: getCssSelector(target),
      name: target.name || '',
      id: target.id || '',
      value: val,
      isPassword: isPassword,
      transaction: STATE.activeTransaction,
      timestamp: Date.now()
    });
  }, { capture: true, passive: true });

  // 11. Navigation & URL-Tracking (Initial & SPAs)
  let lastRecordedUrl = window.location.href;
  if (!STATE.isPaused) {
    sendRecorderEvent('navigation', {
      url: lastRecordedUrl,
      transaction: STATE.activeTransaction,
      timestamp: Date.now()
    });
  }

  function checkUrlChange() {
    if (STATE.isPaused) return;
    if (window.location.href !== lastRecordedUrl) {
      lastRecordedUrl = window.location.href;
      sendRecorderEvent('navigation', {
        url: lastRecordedUrl,
        transaction: STATE.activeTransaction,
        timestamp: Date.now()
      });
    }
  }

  window.addEventListener('popstate', checkUrlChange);
  window.addEventListener('hashchange', checkUrlChange);

  try {
    const origPush = history.pushState;
    if (origPush) {
      history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        setTimeout(checkUrlChange, 50);
        return res;
      };
    }
  } catch (_) {}

  // Helper: CSS Selector generieren
  function getCssSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return `#${el.id}`;
    if (el.name && ['input', 'select', 'textarea'].includes((el.tagName || '').toLowerCase())) {
      return `${(el.tagName || '').toLowerCase()}[name="${el.name}"]`;
    }
    let path = (el.tagName || '').toLowerCase();
    if (el.className && typeof el.className === 'string') {
      const classes = el.className.trim().split(/\s+/).filter(c => c && !c.includes(':')).slice(0, 2);
      if (classes.length) path += '.' + classes.join('.');
    }
    return path;
  }

  // Helper: Recorder Event an Backend / Proxy / CDP senden
  function sendRecorderEvent(type, payload) {
    if (['dom_click', 'dom_input', 'navigation', 'assertion_add'].includes(type)) {
      registerStepAction();
    }
    // 0. Direkt an CDP-Binding senden falls aktiv (keine HTTP-Requests nötig!)
    if (typeof window.__lup_event_sink === 'function') {
      try {
        window.__lup_event_sink(JSON.stringify({ type, payload }));
        return;
      } catch (_) {}
    }
    try {
      // 1. Primär: Proxy-Endpunkt auf gleicher Origin (wird von mitmdump direkt abgefangen, 100% CORS- und HTTPS-sicher)
      fetch('/__lup_recorder_event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, payload }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }
})();

