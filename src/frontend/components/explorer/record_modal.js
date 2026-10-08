/**
 * Modal für Browser & URL Aufzeichnung (Recorder)
 * Probt Ziel-URLs live und synthetisiert ein vollständiges Grafana k6 Lasttestszenario.
 */

export class RecordModal {
  constructor(onCreated) {
    this.onCreated = onCreated;
  }

  open(projectId) {
    this.close();
    this.projectId = projectId;

    const modal = document.createElement('div');
    modal.id = 'modal-record-url';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = `
      <div class="bg-[#18181b] border border-[#27272a] rounded-xl max-w-md w-full shadow-2xl overflow-hidden text-xs select-none">
        <div class="modal-header p-3.5 border-b border-[#27272a] flex items-center justify-between bg-[#141418]">
          <div class="flex items-center space-x-2">
            <i data-lucide="video" class="w-4 h-4 text-indigo-400"></i>
            <span class="modal-title font-bold text-slate-200">Browser / URL Lasttest-Aufzeichnung</span>
          </div>
          <button id="btn-close-record" class="text-slate-400 hover:text-white modal-close-btn">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-4 space-y-3">
          <div id="record-error-box" class="hidden p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]"></div>
          
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Ziel-URL:</label>
            <input type="url" id="record-target-url" placeholder="https://test.k6.io" value="https://test.k6.io" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
            <span class="text-[10px] text-slate-500 mt-0.5 block">Die URL wird aufgerufen, Endpunkte analysiert und in k6 checks & groups überführt.</span>
          </div>

          <div>
            <label class="text-slate-300 block mb-1 font-medium">Skriptname:</label>
            <input type="text" id="record-script-name" placeholder="scenario_k6.js" value="scenario_k6.js" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
          </div>

          <div class="grid grid-cols-3 gap-2">
            <div>
              <label class="text-slate-300 block mb-1 font-medium">Virtuelle User:</label>
              <input type="number" id="record-vus" min="1" max="1000" value="5" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
            </div>
            <div>
              <label class="text-slate-300 block mb-1 font-medium">Dauer:</label>
              <input type="text" id="record-duration" value="30s" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
            </div>
            <div>
              <label class="text-slate-300 block mb-1 font-medium">Pause (s):</label>
              <input type="number" step="0.5" id="record-thinktime" value="1.0" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
            </div>
          </div>
        </div>

        <div class="modal-footer p-3 bg-[#141418] border-t border-[#27272a] flex justify-end space-x-2">
          <button id="btn-cancel-record" class="px-3 py-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800">
            Abbrechen
          </button>
          <button id="btn-submit-record" class="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded shadow transition flex items-center space-x-1.5 cursor-pointer">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span id="btn-submit-record-text">Szenario aufzeichnen</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    modal.querySelector('#btn-close-record').onclick = () => this.close();
    modal.querySelector('#btn-cancel-record').onclick = () => this.close();

    const submitBtn = modal.querySelector('#btn-submit-record');
    const submitText = modal.querySelector('#btn-submit-record-text');
    const errBox = modal.querySelector('#record-error-box');

    submitBtn.onclick = async () => {
      const url = modal.querySelector('#record-target-url').value.trim();
      let name = modal.querySelector('#record-script-name').value.trim() || 'scenario_k6.js';
      const vus = parseInt(modal.querySelector('#record-vus').value) || 1;
      const duration = modal.querySelector('#record-duration').value.trim() || '30s';
      const thinkTime = parseFloat(modal.querySelector('#record-thinktime').value) || 1.0;

      if (!url) {
        errBox.textContent = 'Bitte eine gültige Ziel-URL angeben.';
        errBox.classList.remove('hidden');
        return;
      }
      if (!name.endsWith('.js')) name += '.js';

      submitBtn.disabled = true;
      submitBtn.classList.add('opacity-70');
      submitText.textContent = 'Aufzeichnung läuft...';
      errBox.classList.add('hidden');

      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${this.projectId}/scripts/record`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            url: url,
            name: name,
            vus: vus,
            duration: duration,
            think_time: thinkTime
          })
        });

        if (res.ok) {
          const createdScript = await res.json();
          this.close();
          if (this.onCreated) this.onCreated(createdScript);
        } else {
          const err = await res.json().catch(() => ({}));
          errBox.textContent = err.detail || 'Fehler bei der Aufzeichnung.';
          errBox.classList.remove('hidden');
          submitBtn.disabled = false;
          submitBtn.classList.remove('opacity-70');
          submitText.textContent = 'Szenario aufzeichnen';
        }
      } catch (e) {
        errBox.textContent = 'Verbindungsfehler zum Server.';
        errBox.classList.remove('hidden');
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-70');
        submitText.textContent = 'Szenario aufzeichnen';
      }
    };
  }

  close() {
    const existing = document.getElementById('modal-record-url');
    if (existing) existing.remove();
  }
}
