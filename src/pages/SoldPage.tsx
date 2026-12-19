import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileText, Share2, X } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PhoneDevice, Transaction, TransactionType } from '../types/models';
import { DateFilterValue, DateRangeFilterBar, matchesDateFilter } from '../components/CalendarWidgets';
import { formatCurrency, formatDate, formatDateTime } from '../services/gstAndMath';
import { exportSaleInvoicePdf, shareWhatsAppText } from '../services/exporters';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';

export const SoldPage: React.FC = () => {
  const { devices, transactions, ledgerEntries, shopConfig, isSeller, branchName } = useMobiCart();
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ preset: 'all', customStart: '', customEnd: '' });
  const [selected, setSelected] = useState<{ dev: PhoneDevice; saleTxn: Transaction; purchaseTxn?: Transaction; due: number; paid: number } | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const soldRecords = useMemo(() => {
    const sold = devices.filter((d) => d.status === DeviceStatus.SOLD).sort((a, b) => (b.soldAt || b.purchasedAt) - (a.soldAt || a.purchasedAt));
    const dedup = new Map<string, PhoneDevice>();
    sold.forEach((d) => {
      const key = d.imei || d.id;
      if (!dedup.has(key)) dedup.set(key, d);
    });
    return Array.from(dedup.values()).map((dev) => {
      const saleTxn =
        transactions.find(
          (t) =>
            t.type === TransactionType.PHONE_SALE &&
            (t.deviceId === dev.id ||
              (dev.imei &&
                t.imei
                  .split(',')
                  .map((s) => s.trim())
                  .includes(dev.imei)))
        ) ||
        ({
          id: `synth-${dev.id}`,
          branchId: dev.branchId,
          type: TransactionType.PHONE_SALE,
          invoiceNumber: `INV-${dev.id.slice(-4).toUpperCase()}`,
          deviceId: dev.id,
          imei: dev.imei,
          itemTitle: `${dev.brand} ${dev.model}`,
          partyId: dev.soldToCustomerPhone,
          partyName: dev.soldToCustomerName || 'Customer',
          partyPhone: dev.soldToCustomerPhone,
          amount: Math.max(0, dev.soldPrice - dev.discount),
          discount: dev.discount,
          costBasis: 0,
          profit: 0,
          paidAmount: dev.paidAmount,
          cashAmount: dev.cashPaid,
          upiAmount: dev.upiPaid,
          dueAmount: Math.max(0, dev.soldPrice - dev.discount - dev.paidAmount),
          dueDate: 0,
          warrantyDays: dev.warrantyDays,
          gstNumber: shopConfig.gstin,
          paymentMode: dev.paymentMode,
          paymentStatus: dev.paymentStatus,
          itemCount: 1,
          timestamp: dev.soldAt || dev.purchasedAt,
          notes: ''
        } as Transaction);
      const purchaseTxn = transactions.find((t) => (t.type === TransactionType.CUSTOMER_BUY || t.type === TransactionType.DEALER_BUY) && (t.deviceId === dev.id || t.imei === dev.imei));
      const openDue = ledgerEntries
        .filter(
          (l) =>
            l.entryType === 'Credit' &&
            !l.settled &&
            (l.referenceId === saleTxn.id ||
              (dev.imei &&
                l.imei
                  .split(',')
                  .map((s) => s.trim())
                  .includes(dev.imei)))
        )
        .reduce((a, l) => a + l.amount, 0);
      const due = openDue > 0 ? openDue : saleTxn.dueAmount;
      const paid = Math.max(0, saleTxn.amount - due);
      return { dev, saleTxn, purchaseTxn, due, paid };
    });
  }, [devices, transactions, ledgerEntries, shopConfig]);

  const filtered = soldRecords.filter((r) => {
    if (!matchesDateFilter(r.saleTxn.timestamp, dateFilter)) return false;
    if (search && !`${r.dev.brand} ${r.dev.model} ${r.dev.imei} ${r.saleTxn.partyName} ${r.saleTxn.invoiceNumber}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          <CheckCircle2 className="h-5 w-5 text-[#134E35]" /> Sold Phones Archive ({filtered.length})
        </h1>
        <p className="text-xs text-slate-500">Read-only centralized sales log with purchase &amp; invoice history</p>
      </div>

      <DateRangeFilterBar value={dateFilter} onChange={setDateFilter} />
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search IMEI, invoice #, model, or customer..." className="w-full rounded-xl border bg-white px-3 py-2.5 text-sm shadow-sm" />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {filtered.map((rec) => (
          <div key={rec.dev.id} onClick={() => setSelected(rec)} className="cursor-pointer rounded-2xl bg-white p-4 shadow-sm hover:ring-2 hover:ring-emerald-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">{rec.dev.brand} {rec.dev.model} ({rec.dev.ram}/{rec.dev.storage})</h3>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">{rec.due > 0 ? 'Partial / Due' : 'Paid'}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">IMEI: {rec.dev.imei} • {rec.saleTxn.invoiceNumber} • {formatDate(rec.saleTxn.timestamp)}</p>
            <p className="mt-1 text-xs text-slate-700">Customer: <strong>{rec.saleTxn.partyName}</strong> ({rec.saleTxn.partyPhone || '-'})</p>
            <div className="mt-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-extrabold text-[#134E35]">Sold: {formatCurrency(rec.saleTxn.amount)}</p>
                {rec.due > 0 && <p className="text-[11px] font-bold text-rose-600">Outstanding Due: {formatCurrency(rec.due)}</p>}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  exportSaleInvoicePdf(rec.saleTxn, rec.dev, shopConfig, false);
                }}
                className="flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-[#134E35]"
              >
                <FileText className="h-3.5 w-3.5" /> Invoice PDF
              </button>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-extrabold">{selected.dev.brand} {selected.dev.model} (Read-Only Sold Record)</h3>
                <p className="text-xs text-slate-500">IMEI {selected.dev.imei} • {branchName(selected.dev.branchId)}</p>
              </div>
              <button onClick={() => setSelected(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3 space-y-1">
                <p className="font-bold text-slate-800">Sale &amp; Customer Info</p>
                <p>Invoice: {selected.saleTxn.invoiceNumber} • {formatDateTime(selected.saleTxn.timestamp)}</p>
                <p>Customer: {selected.saleTxn.partyName} ({selected.saleTxn.partyPhone})</p>
                <p>Selling Price: {formatCurrency(selected.saleTxn.amount)} | Paid: {formatCurrency(selected.paid)} | Due: {formatCurrency(selected.due)}</p>
                {!isSeller && <p className="font-bold text-emerald-700">Profit: {formatCurrency(selected.saleTxn.profit)}</p>}
              </div>
              <div className="rounded-xl bg-slate-50 p-3 space-y-1">
                <p className="font-bold text-slate-800">Original Purchase Info</p>
                <p>Purchase Date: {formatDate(selected.dev.purchasedAt)} | Ref: {selected.purchaseTxn?.invoiceNumber || '-'}</p>
                <p>Source: {selected.dev.sourceType} ({selected.dev.customerName || selected.dev.dealerName})</p>
                {!isSeller && <p>Buy Cost: {formatCurrency(selected.dev.buyPrice)} | Repair Cost: {formatCurrency(selected.dev.repairCost)}</p>}
              </div>
              <PhotoGallerySection
                label="Mobile Photographs"
                urls={selected.dev.devicePhotoUrls}
                emptyMessage="No mobile photos archived."
                onOpenLightbox={setLightbox}
              />
              <PhotoGallerySection
                label="KYC / ID Proof Photos"
                urls={selected.dev.kycImageUrls}
                emptyMessage="No KYC ID proof photos archived."
                onOpenLightbox={setLightbox}
              />
              {selected.dev.sellerSignatureUrl && (
                <PhotoGallerySection
                  label="Digital Signature"
                  urls={[selected.dev.sellerSignatureUrl]}
                  emptyMessage=""
                  onOpenLightbox={setLightbox}
                />
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <button onClick={() => exportSaleInvoicePdf(selected.saleTxn, selected.dev, shopConfig, false)} className="rounded-xl bg-[#134E35] px-4 py-2 font-bold text-white">Download A4 Invoice</button>
                <button onClick={() => exportSaleInvoicePdf(selected.saleTxn, selected.dev, shopConfig, true)} className="rounded-xl border px-4 py-2 font-bold">80mm Print</button>
                <button onClick={() => shareWhatsAppText(`Invoice ${selected.saleTxn.invoiceNumber} — ${selected.dev.brand} ${selected.dev.model} (${formatCurrency(selected.saleTxn.amount)})`)} className="flex items-center gap-1 rounded-xl bg-emerald-100 px-4 py-2 font-bold text-emerald-900">
                  <Share2 className="h-3.5 w-3.5" /> WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
};
