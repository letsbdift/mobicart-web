import React, { useMemo, useState } from 'react';
import { Receipt, Search, Wrench } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PhoneDevice, TransactionType } from '../types/models';
import { DateFilterValue, DateRangeFilterBar, matchesDateFilter } from '../components/CalendarWidgets';
import { formatCurrency, formatDateTime } from '../services/gstAndMath';

export const TransactionHistoryPage: React.FC = () => {
  const { transactions, devices, isSeller, completeDeviceRepair, showToast } = useMobiCart();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ preset: 'all', customStart: '', customEnd: '' });

  const [repairDev, setRepairDev] = useState<PhoneDevice | null>(null);
  const [repairCost, setRepairCost] = useState('0');
  const [readyCheck, setReadyCheck] = useState(true);
  const [repairNotes, setRepairNotes] = useState('');

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== 'All' && t.type !== typeFilter) return false;
      if (!matchesDateFilter(t.timestamp, dateFilter)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          (t.itemTitle || '').toLowerCase().includes(q) ||
          (t.imei || '').toLowerCase().includes(q) ||
          (t.partyName || '').toLowerCase().includes(q) ||
          (t.invoiceNumber || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, dateFilter, search]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          <Receipt className="h-5 w-5 text-[#134E35]" /> Transaction History ({filtered.length})
        </h1>
      </div>

      <DateRangeFilterBar value={dateFilter} onChange={setDateFilter} />

      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-sm">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice, IMEI, model, customer/dealer..."
            className="w-full rounded-xl border py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border px-3 py-2 text-xs font-bold"
        >
          <option value="All">All Types</option>
          <option value={TransactionType.PHONE_SALE}>{TransactionType.PHONE_SALE}</option>
          <option value={TransactionType.CUSTOMER_BUY}>{TransactionType.CUSTOMER_BUY}</option>
          <option value={TransactionType.DEALER_BUY}>{TransactionType.DEALER_BUY}</option>
          <option value={TransactionType.REPAIR}>{TransactionType.REPAIR}</option>
          <option value={TransactionType.SIM_SALE}>{TransactionType.SIM_SALE}</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          No matching transactions found.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const linkedDev = devices.find((d) => d.id === t.deviceId || (t.imei && d.imei === t.imei));
            const isInRepair = linkedDev && linkedDev.status === DeviceStatus.IN_REPAIR;
            return (
              <div key={t.id} className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                        {t.type}
                      </span>
                      <span className="text-xs font-bold text-slate-500">{t.invoiceNumber}</span>
                      {isInRepair && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          In Repair
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-slate-900">{t.itemTitle}</p>
                    <p className="text-xs text-slate-600">
                      Party: {t.partyName || 'Walk-in'} {t.imei ? `• IMEI: ${t.imei}` : ''} • {t.paymentMode}
                    </p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(t.timestamp)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-extrabold tabular-nums text-[#134E35]">{formatCurrency(t.amount)}</p>
                    {t.dueAmount > 0 && (
                      <p className="text-[11px] font-bold text-rose-600">Due: {formatCurrency(t.dueAmount)}</p>
                    )}
                    {!isSeller && t.type === TransactionType.PHONE_SALE && (
                      <p className="text-[11px] font-semibold text-slate-500">Profit: {formatCurrency(t.profit)}</p>
                    )}
                  </div>
                </div>
                {isInRepair && !isSeller && linkedDev && (
                  <div className="mt-3 border-t pt-2.5">
                    <button
                      onClick={() => {
                        setRepairDev(linkedDev);
                        setRepairCost('0');
                        setReadyCheck(true);
                        setRepairNotes('');
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Wrench className="h-3.5 w-3.5" /> Move to In Stock (+ Repair Cost)
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {repairDev && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-extrabold text-slate-900">Complete Repair → In Stock</h3>
            <p className="text-xs font-semibold text-slate-700">
              {repairDev.brand} {repairDev.model} • IMEI {repairDev.imei}
            </p>
            <div>
              <label className="text-xs font-bold text-slate-700">Repair Cost (₹)</label>
              <input
                type="number"
                min="0"
                value={repairCost}
                onChange={(e) => setRepairCost(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm font-semibold"
              />
            </div>
            <label className="flex items-center gap-2 rounded-xl bg-emerald-50 p-2.5 text-xs font-bold text-emerald-950">
              <input type="checkbox" checked={readyCheck} onChange={(e) => setReadyCheck(e.target.checked)} />
              Mark Ready for Sale immediately
            </label>
            <input
              value={repairNotes}
              onChange={(e) => setRepairNotes(e.target.value)}
              placeholder="Repair notes (optional)"
              className="w-full rounded-xl border px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setRepairDev(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={async () => {
                  const cost = Number(repairCost);
                  if (Number.isNaN(cost) || cost < 0) {
                    showToast('Repair cost must be 0 or greater.');
                    return;
                  }
                  await completeDeviceRepair(repairDev, cost, readyCheck, repairNotes);
                  setRepairDev(null);
                  showToast('Moved to In Stock!');
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
              >
                Move to In Stock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
