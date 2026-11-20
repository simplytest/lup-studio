/**
 * stand_sidebar.js
 * Controller für die fachliche Stände- & Team-Übersicht (Teststände, Team-Stand,
 * Arbeitskopie). Beantwortet Aktionen in Lasttest-Sprache und kapselt sämtliche
 * Git-Begriffe (Expertenmodus zeigt die technische Sicht separat).
 *
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML
 * (AGENTS.md Regel 1). Markup liegt in stand_sidebar.template.js und
 * stand_modal.template.js.
 *
 * Styleguide (Regel 4/5): Nutzt ausschließlich zentrale Klassen aus main.css.
 */

import { renderStandSidebarTemplate } from './stand_sidebar.template.js';
import {
  renderActivateStandModalTemplate,
  renderCloneModalTemplate,
  renderCompareModalTemplate,
  renderCompareResultModalTemplate,
  renderFreezeModalTemplate,
  renderNewStandModalTemplate,
} from './stand_modal.template.js';

export class StandSidebar {
  constructor(options = {}) {
    this.onToggleExpert = options.onToggleExpert || null;
    this.onNotify = options.onNotify || null;
    this.onOverviewChanged = options.onOverviewChanged || null;

    this.container = null;
    this.activeProject = null;

    this.overview = null;
    this.isLoading = false;
    this.error = null;
    this.expertMode = false;
    this.modal = null;

    const savedWidth = localStorage.getItem('luprunner_stand_sidebar_width');
    this.sidebarWidth = savedWidth ? parseInt(savedWidth, 10) : 340;
    this.isDraggingSplitter = false;
  }

  mount(container) {
    this.container = container;
    this.render();
  }

  setProject(project) {
    this.activeProject = project;
    this.error = null;
    this.closeModal();
    if (this.activeProject) {
      this.refreshOverview();
    } else {
      this.overview = null;
      this.render();
    }
  }

  _getHeaders() {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  }

  _notify(message, type = 'info') {
    if (typeof this.onNotify === 'function') {
      try { this.onNotify(message, type); } catch (e) { console.warn('StandSidebar onNotify error:', e); }
    }
  }

  _activeStand() {
    const stands = this.overview?.test_stands || [];
    return stands.find((s) => String(s.id) === String(this.overview?.active_test_stand_id)) || null;
  }

  async _request(url, method = 'GET', body = null) {
    const res = await fetch(url, {
      method,
      headers: this._getHeaders(),
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      const detail = data?.detail || `HTTP ${res.status}`;
      throw new Error(typeof detail === 'string' ? detail : 'Aktion fehlgeschlagen.');
    }
    return data;
  }

  async refreshOverview() {
    if (!this.activeProject) return;
    this.isLoading = true;
    this.error = null;
    this.render();
    try {
      this.overview = await this._request(`/api/v1/projects/${this.activeProject.id}/workspace`);
      if (typeof this.onOverviewChanged === 'function') {
        try { this.onOverviewChanged(this.overview); } catch (e) { console.warn(e); }
      }
    } catch (e) {
      this.error = e.message;
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  render() {
    if (!this.container) return;
    this.container.innerHTML = renderStandSidebarTemplate({
      overview: this.overview,
      isLoading: this.isLoading,
      error: this.error,
      expertMode: this.expertMode,
    });
    const wrap = this.container.querySelector('#stand-sidebar-wrap');
    if (wrap) wrap.style.setProperty('--stand-sidebar-width', `${this.sidebarWidth}px`);
    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
    this.initSplitter();
  }

  bindEvents() {
    if (!this.container) return;

    const btnRefresh = this.container.querySelector('#btn-stand-refresh');
    if (btnRefresh) btnRefresh.onclick = () => this.refreshOverview();

    const btnExpert = this.container.querySelector('#btn-stand-expert');
    if (btnExpert) {
      btnExpert.onclick = () => {
        this.expertMode = !this.expertMode;
        if (typeof this.onToggleExpert === 'function') this.onToggleExpert(this.expertMode);
        else this.render();
      };
    }

    const btnNew = this.container.querySelector('#btn-stand-new');
    if (btnNew) btnNew.onclick = () => this.openModal('new-stand', {});

    const btnFreeze = this.container.querySelector('#btn-stand-freeze');
    if (btnFreeze) btnFreeze.onclick = () => {
      const active = this._activeStand();
      if (!active) return this._notify('Kein aktiver Stand zum Fixieren vorhanden.', 'warning');
      this.openModal('freeze', { stand: active });
    };

    const btnCompare = this.container.querySelector('#btn-stand-compare');
    if (btnCompare) btnCompare.onclick = () => {
      const stands = this.overview?.test_stands || [];
      const activeId = this.overview?.active_test_stand_id;
      const target = stands.find((s) => String(s.id) !== String(activeId));
      this.openModal('compare', { stands, baseId: activeId, targetId: target?.id || activeId });
    };

    const btnPublish = this.container.querySelector('#btn-stand-publish');
    if (btnPublish) btnPublish.onclick = () => this.publishChanges();

    const btnSync = this.container.querySelector('#btn-stand-sync');
    if (btnSync) btnSync.onclick = () => this.syncTeamStand();

    const btnClone = this.container.querySelector('#btn-stand-clone');
    if (btnClone) btnClone.onclick = () => {
      const stands = this.overview?.test_stands || [];
      this.openModal('clone', { stands, activeStandId: this.overview?.active_test_stand_id, mode: 'current' });
    };

    const btnPortableToggle = this.container.querySelector('#btn-portable-toggle');
    if (btnPortableToggle) btnPortableToggle.onclick = () => this.togglePortable();

    const btnPortableSync = this.container.querySelector('#btn-portable-sync');
    if (btnPortableSync) btnPortableSync.onclick = () => this.syncPortable();

    this.container.querySelectorAll('[data-stand-action="activate"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const standId = btn.getAttribute('data-stand-id');
        if (standId) this.requestActivate(standId);
      });
    });

    this.container.querySelectorAll('[data-stand-action="compare"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const standId = btn.getAttribute('data-stand-id');
        const stands = this.overview?.test_stands || [];
        this.openModal('compare', { stands, baseId: this.overview?.active_test_stand_id, targetId: standId });
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * Aktionen (fachliche Sicht)                                          *
   * ------------------------------------------------------------------ */

  requestActivate(standId) {
    const stand = (this.overview?.test_stands || []).find((s) => String(s.id) === String(standId));
    if (!stand) return;
    if (this.overview?.has_unsaved_changes) {
      this.openModal('activate', { stand, hasChanges: true });
    } else {
      this.activateStand(standId, false);
    }
  }

  async activateStand(standId, savePending) {
    if (!this.activeProject) return;
    try {
      await this._request(
        `/api/v1/projects/${this.activeProject.id}/test-stands/${encodeURIComponent(standId)}/activate`,
        'POST',
        { save_pending: Boolean(savePending) }
      );
      this.closeModal();
      this._notify('Stand gewechselt.', 'success');
      await this.refreshOverview();
    } catch (e) {
      this._modalError(e.message);
    }
  }

  async createStand() {
    const nameEl = document.getElementById('stand-new-name');
    const versionEl = document.getElementById('stand-new-version');
    const name = (nameEl?.value || '').trim();
    if (!name) {
      this._modalError('Bitte eine Bezeichnung eingeben.');
      return;
    }
    try {
      await this._request(`/api/v1/projects/${this.activeProject.id}/test-stands`, 'POST', {
        display_name: name,
        sut_version: (versionEl?.value || '').trim() || null,
      });
      this.closeModal();
      this._notify(`SUT-Stand "${name}" angelegt.`, 'success');
      await this.refreshOverview();
    } catch (e) {
      this._modalError(e.message);
    }
  }

  async freezeStand() {
    const stand = this.modal?.data?.stand;
    if (!stand) return;
    try {
      await this._request(
        `/api/v1/projects/${this.activeProject.id}/test-stands/${encodeURIComponent(stand.id)}/freeze`,
        'POST',
        { save_pending: true }
      );
      this.closeModal();
      this._notify(`Stand "${stand.display_name || stand.id}" als Referenzstand fixiert.`, 'success');
      await this.refreshOverview();
    } catch (e) {
      this._modalError(e.message);
    }
  }

  async compareStands(baseId, targetId) {
    if (!baseId || !targetId) {
      this._modalError('Bitte Ausgangs- und Ziel-Stand wählen.');
      return;
    }
    if (String(baseId) === String(targetId)) {
      this._modalError('Ausgangs- und Ziel-Stand müssen sich unterscheiden.');
      return;
    }
    try {
      const res = await this._request(`/api/v1/projects/${this.activeProject.id}/test-stands/compare`, 'POST', {
        base_stand_id: baseId,
        target_stand_id: targetId,
      });
      this.modal = { type: 'compare-result', data: { result: res?.detail || {} } };
      this._renderModal();
    } catch (e) {
      this._modalError(e.message);
    }
  }

  async publishChanges() {
    if (!this.activeProject) return;
    try {
      await this._request(`/api/v1/projects/${this.activeProject.id}/workspace/publish`, 'POST', {});
      this._notify('Änderungen im Team-Stand veröffentlicht.', 'success');
      await this.refreshOverview();
    } catch (e) {
      this._notify(e.message, 'error');
    }
  }

  async syncTeamStand() {
    if (!this.activeProject) return;
    try {
      await this._request(`/api/v1/projects/${this.activeProject.id}/workspace/sync-stand`, 'POST', {});
      this._notify('Arbeitskopie mit dem Team-Stand abgeglichen.', 'success');
      await this.refreshOverview();
    } catch (e) {
      this._notify(e.message, 'error');
    }
  }

  /* ------------------------------------------------------------------ *
   * Mehrrechner (Portable)                                              *
   * ------------------------------------------------------------------ */

  async togglePortable() {
    if (!this.activeProject) return;
    const isPortable = Boolean(this.overview?.portable?.portable);
    const inputEl = this.container?.querySelector('#portable-remote-input');
    const sourceLocation = (inputEl?.value || '').trim() || null;
    const hasRemote = Boolean(this.overview?.portable?.has_remote);

    if (!isPortable && !sourceLocation && !hasRemote) {
      this._notify('Bitte eine Remote-URL (Team-Stand-Quelle) angeben.', 'warning');
      return;
    }

    try {
      await this._request(`/api/v1/projects/${this.activeProject.id}/workspace/portable`, 'PUT', {
        enabled: !isPortable,
        source_location: sourceLocation,
      });
      this._notify(isPortable ? 'Portabilität deaktiviert.' : 'Portabilität aktiviert.', 'success');
      await this.refreshOverview();
    } catch (e) {
      this._notify(e.message, 'error');
    }
  }

  async syncPortable() {
    if (!this.activeProject) return;
    try {
      const res = await this._request(
        `/api/v1/projects/${this.activeProject.id}/workspace/portable/sync`,
        'POST',
        {}
      );
      const ok = res?.ok !== false;
      this._notify(res?.message || (ok ? 'Mehrrechner-Sync abgeschlossen.' : 'Sync nicht möglich.'), ok ? 'success' : 'warning');
      await this.refreshOverview();
    } catch (e) {
      this._notify(e.message, 'error');
    }
  }

  async cloneWorkspace() {
    const pathEl = document.getElementById('stand-clone-path');
    const targetPath = (pathEl?.value || '').trim();
    if (!targetPath) {
      this._modalError('Bitte einen Zielordner angeben.');
      return;
    }
    const modeEl = document.querySelector('input[name="stand-clone-mode"]:checked');
    const mode = modeEl?.value || 'current';
    const selectedIds = Array.from(document.querySelectorAll('[data-stand-clone-stand]:checked'))
      .map((chk) => chk.value)
      .filter((id) => id);
    try {
      await this._request(`/api/v1/projects/${this.activeProject.id}/workspace/clone`, 'POST', {
        target_path: targetPath,
        mode,
        selected_stand_ids: mode === 'selected' ? selectedIds : [],
      });
      this.closeModal();
      this._notify('Arbeitskopie angelegt.', 'success');
      await this.refreshOverview();
    } catch (e) {
      this._modalError(e.message);
    }
  }

  /* ------------------------------------------------------------------ *
   * Modal-Steuerung                                                     *
   * ------------------------------------------------------------------ */

  openModal(type, data = {}) {
    this.modal = { type, data };
    this._renderModal();
  }

  closeModal() {
    this.modal = null;
    const host = document.getElementById('stand-modal-host');
    if (host) host.innerHTML = '';
  }

  _modalError(message) {
    if (!this.modal) {
      this._notify(message, 'error');
      return;
    }
    this.modal.data = { ...(this.modal.data || {}), error: message };
    this._renderModal();
  }

  _renderModal() {
    let host = document.getElementById('stand-modal-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'stand-modal-host';
      document.body.appendChild(host);
    }
    if (!this.modal) {
      host.innerHTML = '';
      return;
    }
    const d = this.modal.data || {};
    let html = '';
    switch (this.modal.type) {
      case 'new-stand':
        html = renderNewStandModalTemplate({ error: d.error });
        break;
      case 'activate':
        html = renderActivateStandModalTemplate({ stand: d.stand, hasChanges: d.hasChanges, error: d.error });
        break;
      case 'freeze':
        html = renderFreezeModalTemplate({ stand: d.stand, error: d.error });
        break;
      case 'compare':
        html = renderCompareModalTemplate({ stands: d.stands, baseId: d.baseId, targetId: d.targetId, error: d.error });
        break;
      case 'compare-result':
        html = renderCompareResultModalTemplate({ result: d.result });
        break;
      case 'clone':
        html = renderCloneModalTemplate({ stands: d.stands, activeStandId: d.activeStandId, mode: d.mode, error: d.error });
        break;
      default:
        html = '';
    }
    host.innerHTML = html;
    if (window.lucide) window.lucide.createIcons();
    this._bindModalEvents();
  }

  _bindModalEvents() {
    const host = document.getElementById('stand-modal-host');
    if (!host) return;

    host.querySelectorAll('[data-stand-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal());
    });

    const overlay = host.querySelector('[data-stand-modal="true"]');
    if (overlay) {
      overlay.addEventListener('mousedown', (e) => {
        if (e.target === overlay) this.closeModal();
      });
    }

    const btnCreate = host.querySelector('#btn-stand-create-confirm');
    if (btnCreate) btnCreate.onclick = () => this.createStand();

    const btnActivate = host.querySelector('#btn-stand-activate-confirm');
    if (btnActivate) {
      btnActivate.onclick = () => {
        const chk = host.querySelector('#stand-activate-save');
        const standId = this.modal?.data?.stand?.id;
        if (standId) this.activateStand(standId, chk ? chk.checked : false);
      };
    }

    const btnFreeze = host.querySelector('#btn-stand-freeze-confirm');
    if (btnFreeze) btnFreeze.onclick = () => this.freezeStand();

    const btnCompare = host.querySelector('#btn-stand-compare-confirm');
    if (btnCompare) {
      btnCompare.onclick = () => {
        const base = host.querySelector('#stand-compare-base input:checked')?.value;
        const target = host.querySelector('#stand-compare-target input:checked')?.value;
        this.compareStands(base, target);
      };
    }

    const btnClone = host.querySelector('#btn-stand-clone-confirm');
    if (btnClone) btnClone.onclick = () => this.cloneWorkspace();

    // Klon-Modus: Auswahl-Hervorhebung aktualisieren
    host.querySelectorAll('input[name="stand-clone-mode"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        host.querySelectorAll('#stand-clone-modal .stand-option').forEach((opt) => {
          const inner = opt.querySelector('input[name="stand-clone-mode"]');
          opt.classList.toggle('is-selected', Boolean(inner?.checked));
        });
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * Splitter                                                           *
   * ------------------------------------------------------------------ */

  initSplitter() {
    const splitter = this.container?.querySelector('#stand-sidebar-splitter');
    const wrap = this.container?.querySelector('#stand-sidebar-wrap');
    if (!splitter || !wrap) return;

    let startX = 0;
    let startWidth = 0;

    const onMouseMove = (e) => {
      if (!this.isDraggingSplitter) return;
      const dx = e.clientX - startX;
      let newWidth = startWidth + dx;
      if (newWidth < 260) newWidth = 260;
      if (newWidth > 680) newWidth = 680;
      this.sidebarWidth = newWidth;
      wrap.style.setProperty('--stand-sidebar-width', `${newWidth}px`);
    };

    const onMouseUp = () => {
      if (!this.isDraggingSplitter) return;
      this.isDraggingSplitter = false;
      document.body.classList.remove('select-none');
      document.body.style.cursor = '';
      localStorage.setItem('luprunner_stand_sidebar_width', String(this.sidebarWidth));
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    splitter.onmousedown = (e) => {
      e.preventDefault();
      this.isDraggingSplitter = true;
      startX = e.clientX;
      startWidth = this.sidebarWidth;
      document.body.classList.add('select-none');
      document.body.style.cursor = 'col-resize';
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };
  }
}
