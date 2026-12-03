import { useState } from 'react';
import { SignInIcon, XIcon } from '@primer/octicons-react';
import {
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  type User,
} from '../lib/firebaseClient';

interface SignInDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (user: User) => void;
}

function formatAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : 'Authentication failed.';
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Sign-in cancelled: Google popup was closed.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Auth. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (
    msg.includes('auth/user-not-found') ||
    msg.includes('auth/wrong-password') ||
    msg.includes('auth/invalid-credential')
  ) {
    return 'Invalid email or password. Please check your credentials.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'This email is already registered. Switch to Sign In instead.';
  }
  return msg;
}

export function SignInDialog({ open, onClose, onSuccess }: SignInDialogProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const user = await signInWithGoogle();
      onSuccess?.(user);
      onClose();
    } catch (err: unknown) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const user =
        mode === 'signup'
          ? await signUpWithEmail(cleanEmail, password, displayName)
          : await signInWithEmail(cleanEmail, password);
      onSuccess?.(user);
      onClose();
    } catch (err: unknown) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1F1916]/30 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="mm-glass-card w-full max-w-md rounded-2xl p-6 sm:p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 id="signin-dialog-title" className="font-heading text-xl font-bold text-[#1F1916]">
              {mode === 'signin' ? 'Sign in to Mint Market' : 'Create Collector Account'}
            </h2>
            <p className="font-body text-xs text-[#4B4039] mt-1">
              Connect via Google OAuth or your verified collector email
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close sign in dialog"
            className="w-9 h-9 rounded-xl mm-glass-mint text-[#1F1916] flex items-center justify-center cursor-pointer hover:bg-[#98E2C6]/50 transition-colors"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full py-3 px-4 rounded-xl mm-glass-mint border border-[#FFF8EE]/60 text-[#1F1916] font-heading text-xs font-semibold flex items-center justify-center gap-3 cursor-pointer hover:bg-[#98E2C6]/60 transition-all shadow-sm mb-4"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="flex items-center gap-3 my-4">
          <div className="flex-1 h-px bg-[#1F1916]/15" />
          <span className="font-heading text-[10px] text-[#6C5E54] uppercase tracking-wider">
            or with email
          </span>
          <div className="flex-1 h-px bg-[#1F1916]/15" />
        </div>

        {/* Email & Password Form */}
        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="display-name"
                className="block font-heading text-xs font-medium text-[#1F1916] mb-1"
              >
                Collector Name / Handle
              </label>
              <input
                id="display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Kuroda Studio"
                disabled={loading}
                className="w-full px-4 py-2.5 rounded-xl bg-[#E8D8C3]/55 border border-[#1F1916]/16 font-body text-sm text-[#1F1916] placeholder:text-[#6C5E54]/60 focus:outline-2 focus:outline-[#D81B80]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block font-heading text-xs font-medium text-[#1F1916] mb-1"
            >
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              required
              disabled={loading}
              className="w-full px-4 py-2.5 rounded-xl bg-[#E8D8C3]/55 border border-[#1F1916]/16 font-body text-sm text-[#1F1916] placeholder:text-[#6C5E54]/60 focus:outline-2 focus:outline-[#D81B80]"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block font-heading text-xs font-medium text-[#1F1916] mb-1"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              required
              disabled={loading}
              className="w-full px-4 py-2.5 rounded-xl bg-[#E8D8C3]/55 border border-[#1F1916]/16 font-body text-sm text-[#1F1916] placeholder:text-[#6C5E54]/60 focus:outline-2 focus:outline-[#D81B80]"
            />
          </div>

          {error && (
            <div
              className="p-3 rounded-xl bg-[#D81B80]/10 border border-[#D81B80]/25 text-[#D81B80] font-body text-xs font-medium"
              role="alert"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setError('');
              }}
              className="font-body text-xs text-[#4B4039] hover:text-[#D81B80] transition-colors cursor-pointer text-left"
            >
              {mode === 'signin'
                ? "Don't have an account? Sign up"
                : 'Already have an account? Sign in'}
            </button>

            <button
              type="submit"
              disabled={loading}
              className="relative overflow-hidden inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-md hover:opacity-95 disabled:opacity-60 transition-opacity"
            >
              <SignInIcon size={14} />
              <span>
                {loading ? 'Authenticating...' : mode === 'signin' ? 'Sign In' : 'Sign Up'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
