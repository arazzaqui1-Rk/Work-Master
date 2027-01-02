import React, { useState } from 'react';
import { BellRing, FileSpreadsheet, Lock, Users } from 'lucide-react';
import {
  formatAuthError,
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  signInWithGoogle,
} from '../lib/firebase.ts';

type AuthMode = 'login' | 'register' | 'reset';

export const AuthView: React.FC = () => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      console.error('Google Sign-In failed:', err);
      setError(formatAuthError(err, 'google'));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const normalizedEmail = email.trim();
      if (mode === 'reset') {
        await requestPasswordReset(normalizedEmail);
        setInfo(
          `If an account exists for ${normalizedEmail}, a password reset link has been sent to that inbox.`,
        );
      } else if (mode === 'register') {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          setBusy(false);
          return;
        }
        await registerWithEmail(fullName, normalizedEmail, password);
      } else {
        await loginWithEmail(normalizedEmail, password);
      }
    } catch (err: unknown) {
      console.error(`${mode} failed:`, err);
      setError(formatAuthError(err, mode === 'reset' ? 'reset' : 'email'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F4F6F9] lg:grid lg:grid-cols-12 items-stretch">
      {/* Left auth form */}
      <div className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:col-span-6 lg:px-16 xl:px-24 bg-white border-r border-slate-200">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/workupdate_app_icon_1798810037044.jpg"
            alt="WorkUpdate logo"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-lg object-cover border border-slate-200"
          />
          <span className="font-display text-lg font-bold tracking-tight text-[#0F2447]">
            WorkUpdate
          </span>
        </div>

        <div className="mx-auto my-12 w-full max-w-md">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2447]">
            {mode === 'login'
              ? 'Sign in to your workspace'
              : mode === 'register'
                ? 'Create your WorkUpdate account'
                : 'Reset your password'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {mode === 'reset'
              ? 'Enter your account email and we will send you a password reset link.'
              : 'Daily work updates, role-based team oversight, deadline push reminders, and print-ready reports in one organized workspace.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {info && (
            <div
              role="status"
              className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              {info}
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogle()}
                className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </button>

              <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>or with email</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>
            </>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className={mode === 'reset' ? 'mt-6 space-y-4' : 'space-y-4'}>
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Priya Nair"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError('');
                        setInfo('');
                      }}
                      className="text-xs font-medium text-[#0F2447] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F2447] focus:outline-none focus:ring-2 focus:ring-[#0F2447]/15"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#0F2447] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#16325C] disabled:opacity-60"
            >
              {busy
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : 'Send Reset Link'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-600">
            {mode === 'login' ? (
              <>
                New to WorkUpdate?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                    setInfo('');
                  }}
                  className="font-semibold text-[#0F2447] underline-offset-4 hover:underline"
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfo('');
                  }}
                  className="font-semibold text-[#0F2447] underline-offset-4 hover:underline"
                >
                  Back to sign in
                </button>
              </>
            )}
          </p>
        </div>

        <p className="text-xs text-slate-500">
          WorkUpdate · Built for offices, factories, schools, clinics, and growing teams.
        </p>
      </div>

      {/* Right editorial visual */}
      <div className="relative hidden lg:flex lg:col-span-6 flex-col justify-end overflow-hidden bg-[#0F2447]">
        <img
          src="/src/assets/images/login_workspace_hero_1798810035015.jpg"
          alt="Modern organized navy and white office workspace"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#09172E]/95 via-[#0F2447]/60 to-[#0F2447]/20" />
        <div className="relative z-10 p-12 xl:p-16 text-white">
          <h2 className="text-3xl font-bold tracking-tight max-w-lg leading-tight">
            Keep every daily update, team deadline, and report in one reliable place.
          </h2>
          <div className="mt-8 grid grid-cols-2 gap-6 max-w-xl border-t border-white/20 pt-8">
            <div className="flex items-start gap-3">
              <BellRing className="h-5 w-5 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">Smart Push Reminders</div>
                <p className="mt-1 text-xs text-slate-200/90 leading-relaxed">
                  Half-time, approaching, deadline-day, and daily overdue alerts that stop upon completion.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Users className="h-5 w-5 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">Role-Based Workspaces</div>
                <p className="mt-1 text-xs text-slate-200/90 leading-relaxed">
                  Separate Admin, Manager, and Employee permissions with private personal records.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="h-5 w-5 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">PDF, Excel & CSV Reports</div>
                <p className="mt-1 text-xs text-slate-200/90 leading-relaxed">
                  Daily, weekly, and monthly summaries filtered by date, employee, or department.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="h-5 w-5 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">Automated Backups</div>
                <p className="mt-1 text-xs text-slate-200/90 leading-relaxed">
                  Persistent PostgreSQL storage with scheduled daily snapshots and instant export.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
