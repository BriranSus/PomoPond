import { useCallback, useEffect, useRef, useState } from 'react';
import { FocusMinutes, GamingMinutes, TimerMode, TimerPersistedState } from '../types';
import { loadTimerState, saveTimerState } from '../utils/storage';

const MS_PER_MINUTE = 60_000;

export const SHORT_BREAK_MINUTES = 5;
export const LONG_BREAK_MINUTES = 15;
export const SESSIONS_PER_LONG_BREAK = 4;

export function getModeMinutes(
  mode: TimerMode,
  presetMinutes: FocusMinutes,
  gamingMinutes: GamingMinutes = 60
): number {
  if (mode === 'shortBreak') return SHORT_BREAK_MINUTES;
  if (mode === 'longBreak') return LONG_BREAK_MINUTES;
  if (mode === 'gaming') return gamingMinutes;
  return presetMinutes;
}

/** Minutes a finished session of this mode credits to the incubator (0 for breaks). */
function creditMinutesFor(state: Pick<TimerPersistedState, 'mode' | 'presetMinutes' | 'gamingMinutes'>): number {
  if (state.mode === 'focus') return state.presetMinutes;
  if (state.mode === 'gaming') return state.gamingMinutes;
  return 0;
}

export function getDurationMs(minutes: number): number {
  return minutes * MS_PER_MINUTE;
}

export interface SessionCompletePayload {
  completedMode: TimerMode;
  nextMode: TimerMode;
  creditMinutes: number;
  cycleCount: number;
  completedWhileAway: boolean;
}

interface UseBackgroundPomodoroOptions {
  onSessionComplete: (payload: SessionCompletePayload) => void;
}

export function useBackgroundPomodoro({
  onSessionComplete,
}: UseBackgroundPomodoroOptions) {
  const [timer, setTimer] = useState<TimerPersistedState>(() => loadTimerState());
  const [displayRemainingMs, setDisplayRemainingMs] = useState<number>(() => {
    const initial = loadTimerState();
    if (initial.status === 'running' && initial.endTime !== null) {
      return Math.max(0, initial.endTime - Date.now());
    }
    return initial.remainingMs;
  });

  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<TimerPersistedState>(timer);
  const onCompleteRef = useRef(onSessionComplete);
  const completingLockRef = useRef(false);

  timerRef.current = timer;
  onCompleteRef.current = onSessionComplete;

  // Persist timer state on every change
  useEffect(() => {
    saveTimerState(timer);
  }, [timer]);

  const transitionAfterCompletion = useCallback(
    (completedState: TimerPersistedState, completedWhileAway: boolean) => {
      const completedMode = completedState.mode;
      const creditMinutes =
        completedMode === 'focus' || completedMode === 'gaming'
          ? completedState.sessionCreditMinutes
          : 0;

      let nextMode: TimerMode;
      let nextCycleCount: number;

      if (completedMode === 'gaming') {
        // Gaming sessions have no breaks and don't touch the Pomodoro cycle
        nextMode = 'gaming';
        nextCycleCount = completedState.completedFocusInCycle;
      } else if (completedMode === 'focus') {
        const incremented =
          completedState.completedFocusInCycle >= SESSIONS_PER_LONG_BREAK
            ? 1
            : completedState.completedFocusInCycle + 1;
        nextCycleCount = incremented;
        nextMode =
          incremented >= SESSIONS_PER_LONG_BREAK ? 'longBreak' : 'shortBreak';
      } else if (completedMode === 'longBreak') {
        nextMode = 'focus';
        nextCycleCount = 0;
      } else {
        nextMode = 'focus';
        nextCycleCount = completedState.completedFocusInCycle;
      }

      const nextMinutes = getModeMinutes(
        nextMode,
        completedState.presetMinutes,
        completedState.gamingMinutes
      );
      const nextMs = getDurationMs(nextMinutes);

      const nextState: TimerPersistedState = {
        mode: nextMode,
        presetMinutes: completedState.presetMinutes,
        gamingMinutes: completedState.gamingMinutes,
        completedFocusInCycle: nextCycleCount,
        status: 'idle',
        endTime: null,
        remainingMs: nextMs,
        sessionTotalMs: nextMs,
        sessionCreditMinutes: creditMinutesFor({ ...completedState, mode: nextMode }),
      };

      timerRef.current = nextState;
      setTimer(nextState);
      setDisplayRemainingMs(nextMs);
      saveTimerState(nextState);
      workerRef.current?.postMessage({ type: 'STOP' });

      onCompleteRef.current({
        completedMode,
        nextMode,
        creditMinutes,
        cycleCount: nextCycleCount,
        completedWhileAway,
      });
    },
    []
  );

  const finishCurrentSession = useCallback(
    (completedWhileAway: boolean) => {
      if (completingLockRef.current) return;
      const current = timerRef.current;
      if (current.status !== 'running') return;

      completingLockRef.current = true;
      transitionAfterCompletion(current, completedWhileAway);

      setTimeout(() => {
        completingLockRef.current = false;
      }, 100);
    },
    [transitionAfterCompletion]
  );

  const reconcileWithClock = useCallback(
    (isInitialOrReturn: boolean) => {
      const current = timerRef.current;
      if (current.status === 'running' && current.endTime !== null) {
        const remaining = current.endTime - Date.now();
        if (remaining <= 0) {
          finishCurrentSession(isInitialOrReturn);
        } else {
          setDisplayRemainingMs(remaining);
        }
      }
    },
    [finishCurrentSession]
  );

  // Dedicated Web Worker for unthrottled background timing
  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(`${import.meta.env.BASE_URL}timer-worker.js`);
      workerRef.current = worker;

      worker.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === 'TICK' && typeof msg.remainingMs === 'number') {
          setDisplayRemainingMs(Math.max(0, msg.remainingMs));
        } else if (msg.type === 'COMPLETE') {
          finishCurrentSession(document.visibilityState === 'hidden');
        }
      };
    } catch {
      workerRef.current = null;
    }

    reconcileWithClock(true);

    const current = timerRef.current;
    if (current.status === 'running' && current.endTime !== null) {
      worker?.postMessage({ type: 'START', targetEndTime: current.endTime });
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        reconcileWithClock(true);
      }
    };
    const handleFocus = () => reconcileWithClock(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    const fallbackInterval = window.setInterval(() => {
      const cur = timerRef.current;
      if (cur.status === 'running' && cur.endTime !== null) {
        const remaining = cur.endTime - Date.now();
        if (remaining <= 0) {
          finishCurrentSession(document.visibilityState === 'hidden');
        } else if (!workerRef.current) {
          setDisplayRemainingMs(remaining);
        }
      }
    }, 500);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(fallbackInterval);
      worker?.terminate();
      workerRef.current = null;
    };
  }, [finishCurrentSession, reconcileWithClock]);

  useEffect(() => {
    const modeTag =
      timer.mode === 'shortBreak'
        ? 'Break · '
        : timer.mode === 'longBreak'
        ? 'Long Break · '
        : timer.mode === 'gaming'
        ? 'Gaming · '
        : '';

    if (timer.status === 'running') {
      const totalSeconds = Math.ceil(displayRemainingMs / 1000);
      const mins = Math.floor(totalSeconds / 60);
      const secs = totalSeconds % 60;
      document.title = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} · ${modeTag}PomoPond`;
    } else if (timer.status === 'paused') {
      document.title = `Paused · ${modeTag}PomoPond`;
    } else {
      document.title = 'PomoPond · Focus Timer';
    }
  }, [timer.status, timer.mode, displayRemainingMs]);

  const selectPreset = useCallback((minutes: FocusMinutes) => {
    workerRef.current?.postMessage({ type: 'STOP' });
    const durationMs = getDurationMs(minutes);
    setTimer((prev) => {
      const next: TimerPersistedState = {
        ...prev,
        mode: 'focus',
        presetMinutes: minutes,
        status: 'idle',
        endTime: null,
        remainingMs: durationMs,
        sessionTotalMs: durationMs,
        sessionCreditMinutes: minutes,
      };
      timerRef.current = next;
      return next;
    });
    setDisplayRemainingMs(durationMs);
  }, []);

  /** Picks a Gaming Timer duration (switches the timer to gaming mode). */
  const selectGamingPreset = useCallback((minutes: GamingMinutes) => {
    const current = timerRef.current;
    if (current.status === 'running') return;
    workerRef.current?.postMessage({ type: 'STOP' });
    const durationMs = getDurationMs(minutes);
    const next: TimerPersistedState = {
      ...current,
      mode: 'gaming',
      gamingMinutes: minutes,
      status: 'idle',
      endTime: null,
      remainingMs: durationMs,
      sessionTotalMs: durationMs,
      sessionCreditMinutes: minutes,
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(durationMs);
  }, []);

  const selectMode = useCallback((mode: TimerMode) => {
    const current = timerRef.current;
    if (current.status === 'running') return;
    workerRef.current?.postMessage({ type: 'STOP' });

    const mins = getModeMinutes(mode, current.presetMinutes, current.gamingMinutes);
    const durationMs = getDurationMs(mins);
    const next: TimerPersistedState = {
      ...current,
      mode,
      status: 'idle',
      endTime: null,
      remainingMs: durationMs,
      sessionTotalMs: durationMs,
      sessionCreditMinutes: creditMinutesFor({ ...current, mode }),
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(durationMs);
  }, []);

  const skipBreak = useCallback(() => {
    const current = timerRef.current;
    if (current.mode === 'focus') return;
    workerRef.current?.postMessage({ type: 'STOP' });

    const resetCycle =
      current.mode === 'longBreak' ? 0 : current.completedFocusInCycle;
    const durationMs = getDurationMs(current.presetMinutes);
    const next: TimerPersistedState = {
      ...current,
      mode: 'focus',
      completedFocusInCycle: resetCycle,
      status: 'idle',
      endTime: null,
      remainingMs: durationMs,
      sessionTotalMs: durationMs,
      sessionCreditMinutes: current.presetMinutes,
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(durationMs);
  }, []);

  const start = useCallback(() => {
    const current = timerRef.current;
    if (current.status === 'running') return;

    const isFresh = current.status === 'idle';
    const modeMins = getModeMinutes(current.mode, current.presetMinutes, current.gamingMinutes);
    const remainingMs = isFresh
      ? getDurationMs(modeMins)
      : Math.max(1000, current.remainingMs);
    const totalMs = isFresh ? remainingMs : current.sessionTotalMs;
    const endTime = Date.now() + remainingMs;

    const next: TimerPersistedState = {
      ...current,
      status: 'running',
      endTime,
      remainingMs,
      sessionTotalMs: totalMs,
      sessionCreditMinutes: isFresh ? creditMinutesFor(current) : current.sessionCreditMinutes,
    };

    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(remainingMs);
    workerRef.current?.postMessage({ type: 'START', targetEndTime: endTime });
  }, []);

  const pause = useCallback(() => {
    const current = timerRef.current;
    if (current.status !== 'running' || current.endTime === null) return;
    const remainingMs = Math.max(0, current.endTime - Date.now());
    workerRef.current?.postMessage({ type: 'STOP' });

    const next: TimerPersistedState = {
      ...current,
      status: 'paused',
      endTime: null,
      remainingMs,
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(remainingMs);
  }, []);

  const reset = useCallback(() => {
    workerRef.current?.postMessage({ type: 'STOP' });
    const current = timerRef.current;
    const mins = getModeMinutes(current.mode, current.presetMinutes, current.gamingMinutes);
    const durationMs = getDurationMs(mins);
    const next: TimerPersistedState = {
      ...current,
      status: 'idle',
      endTime: null,
      remainingMs: durationMs,
      sessionTotalMs: durationMs,
      sessionCreditMinutes: creditMinutesFor(current),
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(durationMs);
  }, []);

  /**
   * Drives the focus timer from outside (the room's Duo Timer). A running session keeps
   * using the same worker / completion path, so finishing it credits the reward as usual.
   */
  const syncExternalFocus = useCallback(
    (ext: {
      status: 'idle' | 'running' | 'paused';
      presetMinutes: FocusMinutes;
      endTime: number | null;
      remainingMs: number;
    }) => {
      const current = timerRef.current;
      const durationMs = getDurationMs(ext.presetMinutes);
      workerRef.current?.postMessage({ type: 'STOP' });
      completingLockRef.current = false;

      let next: TimerPersistedState;
      if (ext.status === 'running' && ext.endTime !== null) {
        const remaining = Math.max(1000, ext.endTime - Date.now());
        next = {
          ...current,
          mode: 'focus',
          presetMinutes: ext.presetMinutes,
          status: 'running',
          endTime: ext.endTime,
          remainingMs: remaining,
          sessionTotalMs: durationMs,
          sessionCreditMinutes: ext.presetMinutes,
        };
        workerRef.current?.postMessage({ type: 'START', targetEndTime: ext.endTime });
        setDisplayRemainingMs(remaining);
      } else {
        const remaining =
          ext.status === 'paused'
            ? Math.max(0, Math.min(durationMs, ext.remainingMs))
            : durationMs;
        next = {
          ...current,
          mode: 'focus',
          presetMinutes: ext.presetMinutes,
          status: ext.status === 'paused' ? 'paused' : 'idle',
          endTime: null,
          remainingMs: remaining,
          sessionTotalMs: durationMs,
          sessionCreditMinutes: ext.presetMinutes,
        };
        setDisplayRemainingMs(remaining);
      }
      timerRef.current = next;
      setTimer(next);
    },
    []
  );

  /** Resumes a gaming session the server still has running (e.g. after a reload elsewhere). */
  const resumeGamingSession = useCallback((minutes: GamingMinutes, endTime: number) => {
    const current = timerRef.current;
    if (current.status === 'running') return;
    const durationMs = getDurationMs(minutes);
    const remaining = Math.max(1000, endTime - Date.now());
    workerRef.current?.postMessage({ type: 'STOP' });
    completingLockRef.current = false;
    const next: TimerPersistedState = {
      ...current,
      mode: 'gaming',
      gamingMinutes: minutes,
      status: 'running',
      endTime,
      remainingMs: remaining,
      sessionTotalMs: durationMs,
      sessionCreditMinutes: minutes,
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(remaining);
    workerRef.current?.postMessage({ type: 'START', targetEndTime: endTime });
  }, []);

  const progressRatio =
    timer.sessionTotalMs > 0
      ? Math.max(0, Math.min(1, 1 - displayRemainingMs / timer.sessionTotalMs))
      : 0;

  return {
    timer,
    displayRemainingMs,
    progressRatio,
    selectPreset,
    selectGamingPreset,
    selectMode,
    skipBreak,
    start,
    pause,
    reset,
    syncExternalFocus,
    resumeGamingSession,
  };
}
