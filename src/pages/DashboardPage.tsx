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

      {/* QUICK TRADE */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold tracking-wider text-slate-500">QUICK TRADE</span>
          <span className="text-xs text-slate-400">Fast counter actions</span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* BUY IN */}
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <p className="flex items-center gap-2 text-xs font-extrabold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> BUY IN
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => onNavigate('buy')}
                className="rounded-xl bg-emerald-50 p-4 text-left transition hover:ring-2 hover:ring-emerald-300"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <UserPlus className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Buy</p>
                <p className="text-xs font-medium text-slate-600">Customer KYC</p>
              </button>

              <button
                disabled={isSeller}
                onClick={() => onNavigate('vendors_po')}
                className="rounded-xl bg-teal-50 p-4 text-left transition hover:ring-2 hover:ring-teal-300 disabled:opacity-50"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
                  <Truck className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Dealer Buy</p>
                <p className="text-xs font-medium text-slate-600">Bulk B2B</p>
              </button>
            </div>
          </div>

          {/* SELL OUT */}
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <p className="flex items-center gap-2 text-xs font-extrabold text-indigo-700">
              <span className="h-2 w-2 rounded-full bg-indigo-500" /> SELL OUT
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => onNavigate('sell', { saleChannel: 'Customer' })}
                className="rounded-xl bg-indigo-50 p-4 text-left transition hover:ring-2 hover:ring-indigo-300"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Sell</p>
                <p className="text-xs font-medium text-slate-600">Retail POS</p>
              </button>

              <button
                onClick={() => onNavigate('sell', { saleChannel: 'Dealer' })}
                className="rounded-xl bg-slate-100 p-4 text-left transition hover:ring-2 hover:ring-slate-400"
              >
                <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <Package className="h-5 w-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">Dealer Sell</p>
                <p className="text-xs font-medium text-slate-600">B2B Lot</p>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* OPERATIONAL TOOLS — Select Workflow (8 One-Tap Tools) */}
      {(() => {
        const canGuessBuyback = isAdmin || hasPermission('buy_back_guess', 'view') || hasPermission('phone_check', 'view');
        const tools = [
          {
            id: 'buy',
            title: 'Buy',
            subtitle: 'Customer purchase & KYC',
            group: 'Purchasing & Diagnostics',
            allowed: isAdmin || isSeller || hasPermission('buy_phone', 'view'),
            icon: <UserPlus className="h-5 w-5 text-white" />,
            iconBg: 'bg-emerald-600',
            cardBg: 'bg-white border-emerald-100',
            onClick: () => onNavigate('buy')
          },
          {
            id: 'dealer_buy',
            title: 'Dealer Buy',
            subtitle: 'Bulk B2B purchase orders',
            group: 'Purchasing & Diagnostics',
            allowed: !isSeller && (isAdmin || hasPermission('dealer_buy', 'view')),
            icon: <Truck className="h-5 w-5 text-white" />,
            iconBg: 'bg-teal-600',
            cardBg: 'bg-white border-teal-100',
            onClick: () => onNavigate('vendors_po')
          },
          {
            id: 'ready_share',
            title: 'Ready to Sell & Share',
            subtitle: 'Share quotes & dealer catalog',
            group: 'Stock & Grading',
            allowed: isAdmin || isSeller || hasPermission('share_stock', 'view'),
            icon: <Share2 className="h-5 w-5 text-white" />,
            iconBg: 'bg-[#134E35]',
            cardBg: 'bg-white border-emerald-100',
            onClick: () => onNavigate('stock', { stockTab: 'ready' })
          },
          {
            id: 'inventory_mgmt',
            title: 'Inventory Management',
            subtitle: 'Master branch stock & transfers',
            group: 'Stock & Grading',
            allowed: isAdmin || isSeller || hasPermission('inventory_management', 'view'),
            icon: <Layers className="h-5 w-5 text-white" />,
            iconBg: 'bg-slate-800',
            cardBg: 'bg-white border-slate-200',
            onClick: () => onNavigate('stock', { stockTab: 'overall' })
          },
          {
            id: 'dealer_grading',
            title: 'Dealer Phone Grading',
            subtitle: 'Update A/B/C grades & repair cost',
            group: 'Stock & Grading',
            allowed: !isSeller && (isAdmin || hasPermission('inventory_management', 'edit')),
            icon: <Award className="h-5 w-5 text-white" />,
            iconBg: 'bg-amber-600',
            cardBg: 'bg-white border-amber-100',
            onClick: () => onNavigate('stock', { stockTab: 'grading' })
          },
          {
            id: 'stock_audit',
            title: 'Stock Audit',
            subtitle: 'Rapid shelf IMEI reconciliation',
            group: 'Stock & Grading',
            allowed: !isSeller && (isAdmin || hasPermission('inventory_management', 'view')),
            icon: <ClipboardCheck className="h-5 w-5 text-white" />,
            iconBg: 'bg-indigo-600',
            cardBg: 'bg-white border-indigo-100',
            onClick: () => onNavigate('stock', { stockTab: 'audit' })
          },
          {
            id: 'txn_history',
            title: 'Transaction History',
            subtitle: 'Sales, purchases & photo log',
            group: 'Sales & Accounting',
            allowed: isAdmin || hasPermission('transaction_history', 'view'),
            icon: <History className="h-5 w-5 text-white" />,
            iconBg: 'bg-violet-600',
            cardBg: 'bg-white border-violet-100',
            onClick: () => onNavigate('transactions')
          }
        ].filter((t) => t.allowed);

        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-slate-500">SELECT WORKFLOW</span>
              <span className="text-xs text-slate-500">One-tap operational tools</span>
            </div>

            {canGuessBuyback && (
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
                      <p className="text-base font-extrabold">Guess Buyback &amp; Phone check</p>
                      <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
                        FEATURED AI &amp; 13-PT CHECK
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-emerald-100/90">
                      Assess Phone Health, unlisted model lookup, 13-point hardware test &amp; Gemini AI offer estimate
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-emerald-200" />
              </button>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {tools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={tool.onClick}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${tool.cardBg}`}
                >
                  <div className={`mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl ${tool.iconBg}`}>
                    {tool.icon}
                  </div>
                  <p className="text-sm font-extrabold text-slate-900 leading-snug">{tool.title}</p>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-500 line-clamp-2">{tool.subtitle}</p>
                </button>
              ))}
            </div>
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
