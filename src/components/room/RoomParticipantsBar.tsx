import React, { useEffect, useId, useRef, useState } from 'react';
import { Headphones, ListMusic, Plus, SkipForward, Timer, Users, X } from 'lucide-react';
import {
  HOST_HEADSET_COLOR,
  OWN_MUSIC_HEADSET_COLOR,
  RoomMusicMode,
  RoomParticipant,
  RoomTimerMode,
} from '../../room/roomProtocol';
import { RoomSnapshot } from '../../room/TankRoomClient';
import { HeadsetAvatar, musicStatusLabel } from './HeadsetAvatar';

interface RoomParticipantsBarProps {
  room: RoomSnapshot;
  onSetTimerMode: (mode: RoomTimerMode) => void;
  onSetMusicMode: (mode: RoomMusicMode) => void;
  onListenAlong: (on: boolean, targetUserId?: string) => void;
  onSkip: () => void;
  /** Adds a YouTube link to the Joint Room Queue; returns an error message or null */
  onAddLink: (url: string) => string | null;
}

interface SegmentOption<T extends string> {
  id: T;
  label: string;
}

function Segmented<T extends string>({
  label,
  icon: Icon,
  value,
  options,
  editable,
  onChange,
  hintId,
}: {
  label: string;
  icon: typeof Timer;
  value: T;
  options: SegmentOption<T>[];
  editable: boolean;
  onChange: (v: T) => void;
  hintId?: string;
}) {
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label}>
      <Icon className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
      <div className="flex items-center rounded-lg bg-white/[0.04] p-0.5 border border-white/[0.06]">
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              // aria-disabled (not disabled) keeps the buttons focusable, so screen readers
              // reach the state and the "host only" note linked below
              aria-disabled={!editable}
              aria-pressed={active}
              aria-describedby={editable ? undefined : hintId}
              onClick={() => editable && onChange(opt.id)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors ${
                active
                  ? 'bg-teal-400/20 text-teal-100'
                  : editable
                  ? 'text-slate-400 hover:text-slate-200 cursor-pointer'
                  : 'text-slate-600'
              } ${editable ? '' : 'cursor-default'}`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Floating bar of everyone in a live tank room: avatars with coloured headsets, the room's
 * timer / music modes (editable by the host) and a popover on the host's avatar with the
 * room music, the Joint Room Queue and "Listen Along".
 */
export const RoomParticipantsBar: React.FC<RoomParticipantsBarProps> = ({
  room,
  onSetTimerMode,
  onSetMusicMode,
  onListenAlong,
  onSkip,
  onAddLink,
}) => {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const popoverId = useId();
  const hostOnlyHintId = useId();
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const host = room.participants.find((p) => p.role === 'host') ?? null;
  const selectedParticipant = selectedUserId
    ? room.participants.find((p) => p.userId === selectedUserId) ?? null
    : null;
  const popoverOpen = selectedParticipant !== null;
  const hostName = host?.displayName ?? 'Host';
  const isJoint = room.config.musicMode === 'joint';
  const music = room.music;
  const selectedMusic = selectedParticipant
    ? selectedParticipant.role === 'host'
      ? room.music
      : room.participantMusic[selectedParticipant.userId] ?? null
    : null;
  const isFollowingSelected =
    selectedParticipant !== null &&
    room.listeningAlong &&
    room.listeningToUserId === selectedParticipant.userId;

  // Close on outside click / Escape (focus goes back to the selected avatar)
  useEffect(() => {
    if (!popoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setSelectedUserId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const prevId = selectedUserId;
        setSelectedUserId(null);
        if (prevId) triggerRefs.current[prevId]?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [popoverOpen, selectedUserId]);

  // Move focus into the dialog when it opens
  useEffect(() => {
    if (popoverOpen) popoverRef.current?.focus();
  }, [popoverOpen, selectedUserId]);

  // The popover belongs to a live room only
  useEffect(() => {
    if (!room.isCoop) setSelectedUserId(null);
  }, [room.isCoop]);

  const submitLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!link.trim()) return;
    const err = onAddLink(link.trim());
    setLinkError(err);
    if (!err) setLink('');
  };

  const renderParticipant = (p: RoomParticipant) => {
    const avatar = (
      <HeadsetAvatar
        avatarUrl={p.avatarUrl}
        displayName={p.displayName}
        headsetColor={p.headsetColor}
        musicStatus={p.musicStatus}
      />
    );
    const caption = (
      <span className="max-w-[72px] truncate text-[10px] text-slate-300 leading-tight">
        {p.isSelf ? 'You' : p.displayName}
      </span>
    );
    const isSelected = selectedUserId === p.userId;
    const roleSuffix = p.role === 'host' ? ' (host)' : '';
    return (
      <button
        key={p.userId}
        ref={(el) => {
          triggerRefs.current[p.userId] = el;
        }}
        type="button"
        onClick={() => setSelectedUserId((cur) => (cur === p.userId ? null : p.userId))}
        aria-haspopup="dialog"
        aria-expanded={isSelected}
        aria-controls={isSelected ? popoverId : undefined}
        aria-label={`${p.displayName}${roleSuffix} · ${musicStatusLabel(p.musicStatus)}. Show music`}
        title={p.trackTitle ? `${p.displayName} · ${p.trackTitle}` : `Click to view ${p.displayName}'s music`}
        className={`flex flex-col items-center gap-1 px-1.5 pt-2 pb-1 rounded-xl transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 cursor-pointer ${
          isSelected ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
        }`}
      >
        {avatar}
        <span className="flex items-center gap-1">
          {caption}
          {p.role === 'host' && (
            <span className="px-1 rounded bg-blue-500/20 text-[8px] font-semibold uppercase tracking-wide text-blue-200">
              Host
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <div ref={wrapRef} className="relative w-full max-w-[420px]">
      <section
        aria-label="Room participants"
        className="rounded-2xl bg-[#081720]/88 backdrop-blur-xl border border-white/[0.09] shadow-2xl shadow-black/40 px-3 py-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            <Users className="w-3.5 h-3.5 text-teal-300" aria-hidden="true" />
            Live room · {room.participants.length} here
          </div>
          <div className="flex items-center gap-2 text-[10px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ background: HOST_HEADSET_COLOR }} aria-hidden="true" />
              Room music
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ background: OWN_MUSIC_HEADSET_COLOR }} aria-hidden="true" />
              Own music
            </span>
          </div>
        </div>

        <div className="flex items-end gap-1 mt-1 overflow-x-auto">
          {room.participants.map(renderParticipant)}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-1.5 pt-2 border-t border-white/[0.06]">
          <Segmented<RoomTimerMode>
            label="Room timer mode"
            icon={Timer}
            value={room.config.timerMode}
            editable={room.isHost}
            hintId={hostOnlyHintId}
            onChange={onSetTimerMode}
            options={[
              { id: 'single', label: 'Single Timer' },
              { id: 'duo', label: 'Duo Timer' },
            ]}
          />
          <Segmented<RoomMusicMode>
            label="Room music mode"
            icon={Headphones}
            value={room.config.musicMode}
            editable={room.isHost}
            hintId={hostOnlyHintId}
            onChange={onSetMusicMode}
            options={[
              { id: 'host', label: 'Host Only' },
              { id: 'joint', label: 'Joint Playlist' },
            ]}
          />
        </div>
        {!room.isHost && (
          <p id={hostOnlyHintId} className="mt-1 text-[10px] text-slate-500">
            Only {hostName} (the host) can change the room modes.
          </p>
        )}
      </section>

      {popoverOpen && selectedParticipant && (
        <div
          id={popoverId}
          ref={popoverRef}
          tabIndex={-1}
          role="dialog"
          aria-label={`${selectedParticipant.displayName}'s music`}
          className="outline-none absolute z-40 left-0 right-0 mt-2 rounded-2xl bg-[#0a1c26]/97 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/60 p-3.5 text-slate-100"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                {selectedParticipant.role === 'host' && isJoint
                  ? 'Joint Playlist · now playing'
                  : `${selectedParticipant.isSelf ? 'You are' : `${selectedParticipant.displayName} is`} listening to`}
              </div>
              <div
                className="mt-0.5 text-xs font-medium text-slate-100 truncate"
                title={selectedMusic?.title || selectedParticipant.trackTitle || undefined}
              >
                {selectedMusic?.videoId
                  ? selectedMusic.title || 'YouTube video'
                  : selectedParticipant.trackTitle || 'Nothing on YouTube right now'}
              </div>
              {selectedMusic?.videoId && !selectedMusic.isPlaying && (
                <div className="text-[10px] text-amber-200/80 mt-0.5">Paused</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const prevId = selectedParticipant.userId;
                setSelectedUserId(null);
                triggerRefs.current[prevId]?.focus();
              }}
              aria-label="Close"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {selectedParticipant.role === 'host' && isJoint && (
            <div className="mt-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
                  <ListMusic className="w-3 h-3" aria-hidden="true" />
                  Joint Room Queue ({room.config.jointQueue.length})
                </span>
                <button
                  type="button"
                  onClick={onSkip}
                  disabled={room.config.jointQueue.length === 0}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[10px] text-slate-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <SkipForward className="w-3 h-3" aria-hidden="true" />
                  Skip
                </button>
              </div>
              {room.config.jointQueue.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Empty. Add a song with the link box below or from YouTube Search (Sources).
                </p>
              ) : (
                <ol className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {room.config.jointQueue.map((q, i) => {
                    const playing = music?.jointKey === q.key;
                    return (
                      <li
                        key={q.key}
                        aria-current={playing ? 'true' : undefined}
                        className={`flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] ${
                          playing ? 'bg-blue-500/15 border border-blue-400/30' : 'bg-white/[0.03]'
                        }`}
                      >
                        <span className="w-4 text-right tabular-nums text-slate-500">{i + 1}</span>
                        <span className={`flex-1 truncate ${playing ? 'text-blue-100' : 'text-slate-200'}`} title={q.title}>
                          {q.title}
                        </span>
                        <span className="shrink-0 max-w-[80px] truncate text-[10px] text-slate-500">
                          {q.addedByName}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
              <form onSubmit={submitLink} className="mt-2 flex items-center gap-1.5">
                <input
                  type="url"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setLinkError(null);
                  }}
                  placeholder="Paste a YouTube video link"
                  aria-label="YouTube video link to add to the room queue"
                  maxLength={300}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-[11px] text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={!link.trim()}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-[11px] font-medium text-teal-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  Add
                </button>
              </form>
              {linkError && <p role="alert" className="mt-1 text-[10px] text-rose-200">{linkError}</p>}
            </div>
          )}

          {!selectedParticipant.isSelf && (
            <div className="mt-3">
              {isFollowingSelected ? (
                <button
                  type="button"
                  onClick={() => onListenAlong(false)}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-medium text-slate-100 cursor-pointer"
                >
                  <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                  Stop Listening Along
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onListenAlong(true, selectedParticipant.userId)}
                  disabled={!selectedMusic?.videoId}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: `${
                      selectedParticipant.role === 'host' ? HOST_HEADSET_COLOR : OWN_MUSIC_HEADSET_COLOR
                    }26`,
                    borderColor: `${
                      selectedParticipant.role === 'host' ? HOST_HEADSET_COLOR : OWN_MUSIC_HEADSET_COLOR
                    }66`,
                    color: selectedParticipant.role === 'host' ? '#dbeafe' : '#fee2e2',
                  }}
                >
                  <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                  Listen Along with {selectedParticipant.displayName}
                </button>
              )}
              <p className="mt-1.5 text-[10px] text-slate-500 leading-relaxed">
                {isFollowingSelected
                  ? `Your player follows ${selectedParticipant.displayName}. Picking your own song leaves their audio.`
                  : selectedMusic?.videoId
                  ? 'Your own music pauses and comes back when you stop listening along.'
                  : `${selectedParticipant.displayName} isn't playing YouTube right now.`}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
