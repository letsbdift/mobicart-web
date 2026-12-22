import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Eye,
  Lock,
  MapPin,
  PackageCheck,
  QrCode,
  Search,
  Truck,
  X
} from 'lucide-react';
import { Branch, DeviceStatus, PhoneDevice, StockTransfer } from '../types/models';
import { formatCurrency, formatDateTime } from '../services/gstAndMath';
import {
  formatCleanModelName,
  formatConfiguration,
  formatReadableLocation,
  normalizeBrandCase,
  splitMaskedImei
} from '../utils/stockDisplay';
import { BarcodeScannerModal } from './BarcodeWidgets';

export interface TransferBatch {
  key: string;
  displayCode: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  transferredBy: string;
  receivedBy?: string;
  cancelledBy?: string;
  carrierName?: string;
  notes: string;
  timestamp: number;
  receivedAt?: number;
  cancelledAt?: number;
  status: 'in_transit' | 'received' | 'discrepancy' | 'cancelled';
  items: StockTransfer[];
  unitCount: number;
  totalBuyValue: number;
}

type SubTabKey = 'incoming' | 'outgoing' | 'completed' | 'all';

function isTodayMs(ms?: number): boolean {
  if (!ms) return false;
  const d = new Date(ms);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function getBatchBadge(status: TransferBatch['status']): {
  label: string;
  className: string;
  dotClass: string;
} {
  if (status === 'in_transit') {
    return {
      label: 'In Transit',
      className: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200/80',
      dotClass: 'bg-amber-500'
    };
  }
  if (status === 'received') {
    return {
      label: 'Received',
      className: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/80',
      dotClass: 'bg-emerald-500'
    };
  }
  if (status === 'discrepancy') {
    return {
      label: 'Issue',
      className: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80',
      dotClass: 'bg-rose-500'
    };
  }
  return {
    label: 'Cancelled',
    className: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200',
    dotClass: 'bg-slate-400'
  };
}

function formatItemTitle(t: StockTransfer, deviceMap: Map<string, PhoneDevice>): string {
  const dev = deviceMap.get(t.deviceId);
  if (dev) {
    const b = normalizeBrandCase(dev.brand || dev.Brand);
    const m = formatCleanModelName(b, dev.model || dev.Model);
    return [b, m !== '—' ? m : ''].filter(Boolean).join(' ') || t.deviceTitle || 'Device';
  }
  return t.deviceTitle || 'Device';
}

function formatItemConfig(t: StockTransfer, deviceMap: Map<string, PhoneDevice>): string {
  const dev = deviceMap.get(t.deviceId);
  if (dev) {
    return formatConfiguration(dev.ram || dev.RAM, dev.storage || dev.Storage, dev.color || dev.Color);
  }
  return t.configSnapshot || '—';
}

function isEligibleForTransfer(d: PhoneDevice): boolean {
  return (
    d.status === DeviceStatus.IN_STOCK &&
    !d.discrepancyFlag &&
    (Boolean(d.readyToSell) || Boolean(d.diagnosticPassed))
  );
}

export function groupStockTransfersToBatches(
  stockTransfers: StockTransfer[],
  deviceMap: Map<string, PhoneDevice>,
  branchName: (id: string) => string
): TransferBatch[] {
  const map = new Map<string, StockTransfer[]>();
  for (const t of stockTransfers) {
    const key = t.batchId || t.transferCode || t.shiftNumber || t.id;
    const list = map.get(key) || [];
    list.push(t);
    map.set(key, list);
  }

  const batches: TransferBatch[] = [];
  for (const [key, items] of map.entries()) {
    const first = items[0];
    const statuses = items.map((i) => i.status || 'in_transit');
    let status: TransferBatch['status'] = 'received';
    if (statuses.some((s) => s === 'in_transit')) status = 'in_transit';
    else if (statuses.some((s) => s === 'discrepancy')) status = 'discrepancy';
    else if (statuses.every((s) => s === 'cancelled')) status = 'cancelled';

    const rawCode = first.transferCode || first.shiftNumber || first.id.slice(-6).toUpperCase();
    const displayCode = rawCode.startsWith('#') ? rawCode : `#${rawCode}`;
    const totalBuyValue = items.reduce((sum, item) => {
      const liveBuy = Number(deviceMap.get(item.deviceId)?.buyPrice ?? deviceMap.get(item.deviceId)?.BuyingPrice ?? 0) || 0;
      const snapBuy = Number(item.buyPriceSnapshot ?? 0) || 0;
      return sum + (snapBuy > 0 ? snapBuy : liveBuy);
    }, 0);

    const latestReceivedAt = items.reduce((max, i) => Math.max(max, i.receivedAt || 0), 0);
    const latestCancelledAt = items.reduce((max, i) => Math.max(max, i.cancelledAt || 0), 0);

    batches.push({
      key,
      displayCode,
      fromBranchId: first.fromBranchId,
      fromBranchName: formatReadableLocation(first.fromBranchId, branchName(first.fromBranchId), first.fromBranchName),
      toBranchId: first.toBranchId,
      toBranchName: formatReadableLocation(first.toBranchId, branchName(first.toBranchId), first.toBranchName),
      transferredBy: first.transferredBy || 'Staff',
      receivedBy: items.find((i) => i.receivedBy)?.receivedBy,
      cancelledBy: items.find((i) => i.cancelledBy)?.cancelledBy,
      carrierName: first.carrierName || '',
      notes: first.notes || '',
      timestamp: first.timestamp || 0,
      receivedAt: latestReceivedAt > 0 ? latestReceivedAt : undefined,
      cancelledAt: latestCancelledAt > 0 ? latestCancelledAt : undefined,
      status,
      items,
      unitCount: items.length,
      totalBuyValue
    });
  }

  return batches.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

interface BranchTransfersTabProps {
  stockTransfers: StockTransfer[];
  devices: PhoneDevice[];
  branches: Branch[];
  selectedBranchId: string;
  isSeller: boolean;
  branchName: (id: string) => string;
  newTransferOpen: boolean;
  onCloseNewTransfer: () => void;
  dispatchBatchTransfer: (params: {
    fromBranch: Branch;
    toBranch: Branch;
    devices: PhoneDevice[];
    notes: string;
    courier?: string;
  }) => Promise<string>;
  receiveBatchTransfer: (params: {
    batchTransfers: StockTransfer[];
    verifiedDeviceIds: string[];
    discrepancyNote?: string;
  }) => Promise<{ receivedCount: number; missingCount: number }>;
  cancelBatchTransfer: (batchTransfers: StockTransfer[]) => Promise<number>;
  resolveDiscrepancyTransfer: (
    transfer: StockTransfer,
    resolution: 'return_to_sender' | 'confirm_received'
  ) => Promise<void>;
  showToast: (msg: string) => void;
}

export const BranchTransfersTab: React.FC<BranchTransfersTabProps> = ({
  stockTransfers,
  devices,
  branches,
  selectedBranchId,
  isSeller,
  branchName,
  newTransferOpen,
  onCloseNewTransfer,
  dispatchBatchTransfer,
  receiveBatchTransfer,
  cancelBatchTransfer,
  resolveDiscrepancyTransfer,
  showToast
}) => {
  const [subTab, setSubTab] = useState<SubTabKey>('incoming');
  const [branchFilter, setBranchFilter] = useState<string>(
    selectedBranchId && selectedBranchId !== 'ALL' ? selectedBranchId : 'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Slide-over drawer state for Receive / View
  const [activeBatchKey, setActiveBatchKey] = useState<string | null>(null);
  const [drawerMode, setDrawerMode] = useState<'receive' | 'view'>('view');
  const [verifiedIds, setVerifiedIds] = useState<Record<string, boolean>>({});
  const [receiveScanInput, setReceiveScanInput] = useState('');
  const [receiveScannerOpen, setReceiveScannerOpen] = useState(false);
  const [discrepancyNote, setDiscrepancyNote] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const receiveScanRef = useRef<HTMLInputElement | null>(null);

  // Slide-over drawer state for + New Transfer
  const [fromBranchId, setFromBranchId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [pickSearch, setPickSearch] = useState('');
  const [pickedIds, setPickedIds] = useState<Record<string, boolean>>({});
  const [courierNotes, setCourierNotes] = useState('');
  const [dispatchScannerOpen, setDispatchScannerOpen] = useState(false);
  const [dispatching, setDispatching] = useState(false);

  const deviceMap = useMemo(() => {
    const m = new Map<string, PhoneDevice>();
    devices.forEach((d) => m.set(d.id, d));
    return m;
  }, [devices]);

  const batches = useMemo(
    () => groupStockTransfersToBatches(stockTransfers, deviceMap, branchName),
    [stockTransfers, deviceMap, branchName]
  );

  // Initialize From / To Branch whenever + New Transfer drawer opens
  useEffect(() => {
    if (!newTransferOpen) return;
    const defaultFrom =
      branchFilter !== 'ALL' && branches.some((b) => b.id === branchFilter)
        ? branchFilter
        : branches[0]?.id || '';
    const defaultTo = branches.find((b) => b.id !== defaultFrom)?.id || '';
    setFromBranchId(defaultFrom);
    setToBranchId(defaultTo);
    setPickSearch('');
    setPickedIds({});
    setCourierNotes('');
  }, [newTransferOpen, branchFilter, branches]);

  // Close active drawer on Escape
  useEffect(() => {
    if (!newTransferOpen && !activeBatchKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dispatchScannerOpen && !receiveScannerOpen) {
        if (activeBatchKey) setActiveBatchKey(null);
        else onCloseNewTransfer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newTransferOpen, activeBatchKey, dispatchScannerOpen, receiveScannerOpen, onCloseNewTransfer]);

  const activeBatch = useMemo(
    () => batches.find((b) => b.key === activeBatchKey) || null,
    [batches, activeBatchKey]
  );

  const openReceiveDrawer = (batch: TransferBatch) => {
    setActiveBatchKey(batch.key);
    setDrawerMode('receive');
    setVerifiedIds({});
    setReceiveScanInput('');
    setDiscrepancyNote('');
    setConfirmCancel(false);
    window.setTimeout(() => receiveScanRef.current?.focus(), 180);
  };

  const openViewDrawer = (batch: TransferBatch) => {
    setActiveBatchKey(batch.key);
    setDrawerMode('view');
    setConfirmCancel(false);
    setDiscrepancyNote('');
  };

  // KPI metrics (scoped to branchFilter)
  const kpis = useMemo(() => {
    let incomingUnits = 0;
    let outgoingUnits = 0;
    let completedTodayUnits = 0;

    for (const b of batches) {
      if (b.status === 'in_transit') {
        const pendingCount = b.items.filter((i) => (i.status || 'in_transit') === 'in_transit').length;
        if (branchFilter === 'ALL') {
          incomingUnits += pendingCount;
          outgoingUnits += pendingCount;
        } else {
          if (b.toBranchId === branchFilter) incomingUnits += pendingCount;
          if (b.fromBranchId === branchFilter) outgoingUnits += pendingCount;
        }
      }
      for (const item of b.items) {
        if (item.status === 'received' && isTodayMs(item.receivedAt)) {
          if (branchFilter === 'ALL' || item.toBranchId === branchFilter || item.fromBranchId === branchFilter) {
            completedTodayUnits++;
          }
        }
      }
    }

    return { incomingUnits, outgoingUnits, completedTodayUnits };
  }, [batches, branchFilter]);

  // Sub-tab counts (batch counts)
  const subCounts = useMemo(() => {
    const scope =
      branchFilter === 'ALL'
        ? batches
        : batches.filter((b) => b.fromBranchId === branchFilter || b.toBranchId === branchFilter);
    return {
      incoming: scope.filter(
        (b) => b.status === 'in_transit' && (branchFilter === 'ALL' || b.toBranchId === branchFilter)
      ).length,
      outgoing: scope.filter(
        (b) => b.status === 'in_transit' && (branchFilter === 'ALL' || b.fromBranchId === branchFilter)
      ).length,
      completed: scope.filter((b) => b.status === 'received' || b.status === 'cancelled').length,
      all: scope.length
    };
  }, [batches, branchFilter]);

  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^#/, '');
    const qNoSpace = q.replace(/\s+/g, '');

    return batches.filter((b) => {
      if (branchFilter !== 'ALL' && b.fromBranchId !== branchFilter && b.toBranchId !== branchFilter) {
        return false;
      }

      if (subTab === 'incoming') {
        if (b.status !== 'in_transit') return false;
        if (branchFilter !== 'ALL' && b.toBranchId !== branchFilter) return false;
      } else if (subTab === 'outgoing') {
        if (b.status !== 'in_transit') return false;
        if (branchFilter !== 'ALL' && b.fromBranchId !== branchFilter) return false;
      } else if (subTab === 'completed') {
        if (b.status !== 'received' && b.status !== 'cancelled') return false;
      }

      if (q) {
        const codeMatch = b.displayCode.toLowerCase().replace(/^#/, '').includes(q);
        const imeiMatch = b.items.some((i) => (i.imei || '').replace(/\s+/g, '').toLowerCase().includes(qNoSpace));
        const routeMatch = `${b.fromBranchName} ${b.toBranchName} ${b.transferredBy}`.toLowerCase().includes(q);
        if (!codeMatch && !imeiMatch && !routeMatch) return false;
      }

      return true;
    });
  }, [batches, branchFilter, subTab, searchQuery]);

  // Eligible Ready to Sell stock for + New Transfer drawer
  const eligibleDevicesForFromBranch = useMemo(() => {
    return devices.filter((d) => d.branchId === fromBranchId && isEligibleForTransfer(d));
  }, [devices, fromBranchId]);

  const filteredEligibleDevices = useMemo(() => {
    const q = pickSearch.trim().toLowerCase();
    const qNoSpace = q.replace(/\s+/g, '');
    if (!q) return eligibleDevicesForFromBranch;
    return eligibleDevicesForFromBranch.filter((d) => {
      const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '').toLowerCase();
      const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\s+/g, '').toLowerCase();
      const title = `${normalizeBrandCase(d.brand || d.Brand)} ${formatCleanModelName(d.brand || d.Brand, d.model || d.Model)}`.toLowerCase();
      return i1.includes(qNoSpace) || i2.includes(qNoSpace) || title.includes(q);
    });
  }, [eligibleDevicesForFromBranch, pickSearch]);

  const pickedList = useMemo(
    () => eligibleDevicesForFromBranch.filter((d) => Boolean(pickedIds[d.id])),
    [eligibleDevicesForFromBranch, pickedIds]
  );

  const handleDispatchScanOrMatch = (rawCode: string) => {
    const code = rawCode.replace(/\s+/g, '').trim();
    if (!code) return;
    const match = eligibleDevicesForFromBranch.find((d) => {
      const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '');
      const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\s+/g, '');
      return i1 === code || i2 === code || (code.length >= 5 && (i1.endsWith(code) || i2.endsWith(code)));
    });
    if (match) {
      setPickedIds((prev) => ({ ...prev, [match.id]: true }));
      showToast(`Added ${normalizeBrandCase(match.brand || match.Brand)} ${formatCleanModelName(match.brand || match.Brand, match.model || match.Model)}`);
      setPickSearch('');
      return;
    }
    const lockedMatch = devices.find((d) => {
      const i1 = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '');
      return i1 === code || (code.length >= 5 && i1.endsWith(code));
    });
    if (lockedMatch?.status === DeviceStatus.IN_TRANSIT) {
      showToast(`IMEI ${lockedMatch.imei} is already In Transit and locked.`);
    } else if (lockedMatch && lockedMatch.branchId !== fromBranchId) {
      showToast(`IMEI ${lockedMatch.imei} belongs to ${formatReadableLocation(lockedMatch.branchId, branchName(lockedMatch.branchId))}.`);
    } else {
      showToast(`No Ready to Sell device matching "${code}" in selected branch.`);
    }
  };

  const handleDispatchSubmit = async () => {
    const fromB = branches.find((b) => b.id === fromBranchId);
    const toB = branches.find((b) => b.id === toBranchId);
    if (!fromB || !toB) {
      showToast('Select both From Branch and To Branch.');
      return;
    }
    if (fromB.id === toB.id) {
      showToast('From Branch and To Branch must be different.');
      return;
    }
    if (pickedList.length === 0) {
      showToast('Select at least 1 Ready to Sell device to dispatch.');
      return;
    }
    setDispatching(true);
    try {
      const code = await dispatchBatchTransfer({
        fromBranch: fromB,
        toBranch: toB,
        devices: pickedList,
        notes: courierNotes,
        courier: ''
      });
      showToast(`Dispatched #${code} (${pickedList.length} unit${pickedList.length === 1 ? '' : 's'}) — locked In Transit`);
      onCloseNewTransfer();
      setSubTab('outgoing');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to dispatch transfer');
    } finally {
      setDispatching(false);
    }
  };

  const handleReceiveScanMatch = (rawCode: string) => {
    if (!activeBatch) return;
    const code = rawCode.replace(/\s+/g, '').trim();
    if (!code) return;
    const pendingItems = activeBatch.items.filter((i) => (i.status || 'in_transit') === 'in_transit');
    const match = pendingItems.find((i) => {
      const imei = (i.imei || '').replace(/\s+/g, '');
      return imei === code || (code.length >= 5 && imei.endsWith(code));
    });
    if (match) {
      setVerifiedIds((prev) => ({ ...prev, [match.deviceId]: true }));
      setReceiveScanInput('');
      showToast(`Verified ${formatItemTitle(match, deviceMap)} (•••${(match.imei || '').slice(-5)})`);
    } else {
      showToast(`IMEI "${code}" not found among pending items in ${activeBatch.displayCode}`);
    }
    receiveScanRef.current?.focus();
  };

  const handleConfirmReceipt = async () => {
    if (!activeBatch || submitting) return;
    const pendingItems = activeBatch.items.filter((i) => (i.status || 'in_transit') === 'in_transit');
    const checkedIds = pendingItems.filter((i) => Boolean(verifiedIds[i.deviceId])).map((i) => i.deviceId);
    const missingCount = pendingItems.length - checkedIds.length;
    setSubmitting(true);
    try {
      await receiveBatchTransfer({
        batchTransfers: activeBatch.items,
        verifiedDeviceIds: checkedIds,
        discrepancyNote
      });
      showToast(
        missingCount > 0
          ? `Confirmed ${checkedIds.length} received, flagged ${missingCount} as Missing / Discrepancy`
          : `All ${checkedIds.length} device(s) received into ${activeBatch.toBranchName}`
      );
      setActiveBatchKey(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to confirm receipt');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBatch = async () => {
    if (!activeBatch || submitting) return;
    setSubmitting(true);
    try {
      const count = await cancelBatchTransfer(activeBatch.items);
      showToast(`Cancelled ${activeBatch.displayCode} — ${count} device(s) reverted to Ready to Sell`);
      setConfirmCancel(false);
      setActiveBatchKey(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to cancel transfer');
    } finally {
      setSubmitting(false);
    }
  };

  const renderMaskedImei = (imei?: string) => {
    const parts = splitMaskedImei(imei);
    if (!parts) return <span className="font-mono text-xs text-slate-400">—</span>;
    return (
      <span className="font-mono text-[12px] tracking-tight text-slate-500">
        <span>{parts.prefix}</span>
        <span className="text-slate-400">{parts.mask}</span>
        <span className="font-bold text-slate-900">{parts.tail}</span>
      </span>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* 3 Compact KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Incoming (To Receive)</span>
            <ArrowDownLeft className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
            {kpis.incomingUnits}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {branchFilter === 'ALL'
              ? 'Units arriving across branches'
              : `Arriving at ${formatReadableLocation(branchFilter, branchName(branchFilter))}`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Outgoing (In Transit)</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
            {kpis.outgoingUnits}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Dispatched &amp; awaiting confirmation</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Completed Today</span>
            <PackageCheck className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-emerald-700 tabular-nums">
            {kpis.completedTodayUnits}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Units received today</p>
        </div>
      </div>

      {/* Search Bar & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Transfer status filter"
          className="inline-flex items-center gap-0.5 rounded-full border border-slate-200/80 bg-slate-100/90 p-1"
        >
          {(
            [
              { key: 'incoming', label: 'Incoming', count: subCounts.incoming },
              { key: 'outgoing', label: 'Outgoing', count: subCounts.outgoing },
              { key: 'completed', label: 'Completed', count: subCounts.completed },
              { key: 'all', label: 'All', count: subCounts.all }
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={subTab === t.key}
              onClick={() => setSubTab(t.key)}
              className={`min-h-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                subTab === t.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label} <span className="ml-1 opacity-70 tabular-nums">{t.count}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center overflow-hidden rounded-full border border-slate-200 bg-white px-3 focus-within:border-[#134E35] focus-within:ring-1 focus-within:ring-[#134E35]">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Transfer ID or IMEI..."
              className="w-48 bg-transparent px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none sm:w-56"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear transfer search"
                className="min-h-0 p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label="Filter transfers by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {formatReadableLocation(b.id, b.name)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Transfers Batch Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        {filteredBatches.length === 0 ? (
          <div className="p-12 text-center">
            <Truck className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-medium text-slate-500">No branch transfers match this view.</p>
            <p className="mt-1 text-xs text-slate-400">
              Click <span className="font-semibold text-slate-600">+ New Transfer</span> to dispatch stock between branches.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr>
                  <th className="whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Transfer ID
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Route
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Devices
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Sent By &amp; Date
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Status
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredBatches.map((batch) => {
                  const badge = getBatchBadge(batch.status);
                  const canReceive =
                    batch.status === 'in_transit' &&
                    (branchFilter === 'ALL' ? subTab === 'incoming' : batch.toBranchId === branchFilter);
                  return (
                    <tr
                      key={batch.key}
                      onClick={() => (canReceive ? openReceiveDrawer(batch) : openViewDrawer(batch))}
                      className="cursor-pointer bg-white transition-colors hover:bg-slate-50/90"
                    >
                      <td className="whitespace-nowrap border-b border-slate-200/70 px-4 py-3.5 font-mono text-xs font-bold text-slate-900">
                        {batch.displayCode}
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-200/70 px-4 py-3.5 text-xs font-medium text-slate-800">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{batch.fromBranchName}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          <span className="font-semibold text-slate-900">{batch.toBranchName}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-200/70 px-4 py-3.5 text-xs tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {batch.unitCount} unit{batch.unitCount === 1 ? '' : 's'}
                        </span>
                        {!isSeller && batch.totalBuyValue > 0 && (
                          <span className="ml-1.5 text-slate-500">· {formatCurrency(batch.totalBuyValue)}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-200/70 px-4 py-3.5 text-xs">
                        <span className="font-medium text-slate-800">{batch.transferredBy}</span>
                        <span className="block text-[11px] text-slate-500">{formatDateTime(batch.timestamp)}</span>
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-200/70 px-4 py-3.5">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
                          {badge.label}
                        </span>
                      </td>
                      <td
                        className="whitespace-nowrap border-b border-slate-200/70 px-4 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canReceive ? (
                          <button
                            type="button"
                            onClick={() => openReceiveDrawer(batch)}
                            className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-[#134E35] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0e3c29]"
                          >
                            <PackageCheck className="h-3.5 w-3.5" /> Receive
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openViewDrawer(batch)}
                            className="inline-flex min-h-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Scanner Modals */}
      {dispatchScannerOpen && (
        <BarcodeScannerModal
          title="Scan IMEI to Add to Transfer"
          onDetected={(code) => handleDispatchScanOrMatch(code)}
          onClose={() => setDispatchScannerOpen(false)}
        />
      )}

      {receiveScannerOpen && (
        <BarcodeScannerModal
          title={`Scan Arriving IMEI (${activeBatch?.displayCode || ''})`}
          onDetected={(code) => handleReceiveScanMatch(code)}
          onClose={() => setReceiveScannerOpen(false)}
        />
      )}

      {/* + NEW TRANSFER SLIDE-OVER DRAWER */}
      {newTransferOpen && (
        <div
          className="mc-backdrop-in fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
          onClick={onCloseNewTransfer}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="New Branch Transfer"
            className="mc-drawer-in flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">New Branch Transfer</h2>
                <p className="text-xs text-slate-500">
                  Dispatched units remain in sender stock and lock as <span className="font-semibold text-amber-700">In Transit</span> until received.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseNewTransfer}
                aria-label="Close new transfer drawer"
                className="min-h-0 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Step 1: From / To Branches */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    From Branch
                  </label>
                  <select
                    value={fromBranchId}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setFromBranchId(nextFrom);
                      setPickedIds({});
                      if (toBranchId === nextFrom) {
                        setToBranchId(branches.find((b) => b.id !== nextFrom)?.id || '');
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-medium text-slate-800 focus:bg-white"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {formatReadableLocation(b.id, b.name)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    To Branch
                  </label>
                  <select
                    value={toBranchId}
                    onChange={(e) => setToBranchId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-medium text-slate-800 focus:bg-white"
                  >
                    <option value="">Select destination...</option>
                    {branches
                      .filter((b) => b.id !== fromBranchId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {formatReadableLocation(b.id, b.name)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Step 2: Add Ready to Sell Devices */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Ready to Sell Stock ({pickedList.length} selected)
                  </label>
                  {eligibleDevicesForFromBranch.length > 0 && (
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...pickedIds };
                          filteredEligibleDevices.forEach((d) => {
                            next[d.id] = true;
                          });
                          setPickedIds(next);
                        }}
                        className="min-h-0 text-[#134E35] hover:underline"
                      >
                        Select visible
                      </button>
                      {pickedList.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPickedIds({})}
                          className="min-h-0 text-slate-500 hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Search by last 5 digits or Scan IMEI */}
                <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-[#134E35] focus-within:ring-1 focus-within:ring-[#134E35]">
                  <span className="flex items-center pl-3 text-slate-400">
                    <Search className="h-4 w-4" />
                  </span>
                  <input
                    value={pickSearch}
                    onChange={(e) => setPickSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && pickSearch.trim()) {
                        e.preventDefault();
                        handleDispatchScanOrMatch(pickSearch);
                      }
                    }}
                    placeholder="Scan IMEI, type last 5 digits, or model..."
                    className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setDispatchScannerOpen(true)}
                    className="flex min-h-0 shrink-0 items-center gap-1 border-l border-slate-200 px-3 text-xs font-semibold text-[#134E35] hover:bg-emerald-50"
                  >
                    <QrCode className="h-3.5 w-3.5" /> Scan
                  </button>
                </div>

                <div className="max-h-[42vh] space-y-1.5 overflow-y-auto pr-1">
                  {filteredEligibleDevices.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      No eligible Ready to Sell stock in this branch.
                    </div>
                  ) : (
                    filteredEligibleDevices.map((d) => {
                      const checked = Boolean(pickedIds[d.id]);
                      const cleanBrand = normalizeBrandCase(d.brand || d.Brand);
                      const cleanModel = formatCleanModelName(cleanBrand, d.model || d.Model);
                      return (
                        <label
                          key={d.id}
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
                            checked
                              ? 'border-[#134E35] bg-emerald-50/55'
                              : 'border-slate-200/80 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => setPickedIds((prev) => ({ ...prev, [d.id]: e.target.checked }))}
                            className="h-4 w-4 shrink-0 rounded accent-[#134E35]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {[cleanBrand, cleanModel !== '—' ? cleanModel : ''].filter(Boolean).join(' ')}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {formatConfiguration(d.ram || d.RAM, d.storage || d.Storage, d.color || d.Color)}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            {renderMaskedImei(d.imei || d.IMEI1)}
                            {!isSeller && (Number(d.buyPrice ?? d.BuyingPrice ?? 0) > 0) && (
                              <p className="text-[11px] font-medium text-slate-500 tabular-nums">
                                {formatCurrency(Number(d.buyPrice ?? d.BuyingPrice ?? 0))}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Step 3: Notes / Courier */}
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Notes / Courier (Optional)
                </label>
                <textarea
                  rows={2}
                  value={courierNotes}
                  onChange={(e) => setCourierNotes(e.target.value)}
                  placeholder="e.g. Sent with Rajesh, sealed pouch #4..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
              <div className="text-xs text-slate-600">
                <span className="font-bold text-slate-900">{pickedList.length}</span> unit{pickedList.length === 1 ? '' : 's'}
                {!isSeller && pickedList.length > 0 && (
                  <span className="ml-1.5 text-slate-500">
                    ({formatCurrency(pickedList.reduce((s, d) => s + (Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0), 0))})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCloseNewTransfer}
                  className="min-h-0 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={dispatching || pickedList.length === 0 || !fromBranchId || !toBranchId}
                  onClick={handleDispatchSubmit}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0e3c29] disabled:opacity-50"
                >
                  <Truck className="h-3.5 w-3.5" />
                  {dispatching ? 'Dispatching...' : 'Dispatch Transfer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RECEIVE / VIEW TRANSFER SLIDE-OVER DRAWER */}
      {activeBatch && (
        <div
          className="mc-backdrop-in fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
          onClick={() => setActiveBatchKey(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Transfer ${activeBatch.displayCode}`}
            className="mc-drawer-in flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-mono text-base font-bold text-slate-900">{activeBatch.displayCode}</h2>
                  {(() => {
                    const badge = getBatchBadge(activeBatch.status);
                    return (
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
                        {badge.label}
                      </span>
                    );
                  })()}
                </div>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <span>{activeBatch.fromBranchName}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-900">{activeBatch.toBranchName}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveBatchKey(null)}
                aria-label="Close transfer drawer"
                className="min-h-0 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Metadata */}
            <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-3 text-xs">
              <div>
                <span className="text-[11px] text-slate-500">Sent By</span>
                <p className="font-semibold text-slate-900">{activeBatch.transferredBy}</p>
                <p className="text-[11px] text-slate-500">{formatDateTime(activeBatch.timestamp)}</p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500">
                  {activeBatch.status === 'cancelled' ? 'Cancelled By' : 'Received By'}
                </span>
                <p className="font-semibold text-slate-900">
                  {activeBatch.status === 'cancelled'
                    ? activeBatch.cancelledBy || '—'
                    : activeBatch.receivedBy || 'Awaiting receipt'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {activeBatch.status === 'cancelled'
                    ? activeBatch.cancelledAt ? formatDateTime(activeBatch.cancelledAt) : '—'
                    : activeBatch.receivedAt ? formatDateTime(activeBatch.receivedAt) : '—'}
                </p>
              </div>
              {(activeBatch.notes || activeBatch.carrierName) && (
                <div className="col-span-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-800">Notes / Courier: </span>
                  {[activeBatch.carrierName, activeBatch.notes].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {drawerMode === 'receive' && activeBatch.status === 'in_transit' && (
                <div className="space-y-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Scan or Enter Arriving IMEI (full or last 5 digits)
                  </label>
                  <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-[#134E35] focus-within:ring-1 focus-within:ring-[#134E35]">
                    <input
                      ref={receiveScanRef}
                      value={receiveScanInput}
                      onChange={(e) => setReceiveScanInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && receiveScanInput.trim()) {
                          e.preventDefault();
                          handleReceiveScanMatch(receiveScanInput);
                        }
                      }}
                      placeholder="Scan barcode or type last 5 digits..."
                      className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleReceiveScanMatch(receiveScanInput)}
                      className="min-h-0 border-l border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiveScannerOpen(true)}
                      className="flex min-h-0 items-center gap-1 border-l border-slate-200 px-3 text-xs font-semibold text-[#134E35] hover:bg-emerald-50"
                    >
                      <QrCode className="h-3.5 w-3.5" /> Scan
                    </button>
                  </div>
                </div>
              )}

              {/* Expected Devices List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <span>Expected Devices ({activeBatch.items.length})</span>
                  {drawerMode === 'receive' && activeBatch.status === 'in_transit' && (
                    <button
                      type="button"
                      onClick={() => {
                        const pending = activeBatch.items.filter((i) => (i.status || 'in_transit') === 'in_transit');
                        const allChecked = pending.every((i) => Boolean(verifiedIds[i.deviceId]));
                        if (allChecked) {
                          setVerifiedIds({});
                        } else {
                          const next: Record<string, boolean> = {};
                          pending.forEach((i) => {
                            next[i.deviceId] = true;
                          });
                          setVerifiedIds(next);
                        }
                      }}
                      className="min-h-0 normal-case text-[#134E35] hover:underline"
                    >
                      Toggle all
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {activeBatch.items.map((item) => {
                    const itemStatus = item.status || 'in_transit';
                    const isPending = itemStatus === 'in_transit';
                    const checked = Boolean(verifiedIds[item.deviceId]);
                    const title = formatItemTitle(item, deviceMap);
                    const cfg = formatItemConfig(item, deviceMap);

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (drawerMode === 'receive' && isPending) {
                            setVerifiedIds((prev) => ({ ...prev, [item.deviceId]: !prev[item.deviceId] }));
                          }
                        }}
                        className={`rounded-xl border px-3.5 py-3 transition ${
                          drawerMode === 'receive' && isPending
                            ? checked
                              ? 'cursor-pointer border-[#134E35] bg-emerald-50/55'
                              : 'cursor-pointer border-slate-200 bg-white hover:bg-slate-50'
                            : itemStatus === 'discrepancy'
                              ? 'border-rose-200 bg-rose-50/40'
                              : 'border-slate-200/80 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {drawerMode === 'receive' && isPending ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                e.stopPropagation();
                                setVerifiedIds((prev) => ({ ...prev, [item.deviceId]: e.target.checked }));
                              }}
                              className="h-4 w-4 shrink-0 rounded accent-[#134E35]"
                            />
                          ) : itemStatus === 'received' ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : itemStatus === 'discrepancy' ? (
                            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                          ) : itemStatus === 'cancelled' ? (
                            <X className="h-4 w-4 shrink-0 text-slate-400" />
                          ) : (
                            <Lock className="h-4 w-4 shrink-0 text-amber-500" />
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">{title}</p>
                            <p className="truncate text-[11px] text-slate-500">{cfg}</p>
                          </div>

                          <div className="shrink-0 text-right">
                            {renderMaskedImei(item.imei)}
                            <div className="mt-0.5">
                              {itemStatus === 'received' && (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  Received
                                </span>
                              )}
                              {itemStatus === 'in_transit' && (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  {drawerMode === 'receive' && checked ? 'Verified' : 'In Transit'}
                                </span>
                              )}
                              {itemStatus === 'discrepancy' && (
                                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                                  Missing / Discrepancy
                                </span>
                              )}
                              {itemStatus === 'cancelled' && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                  Cancelled
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {itemStatus === 'discrepancy' && (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-rose-200/70 pt-2">
                            <span className="text-[11px] text-rose-700">
                              {item.discrepancyNote || 'Flagged missing — still in sender branch stock.'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  try {
                                    await resolveDiscrepancyTransfer(item, 'return_to_sender');
                                    showToast(`Marked ${title} found at ${activeBatch.fromBranchName}`);
                                  } catch (err) {
                                    showToast(err instanceof Error ? err.message : 'Resolve failed');
                                  }
                                }}
                                className="min-h-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Found at Sender
                              </button>
                              <button
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  try {
                                    await resolveDiscrepancyTransfer(item, 'confirm_received');
                                    showToast(`Moved ${title} to ${activeBatch.toBranchName}`);
                                  } catch (err) {
                                    showToast(err instanceof Error ? err.message : 'Resolve failed');
                                  }
                                }}
                                className="min-h-0 rounded-lg bg-[#134E35] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0e3c29]"
                              >
                                Confirm Received
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Discrepancy warning if any pending item unchecked in Receive mode */}
              {drawerMode === 'receive' &&
                activeBatch.status === 'in_transit' &&
                (() => {
                  const pending = activeBatch.items.filter((i) => (i.status || 'in_transit') === 'in_transit');
                  const uncheckedCount = pending.filter((i) => !verifiedIds[i.deviceId]).length;
                  if (uncheckedCount === 0) return null;
                  return (
                    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                        {uncheckedCount} unchecked device{uncheckedCount === 1 ? '' : 's'} will stay in {activeBatch.fromBranchName} stock and be flagged <span className="text-rose-700">Missing / Discrepancy</span>.
                      </p>
                      <input
                        value={discrepancyNote}
                        onChange={(e) => setDiscrepancyNote(e.target.value)}
                        placeholder="Optional discrepancy note (e.g. box not arrived yet)..."
                        className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400"
                      />
                    </div>
                  );
                })()}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
              {drawerMode === 'receive' && activeBatch.status === 'in_transit' ? (
                <>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="font-bold text-slate-900">
                      {activeBatch.items.filter((i) => (i.status || 'in_transit') === 'in_transit' && verifiedIds[i.deviceId]).length}
                    </span>{' '}
                    / {activeBatch.items.filter((i) => (i.status || 'in_transit') === 'in_transit').length} verified
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveBatchKey(null)}
                      className="min-h-0 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmReceipt}
                      className="inline-flex min-h-0 items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0e3c29] disabled:opacity-50"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      {submitting ? 'Confirming...' : 'Confirm Receipt'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    {activeBatch.status === 'in_transit' && !confirmCancel && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(true)}
                        className="min-h-0 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        Cancel Transfer
                      </button>
                    )}
                    {activeBatch.status === 'in_transit' && confirmCancel && (
                      <div className="inline-flex items-center gap-2">
                        <span className="text-xs font-medium text-rose-700">Revert to Ready to Sell?</span>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleCancelBatch}
                          className="min-h-0 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Yes, Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancel(false)}
                          className="min-h-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600"
                        >
                          No
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {activeBatch.status === 'in_transit' && !confirmCancel && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerMode('receive');
                          setVerifiedIds({});
                          window.setTimeout(() => receiveScanRef.current?.focus(), 120);
                        }}
                        className="inline-flex min-h-0 items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0e3c29]"
                      >
                        <PackageCheck className="h-3.5 w-3.5" /> Receive
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveBatchKey(null)}
                      className="min-h-0 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Close
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
