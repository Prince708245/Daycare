import React from 'react';
import { motion } from 'motion/react';
import { BarChart3, Clock, SlidersHorizontal } from 'lucide-react';
import { TabId } from '../types';

interface GlassTabBarProps {
  activeTab: TabId;
  onChange: (tab: TabId) => void;
}

const TABS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Today', icon: Clock },
  { id: 'history', label: 'History', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
];

export const GlassTabBar: React.FC<GlassTabBarProps> = ({
  activeTab,
  onChange,
}) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-4 pb-safe-dock pt-2 flex justify-center"
    >
      <div
        role="tablist"
        className="pointer-events-auto liquid-glass-elevated rounded-[28px] p-1.5 grid grid-cols-3 gap-1 w-full max-w-[340px]"
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={`relative min-h-[48px] px-3 rounded-[22px] flex flex-col items-center justify-center gap-0.5 transition-colors whitespace-nowrap ${
                active
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="dayring-active-tab"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-[22px] bg-white/85 dark:bg-white/[0.13] border border-slate-900/[0.06] dark:border-white/[0.14] shadow-sm"
                />
              )}
              <Icon className="relative z-10 w-[19px] h-[19px]" />
              <span className="relative z-10 text-[10.5px] font-semibold tracking-tight leading-none">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
