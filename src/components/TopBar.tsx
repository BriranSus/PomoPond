import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  Coins,
  Loader2,
  ScrollText,
  TrendingUp,
  Volume1,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { LATEST_PATCH } from '../data/patchLog';
import { UserProfile } from '../types';
import { NotificationPermissionState } from '../utils/notifications';
import { formatGold, OfflineGoldSnapshot } from '../utils/offlineGold';
import { UserAvatar } from './UserAvatar';

interface TopBarProps {
  gold: number;
  activeTankCount: number;
  tankCapacity: number;
  offlineSnapshot: OfflineGoldSnapshot;
  collectingGold: boolean;
  onCollectGold: () => void;
  audioMuted: boolean;
  audioVolume: number;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  notificationPermission: NotificationPermissionState;
  onRequestNotifications: () => void;
  onTestNotification: () => void;
  profile: UserProfile | null;
  onOpenProfile: () => void;
  hasUnreadPatch: boolean;
  onOpenPatchLog: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  gold,
  activeTankCount,
  tankCapacity,
  offlineSnapshot,
  collectingGold,
  onCollectGold,
  audioMuted,
  audioVolume,
  onToggleMute,
  onChangeVolume,
  notificationPermission,
  onRequestNotifications,
  onTestNotification,
  profile,
  onOpenProfile,
  hasUnreadPatch,
  onOpenPatchLog,
}) => {
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const canCollect = offlineSnapshot.accumulatedGold >= 0.1 && !collectingGold;

  const VolumeIcon =
    audioMuted || audioVolume <= 0
      ? VolumeX
      : audioVolume < 0.5
      ? Volume1
      : Volume2;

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

        {/* Server-Validated Offline Gold Collector */}
        <button
          type="button"
          onClick={onCollectGold}
          disabled={!canCollect}
          title={
            canCollect
              ? `Collect ${formatGold(offlineSnapshot.accumulatedGold)} Gold (server-verified 8h cap)`
              : 'Idle gold accumulates continuously up to 8 hours (server-synced)'
          }
          className={`group flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-xs transition-all ${
            canCollect
              ? 'bg-teal-500/15 hover:bg-teal-500/25 border-teal-400/30 text-teal-100 cursor-pointer'
              : 'bg-white/[0.03] border-white/[0.06] text-slate-400 cursor-default'
          }`}
        >
          <div className="flex flex-col items-start gap-1">
            <div className="flex items-center gap-1.5 leading-none">
              {collectingGold ? (
                <Loader2 className="w-3 h-3 animate-spin text-teal-300" />
              ) : null}
              <span className="font-medium">
                {collectingGold
                  ? 'Collecting...'
                  : canCollect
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

      {/* Right Utilities: Notifications, Audio Volume, Profile */}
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
            <span className="hidden lg:inline">Alerts On</span>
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
            <span className="hidden lg:inline">
              {notificationPermission === 'denied' ? 'Blocked' : 'Enable Alerts'}
            </span>
          </button>
        )}

        {/* Compact Mute + Volume Control */}
        <div
          className="relative flex items-center"
          onMouseEnter={() => setShowVolumeSlider(true)}
          onMouseLeave={() => setShowVolumeSlider(false)}
        >
          <button
            type="button"
            onClick={onToggleMute}
            title={audioMuted ? 'Unmute OST & SFX' : 'Mute OST & SFX'}
            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <VolumeIcon className="w-3.5 h-3.5" />
          </button>

          {showVolumeSlider && (
            <div className="absolute right-0 top-full pt-1.5 z-40">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0a1a23]/95 border border-white/[0.1] shadow-xl backdrop-blur-md">
                <span className="text-[10px] text-slate-400 w-7 tabular-nums">
                  {audioMuted ? '0%' : `${Math.round(audioVolume * 100)}%`}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audioMuted ? 0 : audioVolume}
                  onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
                  aria-label="Audio volume"
                  className="w-24 accent-teal-400 cursor-pointer h-1"
                />
              </div>
            </div>
          )}
        </div>

        {/* Patch Log Button */}
        <button
          type="button"
          onClick={onOpenPatchLog}
          title={`Patch Log · v${LATEST_PATCH.version}`}
          className="relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
        >
          <ScrollText className="w-3.5 h-3.5 text-teal-300/85" />
          <span className="hidden xl:inline font-mono text-[11px]">
            v{LATEST_PATCH.version}
          </span>
          {hasUnreadPatch && (
            <span
              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-teal-400 ring-2 ring-[#07131a]"
              aria-label="New update available"
            />
          )}
        </button>

        {/* User Profile Button */}
        {profile && (
          <button
            type="button"
            onClick={onOpenProfile}
            title="View & edit profile"
            className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-xs text-slate-200 transition-colors cursor-pointer"
          >
            <UserAvatar
              avatarUrl={profile.avatar_url}
              displayName={profile.display_name}
              size="xs"
            />
            <span className="hidden md:inline max-w-[96px] truncate font-medium">
              {profile.display_name}
            </span>
          </button>
        )}
      </div>
    </header>
  );
};
