import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Info,
  MapPin,
  PackageCheck,
  QrCode,
  Send,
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
import { DeviceThumb } from './DeviceDataTable';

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
  pendingCount: number;
  totalBuyValue: number;
}

function getBatchBadge(status: TransferBatch['status']): {
  label: string;
  className: string;
  dotClass: string;
} {
  if (status === 'in_transit') {
    return {
      label: 'In Transit',
      className: 'bg-[#ECE4CF] text-[#524014]',
      dotClass: 'bg-[#917121]'
    };
  }
  if (status === 'received') {
    return {
      label: 'Received',
      className: 'bg-[#DCE8E2] text-[#1A4A33]',
      dotClass: 'bg-[#2C7250]'
    };
  }
  if (status === 'discrepancy') {
    return {
      label: 'Issue',
      className: 'bg-[#EBD9D9] text-[#6B2121]',
      dotClass: 'bg-[#9B3131]'
    };
  }
  return {
    label: 'Cancelled',
    className: 'bg-[#DFDFDF] text-[#3B3B3B]',
    dotClass: 'bg-[#737373]'
  };
}

function formatDeviceTitle(dev?: PhoneDevice, fallback?: string): string {
  if (dev) {
    const b = normalizeBrandCase(dev.brand || dev.Brand);
    const m = formatCleanModelName(b, dev.model || dev.Model);
    return [b, m !== '—' ? m : ''].filter(Boolean).join(' ') || fallback || 'Device';
  }
  return fallback || 'Device';
}

function formatItemConfig(t: StockTransfer, deviceMap: Map<string, PhoneDevice>): string {
  const dev = deviceMap.get(t.deviceId);
  if (dev) {
    return formatConfiguration(dev.ram || dev.RAM, dev.storage || dev.Storage, dev.color || dev.Color);
  }
  return t.configSnapshot || '—';
}

function isReadyToSellForTransfer(d: PhoneDevice): boolean {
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
      const liveBuy =
        Number(deviceMap.get(item.deviceId)?.buyPrice ?? deviceMap.get(item.deviceId)?.BuyingPrice ?? 0) || 0;
      const snapBuy = Number(item.buyPriceSnapshot ?? 0) || 0;
      return sum + (snapBuy > 0 ? snapBuy : liveBuy);
    }, 0);

    const latestReceivedAt = items.reduce((max, i) => Math.max(max, i.receivedAt || 0), 0);
    const latestCancelledAt = items.reduce((max, i) => Math.max(max, i.cancelledAt || 0), 0);
    const pendingCount = items.filter((i) => (i.status || 'in_transit') === 'in_transit').length;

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
      pendingCount,
      totalBuyValue
    });
  }

  return batches.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

function MaskedImei({ imei }: { imei?: string }) {
  const parts = splitMaskedImei(imei);
  if (!parts) return <span className="font-mono text-xs text-slate-400">—</span>;
  return (
    <span className="font-mono text-[12px] tracking-tight text-slate-500">
      <span>{parts.prefix}</span>
      <span className="text-slate-400">{parts.mask}</span>
      <span className="font-bold text-slate-900">{parts.tail}</span>
    </span>
  );
}

interface BranchTransfersTabProps {
  stockTransfers: StockTransfer[];
  devices: PhoneDevice[];
  branches: Branch[];
  selectedBranchId: string;
  isSeller: boolean;
  isAdmin: boolean;
  branchName: (id: string) => string;
  focusSendTick?: number;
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
  isAdmin,
  branchName,
  focusSendTick = 0,
  dispatchBatchTransfer,
  receiveBatchTransfer,
  cancelBatchTransfer,
  resolveDiscrepancyTransfer,
  showToast
}) => {
  const deviceMap = useMemo(() => {
    const m = new Map<string, PhoneDevice>();
    devices.forEach((d) => m.set(d.id, d));
    return m;
  }, [devices]);

  const batches = useMemo(
    () => groupStockTransfersToBatches(stockTransfers, deviceMap, branchName),
    [stockTransfers, deviceMap, branchName]
  );

  // ---------------- LEFT CARD: TRANSFER STOCK (SEND) ----------------
  const initialFromId =
    selectedBranchId && selectedBranchId !== 'ALL' && branches.some((b) => b.id === selectedBranchId)
      ? selectedBranchId
      : branches[0]?.id || '';

  const [fromBranchId, setFromBranchId] = useState(initialFromId);
  const [toBranchId, setToBranchId] = useState(
    () => branches.find((b) => b.id !== initialFromId)?.id || ''
  );
  const [sendImeiInput, setSendImeiInput] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendIds, setSendIds] = useState<string[]>([]);
  const [sendNotes, setSendNotes] = useState('');
  const [sendScannerOpen, setSendScannerOpen] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const sendInputRef = useRef<HTMLInputElement | null>(null);

  // Sync default branches once branches load
  useEffect(() => {
    if (!branches.length) return;
    setFromBranchId((prev) => {
      if (prev && branches.some((b) => b.id === prev)) return prev;
      return selectedBranchId && selectedBranchId !== 'ALL' && branches.some((b) => b.id === selectedBranchId)
        ? selectedBranchId
        : branches[0].id;
    });
  }, [branches, selectedBranchId]);

  useEffect(() => {
    if (!branches.length) return;
    setToBranchId((prev) => {
      if (prev && prev !== fromBranchId && branches.some((b) => b.id === prev)) return prev;
      return branches.find((b) => b.id !== fromBranchId)?.id || '';
    });
  }, [branches, fromBranchId]);

  // Refocus send IMEI input when triggered from parent header button
  useEffect(() => {
    if (focusSendTick > 0) {
      window.setTimeout(() => sendInputRef.current?.focus(), 60);
    }
  }, [focusSendTick]);

  const sendDevices = useMemo(
    () => sendIds.map((id) => deviceMap.get(id)).filter((d): d is PhoneDevice => Boolean(d)),
    [sendIds, deviceMap]
  );

  const sendTotalBuy = useMemo(
    () => sendDevices.reduce((sum, d) => sum + (Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0), 0),
    [sendDevices]
  );

  const focusSendInput = () => {
    window.setTimeout(() => sendInputRef.current?.focus(), 20);
  };

  const handleAddToSend = (rawValue: string) => {
    const code = rawValue.replace(/\D/g, '').trim();
    setSendError(null);

    if (!fromBranchId) {
      setSendError('Select a From Branch before scanning or adding stock.');
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    const fromLabel = formatReadableLocation(fromBranchId, branchName(fromBranchId));

    if (!code) {
      setSendError('Enter or scan a valid 15-digit IMEI (or last 5 digits).');
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    if (code.length < 5 || (code.length !== 15 && code.length > 15)) {
      setSendError('Must be a valid 15-digit IMEI (or last 5 digits to match stock).');
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    // Match against all devices first so we can give clear rejection reasons
    const matchPool = devices.filter((d) => {
      const i1 = String(d.imei || d.IMEI1 || '').replace(/\D/g, '');
      const i2 = String(d.imei2 || d.IMEI2 || '').replace(/\D/g, '');
      if (code.length === 15) return i1 === code || i2 === code;
      return i1.endsWith(code) || i2.endsWith(code);
    });

    if (matchPool.length === 0) {
      setSendError(`IMEI "${code}" not found in ${fromLabel} stock.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    // Prefer a match inside the current sending branch
    const inFromBranch = matchPool.filter((d) => d.branchId === fromBranchId);
    const candidates = inFromBranch.length > 0 ? inFromBranch : matchPool;

    if (code.length !== 15 && candidates.length > 1) {
      setSendError(`Multiple devices end with "${code}". Scan the full 15-digit IMEI.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    const matched = candidates[0];
    const fullImei = String(matched.imei || matched.IMEI1 || '').replace(/\D/g, '');

    if (fullImei.length !== 15) {
      setSendError(`Stored IMEI for ${formatDeviceTitle(matched)} is not a valid 15-digit IMEI.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    if (sendIds.includes(matched.id)) {
      setSendError(`Already added: ${formatDeviceTitle(matched)} (•••${fullImei.slice(-5)}).`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    if (matched.status === DeviceStatus.SOLD) {
      setSendError(`${formatDeviceTitle(matched)} (•••${fullImei.slice(-5)}) is Sold and cannot be transferred.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    if (matched.status === DeviceStatus.IN_TRANSIT) {
      setSendError(`${formatDeviceTitle(matched)} (•••${fullImei.slice(-5)}) is already In Transit and locked.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    if (matched.discrepancyFlag) {
      setSendError(`${formatDeviceTitle(matched)} (•••${fullImei.slice(-5)}) is flagged Missing / Discrepancy.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    if (matched.branchId !== fromBranchId) {
      const otherLoc = formatReadableLocation(matched.branchId, branchName(matched.branchId), matched.DefaultLocation);
      setSendError(`Device is in ${otherLoc}, not ${fromLabel}.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    if (!isReadyToSellForTransfer(matched)) {
      setSendError(`${formatDeviceTitle(matched)} (•••${fullImei.slice(-5)}) is "${matched.status}" — only Ready to Sell stock can transfer.`);
      setSendImeiInput('');
      focusSendInput();
      return;
    }

    setSendIds((prev) => [...prev, matched.id]);
    setSendImeiInput('');
    setSendError(null);
    focusSendInput();
  };

  const handleDispatch = async () => {
    setSendError(null);
    const fromB = branches.find((b) => b.id === fromBranchId);
    const toB = branches.find((b) => b.id === toBranchId);
    if (!fromB || !toB) {
      setSendError('Select both From Branch and To Branch.');
      return;
    }
    if (fromB.id === toB.id) {
      setSendError('Destination branch must differ from sending branch.');
      return;
    }
    if (sendDevices.length === 0) {
      setSendError('Scan at least 1 Ready to Sell IMEI to transfer.');
      focusSendInput();
      return;
    }

    setDispatching(true);
    try {
      const code = await dispatchBatchTransfer({
        fromBranch: fromB,
        toBranch: toB,
        devices: sendDevices,
        notes: sendNotes
      });
      showToast(
        `Dispatched #${code} (${sendDevices.length} unit${sendDevices.length === 1 ? '' : 's'}) — locked In Transit at ${formatReadableLocation(fromB.id, fromB.name)}`
      );
      setSendIds([]);
      setSendNotes('');
      setSendImeiInput('');
      focusSendInput();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to dispatch transfer.');
    } finally {
      setDispatching(false);
    }
  };

  // ---------------- RIGHT CARD: RECEIVE STOCK ----------------
  const initialReceiveBranchId =
    selectedBranchId && selectedBranchId !== 'ALL' && branches.some((b) => b.id === selectedBranchId)
      ? selectedBranchId
      : branches[0]?.id || '';

  const [receiveBranchFilter, setReceiveBranchFilter] = useState<string>(initialReceiveBranchId);

  useEffect(() => {
    if (!branches.length) return;
    setReceiveBranchFilter((prev) => {
      if (prev && prev !== 'ALL' && branches.some((b) => b.id === prev)) return prev;
      if (selectedBranchId && selectedBranchId !== 'ALL' && branches.some((b) => b.id === selectedBranchId)) {
        return selectedBranchId;
      }
      return branches[0].id;
    });
  }, [branches, selectedBranchId]);
  const [selectedBatchKey, setSelectedBatchKey] = useState<string>('');
  const [receiveImeiInput, setReceiveImeiInput] = useState('');
  const [receiveWarning, setReceiveWarning] = useState<string | null>(null);
  const [verifiedMap, setVerifiedMap] = useState<Record<string, Record<string, boolean>>>({});
  const [receiveScannerOpen, setReceiveScannerOpen] = useState(false);
  const [confirmingMissing, setConfirmingMissing] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const receiveInputRef = useRef<HTMLInputElement | null>(null);

  const incomingBatches = useMemo(
    () =>
      batches.filter(
        (b) =>
          b.status === 'in_transit' &&
          Boolean(receiveBranchFilter) &&
          b.toBranchId === receiveBranchFilter
      ),
    [batches, receiveBranchFilter]
  );

  const pendingIncomingUnitsCount = useMemo(
    () => incomingBatches.reduce((sum, b) => sum + b.pendingCount, 0),
    [incomingBatches]
  );

  const activeBatch = useMemo(() => {
    if (!incomingBatches.length) return null;
    return incomingBatches.find((b) => b.key === selectedBatchKey) || incomingBatches[0];
  }, [incomingBatches, selectedBatchKey]);

  useEffect(() => {
    if (activeBatch && activeBatch.key !== selectedBatchKey) {
      setSelectedBatchKey(activeBatch.key);
      setConfirmingMissing(false);
      setReceiveWarning(null);
    }
    if (!activeBatch && selectedBatchKey) {
      setSelectedBatchKey('');
    }
  }, [activeBatch, selectedBatchKey]);

  const activePendingItems = useMemo(
    () => (activeBatch ? activeBatch.items.filter((i) => (i.status || 'in_transit') === 'in_transit') : []),
    [activeBatch]
  );

  const activeVerifiedIds = activeBatch ? verifiedMap[activeBatch.key] || {} : {};
  const verifiedCount = activePendingItems.filter((i) => Boolean(activeVerifiedIds[i.deviceId])).length;
  const totalExpectedCount = activePendingItems.length;

  const focusReceiveInput = () => {
    window.setTimeout(() => receiveInputRef.current?.focus(), 20);
  };

  const markDeviceVerified = (batchKey: string, deviceId: string) => {
    setVerifiedMap((prev) => ({
      ...prev,
      [batchKey]: {
        ...(prev[batchKey] || {}),
        [deviceId]: true
      }
    }));
  };

  const toggleDeviceVerified = (batchKey: string, deviceId: string) => {
    setConfirmingMissing(false);
    setVerifiedMap((prev) => {
      const current = Boolean(prev[batchKey]?.[deviceId]);
      return {
        ...prev,
        [batchKey]: {
          ...(prev[batchKey] || {}),
          [deviceId]: !current
        }
      };
    });
  };

  const handleReceiveScan = (rawValue: string) => {
    const code = rawValue.replace(/\D/g, '').trim();
    setReceiveWarning(null);
    setConfirmingMissing(false);

    if (!incomingBatches.length) {
      setReceiveWarning('No incoming stock awaiting receipt.');
      setReceiveImeiInput('');
      focusReceiveInput();
      return;
    }

    if (!code || code.length < 5) {
      setReceiveWarning('Enter a valid 15-digit IMEI or last 5 digits.');
      setReceiveImeiInput('');
      focusReceiveInput();
      return;
    }

    // 1. Check active batch first
    const matchInBatch = (batch: TransferBatch) => {
      const pending = batch.items.filter((i) => (i.status || 'in_transit') === 'in_transit');
      const matches = pending.filter((i) => {
        const imei = String(i.imei || '').replace(/\D/g, '');
        return code.length === 15 ? imei === code : imei.endsWith(code);
      });
      return matches;
    };

    if (activeBatch) {
      const activeMatches = matchInBatch(activeBatch);
      if (activeMatches.length > 1 && code.length !== 15) {
        setReceiveWarning(`Multiple incoming items end with "${code}". Scan full 15-digit IMEI.`);
        setReceiveImeiInput('');
        focusReceiveInput();
        return;
      }
      if (activeMatches.length === 1) {
        const item = activeMatches[0];
        if (activeVerifiedIds[item.deviceId]) {
          setReceiveWarning(`Already verified: ${formatDeviceTitle(deviceMap.get(item.deviceId), item.deviceTitle)} (•••${item.imei.slice(-5)}).`);
        } else {
          markDeviceVerified(activeBatch.key, item.deviceId);
          showToast(`Verified ${formatDeviceTitle(deviceMap.get(item.deviceId), item.deviceTitle)} (•••${item.imei.slice(-5)})`);
        }
        setReceiveImeiInput('');
        focusReceiveInput();
        return;
      }
    }

    // 2. Check other incoming batches so scanner auto-switches seamlessly
    for (const batch of incomingBatches) {
      if (activeBatch && batch.key === activeBatch.key) continue;
      const otherMatches = matchInBatch(batch);
      if (otherMatches.length === 1) {
        const item = otherMatches[0];
        setSelectedBatchKey(batch.key);
        markDeviceVerified(batch.key, item.deviceId);
        showToast(`Switched to ${batch.displayCode} & verified •••${item.imei.slice(-5)}`);
        setReceiveImeiInput('');
        focusReceiveInput();
        return;
      }
    }

    // 3. Not found anywhere in incoming stock
    setReceiveWarning('Not in incoming stock');
    setReceiveImeiInput('');
    focusReceiveInput();
  };

  const executeReceive = async () => {
    if (!activeBatch || receiving) return;
    const checkedIds = activePendingItems
      .filter((i) => Boolean(activeVerifiedIds[i.deviceId]))
      .map((i) => i.deviceId);
    const missingCount = activePendingItems.length - checkedIds.length;

    setReceiving(true);
    try {
      await receiveBatchTransfer({
        batchTransfers: activeBatch.items,
        verifiedDeviceIds: checkedIds
      });
      setVerifiedMap((prev) => {
        const next = { ...prev };
        delete next[activeBatch.key];
        return next;
      });
      setConfirmingMissing(false);
      setReceiveWarning(null);
      setReceiveImeiInput('');
      showToast(
        missingCount > 0
          ? `Received ${checkedIds.length} unit(s) into ${activeBatch.toBranchName}; flagged ${missingCount} Missing / Discrepancy`
          : `All ${checkedIds.length} unit(s) received into ${activeBatch.toBranchName}`
      );
      focusReceiveInput();
    } catch (err) {
      setReceiveWarning(err instanceof Error ? err.message : 'Failed to receive transfer.');
    } finally {
      setReceiving(false);
    }
  };

  const handleReceiveClick = () => {
    if (!activeBatch || totalExpectedCount === 0 || receiving) return;
    const missingCount = totalExpectedCount - verifiedCount;
    if (missingCount > 0 && !confirmingMissing) {
      setConfirmingMissing(true);
      return;
    }
    void executeReceive();
  };

  // ---------------- RECENT HISTORY / DISCREPANCY LOG ----------------
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmCancelKey, setConfirmCancelKey] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const issueCount = useMemo(
    () => batches.filter((b) => b.status === 'discrepancy').length,
    [batches]
  );

  return (
    <div className="space-y-4">
      {/* Scanner Modals */}
      {sendScannerOpen && (
        <BarcodeScannerModal
          title="Scan IMEI to Transfer"
          onDetected={(code) => handleAddToSend(code)}
          onClose={() => setSendScannerOpen(false)}
        />
      )}
      {receiveScannerOpen && (
        <BarcodeScannerModal
          title="Scan Arriving IMEI to Verify"
          onDetected={(code) => handleReceiveScan(code)}
          onClose={() => setReceiveScannerOpen(false)}
        />
      )}

      {/* TWO-COLUMN SIDE-BY-SIDE CARDS */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {/* ================= LEFT CARD: TRANSFER STOCK (SEND) ================= */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {/* Card Header with Compact From -> To Row */}
          <div className="space-y-2.5 border-b border-slate-100 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <Send className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-semibold text-slate-900">Transfer Stock (Send)</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <div className="inline-flex min-w-0 flex-1 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 font-medium text-slate-600">
                <span className="shrink-0 text-slate-400">From:</span>
                <select
                  aria-label="From branch"
                  value={fromBranchId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFromBranchId(next);
                    setSendIds([]);
                    setSendError(null);
                    if (toBranchId === next) {
                      setToBranchId(branches.find((b) => b.id !== next)?.id || '');
                    }
                    focusSendInput();
                  }}
                  className="min-w-0 flex-1 bg-transparent font-semibold text-slate-800 focus:outline-none"
                >
                  <option value="">Select Branch...</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {formatReadableLocation(b.id, b.name)}
                    </option>
                  ))}
                </select>
              </div>

              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />

              <div className="inline-flex min-w-0 flex-1 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 font-medium text-slate-600">
                <span className="shrink-0 text-slate-400">To:</span>
                <select
                  aria-label="To branch"
                  value={toBranchId}
                  onChange={(e) => {
                    setToBranchId(e.target.value);
                    setSendError(null);
                    focusSendInput();
                  }}
                  className="min-w-0 flex-1 bg-transparent font-semibold text-slate-800 focus:outline-none"
                >
                  <option value="">Select Branch...</option>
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
          </div>

          {/* Single-Row Top Bar: IMEI Input + Scan | Transfer (N) */}
          <div className="space-y-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
              <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-[#171717] focus-within:ring-1 focus-within:ring-[#171717]">
                <input
                  ref={sendInputRef}
                  value={sendImeiInput}
                  disabled={!fromBranchId}
                  onChange={(e) => {
                    setSendImeiInput(e.target.value);
                    if (sendError) setSendError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddToSend(sendImeiInput);
                    }
                  }}
                  placeholder={fromBranchId ? 'Scan IMEI or last 5 digits...' : 'Select From Branch first...'}
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-50"
                />
                <button
                  type="button"
                  disabled={!fromBranchId}
                  onClick={() => setSendScannerOpen(true)}
                  title="Scan IMEI with camera"
                  aria-label="Scan IMEI with camera"
                  className="flex min-h-0 shrink-0 items-center gap-1 border-l border-slate-200 px-3 text-xs font-semibold text-[#171717] transition hover:bg-[#EFEFEF] disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Scan</span>
                </button>
              </div>

              <button
                type="button"
                disabled={dispatching || sendDevices.length === 0 || !fromBranchId || !toBranchId}
                onClick={handleDispatch}
                className="inline-flex min-h-0 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2A2A2A] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:hover:bg-slate-200"
              >
                <Truck className="h-3.5 w-3.5" />
                {dispatching ? 'Sending...' : `Transfer (${sendDevices.length})`}
              </button>
            </div>

            {sendError && (
              <p
                role="alert"
                className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{sendError}</span>
              </p>
            )}
          </div>

          {/* Selected Devices Table */}
          <div className="min-h-[260px] flex-1 overflow-x-auto bg-[#EBEBEB]">
            {sendDevices.length === 0 ? (
              <div className="flex h-[260px] flex-col items-center justify-center px-6 text-center">
                <Truck className="mb-2 h-7 w-7 text-[#9E9E9E]" />
                <p className="text-xs font-medium text-[#525252]">Scan a Ready to Sell IMEI to queue it here</p>
                <p className="mt-1 text-[11px] text-[#737373]">
                  Press <kbd className="rounded border border-[#D4D4D4] bg-[#F5F5F5] px-1 py-0.5 font-mono text-[10px] text-[#171717]">Enter</kbd> or use a USB barcode scanner for rapid batching.
                </p>
              </div>
            ) : (
              <table className="mc-table mc-table--compact">
                <thead>
                  <tr>
                    <th>Model &amp; Config</th>
                    <th>IMEI</th>
                    {!isSeller && <th className="text-right">Buy Price</th>}
                    <th className="w-12 text-right" />
                  </tr>
                </thead>
                <tbody>
                  {sendDevices.map((d) => {
                    const buy = Number(d.buyPrice ?? d.BuyingPrice ?? 0) || 0;
                    const title = formatDeviceTitle(d);
                    return (
                      <tr key={d.id}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <DeviceThumb photoUrl={d.devicePhotoUrls?.[0]} alt={title} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#171717]">{title}</p>
                              <p className="truncate text-[11.5px] text-[#646464]">
                                {formatConfiguration(d.ram || d.RAM, d.storage || d.Storage, d.color || d.Color)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap">
                          <MaskedImei imei={d.imei || d.IMEI1} />
                        </td>
                        {!isSeller && (
                          <td className="whitespace-nowrap text-right font-medium text-[#3F3F3F] mc-num">
                            {buy > 0 ? formatCurrency(buy) : '—'}
                          </td>
                        )}
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSendIds((prev) => prev.filter((id) => id !== d.id));
                              focusSendInput();
                            }}
                            title="Remove device"
                            aria-label="Remove device"
                            className="mc-action-btn !h-8 !w-8"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Card Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-[11px] text-slate-500">
            <input
              value={sendNotes}
              onChange={(e) => setSendNotes(e.target.value)}
              placeholder="Optional note / courier..."
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 placeholder:text-slate-400"
            />
            <div className="flex shrink-0 items-center gap-3 tabular-nums">
              {!isSeller && sendTotalBuy > 0 && (
                <span>
                  Value: <strong className="text-slate-800">{formatCurrency(sendTotalBuy)}</strong>
                </span>
              )}
              {sendDevices.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSendIds([]);
                    setSendError(null);
                    focusSendInput();
                  }}
                  className="min-h-0 font-semibold text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>

        {/* ================= RIGHT CARD: RECEIVE STOCK ================= */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {/* Card Header */}
          <div className="space-y-2 border-b border-slate-100 px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EFEFEF] text-[#171717]">
                  <PackageCheck className="h-3.5 w-3.5" />
                </span>
                <h2 className="text-sm font-semibold text-slate-900">Receive Stock</h2>
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                    pendingIncomingUnitsCount > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {pendingIncomingUnitsCount}
                </span>
              </div>

              {/* Specific Receiving Branch selector (only Admin can switch branches) */}
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
                <MapPin className="h-3 w-3 text-slate-400" />
                <span className="text-slate-400">To:</span>
                {isAdmin ? (
                  <select
                    aria-label="Receiving branch"
                    value={receiveBranchFilter}
                    onChange={(e) => {
                      setReceiveBranchFilter(e.target.value);
                      setConfirmingMissing(false);
                      setReceiveWarning(null);
                      focusReceiveInput();
                    }}
                    className="bg-transparent font-semibold text-slate-800 focus:outline-none"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {formatReadableLocation(b.id, b.name)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-semibold text-slate-800">
                    {receiveBranchFilter ? formatReadableLocation(receiveBranchFilter, branchName(receiveBranchFilter)) : 'Select Branch...'}
                  </span>
                )}
              </div>
            </div>

            <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Only verified devices move location on Receive.</span>
            </p>
          </div>

          {/* Single-Row Top Bar: IMEI Input + Scan | Receive (verified/total) */}
          <div className="space-y-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
              <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-[#171717] focus-within:ring-1 focus-within:ring-[#171717]">
                <input
                  ref={receiveInputRef}
                  value={receiveImeiInput}
                  onChange={(e) => {
                    setReceiveImeiInput(e.target.value);
                    if (receiveWarning) setReceiveWarning(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleReceiveScan(receiveImeiInput);
                    }
                  }}
                  placeholder="Scan arriving IMEI or last 5 digits..."
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setReceiveScannerOpen(true)}
                  title="Scan arriving IMEI with camera"
                  aria-label="Scan arriving IMEI with camera"
                  className="flex min-h-0 shrink-0 items-center gap-1 border-l border-slate-200 px-3 text-xs font-semibold text-[#171717] transition hover:bg-[#EFEFEF]"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Scan</span>
                </button>
              </div>

              <button
                type="button"
                disabled={receiving || !activeBatch || verifiedCount === 0}
                onClick={handleReceiveClick}
                className="inline-flex min-h-0 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2A2A2A] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:hover:bg-slate-200"
              >
                <PackageCheck className="h-3.5 w-3.5" />
                {receiving
                  ? 'Receiving...'
                  : `Receive (${verifiedCount}/${totalExpectedCount})`}
              </button>
            </div>

            {receiveWarning && (
              <p
                role="alert"
                className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{receiveWarning}</span>
              </p>
            )}

            {confirmingMissing && activeBatch && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                <span className="font-medium">
                  {totalExpectedCount - verifiedCount} unscanned device(s) will stay in {activeBatch.fromBranchName} and be flagged <strong>Missing / Discrepancy</strong>.
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={receiving}
                    onClick={executeReceive}
                    className="min-h-0 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingMissing(false)}
                    className="min-h-0 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Compact Batch Selector Pills (only shown when 2+ incoming batches exist) */}
            {incomingBatches.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {incomingBatches.map((b) => {
                  const isActive = activeBatch?.key === b.key;
                  const bVerified = b.items.filter(
                    (i) => (i.status || 'in_transit') === 'in_transit' && verifiedMap[b.key]?.[i.deviceId]
                  ).length;
                  return (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => {
                        setSelectedBatchKey(b.key);
                        setConfirmingMissing(false);
                        setReceiveWarning(null);
                        focusReceiveInput();
                      }}
                      className={`min-h-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        isActive
                          ? 'bg-[#171717] text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span className="font-mono">{b.displayCode}</span>
                      <span className="ml-1 opacity-75">
                        · {b.fromBranchName.replace(/ Branch$/i, '')} ({bVerified}/{b.pendingCount})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Incoming Devices Table */}
          <div className="min-h-[260px] flex-1 overflow-x-auto bg-[#EBEBEB]">
            {!activeBatch ? (
              <div className="flex h-[260px] flex-col items-center justify-center px-6 text-center">
                <CheckCircle2 className="mb-2 h-7 w-7 text-[#9E9E9E]" />
                <p className="text-xs font-medium text-[#525252]">No incoming stock pending receipt</p>
                <p className="mt-1 text-[11px] text-[#737373]">
                  Dispatched batches headed to this branch will appear here automatically.
                </p>
              </div>
            ) : (
              <table className="mc-table mc-table--compact">
                <thead>
                  <tr>
                    <th>Model &amp; Config</th>
                    <th>IMEI</th>
                    <th>From Branch</th>
                    <th className="text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {activePendingItems.map((item) => {
                    const isVerified = Boolean(activeVerifiedIds[item.deviceId]);
                    const liveDev = deviceMap.get(item.deviceId);
                    const title = formatDeviceTitle(liveDev, item.deviceTitle);
                    return (
                      <tr
                        key={item.id}
                        onClick={() => toggleDeviceVerified(activeBatch.key, item.deviceId)}
                        title="Click or scan IMEI to toggle verification"
                        className={`cursor-pointer ${isVerified ? 'mc-row-selected' : ''}`}
                      >
                        <td>
                          <div className="flex items-center gap-2.5">
                            <DeviceThumb photoUrl={liveDev?.devicePhotoUrls?.[0]} alt={title} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#171717]">{title}</p>
                              <p className="truncate text-[11.5px] text-[#646464]">
                                {formatItemConfig(item, deviceMap)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap">
                          <MaskedImei imei={item.imei} />
                        </td>
                        <td className="whitespace-nowrap text-[#525252]">
                          {activeBatch.fromBranchName}
                        </td>
                        <td className="whitespace-nowrap text-right">
                          {isVerified ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#DCE8E2] px-2.5 py-1 text-[11px] font-medium text-[#1A4A33]">
                              <CheckCircle2 className="h-3 w-3" /> Verified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#DFDFDF] px-2.5 py-1 text-[11px] font-medium text-[#525252]">
                              Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Card Footer */}
          {activeBatch && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-[11px] text-slate-500">
              <span className="truncate">
                Batch <strong className="font-mono text-slate-800">{activeBatch.displayCode}</strong>
                {' · '}
                Sent by {activeBatch.transferredBy}
              </span>
              <span className="shrink-0 tabular-nums">
                {activeBatch.toBranchName}
              </span>
            </div>
          )}
        </section>
      </div>

      {/* COMPACT TRANSFER LOG / CANCEL & DISCREPANCY RESOLUTION */}
      <div className="mc-table-shell">
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className="flex min-h-0 w-full items-center justify-between bg-[#E3E3E3] px-5 py-3.5 text-left transition hover:bg-[#DCDCDC]"
        >
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#171717]">
            <History className="h-4 w-4 text-[#646464]" />
            <span>Transfer History &amp; Actions</span>
            <span className="rounded-full bg-[#D5D5D5] px-2.5 py-0.5 text-[11px] font-semibold text-[#3F3F3F] mc-num">
              {batches.length}
            </span>
            {issueCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EBD9D9] px-2.5 py-0.5 text-[11px] font-semibold text-[#6B2121]">
                <AlertTriangle className="h-3 w-3" /> {issueCount} issue{issueCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
          {batches.length > 0 && (historyOpen ? (
            <ChevronUp className="h-4 w-4 text-[#646464]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#646464]" />
          ))}
        </button>

        {batches.length === 0 ? (
          <div className="border-t border-[#D8D8D8] px-5 py-6 text-center text-xs text-[#646464]">
            No transfers recorded yet.
          </div>
        ) : historyOpen && (
          <div className="overflow-x-auto border-t border-[#D8D8D8]">
            <table className="mc-table min-w-[700px] lg:min-w-0">
                <thead>
                  <tr>
                    <th>Transfer ID</th>
                    <th>Route</th>
                    <th>Units</th>
                    <th>Sent By / Date</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((b) => {
                    const badge = getBatchBadge(b.status);
                    const discrepancyItems = b.items.filter((i) => i.status === 'discrepancy');
                    return (
                      <React.Fragment key={b.key}>
                        <tr>
                          <td className="whitespace-nowrap font-mono text-[13px] font-semibold text-[#171717] mc-num">
                            {b.displayCode}
                          </td>
                          <td className="whitespace-nowrap text-[#525252]">
                            <span className="inline-flex items-center gap-1">
                              {b.fromBranchName}
                              <ArrowRight className="h-3 w-3 text-[#737373]" />
                              <span className="font-medium text-[#171717]">{b.toBranchName}</span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap mc-num">
                            <span className="font-medium text-[#171717]">{b.unitCount}</span>
                            {!isSeller && b.totalBuyValue > 0 && (
                              <span className="ml-1 text-[#646464]">· {formatCurrency(b.totalBuyValue)}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap">
                            <span className="font-medium text-[#171717]">{b.transferredBy}</span>
                            <span className="block text-[11.5px] text-[#646464] mc-num">{formatDateTime(b.timestamp)}</span>
                          </td>
                          <td className="whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${badge.className}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
                              {badge.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap text-right">
                            {b.status === 'in_transit' && confirmCancelKey !== b.key && (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelKey(b.key)}
                                className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1.5 text-[11.5px] font-semibold text-[#6B2121] transition hover:bg-[#EBD9D9]"
                              >
                                Cancel
                              </button>
                            )}
                            {b.status === 'in_transit' && confirmCancelKey === b.key && (
                              <span className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={actionBusyId === b.key}
                                  onClick={async () => {
                                    setActionBusyId(b.key);
                                    try {
                                      const n = await cancelBatchTransfer(b.items);
                                      showToast(`Cancelled ${b.displayCode} — ${n} unit(s) reverted to Ready to Sell`);
                                      setConfirmCancelKey(null);
                                    } catch (err) {
                                      showToast(err instanceof Error ? err.message : 'Cancel failed');
                                    } finally {
                                      setActionBusyId(null);
                                    }
                                  }}
                                  className="min-h-0 rounded-full bg-[#9B3131] px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelKey(null)}
                                  className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-2.5 py-1 text-[11px] text-[#3F3F3F]"
                                >
                                  Keep
                                </button>
                              </span>
                            )}
                            {b.status !== 'in_transit' && b.receivedBy && (
                              <span className="text-[12px] text-[#646464]">
                                {b.receivedBy}
                              </span>
                            )}
                          </td>
                        </tr>
                        {discrepancyItems.map((item) => (
                          <tr key={item.id} className="!bg-[#EDE5E5]">
                            <td colSpan={6} className="px-6 py-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                <span className="inline-flex items-center gap-2 text-[#6B2121]">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#9B3131]" />
                                  <strong>{formatDeviceTitle(deviceMap.get(item.deviceId), item.deviceTitle)}</strong>
                                  <MaskedImei imei={item.imei} />
                                  <span className="rounded-full bg-[#EBD9D9] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#6B2121]">
                                    Missing / Discrepancy
                                  </span>
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={actionBusyId === item.id}
                                    onClick={async () => {
                                      setActionBusyId(item.id);
                                      try {
                                        await resolveDiscrepancyTransfer(item, 'return_to_sender');
                                        showToast(`Returned ${item.deviceTitle} to Ready to Sell at sender`);
                                      } catch (err) {
                                        showToast(err instanceof Error ? err.message : 'Resolve failed');
                                      } finally {
                                        setActionBusyId(null);
                                      }
                                    }}
                                    className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1 font-semibold text-[#171717] hover:bg-white"
                                  >
                                    Found at Sender
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actionBusyId === item.id}
                                    onClick={async () => {
                                      setActionBusyId(item.id);
                                      try {
                                        await resolveDiscrepancyTransfer(item, 'confirm_received');
                                        showToast(`Moved ${item.deviceTitle} to ${b.toBranchName}`);
                                      } catch (err) {
                                        showToast(err instanceof Error ? err.message : 'Resolve failed');
                                      } finally {
                                        setActionBusyId(null);
                                      }
                                    }}
                                    className="min-h-0 rounded-full bg-[#171717] px-3 py-1 font-semibold text-white hover:bg-[#2A2A2A]"
                                  >
                                    Confirm Received
                                  </button>
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
          </div>
        )}
      </div>
    </div>
  );
};
