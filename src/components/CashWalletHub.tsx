import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  Landmark,
  Layers,
  LayoutDashboard,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Truck,
  Wallet,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { TransactionType, type BranchAccountType, type ExpenseEntry } from '../types/models';
import {
  ACCOUNT_LABELS,
  computeUnifiedAccountActivity,
  formatPaiseINR,
  fromPaise,
  getAllowedMethodsForCombo,
  makeBranchAccountId,
  splitTransactionCashWalletPaise,
  toPaise
} from '../services/branchFundAccounting';
import { formatCurrency, formatDateTime } from '../services/gstAndMath';
import { exportGenericCsv } from '../services/exporters';
import { BranchFundTransferModule, type FundSubTab } from './BranchFundTransferModule';

export type CashWalletSectionKey =
  | 'financial_overview'
  | 'cash_drawer'
  | 'business_wallet'
  | 'device_purchase_ledger'
  | 'expense_register'
  | 'fund_transfers'
  | 'funds_in_transit'
  | 'unified_register'
  | 'branch_transfer_register'
  | 'pending_approvals'
  | 'reconciliation';

type TransferModeKey = 'internal_c2w' | 'internal_w2c' | 'b2b';
type B2bComboKey = 'c2c' | 'w2w' | 'c2w' | 'w2c';

const B2B_COMBOS: Record<B2bComboKey, { label: string; from: BranchAccountType; to: BranchAccountType }> = {
  c2c: { label: 'Cash to Cash', from: 'cash_drawer', to: 'cash_drawer' },
  w2w: { label: 'Wallet to Wallet', from: 'business_wallet', to: 'business_wallet' },
  c2w: { label: 'Cash to Wallet', from: 'cash_drawer', to: 'business_wallet' },
  w2c: { label: 'Wallet to Cash', from: 'business_wallet', to: 'cash_drawer' }
};

export const CashWalletHub: React.FC = () => {
  const {
    currentUser,
    activeRole,
    isAdmin,
    isSuperAdmin,
    branches,
    selectedBranchId,
    allBranchAccounts,
    branchFundTransfers,
    branchFundLedger,
    fundSyncError,
    transactions,
    expenses,
    cashDeposits,
    overrideRequests,
    shopConfig,
    branchName,
    executeInternalAccountTransfer,
    setBranchAccountOpeningBalance,
    recordExpense,
    submitCashDeposit,
    confirmCashDeposit,
    approveBranchFundTransfer,
    rejectBranchFundTransfer,
    showToast
  } = useMobiCart();

  const [section, setSection] = useState<CashWalletSectionKey>('financial_overview');
  const [transferMode, setTransferMode] = useState<TransferModeKey>('internal_c2w');
  const [b2bCombo, setB2bCombo] = useState<B2bComboKey>('c2c');

  // Same-branch internal transfer state
  const canSeeAllBranches = isSuperAdmin || activeRole.branchRestriction === 'ALL_BRANCHES' || currentUser?.branchId === 'ALL';
  const authorizedBranches = useMemo(
    () => (canSeeAllBranches ? branches : branches.filter((b) => b.id === currentUser?.branchId)),
    [branches, canSeeAllBranches, currentUser]
  );
  const defaultBranchId =
    selectedBranchId !== 'ALL' && authorizedBranches.some((b) => b.id === selectedBranchId)
      ? selectedBranchId
      : authorizedBranches[0]?.id || '';
  const visibleBranches = useMemo(
    () =>
      selectedBranchId !== 'ALL'
        ? authorizedBranches.filter((b) => b.id === selectedBranchId)
        : authorizedBranches,
    [authorizedBranches, selectedBranchId]
  );

  const [intBranchId, setIntBranchId] = useState(defaultBranchId);
  const [intAmount, setIntAmount] = useState('');
  const [intCharges, setIntCharges] = useState('0');
  const [intMethod, setIntMethod] = useState(getAllowedMethodsForCombo('cash_drawer', 'business_wallet')[0]);
  const [intRef, setIntRef] = useState('');
  const [intRemarks, setIntRemarks] = useState('');
  const [intBusy, setIntBusy] = useState(false);
  const [intError, setIntError] = useState('');

  // Expense form state
  const [expBranchId, setExpBranchId] = useState(defaultBranchId);
  const [expCat, setExpCat] = useState<ExpenseEntry['category']>('Petty Cash');
  const [expAmt, setExpAmt] = useState('');
  const [expMode, setExpMode] = useState('Cash');
  const [expPetty, setExpPetty] = useState(true);
  const [expDesc, setExpDesc] = useState('');
  const [expSearch, setExpSearch] = useState('');
  const [expBusy, setExpBusy] = useState(false);
  const [expError, setExpError] = useState('');

  // Sync default branch selectors when branches load asynchronously or top branch filter changes
  useEffect(() => {
    if (defaultBranchId && (!intBranchId || !authorizedBranches.some((b) => b.id === intBranchId))) {
      setIntBranchId(defaultBranchId);
    } else if (selectedBranchId !== 'ALL' && authorizedBranches.some((b) => b.id === selectedBranchId)) {
      setIntBranchId(selectedBranchId);
    }
  }, [defaultBranchId, selectedBranchId, authorizedBranches, intBranchId]);

  useEffect(() => {
    if (defaultBranchId && (!expBranchId || !authorizedBranches.some((b) => b.id === expBranchId))) {
      setExpBranchId(defaultBranchId);
    } else if (selectedBranchId !== 'ALL' && authorizedBranches.some((b) => b.id === selectedBranchId)) {
      setExpBranchId(selectedBranchId);
    }
  }, [defaultBranchId, selectedBranchId, authorizedBranches, expBranchId]);

  // Deposits / Reconciliation state
  const [declareAmt, setDeclareAmt] = useState('');
  const [depBusy, setDepBusy] = useState(false);
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});
  const [confirmBusyId, setConfirmBusyId] = useState<string | null>(null);
  const [physCashInput, setPhysCashInput] = useState('');
  const [bankStmtInput, setBankStmtInput] = useState('');

  // Search states
  const [acctSearch, setAcctSearch] = useState('');
  const [unifiedSearch, setUnifiedSearch] = useState('');
  const [unifiedSource, setUnifiedSource] = useState<'ALL' | 'fund_ledger' | 'trade' | 'expense'>('ALL');
  const [purchaseSearch, setPurchaseSearch] = useState('');

  // Account adjust inline modal
  const [adjTarget, setAdjTarget] = useState<{ branchId: string; type: BranchAccountType } | null>(null);
  const [adjVal, setAdjVal] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [adjBusy, setAdjBusy] = useState(false);
  const [adjError, setAdjError] = useState('');

  const summary = useMemo(() => {
    const branchIds = visibleBranches.map((b) => b.id);
    const idSet = new Set(branchIds);
    return computeUnifiedAccountActivity({
      branchIds,
      accounts: allBranchAccounts.filter((a) => idSet.has(a.branchId)),
      transfers: branchFundTransfers,
      fundLedger: branchFundLedger,
      transactions,
      expenses
    });
  }, [visibleBranches, allBranchAccounts, branchFundTransfers, branchFundLedger, transactions, expenses]);

  const getBalPaise = (branchId: string, type: BranchAccountType) =>
    allBranchAccounts.find((a) => a.id === makeBranchAccountId(branchId, type))?.balancePaise || 0;

  const getLiveBalPaise = (branchId: string, type: BranchAccountType) => {
    const b = summary.byBranch[branchId];
    if (!b) return getBalPaise(branchId, type);
    return type === 'cash_drawer' ? b.cashBalancePaise : b.walletBalancePaise;
  };

  // Counters for nav badges
  const inTransitCount = branchFundTransfers.filter((t) =>
    ['In Transit', 'Pending Receipt', 'Partially Received', 'Disputed'].includes(t.status)
  ).length;
  const pendingApprovalTransfers = branchFundTransfers.filter(
    (t) => t.status === 'Pending Approval' || t.status === 'Draft'
  );
  const pendingDeposits = cashDeposits.filter((d) => d.status === 'pending');
  const pendingOverrides = overrideRequests.filter((o) => o.status === 'pending');
  const totalPendingApprovals = pendingApprovalTransfers.length + pendingDeposits.length + (isAdmin ? pendingOverrides.length : 0);

  const navTree: { key: CashWalletSectionKey; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'financial_overview', label: 'Financial Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { key: 'cash_drawer', label: 'Cash Drawer', icon: <Wallet className="h-4 w-4" /> },
    { key: 'business_wallet', label: 'Business Wallet', icon: <Landmark className="h-4 w-4" /> },
    { key: 'device_purchase_ledger', label: 'Device Purchase Ledger', icon: <ShoppingBag className="h-4 w-4" /> },
    { key: 'expense_register', label: 'Expense Register', icon: <Receipt className="h-4 w-4" /> },
    { key: 'fund_transfers', label: 'Fund Transfers', icon: <ArrowRightLeft className="h-4 w-4" /> },
    { key: 'funds_in_transit', label: 'Funds in Transit', icon: <Truck className="h-4 w-4" />, badge: inTransitCount },
    { key: 'unified_register', label: 'Unified Transaction Register', icon: <Layers className="h-4 w-4" /> },
    { key: 'branch_transfer_register', label: 'Branch Transfer Register', icon: <FileText className="h-4 w-4" /> },
    { key: 'pending_approvals', label: 'Pending Approvals', icon: <Clock className="h-4 w-4" />, badge: totalPendingApprovals },
    { key: 'reconciliation', label: 'Reconciliation & Closing', icon: <ClipboardCheck className="h-4 w-4" /> }
  ];

  const handleModuleTabRedirect = (t: FundSubTab) => {
    if (t === 'overview') setSection('financial_overview');
    else if (t === 'new_transfer') {
      setSection('fund_transfers');
      setTransferMode('b2b');
    } else if (t === 'register') setSection('branch_transfer_register');
    else setSection('unified_register');
  };

  // Switch internal transfer method safely when changing C2W / W2C
  const switchTransferMode = (m: TransferModeKey) => {
    setTransferMode(m);
    setIntError('');
    if (m === 'internal_c2w') {
      setIntMethod(getAllowedMethodsForCombo('cash_drawer', 'business_wallet')[0]);
    } else if (m === 'internal_w2c') {
      setIntMethod(getAllowedMethodsForCombo('business_wallet', 'cash_drawer')[0]);
    }
  };

  const renderInternalTransferForm = (fromType: BranchAccountType, toType: BranchAccountType) => {
    const methods = getAllowedMethodsForCombo(fromType, toType);
    const activeBranch = intBranchId || defaultBranchId;
    const srcBal = activeBranch ? getBalPaise(activeBranch, fromType) : 0;
    const dstBal = activeBranch ? getBalPaise(activeBranch, toType) : 0;
    const amtPaise = toPaise(Number(intAmount) || 0);
    const chgPaise = toPaise(Number(intCharges) || 0);

    return (
      <div className="page-section--form rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6 space-y-5">
        <div>
          <h3 className="text-base font-bold text-[#171717]">
            {fromType === 'cash_drawer' ? 'Cash to Wallet (Same Branch)' : 'Wallet to Cash (Same Branch)'}
          </h3>
          <p className="mt-0.5 text-xs text-[#646464]">
            Atomic internal account conversion inside the same branch. Records linked debit &amp; credit entries in the Account Ledger.
          </p>
        </div>

        <div className="purchase-fields-grid">
          <div>
            <label className="mb-1 block text-xs font-semibold">Branch *</label>
            <select
              value={activeBranch}
              onChange={(e) => setIntBranchId(e.target.value)}
              className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
            >
              {authorizedBranches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Amount (₹) *</label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={intAmount}
              onChange={(e) => setIntAmount(e.target.value)}
              placeholder="e.g. 25000"
              className="h-11 w-full rounded-xl border bg-white px-3 text-sm font-semibold mc-num"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Charges (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={intCharges}
              onChange={(e) => setIntCharges(e.target.value)}
              className="h-11 w-full rounded-xl border bg-white px-3 text-sm mc-num"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Settlement Method *</label>
            <select
              value={methods.includes(intMethod) ? intMethod : methods[0]}
              onChange={(e) => setIntMethod(e.target.value)}
              className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
            >
              {methods.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Reference # (Optional)</label>
            <input
              value={intRef}
              onChange={(e) => setIntRef(e.target.value)}
              placeholder="Slip / UTR / Ref #"
              className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Remarks (Optional)</label>
            <input
              value={intRemarks}
              onChange={(e) => setIntRemarks(e.target.value)}
              placeholder="Note for ledger..."
              className="h-11 w-full rounded-xl border bg-white px-3 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-[16px] border border-[#E2E2E2] bg-[#EEEEEE] p-4 sm:grid-cols-2 text-xs">
          <div>
            <p className="font-semibold text-[#646464]">{ACCOUNT_LABELS[fromType]} (Source)</p>
            <p className="mt-1 flex items-center gap-1.5 font-bold mc-num">
              <span>{formatPaiseINR(srcBal)}</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#737373]" />
              <span className={srcBal - amtPaise - chgPaise < 0 ? 'mc-loss' : 'text-[#171717]'}>
                {formatPaiseINR(srcBal - amtPaise - chgPaise)}
              </span>
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#646464]">{ACCOUNT_LABELS[toType]} (Destination)</p>
            <p className="mt-1 flex items-center gap-1.5 font-bold mc-num">
              <span>{formatPaiseINR(dstBal)}</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#737373]" />
              <span className="mc-profit">{formatPaiseINR(dstBal + amtPaise)}</span>
            </p>
          </div>
        </div>

        {intError && <div className="rounded-xl bg-[#FDE3E3] px-3.5 py-2.5 text-xs font-semibold text-[#A52A2A]">{intError}</div>}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={intBusy}
            onClick={async () => {
              setIntError('');
              setIntBusy(true);
              try {
                const refId = await executeInternalAccountTransfer({
                  branchId: activeBranch,
                  fromAccountType: fromType,
                  toAccountType: toType,
                  amountRupees: Number(intAmount) || 0,
                  chargesRupees: Number(intCharges) || 0,
                  paymentMethod: methods.includes(intMethod) ? intMethod : methods[0],
                  externalReferenceNumber: intRef,
                  remarks: intRemarks
                });
                showToast(`Internal transfer ${refId} completed`);
                setIntAmount('');
                setIntCharges('0');
                setIntRef('');
                setIntRemarks('');
              } catch (err) {
                setIntError(err instanceof Error ? err.message : 'Transfer failed');
              } finally {
                setIntBusy(false);
              }
            }}
            className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            {intBusy ? 'Processing...' : `Transfer ${ACCOUNT_LABELS[fromType]} → ${ACCOUNT_LABELS[toType]}`}
          </button>
        </div>
      </div>
    );
  };

  // Single-account live ledger view (Cash Drawer / Business Wallet — includes live POS Sales, Buys, Expenses & Transfers)
  const renderAccountView = (accountType: BranchAccountType) => {
    const label = ACCOUNT_LABELS[accountType];
    const totalPaise = accountType === 'cash_drawer' ? summary.totalCashPaise : summary.totalWalletPaise;
    const rows = summary.rowsByAccount[accountType].filter((e) => {
      const q = acctSearch.trim().toLowerCase();
      if (!q) return true;
      return `${e.referenceId} ${e.description} ${e.transactionType} ${e.recordedBy} ${branchName(e.branchId)}`.toLowerCase().includes(q);
    });
    const totalCredits = rows.filter((r) => r.direction === 'credit').reduce((a, r) => a + r.amountPaise, 0);
    const totalDebits = rows.filter((r) => r.direction === 'debit').reduce((a, r) => a + r.amountPaise, 0);

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-[18px] bg-[#171717] p-4 text-white">
            <p className="text-xs text-[#CCCCCC]">Total {label}</p>
            <p className={`metric-value mt-1 ${totalPaise < 0 ? 'text-[#FCA5A5]' : 'text-white'}`}>{formatPaiseINR(totalPaise)}</p>
          </div>
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Total Credits (Inflow)</p>
            <p className="metric-value mt-1 mc-profit">{formatPaiseINR(totalCredits)}</p>
          </div>
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Total Debits (Outflow)</p>
            <p className="metric-value mt-1 mc-loss">{formatPaiseINR(totalDebits)}</p>
          </div>
        </div>

        {/* Per-Branch Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleBranches.map((b) => {
            const bal = getLiveBalPaise(b.id, accountType);
            const hasExplicit = allBranchAccounts.some((a) => a.id === makeBranchAccountId(b.id, accountType));
            return (
              <div key={b.id} className="flex items-center justify-between rounded-[18px] border border-[#E2E2E2] bg-white p-4">
                <div>
                  <p className="text-xs font-semibold text-[#646464]">{b.name}</p>
                  <p className={`mt-1 text-lg font-bold mc-num ${bal < 0 ? 'mc-loss' : 'text-[#171717]'}`}>{formatPaiseINR(bal)}</p>
                  <p className="mt-0.5 text-[10.5px] text-[#737373]">
                    {hasExplicit ? 'Opening balance + live trades' : 'Live trade flow (no opening set)'}
                  </p>
                </div>
                {(isAdmin || isSuperAdmin || currentUser?.isCashHandler) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdjTarget({ branchId: b.id, type: accountType });
                      setAdjVal(String(Math.max(0, fromPaise(bal))));
                      setAdjNote('');
                      setAdjError('');
                    }}
                    className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1.5 text-[11px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                  >
                    Adjust
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center rounded-full border border-[#D4D4D4] bg-[#EBEBEB] px-4">
          <Search className="h-4 w-4 text-[#646464]" />
          <input
            value={acctSearch}
            onChange={(e) => setAcctSearch(e.target.value)}
            placeholder={`Search ${label} by INV-, PUR-, BTR-, INT-, IMEI, customer...`}
            className="min-w-0 flex-1 border-0 bg-transparent px-2.5 py-2.5 text-xs focus:outline-none focus:ring-0"
          />
        </div>

        <div className="mc-table-shell">
          <div className="mc-table-scroll">
            <table className="mc-table mc-table--compact min-w-[780px] xl:min-w-0">
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Branch</th>
                  <th>Type</th>
                  <th>Ref #</th>
                  <th>Description</th>
                  <th className="text-right">Before</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">After</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={9} className="py-10 text-center text-[#646464]">No {label} entries yet.</td></tr>
                ) : rows.map((r) => (
                  <tr key={r.id} className={r.isPreBaseline ? 'opacity-65' : ''}>
                    <td className="whitespace-nowrap mc-num">{formatDateTime(r.timestamp)}</td>
                    <td className="whitespace-nowrap">{branchName(r.branchId)}</td>
                    <td className="whitespace-nowrap font-semibold">
                      {r.transactionType}
                      {r.isPreBaseline && (
                        <span className="ml-1.5 rounded-full bg-[#DFDFDF] px-1.5 py-0.5 text-[9.5px] font-medium text-[#525252]">Pre-opening</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap font-mono mc-num">{r.referenceId}</td>
                    <td className="wrap-content max-w-[280px] text-[#525252]">{r.description}</td>
                    <td className="numeric text-[#646464]">{formatPaiseINR(r.balanceBeforePaise)}</td>
                    <td className={`numeric font-semibold ${r.direction === 'credit' ? 'mc-profit' : 'mc-loss'}`}>
                      {r.direction === 'credit' ? '+' : '-'}{formatPaiseINR(r.amountPaise)}
                    </td>
                    <td className="numeric font-semibold">{formatPaiseINR(r.balanceAfterPaise)}</td>
                    <td className="whitespace-nowrap">{r.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // Device Purchase Ledger (combines Device Purchase Out ledger + live Customer/Dealer Buy txns)
  const renderDevicePurchaseLedger = () => {
    const q = purchaseSearch.trim().toLowerCase();
    const buyTxns = transactions
      .filter((t) => t.type === TransactionType.CUSTOMER_BUY || t.type === TransactionType.DEALER_BUY)
      .filter((t) => !q || `${t.invoiceNumber} ${t.itemTitle} ${t.imei} ${t.partyName} ${t.paymentMode}`.toLowerCase().includes(q));
    const splitSums = buyTxns.reduce(
      (acc, t) => {
        const s = splitTransactionCashWalletPaise(t);
        acc.cash += s.cashPaise;
        acc.wallet += s.walletPaise;
        return acc;
      },
      { cash: 0, wallet: 0 }
    );
    const cashBought = fromPaise(splitSums.cash);
    const walletBought = fromPaise(splitSums.wallet);

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Purchases Recorded</p>
            <p className="metric-value mt-1 text-[#171717]">{buyTxns.length}</p>
          </div>
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Paid via Cash Drawer</p>
            <p className="metric-value mt-1 text-[#171717]">{formatCurrency(cashBought)}</p>
          </div>
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Paid via Wallet / Digital</p>
            <p className="metric-value mt-1 text-[#171717]">{formatCurrency(walletBought)}</p>
          </div>
        </div>

        <div className="flex items-center rounded-full border border-[#D4D4D4] bg-[#EBEBEB] px-4">
          <Search className="h-4 w-4 text-[#646464]" />
          <input
            value={purchaseSearch}
            onChange={(e) => setPurchaseSearch(e.target.value)}
            placeholder="Search Purchase ID, IMEI, device, seller, payment mode..."
            className="min-w-0 flex-1 border-0 bg-transparent px-2.5 py-2.5 text-xs focus:outline-none focus:ring-0"
          />
        </div>

        <div className="mc-table-shell">
          <div className="mc-table-scroll">
            <table className="mc-table mc-table--compact min-w-[820px] xl:min-w-0">
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Purchase ID</th>
                  <th>Branch</th>
                  <th>Device</th>
                  <th>IMEI</th>
                  <th>Seller / Vendor</th>
                  <th>Mode</th>
                  <th className="text-right">Total Cost</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Due</th>
                </tr>
              </thead>
              <tbody>
                {buyTxns.length === 0 ? (
                  <tr><td colSpan={10} className="py-10 text-center text-[#646464]">No device purchases matched.</td></tr>
                ) : buyTxns.map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap mc-num">{formatDateTime(t.timestamp)}</td>
                    <td className="whitespace-nowrap font-mono font-semibold mc-num">{t.invoiceNumber}</td>
                    <td className="whitespace-nowrap">{branchName(t.branchId)}</td>
                    <td className="wrap-content max-w-[200px] font-medium">{t.itemTitle}</td>
                    <td className="whitespace-nowrap font-mono text-[12px] mc-num">{t.imei || '—'}</td>
                    <td className="whitespace-nowrap text-[#525252]">{t.partyName || '—'}</td>
                    <td className="whitespace-nowrap text-[#525252]">{t.paymentMode || '—'}</td>
                    <td className="numeric font-medium">{formatCurrency(t.amount || 0)}</td>
                    <td className="numeric mc-loss">{formatCurrency(t.paidAmount || 0)}</td>
                    <td className={`numeric ${(t.dueAmount || 0) > 0 ? 'font-semibold text-[#855500]' : 'text-[#737373]'}`}>{formatCurrency(t.dueAmount || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // Expense Register
  const renderExpenseRegister = () => {
    const q = expSearch.trim().toLowerCase();
    const filteredExp = expenses.filter((e) => !q || `${e.category} ${e.description} ${e.recordedBy} ${e.paymentMode}`.toLowerCase().includes(q));
    const totalExp = filteredExp.reduce((a, e) => a + (e.amount || 0), 0);
    const pettyTotal = filteredExp.filter((e) => e.isPettyCash).reduce((a, e) => a + (e.amount || 0), 0);

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Total Expenses</p>
            <p className="metric-value mt-1 mc-loss">{formatCurrency(totalExp)}</p>
          </div>
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Petty Cash Expenses</p>
            <p className="metric-value mt-1 text-[#171717]">{formatCurrency(pettyTotal)}</p>
          </div>
          <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
            <p className="text-xs text-[#646464]">Entries</p>
            <p className="metric-value mt-1 text-[#171717]">{filteredExp.length}</p>
          </div>
        </div>

        {/* Add Expense Form */}
        <div className="rounded-[18px] border border-[#E2E2E2] bg-white p-4 space-y-3">
          <p className="text-xs font-bold text-[#171717]">Log Operating / Petty Cash Expense</p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <select value={expBranchId} onChange={(e) => setExpBranchId(e.target.value)} className="h-10 rounded-xl border px-2.5 text-xs">
              {authorizedBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={expCat} onChange={(e) => setExpCat(e.target.value as ExpenseEntry['category'])} className="h-10 rounded-xl border px-2.5 text-xs">
              {['Petty Cash', 'Rent', 'Salaries', 'Utilities', 'Parts & Supplies', 'Marketing', 'Other'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" min="1" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} placeholder="Amount (₹)" className="h-10 rounded-xl border px-2.5 text-xs mc-num" />
            <select value={expMode} onChange={(e) => setExpMode(e.target.value)} className="h-10 rounded-xl border px-2.5 text-xs">
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank">Bank</option>
            </select>
            <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description *" className="h-10 rounded-xl border px-2.5 text-xs col-span-2 lg:col-span-1" />
            <button
              type="button"
              disabled={expBusy}
              onClick={async () => {
                setExpError('');
                const amt = Number(expAmt);
                if (!expDesc.trim() || !Number.isFinite(amt) || amt <= 0) {
                  setExpError('Enter a description and positive amount.');
                  return;
                }
                const targetBranch = expBranchId || defaultBranchId;
                if (!targetBranch) {
                  setExpError('Select a branch before adding an expense.');
                  return;
                }
                setExpBusy(true);
                try {
                  await recordExpense({
                    branchId: targetBranch,
                    category: expCat,
                    amount: amt,
                    paymentMode: expMode,
                    isPettyCash: expPetty || expMode === 'Cash',
                    description: expDesc.trim(),
                    recordedBy: currentUser?.name || 'Admin',
                    timestamp: Date.now()
                  });
                  setExpDesc('');
                  setExpAmt('');
                  showToast('Expense recorded');
                } catch (err) {
                  setExpError(err instanceof Error ? err.message : 'Failed to record expense');
                } finally {
                  setExpBusy(false);
                }
              }}
              className="inline-flex min-h-0 h-10 items-center justify-center gap-1 rounded-full bg-[#171717] px-4 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> {expBusy ? 'Saving...' : 'Add'}
            </button>
          </div>
          {expError && (
            <div className="rounded-xl bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#A52A2A]">{expError}</div>
          )}
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525252]">
            <input type="checkbox" checked={expPetty} onChange={(e) => setExpPetty(e.target.checked)} className="h-3.5 w-3.5 accent-[#171717]" />
            Mark as Petty Cash Drawer expense
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[200px] flex-1 items-center rounded-full border border-[#D4D4D4] bg-[#EBEBEB] px-4">
            <Search className="h-4 w-4 text-[#646464]" />
            <input
              value={expSearch}
              onChange={(e) => setExpSearch(e.target.value)}
              placeholder="Search category, description, mode..."
              className="min-w-0 flex-1 border-0 bg-transparent px-2.5 py-2 text-xs focus:outline-none focus:ring-0"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              exportGenericCsv(
                `MobiCart_Expenses_${Date.now()}.csv`,
                ['Date', 'Branch', 'Category', 'Description', 'Mode', 'Petty Cash', 'Amount', 'Recorded By'],
                filteredExp.map((e) => [formatDateTime(e.timestamp), branchName(e.branchId), e.category, e.description, e.paymentMode, e.isPettyCash ? 'Yes' : 'No', e.amount, e.recordedBy])
              )
            }
            className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-4 py-2 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>

        <div className="mc-table-shell">
          <div className="mc-table-scroll">
            <table className="mc-table mc-table--compact min-w-[700px] xl:min-w-0">
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Branch</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Mode</th>
                  <th className="text-right">Amount</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {filteredExp.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-[#646464]">No expenses recorded.</td></tr>
                ) : filteredExp.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap mc-num">{formatDateTime(e.timestamp)}</td>
                    <td className="whitespace-nowrap">{branchName(e.branchId)}</td>
                    <td className="whitespace-nowrap"><span className="rounded-full bg-[#DFDFDF] px-2.5 py-0.5 text-[11px] font-medium">{e.category}</span></td>
                    <td className="wrap-content max-w-[300px]">{e.description}</td>
                    <td className="whitespace-nowrap text-[#525252]">{e.paymentMode}{e.isPettyCash ? ' · Petty' : ''}</td>
                    <td className="numeric font-semibold mc-loss">{formatCurrency(e.amount)}</td>
                    <td className="whitespace-nowrap">{e.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // Unified Transaction Register
  const renderUnifiedRegister = () => {
    type UnifiedRow = {
      id: string;
      timestamp: number;
      source: 'fund_ledger' | 'trade' | 'expense';
      sourceLabel: string;
      branchId: string;
      account: string;
      ref: string;
      description: string;
      direction: 'credit' | 'debit';
      amountPaise: number;
      by: string;
    };

    const all: UnifiedRow[] = [
      ...branchFundLedger.map((e) => ({
        id: `fl-${e.id}`,
        timestamp: e.timestamp,
        source: 'fund_ledger' as const,
        sourceLabel: e.transactionType,
        branchId: e.branchId,
        account: ACCOUNT_LABELS[e.accountType],
        ref: e.referenceId,
        description: e.description,
        direction: e.direction,
        amountPaise: e.amountPaise,
        by: e.recordedBy
      })),
      ...transactions.map((t) => ({
        id: `tx-${t.id}`,
        timestamp: t.timestamp,
        source: 'trade' as const,
        sourceLabel: t.type,
        branchId: t.branchId,
        account: t.paymentMode || '—',
        ref: t.invoiceNumber || '—',
        description: `${t.itemTitle}${t.partyName ? ` · ${t.partyName}` : ''}`,
        direction: (t.type === TransactionType.PHONE_SALE ? 'credit' : 'debit') as 'credit' | 'debit',
        amountPaise: toPaise(t.paidAmount ?? t.amount ?? 0),
        by: t.staffName || '—'
      })),
      ...expenses.map((ex) => ({
        id: `ex-${ex.id}`,
        timestamp: ex.timestamp,
        source: 'expense' as const,
        sourceLabel: `Expense (${ex.category})`,
        branchId: ex.branchId,
        account: ex.paymentMode,
        ref: 'EXP',
        description: ex.description,
        direction: 'debit' as const,
        amountPaise: toPaise(ex.amount || 0),
        by: ex.recordedBy
      }))
    ]
      .sort((a, b) => b.timestamp - a.timestamp)
      .filter((r) => {
        if (unifiedSource !== 'ALL' && r.source !== unifiedSource) return false;
        const q = unifiedSearch.trim().toLowerCase();
        if (!q) return true;
        return `${r.sourceLabel} ${r.ref} ${r.description} ${r.account} ${branchName(r.branchId)}`.toLowerCase().includes(q);
      });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-[18px] border border-[#DCDCDC] bg-[#EBEBEB] p-3">
          <div className="flex min-w-[200px] flex-1 items-center rounded-full border border-[#D4D4D4] bg-[#F5F5F5] px-3.5">
            <Search className="h-4 w-4 text-[#646464]" />
            <input
              value={unifiedSearch}
              onChange={(e) => setUnifiedSearch(e.target.value)}
              placeholder="Search BTR-, INT-, INV-, PUR-, IMEI, description..."
              className="min-w-0 flex-1 border-0 bg-transparent px-2 py-2 text-xs focus:outline-none focus:ring-0"
            />
          </div>
          {(['ALL', 'fund_ledger', 'trade', 'expense'] as const).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setUnifiedSource(src)}
              className={`min-h-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
                unifiedSource === src ? 'bg-[#171717] text-white' : 'bg-[#F5F5F5] text-[#525252]'
              }`}
            >
              {src === 'ALL' ? 'All Sources' : src === 'fund_ledger' ? 'Fund Ledger' : src === 'trade' ? 'Sales & Buys' : 'Expenses'}
            </button>
          ))}
        </div>

        <div className="mc-table-shell">
          <div className="mc-table-scroll">
            <table className="mc-table mc-table--compact min-w-[820px] xl:min-w-0">
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Source / Type</th>
                  <th>Branch</th>
                  <th>Account / Mode</th>
                  <th>Ref #</th>
                  <th>Description</th>
                  <th className="text-right">Amount</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {all.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-[#646464]">No unified entries matched.</td></tr>
                ) : all.slice(0, 200).map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap mc-num">{formatDateTime(r.timestamp)}</td>
                    <td className="whitespace-nowrap font-semibold">{r.sourceLabel}</td>
                    <td className="whitespace-nowrap">{branchName(r.branchId)}</td>
                    <td className="whitespace-nowrap text-[#525252]">{r.account}</td>
                    <td className="whitespace-nowrap font-mono mc-num">{r.ref}</td>
                    <td className="wrap-content max-w-[300px] text-[#525252]">{r.description}</td>
                    <td className={`numeric font-semibold ${r.direction === 'credit' ? 'mc-profit' : 'mc-loss'}`}>
                      {r.direction === 'credit' ? '+' : '-'}{formatPaiseINR(r.amountPaise)}
                    </td>
                    <td className="whitespace-nowrap">{r.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // Pending Approvals Queue
  const renderPendingApprovals = () => (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-[18px] border border-[#E2E2E2] bg-[#FFF1D6] p-4">
          <p className="text-xs font-semibold text-[#855500]">Pending Fund Transfers</p>
          <p className="metric-value mt-1 text-[#855500]">{pendingApprovalTransfers.length}</p>
        </div>
        <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
          <p className="text-xs font-semibold text-[#646464]">Pending Cash Deposits (DEP-)</p>
          <p className="metric-value mt-1 text-[#171717]">{pendingDeposits.length}</p>
        </div>
        <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4">
          <p className="text-xs font-semibold text-[#646464]">Pending Price Overrides</p>
          <p className="metric-value mt-1 text-[#171717]">{pendingOverrides.length}</p>
        </div>
      </div>

      {/* Pending Branch Fund Transfers */}
      <div className="mc-table-shell">
        <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3 text-sm font-bold text-[#171717]">
          Branch Fund Transfers Awaiting Approval ({pendingApprovalTransfers.length})
        </div>
        <div className="mc-table-scroll">
          <table className="mc-table mc-table--compact min-w-[720px] xl:min-w-0">
            <thead>
              <tr>
                <th>Transfer ID</th>
                <th>Route</th>
                <th>Method</th>
                <th>Purpose</th>
                <th className="text-right">Amount</th>
                <th>Initiated By</th>
                <th className="text-right">Decision</th>
              </tr>
            </thead>
            <tbody>
              {pendingApprovalTransfers.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-[#646464]">No transfers awaiting approval.</td></tr>
              ) : pendingApprovalTransfers.map((t) => (
                <tr key={t.id}>
                  <td className="font-mono font-semibold mc-num">{t.transferNumber}</td>
                  <td className="whitespace-nowrap">
                    {branchName(t.sendingBranchId)} ({ACCOUNT_LABELS[t.sendingAccountType]}) → {branchName(t.receivingBranchId)} ({ACCOUNT_LABELS[t.receivingAccountType]})
                  </td>
                  <td>{t.paymentMethod}</td>
                  <td className="wrap-content max-w-[200px]">{t.purpose}</td>
                  <td className="numeric font-bold">{formatPaiseINR(t.requestedAmountPaise)}</td>
                  <td>{t.initiatedBy}</td>
                  <td className="text-right">
                    {isAdmin || isSuperAdmin ? (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await approveBranchFundTransfer(t.id);
                              showToast(`Approved ${t.transferNumber}`);
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Approval failed');
                            }
                          }}
                          className="min-h-0 rounded-full bg-[#171717] px-3 py-1 text-[11px] font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await rejectBranchFundTransfer(t.id, 'Rejected from Pending Approvals queue');
                              showToast(`Rejected ${t.transferNumber}`);
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Rejection failed');
                            }
                          }}
                          className="min-h-0 rounded-full bg-[#FDE3E3] px-3 py-1 text-[11px] font-semibold text-[#A52A2A]"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#737373]">Admin only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Cash Deposits */}
      {pendingDeposits.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-[#171717]">Pending Vault Cash Deposits ({pendingDeposits.length})</p>
          {pendingDeposits.map((dep) => (
            <div key={dep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-[#E2E2E2] bg-white p-4 text-xs">
              <div>
                <p className="font-bold text-[#171717]">{dep.depositNumber} · {dep.cashierName}</p>
                <p className="text-[#646464]">Declared: {formatCurrency(dep.declaredAmount)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSection('reconciliation')}
                className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-4 py-1.5 text-xs font-semibold"
              >
                Verify in Reconciliation →
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // Reconciliation & Closing (Cash Deposits DEP- + Physical Cash / Bank Statement Variance Check)
  const renderReconciliation = () => {
    const cashSales = transactions.filter((t) => t.type === TransactionType.PHONE_SALE && t.cashAmount > 0).reduce((a, t) => a + t.cashAmount, 0);
    const pettyExpenses = expenses.filter((e) => e.isPettyCash).reduce((a, e) => a + e.amount, 0);
    const confirmedDeps = cashDeposits.filter((d) => d.status !== 'pending').reduce((a, d) => a + (d.countedAmount || 0), 0);
    const openingFloat = shopConfig.openingFloatDefault || 5000;
    const liveDrawer = Math.max(0, openingFloat + cashSales - pettyExpenses - confirmedDeps);

    const expectedCash = fromPaise(summary.totalCashPaise);
    const expectedWallet = fromPaise(summary.totalWalletPaise);
    const cashVariance = physCashInput.trim() ? Number(physCashInput) - expectedCash : null;
    const walletVariance = bankStmtInput.trim() ? Number(bankStmtInput) - expectedWallet : null;

    return (
      <div className="space-y-5">
        {/* Daily Reconciliation Variance Check */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-[18px] border border-[#E2E2E2] bg-white p-5">
            <h3 className="text-sm font-bold text-[#171717]">Physical Cash Drawer Closing Check</h3>
            <div className="flex justify-between text-xs"><span className="text-[#646464]">Tracked Cash Drawer Total</span><span className="font-bold mc-num">{formatCurrency(expectedCash)}</span></div>
            <input
              type="number"
              value={physCashInput}
              onChange={(e) => setPhysCashInput(e.target.value)}
              placeholder="Enter physically counted cash (₹)"
              className="h-11 w-full rounded-xl border px-3 text-sm mc-num"
            />
            {cashVariance !== null && (
              <div className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold ${Math.abs(cashVariance) < 0.01 ? 'bg-[#DCF2E4] text-[#23613D]' : 'bg-[#FDE3E3] text-[#A52A2A]'}`}>
                <span>Variance</span>
                <span className="mc-num">{cashVariance === 0 ? 'Matched ✓' : formatCurrency(cashVariance)}</span>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-[18px] border border-[#E2E2E2] bg-white p-5">
            <h3 className="text-sm font-bold text-[#171717]">Business Wallet / Bank Closing Check</h3>
            <div className="flex justify-between text-xs"><span className="text-[#646464]">Tracked Business Wallet Total</span><span className="font-bold mc-num">{formatCurrency(expectedWallet)}</span></div>
            <input
              type="number"
              value={bankStmtInput}
              onChange={(e) => setBankStmtInput(e.target.value)}
              placeholder="Enter bank / UPI statement balance (₹)"
              className="h-11 w-full rounded-xl border px-3 text-sm mc-num"
            />
            {walletVariance !== null && (
              <div className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold ${Math.abs(walletVariance) < 0.01 ? 'bg-[#DCF2E4] text-[#23613D]' : 'bg-[#FDE3E3] text-[#A52A2A]'}`}>
                <span>Variance</span>
                <span className="mc-num">{walletVariance === 0 ? 'Matched ✓' : formatCurrency(walletVariance)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Preserved Cash Register Custody (DEP-) */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#171717]">Vault Cash Deposits &amp; Custody (DEP-)</h3>
            <p className="mt-0.5 text-[11px] text-[#646464]">
              Legacy POS drawer estimate (Opening Float + Cash Sales − Petty Expenses − Confirmed Deposits). Tracked Branch Account totals above reflect initialized opening balances &amp; ledger entries.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4"><p className="text-xs text-[#646464]">Opening Float</p><p className="metric-value mt-1 text-[#171717]">{formatCurrency(openingFloat)}</p></div>
            <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4"><p className="text-xs text-[#646464]">+ Cash Sales</p><p className="metric-value mt-1 mc-profit">{formatCurrency(cashSales)}</p></div>
            <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4"><p className="text-xs text-[#646464]">- Petty &amp; Confirmed Dep.</p><p className="metric-value mt-1 mc-loss">{formatCurrency(pettyExpenses + confirmedDeps)}</p></div>
            <div className="rounded-[18px] bg-[#171717] p-4 text-white"><p className="text-xs text-[#CCCCCC]">Estimated Drawer Cash</p><p className="metric-value mt-1 text-white">{formatCurrency(liveDrawer)}</p></div>
          </div>

          <div className="flex flex-wrap gap-3 rounded-[18px] border border-[#E2E2E2] bg-white p-4">
            <input value={declareAmt} onChange={(e) => setDeclareAmt(e.target.value)} type="number" min="0" placeholder="Cash amount to deposit (₹)" className="h-11 flex-1 rounded-xl border px-3 text-sm" />
            <button
              type="button"
              disabled={depBusy}
              onClick={async () => {
                const targetBranch =
                  selectedBranchId !== 'ALL'
                    ? selectedBranchId
                    : currentUser?.branchId && currentUser.branchId !== 'ALL'
                      ? currentUser.branchId
                      : defaultBranchId;
                if (!targetBranch) {
                  showToast('Select a branch before submitting a cash deposit');
                  return;
                }
                const amt = declareAmt.trim() ? Number(declareAmt) : liveDrawer;
                if (!Number.isFinite(amt) || amt <= 0) {
                  showToast('Enter a positive deposit amount');
                  return;
                }
                setDepBusy(true);
                try {
                  const num = await submitCashDeposit(targetBranch, amt);
                  setDeclareAmt('');
                  showToast(`Deposit ${num} submitted to Designated Cash Handler`);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Failed to submit deposit');
                } finally {
                  setDepBusy(false);
                }
              }}
              className="rounded-full bg-[#171717] px-5 py-2 text-xs font-bold text-white hover:bg-[#303030] disabled:opacity-50"
            >
              {depBusy ? 'Submitting...' : 'Submit Deposit (DEP-)'}
            </button>
          </div>

          <div className="space-y-2">
            {cashDeposits.map((dep) => (
              <div key={dep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-[#E2E2E2] bg-white p-4 text-xs">
                <div>
                  <p className="font-bold text-[#171717]">{dep.depositNumber} • {dep.cashierName} ({dep.status})</p>
                  <p className="text-[#525252]">Declared: {formatCurrency(dep.declaredAmount)} {dep.countedAmount != null && `| Counted: ${formatCurrency(dep.countedAmount)} | Diff: ${formatCurrency(dep.discrepancy || 0)}`}</p>
                </div>
                {dep.status === 'pending' && (currentUser?.isCashHandler || isAdmin) && (
                  <div className="flex gap-2">
                    <input
                      value={countedMap[dep.id] ?? String(dep.declaredAmount)}
                      onChange={(e) => setCountedMap({ ...countedMap, [dep.id]: e.target.value })}
                      type="number"
                      className="w-28 rounded-lg border px-2 py-1"
                    />
                    <button
                      type="button"
                      disabled={confirmBusyId === dep.id}
                      onClick={async () => {
                        setConfirmBusyId(dep.id);
                        try {
                          await confirmCashDeposit(dep, Number(countedMap[dep.id] ?? dep.declaredAmount), 'Vault verified');
                          showToast(`Confirmed ${dep.depositNumber}`);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Failed to confirm deposit');
                        } finally {
                          setConfirmBusyId(null);
                        }
                      }}
                      className="inline-flex min-h-0 items-center gap-1 rounded-full bg-[#171717] px-3.5 py-1.5 font-bold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> {confirmBusyId === dep.id ? 'Saving...' : 'Confirm Count'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="page-section--wide space-y-5">
      <div>
        <h1 className="page-title flex items-center gap-2 text-[#171717]">
          <Wallet className="h-5 w-5 text-[#171717]" /> Cash &amp; Wallet Management
        </h1>
        <p className="mt-0.5 text-xs text-[#646464]">
          Branch Cash Drawers, Business Wallets, Internal &amp; Branch Transfers, Funds in Transit, Expenses &amp; Daily Closing.
        </p>
      </div>

      {fundSyncError && (
        <div className="flex items-start gap-2 rounded-[16px] border border-[#F3C5C5] bg-[#FDE3E3] px-4 py-3 text-xs font-semibold text-[#A52A2A]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{fundSyncError}</span>
        </div>
      )}

      {/* Responsive Tree Layout: Left Sub-Nav Rail on Desktop / Scrollable Pill Bar on Mobile */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[224px_minmax(0,1fr)] items-start">
        <nav
          aria-label="Cash & Wallet Management sections"
          className="flex gap-1 overflow-x-auto rounded-[18px] border border-[#DCDCDC] bg-[#EEEEEE] p-2 lg:sticky lg:top-[74px] lg:flex-col lg:overflow-visible"
        >
          {navTree.map((item) => {
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`flex min-h-0 shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition lg:w-full ${
                  active ? 'bg-[#171717] text-white' : 'text-[#4A4A4A] hover:bg-[#E2E2E2] hover:text-[#171717]'
                }`}
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {Boolean(item.badge && item.badge > 0) && (
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold mc-num ${active ? 'bg-white/20 text-white' : 'bg-[#FFF1D6] text-[#855500]'}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-5">
          {section === 'financial_overview' && (
            <BranchFundTransferModule activeTab="overview" onChangeTab={handleModuleTabRedirect} />
          )}

          {section === 'cash_drawer' && renderAccountView('cash_drawer')}
          {section === 'business_wallet' && renderAccountView('business_wallet')}
          {section === 'device_purchase_ledger' && renderDevicePurchaseLedger()}
          {section === 'expense_register' && renderExpenseRegister()}

          {section === 'fund_transfers' && (
            <div className="space-y-4">
              {/* Level 2: Cash to Wallet | Wallet to Cash | Branch-to-Branch Transfer */}
              <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#DCDCDC] bg-[#EBEBEB] p-1">
                {(
                  [
                    { key: 'internal_c2w', label: 'Cash to Wallet' },
                    { key: 'internal_w2c', label: 'Wallet to Cash' },
                    { key: 'b2b', label: 'Branch-to-Branch Transfer' }
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => switchTransferMode(m.key)}
                    className={`min-h-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                      transferMode === m.key ? 'bg-[#171717] text-white' : 'text-[#525252] hover:text-[#171717]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {transferMode === 'internal_c2w' && renderInternalTransferForm('cash_drawer', 'business_wallet')}
              {transferMode === 'internal_w2c' && renderInternalTransferForm('business_wallet', 'cash_drawer')}

              {transferMode === 'b2b' && (
                <div className="space-y-4">
                  {/* Level 3: 4 Branch-to-Branch combinations */}
                  <div className="inline-flex flex-wrap items-center gap-1.5">
                    {(Object.keys(B2B_COMBOS) as B2bComboKey[]).map((ck) => (
                      <button
                        key={ck}
                        type="button"
                        onClick={() => setB2bCombo(ck)}
                        className={`min-h-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                          b2bCombo === ck
                            ? 'border-[#171717] bg-[#171717] text-white'
                            : 'border-[#CFCFCF] bg-white text-[#525252] hover:text-[#171717]'
                        }`}
                      >
                        {B2B_COMBOS[ck].label}
                      </button>
                    ))}
                  </div>
                  <BranchFundTransferModule
                    activeTab="new_transfer"
                    onChangeTab={handleModuleTabRedirect}
                    forcedSendAccount={B2B_COMBOS[b2bCombo].from}
                    forcedRecvAccount={B2B_COMBOS[b2bCombo].to}
                  />
                </div>
              )}
            </div>
          )}

          {section === 'funds_in_transit' && (
            <div className="space-y-4">
              <div className="rounded-[18px] bg-[#FFF1D6] p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#855500]">Total Outstanding Funds in Transit</p>
                  <p className="metric-value text-[#855500]">{formatPaiseINR(summary.totalInTransitPaise)}</p>
                </div>
                <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-bold text-[#855500] mc-num">
                  {inTransitCount} active transfer{inTransitCount === 1 ? '' : 's'}
                </span>
              </div>
              <BranchFundTransferModule activeTab="register" onChangeTab={handleModuleTabRedirect} transitOnly />
            </div>
          )}

          {section === 'unified_register' && renderUnifiedRegister()}
          {section === 'branch_transfer_register' && (
            <BranchFundTransferModule activeTab="register" onChangeTab={handleModuleTabRedirect} />
          )}
          {section === 'pending_approvals' && renderPendingApprovals()}
          {section === 'reconciliation' && renderReconciliation()}
        </div>
      </div>

      {/* Adjust Account Balance Modal */}
      {adjTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setAdjTarget(null)}>
          <div className="modal-sm space-y-4 rounded-[22px] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#171717]">Set / Adjust Balance</h3>
                <p className="text-xs text-[#646464]">
                  {branchName(adjTarget.branchId)} — {ACCOUNT_LABELS[adjTarget.type]}
                </p>
              </div>
              <button type="button" onClick={() => setAdjTarget(null)} className="mc-action-btn"><X className="h-4 w-4" /></button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">New Balance (₹)</label>
              <input type="number" min="0" step="0.01" value={adjVal} onChange={(e) => setAdjVal(e.target.value)} className="h-11 w-full rounded-xl border px-3 text-sm font-semibold mc-num" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Reason / Note</label>
              <input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="e.g. Initial opening balance, physical audit count" className="h-11 w-full rounded-xl border px-3 text-sm" />
            </div>
            {adjError && (
              <div className="rounded-xl bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#A52A2A]">{adjError}</div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjTarget(null)} className="min-h-0 rounded-full border border-[#CFCFCF] px-4 py-2 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={adjBusy}
                onClick={async () => {
                  setAdjError('');
                  const nextAmt = Number(adjVal);
                  if (!Number.isFinite(nextAmt) || nextAmt < 0) {
                    setAdjError('Enter a valid non-negative balance.');
                    return;
                  }
                  setAdjBusy(true);
                  try {
                    await setBranchAccountOpeningBalance(adjTarget.branchId, adjTarget.type, nextAmt, adjNote);
                    showToast('Account balance updated with immutable ledger entry');
                    setAdjTarget(null);
                  } catch (err) {
                    setAdjError(err instanceof Error ? err.message : 'Failed to update balance');
                  } finally {
                    setAdjBusy(false);
                  }
                }}
                className="min-h-0 rounded-full bg-[#171717] px-5 py-2 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
              >
                {adjBusy ? 'Saving...' : 'Save Balance'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
