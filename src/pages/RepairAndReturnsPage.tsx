import React, { useState } from 'react';
import { FileText, RotateCcw, Wrench } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PaymentMode, RepairTicket, RestockRequest } from '../types/models';
import { exportRepairServicePdf } from '../services/exporters';
import { DeviceDataTable } from '../components/DeviceDataTable';
import { formatCurrency } from '../services/gstAndMath';

export const RepairAndReturnsPage: React.FC<{ initialTab?: 'repair' | 'returns' | 'lots' }> = ({ initialTab = 'repair' }) => {
  const {
    devices,
    repairTickets,
    returnRequests,
    restockRequests,
    liquidationLots,
    shopConfig,
    isAdmin,
    createRepairTicket,
    updateRepairTicketStage,
    createReturnRequest,
    approveRestockDisposition,
    createLiquidationLot,
    showToast
  } = useMobiCart();

  const [tab, setTab] = useState(initialTab);
  // Repair form
  const [rImei, setRImei] = useState('');
  const [rModel, setRModel] = useState('');
  const [rCust, setRCust] = useState('');
  const [rPhone, setRPhone] = useState('');
  const [rIssue, setRIssue] = useState('');
  const [rWarranty, setRWarranty] = useState<RepairTicket['warrantyType']>('Out-of-Warranty Paid');
  const [partsCost, setPartsCost] = useState('0');
  const [laborCharge, setLaborCharge] = useState('500');

  // Repair completion modal (when moving to Ready / Delivered)
  const [stagePrompt, setStagePrompt] = useState<{ ticket: RepairTicket; nextStage: RepairTicket['stage'] } | null>(null);
  const [stagePartsCost, setStagePartsCost] = useState('0');
  const [stageLaborCost, setStageLaborCost] = useState('0');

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
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setTab('repair')} className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${tab === 'repair' ? 'bg-[#134E35] text-white' : 'bg-white shadow-sm'}`}>
          <Wrench className="h-4 w-4" /> Repair Service Desk ({repairTickets.length})
        </button>
        {isAdmin && (
          <>
            <button onClick={() => setTab('returns')} className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${tab === 'returns' ? 'bg-[#134E35] text-white' : 'bg-white shadow-sm'}`}>
              <RotateCcw className="h-4 w-4" /> Returns &amp; Restock Approvals ({restockRequests.filter((r) => r.status === 'pending').length})
            </button>
            <button onClick={() => setTab('lots')} className={`rounded-xl px-4 py-2 text-xs font-bold ${tab === 'lots' ? 'bg-[#134E35] text-white' : 'bg-white shadow-sm'}`}>
              Liquidation Lots ({liquidationLots.length})
            </button>
          </>
        )}
      </div>

      {tab === 'repair' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold">New Repair Ticket (REP-)</h2>
            <input value={rImei} onChange={(e) => setRImei(e.target.value)} placeholder="Device IMEI *" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={rModel} onChange={(e) => setRModel(e.target.value)} placeholder="Brand & Model *" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={rCust} onChange={(e) => setRCust(e.target.value)} placeholder="Customer Name *" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <input value={rPhone} onChange={(e) => setRPhone(e.target.value)} placeholder="Phone" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <select value={rWarranty} onChange={(e) => setRWarranty(e.target.value as RepairTicket['warrantyType'])} className="w-full rounded-xl border px-3 py-2 text-xs">
              <option>Out-of-Warranty Paid</option><option>Store Warranty</option><option>Brand Authorized</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input value={partsCost} onChange={(e) => setPartsCost(e.target.value)} type="number" placeholder="Parts Cost ₹" className="rounded-xl border px-3 py-2 text-xs" />
              <input value={laborCharge} onChange={(e) => setLaborCharge(e.target.value)} type="number" placeholder="Labor ₹" className="rounded-xl border px-3 py-2 text-xs" />
            </div>
            <textarea value={rIssue} onChange={(e) => setRIssue(e.target.value)} placeholder="Issue description..." className="w-full rounded-xl border px-3 py-2 text-xs" />
            <button
              onClick={async () => {
                if (!rImei || !rModel || !rCust) return;
                const matchedDev = devices.find((d) => d.imei === rImei);
                const sp = Number(partsCost) || 0;
                const lb = Number(laborCharge) || 0;
                const num = await createRepairTicket({
                  branchId: matchedDev?.branchId || 'branch-kora',
                  deviceId: matchedDev?.id,
                  imei: rImei,
                  brandModel: rModel,
                  customerName: rCust,
                  customerPhone: rPhone,
                  issueDescription: rIssue,
                  warrantyType: rWarranty,
                  stage: 'Received',
                  sparePartsCost: sp,
                  laborCharge: lb,
                  totalCharge: sp + lb,
                  technicianName: 'Tech Desk',
                  notes: ''
                });
                setRImei('');
                setRModel('');
                setRCust('');
                showToast(`Created ${num}`);
              }}
              className="w-full rounded-xl bg-[#134E35] py-2.5 text-xs font-bold text-white"
            >
              Create Repair Intake
            </button>
          </div>

          <div className="lg:col-span-2">
            <DeviceDataTable
              items={repairTickets}
              rowKey={(t) => t.id}
              defaultSortId="ticket"
              emptyMessage="No repair tickets yet."
              columns={[
                { id: 'ticket', label: 'Ticket #', sortValue: (t) => t.ticketNumber, render: (t) => <span className="font-extrabold text-[#134E35]">{t.ticketNumber}</span> },
                { id: 'device', label: 'Device Name', sortValue: (t) => t.brandModel, render: (t) => <span className="font-bold">{t.brandModel}</span> },
                { id: 'imei', label: 'IMEI', sortValue: (t) => t.imei, render: (t) => t.imei || '-' },
                { id: 'customer', label: 'Customer', sortValue: (t) => t.customerName, render: (t) => `${t.customerName} (${t.customerPhone})` },
                { id: 'issue', label: 'Issue', render: (t) => t.issueDescription },
                { id: 'cost', label: 'Cost', align: 'right', sortValue: (t) => t.totalCharge, render: (t) => formatCurrency(t.totalCharge) },
                {
                  id: 'stage',
                  label: 'Stage',
                  render: (t) => (
                    <select
                      value={t.stage}
                      onChange={(e) => {
                        const nextStage = e.target.value as RepairTicket['stage'];
                        if ((nextStage === 'Ready' || nextStage === 'Delivered') && t.stage !== 'Ready' && t.stage !== 'Delivered') {
                          setStagePrompt({ ticket: t, nextStage });
                          setStagePartsCost(String(t.sparePartsCost || 0));
                          setStageLaborCost(String(t.laborCharge || 0));
                        } else {
                          updateRepairTicketStage(t, nextStage);
                        }
                      }}
                      className="rounded-lg border px-2 py-1 text-xs font-bold"
                    >
                      {['Received', 'Diagnosed', 'Repairing', 'Ready', 'Delivered'].map((s) => <option key={s}>{s}</option>)}
                    </select>
                  )
                },
                {
                  id: 'actions',
                  label: 'Actions',
                  align: 'right',
                  render: (t) => (
                    <button onClick={() => exportRepairServicePdf(t, shopConfig)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-[#134E35]">
                      <FileText className="h-3.5 w-3.5" /> PDF
                    </button>
                  )
                }
              ]}
            />
          </div>
        </div>
      )}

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

            <div className="border-t pt-3 space-y-2">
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
              <div key={l.id} className="rounded-2xl bg-white p-4 shadow-sm text-xs">
                <p className="font-extrabold text-[#134E35]">{l.lotCode} • {l.vendorName}</p>
                <p className="mt-1">Total Cost: {formatCurrency(l.totalCost)} | Units: {l.unitCount} | Weighted Unit Cost: {l.unitCount > 0 ? formatCurrency(l.totalCost / l.unitCount) : '-'}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      {stagePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-extrabold text-slate-900">
              Complete Repair → In Stock ({stagePrompt.ticket.ticketNumber})
            </h3>
            <p className="text-xs font-semibold text-slate-600">
              {stagePrompt.ticket.brandModel} (IMEI {stagePrompt.ticket.imei})
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Parts Cost (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={stagePartsCost}
                  onChange={(e) => setStagePartsCost(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Labor Cost (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={stageLaborCost}
                  onChange={(e) => setStageLaborCost(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2 text-sm font-semibold"
                />
              </div>
            </div>
            <p className="text-xs font-bold text-[#134E35]">
              Total Repair Cost: {formatCurrency((Number(stagePartsCost) || 0) + (Number(stageLaborCost) || 0))}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setStagePrompt(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={async () => {
                  const sp = Number(stagePartsCost);
                  const lb = Number(stageLaborCost);
                  if (Number.isNaN(sp) || sp < 0 || Number.isNaN(lb) || lb < 0) {
                    showToast('Parts and labor costs must be 0 or greater.');
                    return;
                  }
                  await updateRepairTicketStage(stagePrompt.ticket, stagePrompt.nextStage, sp, lb);
                  setStagePrompt(null);
                  showToast('Repair completed & device moved to In Stock + Ready to Sell!');
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2.5 text-xs font-bold text-white"
              >
                Confirm &amp; Move to In Stock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
