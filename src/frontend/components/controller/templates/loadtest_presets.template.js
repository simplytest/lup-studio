/** Reine Template-Funktionen: Lasttest-Presets und Preset-Badge. */
import { escapeHtml } from '../../../utils/html.js';

export const PRESET_CONFIGS = [
  {
    type: 'smoke',
    title: 'Smoke Test',
    icon: 'zap',
    color: 'emerald',
    badgeClass: 'tone-success-bg-strong tone-success-fg tone-success-bd',
    subtitle: '1-5 VUs • 2 Min',
    desc: 'Minimaler Rauchtest zur Verifizierung von Skriptlogik, Parametern & Backend-Health vor großen Testläufen.'
  },
  {
    type: 'baseline',
    title: 'Baseline Benchmark',
    icon: 'bar-chart-2',
    color: 'sky',
    badgeClass: 'tone-info-bg-strong tone-info-fg tone-info-bd',
    subtitle: '50-100 VUs • 15 Min',
    desc: 'Referenzmessung unter normaler Nennlast. Ermittelt SLA-Grenzwerte und Antwortzeiten für spätere Vergleiche.'
  },
  {
    type: 'stress',
    title: 'Stress Test',
    icon: 'trending-up',
    color: 'amber',
    badgeClass: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd',
    subtitle: '500-2000 VUs • 30 Min',
    desc: 'Progressiv ansteigende Last über die Soll-Kapazität hinaus, um Flaschenhälse und den Bruchpunkt zu finden.'
  },
  {
    type: 'spike',
    title: 'Spike Test',
    icon: 'activity',
    color: 'purple',
    badgeClass: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd',
    subtitle: '1000+ VUs Burst • 10 Min',
    desc: 'Plötzlicher extremer Lastanstieg und sofortiger Abfall. Prüft elastisches Auto-Scaling und System-Erholung.'
  },
  {
    type: 'soak',
    title: 'Soak / Ausdauer',
    icon: 'clock',
    color: 'indigo',
    badgeClass: 'tone-primary-bg-strong tone-primary-fg tone-primary-bd',
    subtitle: '200 VUs • 60-120 Min',
    desc: 'Laufzeitstabilität unter Dauerlast. Identifiziert Memory Leaks, DB Connection Exhaustion und Ressourcen-Lecks.'
  },
  {
    type: 'tps',
    title: 'TPS / Arrival Rate',
    icon: 'gauge',
    color: 'cyan',
    badgeClass: 'tone-info-bg-strong tone-info-fg tone-info-bd',
    subtitle: 'Ziel-TPS • Open Model',
    desc: 'Feste Transaktionsrate pro Sekunde unabhängig von Serverantwortzeiten. Simuliert reales Benutzeraufkommen.'
  },
  {
    type: 'custom',
    title: 'Benutzerdefiniert',
    icon: 'sliders',
    color: 'slate',
    badgeClass: 'tone-neutral-bg-strong tone-neutral-fg-strong tone-neutral-bd',
    subtitle: 'Freie Stufen & Kurven',
    desc: 'Individuelle Ramp-up, Steady-State und Spikestufen für komplexe Lastprofile und spezifische Architekturen.'
  }
];

export function getPresetBadge(type) {
  const p = PRESET_CONFIGS.find(x => x.type === type) || PRESET_CONFIGS[6];
  return `<span class="px-2 py-0.5 text-[11px] font-semibold rounded border ${p.badgeClass}">${escapeHtml(p.title)}</span>`;
}
