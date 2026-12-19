import React, { useState } from 'react';
import {
  ArrowDownLeft,
  CheckCircle2,
  Package,
  ShoppingBag,
  Truck,
  UserPlus,
  Wrench
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { WebRoute } from '../components/Layout';
import { DeviceStatus, TransactionType } from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';

export const DashboardPage: React.FC<{
  onNavigate: (r: WebRoute, opts?: { saleChannel?: 'Customer' | 'Dealer' }) => void;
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
    branchName,
    completeFollowUp,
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
              <Wrench className="h-3.5 w-3.5" /> Diagnostics Lab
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

      {/* OVERVIEW + Dark Slate-Navy Hero Card */}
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('sold')}
            className="rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-emerald-200"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-extrabold text-slate-900">Total Sales</p>
                <p className="text-[11px] text-slate-500">Completed Revenue</p>
              </div>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-[#134E35]">
                <ShoppingBag className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2.5 text-[26px] sm:text-[30px] leading-[1.15] font-extrabold tabular-nums text-[#134E35]">
              {isSeller ? `${soldUnits} Sold` : formatCurrency(totalSales)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{soldUnits} unit(s)</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('buy')}
            className="rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-teal-200"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-extrabold text-slate-900">Total Buy</p>
                <p className="text-[11px] text-slate-500">Purchases</p>
              </div>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <Package className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2.5 text-[26px] sm:text-[30px] leading-[1.15] font-extrabold tabular-nums text-teal-700">
              {isAdmin ? formatCurrency(totalBuy) : `${buyUnits} Bought`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{buyUnits} unit(s)</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock')}
            className="rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-amber-200"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-extrabold text-slate-900">Pipeline Value</p>
                <p className="text-[11px] text-slate-500">Stock Under Repair</p>
              </div>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <Wrench className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2.5 text-[26px] sm:text-[30px] leading-[1.15] font-extrabold tabular-nums text-amber-700">
              {isAdmin ? formatCurrency(pipelineRepairValue) : `${repairPipelineDevices.length} Units`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{repairPipelineDevices.length} unit(s) in repair</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('dues')}
            className="rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-100 transition hover:ring-2 hover:ring-rose-200"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-extrabold text-slate-900">Cash Receivable</p>
                <p className="text-[11px] text-slate-500">Pending Dues</p>
              </div>
              <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${cashReceivable > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}>
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </div>
            <p className={`mt-2.5 text-[26px] sm:text-[30px] leading-[1.15] font-extrabold tabular-nums ${cashReceivable > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              {formatCurrency(cashReceivable)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Customer &amp; dealer dues</p>
          </button>
        </div>
      </div>

      {/* QUICK TRADE — 4-Way Trade Matrix */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold tracking-wider text-slate-500">QUICK TRADE</span>
          <span className="text-xs text-slate-400">Select workflow</span>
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
                <p className="text-base font-extrabold text-slate-900">Buy Phone</p>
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
                <p className="text-base font-extrabold text-slate-900">Sell Phone</p>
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
