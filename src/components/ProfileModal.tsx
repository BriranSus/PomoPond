import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  X,
} from 'lucide-react';
import { FISH_SPECIES } from '../data/species';
import { supabase } from '../lib/supabase';
import { FishdexEntry, RARITY_ORDER, UserProfile } from '../types';
import { isFishAvatarUnlocked, toFishAvatarUrl } from '../utils/fishAvatar';
import { FishAvatarBadge, formatFocusHours, UserAvatar } from './UserAvatar';

interface ProfileModalProps {
  profile: UserProfile;
  /** Discovered species unlock matching fish avatars (Shiny variants need hasShiny) */
  fishdex: Record<string, FishdexEntry>;
  email?: string;
  onProfileUpdated: (updated: UserProfile) => void;
  onSignOut: () => void;
  onClose: () => void;
}

interface FishAvatarOption {
  url: string;
  speciesName: string;
  shiny: boolean;
}

function avatarErrorMessage(message: string): string {
  if (message.includes('Fish avatar is locked')) {
    return 'Discover that fish (or its Shiny) before using it as your avatar.';
  }
  if (message.includes('Invalid fish avatar')) return 'That fish avatar is not available.';
  return message;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  fishdex,
  email,
  onProfileUpdated,
  onSignOut,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [savingName, setSavingName] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingAvatarUrl, setSavingAvatarUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fishAvatarOptions = useMemo<FishAvatarOption[]>(() => {
    const options: FishAvatarOption[] = [];
    const ordered = [...FISH_SPECIES].sort(
      (a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity)
    );
    for (const species of ordered) {
      if (!isFishAvatarUnlocked(fishdex, species.id, false)) continue;
      options.push({ url: toFishAvatarUrl(species.id, false), speciesName: species.name, shiny: false });
      if (isFishAvatarUnlocked(fishdex, species.id, true)) {
        options.push({ url: toFishAvatarUrl(species.id, true), speciesName: species.name, shiny: true });
      }
    }
    return options;
  }, [fishdex]);

  const unlockedSpeciesCount = FISH_SPECIES.filter((s) => fishdex[s.id]?.discovered).length;

  const handleSelectFishAvatar = async (url: string) => {
    if (url === profile.avatar_url || savingAvatarUrl) return;
    setError(null);
    setSavingAvatarUrl(url);
    try {
      const { data, error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: url })
        .eq('id', profile.id)
        .select('*')
        .single();
      if (updateError) {
        setError(avatarErrorMessage(updateError.message));
      } else if (data) {
        onProfileUpdated(data as UserProfile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update avatar.');
    } finally {
      setSavingAvatarUrl(null);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError('Display name cannot be empty.');
      return;
    }
    setError(null);
    setSavingName(true);
    setSavedNotice(false);

    try {
      const { data, error: updateError } = await supabase
        .from('profiles')
        .update({ display_name: trimmed })
        .eq('id', profile.id)
        .select('*')
        .single();

      if (updateError) {
        setError(updateError.message);
      } else if (data) {
        onProfileUpdated(data as UserProfile);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2500);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingName(false);
    }
  };

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP, etc.).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Image must be smaller than 2 MB.');
      return;
    }

    setError(null);
    setUploadingAvatar(true);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
      const filePath = `${profile.id}/avatar-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true,
        });

      if (uploadError) {
        setError(uploadError.message);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      const publicUrl = publicUrlData.publicUrl;

      const { data: updated, error: profileErr } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', profile.id)
        .select('*')
        .single();

      if (profileErr) {
        setError(profileErr.message);
      } else if (updated) {
        onProfileUpdated(updated as UserProfile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Avatar upload failed.');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0a1a23]/95 border border-white/[0.1] shadow-2xl p-6 text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 className="text-base font-semibold text-slate-100 mb-4">
          Profile &amp; Focus Stats
        </h2>

        {/* Avatar Section */}
        <div className="flex items-center gap-4 mb-5">
          <div className="relative group">
            <UserAvatar
              avatarUrl={profile.avatar_url}
              displayName={profile.display_name}
              size="lg"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              title="Upload profile picture"
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#0d222e] hover:bg-teal-500/30 border border-teal-400/35 flex items-center justify-center text-teal-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              {uploadingAvatar ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarFileChange}
              className="hidden"
            />
          </div>

          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-100 truncate">
              {profile.display_name}
            </div>
            {email && (
              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                {email}
              </div>
            )}
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="mt-1.5 text-[11px] text-teal-300/90 hover:text-teal-200 cursor-pointer disabled:opacity-50"
            >
              {uploadingAvatar ? 'Uploading photo...' : 'Change picture'}
            </button>
          </div>
        </div>

        {/* Unlocked Fish Avatars */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-slate-300">Unlocked Fish Avatars</span>
            <span className="text-[10px] text-slate-500 tabular-nums">
              {unlockedSpeciesCount} / {FISH_SPECIES.length} species
            </span>
          </div>
          {fishAvatarOptions.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Hatch fish to unlock them as profile pictures.
            </p>
          ) : (
            <div className="grid grid-cols-6 gap-2 max-h-[132px] overflow-y-auto pr-1 py-0.5">
              {fishAvatarOptions.map((opt) => {
                const selected = profile.avatar_url === opt.url;
                const saving = savingAvatarUrl === opt.url;
                const label = opt.shiny ? `Shiny ${opt.speciesName}` : opt.speciesName;
                return (
                  <button
                    key={opt.url}
                    type="button"
                    onClick={() => void handleSelectFishAvatar(opt.url)}
                    disabled={Boolean(savingAvatarUrl)}
                    title={label}
                    aria-label={`Use ${label} as profile picture`}
                    aria-pressed={selected}
                    className={`relative flex items-center justify-center rounded-full p-0.5 transition-all cursor-pointer disabled:cursor-wait ${
                      selected
                        ? 'ring-2 ring-teal-300/80'
                        : 'ring-1 ring-transparent hover:ring-white/25'
                    }`}
                  >
                    <FishAvatarBadge avatarUrl={opt.url} size="md" title={label} />
                    {opt.shiny && (
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1 rounded bg-[#0a1a23] border border-fuchsia-300/40 text-[7px] font-semibold tracking-wider text-fuchsia-200">
                        SHINY
                      </span>
                    )}
                    {saving && (
                      <span className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-200" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <p className="mt-2 text-[10px] text-slate-500">
            Or use the camera button above to upload your own picture.
          </p>
        </div>

        {/* Focus Statistics */}
        <div className="grid grid-cols-2 gap-2.5 mb-5">
          <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Clock className="w-3.5 h-3.5 text-teal-300/80" />
              Total Focus Time
            </div>
            <div className="text-base font-semibold text-slate-100 mt-1 tabular-nums">
              {formatFocusHours(profile.total_focus_minutes)}
            </div>
          </div>

          <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300/80" />
              Sessions Done
            </div>
            <div className="text-base font-semibold text-slate-100 mt-1 tabular-nums">
              {profile.total_sessions_completed.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Edit Display Name */}
        <form onSubmit={handleSaveName} className="space-y-2.5">
          <label className="block text-[11px] text-slate-400">
            Display Name
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={32}
              className="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100"
            />
            <button
              type="submit"
              disabled={savingName || displayName.trim() === profile.display_name}
              className="px-3.5 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              {savingName ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : savedNotice ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" />
              ) : null}
              {savedNotice ? 'Saved' : 'Save'}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-3 rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-[11px] text-rose-200">
            {error}
          </div>
        )}

        {/* Footer Sign Out */}
        <div className="mt-5 pt-4 border-t border-white/[0.07] flex items-center justify-between">
          <span className="text-[11px] text-slate-500">Cloud synced</span>
          <button
            type="button"
            onClick={onSignOut}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-400/30 text-xs text-slate-300 hover:text-rose-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
