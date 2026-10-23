import { escapeHtml } from '../../../utils/html.js';
/**
 * 8. MODAL: LIVE-TEST LOGISCHE ROW (FEED SIMULATION)
 */
export function renderTestLogicalRowModalTemplate({ pool, resultRows = [], exhausted = false, exhaustedColumn = null, isLoading = false }) {
  const cols = pool.columns || [];

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="play" class="w-4 h-4 tone-success-fg"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">Live-Feed Test: '${escapeHtml(pool.name)}'</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 space-y-4 text-xs">
          <p class="text-[var(--text-subtle)]">
            Simuliert den Datenabruf einer Lasttest-VU. Angefragte Spalten werden aus der <strong>Prod-Testdatenbank</strong> bezogen. 
            Unique-Werte werden atomar per LPOP verbraucht!
          </p>

          <!-- Spaltenauswahl & Batch-Size -->
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
            <div class="font-bold text-[10px] uppercase text-[var(--text-muted)]">Abzufragende Spalten wählen</div>
            <div class="flex flex-wrap gap-2" id="test-feed-columns-selection">
              ${cols.map(c => `
                <label class="px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center space-x-1.5 cursor-pointer text-xs font-mono">
                  <input type="checkbox" name="test_col" value="${escapeHtml(c.column_name)}" checked class="tone-success-fg rounded focus:ring-0" />
                  <span>${escapeHtml(c.column_name)}</span>
                </label>
              `).join('')}
            </div>

            <div class="flex items-center space-x-3 pt-2 border-t border-[var(--border-color)]/60">
              <label class="text-[11px] text-[var(--text-muted)]">Batch-Größe:</label>
              <select id="select-test-batch-count" class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono">
                <option value="1">1 Row (Single)</option>
                <option value="10" selected>10 Rows (VU Batch-Prefetch)</option>
                <option value="25">25 Rows</option>
              </select>

              <button id="btn-execute-test-feed" class="btn px-4 py-1.5 rounded tone-success-solid hover-tone-success-solid text-white font-medium flex items-center space-x-1.5 shadow-sm">
                <i data-lucide="sparkles" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
                <span>Jetzt abrufen</span>
              </button>
            </div>
          </div>

          <!-- Ergebnis-Anzeige -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <span class="font-bold text-[10px] uppercase text-[var(--text-muted)]">Ergebnis (${resultRows.length} Zeilen)</span>
              ${exhausted ? `
                <span class="px-2 py-0.5 rounded tone-danger-bg tone-danger-fg border tone-danger-bd font-bold text-[10px]">
                  ⚠️ POOL ERSCHÖPFT (Spalte: ${escapeHtml(exhaustedColumn)})
                </span>
              ` : ''}
            </div>

            <pre class="w-full h-56 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3 text-xs font-mono tone-success-fg overflow-y-auto">${resultRows.length > 0
      ? escapeHtml(JSON.stringify(resultRows, null, 2))
      : '// Klicken Sie auf "Jetzt abrufen", um Testdaten live aus Prod zu ziehen.'
    }</pre>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end">
          <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Schließen</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 9. MODAL: GENERISCHER CODE-SNIPPET GENERATOR (k6 & JMeter TdmClient)
 */
export function renderCodeSnippetModalTemplate({ pool, cols = [], activeTab = 'k6' }) {
  const colNames = cols.map(c => c.column_name);
  const jsonCols = JSON.stringify(colNames);
  const jsonColsGroovy = `[${colNames.map(c => `'${c}'`).join(', ')}]`;

  const k6SampleCode = `import http from 'k6/http';
import { check } from 'k6';
import { TdmClient } from './lib/tdm.js';

// 1. In init-Phase: TdmClient verbinden (direkte Redis RESP-Verbindung!)
const tdm = new TdmClient(__ENV.LUP_REDIS_URL || 'redis://localhost:6380');
tdm.connect();

export default function () {
  // 2. Lesender Zugriff: EXAKT die angefragten Spalten werden zurückgeliefert
  // Ein interner Spalten-Puffer holt automatisch im Batch (z.B. 10 Stück) aus Redis nach,
  // sobald für eine Spalte keine Daten mehr vorliegen.
  const record1 = tdm.getRecord('${escapeHtml(pool.name)}', ${jsonCols});
  // record1 enthält genau: { ${colNames[0] || 'col1'}: "...", ${colNames[1] || 'col2'}: "..." }

  // Beispiel-Request:
  const res = http.post('https://api.example.com/checkout', JSON.stringify(record1), {
    headers: { 'Content-Type': 'application/json' }
  });
  check(res, { 'status is 200': (r) => r.status === 200 });

  // 3. Nachfolgender Zugriff mit ANDERER Spaltenauswahl:
  // tdm liefert nur die hier geforderten Spalten zurück.
  // Werte aus noch gefüllten Puffern werden ohne Redis-Call bedient; nicht mehr genutzte Spalten verfallen am Ende.
  const record2 = tdm.getRecord('${escapeHtml(pool.name)}', ['${colNames[0] || 'col1'}']);

  // 4. Schreibender Zugriff (optional: neu erzeugte IDs zurück in Pool schreiben):
  // tdm.writeValue('${escapeHtml(pool.name)}', '${colNames[0] || 'id'}', 'NEW_VAL_99', 'append');
}

export function teardown() {
  // 5. In teardown-Phase: Verbindung sauber schließen
  tdm.disconnect();
}`;

  const jmeterSampleCode = `// ====================================================================
// Apache JMeter JSR223 PreProcessor oder Sampler (Groovy)
// Direkter Testdaten-Zugriff via TdmClient (Redis RESP Protokoll)
// ====================================================================
import luprunner.tdm.TdmClient

// 1. Client holen / verbinden (wird automatisch pro VU-Thread gecacht)
def tdm = TdmClient.getOrCreate(vars)

// 2. Lesender Zugriff: Liefert EXAKT die geforderten Spalten
// Spalten-Puffer holt automatisch im Batch (z. B. 10 Stück) aus Redis nach, sobald leer.
def record = tdm.getRecord("${escapeHtml(pool.name)}", ${jsonColsGroovy})

// 3. Werte direkt in JMeter-Variablen injizieren (\${${colNames[0] || 'spalte'}}, etc.)
// Steht danach in allen nachfolgenden Samplern als Standard-JMeter-Variable bereit:
tdm.injectVars(vars, record)

// 4. Weiterer Zugriff mit Teilmenge von Spalten (z. B. nur eine Spalte):
// def partial = tdm.getRecord("${escapeHtml(pool.name)}", ['${colNames[0] || 'spalte'}'])

// 5. (Optional) Schreibender Zugriff (neu erzeugte IDs zurückschreiben):
// tdm.writeValue("${escapeHtml(pool.name)}", "${colNames[0] || 'id'}", "NEW_ORDER_99", "append")

// 6. In tearDown Thread Group (JSR223 Sampler) sauber schließen:
// TdmClient.closeFrom(vars)`;

  const currentCode = activeTab === 'jmeter' ? jmeterSampleCode : k6SampleCode;

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg tone-success-bg tone-success-fg border tone-success-bd">
              <i data-lucide="code" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Skript-Integration für '${escapeHtml(pool.name)}'</h3>
              <p class="text-[11px] text-[var(--text-subtle)]">Generischer TdmClient für k6 & Apache JMeter</p>
            </div>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Tab-Leiste (k6 vs JMeter) -->
        <div class="flex items-center space-x-2 px-5 pt-3 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] shrink-0">
          <button id="tab-btn-k6" class="tab-snippet-btn px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-colors flex items-center space-x-1.5 border-b-2 ${activeTab === 'k6' ? 'tone-success-fg tone-success-bd bg-[var(--bg-surface)]' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] border-transparent'}" data-tab="k6">
            <i data-lucide="zap" class="w-3.5 h-3.5"></i>
            <span>k6 (JavaScript)</span>
          </button>
          <button id="tab-btn-jmeter" class="tab-snippet-btn px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-colors flex items-center space-x-1.5 border-b-2 ${activeTab === 'jmeter' ? 'tone-success-fg tone-success-bd bg-[var(--bg-surface)]' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] border-transparent'}" data-tab="jmeter">
            <i data-lucide="cpu" class="w-3.5 h-3.5"></i>
            <span>Apache JMeter (Groovy / JSR223)</span>
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-4 text-xs font-mono flex-1">
          <div class="flex items-center justify-between">
            <span class="text-[var(--text-subtle)] text-[11px]">
              ${activeTab === 'jmeter' ? 'Groovy JSR223 Schnipsel (ohne externe JARs, pure RESP-Kommunikation):' : 'k6 ECMAScript Schnipsel (direkte Redis RESP-Verbindung):'}
            </span>
            <button id="btn-copy-code-snippet" class="px-2.5 py-1 rounded tone-success-solid hover-tone-success-solid text-white font-medium flex items-center space-x-1 transition-colors text-[11px]">
              <i data-lucide="copy" class="w-3 h-3"></i>
              <span>Code kopieren</span>
            </button>
          </div>

          <pre id="pre-snippet-code" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3.5 text-xs tone-success-fg overflow-x-auto select-all font-mono leading-relaxed max-h-[340px]">${escapeHtml(currentCode)}</pre>

          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-1.5 text-[11px] text-[var(--text-muted)] font-sans">
            <div class="flex items-center space-x-1.5 tone-success-fg font-bold">
              <i data-lucide="check-circle" class="w-3.5 h-3.5"></i>
              <span>${activeTab === 'jmeter' ? 'JMeter Groovy Integration' : 'k6 Integration'}</span>
            </div>
            <p class="leading-relaxed">
              ${activeTab === 'jmeter'
      ? 'Der JMeter <code>TdmClient</code> puffert Daten <strong>automatisch pro Spalte im Speicher</strong>. <code>getRecord(pool, cols)</code> liefert nur die geforderten Spalten. Ein neuer Batch wird nur für Spalten mit leerem Puffer aus Redis geholt. <code>injectVars(vars, record)</code> setzt alle Spaltenwerte direkt als JMeter-Variablen <code>\${spalte}</code>.'
      : 'Der k6 <code>TdmClient</code> puffert Daten <strong>automatisch pro Spalte im Speicher</strong>. <code>getRecord(pool, cols)</code> liefert genau die angefragten Spalten. Ein neuer Batch wird nur für Spalten mit leerem Puffer aus Redis geholt; ungenutzte Spalten verfallen am Ende sauber.'}
            </p>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end shrink-0">
          <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Schließen</button>
        </div>
      </div>
    </div>
  `;
}

// Rückwärtskompatibler Alias
export const renderK6SnippetModalTemplate = renderCodeSnippetModalTemplate;

