import React from 'react';
import {
  Bell,
  BellOff,
  Coffee,
  Droplet,
  Egg,
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  ShoppingBag,
  SkipForward,
  Users,
} from 'lucide-react';
import { EGG_BY_TIER } from '../data/eggs';
import { SemicircleSlider } from './SemicircleSlider';
import { SESSIONS_PER_LONG_BREAK } from '../hooks/useBackgroundPomodoro';
import { DRINK_REMINDER_PRESETS, DrinkReminderController } from '../hooks/useDrinkReminder';
import {
  FocusMinutes,
  GAMING_PRESETS,
  GamingMinutes,
  IncubatorState,
  RARITY_META,
  TimerMode,
  TimerPersistedState,
} from '../types';
import { NotificationPermissionState } from '../utils/notifications';

interface PomodoroWidgetProps {
  timer: TimerPersistedState;
  displayRemainingMs: number;
  progressRatio: number;
  incubator: IncubatorState | null;
  notificationPermission: NotificationPermissionState;
  onSelectPreset: (minutes: FocusMinutes) => void;
  onSelectGamingPreset: (minutes: GamingMinutes) => void;
  onSelectMode: (mode: TimerMode) => void;
  onSkipBreak: () => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onHatch: () => void;
  onOpenShop: () => void;
  onRequestNotifications: () => void;
  /**
   * Set while the room's Duo Timer drives this focus timer: Start / Pause / Reset and the
   * duration presets then act on the shared Duo Timer.
   */
  duo?: { partnerNames: string } | null;
  /** Repeating drink-water reminder; runs alongside either timer and never affects eggs */
  drinkReminder: DrinkReminderController;
}

const PRESETS: FocusMinutes[] = [15, 25, 50];

const MODE_TABS: Array<{ id: TimerMode; label: string }> = [
  { id: 'focus', label: 'Focus' },
  { id: 'shortBreak', label: 'Break 5m' },
  { id: 'longBreak', label: 'Long 15m' },
];

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const PomodoroWidget: React.FC<PomodoroWidgetProps> = ({
  timer,
  displayRemainingMs,
  progressRatio,
  incubator,
  notificationPermission,
  onSelectPreset,
  onSelectGamingPreset,
  onSelectMode,
  onSkipBreak,
  onStart,
  onPause,
  onReset,
  onHatch,
  onOpenShop,
  onRequestNotifications,
  duo = null,
  drinkReminder,
}) => {
  const isRunning = timer.status === 'running';
  const isPaused = timer.status === 'paused';
  const isFocus = timer.mode === 'focus';
  const isShortBreak = timer.mode === 'shortBreak';
  const isLongBreak = timer.mode === 'longBreak';
  const isGaming = timer.mode === 'gaming';

  const eggConfig = incubator ? EGG_BY_TIER[incubator.eggTier] : null;
  const eggMeta = incubator ? RARITY_META[incubator.eggTier] : null;
  const isReadyToHatch = incubator !== null && incubator.minutesRemaining <= 0;
  const eggProgress = incubator
    ? Math.min(
        1,
        Math.max(
          0,
          (incubator.totalMinutes - incubator.minutesRemaining) /
            incubator.totalMinutes
        )
      )
    : 0;

  const accentDot = isGaming
    ? 'bg-violet-400'
    : isFocus
    ? 'bg-teal-400'
    : isShortBreak
    ? 'bg-emerald-400'
    : 'bg-sky-400';

  const progressBarClass = isGaming
    ? 'from-violet-400/80 to-fuchsia-400/80'
    : isFocus
    ? 'from-teal-400/80 to-sky-400/80'
    : isShortBreak
    ? 'from-emerald-400/80 to-teal-300/80'
    : 'from-sky-400/80 to-indigo-400/80';

  const startBtnClass = isGaming
    ? 'bg-violet-500/20 hover:bg-violet-500/30 border-violet-400/30 text-violet-100'
    : isFocus
    ? 'bg-teal-500/20 hover:bg-teal-500/30 border-teal-400/30 text-teal-100'
    : isShortBreak
    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/30 text-emerald-100'
    : 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/30 text-sky-100';

  const isDuo = Boolean(duo) && isFocus;
  const startLabel = isGaming
    ? isPaused
      ? 'Resume Gaming'
      : 'Start Gaming'
    : isPaused
    ? isFocus
      ? isDuo
        ? 'Resume Duo Focus'
        : 'Resume Focus'
      : 'Resume Break'
    : isFocus
    ? isDuo
      ? 'Start Duo Focus'
      : 'Start Focus'
    : isShortBreak
    ? 'Start 5m Break'
    : 'Start 15m Break';

  const countdown = (
    <div className="text-[44px] leading-none font-light tracking-tight text-slate-50 tabular-nums font-mono">
      {formatCountdown(displayRemainingMs)}
    </div>
  );

  return (
    <aside className="w-full max-w-[336px] rounded-2xl bg-[#091820]/78 backdrop-blur-xl border border-white/[0.08] shadow-2xl shadow-black/40 p-4 text-slate-100">
      {/* Timer kind: Pomodoro (focus + breaks) or Gaming. One runs at a time: they share the
          server's session slot, so their incubation never stacks. */}
      <div
        role="tablist"
        aria-label="Timer type"
        className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.04] p-1 border border-white/[0.06] mb-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={!isGaming}
          disabled={isRunning && isGaming}
          onClick={() => {
            if (isGaming) onSelectMode('focus');
          }}
          className={`flex items-center justify-center gap-1.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer disabled:cursor-not-allowed ${
            !isGaming ? 'bg-teal-400/20 text-teal-100' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Egg className="w-3 h-3" aria-hidden="true" />
          Pomodoro
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isGaming}
          disabled={isRunning && !isGaming}
          title={isRunning && !isGaming ? 'Finish or pause the Pomodoro first' : undefined}
          onClick={() => {
            if (!isGaming) onSelectMode('gaming');
          }}
          className={`flex items-center justify-center gap-1.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
            isGaming ? 'bg-violet-400/20 text-violet-100' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Gamepad2 className="w-3 h-3" aria-hidden="true" />
          Gaming
        </button>
      </div>

      {/* Mode Switcher: Focus / Break 5m / Long 15m */}
      {!isGaming && (
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.04] p-1 border border-white/[0.06] mb-3">
        {MODE_TABS.map((tab) => {
          const active = timer.mode === tab.id;
          const activeStyle =
            tab.id === 'focus'
              ? 'bg-teal-400/20 text-teal-100'
              : tab.id === 'shortBreak'
              ? 'bg-emerald-400/20 text-emerald-100'
              : 'bg-sky-400/20 text-sky-100';
          return (
            <button
              key={tab.id}
              type="button"
              disabled={isRunning}
              onClick={() => onSelectMode(tab.id)}
              className={`py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer disabled:cursor-not-allowed ${
                active ? activeStyle : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      )}

      {/* Status Row + Duration Presets (Focus / Gaming) or Break Pill */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              isRunning
                ? `${accentDot} animate-pulse`
                : isPaused
                ? 'bg-amber-400'
                : 'bg-slate-500'
            }`}
          />
          <span className="text-[11px] font-medium tracking-wide text-slate-300 uppercase">
            {isGaming
              ? isRunning
                ? 'Gaming'
                : isPaused
                ? 'Paused'
                : 'Ready to Game'
              : isRunning
              ? isFocus
                ? 'Focusing'
                : isShortBreak
                ? 'Short Break'
                : 'Long Break'
              : isPaused
              ? 'Paused'
              : isFocus
              ? 'Ready to Focus'
              : isShortBreak
              ? '5m Short Break'
              : '15m Long Break'}
          </span>
        </div>

        {isGaming || isFocus ? (
          <span className="text-[10px] text-slate-500">
            {isRunning ? 'Locked while running' : 'Drag to set the length'}
          </span>
        ) : (
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.06] text-[11px] text-slate-300">
            <Coffee className="w-3 h-3 text-emerald-300/80" />
            <span>{isLongBreak ? 'Rest · 15m' : 'Rest · 5m'}</span>
          </div>
        )}
      </div>

      {isDuo && duo && (
        <div
          role="status"
          className="flex items-center justify-center gap-1.5 mb-1 px-2 py-1 rounded-lg bg-cyan-400/10 border border-cyan-300/25 text-[11px] text-cyan-100"
        >
          <Users className="w-3 h-3" aria-hidden="true" />
          <span className="truncate">Duo Timer · synced with {duo.partnerNames}</span>
        </div>
      )}

      {/* Main countdown display. Focus / Gaming: inside a half-circle slider whose stops are
          the timer presets (locked while the timer runs) */}
      <div className="py-2 text-center">
        {isGaming ? (
          <SemicircleSlider
            values={GAMING_PRESETS}
            value={timer.gamingMinutes}
            onChange={onSelectGamingPreset}
            disabled={isRunning}
            accent="#a78bfa"
            label="Gaming session length"
          >
            {countdown}
          </SemicircleSlider>
        ) : isFocus ? (
          <SemicircleSlider
            values={PRESETS}
            value={timer.presetMinutes}
            onChange={onSelectPreset}
            disabled={isRunning}
            accent="#2dd4bf"
            label="Focus session length"
          >
            {countdown}
          </SemicircleSlider>
        ) : (
          countdown
        )}
        <div className="mt-1.5 text-[11px] text-slate-400">
          {isGaming
            ? isRunning
              ? 'Runs in background while you play'
              : `Completing awards ${
                  incubator && !isReadyToHatch
                    ? `-${timer.gamingMinutes}m incubation`
                    : '+25 Gold bonus'
                }`
            : isRunning
            ? isDuo
              ? 'Everyone in the room finishes together'
              : 'Runs in background while you work'
            : isFocus
            ? `Completing awards ${
                incubator && !isReadyToHatch
                  ? `-${timer.presetMinutes}m incubation`
                  : '+25 Gold bonus'
              }`
            : isLongBreak
            ? '4 sessions completed — enjoy a 15m rest'
            : 'Take a 5m breather before the next focus block'}
        </div>
      </div>

      {/* 4-Session Pomodoro Cycle Indicator */}
      {!isGaming && (
      <div className="flex items-center justify-between px-1 mt-1 mb-2 text-[10px] text-slate-400">
        <span>Cycle progress</span>
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1" aria-label="Pomodoro cycle progress">
            {Array.from({ length: SESSIONS_PER_LONG_BREAK }).map((_, idx) => {
              const filled = idx < timer.completedFocusInCycle;
              return (
                <span
                  key={idx}
                  className={`w-2 h-2 rounded-full transition-colors ${
                    filled
                      ? 'bg-teal-400/90'
                      : 'bg-white/[0.1] border border-white/[0.1]'
                  }`}
                />
              );
            })}
          </div>
          <span className="tabular-nums text-slate-300">
            {timer.completedFocusInCycle}/{SESSIONS_PER_LONG_BREAK}
          </span>
        </div>
      </div>
      )}

      {/* Slim progress bar */}
      <div className="w-full h-1 rounded-full bg-white/[0.07] overflow-hidden mb-3">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${progressBarClass} transition-all duration-300`}
          style={{ width: `${Math.round(progressRatio * 100)}%` }}
        />
      </div>

      {/* Timer Controls */}
      <div className="flex items-center gap-2">
        {isRunning ? (
          <button
            type="button"
            onClick={onPause}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.09] text-xs font-medium text-slate-100 transition-colors cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
            Pause
          </button>
        ) : (
          <button
            type="button"
            onClick={onStart}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${startBtnClass}`}
          >
            <Play className="w-3.5 h-3.5" />
            {startLabel}
          </button>
        )}

        {(isShortBreak || isLongBreak) && (
          <button
            type="button"
            onClick={onSkipBreak}
            title="Skip break and return to Focus"
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onReset}
          title="Reset timer"
          className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Subtle notification prompt if permission not yet granted */}
      {notificationPermission === 'default' && (
        <button
          type="button"
          onClick={onRequestNotifications}
          className="mt-2.5 w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-[11px] text-slate-400 hover:text-teal-200 transition-colors cursor-pointer"
        >
          <Bell className="w-3 h-3" />
          Enable Windows notification on completion
        </button>
      )}

      {/* Drink reminder: runs alongside the Pomodoro or Gaming Timer, no effect on eggs */}
      <div className="mt-3 p-2.5 rounded-xl bg-sky-400/[0.05] border border-sky-300/15">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Droplet className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-medium text-slate-200">Drink reminder</span>
            {drinkReminder.active && (
              <span className="text-[10px] text-sky-200/80 tabular-nums truncate">
                · next in {formatCountdown(drinkReminder.remainingMs)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={drinkReminder.active ? drinkReminder.stop : drinkReminder.start}
            aria-pressed={drinkReminder.active}
            className={`shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
              drinkReminder.active
                ? 'bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.1] text-slate-200'
                : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/30 text-sky-100'
            }`}
          >
            {drinkReminder.active ? (
              <>
                <BellOff className="w-3 h-3" aria-hidden="true" />
                Stop
              </>
            ) : (
              <>
                <Bell className="w-3 h-3" aria-hidden="true" />
                Start
              </>
            )}
          </button>
        </div>
        <div className="mt-2 flex items-center gap-1" role="group" aria-label="Remind me every">
          <span className="text-[10px] text-slate-500 mr-0.5">Every</span>
          {DRINK_REMINDER_PRESETS.map((mins) => {
            const active = drinkReminder.intervalMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => drinkReminder.selectInterval(mins)}
                aria-pressed={active}
                className={`flex-1 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? 'bg-sky-400/20 text-sky-100' : 'text-slate-400 hover:text-slate-200 bg-white/[0.03]'
                }`}
              >
                {mins}m
              </button>
            );
          })}
        </div>
      </div>

      {/* Divider */}
      <div className="my-3.5 border-t border-white/[0.07]" />

      {/* Active Incubator Slot */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Incubator
          </span>
          {incubator && eggMeta && (
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-medium ${eggMeta.badgeBg}`}
            >
              {eggMeta.label}
            </span>
          )}
        </div>

        {!incubator ? (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.05]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center justify-center text-slate-500 shrink-0">
                <Egg className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-300">Empty Slot</div>
                <div className="text-[11px] text-slate-500 truncate">
                  +25 G per focus session
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenShop}
              className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-3 h-3" />
              Shop
            </button>
          </div>
        ) : (
          <div
            className={`p-2.5 rounded-xl border transition-colors ${
              isReadyToHatch
                ? 'bg-teal-500/10 border-teal-400/35'
                : 'bg-white/[0.03] border-white/[0.06]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                    eggMeta ? `${eggMeta.bg} ${eggMeta.border} ${eggMeta.text}` : ''
                  }`}
                >
                  <Egg className={`w-4 h-4 ${isReadyToHatch ? 'animate-bounce' : ''}`} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-100 truncate">
                    {eggConfig?.name}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {isReadyToHatch
                      ? 'Ready to hatch'
                      : incubator.minutesRemaining < incubator.totalMinutes
                      ? `${incubator.totalMinutes - incubator.minutesRemaining} / ${incubator.totalMinutes}m · ${incubator.minutesRemaining}m left`
                      : `${incubator.minutesRemaining}m / ${incubator.totalMinutes}m left`}
                  </div>
                </div>
              </div>

              {isReadyToHatch && (
                <button
                  type="button"
                  onClick={onHatch}
                  className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-400/20 hover:bg-teal-400/30 border border-teal-300/40 text-xs font-medium text-teal-100 transition-colors cursor-pointer"
                >
                  <Egg className="w-3.5 h-3.5" />
                  Hatch
                </button>
              )}
            </div>

            {!isReadyToHatch && (
              <div className="mt-2.5 w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${eggProgress > 0 ? Math.max(4, Math.round(eggProgress * 100)) : 0}%`,
                    backgroundColor: eggMeta?.hex || '#2dd4bf',
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
