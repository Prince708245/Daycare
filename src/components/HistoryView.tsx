import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar, ChevronLeft, ChevronRight, Award } from 'lucide-react';
import {
  ActivitySegment,
  AppSettings,
  SECTOR_ORDER,
  SECTORS,
  SectorId,
} from '../types';
import {
  computeSectorTotals,
  formatDateFull,
  formatDateLong,
  formatDuration,
  formatTimeRange,
  getMonthDateKeys,
  getWeekDateKeys,
  parseDateKey,
  shiftDateKey,
  sortSegments,
} from '../utils/time';

type HistoryMode = 'daily' | 'weekly' | 'monthly' | 'all';

interface HistoryViewProps {
  todayKey: string;
  days: Record<string, ActivitySegment[]>;
  settings: AppSettings;
}

interface DonutChartProps {
  totals: Record<SectorId, number>;
  dayWindowMin: number;
}

const SectorDonut: React.FC<DonutChartProps> = ({ totals, dayWindowMin }) => {
  const totalLogged = SECTOR_ORDER.reduce((s, id) => s + totals[id], 0);
  const r = 60;
  const circ = 2 * Math.PI * r;
  const baseDenom = Math.max(dayWindowMin, totalLogged, 1);

  let cumulative = 0;
  const slices = SECTOR_ORDER.map((id) => {
    const value = totals[id];
    const frac = value / baseDenom;
    const len = frac * circ;
    const offset = -cumulative * circ;
    cumulative += frac;
    return { id, value, len, offset, color: SECTORS[id].color };
  });

  return (
    <div className="relative w-[156px] h-[156px] mx-auto shrink-0">
      <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          strokeWidth="16"
          className="stroke-slate-900/[0.08] dark:stroke-white/[0.09]"
        />
        {slices.map((slice) => (
          <circle
            key={slice.id}
            cx="80"
            cy="80"
            r={r}
            fill="none"
            stroke={slice.color}
            strokeWidth="16"
            strokeDasharray={`${slice.len} ${circ}`}
            strokeDashoffset={slice.offset}
            style={{
              opacity: slice.value > 0 ? 1 : 0,
              transition:
                'stroke-dasharray 360ms cubic-bezier(0.16, 1, 0.3, 1), stroke-dashoffset 360ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease',
            }}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">Total</span>
        <span className="text-xl font-semibold text-slate-900 dark:text-white tnum leading-tight">
          {formatDuration(totalLogged, false)}
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 tnum">
          {Math.min(100, Math.round((totalLogged / Math.max(1, dayWindowMin)) * 100))}%
        </span>
      </div>
    </div>
  );
};

interface DayDetailCardProps {
  dateKey: string;
  segments: ActivitySegment[];
  settings: AppSettings;
  onJumpToDaily?: () => void;
}

const DayDetailCard: React.FC<DayDetailCardProps> = ({
  dateKey,
  segments,
  settings,
  onJumpToDaily,
}) => {
  const sorted = useMemo(() => sortSegments(segments), [segments]);
  const totalMin = useMemo(
    () => sorted.reduce((sum, s) => sum + (s.endMin - s.startMin), 0),
    [sorted]
  );

  return (
    <div className="liquid-glass rounded-[28px] p-5">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            {formatDateFull(dateKey)}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tnum mt-0.5">
            {formatDuration(totalMin)} · {sorted.length}{' '}
            {sorted.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>
        {onJumpToDaily && (
          <button
            type="button"
            onClick={onJumpToDaily}
            className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline whitespace-nowrap shrink-0 min-h-[36px] px-2"
          >
            Open day
          </button>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
          No activities logged on this day.
        </p>
      ) : (
        <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.08]">
          {sorted.map((seg) => {
            const meta = SECTORS[seg.sectorId];
            return (
              <div
                key={seg.id}
                className="py-3 flex items-center gap-3"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: meta.color }}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {settings.sectorNames[seg.sectorId]}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tnum whitespace-nowrap">
                      {formatTimeRange(seg.startMin, seg.endMin, settings.timeFormat)}
                    </span>
                  </div>
                  {seg.note && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {seg.note}
                    </p>
                  )}
                </div>
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 tnum shrink-0">
                  {formatDuration(seg.endMin - seg.startMin)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  todayKey,
  days,
  settings,
}) => {
  const [mode, setMode] = useState<HistoryMode>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [weekAnchor, setWeekAnchor] = useState<string>(todayKey);
  const [monthCursor, setMonthCursor] = useState<{ year: number; month: number }>(
    () => {
      const dt = parseDateKey(todayKey);
      return { year: dt.getFullYear(), month: dt.getMonth() };
    }
  );
  const [inspectedDay, setInspectedDay] = useState<string>(todayKey);
  const prevTodayRef = useRef<string>(todayKey);

  // Follow midnight rollover if the user was viewing "today"
  useEffect(() => {
    const prev = prevTodayRef.current;
    if (prev !== todayKey) {
      prevTodayRef.current = todayKey;
      setSelectedDate((cur) => (cur === prev ? todayKey : cur));
      setWeekAnchor((cur) => (cur === prev ? todayKey : cur));
      setInspectedDay((cur) => (cur === prev ? todayKey : cur));
      const dt = parseDateKey(todayKey);
      setMonthCursor({ year: dt.getFullYear(), month: dt.getMonth() });
    }
  }, [todayKey]);

  const dayWindowMin = Math.max(1, settings.dayEndMin - settings.dayStartMin);

  // Daily computed
  const dailySegments = useMemo(
    () => sortSegments(days[selectedDate] ?? []),
    [days, selectedDate]
  );
  const dailyTotals = useMemo(
    () => computeSectorTotals(dailySegments),
    [dailySegments]
  );

  // Weekly computed
  const weekKeys = useMemo(() => getWeekDateKeys(weekAnchor), [weekAnchor]);
  const weekData = useMemo(() => {
    const perDay = weekKeys.map((key) => {
      const segs = days[key] ?? [];
      const totals = computeSectorTotals(segs);
      const totalMin = SECTOR_ORDER.reduce((s, id) => s + totals[id], 0);
      const dt = parseDateKey(key);
      return {
        key,
        shortLabel: dt.toLocaleDateString(undefined, { weekday: 'short' }),
        dayNum: dt.getDate(),
        totals,
        totalMin,
      };
    });
    const sectorSums: Record<SectorId, number> = {
      health: 0,
      wealth: 0,
      wise: 0,
      misc: 0,
    };
    for (const d of perDay) {
      for (const id of SECTOR_ORDER) sectorSums[id] += d.totals[id];
    }
    const maxMin = Math.max(dayWindowMin, ...perDay.map((d) => d.totalMin), 60);
    const totalWeekMin = perDay.reduce((s, d) => s + d.totalMin, 0);
    const activeDaysCount = perDay.filter((d) => d.totalMin > 0).length;
    return { perDay, sectorSums, maxMin, totalWeekMin, activeDaysCount };
  }, [weekKeys, days, dayWindowMin]);

  const activeWeekDay = weekKeys.includes(inspectedDay)
    ? inspectedDay
    : weekKeys[0];

  // Monthly computed
  const monthKeys = useMemo(
    () => getMonthDateKeys(monthCursor.year, monthCursor.month),
    [monthCursor]
  );
  const activeMonthDay = monthKeys.includes(inspectedDay)
    ? inspectedDay
    : monthKeys[0];
  const monthLabel = useMemo(() => {
    const dt = new Date(monthCursor.year, monthCursor.month, 1, 12);
    return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [monthCursor]);

  const monthData = useMemo(() => {
    const perDay = monthKeys.map((key, idx) => {
      const segs = days[key] ?? [];
      const totals = computeSectorTotals(segs);
      const totalMin = SECTOR_ORDER.reduce((s, id) => s + totals[id], 0);
      return {
        key,
        dayNum: idx + 1,
        totals,
        totalMin,
      };
    });
    const sectorSums: Record<SectorId, number> = {
      health: 0,
      wealth: 0,
      wise: 0,
      misc: 0,
    };
    for (const d of perDay) {
      for (const id of SECTOR_ORDER) sectorSums[id] += d.totals[id];
    }
    const maxMin = Math.max(dayWindowMin, ...perDay.map((d) => d.totalMin), 60);
    const totalMonthMin = perDay.reduce((s, d) => s + d.totalMin, 0);
    const trackedInMonth = perDay.filter((d) => d.totalMin > 0).length;
    return { perDay, sectorSums, maxMin, totalMonthMin, trackedInMonth };
  }, [monthKeys, days, dayWindowMin]);

  // All-time computed
  const allTimeData = useMemo(() => {
    const entries = Object.entries(days).filter(([, segs]) => segs.length > 0);
    const sectorTotals: Record<SectorId, number> = {
      health: 0,
      wealth: 0,
      wise: 0,
      misc: 0,
    };
    let bestDay: { key: string; totalMin: number } | null = null;
    let grandTotal = 0;

    for (const [key, segs] of entries) {
      const totals = computeSectorTotals(segs);
      let dayTotal = 0;
      for (const id of SECTOR_ORDER) {
        sectorTotals[id] += totals[id];
        dayTotal += totals[id];
      }
      grandTotal += dayTotal;
      if (!bestDay || dayTotal > bestDay.totalMin) {
        bestDay = { key, totalMin: dayTotal };
      }
    }

    const daysTracked = entries.length;
    const avgPerSector: Record<SectorId, number> = {
      health: daysTracked ? Math.round(sectorTotals.health / daysTracked) : 0,
      wealth: daysTracked ? Math.round(sectorTotals.wealth / daysTracked) : 0,
      wise: daysTracked ? Math.round(sectorTotals.wise / daysTracked) : 0,
      misc: daysTracked ? Math.round(sectorTotals.misc / daysTracked) : 0,
    };
    return { daysTracked, grandTotal, sectorTotals, avgPerSector, bestDay };
  }, [days]);

  const openDateInDaily = (key: string) => {
    setSelectedDate(key);
    setMode('daily');
  };

  const shiftMonth = (delta: number) => {
    setMonthCursor((prev) => {
      const dt = new Date(prev.year, prev.month + delta, 1, 12);
      return { year: dt.getFullYear(), month: dt.getMonth() };
    });
  };

  const modes: { id: HistoryMode; label: string }[] = [
    { id: 'daily', label: 'Daily' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'all', label: 'All-time' },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Segmented Control */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-slate-900 dark:text-white">
          History
        </h1>

        <div
          role="tablist"
          aria-label="History timeframe"
          className="liquid-glass-subtle p-1 rounded-2xl grid grid-cols-4 gap-1 w-full sm:w-auto sm:min-w-[320px]"
        >
          {modes.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setMode(m.id)}
                className={`relative min-h-[38px] px-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="history-segment-bg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-white/90 dark:bg-white/[0.14] shadow-sm border border-slate-900/[0.06] dark:border-white/[0.12]"
                  />
                )}
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* DAILY VIEW */}
      {mode === 'daily' && (
        <div className="space-y-5">
          {/* Date Picker Bar */}
          <div className="liquid-glass rounded-[24px] p-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate((d) => shiftDateKey(d, -1))}
              aria-label="Previous day"
              className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <label className="relative flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] cursor-pointer transition-colors">
                <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {selectedDate === todayKey
                    ? `Today · ${formatDateLong(selectedDate)}`
                    : formatDateLong(selectedDate)}
                </span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label="Choose date"
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>

              {selectedDate !== todayKey && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayKey)}
                  className="min-h-[34px] px-2.5 rounded-xl bg-slate-900/[0.07] dark:bg-white/[0.1] text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                >
                  Today
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedDate((d) => shiftDateKey(d, 1))}
              aria-label="Next day"
              className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Donut + Sector Bars */}
            <section className="liquid-glass rounded-[28px] p-5 space-y-5">
              <SectorDonut totals={dailyTotals} dayWindowMin={dayWindowMin} />

              <div className="space-y-3">
                {SECTOR_ORDER.map((id) => {
                  const mins = dailyTotals[id];
                  const pct = Math.min(100, Math.round((mins / dayWindowMin) * 100));
                  return (
                    <div key={id} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: SECTORS[id].color }}
                          />
                          {settings.sectorNames[id]}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white tnum">
                          {formatDuration(mins, false)}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            · {pct}%
                          </span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-900/[0.07] dark:bg-white/[0.08] overflow-hidden">
                        <motion.div
                          initial={false}
                          animate={{ width: `${pct}%` }}
                          transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                          style={{ backgroundColor: SECTORS[id].color }}
                          className="h-full rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Daily Segment List */}
            <DayDetailCard
              dateKey={selectedDate}
              segments={dailySegments}
              settings={settings}
            />
          </div>
        </div>
      )}

      {/* WEEKLY VIEW */}
      {mode === 'weekly' && (
        <div className="space-y-5">
          {/* Week switcher */}
          <div className="liquid-glass rounded-[24px] p-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setWeekAnchor((d) => shiftDateKey(d, -7))}
              aria-label="Previous week"
              className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-900 dark:text-white tnum">
                {formatDateLong(weekKeys[0])} – {formatDateLong(weekKeys[6])}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tnum">
                {formatDuration(weekData.totalWeekMin, false)} total ·{' '}
                {weekData.activeDaysCount}/7 days tracked
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWeekAnchor((d) => shiftDateKey(d, 7))}
              aria-label="Next week"
              className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Stacked Bar Chart + Daily Averages */}
            <section className="liquid-glass rounded-[28px] p-5 space-y-5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Daily breakdown
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Tap a bar to inspect
                </span>
              </div>

              <div className="grid grid-cols-7 gap-2 items-end h-[184px] pt-2">
                {weekData.perDay.map((day) => {
                  const isSelected = activeWeekDay === day.key;
                  const isToday = day.key === todayKey;
                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() => setInspectedDay(day.key)}
                      className="flex flex-col items-center gap-2 h-full group"
                    >
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tnum">
                        {day.totalMin > 0 ? formatDuration(day.totalMin, false) : '–'}
                      </span>
                      <div
                        className={`w-full max-w-[34px] flex-1 rounded-xl overflow-hidden flex flex-col-reverse bg-slate-900/[0.07] dark:bg-white/[0.07] transition-transform duration-150 ${
                          isSelected
                            ? 'ring-2 ring-slate-900/70 dark:ring-white/80 scale-[1.03]'
                            : 'group-hover:brightness-110'
                        }`}
                      >
                        {SECTOR_ORDER.map((id) => {
                          const hPct = (day.totals[id] / weekData.maxMin) * 100;
                          if (hPct <= 0) return null;
                          return (
                            <div
                              key={id}
                              style={{
                                height: `${hPct}%`,
                                backgroundColor: SECTORS[id].color,
                              }}
                              className="w-full transition-[height] duration-300 ease-out"
                            />
                          );
                        })}
                      </div>
                      <span
                        className={`text-[11px] font-medium tnum ${
                          isSelected
                            ? 'text-slate-900 dark:text-white font-semibold'
                            : isToday
                            ? 'text-slate-700 dark:text-slate-200'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {day.shortLabel.slice(0, 3)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Average time per sector per day */}
              <div className="pt-4 border-t border-slate-900/[0.06] dark:border-white/[0.08]">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                  Daily average (7-day)
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {SECTOR_ORDER.map((id) => {
                    const avg = Math.round(weekData.sectorSums[id] / 7);
                    return (
                      <div key={id} className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: SECTORS[id].color }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {settings.sectorNames[id]}
                          </p>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white tnum">
                            {formatDuration(avg, false)}/day
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Tapped day details & notes */}
            <DayDetailCard
              dateKey={activeWeekDay}
              segments={days[activeWeekDay] ?? []}
              settings={settings}
              onJumpToDaily={() => openDateInDaily(activeWeekDay)}
            />
          </div>
        </div>
      )}

      {/* MONTHLY VIEW */}
      {mode === 'monthly' && (
        <div className="space-y-5">
          {/* Month switcher */}
          <div className="liquid-glass rounded-[24px] p-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {monthLabel}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tnum">
                {formatDuration(monthData.totalMonthMin, false)} total ·{' '}
                {monthData.trackedInMonth} days tracked
              </p>
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <section className="liquid-glass rounded-[28px] p-5 space-y-5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Monthly activity
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Tap any day
                </span>
              </div>

              {/* Scrollable / compact stacked daily columns */}
              <div className="overflow-x-auto no-scrollbar pb-1">
                <div className="flex items-end gap-1.5 h-[168px] min-w-[420px]">
                  {monthData.perDay.map((day) => {
                    const isSelected = activeMonthDay === day.key;
                    const showNum =
                      day.dayNum === 1 ||
                      day.dayNum % 5 === 0 ||
                      day.dayNum === monthData.perDay.length ||
                      isSelected;
                    return (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() => setInspectedDay(day.key)}
                        aria-label={`${formatDateLong(day.key)}: ${formatDuration(
                          day.totalMin
                        )}`}
                        className="flex-1 min-w-[10px] h-full flex flex-col items-center gap-1.5 group"
                      >
                        <div
                          className={`w-full flex-1 rounded-md overflow-hidden flex flex-col-reverse bg-slate-900/[0.07] dark:bg-white/[0.07] transition-all ${
                            isSelected
                              ? 'ring-2 ring-slate-900 dark:ring-white'
                              : 'group-hover:brightness-110'
                          }`}
                        >
                          {SECTOR_ORDER.map((id) => {
                            const hPct = (day.totals[id] / monthData.maxMin) * 100;
                            if (hPct <= 0) return null;
                            return (
                              <div
                                key={id}
                                style={{
                                  height: `${hPct}%`,
                                  backgroundColor: SECTORS[id].color,
                                }}
                                className="w-full"
                              />
                            );
                          })}
                        </div>
                        <span
                          className={`text-[9.5px] tnum ${
                            isSelected
                              ? 'font-semibold text-slate-900 dark:text-white'
                              : showNum
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-transparent'
                          }`}
                        >
                          {day.dayNum}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Average per sector per day */}
              <div className="pt-4 border-t border-slate-900/[0.06] dark:border-white/[0.08]">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                  Average per day ({monthData.trackedInMonth > 0 ? 'tracked days' : 'month'})
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {SECTOR_ORDER.map((id) => {
                    const denom = Math.max(1, monthData.trackedInMonth);
                    const avg = Math.round(monthData.sectorSums[id] / denom);
                    return (
                      <div key={id} className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: SECTORS[id].color }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {settings.sectorNames[id]}
                          </p>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white tnum">
                            {formatDuration(avg, false)}/day
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Inspected month day detail */}
            <DayDetailCard
              dateKey={activeMonthDay}
              segments={days[activeMonthDay] ?? []}
              settings={settings}
              onJumpToDaily={() => openDateInDaily(activeMonthDay)}
            />
          </div>
        </div>
      )}

      {/* ALL-TIME VIEW */}
      {mode === 'all' && (
        <div className="space-y-5">
          {allTimeData.daysTracked === 0 ? (
            <div className="liquid-glass rounded-[28px] p-10 text-center">
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                No history yet
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-xs mx-auto">
                Start dragging blocks onto the Today timetable and your long-term
                averages and best days will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {/* Summary metrics & Best Day */}
              <div className="space-y-5">
                <section className="liquid-glass rounded-[28px] p-5 grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Days tracked
                    </p>
                    <p className="text-2xl font-semibold text-slate-900 dark:text-white tnum mt-1">
                      {allTimeData.daysTracked}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Total logged
                    </p>
                    <p className="text-2xl font-semibold text-slate-900 dark:text-white tnum mt-1">
                      {formatDuration(allTimeData.grandTotal, false)}
                    </p>
                  </div>
                </section>

                {allTimeData.bestDay && (
                  <button
                    type="button"
                    onClick={() => openDateInDaily(allTimeData.bestDay!.key)}
                    className="w-full liquid-glass rounded-[28px] p-5 flex items-center justify-between gap-4 text-left hover:brightness-105 active:scale-[0.99] transition-all"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <Award className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Best day
                        </p>
                        <p className="text-base font-semibold text-slate-900 dark:text-white truncate">
                          {formatDateFull(allTimeData.bestDay.key)}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tnum">
                          {formatDuration(allTimeData.bestDay.totalMin)} logged
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                  </button>
                )}
              </div>

              {/* Per-sector All-Time Total & Daily Average */}
              <section className="liquid-glass rounded-[28px] p-5 space-y-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Sector totals & daily average
                </h2>

                <div className="space-y-4">
                  {SECTOR_ORDER.map((id) => {
                    const total = allTimeData.sectorTotals[id];
                    const avg = allTimeData.avgPerSector[id];
                    const share =
                      allTimeData.grandTotal > 0
                        ? Math.round((total / allTimeData.grandTotal) * 100)
                        : 0;
                    return (
                      <div key={id} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: SECTORS[id].color }}
                            />
                            {settings.sectorNames[id]}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tnum">
                            <strong className="font-semibold text-slate-900 dark:text-white">
                              {formatDuration(avg, false)}/day
                            </strong>{' '}
                            · {formatDuration(total, false)} total ({share}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-900/[0.07] dark:bg-white/[0.08] overflow-hidden">
                          <motion.div
                            initial={false}
                            animate={{ width: `${share}%` }}
                            transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                            style={{ backgroundColor: SECTORS[id].color }}
                            className="h-full rounded-full"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
