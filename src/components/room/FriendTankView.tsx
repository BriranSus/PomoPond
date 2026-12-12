import React from 'react';
import { ArrowLeft, Eye, Fish, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { RoomSnapshot } from '../../room/TankRoomClient';
import { UserProfile } from '../../types';
import { UserAvatar } from '../UserAvatar';

export type FriendTankLoadState =
  | { status: 'loading' }
  | { status: 'ready'; fishCount: number; tankCapacity: number }
  | { status: 'error'; message: string };

interface FriendTankViewProps {
  friend: Pick<UserProfile, 'id' | 'display_name' | 'avatar_url'>;
  room: RoomSnapshot;
  tank: FriendTankLoadState;
  onReturn: () => void;
  onReloadTank: () => void;
  /** The live Room Participants Bar (rendered by the parent when the room is co-op) */
  children?: React.ReactNode;
}

/**
 * Overlay while visiting a friend's tank: the top banner (who you visit, live / offline
 * status, Return to My Tank) and, when the friend is online, the room participants bar.
 * The friend's fish themselves swim in the shared aquarium canvas behind this overlay.
 */
export const FriendTankView: React.FC<FriendTankViewProps> = ({
  friend,
  room,
  tank,
  onReturn,
  onReloadTank,
  children,
}) => {
  const name = friend.display_name || 'Friend';
  // Idle only lasts until the room is entered; without Realtime it stays offline/read-only
  const connecting =
    room.connection === 'connecting' || (room.connection === 'idle' && room.realtimeAvailable);
  const live = room.connection === 'live' && room.hostOnline;
  const reconnecting = room.connection === 'error';

  return (
    <div className="flex flex-col items-center lg:items-end gap-2.5 w-full">
      <div
        role="region"
        aria-label={`Visiting ${name}'s Tank`}
        className="pointer-events-auto w-full max-w-[560px] flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#081720]/90 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/40 px-3 py-2"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <UserAvatar avatarUrl={friend.avatar_url} displayName={name} size="sm" />
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100 truncate">
              <Eye className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
              <span className="truncate">Visiting {name}&apos;s Tank</span>
            </h2>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
              {tank.status === 'loading' && (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  Loading their tank…
                </>
              )}
              {tank.status === 'ready' && (
                <>
                  <Fish className="w-3 h-3 text-teal-300/80" aria-hidden="true" />
                  {tank.fishCount === 0
                    ? 'No fish swimming right now'
                    : `${tank.fishCount} / ${tank.tankCapacity} fish swimming`}
                </>
              )}
              {tank.status === 'error' && (
                <span className="text-rose-200">
                  {tank.message}{' '}
                  <button
                    type="button"
                    onClick={onReloadTank}
                    className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-rose-100 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    Retry
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            role="status"
            className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-medium ${
              live
                ? 'bg-emerald-400/12 border-emerald-400/30 text-emerald-200'
                : connecting
                ? 'bg-white/[0.04] border-white/[0.08] text-slate-300'
                : 'bg-slate-500/15 border-slate-400/25 text-slate-300'
            }`}
          >
            {live ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                Online — Live Co-op
              </>
            ) : connecting ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                Connecting…
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3" aria-hidden="true" />
                Offline — Read-Only View
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onReturn}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Return to My Tank
          </button>
        </div>
      </div>

      {live && children && (
        <div className="pointer-events-auto w-full max-w-[420px]">{children}</div>
      )}

      {!live && !connecting && (
        <p className="pointer-events-auto max-w-[560px] text-center text-[11px] text-slate-300/90 bg-[#081720]/70 backdrop-blur-md rounded-xl px-3 py-1.5 border border-white/[0.06]">
          {reconnecting && room.errorMessage
            ? `${room.errorMessage} `
            : `${name} isn't in their tank right now. `}
          You can watch their fish and keep using your own timer and music. Duo Timer and room
          music unlock when {name} is online.
        </p>
      )}
    </div>
  );
};
