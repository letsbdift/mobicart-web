import React, { useState } from 'react';
import {
  Clock,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { formatDateTime } from '../services/gstAndMath';

export const AuthGate: React.FC = () => {
  const {
    firebaseUser,
    authLoading,
    currentUser,
    isApproved,
    pendingSessionConflict,
    sessionEndedNotice,
    loginEmail,
    resetPassword,
    confirmReplaceSession,
    cancelPendingSessionConflict,
    dismissSessionEndedNotice,
    logout
  } = useMobiCart();

  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F7]">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-[#171717] border-t-transparent" />
          <p className="text-sm font-bold text-[#171717]">Connecting to MobiCart...</p>
        </div>
      </div>
    );
  }

  // Existing Active Device Detection Popup
  if (pendingSessionConflict) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F7] p-4">
        <div className="w-full max-w-md rounded-[26px] border border-[#DCDCDC] bg-white p-7 shadow-xl">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1D6] text-[#855500]">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-[#171717]">Account Already Logged In</h2>
                <p className="text-xs text-[#646464]">Single-device session protection active</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void cancelPendingSessionConflict()}
              aria-label="Cancel Login"
              className="rounded-full p-1.5 text-[#646464] hover:bg-[#EFEFEF] hover:text-[#171717]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-sm text-[#3B3B3B]">
            {pendingSessionConflict.dualDeviceAllowed
              ? 'Your account already has an active Web/Laptop session. Super Admin & Branch Manager accounts allow 1 Web session + 1 Android App session simultaneously.'
              : 'Your account is currently active on another device. Only one active session is allowed per user at a time.'}
          </p>

          <div className="mt-4 space-y-2.5 rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] p-4 text-xs">
            <div className="flex items-center gap-2 text-[#171717]">
              <Monitor className="h-4 w-4 shrink-0 text-[#525252]" />
              <span className="font-semibold text-[#646464]">Device:</span>
              <span className="font-bold">{pendingSessionConflict.deviceLabel || 'Another Device'}</span>
            </div>
            <div className="flex items-center gap-2 text-[#171717]">
              <Clock className="h-4 w-4 shrink-0 text-[#525252]" />
              <span className="font-semibold text-[#646464]">Last Activity:</span>
              <span className="font-semibold">
                {formatDateTime(pendingSessionConflict.lastActivityAt)}
              </span>
            </div>
            {pendingSessionConflict.approxLocation && (
              <div className="flex items-center gap-2 text-[#171717]">
                <MapPin className="h-4 w-4 shrink-0 text-[#525252]" />
                <span className="font-semibold text-[#646464]">Location:</span>
                <span>{pendingSessionConflict.approxLocation}</span>
              </div>
            )}
          </div>

          {error && (
            <div className="mt-3 rounded-2xl bg-[#FDE3E3] p-3 text-xs font-semibold text-[#A52A2A]">
              {error}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError('');
                setBusy(true);
                try {
                  await confirmReplaceSession();
                } catch (err) {
                  setError((err as Error).message || 'Could not switch active device.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full rounded-full bg-[#171717] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-60"
            >
              {busy ? 'Switching Device...' : 'Logout Other Device & Continue'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError('');
                await cancelPendingSessionConflict();
              }}
              className="w-full rounded-full border border-[#CFCFCF] bg-white px-4 py-2.5 text-sm font-semibold text-[#171717] hover:bg-[#F4F4F4] disabled:opacity-60"
            >
              Cancel Login
            </button>
          </div>
          <p className="mt-3 text-center text-[11px] text-[#737373]">
            Cancelling keeps your existing device logged in without disruption.
          </p>
        </div>
      </div>
    );
  }

  // Admin Approval Gate / Deactivated / Blocked Gate
  if (firebaseUser && !isApproved) {
    const status = (currentUser?.status || 'pending').toLowerCase();
    const isRejectedOrDisabled = status === 'rejected' || status === 'disabled' || currentUser?.accountBlocked === true;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F7] p-4">
        <div className="w-full max-w-md rounded-[26px] border border-[#DCDCDC] bg-[#EFEFEF] p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECE4CF] text-[#524014]">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[#171717]">
            {isRejectedOrDisabled ? 'Account Access Restricted' : 'Approval Required'}
          </h2>
          <p className="mt-2 text-sm text-[#525252]">
            {currentUser?.accountBlocked
              ? currentUser.blockedReason || 'Your account has been blocked by the Super Admin.'
              : isRejectedOrDisabled
                ? `Your account status is "${currentUser?.status}". Contact the Super Admin.`
                : 'Your account is pending Admin approval.'}
          </p>
          <p className="mt-2 text-xs text-[#737373]">
            Signed in as {currentUser?.email || firebaseUser.email}
          </p>
          <button
            onClick={() => logout()}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#171717] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#2A2A2A]"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    dismissSessionEndedNotice();
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginEmail(email, password);
      } else {
        await resetPassword(email);
        // Non-enumerating confirmation message
        setInfo('If an account exists for that email address, a password reset link has been sent.');
        setMode('login');
      }
    } catch (err) {
      setError((err as Error).message || 'Authentication error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F7F7] p-4">
      <div className="w-full max-w-md rounded-[26px] border border-[#DCDCDC] bg-[#EFEFEF] p-8">
        <div className="mb-6 flex items-center gap-3">
          <img
            src="./mobicart-logo.jpg"
            alt="MobiCart Logo"
            className="h-12 w-12 rounded-2xl object-cover grayscale-[20%]"
          />
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[#171717]">MobiCart Trade Portal</h1>
            <p className="text-xs font-medium text-[#646464]">Multi-Branch Operations • Secure Sign In</p>
          </div>
        </div>

        {/* Session Ended / Revoked / Expired Banner */}
        {sessionEndedNotice && (
          <div className="mb-4 flex items-start justify-between gap-2 rounded-2xl border border-[#DFC4C4] bg-[#FDE3E3] p-3.5 text-xs text-[#6B2121]">
            <div>
              <p className="font-extrabold">{sessionEndedNotice.title}</p>
              <p className="mt-0.5 leading-relaxed">{sessionEndedNotice.message}</p>
            </div>
            <button
              type="button"
              onClick={dismissSessionEndedNotice}
              aria-label="Dismiss notice"
              className="shrink-0 rounded-full p-0.5 hover:bg-black/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-2xl bg-[#EBD9D9] p-3 text-xs font-semibold text-[#6B2121]">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-3 rounded-2xl bg-[#CDE8CF] p-3 text-xs font-semibold text-[#234E29]">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <Mail className="absolute left-3.5 top-3 h-4 w-4 text-[#737373]" />
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Registered Email Address"
              className="w-full rounded-2xl border border-[#D4D4D4] bg-white py-2.5 pl-10 pr-3 text-sm text-[#171717] focus:border-[#171717] focus:outline-none"
            />
          </div>

          {mode !== 'reset' && (
            <div className="relative">
              <Lock className="absolute left-3.5 top-3 h-4 w-4 text-[#737373]" />
              <input
                required
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-2xl border border-[#D4D4D4] bg-white py-2.5 pl-10 pr-10 text-sm text-[#171717] focus:border-[#171717] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-2.5 rounded-full p-0.5 text-[#737373] hover:text-[#171717]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          )}

          <button
            disabled={busy}
            type="submit"
            className="w-full rounded-full bg-[#171717] py-2.5 text-sm font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-60"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Send Reset Link'}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#525252]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#269447]" />
          <span>Protected by Single-Device Session Security</span>
        </div>

        <div className="mt-3 space-y-2 text-center">
          <button
            type="button"
            onClick={() => {
              setError('');
              setInfo('');
              setMode(mode === 'reset' ? 'login' : 'reset');
            }}
            className="min-h-0 text-xs font-semibold text-[#171717] hover:underline"
          >
            {mode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
          </button>
          <p className="text-[11px] text-[#737373]">
            Public signup is disabled. Accounts are created by the Super Admin.
          </p>
        </div>
      </div>
    </div>
  );
};
