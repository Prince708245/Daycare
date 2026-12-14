export type SectorId = 'health' | 'wealth' | 'wise' | 'misc';

export type TabId = 'today' | 'history' | 'settings';

export type ThemeMode = 'dark' | 'light';

export type TimeFormat = '12h' | '24h';

export interface ActivitySegment {
  id: string;
  sectorId: SectorId;
  /** Minutes from midnight [0, 1440] */
  startMin: number;
  /** Minutes from midnight (startMin < endMin <= 1440) */
  endMin: number;
  note: string;
}

export interface DayRecord {
  /** YYYY-MM-DD in local time */
  date: string;
  segments: ActivitySegment[];
}

export interface AppSettings {
  /** Default 510 = 8:30 AM */
  dayStartMin: number;
  /** Default 1439 = 11:59 PM */
  dayEndMin: number;
  sectorNames: Record<SectorId, string>;
  theme: ThemeMode;
  timeFormat: TimeFormat;
  installHintDismissed: boolean;
}

export interface PresetBlock {
  sectorId: SectorId;
  startMin: number;
  endMin: number;
  note: string;
}

export interface RoutinePreset {
  id: string;
  name: string;
  blocks: PresetBlock[];
}

export interface DayringStore {
  version: 1;
  settings: AppSettings;
  days: Record<string, ActivitySegment[]>;
  presets: RoutinePreset[];
}

export interface SectorMeta {
  id: SectorId;
  defaultName: string;
  /** Primary luminous stroke/fill hex */
  color: string;
  /** Lighter specular gradient stop */
  colorLight: string;
  /** Deeper saturated gradient stop */
  colorDark: string;
  /** Soft glow rgba */
  glow: string;
  /** Subtle glass tint in dark/light */
  tintBg: string;
  tintBorder: string;
  textClass: string;
}

export const SECTOR_ORDER: SectorId[] = ['health', 'wealth', 'wise', 'misc'];

export const SECTORS: Record<SectorId, SectorMeta> = {
  health: {
    id: 'health',
    defaultName: 'Health',
    color: '#34d399',
    colorLight: '#6ee7b7',
    colorDark: '#10b981',
    glow: 'rgba(52, 211, 153, 0.36)',
    tintBg: 'bg-emerald-500/14 dark:bg-emerald-400/12',
    tintBorder: 'border-emerald-500/28 dark:border-emerald-400/24',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  wealth: {
    id: 'wealth',
    defaultName: 'Wealth',
    color: '#f5b942',
    colorLight: '#fde07b',
    colorDark: '#d99616',
    glow: 'rgba(245, 185, 66, 0.36)',
    tintBg: 'bg-amber-500/14 dark:bg-amber-400/12',
    tintBorder: 'border-amber-500/30 dark:border-amber-400/24',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  wise: {
    id: 'wise',
    defaultName: 'Wise',
    color: '#a78bfa',
    colorLight: '#c4b5fd',
    colorDark: '#7c3aed',
    glow: 'rgba(167, 139, 250, 0.38)',
    tintBg: 'bg-violet-500/14 dark:bg-violet-400/12',
    tintBorder: 'border-violet-500/28 dark:border-violet-400/24',
    textClass: 'text-violet-700 dark:text-violet-300',
  },
  misc: {
    id: 'misc',
    defaultName: 'Misc',
    color: '#fb7185',
    colorLight: '#fda4af',
    colorDark: '#e11d48',
    glow: 'rgba(251, 113, 133, 0.36)',
    tintBg: 'bg-rose-500/14 dark:bg-rose-400/12',
    tintBorder: 'border-rose-500/28 dark:border-rose-400/24',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  dayStartMin: 8 * 60 + 30, // 8:30 AM (510)
  dayEndMin: 23 * 60 + 59, // 11:59 PM (1439)
  sectorNames: {
    health: 'Health',
    wealth: 'Wealth',
    wise: 'Wise',
    misc: 'Misc',
  },
  theme: 'dark',
  timeFormat: '12h',
  installHintDismissed: false,
};

export const DEFAULT_PRESETS: RoutinePreset[] = [
  {
    id: 'regular-routine',
    name: 'Regular Routine',
    blocks: [
      { sectorId: 'health', startMin: 510, endMin: 570, note: 'Morning workout' },
      { sectorId: 'wealth', startMin: 600, endMin: 780, note: 'Deep work' },
      { sectorId: 'health', startMin: 780, endMin: 840, note: 'Lunch & walk' },
      { sectorId: 'wealth', startMin: 870, endMin: 1050, note: 'Focus session' },
      { sectorId: 'health', startMin: 1080, endMin: 1140, note: 'Evening movement' },
      { sectorId: 'wise', startMin: 1200, endMin: 1290, note: 'Reading & learning' },
      { sectorId: 'misc', startMin: 1290, endMin: 1380, note: 'Unwind' },
    ],
  },
];
