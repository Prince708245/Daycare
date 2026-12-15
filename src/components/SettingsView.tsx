import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Download,
  Moon,
  RotateCcw,
  Share,
  Smartphone,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  DayringStore,
  SECTOR_ORDER,
  SECTORS,
  SectorId,
} from '../types';
import {
  formatMinutes,
  minutesToTimeInput,
  timeInputToMinutes,
} from '../utils/time';
import { exportStoreToJSON, parseImportedJSON } from '../utils/storage';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SettingsViewProps {
  store: DayringStore;
  todayKey: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onImportStore: (imported: DayringStore) => void;
  onResetAll: () => void;
  onNotify: (message: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  store,
  todayKey,
  onUpdateSettings,
  onImportStore,
  onResetAll,
  onNotify,
}) => {
  const { settings } = store;
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [windowError, setWindowError] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmResetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmResetOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmResetOpen]);

  const handleDayStartChange = (val: string) => {
    const mins = timeInputToMinutes(val);
    if (mins === null) return;
    if (mins >= settings.dayEndMin - 15) {
      setWindowError('Day start must be at least 15 minutes before day end.');
      return;
    }
    setWindowError(null);
    onUpdateSettings({ dayStartMin: mins });
  };

  const handleDayEndChange = (val: string) => {
    const mins = timeInputToMinutes(val);
    if (mins === null) return;
    if (mins <= settings.dayStartMin + 15) {
      setWindowError('Day end must be at least 15 minutes after day start.');
      return;
    }
    setWindowError(null);
    onUpdateSettings({ dayEndMin: mins });
  };

  const handleSectorNameChange = (id: SectorId, value: string) => {
    onUpdateSettings({
      sectorNames: {
        ...settings.sectorNames,
        [id]: value.slice(0, 24),
      },
    });
  };

  const handleSectorNameBlur = (id: SectorId) => {
    if (!settings.sectorNames[id].trim()) {
      onUpdateSettings({
        sectorNames: {
          ...settings.sectorNames,
          [id]: SECTORS[id].defaultName,
        },
      });
    }
  };

  const handleExport = () => {
    const json = exportStoreToJSON(store);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dayring-backup-${todayKey}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Backup downloaded');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedJSON(text);
      if (!parsed) {
        onNotify('Invalid backup file');
        return;
      }
      onImportStore(parsed);
      const count = Object.keys(parsed.days).length;
      onNotify(`Imported ${count} ${count === 1 ? 'day' : 'days'} of history`);
    } catch {
      onNotify('Could not read backup file');
    }
  };

  const showInstallCard = !isInstalled && !settings.installHintDismissed;

  return (
    <div className="space-y-5">
      <header className="px-1">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          All data stays locally on this device
        </p>
      </header>

      {/* One-time Install Hint Card */}
      <AnimatePresence>
        {showInstallCard && (
          <motion.section
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="liquid-glass rounded-[24px] p-4 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.09] flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-200">
                {isInstallable ? (
                  <Smartphone className="w-5 h-5" />
                ) : (
                  <Share className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isInstallable
                    ? 'Install Dayring on your home screen'
                    : 'Install: Safari > Share > Add to Home Screen'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Opens full-screen offline like a native app.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isInstallable && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await install();
                    if (ok) onNotify('Dayring installed');
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold whitespace-nowrap"
                >
                  Install App
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss install hint"
                onClick={() => onUpdateSettings({ installHintDismissed: true })}
                className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Left column: Day Window + Appearance */}
        <div className="space-y-5">
          {/* Active Day Window */}
          <section className="liquid-glass rounded-[28px] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Active day window
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Active hours displayed on your daily timetable
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-slate-900/[0.035] dark:bg-white/[0.045] border border-slate-900/[0.06] dark:border-white/[0.08] p-3">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="day-start"
                    className="text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    Day start
                  </label>
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 tnum">
                    {formatMinutes(settings.dayStartMin, settings.timeFormat)}
                  </span>
                </div>
                <input
                  id="day-start"
                  type="time"
                  value={minutesToTimeInput(settings.dayStartMin)}
                  onChange={(e) => handleDayStartChange(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-white/80 dark:bg-slate-950/60 border border-slate-900/10 dark:border-white/10 px-2.5 text-sm font-medium text-slate-900 dark:text-white tnum focus:outline-none focus:ring-2 focus:ring-slate-400/35"
                />
              </div>

              <div className="rounded-2xl bg-slate-900/[0.035] dark:bg-white/[0.045] border border-slate-900/[0.06] dark:border-white/[0.08] p-3">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="day-end"
                    className="text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    Day end
                  </label>
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 tnum">
                    {formatMinutes(settings.dayEndMin, settings.timeFormat)}
                  </span>
                </div>
                <input
                  id="day-end"
                  type="time"
                  value={minutesToTimeInput(settings.dayEndMin)}
                  onChange={(e) => handleDayEndChange(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-white/80 dark:bg-slate-950/60 border border-slate-900/10 dark:border-white/10 px-2.5 text-sm font-medium text-slate-900 dark:text-white tnum focus:outline-none focus:ring-2 focus:ring-slate-400/35"
                />
              </div>
            </div>

            {windowError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {windowError}
              </p>
            )}
          </section>

          {/* Theme & Time Format */}
          <section className="liquid-glass rounded-[28px] p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Appearance & clock
            </h2>

            {/* Theme toggle */}
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Theme
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Dark or light liquid glass
                </p>
              </div>
              <div className="liquid-glass-subtle p-1 rounded-2xl flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'dark' })}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    settings.theme === 'dark'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Dark
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'light' })}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    settings.theme === 'light'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Light
                </button>
              </div>
            </div>

            <div className="border-t border-slate-900/[0.06] dark:border-white/[0.08]" />

            {/* 12h / 24h toggle */}
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Time format
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  AM/PM or 24-hour labels
                </p>
              </div>
              <div className="liquid-glass-subtle p-1 rounded-2xl flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ timeFormat: '12h' })}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                    settings.timeFormat === '12h'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  12h
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ timeFormat: '24h' })}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                    settings.timeFormat === '24h'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  24h
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Right column: Sector Labels + Backup & Data */}
        <div className="space-y-5">
          {/* Rename Sectors */}
          <section className="liquid-glass rounded-[28px] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Sectors
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Rename any sector while keeping its fixed block color
              </p>
            </div>

            <div className="space-y-2.5">
              {SECTOR_ORDER.map((id) => {
                const meta = SECTORS[id];
                return (
                  <div
                    key={id}
                    className="flex items-center gap-3 rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04] border border-slate-900/[0.06] dark:border-white/[0.08] px-3.5 py-2"
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{
                        backgroundColor: meta.color,
                        boxShadow: `0 0 10px ${meta.glow}`,
                      }}
                    />
                    <input
                      type="text"
                      maxLength={24}
                      aria-label={`${meta.defaultName} sector name`}
                      value={settings.sectorNames[id]}
                      onChange={(e) => handleSectorNameChange(id, e.target.value)}
                      onBlur={() => handleSectorNameBlur(id)}
                      className="flex-1 min-w-0 min-h-[36px] bg-transparent text-sm font-medium text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* Backup & Data (Export / Import JSON + Reset) */}
          <section className="liquid-glass rounded-[28px] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Backup & data
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                iPhone Home Screen apps use separate storage from Safari. Export a
                JSON backup anytime to keep or move your history.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="min-h-[48px] px-4 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              >
                <Download className="w-4 h-4" />
                <span>Export JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[48px] px-4 rounded-2xl bg-slate-900/[0.07] dark:bg-white/[0.1] text-slate-900 dark:text-white hover:bg-slate-900/[0.11] dark:hover:bg-white/[0.15] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
              >
                <Upload className="w-4 h-4" />
                <span>Import JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            <div className="pt-2 border-t border-slate-900/[0.06] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-rose-500/10 dark:bg-rose-500/14 text-rose-600 dark:text-rose-300 hover:bg-rose-500/18 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset all data</span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Reset confirmation modal */}
      <AnimatePresence>
        {confirmResetOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm reset all data"
          >
            <motion.button
              type="button"
              aria-label="Cancel reset"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmResetOpen(false)}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: 28, opacity: 0, scale: 0.96 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 20, opacity: 0, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              className="relative z-10 w-full max-w-sm liquid-glass-elevated rounded-[28px] p-5 space-y-4"
            >
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Reset all Dayring data?
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  This clears all logged days and restores default settings. Export
                  a JSON backup first if you want to keep your history.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="flex-1 min-h-[46px] rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-sm font-semibold text-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setWindowError(null);
                    setConfirmResetOpen(false);
                    onNotify('All data cleared');
                  }}
                  className="flex-1 min-h-[46px] rounded-2xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-500 transition-colors"
                >
                  Reset all
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
