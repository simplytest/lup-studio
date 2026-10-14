/**
 * sla_modal.js
 * Controller für das SLA-Bearbeiten/Erstellen-Modal.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderSlaModalTemplate } from './sla_modal.template.js';

export class SlaModal {
  constructor(project, onSaved) {
    this.project = project;
    this.onSaved = onSaved;
    this.modalEl = null;
    this.currentSla = null;
    this.isEdit = false;
  }

  open(sla = null) {
    this.close();
    this.currentSla = sla;
    this.isEdit = !!sla;

    const div = document.createElement('div');
    div.id = 'sla-modal-wrapper';
    div.innerHTML = renderSlaModalTemplate({
      isEdit: this.isEdit,
      sla: this.currentSla
    });

    document.body.appendChild(div);
    this.modalEl = div;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  close() {
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }

  bindEvents() {
    if (!this.modalEl) return;

    // Schließen per X oder Abbrechen
    const btnClose = this.modalEl.querySelector('#btn-close-sla-modal');
    if (btnClose) btnClose.onclick = () => this.close();

    const btnCancel = this.modalEl.querySelector('#btn-cancel-sla-modal');
    if (btnCancel) btnCancel.onclick = () => this.close();

    // Außerhalb klicken schließt das Modal
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl.firstElementChild) {
        this.close();
      }
    });

    // Speichern
    const btnSave = this.modalEl.querySelector('#btn-save-sla-modal');
    if (btnSave) {
      btnSave.onclick = () => this.handleSave();
    }
  }

  async handleSave() {
    if (!this.modalEl) return;

    const nameInput = this.modalEl.querySelector('#sla-name');
    const name = (nameInput?.value || '').trim();
    if (!name) {
      alert('Bitte geben Sie einen Namen für die SLA-Klasse ein.');
      nameInput?.focus();
      return;
    }

    const description = (this.modalEl.querySelector('#sla-description')?.value || '').trim();
    const color = this.modalEl.querySelector('#sla-color')?.value || '#10b981';
    const isGlobal = !!this.modalEl.querySelector('#sla-is-global')?.checked;
    const scope = this.modalEl.querySelector('#sla-scope')?.value || 'both';

    const p90 = parseInt(this.modalEl.querySelector('#sla-p90')?.value, 10);
    const p95 = parseInt(this.modalEl.querySelector('#sla-p95')?.value, 10);
    const p99 = parseInt(this.modalEl.querySelector('#sla-p99')?.value, 10);
    const max = parseInt(this.modalEl.querySelector('#sla-max')?.value, 10);
    const avg = parseInt(this.modalEl.querySelector('#sla-avg')?.value, 10);
    const ttfb = parseInt(this.modalEl.querySelector('#sla-ttfb')?.value, 10);

    const metrics = { scope };
    if (!isNaN(p90) && p90 > 0) metrics.p90_ms = p90;
    if (!isNaN(p95) && p95 > 0) metrics.p95_ms = p95;
    if (!isNaN(p99) && p99 > 0) metrics.p99_ms = p99;
    if (!isNaN(max) && max > 0) metrics.max_ms = max;
    if (!isNaN(avg) && avg > 0) metrics.avg_ms = avg;
    if (!isNaN(ttfb) && ttfb > 0) metrics.ttfb_p95_ms = ttfb;

    const consecutive = parseInt(this.modalEl.querySelector('#sla-consecutive')?.value, 10);
    const warmup = parseInt(this.modalEl.querySelector('#sla-warmup')?.value, 10);
    const errorRate = parseFloat(this.modalEl.querySelector('#sla-error-rate')?.value);
    const abortOnBreach = !!this.modalEl.querySelector('#sla-abort-on-breach')?.checked;

    const tolerance = {
      consecutive_breaches: !isNaN(consecutive) ? consecutive : 3,
      warmup_grace_seconds: !isNaN(warmup) ? warmup : 15,
      abort_on_breach: abortOnBreach,
      error_rate_percent: !isNaN(errorRate) && errorRate >= 0 ? errorRate : 1.0
    };

    const payload = {
      name,
      description: description || null,
      color,
      is_global: isGlobal,
      project_id: isGlobal ? null : (this.project?.id || null),
      metrics,
      tolerance
    };

    const token = localStorage.getItem('luprunner_token');
    const url = this.isEdit 
      ? `/api/v1/slas/${this.currentSla.id}` 
      : '/api/v1/slas';
    const method = this.isEdit ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const saved = await res.json();
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`SLA-Klasse '${name}' erfolgreich gespeichert`, 'success', 2500);
        }
        this.close();
        if (this.onSaved) this.onSaved(saved);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Fehler beim Speichern der SLA-Klasse: ${err.detail || 'Unbekannter Fehler'}`);
      }
    } catch (e) {
      console.error('SLA Speichern Fehler:', e);
      alert('Verbindungsfehler beim Speichern der SLA-Klasse.');
    }
  }
}
