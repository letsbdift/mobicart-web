import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileText, Printer, Share2, X } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PhoneDevice, Transaction, TransactionType } from '../types/models';
import { DateFilterValue, DateRangeFilterBar, matchesDateFilter } from '../components/CalendarWidgets';
import { formatCurrency, formatDate, formatDateTime } from '../services/gstAndMath';
import { exportSaleInvoicePdf, printSaleInvoiceDirectly, shareWhatsAppText } from '../services/exporters';
import { DeviceDataTable, TableColumn } from '../components/DeviceDataTable';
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

      <DeviceDataTable
        items={filtered}
        rowKey={(r) => r.dev.id}
        defaultSortId="date"
        onRowClick={(rec) => setSelected(rec)}
        columns={([
          { id: 'name', label: 'Device Name', sortValue: (r) => `${r.dev.brand} ${r.dev.model}`, render: (r) => <span className="font-bold">{r.dev.brand} {r.dev.model}</span> },
          { id: 'brand', label: 'Brand', sortValue: (r) => r.dev.brand, render: (r) => r.dev.brand },
          { id: 'model', label: 'Model', sortValue: (r) => r.dev.model, render: (r) => r.dev.model },
          { id: 'imei', label: 'IMEI / Serial', sortValue: (r) => r.dev.imei, render: (r) => r.dev.imei },
          { id: 'customer', label: 'Customer', sortValue: (r) => r.saleTxn.partyName, render: (r) => `${r.saleTxn.partyName} (${r.saleTxn.partyPhone || '-'})` },
          ...(!isSeller
            ? [{ id: 'buy', label: 'Purchase Price', align: 'right' as const, sortValue: (r: typeof filtered[number]) => r.dev.buyPrice || 0, render: (r: typeof filtered[number]) => formatCurrency(r.dev.buyPrice) }]
            : []),
          { id: 'sell', label: 'Selling Price', align: 'right', sortValue: (r) => r.saleTxn.amount, render: (r) => <span className="font-extrabold text-[#134E35]">{formatCurrency(r.saleTxn.amount)}</span> },
          { id: 'due', label: 'Due', align: 'right', sortValue: (r) => r.due, render: (r) => <span className={r.due > 0 ? 'font-bold text-rose-600' : 'text-emerald-700'}>{formatCurrency(r.due)}</span> },
          { id: 'status', label: 'Status', render: (r) => <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">{r.due > 0 ? 'Partial / Due' : 'Paid'}</span> },
          { id: 'date', label: 'Sold Date', sortValue: (r) => r.saleTxn.timestamp, render: (r) => formatDate(r.saleTxn.timestamp) },
          {
            id: 'actions',
            label: 'Actions',
            align: 'right',
            render: (rec) => (
              <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => setSelected(rec)} className="rounded-lg border px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-50">
                  View
                </button>
                <button
                  onClick={() => printSaleInvoiceDirectly(rec.saleTxn, rec.dev, shopConfig, false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#134E35] px-2.5 py-1.5 text-[11px] font-bold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                <button
                  onClick={() => exportSaleInvoicePdf(rec.saleTxn, rec.dev, shopConfig, false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-[#134E35]"
                >
                  <FileText className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
            )
          }
        ] as TableColumn<typeof filtered[number]>[])}
      />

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
                <button onClick={() => printSaleInvoiceDirectly(selected.saleTxn, selected.dev, shopConfig, false)} className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 font-bold text-white">
                  <Printer className="h-4 w-4" /> Print Invoice
                </button>
                <button onClick={() => printSaleInvoiceDirectly(selected.saleTxn, selected.dev, shopConfig, true)} className="rounded-xl border border-[#134E35] px-4 py-2 font-bold text-[#134E35]">80mm Print</button>
                <button onClick={() => exportSaleInvoicePdf(selected.saleTxn, selected.dev, shopConfig, false)} className="rounded-xl border px-4 py-2 font-bold">Download A4 PDF</button>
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
