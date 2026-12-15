import React, { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import {
  ActivitySegment,
  AppSettings,
  RoutinePreset,
  SECTOR_ORDER,
  SECTORS,
} from '../types';
import {
  computeSectorTotals,
  formatDateLong,
  formatDuration,
  sortSegments,
} from '../utils/time';
import { TimetableBoard } from './TimetableBoard';
import { ActivitySheet } from './ActivitySheet';
import { PresetsSheet } from './PresetsSheet';

interface TodayViewProps {
  todayKey: string;
  nowFloatMin: number;
  segments: ActivitySegment[];
  presets: RoutinePreset[];
  settings: AppSettings;
  onAddSegment: (segment: ActivitySegment) => void;
  onUpdateSegment: (segment: ActivitySegment) => void;
  onDeleteSegment: (id: string) => void;
  onApplyPreset: (preset: RoutinePreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onNotify: (message: string) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  todayKey,
  nowFloatMin,
  segments,
  presets,
  settings,
  onAddSegment,
  onUpdateSegment,
  onDeleteSegment,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onNotify,
}) => {
  const [editingSegment, setEditingSegment] = useState<ActivitySegment | null>(
    null
  );
  const [presetsOpen, setPresetsOpen] = useState(false);

  // Close edit sheet if day rolls over at midnight or edited block disappears
  useEffect(() => {
    setEditingSegment(null);
  }, [todayKey]);

  useEffect(() => {
    if (editingSegment && !segments.some((s) => s.id === editingSegment.id)) {
      setEditingSegment(null);
    }
  }, [segments, editingSegment]);

  const sortedSegments = useMemo(() => sortSegments(segments), [segments]);
  const sectorTotals = useMemo(
    () => computeSectorTotals(sortedSegments),
    [sortedSegments]
  );

  const dayWindowMin = Math.max(1, settings.dayEndMin - settings.dayStartMin);
  const totalLoggedMin = useMemo(
    () =>
      sortedSegments.reduce(
        (sum, seg) => sum + Math.max(0, seg.endMin - seg.startMin),
        0
      ),
    [sortedSegments]
  );

  const freeRemainingMin = Math.max(0, dayWindowMin - totalLoggedMin);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Minimal single-line header */}
      <header className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Today
          </h1>
          <span className="text-sm text-slate-500 dark:text-slate-400 truncate">
            {formatDateLong(todayKey)}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tnum whitespace-nowrap">
            {formatDuration(totalLoggedMin, false)}
            <span className="hidden sm:inline">
              {' '}· {formatDuration(freeRemainingMin, false)} free
            </span>
          </span>
          <button
            type="button"
            onClick={() => setPresetsOpen(true)}
            className="min-h-[38px] px-3 rounded-2xl liquid-glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 hover:brightness-105 active:scale-[0.97] transition-all flex items-center gap-1.5 whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Presets</span>
          </button>
        </div>
      </header>

      {/* Quiet single-strip progress + sector totals */}
      <div className="liquid-glass rounded-[22px] px-4 py-3 space-y-2.5">
        <div className="h-2 w-full rounded-full overflow-hidden bg-slate-900/[0.07] dark:bg-white/[0.08] flex">
          {SECTOR_ORDER.map((id) => {
            const denom = Math.max(dayWindowMin, totalLoggedMin, 1);
            const pct = (sectorTotals[id] / denom) * 100;
            return (
              <div
                key={id}
                style={{
                  width: `${pct}%`,
                  backgroundColor: SECTORS[id].color,
                }}
                className="h-full transition-[width] duration-300 ease-out"
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap text-xs tnum">
          {SECTOR_ORDER.map((id) => (
            <div key={id} className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: SECTORS[id].color }}
              />
              <span className="text-slate-500 dark:text-slate-400">
                {settings.sectorNames[id]}
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {formatDuration(sectorTotals[id], false)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Primary Drag & Drop Timetable */}
      <TimetableBoard
        segments={sortedSegments}
        settings={settings}
        nowFloatMin={nowFloatMin}
        onAddSegment={onAddSegment}
        onUpdateSegment={onUpdateSegment}
        onSelectSegment={(seg) => setEditingSegment(seg)}
        onNotify={onNotify}
      />

      {/* Minimal Edit / Delete Bottom Sheet */}
      <ActivitySheet
        segment={editingSegment}
        allDaySegments={sortedSegments}
        sectorNames={settings.sectorNames}
        timeFormat={settings.timeFormat}
        onClose={() => setEditingSegment(null)}
        onSave={(updated) => {
          onUpdateSegment(updated);
          setEditingSegment(null);
        }}
        onDelete={(id) => {
          onDeleteSegment(id);
          setEditingSegment(null);
        }}
      />

      {/* Premade & Custom Routine Presets Sheet */}
      <PresetsSheet
        open={presetsOpen}
        presets={presets}
        todaySegments={sortedSegments}
        onClose={() => setPresetsOpen(false)}
        onApplyPreset={(preset) => {
          onApplyPreset(preset);
          setPresetsOpen(false);
        }}
        onSavePreset={(name) => {
          onSavePreset(name);
          setPresetsOpen(false);
        }}
        onDeletePreset={onDeletePreset}
      />
    </div>
  );
};
