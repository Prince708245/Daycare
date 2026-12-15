import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ActivitySegment,
  AppSettings,
  DayringStore,
  RoutinePreset,
  TabId,
} from './types';
import { createEmptyStore, loadStore, saveStore } from './utils/storage';
import {
  clampMin,
  createId,
  findOverlap,
  MAX_MINUTE,
  MIN_EDIT_MINUTES,
  removeOverlaps,
  sortSegments,
} from './utils/time';
import { useCurrentTime } from './hooks/useCurrentTime';
import { TodayView } from './components/TodayView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { GlassTabBar } from './components/GlassTabBar';

export default function App() {
  const [store, setStore] = useState<DayringStore>(() => loadStore());
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const { dateKey: todayKey, nowFloatMin } = useCurrentTime();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  // Persist to localStorage on every store change
  useEffect(() => {
    saveStore(store);
  }, [store]);

  // Clean up toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Sync dark/light class on <html> and update PWA theme-color meta
  useEffect(() => {
    const isDark = store.settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#0b0e17' : '#eef2f8');
    }
  }, [store.settings.theme]);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2200);
  }, []);

  const todaySegments = store.days[todayKey] ?? [];

  const handleAddSegment = useCallback(
    (segment: ActivitySegment) => {
      const startMin = clampMin(segment.startMin, 0, MAX_MINUTE - MIN_EDIT_MINUTES);
      const endMin = clampMin(segment.endMin, MIN_EDIT_MINUTES, MAX_MINUTE);
      if (endMin - startMin < MIN_EDIT_MINUTES) return;

      setStore((prev) => {
        const existing = prev.days[todayKey] ?? [];
        if (findOverlap(existing, startMin, endMin)) {
          return prev;
        }
        return {
          ...prev,
          days: {
            ...prev.days,
            [todayKey]: sortSegments([
              ...existing,
              { ...segment, startMin, endMin },
            ]),
          },
        };
      });
    },
    [todayKey]
  );

  const handleUpdateSegment = useCallback(
    (updated: ActivitySegment) => {
      const startMin = clampMin(updated.startMin, 0, MAX_MINUTE - MIN_EDIT_MINUTES);
      const endMin = clampMin(updated.endMin, MIN_EDIT_MINUTES, MAX_MINUTE);
      if (endMin - startMin < MIN_EDIT_MINUTES) return;

      setStore((prev) => {
        const existing = prev.days[todayKey] ?? [];
        if (findOverlap(existing, startMin, endMin, updated.id)) {
          return prev;
        }
        const nextList = sortSegments(
          existing.map((item) =>
            item.id === updated.id ? { ...updated, startMin, endMin } : item
          )
        );
        return {
          ...prev,
          days: {
            ...prev.days,
            [todayKey]: nextList,
          },
        };
      });
    },
    [todayKey]
  );

  const handleDeleteSegment = useCallback(
    (id: string) => {
      setStore((prev) => {
        const existing = prev.days[todayKey] ?? [];
        const nextList = existing.filter((item) => item.id !== id);
        const nextDays = { ...prev.days };
        if (nextList.length === 0) {
          delete nextDays[todayKey];
        } else {
          nextDays[todayKey] = nextList;
        }
        return {
          ...prev,
          days: nextDays,
        };
      });
    },
    [todayKey]
  );

  const handleApplyPreset = useCallback(
    (preset: RoutinePreset) => {
      const cloned: ActivitySegment[] = removeOverlaps(
        preset.blocks.map((b) => ({
          id: createId(),
          sectorId: b.sectorId,
          startMin: clampMin(b.startMin, 0, MAX_MINUTE - MIN_EDIT_MINUTES),
          endMin: clampMin(b.endMin, MIN_EDIT_MINUTES, MAX_MINUTE),
          note: b.note,
        }))
      );
      setStore((prev) => ({
        ...prev,
        days: {
          ...prev.days,
          [todayKey]: cloned,
        },
      }));
      notify(`Applied ${preset.name}`);
    },
    [todayKey, notify]
  );

  const handleSavePreset = useCallback(
    (rawName: string) => {
      const name = rawName.trim().slice(0, 36);
      if (!name) return;
      setStore((prev) => {
        const current = sortSegments(prev.days[todayKey] ?? []);
        if (current.length === 0) return prev;
        const blocks = current.map((seg) => ({
          sectorId: seg.sectorId,
          startMin: seg.startMin,
          endMin: seg.endMin,
          note: seg.note,
        }));
        const existingIdx = prev.presets.findIndex(
          (p) => p.name.toLowerCase() === name.toLowerCase()
        );
        const nextPresets = [...prev.presets];
        if (existingIdx >= 0) {
          nextPresets[existingIdx] = {
            ...nextPresets[existingIdx],
            name,
            blocks,
          };
        } else {
          nextPresets.push({
            id: createId(),
            name,
            blocks,
          });
        }
        return {
          ...prev,
          presets: nextPresets,
        };
      });
      notify(`Saved preset "${name}"`);
    },
    [todayKey, notify]
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      setStore((prev) => {
        if (prev.presets.length <= 1) return prev;
        return {
          ...prev,
          presets: prev.presets.filter((p) => p.id !== id),
        };
      });
      notify('Preset removed');
    },
    [notify]
  );

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  const handleImportStore = useCallback((imported: DayringStore) => {
    setStore(imported);
  }, []);

  const handleResetAll = useCallback(() => {
    setStore(createEmptyStore());
  }, []);

  return (
    <div
      ref={scrollRef}
      className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden no-scrollbar overscroll-none dayring-canvas text-slate-900 dark:text-slate-100 transition-colors duration-300"
    >
      {/* Main safe-area responsive container */}
      <main className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-safe pb-safe-content">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="pt-2 sm:pt-4"
          >
            {activeTab === 'today' && (
              <TodayView
                todayKey={todayKey}
                nowFloatMin={nowFloatMin}
                segments={todaySegments}
                presets={store.presets}
                settings={store.settings}
                onAddSegment={handleAddSegment}
                onUpdateSegment={handleUpdateSegment}
                onDeleteSegment={handleDeleteSegment}
                onApplyPreset={handleApplyPreset}
                onSavePreset={handleSavePreset}
                onDeletePreset={handleDeletePreset}
                onNotify={notify}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                todayKey={todayKey}
                days={store.days}
                settings={store.settings}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                store={store}
                todayKey={todayKey}
                onUpdateSettings={handleUpdateSettings}
                onImportStore={handleImportStore}
                onResetAll={handleResetAll}
                onNotify={notify}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Floating Glass Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            role="status"
            aria-live="polite"
            className="fixed top-[max(0.9rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 pointer-events-none"
          >
            <div className="liquid-glass-elevated rounded-full px-4 py-2 text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
              {toast}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Liquid Glass Bottom Dock */}
      <GlassTabBar activeTab={activeTab} onChange={setActiveTab} />
    </div>
  );
}
