import { renderHelpModalTemplate } from './help_modal.template.js';

/**
 * HelpModal Komponente.
 * Steuert das Ein- und Ausblenden des Hilfe- und Tastaturkürzel-Dialogs.
 */
export class HelpModal {
  constructor() {
    this.modalId = 'modal-help-shortcuts';
  }

  open() {
    this.close();

    const modal = document.createElement('div');
    modal.id = this.modalId;
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 select-none';
    modal.innerHTML = renderHelpModalTemplate();

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    this.bindEvents(modal);
  }

  close() {
    const existing = document.getElementById(this.modalId);
    if (existing) existing.remove();
  }

  bindEvents(modal) {
    const btnClose = modal.querySelector('#btn-close-help');
    if (btnClose) btnClose.onclick = () => this.close();

    const btnDismiss = modal.querySelector('#btn-dismiss-help');
    if (btnDismiss) btnDismiss.onclick = () => this.close();

    // Schließen per Klick auf den Hintergrund
    modal.onclick = (e) => {
      if (e.target === modal) this.close();
    };

    // Schließen per Escape-Taste
    const handleKeydown = (e) => {
      if (e.key === 'Escape') {
        this.close();
        document.removeEventListener('keydown', handleKeydown);
      }
    };
    document.addEventListener('keydown', handleKeydown);
  }
}
