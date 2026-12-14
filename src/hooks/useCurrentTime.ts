import { useEffect, useState } from 'react';
import { toDateKey } from '../utils/time';

export interface CurrentTimeState {
  dateKey: string;
  nowMin: number;
  nowFloatMin: number;
}

function readNow(): CurrentTimeState {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  const s = now.getSeconds();
  return {
    dateKey: toDateKey(now),
    nowMin: h * 60 + m,
    nowFloatMin: h * 60 + m + s / 60,
  };
}

/**
 * Tracks live local time for the clock dial needle and automatically
 * rolls over dateKey when midnight passes or the PWA resumes from background.
 */
export function useCurrentTime(): CurrentTimeState {
  const [time, setTime] = useState<CurrentTimeState>(() => readNow());

  useEffect(() => {
    const sync = () => {
      const next = readNow();
      setTime((prev) => {
        if (
          prev.dateKey === next.dateKey &&
          prev.nowMin === next.nowMin &&
          Math.abs(prev.nowFloatMin - next.nowFloatMin) < 0.25
        ) {
          return prev;
        }
        return next;
      });
    };

    const interval = window.setInterval(sync, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        sync();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', sync);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', sync);
    };
  }, []);

  return time;
}
