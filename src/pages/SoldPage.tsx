import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  IndianRupee,
  MapPin,
  Printer,
  Search,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Wallet,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, LedgerEntry, PhoneDevice, Transaction, TransactionType } from '../types/models';
import { DateFilterValue, DatePreset, matchesDateFilter } from '../components/CalendarWidgets';
import { formatCurrency, formatDate, formatDateTime } from '../services/gstAndMath';
import { exportSaleInvoicePdf, printSaleInvoiceDirectly, shareWhatsAppText } from '../services/exporters';
import { DeviceDataTable, DeviceThumb, TableColumn } from '../components/DeviceDataTable';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import {
  formatBrandModelLabel,
  formatConfiguration,
  formatReadableLocation,
  formatSignedCurrency,
  normalizeBrandCase,
  splitMaskedImei
} from '../utils/stockDisplay';

type PaymentStatusLabel = 'Paid' | 'Partial' | 'Due';

interface SoldRecord {
  dev: PhoneDevice;
  saleTxn: Transaction;
  purchaseTxn?: Transaction;
  paymentLedgers: LedgerEntry[];
  due: number;
  paid: number;
  paymentStatus: PaymentStatusLabel;
  branchLabel: string;
}

const COMPACT_DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'custom', label: 'Custom Range' }
];

function getPaymentStatusBadge(status: PaymentStatusLabel): { className: string; dotClass: string } {
  if (status === 'Paid') {
    return {
      className: 'bg-[#DCE8E2] text-[#1A4A33]',
      dotClass: 'bg-[#2C7250]'
    };
  }
  if (status === 'Partial') {
    return {
      className: 'bg-[#ECE4CF] text-[#524014]',
      dotClass: 'bg-[#917121]'
    };
  }
  return {
    className: 'bg-[#EBD9D9] text-[#6B2121]',
    dotClass: 'bg-[#9B3131]'
  };
}

function getSaleProfit(rec: SoldRecord): number | null {
  const txnProfit = Number(rec.saleTxn.profit);
  if (rec.saleTxn.id && !rec.saleTxn.id.startsWith('synth-') && Number.isFinite(txnProfit)) {
    return txnProfit;
  }
  const buy = Number(rec.dev.buyPrice ?? rec.dev.BuyingPrice ?? 0) || 0;
  const repair = Number(rec.dev.repairCost ?? 0) || 0;
  const sell = Number(rec.saleTxn.amount || 0) || 0;
  if (buy <= 0 || sell <= 0) return null;
  return sell - (buy + repair);
}

export const SoldPage: React.FC = () => {
  const {
    devices,
    transactions,
    ledgerEntries,
    branches,
    selectedBranchId,
    shopConfig,
    isSeller,
    branchName,
    showToast
  } = useMobiCart();

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ preset: 'all', customStart: '', customEnd: '' });
  const [branchFilter, setBranchFilter] = useState<string>(
    selectedBranchId && selectedBranchId !== 'ALL' ? selectedBranchId : 'ALL'
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'All' | PaymentStatusLabel>('All');
  const [modeFilter, setModeFilter] = useState<string>('All');
  const [channelFilter, setChannelFilter] = useState<'All' | 'Customer' | 'Dealer'>('All');

  const [selected, setSelected] = useState<SoldRecord | null>(null);
  const [previewRec, setPreviewRec] = useState<SoldRecord | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Close drawer / preview modal on Escape
  useEffect(() => {
    if (!selected && !previewRec) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || lightbox) return;
      if (previewRec) setPreviewRec(null);
      else setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, previewRec, lightbox]);

  const handleCopyImei = async (key: string, fullImei: string) => {
    if (!fullImei) return;
    try {
      await navigator.clipboard.writeText(fullImei);
      setCopiedKey(key);
      showToast('IMEI copied');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      showToast('Unable to copy IMEI');
    }
  };

  // Deduplicated live sold records linked to transactions & ledger entries
  const soldRecords = useMemo<SoldRecord[]>(() => {
    const sold = devices
      .filter((d) => d.status === DeviceStatus.SOLD)
      .sort((a, b) => (b.soldAt || b.purchasedAt) - (a.soldAt || a.purchasedAt));

    const dedup = new Map<string, PhoneDevice>();
    sold.forEach((d) => {
      const key = d.imei || d.id;
      if (!dedup.has(key)) dedup.set(key, d);
    });

    return Array.from(dedup.values()).map((dev) => {
      const devImei = (dev.imei || dev.IMEI1 || '').trim();
      const saleTxn =
        transactions.find(
          (t) =>
            t.type === TransactionType.PHONE_SALE &&
            (t.deviceId === dev.id ||
              (devImei &&
                (t.imei || '')
                  .split(',')
                  .map((s) => s.trim())
                  .includes(devImei)))
        ) ||
        ({
          id: `synth-${dev.id}`,
          branchId: dev.branchId,
          type: TransactionType.PHONE_SALE,
          invoiceNumber: `INV-${dev.id.slice(-4).toUpperCase()}`,
          deviceId: dev.id,
          imei: devImei,
          itemTitle: formatBrandModelLabel(dev.brand || dev.Brand, dev.model || dev.Model),
          partyId: dev.soldToCustomerPhone || '',
          partyName: dev.soldToCustomerName || 'Customer',
          partyPhone: dev.soldToCustomerPhone || '',
          amount: Math.max(0, (dev.soldPrice || 0) - (dev.discount || 0)),
          discount: dev.discount || 0,
          costBasis: 0,
          profit: 0,
          paidAmount: dev.paidAmount || 0,
          cashAmount: dev.cashPaid || 0,
          upiAmount: dev.upiPaid || 0,
          dueAmount: Math.max(0, (dev.soldPrice || 0) - (dev.discount || 0) - (dev.paidAmount || 0)),
          dueDate: 0,
          warrantyDays: dev.warrantyDays || 0,
          gstNumber: shopConfig.gstin,
          paymentMode: dev.paymentMode || '',
          paymentStatus: dev.paymentStatus || '',
          itemCount: 1,
          timestamp: dev.soldAt || dev.purchasedAt,
          notes: ''
        } as Transaction);

      const purchaseTxn = transactions.find(
        (t) =>
          (t.type === TransactionType.CUSTOMER_BUY || t.type === TransactionType.DEALER_BUY) &&
          (t.deviceId === dev.id || (devImei && t.imei === devImei))
      );

      const matchingLedgers = ledgerEntries
        .filter((l) => {
          const imeiMatch =
            devImei &&
            (l.imei || '')
              .split(',')
              .map((s) => s.trim())
              .includes(devImei);
          return l.referenceId === saleTxn.id || Boolean(imeiMatch);
        })
        .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

      const creditLedgers = matchingLedgers.filter((l) => l.entryType === 'Credit');
      const due =
        creditLedgers.length > 0
          ? creditLedgers.filter((l) => !l.settled).reduce((sum, l) => sum + (Number(l.amount) || 0), 0)
          : Math.max(0, Number(saleTxn.dueAmount || 0));

      const amount = Math.max(0, Number(saleTxn.amount || 0));
      const paid = Math.max(0, amount - due);
      const paymentStatus: PaymentStatusLabel = due <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Due';
      const branchLabel = formatReadableLocation(dev.branchId, branchName(dev.branchId), dev.DefaultLocation);

      return {
        dev,
        saleTxn,
        purchaseTxn,
        paymentLedgers: matchingLedgers,
        due,
        paid,
        paymentStatus,
        branchLabel
      };
    });
  }, [devices, transactions, ledgerEntries, shopConfig.gstin, branchName]);

  // Dynamic payment mode filter options from live data
  const paymentModeOptions = useMemo(() => {
    const uniq = new Set<string>();
    soldRecords.forEach((r) => {
      const m = (r.saleTxn.paymentMode || '').trim();
      if (m) uniq.add(m);
    });
    return Array.from(uniq).sort((a, b) => a.localeCompare(b));
  }, [soldRecords]);

  // Records scoped to selected Date Range & Branch (drives the 4 live KPI summary cards!)
  const dateAndBranchScoped = useMemo(() => {
    return soldRecords.filter((r) => {
      if (branchFilter !== 'ALL' && r.dev.branchId !== branchFilter && r.saleTxn.branchId !== branchFilter) {
        return false;
      }
      if (!matchesDateFilter(r.saleTxn.timestamp, dateFilter)) return false;
      return true;
    });
  }, [soldRecords, branchFilter, dateFilter]);

  const kpis = useMemo(() => {
    let totalSales = 0;
    let totalReceived = 0;
    let totalDue = 0;
    for (const r of dateAndBranchScoped) {
      totalSales += Math.max(0, Number(r.saleTxn.amount || 0));
      totalReceived += r.paid;
      totalDue += r.due;
    }
    return {
      totalDevicesSold: dateAndBranchScoped.length,
      totalSales,
      totalReceived,
      totalDue
    };
  }, [dateAndBranchScoped]);

  // Filtered table rows (applies search + advanced filters on top of date & branch)
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qNoSpace = q.replace(/\s+/g, '');
    return dateAndBranchScoped.filter((r) => {
      if (statusFilter !== 'All' && r.paymentStatus !== statusFilter) return false;
      if (modeFilter !== 'All' && (r.saleTxn.paymentMode || '').trim() !== modeFilter) return false;
      if (channelFilter !== 'All') {
        const ch = (r.dev.saleChannel || (r.dev.soldToDealerId ? 'Dealer' : 'Customer')).toLowerCase();
        if (ch !== channelFilter.toLowerCase()) return false;
      }
      if (q) {
        const i1 = String(r.dev.imei || r.dev.IMEI1 || '').replace(/\s+/g, '').toLowerCase();
        const i2 = String(r.dev.imei2 || r.dev.IMEI2 || '').replace(/\s+/g, '').toLowerCase();
        const hay = [
          formatBrandModelLabel(r.dev.brand || r.dev.Brand, r.dev.model || r.dev.Model),
          r.saleTxn.partyName,
          r.saleTxn.partyPhone,
          r.saleTxn.invoiceNumber,
          r.branchLabel,
          r.saleTxn.paymentMode
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!i1.includes(qNoSpace) && !i2.includes(qNoSpace) && !hay.includes(q)) return false;
      }
      return true;
    });
  }, [dateAndBranchScoped, statusFilter, modeFilter, channelFilter, search]);

  const activeAdvancedCount =
    (statusFilter !== 'All' ? 1 : 0) +
    (modeFilter !== 'All' ? 1 : 0) +
    (channelFilter !== 'All' ? 1 : 0);

  const hasAnyFilter =
    Boolean(search.trim()) ||
    dateFilter.preset !== 'all' ||
    branchFilter !== 'ALL' ||
    activeAdvancedCount > 0;

  const clearFilters = () => {
    setSearch('');
    setDateFilter({ preset: 'all', customStart: '', customEnd: '' });
    setBranchFilter('ALL');
    setStatusFilter('All');
    setModeFilter('All');
    setChannelFilter('All');
  };

  // Essential 9-column table with frozen Sale Date & Device columns
  const columns = useMemo<TableColumn<SoldRecord>[]>(
    () => [
      {
        id: 'date',
        label: 'Sale Date',
        colWidth: '9%',
        sortValue: (r) => r.saleTxn.timestamp || 0,
        render: (r) => (
          <div>
            <p className="text-[13px] font-medium text-[#171717] mc-num">{formatDate(r.saleTxn.timestamp)}</p>
          </div>
        )
      },
      {
        id: 'device',
        label: 'Device',
        colWidth: '18%',
        sortValue: (r) => formatBrandModelLabel(r.dev.brand || r.dev.Brand, r.dev.model || r.dev.Model),
        render: (r) => {
          const title = formatBrandModelLabel(r.dev.brand || r.dev.Brand, r.dev.model || r.dev.Model);
          return (
            <div className="flex max-w-[220px] items-center gap-2.5">
              <DeviceThumb photoUrl={r.dev.devicePhotoUrls?.[0]} alt={title} />
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-medium text-[#171717]">{title}</p>
                <p className="truncate text-[11.5px] text-[#646464]">
                  {formatConfiguration(r.dev.ram || r.dev.RAM, r.dev.storage || r.dev.Storage, r.dev.color || r.dev.Color)}
                </p>
              </div>
            </div>
          );
        }
      },
      {
        id: 'imei',
        label: 'IMEI',
        colWidth: '13%',
        sortValue: (r) => r.dev.imei || r.dev.IMEI1 || '',
        render: (r) => {
          const fullImei = r.dev.imei || r.dev.IMEI1 || '';
          const parts = splitMaskedImei(fullImei);
          const isCopied = copiedKey === `tbl-${r.dev.id}`;
          return (
            <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              <span className="font-mono text-[12.5px] tracking-tight text-[#646464] mc-num">
                {parts ? (
                  <>
                    <span>{parts.prefix}</span>
                    <span className="text-[#9A9A9A]">{parts.mask}</span>
                    <span className="font-semibold text-[#171717]">{parts.tail}</span>
                  </>
                ) : (
                  '—'
                )}
              </span>
              {fullImei && (
                <button
                  type="button"
                  onClick={() => handleCopyImei(`tbl-${r.dev.id}`, fullImei)}
                  title="Copy IMEI"
                  aria-label="Copy IMEI"
                  className="mc-action-btn !h-7 !w-7"
                >
                  {isCopied ? <Check className="h-3.5 w-3.5 mc-profit" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          );
        }
      },
      {
        id: 'customer',
        label: 'Customer',
        colWidth: '13%',
        sortValue: (r) => r.saleTxn.partyName || '',
        render: (r) => (
          <div className="max-w-[175px]">
            <p className="truncate text-[13px] font-medium text-[#171717]">{r.saleTxn.partyName || 'Walk-in Customer'}</p>
            <p className="truncate font-mono text-[11.5px] text-[#646464] mc-num">{r.saleTxn.partyPhone || '—'}</p>
          </div>
        )
      },
      {
        id: 'invoice',
        label: 'Invoice Number',
        colWidth: '12%',
        sortValue: (r) => r.saleTxn.invoiceNumber || '',
        render: (r) => (
          <span className="font-mono text-[12.5px] font-medium text-[#3F3F3F] mc-num">{r.saleTxn.invoiceNumber || '—'}</span>
        )
      },
      {
        id: 'sell',
        label: 'Selling Price',
        align: 'right',
        colWidth: '9%',
        sortValue: (r) => r.saleTxn.amount || 0,
        render: (r) => (
          <span className="text-[14px] font-medium text-[#171717] mc-num">
            {formatCurrency(r.saleTxn.amount || 0)}
          </span>
        )
      },
      {
        id: 'due',
        label: 'Outstanding Due',
        align: 'right',
        colWidth: '9%',
        sortValue: (r) => r.due,
        render: (r) => (
          <span className={`text-[13px] font-semibold mc-num ${r.due > 0.01 ? 'mc-loss' : 'text-[#737373]'}`}>
            {formatCurrency(r.due)}
          </span>
        )
      },
      {
        id: 'status',
        label: 'Payment Status',
        colWidth: '9%',
        sortValue: (r) => r.paymentStatus,
        render: (r) => {
          const badge = getPaymentStatusBadge(r.paymentStatus);
          return (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${badge.className}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
              {r.paymentStatus}
            </span>
          );
        }
      },
      {
        id: 'actions',
        label: 'Actions',
        align: 'right',
        colWidth: '140px',
        render: (rec) => (
          <div className="inline-flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setSelected(rec)}
              title="Transaction Details"
              aria-label="Transaction Details"
              className="mc-action-btn"
            >
              <Eye className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPreviewRec(rec)}
              title="Preview Invoice"
              aria-label="Preview Invoice"
              className="mc-action-btn"
            >
              <FileText className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => exportSaleInvoicePdf(rec.saleTxn, rec.dev, shopConfig, false)}
              title="Download Invoice PDF"
              aria-label="Download Invoice PDF"
              className="mc-action-btn"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => printSaleInvoiceDirectly(rec.saleTxn, rec.dev, shopConfig, false)}
              title="Reprint Invoice"
              aria-label="Reprint Invoice"
              className="mc-action-btn"
            >
              <Printer className="h-4 w-4" />
            </button>
          </div>
        )
      }
    ],
    [copiedKey, shopConfig]
  );

  const liveSelected = useMemo(() => {
    if (!selected) return null;
    return soldRecords.find((r) => r.dev.id === selected.dev.id) || selected;
  }, [selected, soldRecords]);

  return (
    <div className="page-section space-y-5">
      {/* Minimal Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Sales History</h1>
          <p className="mt-0.5 text-xs text-slate-500">Sold devices, customer details, payments &amp; invoices.</p>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-600">
          Read-Only Archive
        </span>
      </div>

      {/* 4 Compact Live KPI Summary Cards (updated by Date Range & Branch) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Total Devices Sold</span>
            <Smartphone className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
            {kpis.totalDevicesSold}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {branchFilter === 'ALL'
              ? 'All branches'
              : formatReadableLocation(branchFilter, branchName(branchFilter))}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Total Sales</span>
            <IndianRupee className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatCurrency(kpis.totalSales)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Net invoice value</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Amount Received</span>
            <Wallet className="h-3.5 w-3.5 text-[#234E29]" />
          </div>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-[#171717] tabular-nums">
            {formatCurrency(kpis.totalReceived)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Collected payments</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Outstanding Due</span>
            <AlertCircle className={`h-3.5 w-3.5 ${kpis.totalDue > 0.01 ? 'text-rose-500' : 'text-slate-400'}`} />
          </div>
          <p
            className={`mt-1.5 text-xl font-bold tracking-tight tabular-nums ${
              kpis.totalDue > 0.01 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formatCurrency(kpis.totalDue)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {kpis.totalDue > 0.01 ? 'Pending customer balance' : 'All dues settled'}
          </p>
        </div>
      </div>

      {/* Organized Filter Toolbar: Compact Date Range + Search + Branch + Advanced Filters */}
      <div className="space-y-2.5 rounded-[22px] border border-[#DCDCDC] bg-[#EBEBEB] p-3.5">
        {/* Compact Date Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#DCDCDC] bg-[#E2E2E2] p-1">
            {COMPACT_DATE_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setDateFilter((prev) => ({ ...prev, preset: p.key }))}
                className={`min-h-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  dateFilter.preset === p.key
                    ? 'bg-[#171717] text-white'
                    : 'text-[#525252] hover:text-[#171717]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {dateFilter.preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Start date"
                value={dateFilter.customStart}
                onChange={(e) => setDateFilter((prev) => ({ ...prev, customStart: e.target.value }))}
                className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2.5 py-1.5 text-xs text-[#171717]"
              />
              <span className="text-xs text-[#646464]">to</span>
              <input
                type="date"
                aria-label="End date"
                value={dateFilter.customEnd}
                onChange={(e) => setDateFilter((prev) => ({ ...prev, customEnd: e.target.value }))}
                className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2.5 py-1.5 text-xs text-[#171717]"
              />
            </div>
          )}
        </div>

        {/* Search Bar, Branch Dropdown & Advanced Filters Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[220px] flex-1 items-center overflow-hidden rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3.5 focus-within:border-[#171717] focus-within:bg-white">
            <Search className="h-4 w-4 shrink-0 text-[#646464]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search IMEI, invoice #, device, or customer..."
              className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-xs text-[#171717] placeholder:text-[#7A7A7A] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="min-h-0 p-0.5 text-[#646464] hover:text-[#171717]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {branches.length > 1 && (
            <div className="inline-flex items-center gap-1 rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3.5 py-2 text-xs font-medium text-[#3F3F3F]">
              <MapPin className="h-3.5 w-3.5 text-[#646464]" />
              <select
                aria-label="Filter by branch"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="bg-transparent text-xs font-medium text-[#171717] focus:outline-none"
              >
                <option value="ALL">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {formatReadableLocation(b.id, b.name)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={`inline-flex min-h-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
              filtersOpen || activeAdvancedCount > 0
                ? 'border-[#171717] bg-[#171717] text-white'
                : 'border-[#D4D4D4] bg-[#F5F5F5] text-[#3F3F3F] hover:bg-[#E0E0E0] hover:text-[#171717]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-0 px-2 text-xs font-medium text-[#646464] hover:text-[#171717]"
            >
              Clear
            </button>
          )}
        </div>

        {/* Collapsible Advanced Filters */}
        {filtersOpen && (
          <div className="grid grid-cols-1 gap-2.5 border-t border-[#D8D8D8] pt-2.5 sm:grid-cols-3">
            <select
              aria-label="Filter by payment status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | PaymentStatusLabel)}
              className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none"
            >
              <option value="All">All Payment Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial</option>
              <option value="Due">Due</option>
            </select>
            <select
              aria-label="Filter by payment mode"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none"
            >
              <option value="All">All Payment Modes</option>
              {paymentModeOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by sale channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value as 'All' | 'Customer' | 'Dealer')}
              className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none"
            >
              <option value="All">All Channels</option>
              <option value="Customer">Customer Sale</option>
              <option value="Dealer">Dealer / Bulk Sale</option>
            </select>
          </div>
        )}
      </div>

      {/* Main 9-Column Sales History Table */}
      <DeviceDataTable
        items={filtered}
        rowKey={(r) => r.dev.id}
        defaultSortId="date"
        onRowClick={(rec) => setSelected(rec)}
        columns={columns}
        emptyMessage="No sales match your selected date range, branch, or filters."
      />

      {/* RIGHT-SIDE TRANSACTION DETAILS DRAWER */}
      {liveSelected && (() => {
        const { dev, saleTxn, purchaseTxn, paymentLedgers, due, paid, paymentStatus, branchLabel } = liveSelected;
        const statusBadge = getPaymentStatusBadge(paymentStatus);
        const fullImei1 = dev.imei || dev.IMEI1 || '';
        const fullImei2 = dev.imei2 || dev.IMEI2 || '';
        const devTitle = formatBrandModelLabel(dev.brand || dev.Brand, dev.model || dev.Model);
        const profit = getSaleProfit(liveSelected);
        const batteryVal =
          dev.batteryHealthPercent ??
          (dev.BatteryHealthPercent !== '' && dev.BatteryHealthPercent != null
            ? Number(dev.BatteryHealthPercent)
            : null);

        const rowItem = (label: string, value: React.ReactNode) => (
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-2 text-xs last:border-b-0">
            <span className="shrink-0 text-slate-500">{label}</span>
            <span className="text-right font-medium text-slate-900">{value}</span>
          </div>
        );

        return (
          <div
            className="mc-backdrop-in fixed inset-0 z-50 flex justify-end bg-[#171717]/35 backdrop-blur-[2px]"
            onClick={() => setSelected(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Transaction Details ${saleTxn.invoiceNumber}`}
              className="mc-drawer-in flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-semibold text-slate-900">{devTitle}</h2>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${statusBadge.dotClass}`} />
                      {paymentStatus}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-700">{saleTxn.invoiceNumber}</span>
                    {' · '}
                    {formatDateTime(saleTxn.timestamp)}
                    {' · '}
                    {branchLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close transaction details"
                  className="min-h-0 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Action Strip */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-6 py-2.5">
                <button
                  type="button"
                  onClick={() => setPreviewRec(liveSelected)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <FileText className="h-3.5 w-3.5" /> Preview
                </button>
                <button
                  type="button"
                  onClick={() => printSaleInvoiceDirectly(saleTxn, dev, shopConfig, false)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-[#171717] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2A2A2A]"
                >
                  <Printer className="h-3.5 w-3.5" /> Reprint
                </button>
                <button
                  type="button"
                  onClick={() => printSaleInvoiceDirectly(saleTxn, dev, shopConfig, true)}
                  className="min-h-0 rounded-lg border border-[#171717]/40 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[#EFEFEF]"
                >
                  80mm
                </button>
                <button
                  type="button"
                  onClick={() => exportSaleInvoicePdf(saleTxn, dev, shopConfig, false)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
                {(saleTxn.invoicePdfUrl || dev.invoicePdfUrl) && (
                  <a
                    href={saleTxn.invoicePdfUrl || dev.invoicePdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#134E35] bg-white px-3 py-1.5 text-xs font-semibold text-[#134E35] hover:bg-[#EFEFEF]"
                  >
                    <FileText className="h-3.5 w-3.5" /> Cloud Invoice
                  </a>
                )}
                {dev.shapathPdfUrl && (
                  <a
                    href={dev.shapathPdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <FileText className="h-3.5 w-3.5" /> Shapath PDF
                  </a>
                )}
                <button
                  type="button"
                  onClick={() =>
                    shareWhatsAppText(
                      `Invoice ${saleTxn.invoiceNumber} — ${devTitle} (${formatCurrency(saleTxn.amount)})`
                    )
                  }
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-[#EFEFEF] px-3 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[#CDE8CF]"
                >
                  <Share2 className="h-3.5 w-3.5" /> WhatsApp
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {/* Financial Summary */}
                <section>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Sale &amp; Financial Summary
                  </h3>
                  <div className="rounded-xl border border-slate-200/80 px-3.5">
                    {rowItem('Selling Price', <span className="font-semibold text-slate-900">{formatCurrency(saleTxn.amount)}</span>)}
                    {Number(saleTxn.discount || 0) > 0 && rowItem('Discount', formatCurrency(saleTxn.discount))}
                    {rowItem('Amount Received', <span className="font-semibold text-[#234E29]">{formatCurrency(paid)}</span>)}
                    {rowItem(
                      'Outstanding Due',
                      <span className={`font-semibold ${due > 0.01 ? 'text-rose-600' : 'text-slate-600'}`}>
                        {formatCurrency(due)}
                      </span>
                    )}
                    {saleTxn.gstTreatment &&
                      rowItem(
                        'GST Treatment',
                        saleTxn.gstTreatment === 'margin_scheme' ? 'Margin Scheme Sec 32(5)' : 'Normal 18% GST'
                      )}
                    {Number(saleTxn.gstAmount || 0) > 0 && rowItem('GST Amount', formatCurrency(saleTxn.gstAmount || 0))}
                    {!isSeller && rowItem('Purchase Price', formatCurrency(dev.buyPrice || 0))}
                    {!isSeller && Number(dev.repairCost || 0) > 0 && rowItem('Repair Cost', formatCurrency(dev.repairCost || 0))}
                    {!isSeller &&
                      rowItem(
                        'Net Profit',
                        profit === null ? (
                          '—'
                        ) : (
                          <span className={`font-bold ${profit > 0 ? 'text-[#234E29]' : profit < 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                            {formatSignedCurrency(profit)}
                          </span>
                        )
                      )}
                  </div>
                </section>

                {/* Customer Details */}
                <section>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Customer Details
                  </h3>
                  <div className="rounded-xl border border-slate-200/80 px-3.5">
                    {rowItem('Name', saleTxn.partyName || 'Walk-in Customer')}
                    {rowItem('Phone', <span className="font-mono">{saleTxn.partyPhone || '—'}</span>)}
                    {rowItem('Channel', dev.saleChannel || (dev.soldToDealerId ? 'Dealer / Bulk Sale' : 'Customer'))}
                    {saleTxn.partyGstin && rowItem('GSTIN', <span className="font-mono">{saleTxn.partyGstin}</span>)}
                    {saleTxn.staffName && rowItem('Sold By', saleTxn.staffName)}
                    {Number(saleTxn.warrantyDays || dev.warrantyDays || 0) > 0 &&
                      rowItem('Store Warranty', `${saleTxn.warrantyDays || dev.warrantyDays} Days`)}
                  </div>
                </section>

                {/* Device Specifications & IMEIs */}
                <section>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Device Specifications &amp; IMEIs
                  </h3>
                  <div className="rounded-xl border border-slate-200/80 px-3.5">
                    {rowItem('Brand', normalizeBrandCase(dev.brand || dev.Brand) || '—')}
                    {rowItem('Model', devTitle)}
                    {rowItem('Configuration', formatConfiguration(dev.ram || dev.RAM, dev.storage || dev.Storage, dev.color || dev.Color))}
                    {rowItem('Grade', dev.grade || dev.Grade || '—')}
                    {rowItem('Battery Health', batteryVal != null && !Number.isNaN(batteryVal) ? `${batteryVal}%` : '—')}
                    {rowItem('Company Warranty', dev.companyWarranty || dev.CompanyWarranty || '—')}
                    {rowItem(
                      'Accessories',
                      [dev.hasBox ? 'Box' : '', dev.hasCharger ? 'Charger' : '', dev.hasBill ? 'Bill' : '']
                        .filter(Boolean)
                        .join(', ') || '—'
                    )}
                    {rowItem('Branch', branchLabel)}
                    {rowItem(
                      'IMEI 1',
                      fullImei1 ? (
                        <span className="inline-flex items-center gap-1.5 font-mono">
                          {fullImei1}
                          <button
                            type="button"
                            onClick={() => handleCopyImei(`drw-1-${dev.id}`, fullImei1)}
                            title="Copy IMEI 1"
                            className="min-h-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-[#171717]"
                          >
                            {copiedKey === `drw-1-${dev.id}` ? (
                              <Check className="h-3.5 w-3.5 text-[#171717]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </span>
                      ) : (
                        '—'
                      )
                    )}
                    {fullImei2 &&
                      rowItem(
                        'IMEI 2',
                        <span className="inline-flex items-center gap-1.5 font-mono">
                          {fullImei2}
                          <button
                            type="button"
                            onClick={() => handleCopyImei(`drw-2-${dev.id}`, fullImei2)}
                            title="Copy IMEI 2"
                            className="min-h-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-[#171717]"
                          >
                            {copiedKey === `drw-2-${dev.id}` ? (
                              <Check className="h-3.5 w-3.5 text-[#171717]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </span>
                      )}
                  </div>
                </section>

                {/* Original Purchase Info */}
                <section>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Original Purchase Info
                  </h3>
                  <div className="rounded-xl border border-slate-200/80 px-3.5">
                    {rowItem('Purchase Date', formatDate(dev.purchasedAt))}
                    {rowItem('Reference', <span className="font-mono">{purchaseTxn?.invoiceNumber || '—'}</span>)}
                    {rowItem('Source', `${dev.sourceType || '—'}${dev.customerName || dev.dealerName ? ` · ${dev.customerName || dev.dealerName}` : ''}`)}
                    {!isSeller && rowItem('Buy Price', formatCurrency(dev.buyPrice || 0))}
                    {!isSeller && rowItem('Repair Cost', formatCurrency(dev.repairCost || 0))}
                  </div>
                </section>

                {/* Payment History */}
                <section>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Payment History
                  </h3>
                  <div className="space-y-2">
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          Sale Payment · {saleTxn.paymentMode || 'Recorded'}
                        </span>
                        <span className="font-bold text-[#234E29] tabular-nums">
                          {formatCurrency(saleTxn.paidAmount || paid)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {formatDateTime(saleTxn.timestamp)}
                        {Number(saleTxn.cashAmount || 0) > 0 ? ` · Cash ${formatCurrency(saleTxn.cashAmount)}` : ''}
                        {Number(saleTxn.upiAmount || 0) > 0 ? ` · UPI ${formatCurrency(saleTxn.upiAmount)}` : ''}
                        {Number(saleTxn.cardAmount || 0) > 0 ? ` · Card ${formatCurrency(saleTxn.cardAmount || 0)}` : ''}
                      </p>
                    </div>

                    {paymentLedgers.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800">
                            {entry.entryType === 'Credit'
                              ? entry.settled ? 'Credit Due (Settled)' : 'Credit Due (Open)'
                              : `Due Payment · ${entry.paymentMode || 'Receipt'}`}
                          </span>
                          <span
                            className={`font-semibold tabular-nums ${
                              entry.entryType === 'Credit'
                                ? entry.settled ? 'text-slate-500' : 'text-rose-600'
                                : 'text-[#234E29]'
                            }`}
                          >
                            {formatCurrency(entry.entryType === 'Credit' ? entry.originalAmount || entry.amount : entry.amount)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatDateTime(entry.lastPaymentAt || entry.timestamp)}
                          {entry.description ? ` · ${entry.description}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Archived Photos */}
                <section className="space-y-3">
                  <PhotoGallerySection
                    label="Mobile Photographs"
                    urls={dev.devicePhotoUrls}
                    emptyMessage="No mobile photos archived."
                    onOpenLightbox={setLightbox}
                  />
                  <PhotoGallerySection
                    label="KYC / ID Proof Photos"
                    urls={dev.kycImageUrls}
                    emptyMessage="No KYC ID proof photos archived."
                    onOpenLightbox={setLightbox}
                  />
                  {dev.sellerSignatureUrl && (
                    <PhotoGallerySection
                      label="Digital Signature"
                      urls={[dev.sellerSignatureUrl]}
                      emptyMessage=""
                      onOpenLightbox={setLightbox}
                    />
                  )}
                  {dev.salePhotoUrls && dev.salePhotoUrls.length > 0 && (
                    <PhotoGallerySection
                      label="Sale Handover Photos"
                      urls={dev.salePhotoUrls}
                      emptyMessage=""
                      onOpenLightbox={setLightbox}
                    />
                  )}
                  {((dev.purchaseDocumentUrls?.length || 0) > 0 ||
                    (dev.saleDocumentUrls?.length || 0) > 0 ||
                    (saleTxn.documentUrls?.length || 0) > 0 ||
                    Boolean(dev.sourceFileUrl)) && (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold text-slate-700">Archived Cloud Documents</h4>
                      <div className="flex flex-wrap gap-2">
                        {dev.purchaseDocumentUrls?.map((u, i) => (
                          <a key={`pd-${i}`} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-[#134E35] underline">
                            <FileText className="h-3.5 w-3.5" /> Purchase Doc #{i + 1}
                          </a>
                        ))}
                        {Array.from(new Set([...(dev.saleDocumentUrls || []), ...(saleTxn.documentUrls || [])])).map((u, i) => (
                          <a key={`sd-${i}`} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-[#134E35] underline">
                            <FileText className="h-3.5 w-3.5" /> Sale Doc #{i + 1}
                          </a>
                        ))}
                        {dev.sourceFileUrl && (
                          <a href={dev.sourceFileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 underline">
                            <FileText className="h-3.5 w-3.5" /> Bulk Import CSV/XLSX
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        );
      })()}

      {/* INVOICE PREVIEW MODAL */}
      {previewRec && (
        <div
          className="mc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/45 p-4 backdrop-blur-[2px]"
          onClick={() => setPreviewRec(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Invoice Preview ${previewRec.saleTxn.invoiceNumber}`}
            className="mc-dialog-in flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Invoice Preview</h3>
                <p className="font-mono text-xs text-slate-500">{previewRec.saleTxn.invoiceNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRec(null)}
                aria-label="Close invoice preview"
                className="min-h-0 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-base font-extrabold uppercase tracking-wide text-[#171717]">
                      {shopConfig.shopName || 'MobiCart Store'}
                    </p>
                    {shopConfig.address && <p className="mt-0.5 text-[11px] text-slate-500">{shopConfig.address}</p>}
                    <p className="text-[11px] text-slate-500">
                      {[shopConfig.phone ? `Ph: ${shopConfig.phone}` : '', shopConfig.gstin ? `GSTIN: ${shopConfig.gstin}` : '']
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tax Invoice</p>
                    <p className="font-mono text-sm font-bold text-slate-900">{previewRec.saleTxn.invoiceNumber}</p>
                    <p className="text-[11px] text-slate-500">{formatDate(previewRec.saleTxn.timestamp)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 border-b border-slate-100 py-3.5 text-xs">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Billed To</p>
                    <p className="mt-0.5 font-semibold text-slate-900">{previewRec.saleTxn.partyName || 'Walk-in Customer'}</p>
                    {previewRec.saleTxn.partyPhone && (
                      <p className="font-mono text-[11px] text-slate-600">{previewRec.saleTxn.partyPhone}</p>
                    )}
                    {previewRec.saleTxn.partyGstin && (
                      <p className="font-mono text-[11px] text-slate-500">GSTIN: {previewRec.saleTxn.partyGstin}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Branch &amp; Mode</p>
                    <p className="mt-0.5 font-medium text-slate-800">{previewRec.branchLabel}</p>
                    <p className="text-[11px] text-slate-500">{previewRec.saleTxn.paymentMode || '—'}</p>
                  </div>
                </div>

                <div className="mc-table-shell my-3.5">
                  <div className="overflow-x-auto">
                    <table className="mc-table mc-table--compact">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>IMEI</th>
                          <th className="text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>
                            <p className="font-medium text-[#171717]">
                              {formatBrandModelLabel(previewRec.dev.brand || previewRec.dev.Brand, previewRec.dev.model || previewRec.dev.Model)}
                            </p>
                            <p className="text-[11.5px] text-[#646464]">
                              {formatConfiguration(previewRec.dev.ram || previewRec.dev.RAM, previewRec.dev.storage || previewRec.dev.Storage, previewRec.dev.color || previewRec.dev.Color)}
                            </p>
                          </td>
                          <td className="font-mono text-[12px] text-[#525252] mc-num">
                            {previewRec.dev.imei || previewRec.dev.IMEI1 || '—'}
                          </td>
                          <td className="text-right font-semibold text-[#171717] mc-num">
                            {formatCurrency(previewRec.saleTxn.amount + (previewRec.saleTxn.discount || 0))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="ml-auto w-full max-w-[230px] space-y-1.5 text-xs">
                  {Number(previewRec.saleTxn.discount || 0) > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Discount</span>
                      <span className="tabular-nums">-{formatCurrency(previewRec.saleTxn.discount)}</span>
                    </div>
                  )}
                  {Number(previewRec.saleTxn.gstAmount || 0) > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>GST (incl.)</span>
                      <span className="tabular-nums">{formatCurrency(previewRec.saleTxn.gstAmount || 0)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Total</span>
                    <span className="tabular-nums">{formatCurrency(previewRec.saleTxn.amount)}</span>
                  </div>
                  <div className="flex justify-between text-[#234E29]">
                    <span>Received</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(previewRec.paid)}</span>
                  </div>
                  <div className="flex justify-between text-rose-600">
                    <span>Balance Due</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(previewRec.due)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
              <button
                type="button"
                onClick={() => printSaleInvoiceDirectly(previewRec.saleTxn, previewRec.dev, shopConfig, true)}
                className="min-h-0 rounded-xl border border-[#171717]/40 bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-[#EFEFEF]"
              >
                80mm Print
              </button>
              <button
                type="button"
                onClick={() => exportSaleInvoicePdf(previewRec.saleTxn, previewRec.dev, shopConfig, false)}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" /> Download PDF
              </button>
              <button
                type="button"
                onClick={() => printSaleInvoiceDirectly(previewRec.saleTxn, previewRec.dev, shopConfig, false)}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2A2A2A]"
              >
                <Printer className="h-3.5 w-3.5" /> Print Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
};
