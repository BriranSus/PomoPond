import { useCallback, useEffect, useRef, useState } from 'react';

/** Drink-reminder intervals in minutes. */
export type DrinkReminderMinutes = 30 | 45 | 60 | 90;
export const DRINK_REMINDER_PRESETS: DrinkReminderMinutes[] = [30, 45, 60, 90];

const STORAGE_KEY = 'pomopond_drink_reminder_v1';
const MS_PER_MINUTE = 60_000;

interface DrinkReminderState {
  intervalMinutes: DrinkReminderMinutes;
  /** Unix ms of the next reminder; null while the reminder is off */
  nextAt: number | null;
}

function loadState(): DrinkReminderState {
  const fallback: DrinkReminderState = { intervalMinutes: 45, nextAt: null };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DrinkReminderState>;
    const intervalMinutes = DRINK_REMINDER_PRESETS.includes(
      parsed.intervalMinutes as DrinkReminderMinutes
    )
      ? (parsed.intervalMinutes as DrinkReminderMinutes)
      : fallback.intervalMinutes;
    const nextAt =
      typeof parsed.nextAt === 'number' && Number.isFinite(parsed.nextAt) ? parsed.nextAt : null;
    return { intervalMinutes, nextAt };
  } catch {
    return fallback;
  }
}

function saveState(state: DrinkReminderState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

/**
 * Repeating "drink some water" reminder. It is purely a reminder: it runs alongside the
 * Pomodoro or Gaming Timer, never touches the server and never affects eggs or rewards.
 * Persisted in localStorage, so it keeps its schedule across reloads.
 */
export function useDrinkReminder(onRemind: () => void) {
  const [state, setState] = useState<DrinkReminderState>(loadState);
  const [now, setNow] = useState(() => Date.now());
  const stateRef = useRef(state);
  const onRemindRef = useRef(onRemind);
  stateRef.current = state;
  onRemindRef.current = onRemind;

  const update = useCallback((next: DrinkReminderState) => {
    stateRef.current = next;
    setState(next);
    saveState(next);
  }, []);

  const check = useCallback(() => {
    const t = Date.now();
    setNow(t);
    const cur = stateRef.current;
    if (cur.nextAt === null || t < cur.nextAt) return;
    const intervalMs = cur.intervalMinutes * MS_PER_MINUTE;
    // Remind once, unless the app was closed for longer than a whole interval (then just
    // pick the schedule up again instead of greeting the user with a stale reminder)
    const overdueMs = t - cur.nextAt;
    update({ ...cur, nextAt: t + intervalMs });
    if (overdueMs < intervalMs) onRemindRef.current();
  }, [update]);

  useEffect(() => {
    if (state.nextAt === null) return;
    check();
    const id = window.setInterval(check, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [state.nextAt !== null, check]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = useCallback(() => {
    const cur = stateRef.current;
    const t = Date.now();
    setNow(t);
    update({ ...cur, nextAt: t + cur.intervalMinutes * MS_PER_MINUTE });
  }, [update]);

  const stop = useCallback(() => {
    update({ ...stateRef.current, nextAt: null });
  }, [update]);

  /** Changes the interval; a running reminder restarts its countdown with the new interval. */
  const selectInterval = useCallback(
    (minutes: DrinkReminderMinutes) => {
      const cur = stateRef.current;
      const t = Date.now();
      setNow(t);
      update({
        intervalMinutes: minutes,
        nextAt: cur.nextAt === null ? null : t + minutes * MS_PER_MINUTE,
      });
    },
    [update]
  );

  return {
    intervalMinutes: state.intervalMinutes,
    active: state.nextAt !== null,
    remainingMs: state.nextAt === null ? 0 : Math.max(0, state.nextAt - now),
    start,
    stop,
    selectInterval,
  };
}

export type DrinkReminderController = ReturnType<typeof useDrinkReminder>;
