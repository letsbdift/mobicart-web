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

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Custom MobiCart Identity Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <img src="./mobicart-logo.jpg" alt="MobiCart" className="h-10 w-10 rounded-xl object-cover" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold text-slate-900">{shopConfig.shopName || 'MobiCart'}</h1>
              <span className="rounded-md bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-violet-800">
                {activeRole.name.toUpperCase()}
              </span>
            </div>
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <span className={`h-2 w-2 rounded-full ${syncState === 'online' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {syncState === 'online' ? 'Synced live' : 'Offline IndexedDB active'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isSeller && (
            <button
              onClick={() => onNavigate('diagnostics')}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Wrench className="h-3.5 w-3.5" /> Assess Phone Health
            </button>
          )}
          <button
            onClick={() => onNavigate('sold')}
            className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Sold Archive
          </button>
        </div>
      </div>

      {/* OVERVIEW — Responsive Horizontal KPI Row */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold tracking-wider text-slate-500">OVERVIEW</span>
          <div className="flex rounded-full bg-slate-200/80 p-1 text-xs font-bold">
            <button
              onClick={() => setPeriod('today')}
              className={`rounded-full px-3 py-1 ${period === 'today' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Today
            </button>
            <button
              onClick={() => setPeriod('month')}
              className={`rounded-full px-3 py-1 ${period === 'month' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              This Month
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('sold')}
            className="flex h-full flex-col justify-between rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-emerald-200"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-900">Total Sales</p>
                <p className="truncate text-[11px] text-slate-500">Completed Revenue</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#134E35]">
                <ShoppingBag className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="truncate text-[22px] sm:text-[26px] xl:text-[28px] leading-[1.15] font-extrabold tabular-nums text-[#134E35]">
                {isSeller ? `${soldUnits} Sold` : formatCurrency(totalSales)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">{soldUnits} unit(s)</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('buy')}
            className="flex h-full flex-col justify-between rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-teal-200"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-900">Total Buy</p>
                <p className="truncate text-[11px] text-slate-500">Purchases</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <Package className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="truncate text-[22px] sm:text-[26px] xl:text-[28px] leading-[1.15] font-extrabold tabular-nums text-teal-700">
                {isAdmin ? formatCurrency(totalBuy) : `${buyUnits} Bought`}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">{buyUnits} unit(s)</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock', { stockTab: 'floor' })}
            className="flex h-full flex-col justify-between rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-amber-200"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-900">Pipeline Value</p>
                <p className="truncate text-[11px] text-slate-500">Stock Under Repair</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <Wrench className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className="truncate text-[22px] sm:text-[26px] xl:text-[28px] leading-[1.15] font-extrabold tabular-nums text-amber-700">
                {isAdmin ? formatCurrency(pipelineRepairValue) : `${repairPipelineDevices.length} Units`}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">{repairPipelineDevices.length} unit(s) in repair</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('dues')}
            className="flex h-full flex-col justify-between rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-rose-200"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-900">Cash Receivable</p>
                <p className="truncate text-[11px] text-slate-500">Pending Dues</p>
              </div>
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${cashReceivable > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}>
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3">
              <p className={`truncate text-[22px] sm:text-[26px] xl:text-[28px] leading-[1.15] font-extrabold tabular-nums ${cashReceivable > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {formatCurrency(cashReceivable)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Customer &amp; dealer dues</p>
            </div>
          </button>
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
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-slate-500">QUICK TRADE &amp; SHORTCUTS</span>
              <span className="text-xs text-slate-400">Select workflow</span>
            </div>

            {canHealthBuyback && (
              <button
                type="button"
                onClick={() => onNavigate('buyback')}
                className="flex w-full items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#0F3D2A] to-[#134E35] p-4 sm:p-5 text-left text-white shadow-md transition hover:brightness-105"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Sparkles className="h-6 w-6 text-emerald-300" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-extrabold">Assess Phone Health &amp; Buyback</p>
                      <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
                        AI &amp; 13-PT CHECK
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-emerald-100/90">
                      Assess Phone Health &amp; Buyback, Diagnose Existing Stock &amp; Gemini AI offer estimate
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-emerald-200" />
              </button>
            )}

            {/* Row 1: Buy | Dealer Buy (Side by side) */}
            <div className="grid grid-cols-2 gap-3.5">
              <button
                type="button"
                disabled={!canBuy}
                onClick={() => onNavigate('buy')}
                className="rounded-2xl border border-emerald-100 bg-emerald-50/90 p-4 text-left shadow-sm transition hover:ring-2 hover:ring-emerald-300 disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <UserPlus className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Buy</p>
                <p className="text-xs font-medium text-slate-600">Customer KYC</p>
              </button>

              <button
                type="button"
                disabled={!canDealerBuy}
                onClick={() => onNavigate('vendors_po')}
                className="rounded-2xl border border-teal-100 bg-teal-50/90 p-4 text-left shadow-sm transition hover:ring-2 hover:ring-teal-300 disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
                  <Truck className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Dealer Buy</p>
                <p className="text-xs font-medium text-slate-600">Bulk B2B</p>
              </button>
            </div>

            {/* Row 2: Sell | Dealer Sell (Side by side) */}
            <div className="grid grid-cols-2 gap-3.5">
              <button
                type="button"
                disabled={!canSell}
                onClick={() => onNavigate('sell', { saleChannel: 'Customer' })}
                className="rounded-2xl border border-indigo-100 bg-indigo-50/90 p-4 text-left shadow-sm transition hover:ring-2 hover:ring-indigo-300 disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Sell</p>
                <p className="text-xs font-medium text-slate-600">Retail POS</p>
              </button>

              <button
                type="button"
                disabled={!canSell}
                onClick={() => onNavigate('sell', { saleChannel: 'Dealer' })}
                className="rounded-2xl border border-slate-200 bg-slate-100 p-4 text-left shadow-sm transition hover:ring-2 hover:ring-slate-400 disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <Package className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Dealer Sell</p>
                <p className="text-xs font-medium text-slate-600">B2B Lot</p>
              </button>
            </div>

            {/* Row 3: Unified Square-Shaped Inventory & Management Section */}
            <div className="mx-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Inventory &amp; Management
                </p>
                <span className="text-[11px] font-medium text-slate-400">Grouped Shortcuts</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!canReady}
                  onClick={() => onNavigate('stock', { stockTab: 'ready' })}
                  className="flex aspect-[4/3] sm:aspect-square flex-col items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3 text-center transition hover:ring-2 hover:ring-emerald-300 disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-[#134E35] text-white shadow-sm">
                    <Share2 className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900">Ready to Sell</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Catalog &amp; Share</p>
                </button>

                <button
                  type="button"
                  disabled={!canInventory}
                  onClick={() => onNavigate('stock', { stockTab: 'overall' })}
                  className="flex aspect-[4/3] sm:aspect-square flex-col items-center justify-center rounded-2xl border border-teal-100 bg-teal-50/70 p-3 text-center transition hover:ring-2 hover:ring-teal-300 disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
                    <Layers className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900">Inventory Management</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Master branch stock</p>
                </button>

                <button
                  type="button"
                  disabled={!canGrading}
                  onClick={() => onNavigate('stock', { stockTab: 'grading' })}
                  className="flex aspect-[4/3] sm:aspect-square flex-col items-center justify-center rounded-2xl border border-amber-100 bg-amber-50/70 p-3 text-center transition hover:ring-2 hover:ring-amber-300 disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-600 text-white shadow-sm">
                    <Award className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900">Dealer Phone Grading</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">A/B/C &amp; refurb cost</p>
                </button>

                <button
                  type="button"
                  disabled={!canAudit}
                  onClick={() => onNavigate('stock', { stockTab: 'audit' })}
                  className="flex aspect-[4/3] sm:aspect-square flex-col items-center justify-center rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3 text-center transition hover:ring-2 hover:ring-indigo-300 disabled:opacity-45"
                >
                  <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
                    <ClipboardCheck className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900">Stock Audit</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Shelf IMEI scan</p>
                </button>
              </div>
            </div>

            {canHistory && (
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="flex w-full items-center justify-between rounded-2xl border border-violet-100 bg-white px-4 py-3 text-left shadow-sm transition hover:border-violet-300"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                    <History className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">Transaction History</p>
                    <p className="text-[11px] text-slate-500">Sales, purchases &amp; captured photo previews</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </button>
            )}
          </div>
        );
      })()}

      {/* Compact Stock Pulse Strip */}
      <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-4 shadow-sm sm:grid-cols-4 text-xs">
        <button onClick={() => onNavigate('stock')} className="flex items-center gap-2 font-bold text-slate-800">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> {readyCount} Ready
        </button>
        <button onClick={() => onNavigate('repair')} className="flex items-center gap-2 font-bold text-slate-800">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> {repairCount} In Repair
        </button>
        <button onClick={() => onNavigate('stock')} className="flex items-center gap-2 font-bold text-slate-800">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> {aging30Count} 30+ Days
        </button>
        <button onClick={() => onNavigate('sold')} className="flex items-center gap-2 font-bold text-indigo-700">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> View Sold Archive
        </button>
      </div>

      {activeReminders.length > 0 && (
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h3 className="mb-2 text-xs font-extrabold text-slate-800">Active Reminders ({activeReminders.length})</h3>
          <div className="space-y-2">
            {activeReminders.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2 text-xs">
                <div>
                  <p className="font-bold">{r.title}</p>
                  <p className="text-slate-600">{r.notes}</p>
                </div>
                <button
                  onClick={() => {
                    completeFollowUp(r);
                    showToast('Completed');
                  }}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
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
