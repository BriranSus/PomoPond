import React from 'react';
import {
  Bell,
  BellOff,
  Coins,
  FlaskConical,
  Plus,
  TrendingUp,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { NotificationPermissionState } from '../utils/notifications';
import { formatGold, OfflineGoldSnapshot } from '../utils/offlineGold';

interface TopBarProps {
  gold: number;
  activeTankCount: number;
  tankCapacity: number;
  offlineSnapshot: OfflineGoldSnapshot;
  onCollectGold: () => void;
  devFastMode: boolean;
  onToggleDevFastMode: () => void;
  onDevAddGold: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  notificationPermission: NotificationPermissionState;
  onRequestNotifications: () => void;
  onTestNotification: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  gold,
  activeTankCount,
  tankCapacity,
  offlineSnapshot,
  onCollectGold,
  devFastMode,
  onToggleDevFastMode,
  onDevAddGold,
  soundEnabled,
  onToggleSound,
  notificationPermission,
  onRequestNotifications,
  onTestNotification,
}) => {
  const canCollect = offlineSnapshot.accumulatedGold >= 0.1;

  return (
    <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#07131a]/80 backdrop-blur-md border-b border-white/[0.06]">
      {/* Brand */}
      <div className="flex items-center gap-2.5">
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt="PomoPond"
          className="w-7 h-7 rounded-lg shadow-sm ring-1 ring-teal-400/20"
        />
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight text-slate-100">
            PomoPond
          </div>
          <div className="text-[11px] text-slate-400 hidden sm:block">
            Focus Workspace
          </div>
        </div>
      </div>

      {/* Metrics & Offline Collector */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Gold Balance */}
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs">
          <Coins className="w-3.5 h-3.5 text-amber-300/90" />
          <span className="font-medium text-slate-100 tabular-nums">
            {formatGold(gold)} G
          </span>
        </div>

        {/* Gold/hr */}
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs">
          <TrendingUp className="w-3.5 h-3.5 text-teal-300/80" />
          <span className="text-slate-300 tabular-nums">
            {offlineSnapshot.goldPerHour.toLocaleString()} G/hr
          </span>
        </div>

        {/* Tank Capacity */}
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs">
          <Waves className="w-3.5 h-3.5 text-sky-300/80" />
          <span className="text-slate-300 tabular-nums">
            {activeTankCount} / {tankCapacity}
          </span>
        </div>

        {/* Offline Gold Collector */}
        <button
          type="button"
          onClick={onCollectGold}
          disabled={!canCollect}
          title={
            canCollect
              ? `Collect ${formatGold(offlineSnapshot.accumulatedGold)} Gold (capped at 8h)`
              : 'Add fish to your tank to accumulate idle gold (8h offline cap)'
          }
          className={`group flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-xs transition-all ${
            canCollect
              ? 'bg-teal-500/15 hover:bg-teal-500/25 border-teal-400/30 text-teal-100 cursor-pointer'
              : 'bg-white/[0.03] border-white/[0.06] text-slate-400 cursor-default'
          }`}
        >
          <div className="flex flex-col items-start gap-1">
            <div className="flex items-center gap-1.5 leading-none">
              <span className="font-medium">
                {canCollect
                  ? `Collect +${formatGold(offlineSnapshot.accumulatedGold)} G`
                  : 'Idle Vault'}
              </span>
              <span className="text-[10px] text-slate-400 tabular-nums">
                {offlineSnapshot.formattedElapsed} / 08:00
              </span>
            </div>
            <div className="w-28 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  offlineSnapshot.isCapped ? 'bg-amber-400' : 'bg-teal-400/80'
                }`}
                style={{ width: `${Math.round(offlineSnapshot.progressRatio * 100)}%` }}
              />
            </div>
          </div>
        </button>
      </div>

      {/* Right Utilities: Notifications, Sound, Dev Fast Mode */}
      <div className="flex items-center gap-1.5">
        {notificationPermission === 'granted' ? (
          <button
            type="button"
            onClick={onTestNotification}
            title="Windows notifications active — click to send a test alert"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs text-slate-300 transition-colors cursor-pointer"
          >
            <span className="relative flex items-center">
              <Bell className="w-3.5 h-3.5 text-teal-300" />
              <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
            </span>
            <span className="hidden md:inline">Alerts On</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequestNotifications}
            disabled={notificationPermission === 'unsupported'}
            title={
              notificationPermission === 'denied'
                ? 'Notifications are blocked in browser settings'
                : 'Enable Windows desktop notifications when Pomodoro completes'
            }
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer disabled:opacity-40"
          >
            <BellOff className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {notificationPermission === 'denied' ? 'Blocked' : 'Enable Alerts'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute completion chime' : 'Unmute completion chime'}
          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
        >
          {soundEnabled ? (
            <Volume2 className="w-3.5 h-3.5 text-slate-300" />
          ) : (
            <VolumeX className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Dev Fast Mode toggle */}
        <button
          type="button"
          onClick={onToggleDevFastMode}
          title="Dev Fast Mode: 25m focus session finishes in 5 seconds for quick testing"
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            devFastMode
              ? 'bg-amber-400/15 border-amber-400/35 text-amber-200'
              : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.06] text-slate-400 hover:text-slate-200'
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5" />
          <span>Dev{devFastMode ? ' Fast' : ''}</span>
        </button>

        {devFastMode && (
          <button
            type="button"
            onClick={onDevAddGold}
            title="Dev helper: add 5,000 Gold"
            className="flex items-center gap-0.5 px-2 py-1.5 rounded-lg bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 text-[11px] font-medium text-amber-200 transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            5k G
          </button>
        )}
      </div>
    </header>
  );
};
