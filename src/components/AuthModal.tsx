import React, { useState } from 'react';
import { Loader2, Lock, Mail, User, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type AuthModalMode = 'login' | 'register';

interface AuthModalProps {
  mode: AuthModalMode;
  onSwitchMode: (mode: AuthModalMode) => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  mode,
  onSwitchMode,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setError(
        'Supabase credentials are missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to your .env file.'
      );
      return;
    }
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      if (mode === 'register') {
        const cleanName = displayName.trim();
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: cleanName ? { full_name: cleanName } : undefined,
            emailRedirectTo: new URL(
              import.meta.env.BASE_URL,
              window.location.origin
            ).href,
          },
        });
        if (signUpError) {
          setError(signUpError.message);
        } else if (!data.session) {
          setInfoMessage(
            'Account created! Please check your email inbox to confirm your address before signing in.'
          );
        } else {
          onClose();
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          setError(signInError.message);
        } else {
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!isSupabaseConfigured) {
      setError('Supabase credentials are missing. Configure .env first.');
      return;
    }
    setError(null);
    setGoogleLoading(true);
    try {
      const redirectTo = new URL(
        import.meta.env.BASE_URL,
        window.location.origin
      ).href;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (oauthError) {
        setError(oauthError.message);
        setGoogleLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setGoogleLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm rounded-2xl bg-[#0a1a23]/95 border border-white/[0.1] shadow-2xl p-6 text-slate-100"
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

        {/* Mode Toggle */}
        <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] p-1 border border-white/[0.06] mb-5 mr-7">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setInfoMessage(null);
              onSwitchMode('login');
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-teal-400/20 text-teal-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setInfoMessage(null);
              onSwitchMode('register');
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-teal-400/20 text-teal-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Register
          </button>
        </div>

        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-100">
            {mode === 'login' ? 'Welcome back to PomoPond' : 'Create your PomoPond account'}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {mode === 'login'
              ? 'Sign in to sync your aquarium, eggs, and focus stats.'
              : 'Save your aquarium to the cloud and connect with friends.'}
          </p>
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading || loading}
          className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-medium text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
        >
          {googleLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
            </svg>
          )}
          Continue with Google
        </button>

        <div className="flex items-center gap-3 my-4">
          <div className="flex-1 h-px bg-white/[0.08]" />
          <span className="text-[10px] uppercase tracking-wider text-slate-500">
            or email
          </span>
          <div className="flex-1 h-px bg-white/[0.08]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Display Name
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional display name"
                  maxLength={32}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/30 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-600"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/30 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 characters"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/30 border border-white/[0.08] focus:border-teal-400/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-600"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-[11px] text-rose-200 leading-relaxed">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="rounded-xl bg-teal-500/10 border border-teal-400/30 px-3 py-2 text-[11px] text-teal-200 leading-relaxed">
              {infoMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-teal-500/25 hover:bg-teal-500/35 border border-teal-400/40 text-xs font-medium text-teal-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
};
