import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CloudOff,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { MAX_PLAYLIST_NAME_LENGTH } from '../../audio/musicPreferences';
import { MusicEngineSnapshot } from '../../audio/MusicEngine';
import { NewTrackInput } from '../../audio/playlistOps';
import { parseYouTubeUrl } from '../../audio/providers/YouTubeProvider';
import {
  fetchVideoMeta,
  fetchYouTubePlaylistItems,
  friendlyYouTubeError,
  isYouTubeSearchConfigured,
} from '../../audio/youtubeSearch';
import { PlaylistActions, SaveStatus } from '../../hooks/useMusicPreferences';
import { CustomPlaylist } from '../../types';

interface PlaylistLibraryPanelProps {
  playlists: CustomPlaylist[];
  actions: PlaylistActions;
  snapshot: MusicEngineSnapshot;
  saveStatus: SaveStatus;
  onRetrySave: () => void;
  onPlayPlaylist: (playlist: CustomPlaylist, startIndex: number) => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

const SAVE_LABEL: Partial<Record<SaveStatus, string>> = {
  saving: 'Saving…',
  saved: 'Saved to cloud',
  retrying: 'Connection issue — retrying…',
  error: "Couldn't save",
};

const SaveStatusPill: React.FC<{ status: SaveStatus; onRetry: () => void }> = ({ status, onRetry }) => {
  const label = SAVE_LABEL[status];
  if (!label) return null;
  const tone =
    status === 'error'
      ? 'text-rose-300'
      : status === 'retrying'
      ? 'text-amber-300'
      : 'text-slate-500';
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] ${tone}`} aria-live="polite">
      {status === 'saving' || status === 'retrying' ? (
        <Loader2 className="w-3 h-3 animate-spin" />
      ) : status === 'error' ? (
        <CloudOff className="w-3 h-3" />
      ) : (
        <Check className="w-3 h-3" />
      )}
      {label}
      {status === 'error' && (
        <button type="button" onClick={onRetry} className="font-medium text-teal-300 hover:text-teal-200 cursor-pointer">
          Retry
        </button>
      )}
    </span>
  );
};

const iconBtn =
  'p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.07] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent';

export const PlaylistLibraryPanel: React.FC<PlaylistLibraryPanelProps> = ({
  playlists,
  actions,
  snapshot,
  saveStatus,
  onRetrySave,
  onPlayPlaylist,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const selected = playlists.find((p) => p.id === selectedId) ?? null;
  const isActiveSource = (p: CustomPlaylist) =>
    snapshot.activeProvider === 'youtube' && snapshot.queue.sourceId === p.id;

  const openPlaylist = (id: string) => {
    setSelectedId(id);
    setRenaming(false);
    setConfirmDelete(false);
    setUrlInput('');
    setAddError(null);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = actions.create(newName);
    if (!res.ok) {
      setCreateError(res.error);
      return;
    }
    setNewName('');
    setCreateError(null);
    if (res.playlistId) openPlaylist(res.playlistId);
  };

  const handleRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const res = actions.rename(selected.id, renameValue);
    if (!res.ok) {
      onNotify('error', res.error);
      return;
    }
    setRenaming(false);
  };

  const handleDelete = () => {
    if (!selected) return;
    const name = selected.name;
    const res = actions.remove(selected.id);
    if (!res.ok) {
      onNotify('error', res.error);
      return;
    }
    setSelectedId(null);
    setConfirmDelete(false);
    onNotify('success', `Deleted “${name}”.`);
  };

  const handleAddFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || adding) return;
    const parsed = parseYouTubeUrl(urlInput);
    if (!parsed) {
      setAddError('Paste a valid YouTube or YouTube Music link.');
      return;
    }
    const playlistId = selected.id;
    setAdding(true);
    setAddError(null);
    try {
      let inputs: NewTrackInput[];
      if (parsed.listId && !parsed.videoId) {
        if (!isYouTubeSearchConfigured()) {
          setAddError(
            'Importing a whole YouTube playlist needs the YouTube API key. Paste individual video links instead.'
          );
          return;
        }
        const items = await fetchYouTubePlaylistItems(parsed.listId);
        if (items.length === 0) {
          setAddError('That YouTube playlist has no playable videos.');
          return;
        }
        inputs = items.map((i) => ({ videoId: i.videoId, title: i.title, channel: i.channel }));
      } else if (parsed.videoId) {
        const meta = await fetchVideoMeta(parsed.videoId);
        inputs = [{ videoId: meta.videoId, title: meta.title, channel: meta.channel }];
      } else {
        setAddError('Paste a valid YouTube or YouTube Music link.');
        return;
      }

      const res = actions.addTracks(playlistId, inputs);
      if (!res.ok) {
        setAddError(res.error);
        return;
      }
      setUrlInput('');
      if ((res.added ?? 0) > 1 || (res.skipped ?? 0) > 0) {
        onNotify(
          res.skipped ? 'info' : 'success',
          `Added ${res.added} track${res.added === 1 ? '' : 's'}${
            res.skipped ? ` (${res.skipped} skipped — playlist limit reached)` : ''
          }.`
        );
      }
    } catch (err) {
      setAddError(friendlyYouTubeError(err));
    } finally {
      setAdding(false);
    }
  };

  // --- Detail view -------------------------------------------------------------------

  if (selected) {
    const active = isActiveSource(selected);
    return (
      <div className="space-y-3">
        {/* Sticky header: name, actions and the add-link box stay on top while the track list
            scrolls (the negative margins span the drawer's padding so nothing shows through) */}
        <div className="sticky top-0 z-10 -mx-3.5 -mt-1 px-3.5 pt-1 pb-2.5 space-y-2 bg-[#081720] border-b border-white/[0.06] shadow-[0_8px_12px_-10px_rgba(0,0,0,0.7)]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className={iconBtn}
            aria-label="Back to playlists"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>

          {renaming ? (
            <form onSubmit={handleRename} className="flex-1 min-w-0 flex items-center gap-1">
              <input
                autoFocus
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenaming(false);
                }}
                maxLength={MAX_PLAYLIST_NAME_LENGTH}
                aria-label="Playlist name"
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-black/35 border border-white/[0.1] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100"
              />
              <button type="submit" className={iconBtn} aria-label="Save name">
                <Check className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setRenaming(false)} className={iconBtn} aria-label="Cancel rename">
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-100 truncate">{selected.name}</div>
                <div className="text-[10px] text-slate-500">
                  {selected.tracks.length} track{selected.tracks.length === 1 ? '' : 's'}
                  {active && ' · Now playing'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRenameValue(selected.name);
                  setRenaming(true);
                  setConfirmDelete(false);
                }}
                className={iconBtn}
                title="Rename playlist"
                aria-label="Rename playlist"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className={`${iconBtn} hover:text-rose-300`}
                title="Delete playlist"
                aria-label="Delete playlist"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={selected.tracks.length === 0}
                onClick={() => onPlayPlaylist(selected, 0)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-[11px] font-medium text-teal-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Play className="w-3 h-3" />
                Play
              </button>
            </>
          )}
        </div>

        {confirmDelete && (
          <div role="alertdialog" aria-label="Confirm delete" className="rounded-xl bg-rose-500/10 border border-rose-400/30 p-2.5 text-[11px] text-rose-100">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-300" />
              <div className="flex-1">
                Delete “{selected.name}” and its {selected.tracks.length} track
                {selected.tracks.length === 1 ? '' : 's'}? This can’t be undone.
              </div>
            </div>
            <div className="mt-2 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 font-medium cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleAddFromUrl} className="space-y-1">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setAddError(null);
              }}
              placeholder="Paste a YouTube / YT Music link to add"
              aria-label="YouTube link to add"
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-black/35 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-[11px] text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={adding || !urlInput.trim()}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-[11px] font-medium text-slate-100 cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {adding ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
              Add
            </button>
          </div>
          {addError && <div className="text-[10px] text-rose-300">{addError}</div>}
        </form>
        </div>

        {selected.tracks.length === 0 ? (
          <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/[0.1] px-3 py-5 text-center text-[11px] text-slate-400">
            This playlist is empty. Paste a link above, or use{' '}
            <span className="text-slate-200">Add</span> on a search result.
          </div>
        ) : (
          <ol className="space-y-1">
            {selected.tracks.map((track, idx) => {
              const playing = active && snapshot.queue.currentKey === track.id;
              return (
                <li
                  key={track.id}
                  className={`flex items-center gap-2 rounded-xl border p-1.5 ${
                    playing
                      ? 'bg-teal-400/[0.08] border-teal-400/30'
                      : 'bg-white/[0.03] border-white/[0.06]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPlayPlaylist(selected, idx)}
                    className="relative shrink-0 group cursor-pointer"
                    aria-label={`Play ${track.title}`}
                  >
                    <img
                      src={track.thumbnail}
                      alt=""
                      loading="lazy"
                      className="w-12 h-7 rounded-md object-cover bg-black/40"
                    />
                    <span className="absolute inset-0 rounded-md bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Play className="w-3 h-3 text-white" />
                    </span>
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`text-[11px] font-medium truncate ${playing ? 'text-teal-100' : 'text-slate-200'}`} title={track.title}>
                      {track.title}
                    </div>
                    {track.channel && <div className="text-[10px] text-slate-500 truncate">{track.channel}</div>}
                  </div>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => actions.moveTrack(selected.id, track.id, -1)}
                    className={iconBtn}
                    aria-label="Move up"
                    title="Move up"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === selected.tracks.length - 1}
                    onClick={() => actions.moveTrack(selected.id, track.id, 1)}
                    className={iconBtn}
                    aria-label="Move down"
                    title="Move down"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.removeTrack(selected.id, track.id)}
                    className={`${iconBtn} hover:text-rose-300`}
                    aria-label={`Remove ${track.title}`}
                    title="Remove from playlist"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex justify-end">
          <SaveStatusPill status={saveStatus} onRetry={onRetrySave} />
        </div>
      </div>
    );
  }

  // --- Library list view ---------------------------------------------------------------

  return (
    <div className="space-y-3">
      <form onSubmit={handleCreate} className="space-y-1">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              setCreateError(null);
            }}
            maxLength={MAX_PLAYLIST_NAME_LENGTH}
            placeholder="New playlist (e.g. Deep Work)"
            aria-label="New playlist name"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="flex items-center gap-1 px-3 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            Create
          </button>
        </div>
        {createError && <div className="text-[10px] text-rose-300">{createError}</div>}
      </form>

      {playlists.length === 0 ? (
        <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/[0.1] px-3 py-5 text-center text-[11px] text-slate-400 leading-relaxed">
          No playlists yet. Create one above, then add videos from Search or by pasting links.
        </div>
      ) : (
        <ul className="space-y-1.5">
          {playlists.map((p) => {
            const active = isActiveSource(p);
            return (
              <li
                key={p.id}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${
                  active ? 'bg-teal-400/[0.08] border-teal-400/30' : 'bg-white/[0.04] border-white/[0.06]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openPlaylist(p.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer group"
                >
                  <div className="text-xs font-medium text-slate-200 group-hover:text-teal-200 truncate">
                    {p.name}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {p.tracks.length} track{p.tracks.length === 1 ? '' : 's'}
                    {active && ' · Now playing'}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={p.tracks.length === 0}
                  onClick={() => onPlayPlaylist(p, 0)}
                  title={p.tracks.length === 0 ? 'Add tracks first' : `Play ${p.name}`}
                  aria-label={`Play ${p.name}`}
                  className="p-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-teal-100 cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Play className="w-3 h-3" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex justify-end">
        <SaveStatusPill status={saveStatus} onRetry={onRetrySave} />
      </div>
    </div>
  );
};
