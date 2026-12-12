import React, { useEffect, useRef, useState } from 'react';
import { ListPlus, Loader2, Play, Search } from 'lucide-react';
import { parseYouTubeUrl } from '../../audio/providers/YouTubeProvider';
import {
  friendlyYouTubeError,
  isYouTubeSearchConfigured,
  searchYouTubeVideos,
  isQuotaBlocked,
  YouTubeApiError,
  youTubeErrorMessage,
  YouTubeVideoResult,
} from '../../audio/youtubeSearch';
import { CustomPlaylist } from '../../types';
import { AddToPlaylistMenu } from './AddToPlaylistMenu';

interface YouTubeSearchPanelProps {
  playlists: CustomPlaylist[];
  onPlay: (result: YouTubeVideoResult) => void;
  onAddToPlaylist: (playlistId: string, result: YouTubeVideoResult) => string | null;
  onCreatePlaylistAndAdd: (name: string, result: YouTubeVideoResult) => string | null;
  /** Plays a pasted YouTube / YouTube Music link (works without an API key). */
  onPlayLink: (url: string) => Promise<string | null>;
  /** Present while a live room plays the Joint Playlist */
  onAddToRoom?: (result: YouTubeVideoResult) => void;
}

/**
 * Quota-safe YouTube search: the API is only called on Enter / Search click, and repeated
 * queries are served from the session cache inside searchYouTubeVideos().
 */
export const YouTubeSearchPanel: React.FC<YouTubeSearchPanelProps> = ({
  playlists,
  onPlay,
  onAddToPlaylist,
  onCreatePlaylistAndAdd,
  onPlayLink,
  onAddToRoom,
}) => {
  const configured = isYouTubeSearchConfigured();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<YouTubeVideoResult[] | null>(null);
  const [lastQuery, setLastQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; fallback: boolean } | null>(() => {
    if (!configured) return { message: youTubeErrorMessage('missing_key'), fallback: true };
    if (isQuotaBlocked()) return { message: youTubeErrorMessage('quota'), fallback: true };
    return null;
  });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q || loading) return;

    // A pasted link plays right away (no search quota, no API key needed)
    if (parseYouTubeUrl(q)) {
      setLoading(true);
      try {
        const err = await onPlayLink(q);
        if (err) {
          setError({ message: err, fallback: false });
        } else {
          setError(null);
          setQuery('');
        }
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!configured) {
      setError({ message: youTubeErrorMessage('missing_key'), fallback: true });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const found = await searchYouTubeVideos(q, controller.signal);
      if (controller.signal.aborted) return;
      setResults(found);
      setLastQuery(q);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const code = err instanceof YouTubeApiError ? err.code : 'unknown';
      setError({
        message: friendlyYouTubeError(err),
        fallback: code === 'quota' || code === 'invalid_key' || code === 'forbidden' || code === 'missing_key',
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  return (
    <div className="space-y-3">
      <form onSubmit={runSearch} className="flex items-center gap-1.5" role="search">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={configured ? 'Search YouTube or paste a link' : 'Paste a YouTube link'}
            maxLength={500}
            aria-label="Search YouTube"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500 disabled:opacity-50"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="px-3 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : parseYouTubeUrl(query.trim()) ? (
            'Play'
          ) : (
            'Search'
          )}
        </button>
      </form>

      {error && (
        <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-100 space-y-1.5">
          <div>{error.message}</div>
          {error.fallback && (
            <div className="text-amber-100/80">
              You can still paste a YouTube or YouTube Music link in the box above.
            </div>
          )}
        </div>
      )}

      {results !== null && !error && (
        results.length === 0 ? (
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-4 text-center text-[11px] text-slate-400">
            No embeddable videos found for “{lastQuery}”.
          </div>
        ) : (
          <ul className="space-y-1.5" aria-label={`Results for ${lastQuery}`}>
            {results.map((r) => (
              <li
                key={r.videoId}
                className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] p-1.5"
              >
                <img
                  src={r.thumbnail}
                  alt=""
                  loading="lazy"
                  className="w-16 h-9 rounded-md object-cover bg-black/40 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-medium text-slate-100 line-clamp-2 leading-snug" title={r.title}>
                    {r.title}
                  </div>
                  {r.channel && (
                    <div className="text-[10px] text-slate-500 truncate">{r.channel}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onPlay(r)}
                  title="Play now"
                  aria-label={`Play ${r.title}`}
                  className="p-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-teal-100 cursor-pointer shrink-0"
                >
                  <Play className="w-3 h-3" />
                </button>
                {onAddToRoom && (
                  <button
                    type="button"
                    onClick={() => onAddToRoom(r)}
                    title="Add to the Joint Room Queue"
                    aria-label={`Add ${r.title} to the Joint Room Queue`}
                    className="p-1.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/35 text-blue-100 cursor-pointer shrink-0"
                  >
                    <ListPlus className="w-3 h-3" />
                  </button>
                )}
                <AddToPlaylistMenu
                  playlists={playlists}
                  onAdd={(playlistId) => onAddToPlaylist(playlistId, r)}
                  onCreateAndAdd={(name) => onCreatePlaylistAndAdd(name, r)}
                />
              </li>
            ))}
          </ul>
        )
      )}

      {results === null && !error && (
        <p className="text-[10px] text-slate-500 leading-relaxed">
          Search runs only when you press Enter or click Search, and repeated searches are
          remembered for this session. Pasting a video or playlist link plays it directly.
        </p>
      )}
    </div>
  );
};
