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
      <div className="page-section space-y-5">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          <Award className="h-5 w-5 text-[#171717]" /> Staff Profit-Linked Incentives
        </h1>
        <div className="rounded-2xl bg-[#171717] p-5 text-white shadow-sm">
          <p className="text-xs text-[#D4D4D4]">Available Points Balance (10 pts / ₹100 net gross profit)</p>
          <p className="mt-1 text-3xl font-extrabold">{balance} pts</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {REWARD_CATALOG.map((item) => (
            <div key={item.id} className="flex flex-col justify-between rounded-2xl bg-white p-4 shadow-sm text-xs">
              <div>
                <p className="font-extrabold text-slate-900">{item.title}</p>
                <p className="mt-1 font-bold text-[#171717]">{item.points} pts</p>
              </div>
              <button
                disabled={balance < item.points}
                onClick={async () => {
                  await redeemStaffPoints(item.points, item.title);
                  showToast(`Redeemed ${item.title}`);
                }}
                className="mt-3 rounded-xl bg-[#171717] py-2 font-bold text-white disabled:opacity-40"
              >
                Redeem
              </button>
            </div>
          ))}
        </div>

        <div className="mc-table-shell">
          <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#171717]">Points Ledger</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="mc-table mc-table--compact">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Invoice</th>
                  <th className="text-right">Points</th>
                </tr>
              </thead>
              <tbody>
                {myEntries.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="text-center text-[#646464]">No points entries yet.</td>
                  </tr>
                ) : (
                  myEntries.map((e) => (
                    <tr key={e.id}>
                      <td>{e.description}</td>
                      <td className="font-mono text-[12px] text-[#646464] mc-num">{e.invoiceNumber || '—'}</td>
                      <td className={`text-right font-semibold mc-num ${e.points >= 0 ? 'mc-profit' : 'mc-loss'}`}>
                        {e.points >= 0 ? `+${e.points}` : e.points} pts
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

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
          <div className="flex gap-2">
            <input value={branchNameInput} onChange={(e) => setBranchNameInput(e.target.value)} placeholder="New Branch Name" className="flex-1 rounded-xl border px-3 py-2" />
            <button
              onClick={async () => {
                if (!branchNameInput.trim()) return;
                await saveBranch({ id: `branch-${Date.now()}`, name: branchNameInput.trim(), code: branchNameInput.slice(0, 4).toUpperCase(), address: '', phone: '', gstin: shopConfig.gstin, isHeadquarters: false, isActive: true, createdAt: Date.now() });
                setBranchNameInput('');
                showToast('Branch created');
              }}
              className="rounded-xl bg-[#171717] px-4 py-2 font-bold text-white"
            >
              Add Branch
            </button>
          </div>
          <div className="mc-table-shell">
            <div className="overflow-x-auto">
              <table className="mc-table mc-table--compact">
                <thead>
                  <tr>
                    <th>Branch Name</th>
                    <th>Code</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {branches.map((b) => (
                    <tr key={b.id}>
                      <td className="font-medium text-[#171717]">{b.name}</td>
                      <td className="font-mono text-[12px] text-[#646464] mc-num">{b.code || b.id}</td>
                      <td>
                        <span className="inline-flex rounded-full bg-[#DCE8E2] px-2.5 py-0.5 text-[11px] font-medium text-[#1A4A33]">
                          {b.isActive === false ? 'Inactive' : 'Active'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
