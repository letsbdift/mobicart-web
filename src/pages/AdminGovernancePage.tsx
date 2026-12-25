import React, { useState } from 'react';
import { Activity, Download, Shield } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { formatDateTime } from '../services/gstAndMath';
import { exportGenericCsv } from '../services/exporters';
import { DEFAULT_ROLES } from '../services/rbac';

export const AdminGovernancePage: React.FC<{ section: 'audit' | 'governance' }> = ({ section }) => {
  const {
    currentUser,
    users,
    roles,
    branches,
    auditLogs,
    shopConfig,
    isAdmin,
    isSuperAdmin,
    devices,
    transactions,
    approveUserAccount,
    toggleUserStatus,
    transferSuperAdmin,
    saveRoleDefinition,
    saveBranch,
    shiftAllRecordsToBranch,
    resetOperationalData,
    clearRemindersAndNotifications,
    saveShopConfig,
    showToast
  } = useMobiCart();

  const [severityFilter, setSeverityFilter] = useState('All');
  const [branchNameInput, setBranchNameInput] = useState('');
  const [branchCodeInput, setBranchCodeInput] = useState('');
  const [branchAddressInput, setBranchAddressInput] = useState('');
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [shiftTargetId, setShiftTargetId] = useState<string>('');
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftResult, setShiftResult] = useState<{ totalUpdated: number; breakdown: Record<string, number> } | null>(null);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetResult, setResetResult] = useState<{ totalDeleted: number; breakdown: Record<string, number>; skipped: Record<string, string> } | null>(null);
  const [notifClearBusy, setNotifClearBusy] = useState(false);
  const [shopNameInput, setShopNameInput] = useState(shopConfig.shopName);
  const [gstinInput, setGstinInput] = useState(shopConfig.gstin);

  if (section === 'audit') {
    const logs = auditLogs
      .filter((l) => severityFilter === 'All' || l.severity === severityFilter)
      .sort((a, b) => b.timestamp - a.timestamp);
    return (
      <div className="page-section space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <Activity className="h-5 w-5 text-[#171717]" /> Immutable Audit Trail ({logs.length})
          </h1>
          <div className="flex gap-2">
            {['All', 'info', 'warning', 'critical'].map((s) => (
              <button key={s} onClick={() => setSeverityFilter(s)} className={`rounded-xl px-3 py-1.5 text-xs font-bold ${severityFilter === s ? 'bg-[#171717] text-white' : 'bg-white shadow-sm'}`}>
                {s}
              </button>
            ))}
            <button
              onClick={() =>
                exportGenericCsv(
                  `MobiCart_Audit_${Date.now()}.csv`,
                  ['Timestamp', 'User', 'Role', 'Module', 'Action', 'Severity', 'Summary'],
                  logs.map((l) => [formatDateTime(l.timestamp), l.userName, l.role, l.module, l.action, l.severity, l.summary])
                )
              }
              className="flex items-center gap-1 rounded-xl bg-[#171717] px-3 py-1.5 text-xs font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          </div>
        </div>
        <div className="space-y-2">
          {logs.map((l) => (
            <div key={l.id} className="rounded-2xl bg-white p-3.5 shadow-sm text-xs">
              <div className="flex justify-between">
                <span className="font-extrabold text-slate-900">{l.action} • {l.module}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${l.severity === 'critical' ? 'bg-rose-100 text-rose-700' : l.severity === 'warning' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                  {l.severity}
                </span>
              </div>
              <p className="mt-1 text-slate-700">{l.summary}</p>
              <p className="mt-1 text-[11px] text-slate-400">{l.userName} ({l.role}) • {formatDateTime(l.timestamp)}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!isAdmin) return null;
  const allRoles = roles.length ? roles : DEFAULT_ROLES;

  return (
    <div className="page-section--settings space-y-6">
      <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
        <Shield className="h-5 w-5 text-[#171717]" /> User Management, RBAC &amp; Store Governance
      </h1>

      {/* Users & Approval Queue */}
      <div className="mc-table-shell">
        <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
          <h2 className="text-[13px] font-semibold text-[#171717]">Staff Users &amp; Admin Approval Queue ({users.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="mc-table min-w-[660px] lg:min-w-0">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Branch</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <p className="font-medium text-[#171717]">{u.name}</p>
                    <p className="text-[11.5px] text-[#646464]">{u.email}</p>
                  </td>
                  <td>
                    <span className="text-[#3F3F3F]">{u.role}</span>
                    {u.isCashHandler && (
                      <span className="ml-1.5 rounded-full bg-[#DFDFDF] px-2 py-0.5 text-[10.5px] font-medium text-[#3B3B3B]">Cash Handler</span>
                    )}
                  </td>
                  <td className="text-[#525252]">{u.branchId || 'Unassigned'}</td>
                  <td>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium capitalize ${
                        u.status === 'approved'
                          ? 'bg-[#DCE8E2] text-[#1A4A33]'
                          : u.status === 'pending'
                            ? 'bg-[#ECE4CF] text-[#524014]'
                            : 'bg-[#DFDFDF] text-[#3B3B3B]'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {(u.status || '').toLowerCase() === 'pending' && (
                        <>
                          <button onClick={() => approveUserAccount(u, u.role || 'Seller', branches[0]?.id || 'branch-kora', false)} className="min-h-0 rounded-full bg-[#171717] px-3 py-1.5 text-[11px] font-semibold text-white">Approve</button>
                          <button onClick={() => approveUserAccount(u, 'Cashier', branches[0]?.id || 'branch-kora', true)} className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1.5 text-[11px] font-semibold text-[#171717]">Approve as Cash Handler</button>
                        </>
                      )}
                      {u.status === 'approved' && (
                        <button
                          onClick={async () => {
                            try {
                              await toggleUserStatus(u, 'disabled');
                            } catch (err) {
                              showToast((err as Error).message);
                            }
                          }}
                          className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1.5 text-[11px] font-semibold text-[#6B2121] hover:bg-[#EBD9D9]"
                        >
                          Deactivate
                        </button>
                      )}
                      {isSuperAdmin && u.id !== currentUser?.id && u.status === 'approved' && (
                        <button
                          onClick={async () => {
                            await transferSuperAdmin(u);
                            showToast(`Transferred Super Admin authority to ${u.name}`);
                          }}
                          className="min-h-0 rounded-full bg-[#ECE4CF] px-3 py-1.5 text-[11px] font-semibold text-[#524014]"
                        >
                          Transfer Super Admin
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role Financial & Module Toggles */}
      <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm text-xs">
        <h2 className="text-sm font-extrabold">RBAC Role Matrix &amp; Cost Concealment Guardrails</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {allRoles.map((role) => (
            <div key={role.id} className="rounded-xl border p-3 space-y-2">
              <p className="font-extrabold text-[#171717]">{role.name} ({role.branchRestriction})</p>
              <div className="flex flex-wrap gap-3">
                <label className="flex items-center gap-1"><input type="checkbox" checked={role.canViewPurchaseAmounts} onChange={(e) => saveRoleDefinition({ ...role, canViewPurchaseAmounts: e.target.checked })} /> View Cost</label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={role.canViewProfitMargins} onChange={(e) => saveRoleDefinition({ ...role, canViewProfitMargins: e.target.checked })} /> View Profit</label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={role.canViewOutstandingDues} onChange={(e) => saveRoleDefinition({ ...role, canViewOutstandingDues: e.target.checked })} /> View Dues</label>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Branches, Config & Cloud Snapshot */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 text-xs">
        <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-extrabold">Store Profile &amp; Snapshot Export</h2>
          <input value={shopNameInput} onChange={(e) => setShopNameInput(e.target.value)} placeholder="Shop Name" className="w-full rounded-xl border px-3 py-2" />
          <input value={gstinInput} onChange={(e) => setGstinInput(e.target.value)} placeholder="Shop GSTIN" className="w-full rounded-xl border px-3 py-2" />
          <div className="flex gap-2">
            <button onClick={() => saveShopConfig({ ...shopConfig, shopName: shopNameInput, gstin: gstinInput }).then(() => showToast('Saved Shop Config'))} className="rounded-xl bg-[#171717] px-4 py-2 font-bold text-white">Save Profile</button>
            <button
              onClick={() => {
                const payload = JSON.stringify({ shopConfig, branches, devices, transactions, exportedAt: Date.now() }, null, 2);
                const blob = new Blob([payload], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `MobiCart_Snapshot_${Date.now()}.json`;
                a.click();
              }}
              className="rounded-xl border border-[#171717] px-4 py-2 font-bold text-[#171717]"
            >
              Export JSON Snapshot
            </button>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-extrabold">Branches ({branches.length})</h2>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <input value={branchNameInput} onChange={(e) => setBranchNameInput(e.target.value)} placeholder="Branch Name *" className="min-w-[160px] flex-1 rounded-xl border px-3 py-2" />
              <input value={branchCodeInput} onChange={(e) => setBranchCodeInput(e.target.value.toUpperCase())} placeholder="Short Code (e.g. MK)" className="w-36 rounded-xl border px-3 py-2 uppercase" />
            </div>
            <div className="flex flex-wrap gap-2">
              <input value={branchAddressInput} onChange={(e) => setBranchAddressInput(e.target.value)} placeholder="Full Branch Address (with PIN)" className="min-w-[200px] flex-1 rounded-xl border px-3 py-2" />
              {editingBranchId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBranchId(null);
                    setBranchNameInput('');
                    setBranchCodeInput('');
                    setBranchAddressInput('');
                  }}
                  className="rounded-xl border border-[#CFCFCF] bg-white px-3 py-2 font-bold text-[#525252]"
                >
                  Cancel
                </button>
              )}
              <button
                onClick={async () => {
                  const cleanName = branchNameInput.trim();
                  if (!cleanName) return;
                  const cleanCode = branchCodeInput.trim().toUpperCase() || cleanName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
                  if (editingBranchId) {
                    const existing = branches.find((x) => x.id === editingBranchId);
                    await saveBranch({
                      id: editingBranchId,
                      name: cleanName,
                      code: cleanCode,
                      address: branchAddressInput.trim(),
                      phone: existing?.phone || '',
                      gstin: existing?.gstin || shopConfig.gstin,
                      isHeadquarters: Boolean(existing?.isHeadquarters),
                      isActive: existing?.isActive !== false,
                      createdAt: existing?.createdAt || Date.now()
                    });
                    setEditingBranchId(null);
                    showToast(`Updated branch "${cleanName}" (${cleanCode})`);
                  } else {
                    await saveBranch({
                      id: `branch-${Date.now()}`,
                      name: cleanName,
                      code: cleanCode,
                      address: branchAddressInput.trim(),
                      phone: '',
                      gstin: shopConfig.gstin,
                      isHeadquarters: branches.length === 0,
                      isActive: true,
                      createdAt: Date.now()
                    });
                    showToast(`Branch "${cleanName}" (${cleanCode}) created`);
                  }
                  setBranchNameInput('');
                  setBranchCodeInput('');
                  setBranchAddressInput('');
                }}
                className="rounded-xl bg-[#171717] px-4 py-2 font-bold text-white"
              >
                {editingBranchId ? 'Save Changes' : 'Add Branch'}
              </button>
            </div>
          </div>
          <div className="mc-table-shell">
            <div className="overflow-x-auto">
              <table className="mc-table mc-table--compact">
                <thead>
                  <tr>
                    <th>Branch Name</th>
                    <th>Short Code</th>
                    <th>Address</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {branches.map((b) => (
                    <tr key={b.id}>
                      <td className="font-medium text-[#171717]">{b.name}</td>
                      <td className="font-mono text-[12px] font-bold text-[#171717] mc-num">{b.code || b.id}</td>
                      <td className="wrap-content max-w-[260px] text-[12px] text-[#525252]">{b.address || '—'}</td>
                      <td>
                        <span className="inline-flex rounded-full bg-[#DCF2E4] px-2.5 py-0.5 text-[11px] font-medium text-[#23613D]">
                          {b.isActive === false ? 'Inactive' : 'Active'}
                        </span>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBranchId(b.id);
                            setBranchNameInput(b.name);
                            setBranchCodeInput(b.code || '');
                            setBranchAddressInput(b.address || '');
                          }}
                          className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-3 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Super Admin Bulk Migration: Shift All Stock & Records to Target Branch */}
          {isSuperAdmin && branches.length > 0 && (
            <div className="space-y-2.5 rounded-xl border border-[#DCDCDC] bg-[#F5F5F5] p-3.5">
              <p className="text-xs font-extrabold text-[#171717]">Shift All Stock &amp; Records to Branch</p>
              <p className="text-[11px] text-[#646464]">
                Reassigns all devices (plus DefaultLocation), transactions, ledgers, dealers, repair tickets, deposits, POs, expenses &amp; reminders to the selected branch. Immutable audit logs remain untouched.
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Target Branch for Shift"
                  value={shiftTargetId}
                  onChange={(e) => setShiftTargetId(e.target.value)}
                  className="min-w-[180px] flex-1 rounded-xl border bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select Target Branch...</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code || b.id})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!shiftTargetId || shiftBusy}
                  onClick={async () => {
                    setShiftBusy(true);
                    setShiftResult(null);
                    try {
                      const res = await shiftAllRecordsToBranch(shiftTargetId);
                      setShiftResult(res);
                      showToast(`Shifted ${res.totalUpdated} record(s) cleanly`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Shift failed');
                    } finally {
                      setShiftBusy(false);
                    }
                  }}
                  className="rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {shiftBusy ? 'Shifting...' : 'Shift All Records'}
                </button>
              </div>
              {shiftResult && (
                <div className="rounded-xl bg-[#DCF2E4] px-3 py-2 text-[11px] font-semibold text-[#23613D]">
                  Total updated: {shiftResult.totalUpdated} record(s)
                  {Object.keys(shiftResult.breakdown).length > 0 && (
                    <span className="ml-1 font-normal">
                      ({Object.entries(shiftResult.breakdown).map(([k, v]) => `${k}: ${v}`).join(', ')})
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Super Admin Fresh Start: Permanently Remove Stock, Purchases, Sales, Cash & Wallet, and Repairs */}
          {isSuperAdmin && (
            <div className="space-y-2.5 rounded-xl border border-[#F3C5C5] bg-[#FDF2F2] p-3.5">
              <p className="text-xs font-extrabold text-[#A52A2A]">Reset Operational Data (Start Fresh)</p>
              <p className="text-[11px] text-[#7A2020]">
                Permanently deletes all stock/mobiles, purchases, sales, transactions, dues/ledgers, cash &amp; wallet accounts/transfers/expenses/deposits, and repair tickets.
                Preserves your <strong>Branches (MK / NMK)</strong>, users, roles, dealers, shop settings &amp; immutable audit logs.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder='Type RESET to confirm'
                  className="h-9 min-w-[180px] flex-1 rounded-xl border border-[#E5B4B4] bg-white px-3 text-xs font-semibold text-[#171717]"
                />
                <button
                  type="button"
                  disabled={resetBusy || resetConfirmText.trim() !== 'RESET'}
                  onClick={async () => {
                    setResetBusy(true);
                    setResetResult(null);
                    try {
                      const res = await resetOperationalData();
                      setResetResult(res);
                      setResetConfirmText('');
                      showToast(`Deleted ${res.totalDeleted} record(s) — fresh start ready`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Reset failed');
                    } finally {
                      setResetBusy(false);
                    }
                  }}
                  className="h-9 rounded-xl bg-[#A52A2A] px-4 text-xs font-bold text-white hover:bg-[#8A2222] disabled:opacity-45"
                >
                  {resetBusy ? 'Resetting...' : 'Clear Data & Start Fresh'}
                </button>
              </div>
              {resetResult && (
                <div className="space-y-1 rounded-xl bg-white px-3 py-2 text-[11px] text-[#171717] border border-[#E5B4B4]">
                  <p className="font-semibold text-[#23613D]">
                    Deleted {resetResult.totalDeleted} record(s)
                    {Object.keys(resetResult.breakdown).length > 0 && (
                      <span className="ml-1 font-normal text-[#525252]">
                        ({Object.entries(resetResult.breakdown).map(([k, v]) => `${k}: ${v}`).join(', ')})
                      </span>
                    )}
                  </p>
                  {Object.keys(resetResult.skipped).length > 0 && (
                    <p className="font-semibold text-[#A52A2A]">
                      Skipped (blocked by rules): {Object.entries(resetResult.skipped).map(([k, v]) => `${k} (${v})`).join(', ')}
                    </p>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5B4B4]/70 pt-2.5">
                <p className="text-[11px] text-[#7A2020]">
                  Also clear all follow-up reminders &amp; notification bell alerts.
                </p>
                <button
                  type="button"
                  disabled={notifClearBusy}
                  onClick={async () => {
                    setNotifClearBusy(true);
                    try {
                      const res = await clearRemindersAndNotifications();
                      showToast(`Cleared ${res.totalDeleted} reminder(s) & notification(s)`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Clear failed');
                    } finally {
                      setNotifClearBusy(false);
                    }
                  }}
                  className="h-8 rounded-xl border border-[#A52A2A]/40 bg-white px-3.5 text-[11px] font-bold text-[#A52A2A] hover:bg-[#A52A2A] hover:text-white disabled:opacity-45"
                >
                  {notifClearBusy ? 'Clearing...' : 'Clear Reminders & Notifications'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
