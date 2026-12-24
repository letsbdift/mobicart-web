import React, { useState } from 'react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PaymentMode, RestockRequest } from '../types/models';
import { formatCurrency } from '../services/gstAndMath';
import { RepairDeskModule } from '../components/RepairDeskModule';

export const RepairAndReturnsPage: React.FC<{ initialTab?: 'repair' | 'returns' | 'lots' }> = ({ initialTab = 'repair' }) => {
  const {
    devices,
    returnRequests,
    restockRequests,
    liquidationLots,
    isAdmin,
    createReturnRequest,
    approveRestockDisposition,
    createLiquidationLot,
    showToast
  } = useMobiCart();

  const [tab] = useState(initialTab);

  // Return form
  const [retInv, setRetInv] = useState('');
  const [retImei, setRetImei] = useState('');
  const [retReason, setRetReason] = useState('');
  const [retRefund, setRetRefund] = useState('');

  // Lot form
  const [lotCode, setLotCode] = useState(`LOT-AMZ-${new Date().getFullYear()}-01`);
  const [lotVendor, setLotVendor] = useState('');
  const [lotCost, setLotCost] = useState('');
  const [lotUnits, setLotUnits] = useState('');

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Service Desk</h1>
        <p className="mt-0.5 text-xs text-slate-500">Inventory repair &amp; walk-in customer service.</p>
      </div>

      {tab === 'repair' && <RepairDeskModule />}

      {tab === 'returns' && isAdmin && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold">Log Sales Return (RTN- → RST-)</h2>
            <input value={retInv} onChange={(e) => setRetInv(e.target.value)} placeholder="Original Invoice #" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={retImei} onChange={(e) => setRetImei(e.target.value)} placeholder="Sold Device IMEI *" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={retReason} onChange={(e) => setRetReason(e.target.value)} placeholder="Return Reason *" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={retRefund} onChange={(e) => setRetRefund(e.target.value)} type="number" placeholder="Refund Amount (₹)" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <button
              onClick={async () => {
                const soldDev = devices.find((d) => d.imei === retImei && d.status === DeviceStatus.SOLD);
                if (!soldDev) {
                  showToast('No Sold device matched this IMEI');
                  return;
                }
                await createReturnRequest({ invoiceNumber: retInv || 'INV', device: soldDev, reason: retReason, refundAmount: Number(retRefund) || soldDev.soldPrice, refundMode: PaymentMode.CASH });
                setRetImei('');
                showToast('Return logged & routed to Admin Restock queue!');
              }}
              className="w-full rounded-xl bg-[#134E35] py-2.5 text-xs font-bold text-white"
            >
              Process Return &amp; Queue Restock
            </button>

            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-bold">Recent Returns ({returnRequests.length})</p>
              {returnRequests.map((r) => (
                <div key={r.id} className="rounded-xl bg-slate-50 p-2.5 text-xs">
                  <strong>{r.returnNumber}</strong> • {r.deviceTitle} • Refund {formatCurrency(r.refundAmount)} ({r.restockStatus})
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold">Two-Phase Admin Restock Disposition (RST-)</h2>
            {restockRequests.filter((r) => r.status === 'pending').map((rst) => (
              <div key={rst.id} className="space-y-2 rounded-xl border p-3 text-xs">
                <p className="font-extrabold text-[#134E35]">{rst.restockNumber} • {rst.deviceTitle} (IMEI {rst.imei})</p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['return_to_resale', 'Return to Resale'],
                      ['route_to_repair', 'Route to Repair'],
                      ['spare_parts_harvest', 'Spare Parts Harvest'],
                      ['write_off_unsellable', 'Write-Off']
                    ] as [NonNullable<RestockRequest['disposition']>, string][]
                  ).map(([code, label]) => (
                    <button key={code} onClick={() => approveRestockDisposition(rst, code)} className="rounded-lg bg-emerald-50 px-2.5 py-1.5 font-bold text-[#134E35] hover:bg-emerald-100">
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'lots' && isAdmin && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold">Create Liquidation Pallet Lot</h2>
            <input value={lotCode} onChange={(e) => setLotCode(e.target.value)} placeholder="Lot Code (LOT-AMZ-YYYY-XX)" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={lotVendor} onChange={(e) => setLotVendor(e.target.value)} placeholder="Liquidator / Vendor" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={lotCost} onChange={(e) => setLotCost(e.target.value)} type="number" placeholder="Total Lot Cost (₹)" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={lotUnits} onChange={(e) => setLotUnits(e.target.value)} type="number" placeholder="Unit Count" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <button
              onClick={async () => {
                await createLiquidationLot({
                  lotCode,
                  branchId: 'ALL',
                  vendorName: lotVendor,
                  totalCost: Number(lotCost) || 0,
                  unitCount: Number(lotUnits) || 0,
                  gradedCount: 0,
                  harvestedPartsValue: 0,
                  status: 'intake',
                  notes: 'Pallet lot intake',
                  createdAt: Date.now()
                });
                showToast('Liquidation lot saved');
              }}
              className="w-full rounded-xl bg-[#134E35] py-2.5 text-xs font-bold text-white"
            >
              Add Lot
            </button>
          </div>
          <div className="space-y-3 lg:col-span-2">
            {liquidationLots.map((l) => (
              <div key={l.id} className="rounded-2xl bg-white p-4 text-xs shadow-sm">
                <p className="font-extrabold text-[#134E35]">{l.lotCode} • {l.vendorName}</p>
                <p className="mt-1">Total Cost: {formatCurrency(l.totalCost)} | Units: {l.unitCount} | Weighted Unit Cost: {l.unitCount > 0 ? formatCurrency(l.totalCost / l.unitCount) : '-'}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
