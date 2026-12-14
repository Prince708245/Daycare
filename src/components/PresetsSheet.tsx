import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Trash2, X } from 'lucide-react';
import { ActivitySegment, RoutinePreset, SECTORS } from '../types';
import { formatDuration } from '../utils/time';

interface PresetsSheetProps {
  open: boolean;
  presets: RoutinePreset[];
  todaySegments: ActivitySegment[];
  onClose: () => void;
  onApplyPreset: (preset: RoutinePreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
}

export const PresetsSheet: React.FC<PresetsSheetProps> = ({
  open,
  presets,
  todaySegments,
  onClose,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
}) => {
  const [presetName, setPresetName] = useState('Regular Routine');

  useEffect(() => {
    if (!open) return;
    setPresetName('Regular Routine');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed || todaySegments.length === 0) return;
    onSavePreset(trimmed);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Routine presets"
        >
          <motion.button
            type="button"
            aria-label="Close presets"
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
              <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                Presets
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-900/[0.05] dark:bg-white/[0.07] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Premade & Saved Presets */}
            <div className="space-y-2 max-h-[260px] overflow-y-auto no-scrollbar">
              {presets.map((preset) => {
                const totalMin = preset.blocks.reduce(
                  (sum, b) => sum + Math.max(0, b.endMin - b.startMin),
                  0
                );
                return (
                  <div
                    key={preset.id}
                    className="rounded-2xl bg-slate-900/[0.035] dark:bg-white/[0.045] border border-slate-900/[0.06] dark:border-white/[0.08] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {preset.name}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex items-center gap-1">
                          {preset.blocks.slice(0, 8).map((b, idx) => (
                            <span
                              key={idx}
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: SECTORS[b.sectorId].color }}
                            />
                          ))}
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tnum">
                          {preset.blocks.length} blocks · {formatDuration(totalMin, false)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {presets.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeletePreset(preset.id)}
                          aria-label={`Delete ${preset.name}`}
                          className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onApplyPreset(preset)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold active:scale-[0.97] transition-transform whitespace-nowrap"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Save Today's Timetable into Preset */}
            <form
              onSubmit={handleSave}
              className="mt-4 pt-4 border-t border-slate-900/[0.06] dark:border-white/[0.08] space-y-2"
            >
              <label
                htmlFor="preset-name-input"
                className="block text-xs text-slate-500 dark:text-slate-400"
              >
                Save today&apos;s timetable as preset
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="preset-name-input"
                  type="text"
                  maxLength={36}
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name"
                  className="flex-1 min-w-0 min-h-[44px] rounded-2xl bg-white/80 dark:bg-slate-950/55 border border-slate-900/10 dark:border-white/10 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-400/35"
                />
                <button
                  type="submit"
                  disabled={!presetName.trim() || todaySegments.length === 0}
                  className="min-h-[44px] px-4 rounded-2xl bg-slate-900/[0.08] dark:bg-white/[0.12] hover:bg-slate-900/[0.13] dark:hover:bg-white/[0.18] text-slate-900 dark:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
