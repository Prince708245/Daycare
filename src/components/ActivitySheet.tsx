import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trash2, X } from 'lucide-react';
import {
  ActivitySegment,
  SECTOR_ORDER,
  SECTORS,
  SectorId,
  TimeFormat,
} from '../types';
import {
  findOverlap,
  formatDuration,
  formatTimeRange,
  minutesToTimeInput,
  timeInputToMinutes,
} from '../utils/time';

interface ActivitySheetProps {
  segment: ActivitySegment | null;
  allDaySegments: ActivitySegment[];
  sectorNames: Record<SectorId, string>;
  timeFormat: TimeFormat;
  onClose: () => void;
  onSave: (updated: ActivitySegment) => void;
  onDelete: (id: string) => void;
}

export const ActivitySheet: React.FC<ActivitySheetProps> = ({
  segment,
  allDaySegments,
  sectorNames,
  timeFormat,
  onClose,
  onSave,
  onDelete,
}) => {
  const [sectorId, setSectorId] = useState<SectorId>('health');
  const [startMin, setStartMin] = useState(510);
  const [endMin, setEndMin] = useState(570);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (segment) {
      setSectorId(segment.sectorId);
      setStartMin(segment.startMin);
      setEndMin(segment.endMin);
      setNote(segment.note);
    }
  }, [segment]);

  useEffect(() => {
    if (!segment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [segment, onClose]);

  const validationError = useMemo(() => {
    if (!segment) return null;
    if (endMin <= startMin) {
      return 'End time must be after start time.';
    }
    if (endMin - startMin < 5) {
      return 'Block must be at least 5 minutes.';
    }
    const overlap = findOverlap(allDaySegments, startMin, endMin, segment.id);
    if (overlap) {
      return `Overlaps with ${sectorNames[overlap.sectorId]} (${formatTimeRange(
        overlap.startMin,
        overlap.endMin,
        timeFormat
      )}).`;
    }
    return null;
  }, [segment, allDaySegments, startMin, endMin, sectorNames, timeFormat]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!segment || validationError) return;
    onSave({
      id: segment.id,
      sectorId,
      startMin,
      endMin,
      note: note.trim().slice(0, 140),
    });
  };

  return (
    <AnimatePresence>
      {segment && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Edit block"
        >
          <motion.button
            type="button"
            aria-label="Close"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/45 dark:bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ y: '100%', opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.5 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className="relative z-10 w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] liquid-glass-elevated px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-400/40 dark:bg-white/20 sm:hidden" />

            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                  {sectorNames[sectorId]}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tnum mt-0.5">
                  {formatTimeRange(startMin, endMin, timeFormat)} ·{' '}
                  {formatDuration(Math.max(0, endMin - startMin), false)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-900/[0.05] dark:bg-white/[0.07] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 4 Sector Buttons */}
              <div className="grid grid-cols-4 gap-1.5">
                {SECTOR_ORDER.map((id) => {
                  const meta = SECTORS[id];
                  const active = sectorId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSectorId(id)}
                      className={`min-h-[42px] px-2 rounded-2xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-all border ${
                        active
                          ? `${meta.tintBg} ${meta.tintBorder} text-slate-900 dark:text-white`
                          : 'bg-slate-900/[0.03] dark:bg-white/[0.04] border-transparent text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="truncate">{sectorNames[id]}</span>
                    </button>
                  );
                })}
              </div>

              {/* Clean Start / End Time Inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-start-time"
                    className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Start
                  </label>
                  <input
                    id="edit-start-time"
                    type="time"
                    value={minutesToTimeInput(startMin)}
                    onChange={(e) => {
                      const mins = timeInputToMinutes(e.target.value);
                      if (mins !== null) setStartMin(mins);
                    }}
                    className="w-full min-h-[44px] rounded-2xl bg-white/80 dark:bg-slate-950/60 border border-slate-900/10 dark:border-white/10 px-3 text-sm font-medium text-slate-900 dark:text-white tnum focus:outline-none focus:ring-2 focus:ring-slate-400/35"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-end-time"
                    className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                  >
                    End
                  </label>
                  <input
                    id="edit-end-time"
                    type="time"
                    value={minutesToTimeInput(endMin)}
                    onChange={(e) => {
                      const mins = timeInputToMinutes(e.target.value);
                      if (mins !== null) setEndMin(mins);
                    }}
                    className="w-full min-h-[44px] rounded-2xl bg-white/80 dark:bg-slate-950/60 border border-slate-900/10 dark:border-white/10 px-3 text-sm font-medium text-slate-900 dark:text-white tnum focus:outline-none focus:ring-2 focus:ring-slate-400/35"
                  />
                </div>
              </div>

              {/* Note */}
              <input
                id="edit-note"
                type="text"
                maxLength={140}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a note..."
                className="w-full min-h-[44px] rounded-2xl bg-white/80 dark:bg-slate-950/55 border border-slate-900/10 dark:border-white/10 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-400/35"
              />

              {validationError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {validationError}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onDelete(segment.id)}
                  aria-label="Delete block"
                  className="min-h-[46px] px-4 rounded-2xl bg-rose-500/12 dark:bg-rose-500/16 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 text-sm font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete</span>
                </button>
                <button
                  type="submit"
                  disabled={Boolean(validationError)}
                  className="flex-1 min-h-[46px] px-5 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold text-sm active:scale-[0.98] transition-transform disabled:opacity-40 disabled:pointer-events-none"
                >
                  Save
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
