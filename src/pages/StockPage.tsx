import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Columns3,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Filter,
  History,
  Package,
  Printer,
  QrCode,
  Search,
  Share2,
  Tag,
  Truck,
  X,
  XCircle
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import type { StockTabKey } from '../App';
import { DeviceGrade, DeviceStatus, PhoneDevice } from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';
import { exportReadyStockXlsx, exportStockStandardCsv } from '../services/exporters';
import { formatStockStatusLabel } from '../data/standardStockSchema';
import { BarcodeScannerModal, BarcodeSvg } from '../components/BarcodeWidgets';
import { DeviceDataTable, TableColumn } from '../components/DeviceDataTable';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { BulkDealerShareModal, SingleCustomerSharePreviewModal } from '../components/StockShareAndWhatsAppModals';
import {
  DeviceHistoryModal,
  EditDeviceModal,
  LabelSizeKey,
  printThermalStickerLabels
} from '../components/StockManagementModals';

type MainTab = 'overview' | 'labels';
type QuickFilterKey = 'all' | 'ready' | 'share' | 'dealer';

interface ColumnMeta {
  id: string;
  label: string;
  defaultVisible: boolean;
  sellerHidden?: boolean;
}

const ALL_COLUMN_DEFS: ColumnMeta[] = [
  // Exact 18 CSV standard columns
  { id: 'IMEI1', label: 'IMEI1', defaultVisible: true },
  { id: 'IMEI2', label: 'IMEI2', defaultVisible: true },
  { id: 'DefaultLocation', label: 'DefaultLocation', defaultVisible: true },
  { id: 'Brand', label: 'Brand', defaultVisible: true },
  { id: 'Model', label: 'Model', defaultVisible: true },
  { id: 'RAM', label: 'RAM', defaultVisible: true },
  { id: 'Storage', label: 'Storage', defaultVisible: true },
  { id: 'Color', label: 'Color', defaultVisible: true },
  { id: 'Grade', label: 'Grade', defaultVisible: true },
  { id: 'Status', label: 'Status', defaultVisible: true },
  { id: 'BuyingPrice', label: 'BuyingPrice', defaultVisible: true, sellerHidden: true },
  { id: 'SellingPrice', label: 'SellingPrice', defaultVisible: true },
  { id: 'WholesalePrice', label: 'WholesalePrice', defaultVisible: true },
  { id: 'BatteryHealthPercent', label: 'BatteryHealthPercent', defaultVisible: true },
  { id: 'CompanyWarranty', label: 'CompanyWarranty', defaultVisible: true },
  { id: 'SellerName', label: 'SellerName', defaultVisible: true },
  { id: 'SellerPhone', label: 'SellerPhone', defaultVisible: true },
  { id: 'Notes', label: 'Notes', defaultVisible: true },
  // Extra existing DB fields (configurable)
  { id: 'repairCost', label: 'Repair Cost', defaultVisible: false, sellerHidden: true },
  { id: 'minSellingPrice', label: 'Min Selling Price', defaultVisible: false },
  { id: 'purchasedAt', label: 'Purchase Date', defaultVisible: false },
  { id: 'sourceType', label: 'Source Type', defaultVisible: false },
  { id: 'lotId', label: 'Lot ID', defaultVisible: false },
  { id: 'kycDoc', label: 'KYC ID', defaultVisible: false },
  { id: 'paymentMode', label: 'Payment Mode', defaultVisible: false },
  { id: 'paymentStatus', label: 'Payment Status', defaultVisible: false },
  { id: 'soldAt', label: 'Sold Date', defaultVisible: false },
  { id: 'soldTo', label: 'Sold To', defaultVisible: false }
];

const DEFAULT_VISIBLE_COLS: Record<string, boolean> = Object.fromEntries(
  ALL_COLUMN_DEFS.map((c) => [c.id, c.defaultVisible])
);

function isReadyToSellDevice(d: PhoneDevice): boolean {
  return d.status === DeviceStatus.IN_STOCK && (d.readyToSell || Boolean(d.diagnosticPassed));
}

function isDealerRelatedDevice(d: PhoneDevice): boolean {
  return (
    String(d.sourceType || '').toLowerCase() === 'dealer' ||
    Boolean(d.dealerId) ||
    Boolean(d.dealerName) ||
    Boolean(d.soldToDealerId) ||
    Boolean(d.lotId)
  );
}

export const StockPage: React.FC<{ initialTab?: StockTabKey }> = ({ initialTab = 'ready' }) => {
  const {
    devices,
    rawDevicesForAdmin,
    branches,
    selectedBranchId,
    dealers,
    transactions,
    ledgerEntries,
    stockTransfers,
    shopConfig,
    isSeller,
    isAdmin,
    branchName,
    updateDeviceRecord,
    initiateStockShift,
    transferDeviceBranchDirect,
    showToast
  } = useMobiCart();

  // Two main tabs only: Stock Overview & Label Studio
  const [mainTab, setMainTab] = useState<MainTab>(initialTab === 'labels' ? 'labels' : 'overview');

  // All inventory records straight from Firestore (no dummy data, no omissions)
  const allDbDevices = useMemo(
    () => (isAdmin && rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [isAdmin, rawDevicesForAdmin, devices]
  );

  // Quick IMEI Search & Scanner state
  const imeiSearchRef = useRef<HTMLInputElement | null>(null);
  const [imeiQuery, setImeiQuery] = useState('');
  const [activeImeiSearch, setActiveImeiSearch] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Quick Filter Tabs + simultaneous filters (pending & applied)
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>(initialTab === 'ready' ? 'ready' : 'all');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [pendingGrade, setPendingGrade] = useState<string>('All');
  const [pendingStatus, setPendingStatus] = useState<string>('All');
  const [pendingAgingOnly, setPendingAgingOnly] = useState(false);
  const [pendingText, setPendingText] = useState('');

  const [appliedGrade, setAppliedGrade] = useState<string>('All');
  const [appliedStatus, setAppliedStatus] = useState<string>('All');
  const [appliedAgingOnly, setAppliedAgingOnly] = useState(false);
  const [appliedText, setAppliedText] = useState('');

  // Column visibility configurator
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(DEFAULT_VISIBLE_COLS);

  // Row & Bulk Selection
  const [selectedRowIds, setSelectedRowIds] = useState<Record<string, boolean>>({});

  // Modals
  const [detailDev, setDetailDev] = useState<PhoneDevice | null>(null);
  const [editDev, setEditDev] = useState<PhoneDevice | null>(null);
  const [historyDev, setHistoryDev] = useState<PhoneDevice | null>(null);
  const [transferDev, setTransferDev] = useState<PhoneDevice | null>(null);
  const [bulkTransferOpen, setBulkTransferOpen] = useState(false);
  const [transferDestId, setTransferDestId] = useState('');
  const [transferMode, setTransferMode] = useState<'direct' | 'shift'>('direct');
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [singleShareDevice, setSingleShareDevice] = useState<PhoneDevice | null>(null);
  const [bulkShareList, setBulkShareList] = useState<PhoneDevice[] | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  // Label Studio state
  const [labelSelectedIds, setLabelSelectedIds] = useState<Record<string, boolean>>({});
  const [labelSearch, setLabelSearch] = useState('');
  const [labelSize, setLabelSize] = useState<LabelSizeKey>('50x25');
  const [labelShopName, setLabelShopName] = useState('M K COMMUNICATION');
  const [showShopName, setShowShopName] = useState(true);
  const [showModel, setShowModel] = useState(true);
  const [showGrade, setShowGrade] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showBarcode, setShowBarcode] = useState(true);
  const [showBattery, setShowBattery] = useState(true);

  // Live counts for Quick Filter Tabs (strictly from real database)
  const counts = useMemo(() => {
    const base = locationFilter === 'ALL' ? allDbDevices : allDbDevices.filter((d) => d.branchId === locationFilter);
    return {
      all: base.length,
      ready: base.filter(isReadyToSellDevice).length,
      share: base.filter((d) => d.status === DeviceStatus.IN_STOCK).length,
      dealer: base.filter(isDealerRelatedDevice).length
    };
  }, [allDbDevices, locationFilter]);

  // IMEI Quick Search matching across BOTH IMEI1 and IMEI2
  const imeiMatches = useMemo(() => {
    const q = activeImeiSearch.replace(/\s+/g, '').trim();
    if (!q) return [];
    return allDbDevices.filter((d) => {
      const i1 = (d.imei || d.IMEI1 || '').replace(/\s+/g, '');
      const i2 = (d.imei2 || d.IMEI2 || '').replace(/\s+/g, '');
      return i1 === q || i2 === q || i1.includes(q) || i2.includes(q);
    });
  }, [allDbDevices, activeImeiSearch]);

  const handleTriggerImeiSearch = (raw: string) => {
    const clean = raw.replace(/\s+/g, '').trim();
    setImeiQuery(clean);
    setActiveImeiSearch(clean);
  };

  const handleClearImeiSearch = () => {
    setImeiQuery('');
    setActiveImeiSearch('');
    imeiSearchRef.current?.focus();
  };

  // Filtered table records (real DB, simultaneous filters)
  const filteredDevices = useMemo(() => {
    const thirtyMs = 30 * 86400000;
    const textQ = appliedText.trim().toLowerCase();
    const imeiQ = activeImeiSearch.replace(/\s+/g, '').trim();

    return allDbDevices.filter((d) => {
      if (locationFilter !== 'ALL' && d.branchId !== locationFilter) return false;
      if (quickFilter === 'ready' && !isReadyToSellDevice(d)) return false;
      if (quickFilter === 'share' && d.status !== DeviceStatus.IN_STOCK) return false;
      if (quickFilter === 'dealer' && !isDealerRelatedDevice(d)) return false;
      if (appliedGrade !== 'All' && d.grade !== appliedGrade) return false;
      if (appliedStatus !== 'All') {
        const stdStatus = formatStockStatusLabel(d.status, d.readyToSell);
        if (d.status !== appliedStatus && stdStatus !== appliedStatus) return false;
      }
      if (appliedAgingOnly && Date.now() - (d.purchasedAt || Date.now()) < thirtyMs) return false;
      if (imeiQ) {
        const i1 = (d.imei || d.IMEI1 || '').replace(/\s+/g, '');
        const i2 = (d.imei2 || d.IMEI2 || '').replace(/\s+/g, '');
        if (!i1.includes(imeiQ) && !i2.includes(imeiQ)) return false;
      }
      if (textQ) {
        const hay = [
          d.imei,
          d.imei2,
          d.brand,
          d.model,
          d.ram,
          d.storage,
          d.color,
          d.grade,
          d.customerName,
          d.customerPhone,
          d.notes,
          branchName(d.branchId)
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(textQ)) return false;
      }
      return true;
    });
  }, [
    allDbDevices,
    locationFilter,
    quickFilter,
    appliedGrade,
    appliedStatus,
    appliedAgingOnly,
    appliedText,
    activeImeiSearch,
    branchName
  ]);

  const applyFilters = () => {
    setAppliedGrade(pendingGrade);
    setAppliedStatus(pendingStatus);
    setAppliedAgingOnly(pendingAgingOnly);
    setAppliedText(pendingText);
    if (imeiQuery.trim() !== activeImeiSearch) {
      setActiveImeiSearch(imeiQuery.trim());
    }
  };

  const clearAllFilters = () => {
    setQuickFilter('all');
    setLocationFilter('ALL');
    setPendingGrade('All');
    setPendingStatus('All');
    setPendingAgingOnly(false);
    setPendingText('');
    setAppliedGrade('All');
    setAppliedStatus('All');
    setAppliedAgingOnly(false);
    setAppliedText('');
    setImeiQuery('');
    setActiveImeiSearch('');
  };

  const selectedDevices = useMemo(
    () => allDbDevices.filter((d) => Boolean(selectedRowIds[d.id])),
    [allDbDevices, selectedRowIds]
  );

  const openLabelsFor = (devs: PhoneDevice[]) => {
    const next: Record<string, boolean> = {};
    devs.forEach((d) => {
      next[d.id] = true;
    });
    setLabelSelectedIds(next);
    setMainTab('labels');
  };

  // Label Studio filtered list & selected items
  const labelCandidateDevices = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    return allDbDevices.filter((d) => {
      if (!q) return true;
      return `${d.brand} ${d.model} ${d.imei} ${d.imei2 || ''} ${d.grade || ''}`.toLowerCase().includes(q);
    });
  }, [allDbDevices, labelSearch]);

  const selectedLabelDevices = useMemo(
    () => allDbDevices.filter((d) => Boolean(labelSelectedIds[d.id])),
    [allDbDevices, labelSelectedIds]
  );

  // Build configurable table columns dynamically
  const tableColumns = useMemo<TableColumn<PhoneDevice>[]>(() => {
    const cols: TableColumn<PhoneDevice>[] = [
      {
        id: 'select',
        label: '✓',
        align: 'center',
        render: (d) => (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setSelectedRowIds((prev) => ({ ...prev, [d.id]: !prev[d.id] }));
            }}
            className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center"
          >
            <input
              type="checkbox"
              checked={Boolean(selectedRowIds[d.id])}
              onChange={(e) => setSelectedRowIds((prev) => ({ ...prev, [d.id]: e.target.checked }))}
              aria-label={`Select ${d.brand} ${d.model}`}
              className="h-4 w-4 accent-[#134E35]"
            />
          </div>
        )
      }
    ];

    const add = (id: string, col: TableColumn<PhoneDevice>) => {
      const meta = ALL_COLUMN_DEFS.find((c) => c.id === id);
      if (meta?.sellerHidden && isSeller) return;
      if (!visibleCols[id]) return;
      cols.push(col);
    };

    // Exact 18 standard CSV columns
    add('IMEI1', {
      id: 'IMEI1',
      label: 'IMEI1',
      sortValue: (d) => d.imei || d.IMEI1 || '',
      render: (d) => <span className="font-mono text-[11px] font-semibold">{d.imei || d.IMEI1 || '—'}</span>
    });
    add('IMEI2', {
      id: 'IMEI2',
      label: 'IMEI2',
      sortValue: (d) => d.imei2 || d.IMEI2 || '',
      render: (d) => <span className="font-mono text-[11px] text-slate-600">{d.imei2 || d.IMEI2 || '—'}</span>
    });
    add('DefaultLocation', {
      id: 'DefaultLocation',
      label: 'DefaultLocation',
      sortValue: (d) => branchName(d.branchId) || d.DefaultLocation || '',
      render: (d) => (
        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#134E35]">
          {branchName(d.branchId) || d.DefaultLocation || '—'}
        </span>
      )
    });
    add('Brand', {
      id: 'Brand',
      label: 'Brand',
      sortValue: (d) => d.brand || '',
      render: (d) => <span className="font-semibold">{d.brand || '—'}</span>
    });
    add('Model', {
      id: 'Model',
      label: 'Model',
      sortValue: (d) => d.model || '',
      render: (d) => <span className="font-bold text-slate-900">{d.model || '—'}</span>
    });
    add('RAM', {
      id: 'RAM',
      label: 'RAM',
      sortValue: (d) => d.ram || '',
      render: (d) => d.ram || '—'
    });
    add('Storage', {
      id: 'Storage',
      label: 'Storage',
      sortValue: (d) => d.storage || '',
      render: (d) => d.storage || '—'
    });
    add('Color', {
      id: 'Color',
      label: 'Color',
      sortValue: (d) => d.color || '',
      render: (d) => d.color || '—'
    });
    add('Grade', {
      id: 'Grade',
      label: 'Grade',
      sortValue: (d) => d.grade || '',
      render: (d) => (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
          {d.grade || '—'}
        </span>
      )
    });
    add('Status', {
      id: 'Status',
      label: 'Status',
      sortValue: (d) => formatStockStatusLabel(d.status, d.readyToSell),
      render: (d) => {
        const label = formatStockStatusLabel(d.status, d.readyToSell);
        const cls =
          label === 'Ready to sell'
            ? 'bg-emerald-100 text-emerald-800'
            : label === 'Under Repair'
              ? 'bg-amber-100 text-amber-800'
              : label === 'Sold'
                ? 'bg-slate-200 text-slate-700'
                : 'bg-sky-100 text-sky-800';
        const isAging = d.status !== DeviceStatus.SOLD && Date.now() - (d.purchasedAt || Date.now()) >= 30 * 86400000;
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${cls}`}>{label}</span>
            {isAging && <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">30+d</span>}
          </span>
        );
      }
    });
    add('BuyingPrice', {
      id: 'BuyingPrice',
      label: 'BuyingPrice',
      align: 'right',
      sortValue: (d) => d.buyPrice || 0,
      render: (d) => <span className="tabular-nums">{formatCurrency(d.buyPrice || 0)}</span>
    });
    add('SellingPrice', {
      id: 'SellingPrice',
      label: 'SellingPrice',
      align: 'right',
      sortValue: (d) => d.targetSellPrice || 0,
      render: (d) => <span className="font-extrabold tabular-nums text-[#134E35]">{formatCurrency(d.targetSellPrice || 0)}</span>
    });
    add('WholesalePrice', {
      id: 'WholesalePrice',
      label: 'WholesalePrice',
      align: 'right',
      sortValue: (d) => d.wholesalePrice || 0,
      render: (d) => <span className="tabular-nums">{formatCurrency(d.wholesalePrice || 0)}</span>
    });
    add('BatteryHealthPercent', {
      id: 'BatteryHealthPercent',
      label: 'BatteryHealthPercent',
      align: 'center',
      sortValue: (d) => d.batteryHealthPercent ?? -1,
      render: (d) => (d.batteryHealthPercent != null ? `${d.batteryHealthPercent}%` : '—')
    });
    add('CompanyWarranty', {
      id: 'CompanyWarranty',
      label: 'CompanyWarranty',
      sortValue: (d) => d.companyWarranty || '',
      render: (d) => d.companyWarranty || '—'
    });
    add('SellerName', {
      id: 'SellerName',
      label: 'SellerName',
      sortValue: (d) => d.customerName || '',
      render: (d) => d.customerName || '—'
    });
    add('SellerPhone', {
      id: 'SellerPhone',
      label: 'SellerPhone',
      sortValue: (d) => d.customerPhone || '',
      render: (d) => d.customerPhone || '—'
    });
    add('Notes', {
      id: 'Notes',
      label: 'Notes',
      sortValue: (d) => d.notes || '',
      render: (d) => <span className="block max-w-[180px] truncate" title={d.notes}>{d.notes || '—'}</span>
    });

    // Extra DB fields
    add('repairCost', {
      id: 'repairCost',
      label: 'Repair Cost',
      align: 'right',
      sortValue: (d) => d.repairCost || 0,
      render: (d) => formatCurrency(d.repairCost || 0)
    });
    add('minSellingPrice', {
      id: 'minSellingPrice',
      label: 'Min Sell',
      align: 'right',
      sortValue: (d) => d.minSellingPrice || 0,
      render: (d) => formatCurrency(d.minSellingPrice || 0)
    });
    add('purchasedAt', {
      id: 'purchasedAt',
      label: 'Purchase Date',
      sortValue: (d) => d.purchasedAt || 0,
      render: (d) => formatDate(d.purchasedAt)
    });
    add('sourceType', {
      id: 'sourceType',
      label: 'Source',
      sortValue: (d) => d.sourceType || '',
      render: (d) => d.sourceType || '—'
    });
    add('lotId', {
      id: 'lotId',
      label: 'Lot ID',
      sortValue: (d) => d.lotId || '',
      render: (d) => d.lotId || '—'
    });
    add('kycDoc', {
      id: 'kycDoc',
      label: 'KYC ID',
      render: (d) => (d.kycDocNumber ? `${d.kycDocType}: ${d.kycDocNumber}` : d.kycDocType || '—')
    });
    add('paymentMode', {
      id: 'paymentMode',
      label: 'Pay Mode',
      sortValue: (d) => d.paymentMode || '',
      render: (d) => d.paymentMode || '—'
    });
    add('paymentStatus', {
      id: 'paymentStatus',
      label: 'Pay Status',
      sortValue: (d) => d.paymentStatus || '',
      render: (d) => d.paymentStatus || '—'
    });
    add('soldAt', {
      id: 'soldAt',
      label: 'Sold Date',
      sortValue: (d) => d.soldAt || 0,
      render: (d) => (d.soldAt ? formatDate(d.soldAt) : '—')
    });
    add('soldTo', {
      id: 'soldTo',
      label: 'Sold To',
      sortValue: (d) => d.soldToCustomerName || '',
      render: (d) => d.soldToCustomerName || '—'
    });

    cols.push({
      id: 'actions',
      label: 'Actions',
      align: 'right',
      render: (dev) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setDetailDev(dev)}
            title="View Details"
            aria-label="View Details"
            className="rounded-lg border p-1.5 text-slate-700 hover:bg-slate-100"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setEditDev(dev)}
            title="Edit Device"
            aria-label="Edit Device"
            className="rounded-lg border border-sky-200 bg-sky-50 p-1.5 text-sky-800 hover:bg-sky-100"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openLabelsFor([dev])}
            title="Generate Barcode Label"
            aria-label="Generate Barcode Label"
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-[#134E35] hover:bg-emerald-100"
          >
            <Tag className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSingleShareDevice(dev)}
            title="Share with Dealer"
            aria-label="Share with Dealer"
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-[#134E35] hover:bg-emerald-100"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
          {!isSeller && dev.status !== DeviceStatus.SOLD && branches.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setTransferDev(dev);
                setTransferMode('direct');
                setTransferDestId(branches.find((b) => b.id !== dev.branchId)?.id || '');
                setCarrier('');
                setTracking('');
                setTransferNotes('');
              }}
              title="Transfer Stock"
              aria-label="Transfer Stock"
              className="rounded-lg border border-indigo-200 bg-indigo-50 p-1.5 text-indigo-700 hover:bg-indigo-100"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryDev(dev)}
            title="View History"
            aria-label="View History"
            className="rounded-lg border p-1.5 text-slate-700 hover:bg-slate-100"
          >
            <History className="h-3.5 w-3.5" />
          </button>
        </div>
      )
    });

    return cols;
  }, [visibleCols, selectedRowIds, isSeller, branchName, branches]);

  const labelPreviewWidthPx = labelSize === '38x25' ? 210 : 275;
  const labelPreviewHeightPx = 138;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan IMEI 1 or IMEI 2"
          onDetected={(code) => handleTriggerImeiSearch(code)}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <Package className="h-5 w-5 text-[#134E35]" /> Stock &amp; Labels
          </h1>
          <p className="text-xs text-slate-500">
            Live inventory records ({allDbDevices.length} total) • Standard 18-column CSV parity &amp; thermal label studio
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportStockStandardCsv(
                selectedDevices.length > 0 ? selectedDevices : filteredDevices,
                undefined,
                branchName
              )
            }
            className="flex items-center gap-1.5 rounded-xl border border-[#134E35] bg-white px-3 py-2 text-xs font-bold text-[#134E35] hover:bg-emerald-50"
          >
            <Download className="h-4 w-4" /> CSV (.csv)
          </button>
          <button
            type="button"
            onClick={() => exportReadyStockXlsx(selectedDevices.length > 0 ? selectedDevices : filteredDevices)}
            className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-3 py-2 text-xs font-bold text-white hover:bg-[#0e3c29]"
          >
            <FileSpreadsheet className="h-4 w-4" /> Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Two Main Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMainTab('overview')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            mainTab === 'overview' ? 'bg-[#134E35] text-white shadow-sm' : 'bg-white text-slate-700 shadow-sm hover:bg-slate-50'
          }`}
        >
          <Package className="h-4 w-4" /> Stock Overview ({allDbDevices.length})
        </button>
        <button
          type="button"
          onClick={() => setMainTab('labels')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            mainTab === 'labels' ? 'bg-[#134E35] text-white shadow-sm' : 'bg-white text-slate-700 shadow-sm hover:bg-slate-50'
          }`}
        >
          <Tag className="h-4 w-4" /> Label Studio ({selectedLabelDevices.length})
        </button>
      </div>

      {mainTab === 'overview' ? (
        <div className="space-y-4">
          {/* 2. Dedicated IMEI Quick Search & Scanner */}
          <div className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#134E35]">
                <QrCode className="h-4 w-4" /> IMEI Quick Search &amp; Scanner (IMEI 1 &amp; IMEI 2)
              </p>
              <span className="text-[11px] font-semibold text-slate-500">
                Supports Camera, USB &amp; Bluetooth barcode scanners (auto-searches at 15 digits)
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="flex min-w-[240px] flex-1 items-stretch overflow-hidden rounded-xl border border-emerald-300 bg-white focus-within:border-[#134E35] focus-within:ring-1 focus-within:ring-[#134E35]">
                <input
                  ref={imeiSearchRef}
                  value={imeiQuery}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\s+/g, '');
                    setImeiQuery(clean);
                    // Auto-search immediately on complete 15-digit IMEI scan/entry
                    if (/^\d{15}$/.test(clean)) {
                      setActiveImeiSearch(clean);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleTriggerImeiSearch(imeiQuery);
                    }
                  }}
                  inputMode="numeric"
                  placeholder="Scan or type IMEI 1 / IMEI 2..."
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm font-semibold tabular-nums focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="flex shrink-0 items-center gap-1 border-l border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-[#134E35] hover:bg-emerald-100"
                >
                  <QrCode className="h-4 w-4" /> Scan
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleTriggerImeiSearch(imeiQuery)}
                className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0e3c29]"
              >
                Search
              </button>
              {(imeiQuery || activeImeiSearch) && (
                <button
                  type="button"
                  onClick={handleClearImeiSearch}
                  className="rounded-xl border px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Clear Search
                </button>
              )}
            </div>

            {activeImeiSearch && (
              imeiMatches.length > 0 ? (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-extrabold text-[#134E35]">
                    <CheckCircle2 className="h-4 w-4" /> Device Found ({imeiMatches.length} match{imeiMatches.length === 1 ? '' : 'es'})
                  </p>
                  {imeiMatches.slice(0, 3).map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 shadow-sm">
                      <div className="space-y-0.5">
                        <p className="text-sm font-extrabold text-slate-900">
                          {d.brand} {d.model} ({d.ram}/{d.storage}{d.color ? ` • ${d.color}` : ''})
                        </p>
                        <p className="font-mono text-[11px] text-slate-600">
                          IMEI1: {d.imei}{d.imei2 ? ` | IMEI2: ${d.imei2}` : ''} • {branchName(d.branchId)} • {d.grade} • {formatStockStatusLabel(d.status, d.readyToSell)}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-700">
                          {!isSeller && `Buy: ${formatCurrency(d.buyPrice)} | `}
                          Sell: <strong className="text-[#134E35]">{formatCurrency(d.targetSellPrice)}</strong>
                          {' | '}Wholesale: {formatCurrency(d.wholesalePrice || 0)}
                          {d.batteryHealthPercent != null ? ` | Bat: ${d.batteryHealthPercent}%` : ''}
                          {d.companyWarranty ? ` | Warranty: ${d.companyWarranty}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => setDetailDev(d)} className="rounded-lg border px-2.5 py-1.5 font-bold text-slate-700">Details</button>
                        <button type="button" onClick={() => setEditDev(d)} className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 font-bold text-sky-800">Edit</button>
                        <button type="button" onClick={() => openLabelsFor([d])} className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-bold text-[#134E35]">Label</button>
                        <button type="button" onClick={() => setSingleShareDevice(d)} className="rounded-lg bg-[#134E35] px-2.5 py-1.5 font-bold text-white">Share</button>
                        <button type="button" onClick={() => setHistoryDev(d)} className="rounded-lg border px-2.5 py-1.5 font-bold text-slate-700">History</button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700">
                  <XCircle className="h-4 w-4 shrink-0" /> Device Not Found for IMEI "{activeImeiSearch}".
                </div>
              )
            )}
          </div>

          {/* 3. Quick Filter Tabs + Simultaneous Filters + Configurable Columns */}
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: `All Stock (${counts.all})` },
                    { key: 'ready', label: `Ready to Sell (${counts.ready})` },
                    { key: 'share', label: `Share (${counts.share})` },
                    { key: 'dealer', label: `Dealer (${counts.dealer})` }
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setQuickFilter(t.key)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      quickFilter === t.key
                        ? 'bg-[#134E35] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}

                <select
                  aria-label="Filter by Location"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-1.5 text-xs font-bold text-[#134E35]"
                >
                  <option value="ALL">Location: All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      Location: {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setColMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Columns3 className="h-4 w-4" /> Columns
                </button>
                {colMenuOpen && (
                  <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border bg-white p-3 shadow-2xl">
                    <div className="mb-2 flex items-center justify-between border-b pb-2">
                      <span className="text-xs font-extrabold text-slate-900">Configure Columns</span>
                      <div className="flex gap-2 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleCols(Object.fromEntries(ALL_COLUMN_DEFS.map((c) => [c.id, true])))
                          }
                          className="text-[#134E35] hover:underline"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => setVisibleCols(DEFAULT_VISIBLE_COLS)}
                          className="text-slate-600 hover:underline"
                        >
                          Reset
                        </button>
                        <button type="button" onClick={() => setColMenuOpen(false)} aria-label="Close">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid max-h-64 grid-cols-1 gap-1 overflow-y-auto text-xs">
                      {ALL_COLUMN_DEFS.filter((c) => !(c.sellerHidden && isSeller)).map((c) => (
                        <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50">
                          <input
                            type="checkbox"
                            checked={Boolean(visibleCols[c.id])}
                            onChange={(e) => setVisibleCols((prev) => ({ ...prev, [c.id]: e.target.checked }))}
                            className="h-3.5 w-3.5 accent-[#134E35]"
                          />
                          <span>{c.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={pendingText}
                  onChange={(e) => setPendingText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyFilters();
                  }}
                  placeholder="Filter by brand, model, color, seller..."
                  className="w-full rounded-xl border py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <select value={pendingGrade} onChange={(e) => setPendingGrade(e.target.value)} className="rounded-xl border px-2.5 py-1.5">
                <option value="All">All Grades</option>
                {Object.values(DeviceGrade).map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <select value={pendingStatus} onChange={(e) => setPendingStatus(e.target.value)} className="rounded-xl border px-2.5 py-1.5">
                <option value="All">All Statuses</option>
                <option value="Ready to sell">Ready to sell</option>
                <option value="Under Repair">Under Repair</option>
                <option value="Reserved">Reserved</option>
                <option value="In Transit">In Transit</option>
                <option value="Sold">Sold</option>
              </select>
              <label className="flex items-center gap-1.5 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={pendingAgingOnly}
                  onChange={(e) => setPendingAgingOnly(e.target.checked)}
                  className="accent-[#134E35]"
                />
                30+ Days
              </label>
              <button
                type="button"
                onClick={applyFilters}
                className="flex items-center gap-1 rounded-xl bg-[#134E35] px-3 py-1.5 font-bold text-white hover:bg-[#0e3c29]"
              >
                <Filter className="h-3.5 w-3.5" /> Apply Filters
              </button>
              <button
                type="button"
                onClick={clearAllFilters}
                className="rounded-xl border px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-50"
              >
                Clear All
              </button>
            </div>
          </div>

          {/* Bulk Select Header */}
          {filteredDevices.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs shadow-sm">
              <span className="font-bold text-slate-700">
                Showing <strong>{filteredDevices.length}</strong> record(s)
                {selectedDevices.length > 0 ? ` • ${selectedDevices.length} selected` : ''}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedRowIds(Object.fromEntries(filteredDevices.map((d) => [d.id, true])))}
                  className="rounded-lg bg-emerald-50 px-2.5 py-1 font-bold text-[#134E35] hover:bg-emerald-100"
                >
                  Select All ({filteredDevices.length})
                </button>
                {selectedDevices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedRowIds({})}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-200"
                  >
                    Clear Selection
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Inventory Data Table */}
          <DeviceDataTable
            items={filteredDevices}
            rowKey={(d) => d.id}
            defaultSortId="purchasedAt"
            onRowClick={(dev) => setDetailDev(dev)}
            columns={tableColumns}
          />

          {/* Bulk Action Bar */}
          {selectedDevices.length > 0 && (
            <div className="sticky bottom-16 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-3.5 text-white shadow-2xl lg:bottom-4">
              <div>
                <p className="text-sm font-extrabold">{selectedDevices.length} Device(s) Selected</p>
                <p className="text-[11px] text-slate-300">Run bulk label, share, export, or transfer actions</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openLabelsFor(selectedDevices)}
                  className="flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-slate-900"
                >
                  <Tag className="h-3.5 w-3.5" /> Labels ({selectedDevices.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBulkShareList(selectedDevices)}
                  className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share ({selectedDevices.length})
                </button>
                <button
                  type="button"
                  onClick={() => exportStockStandardCsv(selectedDevices, undefined, branchName)}
                  className="flex items-center gap-1 rounded-xl border border-slate-600 px-3 py-2 text-xs font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                {!isSeller && branches.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferDestId(branches[0]?.id || '');
                      setTransferNotes('');
                      setBulkTransferOpen(true);
                    }}
                    className="flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-extrabold text-white"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedRowIds({})}
                  className="rounded-xl border border-slate-600 px-3 py-2 text-xs font-bold text-slate-200"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* 7. LABEL STUDIO (50 × 25 mm & 38 × 25 mm Thermal Sticker Designer) */
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Controls & Device Picker */}
          <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm lg:col-span-1">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Tag className="h-4 w-4 text-[#134E35]" /> Label Designer
            </h2>

            {/* Sticker Size Selector */}
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-slate-700">Label Size</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: '50x25', label: '50 × 25 mm', desc: 'Standard thermal' },
                    { key: '38x25', label: '38 × 25 mm', desc: 'Compact sticker' }
                  ] as const
                ).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setLabelSize(s.key)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      labelSize === s.key
                        ? 'border-[#134E35] bg-emerald-50 text-[#134E35]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-extrabold">{s.label}</p>
                    <p className="text-[10px] opacity-75">{s.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Print on Sticker Checkboxes */}
            <div className="space-y-2 border-t pt-3 text-xs">
              <p className="font-bold text-slate-700">Print on Sticker</p>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={showShopName} onChange={(e) => setShowShopName(e.target.checked)} className="h-4 w-4 accent-[#134E35]" />
                Shop name
              </label>
              {showShopName && (
                <input
                  value={labelShopName}
                  onChange={(e) => setLabelShopName(e.target.value)}
                  placeholder="M K COMMUNICATION"
                  className="w-full rounded-xl border px-3 py-1.5 text-xs font-bold uppercase"
                />
              )}
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={showModel} onChange={(e) => setShowModel(e.target.checked)} className="h-4 w-4 accent-[#134E35]" />
                Model
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={showGrade} onChange={(e) => setShowGrade(e.target.checked)} className="h-4 w-4 accent-[#134E35]" />
                Grade
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} className="h-4 w-4 accent-[#134E35]" />
                Selling Price
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={showBarcode} onChange={(e) => setShowBarcode(e.target.checked)} className="h-4 w-4 accent-[#134E35]" />
                Barcode
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={showBattery} onChange={(e) => setShowBattery(e.target.checked)} className="h-4 w-4 accent-[#134E35]" />
                Battery %
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                if (selectedLabelDevices.length === 0) {
                  showToast('Select at least 1 device to print labels.');
                  return;
                }
                printThermalStickerLabels(selectedLabelDevices, {
                  size: labelSize,
                  shopName: labelShopName,
                  showShopName,
                  showModel,
                  showGrade,
                  showPrice,
                  showBarcode,
                  showBattery
                });
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#134E35] py-3 text-xs font-extrabold text-white hover:bg-[#0e3c29]"
            >
              <Printer className="h-4 w-4" /> Print {selectedLabelDevices.length} Label(s) ({labelSize === '38x25' ? '38×25 mm' : '50×25 mm'})
            </button>

            {/* Device Picker */}
            <div className="space-y-2 border-t pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">Select Devices</span>
                <div className="flex gap-2 font-bold">
                  <button
                    type="button"
                    onClick={() =>
                      setLabelSelectedIds(Object.fromEntries(labelCandidateDevices.map((d) => [d.id, true])))
                    }
                    className="text-[#134E35] hover:underline"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setLabelSelectedIds({})}
                    className="text-slate-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <input
                value={labelSearch}
                onChange={(e) => setLabelSearch(e.target.value)}
                placeholder="Search model or IMEI..."
                className="w-full rounded-xl border px-3 py-1.5 text-xs"
              />
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {labelCandidateDevices.map((d) => (
                  <label
                    key={d.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2 text-xs ${
                      labelSelectedIds[d.id] ? 'border-[#134E35] bg-emerald-50/60' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(labelSelectedIds[d.id])}
                      onChange={(e) => setLabelSelectedIds((prev) => ({ ...prev, [d.id]: e.target.checked }))}
                      className="h-4 w-4 accent-[#134E35]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-slate-900">{d.brand} {d.model}</p>
                      <p className="font-mono text-[10px] text-slate-500">{d.imei}</p>
                    </div>
                    <span className="shrink-0 font-bold text-[#134E35]">{formatCurrency(d.targetSellPrice)}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Live Thermal Sticker Preview */}
          <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm lg:col-span-2">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h2 className="text-sm font-extrabold text-slate-900">
                Live Sticker Preview ({labelSize === '38x25' ? '38 × 25 mm' : '50 × 25 mm'})
              </h2>
              <span className="text-xs font-semibold text-slate-500">
                {selectedLabelDevices.length} selected
              </span>
            </div>

            {selectedLabelDevices.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center text-xs text-slate-500">
                Select one or more devices on the left (or click the label icon on any row in Stock Overview) to preview thermal stickers.
              </div>
            ) : (
              <div className="flex flex-wrap gap-4">
                {selectedLabelDevices.map((d) => (
                  <div
                    key={d.id}
                    style={{ width: labelPreviewWidthPx, height: labelPreviewHeightPx }}
                    className="flex flex-col justify-between overflow-hidden rounded-lg border-2 border-slate-800 bg-white px-2.5 py-2 shadow-sm"
                  >
                    {showShopName && (
                      <p className="truncate text-center text-[10px] font-black uppercase tracking-wider text-slate-900">
                        {labelShopName || 'M K COMMUNICATION'}
                      </p>
                    )}
                    {showModel && (
                      <p className="truncate text-center text-[11px] font-bold text-slate-900">
                        {d.brand} {d.model}{d.storage ? ` ${d.storage}` : ''}
                      </p>
                    )}
                    {(showGrade || showBattery || showPrice) && (
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="truncate font-bold text-slate-700">
                          {[
                            showGrade && d.grade ? d.grade : '',
                            showBattery && d.batteryHealthPercent != null ? `Bat ${d.batteryHealthPercent}%` : ''
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </span>
                        {showPrice && (
                          <span className="shrink-0 text-[12px] font-black text-slate-950">
                            {formatCurrency(d.targetSellPrice)}
                          </span>
                        )}
                      </div>
                    )}
                    {showBarcode && d.imei && (
                      <div className="flex justify-center overflow-hidden">
                        <BarcodeSvg
                          value={d.imei}
                          width={labelSize === '38x25' ? 1.05 : 1.3}
                          height={labelSize === '38x25' ? 30 : 34}
                          fontSize={labelSize === '38x25' ? 8 : 9}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* View Details Modal */}
      {detailDev && (() => {
        const liveDev = allDbDevices.find((d) => d.id === detailDev.id) || detailDev;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
              <div className="mb-3 flex items-center justify-between border-b pb-2">
                <div>
                  <h3 className="font-extrabold text-slate-900">{liveDev.brand} {liveDev.model} — Device Details</h3>
                  <p className="text-[11px] text-slate-500">Tap any photo to inspect full-screen</p>
                </div>
                <button type="button" onClick={() => setDetailDev(null)} aria-label="Close"><X className="h-5 w-5" /></button>
              </div>
              <div className="space-y-2.5 text-xs">
                <p><strong>IMEI1:</strong> <span className="font-mono">{liveDev.imei}</span>{liveDev.imei2 ? <> | <strong>IMEI2:</strong> <span className="font-mono">{liveDev.imei2}</span></> : null}</p>
                <p><strong>Location:</strong> {branchName(liveDev.branchId)} | <strong>Specs:</strong> {liveDev.ram} / {liveDev.storage} • {liveDev.color || '—'}</p>
                <p><strong>Grade:</strong> {liveDev.grade} | <strong>Status:</strong> {formatStockStatusLabel(liveDev.status, liveDev.readyToSell)}</p>
                <p><strong>Battery:</strong> {liveDev.batteryHealthPercent != null ? `${liveDev.batteryHealthPercent}%` : '—'} | <strong>Warranty:</strong> {liveDev.companyWarranty || '—'}</p>
                <p>
                  {!isSeller && <><strong>Buying:</strong> {formatCurrency(liveDev.buyPrice)} | <strong>Repair:</strong> {formatCurrency(liveDev.repairCost)} | </>}
                  <strong>Selling:</strong> {formatCurrency(liveDev.targetSellPrice)} | <strong>Wholesale:</strong> {formatCurrency(liveDev.wholesalePrice || 0)}
                </p>
                <p><strong>Seller:</strong> {liveDev.customerName || '—'} ({liveDev.customerPhone || '—'}) | <strong>Date:</strong> {formatDate(liveDev.purchasedAt)}</p>
                {liveDev.notes && <p className="rounded-lg bg-slate-50 p-2"><strong>Notes:</strong> {liveDev.notes}</p>}

                <PhotoGallerySection
                  label="Mobile Photographs"
                  urls={liveDev.devicePhotoUrls}
                  emptyMessage="No mobile photographs saved."
                  onOpenLightbox={setLightbox}
                />
                <PhotoGallerySection
                  label="KYC / ID Proof Photos"
                  urls={liveDev.kycImageUrls}
                  emptyMessage="No KYC ID photos saved."
                  onOpenLightbox={setLightbox}
                />
                {liveDev.sellerSignatureUrl && (
                  <PhotoGallerySection
                    label="Seller Digital Signature"
                    urls={[liveDev.sellerSignatureUrl]}
                    emptyMessage=""
                    onOpenLightbox={setLightbox}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {editDev && (
        <EditDeviceModal
          device={editDev}
          branches={branches}
          isSeller={isSeller}
          onSave={async (updated) => {
            await updateDeviceRecord(updated);
            showToast(`Updated ${updated.brand} ${updated.model}`);
          }}
          onClose={() => setEditDev(null)}
        />
      )}

      {historyDev && (
        <DeviceHistoryModal
          device={historyDev}
          transactions={transactions}
          stockTransfers={stockTransfers}
          ledgerEntries={ledgerEntries}
          branchName={branchName}
          onClose={() => setHistoryDev(null)}
        />
      )}

      {/* Single Device Transfer / Shift Modal */}
      {transferDev && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Truck className="h-4 w-4 text-[#134E35]" /> Transfer Stock
              </h3>
              <button type="button" onClick={() => setTransferDev(null)} aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            <p className="rounded-xl bg-emerald-50 p-2.5 text-xs font-bold text-emerald-950">
              {transferDev.brand} {transferDev.model} ({transferDev.imei}) • Current: {branchName(transferDev.branchId)}
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTransferMode('direct')}
                className={`rounded-xl border px-3 py-2 ${transferMode === 'direct' ? 'border-[#134E35] bg-emerald-50 text-[#134E35]' : 'border-slate-200'}`}
              >
                Direct Transfer
              </button>
              <button
                type="button"
                onClick={() => setTransferMode('shift')}
                className={`rounded-xl border px-3 py-2 ${transferMode === 'shift' ? 'border-[#134E35] bg-emerald-50 text-[#134E35]' : 'border-slate-200'}`}
              >
                Courier Shift
              </button>
            </div>
            <select value={transferDestId} onChange={(e) => setTransferDestId(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs font-semibold">
              {branches.filter((b) => b.id !== transferDev.branchId).map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            {transferMode === 'shift' && (
              <>
                <input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Carrier / Courier" className="w-full rounded-xl border px-3 py-2 text-xs" />
                <input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking #" className="w-full rounded-xl border px-3 py-2 text-xs" />
              </>
            )}
            <input value={transferNotes} onChange={(e) => setTransferNotes(e.target.value)} placeholder="Notes (optional)" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferDev(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">Cancel</button>
              <button
                type="button"
                disabled={!transferDestId}
                onClick={async () => {
                  const dest = branches.find((b) => b.id === transferDestId);
                  if (!dest) return;
                  if (transferMode === 'direct') {
                    await transferDeviceBranchDirect(transferDev, dest, transferNotes);
                    showToast(`Transferred ${transferDev.model} to ${dest.name}`);
                  } else {
                    await initiateStockShift(transferDev, dest, carrier, tracking, transferNotes || 'Stock shift');
                    showToast(`Shift dispatched to ${dest.name}`);
                  }
                  setTransferDev(null);
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
              >
                Confirm Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Transfer Modal */}
      {bulkTransferOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                Bulk Transfer ({selectedDevices.length} Device(s))
              </h3>
              <button type="button" onClick={() => setBulkTransferOpen(false)} aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            <select value={transferDestId} onChange={(e) => setTransferDestId(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs font-semibold">
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input value={transferNotes} onChange={(e) => setTransferNotes(e.target.value)} placeholder="Transfer notes (optional)" className="w-full rounded-xl border px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBulkTransferOpen(false)} className="rounded-xl border px-4 py-2 text-xs font-bold">Cancel</button>
              <button
                type="button"
                disabled={!transferDestId}
                onClick={async () => {
                  const dest = branches.find((b) => b.id === transferDestId);
                  if (!dest) return;
                  let moved = 0;
                  for (const dev of selectedDevices) {
                    if (dev.status !== DeviceStatus.SOLD && dev.branchId !== dest.id) {
                      await transferDeviceBranchDirect(dev, dest, transferNotes);
                      moved++;
                    }
                  }
                  setBulkTransferOpen(false);
                  setSelectedRowIds({});
                  showToast(`Transferred ${moved} device(s) to ${dest.name}`);
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
              >
                Transfer Selected
              </button>
            </div>
          </div>
        </div>
      )}

      {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}

      {singleShareDevice && (
        <SingleCustomerSharePreviewModal
          device={singleShareDevice}
          shopConfig={shopConfig}
          dealers={dealers}
          transactions={transactions}
          allDevices={allDbDevices}
          ledgerEntries={ledgerEntries}
          onOpenLightbox={setLightbox}
          onToast={showToast}
          onClose={() => setSingleShareDevice(null)}
        />
      )}

      {bulkShareList && (
        <BulkDealerShareModal
          devices={bulkShareList}
          shopConfig={shopConfig}
          branchContact={`${branchName(selectedBranchId)} • ${shopConfig.phone}`}
          dealers={dealers}
          transactions={transactions}
          allDevices={allDbDevices}
          ledgerEntries={ledgerEntries}
          onToast={showToast}
          onClose={() => setBulkShareList(null)}
        />
      )}
    </div>
  );
};
