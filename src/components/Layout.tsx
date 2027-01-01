import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  History,
  Home,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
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
import { UserSecurityModal } from './SecuritySettingsModule';

export type WebRoute =
  | 'dashboard'
  | 'buy'
  | 'sell'
  | 'stock'
  | 'sold'
  | 'transactions'
  | 'reports'
  | 'repair'
  | 'returns'
  | 'cash_register'
  | 'dues'
  | 'kyc'
  | 'vendors_po'
  | 'gst'
  | 'audit'
  | 'governance';

interface NavItem {
  id: WebRoute;
  label: string;
  icon: React.ReactNode;
  sellerAllowed?: boolean;
  adminOnly?: boolean;
  superAdminOnly?: boolean;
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
    isSuperAdmin,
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
    timeoutWarningSeconds,
    stayLoggedIn,
    completeFollowUp,
    broadcastNotificationToAllUsers,
    markAppNotificationRead,
    markAllAppNotificationsRead,
    hasPermission
  } = useMobiCart();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mobicart_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mobicart_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [notifOpen, setNotifOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);

  // Global Escape-key handler: closes ANY open popup dialog, modal, drawer, or lightbox
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (notifOpen) {
        setNotifOpen(false);
        return;
      }
      if (mobileOpen) {
        setMobileOpen(false);
        return;
      }
      const overlays = Array.from(document.querySelectorAll<HTMLElement>('.fixed.inset-0')).filter((el) => {
        const style = window.getComputedStyle(el);
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          Number.parseFloat(style.opacity || '1') > 0
        );
      });
      if (overlays.length === 0) return;

      // Pick the topmost overlay (highest z-index, DOM order tie-break)
      const ranked = overlays
        .map((el, idx) => ({ el, idx, z: Number.parseInt(window.getComputedStyle(el).zIndex, 10) || 0 }))
        .sort((a, b) => (a.z !== b.z ? b.z - a.z : b.idx - a.idx));
      const top = ranked[0].el;

      // 1) Prefer an explicit close / cancel button inside the dialog
      const closeBtn =
        top.querySelector<HTMLButtonElement>('button[aria-label="Close" i]') ||
        top.querySelector<HTMLButtonElement>('button[title="Close" i]') ||
        Array.from(top.querySelectorAll<HTMLButtonElement>('button')).find((btn) =>
          Boolean(btn.querySelector('svg.lucide-x'))
        );
      if (closeBtn) {
        closeBtn.click();
        return;
      }

      // 2) Fallback: click the backdrop element itself
      top.click();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notifOpen, mobileOpen]);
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
    { id: 'dashboard', label: 'Dashboard', icon: <Home className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'dashboard_analytics' },
    { id: 'buy', label: 'Buy Mobile', icon: <ShoppingCart className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'buy_phone' },
    { id: 'sell', label: 'Sell Mobile', icon: <ShoppingBag className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'sell_phone' },
    { id: 'stock', label: 'Stock & Labels', icon: <Package className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'inventory_management' },
    { id: 'sold', label: 'Sold Register', icon: <CheckCircle2 className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'sell_phone' },
    { id: 'transactions', label: 'Transaction History', icon: <History className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'transaction_history' },
    { id: 'repair', label: 'Service Desk', icon: <Wrench className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'repair_desk' },
    { id: 'cash_register', label: 'Cash & Wallet', icon: <Wallet className="h-4 w-4" />, sellerAllowed: true, moduleKey: 'cash_register' },
    { id: 'dues', label: 'CRM & Dues (AR)', icon: <CreditCard className="h-4 w-4" />, moduleKey: 'dues_management' },
    { id: 'kyc', label: 'KYC Register', icon: <ClipboardList className="h-4 w-4" />, moduleKey: 'kyc_register' },
    { id: 'vendors_po', label: 'Vendors & POs (AP)', icon: <Truck className="h-4 w-4" />, moduleKey: 'dealer_buy' },
    { id: 'gst', label: 'GST Compliance', icon: <FileSpreadsheet className="h-4 w-4" />, moduleKey: 'gst_compliance' },
    { id: 'reports', label: 'Reports & P&L', icon: <BarChart3 className="h-4 w-4" />, adminOnly: true, moduleKey: 'dashboard_analytics' },
    { id: 'audit', label: 'Audit Trail', icon: <Activity className="h-4 w-4" />, superAdminOnly: true, moduleKey: 'audit_trail' },
    { id: 'governance', label: 'Settings', icon: <Settings className="h-4 w-4" />, superAdminOnly: true }
  ];

  const visibleNav = navItems.filter((item) => {
    if (isSuperAdmin) return true;
    if (item.superAdminOnly) return false;
    if (item.adminOnly && !isAdmin) return false;
    if (item.moduleKey) return hasPermission(item.moduleKey, 'view');
    return isAdmin || Boolean(item.sellerAllowed);
  });

  const branchLocked = activeRole.branchRestriction !== 'ALL_BRANCHES' && currentUser?.branchId && currentUser.branchId !== 'ALL';
  const activeBranchName =
    selectedBranchId && selectedBranchId !== 'ALL'
      ? branches.find((b) => b.id === selectedBranchId)?.name || ''
      : '';
  const displayStoreName = activeBranchName || shopConfig.shopName || 'MobiCart';

  const SidebarContent = ({ collapsed = false }: { collapsed?: boolean }) => (
    <div className={`flex h-full flex-col justify-between border-r border-[#E6E6E6] bg-[#F7F7F7] transition-all duration-200 ${collapsed ? 'px-2.5 py-4' : 'p-3.5'}`}>
      <div className="min-w-0">
        <div className={`mb-5 flex items-center ${collapsed ? 'justify-center' : 'justify-between gap-2 px-1.5'}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="./mobicart-logo.jpg" alt="MobiCart" className="h-9 w-9 shrink-0 rounded-xl object-cover grayscale-[20%]" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold tracking-tight text-[#171717]" title={displayStoreName}>{displayStoreName}</p>
                <p className="truncate text-[11px] font-medium text-[#646464]">
                  {activeRole.name} {currentUser?.isCashHandler ? '• Cash Handler' : ''}
                </p>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="hidden min-h-0 h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#646464] hover:bg-[#E5E5E5] hover:text-[#171717] lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <div className="mb-3 flex justify-center">
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="hidden min-h-0 h-8 w-8 items-center justify-center rounded-full bg-[#EBEBEB] text-[#525252] hover:bg-[#DFDFDF] hover:text-[#171717] lg:inline-flex"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}
        <nav className="space-y-1">
          {visibleNav.map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                title={collapsed ? item.label : undefined}
                aria-label={item.label}
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`group relative flex min-h-0 w-full items-center ${collapsed ? 'justify-center px-0 py-1' : 'gap-2.5 px-1.5 py-1.5'} rounded-full text-left text-[13px] transition ${
                  active
                    ? 'font-bold text-[#171717]'
                    : 'font-medium text-[#525252] hover:bg-[#ECECEC] hover:text-[#171717]'
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                    active
                      ? 'bg-[#DFDFDF] text-[#171717]'
                      : 'text-[#222222] group-hover:bg-[#E5E5E5]'
                  }`}
                >
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
                {!collapsed && item.id === 'governance' && isAdmin && pendingUsers.length > 0 && (
                  <span className="ml-auto rounded-full bg-[#ECE4CF] px-2 py-0.5 text-[10px] font-bold text-[#524014]">
                    {pendingUsers.length}
                  </span>
                )}
                {!collapsed && item.id === 'sell' && isAdmin && pendingOverrides.length > 0 && (
                  <span className="ml-auto rounded-full bg-[#EBD9D9] px-2 py-0.5 text-[10px] font-bold text-[#6B2121]">
                    {pendingOverrides.length}
                  </span>
                )}
                {collapsed && ((item.id === 'governance' && isAdmin && pendingUsers.length > 0) || (item.id === 'sell' && isAdmin && pendingOverrides.length > 0)) && (
                  <span className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-[#9B3131]" />
                )}
              </button>
            );
          })}
        </nav>
      </div>
      <div className="border-t border-[#E2E2E2] pt-3">
        {!collapsed && (
          <div className="mb-2 px-2">
            <p className="truncate text-xs font-bold text-[#171717]">{currentUser?.name}</p>
            <p className="truncate text-[11px] text-[#646464]">{currentUser?.email}</p>
          </div>
        )}
        <button
          onClick={() => {
            setSecurityModalOpen(true);
            setMobileOpen(false);
          }}
          title={collapsed ? 'Security & Sessions' : undefined}
          aria-label="Security & Sessions"
          className={`mb-1 flex min-h-0 w-full items-center ${collapsed ? 'justify-center px-0' : 'gap-2 px-3'} rounded-full py-2 text-xs font-semibold text-[#171717] hover:bg-[#E5E5E5]`}
        >
          <Shield className="h-4 w-4 shrink-0" /> {!collapsed && 'My Security'}
        </button>
        <button
          onClick={() => logout()}
          title={collapsed ? 'Sign Out' : undefined}
          aria-label="Sign Out"
          className={`flex min-h-0 w-full items-center ${collapsed ? 'justify-center px-0' : 'gap-2 px-3'} rounded-full py-2 text-xs font-semibold text-[#9B3131] hover:bg-[#EBD9D9]/60`}
        >
          <LogOut className="h-4 w-4 shrink-0" /> {!collapsed && 'Sign Out'}
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="flex min-h-dvh w-full bg-[#F7F7F7] text-[#171717]"
      data-compact-tables={shopConfig.displayPrefs?.compactTables ? '1' : '0'}
    >
      {/* Desktop Sidebar (240px expanded / 72px collapsed) */}
      <aside
        className={`no-print hidden shrink-0 transition-[width] duration-200 lg:block ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[240px]'
        }`}
      >
        <div className="sticky top-0 h-dvh overflow-y-auto overflow-x-hidden">
          <SidebarContent collapsed={sidebarCollapsed} />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="h-dvh w-72 overflow-y-auto bg-[#F7F7F7] shadow-2xl">
            <SidebarContent collapsed={false} />
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="main-workspace flex flex-col">
        {/* Topbar (58px height) */}
        <header className="no-print sticky top-0 z-30 flex h-[58px] shrink-0 items-center justify-between gap-3 border-b border-[#E6E6E6] bg-[#F7F7F7]/90 px-4 sm:px-6 lg:px-7 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setMobileOpen(true)} className="min-h-0 rounded-full p-2 hover:bg-[#E5E5E5] lg:hidden">
              <Menu className="h-5 w-5 text-[#171717]" />
            </button>
            <div className="flex items-center gap-1.5 rounded-full border border-[#DCDCDC] bg-[#EFEFEF] px-3 py-1.5">
              <Store className="h-3.5 w-3.5 text-[#171717]" />
              <select
                disabled={Boolean(branchLocked)}
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="bg-transparent text-xs font-semibold text-[#171717] focus:outline-none focus:ring-0 border-0"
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
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
                syncState === 'online'
                  ? 'bg-[#CDE8CF] text-[#234E29]'
                  : syncState === 'syncing'
                    ? 'bg-[#ECE4CF] text-[#524014]'
                    : 'bg-[#EBD9D9] text-[#6B2121]'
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
                  ? `Synced${shopConfig.displayPrefs?.showLatencyBadge !== false && latencyMs ? ` • ${latencyMs}ms` : ''}`
                  : syncState === 'syncing'
                    ? 'Syncing...'
                    : `Offline (${retrySeconds}s)`}
              </span>
              {offlineQueue.length > 0 && (
                <span className="rounded-full bg-[#171717] px-1.5 text-[10px] text-white">
                  {offlineQueue.length} queued
                </span>
              )}
            </div>

            <button
              onClick={() => setNotifOpen(true)}
              className="relative min-h-0 flex h-9 w-9 items-center justify-center rounded-full border border-[#DCDCDC] bg-[#EFEFEF] hover:bg-[#E2E2E2]"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4 text-[#171717]" />
              {badgeTotal > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-[#171717] px-1.5 text-[10px] font-bold text-white">
                  {badgeTotal}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="page-container flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-7 lg:py-6 lg:pb-8 xl:px-8">{children}</main>

        {/* Mobile Sticky Bottom Navigation Bar (Retains Transaction History as top-level tab) */}
        <nav className="no-print fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-[#E2E2E2] bg-[#F7F7F7]/95 py-1.5 backdrop-blur lg:hidden">
          <button
            onClick={() => onNavigate('dashboard')}
            className={`flex min-h-0 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'dashboard' ? 'text-[#171717]' : 'text-[#737373]'}`}
          >
            <Home className="h-5 w-5" />
            <span>Home</span>
          </button>
          <button
            onClick={() => onNavigate('stock')}
            className={`flex min-h-0 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'stock' ? 'text-[#171717]' : 'text-[#737373]'}`}
          >
            <Package className="h-5 w-5" />
            <span>Stock</span>
          </button>
          <button
            onClick={() => onNavigate(isSeller && !hasPermission('transaction_history', 'view') ? 'sold' : 'transactions')}
            className={`flex min-h-0 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'transactions' || (isSeller && activeRoute === 'sold') ? 'text-[#171717]' : 'text-[#737373]'}`}
          >
            <History className="h-5 w-5" />
            <span>{isSeller && !hasPermission('transaction_history', 'view') ? 'Sold' : 'History'}</span>
          </button>
          {isAdmin ? (
            <button
              onClick={() => onNavigate('reports')}
              className={`flex min-h-0 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'reports' ? 'text-[#171717]' : 'text-[#737373]'}`}
            >
              <BarChart3 className="h-5 w-5" />
              <span>Reports</span>
            </button>
          ) : (
            <button
              onClick={() => onNavigate('sell')}
              className={`flex min-h-0 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold ${activeRoute === 'sell' ? 'text-[#171717]' : 'text-[#737373]'}`}
            >
              <ShoppingBag className="h-5 w-5" />
              <span>Sell</span>
            </button>
          )}
          <button
            onClick={() => setMobileOpen(true)}
            className="flex min-h-0 flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold text-[#737373]"
          >
            <Menu className="h-5 w-5" />
            <span>More</span>
          </button>
        </nav>
      </div>

      {/* Notifications Sheet */}
      {notifOpen && (
        <div className="no-print fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-md overflow-y-auto bg-[#F7F7F7] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#171717]">Notifications &amp; Push Alerts</h3>
              <div className="flex items-center gap-2">
                {unreadNotifications.length > 0 && (
                  <button
                    onClick={() => markAllAppNotificationsRead()}
                    className="min-h-0 rounded-full bg-[#E5E5E5] px-3 py-1 text-[11px] font-bold text-[#171717]"
                  >
                    Mark All Read
                  </button>
                )}
                <button onClick={() => setNotifOpen(false)} className="mc-action-btn">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {pushPerm === 'default' && (
              <div className="flex items-center justify-between gap-2 rounded-[18px] border border-[#DCDCDC] bg-[#EFEFEF] p-3.5">
                <p className="text-xs font-semibold text-[#171717]">Enable desktop/mobile browser push alerts</p>
                <button
                  onClick={async () => {
                    if (typeof window !== 'undefined' && 'Notification' in window) {
                      const res = await Notification.requestPermission();
                      setPushPerm(res);
                    }
                  }}
                  className="min-h-0 shrink-0 rounded-full bg-[#171717] px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  Enable Push
                </button>
              </div>
            )}

            {isAdmin && (
              <div className="space-y-2 rounded-[18px] border border-[#DCDCDC] bg-[#EFEFEF] p-3.5">
                <p className="text-xs font-extrabold text-[#171717]">Notify All Users (Push + In-App)</p>
                <input
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="Alert title"
                  className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 text-xs"
                />
                <textarea
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value)}
                  placeholder="Alert message for all staff..."
                  rows={2}
                  className="w-full rounded-xl border border-[#D4D4D4] bg-white px-3 py-2 text-xs"
                />
                <button
                  onClick={async () => {
                    await broadcastNotificationToAllUsers(broadcastTitle, broadcastBody);
                    setBroadcastTitle('');
                    setBroadcastBody('');
                  }}
                  className="w-full rounded-full bg-[#171717] py-2 text-xs font-bold text-white hover:bg-[#2A2A2A]"
                >
                  Send Push &amp; In-App Alert
                </button>
              </div>
            )}

            {isAdmin && pendingOverrides.length > 0 && (
              <div className="rounded-[18px] border border-[#DFC4C4] bg-[#EBD9D9] p-3.5">
                <p className="text-xs font-bold text-[#6B2121]">
                  {pendingOverrides.length} Pending Price Override Request(s)
                </p>
                <button
                  onClick={() => {
                    setNotifOpen(false);
                    onNavigate('sell');
                  }}
                  className="mt-1 min-h-0 text-xs font-semibold text-[#6B2121] underline"
                >
                  Open POS Overrides Queue →
                </button>
              </div>
            )}

            {appNotifications.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-[#525252]">Team &amp; Activity Alerts ({unreadNotifications.length} unread)</p>
                {appNotifications.slice(0, 12).map((n) => {
                  const isUnread = unreadNotifications.some((u) => u.id === n.id);
                  return (
                    <div key={n.id} className={`rounded-[18px] border p-3.5 ${isUnread ? 'border-[#171717]/25 bg-[#E5E5E5]' : 'border-[#DCDCDC] bg-[#EFEFEF]'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-extrabold text-[#171717]">{n.title}</p>
                        {isUnread && (
                          <button
                            onClick={() => markAppNotificationRead(n)}
                            className="min-h-0 shrink-0 rounded-full bg-[#CDE8CF] px-2.5 py-0.5 text-[10px] font-bold text-[#234E29]"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#525252]">{n.message}</p>
                      <p className="mt-1 text-[10px] text-[#737373]">
                        {n.createdBy} • {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-extrabold text-[#525252]">Active Reminders ({activeReminders.length})</p>
              {activeReminders.length === 0 ? (
                <p className="text-sm text-[#646464]">No active reminders.</p>
              ) : (
                activeReminders.map((r) => (
                  <div key={r.id} className="rounded-[18px] border border-[#DCDCDC] bg-[#EFEFEF] p-3.5">
                    <p className="text-xs font-bold text-[#171717]">{r.title}</p>
                    <p className="text-xs text-[#525252]">{r.notes}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-[11px] text-[#737373]">{new Date(r.scheduledAt).toLocaleString()}</span>
                      <button
                        onClick={() => completeFollowUp(r)}
                        className="min-h-0 rounded-full bg-[#CDE8CF] px-3 py-1 text-[11px] font-bold text-[#234E29]"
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
        <div className="no-print fixed bottom-5 right-5 z-50 rounded-full bg-[#171717] px-5 py-2.5 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* User Profile -> Security Modal (available to all roles) */}
      <UserSecurityModal open={securityModalOpen} onClose={() => setSecurityModalOpen(false)} />

      {/* Automatic Inactivity Timeout Warning (2 min before expiry) */}
      {timeoutWarningSeconds !== null && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-[22px] border border-[#DCDCDC] bg-white p-6 text-center shadow-2xl">
            <h3 className="text-base font-extrabold text-[#171717]">
              Session Expiring Soon
            </h3>
            <p className="mt-2 text-sm text-[#525252]">
              Your session is about to expire due to inactivity in{' '}
              <strong className="text-[#A52A2A]">
                {Math.floor(timeoutWarningSeconds / 60)}:{String(timeoutWarningSeconds % 60).padStart(2, '0')}
              </strong>.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F4F4F4]"
              >
                Logout
              </button>
              <button
                type="button"
                onClick={stayLoggedIn}
                className="min-h-0 rounded-full bg-[#171717] px-4 py-2 text-xs font-bold text-white hover:bg-[#2A2A2A]"
              >
                Stay Logged In
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
