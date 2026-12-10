import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  Disc3,
  Eye,
  EyeOff,
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react';
import { musicEngine, MusicEngineSnapshot } from '../audio/MusicEngine';
import {
  CURATED_YOUTUBE_PRESETS,
  parseYouTubeUrl,
} from '../audio/providers/YouTubeProvider';
import { MusicProvider, SavedYouTubePlaylist } from '../types';

interface MusicPlayerBarProps {
  snapshot: MusicEngineSnapshot;
  savedPlaylists: SavedYouTubePlaylist[];
  onSavePlaylist: (playlist: SavedYouTubePlaylist) => void;
  onDeletePlaylist: (id: string) => void;
  onProviderChanged: (provider: MusicProvider) => void;
  onVolumeChanged: (vol: number) => void;
  onMuteToggled: () => void;
  onFadeSettingsChanged: (enabled: boolean, durationMs: number) => void;
}

const FADE_OPTIONS = [
  { label: '1s', ms: 1000 },
  { label: '2s', ms: 2000 },
  { label: '3s', ms: 3000 },
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MusicPlayerBar: React.FC<MusicPlayerBarProps> = ({
  snapshot,
  savedPlaylists,
  onSavePlaylist,
  onDeletePlaylist,
  onProviderChanged,
  onVolumeChanged,
  onMuteToggled,
  onFadeSettingsChanged,
}) => {
  const [collapsed, setCollapsed] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<MusicProvider>(
    snapshot.activeProvider
  );
  const [showMiniVideo, setShowMiniVideo] = useState(true);

  const [ytInputUrl, setYtInputUrl] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [showSaveRow, setShowSaveRow] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);

  // Persistent 200x200px YouTube host container (never display:none so playback never stalls)
  const ytContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    musicEngine.attachYouTubeContainer(ytContainerRef.current);
  }, []);

  const VolumeIcon =
    snapshot.muted || snapshot.masterVolume <= 0
      ? VolumeX
      : snapshot.masterVolume < 50
      ? Volume1
      : Volume2;

  const progressPct =
    snapshot.track.durationSec > 0
      ? Math.min(
          100,
          Math.max(
            0,
            (snapshot.track.currentTimeSec / snapshot.track.durationSec) * 100
          )
        )
      : 0;

  const handleSwitchToDefault = async () => {
    setInputError(null);
    await musicEngine.switchProvider('default');
    onProviderChanged('default');
  };

  const handlePlayYouTubeLink = async (
    urlToPlay: string,
    label?: string
  ) => {
    setInputError(null);
    const res = await musicEngine.playYouTubeUrl(urlToPlay, label);
    if (!res.ok && res.error) {
      setInputError(res.error);
      return;
    }
    onProviderChanged('youtube');
  };

  const handleSubmitUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    await handlePlayYouTubeLink(
      ytInputUrl,
      customLabel.trim() || undefined
    );
  };

  const handleSaveCurrentInput = () => {
    setInputError(null);
    const parsed = parseYouTubeUrl(ytInputUrl);
    if (!parsed) {
      setInputError(
        'Paste a valid YouTube or YouTube Music link first to save it.'
      );
      return;
    }
    const name =
      customLabel.trim() ||
      (parsed.listId ? 'Saved YouTube Playlist' : 'Saved YouTube Track');

    onSavePlaylist({
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}`,
      name,
      url: parsed.url,
      listId: parsed.listId,
      videoId: parsed.videoId,
    });
    setCustomLabel('');
    setShowSaveRow(false);
  };

  const showVisibleYtEmbed =
    !collapsed && drawerOpen && drawerTab === 'youtube' && showMiniVideo;

  return (
    <>
      {/* Music Source Drawer — kept mounted (hidden via opacity/pointer-events when closed)
          so the compliant 200x200px YouTube IFrame stays mounted without ever using display:none */}
      <div
        aria-hidden={!(!collapsed && drawerOpen)}
        className={`fixed bottom-[122px] right-4 w-[calc(100vw-2rem)] sm:w-[390px] max-h-[68vh] flex flex-col rounded-2xl bg-[#081720]/94 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/60 text-slate-100 overflow-hidden transition-all duration-200 ${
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
                drawerTab === 'default'
                  ? 'bg-teal-400/20 text-teal-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
              Default OST
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('youtube')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                drawerTab === 'youtube'
                  ? 'bg-rose-400/20 text-rose-100'
                  : 'text-slate-400 hover:text-slate-200'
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
              <div className="font-medium text-slate-200">
                YouTube Mini-Player
              </div>
              <p>
                Compliant 200×200 embed. Audio fades smoothly on source switches
                and playlist transitions.
              </p>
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
                      <div className="text-xs font-semibold text-slate-100">
                        PomoPond Original Soundtrack
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Ambient local OST · Zero ads, works offline
                      </div>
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
                  <div className="text-[11px] font-medium text-slate-200">
                    Smooth Crossfade
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Gentle volume fades between tracks &amp; sources
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {FADE_OPTIONS.map((opt) => (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => onFadeSettingsChanged(true, opt.ms)}
                      className={`px-2 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
                        snapshot.smoothFadeEnabled &&
                        snapshot.fadeDurationMs === opt.ms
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

              {/* Paste URL Form */}
                <form onSubmit={handleSubmitUrl} className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={ytInputUrl}
                      onChange={(e) => {
                        setYtInputUrl(e.target.value);
                        setInputError(null);
                      }}
                      placeholder="Paste YouTube or YT Music link..."
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer shrink-0"
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSaveRow((s) => !s)}
                      title="Save to My Playlists"
                      className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-300 transition-colors cursor-pointer shrink-0"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {showSaveRow && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={customLabel}
                        onChange={(e) => setCustomLabel(e.target.value)}
                        placeholder="Custom playlist name (e.g. Deep Coding Mix)"
                        maxLength={40}
                        className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-black/30 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-[11px] text-slate-100 placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={handleSaveCurrentInput}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[11px] font-medium text-slate-100 cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  )}
                </form>

                {(inputError || snapshot.youtubeError) && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-[11px] text-rose-200">
                    {inputError || snapshot.youtubeError}
                  </div>
                )}

                {/* Saved User Playlists */}
                {savedPlaylists.length > 0 && (
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                      My Saved Playlists
                    </div>
                    <div className="space-y-1.5">
                      {savedPlaylists.map((pl) => (
                        <div
                          key={pl.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/[0.06] px-2.5 py-2"
                        >
                          <button
                            type="button"
                            onClick={() => handlePlayYouTubeLink(pl.url, pl.name)}
                            className="flex-1 text-left min-w-0 cursor-pointer group"
                          >
                            <div className="text-xs font-medium text-slate-200 group-hover:text-teal-200 truncate">
                              {pl.name}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {pl.listId ? 'Playlist' : 'Single Track'} · {pl.url}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePlaylist(pl.id)}
                            title="Delete saved playlist"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Built-in Curated Focus Presets */}
                <div>
                  <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                    <Sparkles className="w-3 h-3 text-teal-300" />
                    Curated Focus Presets
                  </div>
                  <div className="space-y-1.5">
                    {CURATED_YOUTUBE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          handlePlayYouTubeLink(preset.url, preset.name)
                        }
                        className="w-full flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] hover:border-teal-400/25 px-3 py-2 text-left transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-200 truncate">
                            {preset.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {preset.subtitle}
                          </div>
                        </div>
                        <Play className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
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
        <div className="fixed bottom-4 right-4 z-30 w-[calc(100vw-2rem)] sm:w-[390px] rounded-2xl bg-[#081720]/92 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/60 p-3 text-slate-100">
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
              <span
                className="text-xs font-medium text-slate-100 truncate"
                title={snapshot.track.title}
              >
                {snapshot.track.title}
              </span>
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

          {/* Controls row: Prev / Play-Pause / Next | Volume | Smooth Fade */}
          <div className="flex items-center justify-between gap-2">
            {/* Transport */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void musicEngine.previous()}
                title="Previous track"
                className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void musicEngine.togglePlayPause()}
                title={snapshot.isPlaying ? 'Pause' : 'Play'}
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
                className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Volume + Mute */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onMuteToggled}
                title={snapshot.muted ? 'Unmute' : 'Mute'}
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
                className="w-16 sm:w-20 accent-teal-400 cursor-pointer h-1"
              />
            </div>

            {/* Smooth Fade Toggle + Duration Pill */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onFadeSettingsChanged(
                    !snapshot.smoothFadeEnabled,
                    snapshot.fadeDurationMs
                  )
                }
                title="Toggle smooth volume fade transitions"
                className={`px-2 py-1 rounded-lg border text-[10px] font-medium transition-colors cursor-pointer ${
                  snapshot.smoothFadeEnabled
                    ? 'bg-teal-400/15 border-teal-400/30 text-teal-200'
                    : 'bg-white/[0.03] border-white/[0.07] text-slate-500'
                }`}
              >
                Fade {snapshot.smoothFadeEnabled ? 'On' : 'Off'}
              </button>
              {snapshot.smoothFadeEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    const nextMs =
                      snapshot.fadeDurationMs <= 1000
                        ? 2000
                        : snapshot.fadeDurationMs <= 2000
                        ? 3000
                        : 1000;
                    onFadeSettingsChanged(true, nextMs);
                  }}
                  title="Cycle fade duration (1s / 2s / 3s)"
                  className="px-1.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-[10px] text-slate-300 tabular-nums cursor-pointer"
                >
                  {Math.round(snapshot.fadeDurationMs / 1000)}s
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
