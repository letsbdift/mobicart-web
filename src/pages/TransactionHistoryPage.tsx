import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Receipt, Search, Smartphone, Wrench, X } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PhoneDevice, Transaction, TransactionType } from '../types/models';
import { DateFilterValue, DateRangeFilterBar, matchesDateFilter } from '../components/CalendarWidgets';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { formatCurrency, formatDateTime } from '../services/gstAndMath';

const IntakeThumbBox: React.FC<{
  photoUrls: string[];
  onClick?: (e: React.MouseEvent) => void;
}> = ({ photoUrls, onClick }) => {
  const [errored, setErrored] = useState(false);
  const cleanPhotos = useMemo(
    () => (photoUrls || []).map((u) => (u || '').trim()).filter((u) => u && !u.startsWith('file://')),
    [photoUrls]
  );
  const primary = cleanPhotos[0];
  const extraCount = cleanPhotos.length > 1 ? cleanPhotos.length - 1 : 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] border border-slate-200 bg-slate-100 transition hover:ring-2 hover:ring-[#CFCFCF]"
      title={cleanPhotos.length ? `View ${cleanPhotos.length} mobile photograph(s)` : 'No mobile intake photos'}
    >
      {primary && !errored ? (
        <img
          src={primary}
          alt="Device intake photo"
          loading="lazy"
          onError={() => setErrored(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Smartphone className="h-5 w-5 text-slate-400" />
      )}
      {extraCount > 0 && (
        <span className="absolute bottom-1 right-1 rounded bg-[#171717]/80 px-1 py-0.5 text-[10px] font-extrabold leading-none text-white">
          +{extraCount}
        </span>
      )}
    </button>
  );
};

export const TransactionHistoryPage: React.FC = () => {
  const { transactions, devices, rawDevicesForAdmin, currentUser, isSeller, isAdmin, hasPermission, completeDeviceRepair, showToast } = useMobiCart();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ preset: 'all', customStart: '', customEnd: '' });

  const [detailEntry, setDetailEntry] = useState<{ txn: Transaction; dev?: PhoneDevice } | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const [repairDev, setRepairDev] = useState<PhoneDevice | null>(null);
  const [repairCost, setRepairCost] = useState('0');
  const [readyCheck, setReadyCheck] = useState(true);
  const [repairNotes, setRepairNotes] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightbox) {
        e.preventDefault();
        setLightbox(null);
      } else if (repairDev) {
        e.preventDefault();
        setRepairDev(null);
      } else if (detailEntry) {
        e.preventDefault();
        setDetailEntry(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox, repairDev, detailEntry]);

  const allLookupDevices = useMemo(
    () => (rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [rawDevicesForAdmin, devices]
  );

  const filtered = useMemo(() => {
    const canViewAllStaffTxns = isAdmin || hasPermission('transaction_history', 'edit');
    return transactions.filter((t) => {
      // Sales Person only sees their own transactions unless granted edit/manager access
      if (isSeller && !canViewAllStaffTxns && currentUser?.id && t.staffUserId && t.staffUserId !== currentUser.id) {
        return false;
      }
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
  }, [transactions, typeFilter, dateFilter, search, isSeller, isAdmin, hasPermission, currentUser?.id]);

  return (
    <div className="page-section space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          <Receipt className="h-5 w-5 text-[#171717]" /> Transaction History ({filtered.length})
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
          <option value="SIM Sale">SIM Sale</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-medium text-slate-500 shadow-sm">
          No matching transactions found.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const imeiTokens = (t.imei || '').split(',').map((s) => s.trim()).filter(Boolean);
            const linkedDev = allLookupDevices.find(
              (d) => (t.deviceId && d.id === t.deviceId) || (imeiTokens.length > 0 && imeiTokens.includes(d.imei))
            );
            const isInRepair = linkedDev && linkedDev.status === DeviceStatus.IN_REPAIR;
            // Strictly intake Mobile Photographs only (exclude KYC / ID proof photos)
            const intakePhotos = linkedDev?.devicePhotoUrls || [];

            return (
              <div
                key={t.id}
                onClick={() => setDetailEntry({ txn: t, dev: linkedDev })}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-[#CFCFCF] hover:bg-[#EFEFEF]/20"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-[#171717]">{t.invoiceNumber}</span>
                    <span className="rounded-full bg-[#CDE8CF] px-2.5 py-0.5 text-[10px] font-extrabold text-[#171717]">
                      {t.type}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {linkedDev ? linkedDev.status : t.paymentStatus}
                    </span>
                  </div>

                  <p className="truncate text-sm font-extrabold text-slate-900">{t.itemTitle}</p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span>Party: {t.partyName || 'Walk-in'}</span>
                    {imeiTokens.length > 1 && (
                      <span className="rounded-full bg-[#EFEFEF] px-2 py-0.5 text-[10.5px] font-semibold text-[#525252] mc-num">
                        {imeiTokens.length} units
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs">
                    <span className="font-extrabold text-[#171717] tabular-nums">
                      Amount: {formatCurrency(t.amount)}
                    </span>
                    {t.dueAmount > 0 && (
                      <span className="font-bold text-rose-600 tabular-nums">Due: {formatCurrency(t.dueAmount)}</span>
                    )}
                    {!isSeller && t.type === TransactionType.PHONE_SALE && (
                      <span className="font-bold text-slate-700 tabular-nums">
                        Profit: {formatCurrency(t.profit)}
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] font-medium text-slate-500">
                    {formatDateTime(t.timestamp)}
                  </p>

                  {isInRepair && !isSeller && linkedDev && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRepairDev(linkedDev);
                          setRepairCost('0');
                          setReadyCheck(true);
                          setRepairNotes('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#171717] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#2A2A2A]"
                      >
                        <Wrench className="h-3.5 w-3.5" /> Move to Stock
                      </button>
                    </div>
                  )}
                </div>

                {/* Right-aligned compact 60x60px rounded intake photo thumbnail */}
                <IntakeThumbBox
                  photoUrls={intakePhotos}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (intakePhotos.some((u) => u && !u.startsWith('file://'))) {
                      setLightbox({
                        urls: intakePhotos,
                        index: 0,
                        title: `${t.itemTitle} — Mobile Photographs`
                      });
                    } else {
                      setDetailEntry({ txn: t, dev: linkedDev });
                    }
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Transaction Details & Intake Photo Gallery Modal */}
      {detailEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setDetailEntry(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {detailEntry.txn.invoiceNumber} — Transaction Details
                </h3>
                <p className="text-[11px] text-slate-500">
                  {detailEntry.txn.type} • {formatDateTime(detailEntry.txn.timestamp)}
                </p>
              </div>
              <button onClick={() => setDetailEntry(null)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-1.5 text-xs text-slate-700">
              <p><strong>Device:</strong> {detailEntry.txn.itemTitle}</p>
              <div>
                <strong>IMEI:</strong>{' '}
                {(() => {
                  const list = (detailEntry.txn.imei || '').split(',').map((s) => s.trim()).filter(Boolean);
                  if (list.length === 0) return <span>-</span>;
                  if (list.length === 1) return <span className="font-mono tabular-nums">{list[0]}</span>;
                  return (
                    <div className="mt-1 flex max-h-28 flex-wrap gap-1 overflow-y-auto rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] p-2">
                      {list.map((im, i) => (
                        <span key={`${im}-${i}`} className="rounded bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-[#171717] border border-[#E5E5E5]">
                          {im}
                        </span>
                      ))}
                    </div>
                  );
                })()}
              </div>
              <p><strong>Customer / Dealer:</strong> {detailEntry.txn.partyName || 'Walk-in'} ({detailEntry.txn.partyPhone || '-'})</p>
              <p><strong>Amount:</strong> {formatCurrency(detailEntry.txn.amount)} | <strong>Paid:</strong> {formatCurrency(detailEntry.txn.paidAmount)} | <strong>Due:</strong> {formatCurrency(detailEntry.txn.dueAmount)}</p>
              {!isSeller && detailEntry.txn.type === TransactionType.PHONE_SALE && (
                <p><strong>Net Profit:</strong> {formatCurrency(detailEntry.txn.profit)}</p>
              )}
            </div>
            <PhotoGallerySection
              label="Mobile Photographs"
              urls={Array.from(new Set([...(detailEntry.dev?.devicePhotoUrls || []), ...(detailEntry.txn.photoUrls || [])]))}
              emptyMessage="No mobile photographs saved for this transaction."
              onOpenLightbox={setLightbox}
            />
            {(detailEntry.txn.invoicePdfUrl ||
              detailEntry.dev?.shapathPdfUrl ||
              detailEntry.txn.sourceFileUrl ||
              (detailEntry.txn.documentUrls?.length || 0) > 0 ||
              (detailEntry.dev?.purchaseDocumentUrls?.length || 0) > 0) && (
              <div className="space-y-1.5 border-t pt-3">
                <p className="text-xs font-extrabold text-slate-800">Saved Cloud Documents &amp; PDFs</p>
                <div className="flex flex-wrap gap-2">
                  {detailEntry.txn.invoicePdfUrl && (
                    <a href={detailEntry.txn.invoicePdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-[#134E35] underline">
                      <FileText className="h-3.5 w-3.5" /> Invoice PDF
                    </a>
                  )}
                  {detailEntry.dev?.shapathPdfUrl && (
                    <a href={detailEntry.dev.shapathPdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-[#134E35] underline">
                      <FileText className="h-3.5 w-3.5" /> Shapath Patra PDF
                    </a>
                  )}
                  {detailEntry.txn.sourceFileUrl && (
                    <a href={detailEntry.txn.sourceFileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 underline">
                      <FileText className="h-3.5 w-3.5" /> Bulk Import File
                    </a>
                  )}
                  {Array.from(
                    new Set([...(detailEntry.txn.documentUrls || []), ...(detailEntry.dev?.purchaseDocumentUrls || [])])
                  ).map((url, idx) => (
                    <a key={idx} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 underline">
                      <FileText className="h-3.5 w-3.5" /> Document #{idx + 1}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}

      {repairDev && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setRepairDev(null)}
        >
          <div
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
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
            <label className="flex items-center gap-2 rounded-xl bg-[#EFEFEF] p-2.5 text-xs font-bold text-[#171717]">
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
                className="rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white"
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
