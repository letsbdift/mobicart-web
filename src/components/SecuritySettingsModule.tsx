import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Users,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { formatDateTime } from '../services/gstAndMath';
import { normalizeRoleKey } from '../services/rbac';
import { validateStrongPassword } from '../services/securityService';
import type { SecurityPolicyConfig, SessionStatus, StaffUser, UserSessionRecord } from '../types/models';

type SecTabKey = 'policy' | 'my_session' | 'history' | 'admin_control' | 'audit';

const SESSION_BADGE: Record<SessionStatus, string> = {
  Active: 'bg-[#DCF2E4] text-[#23613D]',
  Expired: 'bg-[#FFF1D6] text-[#855500]',
  'Logged Out': 'bg-[#E5E5E5] text-[#525252]',
  'Replaced by New Login': 'bg-[#FFF1D6] text-[#855500]',
  'Terminated by Admin': 'bg-[#FDE3E3] text-[#A52A2A]',
  Blocked: 'bg-[#FDE3E3] text-[#A52A2A]'
};

function DeviceIcon({ type }: { type?: string }) {
  return type === 'Mobile' || type === 'Tablet' ? (
    <Smartphone className="h-3.5 w-3.5 text-[#525252]" />
  ) : (
    <Monitor className="h-3.5 w-3.5 text-[#525252]" />
  );
}

export const LogoutAllConfirmModal: React.FC<{
  open: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ open, busy, onCancel, onConfirm }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-[22px] border border-[#DCDCDC] bg-white p-6 shadow-xl">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDE3E3] text-[#A52A2A]">
            <LogOut className="h-5 w-5" />
          </div>
          <h3 className="text-base font-extrabold text-[#171717]">Logout from All Devices?</h3>
        </div>
        <p className="text-sm text-[#525252]">
          All active sessions associated with your account will be terminated. You will need to sign in again.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F4F4F4]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="min-h-0 rounded-full bg-[#A52A2A] px-4 py-2 text-xs font-bold text-white hover:bg-[#8B2020] disabled:opacity-60"
          >
            {busy ? 'Closing...' : 'Logout Everywhere'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const UserSecurityModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const {
    currentUser,
    userSessions,
    currentSessionId,
    securityPolicy,
    logoutAllDevices,
    terminateSpecificSession,
    changeOwnPassword,
    showToast
  } = useMobiCart();

  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  if (!open || !currentUser) return null;

  const mySessions = userSessions
    .filter((s) => s.userId === currentUser.id)
    .sort((a, b) => (b.loginAt || 0) - (a.loginAt || 0))
    .slice(0, 10);

  const pwCheck = validateStrongPassword(newPass, securityPolicy);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[24px] border border-[#DCDCDC] bg-white p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#171717] text-white">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#171717]">My Account Security</h2>
              <p className="text-xs text-[#646464]">
                {currentUser.name} • {currentUser.role}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-0 rounded-full p-1.5 text-[#646464] hover:bg-[#EFEFEF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Active Sessions & Logout Everywhere */}
        <div className="space-y-3 rounded-[18px] border border-[#E5E5E5] bg-[#F7F7F7] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Active &amp; Recent Sessions</h3>
              <p className="text-[11px] text-[#646464]">Only one active device session is allowed per account.</p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmLogoutAll(true)}
              className="min-h-0 inline-flex items-center gap-1.5 rounded-full bg-[#A52A2A] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#8B2020]"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout from All Devices
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#E2E2E2] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#EFEFEF] text-[11px] font-semibold text-[#525252]">
                <tr>
                  <th className="px-3 py-2">Device</th>
                  <th className="px-3 py-2">Login Time</th>
                  <th className="px-3 py-2">Last Activity</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEBEB]">
                {mySessions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-[#737373]">No session history yet.</td>
                  </tr>
                ) : (
                  mySessions.map((s) => {
                    const isCurrent = s.id === currentSessionId && s.status === 'Active';
                    return (
                      <tr key={s.id}>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5 font-semibold text-[#171717]">
                            <DeviceIcon type={s.deviceType} />
                            <span>{s.deviceLabel}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[#525252]">{formatDateTime(s.loginAt)}</td>
                        <td className="px-3 py-2.5 text-[#525252]">{isCurrent ? 'Now' : formatDateTime(s.lastActivityAt)}</td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${SESSION_BADGE[s.status] || 'bg-[#E5E5E5] text-[#525252]'}`}>
                            {isCurrent ? 'Current' : s.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {s.status === 'Active' ? (
                            <button
                              type="button"
                              onClick={() => void terminateSpecificSession(s)}
                              className="min-h-0 rounded-full border border-[#CFCFCF] px-2.5 py-0.5 text-[10px] font-semibold text-[#A52A2A] hover:bg-[#FDE3E3]"
                            >
                              {isCurrent ? 'Logout' : 'Terminate'}
                            </button>
                          ) : (
                            <span className="text-[#999999]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Change Password */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPwErr('');
            setPwMsg('');
            setBusy(true);
            try {
              await changeOwnPassword(curPass, newPass);
              setPwMsg('Password changed. Signing out...');
              onClose();
            } catch (err) {
              setPwErr((err as Error).message || 'Failed to update password.');
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-3 rounded-[18px] border border-[#E5E5E5] bg-[#F7F7F7] p-4"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#171717]" />
            <h3 className="text-sm font-bold text-[#171717]">Change Password</h3>
          </div>
          <p className="text-[11px] text-[#646464]">
            Changing your password automatically terminates all active sessions.
          </p>
          {pwErr && <div className="rounded-xl bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#A52A2A]">{pwErr}</div>}
          {pwMsg && <div className="rounded-xl bg-[#DCF2E4] px-3 py-2 text-xs font-semibold text-[#23613D]">{pwMsg}</div>}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              required
              type={showPass ? 'text' : 'password'}
              value={curPass}
              onChange={(e) => setCurPass(e.target.value)}
              placeholder="Current Password"
              className="h-10 rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm"
            />
            <div className="relative">
              <input
                required
                type={showPass ? 'text' : 'password'}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="New Strong Password (10+ chars)"
                className="h-10 w-full rounded-xl border border-[#D4D4D4] bg-white px-3 pr-9 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-2.5 text-[#737373] hover:text-[#171717]"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {newPass && (
            <div className="text-[11px] text-[#525252]">
              Strength: <strong className={pwCheck.valid ? 'text-[#23613D]' : 'text-[#A52A2A]'}>{pwCheck.label}</strong>
              {!pwCheck.valid && ` — Missing: ${pwCheck.errors.join(', ')}`}
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !pwCheck.valid}
              className="min-h-0 rounded-full bg-[#171717] px-4 py-2 text-xs font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-50"
            >
              {busy ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>

      <LogoutAllConfirmModal
        open={confirmLogoutAll}
        busy={busy}
        onCancel={() => setConfirmLogoutAll(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await logoutAllDevices();
            setConfirmLogoutAll(false);
            onClose();
          } catch (err) {
            showToast((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
};

export const SecuritySettingsModule: React.FC = () => {
  const {
    currentUser,
    users,
    branches,
    securityPolicy,
    userSessions,
    securityAuditLogs,
    currentSessionId,
    isSuperAdmin,
    saveSecurityPolicyConfig,
    logoutAllDevices,
    terminateSpecificSession,
    emergencyLogoutAllUsers,
    setUserBlockedStatus,
    showToast
  } = useMobiCart();

  const [tab, setTab] = useState<SecTabKey>('policy');
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [busy, setBusy] = useState(false);

  // Policy draft
  const [draft, setDraft] = useState<SecurityPolicyConfig>(securityPolicy);
  React.useEffect(() => {
    setDraft(securityPolicy);
  }, [securityPolicy]);

  // History filters
  const [filterUser, setFilterUser] = useState('');
  const [filterBranch, setFilterBranch] = useState('ALL');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterDate, setFilterDate] = useState('');

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');

  // Admin modals
  const [viewSession, setViewSession] = useState<UserSessionRecord | null>(null);
  const [blockTarget, setBlockTarget] = useState<StaffUser | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [emergencyPass, setEmergencyPass] = useState('');
  const [emergencyErr, setEmergencyErr] = useState('');

  const mySessions = useMemo(
    () =>
      userSessions
        .filter((s) => s.userId === currentUser?.id)
        .sort((a, b) => (b.loginAt || 0) - (a.loginAt || 0)),
    [userSessions, currentUser?.id]
  );

  const filteredHistory = useMemo(() => {
    return userSessions
      .filter((s) => {
        if (!isSuperAdmin && s.userId !== currentUser?.id) return false;
        if (filterUser && !`${s.userName} ${s.userEmail}`.toLowerCase().includes(filterUser.toLowerCase())) return false;
        if (filterBranch !== 'ALL' && s.branchId !== filterBranch) return false;
        if (filterRole !== 'ALL' && normalizeRoleKey(s.role) !== filterRole) return false;
        if (filterStatus !== 'ALL' && s.status !== filterStatus) return false;
        if (filterDate) {
          const d = new Date(s.loginAt).toISOString().slice(0, 10);
          if (d !== filterDate) return false;
        }
        return true;
      })
      .sort((a, b) => (b.loginAt || 0) - (a.loginAt || 0));
  }, [userSessions, isSuperAdmin, currentUser?.id, filterUser, filterBranch, filterRole, filterStatus, filterDate]);

  const activeSessions = useMemo(() => userSessions.filter((s) => s.status === 'Active'), [userSessions]);
  const blockedUsersCount = useMemo(() => users.filter((u) => u.accountBlocked === true).length, [users]);
  const failedAttemptsCount = useMemo(
    () => securityAuditLogs.filter((e) => e.eventType === 'Failed Login').length,
    [securityAuditLogs]
  );
  const terminatedRecent = useMemo(
    () =>
      userSessions.filter(
        (s) =>
          (s.status === 'Terminated by Admin' || s.status === 'Replaced by New Login' || s.status === 'Blocked') &&
          s.logoutAt &&
          Date.now() - s.logoutAt < 7 * 24 * 60 * 60 * 1000
      ).length,
    [userSessions]
  );

  const filteredAudit = useMemo(() => {
    return securityAuditLogs
      .filter((ev) => {
        if (!auditSearch.trim()) return true;
        const q = auditSearch.toLowerCase();
        return `${ev.eventType} ${ev.userName || ''} ${ev.userEmail || ''} ${ev.actorName || ''} ${ev.details || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, [securityAuditLogs, auditSearch]);

  const tabs: { key: SecTabKey; label: string; icon: React.ReactNode; superOnly?: boolean }[] = [
    { key: 'policy', label: 'Login Security', icon: <Lock className="h-3.5 w-3.5" /> },
    { key: 'my_session', label: 'My Active Session', icon: <Monitor className="h-3.5 w-3.5" /> },
    { key: 'history', label: 'Login History', icon: <History className="h-3.5 w-3.5" /> },
    { key: 'admin_control', label: 'Admin Session Control', icon: <Users className="h-3.5 w-3.5" />, superOnly: true },
    { key: 'audit', label: 'Security Audit Log', icon: <ShieldAlert className="h-3.5 w-3.5" />, superOnly: true }
  ];

  const visibleTabs = tabs.filter((t) => !t.superOnly || isSuperAdmin);

  return (
    <div className="space-y-4">
      {/* Tab Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {visibleTabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`min-h-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#171717] text-white'
                  : 'border border-[#DCDCDC] bg-white text-[#525252] hover:bg-[#EFEFEF] hover:text-[#171717]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: LOGIN SECURITY ================= */}
      {tab === 'policy' && (
        <div className="space-y-4 rounded-[22px] border border-[#E2E2E2] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFEF] pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#171717]">Authentication &amp; Session Policy</h3>
              <p className="text-xs text-[#646464]">
                Password-only authentication with enforced single-device sessions across all branches.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCF2E4] px-3 py-1 text-[11px] font-bold text-[#23613D]">
              <ShieldCheck className="h-3.5 w-3.5" /> Single-Device Enforced
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#171717]">Single Device Login</span>
                <span className="rounded-full bg-[#171717] px-2.5 py-0.5 text-[10px] font-bold text-white">Enabled (Locked)</span>
              </div>
              <p className="mt-1 text-[11px] text-[#646464]">
                Super Admin &amp; Branch Manager: <strong>1 Web/Laptop + 1 Android App</strong> simultaneously. Sales Person: <strong>1 device total</strong>.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#171717]">OTP Verification</span>
                <span className="rounded-full bg-[#E5E5E5] px-2.5 py-0.5 text-[10px] font-bold text-[#525252]">Skipped (Password Only)</span>
              </div>
              <p className="mt-1 text-[11px] text-[#646464]">
                Configured for password-protected login only. No dummy OTP is used.
              </p>
            </div>
          </div>

          {/* Role Inactivity Timeouts */}
          <div className="space-y-2.5 rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] p-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#171717]" />
              <h4 className="text-xs font-extrabold text-[#171717]">Automatic Inactivity Timeout (0 = Till Logout)</h4>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {([
                { key: 'superAdmin', label: 'Super Admin' },
                { key: 'branchManager', label: 'Branch Manager' },
                { key: 'salesPerson', label: 'Sales Person' }
              ] as const).map((r) => (
                <div key={r.key}>
                  <label className="mb-1 block text-[11px] font-semibold text-[#525252]">{r.label} (minutes)</label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    disabled={!isSuperAdmin}
                    value={draft.roleTimeoutsMinutes[r.key]}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        roleTimeoutsMinutes: {
                          ...prev.roleTimeoutsMinutes,
                          [r.key]: Math.max(0, Number(e.target.value) || 0)
                        }
                      }))
                    }
                    className="h-10 w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm disabled:bg-[#EFEFEF]"
                  />
                  <p className="mt-1 text-[10px] text-[#737373]">
                    {draft.roleTimeoutsMinutes[r.key] === 0
                      ? 'Active till manual logout'
                      : `Auto logout after ${draft.roleTimeoutsMinutes[r.key]} min idle (2 min warning)`}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Failed Login & Password Rules */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#525252]">Max Failed Logins Before Lock</label>
              <input
                type="number"
                min={3}
                max={20}
                disabled={!isSuperAdmin}
                value={draft.failedLoginMaxAttempts}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, failedLoginMaxAttempts: Math.max(3, Number(e.target.value) || 5) }))
                }
                className="h-10 w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm disabled:bg-[#EFEFEF]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#525252]">Lockout Duration (minutes)</label>
              <input
                type="number"
                min={1}
                max={120}
                disabled={!isSuperAdmin}
                value={draft.failedLoginLockoutMinutes}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, failedLoginLockoutMinutes: Math.max(1, Number(e.target.value) || 15) }))
                }
                className="h-10 w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm disabled:bg-[#EFEFEF]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#525252]">Min Password Length</label>
              <input
                type="number"
                min={10}
                max={32}
                disabled={!isSuperAdmin}
                value={draft.passwordMinLength}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, passwordMinLength: Math.max(10, Number(e.target.value) || 10) }))
                }
                className="h-10 w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm disabled:bg-[#EFEFEF]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#3B3B3B]">
            <input
              type="checkbox"
              disabled={!isSuperAdmin}
              checked={draft.requireStrongPassword}
              onChange={(e) => setDraft((prev) => ({ ...prev, requireStrongPassword: e.target.checked }))}
              className="h-4 w-4 accent-[#171717]"
            />
            Require uppercase, lowercase, number, and special character for new passwords
          </label>

          <div className="rounded-xl border border-[#FFF1D6] bg-[#FFFBEB] p-3 text-[11px] text-[#7A4F00]">
            <strong>Backend Hardening Note:</strong> Real-time single-device session locking, conflict detection, logout-all, and audit logs are active now via Firestore. Hard JWT token revocation and server-side Rules rejection of stolen ID tokens require deploying Firebase Cloud Functions v2 (see implementation report).
          </div>

          {isSuperAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await saveSecurityPolicyConfig(draft);
                  } catch (err) {
                    showToast((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-0 rounded-full bg-[#171717] px-5 py-2 text-xs font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Security Policy'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2: MY ACTIVE SESSION ================= */}
      {tab === 'my_session' && (
        <div className="mc-table-shell">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">My Active &amp; Recent Sessions</h3>
              <p className="text-[11px] text-[#646464]">Terminate any unwanted device immediately.</p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmLogoutAll(true)}
              className="min-h-0 inline-flex items-center gap-1.5 rounded-full bg-[#A52A2A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#8B2020]"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout from All Devices
            </button>
          </div>
          <div className="mc-table-scroll">
            <table className="mc-table w-full">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Browser</th>
                  <th>Login Time</th>
                  <th>Last Activity</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {mySessions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-[#646464]">No sessions recorded yet.</td>
                  </tr>
                ) : (
                  mySessions.map((s) => {
                    const isCurrent = s.id === currentSessionId && s.status === 'Active';
                    return (
                      <tr key={s.id}>
                        <td>
                          <div className="flex items-center gap-2 font-semibold text-[#171717]">
                            <DeviceIcon type={s.deviceType} />
                            <span>{s.osName} {s.deviceType}</span>
                          </div>
                        </td>
                        <td>{s.browserName}</td>
                        <td>{formatDateTime(s.loginAt)}</td>
                        <td>{isCurrent ? 'Now' : formatDateTime(s.lastActivityAt)}</td>
                        <td>
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${SESSION_BADGE[s.status]}`}>
                            {isCurrent ? 'Current' : s.status}
                          </span>
                        </td>
                        <td className="text-right">
                          {s.status === 'Active' ? (
                            <button
                              type="button"
                              onClick={() => void terminateSpecificSession(s)}
                              className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-3 py-1 text-[11px] font-semibold text-[#A52A2A] hover:bg-[#FDE3E3]"
                            >
                              {isCurrent ? 'Logout' : 'Terminate'}
                            </button>
                          ) : (
                            <span className="text-xs text-[#999999]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB 3: LOGIN HISTORY ================= */}
      {tab === 'history' && (
        <div className="mc-table-shell">
          <div className="flex flex-wrap items-center gap-2 border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
            <input
              value={filterUser}
              onChange={(e) => setFilterUser(e.target.value)}
              placeholder="Search user or email..."
              className="h-9 rounded-full border border-[#CFCFCF] bg-white px-3 text-xs"
            />
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="h-9 rounded-full border border-[#CFCFCF] bg-white px-3 text-xs"
            />
            <select
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              className="h-9 rounded-full border border-[#CFCFCF] bg-white px-3 text-xs"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="h-9 rounded-full border border-[#CFCFCF] bg-white px-3 text-xs"
            >
              <option value="ALL">All Roles</option>
              <option value="Super Admin">Super Admin</option>
              <option value="Branch Manager">Branch Manager</option>
              <option value="Sales Person">Sales Person</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-9 rounded-full border border-[#CFCFCF] bg-white px-3 text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Logged Out">Logged Out</option>
              <option value="Replaced by New Login">Replaced by New Login</option>
              <option value="Terminated by Admin">Terminated by Admin</option>
              <option value="Expired">Expired</option>
              <option value="Blocked">Blocked</option>
            </select>
          </div>
          <div className="mc-table-scroll">
            <table className="mc-table mc-table--compact w-full">
              <thead>
                <tr>
                  <th>User Name</th>
                  <th>Role</th>
                  <th>Branch</th>
                  <th>Device</th>
                  <th>Browser</th>
                  <th>Login Time</th>
                  <th>Logout Time</th>
                  <th>Status</th>
                  <th>Logout Reason</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-xs text-[#646464]">No matching login records found.</td>
                  </tr>
                ) : (
                  filteredHistory.slice(0, 150).map((s) => (
                    <tr key={s.id}>
                      <td className="font-semibold text-[#171717]">{s.userName}</td>
                      <td>{s.role}</td>
                      <td>{s.branchId === 'ALL' ? 'All Branches' : branches.find((b) => b.id === s.branchId)?.name || s.branchName || s.branchId || '—'}</td>
                      <td>{s.osName} ({s.deviceType})</td>
                      <td>{s.browserName}</td>
                      <td className="whitespace-nowrap">{formatDateTime(s.loginAt)}</td>
                      <td className="whitespace-nowrap">{s.logoutAt ? formatDateTime(s.logoutAt) : '—'}</td>
                      <td>
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${SESSION_BADGE[s.status]}`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="text-xs text-[#525252]">{s.logoutReason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB 4: ADMIN SESSION CONTROL ================= */}
      {tab === 'admin_control' && isSuperAdmin && (
        <div className="space-y-4">
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            {[
              { label: 'Registered Users', val: users.length, cls: 'text-[#171717]' },
              { label: 'Logged-In Users', val: new Set(activeSessions.map((s) => s.userId)).size, cls: 'text-[#23613D]' },
              { label: 'Active Sessions', val: activeSessions.length, cls: 'text-[#171717]' },
              { label: 'Blocked Accounts', val: blockedUsersCount, cls: blockedUsersCount > 0 ? 'text-[#A52A2A]' : 'text-[#525252]' },
              { label: 'Failed Logins', val: failedAttemptsCount, cls: failedAttemptsCount > 0 ? 'text-[#855500]' : 'text-[#525252]' },
              { label: 'Terminated (7d)', val: terminatedRecent, cls: 'text-[#171717]' }
            ].map((k) => (
              <div key={k.label} className="rounded-[18px] border border-[#E2E2E2] bg-[#F4F4F4] p-3.5">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#646464]">{k.label}</p>
                <p className={`mt-1 text-2xl font-extrabold mc-num ${k.cls}`}>{k.val}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-[#DFC4C4] bg-[#FEF2F2] px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-[#7F1D1D]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span><strong>Emergency Control:</strong> Immediately terminate every active user session across all branches.</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setEmergencyPass('');
                setEmergencyErr('');
                setEmergencyOpen(true);
              }}
              className="min-h-0 rounded-full bg-[#A52A2A] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#8B2020]"
            >
              Emergency Logout All Users
            </button>
          </div>

          <div className="mc-table-shell">
            <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
              <h3 className="text-sm font-bold text-[#171717]">User Session Control</h3>
            </div>
            <div className="mc-table-scroll">
              <table className="mc-table mc-table--compact w-full">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Branch</th>
                    <th>Active Device</th>
                    <th>Last Activity</th>
                    <th>Account</th>
                    <th className="text-right">Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const activeSes = activeSessions.find((s) => s.userId === u.id);
                    const hasWeb = Boolean(u.activeWebSessionId);
                    const hasAndroid = Boolean(u.activeAndroidSessionId);
                    const hasActive = hasWeb || hasAndroid || Boolean(u.activeSessionId || activeSes);
                    return (
                      <tr key={u.id}>
                        <td>
                          <p className="font-semibold text-[#171717]">{u.name}</p>
                          <p className="text-[11px] text-[#646464]">{u.email}</p>
                        </td>
                        <td>{u.role}</td>
                        <td>{u.branchId === 'ALL' ? 'All Branches' : branches.find((b) => b.id === u.branchId)?.name || u.branchId || '—'}</td>
                        <td>
                          {hasActive ? (
                            <div className="space-y-0.5 text-xs font-semibold text-[#23613D]">
                              {hasWeb && (
                                <div className="inline-flex items-center gap-1.5 mr-2">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Web: {u.activeWebSessionDevice || 'Active'}</span>
                                </div>
                              )}
                              {hasAndroid && (
                                <div className="inline-flex items-center gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Android: {u.activeAndroidSessionDevice || 'Active'}</span>
                                </div>
                              )}
                              {!hasWeb && !hasAndroid && (
                                <span className="inline-flex items-center gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {u.activeSessionDevice || activeSes?.deviceLabel || 'Active'}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-[#737373]">Offline</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-xs text-[#525252]">
                          {u.activeSessionLastActivityAt ? formatDateTime(u.activeSessionLastActivityAt) : '—'}
                        </td>
                        <td>
                          {u.accountBlocked ? (
                            <span className="inline-flex rounded-full bg-[#FDE3E3] px-2.5 py-0.5 text-[10.5px] font-bold text-[#A52A2A]">Blocked</span>
                          ) : (
                            <span className="inline-flex rounded-full bg-[#DCF2E4] px-2.5 py-0.5 text-[10.5px] font-bold text-[#23613D]">Active</span>
                          )}
                        </td>
                        <td className="text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {activeSes && (
                              <button
                                type="button"
                                onClick={() => setViewSession(activeSes)}
                                className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#171717]"
                              >
                                View
                              </button>
                            )}
                            {hasActive && (
                              <button
                                type="button"
                                onClick={() => void logoutAllDevices(u)}
                                className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#855500] hover:bg-[#FFF1D6]"
                              >
                                Force Logout
                              </button>
                            )}
                            {u.id !== currentUser?.id && (
                              u.accountBlocked ? (
                                <button
                                  type="button"
                                  onClick={() => void setUserBlockedStatus(u, false)}
                                  className="min-h-0 rounded-full bg-[#DCF2E4] px-2.5 py-1 text-[10.5px] font-semibold text-[#23613D]"
                                >
                                  Restore
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBlockTarget(u);
                                    setBlockReason('');
                                  }}
                                  className="min-h-0 inline-flex items-center gap-1 rounded-full bg-[#FDE3E3] px-2.5 py-1 text-[10.5px] font-semibold text-[#A52A2A]"
                                >
                                  <Ban className="h-3 w-3" /> Block
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 5: SECURITY AUDIT LOG ================= */}
      {tab === 'audit' && isSuperAdmin && (
        <div className="mc-table-shell">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Immutable Security Audit Log</h3>
              <p className="text-[11px] text-[#646464]">Passwords and raw tokens are never logged.</p>
            </div>
            <input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter event, user, details..."
              className="h-9 w-64 rounded-full border border-[#CFCFCF] bg-white px-3 text-xs"
            />
          </div>
          <div className="mc-table-scroll">
            <table className="mc-table mc-table--compact w-full">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Event</th>
                  <th>User / Target</th>
                  <th>Actor</th>
                  <th>Device</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-[#646464]">No security events logged yet.</td>
                  </tr>
                ) : (
                  filteredAudit.slice(0, 200).map((ev) => (
                    <tr key={ev.id}>
                      <td className="whitespace-nowrap text-xs">{formatDateTime(ev.timestamp)}</td>
                      <td>
                        <span className="inline-flex whitespace-nowrap rounded-full bg-[#EFEFEF] px-2.5 py-0.5 text-[10.5px] font-bold text-[#171717]">
                          {ev.eventType}
                        </span>
                      </td>
                      <td className="text-xs">{ev.userName || ev.userEmail || '—'}</td>
                      <td className="text-xs">{ev.actorName || 'System'}</td>
                      <td className="text-xs text-[#525252]">{ev.deviceLabel || '—'}</td>
                      <td className="text-xs text-[#3B3B3B]">{ev.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      <LogoutAllConfirmModal
        open={confirmLogoutAll}
        busy={busy}
        onCancel={() => setConfirmLogoutAll(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await logoutAllDevices();
            setConfirmLogoutAll(false);
          } catch (err) {
            showToast((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />

      {viewSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-[22px] border border-[#DCDCDC] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#171717]">Session Details</h3>
              <button type="button" onClick={() => setViewSession(null)} aria-label="Close" className="min-h-0 rounded-full p-1 hover:bg-[#EFEFEF]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5 rounded-xl bg-[#F7F7F7] p-3.5 text-xs">
              <p><strong>User:</strong> {viewSession.userName} ({viewSession.userEmail})</p>
              <p><strong>Role:</strong> {viewSession.role}</p>
              <p><strong>Device:</strong> {viewSession.deviceLabel} ({viewSession.deviceType})</p>
              <p><strong>Location:</strong> {viewSession.approxLocation || 'Not available'}</p>
              <p><strong>Login Time:</strong> {formatDateTime(viewSession.loginAt)}</p>
              <p><strong>Last Activity:</strong> {formatDateTime(viewSession.lastActivityAt)}</p>
              <p><strong>Status:</strong> {viewSession.status}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setViewSession(null)} className="min-h-0 rounded-full border border-[#CFCFCF] px-4 py-1.5 text-xs font-semibold">Close</button>
              {viewSession.status === 'Active' && (
                <button
                  type="button"
                  onClick={async () => {
                    await terminateSpecificSession(viewSession);
                    setViewSession(null);
                  }}
                  className="min-h-0 rounded-full bg-[#A52A2A] px-4 py-1.5 text-xs font-bold text-white"
                >
                  Terminate Session
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {blockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-[22px] border border-[#DCDCDC] bg-white p-6 shadow-xl">
            <h3 className="text-base font-extrabold text-[#171717]">Block Account — {blockTarget.name}</h3>
            <p className="text-xs text-[#525252]">
              Blocking will immediately terminate all active sessions and prevent {blockTarget.email} from signing in.
            </p>
            <input
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              placeholder="Reason for blocking (e.g., Compromised device, Left company)"
              className="h-10 w-full rounded-xl border border-[#D4D4D4] px-3 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBlockTarget(null)} className="min-h-0 rounded-full border border-[#CFCFCF] px-4 py-1.5 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await setUserBlockedStatus(blockTarget, true, blockReason);
                  setBlockTarget(null);
                }}
                className="min-h-0 rounded-full bg-[#A52A2A] px-4 py-1.5 text-xs font-bold text-white"
              >
                Block Account
              </button>
            </div>
          </div>
        </div>
      )}

      {emergencyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-[22px] border border-[#DFC4C4] bg-white p-6 shadow-xl">
            <h3 className="text-base font-extrabold text-[#A52A2A]">Emergency Logout All Users</h3>
            <p className="text-xs text-[#525252]">
              This will immediately close every active session across all branches, including your own. Re-enter your Super Admin password to confirm.
            </p>
            {emergencyErr && <div className="rounded-xl bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#A52A2A]">{emergencyErr}</div>}
            <input
              type="password"
              value={emergencyPass}
              onChange={(e) => setEmergencyPass(e.target.value)}
              placeholder="Confirm Super Admin Password"
              className="h-10 w-full rounded-xl border border-[#D4D4D4] px-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEmergencyOpen(false)} className="min-h-0 rounded-full border border-[#CFCFCF] px-4 py-1.5 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setEmergencyErr('');
                  setBusy(true);
                  try {
                    await emergencyLogoutAllUsers(emergencyPass);
                    setEmergencyOpen(false);
                  } catch (err) {
                    setEmergencyErr((err as Error).message || 'Verification failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-0 rounded-full bg-[#A52A2A] px-4 py-1.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {busy ? 'Executing...' : 'Force Logout All Users'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
