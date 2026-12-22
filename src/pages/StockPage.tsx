import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Columns3,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  History,
  IndianRupee,
  Layers,
  MapPin,
  Package,
  Printer,
  QrCode,
  Search,
  Share2,
  ShoppingBag,
  SlidersHorizontal,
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

const OPTIONAL_COLUMN_DEFS: ColumnMeta[] = [
  { id: 'IMEI2', label: 'IMEI 2 (Separate Col)', defaultVisible: false },
  { id: 'Location', label: 'Location', defaultVisible: true },
  { id: 'Brand', label: 'Brand', defaultVisible: true },
  { id: 'Model', label: 'Model', defaultVisible: true },
  { id: 'RAM', label: 'RAM', defaultVisible: true },
  { id: 'Storage', label: 'Storage', defaultVisible: true },
  { id: 'Color', label: 'Colour', defaultVisible: true },
  { id: 'Grade', label: 'Grade', defaultVisible: true },
  { id: 'Status', label: 'Status', defaultVisible: true },
  { id: 'BuyingPrice', label: 'Buy Price', defaultVisible: true, sellerHidden: true },
  { id: 'SellingPrice', label: 'Sell Price', defaultVisible: true },
  { id: 'WholesalePrice', label: 'Wholesale Price', defaultVisible: true },
  { id: 'BatteryHealthPercent', label: 'Battery Health %', defaultVisible: true },
  { id: 'CompanyWarranty', label: 'Company Warranty', defaultVisible: true },
  { id: 'SellerName', label: 'Seller Name', defaultVisible: true },
  { id: 'SellerPhone', label: 'Seller Phone', defaultVisible: true },
  { id: 'Notes', label: 'Notes', defaultVisible: true },
  // Extra existing DB fields
  { id: 'repairCost', label: 'Repair Cost', defaultVisible: false, sellerHidden: true },
  { id: 'minSellingPrice', label: 'Min Selling Price', defaultVisible: false },
  { id: 'mrp', label: 'MRP', defaultVisible: false },
  { id: 'sourceType', label: 'Source Type', defaultVisible: false },
  { id: 'lotId', label: 'Lot ID', defaultVisible: false },
  { id: 'kycDoc', label: 'KYC Document', defaultVisible: false },
  { id: 'paymentMode', label: 'Payment Mode', defaultVisible: false },
  { id: 'paymentStatus', label: 'Payment Status', defaultVisible: false },
  { id: 'accessories', label: 'Box / Charger / Bill', defaultVisible: false },
  { id: 'purchasedAt', label: 'Purchase Date', defaultVisible: false },
  { id: 'soldAt', label: 'Sold Date', defaultVisible: false },
  { id: 'soldTo', label: 'Sold To', defaultVisible: false }
];

const DEFAULT_VISIBLE_COLS: Record<string, boolean> = Object.fromEntries(
  OPTIONAL_COLUMN_DEFS.map((c) => [c.id, c.defaultVisible])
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

  // All real inventory records from Firestore (no dummy data, no duplicates)
  const allDbDevices = useMemo(
    () => (isAdmin && rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [isAdmin, rawDevicesForAdmin, devices]
  );

  // IMEI Quick Search & Scanner
  const imeiInputRef = useRef<HTMLInputElement | null>(null);
  const [imeiQuery, setImeiQuery] = useState('');
  const [activeImeiQuery, setActiveImeiQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Quick-filter tabs & location filter
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>('all');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');

  // Advanced Filters panel
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [brandFilter, setBrandFilter] = useState('All');
  const [modelFilter, setModelFilter] = useState('');
  const [ramFilter, setRamFilter] = useState('All');
  const [storageFilter, setStorageFilter] = useState('All');
  const [colorFilter, setColorFilter] = useState('All');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  // Column visibility menu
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

  const resolveLocation = (d: PhoneDevice) => {
    const resolved = branchName(d.branchId);
    if (resolved && resolved !== d.branchId) return resolved;
    return d.DefaultLocation || resolved || '—';
  };

  // Dynamic filter dropdown options derived from real database records
  const filterOptions = useMemo(() => {
    const uniq = (vals: (string | undefined)[]) =>
      Array.from(new Set(vals.map((v) => (v || '').trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
      );
    return {
      brands: uniq(allDbDevices.map((d) => d.brand || d.Brand)),
      rams: uniq(allDbDevices.map((d) => d.ram || d.RAM)),
      storages: uniq(allDbDevices.map((d) => d.storage || d.Storage)),
      colors: uniq(allDbDevices.map((d) => d.color || d.Color)),
      grades: Array.from(
        new Set([...Object.values(DeviceGrade), ...allDbDevices.map((d) => (d.grade || d.Grade || '').trim()).filter(Boolean)])
      )
    };
  }, [allDbDevices]);

  // 4 Live KPI metrics strictly computed from real database
  const kpis = useMemo(() => {
    const total = allDbDevices.length;
    const ready = allDbDevices.filter(isReadyToSellDevice).length;
    const sold = allDbDevices.filter((d) => d.status === DeviceStatus.SOLD).length;
    const active = allDbDevices.filter((d) => d.status !== DeviceStatus.SOLD);
    const inventoryValue = active.reduce((sum, d) => {
      if (isSeller) return sum + (Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0);
      return sum + (Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0) + (Number(d.repairCost ?? 0) || 0);
    }, 0);
    return { total, ready, sold, activeCount: active.length, inventoryValue };
  }, [allDbDevices, isSeller]);

  // Live counts for Quick Filter Tabs (scoped to selected Location)
  const counts = useMemo(() => {
    const base =
      locationFilter === 'ALL' ? allDbDevices : allDbDevices.filter((d) => d.branchId === locationFilter);
    return {
      all: base.length,
      ready: base.filter(isReadyToSellDevice).length,
      share: base.filter((d) => d.status === DeviceStatus.IN_STOCK).length,
      dealer: base.filter(isDealerRelatedDevice).length
    };
  }, [allDbDevices, locationFilter]);

  // Dedicated IMEI Quick Search matching across BOTH IMEI 1 & IMEI 2
  const imeiMatches = useMemo(() => {
    const q = activeImeiQuery.replace(/\s+/g, '').trim();
    if (!q) return [];
    return allDbDevices.filter((d) => {
      const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '');
      const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\s+/g, '');
      return i1 === q || i2 === q || i1.includes(q) || i2.includes(q);
    });
  }, [allDbDevices, activeImeiQuery]);

  const triggerImeiSearch = (raw: string) => {
    const clean = raw.replace(/\s+/g, '').trim();
    setImeiQuery(clean);
    setActiveImeiQuery(clean);
  };

  const clearImeiSearch = () => {
    setImeiQuery('');
    setActiveImeiQuery('');
    imeiInputRef.current?.focus();
  };

  const activeAdvancedFilterCount = useMemo(() => {
    let n = 0;
    if (brandFilter !== 'All') n++;
    if (modelFilter.trim()) n++;
    if (ramFilter !== 'All') n++;
    if (storageFilter !== 'All') n++;
    if (colorFilter !== 'All') n++;
    if (gradeFilter !== 'All') n++;
    if (statusFilter !== 'All') n++;
    if (minPrice.trim()) n++;
    if (maxPrice.trim()) n++;
    return n;
  }, [brandFilter, modelFilter, ramFilter, storageFilter, colorFilter, gradeFilter, statusFilter, minPrice, maxPrice]);

  const clearAllFilters = () => {
    setQuickFilter('all');
    setLocationFilter('ALL');
    setBrandFilter('All');
    setModelFilter('');
    setRamFilter('All');
    setStorageFilter('All');
    setColorFilter('All');
    setGradeFilter('All');
    setStatusFilter('All');
    setMinPrice('');
    setMaxPrice('');
    setImeiQuery('');
    setActiveImeiQuery('');
  };

  // Filtered table records (live across quick tabs + IMEI + all advanced filters)
  const filteredDevices = useMemo(() => {
    const imeiQ = activeImeiQuery.replace(/\s+/g, '').trim();
    const modelQ = modelFilter.trim().toLowerCase();
    const minP = minPrice.trim() ? Number(minPrice) : null;
    const maxP = maxPrice.trim() ? Number(maxPrice) : null;

    return allDbDevices.filter((d) => {
      if (locationFilter !== 'ALL' && d.branchId !== locationFilter) return false;
      if (quickFilter === 'ready' && !isReadyToSellDevice(d)) return false;
      if (quickFilter === 'share' && d.status !== DeviceStatus.IN_STOCK) return false;
      if (quickFilter === 'dealer' && !isDealerRelatedDevice(d)) return false;

      if (imeiQ) {
        const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '');
        const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\s+/g, '');
        if (!i1.includes(imeiQ) && !i2.includes(imeiQ)) return false;
      }

      if (brandFilter !== 'All' && (d.brand || d.Brand || '') !== brandFilter) return false;
      if (modelQ && !`${d.brand || ''} ${d.model || d.Model || ''}`.toLowerCase().includes(modelQ)) return false;
      if (ramFilter !== 'All' && (d.ram || d.RAM || '') !== ramFilter) return false;
      if (storageFilter !== 'All' && (d.storage || d.Storage || '') !== storageFilter) return false;
      if (colorFilter !== 'All' && (d.color || d.Color || '') !== colorFilter) return false;
      if (gradeFilter !== 'All' && (d.grade || d.Grade || '') !== gradeFilter) return false;
      if (statusFilter !== 'All') {
        const label = formatStockStatusLabel(d.status, d.readyToSell);
        if (label !== statusFilter && d.status !== statusFilter) return false;
      }

      const sellPrice = Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0;
      if (minP !== null && !Number.isNaN(minP) && sellPrice < minP) return false;
      if (maxP !== null && !Number.isNaN(maxP) && sellPrice > maxP) return false;

      return true;
    });
  }, [
    allDbDevices,
    locationFilter,
    quickFilter,
    activeImeiQuery,
    brandFilter,
    modelFilter,
    ramFilter,
    storageFilter,
    colorFilter,
    gradeFilter,
    statusFilter,
    minPrice,
    maxPrice
  ]);

  const selectedDevices = useMemo(
    () => allDbDevices.filter((d) => Boolean(selectedRowIds[d.id])),
    [allDbDevices, selectedRowIds]
  );

  const allFilteredSelected =
    filteredDevices.length > 0 && filteredDevices.every((d) => Boolean(selectedRowIds[d.id]));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedRowIds((prev) => {
        const next = { ...prev };
        filteredDevices.forEach((d) => delete next[d.id]);
        return next;
      });
    } else {
      setSelectedRowIds((prev) => {
        const next = { ...prev };
        filteredDevices.forEach((d) => {
          next[d.id] = true;
        });
        return next;
      });
    }
  };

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

  // Build ERP table columns with FROZEN Checkbox + Device Name + IMEI
  const tableColumns = useMemo<TableColumn<PhoneDevice>[]>(() => {
    const cols: TableColumn<PhoneDevice>[] = [
      {
        id: 'select',
        label: '',
        align: 'center',
        widthPx: 44,
        stickyLeftPx: 0,
        headerRender: () => (
          <input
            type="checkbox"
            checked={allFilteredSelected}
            onChange={toggleSelectAllFiltered}
            aria-label="Select all visible devices"
            className="h-3.5 w-3.5 cursor-pointer accent-emerald-500"
          />
        ),
        render: (d) => (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setSelectedRowIds((prev) => ({ ...prev, [d.id]: !prev[d.id] }));
            }}
            className="inline-flex cursor-pointer items-center justify-center p-1"
          >
            <input
              type="checkbox"
              checked={Boolean(selectedRowIds[d.id])}
              onChange={(e) => setSelectedRowIds((prev) => ({ ...prev, [d.id]: e.target.checked }))}
              aria-label={`Select ${d.brand} ${d.model}`}
              className="h-3.5 w-3.5 cursor-pointer accent-[#134E35]"
            />
          </div>
        )
      },
      {
        id: 'DeviceName',
        label: 'Device Name',
        widthPx: 196,
        stickyLeftPx: 44,
        sortValue: (d) => `${d.brand || d.Brand || ''} ${d.model || d.Model || ''}`.trim(),
        render: (d) => {
          const title = `${d.brand || d.Brand || ''} ${d.model || d.Model || ''}`.trim() || '—';
          const spec = [d.ram || d.RAM, d.storage || d.Storage, d.color || d.Color].filter(Boolean).join(' • ');
          return (
            <div className="max-w-[172px]">
              <p className="truncate font-extrabold text-slate-900" title={title}>
                {title}
              </p>
              {spec && (
                <p className="truncate text-[10px] font-medium text-slate-500" title={spec}>
                  {spec}
                </p>
              )}
            </div>
          );
        }
      },
      {
        id: 'IMEI1',
        label: 'IMEI',
        widthPx: 158,
        stickyLeftPx: 240,
        stickyDivider: true,
        sortValue: (d) => d.imei || d.IMEI1 || '',
        render: (d) => {
          const i1 = d.imei || d.IMEI1 || '—';
          const i2 = d.imei2 || d.IMEI2;
          return (
            <div className="font-mono leading-tight">
              <p className="text-[11px] font-bold tracking-tight text-slate-900">{i1}</p>
              {i2 && <p className="text-[10px] text-slate-400">2: {i2}</p>}
            </div>
          );
        }
      }
    ];

    const add = (id: string, col: TableColumn<PhoneDevice>) => {
      const meta = OPTIONAL_COLUMN_DEFS.find((c) => c.id === id);
      if (meta?.sellerHidden && isSeller) return;
      if (!visibleCols[id]) return;
      cols.push(col);
    };

    add('IMEI2', {
      id: 'IMEI2',
      label: 'IMEI 2',
      sortValue: (d) => d.imei2 || d.IMEI2 || '',
      render: (d) => <span className="font-mono text-[11px] text-slate-600">{d.imei2 || d.IMEI2 || '—'}</span>
    });
    add('Location', {
      id: 'Location',
      label: 'Location',
      sortValue: (d) => resolveLocation(d),
      render: (d) => (
        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#134E35] ring-1 ring-emerald-200/80">
          {resolveLocation(d)}
        </span>
      )
    });
    add('Brand', {
      id: 'Brand',
      label: 'Brand',
      sortValue: (d) => d.brand || d.Brand || '',
      render: (d) => <span className="font-semibold text-slate-800">{d.brand || d.Brand || '—'}</span>
    });
    add('Model', {
      id: 'Model',
      label: 'Model',
      sortValue: (d) => d.model || d.Model || '',
      render: (d) => <span className="font-semibold text-slate-900">{d.model || d.Model || '—'}</span>
    });
    add('RAM', {
      id: 'RAM',
      label: 'RAM',
      sortValue: (d) => d.ram || d.RAM || '',
      render: (d) => d.ram || d.RAM || '—'
    });
    add('Storage', {
      id: 'Storage',
      label: 'Storage',
      sortValue: (d) => d.storage || d.Storage || '',
      render: (d) => d.storage || d.Storage || '—'
    });
    add('Color', {
      id: 'Color',
      label: 'Colour',
      sortValue: (d) => d.color || d.Color || '',
      render: (d) => d.color || d.Color || '—'
    });
    add('Grade', {
      id: 'Grade',
      label: 'Grade',
      sortValue: (d) => d.grade || d.Grade || '',
      render: (d) => {
        const g = d.grade || d.Grade;
        return g ? (
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
            {g}
          </span>
        ) : (
          '—'
        );
      }
    });
    add('Status', {
      id: 'Status',
      label: 'Status',
      sortValue: (d) => formatStockStatusLabel(d.status, d.readyToSell),
      render: (d) => {
        const label = formatStockStatusLabel(d.status, d.readyToSell);
        const cls =
          label === 'Ready to sell'
            ? 'bg-emerald-100 text-emerald-800 ring-emerald-200'
            : label === 'Under Repair'
              ? 'bg-amber-100 text-amber-800 ring-amber-200'
              : label === 'Sold'
                ? 'bg-slate-200 text-slate-700 ring-slate-300'
                : label === 'Reserved'
                  ? 'bg-indigo-100 text-indigo-800 ring-indigo-200'
                  : 'bg-sky-100 text-sky-800 ring-sky-200';
        const isAging =
          d.status !== DeviceStatus.SOLD && Date.now() - (d.purchasedAt || Date.now()) >= 30 * 86400000;
        return (
          <span className="inline-flex items-center gap-1">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ring-1 ${cls}`}>{label}</span>
            {isAging && (
              <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-700">
                30+d
              </span>
            )}
          </span>
        );
      }
    });
    add('BuyingPrice', {
      id: 'BuyingPrice',
      label: 'Buy Price',
      align: 'right',
      sortValue: (d) => Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0,
      render: (d) => {
        const v = Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0;
        return <span className="font-semibold text-slate-700">{v > 0 ? formatCurrency(v) : '—'}</span>;
      }
    });
    add('SellingPrice', {
      id: 'SellingPrice',
      label: 'Sell Price',
      align: 'right',
      sortValue: (d) => Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0,
      render: (d) => {
        const v = Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0;
        return <span className="font-extrabold text-[#134E35]">{v > 0 ? formatCurrency(v) : '—'}</span>;
      }
    });
    add('WholesalePrice', {
      id: 'WholesalePrice',
      label: 'Wholesale',
      align: 'right',
      sortValue: (d) => Number(d.wholesalePrice ?? d.WholesalePrice ?? 0) || 0,
      render: (d) => {
        const v = Number(d.wholesalePrice ?? d.WholesalePrice ?? 0) || 0;
        return <span className="text-slate-600">{v > 0 ? formatCurrency(v) : '—'}</span>;
      }
    });
    add('BatteryHealthPercent', {
      id: 'BatteryHealthPercent',
      label: 'Battery',
      align: 'center',
      sortValue: (d) => {
        const b =
          d.batteryHealthPercent ??
          (d.BatteryHealthPercent !== '' && d.BatteryHealthPercent != null ? Number(d.BatteryHealthPercent) : null);
        return b ?? -1;
      },
      render: (d) => {
        const b =
          d.batteryHealthPercent ??
          (d.BatteryHealthPercent !== '' && d.BatteryHealthPercent != null ? Number(d.BatteryHealthPercent) : null);
        if (b == null || Number.isNaN(b)) return '—';
        const color = b >= 85 ? 'text-emerald-700' : b >= 75 ? 'text-amber-700' : 'text-rose-700';
        return <span className={`font-bold ${color}`}>{b}%</span>;
      }
    });
    add('CompanyWarranty', {
      id: 'CompanyWarranty',
      label: 'Warranty',
      sortValue: (d) => d.companyWarranty || d.CompanyWarranty || '',
      render: (d) => d.companyWarranty || d.CompanyWarranty || '—'
    });
    add('SellerName', {
      id: 'SellerName',
      label: 'Seller',
      sortValue: (d) => d.customerName || d.SellerName || '',
      render: (d) => d.customerName || d.SellerName || '—'
    });
    add('SellerPhone', {
      id: 'SellerPhone',
      label: 'Phone',
      sortValue: (d) => d.customerPhone || d.SellerPhone || '',
      render: (d) => <span className="font-mono text-[11px]">{d.customerPhone || d.SellerPhone || '—'}</span>
    });
    add('Notes', {
      id: 'Notes',
      label: 'Notes',
      sortValue: (d) => d.notes || d.Notes || '',
      render: (d) => {
        const n = d.notes || d.Notes || '';
        return (
          <span className="block max-w-[160px] truncate text-slate-500" title={n}>
            {n || '—'}
          </span>
        );
      }
    });

    // Optional extra DB fields
    add('repairCost', {
      id: 'repairCost',
      label: 'Repair Cost',
      align: 'right',
      sortValue: (d) => d.repairCost || 0,
      render: (d) => (d.repairCost ? formatCurrency(d.repairCost) : '—')
    });
    add('minSellingPrice', {
      id: 'minSellingPrice',
      label: 'Min Sell',
      align: 'right',
      sortValue: (d) => d.minSellingPrice || 0,
      render: (d) => (d.minSellingPrice ? formatCurrency(d.minSellingPrice) : '—')
    });
    add('mrp', {
      id: 'mrp',
      label: 'MRP',
      align: 'right',
      sortValue: (d) => d.mrp || 0,
      render: (d) => (d.mrp ? formatCurrency(d.mrp) : '—')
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
      label: 'KYC Doc',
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
    add('accessories', {
      id: 'accessories',
      label: 'Box/Chg/Bill',
      render: (d) => {
        const items = [d.hasBox ? 'Box' : '', d.hasCharger ? 'Chg' : '', d.hasBill ? 'Bill' : ''].filter(Boolean);
        return items.length ? items.join(', ') : '—';
      }
    });
    add('purchasedAt', {
      id: 'purchasedAt',
      label: 'Purchased',
      sortValue: (d) => d.purchasedAt || 0,
      render: (d) => formatDate(d.purchasedAt)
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
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 transition hover:border-slate-400 hover:bg-slate-100"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setEditDev(dev)}
            title="Edit Device"
            aria-label="Edit Device"
            className="rounded-lg border border-sky-200 bg-sky-50 p-1.5 text-sky-700 transition hover:bg-sky-100"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openLabelsFor([dev])}
            title="Generate Label"
            aria-label="Generate Label"
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-[#134E35] transition hover:bg-emerald-100"
          >
            <Tag className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSingleShareDevice(dev)}
            title="Share Device"
            aria-label="Share Device"
            className="rounded-lg border border-teal-200 bg-teal-50 p-1.5 text-teal-800 transition hover:bg-teal-100"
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
              title="Transfer Branch"
              aria-label="Transfer Branch"
              className="rounded-lg border border-indigo-200 bg-indigo-50 p-1.5 text-indigo-700 transition hover:bg-indigo-100"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryDev(dev)}
            title="View History"
            aria-label="View History"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:border-slate-400 hover:bg-slate-100"
          >
            <History className="h-3.5 w-3.5" />
          </button>
        </div>
      )
    });

    return cols;
  }, [visibleCols, selectedRowIds, isSeller, branchName, branches, allFilteredSelected]);

  const labelPreviewWidthPx = labelSize === '38x25' ? 210 : 275;
  const labelPreviewHeightPx = 138;

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan IMEI 1 or IMEI 2"
          onDetected={(code) => triggerImeiSearch(code)}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {/* Top ERP Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 shadow-sm">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">Stock &amp; Labels</h1>
            <p className="text-[11px] font-medium text-slate-500">
              Enterprise Inventory Control • Real-time branch records &amp; thermal label studio
            </p>
          </div>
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
            className="flex items-center gap-1.5 rounded-xl border border-[#134E35] bg-white px-3.5 py-2 text-xs font-bold text-[#134E35] shadow-sm transition hover:bg-emerald-50"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportReadyStockXlsx(selectedDevices.length > 0 ? selectedDevices : filteredDevices)}
            className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0e3c29]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
          </button>
        </div>
      </div>

      {/* Two Main Tabs */}
      <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm w-fit">
        <button
          type="button"
          onClick={() => setMainTab('overview')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            mainTab === 'overview'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Package className="h-3.5 w-3.5" /> Stock Overview
        </button>
        <button
          type="button"
          onClick={() => setMainTab('labels')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            mainTab === 'labels'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Tag className="h-3.5 w-3.5" /> Label Studio
        </button>
      </div>

      {mainTab === 'overview' ? (
        <div className="space-y-3.5">
          {/* 1. Four Compact KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Total Devices</p>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
                  <Layers className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900">{kpis.total}</p>
              <p className="text-[10px] font-semibold text-slate-500">
                {kpis.activeCount} active • {kpis.sold} sold
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#134E35]">Ready to Sell</p>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-[#134E35]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#134E35]">{kpis.ready}</p>
              <p className="text-[10px] font-semibold text-emerald-700">
                {kpis.activeCount > 0 ? Math.round((kpis.ready / kpis.activeCount) * 100) : 0}% of active stock
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Sold Devices</p>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                  <ShoppingBag className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900">{kpis.sold}</p>
              <p className="text-[10px] font-semibold text-slate-500">Completed invoices in archive</p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3.5 text-white shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-300">
                  {isSeller ? 'Active Stock Value' : 'Total Inventory Value'}
                </p>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                  <IndianRupee className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-white">
                {formatCurrency(kpis.inventoryValue)}
              </p>
              <p className="text-[10px] font-medium text-slate-300">
                {isSeller ? 'Expected retail value' : 'Purchase + repair cost (active)'}
              </p>
            </div>
          </div>

          {/* 2. Professional IMEI Quick Search & Scanner */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[220px] flex-1 items-stretch overflow-hidden rounded-xl border border-slate-300 bg-slate-50/60 focus-within:border-[#134E35] focus-within:bg-white focus-within:ring-1 focus-within:ring-[#134E35]">
                <span className="flex items-center pl-3 text-slate-400">
                  <Search className="h-4 w-4" />
                </span>
                <input
                  ref={imeiInputRef}
                  value={imeiQuery}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\s+/g, '');
                    setImeiQuery(clean);
                    if (/^\d{15}$/.test(clean)) setActiveImeiQuery(clean);
                    if (!clean) setActiveImeiQuery('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      triggerImeiSearch(imeiQuery);
                    }
                  }}
                  inputMode="numeric"
                  placeholder="IMEI Quick Search — type or barcode-scan IMEI 1 / IMEI 2..."
                  className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-xs font-semibold text-slate-900 tabular-nums focus:outline-none"
                />
                {imeiQuery && (
                  <button
                    type="button"
                    onClick={clearImeiSearch}
                    title="Clear search"
                    aria-label="Clear search"
                    className="px-2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  title="Scan IMEI with Camera"
                  className="flex shrink-0 items-center gap-1 border-l border-slate-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-[#134E35] transition hover:bg-emerald-100"
                >
                  <QrCode className="h-3.5 w-3.5" /> Scan
                </button>
              </div>
              <button
                type="button"
                onClick={() => triggerImeiSearch(imeiQuery)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                Search
              </button>
            </div>

            {activeImeiQuery && (
              imeiMatches.length > 0 ? (
                <div className="mt-2.5 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
                  {imeiMatches.slice(0, 3).map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs shadow-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-extrabold text-slate-900">
                          {d.brand} {d.model}{' '}
                          <span className="font-semibold text-slate-500">
                            ({d.ram}/{d.storage}{d.color ? ` • ${d.color}` : ''})
                          </span>
                        </p>
                        <p className="font-mono text-[11px] text-slate-600">
                          IMEI: {d.imei || d.IMEI1}{d.imei2 ? ` / ${d.imei2}` : ''} • {resolveLocation(d)} •{' '}
                          <strong className="text-[#134E35]">{formatStockStatusLabel(d.status, d.readyToSell)}</strong> •{' '}
                          {formatCurrency(d.targetSellPrice || 0)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => setDetailDev(d)} title="View" className="rounded-lg border p-1.5 text-slate-700 hover:bg-slate-100"><Eye className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => setEditDev(d)} title="Edit" className="rounded-lg border border-sky-200 bg-sky-50 p-1.5 text-sky-700"><Edit3 className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => openLabelsFor([d])} title="Generate Label" className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-[#134E35]"><Tag className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => setSingleShareDevice(d)} title="Share" className="rounded-lg border border-teal-200 bg-teal-50 p-1.5 text-teal-800"><Share2 className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => setHistoryDev(d)} title="History" className="rounded-lg border p-1.5 text-slate-600 hover:bg-slate-100"><History className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  <XCircle className="h-4 w-4 shrink-0" /> No device found matching IMEI "{activeImeiQuery}".
                </div>
              )
            )}
          </div>

          {/* 3. Horizontal Quick-Filter Tabs + Filters & Columns Controls */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuickFilter('all')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    quickFilter === 'all'
                      ? 'bg-[#134E35] text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>All Stock</span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${quickFilter === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                    {counts.all}
                  </span>
                </button>

                <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-bold text-[#134E35]">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <select
                    aria-label="Filter by Location"
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                    className="bg-transparent text-xs font-bold text-[#134E35] focus:outline-none"
                  >
                    <option value="ALL">Location: All ({allDbDevices.length})</option>
                    {branches.map((b) => {
                      const bCount = allDbDevices.filter((d) => d.branchId === b.id).length;
                      return (
                        <option key={b.id} value={b.id}>
                          {b.name} ({bCount})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {(
                  [
                    { key: 'ready', label: 'Ready to Sell', count: counts.ready },
                    { key: 'share', label: 'Share', count: counts.share },
                    { key: 'dealer', label: 'Dealer', count: counts.dealer }
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setQuickFilter(t.key)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      quickFilter === t.key
                        ? 'bg-[#134E35] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${quickFilter === t.key ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                      {t.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    filtersOpen || activeAdvancedFilterCount > 0
                      ? 'border-[#134E35] bg-emerald-50 text-[#134E35]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filters
                  {activeAdvancedFilterCount > 0 && (
                    <span className="rounded-full bg-[#134E35] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {activeAdvancedFilterCount}
                    </span>
                  )}
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setColMenuOpen((v) => !v)}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Columns3 className="h-3.5 w-3.5" /> Columns
                  </button>
                  {colMenuOpen && (
                    <div className="absolute right-0 z-30 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl">
                      <div className="mb-2 flex items-center justify-between border-b pb-2">
                        <span className="text-xs font-extrabold text-slate-900">Show / Hide Columns</span>
                        <div className="flex items-center gap-2 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() =>
                              setVisibleCols(Object.fromEntries(OPTIONAL_COLUMN_DEFS.map((c) => [c.id, true])))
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
                            <X className="h-3.5 w-3.5 text-slate-500" />
                          </button>
                        </div>
                      </div>
                      <p className="mb-1.5 text-[10px] font-semibold text-slate-400">
                        Device Name &amp; IMEI stay frozen on the left
                      </p>
                      <div className="grid max-h-64 grid-cols-1 gap-0.5 overflow-y-auto text-xs">
                        {OPTIONAL_COLUMN_DEFS.filter((c) => !(c.sellerHidden && isSeller)).map((c) => (
                          <label
                            key={c.id}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(visibleCols[c.id])}
                              onChange={(e) => setVisibleCols((prev) => ({ ...prev, [c.id]: e.target.checked }))}
                              className="h-3.5 w-3.5 accent-[#134E35]"
                            />
                            <span className="font-medium text-slate-700">{c.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {(activeAdvancedFilterCount > 0 || locationFilter !== 'ALL' || quickFilter !== 'all' || activeImeiQuery) && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* 4. Advanced Filters Panel */}
            {filtersOpen && (
              <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-3 lg:grid-cols-5">
                <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  <option value="All">Brand: All</option>
                  {filterOptions.brands.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
                <input
                  value={modelFilter}
                  onChange={(e) => setModelFilter(e.target.value)}
                  placeholder="Model name..."
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#134E35]"
                />
                <select value={ramFilter} onChange={(e) => setRamFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  <option value="All">RAM: All</option>
                  {filterOptions.rams.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <select value={storageFilter} onChange={(e) => setStorageFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  <option value="All">Storage: All</option>
                  {filterOptions.storages.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select value={colorFilter} onChange={(e) => setColorFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  <option value="All">Colour: All</option>
                  {filterOptions.colors.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  <option value="All">Grade: All</option>
                  {filterOptions.grades.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  <option value="All">Status: All</option>
                  <option value="Ready to sell">Ready to sell</option>
                  <option value="Under Repair">Under Repair</option>
                  <option value="Reserved">Reserved</option>
                  <option value="In Transit">In Transit</option>
                  <option value="Sold">Sold</option>
                </select>
                <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  <option value="ALL">Location: All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="Min Price (₹)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#134E35]"
                />
                <input
                  type="number"
                  min="0"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Max Price (₹)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#134E35]"
                />
              </div>
            )}
          </div>

          {/* 5. Enterprise Inventory Data Table (Frozen Device Name & IMEI) */}
          <DeviceDataTable
            items={filteredDevices}
            rowKey={(d) => d.id}
            defaultSortId="purchasedAt"
            onRowClick={(dev) => setDetailDev(dev)}
            columns={tableColumns}
            emptyMessage="No devices match the active search or filters."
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
