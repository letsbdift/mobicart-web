import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  History,
  IndianRupee,
  Lock,
  MapPin,
  Minus,
  Plus,
  Printer,
  QrCode,
  Search,
  Share2,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  Truck,
  Wallet,
  Boxes,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import type { StockTabKey } from '../App';
import { DeviceGrade, DeviceStatus, PhoneDevice } from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';
import { exportReadyStockXlsx, exportStockStandardCsv, maskImei } from '../services/exporters';
import { formatStockStatusLabel } from '../data/standardStockSchema';
import {
  computeDevicePnl,
  formatBrandModelLabel,
  formatCleanModelName,
  formatConfiguration,
  formatMemorySize,
  formatReadableLocation,
  formatSignedCurrency,
  normalizeBrandCase,
  splitMaskedImei
} from '../utils/stockDisplay';
import { BarcodeScannerModal, BarcodeSvg } from '../components/BarcodeWidgets';
import { DeviceDataTable, DeviceThumb, TableColumn } from '../components/DeviceDataTable';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { BulkDealerShareModal, SingleCustomerSharePreviewModal } from '../components/StockShareAndWhatsAppModals';
import {
  DeviceHistoryModal,
  EditDeviceModal,
  ImeiDisplayMode,
  LabelSizeKey,
  printThermalStickerLabels
} from '../components/StockManagementModals';
import { BranchTransfersTab, groupStockTransfersToBatches } from '../components/BranchTransfersTab';
import { EodStockAuditTab } from '../components/EodStockAuditTab';

type MainTab = 'overview' | 'transfers' | 'labels' | 'audit';
type PrimaryStatusTab = 'all' | 'ready' | 'transit' | 'sold';
type ChannelFilterKey = 'none' | 'share' | 'dealer';
type BulkStatusOption = 'Ready to Sell' | 'Under Repair' | 'Reserved' | 'Sold';

function isReadyToSellDevice(d: PhoneDevice): boolean {
  return d.status === DeviceStatus.IN_STOCK && !d.discrepancyFlag && (d.readyToSell || Boolean(d.diagnosticPassed));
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

function getDisplayStatus(d: PhoneDevice): { label: string; badgeClass: string; dotClass: string } {
  if (d.status === DeviceStatus.SOLD) {
    return {
      label: 'Sold',
      badgeClass: 'bg-[#DCE3EC] text-[#1E2E42]',
      dotClass: 'bg-[#3C5878]'
    };
  }
  if (d.status === DeviceStatus.IN_REPAIR) {
    return {
      label: 'Under Repair',
      badgeClass: 'bg-[#EDE0D4] text-[#5B3516]',
      dotClass: 'bg-[#945824]'
    };
  }
  if (d.status === DeviceStatus.RESERVED) {
    return {
      label: 'Reserved',
      badgeClass: 'bg-[#DFDFDF] text-[#3B3B3B]',
      dotClass: 'bg-[#737373]'
    };
  }
  if (d.status === DeviceStatus.IN_TRANSIT) {
    return {
      label: 'In Transit',
      badgeClass: 'bg-[#ECE4CF] text-[#524014]',
      dotClass: 'bg-[#917121]'
    };
  }
  if (d.discrepancyFlag) {
    return {
      label: 'Missing / Discrepancy',
      badgeClass: 'bg-[#EBD9D9] text-[#6B2121]',
      dotClass: 'bg-[#9B3131]'
    };
  }
  if (isDealerRelatedDevice(d) && !isReadyToSellDevice(d)) {
    return {
      label: 'Dealer',
      badgeClass: 'bg-[#ECE4CF] text-[#524014]',
      dotClass: 'bg-[#917121]'
    };
  }
  return {
    label: 'Ready to Sell',
    badgeClass: 'bg-[#DCE8E2] text-[#1A4A33]',
    dotClass: 'bg-[#2C7250]'
  };
}

function getReadyPriceWarning(d: PhoneDevice): {
  missingBuy: boolean;
  missingSell: boolean;
  tooltip: string | null;
} {
  const isReady = getDisplayStatus(d).label === 'Ready to Sell';
  if (!isReady) return { missingBuy: false, missingSell: false, tooltip: null };
  const buy = Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0;
  const sell = Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0;
  const missingBuy = buy <= 0;
  const missingSell = sell <= 0;
  if (missingBuy && missingSell) {
    return { missingBuy: true, missingSell: true, tooltip: 'Ready to Sell — missing Buy Price and Sell Price' };
  }
  if (missingBuy) {
    return { missingBuy: true, missingSell: false, tooltip: 'Ready to Sell — missing Buy Price' };
  }
  if (missingSell) {
    return { missingBuy: false, missingSell: true, tooltip: 'Ready to Sell — missing Sell Price' };
  }
  return { missingBuy: false, missingSell: false, tooltip: null };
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
    hasPermission,
    branchName,
    updateDeviceRecord,
    initiateStockShift,
    transferDeviceBranchDirect,
    dispatchBatchTransfer,
    receiveBatchTransfer,
    cancelBatchTransfer,
    resolveDiscrepancyTransfer,
    showToast
  } = useMobiCart();

  // Four main tabs: Stock Overview, Branch Transfers, Label Studio, EOD Stock Audit
  const [mainTab, setMainTab] = useState<MainTab>(
    initialTab === 'labels'
      ? 'labels'
      : initialTab === 'audit'
        ? 'audit'
        : initialTab === 'shifts'
          ? 'transfers'
          : 'overview'
  );
  const [focusSendTick] = useState(0);

  // Real inventory records from Firestore (no dummy data, no duplicates)
  const allDbDevices = useMemo(
    () => (isAdmin && rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [isAdmin, rawDevicesForAdmin, devices]
  );

  // Prominent IMEI Search & Barcode Scanner
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Separated Primary Status Tabs & Overlapping Channel/Tag Filters
  const [statusTab, setStatusTab] = useState<PrimaryStatusTab>('all');
  const [channelFilter, setChannelFilter] = useState<ChannelFilterKey>('none');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');

  // Bulk status update controls
  const [bulkStatusValue, setBulkStatusValue] = useState<BulkStatusOption>('Ready to Sell');
  const [bulkUpdating, setBulkUpdating] = useState(false);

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

  // Label Studio state
  const [labelSelectedIds, setLabelSelectedIds] = useState<Record<string, boolean>>({});
  const [labelSearch, setLabelSearch] = useState('');
  const [labelScannerOpen, setLabelScannerOpen] = useState(false);
  const [labelSize, setLabelSize] = useState<LabelSizeKey>('50x25');
  const [labelShopName, setLabelShopName] = useState(() => {
    try {
      return window.localStorage.getItem('mobicart_label_shop_name') || 'M K COMMUNICATION';
    } catch {
      return 'M K COMMUNICATION';
    }
  });
  const [showShopName, setShowShopName] = useState(true);
  const [showModel, setShowModel] = useState(true);
  const [showGrade, setShowGrade] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showBarcode, setShowBarcode] = useState(true);
  const [showBattery, setShowBattery] = useState(true);
  const [showColor, setShowColor] = useState(false);
  const [showRamStorage, setShowRamStorage] = useState(true);
  const [showWarranty, setShowWarranty] = useState(false);
  const [imeiDisplayMode, setImeiDisplayMode] = useState<ImeiDisplayMode>('full');
  const [labelCopies, setLabelCopies] = useState(1);
  const [labelPreviewIdx, setLabelPreviewIdx] = useState(0);

  useEffect(() => {
    try {
      window.localStorage.setItem('mobicart_label_shop_name', labelShopName);
    } catch {
      // ignore storage errors
    }
  }, [labelShopName]);

  // Close drawer on Escape
  useEffect(() => {
    if (!detailDev) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightbox) setDetailDev(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailDev, lightbox]);

  const resolveLocation = (d: PhoneDevice) =>
    formatReadableLocation(d.branchId, branchName(d.branchId), d.DefaultLocation);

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

  // Dynamic filter dropdown options from real DB records (normalized brand casing)
  const filterOptions = useMemo(() => {
    const uniq = (vals: (string | undefined)[]) =>
      Array.from(new Set(vals.map((v) => (v || '').trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
      );
    return {
      brands: uniq(allDbDevices.map((d) => normalizeBrandCase(d.brand || d.Brand))),
      rams: uniq(allDbDevices.map((d) => d.ram || d.RAM)),
      storages: uniq(allDbDevices.map((d) => d.storage || d.Storage)),
      colors: uniq(allDbDevices.map((d) => d.color || d.Color)),
      grades: Array.from(
        new Set([...Object.values(DeviceGrade), ...allDbDevices.map((d) => (d.grade || d.Grade || '').trim()).filter(Boolean)])
      )
    };
  }, [allDbDevices]);

  // Pending incoming units count for the Branch Transfers tab badge (matches Receive Stock specific branch)
  const pendingIncomingUnitsCount = useMemo(() => {
    const targetBranchId =
      selectedBranchId && selectedBranchId !== 'ALL' && branches.some((b) => b.id === selectedBranchId)
        ? selectedBranchId
        : branches[0]?.id || '';
    if (!targetBranchId) return 0;
    const devMap = new Map<string, PhoneDevice>();
    allDbDevices.forEach((d) => devMap.set(d.id, d));
    const batches = groupStockTransfersToBatches(stockTransfers, devMap, branchName);
    return batches
      .filter((b) => b.status === 'in_transit' && b.toBranchId === targetBranchId)
      .reduce((sum, b) => sum + b.pendingCount, 0);
  }, [stockTransfers, allDbDevices, branchName, selectedBranchId, branches]);

  // Live counts scoped to selected location (status tabs vs overlapping channel filters)
  const counts = useMemo(() => {
    const base =
      locationFilter === 'ALL' ? allDbDevices : allDbDevices.filter((d) => d.branchId === locationFilter);
    return {
      all: base.length,
      ready: base.filter(isReadyToSellDevice).length,
      transit: base.filter((d) => d.status === DeviceStatus.IN_TRANSIT).length,
      sold: base.filter((d) => d.status === DeviceStatus.SOLD).length,
      share: base.filter((d) => d.status === DeviceStatus.IN_STOCK && !d.discrepancyFlag).length,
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
    setStatusTab('all');
    setChannelFilter('none');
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
      if (statusTab === 'ready' && !isReadyToSellDevice(d)) return false;
      if (statusTab === 'transit' && d.status !== DeviceStatus.IN_TRANSIT) return false;
      if (statusTab === 'sold' && d.status !== DeviceStatus.SOLD) return false;
      if (channelFilter === 'share' && (d.status !== DeviceStatus.IN_STOCK || Boolean(d.discrepancyFlag))) return false;
      if (channelFilter === 'dealer' && !isDealerRelatedDevice(d)) return false;

      if (q) {
        const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '').toLowerCase();
        const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\s+/g, '').toLowerCase();
        const text = [
          normalizeBrandCase(d.brand || d.Brand),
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

      if (brandFilter !== 'All' && normalizeBrandCase(d.brand || d.Brand) !== brandFilter) return false;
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
    statusTab,
    channelFilter,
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

  // Financial KPIs computed strictly from the current filtered rows
  const kpiSummary = useMemo(() => {
    let totalInvested = 0;
    let investedCount = 0;
    let expectedRevenue = 0;
    let pricedRevenueCount = 0;
    let realizedProfit = 0;
    let realizedCount = 0;
    let missingPriceWarnings = 0;

    for (const d of filteredDevices) {
      const buy = Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0;
      const repair = Number(d.repairCost ?? 0) || 0;
      if (buy > 0 || repair > 0) {
        totalInvested += buy + repair;
        investedCount++;
      }

      if (d.status === DeviceStatus.SOLD) {
        const sold = Number(d.soldPrice ?? 0) || 0;
        const disc = Number(d.discount ?? 0) || 0;
        if (sold > 0) {
          expectedRevenue += Math.max(0, sold - disc);
          pricedRevenueCount++;
        }
      } else {
        const target = Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0;
        if (target > 0) {
          expectedRevenue += target;
          pricedRevenueCount++;
        }
      }

      const pnl = computeDevicePnl(d);
      if (pnl.isRealized && pnl.value !== null) {
        realizedProfit += pnl.value;
        realizedCount++;
      }

      if (getReadyPriceWarning(d).tooltip) {
        missingPriceWarnings++;
      }
    }

    return {
      totalStock: filteredDevices.length,
      totalInvested,
      investedCount,
      expectedRevenue,
      pricedRevenueCount,
      realizedProfit,
      realizedCount,
      missingPriceWarnings
    };
  }, [filteredDevices]);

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

  const handleBulkStatusUpdate = async () => {
    if (selectedDevices.length === 0 || bulkUpdating) return;
    setBulkUpdating(true);
    try {
      const targetPatch =
        bulkStatusValue === 'Ready to Sell'
          ? { status: DeviceStatus.IN_STOCK, readyToSell: true }
          : bulkStatusValue === 'Under Repair'
            ? { status: DeviceStatus.IN_REPAIR, readyToSell: false }
            : bulkStatusValue === 'Reserved'
              ? { status: DeviceStatus.RESERVED, readyToSell: false }
              : { status: DeviceStatus.SOLD, readyToSell: false };

      let updated = 0;
      let skippedTransit = 0;
      for (const dev of selectedDevices) {
        if (dev.status === DeviceStatus.IN_TRANSIT) {
          skippedTransit++;
          continue;
        }
        await updateDeviceRecord({ ...dev, ...targetPatch });
        updated++;
      }
      if (updated === 0 && skippedTransit > 0) {
        showToast(`${skippedTransit} selected device(s) are locked In Transit and cannot be edited.`);
      } else {
        showToast(
          skippedTransit > 0
            ? `Updated ${updated} device(s) to ${bulkStatusValue} (skipped ${skippedTransit} locked In Transit)`
            : `Updated ${updated} device(s) to ${bulkStatusValue}`
        );
      }
      setSelectedRowIds({});
    } catch {
      showToast('Failed to update status for selected devices');
    } finally {
      setBulkUpdating(false);
    }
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

  // Checkbox + clean normalized columns with financial visibility
  const tableColumns = useMemo<TableColumn<PhoneDevice>[]>(() => {
    const cols: TableColumn<PhoneDevice>[] = [
      {
        id: 'select',
        label: '',
        align: 'center',
        colWidth: '40px',
        headerRender: () => (
          <input
            type="checkbox"
            checked={allFilteredSelected}
            onChange={toggleSelectAllFiltered}
            aria-label="Select all devices"
            title="Select all"
            className="h-4 w-4 cursor-pointer rounded accent-[#171717]"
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
              aria-label={`Select ${normalizeBrandCase(d.brand || d.Brand)} ${formatCleanModelName(d.brand || d.Brand, d.model || d.Model)}`}
              className="h-4 w-4 cursor-pointer rounded accent-[#171717]"
            />
          </div>
        )
      },
      {
        id: 'device',
        label: 'Device',
        colWidth: '17%',
        sortValue: (d) => {
          const b = normalizeBrandCase(d.brand || d.Brand);
          const m = formatCleanModelName(b, d.model || d.Model);
          return `${b} ${m}`.trim();
        },
        render: (d) => {
          const cleanBrand = normalizeBrandCase(d.brand || d.Brand);
          const cleanModel = formatCleanModelName(cleanBrand, d.model || d.Model);
          const sideBySide = [cleanBrand, cleanModel !== '—' ? cleanModel : ''].filter(Boolean).join(' ') || '—';
          return (
            <div className="flex max-w-[240px] items-center gap-3">
              <DeviceThumb photoUrl={d.devicePhotoUrls?.[0]} alt={sideBySide} />
              <p className="truncate text-[14px] font-medium text-[#171717]">{sideBySide}</p>
            </div>
          );
        }
      },
      {
        id: 'configuration',
        label: 'Configuration',
        colWidth: '12%',
        sortValue: (d) => formatConfiguration(d.ram || d.RAM, d.storage || d.Storage, d.color || d.Color),
        render: (d) => (
          <span className="text-[13px] text-[#525252]">
            {formatConfiguration(d.ram || d.RAM, d.storage || d.Storage, d.color || d.Color)}
          </span>
        )
      },
      {
        id: 'imei',
        label: 'IMEI',
        colWidth: '13%',
        sortValue: (d) => d.imei || d.IMEI1 || '',
        render: (d) => {
          const fullImei = d.imei || d.IMEI1 || '';
          const parts = splitMaskedImei(fullImei);
          const isCopied = copiedId === d.id;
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
                  onClick={() => handleCopyImei(d.id, fullImei)}
                  title="Copy full IMEI"
                  aria-label="Copy full IMEI"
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
        id: 'grade',
        label: 'Grade',
        colWidth: '6%',
        sortValue: (d) => d.grade || d.Grade || '',
        render: (d) => <span className="text-[13px] font-medium text-[#3F3F3F]">{d.grade || d.Grade || '—'}</span>
      }
    ];

    if (!isSeller) {
      cols.push({
        id: 'buyPrice',
        label: 'Total Cost',
        align: 'right',
        colWidth: '9%',
        sortValue: (d) => (Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0) + (Number(d.repairCost ?? 0) || 0),
        render: (d) => {
          const buy = Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0;
          const repair = Number(d.repairCost ?? 0) || 0;
          const totalCost = buy + repair;
          const foldedRepair = Number(d.lastApprovedRepairCost ?? 0) || 0;
          const origBuy = Number(d.originalBuyPrice ?? buy) || 0;
          const warn = getReadyPriceWarning(d);
          if (totalCost <= 0) {
            return (
              <span className="inline-flex items-center justify-end gap-1 text-[13px] font-medium text-[#737373] mc-num">
                {warn.missingBuy && (
                  <span title="Ready to Sell — missing Buy Price" className="text-[#8A611C]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                  </span>
                )}
                —
              </span>
            );
          }
          return (
            <div className="text-right mc-num">
              <span className="text-[13.5px] font-medium text-[#3F3F3F]">{formatCurrency(totalCost)}</span>
              {repair > 0 ? (
                <p className="text-[11px] font-medium text-[#646464]" title={`Purchase ${formatCurrency(buy)} + Repair ${formatCurrency(repair)}`}>
                  {formatCurrency(buy)} + {formatCurrency(repair)} rep
                </p>
              ) : foldedRepair > 0 ? (
                <p className="text-[11px] font-medium text-[#646464]" title={`Original ${formatCurrency(origBuy)} + Approved Repair ${formatCurrency(foldedRepair)}`}>
                  {formatCurrency(origBuy)} + {formatCurrency(foldedRepair)} rep
                </p>
              ) : null}
            </div>
          );
        }
      });
    }

    cols.push({
      id: 'sellPrice',
      label: 'Sell Price',
      align: 'right',
      colWidth: '9%',
      sortValue: (d) => Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0,
      render: (d) => {
        const v = Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0;
        const warn = getReadyPriceWarning(d);
        if (v <= 0) {
          return (
            <span className="inline-flex items-center justify-end gap-1 text-[13px] font-medium text-[#737373] mc-num">
              {warn.missingSell && (
                <span title="Ready to Sell — missing Sell Price" className="text-[#8A611C]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                </span>
              )}
              —
            </span>
          );
        }
        return <span className="text-[14px] font-medium text-[#171717] mc-num">{formatCurrency(v)}</span>;
      }
    });

    if (!isSeller) {
      cols.push({
        id: 'pnl',
        label: 'P&L',
        align: 'right',
        colWidth: '8%',
        sortValue: (d) => {
          const p = computeDevicePnl(d);
          return p.value === null ? Number.NEGATIVE_INFINITY : p.value;
        },
        render: (d) => {
          const pnl = computeDevicePnl(d);
          if (pnl.value === null) {
            return <span className="text-[13px] text-[#737373] mc-num">—</span>;
          }
          const colorCls =
            pnl.value > 0
              ? 'mc-profit'
              : pnl.value < 0
                ? 'mc-loss'
                : 'text-[#525252]';
          return (
            <span
              title={pnl.isRealized ? 'Realized Profit & Loss (Sold)' : 'Projected Profit & Loss (Sell − Buy − Repair)'}
              className={`text-[13.5px] font-semibold mc-num ${colorCls}`}
            >
              {formatSignedCurrency(pnl.value)}
            </span>
          );
        }
      });
    }

    cols.push(
      {
        id: 'status',
        label: 'Status',
        colWidth: '10%',
        sortValue: (d) => getDisplayStatus(d).label,
        render: (d) => {
          const st = getDisplayStatus(d);
          const warn = getReadyPriceWarning(d);
          return (
            <div className="inline-flex items-center gap-1.5">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${st.badgeClass}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`} />
                {st.label}
              </span>
              {warn.tooltip && (
                <span
                  title={warn.tooltip}
                  aria-label={warn.tooltip}
                  className="inline-flex text-[#8A611C]"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
          );
        }
      },
      {
        id: 'location',
        label: 'Location',
        colWidth: '9%',
        sortValue: (d) => resolveLocation(d),
        render: (d) => <span className="text-[13px] text-[#525252]">{resolveLocation(d)}</span>
      },
      {
        id: 'actions',
        label: 'Actions',
        align: 'right',
        colWidth: '164px',
        render: (dev) => (
          <div className="inline-flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setDetailDev(dev)}
              title="View Details"
              aria-label="View Details"
              className="mc-action-btn"
            >
              <Eye className="h-4 w-4" />
            </button>
            {dev.status === DeviceStatus.IN_TRANSIT ? (
              <button
                type="button"
                disabled
                title="Locked while In Transit"
                aria-label="Locked while In Transit"
                className="mc-action-btn"
              >
                <Lock className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setEditDev(dev)}
                title="Edit"
                aria-label="Edit"
                className="mc-action-btn"
              >
                <Edit3 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => openLabelsFor([dev])}
              title="Generate Label"
              aria-label="Generate Label"
              className="mc-action-btn"
            >
              <Tag className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSingleShareDevice(dev)}
              title="Share"
              aria-label="Share"
              className="mc-action-btn"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistoryDev(dev)}
              title="History"
              aria-label="History"
              className="mc-action-btn"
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
    <div className="page-section space-y-5">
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
      </div>

      {/* Three Main Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
          <button
            type="button"
            onClick={() => setMainTab('overview')}
            className={`min-h-0 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              mainTab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Stock Overview
          </button>
          <button
            type="button"
            onClick={() => setMainTab('transfers')}
            className={`inline-flex min-h-0 items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              mainTab === 'transfers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Branch Transfers</span>
            {pendingIncomingUnitsCount > 0 && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800 tabular-nums">
                {pendingIncomingUnitsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMainTab('labels')}
            className={`min-h-0 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              mainTab === 'labels' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Label Studio
          </button>
          <button
            type="button"
            onClick={() => setMainTab('audit')}
            className={`min-h-0 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              mainTab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Stock Audit
          </button>
        </div>
      </div>

      {mainTab === 'audit' ? (
        <EodStockAuditTab />
      ) : mainTab === 'transfers' ? (
        <BranchTransfersTab
          stockTransfers={stockTransfers}
          devices={allDbDevices}
          branches={branches}
          selectedBranchId={selectedBranchId}
          isSeller={isSeller}
          isAdmin={isAdmin}
          branchName={branchName}
          focusSendTick={focusSendTick}
          dispatchBatchTransfer={dispatchBatchTransfer}
          receiveBatchTransfer={receiveBatchTransfer}
          cancelBatchTransfer={cancelBatchTransfer}
          resolveDiscrepancyTransfer={resolveDiscrepancyTransfer}
          showToast={showToast}
        />
      ) : mainTab === 'overview' ? (
        <div className="space-y-3.5">
          {/* Compact KPI Summary Bar (calculated from current filtered rows) */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Total Stock</span>
                <Boxes className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                {kpiSummary.totalStock}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {kpiSummary.missingPriceWarnings > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-amber-600">
                    <AlertTriangle className="h-3 w-3" /> {kpiSummary.missingPriceWarnings} missing price
                  </span>
                ) : (
                  'Current filtered view'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Total Invested</span>
                <Wallet className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                {isSeller ? '—' : formatCurrency(kpiSummary.totalInvested)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isSeller ? 'Restricted for role' : `${kpiSummary.investedCount} priced unit${kpiSummary.investedCount === 1 ? '' : 's'}`}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Expected Revenue</span>
                <IndianRupee className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                {formatCurrency(kpiSummary.expectedRevenue)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {kpiSummary.pricedRevenueCount} priced unit{kpiSummary.pricedRevenueCount === 1 ? '' : 's'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Realized Profit</span>
                <TrendingUp className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p
                className={`mt-1.5 text-xl font-bold tracking-tight tabular-nums ${
                  isSeller || kpiSummary.realizedCount === 0
                    ? 'text-slate-900'
                    : kpiSummary.realizedProfit > 0
                      ? 'text-[#234E29]'
                      : kpiSummary.realizedProfit < 0
                        ? 'text-rose-600'
                        : 'text-slate-900'
                }`}
              >
                {isSeller || kpiSummary.realizedCount === 0 ? '—' : formatSignedCurrency(kpiSummary.realizedProfit)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isSeller
                  ? 'Restricted for role'
                  : kpiSummary.realizedCount === 0
                    ? 'No sold items in view'
                    : `From ${kpiSummary.realizedCount} sold unit${kpiSummary.realizedCount === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>

          {/* Prominent IMEI Search Field with Barcode Scanner */}
          <div className="flex items-stretch overflow-hidden rounded-full border border-[#DCDCDC] bg-[#EBEBEB] focus-within:border-[#171717] focus-within:bg-[#F5F5F5]">
            <span className="flex items-center pl-4 text-[#646464]">
              <Search className="h-4 w-4" />
            </span>
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search IMEI, brand, model, or seller..."
              className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-[#171717] placeholder:text-[#7A7A7A] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="min-h-0 px-2.5 text-[#646464] hover:text-[#171717]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              title="Scan IMEI barcode"
              className="flex min-h-0 shrink-0 items-center gap-1.5 border-l border-[#D4D4D4] px-4 py-2 text-xs font-semibold text-[#171717] transition hover:bg-[#DFDFDF]"
            >
              <QrCode className="h-4 w-4" /> Scan
            </button>
          </div>

          {/* Separated Primary Status Tabs + Overlapping Channel Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {/* Primary Status Tabs (mutually exclusive) */}
              <div
                role="tablist"
                aria-label="Primary stock status"
                className="inline-flex items-center gap-0.5 rounded-full border border-[#DCDCDC] bg-[#EBEBEB] p-1"
              >
                {(
                  [
                    { key: 'all', label: 'All Stock', count: counts.all },
                    { key: 'ready', label: 'Ready to Sell', count: counts.ready },
                    { key: 'transit', label: 'In Transit', count: counts.transit },
                    { key: 'sold', label: 'Sold', count: counts.sold }
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={statusTab === t.key}
                    onClick={() => setStatusTab(t.key)}
                    className={`min-h-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      statusTab === t.key
                        ? 'bg-[#171717] text-white'
                        : 'text-[#525252] hover:bg-[#E0E0E0] hover:text-[#171717]'
                    }`}
                  >
                    {t.label} <span className="ml-1 opacity-75 mc-num">{t.count}</span>
                  </button>
                ))}
              </div>

              <span className="hidden h-5 w-px bg-[#D8D8D8] sm:inline-block" aria-hidden="true" />

              {/* Overlapping Tag / Channel Filters */}
              <div className="inline-flex items-center gap-1.5" title="Channel filters can overlap with status tabs">
                <span className="text-[11px] font-medium uppercase tracking-wide text-[#737373]">Tags:</span>
                {(
                  [
                    { key: 'share', label: 'Share', count: counts.share },
                    { key: 'dealer', label: 'Dealer', count: counts.dealer }
                  ] as const
                ).map((f) => {
                  const active = channelFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setChannelFilter(active ? 'none' : f.key)}
                      className={`min-h-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-[#171717] bg-[#171717] text-white font-semibold'
                          : 'border-dashed border-[#C7C7C7] bg-[#EBEBEB] text-[#525252] hover:border-[#9E9E9E] hover:text-[#171717]'
                      }`}
                    >
                      {f.label} <span className="ml-1 opacity-70 mc-num">{f.count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-1 rounded-full border border-[#DCDCDC] bg-[#EBEBEB] px-3 py-1.5 text-xs font-medium text-[#3F3F3F]">
                <MapPin className="h-3.5 w-3.5 text-[#646464]" />
                <select
                  aria-label="Filter by Location"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="bg-transparent text-xs font-medium text-[#171717] focus:outline-none"
                >
                  <option value="ALL">All Locations</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {formatReadableLocation(b.id, b.name)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                className={`min-h-0 flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  filtersOpen || activeAdvancedCount > 0
                    ? 'border-[#171717] bg-[#171717] text-white'
                    : 'border-[#DCDCDC] bg-[#EBEBEB] text-[#3F3F3F] hover:bg-[#E0E0E0] hover:text-[#171717]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filters{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
              </button>
              {(activeAdvancedCount > 0 || locationFilter !== 'ALL' || statusTab !== 'all' || channelFilter !== 'none' || searchQuery) && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="min-h-0 text-xs font-medium text-[#646464] hover:text-[#171717]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Advanced Filters */}
          {filtersOpen && (
            <div className="grid grid-cols-2 gap-2.5 rounded-[18px] border border-[#DCDCDC] bg-[#EBEBEB] p-3.5 sm:grid-cols-4">
              <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none">
                <option value="All">All Brands</option>
                {filterOptions.brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <select value={ramFilter} onChange={(e) => setRamFilter(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none">
                <option value="All">All RAM</option>
                {filterOptions.rams.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select value={storageFilter} onChange={(e) => setStorageFilter(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none">
                <option value="All">All Storage</option>
                {filterOptions.storages.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={colorFilter} onChange={(e) => setColorFilter(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none">
                <option value="All">All Colours</option>
                {filterOptions.colors.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none">
                <option value="All">All Grades</option>
                {filterOptions.grades.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none">
                <option value="All">All Statuses</option>
                <option value="Ready to Sell">Ready to Sell</option>
                <option value="In Transit">In Transit</option>
                <option value="Missing / Discrepancy">Missing / Discrepancy</option>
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
                className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none"
              />
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max Sell Price (₹)"
                className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs text-[#171717] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {/* Inventory Table */}
          <DeviceDataTable
            items={filteredDevices}
            rowKey={(d) => d.id}
            defaultSortId="device"
            isRowSelected={(d) => Boolean(selectedRowIds[d.id])}
            onRowClick={(dev) => setDetailDev(dev)}
            columns={tableColumns}
            emptyMessage="No devices match your search or filters."
          />

          {/* Contextual Bulk Actions Bar */}
          {selectedDevices.length > 0 && (
            <div className="sticky bottom-16 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-[#171717] px-4 py-3 text-white shadow-[0_14px_36px_-10px_rgba(15,23,42,0.5)] lg:bottom-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#2C7250] px-2 text-[11px] font-bold text-white tabular-nums">
                  {selectedDevices.length}
                </span>
                <span className="text-xs font-semibold">selected</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openLabelsFor(selectedDevices)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Labels
                </button>

                <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-600 bg-slate-800">
                  <select
                    aria-label="Bulk update status"
                    value={bulkStatusValue}
                    onChange={(e) => setBulkStatusValue(e.target.value as BulkStatusOption)}
                    className="bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white focus:outline-none"
                  >
                    <option value="Ready to Sell">Ready to Sell</option>
                    <option value="Under Repair">Under Repair</option>
                    <option value="Reserved">Reserved</option>
                    <option value="Sold">Sold</option>
                  </select>
                  <button
                    type="button"
                    disabled={bulkUpdating}
                    onClick={handleBulkStatusUpdate}
                    className="min-h-0 border-l border-slate-600 bg-[#171717] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2A2A2A] disabled:opacity-60"
                  >
                    {bulkUpdating ? 'Saving...' : 'Update Status'}
                  </button>
                </div>

                {!isSeller && branches.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferDestId(branches[0]?.id || '');
                      setTransferNotes('');
                      setBulkTransferOpen(true);
                    }}
                    className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" /> Move Branch
                  </button>
                )}

                {hasPermission('inventory_management', 'export') && (
                  <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-600">
                    <button
                      type="button"
                      onClick={() => exportStockStandardCsv(selectedDevices, undefined, branchName)}
                      className="inline-flex min-h-0 items-center gap-1 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700"
                      title="Export selected as CSV"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => exportReadyStockXlsx(selectedDevices)}
                      className="inline-flex min-h-0 items-center gap-1 border-l border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700"
                      title="Export selected as Excel"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setBulkShareList(selectedDevices)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-[#171717] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2A2A2A]"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedRowIds({})}
                  className="min-h-0 rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* LABEL STUDIO (50 × 25 mm & 38 × 25 mm Thermal Sticker Designer) */
        (() => {
          const safeCopies = Math.max(1, Math.min(50, Math.round(labelCopies || 1)));
          const totalLabelCount = selectedLabelDevices.length * safeCopies;
          const sizeLabel = labelSize === '38x25' ? '38×25 mm' : '50×25 mm';
          const printButtonText =
            totalLabelCount === 1
              ? `Print 1 Label (${sizeLabel})`
              : `Print ${totalLabelCount} Labels (${sizeLabel})`;

          const triggerPrintLabels = () => {
            if (selectedLabelDevices.length === 0) return;
            printThermalStickerLabels(selectedLabelDevices, {
              size: labelSize,
              shopName: labelShopName,
              showShopName,
              showModel,
              showGrade,
              showPrice,
              showBarcode,
              showBattery,
              showColor,
              showRamStorage,
              showWarranty,
              imeiDisplayMode,
              copiesPerDevice: safeCopies
            });
          };

          const handleLabelScan = (rawCode: string) => {
            const code = rawCode.replace(/\D/g, '').trim();
            if (!code) return;
            const match = allDbDevices.find((d) => {
              const i1 = String(d.imei || d.IMEI1 || '').replace(/\D/g, '');
              const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\D/g, '');
              return i1 === code || i2 === code || (code.length >= 5 && (i1.endsWith(code) || i2.endsWith(code)));
            });
            if (match) {
              setLabelSelectedIds((prev) => ({ ...prev, [match.id]: true }));
              showToast(`Added ${formatBrandModelLabel(match.brand || match.Brand, match.model || match.Model)} to print list`);
              setLabelSearch('');
            } else {
              setLabelSearch(code);
              showToast(`No device found matching IMEI "${code}"`);
            }
          };

          const renderStickerCard = (
            d: {
              key: string;
              brand?: string;
              model?: string;
              ram?: string;
              storage?: string;
              color?: string;
              grade?: string;
              batteryHealthPercent?: number | null;
              companyWarranty?: string;
              targetSellPrice?: number;
              imei?: string;
            },
            isSample = false
          ) => {
            const fullImei = String(d.imei || '').replace(/\s+/g, '');
            const baseTitle = formatBrandModelLabel(d.brand, d.model);
            const specParts: string[] = [];
            if (showRamStorage) {
              const mem = [formatMemorySize(d.ram), formatMemorySize(d.storage)].filter(Boolean).join('/');
              if (mem) specParts.push(mem);
            }
            if (showColor && d.color) specParts.push(d.color.trim());
            const modelLine = [baseTitle, ...specParts].filter(Boolean).join(' · ');

            const metaParts = [
              showGrade && d.grade ? d.grade : '',
              showBattery && d.batteryHealthPercent != null ? `Bat ${d.batteryHealthPercent}%` : '',
              showWarranty && d.companyWarranty ? d.companyWarranty.trim() : ''
            ].filter(Boolean);

            return (
              <div
                key={d.key}
                style={{ width: labelPreviewWidthPx, height: labelPreviewHeightPx }}
                className={`flex flex-col justify-between overflow-hidden rounded-lg border-2 bg-white px-2.5 py-2 shadow-sm ${
                  isSample ? 'border-dashed border-slate-400' : 'border-slate-800'
                }`}
              >
                {showShopName && (
                  <p className="truncate text-center text-[10px] font-black uppercase tracking-wider text-slate-900">
                    {labelShopName || 'M K COMMUNICATION'}
                  </p>
                )}
                {showModel && (
                  <p className="truncate text-center text-[11px] font-bold text-slate-900">
                    {modelLine}
                  </p>
                )}
                {(metaParts.length > 0 || showPrice) && (
                  <div className="flex items-center justify-between gap-1.5 text-[10px]">
                    <span className="truncate font-bold text-slate-700">
                      {metaParts.join(' • ')}
                    </span>
                    {showPrice && (
                      <span className="shrink-0 text-[12px] font-black text-slate-950">
                        {formatCurrency(d.targetSellPrice || 0)}
                      </span>
                    )}
                  </div>
                )}
                {showBarcode && fullImei && (
                  <div className="flex flex-col items-center overflow-hidden pt-0.5">
                    <BarcodeSvg
                      value={fullImei}
                      width={labelSize === '38x25' ? 1.05 : 1.3}
                      height={labelSize === '38x25' ? 24 : 28}
                      displayValue={false}
                    />
                    <p className="mt-0.5 font-mono text-[9.5px] leading-none tracking-[0.06em] text-slate-700">
                      {imeiDisplayMode === 'last5' ? (
                        <>
                          <span className="text-slate-400">••••• </span>
                          <span className="font-black text-slate-950">{fullImei.slice(-5)}</span>
                        </>
                      ) : (
                        <>
                          <span className="font-medium text-slate-600">{fullImei.slice(0, -5)}</span>
                          <span className="font-black text-slate-950">{fullImei.slice(-5)}</span>
                        </>
                      )}
                    </p>
                  </div>
                )}
              </div>
            );
          };

          const safePreviewIdx =
            selectedLabelDevices.length > 0
              ? Math.min(labelPreviewIdx, selectedLabelDevices.length - 1)
              : 0;
          const activePreviewDev =
            selectedLabelDevices.length > 0 ? selectedLabelDevices[safePreviewIdx] : null;

          return (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              {labelScannerOpen && (
                <BarcodeScannerModal
                  title="Scan IMEI to Add to Label List"
                  onDetected={(code) => handleLabelScan(code)}
                  onClose={() => setLabelScannerOpen(false)}
                />
              )}

              {/* LEFT COLUMN: Top Live Sticker Preview (Single Sticker Only) + Bottom Label Designer */}
              <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-5">
                {/* 1. Top — Live Sticker Preview */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                      <Tag className="h-4 w-4 text-[#171717]" /> Live Sticker Preview
                    </h2>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {sizeLabel}
                      </span>
                      {safeCopies > 1 && (
                        <span className="rounded-full bg-[#EFEFEF] px-2 py-0.5 text-[10px] font-bold text-[#171717] ring-1 ring-inset ring-[#DCDCDC]/80 tabular-nums">
                          ×{safeCopies} copies
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5">
                    {!activePreviewDev ? (
                      <>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 ring-1 ring-slate-200">
                          Sample Preview
                        </span>
                        {renderStickerCard(
                          {
                            key: 'sample-preview-sticker',
                            brand: 'Apple',
                            model: 'iPhone 15',
                            ram: '8 GB',
                            storage: '128 GB',
                            color: 'Black',
                            grade: 'Grade A',
                            batteryHealthPercent: 94,
                            companyWarranty: '6M Warranty',
                            targetSellPrice: 48500,
                            imei: '356789110001234'
                          },
                          true
                        )}
                      </>
                    ) : (
                      <>
                        {renderStickerCard({
                          key: activePreviewDev.id,
                          brand: activePreviewDev.brand || activePreviewDev.Brand,
                          model: activePreviewDev.model || activePreviewDev.Model,
                          ram: activePreviewDev.ram || activePreviewDev.RAM,
                          storage: activePreviewDev.storage || activePreviewDev.Storage,
                          color: activePreviewDev.color || activePreviewDev.Color,
                          grade: activePreviewDev.grade || activePreviewDev.Grade,
                          batteryHealthPercent: activePreviewDev.batteryHealthPercent,
                          companyWarranty: activePreviewDev.companyWarranty || activePreviewDev.CompanyWarranty,
                          targetSellPrice: activePreviewDev.targetSellPrice,
                          imei: activePreviewDev.imei || activePreviewDev.IMEI1
                        })}

                        {selectedLabelDevices.length > 1 && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              aria-label="Previous sticker preview"
                              onClick={() =>
                                setLabelPreviewIdx((prev) =>
                                  prev <= 0 ? selectedLabelDevices.length - 1 : prev - 1
                                )
                              }
                              className="flex h-7 w-7 min-h-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="min-w-[44px] text-center text-[11px] font-bold text-slate-700 tabular-nums">
                              {safePreviewIdx + 1} / {selectedLabelDevices.length}
                            </span>
                            <button
                              type="button"
                              aria-label="Next sticker preview"
                              onClick={() =>
                                setLabelPreviewIdx((prev) =>
                                  prev >= selectedLabelDevices.length - 1 ? 0 : prev + 1
                                )
                              }
                              className="flex h-7 w-7 min-h-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* 2. Bottom — Label Designer Controls */}
                <div className="space-y-1.5 border-t border-slate-100 pt-3">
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
                        className={`min-h-0 rounded-xl border px-3 py-2 text-left text-xs transition ${
                          labelSize === s.key
                            ? 'border-[#171717] bg-[#EFEFEF] text-[#171717]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <p className="font-extrabold">{s.label}</p>
                        <p className="text-[10px] opacity-75">{s.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Shop Name Input (persisted in localStorage) */}
                <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                  <p className="font-bold text-slate-700">Print on Sticker</p>
                  <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={showShopName}
                      onChange={(e) => setShowShopName(e.target.checked)}
                      className="h-4 w-4 accent-[#171717]"
                    />
                    Shop name
                  </label>
                  {showShopName && (
                    <input
                      type="text"
                      value={labelShopName}
                      onChange={(e) => setLabelShopName(e.target.value)}
                      placeholder="M K COMMUNICATION"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-900 placeholder:text-slate-400 focus:border-[#171717] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#171717]/20"
                    />
                  )}

                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1">
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showModel} onChange={(e) => setShowModel(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      Model
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showRamStorage} onChange={(e) => setShowRamStorage(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      RAM / Storage
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showColor} onChange={(e) => setShowColor(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      Color
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showGrade} onChange={(e) => setShowGrade(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      Grade
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      Selling Price
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showBattery} onChange={(e) => setShowBattery(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      Battery %
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showWarranty} onChange={(e) => setShowWarranty(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      Warranty
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                      <input type="checkbox" checked={showBarcode} onChange={(e) => setShowBarcode(e.target.checked)} className="h-4 w-4 accent-[#171717]" />
                      Barcode
                    </label>
                  </div>

                  {showBarcode && (
                    <div className="pt-1.5">
                      <p className="mb-1.5 text-[11px] font-semibold text-slate-500">IMEI Format Below Barcode</p>
                      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                        <button
                          type="button"
                          onClick={() => setImeiDisplayMode('full')}
                          className={`min-h-0 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                            imeiDisplayMode === 'full' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          IMEI (full)
                        </button>
                        <button
                          type="button"
                          onClick={() => setImeiDisplayMode('last5')}
                          className={`min-h-0 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                            imeiDisplayMode === 'last5' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          IMEI (last 5)
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Copies per Device Selector */}
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-700">Copies per device</p>
                    <span className="text-[11px] text-slate-400">Box + device back</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
                      {[1, 2, 3, 4].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setLabelCopies(n)}
                          className={`min-h-0 rounded-lg py-1.5 text-xs font-bold tabular-nums transition ${
                            safeCopies === n
                              ? 'bg-[#171717] text-white shadow-sm'
                              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex shrink-0 items-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <button
                        type="button"
                        aria-label="Decrease copies"
                        onClick={() => setLabelCopies((c) => Math.max(1, c - 1))}
                        className="flex h-8 w-7 min-h-0 items-center justify-center text-slate-600 hover:bg-slate-50"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        aria-label="Custom copies per device"
                        value={safeCopies}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isNaN(v)) setLabelCopies(Math.max(1, Math.min(50, Math.round(v))));
                        }}
                        className="h-8 w-9 border-x border-slate-200 bg-white text-center text-xs font-bold text-slate-900 tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Increase copies"
                        onClick={() => setLabelCopies((c) => Math.min(50, c + 1))}
                        className="flex h-8 w-7 min-h-0 items-center justify-center text-slate-600 hover:bg-slate-50"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Primary Print Button */}
                <button
                  type="button"
                  disabled={selectedLabelDevices.length === 0}
                  onClick={triggerPrintLabels}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#171717] py-3 text-xs font-extrabold text-white transition hover:bg-[#2A2A2A] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:hover:bg-slate-200"
                >
                  <Printer className="h-4 w-4" />
                  {printButtonText}
                </button>
              </div>

              {/* RIGHT COLUMN: Select Devices (Full Height) */}
              <div className="flex flex-col space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h2 className="text-sm font-extrabold text-slate-900">Select Devices</h2>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                      {selectedLabelDevices.length} selected
                    </span>
                    <button
                      type="button"
                      disabled={selectedLabelDevices.length === 0}
                      onClick={triggerPrintLabels}
                      className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-[#171717] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#2A2A2A] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:hover:bg-slate-200"
                    >
                      <Printer className="h-3.5 w-3.5" /> Print Selected
                    </button>
                  </div>
                </div>

                {/* Search + Barcode Scan button + All / Clear */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-[#171717] focus-within:ring-1 focus-within:ring-[#171717]">
                    <span className="flex items-center pl-3 text-slate-400">
                      <Search className="h-3.5 w-3.5" />
                    </span>
                    <input
                      value={labelSearch}
                      onChange={(e) => setLabelSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && labelSearch.trim()) {
                          e.preventDefault();
                          handleLabelScan(labelSearch);
                        }
                      }}
                      placeholder="Search model or scan IMEI..."
                      className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                    />
                    {labelSearch && (
                      <button
                        type="button"
                        onClick={() => setLabelSearch('')}
                        aria-label="Clear device search"
                        className="min-h-0 px-2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLabelScannerOpen(true)}
                      title="Scan IMEI barcode"
                      aria-label="Scan IMEI barcode"
                      className="flex min-h-0 shrink-0 items-center gap-1 border-l border-slate-200 px-3 text-xs font-semibold text-[#171717] hover:bg-[#EFEFEF]"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Scan</span>
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 px-1 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setLabelSelectedIds(Object.fromEntries(labelCandidateDevices.map((d) => [d.id, true])));
                        setLabelPreviewIdx(0);
                      }}
                      className="min-h-0 text-[#171717] hover:underline"
                    >
                      All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => {
                        setLabelSelectedIds({});
                        setLabelPreviewIdx(0);
                      }}
                      className="min-h-0 text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Generous Vertical Scrollable Device List */}
                <div className="max-h-[600px] min-h-[380px] space-y-1.5 overflow-y-auto pr-1">
                  {labelCandidateDevices.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center text-xs text-slate-500">
                      No devices match your search.
                    </div>
                  ) : (
                    labelCandidateDevices.map((d) => {
                      const isChecked = Boolean(labelSelectedIds[d.id]);
                      const fullImei = String(d.imei || d.IMEI1 || '');
                      return (
                        <label
                          key={d.id}
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition ${
                            isChecked
                              ? 'border-[#171717] bg-[#EFEFEF]/55'
                              : 'border-slate-200/80 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setLabelSelectedIds((prev) => ({ ...prev, [d.id]: checked }));
                              if (checked) {
                                const nextIdx = selectedLabelDevices.length;
                                if (selectedLabelDevices.length === 0) setLabelPreviewIdx(0);
                                else setLabelPreviewIdx(nextIdx);
                              }
                            }}
                            className="h-4 w-4 shrink-0 accent-[#171717]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold text-slate-900">
                              {formatBrandModelLabel(d.brand || d.Brand, d.model || d.Model)}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {formatConfiguration(d.ram || d.RAM, d.storage || d.Storage, d.color || d.Color)}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono text-[11px] text-slate-500">
                              {fullImei ? (
                                <>
                                  <span>{fullImei.slice(0, -5)}</span>
                                  <span className="font-bold text-slate-900">{fullImei.slice(-5)}</span>
                                </>
                              ) : '—'}
                            </p>
                            <p className="text-xs font-bold text-[#171717] tabular-nums">
                              {formatCurrency(d.targetSellPrice)}
                            </p>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          );
        })()
      )}

      {/* Centered Smooth Device Details Modal */}
      {detailDev && (() => {
        const liveDev = allDbDevices.find((d) => d.id === detailDev.id) || detailDev;
        const st = getDisplayStatus(liveDev);
        const fullImei1 = liveDev.imei || liveDev.IMEI1 || '';
        const fullImei2 = liveDev.imei2 || liveDev.IMEI2 || '';
        const devBrand = normalizeBrandCase(liveDev.brand || liveDev.Brand);
        const cleanModel = formatCleanModelName(devBrand, liveDev.model || liveDev.Model);
        const devTitle = [devBrand, cleanModel !== '—' ? cleanModel : ''].filter(Boolean).join(' ') || 'Device Details';
        const devPnl = computeDevicePnl(liveDev);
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
            className="mc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/35 p-4 backdrop-blur-[2px] sm:p-6"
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
                    {formatConfiguration(liveDev.ram || liveDev.RAM, liveDev.storage || liveDev.Storage, liveDev.color || liveDev.Color)}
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
                {liveDev.status === DeviceStatus.IN_TRANSIT ? (
                  <span
                    className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800"
                    title="Locked while In Transit"
                  >
                    <Lock className="h-3.5 w-3.5" /> Locked (In Transit)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditDev(liveDev)}
                    className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDetailDev(null);
                    openLabelsFor([liveDev]);
                  }}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-[#EFEFEF] hover:text-[#171717]"
                >
                  <Tag className="h-3.5 w-3.5" /> Label
                </button>
                <button
                  type="button"
                  onClick={() => setSingleShareDevice(liveDev)}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-[#EFEFEF] hover:text-[#171717]"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
                {!isSeller && liveDev.status !== DeviceStatus.SOLD && liveDev.status !== DeviceStatus.IN_TRANSIT && branches.length > 1 && (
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
                                className="min-h-0 rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#171717]"
                              >
                                {copiedId === `drawer-1-${liveDev.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#171717]" />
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
                                className="min-h-0 rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#171717]"
                              >
                                {copiedId === `drawer-2-${liveDev.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#171717]" />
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
                      {!isSeller && rowItem('Purchase Cost', formatCurrency(liveDev.originalBuyPrice ?? liveDev.buyPrice ?? 0))}
                      {!isSeller && rowItem('Repair Cost', formatCurrency((liveDev.repairCost || 0) || (liveDev.lastApprovedRepairCost || 0)))}
                      {!isSeller &&
                        rowItem(
                          'New Buying Price (Total)',
                          <span className="font-bold text-slate-900">
                            {formatCurrency((Number(liveDev.buyPrice || 0) || 0) + (Number(liveDev.repairCost || 0) || 0))}
                          </span>
                        )}
                      {rowItem('Sell Price', <span className="font-semibold text-[#171717]">{formatCurrency(liveDev.targetSellPrice || 0)}</span>)}
                      {!isSeller &&
                        rowItem(
                          devPnl.isRealized ? 'Realized P&L' : 'Estimated P&L',
                          devPnl.value === null ? (
                            '—'
                          ) : (
                            <span className={`font-semibold ${devPnl.value > 0 ? 'text-[#234E29]' : devPnl.value < 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                              {formatSignedCurrency(devPnl.value)}
                            </span>
                          )
                        )}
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
                  {liveDev.salePhotoUrls && liveDev.salePhotoUrls.length > 0 && (
                    <PhotoGallerySection
                      label="Sale Handover Photos"
                      urls={liveDev.salePhotoUrls}
                      emptyMessage=""
                      onOpenLightbox={setLightbox}
                    />
                  )}
                  {(liveDev.shapathPdfUrl ||
                    liveDev.invoicePdfUrl ||
                    liveDev.sourceFileUrl ||
                    (liveDev.purchaseDocumentUrls?.length || 0) > 0 ||
                    (liveDev.saleDocumentUrls?.length || 0) > 0) && (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold text-slate-700">Cloud Documents &amp; PDFs</h4>
                      <div className="flex flex-wrap gap-2">
                        {liveDev.shapathPdfUrl && (
                          <a href={liveDev.shapathPdfUrl} target="_blank" rel="noreferrer" className="rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-[#134E35] underline">
                            Shapath Patra PDF
                          </a>
                        )}
                        {liveDev.invoicePdfUrl && (
                          <a href={liveDev.invoicePdfUrl} target="_blank" rel="noreferrer" className="rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-[#134E35] underline">
                            Sale Invoice PDF
                          </a>
                        )}
                        {liveDev.purchaseDocumentUrls?.map((u, i) => (
                          <a key={`pd-${i}`} href={u} target="_blank" rel="noreferrer" className="rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 underline">
                            Purchase Doc #{i + 1}
                          </a>
                        ))}
                        {liveDev.saleDocumentUrls?.map((u, i) => (
                          <a key={`sd-${i}`} href={u} target="_blank" rel="noreferrer" className="rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 underline">
                            Sale Doc #{i + 1}
                          </a>
                        ))}
                        {liveDev.sourceFileUrl && (
                          <a href={liveDev.sourceFileUrl} target="_blank" rel="noreferrer" className="rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 underline">
                            Bulk Import CSV/XLSX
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
                <Truck className="h-4 w-4 text-[#171717]" /> Transfer Stock
              </h3>
              <button type="button" onClick={() => setTransferDev(null)} aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            <p className="rounded-xl bg-[#EFEFEF] p-2.5 text-xs font-bold text-[#171717]">
              {transferDev.brand} {transferDev.model} ({transferDev.imei}) • Current: {branchName(transferDev.branchId)}
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTransferMode('direct')}
                className={`rounded-xl border px-3 py-2 ${transferMode === 'direct' ? 'border-[#171717] bg-[#EFEFEF] text-[#171717]' : 'border-slate-200'}`}
              >
                Direct Transfer
              </button>
              <button
                type="button"
                onClick={() => setTransferMode('shift')}
                className={`rounded-xl border px-3 py-2 ${transferMode === 'shift' ? 'border-[#171717] bg-[#EFEFEF] text-[#171717]' : 'border-slate-200'}`}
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
                className="rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white"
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
              {branches.map((b) => <option key={b.id} value={b.id}>{formatReadableLocation(b.id, b.name)}</option>)}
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
                  let skipped = 0;
                  for (const dev of selectedDevices) {
                    if (dev.status === DeviceStatus.IN_TRANSIT) {
                      skipped++;
                      continue;
                    }
                    if (dev.status !== DeviceStatus.SOLD && dev.branchId !== dest.id) {
                      await transferDeviceBranchDirect(dev, dest, transferNotes);
                      moved++;
                    }
                  }
                  setBulkTransferOpen(false);
                  setSelectedRowIds({});
                  showToast(
                    skipped > 0
                      ? `Transferred ${moved} device(s) to ${formatReadableLocation(dest.id, dest.name)} (skipped ${skipped} In Transit)`
                      : `Transferred ${moved} device(s) to ${formatReadableLocation(dest.id, dest.name)}`
                  );
                }}
                className="rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white"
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
