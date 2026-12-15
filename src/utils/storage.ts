import {
  ActivitySegment,
  AppSettings,
  DayringStore,
  DEFAULT_PRESETS,
  DEFAULT_SETTINGS,
  PresetBlock,
  RoutinePreset,
  SECTOR_ORDER,
  SectorId,
} from '../types';
import { clampMin, MAX_MINUTE, MIN_EDIT_MINUTES, removeOverlaps } from './time';

const STORAGE_KEY = 'dayring_store_v1';

function cloneDefaultPresets(): RoutinePreset[] {
  return DEFAULT_PRESETS.map((p) => ({
    ...p,
    blocks: p.blocks.map((b) => ({ ...b })),
  }));
}

export function createEmptyStore(): DayringStore {
  return {
    version: 1,
    settings: {
      ...DEFAULT_SETTINGS,
      sectorNames: { ...DEFAULT_SETTINGS.sectorNames },
    },
    days: {},
    presets: cloneDefaultPresets(),
  };
}

function isValidSectorId(value: unknown): value is SectorId {
  return typeof value === 'string' && (SECTOR_ORDER as string[]).includes(value);
}

function sanitizeSegment(raw: unknown): ActivitySegment | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  if (!isValidSectorId(r.sectorId)) return null;
  const startMin =
    typeof r.startMin === 'number' ? clampMin(r.startMin, 0, MAX_MINUTE - MIN_EDIT_MINUTES) : NaN;
  const endMin =
    typeof r.endMin === 'number' ? clampMin(r.endMin, MIN_EDIT_MINUTES, MAX_MINUTE) : NaN;
  if (Number.isNaN(startMin) || Number.isNaN(endMin) || endMin - startMin < MIN_EDIT_MINUTES) {
    return null;
  }
  const note = typeof r.note === 'string' ? r.note.slice(0, 140) : '';
  return {
    id: r.id,
    sectorId: r.sectorId,
    startMin,
    endMin,
    note,
  };
}

function sanitizeSettings(raw: unknown): AppSettings {
  const base: AppSettings = {
    ...DEFAULT_SETTINGS,
    sectorNames: { ...DEFAULT_SETTINGS.sectorNames },
  };
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  if (typeof r.dayStartMin === 'number' && !Number.isNaN(r.dayStartMin)) {
    base.dayStartMin = clampMin(r.dayStartMin, 0, 1420);
  }
  if (typeof r.dayEndMin === 'number' && !Number.isNaN(r.dayEndMin)) {
    base.dayEndMin = clampMin(r.dayEndMin, 15, MAX_MINUTE);
  }
  if (base.dayEndMin <= base.dayStartMin + 14) {
    base.dayStartMin = DEFAULT_SETTINGS.dayStartMin;
    base.dayEndMin = DEFAULT_SETTINGS.dayEndMin;
  }

  if (r.sectorNames && typeof r.sectorNames === 'object') {
    const names = r.sectorNames as Record<string, unknown>;
    for (const id of SECTOR_ORDER) {
      const candidate = names[id];
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        base.sectorNames[id] = candidate.trim().slice(0, 24);
      }
    }
  }

  if (r.theme === 'dark' || r.theme === 'light') {
    base.theme = r.theme;
  }
  if (r.timeFormat === '12h' || r.timeFormat === '24h') {
    base.timeFormat = r.timeFormat;
  }
  if (typeof r.installHintDismissed === 'boolean') {
    base.installHintDismissed = r.installHintDismissed;
  }

  return base;
}

export function sanitizeStore(raw: unknown): DayringStore | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  const settings = sanitizeSettings(r.settings);
  const days: Record<string, ActivitySegment[]> = {};

  if (r.days && typeof r.days === 'object') {
    const rawDays = r.days as Record<string, unknown>;
    for (const [dateKey, list] of Object.entries(rawDays)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
      if (!Array.isArray(list)) continue;
      const seenIds = new Set<string>();
      const valid: ActivitySegment[] = [];
      for (const item of list) {
        const seg = sanitizeSegment(item);
        if (seg && !seenIds.has(seg.id)) {
          seenIds.add(seg.id);
          valid.push(seg);
        }
      }
      const nonOverlapping = removeOverlaps(valid);
      if (nonOverlapping.length > 0) {
        days[dateKey] = nonOverlapping;
      }
    }
  }

  const presets: RoutinePreset[] = [];
  if (Array.isArray(r.presets)) {
    for (const rawPreset of r.presets) {
      if (!rawPreset || typeof rawPreset !== 'object') continue;
      const pr = rawPreset as Record<string, unknown>;
      if (typeof pr.id !== 'string' || !pr.id.trim()) continue;
      if (typeof pr.name !== 'string' || !pr.name.trim()) continue;
      if (!Array.isArray(pr.blocks)) continue;
      const blocks: PresetBlock[] = [];
      for (const rawBlock of pr.blocks) {
        if (!rawBlock || typeof rawBlock !== 'object') continue;
        const b = rawBlock as Record<string, unknown>;
        if (!isValidSectorId(b.sectorId)) continue;
        const startMin =
          typeof b.startMin === 'number'
            ? clampMin(b.startMin, 0, MAX_MINUTE - MIN_EDIT_MINUTES)
            : NaN;
        const endMin =
          typeof b.endMin === 'number'
            ? clampMin(b.endMin, MIN_EDIT_MINUTES, MAX_MINUTE)
            : NaN;
        if (
          Number.isNaN(startMin) ||
          Number.isNaN(endMin) ||
          endMin - startMin < MIN_EDIT_MINUTES
        ) {
          continue;
        }
        blocks.push({
          sectorId: b.sectorId,
          startMin,
          endMin,
          note: typeof b.note === 'string' ? b.note.slice(0, 140) : '',
        });
      }
      const cleanBlocks = removeOverlaps(blocks);
      if (cleanBlocks.length > 0) {
        presets.push({
          id: pr.id,
          name: pr.name.trim().slice(0, 36),
          blocks: cleanBlocks,
        });
      }
    }
  }

  return {
    version: 1,
    settings,
    days,
    presets: presets.length > 0 ? presets : cloneDefaultPresets(),
  };
}

export function loadStore(): DayringStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw);
    return sanitizeStore(parsed) ?? createEmptyStore();
  } catch {
    return createEmptyStore();
  }
}

export function saveStore(store: DayringStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function exportStoreToJSON(store: DayringStore): string {
  return JSON.stringify(
    {
      app: 'Dayring',
      exportedAt: new Date().toISOString(),
      ...store,
    },
    null,
    2
  );
}

export function parseImportedJSON(text: string): DayringStore | null {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!('days' in parsed) && !('settings' in parsed)) return null;
    return sanitizeStore(parsed);
  } catch {
    return null;
  }
}
