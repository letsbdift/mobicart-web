import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  History,
  MapPin,
  Package,
  Printer,
  QrCode,
  Search,
  Share2,
  SlidersHorizontal,
  Tag,
  Truck,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import type { StockTabKey } from '../App';
import { DeviceGrade, DeviceStatus, PhoneDevice } from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';
import { exportReadyStockXlsx, exportStockStandardCsv, maskImei } from '../services/exporters';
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

function getDisplayStatus(d: PhoneDevice): { label: string; badgeClass: string } {
  if (d.status === DeviceStatus.SOLD) {
    return { label: 'Sold', badgeClass: 'bg-slate-100 text-slate-600' };
  }
  if (d.status === DeviceStatus.IN_REPAIR) {
    return { label: 'Under Repair', badgeClass: 'bg-amber-50 text-amber-700' };
  }
  if (d.status === DeviceStatus.RESERVED) {
    return { label: 'Reserved', badgeClass: 'bg-slate-100 text-slate-700' };
  }
  if (d.status === DeviceStatus.IN_TRANSIT) {
    return { label: 'In Transit', badgeClass: 'bg-slate-100 text-slate-700' };
  }
  if (isDealerRelatedDevice(d) && !isReadyToSellDevice(d)) {
    return { label: 'Dealer', badgeClass: 'bg-slate-100 text-slate-800' };
  }
  return { label: 'Ready to Sell', badgeClass: 'bg-emerald-50 text-[#134E35]' };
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

  // Real inventory records from Firestore (no dummy data, no duplicates)
  const allDbDevices = useMemo(
    () => (isAdmin && rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [isAdmin, rawDevicesForAdmin, devices]
  );

  // Prominent IMEI Search & Barcode Scanner
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Quick-filter tabs
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>('all');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');

  // Collapsible Advanced Filters
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [brandFilter, setBrandFilter] = useState('All');
  const [ramFilter, setRamFilter] = useState('All');
  const [storageFilter, setStorageFilter] = useState('All');
  const [colorFilter, setColorFilter] = useState('All');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  // Copy feedback for masked IMEI
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Selection & Modals / Right-Side Drawer
  const [selectedRowIds, setSelectedRowIds] = useState<Record<string, boolean>>({});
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

  // Label Studio state (preserved intact)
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

  // Close drawer on Escape
  useEffect(() => {
    if (!detailDev) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightbox) setDetailDev(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailDev, lightbox]);

  const resolveLocation = (d: PhoneDevice) => {
    const resolved = branchName(d.branchId);
    if (resolved && resolved !== d.branchId) return resolved;
    return d.DefaultLocation || resolved || '—';
  };

  const handleCopyImei = async (key: string, fullImei: string) => {
    if (!fullImei) return;
    try {
      await navigator.clipboard.writeText(fullImei);
      setCopiedId(key);
      showToast('IMEI copied');
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      showToast('Unable to copy IMEI');
    }
  };

  // Dynamic filter dropdown options from real DB records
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

  // Live counts for quick tabs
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

  const activeAdvancedCount = useMemo(() => {
    let n = 0;
    if (brandFilter !== 'All') n++;
    if (ramFilter !== 'All') n++;
    if (storageFilter !== 'All') n++;
    if (colorFilter !== 'All') n++;
    if (gradeFilter !== 'All') n++;
    if (statusFilter !== 'All') n++;
    if (minPrice.trim()) n++;
    if (maxPrice.trim()) n++;
    return n;
  }, [brandFilter, ramFilter, storageFilter, colorFilter, gradeFilter, statusFilter, minPrice, maxPrice]);

  const clearAllFilters = () => {
    setSearchQuery('');
    setQuickFilter('all');
    setLocationFilter('ALL');
    setBrandFilter('All');
    setRamFilter('All');
    setStorageFilter('All');
    setColorFilter('All');
    setGradeFilter('All');
    setStatusFilter('All');
    setMinPrice('');
    setMaxPrice('');
  };

  // Filtered table rows
  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qNoSpace = q.replace(/\s+/g, '');
    const minP = minPrice.trim() ? Number(minPrice) : null;
    const maxP = maxPrice.trim() ? Number(maxPrice) : null;

    return allDbDevices.filter((d) => {
      if (locationFilter !== 'ALL' && d.branchId !== locationFilter) return false;
      if (quickFilter === 'ready' && !isReadyToSellDevice(d)) return false;
      if (quickFilter === 'share' && d.status !== DeviceStatus.IN_STOCK) return false;
      if (quickFilter === 'dealer' && !isDealerRelatedDevice(d)) return false;

      if (q) {
        const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '').toLowerCase();
        const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\s+/g, '').toLowerCase();
        const text = [
          d.brand || d.Brand,
          d.model || d.Model,
          d.ram || d.RAM,
          d.storage || d.Storage,
          d.color || d.Color,
          d.grade || d.Grade,
          d.customerName || d.SellerName,
          d.customerPhone || d.SellerPhone,
          d.lotId,
          resolveLocation(d)
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!i1.includes(qNoSpace) && !i2.includes(qNoSpace) && !text.includes(q)) return false;
      }

      if (brandFilter !== 'All' && (d.brand || d.Brand || '') !== brandFilter) return false;
      if (ramFilter !== 'All' && (d.ram || d.RAM || '') !== ramFilter) return false;
      if (storageFilter !== 'All' && (d.storage || d.Storage || '') !== storageFilter) return false;
      if (colorFilter !== 'All' && (d.color || d.Color || '') !== colorFilter) return false;
      if (gradeFilter !== 'All' && (d.grade || d.Grade || '') !== gradeFilter) return false;
      if (statusFilter !== 'All') {
        const display = getDisplayStatus(d).label;
        const std = formatStockStatusLabel(d.status, d.readyToSell);
        if (display !== statusFilter && std !== statusFilter && d.status !== statusFilter) return false;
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
    searchQuery,
    brandFilter,
    ramFilter,
    storageFilter,
    colorFilter,
    gradeFilter,
    statusFilter,
    minPrice,
    maxPrice,
    branchName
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

  // Label Studio helpers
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

  // Checkbox + 9 essential columns (minimal, readable, zero clutter)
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
            aria-label="Select all devices"
            title="Select all"
            className="h-4 w-4 cursor-pointer rounded accent-[#134E35]"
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
              onChange={(e) => {
                e.stopPropagation();
                setSelectedRowIds((prev) => ({ ...prev, [d.id]: e.target.checked }));
              }}
              aria-label={`Select ${d.brand} ${d.model}`}
              className="h-4 w-4 cursor-pointer rounded accent-[#134E35]"
            />
          </div>
        )
      },
      {
        id: 'device',
        label: 'Device',
        sortValue: (d) => `${d.brand || d.Brand || ''} ${d.model || d.Model || ''}`.trim(),
        render: (d) => (
          <div className="max-w-[200px]">
            <p className="truncate font-semibold text-slate-900">{d.model || d.Model || '—'}</p>
            <p className="truncate text-[11px] text-slate-500">{d.brand || d.Brand || '—'}</p>
          </div>
        )
      },
      {
        id: 'configuration',
        label: 'Configuration',
        sortValue: (d) => `${d.ram || ''} ${d.storage || ''}`,
        render: (d) => {
          const specs = [d.ram || d.RAM, d.storage || d.Storage, d.color || d.Color].filter(Boolean);
          return <span className="text-[12px] text-slate-600">{specs.length ? specs.join(' · ') : '—'}</span>;
        }
      },
      {
        id: 'imei',
        label: 'IMEI',
        sortValue: (d) => d.imei || d.IMEI1 || '',
        render: (d) => {
          const fullImei = d.imei || d.IMEI1 || '';
          const isCopied = copiedId === d.id;
          return (
            <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              <span className="font-mono text-[12px] tracking-tight text-slate-700">
                {fullImei ? maskImei(fullImei) : '—'}
              </span>
              {fullImei && (
                <button
                  type="button"
                  onClick={() => handleCopyImei(d.id, fullImei)}
                  title="Copy full IMEI"
                  aria-label="Copy full IMEI"
                  className="min-h-0 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-[#134E35]"
                >
                  {isCopied ? <Check className="h-3.5 w-3.5 text-[#134E35]" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          );
        }
      },
      {
        id: 'grade',
        label: 'Grade',
        sortValue: (d) => d.grade || d.Grade || '',
        render: (d) => <span className="text-[12px] font-medium text-slate-700">{d.grade || d.Grade || '—'}</span>
      }
    ];

    if (!isSeller) {
      cols.push({
        id: 'buyPrice',
        label: 'Buy Price',
        align: 'right',
        sortValue: (d) => Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0,
        render: (d) => {
          const v = Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0;
          return <span className="text-[12px] font-medium text-slate-600">{v > 0 ? formatCurrency(v) : '—'}</span>;
        }
      });
    }

    cols.push(
      {
        id: 'sellPrice',
        label: 'Sell Price',
        align: 'right',
        sortValue: (d) => Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0,
        render: (d) => {
          const v = Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0;
          return <span className="text-[13px] font-semibold text-slate-900">{v > 0 ? formatCurrency(v) : '—'}</span>;
        }
      },
      {
        id: 'status',
        label: 'Status',
        sortValue: (d) => getDisplayStatus(d).label,
        render: (d) => {
          const st = getDisplayStatus(d);
          return (
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${st.badgeClass}`}>
              {st.label}
            </span>
          );
        }
      },
      {
        id: 'location',
        label: 'Location',
        sortValue: (d) => resolveLocation(d),
        render: (d) => <span className="text-[12px] text-slate-600">{resolveLocation(d)}</span>
      },
      {
        id: 'actions',
        label: 'Actions',
        align: 'right',
        render: (dev) => (
          <div className="inline-flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setDetailDev(dev)}
              title="View Details"
              aria-label="View Details"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <Eye className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setEditDev(dev)}
              title="Edit"
              aria-label="Edit"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <Edit3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => openLabelsFor([dev])}
              title="Generate Label"
              aria-label="Generate Label"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-emerald-50 hover:text-[#134E35]"
            >
              <Tag className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSingleShareDevice(dev)}
              title="Share"
              aria-label="Share"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-emerald-50 hover:text-[#134E35]"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistoryDev(dev)}
              title="History"
              aria-label="History"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <History className="h-4 w-4" />
            </button>
          </div>
        )
      }
    );

    return cols;
  }, [isSeller, copiedId, branchName, selectedRowIds, allFilteredSelected, filteredDevices]);

  const labelPreviewWidthPx = labelSize === '38x25' ? 210 : 275;
  const labelPreviewHeightPx = 138;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan IMEI 1 or IMEI 2"
          onDetected={(code) => {
            setSearchQuery(code.replace(/\s+/g, ''));
            searchInputRef.current?.focus();
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {/* Minimal Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Stock &amp; Labels</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportStockStandardCsv(
                selectedDevices.length > 0 ? selectedDevices : filteredDevices,
                undefined,
                branchName
              )
            }
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => exportReadyStockXlsx(selectedDevices.length > 0 ? selectedDevices : filteredDevices)}
            className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#0e3c29]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
        </div>
      </div>

      {/* Two Main Tabs */}
      <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
        <button
          type="button"
          onClick={() => setMainTab('overview')}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            mainTab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Stock Overview
        </button>
        <button
          type="button"
          onClick={() => setMainTab('labels')}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            mainTab === 'labels' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Label Studio
        </button>
      </div>

      {mainTab === 'overview' ? (
        <div className="space-y-3.5">
          {/* Prominent IMEI Search Field with Barcode Scanner */}
          <div className="flex items-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus-within:border-[#134E35] focus-within:ring-1 focus-within:ring-[#134E35]">
            <span className="flex items-center pl-4 text-slate-400">
              <Search className="h-4 w-4" />
            </span>
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search IMEI, brand, model, or seller..."
              className="min-w-0 flex-1 bg-transparent px-3 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="px-2.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              title="Scan IMEI barcode"
              className="flex shrink-0 items-center gap-1.5 border-l border-slate-200 px-4 py-2 text-xs font-semibold text-[#134E35] transition hover:bg-emerald-50"
            >
              <QrCode className="h-4 w-4" /> Scan
            </button>
          </div>

          {/* Simple Filter Tabs + Collapsible Advanced Filters Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setQuickFilter('all')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  quickFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                All Stock <span className="ml-1 opacity-70 tabular-nums">{counts.all}</span>
              </button>

              <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                <select
                  aria-label="Filter by Location"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Locations</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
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
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    quickFilter === t.key
                      ? 'bg-[#134E35] text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label} <span className="ml-1 opacity-70 tabular-nums">{t.count}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  filtersOpen || activeAdvancedCount > 0
                    ? 'border-[#134E35] bg-emerald-50 text-[#134E35]'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filters{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
              </button>
              {(activeAdvancedCount > 0 || locationFilter !== 'ALL' || quickFilter !== 'all' || searchQuery) && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Advanced Filters */}
          {filtersOpen && (
            <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-4">
              <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none">
                <option value="All">All Brands</option>
                {filterOptions.brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <select value={ramFilter} onChange={(e) => setRamFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none">
                <option value="All">All RAM</option>
                {filterOptions.rams.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select value={storageFilter} onChange={(e) => setStorageFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none">
                <option value="All">All Storage</option>
                {filterOptions.storages.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={colorFilter} onChange={(e) => setColorFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none">
                <option value="All">All Colours</option>
                {filterOptions.colors.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none">
                <option value="All">All Grades</option>
                {filterOptions.grades.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none">
                <option value="All">All Statuses</option>
                <option value="Ready to Sell">Ready to Sell</option>
                <option value="Sold">Sold</option>
                <option value="Dealer">Dealer</option>
                <option value="Under Repair">Under Repair</option>
                <option value="Reserved">Reserved</option>
              </select>
              <input
                type="number"
                min="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="Min Sell Price (₹)"
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none"
              />
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max Sell Price (₹)"
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {/* Minimal 9-Column Inventory Table */}
          <DeviceDataTable
            items={filteredDevices}
            rowKey={(d) => d.id}
            defaultSortId="device"
            onRowClick={(dev) => setDetailDev(dev)}
            columns={tableColumns}
            emptyMessage="No devices match your search or filters."
          />

          {/* Subtle bulk bar if any selected externally */}
          {selectedDevices.length > 0 && (
            <div className="sticky bottom-16 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-3 text-white shadow-xl lg:bottom-4">
              <span className="text-xs font-semibold">{selectedDevices.length} selected</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openLabelsFor(selectedDevices)}
                  className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                >
                  Labels
                </button>
                <button
                  type="button"
                  onClick={() => setBulkShareList(selectedDevices)}
                  className="rounded-lg bg-[#134E35] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Share
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRowIds({})}
                  className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200"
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

      {/* Centered Smooth Device Details Modal */}
      {detailDev && (() => {
        const liveDev = allDbDevices.find((d) => d.id === detailDev.id) || detailDev;
        const st = getDisplayStatus(liveDev);
        const fullImei1 = liveDev.imei || liveDev.IMEI1 || '';
        const fullImei2 = liveDev.imei2 || liveDev.IMEI2 || '';
        const devBrand = (liveDev.brand || liveDev.Brand || '').trim();
        const devModel = (liveDev.model || liveDev.Model || '').trim();
        const devTitle =
          devBrand && devModel.toLowerCase().startsWith(devBrand.toLowerCase())
            ? devModel
            : [devBrand, devModel].filter(Boolean).join(' ') || 'Device Details';
        const batteryVal =
          liveDev.batteryHealthPercent ??
          (liveDev.BatteryHealthPercent !== '' && liveDev.BatteryHealthPercent != null
            ? Number(liveDev.BatteryHealthPercent)
            : null);

        const rowItem = (label: string, value: React.ReactNode) => (
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-2.5 text-xs last:border-b-0">
            <span className="shrink-0 text-slate-500">{label}</span>
            <span className="text-right font-medium text-slate-900">{value}</span>
          </div>
        );

        return (
          <div
            className="mc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px] sm:p-6"
            onClick={() => setDetailDev(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={devTitle}
              className="mc-dialog-in flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_24px_70px_-16px_rgba(15,23,42,0.3)]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-lg font-semibold tracking-tight text-slate-900">
                      {devTitle}
                    </h3>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${st.badgeClass}`}>
                      {st.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {[liveDev.ram, liveDev.storage, liveDev.color].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailDev(null)}
                  aria-label="Close details dialog"
                  className="min-h-0 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-6 py-2.5">
                <button
                  type="button"
                  onClick={() => setEditDev(liveDev)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailDev(null);
                    openLabelsFor([liveDev]);
                  }}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-emerald-50 hover:text-[#134E35]"
                >
                  <Tag className="h-3.5 w-3.5" /> Label
                </button>
                <button
                  type="button"
                  onClick={() => setSingleShareDevice(liveDev)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-emerald-50 hover:text-[#134E35]"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
                {!isSeller && liveDev.status !== DeviceStatus.SOLD && branches.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferDev(liveDev);
                      setTransferMode('direct');
                      setTransferDestId(branches.find((b) => b.id !== liveDev.branchId)?.id || '');
                      setCarrier('');
                      setTracking('');
                      setTransferNotes('');
                    }}
                    className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryDev(liveDev)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  <History className="h-3.5 w-3.5" /> History
                </button>
              </div>

              {/* Scrollable Body (clean 2-column grid on desktop) */}
              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <section>
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Identifiers
                    </h4>
                    <div className="rounded-xl border border-slate-200/80 px-3.5">
                      {rowItem(
                        'IMEI 1',
                        fullImei1 ? (
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            {isSeller ? maskImei(fullImei1) : fullImei1}
                            {!isSeller && (
                              <button
                                type="button"
                                onClick={() => handleCopyImei(`drawer-1-${liveDev.id}`, fullImei1)}
                                title="Copy IMEI 1"
                                className="min-h-0 rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#134E35]"
                              >
                                {copiedId === `drawer-1-${liveDev.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#134E35]" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </span>
                        ) : (
                          '—'
                        )
                      )}
                      {fullImei2 &&
                        rowItem(
                          'IMEI 2',
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            {isSeller ? maskImei(fullImei2) : fullImei2}
                            {!isSeller && (
                              <button
                                type="button"
                                onClick={() => handleCopyImei(`drawer-2-${liveDev.id}`, fullImei2)}
                                title="Copy IMEI 2"
                                className="min-h-0 rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#134E35]"
                              >
                                {copiedId === `drawer-2-${liveDev.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#134E35]" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </span>
                        )}
                      {rowItem('Serial / Lot ID', liveDev.lotId || liveDev.sku || '—')}
                      {rowItem('Location', resolveLocation(liveDev))}
                      {rowItem('Source Type', liveDev.sourceType || '—')}
                    </div>
                  </section>

                  <section>
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Condition &amp; Specs
                    </h4>
                    <div className="rounded-xl border border-slate-200/80 px-3.5">
                      {rowItem('Grade', liveDev.grade || '—')}
                      {rowItem('Database Status', formatStockStatusLabel(liveDev.status, liveDev.readyToSell))}
                      {rowItem('Battery Health', batteryVal != null && !Number.isNaN(batteryVal) ? `${batteryVal}%` : '—')}
                      {rowItem('Company Warranty', liveDev.companyWarranty || liveDev.CompanyWarranty || '—')}
                      {rowItem(
                        'Accessories',
                        [liveDev.hasBox ? 'Box' : '', liveDev.hasCharger ? 'Charger' : '', liveDev.hasBill ? 'Bill' : '']
                          .filter(Boolean)
                          .join(', ') || '—'
                      )}
                    </div>
                  </section>

                  <section>
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Pricing &amp; Payment
                    </h4>
                    <div className="rounded-xl border border-slate-200/80 px-3.5">
                      {!isSeller && rowItem('Buy Price', formatCurrency(liveDev.buyPrice || 0))}
                      {!isSeller && rowItem('Repair Cost', formatCurrency(liveDev.repairCost || 0))}
                      {rowItem('Sell Price', <span className="font-semibold text-[#134E35]">{formatCurrency(liveDev.targetSellPrice || 0)}</span>)}
                      {rowItem('Wholesale Price', liveDev.wholesalePrice ? formatCurrency(liveDev.wholesalePrice) : '—')}
                      {rowItem('Min Sell Price', liveDev.minSellingPrice ? formatCurrency(liveDev.minSellingPrice) : '—')}
                      {liveDev.mrp ? rowItem('MRP', formatCurrency(liveDev.mrp)) : null}
                      {rowItem('Payment Mode', liveDev.paymentMode || '—')}
                      {rowItem('Payment Status', liveDev.paymentStatus || '—')}
                    </div>
                  </section>

                  <section>
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Seller &amp; Intake
                    </h4>
                    <div className="rounded-xl border border-slate-200/80 px-3.5">
                      {rowItem('Seller Name', liveDev.customerName || liveDev.SellerName || '—')}
                      {rowItem('Phone Number', <span className="font-mono">{liveDev.customerPhone || liveDev.SellerPhone || '—'}</span>)}
                      {liveDev.customerAddress ? rowItem('Address', liveDev.customerAddress) : null}
                      {rowItem(
                        'ID Proof',
                        liveDev.kycDocNumber ? `${liveDev.kycDocType} · ${liveDev.kycDocNumber}` : liveDev.kycDocType || '—'
                      )}
                      {rowItem('Purchase Date', formatDate(liveDev.purchasedAt))}
                    </div>
                  </section>
                </div>

                {liveDev.status === DeviceStatus.SOLD && (
                  <section>
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Sale Details
                    </h4>
                    <div className="rounded-xl border border-slate-200/80 px-3.5">
                      {rowItem('Sold To', liveDev.soldToCustomerName || '—')}
                      {rowItem('Buyer Phone', <span className="font-mono">{liveDev.soldToCustomerPhone || '—'}</span>)}
                      {rowItem('Sold Price', formatCurrency(liveDev.soldPrice || 0))}
                      {rowItem('Sold Date', formatDate(liveDev.soldAt))}
                    </div>
                  </section>
                )}

                {(liveDev.notes || liveDev.Notes) && (
                  <section>
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Notes
                    </h4>
                    <p className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-700">
                      {liveDev.notes || liveDev.Notes}
                    </p>
                  </section>
                )}

                <section className="space-y-3">
                  <PhotoGallerySection
                    label="Device Photos"
                    urls={liveDev.devicePhotoUrls}
                    emptyMessage="No device photos saved."
                    onOpenLightbox={setLightbox}
                  />
                  <PhotoGallerySection
                    label="ID & KYC Photos"
                    urls={liveDev.kycImageUrls}
                    emptyMessage="No KYC photos saved."
                    onOpenLightbox={setLightbox}
                  />
                  {liveDev.sellerSignatureUrl && (
                    <PhotoGallerySection
                      label="Seller Signature"
                      urls={[liveDev.sellerSignatureUrl]}
                      emptyMessage=""
                      onOpenLightbox={setLightbox}
                    />
                  )}
                </section>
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
