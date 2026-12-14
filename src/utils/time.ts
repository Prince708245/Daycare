import { ActivitySegment, SectorId, TimeFormat } from '../types';

export const MINUTES_PER_DAY = 1440;
export const SNAP_MINUTES = 15;
export const MIN_BLOCK_MINUTES = 15;

/** Format local Date as YYYY-MM-DD */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse YYYY-MM-DD into a local Date at noon (avoids DST edge jumps) */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/** Shift YYYY-MM-DD by deltaDays */
export function shiftDateKey(key: string, deltaDays: number): string {
  const dt = parseDateKey(key);
  dt.setDate(dt.getDate() + deltaDays);
  return toDateKey(dt);
}

/** Human readable date header e.g. "Sun, Dec 13" */
export function formatDateLong(key: string): string {
  const dt = parseDateKey(key);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateFull(key: string): string {
  const dt = parseDateKey(key);
  return dt.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Clamp a minute value into [lo, hi] */
export function clampMin(min: number, lo = 0, hi = MINUTES_PER_DAY): number {
  return Math.max(lo, Math.min(hi, Math.round(min)));
}

/** Snap minutes to nearest step increment (preserving 1439 at day end) */
export function snapMinutes(min: number, step = SNAP_MINUTES): number {
  if (min >= 1436) return 1439;
  return clampMin(Math.round(min / step) * step, 0, 1439);
}

/** Format minutes from midnight to "8:30 AM" or "08:30" */
export function formatMinutes(min: number, format: TimeFormat = '12h'): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(min)));
  const total = clamped === 1440 ? 0 : clamped;
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const mm = String(m).padStart(2, '0');

  if (format === '24h') {
    if (clamped === 1440) return '24:00';
    return `${String(h24).padStart(2, '0')}:${mm}`;
  }

  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${period}`;
}

/** Format an hour tick label e.g. "9 AM" or "09:00" */
export function formatHourLabel(hour: number, format: TimeFormat = '12h'): string {
  const h = ((hour % 24) + 24) % 24;
  if (format === '24h') {
    return `${String(h).padStart(2, '0')}:00`;
  }
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${period}`;
}

/** Compact time range e.g. "8:30 AM – 10:30 AM" */
export function formatTimeRange(
  startMin: number,
  endMin: number,
  format: TimeFormat = '12h'
): string {
  return `${formatMinutes(startMin, format)} – ${formatMinutes(endMin, format)}`;
}

/** Format duration in minutes as "2h 00m", "45m", or "0m" */
export function formatDuration(mins: number, padMinutes = true): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (padMinutes) return `${h}h ${String(m).padStart(2, '0')}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Convert minutes from midnight [0, 1439] to <input type="time"> string "HH:MM" */
export function minutesToTimeInput(min: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Convert "HH:MM" from <input type="time"> to minutes from midnight */
export function timeInputToMinutes(val: string): number | null {
  const parts = val.split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

/** Sort segments chronologically */
export function sortSegments(segments: ActivitySegment[]): ActivitySegment[] {
  return [...segments].sort((a, b) => a.startMin - b.startMin);
}

/** Check whether [startMin, endMin) overlaps any existing segment (optionally ignoring one id) */
export function findOverlap(
  segments: ActivitySegment[],
  startMin: number,
  endMin: number,
  ignoreId?: string
): ActivitySegment | null {
  for (const seg of segments) {
    if (ignoreId && seg.id === ignoreId) continue;
    if (startMin < seg.endMin && endMin > seg.startMin) {
      return seg;
    }
  }
  return null;
}

/** Return free non-overlapping gaps inside [dayStartMin, dayEndMin], ignoring an optional segment ID */
export function getFreeGaps(
  segments: ActivitySegment[],
  dayStartMin: number,
  dayEndMin: number,
  ignoreId?: string
): { startMin: number; endMin: number }[] {
  const sorted = sortSegments(
    ignoreId ? segments.filter((s) => s.id !== ignoreId) : segments
  );
  const gaps: { startMin: number; endMin: number }[] = [];
  let cursor = dayStartMin;

  for (const seg of sorted) {
    if (seg.endMin <= dayStartMin) continue;
    if (seg.startMin >= dayEndMin) break;
    if (seg.startMin > cursor) {
      gaps.push({ startMin: cursor, endMin: Math.min(seg.startMin, dayEndMin) });
    }
    cursor = Math.max(cursor, seg.endMin);
  }

  if (cursor < dayEndMin) {
    gaps.push({ startMin: cursor, endMin: dayEndMin });
  }
  return gaps;
}

/**
 * Find the closest non-overlapping placement for a block of `durationMin` near `desiredStartMin`.
 * Used for buttery drag-and-drop placement & drag-to-move rescheduling on the timetable.
 */
export function findBestDropSlot(
  segments: ActivitySegment[],
  desiredStartMin: number,
  durationMin: number,
  dayStartMin: number,
  dayEndMin: number,
  ignoreId?: string,
  allowShrink = true
): { startMin: number; endMin: number } | null {
  const gaps = getFreeGaps(segments, dayStartMin, dayEndMin, ignoreId);
  if (gaps.length === 0) return null;

  const targetStart = clampMin(desiredStartMin, dayStartMin, dayEndMin - 5);

  // First try to fit full duration in the gap closest to targetStart
  let bestFull: { startMin: number; endMin: number; dist: number } | null = null;
  for (const gap of gaps) {
    const gapLen = gap.endMin - gap.startMin;
    if (gapLen >= durationMin) {
      const clampedStart = clampMin(
        targetStart,
        gap.startMin,
        gap.endMin - durationMin
      );
      const dist = Math.abs(clampedStart - targetStart);
      if (!bestFull || dist < bestFull.dist) {
        bestFull = {
          startMin: clampedStart,
          endMin: clampedStart + durationMin,
          dist,
        };
      }
    }
  }
  if (bestFull) {
    return { startMin: bestFull.startMin, endMin: bestFull.endMin };
  }

  if (!allowShrink) return null;

  // Otherwise shrink gently to fit the closest gap that is at least 15m (or 5m)
  let bestShrunk: { startMin: number; endMin: number; dist: number } | null = null;
  for (const gap of gaps) {
    const gapLen = gap.endMin - gap.startMin;
    if (gapLen < 5) continue;
    const dist =
      targetStart < gap.startMin
        ? gap.startMin - targetStart
        : targetStart > gap.endMin
        ? targetStart - gap.endMin
        : 0;
    if (!bestShrunk || dist < bestShrunk.dist) {
      bestShrunk = { startMin: gap.startMin, endMin: gap.endMin, dist };
    }
  }
  return bestShrunk
    ? { startMin: bestShrunk.startMin, endMin: bestShrunk.endMin }
    : null;
}

/** Find immediate neighbor bounds for resizing a segment cleanly without overlap */
export function getResizeBounds(
  segments: ActivitySegment[],
  segmentId: string,
  dayStartMin: number,
  dayEndMin: number
): { minStart: number; maxEnd: number } {
  const sorted = sortSegments(segments);
  const idx = sorted.findIndex((s) => s.id === segmentId);
  if (idx === -1) {
    return { minStart: dayStartMin, maxEnd: dayEndMin };
  }
  const prev = idx > 0 ? sorted[idx - 1] : null;
  const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;
  return {
    minStart: prev ? Math.max(0, prev.endMin) : Math.min(dayStartMin, sorted[idx].startMin),
    maxEnd: next ? Math.min(1439, next.startMin) : Math.max(dayEndMin, sorted[idx].endMin),
  };
}

/**
 * Determine the next open slot for quick-tap adding a block of `preferredDuration`.
 */
export function getNextAvailableSlot(
  segments: ActivitySegment[],
  dayStartMin: number,
  dayEndMin: number,
  preferredDuration = 60
): { startMin: number; endMin: number } | null {
  const sorted = sortSegments(segments);
  const MIN_SLOT = 5;

  if (sorted.length === 0) {
    if (dayEndMin - dayStartMin < MIN_SLOT) return null;
    return {
      startMin: dayStartMin,
      endMin: Math.min(dayEndMin, dayStartMin + preferredDuration),
    };
  }

  const last = sorted[sorted.length - 1];
  const afterLastStart = Math.max(dayStartMin, last.endMin);
  if (dayEndMin - afterLastStart >= MIN_SLOT) {
    return {
      startMin: afterLastStart,
      endMin: Math.min(dayEndMin, afterLastStart + preferredDuration),
    };
  }

  const gaps = getFreeGaps(sorted, dayStartMin, dayEndMin);
  for (const gap of gaps) {
    if (gap.endMin - gap.startMin >= MIN_SLOT) {
      return {
        startMin: gap.startMin,
        endMin: Math.min(gap.endMin, gap.startMin + preferredDuration),
      };
    }
  }
  return null;
}

/** Compute per-sector totals in minutes for a day's segments */
export function computeSectorTotals(
  segments: ActivitySegment[]
): Record<SectorId, number> {
  const totals: Record<SectorId, number> = {
    health: 0,
    wealth: 0,
    wise: 0,
    misc: 0,
  };
  for (const seg of segments) {
    const dur = Math.max(0, seg.endMin - seg.startMin);
    totals[seg.sectorId] = (totals[seg.sectorId] || 0) + dur;
  }
  return totals;
}

/** Generate a short collision-free client ID */
export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Get Monday-starting week date keys containing anchorDateKey */
export function getWeekDateKeys(anchorDateKey: string): string[] {
  const dt = parseDateKey(anchorDateKey);
  const day = dt.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMon);
  const keys: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(dt);
    cur.setDate(dt.getDate() + i);
    keys.push(toDateKey(cur));
  }
  return keys;
}

/** Get all date keys in the month of (year, monthIndex 0..11) */
export function getMonthDateKeys(year: number, monthIndex: number): string[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const keys: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    keys.push(toDateKey(new Date(year, monthIndex, d, 12, 0, 0)));
  }
  return keys;
}
