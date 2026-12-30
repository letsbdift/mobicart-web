import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Landmark,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Wallet,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { BranchObligationTables } from './BranchObligationTables';
import type {
  BranchAccountType,
  BranchFundTransfer,
  BranchTransferStatus
} from '../types/models';
import {
  ACCOUNT_LABELS,
  computeUnifiedAccountActivity,
  formatPaiseINR,
  fromPaise,
  getAllowedMethodsForCombo,
  isCrossFormTransfer,
  makeBranchAccountId,
  toPaise,
  validateBranchTransferRequest
} from '../services/branchFundAccounting';
import { formatDate, formatDateTime } from '../services/gstAndMath';
import { exportGenericCsv } from '../services/exporters';

const STATUS_BADGE: Record<BranchTransferStatus, { bg: string; text: string; dot: string }> = {
  Draft: { bg: 'bg-[#E5E5E5]', text: 'text-[#3B3B3B]', dot: 'bg-[#737373]' },
  'Pending Approval': { bg: 'bg-[#FFF1D6]', text: 'text-[#855500]', dot: 'bg-[#B7791F]' },
  Approved: { bg: 'bg-[#DCE3EC]', text: 'text-[#1E2E42]', dot: 'bg-[#3C5878]' },
  Rejected: { bg: 'bg-[#FDE3E3]', text: 'text-[#A52A2A]', dot: 'bg-[#A52A2A]' },
  'In Transit': { bg: 'bg-[#FFF1D6]', text: 'text-[#855500]', dot: 'bg-[#B7791F]' },
  'Pending Receipt': { bg: 'bg-[#FFF1D6]', text: 'text-[#855500]', dot: 'bg-[#B7791F]' },
  'Partially Received': { bg: 'bg-[#FFF1D6]', text: 'text-[#855500]', dot: 'bg-[#B7791F]' },
  Completed: { bg: 'bg-[#DCF2E4]', text: 'text-[#23613D]', dot: 'bg-[#2C7250]' },
  Disputed: { bg: 'bg-[#FDE3E3]', text: 'text-[#A52A2A]', dot: 'bg-[#A52A2A]' },
  Cancelled: { bg: 'bg-[#E5E5E5]', text: 'text-[#525252]', dot: 'bg-[#737373]' },
  Returned: { bg: 'bg-[#E2DFEA]', text: 'text-[#332B4A]', dot: 'bg-[#635687]' },
  Reversed: { bg: 'bg-[#FDE3E3]', text: 'text-[#A52A2A]', dot: 'bg-[#A52A2A]' }
};

function StatusPill({ status }: { status: BranchTransferStatus }) {
  const s = STATUS_BADGE[status] || STATUS_BADGE.Draft;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${s.bg} ${s.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
}

const ALL_STATUSES: BranchTransferStatus[] = [
  'Draft',
  'Pending Approval',
  'Approved',
  'Rejected',
  'In Transit',
  'Pending Receipt',
  'Partially Received',
  'Completed',
  'Disputed',
  'Cancelled',
  'Returned',
  'Reversed'
];

export type FundSubTab = 'overview' | 'new_transfer' | 'register' | 'ledger';

export const BranchFundTransferModule: React.FC<{
  activeTab: FundSubTab;
  onChangeTab: (t: FundSubTab) => void;
  forcedSendAccount?: BranchAccountType;
  forcedRecvAccount?: BranchAccountType;
  transitOnly?: boolean;
  pendingApprovalOnly?: boolean;
}> = ({ activeTab, onChangeTab, forcedSendAccount, forcedRecvAccount, transitOnly = false, pendingApprovalOnly = false }) => {
  const {
    branches,
    currentUser,
    activeRole,
    isAdmin,
    isSuperAdmin,
    allBranchAccounts,
    branchFundTransfers,
    branchFundLedger,
    transactions,
    expenses,
    selectedBranchId,
    branchName,
    uploadCompressedImage,
    uploadFileToStorage,
    setBranchAccountOpeningBalance,
    initiateBranchFundTransfer,
    approveBranchFundTransfer,
    rejectBranchFundTransfer,
    cancelBranchFundTransfer,
    dispatchBranchFundTransfer,
    confirmBranchFundReceipt,
    returnBranchFundTransfer,
    settleBranchFundDiscrepancy,
    showToast
  } = useMobiCart();

  const canSeeAllBranches = isSuperAdmin || activeRole.branchRestriction === 'ALL_BRANCHES' || currentUser?.branchId === 'ALL';
  const authorizedBranches = useMemo(
    () => (canSeeAllBranches ? branches : branches.filter((b) => b.id === currentUser?.branchId)),
    [branches, canSeeAllBranches, currentUser]
  );
  const visibleBranches = useMemo(
    () =>
      selectedBranchId !== 'ALL'
        ? authorizedBranches.filter((b) => b.id === selectedBranchId)
        : authorizedBranches,
    [authorizedBranches, selectedBranchId]
  );

  // Company-wide & per-branch live summary computed from exact integer paise (accounts + sales + buys + expenses)
  const summary = useMemo(() => {
    const ids = visibleBranches.map((b) => b.id);
    const idSet = new Set(ids);
    return computeUnifiedAccountActivity({
      branchIds: ids,
      accounts: allBranchAccounts.filter((a) => idSet.has(a.branchId)),
      transfers: branchFundTransfers,
      fundLedger: branchFundLedger,
      transactions,
      expenses
    });
  }, [visibleBranches, allBranchAccounts, branchFundTransfers, branchFundLedger, transactions, expenses]);

  const accountBalancePaise = (branchId: string, accountType: BranchAccountType): number => {
    const id = makeBranchAccountId(branchId, accountType);
    return allBranchAccounts.find((a) => a.id === id)?.balancePaise || 0;
  };

  // Opening balance modal state
  const [balModal, setBalModal] = useState<{ branchId: string; accountType: BranchAccountType } | null>(null);
  const [balAmount, setBalAmount] = useState('');
  const [balNote, setBalNote] = useState('');
  const [balBusy, setBalBusy] = useState(false);
  const [balError, setBalError] = useState('');

  // New transfer form state
  const defaultSendBranch =
    selectedBranchId !== 'ALL' && authorizedBranches.some((b) => b.id === selectedBranchId)
      ? selectedBranchId
      : authorizedBranches[0]?.id || '';
  const defaultRecvBranch = branches.find((b) => b.id !== defaultSendBranch)?.id || '';

  const [sendBranchId, setSendBranchId] = useState(defaultSendBranch);
  const [sendAccountType, setSendAccountType] = useState<BranchAccountType>(forcedSendAccount || 'cash_drawer');
  const [recvBranchId, setRecvBranchId] = useState(defaultRecvBranch);
  const [recvAccountType, setRecvAccountType] = useState<BranchAccountType>(forcedRecvAccount || 'cash_drawer');
  const [amountInput, setAmountInput] = useState('');
  const [chargesInput, setChargesInput] = useState('0');
  const [purpose, setPurpose] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(
    getAllowedMethodsForCombo(forcedSendAccount || 'cash_drawer', forcedRecvAccount || 'cash_drawer')[0]
  );

  // Sync forced combo when user switches nested Branch-to-Branch mode pill
  React.useEffect(() => {
    if (forcedSendAccount && forcedRecvAccount) {
      setSendAccountType(forcedSendAccount);
      setRecvAccountType(forcedRecvAccount);
      const methods = getAllowedMethodsForCombo(forcedSendAccount, forcedRecvAccount);
      setPaymentMethod((cur) => (methods.includes(cur) ? cur : methods[0]));
    }
  }, [forcedSendAccount, forcedRecvAccount]);

  // Sync default sending / receiving branches when branches finish loading asynchronously
  React.useEffect(() => {
    if (defaultSendBranch && (!sendBranchId || !authorizedBranches.some((b) => b.id === sendBranchId))) {
      setSendBranchId(defaultSendBranch);
    }
  }, [defaultSendBranch, authorizedBranches, sendBranchId]);

  React.useEffect(() => {
    if (branches.length > 1 && (!recvBranchId || recvBranchId === sendBranchId || !branches.some((b) => b.id === recvBranchId))) {
      const alt = branches.find((b) => b.id !== (sendBranchId || defaultSendBranch))?.id || '';
      if (alt) setRecvBranchId(alt);
    }
  }, [branches, recvBranchId, sendBranchId, defaultSendBranch]);
  const [extRef, setExtRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [proofUrls, setProofUrls] = useState<string[]>([]);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const allowedMethods = useMemo(
    () => getAllowedMethodsForCombo(sendAccountType, recvAccountType),
    [sendAccountType, recvAccountType]
  );

  // Register filters
  const [fSearch, setFSearch] = useState('');
  const [fFromBranch, setFFromBranch] = useState('ALL');
  const [fToBranch, setFToBranch] = useState('ALL');
  const [fFromAcc, setFFromAcc] = useState('ALL');
  const [fToAcc, setFToAcc] = useState('ALL');
  const [fStatus, setFStatus] = useState('ALL');
  const [fAdmin, setFAdmin] = useState('');
  const [fMinAmt, setFMinAmt] = useState('');
  const [fMaxAmt, setFMaxAmt] = useState('');
  const [fStartDate, setFStartDate] = useState('');
  const [fEndDate, setFEndDate] = useState('');

  // Ledger filters
  const [lBranch, setLBranch] = useState('ALL');
  const [lAccount, setLAccount] = useState('ALL');
  const [lSearch, setLSearch] = useState('');

  // Action modal / drawer
  const [activeTransferId, setActiveTransferId] = useState<string | null>(null);
  const activeTransfer = useMemo(
    () => branchFundTransfers.find((t) => t.id === activeTransferId) || null,
    [branchFundTransfers, activeTransferId]
  );
  const [actionBusy, setActionBusy] = useState(false);
  const [dispatchRef, setDispatchRef] = useState('');
  const [dispatchRemarks, setDispatchRemarks] = useState('');
  const [dispatchCharges, setDispatchCharges] = useState('');
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptRemarks, setReceiptRemarks] = useState('');
  const [receiptDisputed, setReceiptDisputed] = useState(false);
  const [returnAmount, setReturnAmount] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleReason, setSettleReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState('');

  const handleOpenTransfer = (t: BranchFundTransfer) => {
    setActiveTransferId(t.id);
    setActionError('');
    setDispatchRef(t.externalReferenceNumber || '');
    setDispatchRemarks('');
    setDispatchCharges(String(fromPaise(t.transferChargesPaise || 0)));
    setReceiptAmount(String(fromPaise(t.outstandingInTransitPaise || t.dispatchedAmountPaise || 0)));
    setReceiptRemarks('');
    setReceiptDisputed(false);
    setReturnAmount(String(fromPaise(t.outstandingInTransitPaise || 0)));
    setReturnReason('');
    setSettleAmount(String(fromPaise(t.outstandingInTransitPaise || 0)));
    setSettleReason('');
    setCancelReason('');
  };

  const handleComboChange = (nextSend: BranchAccountType, nextRecv: BranchAccountType) => {
    setSendAccountType(nextSend);
    setRecvAccountType(nextRecv);
    const methods = getAllowedMethodsForCombo(nextSend, nextRecv);
    if (!methods.includes(paymentMethod)) {
      setPaymentMethod(methods[0]);
    }
  };

  const handleSubmitNew = async (asDraft: boolean) => {
    setFormError('');
    const amt = Number(amountInput) || 0;
    const chg = Number(chargesInput) || 0;
    const err = validateBranchTransferRequest({
      sendingBranchId: sendBranchId,
      sendingAccountType: sendAccountType,
      receivingBranchId: recvBranchId,
      receivingAccountType: recvAccountType,
      amountRupees: amt,
      chargesRupees: chg,
      paymentMethod,
      purpose,
      availableBalancePaise: accountBalancePaise(sendBranchId, sendAccountType),
      checkBalance: !asDraft
    });
    if (err) {
      setFormError(err);
      return;
    }
    setFormBusy(true);
    try {
      const created = await initiateBranchFundTransfer({
        sendingBranchId: sendBranchId,
        sendingAccountType: sendAccountType,
        receivingBranchId: recvBranchId,
        receivingAccountType: recvAccountType,
        amountRupees: amt,
        chargesRupees: chg,
        purpose,
        paymentMethod,
        externalReferenceNumber: extRef,
        remarks,
        supportingDocumentUrls: proofUrls,
        asDraft
      });
      showToast(`${created.transferNumber} ${asDraft ? 'saved as Draft' : 'submitted for approval'}`);
      setAmountInput('');
      setChargesInput('0');
      setPurpose('');
      setExtRef('');
      setRemarks('');
      setProofUrls([]);
      onChangeTab('register');
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Failed to create transfer');
    } finally {
      setFormBusy(false);
    }
  };

  const filteredTransfers = useMemo(() => {
    const q = fSearch.trim().toLowerCase();
    const adm = fAdmin.trim().toLowerCase();
    const minP = fMinAmt.trim() ? toPaise(Number(fMinAmt)) : null;
    const maxP = fMaxAmt.trim() ? toPaise(Number(fMaxAmt)) : null;
    const startMs = fStartDate ? new Date(`${fStartDate}T00:00:00`).getTime() : null;
    const endMs = fEndDate ? new Date(`${fEndDate}T23:59:59.999`).getTime() : null;

    return branchFundTransfers.filter((t) => {
      if (transitOnly && !['In Transit', 'Pending Receipt', 'Partially Received', 'Disputed'].includes(t.status)) return false;
      if (pendingApprovalOnly && !['Pending Approval', 'Draft'].includes(t.status)) return false;
      if (fFromBranch !== 'ALL' && t.sendingBranchId !== fFromBranch) return false;
      if (fToBranch !== 'ALL' && t.receivingBranchId !== fToBranch) return false;
      if (fFromAcc !== 'ALL' && t.sendingAccountType !== fFromAcc) return false;
      if (fToAcc !== 'ALL' && t.receivingAccountType !== fToAcc) return false;
      if (fStatus !== 'ALL' && t.status !== fStatus) return false;
      if (minP !== null && t.requestedAmountPaise < minP) return false;
      if (maxP !== null && t.requestedAmountPaise > maxP) return false;
      if (startMs !== null && t.initiatedAt < startMs) return false;
      if (endMs !== null && t.initiatedAt > endMs) return false;
      if (adm) {
        const actors = [t.initiatedBy, t.approvedBy, t.dispatchedBy, t.receivedBy].filter(Boolean).join(' ').toLowerCase();
        if (!actors.includes(adm)) return false;
      }
      if (q) {
        const hay = [
          t.transferNumber,
          branchName(t.sendingBranchId),
          branchName(t.receivingBranchId),
          t.purpose,
          t.paymentMethod,
          t.externalReferenceNumber,
          t.remarks
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branchFundTransfers, transitOnly, pendingApprovalOnly, fSearch, fFromBranch, fToBranch, fFromAcc, fToAcc, fStatus, fAdmin, fMinAmt, fMaxAmt, fStartDate, fEndDate, branchName]);

  const filteredLedger = useMemo(() => {
    const q = lSearch.trim().toLowerCase();
    return branchFundLedger.filter((e) => {
      if (lBranch !== 'ALL' && e.branchId !== lBranch) return false;
      if (lAccount !== 'ALL' && e.accountType !== lAccount) return false;
      if (q) {
        const hay = [e.referenceId, e.description, e.transactionType, e.imei, e.purchaseId, e.recordedBy]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branchFundLedger, lBranch, lAccount, lSearch]);

  const exportRegisterCsv = () => {
    exportGenericCsv(
      `MobiCart_Branch_Fund_Transfers_${Date.now()}.csv`,
      [
        'Date',
        'Time',
        'Transfer ID',
        'Sending Branch',
        'Sending Account',
        'Receiving Branch',
        'Receiving Account',
        'Requested (INR)',
        'Dispatched (INR)',
        'Received (INR)',
        'Outstanding (INR)',
        'Charges (INR)',
        'Purpose',
        'Payment Method',
        'Reference Number',
        'Initiated By',
        'Approved By',
        'Dispatched By',
        'Received By',
        'Status',
        'Remarks'
      ],
      filteredTransfers.map((t) => [
        formatDate(t.initiatedAt),
        new Date(t.initiatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        t.transferNumber,
        branchName(t.sendingBranchId),
        ACCOUNT_LABELS[t.sendingAccountType],
        branchName(t.receivingBranchId),
        ACCOUNT_LABELS[t.receivingAccountType],
        fromPaise(t.requestedAmountPaise).toFixed(2),
        fromPaise(t.dispatchedAmountPaise).toFixed(2),
        fromPaise(t.receivedAmountPaise).toFixed(2),
        fromPaise(t.outstandingInTransitPaise).toFixed(2),
        fromPaise(t.transferChargesPaise).toFixed(2),
        t.purpose,
        t.paymentMethod,
        t.externalReferenceNumber || '',
        t.initiatedBy || '',
        t.approvedBy || '',
        t.dispatchedBy || '',
        t.receivedBy || '',
        t.status,
        t.remarks || ''
      ])
    );
    showToast(`Exported ${filteredTransfers.length} transfer row(s) to CSV`);
  };

  // Live form preview values
  const sendCurPaise = sendBranchId ? accountBalancePaise(sendBranchId, sendAccountType) : 0;
  const recvCurPaise = recvBranchId ? accountBalancePaise(recvBranchId, recvAccountType) : 0;
  const formAmtPaise = toPaise(Number(amountInput) || 0);
  const formChgPaise = toPaise(Number(chargesInput) || 0);
  const sendPreviewPaise = sendCurPaise - formAmtPaise - formChgPaise;
  const recvPreviewPaise = recvCurPaise + formAmtPaise;

  return (
    <div className="space-y-5">
      {/* ================= TAB 1: OVERVIEW & BALANCES ================= */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Company-Wide Aggregate Summary */}
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
            <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#646464]">Total Cash (Branches)</p>
              <p className={`metric-value mt-1.5 ${summary.totalCashPaise < 0 ? 'mc-loss' : 'text-[#171717]'}`}>{formatPaiseINR(summary.totalCashPaise)}</p>
              <p className="mt-1 text-[11px] text-[#737373]">Live Cash Drawers + Sales</p>
            </div>
            <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#646464]">Total Wallet (Branches)</p>
              <p className={`metric-value mt-1.5 ${summary.totalWalletPaise < 0 ? 'mc-loss' : 'text-[#171717]'}`}>{formatPaiseINR(summary.totalWalletPaise)}</p>
              <p className="mt-1 text-[11px] text-[#737373]">Live Business Wallets + UPI/Card</p>
            </div>
            <div className="rounded-[18px] border border-[#E2E2E2] bg-[#FFF1D6] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#855500]">Funds in Transit</p>
              <p className="metric-value mt-1.5 text-[#855500]">{formatPaiseINR(summary.totalInTransitPaise)}</p>
              <p className="mt-1 text-[11px] text-[#855500]/80">{summary.pendingOutgoingCount} active transfer(s)</p>
            </div>
            <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#646464]">Total Available Funds</p>
              <p className="metric-value mt-1.5 text-[#171717]">{formatPaiseINR(summary.totalAvailablePaise)}</p>
              <p className="mt-1 text-[11px] text-[#737373]">Cash + Wallet across branches</p>
            </div>
            <div className="col-span-2 rounded-[18px] bg-[#171717] p-4 text-white lg:col-span-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#CCCCCC]">Total Tracked Funds</p>
              <p className="metric-value mt-1.5 text-white">{formatPaiseINR(summary.totalTrackedFundsPaise)}</p>
              <p className="mt-1 text-[11px] text-[#AAAAAA]">Available + In Transit</p>
            </div>
          </div>

          {/* Transfer Pipeline Strip */}
          <div className="grid grid-cols-2 gap-3 rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4 text-xs sm:grid-cols-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#525252]">Pending Incoming</span>
              <span className="rounded-full bg-[#FFF1D6] px-2.5 py-0.5 font-bold text-[#855500] mc-num">{summary.pendingIncomingCount}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#525252]">Pending Outgoing</span>
              <span className="rounded-full bg-[#D4D4D4] px-2.5 py-0.5 font-bold text-[#171717] mc-num">{summary.pendingOutgoingCount}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#525252]">Completed Transfers</span>
              <span className="rounded-full bg-[#DCF2E4] px-2.5 py-0.5 font-bold text-[#23613D] mc-num">{summary.completedCount}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#525252]">Disputed Transfers</span>
              <span className={`rounded-full px-2.5 py-0.5 font-bold mc-num ${summary.disputedCount > 0 ? 'bg-[#FDE3E3] text-[#A52A2A]' : 'bg-[#D4D4D4] text-[#525252]'}`}>
                {summary.disputedCount}
              </span>
            </div>
          </div>

          {allBranchAccounts.length === 0 && branchFundLedger.length === 0 && visibleBranches.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#E2E2E2] bg-white px-4 py-3 text-xs">
              <p className="text-[#525252]">
                <strong className="text-[#171717]">Showing live trade flow (Sales − Buys &amp; Expenses).</strong> Set opening balances to lock an audited starting float for branch-to-branch &amp; internal fund transfers.
              </p>
              {(isAdmin || isSuperAdmin || currentUser?.isCashHandler) && (
                <button
                  type="button"
                  onClick={() => {
                    const first = visibleBranches[0];
                    const liveCash = summary.byBranch[first.id]?.cashBalancePaise || 0;
                    setBalModal({ branchId: first.id, accountType: 'cash_drawer' });
                    setBalAmount(String(Math.max(0, fromPaise(liveCash))));
                    setBalNote('Initial opening balance');
                    setBalError('');
                  }}
                  className="shrink-0 min-h-0 rounded-full bg-[#171717] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#303030]"
                >
                  Set Opening Balance
                </button>
              )}
            </div>
          )}

          {/* Branch-Wise Independent Accounts */}
          <div className="mc-table-shell">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-[#171717]">Branch-Wise Fund Allocation</h2>
                <p className="text-[11px] text-[#646464]">
                  Each branch maintains an independent Cash Drawer and Business Wallet. All Branches view is read-only aggregate.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeTab('new_transfer')}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-[#303030]"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" /> New Branch Transfer
              </button>
            </div>
            <div className="mc-table-scroll">
              <table className="mc-table mc-table--compact w-full">
                <thead>
                  <tr>
                    <th>Branch</th>
                    <th className="text-right">Cash</th>
                    <th className="text-right">Wallet</th>
                    <th className="text-right">Available</th>
                    <th className="text-right">Transit</th>
                    <th className="text-right">Exp. In</th>
                    <th className="text-right">Today</th>
                    <th className="text-center">Queues</th>
                    <th className="text-right">Manage</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleBranches.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center text-[#646464]">No authorized branches available.</td>
                    </tr>
                  ) : (
                    visibleBranches.map((b) => {
                      const s = summary.byBranch[b.id];
                      return (
                        <tr key={b.id}>
                          <td>
                            <div className="flex items-center gap-2 min-w-[140px]">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#DFDFDF] text-[#171717]">
                                <Building2 className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[#171717] leading-tight" title={b.name}>{b.name}</p>
                                <p className="text-[10.5px] text-[#646464]">
                                  {b.code || b.id}
                                  {(s?.devicePurchasesCashPaise || 0) + (s?.devicePurchasesWalletPaise || 0) > 0
                                    ? ` · Buy ${formatPaiseINR(s?.devicePurchasesCashPaise || 0)}/${formatPaiseINR(s?.devicePurchasesWalletPaise || 0)}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className={`numeric font-semibold ${(s?.cashBalancePaise || 0) < 0 ? 'mc-loss' : 'text-[#171717]'}`}>{formatPaiseINR(s?.cashBalancePaise || 0)}</td>
                          <td className={`numeric font-semibold ${(s?.walletBalancePaise || 0) < 0 ? 'mc-loss' : 'text-[#171717]'}`}>{formatPaiseINR(s?.walletBalancePaise || 0)}</td>
                          <td className={`numeric font-bold ${(s?.totalAvailablePaise || 0) < 0 ? 'mc-loss' : 'text-[#171717]'}`}>{formatPaiseINR(s?.totalAvailablePaise || 0)}</td>
                          <td className="numeric text-[#855500]">{formatPaiseINR(s?.inTransitOutPaise || 0)}</td>
                          <td className="numeric text-[#525252]">{formatPaiseINR(s?.expectedInPaise || 0)}</td>
                          <td className="numeric text-[11px] leading-tight whitespace-nowrap">
                            <div className="mc-profit">+{formatPaiseINR(s?.todayInflowPaise || 0)}</div>
                            <div className="mc-loss">-{formatPaiseINR(s?.todayOutflowPaise || 0)}</div>
                          </td>
                          <td className="text-center text-[10.5px] mc-num whitespace-nowrap">
                            <span className="rounded-full bg-[#D4D4D4] px-2 py-0.5 font-semibold text-[#171717]" title="Pending Approvals / Pending Receipts">
                              {s?.pendingApprovalsCount || 0}A · {s?.pendingReceiptsCount || 0}R
                            </span>
                          </td>
                          <td className="text-right whitespace-nowrap">
                            {(isAdmin || isSuperAdmin || currentUser?.isCashHandler) && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBalModal({ branchId: b.id, accountType: 'cash_drawer' });
                                    setBalAmount(String(fromPaise(s?.cashBalancePaise || 0)));
                                    setBalNote('');
                                    setBalError('');
                                  }}
                                  className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                                >
                                  Cash
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBalModal({ branchId: b.id, accountType: 'business_wallet' });
                                    setBalAmount(String(fromPaise(s?.walletBalancePaise || 0)));
                                    setBalNote('');
                                    setBalError('');
                                  }}
                                  className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                                >
                                  Wallet
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Branch-Wise Compact Financial Tables: Payables, Borrowed & Receivables */}
          <BranchObligationTables
            visibleBranches={visibleBranches}
            branchBalances={summary.byBranch}
          />
        </div>
      )}

      {/* ================= TAB 2: DEDICATED BRANCH FUND TRANSFER FORM ================= */}
      {activeTab === 'new_transfer' && (
        <div className="page-section--form space-y-5">
          <div className="rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#171717]">Initiate Branch-to-Branch Fund Transfer</h2>
              <p className="mt-0.5 text-xs text-[#646464]">
                Funds move securely via <strong>Funds in Transit</strong>. Principal transfers never affect revenue, expenses, or purchase costs.
              </p>
            </div>

            {sendBranchId && recvBranchId && sendBranchId === recvBranchId && (
              <div className="rounded-xl border border-[#FFF1D6] bg-[#FFF1D6] p-3 text-xs font-semibold text-[#855500]">
                Same-branch Cash ↔ Wallet transfers must use the internal account transfer workflow. Select a different receiving branch.
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Source Panel */}
              <div className="space-y-3 rounded-[16px] border border-[#E2E2E2] bg-[#F5F5F5] p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-[#525252]">Sending Branch &amp; Account</p>
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Sending Branch *</label>
                    <select
                      value={sendBranchId}
                      onChange={(e) => setSendBranchId(e.target.value)}
                      className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
                    >
                      <option value="">Select sending branch...</option>
                      {authorizedBranches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Sending Account *</label>
                    <select
                      value={sendAccountType}
                      onChange={(e) => handleComboChange(e.target.value as BranchAccountType, recvAccountType)}
                      className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
                    >
                      <option value="cash_drawer">Cash Drawer</option>
                      <option value="business_wallet">Business Wallet</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-xs border border-[#E2E2E2]">
                    <span className="text-[#646464]">Current Sending Balance</span>
                    <span className="font-bold text-[#171717] mc-num">{formatPaiseINR(sendCurPaise)}</span>
                  </div>
                </div>
              </div>

              {/* Destination Panel */}
              <div className="space-y-3 rounded-[16px] border border-[#E2E2E2] bg-[#F5F5F5] p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-[#525252]">Receiving Branch &amp; Account</p>
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Receiving Branch *</label>
                    <select
                      value={recvBranchId}
                      onChange={(e) => setRecvBranchId(e.target.value)}
                      className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
                    >
                      <option value="">Select receiving branch...</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Receiving Account *</label>
                    <select
                      value={recvAccountType}
                      onChange={(e) => handleComboChange(sendAccountType, e.target.value as BranchAccountType)}
                      className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
                    >
                      <option value="cash_drawer">Cash Drawer</option>
                      <option value="business_wallet">Business Wallet</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-xs border border-[#E2E2E2]">
                    <span className="text-[#646464]">Current Receiving Balance</span>
                    <span className="font-bold text-[#171717] mc-num">
                      {canSeeAllBranches || recvBranchId === currentUser?.branchId ? formatPaiseINR(recvCurPaise) : 'Restricted'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Transfer Details Grid */}
            <div className="purchase-fields-grid">
              <div>
                <label className="mb-1 block text-xs font-semibold">Transfer Amount (₹) *</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="e.g. 50000"
                  className="h-11 w-full rounded-xl border bg-white px-3 text-sm font-semibold mc-num"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Transfer Charges (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={chargesInput}
                  onChange={(e) => setChargesInput(e.target.value)}
                  placeholder="0"
                  className="h-11 w-full rounded-xl border bg-white px-3 text-sm mc-num"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  {isCrossFormTransfer(sendAccountType, recvAccountType) ? 'Settlement Method * (Cash ↔ Wallet)' : 'Payment / Transfer Method *'}
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
                >
                  {allowedMethods.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Transfer Purpose *</label>
                <input
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="e.g. Stock buying float, working capital"
                  className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">External Reference # (UTR / Slip)</label>
                <input
                  value={extRef}
                  onChange={(e) => setExtRef(e.target.value)}
                  placeholder="Optional UTR / deposit slip #"
                  className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Supporting Receipt / Proof</label>
                <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#CFCFCF] bg-[#F5F5F5] px-3 text-xs font-semibold text-[#333333] hover:bg-[#EAEAEA]">
                  <Paperclip className="h-4 w-4" />
                  <span>{uploadingProof ? 'Uploading...' : proofUrls.length ? `${proofUrls.length} file(s) attached` : 'Attach Proof (Optional)'}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf,application/pdf,.doc,.docx"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingProof(true);
                      try {
                        const url = file.type.startsWith('image/')
                          ? await uploadCompressedImage(file, 'fund_transfers', 'btr_proof')
                          : await uploadFileToStorage(file, 'fund_transfers', file.name, file.type);
                        setProofUrls((prev) => [...prev, url]);
                      } catch {
                        showToast('Proof upload failed');
                      } finally {
                        setUploadingProof(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Remarks (Optional)</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Notes for approving admin & receiving branch..."
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              />
            </div>

            {/* Balance Preview for Both Branches */}
            <div className="grid grid-cols-1 gap-3 rounded-[16px] border border-[#E2E2E2] bg-[#EEEEEE] p-4 sm:grid-cols-3 text-xs">
              <div>
                <p className="font-semibold text-[#646464]">Sending ({branchName(sendBranchId) || '—'} · {ACCOUNT_LABELS[sendAccountType]})</p>
                <p className="mt-1 flex items-center gap-1.5 font-bold mc-num">
                  <span>{formatPaiseINR(sendCurPaise)}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#737373]" />
                  <span className={sendPreviewPaise < 0 ? 'mc-loss' : 'text-[#171717]'}>{formatPaiseINR(sendPreviewPaise)}</span>
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#646464]">Funds in Transit (Upon Dispatch)</p>
                <p className="mt-1 font-bold text-[#855500] mc-num">+{formatPaiseINR(formAmtPaise)}</p>
              </div>
              <div>
                <p className="font-semibold text-[#646464]">Receiving ({branchName(recvBranchId) || '—'} · {ACCOUNT_LABELS[recvAccountType]})</p>
                <p className="mt-1 flex items-center gap-1.5 font-bold mc-num">
                  <span>{canSeeAllBranches || recvBranchId === currentUser?.branchId ? formatPaiseINR(recvCurPaise) : '—'}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#737373]" />
                  <span className="mc-profit">
                    {canSeeAllBranches || recvBranchId === currentUser?.branchId ? formatPaiseINR(recvPreviewPaise) : `+${formatPaiseINR(formAmtPaise)}`}
                  </span>
                </p>
              </div>
            </div>

            {formError && (
              <div className="rounded-xl border border-[#FDE3E3] bg-[#FDE3E3] px-3.5 py-2.5 text-xs font-semibold text-[#A52A2A]">
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={formBusy}
                onClick={() => handleSubmitNew(true)}
                className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-5 py-2.5 text-xs font-semibold text-[#171717] hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={formBusy}
                onClick={() => handleSubmitNew(false)}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> {formBusy ? 'Submitting...' : 'Initiate Transfer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: BRANCH TRANSFERS REGISTER (ALL 22 COLUMNS) ================= */}
      {activeTab === 'register' && (
        <div className="space-y-4">
          {/* Filters Toolbar */}
          <div className="space-y-2.5 rounded-[18px] border border-[#DCDCDC] bg-[#EBEBEB] p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[220px] flex-1 items-center rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3.5">
                <Search className="h-4 w-4 text-[#646464]" />
                <input
                  value={fSearch}
                  onChange={(e) => setFSearch(e.target.value)}
                  placeholder="Search Transfer ID (BTR-), branch, purpose, ref #..."
                  className="min-w-0 flex-1 bg-transparent px-2 py-2 text-xs text-[#171717] focus:outline-none border-0 focus:ring-0"
                />
              </div>
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className="rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs">
                <option value="ALL">All Statuses</option>
                {ALL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              {canSeeAllBranches && (
                <>
                  <select value={fFromBranch} onChange={(e) => setFFromBranch(e.target.value)} className="rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs">
                    <option value="ALL">From: All Branches</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <select value={fToBranch} onChange={(e) => setFToBranch(e.target.value)} className="rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs">
                    <option value="ALL">To: All Branches</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </>
              )}
              <button
                type="button"
                onClick={exportRegisterCsv}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-[#303030]"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <select value={fFromAcc} onChange={(e) => setFFromAcc(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2.5 py-1.5 text-xs">
                <option value="ALL">Source: Any</option>
                <option value="cash_drawer">Cash Drawer</option>
                <option value="business_wallet">Business Wallet</option>
              </select>
              <select value={fToAcc} onChange={(e) => setFToAcc(e.target.value)} className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2.5 py-1.5 text-xs">
                <option value="ALL">Dest: Any</option>
                <option value="cash_drawer">Cash Drawer</option>
                <option value="business_wallet">Business Wallet</option>
              </select>
              <input type="date" value={fStartDate} onChange={(e) => setFStartDate(e.target.value)} aria-label="Start date" className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2.5 py-1.5 text-xs" />
              <input type="date" value={fEndDate} onChange={(e) => setFEndDate(e.target.value)} aria-label="End date" className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2.5 py-1.5 text-xs" />
              <input value={fAdmin} onChange={(e) => setFAdmin(e.target.value)} placeholder="Admin name..." className="rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2.5 py-1.5 text-xs" />
              <div className="flex gap-1">
                <input type="number" value={fMinAmt} onChange={(e) => setFMinAmt(e.target.value)} placeholder="Min ₹" className="w-1/2 rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2 py-1.5 text-xs" />
                <input type="number" value={fMaxAmt} onChange={(e) => setFMaxAmt(e.target.value)} placeholder="Max ₹" className="w-1/2 rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-2 py-1.5 text-xs" />
              </div>
            </div>
          </div>

          {/* 22-Column Branch Transfer Register Table */}
          <div className="mc-table-shell">
            <div className="mc-table-scroll">
              <table className="mc-table mc-table--compact whitespace-nowrap">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Time</th>
                    <th>Transfer ID</th>
                    <th>Sending Branch</th>
                    <th>Sending Account</th>
                    <th>Receiving Branch</th>
                    <th>Receiving Account</th>
                    <th className="text-right">Requested</th>
                    <th className="text-right">Dispatched</th>
                    <th className="text-right">Received</th>
                    <th className="text-right">Outstanding</th>
                    <th className="text-right">Charges</th>
                    <th>Purpose</th>
                    <th>Method</th>
                    <th>Ref #</th>
                    <th>Initiated By</th>
                    <th>Approved By</th>
                    <th>Dispatched By</th>
                    <th>Received By</th>
                    <th>Status</th>
                    <th>Remarks</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransfers.length === 0 ? (
                    <tr>
                      <td colSpan={22} className="py-10 text-center text-[#646464]">
                        No branch fund transfers match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredTransfers.map((t) => (
                      <tr key={t.id} onClick={() => handleOpenTransfer(t)} className="cursor-pointer">
                        <td className="mc-num">{formatDate(t.initiatedAt)}</td>
                        <td className="mc-num text-[#646464]">{new Date(t.initiatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                        <td className="font-mono font-semibold text-[#171717] mc-num">{t.transferNumber}</td>
                        <td>{branchName(t.sendingBranchId)}</td>
                        <td className="text-[#525252]">{ACCOUNT_LABELS[t.sendingAccountType]}</td>
                        <td>{branchName(t.receivingBranchId)}</td>
                        <td className="text-[#525252]">{ACCOUNT_LABELS[t.receivingAccountType]}</td>
                        <td className="numeric">{formatPaiseINR(t.requestedAmountPaise)}</td>
                        <td className="numeric">{formatPaiseINR(t.dispatchedAmountPaise)}</td>
                        <td className="numeric mc-profit">{formatPaiseINR(t.receivedAmountPaise)}</td>
                        <td className={`numeric ${t.outstandingInTransitPaise > 0 ? 'font-semibold text-[#855500]' : 'text-[#737373]'}`}>
                          {formatPaiseINR(t.outstandingInTransitPaise)}
                        </td>
                        <td className="numeric text-[#646464]">{formatPaiseINR(t.transferChargesPaise)}</td>
                        <td className="max-w-[160px] truncate">{t.purpose}</td>
                        <td className="text-[#525252]">{t.paymentMethod}</td>
                        <td className="font-mono text-[#646464]">{t.externalReferenceNumber || '—'}</td>
                        <td>{t.initiatedBy || '—'}</td>
                        <td>{t.approvedBy || '—'}</td>
                        <td>{t.dispatchedBy || '—'}</td>
                        <td>{t.receivedBy || '—'}</td>
                        <td><StatusPill status={t.status} /></td>
                        <td className="max-w-[160px] truncate text-[#646464]">{t.remarks || '—'}</td>
                        <td className="text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleOpenTransfer(t)}
                            className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-white px-3 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" /> Open
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 4: IMMUTABLE FUND ACCOUNT LEDGER ================= */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-[18px] border border-[#DCDCDC] bg-[#EBEBEB] p-3.5">
            <div className="flex min-w-[200px] flex-1 items-center rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3.5">
              <Search className="h-4 w-4 text-[#646464]" />
              <input
                value={lSearch}
                onChange={(e) => setLSearch(e.target.value)}
                placeholder="Search BTR-, PUR-, IMEI, description..."
                className="min-w-0 flex-1 bg-transparent px-2 py-2 text-xs text-[#171717] focus:outline-none border-0 focus:ring-0"
              />
            </div>
            <select value={lBranch} onChange={(e) => setLBranch(e.target.value)} className="rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs">
              <option value="ALL">All Authorized Branches</option>
              {authorizedBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={lAccount} onChange={(e) => setLAccount(e.target.value)} className="rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3 py-2 text-xs">
              <option value="ALL">All Accounts</option>
              <option value="cash_drawer">Cash Drawer</option>
              <option value="business_wallet">Business Wallet</option>
            </select>
          </div>

          <div className="mc-table-shell">
            <div className="mc-table-scroll">
              <table className="mc-table mc-table--compact min-w-[900px] xl:min-w-0">
                <thead>
                  <tr>
                    <th>Date / Time</th>
                    <th>Branch</th>
                    <th>Account</th>
                    <th>Transaction Type</th>
                    <th>Reference</th>
                    <th>Description</th>
                    <th className="text-right">Before</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">After</th>
                    <th>By</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-[#646464]">No ledger entries recorded yet.</td>
                    </tr>
                  ) : (
                    filteredLedger.map((e) => (
                      <tr key={e.id}>
                        <td className="whitespace-nowrap mc-num">{formatDateTime(e.timestamp)}</td>
                        <td className="whitespace-nowrap">{branchName(e.branchId)}</td>
                        <td className="whitespace-nowrap text-[#525252]">{ACCOUNT_LABELS[e.accountType]}</td>
                        <td className="whitespace-nowrap font-semibold">{e.transactionType}</td>
                        <td className="whitespace-nowrap font-mono text-[#171717] mc-num">{e.referenceId}</td>
                        <td className="wrap-content max-w-[300px] text-[#525252]">{e.description}</td>
                        <td className="numeric text-[#646464]">{formatPaiseINR(e.balanceBeforePaise)}</td>
                        <td className={`numeric font-semibold ${e.direction === 'credit' ? 'mc-profit' : 'mc-loss'}`}>
                          {e.direction === 'credit' ? '+' : '-'}{formatPaiseINR(e.amountPaise)}
                        </td>
                        <td className="numeric font-semibold text-[#171717]">{formatPaiseINR(e.balanceAfterPaise)}</td>
                        <td className="whitespace-nowrap">{e.recordedBy}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= OPENING / ADJUST BALANCE MODAL ================= */}
      {balModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setBalModal(null)}>
          <div className="modal-sm space-y-4 rounded-[22px] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#171717]">
                  Set / Adjust Balance
                </h3>
                <p className="text-xs text-[#646464]">
                  {branchName(balModal.branchId)} — {ACCOUNT_LABELS[balModal.accountType]}
                </p>
              </div>
              <button type="button" onClick={() => setBalModal(null)} className="mc-action-btn"><X className="h-4 w-4" /></button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">New Balance (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={balAmount}
                onChange={(e) => setBalAmount(e.target.value)}
                className="h-11 w-full rounded-xl border px-3 text-sm font-semibold mc-num"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Reason / Note</label>
              <input
                value={balNote}
                onChange={(e) => setBalNote(e.target.value)}
                placeholder="e.g. Initial opening balance, physical audit count"
                className="h-11 w-full rounded-xl border px-3 text-sm"
              />
            </div>
            {balError && (
              <div className="rounded-xl bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#A52A2A]">{balError}</div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBalModal(null)} className="min-h-0 rounded-full border border-[#CFCFCF] px-4 py-2 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={balBusy}
                onClick={async () => {
                  setBalError('');
                  const nextAmt = Number(balAmount);
                  if (!Number.isFinite(nextAmt) || nextAmt < 0) {
                    setBalError('Enter a valid non-negative balance.');
                    return;
                  }
                  setBalBusy(true);
                  try {
                    await setBranchAccountOpeningBalance(balModal.branchId, balModal.accountType, nextAmt, balNote);
                    showToast('Account balance updated with immutable ledger entry');
                    setBalModal(null);
                  } catch (err) {
                    setBalError(err instanceof Error ? err.message : 'Failed to update balance');
                  } finally {
                    setBalBusy(false);
                  }
                }}
                className="min-h-0 rounded-full bg-[#171717] px-5 py-2 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
              >
                {balBusy ? 'Saving...' : 'Save Balance'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= TRANSFER LIFECYCLE ACTION DRAWER ================= */}
      {activeTransfer && (
        <div className="mc-backdrop-in fixed inset-0 z-50 flex justify-end bg-black/45" onClick={() => setActiveTransferId(null)}>
          <div
            className="mc-drawer-in h-dvh w-full max-w-xl overflow-y-auto bg-[#F5F5F5] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#DCDCDC] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-mono text-lg font-bold text-[#171717]">{activeTransfer.transferNumber}</h3>
                  <StatusPill status={activeTransfer.status} />
                </div>
                <p className="mt-0.5 text-xs text-[#646464]">
                  {branchName(activeTransfer.sendingBranchId)} ({ACCOUNT_LABELS[activeTransfer.sendingAccountType]}) →{' '}
                  {branchName(activeTransfer.receivingBranchId)} ({ACCOUNT_LABELS[activeTransfer.receivingAccountType]})
                </p>
              </div>
              <button type="button" onClick={() => setActiveTransferId(null)} className="mc-action-btn"><X className="h-5 w-5" /></button>
            </div>

            {/* Key Amounts Summary */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
              <div className="rounded-xl bg-white p-3 border border-[#E2E2E2]"><p className="text-[#646464]">Requested</p><p className="font-bold mc-num">{formatPaiseINR(activeTransfer.requestedAmountPaise)}</p></div>
              <div className="rounded-xl bg-white p-3 border border-[#E2E2E2]"><p className="text-[#646464]">Dispatched</p><p className="font-bold mc-num">{formatPaiseINR(activeTransfer.dispatchedAmountPaise)}</p></div>
              <div className="rounded-xl bg-white p-3 border border-[#E2E2E2]"><p className="text-[#646464]">Received</p><p className="font-bold mc-profit mc-num">{formatPaiseINR(activeTransfer.receivedAmountPaise)}</p></div>
              <div className="rounded-xl bg-[#FFF1D6] p-3"><p className="text-[#855500]">In Transit</p><p className="font-bold text-[#855500] mc-num">{formatPaiseINR(activeTransfer.outstandingInTransitPaise)}</p></div>
            </div>

            {/* Details */}
            <div className="space-y-1.5 rounded-2xl bg-white p-4 border border-[#E2E2E2] text-xs">
              <div className="flex justify-between"><span className="text-[#646464]">Purpose</span><span className="font-semibold text-[#171717]">{activeTransfer.purpose}</span></div>
              <div className="flex justify-between"><span className="text-[#646464]">Method</span><span className="font-medium text-[#171717]">{activeTransfer.paymentMethod}</span></div>
              <div className="flex justify-between"><span className="text-[#646464]">Ref #</span><span className="font-mono text-[#171717]">{activeTransfer.externalReferenceNumber || '—'}</span></div>
              <div className="flex justify-between"><span className="text-[#646464]">Transfer Charges</span><span className="mc-num">{formatPaiseINR(activeTransfer.transferChargesPaise)}</span></div>
              <div className="flex justify-between"><span className="text-[#646464]">Initiated</span><span>{activeTransfer.initiatedBy} · {formatDateTime(activeTransfer.initiatedAt)}</span></div>
              {activeTransfer.approvedBy && <div className="flex justify-between"><span className="text-[#646464]">Approved</span><span>{activeTransfer.approvedBy} · {activeTransfer.approvedAt ? formatDateTime(activeTransfer.approvedAt) : ''}</span></div>}
              {activeTransfer.dispatchedBy && <div className="flex justify-between"><span className="text-[#646464]">Dispatched</span><span>{activeTransfer.dispatchedBy} · {activeTransfer.dispatchedAt ? formatDateTime(activeTransfer.dispatchedAt) : ''}</span></div>}
              {activeTransfer.receivedBy && <div className="flex justify-between"><span className="text-[#646464]">Received</span><span>{activeTransfer.receivedBy} · {activeTransfer.receivedAt ? formatDateTime(activeTransfer.receivedAt) : ''}</span></div>}
              {activeTransfer.remarks && <div className="flex justify-between gap-3"><span className="text-[#646464]">Remarks</span><span className="text-right text-[#171717]">{activeTransfer.remarks}</span></div>}
            </div>

            {activeTransfer.supportingDocumentUrls && activeTransfer.supportingDocumentUrls.length > 0 && (
              <div className="rounded-2xl bg-white p-4 border border-[#E2E2E2] space-y-2 text-xs">
                <p className="font-bold text-[#171717] flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> Supporting Documents</p>
                <div className="grid grid-cols-3 gap-2">
                  {activeTransfer.supportingDocumentUrls.map((u, i) => (
                    <a key={i} href={u} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-[#E2E2E2]">
                      <img src={u} alt={`Proof ${i + 1}`} className="h-20 w-full object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {actionError && (
              <div className="rounded-xl bg-[#FDE3E3] p-3 text-xs font-semibold text-[#A52A2A]">{actionError}</div>
            )}

            {/* Pre-Dispatch Actions: Approve / Reject / Cancel / Dispatch */}
            {(activeTransfer.status === 'Draft' || activeTransfer.status === 'Pending Approval' || activeTransfer.status === 'Approved') && (
              <div className="space-y-3 rounded-2xl bg-white p-4 border border-[#E2E2E2] text-xs">
                <p className="font-bold text-[#171717]">Pre-Dispatch Actions</p>

                {(activeTransfer.status === 'Draft' || activeTransfer.status === 'Pending Approval') && (isAdmin || isSuperAdmin) && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionError('');
                      setActionBusy(true);
                      try {
                        await approveBranchFundTransfer(activeTransfer.id);
                        showToast(`${activeTransfer.transferNumber} approved`);
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Approval failed');
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="inline-flex min-h-0 w-full items-center justify-center gap-1.5 rounded-full bg-[#171717] py-2.5 text-xs font-semibold text-white hover:bg-[#303030]"
                  >
                    <ShieldCheck className="h-4 w-4" /> Approve Transfer
                  </button>
                )}

                {activeTransfer.status === 'Approved' && (
                  <div className="space-y-2 rounded-xl bg-[#F5F5F5] p-3">
                    <p className="font-semibold text-[#171717]">Confirm Actual Dispatch (Deducts Sending Account → Funds in Transit)</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input value={dispatchRef} onChange={(e) => setDispatchRef(e.target.value)} placeholder="Reference / UTR #" className="h-9 rounded-lg border bg-white px-2.5 text-xs" />
                      <input type="number" min="0" value={dispatchCharges} onChange={(e) => setDispatchCharges(e.target.value)} placeholder="Charges (₹)" className="h-9 rounded-lg border bg-white px-2.5 text-xs" />
                    </div>
                    <input value={dispatchRemarks} onChange={(e) => setDispatchRemarks(e.target.value)} placeholder="Dispatch remarks..." className="h-9 w-full rounded-lg border bg-white px-2.5 text-xs" />
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionError('');
                        setActionBusy(true);
                        try {
                          await dispatchBranchFundTransfer(activeTransfer.id, {
                            chargesRupees: Number(dispatchCharges) || 0,
                            externalReferenceNumber: dispatchRef,
                            remarks: dispatchRemarks
                          });
                          showToast(`${activeTransfer.transferNumber} dispatched — Funds moved to In Transit`);
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Dispatch failed');
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="inline-flex min-h-0 w-full items-center justify-center gap-1.5 rounded-full bg-[#171717] py-2 text-xs font-semibold text-white hover:bg-[#303030]"
                    >
                      <Send className="h-3.5 w-3.5" /> Confirm Dispatch ({formatPaiseINR(activeTransfer.requestedAmountPaise)})
                    </button>
                  </div>
                )}

                <div className="space-y-2 border-t border-[#E2E2E2] pt-3">
                  <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Reason for cancel / reject..." className="h-9 w-full rounded-lg border bg-white px-2.5 text-xs" />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionError('');
                        setActionBusy(true);
                        try {
                          await cancelBranchFundTransfer(activeTransfer.id, cancelReason);
                          showToast(`${activeTransfer.transferNumber} cancelled (no funds moved)`);
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Cancel failed');
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="min-h-0 flex-1 rounded-full border border-[#CFCFCF] bg-white py-2 text-xs font-semibold text-[#525252] hover:bg-[#EAEAEA]"
                    >
                      Cancel Before Dispatch
                    </button>
                    {(isAdmin || isSuperAdmin) && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={async () => {
                          setActionError('');
                          setActionBusy(true);
                          try {
                            await rejectBranchFundTransfer(activeTransfer.id, cancelReason);
                            showToast(`${activeTransfer.transferNumber} rejected (no funds moved)`);
                          } catch (err) {
                            setActionError(err instanceof Error ? err.message : 'Reject failed');
                          } finally {
                            setActionBusy(false);
                          }
                        }}
                        className="min-h-0 flex-1 rounded-full bg-[#FDE3E3] py-2 text-xs font-semibold text-[#A52A2A] hover:bg-[#F9CECE]"
                      >
                        Reject Transfer
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Post-Dispatch Actions: Confirm Receipt / Partial / Dispute / Return / Settle */}
            {['In Transit', 'Pending Receipt', 'Partially Received', 'Disputed'].includes(activeTransfer.status) && (
              <div className="space-y-3">
                <div className="space-y-2.5 rounded-2xl bg-white p-4 border border-[#E2E2E2] text-xs">
                  <p className="font-bold text-[#171717] flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-[#23613D]" /> Confirm Receipt (Supports Partial Installments)
                  </p>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={receiptAmount}
                    onChange={(e) => setReceiptAmount(e.target.value)}
                    placeholder="Actual Amount Received (₹)"
                    className="h-10 w-full rounded-lg border bg-white px-3 text-sm font-semibold mc-num"
                  />
                  <input
                    value={receiptRemarks}
                    onChange={(e) => setReceiptRemarks(e.target.value)}
                    placeholder="Remarks (required for partial receipt or dispute)..."
                    className="h-10 w-full rounded-lg border bg-white px-3 text-xs"
                  />
                  <label className="flex items-center gap-2 font-medium text-[#525252]">
                    <input type="checkbox" checked={receiptDisputed} onChange={(e) => setReceiptDisputed(e.target.checked)} className="h-4 w-4 accent-[#A52A2A]" />
                    Flag remaining amount as Disputed
                  </label>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionError('');
                      setActionBusy(true);
                      try {
                        await confirmBranchFundReceipt(activeTransfer.id, {
                          receivedAmountRupees: Number(receiptAmount) || 0,
                          remarks: receiptRemarks,
                          markDisputed: receiptDisputed
                        });
                        showToast(`Receipt confirmed for ${activeTransfer.transferNumber}`);
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Receipt failed');
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="min-h-0 w-full rounded-full bg-[#171717] py-2.5 text-xs font-semibold text-white hover:bg-[#303030]"
                  >
                    Confirm Receipt ({formatPaiseINR(toPaise(Number(receiptAmount) || 0))})
                  </button>
                </div>

                <div className="space-y-2.5 rounded-2xl bg-white p-4 border border-[#E2E2E2] text-xs">
                  <p className="font-bold text-[#171717] flex items-center gap-1.5">
                    <RotateCcw className="h-4 w-4 text-[#525252]" /> Return Funds to Originating Branch
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" min="0.01" value={returnAmount} onChange={(e) => setReturnAmount(e.target.value)} placeholder="Return ₹" className="h-9 rounded-lg border px-2.5 mc-num" />
                    <input value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="Return reason *" className="h-9 rounded-lg border px-2.5" />
                  </div>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionError('');
                      setActionBusy(true);
                      try {
                        await returnBranchFundTransfer(activeTransfer.id, {
                          returnAmountRupees: Number(returnAmount) || 0,
                          reason: returnReason
                        });
                        showToast(`Returned funds for ${activeTransfer.transferNumber}`);
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Return failed');
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="min-h-0 w-full rounded-full border border-[#CFCFCF] bg-[#F5F5F5] py-2 text-xs font-semibold text-[#171717] hover:bg-[#E5E5E5]"
                  >
                    Confirm Fund Return
                  </button>
                </div>

                {(isAdmin || isSuperAdmin) && (
                  <div className="space-y-2.5 rounded-2xl bg-white p-4 border border-[#E2E2E2] text-xs">
                    <p className="font-bold text-[#A52A2A] flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" /> Authorized Discrepancy Settlement
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <input type="number" min="0.01" value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} placeholder="Settle ₹" className="h-9 rounded-lg border px-2.5 mc-num" />
                      <input value={settleReason} onChange={(e) => setSettleReason(e.target.value)} placeholder="Settlement note *" className="h-9 rounded-lg border px-2.5" />
                    </div>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionError('');
                        setActionBusy(true);
                        try {
                          await settleBranchFundDiscrepancy(activeTransfer.id, Number(settleAmount) || 0, settleReason);
                          showToast(`Discrepancy settled on ${activeTransfer.transferNumber}`);
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Settlement failed');
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="min-h-0 w-full rounded-full bg-[#FDE3E3] py-2 text-xs font-semibold text-[#A52A2A] hover:bg-[#F8CCCC]"
                    >
                      Settle Discrepancy
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Linked Ledger Entries */}
            <div className="rounded-2xl bg-white p-4 border border-[#E2E2E2] space-y-2 text-xs">
              <p className="font-bold text-[#171717] flex items-center gap-1.5"><Landmark className="h-3.5 w-3.5" /> Linked Financial Ledger Entries</p>
              {branchFundLedger.filter((l) => l.referenceId === activeTransfer.transferNumber).length === 0 ? (
                <p className="text-[#737373]">No ledger entries yet (funds are not deducted before dispatch).</p>
              ) : (
                <div className="divide-y divide-[#E2E2E2]">
                  {branchFundLedger
                    .filter((l) => l.referenceId === activeTransfer.transferNumber)
                    .map((l) => (
                      <div key={l.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#171717]">{l.transactionType} · {branchName(l.branchId)} ({ACCOUNT_LABELS[l.accountType]})</p>
                          <p className="text-[11px] text-[#646464]">{formatDateTime(l.timestamp)} · {formatPaiseINR(l.balanceBeforePaise)} → {formatPaiseINR(l.balanceAfterPaise)}</p>
                        </div>
                        <span className={`shrink-0 font-bold mc-num ${l.direction === 'credit' ? 'mc-profit' : 'mc-loss'}`}>
                          {l.direction === 'credit' ? '+' : '-'}{formatPaiseINR(l.amountPaise)}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const CashWalletTabBar: React.FC<{
  active: FundSubTab | 'deposits';
  onChange: (t: FundSubTab | 'deposits') => void;
  pendingCount: number;
}> = ({ active, onChange, pendingCount }) => {
  const tabs: { id: FundSubTab | 'deposits'; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Overview & Balances', icon: <Wallet className="h-3.5 w-3.5" /> },
    { id: 'new_transfer', label: 'New Branch Transfer', icon: <Plus className="h-3.5 w-3.5" /> },
    { id: 'register', label: 'Branch Transfers', icon: <ArrowRightLeft className="h-3.5 w-3.5" />, badge: pendingCount },
    { id: 'ledger', label: 'Account Ledger', icon: <Landmark className="h-3.5 w-3.5" /> },
    { id: 'deposits', label: 'Cash Deposits (DEP-)', icon: <FileText className="h-3.5 w-3.5" /> }
  ];
  return (
    <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border border-[#DCDCDC] bg-[#EBEBEB] p-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`inline-flex min-h-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
            active === t.id ? 'bg-[#171717] text-white' : 'text-[#525252] hover:text-[#171717]'
          }`}
        >
          {t.icon}
          <span>{t.label}</span>
          {Boolean(t.badge && t.badge > 0) && (
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold mc-num ${active === t.id ? 'bg-white/20 text-white' : 'bg-[#FFF1D6] text-[#855500]'}`}>
              {t.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
};
