'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { autoPromptNotificationsOnAuth } from '@/lib/notifications';
import { LabasAppLogo } from '@/components/LabasAppLogo';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const {
    isConfigured,
    signInWithGoogle,
    signInWithApple,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setIsSubmitting(true);

    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        void autoPromptNotificationsOnAuth();
        onClose();
      } else if (mode === 'signup') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setIsSubmitting(false);
          return;
        }
        await signUpWithEmail(email, password, name || undefined);
        void autoPromptNotificationsOnAuth();
        onClose();
      } else if (mode === 'forgot') {
        await sendPasswordReset(email);
        setSuccessMsg('Password reset link sent to your email.');
      }
    } catch (err: unknown) {
      const authErr = err as { code?: string; message?: string };
      const code = authErr?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError('Invalid email or password.');
      } else if (code === 'auth/email-already-in-use') {
        setError('An account with this email already exists.');
      } else if (code === 'auth/invalid-email') {
        setError('Please enter a valid email address.');
      } else if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in window was closed.');
      } else {
        setError(authErr?.message || 'Unable to sign in. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await signInWithGoogle();
      void autoPromptNotificationsOnAuth();
      onClose();
    } catch (err: unknown) {
      const authErr = err as { code?: string; message?: string };
      if (authErr?.code !== 'auth/popup-closed-by-user') {
        setError(authErr?.message || 'Could not sign in with Google.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAppleSignIn = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await signInWithApple();
      void autoPromptNotificationsOnAuth();
      onClose();
    } catch (err: unknown) {
      const authErr = err as { code?: string; message?: string };
      if (
        authErr?.code !== 'auth/popup-closed-by-user' &&
        authErr?.code !== 'auth/cancelled-popup-request'
      ) {
        setError(authErr?.message || 'Could not sign in with Apple.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-[400px] rounded-2xl bg-white p-6 sm:p-8 border border-slate-200/90 shadow-2xl">
        {/* Close Button (44px touch target) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in"
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors duration-150 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Brand Mark & Clean Editorial Header */}
        <div className="mb-6">
          <div className="mb-4">
            <LabasAppLogo size="sm" />
          </div>
          <h2
            id="auth-modal-title"
            className="text-xl font-bold tracking-tight text-slate-900"
          >
            {mode === 'signin' && 'Sign in to LabasApp'}
            {mode === 'signup' && 'Create your account'}
            {mode === 'forgot' && 'Reset your password'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 leading-relaxed">
            {mode === 'signin' && 'Sync your NŠA progress, streaks, and Aistė sessions.'}
            {mode === 'signup' && 'Start learning standard Lithuanian across all devices.'}
            {mode === 'forgot' && 'Enter your email and we will send a reset link.'}
          </p>
        </div>

        {/* Unconfigured Notice */}
        {!isConfigured && (
          <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
            Firebase authentication keys are not configured in <code className="font-mono">.env.local</code>.
          </div>
        )}

        {/* Error & Success Alerts */}
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 border border-rose-200/80">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 border border-emerald-200/80">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* OAuth Providers (44px height, hairline borders) */}
        {mode !== 'forgot' && (
          <>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleAppleSignIn}
                disabled={isSubmitting}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl bg-[#0F172A] px-4 text-sm font-semibold text-white hover:bg-slate-800 active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                </svg>
                <span>Continue with Apple</span>
              </button>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSubmitting}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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
            </div>

            <div className="relative my-5 flex items-center">
              <div className="flex-1 border-t border-slate-200/80" />
              <span className="px-3 text-xs font-medium text-slate-400">or</span>
              <div className="flex-1 border-t border-slate-200/80" />
            </div>
          </>
        )}

        {/* Email & Password Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Name
              </label>
              <input
                type="text"
                required
                placeholder="Jonas"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/15 transition-colors duration-150"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/15 transition-colors duration-150"
            />
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-600/15 transition-colors duration-150"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-1 flex h-11 w-full items-center justify-center rounded-xl bg-[#059669] px-4 text-sm font-semibold text-white hover:bg-emerald-700 active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50"
          >
            {isSubmitting
              ? 'Please wait...'
              : mode === 'signin'
              ? 'Sign in'
              : mode === 'signup'
              ? 'Create account'
              : 'Send reset link'}
          </button>
        </form>

        {/* Footer Mode Switcher & Legal */}
        <div className="mt-5 pt-4 border-t border-slate-100 space-y-3 text-center">
          <div className="text-xs text-slate-500">
            {mode === 'signin' && (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setSuccessMsg(null);
                  }}
                  className="font-semibold text-[#059669] hover:text-emerald-700 transition-colors cursor-pointer"
                >
                  Sign up
                </button>
              </>
            )}

            {mode === 'signup' && (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                    setSuccessMsg(null);
                  }}
                  className="font-semibold text-[#059669] hover:text-emerald-700 transition-colors cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}

            {mode === 'forgot' && (
              <>
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                    setSuccessMsg(null);
                  }}
                  className="font-semibold text-[#059669] hover:text-emerald-700 transition-colors cursor-pointer"
                >
                  Back to sign in
                </button>
              </>
            )}
          </div>

          {mode !== 'forgot' && (
            <p className="text-[11px] leading-relaxed text-slate-400">
              By continuing, you agree to our{' '}
              <Link
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-500 underline underline-offset-2 hover:text-slate-800"
              >
                Terms
              </Link>{' '}
              and{' '}
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-500 underline underline-offset-2 hover:text-slate-800"
              >
                Privacy Policy
              </Link>
              .
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
