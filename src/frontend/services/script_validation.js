/**
 * script_validation.js – Skript-Validierungslogik.
 *
 * Jedes Skript trägt Metadaten in script_options_json (DB) bzw. workspace.json:
 *   - last_run_status: "success" | "failed" | null
 *   - last_run_at:     ISO-Zeitstempel | null
 *   - content_hash:    SHA-256 des Inhalts beim letzten erfolgreichen Lauf | null
 *
 * Ein Skript gilt als validiert, wenn:
 *   last_run_status === "success"  UND  content_hash === sha256(aktueller Inhalt)
 *
 * Lokale Runs bleiben lokal (keine Reports im Backend), aber der Validierungs-
 * status wird als leichtgewichtiges Metadatum im Skript gespeichert, damit er
 * über Sessions und Workspace-Klone hinweg erhalten bleibt.
 */
import { apiFetch } from './api_client.js';

/**
 * Berechnet den SHA-256-Hash eines Strings (hex-encoded).
 */
export async function computeContentHash(content) {
  const data = new TextEncoder().encode(content || '');
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Liefert den Validierungsstatus eines Skripts.
 *
 * @param {object} script  Skript-Objekt (mit script_options_json)
 * @param {string} content Aktueller Skript-Inhalt
 * @returns {Promise<{validated: boolean, status: string, lastRunAt: string|null, hashMatches: boolean}>}
 */
export async function getValidationStatus(script, content) {
  const opts = script?.script_options_json || script?.properties || {};
  const lastStatus = opts.last_run_status || null;
  const lastRunAt = opts.last_run_at || null;
  const storedHash = opts.content_hash || null;

  if (!storedHash || lastStatus !== 'success') {
    return {
      validated: false,
      status: lastStatus || 'never',
      lastRunAt,
      hashMatches: false,
    };
  }

  const currentHash = await computeContentHash(content);
  const hashMatches = currentHash === storedHash;

  return {
    validated: hashMatches,
    status: hashMatches ? 'success' : 'stale',
    lastRunAt,
    hashMatches,
  };
}

/**
 * Synchroner Check ohne Hash-Berechnung (für schnelle UI-Entscheidungen,
 * bei denen der Inhalt nicht verfügbar ist).
 *
 * Berücksichtigt das `content_dirty`-Flag, das das Backend beim Speichern
 * eines Skripts setzt. Wenn content_dirty === true, war der letzte erfolgreiche
 * Lauf auf einem aelteren Inhalt (stale).
 */
export function getValidationStatusSync(script) {
  const opts = script?.script_options_json || script?.properties || {};
  const lastStatus = opts.last_run_status || null;
  const lastRunAt = opts.last_run_at || null;
  const hasHash = !!opts.content_hash;
  const isDirty = opts.content_dirty === true;

  return {
    validated: lastStatus === 'success' && hasHash && !isDirty,
    status: isDirty ? 'stale' : (lastStatus || 'never'),
    lastRunAt,
  };
}

/**
 * Speichert den Validierungsstatus eines Skripts (nach lokalem Run).
 *
 * @param {string} projectId
 * @param {string} scriptId
 * @param {{status: string, contentHash: string|null}} param1
 */
export async function updateScriptValidation(projectId, scriptId, { status, contentHash }) {
  const patch = {
    last_run_status: status,
    last_run_at: new Date().toISOString(),
  };
  if (contentHash !== undefined) {
    patch.content_hash = contentHash;
    patch.content_dirty = false;
  }

  const res = await apiFetch(`/api/v1/projects/${projectId}/scripts/${scriptId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ script_options_json: patch }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Validierungs-Update fehlgeschlagen (${res.status})`);
  }
  return res.json();
}

export default {
  computeContentHash,
  getValidationStatus,
  getValidationStatusSync,
  updateScriptValidation,
};
