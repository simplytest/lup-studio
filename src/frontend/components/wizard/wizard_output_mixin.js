/**
 * wizard_output_mixin.js
 * HAR recipe assembly, SHA-256 hashing, Flow/k6/JMeter compilation,
 * and project artifact persistence for RecordingFlowWizard.
 */

import { getHarDisplayName } from './recording_flow_wizard.template.js?v=20261123a';
import { compileFlowToK6 } from '@shared/flow/compile/k6_compiler.js';
import { compileFlowToJMeter } from '@shared/flow/compile/jmeter_compiler.js';

export const wizardOutputMixin = {
  /**
   * Builds the persisted HAR recipe payload linking generated outputs to their source HAR.
   */
  buildHarRecipe(targetName, targetEngine, contentHash) {
    const recipeOnly = targetEngine === 'recipe';
    const recipeEngine = this.selectedOutputTypes.has('jmeter') ? 'jmeter' : 'k6_http';
    const recipeScriptName = this.selectedOutputTypes.has(recipeEngine)
      ? (this.outputNames[recipeEngine] || null)
      : null;
    return {
      version: '2.0',
      source_har_file: this.primaryHarScript?.name || null,
      source_har_id: this.primaryHarScript?.id || null,
      target_engine: recipeOnly ? recipeEngine : targetEngine === 'flow' ? recipeEngine : targetEngine,
      target_script_name: recipeOnly ? null : targetEngine === 'flow'
        ? recipeScriptName
        : targetName,
      generated_content_hash: contentHash,
      resource_filters: {
        documents_html: true,
        api_xhr: true,
        images: !this.filterHideStatic,
        fonts: !this.filterHideStatic,
        stylesheets: !this.filterHideStatic,
        media: !this.filterHideStatic
      },
      filter_assets: this.filterHideStatic,
      filter_scripts: this.filterHideScripts,
      filter_status_304: this.filterHide304,
      excluded_domains: Array.from(this.excludedDomains),
      selected_entry_ids: Array.from(this.primarySelectedEntryIds),
      correlations: this.detectedCorrelations.map(c => ({
        ...c,
        auto_apply: this.approvedCorrelationIds.has(c.id)
      })),
      replay_source_har_file: this.replayHarScript?.name || null,
      replay_source_har_id: this.replayHarScript?.id || null,
      output_types: Array.from(this.selectedOutputTypes),
      output_names: { ...this.outputNames },
      generated_at: new Date().toISOString()
    };
  },

  /**
   * Computes a hex-encoded SHA-256 digest of the generated script content.
   */
  async sha256(content) {
    if (!globalThis.crypto?.subtle) return '';
    const bytes = new TextEncoder().encode(content);
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  },

  /**
   * Validates filenames, compiles selected outputs (Flow, k6, JMeter), and persists them plus recipes.
   */
  async saveSelectedOutputs() {
    if (this.isSavingOutputs || !this.project || !this.primaryHarScript) return;
    const outputTypes = Array.from(this.selectedOutputTypes);
    const saveReplay = this.saveReplayRecording && this.replayAnalysis && !this.replayHarScript?.id;
    if (!outputTypes.length && !this.saveRecipe && !saveReplay) {
      this.showNotice('Wähle mindestens eine Ausgabe, das optionale Rezept oder das Replay-Recording aus.', 'warning');
      return;
    }

    const names = {};
    for (const type of outputTypes) {
      const suffix = type === 'flow' ? '.flow.json' : type === 'jmeter' ? '.jmx' : '.js';
      let name = (this.outputNames[type] || '').trim();
      if (!name) {
        this.showNotice(`Bitte gib einen Dateinamen für ${type} an.`, 'warning');
        return;
      }
      if (!name.toLowerCase().endsWith(suffix)) name = `${name.replace(/\.(flow\.json|flow|js|jmx)$/i, '')}${suffix}`;
      names[type] = name;
      this.outputNames[type] = name;
    }

    const recipeNames = outputTypes.map(type =>
      `${names[type].replace(/\.[^.]+$/, '')}.har.recipe.json`.toLowerCase()
    );
    if (new Set(recipeNames).size !== recipeNames.length) {
      this.showNotice('Die Ausgaben brauchen unterschiedliche Dateistämme, damit ihre Rezepte getrennt bleiben.', 'warning');
      return;
    }

    const targetNames = Object.values(names);
    const collision = targetNames.find(name => (this.project.scripts || []).some(s => s.name === name));
    if (collision) {
      this.showNotice(`„${collision}“ existiert bereits. Bitte ändere den Dateinamen, damit kein vorhandenes Artefakt überschrieben wird.`, 'warning');
      return;
    }
    if (this.saveRecipe && this.primaryHarScript.script_options_json?.har_recipe &&
        !window.confirm('Für dieses Recording ist bereits ein Rezept gespeichert. Soll es durch die aktuelle Filter- und Korrelationskonfiguration ersetzt werden?')) {
      return;
    }

    this.isSavingOutputs = true;
    this.render();
    const savedArtifacts = [];
    const errors = [];
    try {
      if (saveReplay) {
        try {
          const savedReplay = await this.saveHarToProject(
            this.replayHarScript.name,
            this.replayRawHarText,
            this.replayHarScript.script_options_json?.raw_events_json || [],
            this.replayHarScript.script_options_json?.target_url || '',
            this.replayHarScript.display_name
          );
          if (!savedReplay) throw new Error('Das Replay-Recording konnte nicht gespeichert werden.');
          this.replayHarScript = savedReplay;
          this.saveReplayRecording = false;
          savedArtifacts.push({
            type: 'Replay-Recording',
            name: getHarDisplayName(savedReplay)
          });
        } catch (error) {
          errors.push(error.message);
        }
      }

      const flow = outputTypes.length ? this.buildFlowAndCorrelations() : null;
      if (!flow && outputTypes.length) throw new Error('Aus dem ausgewählten Recording konnte kein Flow aufgebaut werden.');

      for (const type of outputTypes) {
        try {
          let content;
          if (type === 'flow') content = JSON.stringify(flow, null, 2);
          else if (type === 'jmeter') content = compileFlowToJMeter(flow);
          else content = compileFlowToK6(flow);

          const targetName = names[type];
          const engine = type === 'flow' ? 'flow' : type;
          const extraOptions = engine === 'flow'
            ? {}
            : { har_recipe: this.buildHarRecipe(targetName, engine, await this.sha256(content)) };
          const saved = await this.saveScriptFileToProject(targetName, content, engine, extraOptions);
          if (!saved) throw new Error(`Speichern von ${targetName} fehlgeschlagen.`);
          savedArtifacts.push({ type: engine, name: saved.name });
        } catch (error) {
          errors.push(error.message);
        }
      }

      if (this.saveRecipe) {
        try {
          const recipe = this.buildHarRecipe('', 'recipe', '');
          const saved = await this.saveHarRecipeToSource(recipe);
          if (!saved) throw new Error('Das Rezept konnte am Quell-Recording nicht gespeichert werden.');
          savedArtifacts.push({
            type: 'Rezept',
            name: `${getHarDisplayName(this.primaryHarScript)}: Rezept`
          });
        } catch (error) {
          errors.push(error.message);
        }
      }

      this.outputArtifacts.push(...savedArtifacts.filter(item => item.type !== 'Replay-Recording'));
      this.updateArtifactStack();
      if (this.onProjectUpdated && savedArtifacts.length) await this.onProjectUpdated();
      const summary = savedArtifacts.length
        ? `Gespeichert: ${savedArtifacts.map(item => item.name).join(', ')}.`
        : 'Es wurde kein Artefakt gespeichert.';
      this.showNotice(errors.length ? `${summary} Fehler: ${errors.join(' ')}` : summary, errors.length ? 'warning' : 'success');
    } catch (error) {
      this.showNotice(error.message, 'error');
    } finally {
      this.isSavingOutputs = false;
      this.render();
    }
  },

  /**
   * Saves the HAR recipe directly onto the primary source HAR script metadata.
   */
  async saveHarRecipeToSource(recipe) {
    if (!this.project || !this.primaryHarScript?.id) return null;
    const token = localStorage.getItem('luprunner_token');
    const response = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.primaryHarScript.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ script_options_json: { har_recipe: recipe } })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.detail || 'Das Rezept konnte nicht gespeichert werden.');
    }
    const updated = await response.json();
    this.primaryHarScript = { ...this.primaryHarScript, ...updated };
    this.project.scripts = (this.project.scripts || []).map(script =>
      script.id === updated.id ? { ...script, ...updated } : script
    );
    return updated;
  },

  /**
   * Creates a new compiled script or flow artifact inside the active project.
   */
  async saveScriptFileToProject(filename, content, targetEngine, extraOptions = {}, folderId = null, refreshProject = false) {
    if (!this.project) return null;
    const token = localStorage.getItem('luprunner_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };

    try {
      const res = await fetch(`/api/v1/projects/${this.project.id}/scripts`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: filename,
          folder_id: folderId,
          content,
          script_options_json: {
            target_engine: targetEngine,
            source_har_id: this.primaryHarScript?.id || null,
            source_har_file: this.primaryHarScript?.name || null,
            ...extraOptions
          }
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Speichern fehlgeschlagen');
      }
      const saved = await res.json();
      this.project.scripts = [...(this.project.scripts || []), saved];
      if (refreshProject && this.onProjectUpdated) await this.onProjectUpdated();
      return saved;
    } catch (e) {
      this.showNotice(e.message, 'error');
      return null;
    }
  }
};
