import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Plus } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DateFilterValue, DateRangeFilterBar, matchesDateFilter } from '../components/CalendarWidgets';
import { DeviceStatus, PaymentMode, TransactionType } from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';
import { exportGenericCsv } from '../services/exporters';

export const ReportsPage: React.FC = () => {
  const { rawDevicesForAdmin, transactions, expenses, recordExpense, isAdmin, showToast } = useMobiCart();
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ preset: 'month', customStart: '', customEnd: '' });
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [expCategory, setExpCategory] = useState<'Rent' | 'Salaries' | 'Utilities' | 'Petty Cash' | 'Parts & Supplies' | 'Marketing' | 'Other'>('Petty Cash');
  const [expPetty, setExpPetty] = useState(true);

  if (!isAdmin) {
    return <div className="rounded-2xl bg-white p-8 text-center text-sm font-bold text-rose-600">Access Restricted to Admin / Owner.</div>;
  }

  const now = Date.now();
  const todayStart = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime();

  const salesToday = useMemo(
    () => transactions.filter((t) => t.type === TransactionType.PHONE_SALE && t.timestamp >= todayStart && t.timestamp <= now),
    [transactions, todayStart]
  );

  const filteredSales = useMemo(
    () => transactions.filter((t) => t.type === TransactionType.PHONE_SALE && matchesDateFilter(t.timestamp, dateFilter)),
    [transactions, dateFilter]
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => matchesDateFilter(e.timestamp, dateFilter)),
    [expenses, dateFilter]
  );

  const activeStock = rawDevicesForAdmin.filter((d) => d.status !== DeviceStatus.SOLD);
  const soldStock = rawDevicesForAdmin.filter((d) => d.status === DeviceStatus.SOLD);
  const underRepair = activeStock.filter((d) => d.status === DeviceStatus.IN_REPAIR);
  const stockValuation = activeStock.reduce((acc, d) => acc + (d.buyPrice || 0) + (d.repairCost || 0), 0);

  const grossRevenue = filteredSales.reduce((acc, t) => acc + t.amount + (t.discount || 0), 0);
  const totalDiscounts = filteredSales.reduce((acc, t) => acc + (t.discount || 0), 0);
  const netRevenue = filteredSales.reduce((acc, t) => acc + t.amount, 0);
  const cogs = filteredSales.reduce((acc, t) => acc + (t.costBasis || 0), 0);
  const grossProfit = netRevenue - cogs;
  const operatingExpenses = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
  const netOperatingIncome = grossProfit - operatingExpenses;

  const allSalesTxns = useMemo(
    () => transactions.filter((t) => t.type === TransactionType.PHONE_SALE),
    [transactions]
  );
  const cumulativeSales = allSalesTxns.reduce((a, t) => a + (t.amount || 0), 0);
  const cumulativeNetProfit = allSalesTxns.reduce((a, t) => a + (t.profit || 0), 0);
  const cumulativeMarginPct = cumulativeSales > 0 ? (cumulativeNetProfit / cumulativeSales) * 100 : 0;

  const cashColl = filteredSales.reduce((a, t) => a + (t.cashAmount || (t.paymentMode === PaymentMode.CASH ? t.paidAmount : 0)), 0);
  const upiColl = filteredSales.reduce((a, t) => a + (t.upiAmount || (t.paymentMode === PaymentMode.UPI ? t.paidAmount : 0)), 0);
  const cardColl = filteredSales.reduce((a, t) => a + (t.cardAmount || (t.paymentMode === PaymentMode.CARD ? t.paidAmount : 0)), 0);

  return (
    <div className="page-section--dashboard space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <BarChart3 className="h-5 w-5 text-[#171717]" /> Admin Reports & P&amp;L Analytics
          </h1>
          <p className="text-xs text-slate-500">Separated management metrics: Sales, Profit, Stock Valuation & Collections</p>
        </div>
        <button
          onClick={() =>
            exportGenericCsv(
              `MobiCart_PnL_${Date.now()}.csv`,
              ['Invoice', 'Date', 'Item', 'Customer', 'Net Sale', 'COGS', 'Profit', 'Mode'],
              filteredSales.map((t) => [t.invoiceNumber, formatDate(t.timestamp), t.itemTitle, t.partyName, t.amount, t.costBasis, t.profit, t.paymentMode])
            )
          }
          className="flex items-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white"
        >
          <Download className="h-4 w-4" /> Export CSV
        </button>
      </div>

      <DateRangeFilterBar value={dateFilter} onChange={setDateFilter} />

      {/* 6 Separated Core Metrics */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Today's Sales", val: formatCurrency(salesToday.reduce((a, t) => a + t.amount, 0)), sub: `${salesToday.length} sold` },
          { label: "Today's Profit", val: formatCurrency(salesToday.reduce((a, t) => a + t.profit, 0)), sub: 'Net margin' },
          { label: 'Stock Valuation', val: formatCurrency(stockValuation), sub: `${activeStock.length} units` },
          { label: 'Sold Stock', val: String(soldStock.length), sub: 'Completed units' },
          { label: 'Remaining Stock', val: String(activeStock.length), sub: 'Active units' },
          { label: 'Under Repair', val: String(underRepair.length), sub: 'Workshop queue' }
        ].map((card) => (
          <div key={card.label} className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-slate-500">{card.label}</p>
            <p className="mt-1 text-lg font-extrabold text-slate-900">{card.val}</p>
            <p className="text-[11px] text-[#234E29]">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* P&L Statement + Collection Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="mc-table-shell">
          <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#171717]">Profit &amp; Loss (P&amp;L) Statement</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="mc-table mc-table--compact">
              <thead>
                <tr>
                  <th>Line Item</th>
                  <th className="text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Gross Revenue</td>
                  <td className="text-right font-medium text-[#171717] mc-num">{formatCurrency(grossRevenue)}</td>
                </tr>
                <tr>
                  <td className="text-[#525252]">Less: Discounts</td>
                  <td className="text-right font-medium mc-loss mc-num">-{formatCurrency(totalDiscounts)}</td>
                </tr>
                <tr>
                  <td className="font-semibold text-[#171717]">Net Revenue</td>
                  <td className="text-right font-semibold text-[#171717] mc-num">{formatCurrency(netRevenue)}</td>
                </tr>
                <tr>
                  <td className="text-[#525252]">Less: Cost of Goods Sold (COGS)</td>
                  <td className="text-right font-medium text-[#3F3F3F] mc-num">-{formatCurrency(cogs)}</td>
                </tr>
                <tr>
                  <td className="font-semibold text-[#171717]">Gross Profit</td>
                  <td className={`text-right font-semibold mc-num ${grossProfit >= 0 ? 'mc-profit' : 'mc-loss'}`}>{formatCurrency(grossProfit)}</td>
                </tr>
                <tr>
                  <td className="text-[#525252]">Less: Operating Expenses ({filteredExpenses.length})</td>
                  <td className="text-right font-medium mc-loss mc-num">-{formatCurrency(operatingExpenses)}</td>
                </tr>
                <tr className="!bg-[#E3E3E3]">
                  <td className="text-[14px] font-semibold text-[#171717]">Net Operating Income</td>
                  <td className={`text-right text-[14.5px] font-semibold mc-num ${netOperatingIncome >= 0 ? 'mc-profit' : 'mc-loss'}`}>
                    {formatCurrency(netOperatingIncome)}
                  </td>
                </tr>
                <tr>
                  <td className="text-[12.5px] font-medium text-[#3F3F3F]">
                    Cumulative All-Time Net Profit ({cumulativeMarginPct.toFixed(1)}% Margin)
                  </td>
                  <td className={`text-right font-semibold mc-num ${cumulativeNetProfit >= 0 ? 'mc-profit' : 'mc-loss'}`}>
                    {formatCurrency(cumulativeNetProfit)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900">Collection Breakdown (Cash / UPI / Card)</h2>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#EFEFEF] p-3"><p className="text-[11px] text-slate-500">Cash</p><p className="text-sm font-extrabold text-[#171717]">{formatCurrency(cashColl)}</p></div>
            <div className="rounded-xl bg-[#EFEFEF] p-3"><p className="text-[11px] text-[#646464]">UPI</p><p className="text-sm font-extrabold text-[#171717] mc-num">{formatCurrency(upiColl)}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[11px] text-slate-500">Card</p><p className="text-sm font-extrabold text-amber-900">{formatCurrency(cardColl)}</p></div>
          </div>

          <div className="border-t pt-3">
            <h3 className="mb-2 text-xs font-bold text-slate-700">Log Operating / Petty Cash Expense</h3>
            <div className="grid grid-cols-2 gap-2">
              <select value={expCategory} onChange={(e) => setExpCategory(e.target.value as typeof expCategory)} className="rounded-xl border px-2.5 py-2 text-xs">
                {['Petty Cash', 'Rent', 'Salaries', 'Utilities', 'Parts & Supplies', 'Marketing', 'Other'].map((c) => <option key={c}>{c}</option>)}
              </select>
              <input value={expAmt} onChange={(e) => setExpAmt(e.target.value)} type="number" placeholder="Amount (₹)" className="rounded-xl border px-2.5 py-2 text-xs" />
            </div>
            <div className="mt-2 flex gap-2">
              <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description..." className="flex-1 rounded-xl border px-2.5 py-2 text-xs" />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={expPetty} onChange={(e) => setExpPetty(e.target.checked)} /> Petty</label>
              <button
                onClick={async () => {
                  const amt = Number(expAmt);
                  if (!expDesc || amt <= 0) return;
                  await recordExpense({ branchId: 'ALL', category: expCategory, amount: amt, paymentMode: expPetty ? 'Cash' : 'Bank', isPettyCash: expPetty, description: expDesc, recordedBy: 'Admin', timestamp: Date.now() });
                  setExpDesc('');
                  setExpAmt('');
                  showToast('Expense recorded');
                }}
                className="flex items-center gap-1 rounded-xl bg-[#171717] px-3 py-2 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
