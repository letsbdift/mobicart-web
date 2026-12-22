import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  History,
  Package,
  Printer,
  Search,
  Share2,
  Tag,
  Truck,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import type { StockTabKey } from '../App';
import { DeviceStatus, PhoneDevice } from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';
import { exportReadyStockXlsx, exportStockStandardCsv } from '../services/exporters';
import { formatStockStatusLabel } from '../data/standardStockSchema';
import { BarcodeSvg } from '../components/BarcodeWidgets';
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

  // Single live search bar (searches IMEI 1, IMEI 2, brand, model, color, seller, location, notes)
  const [searchQuery, setSearchQuery] = useState('');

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

  // Filtered table records (single instant search across IMEI 1, IMEI 2 & key fields)
  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\s+/g, '');
    if (!q) return allDbDevices;

    return allDbDevices.filter((d) => {
      const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '').toLowerCase();
      const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\s+/g, '').toLowerCase();
      if (qDigits && (i1.includes(qDigits) || i2.includes(qDigits))) return true;

      const hay = [
        d.brand || d.Brand,
        d.model || d.Model,
        d.ram || d.RAM,
        d.storage || d.Storage,
        d.color || d.Color,
        d.grade || d.Grade,
        formatStockStatusLabel(d.status, d.readyToSell),
        d.customerName || d.SellerName,
        d.customerPhone || d.SellerPhone,
        d.companyWarranty || d.CompanyWarranty,
        d.notes || d.Notes,
        resolveLocation(d)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allDbDevices, searchQuery, branchName]);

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

  // Clean, precise 18-column table matching real DB fields accurately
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
            className="inline-flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center"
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
      },
      {
        id: 'IMEI1',
        label: 'IMEI 1',
        sortValue: (d) => d.imei || d.IMEI1 || '',
        render: (d) => <span className="font-mono text-[11px] font-semibold tracking-tight">{d.imei || d.IMEI1 || '—'}</span>
      },
      {
        id: 'IMEI2',
        label: 'IMEI 2',
        sortValue: (d) => d.imei2 || d.IMEI2 || '',
        render: (d) => <span className="font-mono text-[11px] tracking-tight text-slate-600">{d.imei2 || d.IMEI2 || '—'}</span>
      },
      {
        id: 'DefaultLocation',
        label: 'Location',
        sortValue: (d) => resolveLocation(d),
        render: (d) => (
          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#134E35]">
            {resolveLocation(d)}
          </span>
        )
      },
      {
        id: 'Brand',
        label: 'Brand',
        sortValue: (d) => d.brand || d.Brand || '',
        render: (d) => <span className="font-semibold text-slate-900">{d.brand || d.Brand || '—'}</span>
      },
      {
        id: 'Model',
        label: 'Model',
        sortValue: (d) => d.model || d.Model || '',
        render: (d) => <span className="font-bold text-slate-900">{d.model || d.Model || '—'}</span>
      },
      {
        id: 'RAM',
        label: 'RAM',
        sortValue: (d) => d.ram || d.RAM || '',
        render: (d) => d.ram || d.RAM || '—'
      },
      {
        id: 'Storage',
        label: 'Storage',
        sortValue: (d) => d.storage || d.Storage || '',
        render: (d) => d.storage || d.Storage || '—'
      },
      {
        id: 'Color',
        label: 'Color',
        sortValue: (d) => d.color || d.Color || '',
        render: (d) => d.color || d.Color || '—'
      },
      {
        id: 'Grade',
        label: 'Grade',
        sortValue: (d) => d.grade || d.Grade || '',
        render: (d) => {
          const g = d.grade || d.Grade;
          return g ? (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">{g}</span>
          ) : (
            '—'
          );
        }
      },
      {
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
          return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${cls}`}>{label}</span>;
        }
      }
    ];

    if (!isSeller) {
      cols.push({
        id: 'BuyingPrice',
        label: 'Buy Price',
        align: 'right',
        sortValue: (d) => Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0,
        render: (d) => {
          const val = Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0;
          return <span className="tabular-nums">{val > 0 ? formatCurrency(val) : '—'}</span>;
        }
      });
    }

    cols.push(
      {
        id: 'SellingPrice',
        label: 'Sell Price',
        align: 'right',
        sortValue: (d) => Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0,
        render: (d) => {
          const val = Number(d.targetSellPrice ?? d.SellingPrice ?? 0) || 0;
          return (
            <span className="font-extrabold tabular-nums text-[#134E35]">
              {val > 0 ? formatCurrency(val) : '—'}
            </span>
          );
        }
      },
      {
        id: 'WholesalePrice',
        label: 'Wholesale',
        align: 'right',
        sortValue: (d) => Number(d.wholesalePrice ?? d.WholesalePrice ?? 0) || 0,
        render: (d) => {
          const val = Number(d.wholesalePrice ?? d.WholesalePrice ?? 0) || 0;
          return <span className="tabular-nums text-slate-700">{val > 0 ? formatCurrency(val) : '—'}</span>;
        }
      },
      {
        id: 'BatteryHealthPercent',
        label: 'Battery',
        align: 'center',
        sortValue: (d) => {
          const b = d.batteryHealthPercent ?? (d.BatteryHealthPercent !== '' && d.BatteryHealthPercent != null ? Number(d.BatteryHealthPercent) : null);
          return b ?? -1;
        },
        render: (d) => {
          const b = d.batteryHealthPercent ?? (d.BatteryHealthPercent !== '' && d.BatteryHealthPercent != null ? Number(d.BatteryHealthPercent) : null);
          return b != null && !Number.isNaN(b) ? `${b}%` : '—';
        }
      },
      {
        id: 'CompanyWarranty',
        label: 'Warranty',
        sortValue: (d) => d.companyWarranty || d.CompanyWarranty || '',
        render: (d) => d.companyWarranty || d.CompanyWarranty || '—'
      },
      {
        id: 'SellerName',
        label: 'Seller',
        sortValue: (d) => d.customerName || d.SellerName || '',
        render: (d) => d.customerName || d.SellerName || '—'
      },
      {
        id: 'SellerPhone',
        label: 'Phone',
        sortValue: (d) => d.customerPhone || d.SellerPhone || '',
        render: (d) => <span className="font-mono text-[11px]">{d.customerPhone || d.SellerPhone || '—'}</span>
      },
      {
        id: 'Notes',
        label: 'Notes',
        sortValue: (d) => d.notes || d.Notes || '',
        render: (d) => {
          const n = d.notes || d.Notes || '';
          return (
            <span className="block max-w-[160px] truncate text-slate-600" title={n}>
              {n || '—'}
            </span>
          );
        }
      },
      {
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
      }
    );

    return cols;
  }, [selectedRowIds, isSeller, branchName, branches]);

  const labelPreviewWidthPx = labelSize === '38x25' ? 210 : 275;
  const labelPreviewHeightPx = 138;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <Package className="h-5 w-5 text-[#134E35]" /> Stock &amp; Labels
          </h1>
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

      {/* Two Main Tabs (no numbers) */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMainTab('overview')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            mainTab === 'overview' ? 'bg-[#134E35] text-white shadow-sm' : 'bg-white text-slate-700 shadow-sm hover:bg-slate-50'
          }`}
        >
          <Package className="h-4 w-4" /> Stock Overview
        </button>
        <button
          type="button"
          onClick={() => setMainTab('labels')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
            mainTab === 'labels' ? 'bg-[#134E35] text-white shadow-sm' : 'bg-white text-slate-700 shadow-sm hover:bg-slate-50'
          }`}
        >
          <Tag className="h-4 w-4" /> Label Studio
        </button>
      </div>

      {mainTab === 'overview' ? (
        <div className="space-y-3">
          {/* Single clean search bar */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by IMEI 1, IMEI 2, brand, model, or seller..."
              className="w-full rounded-xl border border-emerald-200 bg-white py-2.5 pl-10 pr-10 text-sm font-medium shadow-sm focus:border-[#134E35] focus:outline-none focus:ring-1 focus:ring-[#134E35]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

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
