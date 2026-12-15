import { ActivitySegment, SectorId, TimeFormat } from '../types';

export const MINUTES_PER_DAY = 1440;
export const MAX_MINUTE = 1439;
export const SNAP_MINUTES = 15;
export const MIN_BLOCK_MINUTES = 15;
export const MIN_EDIT_MINUTES = 5;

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
export function clampMin(min: number, lo = 0, hi = MAX_MINUTE): number {
  return Math.max(lo, Math.min(hi, Math.round(min)));
}

/** Snap minutes to nearest step increment (preserving 1439 at day end) */
export function snapMinutes(min: number, step = SNAP_MINUTES): number {
  if (min >= 1436) return MAX_MINUTE;
  return clampMin(Math.round(min / step) * step, 0, MAX_MINUTE);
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
  const clamped = Math.max(0, Math.min(MAX_MINUTE, Math.round(min)));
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
export function sortSegments<T extends { startMin: number; endMin: number }>(
  segments: T[]
): T[] {
  return [...segments].sort((a, b) =>
    a.startMin !== b.startMin ? a.startMin - b.startMin : a.endMin - b.endMin
  );
}

/**
 * Guarantee strictly sorted, non-overlapping time blocks.
 * Any block whose start overlaps a prior accepted block is dropped.
 */
export function removeOverlaps<T extends { startMin: number; endMin: number }>(
  items: T[]
): T[] {
  const sorted = sortSegments(items);
  const clean: T[] = [];
  let cursor = -1;
  for (const item of sorted) {
    if (item.endMin <= item.startMin) continue;
    if (item.startMin < cursor) continue;
    clean.push(item);
    cursor = item.endMin;
  }
  return clean;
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

/** Return free non-overlapping gaps inside [windowStart, windowEnd], ignoring an optional segment ID */
export function getFreeGaps(
  segments: ActivitySegment[],
  windowStart: number,
  windowEnd: number,
  ignoreId?: string
): { startMin: number; endMin: number }[] {
  const safeStart = clampMin(windowStart, 0, MAX_MINUTE);
  const safeEnd = clampMin(windowEnd, safeStart, MAX_MINUTE);
  const sorted = sortSegments(
    ignoreId ? segments.filter((s) => s.id !== ignoreId) : segments
  );
  const gaps: { startMin: number; endMin: number }[] = [];
  let cursor = safeStart;

  for (const seg of sorted) {
    if (seg.endMin <= safeStart) continue;
    if (seg.startMin >= safeEnd) break;
    if (seg.startMin > cursor) {
      gaps.push({ startMin: cursor, endMin: Math.min(seg.startMin, safeEnd) });
    }
    cursor = Math.max(cursor, seg.endMin);
  }

  if (cursor < safeEnd) {
    gaps.push({ startMin: cursor, endMin: safeEnd });
  }
  return gaps;
}

/**
 * Drop placement strictly inside the free gap under `pointerMin`.
 * Never jumps across occupied blocks into a distant gap.
 * Returns `null` if the pointer is over an occupied block or a gap smaller than `MIN_BLOCK_MINUTES`.
 */
export function findDropSlotAtPointer(
  segments: ActivitySegment[],
  pointerMin: number,
  durationMin: number,
  windowStart: number,
  windowEnd: number
): { startMin: number; endMin: number } | null {
  const safeStart = clampMin(windowStart, 0, MAX_MINUTE);
  const safeEnd = clampMin(windowEnd, safeStart, MAX_MINUTE);
  if (pointerMin < safeStart - 15 || pointerMin > safeEnd + 15) {
    return null;
  }

  const clampedPointer = Math.max(safeStart, Math.min(safeEnd, pointerMin));
  const gaps = getFreeGaps(segments, safeStart, safeEnd);

  // Locate the exact gap containing the pointer
  const gap = gaps.find(
    (g) => clampedPointer >= g.startMin && clampedPointer <= g.endMin
  );
  if (!gap) return null;

  const gapLen = gap.endMin - gap.startMin;
  if (gapLen < MIN_BLOCK_MINUTES) return null;

  // If gap is smaller than preferred duration, shrink cleanly to fit this gap
  if (gapLen <= durationMin) {
    return { startMin: gap.startMin, endMin: gap.endMin };
  }

  // Otherwise center around pointer, snapped to 15m and strictly clamped inside this gap
  const rawDesiredStart = clampedPointer - durationMin / 2;
  const snappedStart = snapMinutes(rawDesiredStart, SNAP_MINUTES);
  const maxStart = gap.endMin - durationMin;

  // Avoid ugly 10:59 PM - 11:59 PM when ending at MAX_MINUTE (1439): align to 11:00 PM (1380)
  if (
    gap.endMin === MAX_MINUTE &&
    durationMin === 60 &&
    snappedStart >= 1380 &&
    gap.startMin <= 1380
  ) {
    return { startMin: 1380, endMin: MAX_MINUTE };
  }

  const startMin = clampMin(snappedStart, gap.startMin, maxStart);
  const endMin = Math.min(gap.endMin, startMin + durationMin);

  if (endMin - startMin < MIN_BLOCK_MINUTES) return null;
  return { startMin, endMin };
}

/**
 * Move placement for dragging an existing block of `durationMin`.
 * Only accepts gaps that can hold the full `durationMin` without overlapping any other segment.
 * Prefers the gap directly under the pointer; if pointer is over a small occupied block,
 * holds steady rather than jumping erratically across the day unless a valid gap is adjacent.
 */
export function findMoveSlotAtPointer(
  segments: ActivitySegment[],
  desiredStartMin: number,
  pointerMin: number,
  durationMin: number,
  windowStart: number,
  windowEnd: number,
  movingId: string
): { startMin: number; endMin: number } | null {
  const safeStart = clampMin(windowStart, 0, MAX_MINUTE);
  const safeEnd = clampMin(windowEnd, safeStart, MAX_MINUTE);
  const gaps = getFreeGaps(segments, safeStart, safeEnd, movingId);
  if (gaps.length === 0) return null;

  const clampedPointer = Math.max(safeStart, Math.min(safeEnd, pointerMin));

  // 1. Check the exact gap containing the pointer first
  const directGap = gaps.find(
    (g) =>
      clampedPointer >= g.startMin &&
      clampedPointer <= g.endMin &&
      g.endMin - g.startMin >= durationMin
  );
  if (directGap) {
    const startMin = clampMin(
      desiredStartMin,
      directGap.startMin,
      directGap.endMin - durationMin
    );
    return { startMin, endMin: startMin + durationMin };
  }

  // 2. If the pointer is slightly past a boundary or over a thin neighbor,
  // allow snapping to the closest fitting gap only if within half a block height of its edge
  const snapTolerance = Math.max(30, durationMin * 0.6);
  let best: { startMin: number; endMin: number; dist: number } | null = null;
  for (const gap of gaps) {
    if (gap.endMin - gap.startMin < durationMin) continue;
    const edgeDist =
      clampedPointer < gap.startMin
        ? gap.startMin - clampedPointer
        : clampedPointer > gap.endMin
        ? clampedPointer - gap.endMin
        : 0;
    if (edgeDist > snapTolerance) continue;
    const startMin = clampMin(
      desiredStartMin,
      gap.startMin,
      gap.endMin - durationMin
    );
    if (!best || edgeDist < best.dist) {
      best = { startMin, endMin: startMin + durationMin, dist: edgeDist };
    }
  }

  return best ? { startMin: best.startMin, endMin: best.endMin } : null;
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
    return {
      minStart: clampMin(dayStartMin, 0, MAX_MINUTE),
      maxEnd: clampMin(dayEndMin, 0, MAX_MINUTE),
    };
  }
  const current = sorted[idx];
  const prev = idx > 0 ? sorted[idx - 1] : null;
  const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;

  const rawMinStart = prev
    ? Math.max(0, prev.endMin)
    : Math.min(dayStartMin, current.startMin);
  const rawMaxEnd = next
    ? Math.min(MAX_MINUTE, next.startMin)
    : Math.max(dayEndMin, current.endMin);

  return {
    minStart: clampMin(Math.min(rawMinStart, current.startMin), 0, MAX_MINUTE),
    maxEnd: clampMin(Math.max(rawMaxEnd, current.endMin), 0, MAX_MINUTE),
  };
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
