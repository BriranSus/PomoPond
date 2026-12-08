import { useCallback, useEffect, useRef, useState } from 'react';
import { TimerMode, TimerPersistedState } from '../types';
import { loadTimerState, saveTimerState } from '../utils/storage';

// In Dev Fast Mode: 1 real second = 5 focus minutes (25m -> 5s, 15m -> 3s, 5m -> 1s)
const DEV_MS_PER_FOCUS_MINUTE = 200;
const NORMAL_MS_PER_FOCUS_MINUTE = 60_000;

export const SHORT_BREAK_MINUTES = 5;
export const LONG_BREAK_MINUTES = 15;
export const SESSIONS_PER_LONG_BREAK = 4;

export function getModeMinutes(mode: TimerMode, presetMinutes: 15 | 25 | 50): number {
  if (mode === 'shortBreak') return SHORT_BREAK_MINUTES;
  if (mode === 'longBreak') return LONG_BREAK_MINUTES;
  return presetMinutes;
}

export function getDurationMs(minutes: number, devFastMode: boolean): number {
  return minutes * (devFastMode ? DEV_MS_PER_FOCUS_MINUTE : NORMAL_MS_PER_FOCUS_MINUTE);
}

export interface SessionCompletePayload {
  completedMode: TimerMode;
  nextMode: TimerMode;
  creditMinutes: number;
  cycleCount: number;
  completedWhileAway: boolean;
}

interface UseBackgroundPomodoroOptions {
  devFastMode: boolean;
  onSessionComplete: (payload: SessionCompletePayload) => void;
}

export function useBackgroundPomodoro({
  devFastMode,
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
  const devFastModeRef = useRef(devFastMode);
  const completingLockRef = useRef(false);

  timerRef.current = timer;
  onCompleteRef.current = onSessionComplete;
  devFastModeRef.current = devFastMode;

  // Persist timer state on every change
  useEffect(() => {
    saveTimerState(timer);
  }, [timer]);

  // Sync idle duration when toggling devFastMode
  useEffect(() => {
    setTimer((prev) => {
      if (prev.status !== 'idle') return prev;
      const mins = getModeMinutes(prev.mode, prev.presetMinutes);
      const newMs = getDurationMs(mins, devFastMode);
      setDisplayRemainingMs(newMs);
      return {
        ...prev,
        remainingMs: newMs,
        sessionTotalMs: newMs,
        sessionCreditMinutes: prev.mode === 'focus' ? prev.presetMinutes : 0,
        startedInDevMode: devFastMode,
      };
    });
  }, [devFastMode]);

  const transitionAfterCompletion = useCallback(
    (completedState: TimerPersistedState, completedWhileAway: boolean) => {
      const completedMode = completedState.mode;
      const creditMinutes =
        completedMode === 'focus' ? completedState.sessionCreditMinutes : 0;

      let nextMode: TimerMode;
      let nextCycleCount: number;

      if (completedMode === 'focus') {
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
        // shortBreak -> back to focus
        nextMode = 'focus';
        nextCycleCount = completedState.completedFocusInCycle;
      }

      const nextMinutes = getModeMinutes(nextMode, completedState.presetMinutes);
      const nextMs = getDurationMs(nextMinutes, devFastModeRef.current);

      const nextState: TimerPersistedState = {
        mode: nextMode,
        presetMinutes: completedState.presetMinutes,
        completedFocusInCycle: nextCycleCount,
        status: 'idle',
        endTime: null,
        remainingMs: nextMs,
        sessionTotalMs: nextMs,
        sessionCreditMinutes:
          nextMode === 'focus' ? completedState.presetMinutes : 0,
        startedInDevMode: devFastModeRef.current,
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

  // Reconcile against wall-clock endTime on mount, visibilitychange, and focus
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

  // Update browser tab title cleanly for Focus, Short Break, and Long Break
  useEffect(() => {
    const modeTag =
      timer.mode === 'shortBreak'
        ? 'Break · '
        : timer.mode === 'longBreak'
        ? 'Long Break · '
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

  const selectPreset = useCallback(
    (minutes: 15 | 25 | 50) => {
      workerRef.current?.postMessage({ type: 'STOP' });
      const durationMs = getDurationMs(minutes, devFastMode);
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
          startedInDevMode: devFastMode,
        };
        timerRef.current = next;
        return next;
      });
      setDisplayRemainingMs(durationMs);
    },
    [devFastMode]
  );

  const selectMode = useCallback(
    (mode: TimerMode) => {
      const current = timerRef.current;
      if (current.status === 'running') return;
      workerRef.current?.postMessage({ type: 'STOP' });

      const mins = getModeMinutes(mode, current.presetMinutes);
      const durationMs = getDurationMs(mins, devFastMode);
      const next: TimerPersistedState = {
        ...current,
        mode,
        status: 'idle',
        endTime: null,
        remainingMs: durationMs,
        sessionTotalMs: durationMs,
        sessionCreditMinutes: mode === 'focus' ? current.presetMinutes : 0,
        startedInDevMode: devFastMode,
      };
      timerRef.current = next;
      setTimer(next);
      setDisplayRemainingMs(durationMs);
    },
    [devFastMode]
  );

  const skipBreak = useCallback(() => {
    const current = timerRef.current;
    if (current.mode === 'focus') return;
    workerRef.current?.postMessage({ type: 'STOP' });

    const resetCycle =
      current.mode === 'longBreak' ? 0 : current.completedFocusInCycle;
    const durationMs = getDurationMs(current.presetMinutes, devFastMode);
    const next: TimerPersistedState = {
      ...current,
      mode: 'focus',
      completedFocusInCycle: resetCycle,
      status: 'idle',
      endTime: null,
      remainingMs: durationMs,
      sessionTotalMs: durationMs,
      sessionCreditMinutes: current.presetMinutes,
      startedInDevMode: devFastMode,
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(durationMs);
  }, [devFastMode]);

  const start = useCallback(() => {
    const current = timerRef.current;
    if (current.status === 'running') return;

    const isFresh = current.status === 'idle';
    const modeMins = getModeMinutes(current.mode, current.presetMinutes);
    const remainingMs = isFresh
      ? getDurationMs(modeMins, devFastMode)
      : Math.max(1000, current.remainingMs);
    const totalMs = isFresh ? remainingMs : current.sessionTotalMs;
    const endTime = Date.now() + remainingMs;

    const next: TimerPersistedState = {
      ...current,
      status: 'running',
      endTime,
      remainingMs,
      sessionTotalMs: totalMs,
      sessionCreditMinutes:
        current.mode === 'focus'
          ? isFresh
            ? current.presetMinutes
            : current.sessionCreditMinutes
          : 0,
      startedInDevMode: isFresh ? devFastMode : current.startedInDevMode,
    };

    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(remainingMs);
    workerRef.current?.postMessage({ type: 'START', targetEndTime: endTime });
  }, [devFastMode]);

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
    const mins = getModeMinutes(current.mode, current.presetMinutes);
    const durationMs = getDurationMs(mins, devFastMode);
    const next: TimerPersistedState = {
      ...current,
      status: 'idle',
      endTime: null,
      remainingMs: durationMs,
      sessionTotalMs: durationMs,
      sessionCreditMinutes:
        current.mode === 'focus' ? current.presetMinutes : 0,
      startedInDevMode: devFastMode,
    };
    timerRef.current = next;
    setTimer(next);
    setDisplayRemainingMs(durationMs);
  }, [devFastMode]);

  const completeImmediately = useCallback(() => {
    const current = timerRef.current;
    if (current.status === 'running') {
      finishCurrentSession(false);
    } else {
      // Dev helper: finish the currently selected mode directly
      const simulated: TimerPersistedState = {
        ...current,
        sessionCreditMinutes:
          current.mode === 'focus' ? current.presetMinutes : 0,
      };
      transitionAfterCompletion(simulated, false);
    }
  }, [finishCurrentSession, transitionAfterCompletion]);

  const progressRatio =
    timer.sessionTotalMs > 0
      ? Math.max(0, Math.min(1, 1 - displayRemainingMs / timer.sessionTotalMs))
      : 0;

  return {
    timer,
    displayRemainingMs,
    progressRatio,
    selectPreset,
    selectMode,
    skipBreak,
    start,
    pause,
    reset,
    completeImmediately,
  };
}
