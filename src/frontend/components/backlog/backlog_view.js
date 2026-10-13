/**
 * backlog_view.js
 * Controller für die Backlog & Anforderungen View.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderBacklogViewTemplate } from './backlog_view.template.js';
import { SlaModal } from './sla_modal.js';

export class BacklogView {
  constructor(onSlasUpdated = null) {
    this.onSlasUpdated = onSlasUpdated;
    this.container = null;
    this.project = null;
    this.activeTab = 'sla'; // 'sla' | 'backlog'
    this.slaClasses = [];
    this.isLoadingSlas = false;
    this.slaError = '';
    this.slaModal = null;
  }

  setProject(project) {
    this.project = project;
    if (this.container) {
      this.loadSlas();
    }
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    this.container.innerHTML = renderBacklogViewTemplate({
      projectName: this.project?.name || 'Projekt',
      activeTab: this.activeTab,
      slaClasses: this.slaClasses,
      isLoadingSlas: this.isLoadingSlas,
      slaError: this.slaError
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  async loadSlas() {
    this.isLoadingSlas = true;
    this.slaError = '';
    this.render();

    const token = localStorage.getItem('luprunner_token');
    const url = this.project?.id 
      ? `/api/v1/projects/${this.project.id}/slas`
      : '/api/v1/slas';

    try {
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.ok) {
        this.slaClasses = await res.json();
        if (this.onSlasUpdated) {
          this.onSlasUpdated(this.slaClasses);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        this.slaError = err.detail || 'Fehler beim Laden der SLA-Klassen.';
      }
    } catch (e) {
      console.error('Fehler beim Laden der SLAs:', e);
      this.slaError = 'Verbindungsfehler beim Abrufen der SLA-Klassen.';
    } finally {
      this.isLoadingSlas = false;
      this.render();
    }
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Tab-Umschaltung (SLA vs. Backlog)
    this.container.querySelectorAll('[data-backlog-tab]').forEach(btn => {
      btn.onclick = () => {
        this.activeTab = btn.getAttribute('data-backlog-tab');
        this.render();
      };
    });

    // 2. Erneut versuchen bei Ladefehler
    const btnRetry = this.container.querySelector('#btn-retry-slas');
    if (btnRetry) {
      btnRetry.onclick = () => this.loadSlas();
    }

    // 3. Neue SLA-Klasse erstellen
    const btnCreate = this.container.querySelector('#btn-create-sla');
    if (btnCreate) {
      btnCreate.onclick = () => {
        this.openSlaModal(null);
      };
    }

    // 4. SLA-Klasse bearbeiten
    this.container.querySelectorAll('.btn-edit-sla').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-sla-id');
        const sla = this.slaClasses.find(s => String(s.id) === String(id));
        if (sla) {
          this.openSlaModal(sla);
        }
      };
    });

    // 5. SLA-Klasse löschen
    this.container.querySelectorAll('.btn-delete-sla').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-sla-id');
        const name = btn.getAttribute('data-sla-name') || 'diese SLA-Klasse';
        if (!confirm(`Möchten Sie die SLA-Klasse '${name}' wirklich löschen?`)) {
          return;
        }

        const token = localStorage.getItem('luprunner_token');
        try {
          const res = await fetch(`/api/v1/slas/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            if (window.luprunnerNotify) {
              window.luprunnerNotify(`SLA-Klasse '${name}' gelöscht`, 'info', 2000);
            }
            await this.loadSlas();
          } else {
            const err = await res.json().catch(() => ({}));
            alert(`Löschen fehlgeschlagen: ${err.detail || 'Unbekannter Fehler'}`);
          }
        } catch (e) {
          alert('Verbindungsfehler beim Löschen der SLA-Klasse.');
        }
      };
    });
  }

  openSlaModal(sla = null) {
    if (!this.slaModal) {
      this.slaModal = new SlaModal(this.project, () => {
        this.loadSlas();
      });
    } else {
      this.slaModal.project = this.project;
    }
    this.slaModal.open(sla);
  }
}
