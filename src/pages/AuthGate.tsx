import React, { useState } from 'react';
import { Lock, LogOut, Mail, Phone, ShieldAlert, UserCheck } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';

export const AuthGate: React.FC = () => {
  const {
    firebaseUser,
    authLoading,
    currentUser,
    isApproved,
    loginEmail,
    registerAccount,
    resetPassword,
    logout
  } = useMobiCart();

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [reqRole, setReqRole] = useState('Seller');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F2FBF6]">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-[#134E35] border-t-transparent" />
          <p className="text-sm font-bold text-[#134E35]">Connecting to MobiCart (`mobile-town`)...</p>
        </div>
      </div>
    );
  }

  // Admin Approval Gate / Deactivated Gate
  if (firebaseUser && !isApproved) {
    const status = (currentUser?.status || 'pending').toLowerCase();
    const isRejectedOrDisabled = status === 'rejected' || status === 'disabled';
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F2FBF6] p-4">
        <div className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-8 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">
            {isRejectedOrDisabled ? 'Account Access Restricted' : 'Approval Required'}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {isRejectedOrDisabled
              ? `Your account status is "${currentUser?.status}". Contact an Owner or Admin.`
              : 'Your account is pending Admin approval.'}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Signed in as {currentUser?.email || firebaseUser.email}
          </p>
          <button
            onClick={() => logout()}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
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
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginEmail(email, password);
      } else if (mode === 'signup') {
        const res = await registerAccount(name, email, phone, password, reqRole);
        if (res.pending) setInfo('Your account is pending Admin approval.');
      } else {
        await resetPassword(email);
        setInfo('Password reset link sent to your email.');
        setMode('login');
      }
    } catch (err) {
      setError((err as Error).message || 'Authentication error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F2FBF6] p-4">
      <div className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-3">
          <img src="./mobicart-logo.jpg" alt="MobiCart Logo" className="h-12 w-12 rounded-2xl object-cover shadow-sm" />
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">MobiCart Trade Portal</h1>
            <p className="text-xs font-medium text-emerald-700">Multi-Branch Operations • Synced on mobile-town</p>
          </div>
        </div>

        <div className="mb-5 flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 rounded-lg py-2 ${mode === 'login' ? 'bg-white text-[#134E35] shadow-sm' : 'text-slate-600'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`flex-1 rounded-lg py-2 ${mode === 'signup' ? 'bg-white text-[#134E35] shadow-sm' : 'text-slate-600'}`}
          >
            Register Staff
          </button>
        </div>

        {error && <div className="mb-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">{error}</div>}
        {info && <div className="mb-3 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{info}</div>}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <>
              <div className="relative">
                <UserCheck className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm"
                />
              </div>
              <div className="relative">
                <Phone className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Mobile Number (+91...)"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm"
                />
              </div>
              <select
                value={reqRole}
                onChange={(e) => setReqRole(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                <option value="Seller">Seller / Counter Staff</option>
                <option value="Staff">Floor Staff</option>
                <option value="Cashier">Cashier</option>
                <option value="Repair Desk Manager">Repair Desk Manager</option>
                <option value="Admin">Branch Admin</option>
              </select>
            </>
          )}
          <div className="relative">
            <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm"
            />
          </div>
          {mode !== 'reset' && (
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm"
              />
            </div>
          )}

          <button
            disabled={busy}
            type="submit"
            className="w-full rounded-xl bg-[#134E35] py-2.5 text-sm font-bold text-white hover:bg-[#0f3d2a] disabled:opacity-60"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Request Account Approval' : 'Send Reset Link'}
          </button>
        </form>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setMode(mode === 'reset' ? 'login' : 'reset')}
            className="text-xs font-semibold text-[#134E35] hover:underline"
          >
            {mode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
          </button>
        </div>
      </div>
    </div>
  );
};
