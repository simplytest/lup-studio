/**
 * Modal zum Anlegen und Bearbeiten eines Projekts (k6 oder JMeter)
 * Unterstützt 'create'- und 'edit'-Modus inklusive Icon-Auswahl
 */

import { renderProjectModalTemplate } from './project_modal.template.js';

export class ProjectModal {
  constructor(onProjectCreated, onProjectUpdated) {
    this.onProjectCreated = onProjectCreated;
    this.onProjectUpdated = onProjectUpdated;
    this.availableIcons = ['⚡', '🛒', '🏦', '🚀', '📦', '🌐', '🔒', '📊', '☕', '⚙️', '🎯', '🔥'];
    this.selectedIcon = '⚡';
    this.isCustomIconSelected = false;
    this.mode = 'create'; // 'create' oder 'edit'
    this.editingProject = null;
  }

  open(options = {}) {
    this.close();

    // Ermittle Modus und Daten
    if (typeof options === 'string') {
      // Rückwärtskompatibilität: falls nur ein String übergeben wurde
      this.mode = 'create';
      this.editingProject = null;
      this.defaultWorkspacePath = options;
    } else {
      this.mode = options.mode || 'create';
      this.editingProject = options.project || null;
      this.defaultWorkspacePath = options.defaultWorkspacePath || '';
    }

    const isEdit = this.mode === 'edit' && this.editingProject;

    if (isEdit) {
      this.selectedIcon = this.editingProject.config_json?.icon || (this.editingProject.engine_type === 'k6' ? '⚡' : '☕');
      this.isCustomIconSelected = true;
    } else {
      this.selectedIcon = '⚡';
      this.isCustomIconSelected = false;
    }

    const modal = document.createElement('div');
    modal.id = 'modal-project-create';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = renderProjectModalTemplate({
      isEdit,
      selectedIcon: this.selectedIcon,
      availableIcons: this.availableIcons,
      editingProject: this.editingProject,
      defaultWorkspacePath: this.defaultWorkspacePath
    });

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    // Event Handler
    modal.querySelector('#btn-close-project-modal').onclick = () => this.close();
    modal.querySelector('#btn-cancel-project').onclick = () => this.close();
    modal.querySelector('#btn-submit-project').onclick = () => this.submit();

    // Icon Picker Events
    const iconBtn = modal.querySelector('#btn-project-icon-picker');
    const iconPopover = modal.querySelector('#icon-palette-popover');
    const iconDisplay = modal.querySelector('#selected-icon-display');

    iconBtn.onclick = (e) => {
      e.stopPropagation();
      iconPopover.classList.toggle('hidden');
    };

    modal.querySelectorAll('[data-icon]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.selectedIcon = btn.getAttribute('data-icon');
        this.isCustomIconSelected = true;
        iconDisplay.textContent = this.selectedIcon;
        iconPopover.classList.add('hidden');
      };
    });

    const engineSelect = modal.querySelector('#proj-engine');
    if (engineSelect) {
      engineSelect.onchange = () => {
        if (!this.isCustomIconSelected) {
          this.selectedIcon = engineSelect.value === 'jmeter' ? '☕' : '⚡';
          iconDisplay.textContent = this.selectedIcon;
        }
      };
    }

    // Schließen bei Klick außerhalb des Icon-Popovers
    modal.addEventListener('click', (e) => {
      if (!iconPopover.contains(e.target) && e.target !== iconBtn) {
        iconPopover.classList.add('hidden');
      }
    });
  }

  close() {
    const existing = document.getElementById('modal-project-create');
    if (existing) existing.remove();
  }

  async submit() {
    const errorBox = document.getElementById('project-error-box');
    errorBox.classList.add('hidden');
    const name = document.getElementById('proj-name').value.trim();
    const description = document.getElementById('proj-desc').value.trim();

    if (!name) {
      errorBox.textContent = 'Bitte einen Projektnamen eingeben.';
      errorBox.classList.remove('hidden');
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    if (!token) {
      errorBox.textContent = 'Bitte zuerst anmelden.';
      errorBox.classList.remove('hidden');
      return;
    }

    const submitBtn = document.getElementById('btn-submit-project');
    submitBtn.disabled = true;

    // 1. EDIT-MODUS
    if (this.mode === 'edit' && this.editingProject) {
      submitBtn.textContent = 'Speichere Projekt...';
      try {
        const res = await fetch(`/api/v1/projects/${this.editingProject.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            name,
            description,
            icon: this.selectedIcon
          })
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || 'Fehler beim Aktualisieren des Projekts.');
        }

        this.close();
        if (this.onProjectUpdated) {
          this.onProjectUpdated(data);
        }
      } catch (e) {
        errorBox.textContent = e.message;
        errorBox.classList.remove('hidden');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Änderungen speichern';
      }
      return;
    }

    // 2. CREATE-MODUS
    submitBtn.textContent = 'Erstelle Git-Repo & DB-Eintrag...';
    const engine_type = document.getElementById('proj-engine').value;
    const workspace_path = document.getElementById('proj-workspace').value.trim();

    try {
      const res = await fetch('/api/v1/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name,
          engine_type,
          description,
          icon: this.selectedIcon,
          workspace_path: workspace_path || null
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Erstellen des Projekts fehlgeschlagen.');
      }

      this.close();
      if (this.onProjectCreated) {
        this.onProjectCreated(data);
      }
    } catch (e) {
      errorBox.textContent = e.message;
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Projekt initialisieren';
    }
  }
}
