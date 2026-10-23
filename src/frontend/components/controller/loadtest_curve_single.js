/** loadtest_curve_single.js – Mixin mit gemeinsam genutzten Kurven-Interaktions-Helfern
 *  (Skript-Fokus/Selektion im Multi-Skript-Graphen, VU-Restberechnung für Prozent-Allokation). */

export const loadtestCurveSingleMixin = {
  _getRemainingVusForPercent() {
    if (!this.activeScenario) return 100;
    const dist = this.activeScenario.scripts_distribution || [];
    let totalAbs = 0;
    dist.forEach(d => {
      if (d.allocation_mode === 'absolute') {
        totalAbs += (parseInt(d.target_vus, 10) || 0);
      }
    });
    return Math.max(0, (this.activeScenario.target_vus || 100) - totalAbs);
  },

  selectScriptCurve(scriptId, force = null) {
    const isScriptsMode = this._getLoadProfileMode && this._getLoadProfileMode() === 'scripts';
    if (force === true) {
      this.selectedScriptCurveId = scriptId;
    } else if (force === false) {
      this.selectedScriptCurveId = null;
    } else {
      this.selectedScriptCurveId = this.selectedScriptCurveId === scriptId ? null : scriptId;
    }

    this.curveScope = isScriptsMode ? (this.selectedScriptCurveId || 'all') : 'all';

    if (force === null) {
      this.render();
      return;
    }

    // 1. Tabellenzeilen visuell hervorheben oder normalisieren
    this.mainContainer?.querySelectorAll('.multi-curve-table-row').forEach(row => {
      const rowId = row.getAttribute('data-script-id');
      const isSelected = this.selectedScriptCurveId === rowId;
      row.classList.toggle('tone-info-bg-strong', isSelected);
      row.classList.toggle('border-l-4', isSelected);
      row.classList.toggle('border-l-sky-400', isSelected);
      row.classList.toggle('font-semibold', isSelected);
      row.classList.toggle('shadow-xs', isSelected);
    });

    // 2. Legenden-Badges über dem Graphen synchron hervorheben
    this.mainContainer?.querySelectorAll('.multi-curve-legend-item').forEach(item => {
      const itemId = item.getAttribute('data-script-id');
      const isSelected = this.selectedScriptCurveId === itemId;
      item.classList.toggle('ring-2', isSelected);
      item.classList.toggle('tone-info-ring', isSelected);
      item.classList.toggle('font-bold', isSelected);
      item.classList.toggle('shadow-sm', isSelected);
    });

    // 3. Stufen-Editor Scope-Buttons synchronisieren
    this.mainContainer?.querySelectorAll('.btn-curve-scope').forEach(btn => {
      const scope = btn.getAttribute('data-scope');
      const isActive = scope === this.curveScope;
      btn.classList.toggle('tone-info-bg-strong', isActive);
      btn.classList.toggle('tone-info-fg', isActive);
      btn.classList.toggle('font-bold', isActive);
      btn.classList.toggle('border', isActive);
      btn.classList.toggle('tone-info-bd', isActive);
    });

    // 4. SVG in-place aktualisieren (bringt die Kurve & Handles des selektierten Skripts in den Vordergrund)
    const svg = this.mainContainer?.querySelector('#loadtest-multi-curve-svg');
    if (svg) {
      this.updateMultiSvgInPlace(svg);
    }
  }
};
