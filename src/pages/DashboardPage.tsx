import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  History,
  Layers,
  Package,
  Share2,
  ShoppingBag,
  Sparkles,
  Truck,
  UserPlus,
  Wrench
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { WebRoute } from '../components/Layout';
import type { StockTabKey } from '../App';
import { DeviceStatus, TransactionType } from '../types/models';
import { formatCurrency } from '../services/gstAndMath';

export const DashboardPage: React.FC<{
  onNavigate: (r: WebRoute, opts?: { saleChannel?: 'Customer' | 'Dealer'; stockTab?: StockTabKey }) => void;
}> = ({ onNavigate }) => {
  const {
    devices,
    rawDevicesForAdmin,
    transactions,
    ledgerEntries,
    followUps,
    syncState,
    isSeller,
    isAdmin,
    activeRole,
    shopConfig,
    completeFollowUp,
    hasPermission,
    showToast
  } = useMobiCart();

  const [period, setPeriod] = useState<'today' | 'month'>('today');

  const activeStock = devices.filter((d) => d.status !== DeviceStatus.SOLD);
  const readyCount = activeStock.filter((d) => d.status === DeviceStatus.IN_STOCK && (d.readyToSell || d.diagnosticPassed)).length;
  const repairCount = activeStock.filter((d) => d.status === DeviceStatus.IN_REPAIR).length;
  const aging30Count = activeStock.filter((d) => d.purchasedAt > 0 && Date.now() - d.purchasedAt >= 30 * 86400000).length;

  const startMs =
    period === 'today'
      ? new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime()
      : new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();

  const periodSales = transactions.filter((t) => t.type === TransactionType.PHONE_SALE && t.timestamp >= startMs);
  const totalSales = periodSales.reduce((a, t) => a + (t.amount || 0), 0);
  const soldUnits = periodSales.reduce((a, t) => a + (t.itemCount || 1), 0);

  const periodBuys = transactions.filter(
    (t) => (t.type === TransactionType.CUSTOMER_BUY || t.type === TransactionType.DEALER_BUY) && t.timestamp >= startMs
  );
  const totalBuy = periodBuys.reduce((a, t) => a + (t.amount || 0), 0);
  const buyUnits = periodBuys.reduce((a, t) => a + (t.itemCount || 1), 0);

  const repairPipelineDevices = (isAdmin ? rawDevicesForAdmin : devices).filter(
    (d) => d.status !== DeviceStatus.SOLD && (d.status === DeviceStatus.IN_REPAIR || (!d.readyToSell && !d.diagnosticPassed))
  );
  const pipelineRepairValue = isAdmin
    ? repairPipelineDevices.reduce((a, d) => a + (d.buyPrice || 0) + (d.repairCost || 0), 0)
    : 0;

  const cashReceivable = ledgerEntries
    .filter((l) => !l.settled && l.amount > 0 && l.partyType === 'Customer' && l.entryType === 'Credit')
    .reduce((a, l) => a + l.amount, 0);

  const activeReminders = followUps.filter((f) => !f.completed).slice(0, 4);

  // Live Status Overview counts for ServiceBay-style donut chart
  const soldAllCount = devices.filter((d) => d.status === DeviceStatus.SOLD).length;
  const donutTotal = Math.max(1, readyCount + repairCount + soldAllCount);
  const donutRadius = 46;
  const donutCirc = 2 * Math.PI * donutRadius;
  const readyDash = (readyCount / donutTotal) * donutCirc;
  const repairDash = (repairCount / donutTotal) * donutCirc;
  const soldDash = (soldAllCount / donutTotal) * donutCirc;

  // Live 7-day Sales comparison (This Week vs Last Week) for ServiceBay bar chart
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayStart = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime();
  const weeklyBars = Array.from({ length: 7 }, (_, i) => {
    const dayStart = todayStart - (6 - i) * 86400000;
    const dayEnd = dayStart + 86400000;
    const prevStart = dayStart - 7 * 86400000;
    const prevEnd = dayEnd - 7 * 86400000;
    const curr = transactions
      .filter((t) => t.type === TransactionType.PHONE_SALE && t.timestamp >= dayStart && t.timestamp < dayEnd)
      .reduce((a, t) => a + (isSeller ? (t.itemCount || 1) : (t.amount || 0)), 0);
    const prev = transactions
      .filter((t) => t.type === TransactionType.PHONE_SALE && t.timestamp >= prevStart && t.timestamp < prevEnd)
      .reduce((a, t) => a + (isSeller ? (t.itemCount || 1) : (t.amount || 0)), 0);
    const buys = transactions
      .filter((t) => (t.type === TransactionType.CUSTOMER_BUY || t.type === TransactionType.DEALER_BUY) && t.timestamp >= dayStart && t.timestamp < dayEnd)
      .reduce((a, t) => a + (isAdmin ? (t.amount || 0) : (t.itemCount || 1)), 0);
    return {
      label: dayNames[new Date(dayStart).getDay()],
      curr,
      prev,
      buys
    };
  });
  const maxBar = Math.max(1, ...weeklyBars.map((b) => Math.max(b.curr, b.prev)));
  const maxInOutBar = Math.max(1, ...weeklyBars.map((b) => Math.max(b.curr, b.buys)));
  const hasWeeklySales = weeklyBars.some((b) => b.curr > 0 || b.prev > 0);
  const hasWeeklyInOut = weeklyBars.some((b) => b.curr > 0 || b.buys > 0);
  const fmtAxis = (v: number) => {
    if (isSeller) return String(Math.round(v));
    if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
    if (v >= 1000) return `₹${Math.round(v / 1000)}k`;
    return `₹${Math.round(v)}`;
  };

  return (
    <div className="page-section--dashboard space-y-5">
      {/* Minimal ServiceBay-style Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#171717]">
              {shopConfig.shopName || 'MobiCart'}
            </h1>
            <span className="rounded-full bg-[#DFDFDF] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#333333]">
              {activeRole.name}
            </span>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#646464]">
            <span className={`h-2 w-2 rounded-full ${syncState === 'online' ? 'bg-[#2C7250]' : 'bg-[#917121]'}`} />
            {syncState === 'online' ? 'Synced live' : 'Offline IndexedDB active'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isSeller && (
            <button
              onClick={() => onNavigate('diagnostics')}
              className="flex min-h-0 items-center gap-1.5 rounded-full border border-[#DCDCDC] bg-[#EFEFEF] px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-[#E2E2E2]"
            >
              <Wrench className="h-3.5 w-3.5" /> Assess Phone Health
            </button>
          )}
          <button
            onClick={() => onNavigate('sold')}
            className="flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2A2A2A]"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Sold Archive
          </button>
        </div>
      </div>

      {/* OVERVIEW — KPI Cards + Status Donut */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#646464]">Overview</span>
          <div className="flex rounded-full border border-[#DCDCDC] bg-[#EBEBEB] p-1 text-xs font-semibold">
            <button
              onClick={() => setPeriod('today')}
              className={`min-h-0 rounded-full px-3 py-1 transition ${period === 'today' ? 'bg-[#171717] text-white' : 'text-[#525252] hover:text-[#171717]'}`}
            >
              Today
            </button>
            <button
              onClick={() => setPeriod('month')}
              className={`min-h-0 rounded-full px-3 py-1 transition ${period === 'month' ? 'bg-[#171717] text-white' : 'text-[#525252] hover:text-[#171717]'}`}
            >
              This Month
            </button>
          </div>
        </div>

        <div className="dashboard-overview">
          {/* 4 KPI Cards (2×2 grid on left 58-62%) */}
          <div className="dashboard-kpis">
            <button
              type="button"
              onClick={() => onNavigate('sold')}
              className="flex min-h-[120px] flex-col justify-between rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-5 text-left transition hover:bg-[#E7E7E7]"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#333333]">
                <ShoppingBag className="h-4 w-4 text-[#171717]" />
                <span className="truncate">Total Sales</span>
              </div>
              <p className="metric-value mt-2 truncate text-[#171717]">
                {isSeller ? `${soldUnits} Sold` : formatCurrency(totalSales)}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#646464]">Completed revenue</span>
                <span className="rounded-full bg-[#DCF2E4] px-2.5 py-0.5 font-semibold text-[#23613D] mc-num">
                  {soldUnits} sold
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('buy')}
              className="flex min-h-[120px] flex-col justify-between rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-5 text-left transition hover:bg-[#E7E7E7]"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#333333]">
                <Package className="h-4 w-4 text-[#171717]" />
                <span className="truncate">Total Buy</span>
              </div>
              <p className="metric-value mt-2 truncate text-[#171717]">
                {isAdmin ? formatCurrency(totalBuy) : `${buyUnits} Bought`}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#646464]">Purchases</span>
                <span className="rounded-full bg-[#D4D4D4] px-2.5 py-0.5 font-semibold text-[#333333] mc-num">
                  {buyUnits} unit{buyUnits === 1 ? '' : 's'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('stock', { stockTab: 'floor' })}
              className="flex min-h-[120px] flex-col justify-between rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-5 text-left transition hover:bg-[#E7E7E7]"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#333333]">
                <Wrench className="h-4 w-4 text-[#171717]" />
                <span className="truncate">Pipeline Value</span>
              </div>
              <p className="metric-value mt-2 truncate text-[#171717]">
                {isAdmin ? formatCurrency(pipelineRepairValue) : `${repairPipelineDevices.length} Units`}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#646464]">Under repair</span>
                <span className="rounded-full bg-[#D4D4D4] px-2.5 py-0.5 font-semibold text-[#333333] mc-num">
                  {repairPipelineDevices.length} unit{repairPipelineDevices.length === 1 ? '' : 's'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('dues')}
              className="flex min-h-[120px] flex-col justify-between rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-5 text-left transition hover:bg-[#E7E7E7]"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#333333]">
                <ArrowDownLeft className="h-4 w-4 text-[#171717]" />
                <span className="truncate">Cash Receivable</span>
              </div>
              <p className={`metric-value mt-2 truncate ${cashReceivable > 0 ? 'mc-loss' : 'text-[#171717]'}`}>
                {formatCurrency(cashReceivable)}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#646464]">Pending dues</span>
                <span className={`rounded-full px-2.5 py-0.5 font-semibold ${cashReceivable > 0 ? 'bg-[#FDE3E3] text-[#A52A2A]' : 'bg-[#DCF2E4] text-[#23613D]'}`}>
                  {cashReceivable > 0 ? 'Due' : 'Clear'}
                </span>
              </div>
            </button>
          </div>

          {/* Status Overview Donut Chart (right 38-42%) */}
          <div className="flex min-h-[256px] flex-col justify-between rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-5">
            <h2 className="text-sm font-bold text-[#171717]">Status Overview</h2>
            <div className="my-2 flex flex-wrap items-center justify-around gap-5">
              <svg width="144" height="144" viewBox="0 0 136 136" className="-rotate-90 shrink-0" aria-label="Stock status breakdown">
                <circle cx="68" cy="68" r={donutRadius} fill="none" stroke="#DCDCDC" strokeWidth="22" />
                <circle
                  cx="68"
                  cy="68"
                  r={donutRadius}
                  fill="none"
                  stroke="#C4C4C4"
                  strokeWidth="22"
                  strokeDasharray={`${soldDash} ${donutCirc}`}
                  strokeDashoffset={0}
                />
                <circle
                  cx="68"
                  cy="68"
                  r={donutRadius}
                  fill="none"
                  stroke="#8A8A8A"
                  strokeWidth="22"
                  strokeDasharray={`${repairDash} ${donutCirc}`}
                  strokeDashoffset={-soldDash}
                />
                <circle
                  cx="68"
                  cy="68"
                  r={donutRadius}
                  fill="none"
                  stroke="#1E1E1E"
                  strokeWidth="22"
                  strokeDasharray={`${readyDash} ${donutCirc}`}
                  strokeDashoffset={-(soldDash + repairDash)}
                />
              </svg>
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-7">
                  <span className="flex items-center gap-2 font-medium text-[#333333]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#1E1E1E]" /> Ready to Sell
                  </span>
                  <span className="text-sm font-bold text-[#171717] mc-num">{readyCount}</span>
                </div>
                <div className="flex items-center justify-between gap-7">
                  <span className="flex items-center gap-2 font-medium text-[#333333]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#8A8A8A]" /> In Repair
                  </span>
                  <span className="text-sm font-bold text-[#171717] mc-num">{repairCount}</span>
                </div>
                <div className="flex items-center justify-between gap-7">
                  <span className="flex items-center gap-2 font-medium text-[#333333]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#C4C4C4]" /> Sold
                  </span>
                  <span className="text-sm font-bold text-[#171717] mc-num">{soldAllCount}</span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[#646464]">{activeStock.length} active device(s) in current branch view</p>
          </div>
        </div>

        {/* Side-by-Side Responsive Charts (Weekly Sales + Sales vs Purchases) */}
        <div className="dashboard-charts">
          <div className="flex min-h-[280px] flex-col justify-between rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#171717]">
                {isSeller ? 'Weekly Units Sold' : 'Weekly Sales'}
              </h2>
              <div className="flex items-center gap-4 text-[11px] font-medium text-[#525252]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#222222]" /> This Week
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#B5B5B5]" /> Last Week
                </span>
              </div>
            </div>
            {!hasWeeklySales ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#D4D4D4] bg-[#F5F5F5]/60 p-8 text-xs font-medium text-[#737373]">
                No sales recorded in the last 14 days.
              </div>
            ) : (
              <div className="flex flex-1 items-stretch gap-3">
                <div className="flex flex-col justify-between pb-6 text-right text-[10.5px] font-medium text-[#737373] mc-num">
                  <span>{fmtAxis(maxBar)}</span>
                  <span>{fmtAxis(maxBar / 2)}</span>
                  <span>{isSeller ? '0' : '₹0'}</span>
                </div>
                <div className="relative grid flex-1 grid-cols-7 gap-2 border-b border-dashed border-[#CCCCCC] pb-2">
                  {weeklyBars.map((bar) => (
                    <div key={bar.label} className="flex flex-col items-center justify-end gap-2">
                      <div className="flex h-44 items-end gap-1.5">
                        <div
                          title={`This week (${bar.label}): ${isSeller ? bar.curr : formatCurrency(bar.curr)}`}
                          style={{ height: `${bar.curr > 0 ? Math.max(6, Math.round((bar.curr / maxBar) * 100)) : 2}%` }}
                          className="w-3 rounded-t-full bg-[#222222] transition-all sm:w-3.5"
                        />
                        <div
                          title={`Last week (${bar.label}): ${isSeller ? bar.prev : formatCurrency(bar.prev)}`}
                          style={{ height: `${bar.prev > 0 ? Math.max(6, Math.round((bar.prev / maxBar) * 100)) : 2}%` }}
                          className="w-3 rounded-t-full bg-[#BDBDBD] transition-all sm:w-3.5"
                        />
                      </div>
                      <span className="text-[11px] font-medium text-[#525252]">{bar.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex min-h-[280px] flex-col justify-between rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#171717]">
                {isAdmin ? 'Sales vs Purchases (7 Days)' : 'Units Sold vs Purchased (7 Days)'}
              </h2>
              <div className="flex items-center gap-4 text-[11px] font-medium text-[#525252]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#1E1E1E]" /> Sales
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#9A9A9A]" /> Purchases
                </span>
              </div>
            </div>
            {!hasWeeklyInOut ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#D4D4D4] bg-[#F5F5F5]/60 p-8 text-xs font-medium text-[#737373]">
                No sales or purchase activity in the last 7 days.
              </div>
            ) : (
              <div className="flex flex-1 items-stretch gap-3">
                <div className="flex flex-col justify-between pb-6 text-right text-[10.5px] font-medium text-[#737373] mc-num">
                  <span>{fmtAxis(maxInOutBar)}</span>
                  <span>{fmtAxis(maxInOutBar / 2)}</span>
                  <span>{isAdmin ? '₹0' : '0'}</span>
                </div>
                <div className="relative grid flex-1 grid-cols-7 gap-2 border-b border-dashed border-[#CCCCCC] pb-2">
                  {weeklyBars.map((bar) => (
                    <div key={`io-${bar.label}`} className="flex flex-col items-center justify-end gap-2">
                      <div className="flex h-44 items-end gap-1.5">
                        <div
                          title={`Sales (${bar.label}): ${isAdmin ? formatCurrency(bar.curr) : bar.curr}`}
                          style={{ height: `${bar.curr > 0 ? Math.max(6, Math.round((bar.curr / maxInOutBar) * 100)) : 2}%` }}
                          className="w-3 rounded-t-full bg-[#1E1E1E] transition-all sm:w-3.5"
                        />
                        <div
                          title={`Purchases (${bar.label}): ${isAdmin ? formatCurrency(bar.buys) : bar.buys}`}
                          style={{ height: `${bar.buys > 0 ? Math.max(6, Math.round((bar.buys / maxInOutBar) * 100)) : 2}%` }}
                          className="w-3 rounded-t-full bg-[#9A9A9A] transition-all sm:w-3.5"
                        />
                      </div>
                      <span className="text-[11px] font-medium text-[#525252]">{bar.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* QUICK TRADE & SHORTCUTS (Row 1, Row 2, Row 3) */}
      {(() => {
        const canHealthBuyback = isAdmin || hasPermission('buy_back_guess', 'view') || hasPermission('phone_check', 'view');
        const canBuy = isAdmin || isSeller || hasPermission('buy_phone', 'view');
        const canDealerBuy = !isSeller && (isAdmin || hasPermission('dealer_buy', 'view'));
        const canSell = isAdmin || isSeller || hasPermission('sell_phone', 'view');
        const canReady = isAdmin || isSeller || hasPermission('share_stock', 'view');
        const canInventory = !isSeller && (isAdmin || hasPermission('inventory_management', 'view'));
        const canGrading = !isSeller && (isAdmin || hasPermission('inventory_management', 'edit'));
        const canAudit = !isSeller && (isAdmin || hasPermission('inventory_management', 'view'));
        const canHistory = isAdmin || hasPermission('transaction_history', 'view');

        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#646464]">Quick Trade &amp; Shortcuts</span>
              <span className="text-xs text-[#737373]">Select workflow</span>
            </div>

            {canHealthBuyback && (
              <button
                type="button"
                onClick={() => onNavigate('buyback')}
                className="flex w-full items-center justify-between gap-4 rounded-[22px] bg-[#1E1E1E] p-4 sm:p-5 text-left text-white transition hover:bg-[#2A2A2A]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10">
                    <Sparkles className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-bold">Assess Phone Health &amp; Buyback</p>
                      <span className="rounded-full bg-[#CDE8CF]/20 px-2.5 py-0.5 text-[10px] font-semibold text-[#CDE8CF]">
                        AI &amp; 13-PT CHECK
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#CCCCCC]">
                      Assess Phone Health &amp; Buyback, Diagnose Existing Stock &amp; Gemini AI offer estimate
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-[#CCCCCC]" />
              </button>
            )}

            {/* Row 1: Buy | Dealer Buy (Side by side) */}
            <div className="grid grid-cols-2 gap-3.5">
              <button
                type="button"
                disabled={!canBuy}
                onClick={() => onNavigate('buy')}
                className="rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] p-4 text-left transition hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E1E1E] text-white">
                  <UserPlus className="h-5 w-5" />
                </div>
                <p className="text-base font-bold text-[#171717]">Buy</p>
                <p className="text-xs font-medium text-[#646464]">Customer KYC</p>
              </button>

              <button
                type="button"
                disabled={!canDealerBuy}
                onClick={() => onNavigate('vendors_po')}
                className="rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] p-4 text-left transition hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#3B3B3B] text-white">
                  <Truck className="h-5 w-5" />
                </div>
                <p className="text-base font-bold text-[#171717]">Dealer Buy</p>
                <p className="text-xs font-medium text-[#646464]">Bulk B2B</p>
              </button>
            </div>

            {/* Row 2: Sell | Dealer Sell (Side by side) */}
            <div className="grid grid-cols-2 gap-3.5">
              <button
                type="button"
                disabled={!canSell}
                onClick={() => onNavigate('sell', { saleChannel: 'Customer' })}
                className="rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] p-4 text-left transition hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E1E1E] text-white">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <p className="text-base font-bold text-[#171717]">Sell</p>
                <p className="text-xs font-medium text-[#646464]">Retail POS</p>
              </button>

              <button
                type="button"
                disabled={!canSell}
                onClick={() => onNavigate('sell', { saleChannel: 'Dealer' })}
                className="rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] p-4 text-left transition hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#525252] text-white">
                  <Package className="h-5 w-5" />
                </div>
                <p className="text-base font-bold text-[#171717]">Dealer Sell</p>
                <p className="text-xs font-medium text-[#646464]">B2B Lot</p>
              </button>
            </div>

            {/* Row 3: Unified Inventory & Management Section */}
            <div className="rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-[#333333]">
                  Inventory &amp; Management
                </p>
                <span className="text-[11px] font-medium text-[#737373]">Grouped Shortcuts</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <button
                  type="button"
                  disabled={!canReady}
                  onClick={() => onNavigate('stock', { stockTab: 'ready' })}
                  className="flex flex-col items-center justify-center rounded-[18px] border border-[#DCDCDC] bg-[#F7F7F7] p-4 text-center transition hover:bg-[#E5E5E5] disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#DFDFDF] text-[#171717]">
                    <Share2 className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-bold text-[#171717]">Ready to Sell</p>
                  <p className="mt-0.5 text-[11px] text-[#646464]">Catalog &amp; Share</p>
                </button>

                <button
                  type="button"
                  disabled={!canInventory}
                  onClick={() => onNavigate('stock', { stockTab: 'overall' })}
                  className="flex flex-col items-center justify-center rounded-[18px] border border-[#DCDCDC] bg-[#F7F7F7] p-4 text-center transition hover:bg-[#E5E5E5] disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#DFDFDF] text-[#171717]">
                    <Layers className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-bold text-[#171717]">Inventory Management</p>
                  <p className="mt-0.5 text-[11px] text-[#646464]">Master branch stock</p>
                </button>

                <button
                  type="button"
                  disabled={!canGrading}
                  onClick={() => onNavigate('stock', { stockTab: 'grading' })}
                  className="flex flex-col items-center justify-center rounded-[18px] border border-[#DCDCDC] bg-[#F7F7F7] p-4 text-center transition hover:bg-[#E5E5E5] disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#DFDFDF] text-[#171717]">
                    <Award className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-bold text-[#171717]">Dealer Phone Grading</p>
                  <p className="mt-0.5 text-[11px] text-[#646464]">A/B/C &amp; refurb cost</p>
                </button>

                <button
                  type="button"
                  disabled={!canAudit}
                  onClick={() => onNavigate('stock', { stockTab: 'audit' })}
                  className="flex flex-col items-center justify-center rounded-[18px] border border-[#DCDCDC] bg-[#F7F7F7] p-4 text-center transition hover:bg-[#E5E5E5] disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#DFDFDF] text-[#171717]">
                    <ClipboardCheck className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-bold text-[#171717]">Stock Audit</p>
                  <p className="mt-0.5 text-[11px] text-[#646464]">Shelf IMEI scan</p>
                </button>
              </div>
            </div>

            {canHistory && (
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="flex w-full items-center justify-between rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] px-4 py-3.5 text-left transition hover:bg-[#E5E5E5]"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DFDFDF] text-[#171717]">
                    <History className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#171717]">Transaction History</p>
                    <p className="text-[11px] text-[#646464]">Sales, purchases &amp; captured photo previews</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-[#646464]" />
              </button>
            )}
          </div>
        );
      })()}

      {/* Compact Stock Pulse Strip */}
      <div className="grid grid-cols-2 gap-3 rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] p-4 sm:grid-cols-4 text-xs">
        <button onClick={() => onNavigate('stock')} className="flex min-h-0 items-center gap-2 font-semibold text-[#171717]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#2C7250]" /> {readyCount} Ready
        </button>
        <button onClick={() => onNavigate('repair')} className="flex min-h-0 items-center gap-2 font-semibold text-[#171717]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#917121]" /> {repairCount} In Repair
        </button>
        <button onClick={() => onNavigate('stock')} className="flex min-h-0 items-center gap-2 font-semibold text-[#171717]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#9B3131]" /> {aging30Count} 30+ Days
        </button>
        <button onClick={() => onNavigate('sold')} className="flex min-h-0 items-center gap-2 font-semibold text-[#171717]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#171717]" /> View Sold Archive
        </button>
      </div>

      {activeReminders.length > 0 && (
        <div className="rounded-[22px] border border-[#E2E2E2] bg-[#EFEFEF] p-4">
          <h3 className="mb-2 text-xs font-bold text-[#171717]">Active Reminders ({activeReminders.length})</h3>
          <div className="space-y-2">
            {activeReminders.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-2xl bg-[#F7F7F7] px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-bold text-[#171717]">{r.title}</p>
                  <p className="text-[#646464]">{r.notes}</p>
                </div>
                <button
                  onClick={() => {
                    completeFollowUp(r);
                    showToast('Completed');
                  }}
                  className="min-h-0 rounded-full bg-[#171717] px-3.5 py-1.5 font-semibold text-white hover:bg-[#2A2A2A]"
                >
                  Done
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
