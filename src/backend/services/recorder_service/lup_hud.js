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

  const STATE = {
    activeTransaction: '01_Startseite',
    startTime: Date.now(),
    requestCount: 0,
    actionCount: 0,
    inspecting: false,
    sessionUrl: window.location.href,
    serverPort: 9100
  };

  // 1. Host Container erstellen
  const host = document.createElement('div');
  host.id = 'lup-recording-dock-host';
  host.style.cssText = 'all: initial; position: fixed !important; z-index: 2147483647 !important; top: 16px !important; right: 20px !important; display: block !important; pointer-events: auto !important; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;';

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
      display: flex;
      align-items: center;
      gap: 9px;
      background: rgba(18, 18, 22, 0.94);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 16px 36px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(99, 102, 241, 0.25);
      border-radius: 9999px;
      padding: 6px 14px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 11px;
      color: #f1f5f9;
      user-select: none;
      transition: box-shadow 0.2s;
    }
    .lup-dock:hover {
      box-shadow: 0 20px 42px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(99, 102, 241, 0.45);
    }
    .lup-drag {
      cursor: grab;
      display: flex;
      align-items: center;
      opacity: 0.6;
      padding: 2px 4px 2px 0;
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
      gap: 6px;
      font-weight: 700;
      letter-spacing: -0.2px;
      color: #e2e8f0;
    }
    .lup-logo svg {
      width: 16px;
      height: 16px;
    }
    .lup-divider {
      width: 1px;
      height: 16px;
      background: rgba(255, 255, 255, 0.12);
    }
    .lup-status {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
      font-size: 10px;
      color: #fda4af;
      background: rgba(225, 29, 72, 0.15);
      border: 1px solid rgba(225, 29, 72, 0.3);
      padding: 2px 7px;
      border-radius: 9999px;
    }
    .lup-pulse {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #f43f5e;
      animation: lupPulse 1.4s infinite;
    }
    @keyframes lupPulse {
      0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.7); }
      70% { transform: scale(1.1); box-shadow: 0 0 0 6px rgba(244, 63, 94, 0); }
      100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(244, 63, 94, 0); }
    }
    .lup-timer {
      font-family: monospace;
      font-size: 11px;
      color: #94a3b8;
    }
    .lup-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.1);
      color: #e2e8f0;
      padding: 4px 9px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 11px;
      font-weight: 500;
      transition: all 0.15s;
    }
    .lup-btn:hover {
      background: rgba(255, 255, 255, 0.12);
      border-color: rgba(99, 102, 241, 0.5);
      color: #fff;
    }
    .lup-btn-primary {
      background: rgba(99, 102, 241, 0.2);
      border-color: rgba(99, 102, 241, 0.4);
      color: #a5b4fc;
    }
    .lup-btn-primary:hover {
      background: rgba(99, 102, 241, 0.35);
      border-color: rgba(99, 102, 241, 0.7);
      color: #ffffff;
    }
    .lup-btn-stop {
      background: rgba(225, 29, 72, 0.18);
      border-color: rgba(225, 29, 72, 0.4);
      color: #fda4af;
    }
    .lup-btn-stop:hover {
      background: rgba(225, 29, 72, 0.35);
      border-color: rgba(225, 29, 72, 0.8);
      color: #ffffff;
    }
    .lup-tx-badge {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 2px 7px;
      border-radius: 6px;
      background: rgba(99, 102, 241, 0.15);
      border: 1px solid rgba(99, 102, 241, 0.3);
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
      background: #18181b;
      border: 1px solid #27272a;
      border-radius: 8px;
      box-shadow: 0 14px 30px rgba(0,0,0,0.6);
      padding: 10px;
      width: 260px;
      display: none;
      flex-direction: column;
      gap: 8px;
      z-index: 10;
    }
    .lup-popover.is-open {
      display: flex;
    }
    .lup-input {
      background: #09090b;
      border: 1px solid #3f3f46;
      border-radius: 4px;
      padding: 5px 8px;
      color: #fff;
      font-size: 11px;
      outline: none;
      font-family: inherit;
    }
    .lup-input:focus {
      border-color: #6366f1;
    }
  `;
  shadow.appendChild(style);

  // 3. HTML Markup im Shadow DOM
  const wrapper = document.createElement('div');
  wrapper.className = 'lup-dock';
  wrapper.innerHTML = `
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

    <!-- LOGO -->
    <div class="lup-logo">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="text-indigo-400">
        <circle cx="12" cy="12" r="9" stroke="url(#lupGlow)" />
        <path d="M12 7v5l3 3" stroke="#818cf8" />
        <defs>
          <linearGradient id="lupGlow" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop stop-color="#6366f1" />
            <stop offset="1" stop-color="#f43f5e" />
          </linearGradient>
        </defs>
      </svg>
      <span>LuP Studio</span>
    </div>

    <div class="lup-divider"></div>

    <!-- STATUS & TIMER -->
    <div class="lup-status">
      <div class="lup-pulse"></div>
      <span>REC</span>
    </div>
    <span class="lup-timer" id="lup-timer-text">00:00</span>

    <div class="lup-divider"></div>

    <!-- AKTIVE TRANSAKTION -->
    <div class="lup-tx-badge" title="Aktuelle Transaktionsgruppe">
      <span>🚩</span>
      <span class="lup-tx-name" id="lup-current-tx-name">01_Startseite</span>
    </div>

    <!-- ACTION: NEUE TRANSAKTION -->
    <button class="lup-btn lup-btn-primary" id="lup-btn-new-tx" title="Neue Transaktionsgruppe starten">
      <span>+ Transaktion</span>
    </button>

    <!-- ACTION: ASSERTION / CHECK -->
    <button class="lup-btn" id="lup-btn-check" title="Klick-Check oder Text auf der Seite prüfen">
      <span>🎯 Check</span>
    </button>

    <div class="lup-divider"></div>

    <!-- STOPP BUTTON -->
    <button class="lup-btn lup-btn-stop" id="lup-btn-stop" title="Aufzeichnung abschließen und im LuP Studio öffnen">
      <span>⏹ Beenden</span>
    </button>

    <!-- POPOVER: NEUE TRANSAKTION -->
    <div class="lup-popover" id="lup-popover-tx">
      <span style="font-weight: 600; color: #e2e8f0;">Neue Transaktion / Gruppe:</span>
      <input type="text" class="lup-input" id="lup-input-tx-name" placeholder="z. B. 02_Login oder 03_Warenkorb">
      <div style="display: flex; justify-content: flex-end; gap: 6px;">
        <button class="lup-btn" id="lup-btn-cancel-tx">Abbrechen</button>
        <button class="lup-btn lup-btn-primary" id="lup-btn-confirm-tx">Starten</button>
      </div>
    </div>
  `;
  shadow.appendChild(wrapper);

  function mountHud() {
    try {
      const target = document.body || document.documentElement;
      if (target && !target.contains(host)) {
        target.appendChild(host);
        console.log('🚀 [LuP Studio HUD] Aktiv!');
        sendRecorderEvent('hud_mounted', { url: window.location.href });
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

  // 6. Transaktions-Popover Handler
  const btnNewTx = shadow.querySelector('#lup-btn-new-tx');
  const popoverTx = shadow.querySelector('#lup-popover-tx');
  const inputTx = shadow.querySelector('#lup-input-tx-name');
  const btnConfirmTx = shadow.querySelector('#lup-btn-confirm-tx');
  const btnCancelTx = shadow.querySelector('#lup-btn-cancel-tx');
  const labelTx = shadow.querySelector('#lup-current-tx-name');

  btnNewTx.addEventListener('click', () => {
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

    // Signal an LuP Recorder Backend senden
    sendRecorderEvent('transaction_start', {
      transaction_name: STATE.activeTransaction,
      timestamp: Date.now()
    });
  };

  btnConfirmTx.addEventListener('click', () => commitTransaction(inputTx.value));
  inputTx.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commitTransaction(inputTx.value);
    if (e.key === 'Escape') popoverTx.classList.remove('is-open');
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

      alert(`✅ LuP Check hinzugefügt:\nPrüft auf: "${targetText}" (${selector})`);
    };

    document.addEventListener('mouseover', highlightOutline, true);
    document.addEventListener('click', handleSelect, true);
  }

  // 8. Stopp Handler
  const btnStop = shadow.querySelector('#lup-btn-stop');
  btnStop.addEventListener('click', () => {
    if (confirm('Aufzeichnung jetzt beenden und im LuP HAR Studio konfigurieren?')) {
      sendRecorderEvent('stop_recording', {
        timestamp: Date.now(),
        final_transaction: STATE.activeTransaction
      });
      window.close();
    }
  });

  // 9. DOM Event Capture (Klicks, Navigationen) - unblockierend & passiv
  document.addEventListener('click', (e) => {
    if (!e.target || host.contains(e.target) || STATE.inspecting) return;
    const target = e.target;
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
    if (!e.target || host.contains(e.target) || STATE.inspecting) return;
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
  sendRecorderEvent('navigation', {
    url: lastRecordedUrl,
    transaction: STATE.activeTransaction,
    timestamp: Date.now()
  });

  function checkUrlChange() {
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

  // Helper: Recorder Event an Backend / Proxy senden
  function sendRecorderEvent(type, payload) {
    try {
      // 1. Primär: Proxy-Endpunkt auf gleicher Origin (wird von mitmdump direkt abgefangen, 100% CORS- und HTTPS-sicher)
      fetch('/__lup_recorder_event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, payload }),
        keepalive: true
      }).catch(() => {
        // 2. Fallback: Direkt an Backend auf Port 9100 senden
        fetch('http://127.0.0.1:9100/api/v1/recording/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, payload }),
          mode: 'cors',
          keepalive: true
        }).catch(() => {});
      });
    } catch (_) {}
  }
})();

