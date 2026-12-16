/**
 * settings_llm_har_mixin.js
 * Multi-provider AI/LLM configuration and HAR auto-filter event handlers for SettingsView.
 * Pure controller mixin without inline HTML (AGENTS.md §1).
 */

import {
  renderConnectionTestLoadingTemplate,
  renderModelDatalistOptionsTemplate
} from './settings_view.template.js';
import { testLlmProvider } from '@shared/flow/correlate/llm_client.js';

const LLM_PROVIDER_KEYS = ['ollama', 'gemini', 'openai', 'anthropic'];

const DEFAULT_HAR_FILTER_SETTINGS = Object.freeze({
  filterStaticAssets: true,
  ignoredExtensions: '.png, .jpg, .jpeg, .gif, .svg, .webp, .ico, .woff, .woff2, .ttf, .eot, .otf, .css, .map, .mp4, .webm',
  filterTrackingDomains: true,
  blacklistedDomains: 'google-analytics.com, googletagmanager.com, doubleclick.net, facebook.net, connect.facebook.net, hotjar.com, sentry.io, newrelic.com, segment.io, clarita.com, scorecardresearch.com, matomo, piwik',
  stripQueryParams: true,
  ignoredQueryParams: 'utm_source, utm_medium, utm_campaign, utm_term, utm_content, fbclid, gclid, _ga, _gl, mc_cid, mc_eid',
  filterStatus304: true,
  autoCleanOnRecord: true
});

/**
 * Returns a fresh mutable copy of the default HAR auto-filter configuration.
 */
export function createDefaultHarFilterSettings() {
  return { ...DEFAULT_HAR_FILTER_SETTINGS };
}

/**
 * Merges a shallow patch into the cached localStorage settings object.
 */
function patchLocalSettings(patch) {
  try {
    const raw = localStorage.getItem('luprunner_settings');
    const current = raw ? JSON.parse(raw) : {};
    localStorage.setItem('luprunner_settings', JSON.stringify({ ...current, ...patch }));
  } catch (e) {
    // Ignore malformed or unavailable localStorage entries.
  }
}

export const settingsLlmHarMixin = {
  /**
   * Binds multi-provider LLM switching, connection testing, model discovery, and saving.
   */
  attachLlmEvents() {
    const providerSelect = this.mainContainer.querySelector('#input-llm-provider');
    if (providerSelect) {
      providerSelect.onchange = () => {
        const active = providerSelect.value;
        this.mainContainer.querySelectorAll('[data-llm-panel]').forEach(panel => {
          panel.classList.toggle('hidden', panel.getAttribute('data-llm-panel') !== active);
        });
        if (this.hasProviderKey(active)) {
          this.fetchLlmModels(active, { silent: true });
        }
      };
    }

    const testBtn = this.mainContainer.querySelector('#btn-test-llm-conn');
    if (testBtn) {
      testBtn.onclick = async () => {
        const provider = this.mainContainer.querySelector('#input-llm-provider')?.value || 'ollama';
        const config = this.collectLlmProviderConfig(provider);
        testBtn.disabled = true;
        testBtn.innerHTML = renderConnectionTestLoadingTemplate();
        if (window.lucide) window.lucide.createIcons();

        try {
          const status = await testLlmProvider(provider, config);
          this.llmStatus = { ...status, online: !!status.ok, available: !!status.ok };
          if (status.ok) {
            const count = status.models?.length || 0;
            const modelNames = status.models?.slice(0, 3).join(', ') || 'keine';
            this.showNotification(
              `${status.label || provider} verbunden! ${count} Modell${count === 1 ? '' : 'e'} gefunden (${modelNames}).`,
              'success'
            );
          } else {
            this.showNotification(
              `${status.label || provider} nicht erreichbar: ${status.message || 'Verbindung abgelehnt'}`,
              'error'
            );
          }
        } catch (e) {
          this.llmStatus = { ok: false, online: false, available: false, error: e.message };
          this.showNotification(`Fehler beim Verbindungstest: ${e.message}`, 'error');
        } finally {
          this.renderMain();
        }
      };
    }

    const saveBtn = this.mainContainer.querySelector('#btn-save-llm-settings');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        const provider = this.mainContainer.querySelector('#input-llm-provider')?.value || 'ollama';
        const temperature = parseFloat(this.mainContainer.querySelector('#input-llm-temp')?.value || '0.2');
        const timeoutSeconds = parseInt(this.mainContainer.querySelector('#input-llm-timeout')?.value || '180', 10);

        const providers = { ...this.llmSettings.providers };
        for (const key of LLM_PROVIDER_KEYS) {
          providers[key] = { ...providers[key], ...this.collectLlmProviderConfig(key) };
        }

        this.llmSettings = { provider, temperature, timeoutSeconds, providers };

        // Maintain legacy localStorage keys for older Flow Studio instances.
        patchLocalSettings({
          ollama_endpoint: providers.ollama.endpoint,
          ollama_model: providers.ollama.model,
          ollama_temperature: temperature,
          ollama_timeout: timeoutSeconds
        });

        await this.persistSettings({ llmSettings: this.llmSettings });
        this.showNotification('KI- & LLM-Einstellungen erfolgreich gespeichert.');
      };
    }

    // Automatically prefetch models for the active provider on initial render.
    const activeProvider = this.mainContainer.querySelector('#input-llm-provider')?.value || 'ollama';
    if (this.hasProviderKey(activeProvider) && !this.llmModels[activeProvider]) {
      this.fetchLlmModels(activeProvider, { silent: true });
    }
  },

  /**
   * Checks whether the provider has sufficient credentials/endpoint configured to query models.
   */
  hasProviderKey(provider) {
    const config = this.collectLlmProviderConfig(provider);
    if (provider === 'ollama') return !!config.endpoint;
    return !!config.apiKey;
  },

  /**
   * Updates a provider's model <datalist> in-place to preserve input focus and draft text.
   */
  updateModelDatalist(provider, models) {
    const datalist = this.mainContainer.querySelector(`#llm-${provider}-models`);
    if (!datalist) return;
    datalist.innerHTML = renderModelDatalistOptionsTemplate(models);
  },

  /**
   * Queries available models for a provider and populates its datalist.
   */
  async fetchLlmModels(provider, options = {}) {
    const silent = !!options.silent;
    try {
      const config = this.collectLlmProviderConfig(provider);
      const status = await testLlmProvider(provider, config, 12000);
      if (status.ok) {
        this.llmModels[provider] = status.models || [];
        this.updateModelDatalist(provider, status.models);
        this.llmStatus = { ...status, online: true, available: true };
        if (!silent) {
          const count = status.models?.length || 0;
          this.showNotification(
            `${status.label || provider}: ${count} Modell${count === 1 ? '' : 'e'} verfügbar.`,
            'success'
          );
        }
      } else if (!silent) {
        this.llmStatus = { ...status, online: false, available: false };
        this.showNotification(
          `${status.label || provider} nicht erreichbar: ${status.message || 'Verbindung abgelehnt'}`,
          'error'
        );
      }
    } catch (e) {
      if (!silent) {
        this.showNotification(`Fehler beim Abruf der Modelle: ${e.message}`, 'error');
      }
    }
  },

  /**
   * Reads form inputs for the requested LLM provider from the active DOM.
   */
  collectLlmProviderConfig(provider) {
    const val = (selector) => this.mainContainer.querySelector(selector)?.value?.trim() || '';
    if (provider === 'ollama') {
      return { endpoint: val('#input-llm-ollama-endpoint'), model: val('#input-llm-ollama-model') };
    }
    if (provider === 'gemini') {
      return { apiKey: val('#input-llm-gemini-apikey'), model: val('#input-llm-gemini-model') };
    }
    if (provider === 'openai') {
      return {
        apiKey: val('#input-llm-openai-apikey'),
        model: val('#input-llm-openai-model'),
        baseUrl: val('#input-llm-openai-baseurl')
      };
    }
    if (provider === 'anthropic') {
      return { apiKey: val('#input-llm-anthropic-apikey'), model: val('#input-llm-anthropic-model') };
    }
    return {};
  },

  /**
   * Binds HAR auto-filter reset and persistence controls.
   */
  attachHarFilterEvents() {
    const resetBtn = this.mainContainer.querySelector('#btn-reset-har-filters');
    if (resetBtn) {
      resetBtn.onclick = () => {
        this.harFilterSettings = createDefaultHarFilterSettings();
        this.renderMain();
        this.showNotification('Standard-Filterregeln wurden geladen.');
      };
    }

    const saveBtn = this.mainContainer.querySelector('#btn-save-har-filters');
    if (!saveBtn) return;

    saveBtn.onclick = async () => {
      const readChecked = (sel) => this.mainContainer.querySelector(sel)?.checked ?? true;
      const readValue = (sel) => this.mainContainer.querySelector(sel)?.value?.trim() || '';

      this.harFilterSettings = {
        filterStaticAssets: readChecked('#cb-filter-static-assets'),
        ignoredExtensions: readValue('#input-ignored-extensions'),
        filterTrackingDomains: readChecked('#cb-filter-tracking-domains'),
        blacklistedDomains: readValue('#input-blacklisted-domains'),
        stripQueryParams: readChecked('#cb-strip-query-params'),
        ignoredQueryParams: readValue('#input-ignored-params'),
        filterStatus304: readChecked('#cb-filter-304'),
        autoCleanOnRecord: readChecked('#cb-auto-clean-on-record')
      };

      // Cache HAR filter rules in localStorage for HAR Studio access.
      patchLocalSettings({ harFilterSettings: this.harFilterSettings });

      await this.persistSettings({
        harFilterSettings: this.harFilterSettings
      });

      this.showNotification('HAR Auto-Filterregeln erfolgreich gespeichert.');
    };
  }
};
