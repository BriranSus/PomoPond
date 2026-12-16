import React, { useEffect } from 'react';
import { AlertCircle, LogIn, LogOut, ScrollText, UserPlus } from 'lucide-react';
import { APP_VERSION, PATCH_NOTES } from '../data/patchNotes';
import { isSupabaseConfigured } from '../lib/supabase';
import { UserProfile } from '../types';
import { AuthModalMode } from './AuthModal';
import { UserAvatar } from './UserAvatar';

const LATEST_PATCH_NOTE = PATCH_NOTES[0];

interface TitleScreenProps {
  isAuthenticated: boolean;
  authLoading: boolean;
  profile: UserProfile | null;
  fallbackEmail?: string;
  isExiting: boolean;
  onOpenAuth: (mode: AuthModalMode) => void;
  onClickToStart: () => void;
  onSignOut: () => void;
  /** Opens the patch notes history */
  onOpenPatchNotes: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  isAuthenticated,
  authLoading,
  profile,
  fallbackEmail,
  isExiting,
  onOpenAuth,
  onClickToStart,
  onSignOut,
  onOpenPatchNotes,
}) => {
  const displayName =
    profile?.display_name ||
    (fallbackEmail ? fallbackEmail.split('@')[0] : 'Angler');

  // Game-style intro: once signed in, any click (or Enter / Space) on the screen starts.
  const canStart = isAuthenticated && !authLoading && !isExiting;

  useEffect(() => {
    if (!canStart) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target as HTMLElement | null;
      // Let focused buttons/links (e.g. Sign Out) handle their own keys
      if (target && target.closest('button, a, input, textarea, select')) return;
      e.preventDefault();
      onClickToStart();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canStart, onClickToStart]);

  return (
    <div
      onClick={canStart ? onClickToStart : undefined}
      aria-label={canStart ? 'Click anywhere to start' : undefined}
      className={`fixed inset-0 z-30 flex items-center justify-center p-6 transition-all duration-[800ms] ease-out ${
        isExiting
          ? 'opacity-0 scale-105 pointer-events-none'
          : 'opacity-100 scale-100'
      } ${canStart ? 'cursor-pointer select-none' : ''}`}
    >
      {/* Soft radial vignette to keep focus calm and legible */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#061117]/55 via-[#07151d]/40 to-[#050d12]/75" />

      <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#081720]/75 backdrop-blur-xl border border-white/[0.09] shadow-2xl shadow-black/50 p-8 text-center">
        {/* Emblem */}
        <div className="mx-auto w-16 h-16 rounded-2xl bg-[#0b212c] border border-teal-400/25 shadow-lg shadow-teal-950/50 flex items-center justify-center mb-5">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt="PomoPond"
            className="w-11 h-11 rounded-xl"
          />
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-slate-50">
          PomoPond
        </h1>
        <p className="text-xs text-slate-400 mt-1.5 tracking-wide">
          Calm Focus Workspace · Ambient Deep-Water Aquarium
        </p>

        {!isSupabaseConfigured && (
          <div className="mt-5 rounded-xl bg-amber-400/10 border border-amber-400/30 p-3 text-left text-[11px] text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <div>
              <div className="font-medium">Supabase not configured</div>
              <div className="text-amber-200/80 mt-0.5">
                Add <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> to{' '}
                <code className="font-mono">.env</code> and run{' '}
                <code className="font-mono">supabase/schema.sql</code>.
              </div>
            </div>
          </div>
        )}

        <div className="mt-7">
          {authLoading ? (
            <div className="py-4 text-xs text-slate-400 animate-pulse">
              Connecting to cloud pond...
            </div>
          ) : isAuthenticated ? (
            <div className="space-y-4">
              {/* Authenticated greeting */}
              <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.07]">
                <UserAvatar
                  avatarUrl={profile?.avatar_url}
                  displayName={displayName}
                  size="sm"
                />
                <span className="text-xs text-slate-200">
                  Welcome back,{' '}
                  <span className="font-semibold text-teal-200">
                    {displayName}
                  </span>
                </span>
              </div>

              <div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSignOut();
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-50 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Register Account
              </button>

              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Log In
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 space-y-2 text-[10px] text-slate-500">
          {/* Version + headline come from package.json and the newest patch note */}
          <div>
            Beta v{APP_VERSION}
            {LATEST_PATCH_NOTE?.version === APP_VERSION && LATEST_PATCH_NOTE.title
              ? ` · ${LATEST_PATCH_NOTE.title}`
              : ''}
          </div>
          <div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPatchNotes();
              }}
              onKeyDown={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11px] text-teal-200/90 hover:text-teal-100 transition-colors cursor-pointer"
            >
              <ScrollText className="w-3 h-3" />
              What&apos;s New · Patch Notes
            </button>
          </div>
          <div className="flex items-center justify-center gap-3 text-slate-400">
            <a
              href={`${import.meta.env.BASE_URL}privacy.html`}
              onClick={(e) => e.stopPropagation()}
              className="hover:text-teal-300 underline-offset-2 hover:underline transition-colors"
            >
              Privacy Policy
            </a>
            <span className="text-slate-600">·</span>
            <a
              href={`${import.meta.env.BASE_URL}terms.html`}
              onClick={(e) => e.stopPropagation()}
              className="hover:text-teal-300 underline-offset-2 hover:underline transition-colors"
            >
              Terms of Service
            </a>
          </div>
        </div>
      </div>

      {/* Floating "Click anywhere to start" prompt (game title screen style) */}
      {canStart && (
        <div className="pointer-events-none absolute bottom-[12vh] left-0 right-0 z-10 flex justify-center">
          <span className="text-sm sm:text-base font-medium tracking-[0.25em] uppercase text-teal-100/90 drop-shadow-[0_0_12px_rgba(45,212,191,0.45)] animate-pulse">
            Click anywhere to start
          </span>
        </div>
      )}
    </div>
  );
};
