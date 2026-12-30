import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  setDoc
} from 'firebase/firestore';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  HandCoins,
  Plus,
  Receipt,
  Search,
  Wallet,
  X
} from 'lucide-react';
import { db } from '../firebase/config';
import { useMobiCart } from '../context/MobiCartContext';
import {
  Branch,
  BranchAccount,
  BranchAccountType,
  BranchObligationKind,
  BranchObligationPayment,
  BranchObligationRecord,
  Collections,
  PaymentStatus,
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

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function normalizeToken(val?: string): string {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchesBranchId(rawBranchId: string | undefined, branch: Branch): boolean {
  const tok = normalizeToken(rawBranchId);
  if (!tok) return false;
  const keys = new Set([
    normalizeToken(branch.id),
    normalizeToken(branch.code),
    normalizeToken(branch.name)
  ]);
  if (keys.has(tok)) return true;
  const stripped = tok.replace(/^branch[-_]/, '');
  return Boolean(stripped && keys.has(stripped));
}

function getStatusPill(pending: number, settled: number, total: number, dueDate?: number): { label: string; cls: string } {
  if (pending <= 0.5) return { label: 'Paid', cls: 'bg-[#DCF2E4] text-[#1A4A33]' };
  if (dueDate && dueDate < Date.now()) return { label: 'Overdue', cls: 'bg-[#FDE3E3] text-[#9B2222]' };
  if (settled > 0 && settled < total) return { label: 'Partial', cls: 'bg-[#FFF1D6] text-[#855500]' };
  return { label: 'Pending', cls: 'bg-[#FDE3E3] text-[#9B2222]' };
}

interface UnifiedObligationRow extends BranchObligationRecord {
  source: 'manual' | 'transaction';
  txnRef?: Transaction;
}

interface BranchObligationTablesProps {
  visibleBranches: Branch[];
  branchBalances: Record<string, { cashBalancePaise: number; walletBalancePaise: number }>;
}

export const BranchObligationTables: React.FC<BranchObligationTablesProps> = ({
  visibleBranches,
  branchBalances
}) => {
  const {
    transactions,
    allBranchAccounts,
    branchFundLedger,
    currentUser,
    isAdmin,
    isSuperAdmin,
    showToast
  } = useMobiCart();

  const canTransact = isAdmin || isSuperAdmin || Boolean(currentUser?.isCashHandler);

  const [obligations, setObligations] = useState<BranchObligationRecord[]>([]);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, OBLIGATIONS_COLLECTION),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<BranchObligationRecord, 'id'>) }))
          .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
        setObligations(list);
      },
      () => {
        // non-fatal if offline or permission denied
      }
    );
    return () => unsub();
  }, []);

  // View-All Modal
  const [viewAllModal, setViewAllModal] = useState<{ branch: Branch; kind: BranchObligationKind } | null>(null);
  const [viewAllSearch, setViewAllSearch] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  // Settle (Pay / Repay / Receive) Modal
  const [settleModal, setSettleModal] = useState<{ branch: Branch; row: UnifiedObligationRow } | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleAccountType, setSettleAccountType] = useState<BranchAccountType>('cash_drawer');
  const [settleMethod, setSettleMethod] = useState('Cash');
  const [settleNote, setSettleNote] = useState('');
  const [settleError, setSettleError] = useState('');
  const [settleBusy, setSettleBusy] = useState(false);

  // Add Record (Borrow / Manual Payable / Manual Receivable) Modal
  const [addModal, setAddModal] = useState<{ branch: Branch; kind: BranchObligationKind } | null>(null);
  const [addPartyName, setAddPartyName] = useState('');
  const [addPartyPhone, setAddPartyPhone] = useState('');
  const [addTotalAmount, setAddTotalAmount] = useState('');
  const [addInitialSettled, setAddInitialSettled] = useState('0');
  const [addDueDate, setAddDueDate] = useState('');
  const [addAccountType, setAddAccountType] = useState<BranchAccountType>('cash_drawer');
  const [addRemarks, setAddRemarks] = useState('');
  const [addError, setAddError] = useState('');
  const [addBusy, setAddBusy] = useState(false);

  // Escape-to-close for modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settleModal) {
        e.preventDefault();
        setSettleModal(null);
      } else if (addModal) {
        e.preventDefault();
        setAddModal(null);
      } else if (viewAllModal) {
        e.preventDefault();
        setViewAllModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settleModal, addModal, viewAllModal]);

  /** Helper: detect whether a branch account has a locked opening baseline timestamp newer than a transaction. */
  const isTxnPreBaseline = (branchId: string, accountType: BranchAccountType, txnTimestamp: number): boolean => {
    const accId = makeBranchAccountId(branchId, accountType);
    const openingEntries = branchFundLedger.filter(
      (e) => e.accountId === accId && e.transactionType === 'Opening Balance'
    );
    if (openingEntries.length === 0) return false;
    const latestCutoff = Math.max(...openingEntries.map((e) => e.timestamp));
    return txnTimestamp <= latestCutoff;
  };

  /** Build the 3 independent branch-specific lists (strict branch isolation, zero duplicates). */
  const branchDataMap = useMemo(() => {
    const result: Record<
      string,
      {
        vendorPayables: UnifiedObligationRow[];
        borrowed: UnifiedObligationRow[];
        receivables: UnifiedObligationRow[];
        totalVendorPending: number;
        totalBorrowedPending: number;
        totalReceivablePending: number;
      }
    > = {};

    visibleBranches.forEach((branch) => {
      const branchManual = obligations.filter((o) => matchesBranchId(o.branchId, branch));
      const linkedTxnIds = new Set(branchManual.map((o) => o.linkedTxnId).filter(Boolean) as string[]);

      // 1. Vendor Payables (manual + auto unpaid purchase transactions)
      const manualPayables: UnifiedObligationRow[] = branchManual
        .filter((o) => o.kind === 'vendor_payable')
        .map((o) => ({ ...o, source: 'manual' as const }));

      const autoPayables: UnifiedObligationRow[] = transactions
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
          partyName: t.partyName || 'Vendor / Seller',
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
        }));

      const vendorPayables = [...manualPayables, ...autoPayables].sort(
        (a, b) => (b.pendingAmount > 0 ? 1 : 0) - (a.pendingAmount > 0 ? 1 : 0) || b.updatedAt - a.updatedAt
      );

      // 2. Money Borrowed (manual records strictly for this branch)
      const borrowed: UnifiedObligationRow[] = branchManual
        .filter((o) => o.kind === 'money_borrowed')
        .map((o) => ({ ...o, source: 'manual' as const }))
        .sort((a, b) => (b.pendingAmount > 0 ? 1 : 0) - (a.pendingAmount > 0 ? 1 : 0) || b.updatedAt - a.updatedAt);

      // 3. Money to Be Received (manual + auto unpaid sales transactions)
      const manualReceivables: UnifiedObligationRow[] = branchManual
        .filter((o) => o.kind === 'money_receivable')
        .map((o) => ({ ...o, source: 'manual' as const }));

      const autoReceivables: UnifiedObligationRow[] = transactions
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
        }));

      const receivables = [...manualReceivables, ...autoReceivables].sort(
        (a, b) => (b.pendingAmount > 0 ? 1 : 0) - (a.pendingAmount > 0 ? 1 : 0) || b.updatedAt - a.updatedAt
      );

      result[branch.id] = {
        vendorPayables,
        borrowed,
        receivables,
        totalVendorPending: vendorPayables.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0),
        totalBorrowedPending: borrowed.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0),
        totalReceivablePending: receivables.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0)
      };
    });

    return result;
  }, [visibleBranches, obligations, transactions]);

  /** Atomic account balance update + immutable branch_fund_ledger entry (reuses allowed 'Balance Adjustment' type). */
  const adjustBranchAccountInTxn = async (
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
          `Insufficient ${ACCOUNT_LABELS[accountType]} balance (${formatCurrency(fromPaise(prevPaise))}) at ${branch.name}. Set opening balance or choose another account.`
        );
      }
      const nextAccount: BranchAccount = stripUndefined({
        id: accountId,
        branchId: branch.id,
        accountType,
        accountName: `${branch.name} ${ACCOUNT_LABELS[accountType]}`,
        balancePaise: nextPaise,
        balance: fromPaise(nextPaise),
        inTransitOutPaise: prevTransit,
        updatedAt: now,
        updatedBy: actor
      });
      tx.set(accRef, nextAccount);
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

  /** Submit Add Modal (Record Money Borrowed, Manual Vendor Payable, or Manual Receivable). */
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addModal) return;
    setAddError('');
    const party = addPartyName.trim();
    const total = Number(addTotalAmount || 0);
    const settled = addModal.kind === 'money_borrowed' ? 0 : Math.min(total, Math.max(0, Number(addInitialSettled || 0)));
    if (!party) return setAddError('Enter a name.');
    if (!(total > 0)) return setAddError('Enter a valid amount greater than ₹0.');

    setAddBusy(true);
    try {
      const now = Date.now();
      const recRef = doc(collection(db, OBLIGATIONS_COLLECTION));
      const pending = Math.max(0, total - settled);
      const record: BranchObligationRecord = stripUndefined({
        id: recRef.id,
        branchId: addModal.branch.id,
        kind: addModal.kind,
        partyName: party,
        partyPhone: addPartyPhone.trim() || undefined,
        totalAmount: total,
        settledAmount: settled,
        pendingAmount: pending,
        dueDate: addDueDate ? new Date(`${addDueDate}T23:59:59`).getTime() : undefined,
        receivingAccountType: addModal.kind === 'money_borrowed' ? addAccountType : undefined,
        remarks: addRemarks.trim() || undefined,
        payments:
          settled > 0
            ? [
                {
                  id: `pmt-${now}`,
                  amount: settled,
                  accountType: addAccountType,
                  method: addAccountType === 'cash_drawer' ? 'Cash' : 'Bank / UPI',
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

      // When borrowing money, immediately credit the selected branch account atomically!
      if (addModal.kind === 'money_borrowed') {
        await adjustBranchAccountInTxn(
          addModal.branch,
          addAccountType,
          'credit',
          total,
          `BRW-${recRef.id.slice(-5).toUpperCase()}`,
          `Money borrowed from ${party} into ${ACCOUNT_LABELS[addAccountType]}`,
          addAccountType === 'cash_drawer' ? 'Cash' : 'Bank Transfer',
          addRemarks.trim() || undefined
        );
      }

      await setDoc(recRef, record);
      showToast(
        addModal.kind === 'money_borrowed'
          ? `Recorded ₹${total.toLocaleString('en-IN')} borrowed from ${party} (credited ${ACCOUNT_LABELS[addAccountType]})`
          : addModal.kind === 'vendor_payable'
            ? `Added vendor payable for ${party}`
            : `Added receivable for ${party}`
      );
      setAddModal(null);
      setAddPartyName('');
      setAddPartyPhone('');
      setAddTotalAmount('');
      setAddInitialSettled('0');
      setAddDueDate('');
      setAddRemarks('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to save record');
    } finally {
      setAddBusy(false);
    }
  };

  /** Submit Settle Modal (Pay Vendor / Repay Borrowed / Receive Customer Due). */
  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleModal) return;
    setSettleError('');
    const { branch, row } = settleModal;
    const payAmt = Number(settleAmount || 0);
    if (!(payAmt > 0)) return setSettleError('Enter a valid amount greater than ₹0.');
    if (payAmt > row.pendingAmount + 0.01) {
      return setSettleError(`Amount cannot exceed pending ${formatCurrency(row.pendingAmount)}.`);
    }

    setSettleBusy(true);
    try {
      const now = Date.now();
      const clampedPay = Math.min(row.pendingAmount, payAmt);
      const direction: 'credit' | 'debit' = row.kind === 'money_receivable' ? 'credit' : 'debit';
      const methodLabel = settleMethod || (settleAccountType === 'cash_drawer' ? 'Cash' : 'UPI');
      const paymentEntry: BranchObligationPayment = {
        id: `pmt-${now}`,
        amount: clampedPay,
        accountType: settleAccountType,
        method: methodLabel,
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
        const cashAdd = settleAccountType === 'cash_drawer' ? clampedPay : 0;
        const upiAdd = settleAccountType === 'business_wallet' ? clampedPay : 0;

        // Avoid double counting: only update branch_accounts directly if txn predates a locked Opening Balance!
        const preBaseline = isTxnPreBaseline(branch.id, settleAccountType, txn.timestamp);
        if (preBaseline) {
          await adjustBranchAccountInTxn(
            branch,
            settleAccountType,
            direction,
            clampedPay,
            txn.invoiceNumber || txn.id.slice(-6),
            row.kind === 'vendor_payable'
              ? `Vendor payment to ${row.partyName} (${txn.invoiceNumber || 'Purchase'})`
              : `Received payment from ${row.partyName} (${txn.invoiceNumber || 'Sale'})`,
            methodLabel,
            settleNote.trim() || undefined
          );
        }

        // Update linked transaction directly (updates live trade balance automatically with zero double count!)
        await runTransaction(db, async (tx) => {
          tx.update(doc(db, Collections.TRANSACTIONS, txn.id), {
            paidAmount: nextPaid,
            dueAmount: nextDue,
            cashAmount: Number(txn.cashAmount || 0) + cashAdd,
            upiAmount: Number(txn.upiAmount || 0) + upiAdd,
            paymentStatus: nextStatus
          });
        });

        // Also record linked obligation payment history (prevents duplicate auto row when partial)
        const histDocRef = doc(db, OBLIGATIONS_COLLECTION, `linked-${txn.id}`);
        const existingManual = obligations.find((o) => o.id === `linked-${txn.id}`);
        await setDoc(
          histDocRef,
          stripUndefined({
            id: histDocRef.id,
            branchId: branch.id,
            kind: row.kind,
            partyName: row.partyName,
            partyPhone: row.partyPhone || '',
            totalAmount: Number(txn.amount || 0),
            settledAmount: nextPaid,
            pendingAmount: nextDue,
            dueDate: txn.dueDate || undefined,
            linkedTxnId: txn.id,
            linkedInvoiceNo: txn.invoiceNumber,
            remarks: row.remarks,
            payments: [...(existingManual?.payments || []), paymentEntry],
            createdBy: existingManual?.createdBy || txn.staffName || 'System',
            createdAt: existingManual?.createdAt || txn.timestamp,
            updatedAt: now
          })
        );
      } else {
        // Manual obligation (Money Borrowed, manual Payable, manual Receivable)
        await adjustBranchAccountInTxn(
          branch,
          settleAccountType,
          direction,
          clampedPay,
          row.linkedInvoiceNo || row.id.slice(-6).toUpperCase(),
          row.kind === 'money_borrowed'
            ? `Repaid borrowed funds to ${row.partyName}`
            : row.kind === 'vendor_payable'
              ? `Vendor payment to ${row.partyName}`
              : `Received payment from ${row.partyName}`,
          methodLabel,
          settleNote.trim() || undefined
        );

        const nextSettled = row.settledAmount + clampedPay;
        const nextPending = Math.max(0, row.totalAmount - nextSettled);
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
            pendingAmount: nextPending,
            dueDate: row.dueDate,
            receivingAccountType: row.receivingAccountType,
            linkedTxnId: row.linkedTxnId,
            linkedInvoiceNo: row.linkedInvoiceNo,
            remarks: row.remarks,
            payments: [...(row.payments || []), paymentEntry],
            createdBy: row.createdBy,
            createdAt: row.createdAt,
            updatedAt: now
          })
        );
      }

      showToast(
        row.kind === 'vendor_payable'
          ? `Paid ${formatCurrency(clampedPay)} to ${row.partyName}`
          : row.kind === 'money_borrowed'
            ? `Repaid ${formatCurrency(clampedPay)} to ${row.partyName}`
            : `Received ${formatCurrency(clampedPay)} from ${row.partyName}`
      );
      setSettleModal(null);
      setSettleAmount('');
      setSettleNote('');
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : 'Transaction failed');
    } finally {
      setSettleBusy(false);
    }
  };

  const openSettleModal = (branch: Branch, row: UnifiedObligationRow) => {
    setSettleModal({ branch, row });
    setSettleAmount(String(Math.round(row.pendingAmount * 100) / 100));
    setSettleAccountType('cash_drawer');
    setSettleMethod('Cash');
    setSettleNote('');
    setSettleError('');
  };

  const openAddModal = (branch: Branch, kind: BranchObligationKind) => {
    setAddModal({ branch, kind });
    setAddPartyName('');
    setAddPartyPhone('');
    setAddTotalAmount('');
    setAddInitialSettled('0');
    setAddDueDate('');
    setAddAccountType('cash_drawer');
    setAddRemarks('');
    setAddError('');
  };

  if (visibleBranches.length === 0) return null;

  const currentAccountBal = (branchId: string, accType: BranchAccountType): number => {
    const live = branchBalances[branchId];
    if (live) {
      return fromPaise(accType === 'cash_drawer' ? live.cashBalancePaise : live.walletBalancePaise);
    }
    const found = allBranchAccounts.find((a) => a.branchId === branchId && a.accountType === accType);
    return found ? fromPaise(found.balancePaise) : 0;
  };

  const renderCompactHeader = (
    title: string,
    icon: React.ReactNode,
    totalAmount: number,
    tone: 'red' | 'green',
    onViewAll: () => void
  ) => (
    <div className="flex items-center justify-between gap-2 bg-[#171717] px-3 py-2.5 text-white">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="shrink-0 opacity-90">{icon}</span>
        <h4 className="truncate text-[11.5px] font-bold tracking-tight">{title}</h4>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`text-[11.5px] font-extrabold tabular-nums ${
            tone === 'red' ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'
          }`}
        >
          {formatCurrency(totalAmount)}
        </span>
        <button
          type="button"
          onClick={onViewAll}
          className="min-h-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white transition hover:bg-white/25"
        >
          View All
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {visibleBranches.map((branch) => {
        const data = branchDataMap[branch.id];
        if (!data) return null;

        return (
          <section key={branch.id} className="space-y-2.5">
            {/* Compact Branch Label Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#171717] text-white">
                  <Building2 className="h-3.5 w-3.5" />
                </span>
                <h3 className="text-sm font-bold text-[#171717]">{branch.name}</h3>
                {branch.code && (
                  <span className="rounded-full bg-[#DFDFDF] px-2 py-0.5 text-[10px] font-bold text-[#404040]">
                    {branch.code}
                  </span>
                )}
              </div>
              {canTransact && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openAddModal(branch, 'money_borrowed')}
                    className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                  >
                    <Plus className="h-3 w-3" /> Borrow
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddModal(branch, 'money_receivable')}
                    className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                  >
                    <Plus className="h-3 w-3" /> Receivable
                  </button>
                </div>
              )}
            </div>

            {/* 3 Equal-Width Compact Financial Tables Side by Side */}
            <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-3">
              {/* 1. To Be Paid to Vendor */}
              <div className="flex min-w-0 flex-col overflow-hidden rounded-[16px] border border-[#D4D4D4] bg-white shadow-sm">
                {renderCompactHeader(
                  'To Be Paid to Vendor',
                  <Receipt className="h-3.5 w-3.5" />,
                  data.totalVendorPending,
                  'red',
                  () => {
                    setViewAllModal({ branch, kind: 'vendor_payable' });
                    setViewAllSearch('');
                  }
                )}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[#DCDCDC] bg-[#F2F2F2] text-[10px] font-bold text-[#525252]">
                        <th className="px-2.5 py-2 text-left">Vendor</th>
                        <th className="px-2 py-2 text-right">Pending</th>
                        <th className="px-2 py-2 text-center">Due</th>
                        <th className="px-2 py-2 text-center">Status</th>
                        <th className="px-2 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.vendorPayables.slice(0, 3).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-[11px] text-[#737373]">
                            No pending vendor payments.
                          </td>
                        </tr>
                      ) : (
                        data.vendorPayables.slice(0, 3).map((r) => {
                          const st = getStatusPill(r.pendingAmount, r.settledAmount, r.totalAmount, r.dueDate);
                          return (
                            <tr key={r.id} className="border-b border-[#EAEAEA] last:border-b-0 hover:bg-[#F7F7F7]">
                              <td className="max-w-[120px] truncate px-2.5 py-2 font-semibold text-[#171717]" title={r.partyName}>
                                {r.partyName}
                              </td>
                              <td className="px-2 py-2 text-right font-bold text-[#B91C1C] tabular-nums whitespace-nowrap">
                                {formatCurrency(r.pendingAmount)}
                              </td>
                              <td className="px-2 py-2 text-center text-[10px] text-[#646464] whitespace-nowrap">
                                {r.dueDate ? formatDate(r.dueDate) : '—'}
                              </td>
                              <td className="px-2 py-2 text-center">
                                <span className={`inline-flex rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${st.cls}`}>
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-right">
                                {r.pendingAmount > 0.5 && canTransact ? (
                                  <button
                                    type="button"
                                    onClick={() => openSettleModal(branch, r)}
                                    className="min-h-0 rounded-full bg-[#171717] px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#333]"
                                  >
                                    Pay
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-[#737373]">—</span>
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

              {/* 2. Money Borrowed */}
              <div className="flex min-w-0 flex-col overflow-hidden rounded-[16px] border border-[#D4D4D4] bg-white shadow-sm">
                {renderCompactHeader(
                  'Money Borrowed',
                  <HandCoins className="h-3.5 w-3.5" />,
                  data.totalBorrowedPending,
                  'red',
                  () => {
                    setViewAllModal({ branch, kind: 'money_borrowed' });
                    setViewAllSearch('');
                  }
                )}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[#DCDCDC] bg-[#F2F2F2] text-[10px] font-bold text-[#525252]">
                        <th className="px-2.5 py-2 text-left">Person</th>
                        <th className="px-2 py-2 text-right">Borrowed</th>
                        <th className="px-2 py-2 text-right">Returned</th>
                        <th className="px-2 py-2 text-right">Pending</th>
                        <th className="px-2 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.borrowed.slice(0, 3).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-[11px] text-[#737373]">
                            No borrowed funds recorded.
                          </td>
                        </tr>
                      ) : (
                        data.borrowed.slice(0, 3).map((r) => (
                          <tr key={r.id} className="border-b border-[#EAEAEA] last:border-b-0 hover:bg-[#F7F7F7]">
                            <td className="max-w-[110px] truncate px-2.5 py-2 font-semibold text-[#171717]" title={r.partyName}>
                              {r.partyName}
                            </td>
                            <td className="px-2 py-2 text-right text-[#404040] tabular-nums whitespace-nowrap">
                              {formatCurrency(r.totalAmount)}
                            </td>
                            <td className="px-2 py-2 text-right text-[#525252] tabular-nums whitespace-nowrap">
                              {formatCurrency(r.settledAmount)}
                            </td>
                            <td className="px-2 py-2 text-right font-bold text-[#B91C1C] tabular-nums whitespace-nowrap">
                              {formatCurrency(r.pendingAmount)}
                            </td>
                            <td className="px-2 py-2 text-right">
                              {r.pendingAmount > 0.5 && canTransact ? (
                                <button
                                  type="button"
                                  onClick={() => openSettleModal(branch, r)}
                                  className="min-h-0 rounded-full bg-[#171717] px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#333]"
                                >
                                  Repay
                                </button>
                              ) : (
                                <span className="text-[10px] text-[#737373]">Settled</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3. Money to Be Received */}
              <div className="flex min-w-0 flex-col overflow-hidden rounded-[16px] border border-[#D4D4D4] bg-white shadow-sm">
                {renderCompactHeader(
                  'Money to Be Received',
                  <ArrowDownLeft className="h-3.5 w-3.5" />,
                  data.totalReceivablePending,
                  'green',
                  () => {
                    setViewAllModal({ branch, kind: 'money_receivable' });
                    setViewAllSearch('');
                  }
                )}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[#DCDCDC] bg-[#F2F2F2] text-[10px] font-bold text-[#525252]">
                        <th className="px-2.5 py-2 text-left">Customer</th>
                        <th className="px-2 py-2 text-right">Total</th>
                        <th className="px-2 py-2 text-right">Received</th>
                        <th className="px-2 py-2 text-right">Pending</th>
                        <th className="px-2 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.receivables.slice(0, 3).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-[11px] text-[#737373]">
                            No pending receivables.
                          </td>
                        </tr>
                      ) : (
                        data.receivables.slice(0, 3).map((r) => (
                          <tr key={r.id} className="border-b border-[#EAEAEA] last:border-b-0 hover:bg-[#F7F7F7]">
                            <td className="max-w-[110px] truncate px-2.5 py-2 font-semibold text-[#171717]" title={r.partyName}>
                              {r.partyName}
                            </td>
                            <td className="px-2 py-2 text-right text-[#404040] tabular-nums whitespace-nowrap">
                              {formatCurrency(r.totalAmount)}
                            </td>
                            <td className="px-2 py-2 text-right text-[#525252] tabular-nums whitespace-nowrap">
                              {formatCurrency(r.settledAmount)}
                            </td>
                            <td className="px-2 py-2 text-right font-bold text-[#15803D] tabular-nums whitespace-nowrap">
                              {formatCurrency(r.pendingAmount)}
                            </td>
                            <td className="px-2 py-2 text-right">
                              {r.pendingAmount > 0.5 && canTransact ? (
                                <button
                                  type="button"
                                  onClick={() => openSettleModal(branch, r)}
                                  className="min-h-0 rounded-full bg-[#171717] px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#333]"
                                >
                                  Receive
                                </button>
                              ) : (
                                <span className="text-[10px] text-[#737373]">Paid</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        );
      })}

      {/* ================= VIEW ALL REGISTER MODAL ================= */}
      {viewAllModal && (() => {
        const bData = branchDataMap[viewAllModal.branch.id];
        const rows =
          viewAllModal.kind === 'vendor_payable'
            ? bData?.vendorPayables || []
            : viewAllModal.kind === 'money_borrowed'
              ? bData?.borrowed || []
              : bData?.receivables || [];
        const q = viewAllSearch.trim().toLowerCase();
        const filtered = q
          ? rows.filter((r) =>
              `${r.partyName} ${r.partyPhone || ''} ${r.linkedInvoiceNo || ''} ${r.remarks || ''}`.toLowerCase().includes(q)
            )
          : rows;
        const title =
          viewAllModal.kind === 'vendor_payable'
            ? 'To Be Paid to Vendor'
            : viewAllModal.kind === 'money_borrowed'
              ? 'Money Borrowed'
              : 'Money to Be Received';
        const totalPending = filtered.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
            <div className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-[20px] border border-[#D4D4D4] bg-white shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#171717] px-5 py-3.5 text-white">
                <div>
                  <h3 className="text-sm font-bold">
                    {title} — {viewAllModal.branch.name}
                  </h3>
                  <p className="text-[11px] text-white/70">
                    {filtered.length} record(s) · Pending:{' '}
                    <span className={viewAllModal.kind === 'money_receivable' ? 'font-bold text-[#86EFAC]' : 'font-bold text-[#FCA5A5]'}>
                      {formatCurrency(totalPending)}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canTransact && (
                    <button
                      type="button"
                      onClick={() => openAddModal(viewAllModal.branch, viewAllModal.kind)}
                      className="inline-flex min-h-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[#171717] hover:bg-[#EAEAEA]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add New
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewAllModal(null)}
                    className="min-h-0 rounded-full p-1.5 text-white/80 hover:bg-white/15"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="border-b border-[#E5E5E5] bg-[#F7F7F7] px-5 py-2.5">
                <div className="relative max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#646464]" />
                  <input
                    value={viewAllSearch}
                    onChange={(e) => setViewAllSearch(e.target.value)}
                    placeholder="Search name, phone, invoice, note..."
                    className="h-9 w-full rounded-full border border-[#CFCFCF] bg-white pl-8 pr-3 text-xs"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-auto">
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#EFEFEF] text-[11px] font-bold text-[#525252]">
                    <tr className="border-b border-[#DCDCDC]">
                      <th className="px-4 py-2.5 text-left">Party / Details</th>
                      <th className="px-3 py-2.5 text-right">Total</th>
                      <th className="px-3 py-2.5 text-right">
                        {viewAllModal.kind === 'money_borrowed' ? 'Returned' : viewAllModal.kind === 'vendor_payable' ? 'Paid' : 'Received'}
                      </th>
                      <th className="px-3 py-2.5 text-right">Pending</th>
                      <th className="px-3 py-2.5 text-center">Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-[#737373]">
                          No records found for {viewAllModal.branch.name}.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((r) => {
                        const st = getStatusPill(r.pendingAmount, r.settledAmount, r.totalAmount, r.dueDate);
                        const actionLabel =
                          r.kind === 'vendor_payable' ? 'Pay' : r.kind === 'money_borrowed' ? 'Repay' : 'Receive';
                        const isExpanded = expandedRowId === r.id;
                        return (
                          <React.Fragment key={r.id}>
                            <tr className="border-b border-[#EAEAEA] hover:bg-[#F7F7F7]">
                              <td className="px-4 py-2.5">
                                <p className="font-bold text-[#171717]">
                                  {r.partyName}
                                  {r.source === 'transaction' && (
                                    <span className="ml-1.5 rounded bg-[#E5E5E5] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#525252]">
                                      Auto · {r.linkedInvoiceNo || 'Txn'}
                                    </span>
                                  )}
                                </p>
                                {(r.partyPhone || r.remarks) && (
                                  <p className="text-[10.5px] text-[#646464]">
                                    {[r.partyPhone, r.remarks].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{formatCurrency(r.totalAmount)}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-[#525252]">{formatCurrency(r.settledAmount)}</td>
                              <td
                                className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                                  r.kind === 'money_receivable' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                                }`}
                              >
                                {formatCurrency(r.pendingAmount)}
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {r.payments?.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setExpandedRowId(isExpanded ? null : r.id)}
                                      className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#404040]"
                                    >
                                      History ({r.payments.length})
                                    </button>
                                  )}
                                  {r.pendingAmount > 0.5 && canTransact && (
                                    <button
                                      type="button"
                                      onClick={() => openSettleModal(viewAllModal.branch, r)}
                                      className="min-h-0 rounded-full bg-[#171717] px-3 py-1 text-[10.5px] font-bold text-white"
                                    >
                                      {actionLabel}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-[#FAFAFA]">
                                <td colSpan={6} className="px-5 py-2.5">
                                  <p className="mb-1 text-[10.5px] font-bold uppercase text-[#525252]">Transaction History</p>
                                  <div className="space-y-1">
                                    {r.payments.map((p) => (
                                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px]">
                                        <span>
                                          <strong>{formatCurrency(p.amount)}</strong> · {ACCOUNT_LABELS[p.accountType]} ({p.method})
                                          {p.note ? ` · ${p.note}` : ''}
                                        </span>
                                        <span className="text-[10px] text-[#646464]">
                                          {p.recordedBy} · {formatDate(p.timestamp)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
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
          </div>
        );
      })()}

      {/* ================= SETTLE (PAY / REPAY / RECEIVE) MODAL ================= */}
      {settleModal && (() => {
        const { branch, row } = settleModal;
        const isCredit = row.kind === 'money_receivable';
        const actionVerb = row.kind === 'vendor_payable' ? 'Pay Vendor' : row.kind === 'money_borrowed' ? 'Repay Borrowed' : 'Receive Payment';
        const curBal = currentAccountBal(branch.id, settleAccountType);
        const amt = Number(settleAmount || 0);
        const previewBal = isCredit ? curBal + amt : curBal - amt;

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4">
            <form onSubmit={handleSettleSubmit} className="w-full max-w-md space-y-4 rounded-[20px] border border-[#DCDCDC] bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-base font-bold text-[#171717]">
                    {isCredit ? <ArrowDownLeft className="h-4 w-4 text-[#15803D]" /> : <ArrowUpRight className="h-4 w-4 text-[#B91C1C]" />}
                    {actionVerb}
                  </h3>
                  <p className="text-xs text-[#646464]">
                    {row.partyName} · {branch.name} · Pending: <strong>{formatCurrency(row.pendingAmount)}</strong>
                  </p>
                </div>
                <button type="button" onClick={() => setSettleModal(null)} className="min-h-0 rounded-full p-1 hover:bg-[#EFEFEF]">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="font-semibold">Amount (₹) *</label>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => setSettleAmount(String(Math.round(row.pendingAmount * 50) / 100))} className="min-h-0 rounded border px-2 py-0.5 text-[10px] font-semibold">50%</button>
                      <button type="button" onClick={() => setSettleAmount(String(Math.round(row.pendingAmount * 100) / 100))} className="min-h-0 rounded border px-2 py-0.5 text-[10px] font-semibold">Full</button>
                    </div>
                  </div>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(e.target.value)}
                    className="h-10 w-full rounded-xl border px-3 text-sm font-bold mc-num"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block font-semibold">{isCredit ? 'Deposit Into' : 'Pay From'}</label>
                    <select
                      value={settleAccountType}
                      onChange={(e) => {
                        const acc = e.target.value as BranchAccountType;
                        setSettleAccountType(acc);
                        setSettleMethod(acc === 'cash_drawer' ? 'Cash' : 'UPI');
                      }}
                      className="h-10 w-full rounded-xl border bg-white px-2.5"
                    >
                      <option value="cash_drawer">Cash Drawer</option>
                      <option value="business_wallet">Business Wallet / Bank</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Payment Method</label>
                    <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-2.5">
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="IMPS">IMPS / NEFT</option>
                      <option value="Card">Card</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#F7F7F7] px-3 py-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-[#525252]">
                    <Wallet className="h-3.5 w-3.5" /> {ACCOUNT_LABELS[settleAccountType]} Preview
                  </span>
                  <span className="font-bold tabular-nums text-[#171717]">
                    {formatCurrency(curBal)} → <span className={previewBal < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}>{formatCurrency(previewBal)}</span>
                  </span>
                </div>

                <div>
                  <label className="mb-1 block font-semibold">Remarks (Optional)</label>
                  <input value={settleNote} onChange={(e) => setSettleNote(e.target.value)} placeholder="Reference / note" className="h-10 w-full rounded-xl border px-3 text-xs" />
                </div>
              </div>

              {settleError && <div className="rounded-xl bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#9B2222]">{settleError}</div>}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setSettleModal(null)} className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={settleBusy} className="min-h-0 rounded-full bg-[#171717] px-5 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {settleBusy ? 'Processing...' : `Confirm ${actionVerb}`}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* ================= ADD RECORD MODAL ================= */}
      {addModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4">
          <form onSubmit={handleAddSubmit} className="w-full max-w-md space-y-4 rounded-[20px] border border-[#DCDCDC] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#171717]">
                  {addModal.kind === 'money_borrowed'
                    ? 'Record Money Borrowed'
                    : addModal.kind === 'vendor_payable'
                      ? 'Add Vendor Payable'
                      : 'Add Money to Be Received'}
                </h3>
                <p className="text-xs text-[#646464]">Branch: <strong>{addModal.branch.name}</strong></p>
              </div>
              <button type="button" onClick={() => setAddModal(null)} className="min-h-0 rounded-full p-1 hover:bg-[#EFEFEF]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">
                    {addModal.kind === 'vendor_payable' ? 'Vendor Name *' : addModal.kind === 'money_borrowed' ? 'Person Name *' : 'Customer / Person *'}
                  </label>
                  <input required value={addPartyName} onChange={(e) => setAddPartyName(e.target.value)} placeholder="Full name" className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Phone (Optional)</label>
                  <input value={addPartyPhone} onChange={(e) => setAddPartyPhone(e.target.value)} placeholder="+91..." className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold">
                    {addModal.kind === 'money_borrowed' ? 'Borrowed Amount (₹) *' : 'Total Amount (₹) *'}
                  </label>
                  <input required type="number" min="1" step="0.01" value={addTotalAmount} onChange={(e) => setAddTotalAmount(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm font-bold mc-num" />
                </div>
                {addModal.kind === 'money_borrowed' ? (
                  <div>
                    <label className="mb-1 block font-semibold">Receiving Account</label>
                    <select value={addAccountType} onChange={(e) => setAddAccountType(e.target.value as BranchAccountType)} className="h-10 w-full rounded-xl border bg-white px-2.5">
                      <option value="cash_drawer">Cash Drawer</option>
                      <option value="business_wallet">Business Wallet / Bank</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block font-semibold">
                      {addModal.kind === 'vendor_payable' ? 'Already Paid (₹)' : 'Already Received (₹)'}
                    </label>
                    <input type="number" min="0" step="0.01" value={addInitialSettled} onChange={(e) => setAddInitialSettled(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm mc-num" />
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block font-semibold">Due Date (Optional)</label>
                <input type="date" value={addDueDate} onChange={(e) => setAddDueDate(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-3 text-xs" />
              </div>

              <div>
                <label className="mb-1 block font-semibold">Remarks (Optional)</label>
                <input value={addRemarks} onChange={(e) => setAddRemarks(e.target.value)} placeholder="Purpose or note" className="h-10 w-full rounded-xl border px-3 text-xs" />
              </div>

              {addModal.kind === 'money_borrowed' && (
                <p className="rounded-xl bg-[#DCF2E4] px-3 py-2 text-[11px] font-medium text-[#1A4A33]">
                  Saving credits <strong>{formatCurrency(Number(addTotalAmount || 0))}</strong> into <strong>{addModal.branch.name} {ACCOUNT_LABELS[addAccountType]}</strong>.
                </p>
              )}
            </div>

            {addError && <div className="rounded-xl bg-[#FDE3E3] px-3 py-2 text-xs font-semibold text-[#9B2222]">{addError}</div>}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setAddModal(null)} className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={addBusy} className="min-h-0 rounded-full bg-[#171717] px-5 py-2 text-xs font-bold text-white disabled:opacity-50">
                {addBusy ? 'Saving...' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
