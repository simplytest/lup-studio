/**
 * jmeter_palette.template.js
 * Katalog aller Apache JMeter Standard-Elemente gruppiert exakt nach dem originalen JMeter-Kontextmenü:
 * - Threads (Users)
 * - Sampler
 * - Logic Controller
 * - Assertions
 * - Timer
 * - Pre Processors
 * - Post Processors
 * - Config Element
 * - Listener
 *
 * Implementierte Top-Elemente sind farbig, interaktiv und einfügbar.
 * Noch nicht implementierte Elemente sind grau dargestellt (mit "Geplant"-Status),
 * sodass der Benutzer die vollständige Roadmap sieht und Elemente schrittweise aktiviert werden können.
 *
 * Strikte Clean-Code-Trennung (AGENTS.md Regel 1).
 */

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const JMETER_PALETTE_CATEGORIES = [
  {
    id: 'threads',
    name: 'Threads (Users)',
    icon: 'users',
    color: 'text-emerald-400',
    elements: [
      { tag: 'ThreadGroup', name: 'Thread Gruppe', desc: 'Standard Benutzer-Szenario & VU Steuerung', isImplemented: true, icon: 'users' },
      { tag: 'SetupThreadGroup', name: 'setUp Thread Gruppe', desc: 'Wird vor dem eigentlichen Lasttest ausgeführt', isImplemented: true, icon: 'play' },
      { tag: 'PostThreadGroup', name: 'tearDown Thread Gruppe', desc: 'Wird nach dem Lasttest zur Bereinigung ausgeführt', isImplemented: true, icon: 'check-square' },
      { tag: 'OpenModelThreadGroup', name: 'Open Model Thread Group', desc: 'Variable Ankunftsraten für Lasttests', isImplemented: false, icon: 'trending-up' }
    ]
  },
  {
    id: 'samplers',
    name: 'Sampler',
    icon: 'globe',
    color: 'text-sky-400',
    elements: [
      { tag: 'HTTPSamplerProxy', name: 'HTTP Request', desc: 'GET, POST, PUT, DELETE REST/Web-Aufruf', isImplemented: true, icon: 'globe' },
      { tag: 'TestAction', name: 'Flow Control Action', desc: 'Pausieren, Verzögern oder Stoppen von Threads', isImplemented: true, icon: 'pause-circle' },
      { tag: 'JSR223Sampler', name: 'JSR223 Sampler', desc: 'Groovy Scripting für komplexe Logik', isImplemented: true, icon: 'code-2' },
      { tag: 'DebugSampler', name: 'Debug Sampler', desc: 'Gibt alle JMeter-Variablen & Properties aus', isImplemented: true, icon: 'bug' },
      { tag: 'BeanShellSampler', name: 'BeanShell Sampler', desc: 'Java-ähnliche Skripte ausführen', isImplemented: false, icon: 'coffee' },
      { tag: 'JavaSampler', name: 'Java Request', desc: 'Eigene Java-Klassen ausführen', isImplemented: false, icon: 'terminal' },
      { tag: 'JDBCSampler', name: 'JDBC Request', desc: 'SQL-Queries an relationale Datenbanken', isImplemented: false, icon: 'database' },
      { tag: 'TCPSampler', name: 'TCP Sampler', desc: 'Direkte TCP-Socket-Verbindungen', isImplemented: false, icon: 'network' },
      { tag: 'FTPSampler', name: 'FTP Request', desc: 'FTP Datei-Upload und -Download', isImplemented: false, icon: 'folder-up' },
      { tag: 'PublisherSampler', name: 'JMS Publisher', desc: 'Nachrichten an JMS Queues/Topics senden', isImplemented: false, icon: 'send' },
      { tag: 'SubscriberSampler', name: 'JMS Subscriber', desc: 'Nachrichten von JMS Queues empfangen', isImplemented: false, icon: 'inbox' },
      { tag: 'PointToPointSampler', name: 'JMS Point-to-Point', desc: 'Punkt-zu-Punkt JMS Messaging', isImplemented: false, icon: 'arrow-right-left' },
      { tag: 'JUnitSampler', name: 'JUnit Request', desc: 'JUnit Testfälle als Lasttest ausführen', isImplemented: false, icon: 'check-circle' },
      { tag: 'MailReaderSampler', name: 'Mail Reader Sampler', desc: 'E-Mails via POP3 oder IMAP lesen', isImplemented: false, icon: 'mail' },
      { tag: 'SmtpSampler', name: 'SMTP Sampler', desc: 'E-Mails via SMTP versenden', isImplemented: false, icon: 'send' },
      { tag: 'SystemSampler', name: 'OS Process Sampler', desc: 'Lokales Kommandozeilen-Skript starten', isImplemented: false, icon: 'cpu' },
      { tag: 'BoltSampler', name: 'Bolt Request', desc: 'Cypher-Queries an Neo4j Graph-Datenbank', isImplemented: false, icon: 'git-commit' }
    ]
  },
  {
    id: 'controllers',
    name: 'Logic Controller',
    icon: 'folder-git-2',
    color: 'text-amber-400',
    elements: [
      { tag: 'TransactionController', name: 'Transaction Controller', desc: 'Klammert Einzelschritte zu einer Transaktion', isImplemented: true, icon: 'folder-git-2' },
      { tag: 'LoopController', name: 'Loop Controller', desc: 'Schleife für eine feste Anzahl von Durchläufen', isImplemented: true, icon: 'repeat' },
      { tag: 'IfController', name: 'If Controller', desc: 'Führt Kinder nur bei zutreffender Bedingung aus', isImplemented: true, icon: 'git-branch' },
      { tag: 'WhileController', name: 'While Controller', desc: 'Schleife solange Bedingung wahr ist', isImplemented: true, icon: 'refresh-cw' },
      { tag: 'ForeachController', name: 'ForEach Controller', desc: 'Iteriert über eine Liste von Variablen', isImplemented: true, icon: 'list-ordered' },
      { tag: 'OnceOnlyController', name: 'Once Only Controller', desc: 'Wird nur 1x pro Thread/VU ausgeführt', isImplemented: true, icon: 'check-circle' },
      { tag: 'GenericController', name: 'Simple Controller', desc: 'Reiner logischer Ordner ohne Einfluss auf Ablauf', isImplemented: true, icon: 'folder' },
      { tag: 'InterleaveControl', name: 'Interleave Controller', desc: 'Wechselt in jeder Iteration zum nächsten Kind', isImplemented: false, icon: 'shuffle' },
      { tag: 'RandomController', name: 'Random Controller', desc: 'Führt bei jeder Iteration ein zufälliges Kind aus', isImplemented: false, icon: 'dices' },
      { tag: 'RandomOrderController', name: 'Random Order Controller', desc: 'Führt alle Kinder in zufälliger Reihenfolge aus', isImplemented: false, icon: 'shuffle' },
      { tag: 'ThroughputController', name: 'Throughput Controller', desc: 'Steuert die Ausführungshäufigkeit prozentual', isImplemented: false, icon: 'gauge' },
      { tag: 'RunTime', name: 'Runtime Controller', desc: 'Begrenzt Ausführung auf eine maximale Dauer (s)', isImplemented: false, icon: 'timer' },
      { tag: 'SwitchController', name: 'Switch Controller', desc: 'Wählt Kind anhand eines Index oder Namens', isImplemented: false, icon: 'split' },
      { tag: 'CriticalSectionController', name: 'Critical Section Controller', desc: 'Stellt sicher, dass immer nur 1 Thread ausführt', isImplemented: false, icon: 'lock' },
      { tag: 'ModuleController', name: 'Module Controller', desc: 'Wiederverwendung bestehender Test-Fragmente', isImplemented: false, icon: 'copy' },
      { tag: 'IncludeController', name: 'Include Controller', desc: 'Bindet eine externe JMX-Testdatei ein', isImplemented: false, icon: 'file-input' },
      { tag: 'RecordingController', name: 'Recording Controller', desc: 'Standardziel für den Test Script Recorder', isImplemented: false, icon: 'disc' }
    ]
  },
  {
    id: 'assertions',
    name: 'Assertions',
    icon: 'check-circle-2',
    color: 'text-green-400',
    elements: [
      { tag: 'ResponseAssertion', name: 'Response Assertion', desc: 'Prüft Statuscode, Header oder Response-Body', isImplemented: true, icon: 'check-circle-2' },
      { tag: 'JSONPathAssertion', name: 'JSON Assertion', desc: 'Prüft Werte in JSON-Antworten per JSONPath', isImplemented: true, icon: 'brackets' },
      { tag: 'DurationAssertion', name: 'Duration Assertion', desc: 'Fehler, wenn Antwortzeit ein Limit überschreitet', isImplemented: true, icon: 'hourglass' },
      { tag: 'SizeAssertion', name: 'Size Assertion', desc: 'Prüft Antwortgröße in Bytes', isImplemented: false, icon: 'hard-drive' },
      { tag: 'XMLAssertion', name: 'XML Assertion', desc: 'Prüft XML-Antwort auf Wohlgeformtheit', isImplemented: false, icon: 'file-code' },
      { tag: 'XPathAssertion', name: 'XPath Assertion', desc: 'Validiert Antwort per XPath-Ausdruck', isImplemented: false, icon: 'file-search' },
      { tag: 'XPath2Assertion', name: 'XPath2 Assertion', desc: 'Erweiterte XPath2-Validierung', isImplemented: false, icon: 'file-search-2' },
      { tag: 'JSONJMESPathAssertion', name: 'JSON JMESPath Assertion', desc: 'Prüft JSON per JMESPath-Abfrage', isImplemented: false, icon: 'code' },
      { tag: 'HTMLAssertion', name: 'HTML Assertion', desc: 'Prüft HTML mit JTidy auf Syntaxfehler', isImplemented: false, icon: 'file-text' },
      { tag: 'JSR223Assertion', name: 'JSR223 Assertion', desc: 'Benutzerdefinierte Prüfungen mit Groovy', isImplemented: false, icon: 'code-2' },
      { tag: 'BeanShellAssertion', name: 'BeanShell Assertion', desc: 'Prüfung per BeanShell-Skript', isImplemented: false, icon: 'coffee' },
      { tag: 'MD5HexAssertion', name: 'MD5Hex Assertion', desc: 'Prüft MD5-Prüfsumme der Serverantwort', isImplemented: false, icon: 'hash' },
      { tag: 'CompareAssertion', name: 'Compare Assertion', desc: 'Vergleicht Ergebnisse mehrerer Sampler', isImplemented: false, icon: 'diff' }
    ]
  },
  {
    id: 'timers',
    name: 'Timer',
    icon: 'clock',
    color: 'text-yellow-400',
    elements: [
      { tag: 'ConstantTimer', name: 'Constant Timer', desc: 'Statische Denkzeit zwischen Anfragen (ms)', isImplemented: true, icon: 'clock' },
      { tag: 'UniformRandomTimer', name: 'Uniform Random Timer', desc: 'Zufällige Pause mit gleichmäßiger Verteilung', isImplemented: true, icon: 'clock-4' },
      { tag: 'GaussianRandomTimer', name: 'Gaussian Random Timer', desc: 'Normalverteilte Pause (Gaußsche Glockenkurve)', isImplemented: true, icon: 'activity' },
      { tag: 'PoissonRandomTimer', name: 'Poisson Random Timer', desc: 'Poisson-verteilte Pausenzeiten', isImplemented: false, icon: 'bar-chart-2' },
      { tag: 'ConstantThroughputTimer', name: 'Constant Throughput Timer', desc: 'Drosselt Threads auf Ziel-Durchsatz (req/min)', isImplemented: false, icon: 'sliders' },
      { tag: 'PreciseThroughputTimer', name: 'Precise Throughput Timer', desc: 'Präzise Poisson-Durchsatzsteuerung', isImplemented: false, icon: 'gauge' },
      { tag: 'SyncTimer', name: 'Synchronizing Timer', desc: 'Rendezvous: Hält Threads an bis N VUs bereitstehen', isImplemented: false, icon: 'users-2' },
      { tag: 'JSR223Timer', name: 'JSR223 Timer', desc: 'Berechnet Pausenzeit dynamisch via Groovy', isImplemented: false, icon: 'code-2' },
      { tag: 'BeanShellTimer', name: 'BeanShell Timer', desc: 'Denkzeit per BeanShell-Skript berechnen', isImplemented: false, icon: 'coffee' }
    ]
  },
  {
    id: 'preprocessors',
    name: 'Pre Processors',
    icon: 'arrow-left-right',
    color: 'text-violet-400',
    elements: [
      { tag: 'UserParameters', name: 'User Parameters', desc: 'Definiert benutzerspezifische Parameter für Threads', isImplemented: true, icon: 'sliders' },
      { tag: 'JSR223PreProcessor', name: 'JSR223 PreProcessor', desc: 'Modifiziert Sampler vor Absenden mit Groovy', isImplemented: true, icon: 'code-2' },
      { tag: 'SampleTimeout', name: 'Sample Timeout', desc: 'Bricht zu lange dauernde Sampler ab', isImplemented: false, icon: 'alarm-clock-off' },
      { tag: 'AnchorModifier', name: 'HTML Link Parser', desc: 'Extrahiert Links dynamisch aus vorheriger Antwort', isImplemented: false, icon: 'link' },
      { tag: 'URLRewritingModifier', name: 'HTTP URL Re-writing Modifier', desc: 'Hängt Session-IDs an URLs an', isImplemented: false, icon: 'link-2' },
      { tag: 'RegExUserParameters', name: 'RegEx User Parameters', desc: 'Erzeugt Parameter aus Regex-Treffern', isImplemented: false, icon: 'regex' },
      { tag: 'BeanShellPreProcessor', name: 'BeanShell PreProcessor', desc: 'Vorbereitung per BeanShell-Skript', isImplemented: false, icon: 'coffee' },
      { tag: 'JDBCPreProcessor', name: 'JDBC PreProcessor', desc: 'Führt SQL-Statement vor dem Sampler aus', isImplemented: false, icon: 'database' }
    ]
  },
  {
    id: 'postprocessors',
    name: 'Post Processors',
    icon: 'regex',
    color: 'text-pink-400',
    elements: [
      { tag: 'RegexExtractor', name: 'Regular Expression Extractor', desc: 'Extrahiert Token/IDs per regulärem Ausdruck', isImplemented: true, icon: 'regex' },
      { tag: 'JSONPostProcessor', name: 'JSON Extractor', desc: 'Extrahiert Werte per JSONPath (z.B. Bearer Token)', isImplemented: true, icon: 'brackets' },
      { tag: 'BoundaryExtractor', name: 'Boundary Extractor', desc: 'Extrahiert Text zwischen Left & Right Boundary', isImplemented: true, icon: 'scissors' },
      { tag: 'JSR223PostProcessor', name: 'JSR223 PostProcessor', desc: 'Verarbeitet Antwortdaten flexibel per Groovy', isImplemented: true, icon: 'code-2' },
      { tag: 'HtmlExtractor', name: 'CSS Selector Extractor', desc: 'DOM/CSS Selektor für HTML-Antworten', isImplemented: false, icon: 'code' },
      { tag: 'JSONJMESPathExtractor', name: 'JSON JMESPath Extractor', desc: 'JMESPath Extraktor für JSON APIs', isImplemented: false, icon: 'file-json' },
      { tag: 'XPathExtractor', name: 'XPath Extractor', desc: 'XPath Extraktion für XML-Antworten', isImplemented: false, icon: 'file-search' },
      { tag: 'XPath2Extractor', name: 'XPath2 Extractor', desc: 'Erweiterte XPath2 Extraktion', isImplemented: false, icon: 'file-search-2' },
      { tag: 'ResultAction', name: 'Result Status Action Handler', desc: 'Steuert Folgeaktion bei Sampler-Fehler', isImplemented: false, icon: 'alert-triangle' },
      { tag: 'DebugPostProcessor', name: 'Debug PostProcessor', desc: 'Fügt Extraktionswerte den Logs hinzu', isImplemented: false, icon: 'bug' },
      { tag: 'BeanShellPostProcessor', name: 'BeanShell PostProcessor', desc: 'Nachbereitung per BeanShell-Skript', isImplemented: false, icon: 'coffee' },
      { tag: 'JDBCPostProcessor', name: 'JDBC PostProcessor', desc: 'SQL-Statement nach dem Sampler ausführen', isImplemented: false, icon: 'database' }
    ]
  },
  {
    id: 'config',
    name: 'Config Element',
    icon: 'sliders',
    color: 'text-indigo-400',
    elements: [
      { tag: 'HeaderManager', name: 'HTTP Header Manager', desc: 'Verwaltet globale oder lokale HTTP-Header', isImplemented: true, icon: 'sliders' },
      { tag: 'CookieManager', name: 'HTTP Cookie Manager', desc: 'Automatisches Cookie- und Session-Handling', isImplemented: true, icon: 'cookie' },
      { tag: 'CacheManager', name: 'HTTP Cache Manager', desc: 'Simuliert den Browser-Cache (304 Not Modified)', isImplemented: true, icon: 'database' },
      { tag: 'CSVDataSet', name: 'CSV Data Set Config', desc: 'Lädt Testdaten aus externer CSV-Datei zeilenweise', isImplemented: true, icon: 'file-spreadsheet' },
      { tag: 'Arguments', name: 'User Defined Variables', desc: 'Zentrale Skript-Variablen und Konstanten', isImplemented: true, icon: 'variable' },
      { tag: 'ConfigTestElement', name: 'HTTP Request Defaults', desc: 'Standard Servername, Port und Protokoll für alle Sampler', isImplemented: true, icon: 'settings-2' },
      { tag: 'AuthManager', name: 'HTTP Authorization Manager', desc: 'Basic, Digest oder NTLM Authentifizierung', isImplemented: false, icon: 'key' },
      { tag: 'DNSCacheManager', name: 'DNS Cache Manager', desc: 'Eigene DNS-Server für Lasttests konfigurieren', isImplemented: false, icon: 'server' },
      { tag: 'KeystoreConfig', name: 'Keystore Configuration', desc: 'Client-Zertifikate für mTLS bereitstellen', isImplemented: false, icon: 'shield-check' },
      { tag: 'DataSourceElement', name: 'JDBC Connection Configuration', desc: 'Datenbankverbindungspool für SQL-Tests', isImplemented: false, icon: 'database' },
      { tag: 'FTPConfig', name: 'FTP Request Defaults', desc: 'Standardverbindung für FTP Sampler', isImplemented: false, icon: 'folder-up' },
      { tag: 'JavaConfig', name: 'Java Request Defaults', desc: 'Standardwerte für Java Sampler', isImplemented: false, icon: 'terminal' },
      { tag: 'TCPConfig', name: 'TCP Sampler Config', desc: 'Standardwerte für TCP Sampler', isImplemented: false, icon: 'network' },
      { tag: 'RandomVariableConfig', name: 'Random Variable', desc: 'Erzeugt Zufallszahlen für Iterationen', isImplemented: false, icon: 'hash' },
      { tag: 'CounterConfig', name: 'Counter', desc: 'Inkrementierender Zähler für eindeutige Daten', isImplemented: false, icon: 'plus-square' },
      { tag: 'LoginConfig', name: 'Login Config Element', desc: 'Benutzername/Passwort für Sub-Sampler', isImplemented: false, icon: 'user-check' },
      { tag: 'SimpleConfigGui', name: 'Simple Config Element', desc: 'Einfaches Key-Value Konfigurationselement', isImplemented: false, icon: 'wrench' }
    ]
  },
  {
    id: 'listeners',
    name: 'Listener',
    icon: 'bar-chart-3',
    color: 'text-teal-400',
    elements: [
      { tag: 'ResultCollector', name: 'View Results Tree', desc: 'Detaillierter Anfrage- und Antwortbaum in JMeter', isImplemented: true, icon: 'list-tree' },
      { tag: 'SummaryReport', name: 'Summary Report', desc: 'Tabellarische Übersicht mit TPS, Fehlern und Zeiten', isImplemented: false, icon: 'table' },
      { tag: 'StatVisualizer', name: 'Aggregate Report', desc: 'Perzentile und Mediane der Sampler', isImplemented: false, icon: 'bar-chart' },
      { tag: 'BackendListener', name: 'Backend Listener', desc: 'Live-Metrikexport an InfluxDB / Graphite', isImplemented: false, icon: 'share-2' },
      { tag: 'SimpleDataWriter', name: 'Simple Data Writer', desc: 'Schreibt Rohdaten direkt in eine JTL/CSV-Datei', isImplemented: false, icon: 'file-text' },
      { tag: 'GraphVisualizer', name: 'Graph Results', desc: 'Echtzeit-Graph für Durchsatz und Antwortzeiten', isImplemented: false, icon: 'line-chart' },
      { tag: 'AssertionVisualizer', name: 'Assertion Results', desc: 'Zeigt bestandene und fehlgeschlagene Assertions', isImplemented: false, icon: 'check-square-2' },
      { tag: 'TableVisualizer', name: 'View Results in Table', desc: 'Tabellarischer Verlauf aller Einzelaufrufe', isImplemented: false, icon: 'layout-grid' },
      { tag: 'RespTimeGraphVisualizer', name: 'Response Time Graph', desc: 'Verlaufsgraph der Antwortzeiten über die Zeit', isImplemented: false, icon: 'trending-up' }
    ]
  }
];

export function renderJMeterPaletteTemplate({
  searchQuery = '',
  insertPosition = 'after', // 'after' | 'before' | 'child'
  collapsedCategories = new Set(),
  hasSelection = false,
  hasActiveScript = true,
  noScriptHelperMode = 'jmeter'
} = {}) {
  const query = (searchQuery || '').trim().toLowerCase();

  // Zähle Elemente
  let totalCount = 0;
  let implementedCount = 0;

  JMETER_PALETTE_CATEGORIES.forEach(cat => {
    cat.elements.forEach(el => {
      totalCount++;
      if (el.isImplemented) implementedCount++;
    });
  });

  return `
    <div class="h-full flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)] font-sans select-none">
      <!-- HEADER -->
      <div class="h-10 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-[var(--bg-subtle)]">
        <div class="flex items-center space-x-2 min-w-0">
          <i data-lucide="layers" class="w-4 h-4 text-amber-500 shrink-0"></i>
          ${!hasActiveScript ? `
            <select id="select-no-script-helper-mode" class="h-6 text-[11px] font-semibold bg-[var(--bg-app)] border border-[var(--border-color)] rounded px-1.5 py-0 text-[var(--text-main)] cursor-pointer hover:border-amber-500 focus:outline-none focus:border-amber-500 transition shadow-xs" title="Auswahl was angezeigt wird, wenn kein Skript geöffnet ist">
              <option value="k6" ${noScriptHelperMode === 'k6' ? 'selected' : ''}>⚡ k6 / JS Funktionen</option>
              <option value="jmeter" ${noScriptHelperMode === 'jmeter' ? 'selected' : ''}>📦 JMeter Komponenten</option>
            </select>
          ` : `
            <span class="text-xs font-bold text-[var(--text-main)] truncate">JMeter Komponenten</span>
          `}
          <span class="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30" title="${implementedCount} implementiert, ${totalCount - implementedCount} geplant">
            ${implementedCount}/${totalCount}
          </span>
        </div>

        <div class="flex items-center space-x-1 shrink-0">
          <button id="btn-jmx-palette-expand-all" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Alle Kategorien aufklappen">
            <i data-lucide="chevrons-down-up" class="w-3.5 h-3.5"></i>
          </button>
          <button id="btn-jmx-palette-collapse-all" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Alle Kategorien zuklappen">
            <i data-lucide="chevrons-up-down" class="w-3.5 h-3.5"></i>
          </button>
          <div class="h-3 w-px bg-[var(--border-color)] mx-0.5"></div>
          <button id="btn-collapse-editor-helper" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Palette einklappen">
            <i data-lucide="chevron-right" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- EINFÜGE-POSITION (Davor / Danach / Hinein) -->
      <div class="p-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] shrink-0">
        <div class="flex items-center justify-between text-[10px] font-semibold text-[var(--text-muted)] mb-1 px-0.5">
          <span>Einfügen:</span>
          <span class="text-[9px] text-amber-500 font-mono">${hasSelection ? 'relativ zur Auswahl' : 'an Testplan'}</span>
        </div>
        <div class="grid grid-cols-3 gap-1 bg-[var(--bg-app)] p-0.5 rounded border border-[var(--border-color)]">
          <button type="button" class="btn-palette-pos px-1.5 py-1 rounded text-[10px] font-bold transition flex items-center justify-center gap-1 ${insertPosition === 'after' ? 'bg-amber-600 text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-pos="after" title="Unterhalb des aktuell ausgewählten Elements einfügen">
            <i data-lucide="arrow-down" class="w-3 h-3"></i>
            <span>Danach</span>
          </button>
          <button type="button" class="btn-palette-pos px-1.5 py-1 rounded text-[10px] font-bold transition flex items-center justify-center gap-1 ${insertPosition === 'before' ? 'bg-amber-600 text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-pos="before" title="Oberhalb des aktuell ausgewählten Elements einfügen">
            <i data-lucide="arrow-up" class="w-3 h-3"></i>
            <span>Davor</span>
          </button>
          <button type="button" class="btn-palette-pos px-1.5 py-1 rounded text-[10px] font-bold transition flex items-center justify-center gap-1 ${insertPosition === 'child' ? 'bg-amber-600 text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-pos="child" title="Als Kind in das ausgewählte Element einfügen">
            <i data-lucide="corner-down-right" class="w-3 h-3"></i>
            <span>Hinein</span>
          </button>
        </div>
      </div>

      <!-- SUCHE -->
      <div class="p-2 border-b border-[var(--border-color)] bg-[var(--bg-surface)] shrink-0">
        <div class="relative flex items-center">
          <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none"></i>
          <input
            id="jmeter-palette-search-input"
            type="text"
            placeholder="JMeter Element suchen (z.B. HTTP, CSV)..."
            value="${escapeHtml(searchQuery)}"
            class="field pl-8 pr-7 text-xs font-medium"
          />
          ${searchQuery ? `
            <button id="btn-clear-jmeter-search" class="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5">
              <i data-lucide="x" class="w-3 h-3"></i>
            </button>
          ` : ''}
        </div>
      </div>

      <!-- KATEGORIEN-LISTE MIT ELEMENTEN -->
      <div class="flex-1 overflow-y-auto p-1.5 space-y-1 bg-[var(--bg-app)]" id="jmeter-palette-scroll">
        ${JMETER_PALETTE_CATEGORIES.map(cat => {
          const matchingElements = cat.elements.filter(el => {
            if (!query) return true;
            return el.name.toLowerCase().includes(query) ||
                   el.tag.toLowerCase().includes(query) ||
                   el.desc.toLowerCase().includes(query);
          });

          if (matchingElements.length === 0) return '';
          const isCollapsed = collapsedCategories.has(cat.id);
          const activeInCat = matchingElements.filter(e => e.isImplemented).length;

          return `
            <div class="rounded overflow-hidden" data-palette-cat="${escapeHtml(cat.id)}">
              <!-- KATEGORIE HEADER -->
              <div
                class="folder-header group px-2 py-1.5 rounded cursor-pointer flex items-center justify-between text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-hover)] transition"
                data-toggle-palette-cat="${escapeHtml(cat.id)}"
                title="Kategorie ${isCollapsed ? 'aufklappen' : 'zuklappen'}"
              >
                <div class="flex items-center space-x-1.5 min-w-0">
                  <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 transition-transform"></i>
                  <i data-lucide="${escapeHtml(cat.icon)}" class="w-3.5 h-3.5 ${cat.color} shrink-0"></i>
                  <span class="truncate tracking-tight">${escapeHtml(cat.name)}</span>
                </div>
                <div class="flex items-center space-x-1 shrink-0 font-mono text-[10px]">
                  <span class="px-1.5 py-0.2 rounded font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20" title="${activeInCat} aktiv">
                    ${activeInCat}
                  </span>
                  <span class="text-[var(--text-muted)]">/ ${matchingElements.length}</span>
                </div>
              </div>

              <!-- ELEMENTE LISTE -->
              ${!isCollapsed ? `
                <div class="mt-0.5 ml-2.5 pl-2 border-l border-[var(--border-color)] space-y-0.5">
                  ${matchingElements.map(el => renderPaletteElementItem(el)).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>

      <!-- FOOTER STATUS -->
      <div class="px-3 py-1.5 bg-[var(--bg-subtle)] border-t border-[var(--border-color)] text-[10px] text-[var(--text-muted)] flex items-center justify-between shrink-0">
        <span class="flex items-center gap-1.5">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block"></span>
          <span>Aktiv (Klick zum Einfügen)</span>
        </span>
        <span class="flex items-center gap-1.5 text-slate-500">
          <span class="w-1.5 h-1.5 rounded-full bg-slate-500 inline-block"></span>
          <span>Geplant</span>
        </span>
      </div>
    </div>
  `;
}

function renderPaletteElementItem(el) {
  const safeTag = escapeHtml(el.tag);
  const safeName = escapeHtml(el.name);
  const safeDesc = escapeHtml(el.desc);
  const isImpl = el.isImplemented;

  if (isImpl) {
    return `
      <div
        class="group relative px-2 py-1.5 rounded cursor-pointer flex items-center justify-between text-xs hover:bg-[var(--bg-hover)] transition select-none border border-transparent hover:border-amber-500/30"
        data-jmeter-add-tag="${safeTag}"
        title="Klick: '${safeName}' in den JMX-Baum einfügen"
      >
        <div class="flex items-start space-x-2 min-w-0 flex-1">
          <i data-lucide="${escapeHtml(el.icon || 'file-code')}" class="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5 group-hover:scale-110 transition-transform"></i>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span class="font-semibold text-xs text-[var(--text-main)] group-hover:text-amber-400 transition-colors truncate">
                ${safeName}
              </span>
              <span class="px-1 py-0.2 rounded text-[9px] font-mono font-medium text-amber-500/80 bg-amber-500/10 shrink-0">
                &lt;${safeTag}&gt;
              </span>
            </div>
            <div class="text-[10px] text-[var(--text-muted)] truncate">${safeDesc}</div>
          </div>
        </div>

        <button
          type="button"
          class="btn btn-secondary btn-icon btn-xs text-amber-400 hover:bg-amber-600 hover:text-white shrink-0 ml-1.5 opacity-80 group-hover:opacity-100 transition shadow-xs"
          title="Element einfügen"
        >
          <i data-lucide="plus" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  }

  // Nicht implementiert (Grau dargestellt mit 'Geplant' Badge)
  return `
    <div
      class="px-2 py-1.5 rounded flex items-center justify-between text-xs select-none opacity-40 hover:opacity-60 transition cursor-not-allowed"
      title="Dieses Element ist in Apache JMeter Standard, aber in LuP Studio noch nicht aktiv. Geplant für ein nächstes Update."
    >
      <div class="flex items-start space-x-2 min-w-0 flex-1">
        <i data-lucide="${escapeHtml(el.icon || 'file-code')}" class="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5"></i>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5">
            <span class="font-medium text-xs text-slate-400 truncate">${safeName}</span>
            <span class="px-1 py-0.2 rounded text-[8px] font-mono text-slate-500 bg-slate-800 shrink-0">
              &lt;${safeTag}&gt;
            </span>
          </div>
          <div class="text-[10px] text-slate-500 truncate">${safeDesc}</div>
        </div>
      </div>

      <span class="px-1.5 py-0.5 rounded text-[8px] font-semibold text-slate-500 border border-slate-700 uppercase tracking-wider shrink-0 ml-1">
        Geplant
      </span>
    </div>
  `;
}
