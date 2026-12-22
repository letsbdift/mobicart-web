import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Download, FileSpreadsheet, FileText, Package, Printer, QrCode, Share2, Truck, X } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import type { StockTabKey } from '../App';
import { DeviceGrade, DeviceStatus, PhoneDevice } from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';
import { exportReadyStockXlsx, exportStockStandardCsv } from '../services/exporters';
import { BarcodeSvg } from '../components/BarcodeWidgets';
import { DeviceDataTable, TableColumn } from '../components/DeviceDataTable';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { BulkDealerShareModal, SingleCustomerSharePreviewModal } from '../components/StockShareAndWhatsAppModals';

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
    stockAudits,
    shopConfig,
    isSeller,
    isAdmin,
    branchName,
    updateDeviceRecord,
    completeDeviceRepair,
    initiateStockShift,
    transferDeviceBranchDirect,
    saveStockAuditReport,
    receiveStockShift,
    showToast
  } = useMobiCart();

  const [tab, setTab] = useState<StockTabKey>(initialTab);
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [floorFilter, setFloorFilter] = useState<'All' | 'Ready' | 'Not Ready'>('All');
  const [agingOnly, setAgingOnly] = useState(false);

  // Ready Stock Single & Bulk Share state
  const [selectedShareIds, setSelectedShareIds] = useState<Record<string, boolean>>({});
  const [singleShareDevice, setSingleShareDevice] = useState<PhoneDevice | null>(null);
  const [bulkShareList, setBulkShareList] = useState<PhoneDevice[] | null>(null);

  // Stock Audit state
  const [auditImeiInput, setAuditImeiInput] = useState('');
  const [scannedImeis, setScannedImeis] = useState<string[]>([]);

  // Direct IMEI Transfer Modal state
  const [imeiTransferOpen, setImeiTransferOpen] = useState(false);
  const [xferImeiQuery, setXferImeiQuery] = useState('');
  const [xferDestBranchId, setXferDestBranchId] = useState('');
  const [xferNotes, setXferNotes] = useState('');

  const [detailDev, setDetailDev] = useState<PhoneDevice | null>(null);
  const [repairDev, setRepairDev] = useState<PhoneDevice | null>(null);
  const [repairCostInput, setRepairCostInput] = useState('0');
  const [repairReadyCheck, setRepairReadyCheck] = useState(true);
  const [repairNotesInput, setRepairNotesInput] = useState('');
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [shiftDev, setShiftDev] = useState<PhoneDevice | null>(null);
  const [toBranchId, setToBranchId] = useState('');
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');

  // Barcode Studio
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [showPriceBadge, setShowPriceBadge] = useState(true);
  const [showLotBadge, setShowLotBadge] = useState(true);
  const [showCondBadge, setShowCondBadge] = useState(true);

  const activeDevices = useMemo(() => devices.filter((d) => d.status !== DeviceStatus.SOLD), [devices]);
  const masterDevices = useMemo(
    () => (tab === 'overall' && isAdmin && rawDevicesForAdmin.length ? rawDevicesForAdmin : activeDevices),
    [tab, isAdmin, rawDevicesForAdmin, activeDevices]
  );

  const filtered = useMemo(() => {
    const thirtyMs = 30 * 86400000;
    const sourceList = tab === 'overall' ? masterDevices : activeDevices;
    return sourceList.filter((d) => {
      if (tab === 'ready' && !(d.status === DeviceStatus.IN_STOCK && (d.readyToSell || d.diagnosticPassed))) return false;
      if (tab === 'floor') {
        const isReady = d.status === DeviceStatus.IN_STOCK && (d.readyToSell || d.diagnosticPassed);
        if (floorFilter === 'Ready' && !isReady) return false;
        if (floorFilter === 'Not Ready' && isReady) return false;
      }
      if (gradeFilter !== 'All' && d.grade !== gradeFilter) return false;
      if (tab === 'overall' && statusFilter !== 'All' && d.status !== statusFilter) return false;
      if (agingOnly && Date.now() - (d.purchasedAt || Date.now()) < thirtyMs) return false;
      if (search && !`${d.brand} ${d.model} ${d.imei}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [activeDevices, masterDevices, tab, gradeFilter, statusFilter, floorFilter, agingOnly, search]);

  const selectedShareDevices = useMemo(
    () => filtered.filter((d) => Boolean(selectedShareIds[d.id])),
    [filtered, selectedShareIds]
  );

  const labelItems = activeDevices.filter((d) => selectedIds[d.id]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header + Share Stock beside Ready to Sell Stock */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <Package className="h-5 w-5 text-[#134E35]" />
            {tab === 'ready'
              ? `Ready to Sell & Share (${filtered.length})`
              : tab === 'floor'
                ? `Shop Floor Stock (${filtered.length})`
                : tab === 'grading'
                  ? `Dealer Phone Grading (${filtered.length})`
                  : tab === 'audit'
                    ? 'Stock Audit'
                    : tab === 'labels'
                      ? 'Barcode & SKU Label Studio'
                      : tab === 'shifts'
                        ? 'Multi-Location Stock Shifts'
                        : `Inventory Management (${filtered.length})`}
          </h1>
          <p className="text-xs text-slate-500">IMEI, Model, Storage, RAM, Selling Price &amp; Guardrails</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'overall' && !isSeller && branches.length > 1 && (
            <button
              onClick={() => {
                setXferImeiQuery('');
                setXferNotes('');
                setImeiTransferOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white"
            >
              <ArrowRightLeft className="h-4 w-4" /> Transfer by IMEI
            </button>
          )}
          <button
            onClick={() =>
              exportStockStandardCsv(
                selectedShareDevices.length > 0 ? selectedShareDevices : filtered,
                undefined,
                branchName
              )
            }
            className="flex items-center gap-1.5 rounded-xl border border-[#134E35] bg-white px-3 py-2 text-xs font-bold text-[#134E35] hover:bg-emerald-50"
          >
            <Download className="h-4 w-4" /> CSV (.csv)
          </button>
          <button
            onClick={() => exportReadyStockXlsx(selectedShareDevices.length > 0 ? selectedShareDevices : filtered)}
            className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-3 py-2 text-xs font-bold text-white"
          >
            <FileSpreadsheet className="h-4 w-4" /> Excel (.xlsx)
          </button>
          <button
            onClick={() => {
              const target = tab === 'ready' && selectedShareDevices.length > 0 ? selectedShareDevices : filtered;
              if (target.length === 0) {
                showToast('No devices available to share.');
                return;
              }
              setBulkShareList(target);
            }}
            className="flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-3 py-2 text-xs font-bold text-[#134E35]"
          >
            <FileText className="h-4 w-4" /> {selectedShareDevices.length > 0 ? `Share Selected (${selectedShareDevices.length})` : 'Share Stock'}
          </button>
          <button
            onClick={() => {
              const target = tab === 'ready' && selectedShareDevices.length > 0 ? selectedShareDevices : filtered;
              if (target.length === 0) {
                showToast('No devices available to share.');
                return;
              }
              setBulkShareList(target);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-900"
          >
            <Share2 className="h-4 w-4" /> WhatsApp Catalog
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'ready', label: 'Ready to Sell & Share' },
          { key: 'floor', label: 'Shop Floor Stock' },
          { key: 'overall', label: 'Inventory Management' },
          ...(!isSeller ? [{ key: 'grading', label: 'Dealer Phone Grading' }] : []),
          ...(!isSeller ? [{ key: 'audit', label: 'Stock Audit' }] : []),
          { key: 'labels', label: 'Barcode Label Studio' },
          { key: 'shifts', label: `Stock Shifts (${stockTransfers.filter((s) => s.status === 'in_transit').length} In Transit)` }
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as typeof tab)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold ${tab === t.key ? 'bg-[#134E35] text-white' : 'bg-white text-slate-600 shadow-sm'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'audit' ? (() => {
        const auditBranchId = selectedBranchId === 'ALL' ? (branches[0]?.id || 'branch-kora') : selectedBranchId;
        const expectedDevices = activeDevices.filter((d) => d.branchId === auditBranchId);
        const expectedSet = new Set(expectedDevices.map((d) => d.imei));
        const matched = scannedImeis.filter((i) => expectedSet.has(i));
        const missing = expectedDevices.filter((d) => !scannedImeis.includes(d.imei));
        const unrecorded = scannedImeis.filter((i) => !expectedSet.has(i));

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-4 shadow-sm">
              <QrCode className="h-4 w-4 text-[#134E35]" />
              <input
                value={auditImeiInput}
                onChange={(e) => setAuditImeiInput(e.target.value.replace(/\D/g, '').slice(0, 15))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && auditImeiInput.length >= 6) {
                    if (!scannedImeis.includes(auditImeiInput)) setScannedImeis([...scannedImeis, auditImeiInput]);
                    setAuditImeiInput('');
                  }
                }}
                placeholder="Scan or enter shelf IMEI (Press Enter to add)..."
                className="flex-1 rounded-xl border px-3 py-2 text-xs"
              />
              <button
                onClick={() => {
                  if (auditImeiInput.length < 6) return;
                  if (!scannedImeis.includes(auditImeiInput)) setScannedImeis([...scannedImeis, auditImeiInput]);
                  setAuditImeiInput('');
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white whitespace-nowrap"
              >
                Add Scanned
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs text-slate-500">Matched</p>
                <p className="text-xl font-extrabold tabular-nums text-emerald-700">{matched.length}/{expectedDevices.length}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs text-slate-500">Missing</p>
                <p className="text-xl font-extrabold tabular-nums text-amber-600">{missing.length}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs text-slate-500">Unrecorded</p>
                <p className="text-xl font-extrabold tabular-nums text-rose-600">{unrecorded.length}</p>
              </div>
            </div>

            {missing.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-amber-700">Missing from Shelf Scan ({missing.length})</p>
                <DeviceDataTable
                  items={missing}
                  rowKey={(d) => d.id}
                  columns={[
                    { id: 'name', label: 'Device Name', sortValue: (d) => `${d.brand} ${d.model}`, render: (d) => <span className="font-bold">{d.brand} {d.model} ({d.storage})</span> },
                    { id: 'imei', label: 'IMEI / Serial', sortValue: (d) => d.imei, render: (d) => d.imei },
                    { id: 'status', label: 'Status', render: (d) => d.status },
                    {
                      id: 'action',
                      label: 'Action',
                      align: 'right',
                      render: (d) => (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!scannedImeis.includes(d.imei)) setScannedImeis([...scannedImeis, d.imei]);
                          }}
                          className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-bold text-[#134E35] hover:bg-emerald-50"
                        >
                          Mark Scanned
                        </button>
                      )
                    }
                  ]}
                />
              </div>
            )}

            {matched.length > 0 && (() => {
              const matchedDevices = expectedDevices.filter((d) => scannedImeis.includes(d.imei));
              return (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-emerald-700">Matched Shelf Devices ({matchedDevices.length})</p>
                  <DeviceDataTable
                    items={matchedDevices}
                    rowKey={(d) => d.id}
                    columns={[
                      { id: 'name', label: 'Device Name', sortValue: (d) => `${d.brand} ${d.model}`, render: (d) => <span className="font-bold">{d.brand} {d.model} ({d.storage})</span> },
                      { id: 'imei', label: 'IMEI / Serial', sortValue: (d) => d.imei, render: (d) => d.imei },
                      { id: 'grade', label: 'Grade', render: (d) => d.grade },
                      { id: 'status', label: 'Status', render: () => <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Matched</span> }
                    ]}
                  />
                </div>
              );
            })()}

            {unrecorded.length > 0 && (
              <div className="space-y-1 rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs font-extrabold text-rose-700">Unrecorded / Wrong Branch IMEIs ({unrecorded.length})</p>
                <p className="text-xs text-slate-600">{unrecorded.join(', ')}</p>
              </div>
            )}

            <button
              onClick={() => saveStockAuditReport(auditBranchId, matched.length, missing.map((m) => m.imei), unrecorded, expectedDevices.length)}
              className="w-full rounded-xl bg-[#134E35] py-3 text-sm font-bold text-white"
            >
              Save Audit Report ({branchName(auditBranchId)})
            </button>

            {stockAudits.length > 0 && (
              <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs font-extrabold text-slate-800">Recent Audits</p>
                {stockAudits.slice(0, 5).map((a) => (
                  <div key={a.id} className="flex items-center justify-between text-xs border-b pb-1.5">
                    <span>{a.branchName} • {a.auditedBy}</span>
                    <span className="font-bold text-[#134E35]">{a.matchedCount}/{a.totalExpected}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })() : tab === 'labels' ? (
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
              <button onClick={() => setSelectedIds(Object.fromEntries(activeDevices.map((d) => [d.id, true])))} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-[#134E35]">
                Select All ({activeDevices.length})
              </button>
              <button onClick={() => setSelectedIds({})} className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-700">
                Clear All
              </button>
              <label className="flex items-center gap-1"><input type="checkbox" checked={showPriceBadge} onChange={(e) => setShowPriceBadge(e.target.checked)} /> Price</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={showLotBadge} onChange={(e) => setShowLotBadge(e.target.checked)} /> Lot ID</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={showCondBadge} onChange={(e) => setShowCondBadge(e.target.checked)} /> Grade</label>
            </div>
            <button
              onClick={() => {
                if (labelItems.length === 0) {
                  showToast('Select at least 1 item before printing labels.');
                  return;
                }
                window.print();
              }}
              className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
            >
              <Printer className="h-4 w-4" /> Print {labelItems.length} Label(s)
            </button>
          </div>

          <div className="no-print grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {activeDevices.map((d) => (
              <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={Boolean(selectedIds[d.id])}
                  onChange={(e) => setSelectedIds({ ...selectedIds, [d.id]: e.target.checked })}
                />
                <span className="font-bold">{d.brand} {d.model}</span>
                <span className="ml-auto text-slate-500">{d.imei.slice(-6)}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {labelItems.map((d) => (
              <div key={d.id} className="rounded-xl border border-slate-300 bg-white p-3 text-center">
                <p className="text-xs font-extrabold">{d.brand} {d.model} ({d.ram}/{d.storage})</p>
                <div className="my-1 flex justify-center">
                  <BarcodeSvg value={d.imei} />
                </div>
                <div className="flex justify-center gap-2 text-[10px] font-bold">
                  {showPriceBadge && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-900">{formatCurrency(d.targetSellPrice)}</span>}
                  {showCondBadge && <span className="rounded bg-slate-100 px-1.5 py-0.5">{d.grade}</span>}
                  {showLotBadge && d.lotId && <span className="rounded bg-amber-100 px-1.5 py-0.5">{d.lotId}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'shifts' ? (
        <div className="space-y-3">
          {stockTransfers.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <div>
                <p className="text-xs font-extrabold text-[#134E35]">{s.shiftNumber || s.id} • {s.status || 'in_transit'}</p>
                <p className="text-sm font-bold">{s.deviceTitle} (IMEI: {s.imei})</p>
                <p className="text-xs text-slate-500">{s.fromBranchName} → {s.toBranchName} • Carrier: {s.carrierName || '-'} ({s.trackingCode || '-'})</p>
              </div>
              {s.status === 'in_transit' && (
                <div className="flex gap-2">
                  <button onClick={() => receiveStockShift(s, false)} className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
                    Confirm Received
                  </button>
                  <button
                    onClick={() => receiveStockShift(s, true, 'Logged discrepancy on arrival')}
                    className="rounded-xl border border-rose-300 px-3 py-1.5 text-xs font-bold text-rose-700"
                  >
                    Flag Discrepancy
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-sm">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search IMEI, brand, model..." className="flex-1 rounded-xl border px-3 py-2 text-xs" />
            <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} className="rounded-xl border px-2.5 py-2 text-xs">
              <option value="All">All Grades</option>
              {Object.values(DeviceGrade).map((g) => <option key={g}>{g}</option>)}
            </select>
            {tab === 'floor' && (
              <select value={floorFilter} onChange={(e) => setFloorFilter(e.target.value as 'All' | 'Ready' | 'Not Ready')} className="rounded-xl border px-2.5 py-2 text-xs">
                <option value="All">Ready + Not Ready</option>
                <option value="Ready">Ready Only</option>
                <option value="Not Ready">Not Ready (Repair/Hold)</option>
              </select>
            )}
            {tab === 'overall' && (
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border px-2.5 py-2 text-xs">
                <option value="All">All Statuses</option>
                {Object.values(DeviceStatus).map((s) => <option key={s}>{s}</option>)}
              </select>
            )}
            <label className="flex items-center gap-1.5 text-xs font-semibold">
              <input type="checkbox" checked={agingOnly} onChange={(e) => setAgingOnly(e.target.checked)} /> 30+ Days Aging
            </label>
          </div>

          {tab === 'ready' && filtered.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs">
              <span className="font-bold text-emerald-950">
                {selectedShareDevices.length > 0
                  ? `${selectedShareDevices.length} of ${filtered.length} ready device(s) selected for Dealer Share`
                  : 'Select checkboxes to build a bulk Dealer Share list, or click Share on any device for a single-customer quote'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedShareIds(Object.fromEntries(filtered.map((d) => [d.id, true])))}
                  className="rounded-lg bg-white px-3 py-1.5 font-bold text-[#134E35] ring-1 ring-emerald-300"
                >
                  Select All ({filtered.length})
                </button>
                {selectedShareDevices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedShareIds({})}
                    className="rounded-lg bg-white px-3 py-1.5 font-bold text-slate-700 ring-1 ring-slate-300"
                  >
                    Clear Selection
                  </button>
                )}
              </div>
            </div>
          )}

          <DeviceDataTable
            items={filtered}
            rowKey={(d) => d.id}
            defaultSortId="date"
            onRowClick={(dev) => setDetailDev(dev)}
            columns={([
              ...(tab === 'ready'
                ? [{
                    id: 'select',
                    label: 'Select',
                    align: 'center' as const,
                    render: (d: PhoneDevice) => (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedShareIds((prev) => ({ ...prev, [d.id]: !prev[d.id] }));
                        }}
                        className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(selectedShareIds[d.id])}
                          onChange={(e) => setSelectedShareIds((prev) => ({ ...prev, [d.id]: e.target.checked }))}
                          aria-label={`Select ${d.brand} ${d.model}`}
                          className="h-4 w-4 accent-[#134E35]"
                        />
                      </div>
                    )
                  }]
                : []),
              { id: 'name', label: 'Device Name', sortValue: (d) => `${d.brand} ${d.model}`, render: (d) => <span className="font-bold">{d.brand} {d.model}</span> },
              { id: 'brand', label: 'Brand', sortValue: (d) => d.brand, render: (d) => d.brand },
              { id: 'model', label: 'Model', sortValue: (d) => d.model, render: (d) => d.model },
              { id: 'imei', label: 'IMEI / Serial', sortValue: (d) => d.imei, render: (d) => d.imei },
              { id: 'specs', label: 'RAM / Storage', render: (d) => `${d.ram}/${d.storage}` },
              {
                id: 'grade',
                label: 'Grade',
                sortValue: (d) => d.grade,
                render: (d) =>
                  tab === 'grading' && !isSeller ? (
                    <div onClick={(e) => e.stopPropagation()}>
                      <select
                        value={d.grade}
                        onChange={async (e) => {
                          await updateDeviceRecord({ ...d, grade: e.target.value });
                          showToast(`Updated ${d.model} grade to ${e.target.value}`);
                        }}
                        className="rounded-lg border bg-white px-2 py-1 text-[11px] font-bold text-emerald-900"
                      >
                        {Object.values(DeviceGrade).map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">{d.grade}</span>
                  )
              },
              ...(!isSeller && tab !== 'ready'
                ? [{ id: 'cost', label: 'Purchase+Repair', align: 'right' as const, sortValue: (d: PhoneDevice) => (d.buyPrice || 0) + (d.repairCost || 0), render: (d: PhoneDevice) => formatCurrency((d.buyPrice || 0) + (d.repairCost || 0)) }]
                : []),
              { id: 'sell', label: 'Selling Price', align: 'right', sortValue: (d) => d.targetSellPrice || 0, render: (d) => <span className="font-extrabold text-[#134E35]">{formatCurrency(d.targetSellPrice)}</span> },
              {
                id: 'status',
                label: 'Status',
                sortValue: (d) => d.status,
                render: (d) => {
                  const isAging = Date.now() - (d.purchasedAt || Date.now()) >= 30 * 86400000;
                  return (
                    <span className="inline-flex items-center gap-1">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800">{d.status}</span>
                      {isAging && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">30+d</span>}
                    </span>
                  );
                }
              },
              { id: 'branch', label: 'Branch', sortValue: (d) => branchName(d.branchId), render: (d) => branchName(d.branchId) },
              { id: 'date', label: 'Date', sortValue: (d) => d.purchasedAt || 0, render: (d) => formatDate(d.purchasedAt) },
              {
                id: 'actions',
                label: 'Actions',
                align: 'right',
                render: (dev) => (
                  <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {tab === 'ready' && (
                      <button
                        type="button"
                        onClick={() => setSingleShareDevice(dev)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-[#134E35] ring-1 ring-emerald-200 hover:bg-emerald-100"
                      >
                        <Share2 className="h-3.5 w-3.5" /> Share
                      </button>
                    )}
                    {dev.status === DeviceStatus.IN_REPAIR && !isSeller && (
                      <button
                        onClick={() => {
                          setRepairDev(dev);
                          setRepairCostInput('0');
                          setRepairReadyCheck(true);
                          setRepairNotesInput('');
                        }}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        Repair Done
                      </button>
                    )}
                    <button onClick={() => setDetailDev(dev)} className="rounded-lg border px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-50">
                      View
                    </button>
                    {!isSeller && dev.status !== DeviceStatus.SOLD && branches.length > 1 && (
                      <button
                        onClick={() => {
                          setShiftDev(dev);
                          setToBranchId(branches.find((b) => b.id !== dev.branchId)?.id || '');
                        }}
                        title="Shift / Transfer"
                        className="rounded-lg bg-emerald-50 p-1.5 text-[#134E35]"
                      >
                        <Truck className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )
              }
            ] as TableColumn<PhoneDevice>[])}
          />

          {tab === 'ready' && selectedShareDevices.length > 0 && (
            <div className="sticky bottom-16 lg:bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-3.5 text-white shadow-2xl">
              <div>
                <p className="text-sm font-extrabold">{selectedShareDevices.length} Device(s) Selected</p>
                <p className="text-[11px] text-slate-300">Ready to export Dealer Distribution PDF, Excel, or WhatsApp</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedShareIds({})}
                  className="rounded-xl border border-slate-600 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setBulkShareList(selectedShareDevices)}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  <Share2 className="h-4 w-4" /> Share Selected ({selectedShareDevices.length})
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Purchase Details & Photos Modal (Read-Only Inspection) */}
      {detailDev && (() => {
        const liveDev = devices.find((d) => d.id === detailDev.id) || detailDev;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
              <div className="mb-3 flex items-center justify-between border-b pb-2">
                <div>
                  <h3 className="font-extrabold text-slate-900">{liveDev.brand} {liveDev.model} — Inspection Details</h3>
                  <p className="text-[11px] text-slate-500">Read-Only View • Tap any photograph to inspect full-screen</p>
                </div>
                <button onClick={() => setDetailDev(null)} aria-label="Close"><X className="h-5 w-5" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <p><strong>IMEI:</strong> {liveDev.imei} | <strong>Specs:</strong> {liveDev.ram}/{liveDev.storage} • {liveDev.color} | <strong>Location:</strong> {branchName(liveDev.branchId)}</p>
                <p><strong>Purchase Date:</strong> {formatDate(liveDev.purchasedAt)} | <strong>Seller:</strong> {liveDev.customerName} ({liveDev.customerPhone})</p>
                <p>
                  <strong>Battery Health:</strong> {liveDev.batteryHealthPercent != null ? `${liveDev.batteryHealthPercent}%` : 'Not shown'} |{' '}
                  <strong>Company Warranty:</strong> {liveDev.companyWarranty || 'None'}
                </p>
                {liveDev.conditionChecklist && Object.keys(liveDev.conditionChecklist).length > 0 && (
                  <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
                    <strong>Condition Checked:</strong>{' '}
                    {Object.entries(liveDev.conditionChecklist)
                      .filter(([, ok]) => ok)
                      .map(([k]) => k)
                      .join(', ') || 'None checked'}
                  </p>
                )}
                {!isSeller && <p><strong>Buy Cost:</strong> {formatCurrency(liveDev.buyPrice)} | <strong>Repair Cost:</strong> {formatCurrency(liveDev.repairCost)}</p>}

                <PhotoGallerySection
                  label="Mobile Photographs"
                  urls={liveDev.devicePhotoUrls}
                  emptyMessage="No mobile photographs saved for this device."
                  onOpenLightbox={setLightbox}
                />
                <PhotoGallerySection
                  label="KYC / ID Proof Photos"
                  urls={liveDev.kycImageUrls}
                  emptyMessage="No KYC ID proof photos saved."
                  onOpenLightbox={setLightbox}
                />
                {liveDev.sellerSignatureUrl && (
                  <PhotoGallerySection
                    label="Digital Signature"
                    urls={[liveDev.sellerSignatureUrl]}
                    emptyMessage=""
                    onOpenLightbox={setLightbox}
                  />
                )}

                {isAdmin && (
                  <div className="mt-3 flex items-center gap-2 border-t pt-3">
                    <label className="text-xs font-bold">Admin Min Sell Price (₹):</label>
                    <input
                      defaultValue={liveDev.minSellingPrice}
                      onBlur={(e) => updateDeviceRecord({ ...liveDev, minSellingPrice: Number(e.target.value) || 0 })}
                      type="number"
                      className="w-32 rounded-lg border px-2 py-1 text-xs"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}

      {/* Complete Repair -> In Stock Modal */}
      {repairDev && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Complete Repair → In Stock</h3>
              <button onClick={() => setRepairDev(null)} aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            <p className="text-xs font-semibold text-slate-700">
              {repairDev.brand} {repairDev.model} • IMEI {repairDev.imei}
            </p>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Additional Repair Cost (₹)</label>
              <input
                type="number"
                min="0"
                value={repairCostInput}
                onChange={(e) => setRepairCostInput(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold"
              />
              <p className="text-[11px] font-semibold text-slate-600">
                Prior Repair: {formatCurrency(repairDev.repairCost || 0)} • New Total Cost:{' '}
                {formatCurrency((repairDev.buyPrice || 0) + (repairDev.repairCost || 0) + Math.max(0, Number(repairCostInput) || 0))}
              </p>
            </div>
            <label className="flex items-center gap-2 rounded-xl bg-emerald-50 p-2.5 text-xs font-bold text-emerald-950">
              <input type="checkbox" checked={repairReadyCheck} onChange={(e) => setRepairReadyCheck(e.target.checked)} />
              Mark Ready for Sale immediately
            </label>
            <input
              value={repairNotesInput}
              onChange={(e) => setRepairNotesInput(e.target.value)}
              placeholder="Repair notes (optional)"
              className="w-full rounded-xl border px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setRepairDev(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">Cancel</button>
              <button
                onClick={async () => {
                  const cost = Number(repairCostInput);
                  if (Number.isNaN(cost) || cost < 0) {
                    showToast('Repair cost must be 0 or greater.');
                    return;
                  }
                  await completeDeviceRepair(repairDev, cost, repairReadyCheck, repairNotesInput);
                  setRepairDev(null);
                  showToast(repairReadyCheck ? 'Moved to In Stock & Ready to Sell!' : 'Moved to In Stock!');
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2.5 text-xs font-bold text-white"
              >
                Move to In Stock
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct Transfer by IMEI Modal */}
      {imeiTransferOpen && (() => {
        const transferable = activeDevices;
        const matchedDev = xferImeiQuery.trim()
          ? transferable.find((d) => d.imei.includes(xferImeiQuery.trim()))
          : transferable[0];
        const destOptions = branches.filter((b) => b.id !== matchedDev?.branchId);
        const destId = destOptions.some((b) => b.id === xferDestBranchId) ? xferDestBranchId : (destOptions[0]?.id || '');

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900">Transfer by IMEI</h3>
                <button onClick={() => setImeiTransferOpen(false)} aria-label="Close"><X className="h-5 w-5" /></button>
              </div>
              <input
                value={xferImeiQuery}
                onChange={(e) => setXferImeiQuery(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="Enter / scan IMEI to select device..."
                className="w-full rounded-xl border px-3 py-2 text-xs font-semibold"
              />
              {matchedDev ? (
                <>
                  <p className="rounded-xl bg-emerald-50 p-2.5 text-xs font-bold text-emerald-950">
                    {matchedDev.brand} {matchedDev.model} ({matchedDev.imei}) • Current: {branchName(matchedDev.branchId)}
                  </p>
                  <select
                    value={destId}
                    onChange={(e) => setXferDestBranchId(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2 text-xs font-semibold"
                  >
                    {destOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <input
                    value={xferNotes}
                    onChange={(e) => setXferNotes(e.target.value)}
                    placeholder="Transfer notes (optional)"
                    className="w-full rounded-xl border px-3 py-2 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button onClick={() => setImeiTransferOpen(false)} className="rounded-xl border px-4 py-2 text-xs font-bold">Cancel</button>
                    <button
                      disabled={!destId}
                      onClick={async () => {
                        const dest = branches.find((b) => b.id === destId);
                        if (!dest) return;
                        await transferDeviceBranchDirect(matchedDev, dest, xferNotes);
                        setImeiTransferOpen(false);
                        showToast(`Transferred ${matchedDev.model} to ${dest.name}`);
                      }}
                      className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
                    >
                      Confirm Transfer
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-rose-600">No active device matched that IMEI.</p>
              )}
            </div>
          </div>
        );
      })()}

      {/* Stock Shift Modal */}
      {shiftDev && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="font-bold">Initiate Stock Shift ({shiftDev.brand} {shiftDev.model})</h3>
            <select value={toBranchId} onChange={(e) => setToBranchId(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm">
              {branches.filter((b) => b.id !== shiftDev.branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Carrier / Courier" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking #" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShiftDev(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">Cancel</button>
              <button
                onClick={async () => {
                  const dest = branches.find((b) => b.id === toBranchId);
                  if (!dest) return;
                  await initiateStockShift(shiftDev, dest, carrier, tracking, 'Web stock shift');
                  setShiftDev(null);
                  showToast('Shift created (In Transit)');
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
              >
                Dispatch Shift
              </button>
            </div>
          </div>
        </div>
      )}
      {singleShareDevice && (
        <SingleCustomerSharePreviewModal
          device={singleShareDevice}
          shopConfig={shopConfig}
          dealers={dealers}
          transactions={transactions}
          allDevices={devices}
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
          allDevices={devices}
          ledgerEntries={ledgerEntries}
          onToast={showToast}
          onClose={() => setBulkShareList(null)}
        />
      )}
    </div>
  );
};
