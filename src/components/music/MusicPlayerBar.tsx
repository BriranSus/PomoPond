import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Disc3,
  Eye,
  EyeOff,
  Link2,
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react';
import { musicEngine, MusicEngineSnapshot } from '../../audio/MusicEngine';
import { playlistToQueue } from '../../audio/playlistOps';
import { YouTubeVideoResult } from '../../audio/youtubeSearch';
import { MusicPreferencesController } from '../../hooks/useMusicPreferences';
import { CustomPlaylist, LoopMode, LOOP_MODES, MusicProvider } from '../../types';
import { NoticeTone } from '../NoticeToast';
import { PlaylistLibraryPanel } from './PlaylistLibraryPanel';
import { YouTubeLinkPanel } from './YouTubeLinkPanel';
import { YouTubeSearchPanel } from './YouTubeSearchPanel';

interface MusicPlayerBarProps {
  snapshot: MusicEngineSnapshot;
  music: MusicPreferencesController;
  onVolumeChanged: (vol: number) => void;
  onMuteToggled: () => void;
  onNotify: (tone: NoticeTone, message: string) => void;
}

type YouTubeTab = 'search' | 'playlists' | 'link';

const FADE_OPTIONS = [
  { label: '1s', ms: 1000 },
  { label: '2s', ms: 2000 },
  { label: '3s', ms: 3000 },
];

const LOOP_LABELS: Record<LoopMode, string> = {
  off: 'Loop off',
  playlist: 'Loop playlist',
  one: 'Loop one track',
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function nextLoopMode(mode: LoopMode): LoopMode {
  return LOOP_MODES[(LOOP_MODES.indexOf(mode) + 1) % LOOP_MODES.length];
}

const transportBtn =
  'p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-slate-100 transition-colors cursor-pointer';

/** 3-mode loop button: dimmed (off), highlighted (playlist), highlighted + "1" badge (one). */
const LoopButton: React.FC<{ mode: LoopMode; onClick: () => void }> = ({ mode, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={`${LOOP_LABELS[mode]} (click to change)`}
    aria-label={LOOP_LABELS[mode]}
    aria-pressed={mode !== 'off'}
    className={`relative p-1.5 rounded-lg border transition-colors cursor-pointer ${
      mode === 'off'
        ? 'bg-white/[0.02] border-transparent text-slate-500 hover:text-slate-300'
        : 'bg-teal-400/20 border-teal-400/35 text-teal-100'
    }`}
  >
    <Repeat className="w-3.5 h-3.5" />
    {mode === 'one' && (
      <span className="absolute -top-1 -right-1 min-w-[13px] h-[13px] px-0.5 rounded-full bg-teal-300 text-[#062018] text-[8px] font-bold leading-[13px] text-center">
        1
      </span>
    )}
  </button>
);

const ShuffleButton: React.FC<{ on: boolean; available: boolean; onClick: () => void }> = ({
  on,
  available,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!available}
    title={
      !available
        ? 'Shuffle applies to YouTube playlists (the OST already rotates randomly)'
        : on
        ? 'Shuffle on'
        : 'Shuffle off'
    }
    aria-label={on ? 'Shuffle on' : 'Shuffle off'}
    aria-pressed={on}
    className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-35 ${
      on && available
        ? 'bg-teal-400/20 border-teal-400/35 text-teal-100'
        : 'bg-white/[0.02] border-transparent text-slate-500 hover:text-slate-300'
    }`}
  >
    <Shuffle className="w-3.5 h-3.5" />
  </button>
);

export const MusicPlayerBar: React.FC<MusicPlayerBarProps> = ({
  snapshot,
  music,
  onVolumeChanged,
  onMuteToggled,
  onNotify,
}) => {
  const [collapsed, setCollapsed] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<MusicProvider>(snapshot.activeProvider);
  const [ytTab, setYtTab] = useState<YouTubeTab>('search');
  const [showMiniVideo, setShowMiniVideo] = useState(true);

  // Persistent 200x200px YouTube host container (never display:none so playback never stalls)
  const ytContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    musicEngine.attachYouTubeContainer(ytContainerRef.current);
    // On unmount (sign-out) the iframe is removed with this host, so release the player too
    return () => musicEngine.attachYouTubeContainer(null);
  }, []);

  const { prefs } = music;

  const VolumeIcon =
    snapshot.muted || snapshot.masterVolume <= 0
      ? VolumeX
      : snapshot.masterVolume < 50
      ? Volume1
      : Volume2;

  const progressPct =
    snapshot.track.durationSec > 0
      ? Math.min(100, Math.max(0, (snapshot.track.currentTimeSec / snapshot.track.durationSec) * 100))
      : 0;

  const activePlaylist =
    snapshot.activeProvider === 'youtube' && snapshot.queue.sourceId
      ? prefs.customPlaylists.find((p) => p.id === snapshot.queue.sourceId)
      : undefined;

  // --- playback actions --------------------------------------------------------------

  const handleSwitchToDefault = async () => {
    await musicEngine.switchProvider('default');
    music.setProvider('default');
  };

  const handlePlayLink = async (url: string, label?: string): Promise<string | null> => {
    const res = await musicEngine.playYouTubeUrl(url, label);
    if (!res.ok) return res.error ?? null;
    music.setProvider('youtube');
    return null;
  };

  const handlePlaySearchResult = async (r: YouTubeVideoResult) => {
    const res = await musicEngine.playQueue(
      [{ key: `search-${r.videoId}-${Date.now()}`, videoId: r.videoId, title: r.title, channel: r.channel, thumbnail: r.thumbnail }],
      0,
      null,
      r.title
    );
    if (!res.ok) {
      if (res.error) onNotify('error', res.error);
      return;
    }
    music.setProvider('youtube');
  };

  const handlePlayPlaylist = async (playlist: CustomPlaylist, startIndex: number) => {
    const res = await musicEngine.playQueue(playlistToQueue(playlist), startIndex, playlist.id, playlist.name);
    if (!res.ok) {
      if (res.error) onNotify('error', res.error);
      return;
    }
    music.setProvider('youtube');
  };

  const addResultToPlaylist = (playlistId: string, r: YouTubeVideoResult): string | null => {
    const res = music.playlists.addTracks(playlistId, [
      { videoId: r.videoId, title: r.title, channel: r.channel },
    ]);
    if (!res.ok) return res.error;
    const name = music.prefs.customPlaylists.find((p) => p.id === playlistId)?.name ?? 'playlist';
    onNotify('success', `Added to “${name}”.`);
    return null;
  };

  const createPlaylistAndAdd = (name: string, r: YouTubeVideoResult): string | null => {
    const created = music.playlists.create(name);
    if (!created.ok) return created.error;
    if (!created.playlistId) return 'Could not create playlist.';
    const res = music.playlists.addTracks(created.playlistId, [
      { videoId: r.videoId, title: r.title, channel: r.channel },
    ]);
    if (!res.ok) return res.error;
    onNotify('success', `Created “${name.trim()}” and added the track.`);
    return null;
  };

  const showVisibleYtEmbed =
    !collapsed && drawerOpen && drawerTab === 'youtube' && showMiniVideo;

  const ytTabs: Array<{ id: YouTubeTab; label: string; icon: typeof Search }> = [
    { id: 'search', label: 'Search', icon: Search },
    { id: 'playlists', label: 'Playlists', icon: ListMusic },
    { id: 'link', label: 'Link', icon: Link2 },
  ];

  return (
    <>
      {/* Music Source Drawer — kept mounted (hidden via opacity/pointer-events when closed)
          so the compliant 200x200px YouTube IFrame stays mounted without ever using display:none */}
      <div
        aria-hidden={!(!collapsed && drawerOpen)}
        className={`fixed bottom-[122px] right-4 w-[calc(100vw-2rem)] sm:w-[400px] max-h-[68vh] flex flex-col rounded-2xl bg-[#081720]/94 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/60 text-slate-100 overflow-hidden transition-all duration-200 ${
          !collapsed && drawerOpen
            ? 'z-30 opacity-100 translate-y-0 pointer-events-auto'
            : '-z-10 opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        {/* Drawer Header + Source Tabs */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/[0.07] shrink-0">
          <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] p-1 border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setDrawerTab('default')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                drawerTab === 'default' ? 'bg-teal-400/20 text-teal-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
              Default OST
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('youtube')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                drawerTab === 'youtube' ? 'bg-rose-400/20 text-rose-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Youtube className="w-3.5 h-3.5" />
              YouTube / YT Music
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close source drawer"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Persistent 200x200px YouTube Embed — visibly docked at top of YouTube tab when preview is on,
            otherwise kept mounted at 200x200 off-focus so playback never pauses */}
        <div
          className={
            showVisibleYtEmbed
              ? 'px-3.5 pt-3 pb-2 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0'
              : 'fixed bottom-2 right-2 -z-10 w-[200px] h-[200px] opacity-0 pointer-events-none overflow-hidden'
          }
        >
          {showVisibleYtEmbed && (
            <div className="flex-1 min-w-0 space-y-2 text-[11px] text-slate-400 leading-relaxed">
              <div className="font-medium text-slate-200">YouTube Mini-Player</div>
              <p>Audio fades smoothly between tracks and sources.</p>
              <button
                type="button"
                onClick={() => setShowMiniVideo(false)}
                className="inline-flex items-center gap-1 text-teal-300 hover:text-teal-200 cursor-pointer"
              >
                <EyeOff className="w-3 h-3" />
                Hide Preview
              </button>
            </div>
          )}
          <div className="w-[200px] h-[200px] rounded-xl overflow-hidden border border-white/10 bg-black shrink-0">
            <div ref={ytContainerRef} className="w-[200px] h-[200px]" />
          </div>
        </div>

        {/* Drawer Body */}
        <div className="overflow-y-auto p-3.5 space-y-3.5">
          {drawerTab === 'default' ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-200">
                      <Music2 className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-100">PomoPond Original Soundtrack</div>
                      <div className="text-[11px] text-slate-400">Ambient local OST · Zero ads, works offline</div>
                    </div>
                  </div>
                  {snapshot.activeProvider === 'default' && (
                    <span className="px-2 py-0.5 rounded-md bg-teal-400/15 border border-teal-400/30 text-[10px] font-medium text-teal-200">
                      Active
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSwitchToDefault}
                  className="mt-3 w-full py-2 px-3 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer"
                >
                  {snapshot.activeProvider === 'default'
                    ? snapshot.isPlaying
                      ? 'Currently Playing Default OST'
                      : 'Resume Default OST'
                    : 'Switch to Default OST (Smooth Fade)'}
                </button>
              </div>

              {/* Smooth Fade Settings Card */}
              <div className="rounded-xl bg-black/25 border border-white/[0.06] p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-medium text-slate-200">Smooth Crossfade</div>
                  <div className="text-[10px] text-slate-400">Gentle volume fades between tracks &amp; sources</div>
                </div>
                <div className="flex items-center gap-1">
                  {FADE_OPTIONS.map((opt) => (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => music.setFade(true, opt.ms)}
                      className={`px-2 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
                        snapshot.smoothFadeEnabled && snapshot.fadeDurationMs === opt.ms
                          ? 'bg-teal-400/20 text-teal-200 border border-teal-400/30'
                          : 'bg-white/[0.04] text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {!showMiniVideo && (
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>YouTube Player Preview (200×200)</span>
                  <button
                    type="button"
                    onClick={() => setShowMiniVideo(true)}
                    className="flex items-center gap-1 text-teal-300 hover:text-teal-200 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    Show Preview
                  </button>
                </div>
              )}

              {snapshot.youtubeError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-[11px] text-rose-200">
                  {snapshot.youtubeError}
                </div>
              )}

              <div role="tablist" aria-label="YouTube sources" className="flex items-center gap-1 rounded-xl bg-white/[0.03] p-1 border border-white/[0.06]">
                {ytTabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={ytTab === tab.id}
                      onClick={() => setYtTab(tab.id)}
                      className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                        ytTab === tab.id ? 'bg-white/[0.09] text-slate-100' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {tab.label}
                      {tab.id === 'playlists' && prefs.customPlaylists.length > 0 && (
                        <span className="text-[9px] text-slate-500 tabular-nums">{prefs.customPlaylists.length}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {ytTab === 'search' && (
                <YouTubeSearchPanel
                  playlists={prefs.customPlaylists}
                  onPlay={(r) => void handlePlaySearchResult(r)}
                  onAddToPlaylist={addResultToPlaylist}
                  onCreatePlaylistAndAdd={createPlaylistAndAdd}
                  onUseLinkInstead={() => setYtTab('link')}
                />
              )}
              {ytTab === 'playlists' && (
                <PlaylistLibraryPanel
                  playlists={prefs.customPlaylists}
                  actions={music.playlists}
                  snapshot={snapshot}
                  saveStatus={music.saveStatus}
                  onRetrySave={music.retrySave}
                  onPlayPlaylist={(p, i) => void handlePlayPlaylist(p, i)}
                  onNotify={onNotify}
                />
              )}
              {ytTab === 'link' && (
                <YouTubeLinkPanel
                  savedLinks={prefs.savedYoutubePlaylists}
                  onPlayLink={handlePlayLink}
                  onSaveLink={music.saveLink}
                  onDeleteLink={music.deleteLink}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Collapsed Pill vs Expanded Compact Music Player Bar */}
      {collapsed ? (
        <div className="fixed bottom-4 right-4 z-30 flex items-center gap-1 p-1.5 rounded-2xl bg-[#081720]/88 backdrop-blur-xl border border-white/[0.09] shadow-2xl shadow-black/50">
          <button
            type="button"
            onClick={() => void musicEngine.togglePlayPause()}
            title={snapshot.isPlaying ? 'Pause music' : 'Play music'}
            className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-teal-200 transition-colors cursor-pointer"
          >
            {snapshot.isTransitioning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : snapshot.isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed(false)}
            title={`Expand Music Player · ${snapshot.track.title}`}
            className="flex items-center gap-2 pr-2.5 pl-1.5 py-1.5 rounded-xl hover:bg-white/[0.05] text-xs text-slate-200 transition-colors cursor-pointer"
          >
            <span className="relative flex items-center">
              <Music2 className="w-3.5 h-3.5 text-teal-300" />
              {snapshot.isPlaying && (
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
              )}
            </span>
            <span className="hidden lg:inline max-w-[115px] truncate text-[11px] font-medium">
              {snapshot.track.title}
            </span>
          </button>
        </div>
      ) : (
        <div className="fixed bottom-4 right-4 z-30 w-[calc(100vw-2rem)] sm:w-[400px] rounded-2xl bg-[#081720]/92 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/60 p-3 text-slate-100">
          {/* Top row: Now Playing + Source Badge + Drawer & Collapse buttons */}
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`shrink-0 px-1.5 py-0.5 rounded-md border text-[10px] font-medium ${
                  snapshot.activeProvider === 'youtube'
                    ? 'bg-rose-400/15 border-rose-400/30 text-rose-200'
                    : 'bg-teal-400/15 border-teal-400/30 text-teal-200'
                }`}
              >
                {snapshot.activeProvider === 'youtube' ? 'YouTube' : 'OST'}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-100 truncate" title={snapshot.track.title}>
                  {snapshot.track.title}
                </div>
                {(snapshot.track.artist || activePlaylist) && (
                  <div className="text-[10px] text-slate-500 truncate">
                    {[
                      snapshot.track.artist,
                      activePlaylist &&
                        `${activePlaylist.name}${
                          snapshot.queue.position >= 0 && snapshot.queue.length > 1
                            ? ` · ${snapshot.queue.position + 1}/${snapshot.queue.length}`
                            : ''
                        }`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDrawerTab(snapshot.activeProvider);
                  setDrawerOpen((o) => !o);
                }}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  drawerOpen
                    ? 'bg-teal-400/20 border-teal-400/35 text-teal-100'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.07] text-slate-300'
                }`}
              >
                <ListMusic className="w-3 h-3" />
                Sources
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setCollapsed(true);
                }}
                title="Collapse music bar"
                aria-label="Collapse music bar"
                className="p-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Slim track progress bar */}
          {snapshot.track.durationSec > 0 && (
            <div className="flex items-center gap-2 mb-2 text-[10px] text-slate-500 tabular-nums">
              <span>{formatTime(snapshot.track.currentTimeSec)}</span>
              <div className="flex-1 h-1 rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full rounded-full bg-teal-400/75 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span>{formatTime(snapshot.track.durationSec)}</span>
            </div>
          )}

          {/* Controls row: Shuffle / Prev / Play-Pause / Next / Loop | Volume | Smooth Fade */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <ShuffleButton
                on={snapshot.isShuffled}
                available={snapshot.shuffleAvailable}
                onClick={() => music.setShuffle(!snapshot.isShuffled)}
              />
              <button
                type="button"
                onClick={() => void musicEngine.previous()}
                title="Previous track"
                aria-label="Previous track"
                className={transportBtn}
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void musicEngine.togglePlayPause()}
                title={snapshot.isPlaying ? 'Pause' : 'Play'}
                aria-label={snapshot.isPlaying ? 'Pause' : 'Play'}
                className="p-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-teal-100 transition-colors cursor-pointer"
              >
                {snapshot.isTransitioning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : snapshot.isPlaying ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void musicEngine.next()}
                title="Next track"
                aria-label="Next track"
                className={transportBtn}
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <LoopButton
                mode={snapshot.loopMode}
                onClick={() => music.setLoopMode(nextLoopMode(snapshot.loopMode))}
              />
            </div>

            {/* Volume + Mute */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onMuteToggled}
                title={snapshot.muted ? 'Unmute' : 'Mute'}
                aria-label={snapshot.muted ? 'Unmute' : 'Mute'}
                className="p-1 rounded-lg text-slate-300 hover:text-slate-100 cursor-pointer"
              >
                <VolumeIcon className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={snapshot.muted ? 0 : snapshot.masterVolume}
                onChange={(e) => onVolumeChanged(parseInt(e.target.value, 10))}
                aria-label="Master volume"
                className="w-14 sm:w-16 accent-teal-400 cursor-pointer h-1"
              />
            </div>

            {/* Smooth Fade Toggle */}
            <button
              type="button"
              onClick={() => music.setFade(!snapshot.smoothFadeEnabled, snapshot.fadeDurationMs)}
              title={`Smooth fade ${snapshot.smoothFadeEnabled ? `on (${Math.round(snapshot.fadeDurationMs / 1000)}s)` : 'off'} — change duration in Sources`}
              className={`px-2 py-1 rounded-lg border text-[10px] font-medium transition-colors cursor-pointer shrink-0 ${
                snapshot.smoothFadeEnabled
                  ? 'bg-teal-400/15 border-teal-400/30 text-teal-200'
                  : 'bg-white/[0.03] border-white/[0.07] text-slate-500'
              }`}
            >
              Fade {snapshot.smoothFadeEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
