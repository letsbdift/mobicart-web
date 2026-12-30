import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  setDoc
} from 'firebase/firestore';
import {
  ArrowLeftRight,
  BarChart3,
  Box,
  CheckCircle2,
  Coins,
  CreditCard,
  FileText,
  Landmark,
  Pencil,
  Plus,
  Receipt,
  Scale,
  ShoppingCart,
  Store,
  Tag,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { db } from '../firebase/config';
import { useMobiCart } from '../context/MobiCartContext';
import {
  Branch,
  BranchAccount,
  BranchAccountType,
  BranchNamedAccount,
  BranchObligationKind,
  BranchObligationPayment,
  BranchObligationRecord,
  Collections,
  DeviceStatus,
  NamedAccountType,
  PaymentStatus,
  PhoneDevice,
  Transaction,
  TransactionType
} from '../types/models';
import { formatCurrency, formatDate } from '../services/gstAndMath';
import {
  ACCOUNT_LABELS,
  fromPaise,
  makeBranchAccountId,
  toPaise
} from '../services/branchFundAccounting';

const OBLIGATIONS_COLLECTION = 'branch_obligations';
const NAMED_ACCOUNTS_COLLECTION = 'branch_named_accounts';

type BranchSubTab = 'stock' | 'accounts' | 'purchase_pending' | 'sales_pending' | 'borrowed';

const NAMED_ACCOUNT_TYPE_LABELS: Record<NamedAccountType, string> = {
  cash_drawer: 'Cash Drawer',
  bank: 'Bank Account',
  overdraft: 'Overdraft Account',
  upi: 'UPI Account',
  other: 'Other Account'
};

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function normalizeToken(val?: string): string {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchesBranchId(rawBranchId: string | undefined, branch: Branch, defaultLoc?: string): boolean {
  const keys = new Set([
    normalizeToken(branch.id),
    normalizeToken(branch.code),
    normalizeToken(branch.name)
  ]);
  const check = (candidate?: string) => {
    const tok = normalizeToken(candidate);
    if (!tok) return false;
    if (keys.has(tok)) return true;
    const stripped = tok.replace(/^branch[-_]/, '');
    return Boolean(stripped && keys.has(stripped));
  };
  return check(rawBranchId) || check(defaultLoc);
}

function formatINR(val: number): string {
  const n = Math.round(Number(val || 0));
  const abs = Math.abs(n).toLocaleString('en-IN');
  return n < 0 ? `-₹${abs}` : `₹${abs}`;
}

function formatCompactINRNoSymbol(val: number): string {
  return Math.round(Number(val || 0)).toLocaleString('en-IN');
}

function deviceCostValue(d: PhoneDevice): number {
  const base = Number(d.buyPrice || d.BuyingPrice || 0);
  const repair = Number(d.repairCost || 0);
  return Math.max(0, base + repair);
}

function classifyDeviceStockStatus(d: PhoneDevice): 'ready' | 'repair' | 'reserved' | 'transit' | 'sold' {
  const s = normalizeToken(d.status);
  const raw = normalizeToken(d.Status);
  if (s === normalizeToken(DeviceStatus.SOLD) || raw === 'sold') return 'sold';
  if (s === normalizeToken(DeviceStatus.IN_TRANSIT) || raw === 'in transit') return 'transit';
  if (s === normalizeToken(DeviceStatus.IN_REPAIR) || raw === 'under repair' || raw === 'in repair') return 'repair';
  if (s === normalizeToken(DeviceStatus.RESERVED) || raw === 'reserved') return 'reserved';
  if (d.status === DeviceStatus.IN_STOCK && !d.discrepancyFlag && !d.readyToSell && d.diagnosticPassed === false) {
    return 'repair';
  }
  return 'ready';
}

function getDuePill(pending: number, settled: number, total: number, dueDate?: number): { label: string; cls: string } {
  if (pending <= 0.5) return { label: 'Paid', cls: 'bg-[#DCF2E4] text-[#269447]' };
  if (dueDate && dueDate < Date.now()) return { label: 'Overdue', cls: 'bg-[#FDE3E3] text-[#DC2626]' };
  if (settled > 0 && settled < total) return { label: 'Partial', cls: 'bg-[#FEF3C7] text-[#B45309]' };
  return { label: 'Pending', cls: 'bg-[#FEF3C7] text-[#B45309]' };
}

interface UnifiedObligationRow extends BranchObligationRecord {
  source: 'manual' | 'transaction';
  txnRef?: Transaction;
}

interface FinancialOverviewDashboardProps {
  visibleBranches: Branch[];
  branchBalances: Record<string, { cashBalancePaise: number; walletBalancePaise: number }>;
  onOpenBranchTransferTab: () => void;
}

export const FinancialOverviewDashboard: React.FC<FinancialOverviewDashboardProps> = ({
  visibleBranches,
  branchBalances,
  onOpenBranchTransferTab
}) => {
  const {
    devices,
    rawDevicesForAdmin,
    transactions,
    allBranchAccounts,
    branchFundLedger,
    currentUser,
    isAdmin,
    isSuperAdmin,
    showToast
  } = useMobiCart();

  const canManageAccounts = isSuperAdmin || isAdmin || Boolean(currentUser?.isCashHandler);
  const canSetOpening = isSuperAdmin || isAdmin;
  const allDbDevices = useMemo(
    () => (isAdmin && rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [isAdmin, rawDevicesForAdmin, devices]
  );

  // Live listeners for named bank accounts & branch obligations
  const [namedAccounts, setNamedAccounts] = useState<BranchNamedAccount[]>([]);
  const [obligations, setObligations] = useState<BranchObligationRecord[]>([]);

  useEffect(() => {
    const unsubAcc = onSnapshot(
      collection(db, NAMED_ACCOUNTS_COLLECTION),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<BranchNamedAccount, 'id'>) }))
          .sort((a, b) => a.createdAt - b.createdAt);
        setNamedAccounts(list);
      },
      () => undefined
    );
    const unsubOb = onSnapshot(
      collection(db, OBLIGATIONS_COLLECTION),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<BranchObligationRecord, 'id'>) }))
          .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
        setObligations(list);
      },
      () => undefined
    );
    return () => {
      unsubAcc();
      unsubOb();
    };
  }, []);

  // Per-branch independent active tab
  const [branchTabs, setBranchTabs] = useState<Record<string, BranchSubTab>>({});
  const getBranchTab = (branchId: string): BranchSubTab => branchTabs[branchId] || 'stock';
  const setBranchTab = (branchId: string, tab: BranchSubTab) =>
    setBranchTabs((prev) => ({ ...prev, [branchId]: tab }));

  // Modals
  const [accModal, setAccModal] = useState<{ branch: Branch; editing?: BranchNamedAccount } | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<NamedAccountType>('bank');
  const [accOpening, setAccOpening] = useState('0');
  const [accLast4, setAccLast4] = useState('');
  const [accIfsc, setAccIfsc] = useState('');
  const [accUpi, setAccUpi] = useState('');
  const [accNotes, setAccNotes] = useState('');
  const [accActive, setAccActive] = useState(true);
  const [accBusy, setAccBusy] = useState(false);
  const [accError, setAccError] = useState('');

  const [settleModal, setSettleModal] = useState<{ branch: Branch; row: UnifiedObligationRow } | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleAccountChoice, setSettleAccountChoice] = useState('cash_drawer'); // 'cash_drawer' | 'wallet_default' | namedAccountId
  const [settleMethod, setSettleMethod] = useState('Cash');
  const [settleNote, setSettleNote] = useState('');
  const [settleBusy, setSettleBusy] = useState(false);
  const [settleError, setSettleError] = useState('');

  const [addObModal, setAddObModal] = useState<{ branch: Branch; kind: BranchObligationKind } | null>(null);
  const [obPartyName, setObPartyName] = useState('');
  const [obPartyPhone, setObPartyPhone] = useState('');
  const [obTotal, setObTotal] = useState('');
  const [obSettled, setObSettled] = useState('0');
  const [obDueDate, setObDueDate] = useState('');
  const [obAccountChoice, setObAccountChoice] = useState('cash_drawer');
  const [obRemarks, setObRemarks] = useState('');
  const [obBusy, setObBusy] = useState(false);
  const [obError, setObError] = useState('');

  const [xferModal, setXferModal] = useState<{ branch: Branch } | null>(null);
  const [xferFrom, setXferFrom] = useState('cash_drawer');
  const [xferTo, setXferTo] = useState('');
  const [xferAmt, setXferAmt] = useState('');
  const [xferNote, setXferNote] = useState('');
  const [xferBusy, setXferBusy] = useState(false);
  const [xferError, setXferError] = useState('');

  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  // Escape-to-close for all modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settleModal) {
        e.preventDefault();
        setSettleModal(null);
      } else if (addObModal) {
        e.preventDefault();
        setAddObModal(null);
      } else if (accModal) {
        e.preventDefault();
        setAccModal(null);
      } else if (xferModal) {
        e.preventDefault();
        setXferModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settleModal, addObModal, accModal, xferModal]);

  // Compute complete per-branch metrics + grand totals (zero double counting)
  const { perBranch, grand } = useMemo(() => {
    const map: Record<
      string,
      {
        stock: {
          ready: { qty: number; value: number };
          repair: { qty: number; value: number };
          reserved: { qty: number; value: number };
          transit: { qty: number; value: number };
          totalQty: number;
          totalValue: number;
        };
        cashDrawerRupees: number;
        walletAccounts: BranchNamedAccount[];
        allCustomAccounts: BranchNamedAccount[];
        walletTotalRupees: number;
        usingCustomWalletAccounts: boolean;
        branchFundsRupees: number;
        vendorPayables: UnifiedObligationRow[];
        borrowed: UnifiedObligationRow[];
        receivables: UnifiedObligationRow[];
        vendorPendingTotal: number;
        borrowedPendingTotal: number;
        receivablePendingTotal: number;
      }
    > = {};

    let gStockQty = 0;
    let gStockVal = 0;
    let gCash = 0;
    let gWallet = 0;
    let gPurPending = 0;
    let gSalesPending = 0;
    let gBorrowed = 0;

    visibleBranches.forEach((branch) => {
      // 1. Stock Summary (excludes Sold; Transit counted strictly on sending branch)
      const stock = {
        ready: { qty: 0, value: 0 },
        repair: { qty: 0, value: 0 },
        reserved: { qty: 0, value: 0 },
        transit: { qty: 0, value: 0 },
        totalQty: 0,
        totalValue: 0
      };
      allDbDevices.forEach((d) => {
        if (!matchesBranchId(d.branchId, branch, d.DefaultLocation)) return;
        const cat = classifyDeviceStockStatus(d);
        if (cat === 'sold') return;
        const val = deviceCostValue(d);
        stock[cat].qty += 1;
        stock[cat].value += val;
        stock.totalQty += 1;
        stock.totalValue += val;
      });

      // 2. Accounts (Cash Drawer separate from Total Wallet!)
      const cashDrawerRupees = fromPaise(branchBalances[branch.id]?.cashBalancePaise || 0);
      const customAll = namedAccounts.filter((a) => matchesBranchId(a.branchId, branch));
      const walletAccounts = customAll.filter((a) => a.accountType !== 'cash_drawer' && a.isActive !== false);
      const usingCustomWalletAccounts = walletAccounts.length > 0;
      const walletTotalRupees = usingCustomWalletAccounts
        ? walletAccounts.reduce((s, a) => s + fromPaise(a.currentBalancePaise || 0), 0)
        : fromPaise(branchBalances[branch.id]?.walletBalancePaise || 0);
      const branchFundsRupees = cashDrawerRupees + walletTotalRupees;

      // 3. Obligations (strict branch isolation, zero duplicates)
      const branchManual = obligations.filter((o) => matchesBranchId(o.branchId, branch));
      const linkedTxnIds = new Set(branchManual.map((o) => o.linkedTxnId).filter(Boolean) as string[]);

      const vendorPayables: UnifiedObligationRow[] = [
        ...branchManual
          .filter((o) => o.kind === 'vendor_payable')
          .map((o) => ({ ...o, source: 'manual' as const })),
        ...transactions
          .filter(
            (t) =>
              matchesBranchId(t.branchId, branch) &&
              (t.type === TransactionType.CUSTOMER_BUY || t.type === TransactionType.DEALER_BUY) &&
              Number(t.dueAmount || 0) > 0.5 &&
              !linkedTxnIds.has(t.id)
          )
          .map((t) => ({
            id: `txn-vp-${t.id}`,
            branchId: branch.id,
            kind: 'vendor_payable' as const,
            partyName: t.partyName || 'Vendor',
            partyPhone: t.partyPhone || '',
            totalAmount: Number(t.amount || 0),
            settledAmount: Number(t.paidAmount || 0),
            pendingAmount: Math.max(0, Number(t.dueAmount || 0)),
            dueDate: t.dueDate || undefined,
            linkedTxnId: t.id,
            linkedInvoiceNo: t.invoiceNumber,
            remarks: `${t.itemTitle}${t.imei ? ` (${String(t.imei).slice(-5)})` : ''}`,
            payments: [],
            createdBy: t.staffName || 'System',
            createdAt: t.timestamp,
            updatedAt: t.timestamp,
            source: 'transaction' as const,
            txnRef: t
          }))
      ].sort((a, b) => (b.pendingAmount > 0 ? 1 : 0) - (a.pendingAmount > 0 ? 1 : 0) || b.updatedAt - a.updatedAt);

      const borrowed: UnifiedObligationRow[] = branchManual
        .filter((o) => o.kind === 'money_borrowed')
        .map((o) => ({ ...o, source: 'manual' as const }))
        .sort((a, b) => (b.pendingAmount > 0 ? 1 : 0) - (a.pendingAmount > 0 ? 1 : 0) || b.updatedAt - a.updatedAt);

      const receivables: UnifiedObligationRow[] = [
        ...branchManual
          .filter((o) => o.kind === 'money_receivable')
          .map((o) => ({ ...o, source: 'manual' as const })),
        ...transactions
          .filter(
            (t) =>
              matchesBranchId(t.branchId, branch) &&
              t.type === TransactionType.PHONE_SALE &&
              Number(t.dueAmount || 0) > 0.5 &&
              !linkedTxnIds.has(t.id)
          )
          .map((t) => ({
            id: `txn-rec-${t.id}`,
            branchId: branch.id,
            kind: 'money_receivable' as const,
            partyName: t.partyName || 'Customer',
            partyPhone: t.partyPhone || '',
            totalAmount: Number(t.amount || 0),
            settledAmount: Number(t.paidAmount || 0),
            pendingAmount: Math.max(0, Number(t.dueAmount || 0)),
            dueDate: t.dueDate || undefined,
            linkedTxnId: t.id,
            linkedInvoiceNo: t.invoiceNumber,
            remarks: `${t.itemTitle}${t.imei ? ` (${String(t.imei).slice(-5)})` : ''}`,
            payments: [],
            createdBy: t.staffName || 'System',
            createdAt: t.timestamp,
            updatedAt: t.timestamp,
            source: 'transaction' as const,
            txnRef: t
          }))
      ].sort((a, b) => (b.pendingAmount > 0 ? 1 : 0) - (a.pendingAmount > 0 ? 1 : 0) || b.updatedAt - a.updatedAt);

      const vendorPendingTotal = vendorPayables.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0);
      const borrowedPendingTotal = borrowed.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0);
      const receivablePendingTotal = receivables.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0);

      map[branch.id] = {
        stock,
        cashDrawerRupees,
        walletAccounts,
        allCustomAccounts: customAll,
        walletTotalRupees,
        usingCustomWalletAccounts,
        branchFundsRupees,
        vendorPayables,
        borrowed,
        receivables,
        vendorPendingTotal,
        borrowedPendingTotal,
        receivablePendingTotal
      };

      gStockQty += stock.totalQty;
      gStockVal += stock.totalValue;
      gCash += cashDrawerRupees;
      gWallet += walletTotalRupees;
      gPurPending += vendorPendingTotal;
      gSalesPending += receivablePendingTotal;
      gBorrowed += borrowedPendingTotal;
    });

    const totalFunds = gCash + gWallet;
    const netLiquid = totalFunds + gSalesPending - gPurPending - gBorrowed;

    return {
      perBranch: map,
      grand: {
        stockQty: gStockQty,
        stockVal: gStockVal,
        cash: gCash,
        wallet: gWallet,
        totalFunds,
        purchasePending: gPurPending,
        salesPending: gSalesPending,
        borrowed: gBorrowed,
        netLiquid
      }
    };
  }, [visibleBranches, allDbDevices, branchBalances, namedAccounts, obligations, transactions]);

  /** Adjust core branch_accounts balance atomically + record ledger entry. */
  const adjustCoreBranchAccount = async (
    branch: Branch,
    accountType: BranchAccountType,
    direction: 'credit' | 'debit',
    amountRupees: number,
    referenceId: string,
    description: string,
    method: string,
    note?: string
  ) => {
    const amtPaise = toPaise(amountRupees);
    if (amtPaise <= 0) throw new Error('Amount must be greater than ₹0.');
    const accountId = makeBranchAccountId(branch.id, accountType);
    const accRef = doc(db, Collections.BRANCH_ACCOUNTS, accountId);
    const ledgerRef = doc(collection(db, Collections.BRANCH_FUND_LEDGER));
    const now = Date.now();
    const actor = currentUser?.name || 'Admin';
    const actorId = currentUser?.id || '';

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(accRef);
      const prevPaise = snap.exists() ? Number((snap.data() as BranchAccount).balancePaise || 0) : 0;
      const prevTransit = snap.exists() ? Number((snap.data() as BranchAccount).inTransitOutPaise || 0) : 0;
      const nextPaise = direction === 'credit' ? prevPaise + amtPaise : prevPaise - amtPaise;
      if (nextPaise < 0) {
        throw new Error(
          `Insufficient ${ACCOUNT_LABELS[accountType]} balance (${formatINR(fromPaise(prevPaise))}) at ${branch.name}.`
        );
      }
      tx.set(
        accRef,
        stripUndefined({
          id: accountId,
          branchId: branch.id,
          accountType,
          accountName: `${branch.name} ${ACCOUNT_LABELS[accountType]}`,
          balancePaise: nextPaise,
          balance: fromPaise(nextPaise),
          inTransitOutPaise: prevTransit,
          updatedAt: now,
          updatedBy: actor
        })
      );
      tx.set(
        ledgerRef,
        stripUndefined({
          id: ledgerRef.id,
          branchId: branch.id,
          accountId,
          accountType,
          transactionType: 'Balance Adjustment',
          direction,
          amountPaise: amtPaise,
          balanceBeforePaise: prevPaise,
          balanceAfterPaise: nextPaise,
          referenceId,
          paymentMethod: method,
          description,
          remarks: note || undefined,
          recordedBy: actor,
          recordedByUserId: actorId,
          timestamp: now
        })
      );
    });
  };

  /** Adjust a named bank/OD/UPI/other account atomically. */
  const adjustNamedAccount = async (
    account: BranchNamedAccount,
    direction: 'credit' | 'debit',
    amountRupees: number
  ) => {
    const amtPaise = toPaise(amountRupees);
    if (amtPaise <= 0) throw new Error('Amount must be greater than ₹0.');
    const ref = doc(db, NAMED_ACCOUNTS_COLLECTION, account.id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Selected account not found.');
      const curr = Number((snap.data() as BranchNamedAccount).currentBalancePaise || 0);
      const next = direction === 'credit' ? curr + amtPaise : curr - amtPaise;
      if (next < 0 && account.accountType !== 'overdraft') {
        throw new Error(`Insufficient balance in ${account.name} (${formatINR(fromPaise(curr))}).`);
      }
      tx.update(ref, {
        currentBalancePaise: next,
        updatedAt: Date.now(),
        updatedBy: currentUser?.name || 'Admin'
      });
    });
  };

  const isTxnPreBaseline = (branchId: string, accountType: BranchAccountType, txnTimestamp: number): boolean => {
    const accId = makeBranchAccountId(branchId, accountType);
    const openingEntries = branchFundLedger.filter(
      (e) => e.accountId === accId && e.transactionType === 'Opening Balance'
    );
    if (openingEntries.length === 0) return false;
    return txnTimestamp <= Math.max(...openingEntries.map((e) => e.timestamp));
  };

  /** Save / Edit named account. */
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accModal) return;
    setAccError('');
    const cleanName = accName.trim();
    if (!cleanName) return setAccError('Enter account display name (e.g. SBI, HDFC).');

    setAccBusy(true);
    try {
      const now = Date.now();
      const balPaise = toPaise(Number(accOpening || 0));
      if (accModal.editing) {
        const next: BranchNamedAccount = stripUndefined({
          ...accModal.editing,
          name: cleanName,
          accountType: accType,
          currentBalancePaise: canSetOpening ? balPaise : accModal.editing.currentBalancePaise,
          accountNumberLast4: accLast4.trim() || undefined,
          ifsc: accIfsc.trim().toUpperCase() || undefined,
          upiId: accUpi.trim() || undefined,
          notes: accNotes.trim() || undefined,
          isActive: accActive,
          updatedAt: now,
          updatedBy: currentUser?.name || 'Admin'
        });
        await setDoc(doc(db, NAMED_ACCOUNTS_COLLECTION, accModal.editing.id), next);
        showToast(`Updated account "${cleanName}"`);
      } else {
        const ref = doc(collection(db, NAMED_ACCOUNTS_COLLECTION));
        const next: BranchNamedAccount = stripUndefined({
          id: ref.id,
          branchId: accModal.branch.id,
          name: cleanName,
          accountType: accType,
          openingBalancePaise: balPaise,
          currentBalancePaise: balPaise,
          accountNumberLast4: accLast4.trim() || undefined,
          ifsc: accIfsc.trim().toUpperCase() || undefined,
          upiId: accUpi.trim() || undefined,
          notes: accNotes.trim() || undefined,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          updatedBy: currentUser?.name || 'Admin'
        });
        await setDoc(ref, next);
        showToast(`Added "${cleanName}" to ${accModal.branch.name}`);
      }
      setAccModal(null);
    } catch (err) {
      setAccError(err instanceof Error ? err.message : 'Failed to save account');
    } finally {
      setAccBusy(false);
    }
  };

  /** Add Borrowed / Manual Payable / Manual Receivable. */
  const handleAddObligation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addObModal) return;
    setObError('');
    const party = obPartyName.trim();
    const total = Number(obTotal || 0);
    const settled = addObModal.kind === 'money_borrowed' ? 0 : Math.min(total, Math.max(0, Number(obSettled || 0)));
    if (!party) return setObError('Enter name.');
    if (!(total > 0)) return setObError('Enter valid amount > ₹0.');

    setObBusy(true);
    try {
      const now = Date.now();
      const bData = perBranch[addObModal.branch.id];
      const chosenNamed = bData?.walletAccounts.find((a) => a.id === obAccountChoice);
      const isCash = obAccountChoice === 'cash_drawer';
      const accTypeCore: BranchAccountType = isCash ? 'cash_drawer' : 'business_wallet';
      const accLabel = chosenNamed ? chosenNamed.name : isCash ? 'Cash Drawer' : 'Business Wallet';
      const recRef = doc(collection(db, OBLIGATIONS_COLLECTION));

      if (addObModal.kind === 'money_borrowed') {
        if (chosenNamed) {
          await adjustNamedAccount(chosenNamed, 'credit', total);
        } else {
          await adjustCoreBranchAccount(
            addObModal.branch,
            accTypeCore,
            'credit',
            total,
            `BRW-${recRef.id.slice(-5).toUpperCase()}`,
            `Money borrowed from ${party} into ${accLabel}`,
            isCash ? 'Cash' : 'Bank Transfer',
            obRemarks.trim() || undefined
          );
        }
      }

      const rec: BranchObligationRecord = stripUndefined({
        id: recRef.id,
        branchId: addObModal.branch.id,
        kind: addObModal.kind,
        partyName: party,
        partyPhone: obPartyPhone.trim() || undefined,
        totalAmount: total,
        settledAmount: settled,
        pendingAmount: Math.max(0, total - settled),
        dueDate: obDueDate ? new Date(`${obDueDate}T23:59:59`).getTime() : undefined,
        receivingAccountType: addObModal.kind === 'money_borrowed' ? accTypeCore : undefined,
        remarks: obRemarks.trim() || undefined,
        payments:
          settled > 0
            ? [
                {
                  id: `pmt-${now}`,
                  amount: settled,
                  accountType: accTypeCore,
                  namedAccountId: chosenNamed?.id,
                  namedAccountName: accLabel,
                  method: isCash ? 'Cash' : 'Bank / UPI',
                  note: 'Initial recorded amount',
                  recordedBy: currentUser?.name || 'Admin',
                  recordedByUserId: currentUser?.id || '',
                  timestamp: now
                }
              ]
            : [],
        createdBy: currentUser?.name || 'Admin',
        createdAt: now,
        updatedAt: now
      });
      await setDoc(recRef, rec);
      showToast(
        addObModal.kind === 'money_borrowed'
          ? `Recorded ${formatINR(total)} borrowed from ${party} → ${accLabel}`
          : addObModal.kind === 'vendor_payable'
            ? `Added vendor payable for ${party}`
            : `Added receivable for ${party}`
      );
      setAddObModal(null);
    } catch (err) {
      setObError(err instanceof Error ? err.message : 'Failed to save record');
    } finally {
      setObBusy(false);
    }
  };

  /** Settle (Pay Vendor / Repay Borrowed / Receive Customer Due). */
  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleModal) return;
    setSettleError('');
    const { branch, row } = settleModal;
    const payAmt = Number(settleAmount || 0);
    if (!(payAmt > 0)) return setSettleError('Enter valid amount > ₹0.');
    if (payAmt > row.pendingAmount + 0.01) {
      return setSettleError(`Amount cannot exceed pending ${formatINR(row.pendingAmount)}.`);
    }

    setSettleBusy(true);
    try {
      const now = Date.now();
      const clampedPay = Math.min(row.pendingAmount, payAmt);
      const direction: 'credit' | 'debit' = row.kind === 'money_receivable' ? 'credit' : 'debit';
      const bData = perBranch[branch.id];
      const chosenNamed = bData?.walletAccounts.find((a) => a.id === settleAccountChoice);
      const isCash = settleAccountChoice === 'cash_drawer';
      const accTypeCore: BranchAccountType = isCash ? 'cash_drawer' : 'business_wallet';
      const accLabel = chosenNamed ? chosenNamed.name : isCash ? 'Cash Drawer' : 'Business Wallet';
      const pmt: BranchObligationPayment = {
        id: `pmt-${now}`,
        amount: clampedPay,
        accountType: accTypeCore,
        namedAccountId: chosenNamed?.id,
        namedAccountName: accLabel,
        method: settleMethod,
        note: settleNote.trim() || undefined,
        recordedBy: currentUser?.name || 'Admin',
        recordedByUserId: currentUser?.id || '',
        timestamp: now
      };

      if (row.source === 'transaction' && row.txnRef) {
        const txn = row.txnRef;
        const nextPaid = Number(txn.paidAmount || 0) + clampedPay;
        const nextDue = Math.max(0, Number(txn.amount || 0) - nextPaid);
        const nextStatus = nextDue <= 0.5 ? PaymentStatus.PAID : PaymentStatus.PARTIAL;
        if (chosenNamed) {
          await adjustNamedAccount(chosenNamed, direction, clampedPay);
        } else if (isTxnPreBaseline(branch.id, accTypeCore, txn.timestamp)) {
          await adjustCoreBranchAccount(
            branch,
            accTypeCore,
            direction,
            clampedPay,
            txn.invoiceNumber || txn.id.slice(-6),
            `${row.kind === 'vendor_payable' ? 'Vendor payment' : 'Receipt'} — ${row.partyName} (${txn.invoiceNumber || ''})`,
            settleMethod,
            settleNote.trim() || undefined
          );
        }
        await runTransaction(db, async (tx) => {
          tx.update(doc(db, Collections.TRANSACTIONS, txn.id), {
            paidAmount: nextPaid,
            dueAmount: nextDue,
            ...(chosenNamed
              ? {}
              : {
                  cashAmount: Number(txn.cashAmount || 0) + (isCash ? clampedPay : 0),
                  upiAmount: Number(txn.upiAmount || 0) + (!isCash ? clampedPay : 0)
                }),
            paymentStatus: nextStatus
          });
        });

        const linkedRef = doc(db, OBLIGATIONS_COLLECTION, `linked-${txn.id}`);
        const existingLinked = obligations.find((o) => o.id === `linked-${txn.id}`);
        await setDoc(
          linkedRef,
          stripUndefined({
            id: linkedRef.id,
            branchId: branch.id,
            kind: row.kind,
            partyName: row.partyName,
            partyPhone: row.partyPhone,
            totalAmount: Number(txn.amount || 0),
            settledAmount: nextPaid,
            pendingAmount: nextDue,
            dueDate: txn.dueDate || undefined,
            linkedTxnId: txn.id,
            linkedInvoiceNo: txn.invoiceNumber,
            remarks: row.remarks,
            payments: [...(existingLinked?.payments || []), pmt],
            createdBy: existingLinked?.createdBy || txn.staffName || 'System',
            createdAt: existingLinked?.createdAt || txn.timestamp,
            updatedAt: now
          })
        );
      } else {
        if (chosenNamed) {
          await adjustNamedAccount(chosenNamed, direction, clampedPay);
        } else {
          await adjustCoreBranchAccount(
            branch,
            accTypeCore,
            direction,
            clampedPay,
            row.linkedInvoiceNo || row.id.slice(-6).toUpperCase(),
            `${row.kind === 'money_borrowed' ? 'Repayment' : row.kind === 'vendor_payable' ? 'Vendor payment' : 'Receipt'} — ${row.partyName}`,
            settleMethod,
            settleNote.trim() || undefined
          );
        }
        const nextSettled = row.settledAmount + clampedPay;
        await setDoc(
          doc(db, OBLIGATIONS_COLLECTION, row.id),
          stripUndefined({
            id: row.id,
            branchId: branch.id,
            kind: row.kind,
            partyName: row.partyName,
            partyPhone: row.partyPhone,
            totalAmount: row.totalAmount,
            settledAmount: nextSettled,
            pendingAmount: Math.max(0, row.totalAmount - nextSettled),
            dueDate: row.dueDate,
            receivingAccountType: row.receivingAccountType,
            linkedTxnId: row.linkedTxnId,
            linkedInvoiceNo: row.linkedInvoiceNo,
            remarks: row.remarks,
            payments: [...(row.payments || []), pmt],
            createdBy: row.createdBy,
            createdAt: row.createdAt,
            updatedAt: now
          })
        );
      }

      showToast(
        row.kind === 'vendor_payable'
          ? `Paid ${formatINR(clampedPay)} to ${row.partyName} from ${accLabel}`
          : row.kind === 'money_borrowed'
            ? `Repaid ${formatINR(clampedPay)} to ${row.partyName} from ${accLabel}`
            : `Received ${formatINR(clampedPay)} from ${row.partyName} into ${accLabel}`
      );
      setSettleModal(null);
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : 'Transaction failed');
    } finally {
      setSettleBusy(false);
    }
  };

  /** Internal same-branch transfer between Cash Drawer and custom bank accounts. */
  const handleInternalTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!xferModal) return;
    setXferError('');
    const amt = Number(xferAmt || 0);
    if (!(amt > 0)) return setXferError('Enter valid amount > ₹0.');
    if (!xferFrom || !xferTo || xferFrom === xferTo) return setXferError('Select two different accounts.');

    setXferBusy(true);
    try {
      const bData = perBranch[xferModal.branch.id];
      const fromNamed = bData?.walletAccounts.find((a) => a.id === xferFrom);
      const toNamed = bData?.walletAccounts.find((a) => a.id === xferTo);
      const fromLabel = fromNamed?.name || 'Cash Drawer';
      const toLabel = toNamed?.name || 'Cash Drawer';
      const refCode = `INT-${Date.now().toString().slice(-5)}`;

      if (fromNamed) {
        await adjustNamedAccount(fromNamed, 'debit', amt);
      } else {
        await adjustCoreBranchAccount(
          xferModal.branch,
          'cash_drawer',
          'debit',
          amt,
          refCode,
          `Internal transfer: ${fromLabel} → ${toLabel}`,
          'Internal Transfer',
          xferNote.trim() || undefined
        );
      }
      if (toNamed) {
        await adjustNamedAccount(toNamed, 'credit', amt);
      } else {
        await adjustCoreBranchAccount(
          xferModal.branch,
          'cash_drawer',
          'credit',
          amt,
          refCode,
          `Internal transfer: ${fromLabel} → ${toLabel}`,
          'Internal Transfer',
          xferNote.trim() || undefined
        );
      }
      showToast(`Transferred ${formatINR(amt)} from ${fromLabel} to ${toLabel}`);
      setXferModal(null);
    } catch (err) {
      setXferError(err instanceof Error ? err.message : 'Transfer failed');
    } finally {
      setXferBusy(false);
    }
  };

  const openAddAccountModal = (branch: Branch, editing?: BranchNamedAccount) => {
    setAccModal({ branch, editing });
    setAccName(editing?.name || '');
    setAccType(editing?.accountType || 'bank');
    setAccOpening(editing ? String(fromPaise(editing.currentBalancePaise)) : '0');
    setAccLast4(editing?.accountNumberLast4 || '');
    setAccIfsc(editing?.ifsc || '');
    setAccUpi(editing?.upiId || '');
    setAccNotes(editing?.notes || '');
    setAccActive(editing ? editing.isActive !== false : true);
    setAccError('');
  };

  const openSettle = (branch: Branch, row: UnifiedObligationRow) => {
    setSettleModal({ branch, row });
    setSettleAmount(String(Math.round(row.pendingAmount * 100) / 100));
    setSettleAccountChoice('cash_drawer');
    setSettleMethod('Cash');
    setSettleNote('');
    setSettleError('');
  };

  const openAddOb = (branch: Branch, kind: BranchObligationKind) => {
    setAddObModal({ branch, kind });
    setObPartyName('');
    setObPartyPhone('');
    setObTotal('');
    setObSettled('0');
    setObDueDate('');
    setObAccountChoice('cash_drawer');
    setObRemarks('');
    setObError('');
  };

  const getBranchAccountOptions = (branch: Branch) => {
    const bData = perBranch[branch.id];
    const list: { value: string; label: string; balance: number }[] = [
      { value: 'cash_drawer', label: 'Cash Drawer', balance: bData?.cashDrawerRupees || 0 }
    ];
    if (bData?.usingCustomWalletAccounts) {
      bData.walletAccounts.forEach((a) =>
        list.push({ value: a.id, label: a.name, balance: fromPaise(a.currentBalancePaise) })
      );
    } else {
      list.push({
        value: 'wallet_default',
        label: 'Business Wallet / Bank',
        balance: bData?.walletTotalRupees || 0
      });
    }
    return list;
  };

  const accountTypeIcon = (type: NamedAccountType) => {
    if (type === 'cash_drawer') return <Wallet className="h-3.5 w-3.5 text-[#404040]" />;
    if (type === 'overdraft') return <CreditCard className="h-3.5 w-3.5 text-[#404040]" />;
    return <Landmark className="h-3.5 w-3.5 text-[#404040]" />;
  };

  return (
    <div className="space-y-3.5">
      {/* ================= 1. GRAND TOTAL OVERVIEW — Single Black Horizontal Card ================= */}
      <div className="grid grid-cols-2 items-center rounded-[14px] bg-[#151515] px-4 py-3 text-white sm:grid-cols-3 lg:grid-cols-[1.2fr_1fr_1fr_1fr_1fr]">
        <div className="col-span-2 flex items-center gap-3 pb-2.5 sm:col-span-3 lg:col-span-1 lg:pb-0 lg:pr-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
            <BarChart3 className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight">Grand Total Overview</p>
            <p className="text-[11px] text-white/65">All Branches Combined</p>
          </div>
        </div>

        <div className="border-t border-white/15 pt-2 pr-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-white/70">
            <Box className="h-3.5 w-3.5" /> Total Stock Value
          </p>
          <p className="mt-0.5 text-lg font-extrabold leading-tight tabular-nums">{formatINR(grand.stockVal)}</p>
          <p className="text-[10.5px] text-white/60 tabular-nums">{grand.stockQty} Units</p>
        </div>

        <div className="border-t border-white/15 pt-2 pl-3 sm:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-white/70">
            <Wallet className="h-3.5 w-3.5" /> Total Cash
          </p>
          <p className={`mt-0.5 text-lg font-extrabold leading-tight tabular-nums ${grand.cash < 0 ? 'text-[#FCA5A5]' : 'text-white'}`}>
            {formatINR(grand.cash)}
          </p>
        </div>

        <div className="border-t border-white/15 pt-2 pr-3 sm:border-l sm:pl-3 lg:border-t-0 lg:pl-4 lg:pt-0">
          <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-white/70">
            <Landmark className="h-3.5 w-3.5" /> Total Wallet
          </p>
          <p className={`mt-0.5 text-lg font-extrabold leading-tight tabular-nums ${grand.wallet < 0 ? 'text-[#FCA5A5]' : 'text-white'}`}>
            {formatINR(grand.wallet)}
          </p>
        </div>

        <div className="border-t border-white/15 pt-2 pl-3 sm:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-white/70">
            <Coins className="h-3.5 w-3.5" /> Total Funds
          </p>
          <p className={`mt-0.5 text-lg font-extrabold leading-tight tabular-nums ${grand.totalFunds < 0 ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'}`}>
            {formatINR(grand.totalFunds)}
          </p>
        </div>
      </div>

      {/* ================= 2. FOUR FINANCIAL SUMMARY CARDS ================= */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-3 rounded-[12px] border border-[#E5E5E5] bg-[#F4F4F4] px-3.5 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[#E5E5E5] text-[#171717]">
            <ShoppingCart className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-bold text-[#171717]">
              Purchase Pending <span className="font-normal text-[#6B6B6B]">(To Be Paid)</span>
            </p>
            <p className="mt-0.5 text-lg font-extrabold leading-tight text-[#DC2626] tabular-nums">
              {formatINR(grand.purchasePending)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-[12px] border border-[#E5E5E5] bg-[#F4F4F4] px-3.5 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[#E5E5E5] text-[#171717]">
            <Tag className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-bold text-[#171717]">
              Sales Pending <span className="font-normal text-[#6B6B6B]">(To Be Received)</span>
            </p>
            <p className="mt-0.5 text-lg font-extrabold leading-tight text-[#269447] tabular-nums">
              {formatINR(grand.salesPending)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-[12px] border border-[#E5E5E5] bg-[#F4F4F4] px-3.5 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[#E5E5E5] text-[#171717]">
            <Users className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-bold text-[#171717]">
              Money Borrowed <span className="font-normal text-[#6B6B6B]">(Outstanding)</span>
            </p>
            <p className="mt-0.5 text-lg font-extrabold leading-tight text-[#DC2626] tabular-nums">
              {formatINR(grand.borrowed)}
            </p>
          </div>
        </div>

        <div
          className="flex items-center gap-3 rounded-[12px] border border-[#E5E5E5] bg-[#F4F4F4] px-3.5 py-3"
          title="Net Liquid Position = Total Cash + Total Wallet + Sales Pending − Purchase Pending − Money Borrowed (stock value excluded)"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[#E5E5E5] text-[#171717]">
            <Scale className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-bold text-[#171717]">Net Liquid Position</p>
            <p className={`mt-0.5 text-lg font-extrabold leading-tight tabular-nums ${grand.netLiquid < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
              {formatINR(grand.netLiquid)}
            </p>
          </div>
        </div>
      </div>

      {/* ================= 3. BRANCH-WISE DASHBOARD CARDS (2 Columns on Desktop) ================= */}
      {visibleBranches.length === 0 ? (
        <div className="rounded-[14px] border border-[#E5E5E5] bg-white p-8 text-center text-xs text-[#6B6B6B]">
          No authorized branches available.
        </div>
      ) : (
        <div className={`grid grid-cols-1 gap-4 ${visibleBranches.length > 1 ? 'xl:grid-cols-2' : ''}`}>
          {visibleBranches.map((branch, idx) => {
            const bData = perBranch[branch.id];
            if (!bData) return null;
            const activeTab = getBranchTab(branch.id);
            const branchNum = `Branch ${String(idx + 1).padStart(2, '0')}`;
            const isActive = branch.isActive !== false;
            const tabItems: { key: BranchSubTab; label: string }[] = [
              { key: 'stock', label: 'Stock Summary' },
              { key: 'accounts', label: 'Accounts' },
              { key: 'purchase_pending', label: 'Purchase Pending' },
              { key: 'sales_pending', label: 'Sales Pending' },
              { key: 'borrowed', label: 'Money Borrowed' }
            ];

            return (
              <div
                key={branch.id}
                className="flex min-w-0 flex-col space-y-2.5 rounded-[14px] border border-[#E5E5E5] bg-white p-3"
              >
                {/* Branch Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#151515] text-white">
                      <Store className="h-4 w-4" />
                    </span>
                    <h2 className="truncate text-[15px] font-extrabold text-[#171717]">{branch.name}</h2>
                    <span className="shrink-0 rounded-full border border-[#E5E5E5] bg-[#F4F4F4] px-2 py-0.5 text-[10px] font-semibold text-[#525252]">
                      {branchNum}
                    </span>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                      isActive ? 'bg-[#DCF2E4] text-[#269447]' : 'bg-[#EAEAEA] text-[#6B6B6B]'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-[#269447]' : 'bg-[#6B6B6B]'}`} />
                    {isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {/* Branch Quick Summary Bar */}
                <div className="grid grid-cols-2 divide-y divide-[#E5E5E5] rounded-[10px] border border-[#E5E5E5] bg-[#F4F4F4] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="px-2.5 py-2 text-center">
                    <p className="flex items-center justify-center gap-1 text-[10px] font-semibold text-[#6B6B6B]">
                      <Box className="h-3 w-3" /> Stock
                    </p>
                    <p className="text-sm font-extrabold text-[#171717] tabular-nums">{bData.stock.totalQty}</p>
                  </div>
                  <div className="px-2.5 py-2 text-center">
                    <p className="flex items-center justify-center gap-1 text-[10px] font-semibold text-[#6B6B6B]">
                      <Wallet className="h-3 w-3" /> Cash Drawer
                    </p>
                    <p className={`text-sm font-extrabold tabular-nums ${bData.cashDrawerRupees < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
                      {formatINR(bData.cashDrawerRupees)}
                    </p>
                  </div>
                  <div className="px-2.5 py-2 text-center">
                    <p className="flex items-center justify-center gap-1 text-[10px] font-semibold text-[#6B6B6B]">
                      <Landmark className="h-3 w-3" /> Wallet
                    </p>
                    <p className={`text-sm font-extrabold tabular-nums ${bData.walletTotalRupees < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
                      {formatINR(bData.walletTotalRupees)}
                    </p>
                  </div>
                  <div className="px-2.5 py-2 text-center">
                    <p className="text-[10px] font-semibold text-[#6B6B6B]">Branch Funds</p>
                    <p className={`text-sm font-extrabold tabular-nums ${bData.branchFundsRupees < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
                      {formatINR(bData.branchFundsRupees)}
                    </p>
                  </div>
                </div>

                {/* Branch Navigation Tabs */}
                <div className="flex gap-1 overflow-x-auto pb-0.5">
                  {tabItems.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setBranchTab(branch.id, t.key)}
                      className={`min-h-0 shrink-0 rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold transition ${
                        activeTab === t.key
                          ? 'bg-[#151515] text-white'
                          : 'bg-[#F0F0F0] text-[#404040] hover:bg-[#E2E2E2]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Tab Body */}
                {activeTab === 'stock' && (
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[1.08fr_0.92fr]">
                    {/* LEFT: Stock Summary Table */}
                    <div className="overflow-hidden rounded-[10px] border border-[#E5E5E5]">
                      <table className="w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-[#E5E5E5] bg-[#F4F4F4] text-[10.5px] font-bold text-[#171717]">
                            <th className="px-2.5 py-1.5 text-left">Status</th>
                            <th className="px-2 py-1.5 text-right">Quantity</th>
                            <th className="px-2.5 py-1.5 text-right">Value (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(
                            [
                              ['Ready to Sell', bData.stock.ready],
                              ['Under Repair', bData.stock.repair],
                              ['Reserved', bData.stock.reserved],
                              ['Stock in Transit', bData.stock.transit]
                            ] as const
                          ).map(([label, row]) => (
                            <tr key={label} className="border-b border-[#ECECEC]">
                              <td className="px-2.5 py-1.5 text-[#171717]">{label}</td>
                              <td className="px-2 py-1.5 text-right font-medium tabular-nums">{row.qty}</td>
                              <td className="px-2.5 py-1.5 text-right font-medium tabular-nums">
                                {formatCompactINRNoSymbol(row.value)}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-[#E5E5E5] font-extrabold text-[#171717]">
                            <td className="px-2.5 py-1.5">Total Stock</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{bData.stock.totalQty}</td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">
                              {formatCompactINRNoSymbol(bData.stock.totalValue)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* RIGHT: Account Balances Table */}
                    <div className="flex flex-col overflow-hidden rounded-[10px] border border-[#E5E5E5]">
                      <div className="flex items-center justify-between gap-2 border-b border-[#E5E5E5] bg-[#F4F4F4] px-2.5 py-1">
                        <span className="text-[10.5px] font-bold text-[#171717]">Account Balances</span>
                        {canManageAccounts && (
                          <button
                            type="button"
                            onClick={() => openAddAccountModal(branch)}
                            className="inline-flex min-h-0 items-center gap-0.5 rounded-full bg-[#151515] px-2 py-0.5 text-[9.5px] font-bold text-white hover:bg-[#333]"
                          >
                            <Plus className="h-2.5 w-2.5" /> Add A/c
                          </button>
                        )}
                      </div>
                      <table className="w-full flex-1 border-collapse text-[11px]">
                        <tbody>
                          <tr className="border-b border-[#ECECEC]">
                            <td className="flex items-center gap-1.5 px-2.5 py-1.5 text-[#171717]">
                              <Wallet className="h-3 w-3 text-[#404040]" /> Cash Drawer
                            </td>
                            <td className={`px-2.5 py-1.5 text-right font-semibold tabular-nums ${bData.cashDrawerRupees < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
                              {formatINR(bData.cashDrawerRupees)}
                            </td>
                          </tr>
                          {bData.usingCustomWalletAccounts ? (
                            bData.walletAccounts.map((acc) => (
                              <tr
                                key={acc.id}
                                onClick={() => canManageAccounts && openAddAccountModal(branch, acc)}
                                className={`border-b border-[#ECECEC] ${canManageAccounts ? 'cursor-pointer hover:bg-[#F7F7F7]' : ''}`}
                              >
                                <td className="flex items-center gap-1.5 px-2.5 py-1.5 text-[#171717]">
                                  {accountTypeIcon(acc.accountType)}
                                  <span className="truncate">{acc.name}</span>
                                </td>
                                <td className={`px-2.5 py-1.5 text-right font-semibold tabular-nums ${acc.currentBalancePaise < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
                                  {formatINR(fromPaise(acc.currentBalancePaise))}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr className="border-b border-[#ECECEC]">
                              <td className="flex items-center gap-1.5 px-2.5 py-1.5 text-[#525252]">
                                <Landmark className="h-3 w-3" /> Bank / UPI Wallet
                              </td>
                              <td className={`px-2.5 py-1.5 text-right font-semibold tabular-nums ${bData.walletTotalRupees < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
                                {formatINR(bData.walletTotalRupees)}
                              </td>
                            </tr>
                          )}
                          <tr className="bg-[#E5E5E5] font-extrabold text-[#171717]">
                            <td className="px-2.5 py-1.5">Total Wallet</td>
                            <td className={`px-2.5 py-1.5 text-right tabular-nums ${bData.walletTotalRupees < 0 ? 'text-[#DC2626]' : 'text-[#171717]'}`}>
                              {formatINR(bData.walletTotalRupees)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeTab === 'accounts' && (
                  <div className="space-y-2 rounded-[10px] border border-[#E5E5E5] p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-[#171717]">Branch Accounts ({bData.allCustomAccounts.length + 1})</p>
                      {canManageAccounts && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setXferModal({ branch });
                              setXferFrom('cash_drawer');
                              setXferTo(bData.walletAccounts[0]?.id || '');
                              setXferAmt('');
                              setXferNote('');
                              setXferError('');
                            }}
                            className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[10.5px] font-semibold"
                          >
                            <ArrowLeftRight className="h-3 w-3" /> Transfer
                          </button>
                          <button
                            type="button"
                            onClick={onOpenBranchTransferTab}
                            className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[10.5px] font-semibold"
                          >
                            Branch Transfer
                          </button>
                          <button
                            type="button"
                            onClick={() => openAddAccountModal(branch)}
                            className="inline-flex min-h-0 items-center gap-1 rounded-full bg-[#151515] px-2.5 py-1 text-[10.5px] font-bold text-white"
                          >
                            <Plus className="h-3 w-3" /> Add A/c
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-[#E5E5E5] bg-[#F4F4F4] text-[#525252]">
                            <th className="px-2.5 py-1.5 text-left">Account</th>
                            <th className="px-2 py-1.5 text-left">Type</th>
                            <th className="px-2 py-1.5 text-right">Balance</th>
                            <th className="px-2 py-1.5 text-center">Status</th>
                            {canManageAccounts && <th className="px-2 py-1.5 text-right">Action</th>}
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-[#ECECEC]">
                            <td className="px-2.5 py-1.5 font-semibold">Cash Drawer</td>
                            <td className="px-2 py-1.5 text-[#6B6B6B]">Cash Drawer</td>
                            <td className="px-2 py-1.5 text-right font-bold tabular-nums">{formatINR(bData.cashDrawerRupees)}</td>
                            <td className="px-2 py-1.5 text-center"><span className="rounded-full bg-[#DCF2E4] px-2 py-0.5 text-[9.5px] font-bold text-[#269447]">Active</span></td>
                            {canManageAccounts && <td className="px-2 py-1.5 text-right text-[10px] text-[#6B6B6B]">Primary</td>}
                          </tr>
                          {bData.allCustomAccounts.map((acc) => (
                            <tr key={acc.id} className="border-b border-[#ECECEC]">
                              <td className="px-2.5 py-1.5 font-semibold">
                                {acc.name}
                                {acc.accountNumberLast4 ? <span className="ml-1 font-mono text-[10px] text-[#6B6B6B]">••{acc.accountNumberLast4}</span> : null}
                              </td>
                              <td className="px-2 py-1.5 text-[#6B6B6B]">{NAMED_ACCOUNT_TYPE_LABELS[acc.accountType]}</td>
                              <td className={`px-2 py-1.5 text-right font-bold tabular-nums ${acc.currentBalancePaise < 0 ? 'text-[#DC2626]' : ''}`}>
                                {formatINR(fromPaise(acc.currentBalancePaise))}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${acc.isActive !== false ? 'bg-[#DCF2E4] text-[#269447]' : 'bg-[#EAEAEA] text-[#6B6B6B]'}`}>
                                  {acc.isActive !== false ? 'Active' : 'Inactive'}
                                </span>
                              </td>
                              {canManageAccounts && (
                                <td className="px-2 py-1.5 text-right">
                                  <button type="button" onClick={() => openAddAccountModal(branch, acc)} className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-white px-2 py-0.5 text-[10px] font-semibold">
                                    <Pencil className="h-2.5 w-2.5" /> Edit
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {(activeTab === 'purchase_pending' || activeTab === 'sales_pending' || activeTab === 'borrowed') && (() => {
                  const kind: BranchObligationKind =
                    activeTab === 'purchase_pending'
                      ? 'vendor_payable'
                      : activeTab === 'sales_pending'
                        ? 'money_receivable'
                        : 'money_borrowed';
                  const list =
                    kind === 'vendor_payable'
                      ? bData.vendorPayables
                      : kind === 'money_receivable'
                        ? bData.receivables
                        : bData.borrowed;
                  const actLabel = kind === 'vendor_payable' ? 'Pay' : kind === 'money_borrowed' ? 'Repay' : 'Receive';

                  return (
                    <div className="space-y-2 rounded-[10px] border border-[#E5E5E5] p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-[#171717]">
                          {kind === 'vendor_payable' ? 'Purchase Pending Register' : kind === 'money_receivable' ? 'Sales Pending Register' : 'Money Borrowed Register'} ({list.length})
                        </p>
                        {canManageAccounts && (
                          <button type="button" onClick={() => openAddOb(branch, kind)} className="inline-flex min-h-0 items-center gap-1 rounded-full bg-[#151515] px-2.5 py-1 text-[10.5px] font-bold text-white">
                            <Plus className="h-3 w-3" /> {kind === 'money_borrowed' ? 'Borrow' : 'Add'}
                          </button>
                        )}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[11px]">
                          <thead>
                            <tr className="border-b border-[#E5E5E5] bg-[#F4F4F4] text-[#525252]">
                              <th className="px-2 py-1.5 text-left">Party</th>
                              <th className="px-2 py-1.5 text-right">Total</th>
                              <th className="px-2 py-1.5 text-right">Settled</th>
                              <th className="px-2 py-1.5 text-right">Pending</th>
                              <th className="px-2 py-1.5 text-center">Status</th>
                              <th className="px-2 py-1.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-3 py-6 text-center text-[#6B6B6B]">
                                  No records found for {branch.name}.
                                </td>
                              </tr>
                            ) : (
                              list.map((r) => {
                                const st = getDuePill(r.pendingAmount, r.settledAmount, r.totalAmount, r.dueDate);
                                const isExp = expandedRowId === r.id;
                                return (
                                  <React.Fragment key={r.id}>
                                    <tr className="border-b border-[#ECECEC]">
                                      <td className="px-2 py-1.5">
                                        <p className="font-semibold text-[#171717]">{r.partyName}</p>
                                        {(r.linkedInvoiceNo || r.dueDate) && (
                                          <p className="text-[9.5px] text-[#6B6B6B]">
                                            {[r.linkedInvoiceNo, r.dueDate ? `Due ${formatDate(r.dueDate)}` : ''].filter(Boolean).join(' · ')}
                                          </p>
                                        )}
                                      </td>
                                      <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(r.totalAmount)}</td>
                                      <td className="px-2 py-1.5 text-right tabular-nums text-[#6B6B6B]">{formatINR(r.settledAmount)}</td>
                                      <td className={`px-2 py-1.5 text-right font-bold tabular-nums ${kind === 'money_receivable' ? 'text-[#269447]' : 'text-[#DC2626]'}`}>
                                        {formatINR(r.pendingAmount)}
                                      </td>
                                      <td className="px-2 py-1.5 text-center">
                                        <span className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${st.cls}`}>{st.label}</span>
                                      </td>
                                      <td className="px-2 py-1.5 text-right whitespace-nowrap">
                                        <div className="inline-flex items-center gap-1">
                                          {r.payments?.length > 0 && (
                                            <button type="button" onClick={() => setExpandedRowId(isExp ? null : r.id)} className="min-h-0 rounded-full border px-2 py-0.5 text-[9.5px] font-semibold">
                                              {isExp ? 'Hide' : `Log(${r.payments.length})`}
                                            </button>
                                          )}
                                          {r.pendingAmount > 0.5 && canManageAccounts && (
                                            <button type="button" onClick={() => openSettle(branch, r)} className="min-h-0 rounded-full bg-[#151515] px-2.5 py-0.5 text-[9.5px] font-bold text-white">
                                              {actLabel}
                                            </button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                    {isExp && (
                                      <tr className="bg-[#FAFAFA]">
                                        <td colSpan={6} className="px-3 py-2 space-y-1">
                                          {r.payments.map((p) => (
                                            <div key={p.id} className="flex justify-between gap-2 text-[10px]">
                                              <span><strong>{formatINR(p.amount)}</strong> · {p.namedAccountName || ACCOUNT_LABELS[p.accountType]} ({p.method}){p.note ? ` · ${p.note}` : ''}</span>
                                              <span className="text-[#6B6B6B]">{p.recordedBy} · {formatDate(p.timestamp)}</span>
                                            </div>
                                          ))}
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}

                {/* Full-Width Black Total Branch Funds Bar */}
                <div className="flex items-center justify-between rounded-[10px] bg-[#151515] px-3.5 py-2 text-white">
                  <span className="flex items-center gap-2 text-xs font-bold">
                    <ArrowLeftRight className="h-3.5 w-3.5" /> Total Branch Funds
                  </span>
                  <span className={`text-base font-extrabold tabular-nums ${bData.branchFundsRupees < 0 ? 'text-[#FCA5A5]' : 'text-white'}`}>
                    {formatINR(bData.branchFundsRupees)}
                  </span>
                </div>

                {/* THREE COMPACT TABLES SIDE BY SIDE INSIDE THIS BRANCH CARD */}
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                  {/* 1. To Be Paid to Vendor */}
                  <div className="flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-[#E5E5E5] bg-white">
                    <div className="bg-[#151515] px-2.5 py-1.5 text-white">
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex min-w-0 items-center gap-1 truncate text-[10px] font-bold">
                          <Receipt className="h-3 w-3 shrink-0" /> To Be Paid to Vendor
                        </span>
                        <button
                          type="button"
                          onClick={() => setBranchTab(branch.id, 'purchase_pending')}
                          className="min-h-0 shrink-0 text-[9px] font-semibold text-white/80 hover:text-white"
                        >
                          View All →
                        </button>
                      </div>
                      <p className="mt-0.5 text-right text-xs font-extrabold text-[#FCA5A5] tabular-nums">
                        {formatINR(bData.vendorPendingTotal)}
                      </p>
                    </div>
                    <div className="flex-1 p-2 space-y-1.5">
                      {bData.vendorPayables.filter((r) => r.pendingAmount > 0.5).slice(0, 3).length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-3 text-center text-[10px] text-[#6B6B6B]">
                          <CheckCircle2 className="mb-1 h-4 w-4 text-[#9CA3AF]" />
                          No pending records
                        </div>
                      ) : (
                        bData.vendorPayables
                          .filter((r) => r.pendingAmount > 0.5)
                          .slice(0, 3)
                          .map((r) => (
                            <div key={r.id} className="space-y-1 border-b border-[#EFEFEF] pb-1.5 last:border-b-0 last:pb-0">
                              <div className="flex items-center justify-between gap-1 text-[10.5px]">
                                <span className="truncate font-semibold text-[#171717]" title={r.partyName}>{r.partyName}</span>
                                <span className="shrink-0 font-bold text-[#171717] tabular-nums">{formatINR(r.pendingAmount)}</span>
                              </div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[9.5px] text-[#6B6B6B]">
                                  {r.dueDate ? formatDate(r.dueDate) : 'Pending'}
                                </span>
                                {canManageAccounts && (
                                  <button
                                    type="button"
                                    onClick={() => openSettle(branch, r)}
                                    className="min-h-0 rounded-full bg-[#151515] px-2.5 py-0.5 text-[9.5px] font-bold text-white hover:bg-[#333]"
                                  >
                                    Pay
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </div>

                  {/* 2. Money Borrowed */}
                  <div className="flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-[#E5E5E5] bg-white">
                    <div className="bg-[#151515] px-2.5 py-1.5 text-white">
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex min-w-0 items-center gap-1 truncate text-[10px] font-bold">
                          <Users className="h-3 w-3 shrink-0" /> Money Borrowed
                        </span>
                        <button
                          type="button"
                          onClick={() => setBranchTab(branch.id, 'borrowed')}
                          className="min-h-0 shrink-0 text-[9px] font-semibold text-white/80 hover:text-white"
                        >
                          View All →
                        </button>
                      </div>
                      <p className="mt-0.5 text-right text-xs font-extrabold text-[#FCA5A5] tabular-nums">
                        {formatINR(bData.borrowedPendingTotal)}
                      </p>
                    </div>
                    <div className="flex-1 p-2 space-y-1.5">
                      {bData.borrowed.filter((r) => r.pendingAmount > 0.5).slice(0, 3).length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-3 text-center text-[10px] text-[#6B6B6B]">
                          <CheckCircle2 className="mb-1 h-4 w-4 text-[#9CA3AF]" />
                          No pending records
                        </div>
                      ) : (
                        bData.borrowed
                          .filter((r) => r.pendingAmount > 0.5)
                          .slice(0, 3)
                          .map((r) => (
                            <div key={r.id} className="space-y-1 border-b border-[#EFEFEF] pb-1.5 last:border-b-0 last:pb-0">
                              <div className="flex items-center justify-between gap-1 text-[10.5px]">
                                <span className="truncate font-semibold text-[#171717]" title={r.partyName}>{r.partyName}</span>
                                <span className="shrink-0 font-bold text-[#171717] tabular-nums">{formatINR(r.pendingAmount)}</span>
                              </div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[9.5px] font-bold text-[#EAB308]">Pending</span>
                                {canManageAccounts && (
                                  <button
                                    type="button"
                                    onClick={() => openSettle(branch, r)}
                                    className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F4F4F4] px-2 py-0.5 text-[9px] font-bold text-[#171717] hover:bg-[#151515] hover:text-white"
                                  >
                                    Repay
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </div>

                  {/* 3. Money to Be Received */}
                  <div className="flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-[#E5E5E5] bg-white">
                    <div className="bg-[#151515] px-2.5 py-1.5 text-white">
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex min-w-0 items-center gap-1 truncate text-[10px] font-bold">
                          <FileText className="h-3 w-3 shrink-0" /> Money to Be Received
                        </span>
                        <button
                          type="button"
                          onClick={() => setBranchTab(branch.id, 'sales_pending')}
                          className="min-h-0 shrink-0 text-[9px] font-semibold text-white/80 hover:text-white"
                        >
                          View All →
                        </button>
                      </div>
                      <p className="mt-0.5 text-right text-xs font-extrabold text-[#4ADE80] tabular-nums">
                        {formatINR(bData.receivablePendingTotal)}
                      </p>
                    </div>
                    <div className="flex-1 p-2 space-y-1.5">
                      {bData.receivables.filter((r) => r.pendingAmount > 0.5).slice(0, 3).length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-3 text-center text-[10px] text-[#6B6B6B]">
                          <CheckCircle2 className="mb-1 h-4 w-4 text-[#9CA3AF]" />
                          No pending records
                        </div>
                      ) : (
                        bData.receivables
                          .filter((r) => r.pendingAmount > 0.5)
                          .slice(0, 3)
                          .map((r) => (
                            <div key={r.id} className="space-y-1 border-b border-[#EFEFEF] pb-1.5 last:border-b-0 last:pb-0">
                              <div className="flex items-center justify-between gap-1 text-[10.5px]">
                                <span className="truncate font-semibold text-[#171717]" title={r.partyName}>{r.partyName}</span>
                                <span className="shrink-0 font-bold text-[#171717] tabular-nums">{formatINR(r.pendingAmount)}</span>
                              </div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[9.5px] font-bold text-[#269447]">Pending</span>
                                {canManageAccounts && (
                                  <button
                                    type="button"
                                    onClick={() => openSettle(branch, r)}
                                    className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F4F4F4] px-2 py-0.5 text-[9px] font-bold text-[#171717] hover:bg-[#151515] hover:text-white"
                                  >
                                    Receive
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================= MODALS ================= */}
      {/* Add / Edit Bank Account Modal */}
      {accModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form onSubmit={handleSaveAccount} className="w-full max-w-md space-y-3.5 rounded-[16px] border border-[#E5E5E5] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#171717]">{accModal.editing ? 'Edit Account' : 'Add Branch Account'}</h3>
                <p className="text-[11px] text-[#6B6B6B]">{accModal.branch.name}</p>
              </div>
              <button type="button" onClick={() => setAccModal(null)} className="min-h-0 rounded-full p-1 hover:bg-[#EFEFEF]"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <label className="mb-1 block font-semibold">Account Name *</label>
                <input required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="e.g. SBI, HDFC, HDFC OD, Ujjivan" className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Account Type</label>
                <select value={accType} onChange={(e) => setAccType(e.target.value as NamedAccountType)} className="h-10 w-full rounded-xl border bg-white px-2">
                  <option value="bank">Bank Account</option>
                  <option value="overdraft">Overdraft Account</option>
                  <option value="upi">UPI Account</option>
                  <option value="other">Other Account</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">{accModal.editing ? 'Current Balance (₹)' : 'Opening Balance (₹)'}</label>
                <input type="number" step="0.01" disabled={!canSetOpening} value={accOpening} onChange={(e) => setAccOpening(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm font-bold mc-num disabled:bg-[#F4F4F4]" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Last 4 Digits (Opt)</label>
                <input maxLength={4} value={accLast4} onChange={(e) => setAccLast4(e.target.value.replace(/\D/g, ''))} placeholder="1234" className="h-10 w-full rounded-xl border px-3 font-mono text-xs" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">IFSC / UPI (Opt)</label>
                <input value={accIfsc} onChange={(e) => setAccIfsc(e.target.value)} placeholder="SBIN000..." className="h-10 w-full rounded-xl border px-3 text-xs" />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-semibold">Notes (Opt)</label>
                <input value={accNotes} onChange={(e) => setAccNotes(e.target.value)} className="h-9 w-full rounded-xl border px-3 text-xs" />
              </div>
              {accModal.editing && (
                <label className="col-span-2 inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" className="h-4 w-4 accent-[#151515]" checked={accActive} onChange={(e) => setAccActive(e.target.checked)} />
                  Account Active
                </label>
              )}
            </div>
            {accError && <div className="rounded-lg bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#DC2626]">{accError}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAccModal(null)} className="min-h-0 rounded-full border px-4 py-1.5 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={accBusy} className="min-h-0 rounded-full bg-[#151515] px-5 py-1.5 text-xs font-bold text-white disabled:opacity-50">{accBusy ? 'Saving...' : 'Save Account'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Settle (Pay / Repay / Receive) Modal */}
      {settleModal && (() => {
        const { branch, row } = settleModal;
        const isCredit = row.kind === 'money_receivable';
        const verb = row.kind === 'vendor_payable' ? 'Pay Vendor' : row.kind === 'money_borrowed' ? 'Repay Borrowed' : 'Receive Payment';
        const opts = getBranchAccountOptions(branch);
        const cur = opts.find((o) => o.value === settleAccountChoice)?.balance || 0;
        const preview = isCredit ? cur + (Number(settleAmount) || 0) : cur - (Number(settleAmount) || 0);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
            <form onSubmit={handleSettle} className="w-full max-w-md space-y-3.5 rounded-[16px] border border-[#E5E5E5] bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#171717]">{verb}</h3>
                  <p className="text-[11px] text-[#6B6B6B]">{row.partyName} · {branch.name} · Pending: <strong>{formatINR(row.pendingAmount)}</strong></p>
                </div>
                <button type="button" onClick={() => setSettleModal(null)} className="min-h-0 rounded-full p-1 hover:bg-[#EFEFEF]"><X className="h-4 w-4" /></button>
              </div>
              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="mb-1 flex justify-between">
                    <label className="font-semibold">Amount (₹) *</label>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => setSettleAmount(String(Math.round(row.pendingAmount * 50) / 100))} className="min-h-0 rounded border px-2 py-0.5 text-[10px]">50%</button>
                      <button type="button" onClick={() => setSettleAmount(String(Math.round(row.pendingAmount * 100) / 100))} className="min-h-0 rounded border px-2 py-0.5 text-[10px]">Full</button>
                    </div>
                  </div>
                  <input required type="number" min="0.01" step="0.01" value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm font-bold mc-num" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">{isCredit ? 'Deposit Into' : 'Pay From'}</label>
                    <select value={settleAccountChoice} onChange={(e) => { setSettleAccountChoice(e.target.value); setSettleMethod(e.target.value === 'cash_drawer' ? 'Cash' : 'UPI'); }} className="h-10 w-full rounded-xl border bg-white px-2">
                      {opts.map((o) => (
                        <option key={o.value} value={o.value}>{o.label} ({formatINR(o.balance)})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Method</label>
                    <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-2">
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="IMPS">IMPS / NEFT</option>
                      <option value="Card">Card</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-between rounded-lg border border-[#E5E5E5] bg-[#F4F4F4] px-3 py-1.5 text-[11px]">
                  <span>Balance Preview</span>
                  <span className="font-bold tabular-nums">{formatINR(cur)} → <span className={preview < 0 ? 'text-[#DC2626]' : 'text-[#269447]'}>{formatINR(preview)}</span></span>
                </div>
                <input value={settleNote} onChange={(e) => setSettleNote(e.target.value)} placeholder="Remarks / reference (optional)" className="h-9 w-full rounded-xl border px-3 text-xs" />
              </div>
              {settleError && <div className="rounded-lg bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#DC2626]">{settleError}</div>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSettleModal(null)} className="min-h-0 rounded-full border px-4 py-1.5 text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={settleBusy} className="min-h-0 rounded-full bg-[#151515] px-5 py-1.5 text-xs font-bold text-white disabled:opacity-50">{settleBusy ? 'Saving...' : `Confirm ${verb}`}</button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Add Borrowed / Payable / Receivable Modal */}
      {addObModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form onSubmit={handleAddObligation} className="w-full max-w-md space-y-3.5 rounded-[16px] border border-[#E5E5E5] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#171717]">
                  {addObModal.kind === 'money_borrowed' ? 'Record Money Borrowed' : addObModal.kind === 'vendor_payable' ? 'Add Vendor Payable' : 'Add Money to Be Received'}
                </h3>
                <p className="text-[11px] text-[#6B6B6B]">{addObModal.branch.name}</p>
              </div>
              <button type="button" onClick={() => setAddObModal(null)} className="min-h-0 rounded-full p-1 hover:bg-[#EFEFEF]"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Name *</label>
                <input required value={obPartyName} onChange={(e) => setObPartyName(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Phone (Opt)</label>
                <input value={obPartyPhone} onChange={(e) => setObPartyPhone(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Amount (₹) *</label>
                <input required type="number" min="1" step="0.01" value={obTotal} onChange={(e) => setObTotal(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm font-bold mc-num" />
              </div>
              {addObModal.kind === 'money_borrowed' ? (
                <div>
                  <label className="mb-1 block font-semibold">Receiving Account</label>
                  <select value={obAccountChoice} onChange={(e) => setObAccountChoice(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-2">
                    {getBranchAccountOptions(addObModal.branch).map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block font-semibold">{addObModal.kind === 'vendor_payable' ? 'Already Paid (₹)' : 'Already Received (₹)'}</label>
                  <input type="number" min="0" step="0.01" value={obSettled} onChange={(e) => setObSettled(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm mc-num" />
                </div>
              )}
              <div className="col-span-2">
                <label className="mb-1 block font-semibold">Due Date (Opt)</label>
                <input type="date" value={obDueDate} onChange={(e) => setObDueDate(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-3 text-xs" />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-semibold">Remarks (Opt)</label>
                <input value={obRemarks} onChange={(e) => setObRemarks(e.target.value)} className="h-9 w-full rounded-xl border px-3 text-xs" />
              </div>
            </div>
            {obError && <div className="rounded-lg bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#DC2626]">{obError}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAddObModal(null)} className="min-h-0 rounded-full border px-4 py-1.5 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={obBusy} className="min-h-0 rounded-full bg-[#151515] px-5 py-1.5 text-xs font-bold text-white disabled:opacity-50">{obBusy ? 'Saving...' : 'Save Record'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Same-Branch Internal Account Transfer Modal */}
      {xferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form onSubmit={handleInternalTransfer} className="w-full max-w-md space-y-3.5 rounded-[16px] border border-[#E5E5E5] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#171717]">Internal Account Transfer</h3>
                <p className="text-[11px] text-[#6B6B6B]">{xferModal.branch.name}</p>
              </div>
              <button type="button" onClick={() => setXferModal(null)} className="min-h-0 rounded-full p-1 hover:bg-[#EFEFEF]"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block font-semibold">From Account</label>
                <select value={xferFrom} onChange={(e) => setXferFrom(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-2">
                  {getBranchAccountOptions(xferModal.branch).map((o) => (
                    <option key={o.value} value={o.value}>{o.label} ({formatINR(o.balance)})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">To Account</label>
                <select value={xferTo} onChange={(e) => setXferTo(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-2">
                  <option value="">Select destination...</option>
                  {getBranchAccountOptions(xferModal.branch).map((o) => (
                    <option key={o.value} value={o.value}>{o.label} ({formatINR(o.balance)})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Amount (₹) *</label>
                <input required type="number" min="1" step="0.01" value={xferAmt} onChange={(e) => setXferAmt(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm font-bold mc-num" />
              </div>
              <input value={xferNote} onChange={(e) => setXferNote(e.target.value)} placeholder="Remarks (optional)" className="h-9 w-full rounded-xl border px-3 text-xs" />
            </div>
            {xferError && <div className="rounded-lg bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#DC2626]">{xferError}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setXferModal(null)} className="min-h-0 rounded-full border px-4 py-1.5 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={xferBusy} className="min-h-0 rounded-full bg-[#151515] px-5 py-1.5 text-xs font-bold text-white disabled:opacity-50">{xferBusy ? 'Transferring...' : 'Transfer Funds'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
