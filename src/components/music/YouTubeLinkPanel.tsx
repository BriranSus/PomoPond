import React, { useState } from 'react';
import { BookmarkPlus, Play, Radio, Trash2 } from 'lucide-react';
import { MAX_PLAYLIST_NAME_LENGTH } from '../../audio/musicPreferences';
import { makeEntryId } from '../../audio/playlistOps';
import {
  CURATED_YOUTUBE_PRESETS,
  parseYouTubeUrl,
} from '../../audio/providers/YouTubeProvider';
import { SavedYouTubePlaylist } from '../../types';

interface YouTubeLinkPanelProps {
  savedLinks: SavedYouTubePlaylist[];
  onPlayLink: (url: string, label?: string) => Promise<string | null>;
  onSaveLink: (link: SavedYouTubePlaylist) => void;
  onDeleteLink: (id: string) => void;
}

/** Paste-a-link fallback (always available, needs no API key), saved links & curated presets. */
export const YouTubeLinkPanel: React.FC<YouTubeLinkPanelProps> = ({
  savedLinks,
  onPlayLink,
  onSaveLink,
  onDeleteLink,
}) => {
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [showSaveRow, setShowSaveRow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const play = async (target: string, name?: string) => {
    setError(null);
    const err = await onPlayLink(target, name);
    if (err) setError(err);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await play(url, label.trim() || undefined);
  };

  const handleSave = () => {
    setError(null);
    const parsed = parseYouTubeUrl(url);
    if (!parsed) {
      setError('Paste a valid YouTube or YouTube Music link first to save it.');
      return;
    }
    onSaveLink({
      id: makeEntryId(),
      name: label.trim() || (parsed.listId ? 'Saved YouTube playlist' : 'Saved YouTube track'),
      url: parsed.url,
      listId: parsed.listId,
      videoId: parsed.videoId,
    });
    setLabel('');
    setShowSaveRow(false);
  };

  return (
    <div className="space-y-3.5">
      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            placeholder="Paste YouTube or YT Music link..."
            aria-label="YouTube link"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!url.trim()}
            className="px-3 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Play
          </button>
          <button
            type="button"
            onClick={() => setShowSaveRow((s) => !s)}
            title="Save link"
            aria-label="Save link"
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-300 transition-colors cursor-pointer shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
          </button>
        </div>

        {showSaveRow && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Name (e.g. Deep Coding Mix)"
              maxLength={MAX_PLAYLIST_NAME_LENGTH}
              aria-label="Saved link name"
              className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-black/30 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-[11px] text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={handleSave}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[11px] font-medium text-slate-100 cursor-pointer shrink-0"
            >
              Save
            </button>
          </div>
        )}
      </form>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-[11px] text-rose-200">
          {error}
        </div>
      )}

      {savedLinks.length > 0 && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">Saved Links</div>
          <div className="space-y-1.5">
            {savedLinks.map((link) => (
              <div
                key={link.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/[0.06] px-2.5 py-2"
              >
                <button
                  type="button"
                  onClick={() => void play(link.url, link.name)}
                  className="flex-1 text-left min-w-0 cursor-pointer group"
                >
                  <div className="text-xs font-medium text-slate-200 group-hover:text-teal-200 truncate">
                    {link.name}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {link.listId ? 'YouTube playlist' : 'Single track'} · {link.url}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteLink(link.id)}
                  title="Delete saved link"
                  aria-label={`Delete ${link.name}`}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
          <Radio className="w-3 h-3 text-teal-300" />
          Curated Focus Presets
        </div>
        <div className="space-y-1.5">
          {CURATED_YOUTUBE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => void play(preset.url, preset.name)}
              className="w-full flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] hover:border-teal-400/25 px-3 py-2 text-left transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-200 truncate">{preset.name}</div>
                <div className="text-[10px] text-slate-400 truncate">{preset.subtitle}</div>
              </div>
              <Play className="w-3.5 h-3.5 text-teal-300 shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
