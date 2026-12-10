import { useCallback, useEffect, useRef, useState } from 'react';
import { musicEngine } from '../audio/MusicEngine';
import { DEFAULT_MUSIC_PREFERENCES } from '../audio/musicPreferences';
import {
  addTracks,
  createPlaylist,
  deletePlaylist,
  moveTrack,
  NewTrackInput,
  PlaylistOpResult,
  playlistToQueue,
  removeTrack,
  renamePlaylist,
} from '../audio/playlistOps';
import { saveMusicPreferencesToCloud } from '../utils/cloudSave';
import {
  CustomPlaylist,
  LoopMode,
  MusicPreferences,
  MusicProvider,
  SavedYouTubePlaylist,
} from '../types';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'retrying' | 'error';
/** Whether the signed-in user's cloud library has been loaded (cloud writes are blocked until then). */
export type LibraryStatus = 'loading' | 'ready' | 'failed';

const LIBRARY_NOT_READY_ERROR =
  "Your music library hasn't loaded yet — please wait a moment and try again.";

const VOLUME_SAVE_DEBOUNCE_MS = 700;
const MAX_AUTO_RETRIES = 3;

export interface PlaylistActions {
  create: (name: string) => PlaylistOpResult & { playlistId?: string };
  rename: (playlistId: string, name: string) => PlaylistOpResult;
  remove: (playlistId: string) => PlaylistOpResult;
  addTracks: (playlistId: string, tracks: NewTrackInput[]) => PlaylistOpResult;
  removeTrack: (playlistId: string, trackId: string) => PlaylistOpResult;
  moveTrack: (playlistId: string, trackId: string, delta: number) => PlaylistOpResult;
}

/**
 * Owns the signed-in user's music preferences + custom playlist library and keeps them in
 * sync with Supabase (user_settings) and the MusicEngine.
 *
 * Saves are serialized: only one request is in flight, and the newest state always wins, so
 * rapid edits can never be written out of order. Failed saves retry with backoff and then
 * surface an error status the UI can offer to retry.
 */
export function useMusicPreferences(userId: string | null) {
  const [prefs, setPrefs] = useState<MusicPreferences>(DEFAULT_MUSIC_PREFERENCES);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [libraryStatus, setLibraryStatus] = useState<LibraryStatus>('loading');

  const prefsRef = useRef<MusicPreferences>(prefs);
  const userIdRef = useRef<string | null>(userId);
  const pendingRef = useRef<MusicPreferences | null>(null);
  const inFlightRef = useRef(false);
  const attemptsRef = useRef(0);
  const debounceRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  // Cloud writes are only allowed once the user's real library has been loaded; otherwise an
  // edit made after a failed / pending read would overwrite their playlists with defaults.
  const cloudReadyRef = useRef(false);

  userIdRef.current = userId;

  const clearTimers = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const flush = useCallback(async (): Promise<void> => {
    if (inFlightRef.current) return;
    const uid = userIdRef.current;
    const next = pendingRef.current;
    if (!uid || !next) return;

    pendingRef.current = null;
    inFlightRef.current = true;
    setSaveStatus('saving');
    const ok = await saveMusicPreferencesToCloud(uid, next);
    inFlightRef.current = false;

    if (userIdRef.current !== uid) return; // signed out meanwhile

    if (ok) {
      attemptsRef.current = 0;
      if (pendingRef.current) {
        void flush();
      } else {
        setSaveStatus('saved');
      }
      return;
    }

    // Keep the newest state queued for the retry
    if (!pendingRef.current) pendingRef.current = next;
    attemptsRef.current += 1;
    if (attemptsRef.current <= MAX_AUTO_RETRIES) {
      setSaveStatus('retrying');
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        void flush();
      }, 1000 * 2 ** attemptsRef.current);
    } else {
      setSaveStatus('error');
    }
  }, []);

  const persist = useCallback(
    (next: MusicPreferences, immediate: boolean) => {
      prefsRef.current = next;
      setPrefs(next);
      if (!userIdRef.current || !cloudReadyRef.current) return;
      pendingRef.current = next;

      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (immediate) {
        void flush();
      } else {
        debounceRef.current = window.setTimeout(() => {
          debounceRef.current = null;
          void flush();
        }, VOLUME_SAVE_DEBOUNCE_MS);
      }
    },
    [flush]
  );

  const retrySave = useCallback(() => {
    if (!cloudReadyRef.current) return;
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    attemptsRef.current = 0;
    if (!pendingRef.current) pendingRef.current = prefsRef.current;
    void flush();
  }, [flush]);

  /** Loads cloud preferences into state and the engine (call after sign-in). */
  const hydrate = useCallback((loaded: MusicPreferences) => {
    clearTimers();
    pendingRef.current = null;
    attemptsRef.current = 0;
    prefsRef.current = loaded;
    setPrefs(loaded);
    setSaveStatus('idle');
    cloudReadyRef.current = true;
    setLibraryStatus('ready');
    musicEngine.applyPreferences({
      preferredProvider: loaded.preferredProvider,
      masterVolume: loaded.masterVolume,
      fadeDurationMs: loaded.fadeDurationMs,
      smoothFadeEnabled: loaded.smoothFadeEnabled !== false,
      loopMode: loaded.loopMode,
      isShuffled: loaded.isShuffled,
    });
  }, [clearTimers]);

  /** Marks the cloud read as failed: edits stay local-only until a later hydrate succeeds. */
  const markLoadFailed = useCallback(() => {
    if (cloudReadyRef.current) return;
    setLibraryStatus('failed');
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    cloudReadyRef.current = false;
    setLibraryStatus('loading');
    pendingRef.current = null;
    attemptsRef.current = 0;
    prefsRef.current = DEFAULT_MUSIC_PREFERENCES;
    setPrefs(DEFAULT_MUSIC_PREFERENCES);
    setSaveStatus('idle');
  }, [clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  // Warn before closing the tab while an edit is still unsaved
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingRef.current || inFlightRef.current) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // --- simple settings -----------------------------------------------------------

  const setMasterVolume = useCallback(
    (volume: number) => persist({ ...prefsRef.current, masterVolume: volume }, false),
    [persist]
  );

  const setProvider = useCallback(
    (provider: MusicProvider) =>
      persist({ ...prefsRef.current, preferredProvider: provider }, true),
    [persist]
  );

  const setFade = useCallback(
    (enabled: boolean, durationMs: number) => {
      musicEngine.setSmoothFadeEnabled(enabled);
      musicEngine.setFadeDurationMs(durationMs);
      persist(
        { ...prefsRef.current, smoothFadeEnabled: enabled, fadeDurationMs: durationMs },
        true
      );
    },
    [persist]
  );

  const setLoopMode = useCallback(
    (mode: LoopMode) => {
      musicEngine.setLoopMode(mode);
      persist({ ...prefsRef.current, loopMode: mode }, true);
    },
    [persist]
  );

  const setShuffle = useCallback(
    (on: boolean) => {
      musicEngine.setShuffle(on);
      persist({ ...prefsRef.current, isShuffled: on }, true);
    },
    [persist]
  );

  const saveLink = useCallback(
    (link: SavedYouTubePlaylist) =>
      persist(
        {
          ...prefsRef.current,
          savedYoutubePlaylists: [link, ...prefsRef.current.savedYoutubePlaylists],
        },
        true
      ),
    [persist]
  );

  const deleteLink = useCallback(
    (id: string) =>
      persist(
        {
          ...prefsRef.current,
          savedYoutubePlaylists: prefsRef.current.savedYoutubePlaylists.filter(
            (l) => l.id !== id
          ),
        },
        true
      ),
    [persist]
  );

  // --- playlist library ------------------------------------------------------------

  const applyPlaylistOp = useCallback(
    <R extends PlaylistOpResult>(result: R, touchedId?: string): R | PlaylistOpResult => {
      // Never edit a library we haven't loaded: saving it would replace the cloud copy
      if (!cloudReadyRef.current) return { ok: false, error: LIBRARY_NOT_READY_ERROR };
      if (!result.ok) return result;
      persist({ ...prefsRef.current, customPlaylists: result.playlists }, true);
      if (touchedId) {
        const updated: CustomPlaylist | undefined = result.playlists.find(
          (p) => p.id === touchedId
        );
        musicEngine.syncPlaylist(touchedId, updated ? playlistToQueue(updated) : null);
      }
      return result;
    },
    [persist]
  );

  const playlists: PlaylistActions = {
    create: (name) =>
      applyPlaylistOp(createPlaylist(prefsRef.current.customPlaylists, name)) as PlaylistOpResult & {
        playlistId?: string;
      },
    rename: (id, name) =>
      applyPlaylistOp(renamePlaylist(prefsRef.current.customPlaylists, id, name)),
    remove: (id) => applyPlaylistOp(deletePlaylist(prefsRef.current.customPlaylists, id), id),
    addTracks: (id, tracks) =>
      applyPlaylistOp(addTracks(prefsRef.current.customPlaylists, id, tracks), id),
    removeTrack: (id, trackId) =>
      applyPlaylistOp(removeTrack(prefsRef.current.customPlaylists, id, trackId), id),
    moveTrack: (id, trackId, delta) =>
      applyPlaylistOp(moveTrack(prefsRef.current.customPlaylists, id, trackId, delta), id),
  };

  return {
    prefs,
    saveStatus,
    libraryStatus,
    retrySave,
    hydrate,
    markLoadFailed,
    reset,
    setMasterVolume,
    setProvider,
    setFade,
    setLoopMode,
    setShuffle,
    saveLink,
    deleteLink,
    playlists,
  };
}

export type MusicPreferencesController = ReturnType<typeof useMusicPreferences>;
