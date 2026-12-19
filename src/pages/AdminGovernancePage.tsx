import React, { useState } from 'react';
import { Activity, Award, Download, Shield } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { formatDateTime } from '../services/gstAndMath';
import { exportGenericCsv } from '../services/exporters';
import { DEFAULT_ROLES } from '../services/rbac';

const REWARD_CATALOG = [
  { id: 'r1', title: 'Amazon / Flipkart ₹500 Voucher', points: 500 },
  { id: 'r2', title: 'Team Lunch / Coffee Bonus (₹1,000)', points: 1000 },
  { id: 'r3', title: 'Top Performer Monthly Bonus (₹2,500)', points: 2500 }
];

export const AdminGovernancePage: React.FC<{ section: 'points' | 'audit' | 'governance' }> = ({ section }) => {
  const {
    currentUser,
    users,
    roles,
    branches,
    rewardLedger,
    auditLogs,
    shopConfig,
    isAdmin,
    isSuperAdmin,
    devices,
    transactions,
    redeemStaffPoints,
    approveUserAccount,
    toggleUserStatus,
    transferSuperAdmin,
    saveRoleDefinition,
    saveBranch,
    saveShopConfig,
    showToast
  } = useMobiCart();

  const [severityFilter, setSeverityFilter] = useState('All');
  const [branchNameInput, setBranchNameInput] = useState('');
  const [shopNameInput, setShopNameInput] = useState(shopConfig.shopName);
  const [gstinInput, setGstinInput] = useState(shopConfig.gstin);

  if (section === 'points') {
    const myEntries = rewardLedger.filter((r) => r.staffId === currentUser?.id);
    const balance = myEntries.reduce((a, r) => a + r.points, 0);
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          <Award className="h-5 w-5 text-[#134E35]" /> Staff Profit-Linked Incentives
        </h1>
        <div className="rounded-2xl bg-[#134E35] p-5 text-white shadow-sm">
          <p className="text-xs text-emerald-200">Available Points Balance (10 pts / ₹100 net gross profit)</p>
          <p className="mt-1 text-3xl font-extrabold">{balance} pts</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {REWARD_CATALOG.map((item) => (
            <div key={item.id} className="flex flex-col justify-between rounded-2xl bg-white p-4 shadow-sm text-xs">
              <div>
                <p className="font-extrabold text-slate-900">{item.title}</p>
                <p className="mt-1 font-bold text-[#134E35]">{item.points} pts</p>
              </div>
              <button
                disabled={balance < item.points}
                onClick={async () => {
                  await redeemStaffPoints(item.points, item.title);
                  showToast(`Redeemed ${item.title}`);
                }}
                className="mt-3 rounded-xl bg-[#134E35] py-2 font-bold text-white disabled:opacity-40"
              >
                Redeem
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm text-xs">
          <h2 className="font-extrabold">Points Ledger</h2>
          {myEntries.map((e) => (
            <div key={e.id} className="flex justify-between border-b py-2 last:border-0">
              <span>{e.description} ({e.invoiceNumber})</span>
              <span className={`font-bold ${e.points >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {e.points >= 0 ? `+${e.points}` : e.points} pts
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'audit') {
    const logs = auditLogs
      .filter((l) => severityFilter === 'All' || l.severity === severityFilter)
      .sort((a, b) => b.timestamp - a.timestamp);
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <Activity className="h-5 w-5 text-[#134E35]" /> Immutable Audit Trail ({logs.length})
          </h1>
          <div className="flex gap-2">
            {['All', 'info', 'warning', 'critical'].map((s) => (
              <button key={s} onClick={() => setSeverityFilter(s)} className={`rounded-xl px-3 py-1.5 text-xs font-bold ${severityFilter === s ? 'bg-[#134E35] text-white' : 'bg-white shadow-sm'}`}>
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
              className="flex items-center gap-1 rounded-xl bg-[#134E35] px-3 py-1.5 text-xs font-bold text-white"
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
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
        <Shield className="h-5 w-5 text-[#134E35]" /> User Management, RBAC &amp; Store Governance
      </h1>

      {/* Users & Approval Queue */}
      <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm text-xs">
        <h2 className="text-sm font-extrabold">Staff Users &amp; Admin Approval Queue ({users.length})</h2>
        {users.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
            <div>
              <p className="font-extrabold text-slate-900">{u.name} ({u.role}) {u.isCashHandler ? '• Cash Handler' : ''}</p>
              <p className="text-slate-500">{u.email} • Branch: {u.branchId || 'Unassigned'} • Status: <strong>{u.status}</strong></p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(u.status || '').toLowerCase() === 'pending' && (
                <>
                  <button onClick={() => approveUserAccount(u, u.role || 'Seller', branches[0]?.id || 'branch-kora', false)} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white">Approve</button>
                  <button onClick={() => approveUserAccount(u, 'Cashier', branches[0]?.id || 'branch-kora', true)} className="rounded-lg bg-indigo-600 px-2.5 py-1 font-bold text-white">Approve as Cash Handler</button>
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
                  className="rounded-lg border border-rose-300 px-2.5 py-1 font-bold text-rose-700"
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
                  className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-900"
                >
                  Transfer Super Admin
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Role Financial & Module Toggles */}
      <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm text-xs">
        <h2 className="text-sm font-extrabold">RBAC Role Matrix &amp; Cost Concealment Guardrails</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {allRoles.map((role) => (
            <div key={role.id} className="rounded-xl border p-3 space-y-2">
              <p className="font-extrabold text-[#134E35]">{role.name} ({role.branchRestriction})</p>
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
            <button onClick={() => saveShopConfig({ ...shopConfig, shopName: shopNameInput, gstin: gstinInput }).then(() => showToast('Saved Shop Config'))} className="rounded-xl bg-[#134E35] px-4 py-2 font-bold text-white">Save Profile</button>
            <button
              onClick={() => {
                const payload = JSON.stringify({ shopConfig, branches, devices, transactions, exportedAt: Date.now() }, null, 2);
                const blob = new Blob([payload], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `MobiCart_Snapshot_${Date.now()}.json`;
                a.click();
              }}
              className="rounded-xl border border-emerald-700 px-4 py-2 font-bold text-[#134E35]"
            >
              Export JSON Snapshot
            </button>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-extrabold">Branches ({branches.length})</h2>
          <div className="flex gap-2">
            <input value={branchNameInput} onChange={(e) => setBranchNameInput(e.target.value)} placeholder="New Branch Name" className="flex-1 rounded-xl border px-3 py-2" />
            <button
              onClick={async () => {
                if (!branchNameInput.trim()) return;
                await saveBranch({ id: `branch-${Date.now()}`, name: branchNameInput.trim(), code: branchNameInput.slice(0, 4).toUpperCase(), address: '', phone: '', gstin: shopConfig.gstin, isHeadquarters: false, isActive: true, createdAt: Date.now() });
                setBranchNameInput('');
                showToast('Branch created');
              }}
              className="rounded-xl bg-[#134E35] px-4 py-2 font-bold text-white"
            >
              Add Branch
            </button>
          </div>
          {branches.map((b) => (
            <div key={b.id} className="rounded-xl bg-slate-50 px-3 py-2 font-semibold">{b.name} ({b.code || b.id})</div>
          ))}
        </div>
      </div>
    </div>
  );
};
