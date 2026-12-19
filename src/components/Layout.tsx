import React, { useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Calculator,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  History,
  Home,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  RotateCcw,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Store,
  Truck,
  Wallet,
  Wifi,
  WifiOff,
  Wrench,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';

export type WebRoute =
  | 'dashboard'
  | 'buy'
  | 'sell'
  | 'stock'
  | 'sold'
  | 'transactions'
  | 'reports'
  | 'buyback'
  | 'diagnostics'
  | 'repair'
  | 'returns'
  | 'cash_register'
  | 'dues'
  | 'kyc'
  | 'vendors_po'
  | 'gst'
  | 'points'
  | 'audit'
  | 'governance';

interface NavItem {
  id: WebRoute;
  label: string;
  icon: React.ReactNode;
  sellerAllowed?: boolean;
  adminOnly?: boolean;
  moduleKey?: string;
}

export const Layout: React.FC<{
  activeRoute: WebRoute;
  onNavigate: (r: WebRoute) => void;
  children: React.ReactNode;
}> = ({ activeRoute, onNavigate, children }) => {
  const {
    currentUser,
    activeRole,
    isSeller,
    isAdmin,
    branches,
    selectedBranchId,
    setSelectedBranchId,
    syncState,
    latencyMs,
    retrySeconds,
    offlineQueue,
    followUps,
    appNotifications,
    unreadNotifications,
    overrideRequests,
    users,
    shopConfig,
    toast,
    logout,
    completeFollowUp,
    broadcastNotificationToAllUsers,
    markAppNotificationRead,
    markAllAppNotificationsRead,
    hasPermission
  } = useMobiCart();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [pushPerm, setPushPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const activeReminders = followUps.filter((f) => !f.completed);
  const pendingOverrides = overrideRequests.filter((o) => o.status === 'pending');
  const pendingUsers = users.filter((u) => (u.status || '').toLowerCase() === 'pending');
  const badgeTotal =
    activeReminders.length + unreadNotifications.length + (isAdmin ? pendingOverrides.length + pendingUsers.length : 0);

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <Home className="h-4 w-4" />, sellerAllowed: true },
    { id: 'buy', label: 'Buy Mobile', icon: <ShoppingCart className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'buy_phone' },
    { id: 'sell', label: 'Sell Mobile (POS)', icon: <ShoppingBag className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'sell_phone' },
    { id: 'stock', label: 'Stock & Labels', icon: <Package className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'inventory_management' },
    { id: 'sold', label: 'Sold Register', icon: <CheckCircle2 className="h-4 w-4" />, sellerAllowed: true },
    { id: 'transactions', label: 'Transaction History', icon: <History className="h-4 w-4" />, moduleKey: 'transaction_history' },
    { id: 'repair', label: 'Repair Desk', icon: <Wrench className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'repair_desk' },
    { id: 'cash_register', label: 'Cash Register', icon: <Wallet className="h-4 w-4" />, sellerAllowed: true },
    { id: 'points', label: 'Staff Points', icon: <Award className="h-4 w-4" />, sellerAllowed: true },
    { id: 'buyback', label: 'Assess Phone Health & Buyback', icon: <Calculator className="h-4 w-4" />, moduleKey: 'buy_back_guess' },
    { id: 'returns', label: 'Returns & Lots', icon: <RotateCcw className="h-4 w-4" />, adminOnly: true },
    { id: 'dues', label: 'CRM & Dues (AR)', icon: <CreditCard className="h-4 w-4" />, moduleKey: 'dues_management' },
    { id: 'kyc', label: 'KYC Register', icon: <ClipboardList className="h-4 w-4" />, moduleKey: 'kyc_register' },
    { id: 'vendors_po', label: 'Vendors & POs (AP)', icon: <Truck className="h-4 w-4" />, adminOnly: true },
    { id: 'gst', label: 'GST Compliance', icon: <FileSpreadsheet className="h-4 w-4" />, adminOnly: true },
    { id: 'reports', label: 'Reports & P&L', icon: <BarChart3 className="h-4 w-4" />, adminOnly: true },
    { id: 'audit', label: 'Audit Trail', icon: <Activity className="h-4 w-4" />, adminOnly: true },
    { id: 'governance', label: 'Admin & Roles', icon: <Shield className="h-4 w-4" />, adminOnly: true }
  ];

  const visibleNav = navItems.filter((item) => {
    if (isAdmin) return true;
    if (item.adminOnly) return false;
    if (isSeller) return Boolean(item.sellerAllowed);
    return item.moduleKey ? hasPermission(item.moduleKey, 'view') : true;
  });

  const branchLocked = activeRole.branchRestriction !== 'ALL_BRANCHES' && currentUser?.branchId && currentUser.branchId !== 'ALL';

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white p-4 border-r border-emerald-100">
      <div>
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <img src="./mobicart-logo.jpg" alt="MobiCart" className="h-9 w-9 rounded-xl object-cover shadow-sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-slate-900">{shopConfig.shopName || 'MobiCart'}</p>
            <p className="truncate text-[11px] font-medium text-emerald-700">
              {activeRole.name} {currentUser?.isCashHandler ? '• Cash Handler' : ''}
            </p>
          </div>
        </div>
        <nav className="space-y-1">
          {visibleNav.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                activeRoute === item.id
                  ? 'bg-[#D1FAE5] text-[#134E35]'
                  : 'text-slate-600 hover:bg-emerald-50 hover:text-slate-900'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
              {item.id === 'governance' && isAdmin && pendingUsers.length > 0 && (
                <span className="ml-auto rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pendingUsers.length}
                </span>
              )}
              {item.id === 'sell' && isAdmin && pendingOverrides.length > 0 && (
                <span className="ml-auto rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pendingOverrides.length}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>
      <div className="border-t border-slate-100 pt-3">
        <div className="mb-2 px-2">
          <p className="truncate text-xs font-bold text-slate-800">{currentUser?.name}</p>
          <p className="truncate text-[11px] text-slate-500">{currentUser?.email}</p>
        </div>
        <button
          onClick={() => logout()}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
        >
          <LogOut className="h-4 w-4" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F2FBF6]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 bg-white shadow-2xl">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        {/* Topbar */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-emerald-100 bg-white/90 px-4 py-2.5 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setMobileOpen(true)} className="rounded-lg p-1.5 hover:bg-emerald-50 lg:hidden">
              <Menu className="h-5 w-5 text-slate-700" />
            </button>
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1">
              <Store className="h-3.5 w-3.5 text-[#134E35]" />
              <select
                disabled={Boolean(branchLocked)}
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#134E35] focus:outline-none"
              >
                {!branchLocked && <option value="ALL">All Branches</option>}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Connectivity / Offline Sync Badge */}
            <div
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                syncState === 'online'
                  ? 'bg-emerald-100 text-emerald-800'
                  : syncState === 'syncing'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-rose-100 text-rose-800'
              }`}
            >
              {syncState === 'online' ? (
                <Wifi className="h-3 w-3" />
              ) : syncState === 'syncing' ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              <span>
                {syncState === 'online'
                  ? `Synced${latencyMs ? ` • ${latencyMs}ms` : ''}`
                  : syncState === 'syncing'
                    ? 'Syncing...'
                    : `Offline (${retrySeconds}s)`}
              </span>
              {offlineQueue.length > 0 && (
                <span className="rounded-full bg-amber-600 px-1.5 text-[10px] text-white">
                  {offlineQueue.length} queued
                </span>
              )}
            </div>

            <button
              onClick={() => setNotifOpen(true)}
              className="relative rounded-xl border border-slate-200 bg-white p-2 hover:bg-emerald-50"
            >
              <Bell className="h-4 w-4 text-slate-700" />
              {badgeTotal > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">
                  {badgeTotal}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 md:p-6 lg:pb-6">{children}</main>

        {/* Mobile Sticky Bottom Navigation Bar (Retains Transaction History as top-level tab) */}
        <nav className="no-print fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-emerald-100 bg-white/95 py-1.5 backdrop-blur lg:hidden">
          <button
            onClick={() => onNavigate('dashboard')}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'dashboard' ? 'text-[#134E35]' : 'text-slate-500'}`}
          >
            <Home className="h-5 w-5" />
            <span>Home</span>
          </button>
          <button
            onClick={() => onNavigate('stock')}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'stock' ? 'text-[#134E35]' : 'text-slate-500'}`}
          >
            <Package className="h-5 w-5" />
            <span>Stock</span>
          </button>
          <button
            onClick={() => onNavigate(isSeller && !hasPermission('transaction_history', 'view') ? 'sold' : 'transactions')}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'transactions' || (isSeller && activeRoute === 'sold') ? 'text-[#134E35]' : 'text-slate-500'}`}
          >
            <History className="h-5 w-5" />
            <span>{isSeller && !hasPermission('transaction_history', 'view') ? 'Sold' : 'History'}</span>
          </button>
          {isAdmin ? (
            <button
              onClick={() => onNavigate('reports')}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'reports' ? 'text-[#134E35]' : 'text-slate-500'}`}
            >
              <BarChart3 className="h-5 w-5" />
              <span>Reports</span>
            </button>
          ) : (
            <button
              onClick={() => onNavigate('sell')}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'sell' ? 'text-[#134E35]' : 'text-slate-500'}`}
            >
              <ShoppingBag className="h-5 w-5" />
              <span>Sell</span>
            </button>
          )}
          <button
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold text-slate-500"
          >
            <Menu className="h-5 w-5" />
            <span>More</span>
          </button>
        </nav>
      </div>

      {/* Notifications Sheet */}
      {notifOpen && (
        <div className="no-print fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Notifications &amp; Push Alerts</h3>
              <div className="flex items-center gap-2">
                {unreadNotifications.length > 0 && (
                  <button
                    onClick={() => markAllAppNotificationsRead()}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700"
                  >
                    Mark All Read
                  </button>
                )}
                <button onClick={() => setNotifOpen(false)}>
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {pushPerm === 'default' && (
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs font-bold text-emerald-900">Enable desktop/mobile browser push alerts</p>
                <button
                  onClick={async () => {
                    if (typeof window !== 'undefined' && 'Notification' in window) {
                      const res = await Notification.requestPermission();
                      setPushPerm(res);
                    }
                  }}
                  className="rounded-lg bg-[#134E35] px-3 py-1.5 text-xs font-bold text-white"
                >
                  Enable Push
                </button>
              </div>
            )}

            {isAdmin && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-extrabold text-slate-900">Notify All Users (Push + In-App)</p>
                <input
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="Alert title"
                  className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs"
                />
                <textarea
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value)}
                  placeholder="Alert message for all staff..."
                  rows={2}
                  className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  onClick={async () => {
                    await broadcastNotificationToAllUsers(broadcastTitle, broadcastBody);
                    setBroadcastTitle('');
                    setBroadcastBody('');
                  }}
                  className="w-full rounded-lg bg-[#134E35] py-2 text-xs font-bold text-white"
                >
                  Send Push &amp; In-App Alert
                </button>
              </div>
            )}

            {isAdmin && pendingOverrides.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                <p className="text-xs font-bold text-rose-800">
                  {pendingOverrides.length} Pending Price Override Request(s)
                </p>
                <button
                  onClick={() => {
                    setNotifOpen(false);
                    onNavigate('sell');
                  }}
                  className="mt-1 text-xs font-semibold text-rose-700 underline"
                >
                  Open POS Overrides Queue →
                </button>
              </div>
            )}

            {appNotifications.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-slate-700">Team &amp; Activity Alerts ({unreadNotifications.length} unread)</p>
                {appNotifications.slice(0, 12).map((n) => {
                  const isUnread = unreadNotifications.some((u) => u.id === n.id);
                  return (
                    <div key={n.id} className={`rounded-xl border p-3 ${isUnread ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-extrabold text-slate-900">{n.title}</p>
                        {isUnread && (
                          <button
                            onClick={() => markAppNotificationRead(n)}
                            className="shrink-0 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {n.createdBy} • {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-extrabold text-slate-700">Active Reminders ({activeReminders.length})</p>
              {activeReminders.length === 0 ? (
                <p className="text-sm text-slate-500">No active reminders.</p>
              ) : (
                activeReminders.map((r) => (
                  <div key={r.id} className="rounded-xl border border-slate-200 p-3">
                    <p className="text-xs font-bold text-[#134E35]">{r.title}</p>
                    <p className="text-xs text-slate-600">{r.notes}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">{new Date(r.scheduledAt).toLocaleString()}</span>
                      <button
                        onClick={() => completeFollowUp(r)}
                        className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                      >
                        Mark Complete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="no-print fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
