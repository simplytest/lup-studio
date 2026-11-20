import { renderHarCatalogModalTemplate } from './har_catalog_modal.template.js';

export class HarCatalogModal {
  constructor(onHarLinked = null) {
    this.onHarLinked = onHarLinked;
    this.projectId = null;
    this.catalogItems = [];
    this.filteredItems = [];
    this.searchQuery = '';
    this.loading = false;
    this.error = null;
    this.container = null;
  }

  async open(projectId) {
    this.projectId = projectId;
    this.searchQuery = '';
    this.loading = true;
    this.error = null;
    this.catalogItems = [];
    this.filteredItems = [];

    this.render();
    await this.fetchCatalog();
  }

  close() {
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
  }

  async fetchCatalog() {
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.projectId}/har/catalog`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Fehler beim Laden des Server-Katalogs.');
      }
      this.catalogItems = await res.json();
      this.applyFilter();
    } catch (e) {
      this.error = e.message;
    } finally {
      this.loading = false;
      this.render();
    }
  }

  applyFilter() {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) {
      this.filteredItems = [...this.catalogItems];
    } else {
      this.filteredItems = this.catalogItems.filter(item => {
        const nameMatch = (item.file_name || '').toLowerCase().includes(q);
        const displayMatch = (item.display_name || '').toLowerCase().includes(q);
        const projMatch = (item.source_project || '').toLowerCase().includes(q);
        return nameMatch || displayMatch || projMatch;
      });
    }
  }

  async handleLinkHar(fileName, diskPath, hash) {
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.projectId}/har/catalog/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify({
          file_name: fileName,
          source_disk_path: diskPath,
          sha256_hash: hash
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`Verknüpfen fehlgeschlagen: ${err.detail || 'Serverfehler'}`, 'error', 4000);
        }
        return;
      }

      const linkedScript = await res.json();
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`✅ Aufnahme '${fileName}' erfolgreich in Workspace verknüpft!`, 'success', 3500);
      }

      // Mark as linked in local state
      const item = this.catalogItems.find(i => i.file_name === fileName);
      if (item) item.is_linked_in_current_project = true;
      this.render();

      if (this.onHarLinked) {
        this.onHarLinked(linkedScript);
      }
    } catch (e) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Fehler beim Verknüpfen: ${e.message}`, 'error', 4000);
      }
    }
  }

  render() {
    let container = document.getElementById('har-catalog-modal-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'har-catalog-modal-container';
      document.body.appendChild(container);
    }
    this.container = container;

    this.container.innerHTML = renderHarCatalogModalTemplate({
      catalogItems: this.filteredItems,
      searchQuery: this.searchQuery,
      loading: this.loading,
      error: this.error
    });

    this.attachEventListeners();
  }

  attachEventListeners() {
    const overlay = document.getElementById('har-catalog-modal-overlay');
    if (overlay) {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) this.close();
      });
    }

    const btnClose = document.getElementById('btn-close-har-catalog');
    if (btnClose) btnClose.addEventListener('click', () => this.close());

    const btnCloseFooter = document.getElementById('btn-close-har-catalog-footer');
    if (btnCloseFooter) btnCloseFooter.addEventListener('click', () => this.close());

    const searchInput = document.getElementById('har-catalog-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.applyFilter();
        this.render();
        // Focus wiederherstellen
        const newInp = document.getElementById('har-catalog-search-input');
        if (newInp) {
          newInp.focus();
          newInp.setSelectionRange(newInp.value.length, newInp.value.length);
        }
      });
    }

    const linkButtons = document.querySelectorAll('.btn-link-catalog-har');
    linkButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const fileName = btn.getAttribute('data-link-har');
        const diskPath = btn.getAttribute('data-disk-path');
        const hash = btn.getAttribute('data-hash');
        btn.disabled = true;
        btn.textContent = 'Verknüpfe...';
        this.handleLinkHar(fileName, diskPath, hash);
      });
    });
  }
}
