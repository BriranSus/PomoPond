import React, { useEffect, useRef, useState } from 'react';
import { ListPlus, Plus } from 'lucide-react';
import { MAX_PLAYLIST_NAME_LENGTH } from '../../audio/musicPreferences';
import { CustomPlaylist } from '../../types';

interface AddToPlaylistMenuProps {
  playlists: CustomPlaylist[];
  /** Adds to an existing playlist; returns an error message or null on success */
  onAdd: (playlistId: string) => string | null;
  /** Creates a playlist and adds to it; returns an error message or null on success */
  onCreateAndAdd: (name: string) => string | null;
  disabled?: boolean;
}

/** "+ Add to Playlist" button with a small popover to pick (or create) a playlist. */
export const AddToPlaylistMenu: React.FC<AddToPlaylistMenuProps> = ({
  playlists,
  onAdd,
  onCreateAndAdd,
  disabled,
}) => {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    setNewName('');
    setError(null);
  };

  const handlePick = (playlistId: string) => {
    const err = onAdd(playlistId);
    if (err) setError(err);
    else close();
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onCreateAndAdd(newName);
    if (err) setError(err);
    else close();
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setError(null);
          setOpen((o) => !o);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Add to playlist"
        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[10px] font-medium text-slate-300 hover:text-slate-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <ListPlus className="w-3 h-3" />
        <span className="whitespace-nowrap">+ Add to Playlist</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1 z-50 w-56 rounded-xl bg-[#0a1c26] border border-white/[0.12] shadow-2xl shadow-black/60 p-1.5 text-[11px]"
        >
          <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-slate-500">
            Add to playlist
          </div>
          <div className="max-h-40 overflow-y-auto">
            {playlists.length === 0 ? (
              <div className="px-2 py-1.5 text-slate-500">No playlists yet — create one below.</div>
            ) : (
              playlists.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handlePick(p.id)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-slate-200 hover:bg-white/[0.07] cursor-pointer"
                >
                  <span className="truncate">{p.name}</span>
                  <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                    {p.tracks.length}
                  </span>
                </button>
              ))
            )}
          </div>
          <form onSubmit={handleCreate} className="mt-1 pt-1.5 border-t border-white/[0.07] flex items-center gap-1">
            <input
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setError(null);
              }}
              maxLength={MAX_PLAYLIST_NAME_LENGTH}
              placeholder="New playlist name"
              aria-label="New playlist name"
              className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-black/35 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-[11px] text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="submit"
              title="Create playlist and add"
              className="p-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-teal-100 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </form>
          {error && <div className="mt-1 px-2 text-[10px] text-rose-300">{error}</div>}
        </div>
      )}
    </div>
  );
};
