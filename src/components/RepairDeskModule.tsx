import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Tag,
  Wrench,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceThumb } from './DeviceDataTable';
import { DeviceGrade, DeviceStatus, PaymentMode, PhoneDevice, RepairTicket } from '../types/models';
import { formatCurrency, formatDate, formatDateTime } from '../services/gstAndMath';
import { shareWhatsAppText } from '../services/exporters';
import {
  buildCustomerServiceInvoicePdfBlob,
  buildCustomerServiceNotificationMessage,
  exportCustomerServiceInvoicePdf,
  getServiceInvoiceTotals,
  getServiceTicketTitle,
  printCustomerServiceInvoice,
  printRepairServiceLabel,
  printServiceAcknowledgementSlip
} from '../services/repairExporters';
import {
  formatBrandModelLabel,
  formatConfiguration,
  formatReadableLocation,
  splitMaskedImei
} from '../utils/stockDisplay';
import { BarcodeScannerModal, CameraCaptureModal } from './BarcodeWidgets';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from './PhotoGalleryLightbox';

type RepairSubTab = 'inventory' | 'service';

function isInventoryTicket(t: RepairTicket): boolean {
  if (t.repairType === 'inventory') return true;
  if (t.repairType === 'customer_service') return false;
  return Boolean(t.deviceId);
}

function getInventoryStageBadge(t: RepairTicket): { label: string; cls: string; dot: string } {
  if (t.stage === 'Awaiting Cost Approval' || t.costApprovalStatus === 'pending') {
    return { label: 'Awaiting Cost Approval', cls: 'bg-[#ECE4CF] text-[#524014]', dot: 'bg-[#917121]' };
  }
  if (t.stage === 'Rejected' || t.costApprovalStatus === 'rejected') {
    return { label: 'Cost Rejected', cls: 'bg-[#EBD9D9] text-[#6B2121]', dot: 'bg-[#9B3131]' };
  }
  if (t.stage === 'Repairing') {
    return { label: 'In Repair', cls: 'bg-[#DCE3EC] text-[#1E2E42]', dot: 'bg-[#3C5878]' };
  }
  if (t.stage === 'Ready' || t.stage === 'Delivered') {
    return { label: 'Ready to Sell', cls: 'bg-[#DCE8E2] text-[#1A4A33]', dot: 'bg-[#2C7250]' };
  }
  if (t.stage === 'Diagnosed') {
    return {
      label: t.costApprovalStatus === 'approved' ? 'Approved · Ready' : 'Diagnosed',
      cls: 'bg-[#E2DFEA] text-[#332B4A]',
      dot: 'bg-[#635687]'
    };
  }
  return { label: 'Awaiting Diagnosis', cls: 'bg-[#DFDFDF] text-[#3B3B3B]', dot: 'bg-[#737373]' };
}

function getServiceStageBadge(t: RepairTicket): { label: string; cls: string; dot: string } {
  if (t.stage === 'Delivered') {
    return { label: 'Delivered', cls: 'bg-[#DFDFDF] text-[#3B3B3B]', dot: 'bg-[#737373]' };
  }
  if (t.stage === 'Ready') {
    return { label: 'Ready for Pickup', cls: 'bg-[#DCE8E2] text-[#1A4A33]', dot: 'bg-[#2C7250]' };
  }
  if (t.stage === 'Repairing') {
    return { label: 'In Repair', cls: 'bg-[#DCE3EC] text-[#1E2E42]', dot: 'bg-[#3C5878]' };
  }
  if (t.stage === 'Diagnosed') {
    return { label: 'Diagnosed', cls: 'bg-[#E2DFEA] text-[#332B4A]', dot: 'bg-[#635687]' };
  }
  return { label: 'New', cls: 'bg-[#ECE4CF] text-[#524014]', dot: 'bg-[#917121]' };
}

function MaskedImei({ imei }: { imei?: string }) {
  const parts = splitMaskedImei(imei);
  if (!parts) return <span className="font-mono text-xs text-[#737373]">—</span>;
  return (
    <span className="font-mono text-[12.5px] tracking-tight text-[#646464] mc-num">
      <span>{parts.prefix}</span>
      <span className="text-[#9A9A9A]">{parts.mask}</span>
      <span className="font-semibold text-[#171717]">{parts.tail}</span>
    </span>
  );
}

export const RepairDeskModule: React.FC = () => {
  const {
    devices,
    repairTickets,
    branches,
    selectedBranchId,
    shopConfig,
    isAdmin,
    branchName,
    uploadCompressedImage,
    uploadFileToStorage,
    attachFilesToRecords,
    createInventoryTicketFromDevice,
    createCustomerServiceTicket,
    saveRepairDiagnosis,
    reviewRepairCostApproval,
    startRepairWork,
    updateCustomerServiceRepair,
    completeInventoryRepair,
    completeCustomerService,
    recordServicePaymentAndDelivery,
    markCustomerServiceNotified,
    showToast
  } = useMobiCart();

  const [subTab, setSubTab] = useState<RepairSubTab>('inventory');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [busy, setBusy] = useState(false);

  // Split tickets cleanly between Inventory Repair & Customer Service
  const inventoryTickets = useMemo(
    () => repairTickets.filter(isInventoryTicket).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)),
    [repairTickets]
  );
  const serviceTickets = useMemo(
    () => repairTickets.filter((t) => !isInventoryTicket(t)).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)),
    [repairTickets]
  );

  // Detect any existing Under Repair inventory devices that don't yet have an active repair ticket
  const unTicketedUnderRepairDevices = useMemo(() => {
    const activeDevIds = new Set(
      inventoryTickets
        .filter((t) => t.stage !== 'Ready' && t.stage !== 'Delivered' && t.deviceId)
        .map((t) => t.deviceId!)
    );
    return devices.filter((d) => d.status === DeviceStatus.IN_REPAIR && !activeDevIds.has(d.id));
  }, [devices, inventoryTickets]);

  // Dashboard Summary Counts
  const invCounts = useMemo(() => {
    return {
      awaitingDiagnosis: inventoryTickets.filter((t) => t.stage === 'Received' || t.stage === 'Rejected').length,
      awaitingApproval: inventoryTickets.filter((t) => t.stage === 'Awaiting Cost Approval' || t.costApprovalStatus === 'pending').length,
      inRepair: inventoryTickets.filter((t) => t.stage === 'Repairing' || t.stage === 'Diagnosed').length,
      readyToSell: inventoryTickets.filter((t) => t.stage === 'Ready' || t.stage === 'Delivered').length
    };
  }, [inventoryTickets]);

  const srvCounts = useMemo(() => {
    return {
      newTickets: serviceTickets.filter((t) => t.stage === 'Received').length,
      inRepair: serviceTickets.filter((t) => t.stage === 'Diagnosed' || t.stage === 'Repairing').length,
      readyForPickup: serviceTickets.filter((t) => t.stage === 'Ready').length
    };
  }, [serviceTickets]);

  const filteredInv = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return inventoryTickets;
    return inventoryTickets.filter((t) =>
      `${t.ticketNumber} ${t.purchaseId || ''} ${t.imei} ${getServiceTicketTitle(t)} ${t.customerName}`
        .toLowerCase()
        .includes(q)
    );
  }, [inventoryTickets, search]);

  const filteredSrv = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return serviceTickets;
    return serviceTickets.filter((t) =>
      `${t.ticketNumber} ${t.serviceInvoiceNumber || ''} ${t.imei} ${getServiceTicketTitle(t)} ${t.customerName} ${t.customerPhone}`
        .toLowerCase()
        .includes(q)
    );
  }, [serviceTickets, search]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      showToast('IMEI copied');
      window.setTimeout(() => setCopiedId((p) => (p === key ? null : p)), 1400);
    } catch {
      showToast('Copy failed');
    }
  };

  // ---------------- INVENTORY REPAIR DRAWER ----------------
  const [activeInvId, setActiveInvId] = useState<string | null>(null);
  const activeInv = useMemo(
    () => inventoryTickets.find((t) => t.id === activeInvId) || null,
    [inventoryTickets, activeInvId]
  );

  // Diagnosis state
  const [dFault, setDFault] = useState('');
  const [dDesc, setDDesc] = useState('');
  const [dParts, setDParts] = useState('');
  const [dPartsCost, setDPartsCost] = useState('');
  const [dLaborCost, setDLaborCost] = useState('');
  const [dNotes, setDNotes] = useState('');
  const [dRejectReason, setDRejectReason] = useState('');
  const [dNewSellPrice, setDNewSellPrice] = useState('');

  // Inventory Completion state
  const [cActualCost, setCActualCost] = useState('');
  const [cPartsUsed, setCPartsUsed] = useState('');
  const [cFinalDesc, setCFinalDesc] = useState('');
  const [cCondition, setCCondition] = useState('Good / Tested OK');
  const [cGrade, setCGrade] = useState<string>(DeviceGrade.A);

  const openInvDrawer = (t: RepairTicket) => {
    setActiveInvId(t.id);
    setDFault(t.actualFault || '');
    setDDesc(t.repairDescription || '');
    setDParts(t.requiredSpareParts || '');
    setDPartsCost(String(t.estimatedPartsCost ?? t.sparePartsCost ?? 0));
    setDLaborCost(String(t.estimatedLaborCost ?? t.laborCharge ?? 0));
    setDNotes(t.technicianNotes || '');
    setDRejectReason(t.costRejectionReason || '');
    const linkedDev =
      (t.deviceId ? devices.find((d) => d.id === t.deviceId) : undefined) ||
      devices.find((d) => t.imei && d.imei === t.imei && d.status !== DeviceStatus.SOLD);
    const curSell = Number(linkedDev?.targetSellPrice ?? linkedDev?.SellingPrice ?? 0) || 0;
    const estExtra = Number(t.estimatedExtraCost ?? t.totalCharge ?? 0) || 0;
    const suggestedSell =
      t.approvedSellingPrice && t.approvedSellingPrice > 0
        ? t.approvedSellingPrice
        : curSell > 0
          ? curSell + estExtra
          : 0;
    setDNewSellPrice(suggestedSell > 0 ? String(Math.round(suggestedSell)) : '');
    setCActualCost(String(t.actualRepairExpenses ?? t.estimatedExtraCost ?? t.totalCharge ?? 0));
    setCPartsUsed(t.sparePartsUsed || t.requiredSpareParts || '');
    setCFinalDesc(t.finalRepairDescription || t.repairDescription || '');
    setCCondition(t.updatedCondition || 'Repaired & Tested OK');
    setCGrade(t.updatedGrade || t.grade || DeviceGrade.A);
  };

  // ---------------- CUSTOMER SERVICE: NEW TICKET DRAWER ----------------
  const [newSrvOpen, setNewSrvOpen] = useState(false);
  const [srvScannerOpen, setSrvScannerOpen] = useState(false);
  const [srvCameraOpen, setSrvCameraOpen] = useState(false);
  const [sCustName, setSCustName] = useState('');
  const [sCustPhone, setSCustPhone] = useState('');
  const [sImei, setSImei] = useState('');
  const [sBrand, setSBrand] = useState('');
  const [sModel, setSModel] = useState('');
  const [sRam, setSRam] = useState('');
  const [sStorage, setSStorage] = useState('');
  const [sColor, setSColor] = useState('');
  const [sProblem, setSProblem] = useState('');
  const [sCondition, setSCondition] = useState('');
  const [sPhotos, setSPhotos] = useState<string[]>([]);
  const [sUploading, setSUploading] = useState(false);

  const resetNewSrvForm = () => {
    setSCustName('');
    setSCustPhone('');
    setSImei('');
    setSBrand('');
    setSModel('');
    setSRam('');
    setSStorage('');
    setSColor('');
    setSProblem('');
    setSCondition('');
    setSPhotos([]);
  };

  // ---------------- CUSTOMER SERVICE: WORKFLOW DRAWER ----------------
  const [activeSrvId, setActiveSrvId] = useState<string | null>(null);
  const activeSrv = useMemo(
    () => serviceTickets.find((t) => t.id === activeSrvId) || null,
    [serviceTickets, activeSrvId]
  );

  // Service diagnosis & repair states
  const [sdFault, setSdFault] = useState('');
  const [sdParts, setSdParts] = useState('');
  const [sdEstCharge, setSdEstCharge] = useState('');
  const [sdEta, setSdEta] = useState('');
  const [sdNotes, setSdNotes] = useState('');

  const [srPartsUsed, setSrPartsUsed] = useState('');
  const [srInternalCost, setSrInternalCost] = useState('');
  const [srDesc, setSrDesc] = useState('');
  const [srFinalCharge, setSrFinalCharge] = useState('');
  const [srComponents, setSrComponents] = useState('');
  const [srTaxRate, setSrTaxRate] = useState('0');
  const [srWarranty, setSrWarranty] = useState('30 Days');

  const [spPaid, setSpPaid] = useState('');
  const [spMode, setSpMode] = useState<string>(PaymentMode.CASH);

  const openSrvDrawer = (t: RepairTicket) => {
    setActiveSrvId(t.id);
    setSdFault(t.actualFault || '');
    setSdParts(t.requiredSpareParts || '');
    setSdEstCharge(String(t.finalServiceCharge ?? t.totalCharge ?? 0));
    setSdEta(t.estimatedCompletionTime || '');
    setSdNotes(t.technicianNotes || '');

    setSrPartsUsed(t.sparePartsUsed || t.requiredSpareParts || '');
    setSrInternalCost(String(t.actualRepairExpenses ?? 0));
    setSrDesc(t.finalRepairDescription || t.repairDescription || '');
    setSrFinalCharge(String(t.finalServiceCharge ?? t.totalCharge ?? 0));
    setSrComponents(t.componentsReplaced || t.sparePartsUsed || '');
    setSrTaxRate(String(t.taxRatePercent ?? 0));
    setSrWarranty(t.repairWarranty || '30 Days');

    const totals = getServiceInvoiceTotals(t);
    setSpPaid(String(totals.paid > 0 ? totals.paid : totals.total));
    setSpMode(t.paymentMode || PaymentMode.CASH);
  };

  return (
    <div className="space-y-4">
      {/* TWO SUB-TABS ONLY: Inventory Repair | Customer Service */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/90 p-1">
          <button
            type="button"
            onClick={() => {
              setSubTab('inventory');
              setSearch('');
            }}
            className={`inline-flex min-h-0 items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              subTab === 'inventory'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Inventory Repair</span>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
              {inventoryTickets.filter((t) => t.stage !== 'Ready' && t.stage !== 'Delivered').length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('service');
              setSearch('');
            }}
            className={`inline-flex min-h-0 items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              subTab === 'service'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Customer Service</span>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
              {serviceTickets.filter((t) => t.stage !== 'Delivered').length}
            </span>
          </button>
        </div>

        {subTab === 'service' && (
          <button
            type="button"
            onClick={() => {
              resetNewSrvForm();
              setNewSrvOpen(true);
            }}
            className="inline-flex min-h-0 items-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#2A2A2A]"
          >
            <Plus className="h-3.5 w-3.5" /> New Service Ticket
          </button>
        )}
      </div>

      {/* ================= INVENTORY REPAIR SUB-TAB ================= */}
      {subTab === 'inventory' ? (
        <div className="space-y-4">
          {/* 4 Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Awaiting Diagnosis</p>
              <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">{invCounts.awaitingDiagnosis}</p>
            </div>
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">Awaiting Cost Approval</p>
              <p className="mt-1.5 text-xl font-bold text-amber-900 tabular-nums">{invCounts.awaitingApproval}</p>
            </div>
            <div className="rounded-2xl border border-[#DCDCDC]/80 bg-[#EFEFEF]/40 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#333333]">In Repair</p>
              <p className="mt-1.5 text-xl font-bold text-[#171717] tabular-nums">{invCounts.inRepair}</p>
            </div>
            <div className="rounded-2xl border border-[#DCDCDC]/80 bg-[#EFEFEF]/40 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#234E29]">Ready to Sell</p>
              <p className="mt-1.5 text-xl font-bold text-[#171717] tabular-nums">{invCounts.readyToSell}</p>
            </div>
          </div>

          {/* Un-ticketed Under Repair devices detected from existing inventory */}
          {unTicketedUnderRepairDevices.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  {unTicketedUnderRepairDevices.length} Under Repair device{unTicketedUnderRepairDevices.length === 1 ? '' : 's'} in stock without a ticket
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {unTicketedUnderRepairDevices.map((d: PhoneDevice) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const no = await createInventoryTicketFromDevice(d);
                        showToast(`Created repair ticket ${no} from stock`);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Failed to create ticket');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex min-h-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-amber-100/60"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#171717]" />
                    {formatBrandModelLabel(d.brand || d.Brand, d.model || d.Model)} (•••{(d.imei || '').slice(-5)})
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Search */}
          <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white px-3 focus-within:border-[#171717] focus-within:ring-1 focus-within:ring-[#171717]">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Ticket #, Purchase ID, IMEI, model, or seller..."
              className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Inventory Repair Table */}
          <div className="mc-table-shell">
            {filteredInv.length === 0 ? (
              <div className="p-12 text-center text-xs text-[#646464]">
                No inventory repair tickets yet. Devices marked <strong>Under Repair</strong> during purchase automatically appear here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="mc-table min-w-[780px] xl:min-w-0">
                  <thead>
                    <tr>
                      <th>Ticket ID</th>
                      <th>Device</th>
                      <th>IMEI</th>
                      <th>Purchase Ref</th>
                      <th className="text-right">Orig. Cost</th>
                      <th className="text-right">Repair Cost</th>
                      <th className="text-right">Revised Cost</th>
                      <th>Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInv.map((t) => {
                      const badge = getInventoryStageBadge(t);
                      const orig = Number(t.originalPurchaseCost ?? 0) || 0;
                      const rep = Number(t.actualRepairExpenses ?? t.estimatedExtraCost ?? t.totalCharge ?? 0) || 0;
                      const rev = orig + rep;
                      const title = getServiceTicketTitle(t);
                      return (
                        <tr
                          key={t.id}
                          onClick={() => openInvDrawer(t)}
                          className="cursor-pointer"
                        >
                          <td className="whitespace-nowrap font-mono text-[13px] font-semibold text-[#171717] mc-num">
                            {t.ticketNumber}
                          </td>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <DeviceThumb photoUrl={t.devicePhotoUrls?.[0]} alt={title} />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-[#171717]">{title}</p>
                                <p className="truncate text-[11.5px] text-[#646464]">{formatConfiguration(t.ram, t.storage, t.color)}</p>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap">
                            <MaskedImei imei={t.imei} />
                          </td>
                          <td className="whitespace-nowrap font-mono text-[12px] text-[#646464] mc-num">
                            {t.purchaseId || '—'}
                          </td>
                          <td className="whitespace-nowrap text-right text-[#3F3F3F] mc-num">
                            {formatCurrency(orig)}
                          </td>
                          <td className="whitespace-nowrap text-right font-medium text-[#525252] mc-num">
                            {formatCurrency(rep)}
                          </td>
                          <td className="whitespace-nowrap text-right font-semibold text-[#171717] mc-num">
                            {formatCurrency(rev)}
                          </td>
                          <td className="whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${badge.cls}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                              {badge.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openInvDrawer(t);
                              }}
                              className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#171717] transition hover:bg-[#171717] hover:text-white"
                            >
                              {t.stage === 'Awaiting Cost Approval' && isAdmin ? 'Review' : 'Open'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ================= CUSTOMER SERVICE SUB-TAB ================= */
        <div className="space-y-4">
          {/* 3 Summary Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">New Tickets</p>
              <p className="mt-1.5 text-xl font-bold text-amber-900 tabular-nums">{srvCounts.newTickets}</p>
            </div>
            <div className="rounded-2xl border border-[#DCDCDC]/80 bg-[#EFEFEF]/40 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#333333]">In Repair</p>
              <p className="mt-1.5 text-xl font-bold text-[#171717] tabular-nums">{srvCounts.inRepair}</p>
            </div>
            <div className="rounded-2xl border border-[#DCDCDC]/80 bg-[#EFEFEF]/40 px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#234E29]">Ready for Pickup</p>
              <p className="mt-1.5 text-xl font-bold text-[#171717] tabular-nums">{srvCounts.readyForPickup}</p>
            </div>
          </div>

          {/* Search */}
          <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white px-3 focus-within:border-[#171717] focus-within:ring-1 focus-within:ring-[#171717]">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SRV- ticket, invoice #, IMEI, customer name or mobile..."
              className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Customer Service Table */}
          <div className="mc-table-shell">
            {filteredSrv.length === 0 ? (
              <div className="p-12 text-center text-xs text-[#646464]">
                No walk-in customer service tickets yet. Click <strong>+ New Service Ticket</strong> to create one.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="mc-table min-w-[780px] xl:min-w-0">
                  <thead>
                    <tr>
                      <th>Ticket ID</th>
                      <th>Customer</th>
                      <th>Device</th>
                      <th>IMEI</th>
                      <th>Reported Problem</th>
                      <th className="text-right">Charge</th>
                      <th className="text-right">Balance</th>
                      <th>Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSrv.map((t) => {
                      const badge = getServiceStageBadge(t);
                      const totals = getServiceInvoiceTotals(t);
                      const title = getServiceTicketTitle(t);
                      return (
                        <tr
                          key={t.id}
                          onClick={() => openSrvDrawer(t)}
                          className="cursor-pointer"
                        >
                          <td className="whitespace-nowrap font-mono text-[13px] font-semibold text-[#171717] mc-num">
                            {t.ticketNumber}
                            {t.serviceInvoiceNumber && (
                              <span className="block text-[11px] font-normal text-[#646464]">{t.serviceInvoiceNumber}</span>
                            )}
                          </td>
                          <td>
                            <p className="font-medium text-[#171717]">{t.customerName}</p>
                            <p className="font-mono text-[11.5px] text-[#646464] mc-num">{t.customerPhone || '—'}</p>
                          </td>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <DeviceThumb photoUrl={t.devicePhotoUrls?.[0]} alt={title} />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-[#171717]">{title}</p>
                                <p className="truncate text-[11.5px] text-[#646464]">{formatConfiguration(t.ram, t.storage, t.color)}</p>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap">
                            <MaskedImei imei={t.imei} />
                          </td>
                          <td className="max-w-[180px] truncate text-[#525252]">
                            {t.issueDescription || '—'}
                          </td>
                          <td className="whitespace-nowrap text-right font-medium text-[#171717] mc-num">
                            {totals.total > 0 ? formatCurrency(totals.total) : '—'}
                          </td>
                          <td className={`whitespace-nowrap text-right font-semibold mc-num ${totals.balance > 0 ? 'mc-loss' : 'text-[#737373]'}`}>
                            {totals.total > 0 ? formatCurrency(totals.balance) : '—'}
                          </td>
                          <td className="whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${badge.cls}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                              {badge.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSrvDrawer(t);
                              }}
                              className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#171717] transition hover:bg-[#171717] hover:text-white"
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= INVENTORY REPAIR WORKFLOW DRAWER ================= */}
      {activeInv && (() => {
        const badge = getInventoryStageBadge(activeInv);
        const linkedDev =
          (activeInv.deviceId ? devices.find((d) => d.id === activeInv.deviceId) : undefined) ||
          devices.find((d) => activeInv.imei && d.imei === activeInv.imei && d.status !== DeviceStatus.SOLD);
        const origCost = Number(activeInv.originalPurchaseCost ?? linkedDev?.buyPrice ?? linkedDev?.BuyingPrice ?? 0) || 0;
        const curSellPrice = Number(linkedDev?.targetSellPrice ?? linkedDev?.SellingPrice ?? 0) || 0;
        const estExtraApproved = Number(activeInv.estimatedExtraCost ?? activeInv.totalCharge ?? 0) || 0;
        const proposedTotalCost = origCost + estExtraApproved;
        const parsedNewSell = Number(dNewSellPrice);
        const effectiveNewSell = Number.isFinite(parsedNewSell) && parsedNewSell > 0 ? Math.round(parsedNewSell) : curSellPrice > 0 ? curSellPrice + estExtraApproved : 0;
        const estTotal = (Number(dPartsCost) || 0) + (Number(dLaborCost) || 0);
        const actualNum = Number(cActualCost) || 0;
        const liveRevised = origCost + actualNum;

        return (
          <div className="mc-backdrop-in fixed inset-0 z-50 flex justify-end bg-[#171717]/35 backdrop-blur-[2px]" onClick={() => setActiveInvId(null)}>
            <div className="mc-drawer-in flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono text-base font-bold text-[#171717]">{activeInv.ticketNumber}</h2>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-slate-700">
                    {getServiceTicketTitle(activeInv)} · {formatConfiguration(activeInv.ram, activeInv.storage, activeInv.color)}
                  </p>
                </div>
                <button type="button" onClick={() => setActiveInvId(null)} className="min-h-0 rounded-full p-2 text-slate-400 hover:bg-slate-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
                {/* Auto-populated read-only Purchase & Device Details */}
                <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Purchase ID</span>
                    <p className="font-mono font-semibold text-slate-900">{activeInv.purchaseId || '—'}</p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Branch</span>
                    <p className="font-semibold text-slate-900">{formatReadableLocation(activeInv.branchId, branchName(activeInv.branchId))}</p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">IMEI</span>
                    <p className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900">
                      {activeInv.imei || '—'}
                      {activeInv.imei && (
                        <button type="button" onClick={() => copyText(`inv-${activeInv.id}`, activeInv.imei)} className="min-h-0 p-0.5 text-slate-400 hover:text-[#171717]">
                          {copiedId === `inv-${activeInv.id}` ? <Check className="h-3 w-3 text-[#171717]" /> : <Copy className="h-3 w-3" />}
                        </button>
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Seller / Vendor</span>
                    <p className="font-semibold text-slate-900">{activeInv.customerName || '—'}</p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Original Purchase Cost</span>
                    <p className="font-bold text-slate-900">{formatCurrency(origCost)}</p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Grade</span>
                    <p className="font-semibold text-slate-900">{activeInv.grade || '—'}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Reported Defect</span>
                    <p className="font-medium text-slate-800">{activeInv.issueDescription || '—'}</p>
                  </div>
                </div>

                {/* Step 1: Diagnosis */}
                {(activeInv.stage === 'Received' || activeInv.stage === 'Rejected') && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">1. Diagnosis &amp; Cost Estimate</h3>
                    {activeInv.stage === 'Rejected' && activeInv.costRejectionReason && (
                      <p className="rounded-xl bg-rose-50 px-3 py-2 text-rose-700">
                        Rejected by {activeInv.costApprovedBy || 'Admin'}: {activeInv.costRejectionReason}
                      </p>
                    )}
                    <input value={dFault} onChange={(e) => setDFault(e.target.value)} placeholder="Actual fault *" className="w-full rounded-xl border px-3 py-2" />
                    <textarea value={dDesc} onChange={(e) => setDDesc(e.target.value)} rows={2} placeholder="Repair description..." className="w-full rounded-xl border px-3 py-2" />
                    <input value={dParts} onChange={(e) => setDParts(e.target.value)} placeholder="Required spare parts" className="w-full rounded-xl border px-3 py-2" />
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Est. Spare Parts (₹)</label>
                        <input type="number" min="0" value={dPartsCost} onChange={(e) => setDPartsCost(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Est. Labour Cost (₹)</label>
                        <input type="number" min="0" value={dLaborCost} onChange={(e) => setDLaborCost(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-amber-50 px-3.5 py-2.5 font-semibold text-amber-900">
                      <span>Total Estimated Extra Repair Cost</span>
                      <span className="text-sm tabular-nums">{formatCurrency(estTotal)}</span>
                    </div>
                    <textarea value={dNotes} onChange={(e) => setDNotes(e.target.value)} rows={2} placeholder="Technician notes..." className="w-full rounded-xl border px-3 py-2" />
                    <button
                      type="button"
                      disabled={busy || !dFault.trim()}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await saveRepairDiagnosis(
                            activeInv,
                            {
                              actualFault: dFault,
                              repairDescription: dDesc,
                              requiredSpareParts: dParts,
                              estimatedPartsCost: Number(dPartsCost) || 0,
                              estimatedLaborCost: Number(dLaborCost) || 0,
                              technicianNotes: dNotes
                            },
                            estTotal > 0
                          );
                          showToast(estTotal > 0 ? 'Sent to Admin for extra cost approval' : 'Diagnosis saved — ready to start repair');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Failed to save diagnosis');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full rounded-xl bg-[#171717] py-2.5 font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-50"
                    >
                      {estTotal > 0 ? 'Submit for Extra Cost Approval' : 'Save Diagnosis'}
                    </button>
                  </div>
                )}

                {/* Step 2: Extra Cost Approval */}
                {activeInv.stage === 'Awaiting Cost Approval' && (
                  <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-amber-900">
                      <ShieldCheck className="h-4 w-4 text-amber-600" /> 2. Extra Cost Approval
                    </h3>
                    <div className="space-y-1.5 rounded-xl border border-amber-200 bg-white p-3.5">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Original Purchase Cost</span>
                        <span className="font-semibold tabular-nums">{formatCurrency(origCost)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Estimated Extra Repair Cost</span>
                        <span className="font-semibold text-amber-700 tabular-nums">+{formatCurrency(estExtraApproved)}</span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                        <span>New Buying Price (Total Cost)</span>
                        <span className="tabular-nums">{formatCurrency(proposedTotalCost)}</span>
                      </div>
                      <div className="flex justify-between pt-1 text-slate-500">
                        <span>Current Selling Price</span>
                        <span className="tabular-nums">{curSellPrice > 0 ? formatCurrency(curSellPrice) : '—'}</span>
                      </div>
                    </div>
                    <p className="text-slate-700">
                      <strong>Fault:</strong> {activeInv.actualFault || '—'} · <strong>Parts:</strong> {activeInv.requiredSpareParts || '—'}
                    </p>
                    {isAdmin ? (
                      <div className="space-y-2.5">
                        <div className="rounded-xl border border-[#DCDCDC] bg-white p-3 space-y-1.5">
                          <label className="block text-[11px] font-bold text-slate-700">
                            New Selling Price (₹) — updates in Stock immediately on Approve
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={dNewSellPrice}
                            onChange={(e) => setDNewSellPrice(e.target.value)}
                            placeholder={String(curSellPrice > 0 ? curSellPrice + estExtraApproved : proposedTotalCost)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-[#171717]"
                          />
                          {effectiveNewSell > 0 && (
                            <p className={`text-[11px] font-semibold ${effectiveNewSell - proposedTotalCost >= 0 ? 'text-[#234E29]' : 'text-rose-600'}`}>
                              {effectiveNewSell - proposedTotalCost >= 0
                                ? `Projected Profit: +${formatCurrency(effectiveNewSell - proposedTotalCost)}`
                                : `Negative Margin: ${formatCurrency(effectiveNewSell - proposedTotalCost)} (below new buying cost!)`}
                            </p>
                          )}
                        </div>
                        <input value={dRejectReason} onChange={(e) => setDRejectReason(e.target.value)} placeholder="Rejection reason (optional, only if rejecting)" className="w-full rounded-xl border bg-white px-3 py-2" />
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await reviewRepairCostApproval(activeInv, 'rejected', dRejectReason);
                                showToast('Extra cost rejected — returned to technician');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="rounded-xl border border-rose-200 bg-rose-50 py-2.5 font-bold text-rose-700 hover:bg-rose-100"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const sellVal = Number(dNewSellPrice);
                                const validSell = Number.isFinite(sellVal) && sellVal > 0 ? sellVal : undefined;
                                await reviewRepairCostApproval(activeInv, 'approved', undefined, validSell);
                                showToast(
                                  `Approved! Stock Total Cost updated to ${formatCurrency(proposedTotalCost)}${effectiveNewSell > 0 ? ` · Sell Price ${formatCurrency(effectiveNewSell)}` : ''}`
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="rounded-xl bg-[#171717] py-2.5 font-bold text-white hover:bg-[#2A2A2A]"
                          >
                            Approve &amp; Update Stock
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 font-medium text-amber-800">
                        <Clock className="h-4 w-4" /> Waiting for Admin Approval
                      </p>
                    )}
                  </div>
                )}

                {/* Step 3: Start Repair (after approval) */}
                {activeInv.stage === 'Diagnosed' && (
                  <div className="space-y-3 rounded-2xl border border-[#DCDCDC] bg-[#EFEFEF]/40 p-4">
                    <h3 className="text-sm font-bold text-[#171717]">Ready to Start Repair</h3>
                    <p className="text-slate-700">
                      Approved Extra Cost: <strong>{formatCurrency(activeInv.estimatedExtraCost || 0)}</strong>
                      {activeInv.costApprovedBy ? ` (by ${activeInv.costApprovedBy})` : ''}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await startRepairWork(activeInv);
                          showToast('Repair started — moved to In Repair');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Unable to start repair');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full rounded-xl bg-[#171717] py-2.5 font-bold text-white hover:bg-[#2A2A2A]"
                    >
                      Start Repair
                    </button>
                  </div>
                )}

                {/* Step 4: Repair Completion */}
                {activeInv.stage === 'Repairing' && (
                  <div className="space-y-3 rounded-2xl border border-[#DCDCDC] bg-[#EFEFEF]/30 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Complete Repair &amp; Move to Ready to Sell</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Actual Repair Expenses (₹)</label>
                        <input type="number" min="0" value={cActualCost} onChange={(e) => setCActualCost(e.target.value)} className="w-full rounded-xl border bg-white px-3 py-2 font-bold" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Updated Grade</label>
                        <select value={cGrade} onChange={(e) => setCGrade(e.target.value)} className="w-full rounded-xl border bg-white px-3 py-2 font-semibold">
                          {Object.values(DeviceGrade).map((g) => <option key={g} value={g}>{g}</option>)}
                        </select>
                      </div>
                    </div>
                    <input value={cPartsUsed} onChange={(e) => setCPartsUsed(e.target.value)} placeholder="Spare parts used" className="w-full rounded-xl border bg-white px-3 py-2" />
                    <input value={cCondition} onChange={(e) => setCCondition(e.target.value)} placeholder="Updated physical condition" className="w-full rounded-xl border bg-white px-3 py-2" />
                    <textarea value={cFinalDesc} onChange={(e) => setCFinalDesc(e.target.value)} rows={2} placeholder="Final repair description..." className="w-full rounded-xl border bg-white px-3 py-2" />
                    <div className="space-y-1 rounded-xl border border-[#DCDCDC] bg-white p-3">
                      <div className="flex justify-between text-slate-600">
                        <span>Original Purchase Cost (preserved)</span>
                        <span className="tabular-nums">{formatCurrency(origCost)}</span>
                      </div>
                      <div className="flex justify-between text-amber-700">
                        <span>+ Actual Repair Expenses</span>
                        <span className="tabular-nums">{formatCurrency(actualNum)}</span>
                      </div>
                      <div className="flex justify-between border-t pt-1 font-bold text-[#171717]">
                        <span>= Revised Purchase Cost</span>
                        <span className="tabular-nums">{formatCurrency(liveRevised)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const rev = await completeInventoryRepair(activeInv, {
                            actualRepairExpenses: actualNum,
                            sparePartsUsed: cPartsUsed,
                            finalRepairDescription: cFinalDesc,
                            updatedCondition: cCondition,
                            updatedGrade: cGrade
                          });
                          showToast(`Moved to Ready to Sell! Revised Cost: ${formatCurrency(rev)}`);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Completion failed');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full rounded-xl bg-[#171717] py-2.5 font-bold text-white hover:bg-[#2A2A2A]"
                    >
                      Complete Repair &amp; Move to Ready to Sell
                    </button>
                  </div>
                )}

                {/* Completed Summary */}
                {(activeInv.stage === 'Ready' || activeInv.stage === 'Delivered') && (
                  <div className="space-y-2 rounded-2xl border border-[#DCDCDC] bg-[#EFEFEF]/50 p-4">
                    <p className="flex items-center gap-1.5 text-sm font-bold text-[#171717]">
                      <CheckCircle2 className="h-4 w-4" /> Repair Completed — Device Ready to Sell
                    </p>
                    <p>Original Purchase Cost: <strong>{formatCurrency(origCost)}</strong></p>
                    <p>Actual Repair Cost Added: <strong>{formatCurrency(activeInv.appliedRepairExpense ?? activeInv.actualRepairExpenses ?? 0)}</strong></p>
                    <p>Revised Purchase Cost: <strong className="text-[#171717]">{formatCurrency(activeInv.revisedPurchaseCost ?? liveRevised)}</strong></p>
                    <p>Final Notes: {activeInv.finalRepairDescription || '—'}</p>
                    <p>Updated Grade / Condition: {activeInv.updatedGrade || activeInv.grade || '—'} · {activeInv.updatedCondition || '—'}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= NEW CUSTOMER SERVICE TICKET DRAWER ================= */}
      {newSrvOpen && (
        <div className="mc-backdrop-in fixed inset-0 z-50 flex justify-end bg-[#171717]/35 backdrop-blur-[2px]" onClick={() => setNewSrvOpen(false)}>
          <div className="mc-drawer-in flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">New Walk-In Service Ticket</h2>
                <p className="text-xs text-slate-500">Customer-owned device — never added to resale inventory.</p>
              </div>
              <button type="button" onClick={() => setNewSrvOpen(false)} className="min-h-0 rounded-full p-2 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input value={sCustName} onChange={(e) => setSCustName(e.target.value)} placeholder="Customer Name *" className="rounded-xl border px-3 py-2.5" />
                <input value={sCustPhone} onChange={(e) => setSCustPhone(e.target.value)} placeholder="Mobile Number *" className="rounded-xl border px-3 py-2.5 font-mono" />
              </div>

              <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white">
                <input value={sImei} onChange={(e) => setSImei(e.target.value)} placeholder="IMEI Number" className="min-w-0 flex-1 bg-transparent px-3 py-2.5 font-mono focus:outline-none" />
                <button type="button" onClick={() => setSrvScannerOpen(true)} className="flex min-h-0 items-center gap-1 border-l border-slate-200 px-3 font-semibold text-[#171717] hover:bg-[#EFEFEF]">
                  <QrCode className="h-4 w-4" /> Scan
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <input value={sBrand} onChange={(e) => setSBrand(e.target.value)} placeholder="Brand *" className="rounded-xl border px-3 py-2.5" />
                <input value={sModel} onChange={(e) => setSModel(e.target.value)} placeholder="Model *" className="rounded-xl border px-3 py-2.5" />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <input value={sRam} onChange={(e) => setSRam(e.target.value)} placeholder="RAM" className="rounded-xl border px-3 py-2" />
                <input value={sStorage} onChange={(e) => setSStorage(e.target.value)} placeholder="Storage" className="rounded-xl border px-3 py-2" />
                <input value={sColor} onChange={(e) => setSColor(e.target.value)} placeholder="Colour" className="rounded-xl border px-3 py-2" />
              </div>
              <textarea value={sProblem} onChange={(e) => setSProblem(e.target.value)} rows={2} placeholder="Reported Problem *" className="w-full rounded-xl border px-3 py-2.5" />
              <input value={sCondition} onChange={(e) => setSCondition(e.target.value)} placeholder="Physical Condition (scratches, cracked back, etc.)" className="w-full rounded-xl border px-3 py-2.5" />

              <div className="space-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Device Photos ({sPhotos.length})</span>
                  <button
                    type="button"
                    disabled={sUploading}
                    onClick={() => setSrvCameraOpen(true)}
                    className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-[#171717] px-3 py-1.5 text-[11px] font-semibold text-white"
                  >
                    <Camera className="h-3.5 w-3.5" /> {sUploading ? 'Uploading...' : 'Add Photo'}
                  </button>
                </div>
                {sPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {sPhotos.map((u, idx) => (
                      <div key={u + idx} className="relative h-16 w-16 overflow-hidden rounded-lg border">
                        <img src={u} alt={`Service ${idx + 1}`} className="h-full w-full object-cover" />
                        <button type="button" onClick={() => setSPhotos((p) => p.filter((_, i) => i !== idx))} className="absolute right-0.5 top-0.5 flex h-5 w-5 min-h-0 items-center justify-center rounded-full bg-black/70 text-white">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button type="button" onClick={() => setNewSrvOpen(false)} className="min-h-0 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !sCustName.trim() || !sCustPhone.trim() || !sBrand.trim() || !sModel.trim() || !sProblem.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const branchId = selectedBranchId && selectedBranchId !== 'ALL' ? selectedBranchId : branches[0]?.id || 'branch-kora';
                    const created = await createCustomerServiceTicket({
                      branchId,
                      customerName: sCustName,
                      customerPhone: sCustPhone,
                      imei: sImei,
                      brand: sBrand,
                      model: sModel,
                      ram: sRam,
                      storage: sStorage,
                      color: sColor,
                      issueDescription: sProblem,
                      physicalCondition: sCondition,
                      devicePhotoUrls: sPhotos
                    });
                    setNewSrvOpen(false);
                    openSrvDrawer(created);
                    showToast(`Created ${created.ticketNumber} — Acknowledgement slip & label ready!`);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to create ticket');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-0 rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-45"
              >
                Create Service Ticket (SRV-)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= CUSTOMER SERVICE WORKFLOW DRAWER ================= */}
      {activeSrv && (() => {
        const badge = getServiceStageBadge(activeSrv);
        const totals = getServiceInvoiceTotals(activeSrv);
        const notifyMsg = buildCustomerServiceNotificationMessage(activeSrv, shopConfig);
        const cleanPhone = (activeSrv.customerPhone || '').replace(/\D/g, '');

        return (
          <div className="mc-backdrop-in fixed inset-0 z-50 flex justify-end bg-[#171717]/35 backdrop-blur-[2px]" onClick={() => setActiveSrvId(null)}>
            <div className="mc-drawer-in flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono text-base font-bold text-[#171717]">{activeSrv.ticketNumber}</h2>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {activeSrv.customerName} ({activeSrv.customerPhone}) · {getServiceTicketTitle(activeSrv)}
                  </p>
                </div>
                <button type="button" onClick={() => setActiveSrvId(null)} className="min-h-0 rounded-full p-2 text-slate-400 hover:bg-slate-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Quick Print Strip (Acknowledgement Slip + Repair Label + Invoice) */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-6 py-2.5">
                <button type="button" onClick={() => printServiceAcknowledgementSlip(activeSrv, shopConfig)} className="inline-flex min-h-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                  <FileText className="h-3.5 w-3.5" /> Ack Slip
                </button>
                <button type="button" onClick={() => printRepairServiceLabel(activeSrv, shopConfig)} className="inline-flex min-h-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                  <Tag className="h-3.5 w-3.5" /> Repair Label
                </button>
                {activeSrv.serviceInvoiceNumber && (
                  <>
                    <button type="button" onClick={() => printCustomerServiceInvoice(activeSrv, shopConfig)} className="inline-flex min-h-0 items-center gap-1 rounded-lg bg-[#171717] px-2.5 py-1.5 text-[11px] font-semibold text-white">
                      <Printer className="h-3.5 w-3.5" /> Print Invoice
                    </button>
                    <button type="button" onClick={() => exportCustomerServiceInvoicePdf(activeSrv, shopConfig)} className="inline-flex min-h-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
                      <Download className="h-3.5 w-3.5" /> PDF
                    </button>
                  </>
                )}
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
                {/* Summary Box */}
                <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">IMEI</span>
                    <p className="font-mono font-semibold text-slate-900">{activeSrv.imei || '—'}</p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Specs</span>
                    <p className="font-semibold text-slate-900">{formatConfiguration(activeSrv.ram, activeSrv.storage, activeSrv.color)}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Reported Problem</span>
                    <p className="font-medium text-slate-800">{activeSrv.issueDescription || '—'}</p>
                  </div>
                  {activeSrv.physicalCondition && (
                    <div className="col-span-2">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400">Physical Condition</span>
                      <p className="text-slate-700">{activeSrv.physicalCondition}</p>
                    </div>
                  )}
                </div>

                {/* Step 1: Diagnosis -> Directly Start Repair (NO Approval Step!) */}
                {activeSrv.stage === 'Received' && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">1. Diagnosis (No Approval Required)</h3>
                    <input value={sdFault} onChange={(e) => setSdFault(e.target.value)} placeholder="Actual fault *" className="w-full rounded-xl border px-3 py-2" />
                    <input value={sdParts} onChange={(e) => setSdParts(e.target.value)} placeholder="Required spare parts" className="w-full rounded-xl border px-3 py-2" />
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Est. Service Charge (₹)</label>
                        <input type="number" min="0" value={sdEstCharge} onChange={(e) => setSdEstCharge(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Est. Completion Time</label>
                        <input value={sdEta} onChange={(e) => setSdEta(e.target.value)} placeholder="e.g. Same day / 3 hrs" className="w-full rounded-xl border px-3 py-2" />
                      </div>
                    </div>
                    <textarea value={sdNotes} onChange={(e) => setSdNotes(e.target.value)} rows={2} placeholder="Technical notes..." className="w-full rounded-xl border px-3 py-2" />
                    <button
                      type="button"
                      disabled={busy || !sdFault.trim()}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await saveRepairDiagnosis(
                            activeSrv,
                            {
                              actualFault: sdFault,
                              repairDescription: sdFault,
                              requiredSpareParts: sdParts,
                              estimatedPartsCost: 0,
                              estimatedLaborCost: Number(sdEstCharge) || 0,
                              estimatedCompletionTime: sdEta,
                              technicianNotes: sdNotes
                            },
                            false
                          );
                          await startRepairWork(activeSrv);
                          showToast('Diagnosis saved & repair started directly!');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Failed to start repair');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full rounded-xl bg-[#171717] py-2.5 font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-50"
                    >
                      Save Diagnosis &amp; Start Repair
                    </button>
                  </div>
                )}

                {/* Step 2: Repair & Service Completion -> Generate Invoice */}
                {(activeSrv.stage === 'Diagnosed' || activeSrv.stage === 'Repairing') && (
                  <div className="space-y-3 rounded-2xl border border-[#DCDCDC] bg-[#EFEFEF]/30 p-4">
                    <h3 className="text-sm font-bold text-slate-900">2. Repair &amp; Service Completion</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Final Customer Charge (₹)</label>
                        <input type="number" min="0" value={srFinalCharge} onChange={(e) => setSrFinalCharge(e.target.value)} className="w-full rounded-xl border bg-white px-3 py-2 font-bold" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Internal Expense (₹)</label>
                        <input type="number" min="0" value={srInternalCost} onChange={(e) => setSrInternalCost(e.target.value)} className="w-full rounded-xl border bg-white px-3 py-2" />
                      </div>
                    </div>
                    <input value={srPartsUsed} onChange={(e) => setSrPartsUsed(e.target.value)} placeholder="Spare parts used" className="w-full rounded-xl border bg-white px-3 py-2" />
                    <input value={srComponents} onChange={(e) => setSrComponents(e.target.value)} placeholder="Components repaired / replaced" className="w-full rounded-xl border bg-white px-3 py-2" />
                    <textarea value={srDesc} onChange={(e) => setSrDesc(e.target.value)} rows={2} placeholder="Final service description..." className="w-full rounded-xl border bg-white px-3 py-2" />
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Tax %</label>
                        <select value={srTaxRate} onChange={(e) => setSrTaxRate(e.target.value)} className="w-full rounded-xl border bg-white px-3 py-2">
                          <option value="0">0% (No Tax)</option>
                          <option value="18">18% GST</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">Repair Warranty</label>
                        <input value={srWarranty} onChange={(e) => setSrWarranty(e.target.value)} placeholder="30 Days / 90 Days / None" className="w-full rounded-xl border bg-white px-3 py-2" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await updateCustomerServiceRepair(activeSrv, {
                              sparePartsUsed: srPartsUsed,
                              actualRepairExpenses: Number(srInternalCost) || 0,
                              repairDescription: srDesc,
                              finalServiceCharge: Number(srFinalCharge) || 0,
                              stage: 'Repairing'
                            });
                            showToast('Repair progress saved');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-0 flex-1 rounded-xl border border-slate-300 bg-white py-2.5 font-semibold text-slate-800"
                      >
                        Save Progress
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const updated = await completeCustomerService(activeSrv, {
                              finalRepairDescription: srDesc || activeSrv.actualFault || activeSrv.issueDescription,
                              componentsReplaced: srComponents || srPartsUsed,
                              finalServiceCharge: Number(srFinalCharge) || 0,
                              taxRatePercent: Number(srTaxRate) || 0,
                              repairWarranty: srWarranty,
                              completedAt: Date.now()
                            });
                            try {
                              const pdfBlob = buildCustomerServiceInvoicePdfBlob(updated, shopConfig);
                              const repairPdfUrl = await uploadFileToStorage(
                                pdfBlob,
                                'repair_invoices',
                                `${updated.serviceInvoiceNumber || updated.ticketNumber}.pdf`,
                                'application/pdf'
                              );
                              await attachFilesToRecords({
                                repairTicketId: updated.id,
                                patch: { repairPdfUrl }
                              });
                            } catch (pdfErr) {
                              console.warn('[Storage] Repair PDF upload failed:', pdfErr);
                            }
                            setSpPaid(String(getServiceInvoiceTotals(updated).total));
                            showToast(`Completed & generated invoice ${updated.serviceInvoiceNumber}`);
                          } catch (err) {
                            showToast(err instanceof Error ? err.message : 'Failed to complete service');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-0 flex-1 rounded-xl bg-[#171717] py-2.5 font-bold text-white hover:bg-[#2A2A2A]"
                      >
                        Complete &amp; Generate Invoice
                      </button>
                    </div>
                  </div>
                )}

                {/* Step 3: Notify Customer + Payment & Delivery */}
                {(activeSrv.stage === 'Ready' || activeSrv.stage === 'Delivered') && (
                  <>
                    <div className="space-y-2.5 rounded-2xl border border-[#DCDCDC] bg-[#EFEFEF]/40 p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-[#171717]">Service Invoice: {activeSrv.serviceInvoiceNumber || 'Generated'}</h3>
                        <span className="font-bold text-slate-900">{formatCurrency(totals.total)}</span>
                      </div>
                      <p className="text-slate-600">
                        Paid: <strong className="text-[#234E29]">{formatCurrency(totals.paid)}</strong> · Balance Due: <strong className={totals.balance > 0 ? 'text-rose-600' : 'text-slate-700'}>{formatCurrency(totals.balance)}</strong> · Warranty: {activeSrv.repairWarranty || 'No Warranty'}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            shareWhatsAppText(notifyMsg, activeSrv.customerPhone);
                            await markCustomerServiceNotified(activeSrv);
                            showToast('Customer notified via WhatsApp');
                          }}
                          className="inline-flex min-h-0 items-center gap-1.5 rounded-lg bg-[#171717] px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          <Send className="h-3.5 w-3.5" /> WhatsApp
                        </button>
                        <a
                          href={`sms:${cleanPhone}?body=${encodeURIComponent(notifyMsg)}`}
                          onClick={() => void markCustomerServiceNotified(activeSrv)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700"
                        >
                          <MessageSquare className="h-3.5 w-3.5" /> SMS
                        </a>
                        <a
                          href={`mailto:?subject=${encodeURIComponent(`Service Complete - ${activeSrv.ticketNumber}`)}&body=${encodeURIComponent(notifyMsg)}`}
                          onClick={() => void markCustomerServiceNotified(activeSrv)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700"
                        >
                          <Mail className="h-3.5 w-3.5" /> Email
                        </a>
                        {activeSrv.repairPdfUrl && (
                          <a
                            href={activeSrv.repairPdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#134E35] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#134E35]"
                          >
                            <FileText className="h-3.5 w-3.5" /> Cloud PDF
                          </a>
                        )}
                      </div>
                      {activeSrv.customerNotifiedAt && (
                        <p className="text-[11px] text-[#234E29]">
                          Notified: {formatDateTime(activeSrv.customerNotifiedAt)}
                        </p>
                      )}
                    </div>

                    <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                      <h3 className="text-sm font-bold text-slate-900">Payment &amp; Delivery</h3>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-500">Amount Paid (₹)</label>
                          <input type="number" min="0" value={spPaid} onChange={(e) => setSpPaid(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-bold" />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-500">Payment Method</label>
                          <select value={spMode} onChange={(e) => setSpMode(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold">
                            {Object.values(PaymentMode).map((m) => <option key={m} value={m}>{m}</option>)}
                          </select>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await recordServicePaymentAndDelivery(activeSrv, { paidAmount: Number(spPaid) || 0, paymentMode: spMode }, false);
                              showToast('Payment saved');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="min-h-0 flex-1 rounded-xl border border-slate-300 bg-white py-2.5 font-semibold text-slate-800"
                        >
                          Save Payment
                        </button>
                        {activeSrv.stage !== 'Delivered' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await recordServicePaymentAndDelivery(activeSrv, { paidAmount: Number(spPaid) || 0, paymentMode: spMode }, true);
                                showToast(`${activeSrv.ticketNumber} marked Delivered!`);
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="min-h-0 flex-1 rounded-xl bg-[#171717] py-2.5 font-bold text-white hover:bg-[#2A2A2A]"
                          >
                            Mark as Delivered
                          </button>
                        )}
                      </div>
                      {activeSrv.deliveredAt && (
                        <p className="text-[11px] text-slate-500">
                          Delivered on {formatDate(activeSrv.deliveredAt)}
                        </p>
                      )}
                    </div>
                  </>
                )}

                {activeSrv.devicePhotoUrls && activeSrv.devicePhotoUrls.length > 0 && (
                  <PhotoGallerySection
                    label="Device Photos"
                    urls={activeSrv.devicePhotoUrls}
                    emptyMessage=""
                    onOpenLightbox={setLightbox}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Scanner & Camera Modals */}
      {srvScannerOpen && (
        <BarcodeScannerModal
          title="Scan Customer Device IMEI"
          onDetected={(code) => setSImei(code.replace(/\s+/g, ''))}
          onClose={() => setSrvScannerOpen(false)}
        />
      )}

      {srvCameraOpen && (
        <CameraCaptureModal
          title="Capture Customer Device Photo"
          allowMultipleGallery
          onCapture={async (blob) => {
            setSUploading(true);
            try {
              const url = await uploadCompressedImage(blob, 'service_photos', `srv_${Date.now()}`);
              setSPhotos((p) => [...p, url]);
            } finally {
              setSUploading(false);
            }
          }}
          onSelectFiles={async (files) => {
            setSUploading(true);
            try {
              const urls: string[] = [];
              for (const f of Array.from(files)) {
                urls.push(await uploadCompressedImage(f, 'service_photos', `srv_${Date.now()}`));
              }
              setSPhotos((p) => [...p, ...urls]);
            } finally {
              setSUploading(false);
            }
          }}
          onClose={() => setSrvCameraOpen(false)}
        />
      )}

      {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
};
