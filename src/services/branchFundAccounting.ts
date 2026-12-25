import type {
  BranchAccount,
  BranchAccountType,
  BranchFundLedgerEntry,
  BranchFundTransfer,
  BranchTransferStatus
} from '../types/models';

export const ACCOUNT_LABELS: Record<BranchAccountType, string> = {
  cash_drawer: 'Cash Drawer',
  business_wallet: 'Business Wallet'
};

export const CASH_TO_CASH_METHODS = ['Physical Cash Courier', 'Hand-Delivered by Staff', 'Armored / Vault Pickup'];
export const WALLET_TO_WALLET_METHODS = ['UPI', 'IMPS', 'NEFT', 'RTGS', 'Bank Transfer'];
export const CASH_TO_WALLET_METHODS = ['Cash Deposit Machine (CDM)', 'Bank Branch Cash Deposit', 'UPI Settlement by Staff', 'Authorized Agent Deposit'];
export const WALLET_TO_CASH_METHODS = ['ATM Withdrawal & Handover', 'Bank Branch Withdrawal', 'Authorized Staff Cash Payout', 'Settlement Agent Payout'];

export function getAllowedMethodsForCombo(
  fromType: BranchAccountType,
  toType: BranchAccountType
): string[] {
  if (fromType === 'cash_drawer' && toType === 'cash_drawer') return CASH_TO_CASH_METHODS;
  if (fromType === 'business_wallet' && toType === 'business_wallet') return WALLET_TO_WALLET_METHODS;
  if (fromType === 'cash_drawer' && toType === 'business_wallet') return CASH_TO_WALLET_METHODS;
  return WALLET_TO_CASH_METHODS;
}

export function isCrossFormTransfer(fromType: BranchAccountType, toType: BranchAccountType): boolean {
  return fromType !== toType;
}

export function makeBranchAccountId(branchId: string, accountType: BranchAccountType): string {
  return `${branchId}__${accountType}`;
}

/** Convert rupees (number) to exact integer paise (1 INR = 100 paise). */
export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

/** Convert integer paise back to rupees. */
export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return paise / 100;
}

export function formatPaiseINR(paise: number): string {
  const val = fromPaise(paise);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Math.abs(paise % 100) === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(val);
}

export interface TransferValidationInput {
  sendingBranchId: string;
  sendingAccountType: BranchAccountType;
  receivingBranchId: string;
  receivingAccountType: BranchAccountType;
  amountRupees: number;
  chargesRupees?: number;
  paymentMethod: string;
  purpose: string;
  availableBalancePaise?: number;
  checkBalance?: boolean;
}

export function validateBranchTransferRequest(input: TransferValidationInput): string | null {
  if (!input.sendingBranchId || input.sendingBranchId === 'ALL') {
    return 'Select a valid sending branch.';
  }
  if (!input.receivingBranchId || input.receivingBranchId === 'ALL') {
    return 'Select a valid receiving branch.';
  }
  if (
    input.sendingBranchId === input.receivingBranchId &&
    input.sendingAccountType === input.receivingAccountType
  ) {
    return 'Sending and receiving branch + account cannot be identical.';
  }
  if (input.sendingBranchId === input.receivingBranchId) {
    return 'Same-branch Cash-to-Wallet / Wallet-to-Cash transfers must use the internal account transfer workflow.';
  }
  const amountPaise = toPaise(input.amountRupees);
  if (amountPaise <= 0) {
    return 'Transfer amount must be greater than ₹0.';
  }
  const chargesPaise = toPaise(input.chargesRupees || 0);
  if (chargesPaise < 0) {
    return 'Transfer charges cannot be negative.';
  }
  if (!input.purpose.trim()) {
    return 'Enter a transfer purpose.';
  }
  const allowed = getAllowedMethodsForCombo(input.sendingAccountType, input.receivingAccountType);
  if (!input.paymentMethod.trim()) {
    return 'Select a valid payment / settlement method.';
  }
  if (isCrossFormTransfer(input.sendingAccountType, input.receivingAccountType) && !allowed.includes(input.paymentMethod)) {
    return `Cash ↔ Wallet transfer requires a valid settlement method (${allowed.join(', ')}).`;
  }
  if (input.checkBalance && input.availableBalancePaise !== undefined) {
    const required = amountPaise + chargesPaise;
    if (input.availableBalancePaise < required) {
      return `Insufficient balance in ${ACCOUNT_LABELS[input.sendingAccountType]}. Available ${formatPaiseINR(input.availableBalancePaise)}, required ${formatPaiseINR(required)}.`;
    }
  }
  return null;
}

export interface AccountingActor {
  id: string;
  name: string;
}

export interface DispatchMutationResult {
  transfer: BranchFundTransfer;
  sendingAccount: BranchAccount;
  ledgerEntries: BranchFundLedgerEntry[];
  alreadyProcessed?: boolean;
}

/**
 * Pure atomic state transition: Dispatch Funds from Sending Branch -> Funds in Transit.
 * Guarantees balance check, duplicate-dispatch idempotency, and separate charge expense ledger.
 */
export function applyDispatchState(params: {
  transfer: BranchFundTransfer;
  sendingAccount: BranchAccount;
  dispatchedAmountPaise: number;
  transferChargesPaise?: number;
  externalReferenceNumber?: string;
  remarks?: string;
  idempotencyKey: string;
  actor: AccountingActor;
  now: number;
  sendingBranchName: string;
  receivingBranchName: string;
  idFactory: (prefix: string) => string;
}): DispatchMutationResult {
  const { transfer, sendingAccount, idempotencyKey, actor, now, sendingBranchName, receivingBranchName, idFactory } = params;

  // Idempotency guard: repeat dispatch with same key returns existing state untouched
  if (transfer.dispatchIdempotencyKey && transfer.dispatchIdempotencyKey === idempotencyKey) {
    return { transfer, sendingAccount, ledgerEntries: [], alreadyProcessed: true };
  }

  if (transfer.status === 'In Transit' || transfer.status === 'Pending Receipt' || transfer.status === 'Partially Received' || transfer.status === 'Completed' || transfer.status === 'Disputed' || transfer.status === 'Returned' || transfer.status === 'Reversed') {
    throw new Error(`Transfer ${transfer.transferNumber} cannot be dispatched from status "${transfer.status}".`);
  }
  if (transfer.status === 'Rejected' || transfer.status === 'Cancelled') {
    throw new Error(`Cannot dispatch a ${transfer.status.toLowerCase()} transfer.`);
  }
  if (transfer.status !== 'Approved' && transfer.status !== 'Pending Approval' && transfer.status !== 'Draft') {
    throw new Error(`Transfer ${transfer.transferNumber} is not ready for dispatch.`);
  }

  const dispatchPaise = Math.round(params.dispatchedAmountPaise);
  if (dispatchPaise <= 0) {
    throw new Error('Dispatched amount must be greater than ₹0.');
  }
  const chargesPaise = Math.max(0, Math.round(params.transferChargesPaise ?? transfer.transferChargesPaise ?? 0));
  const totalDebit = dispatchPaise + chargesPaise;

  if (sendingAccount.balancePaise < totalDebit) {
    throw new Error(
      `Insufficient balance in ${sendingBranchName} ${ACCOUNT_LABELS[sendingAccount.accountType]}. Available ${formatPaiseINR(sendingAccount.balancePaise)}, required ${formatPaiseINR(totalDebit)}.`
    );
  }

  const ledgerEntries: BranchFundLedgerEntry[] = [];
  const afterPrincipal = sendingAccount.balancePaise - dispatchPaise;
  const outEntryId = idFactory('led');
  ledgerEntries.push({
    id: outEntryId,
    branchId: transfer.sendingBranchId,
    accountId: sendingAccount.id,
    accountType: transfer.sendingAccountType,
    transactionType: 'Branch Transfer Out',
    direction: 'debit',
    amountPaise: dispatchPaise,
    balanceBeforePaise: sendingAccount.balancePaise,
    balanceAfterPaise: afterPrincipal,
    referenceId: transfer.transferNumber,
    transferDocId: transfer.id,
    counterpartyBranchId: transfer.receivingBranchId,
    counterpartyAccountType: transfer.receivingAccountType,
    paymentMethod: transfer.paymentMethod,
    externalReferenceNumber: params.externalReferenceNumber ?? transfer.externalReferenceNumber,
    description: `Funds transferred from ${sendingBranchName} ${ACCOUNT_LABELS[transfer.sendingAccountType]} to ${receivingBranchName} ${ACCOUNT_LABELS[transfer.receivingAccountType]}.`,
    remarks: params.remarks ?? transfer.remarks,
    idempotencyKey: `${idempotencyKey}:principal`,
    recordedBy: actor.name,
    recordedByUserId: actor.id,
    timestamp: now
  });

  let finalBalance = afterPrincipal;
  if (chargesPaise > 0) {
    const chgEntryId = idFactory('led');
    finalBalance = afterPrincipal - chargesPaise;
    ledgerEntries.push({
      id: chgEntryId,
      branchId: transfer.sendingBranchId,
      accountId: sendingAccount.id,
      accountType: transfer.sendingAccountType,
      transactionType: 'Transfer Charge Expense',
      direction: 'debit',
      amountPaise: chargesPaise,
      balanceBeforePaise: afterPrincipal,
      balanceAfterPaise: finalBalance,
      referenceId: transfer.transferNumber,
      transferDocId: transfer.id,
      paymentMethod: transfer.paymentMethod,
      description: `Transfer charges incurred on ${transfer.transferNumber} (${sendingBranchName} → ${receivingBranchName}).`,
      remarks: params.remarks ?? transfer.remarks,
      idempotencyKey: `${idempotencyKey}:charge`,
      recordedBy: actor.name,
      recordedByUserId: actor.id,
      timestamp: now
    });
  }

  const nextAccount: BranchAccount = {
    ...sendingAccount,
    balancePaise: finalBalance,
    balance: fromPaise(finalBalance),
    inTransitOutPaise: (sendingAccount.inTransitOutPaise || 0) + dispatchPaise,
    updatedAt: now,
    updatedBy: actor.name
  };

  const nextTransfer: BranchFundTransfer = {
    ...transfer,
    dispatchedAmountPaise: dispatchPaise,
    transferChargesPaise: chargesPaise,
    outstandingInTransitPaise: dispatchPaise,
    externalReferenceNumber: params.externalReferenceNumber ?? transfer.externalReferenceNumber,
    remarks: params.remarks ?? transfer.remarks,
    dispatchedBy: actor.name,
    dispatchedByUserId: actor.id,
    dispatchedAt: now,
    status: 'Pending Receipt',
    dispatchIdempotencyKey: idempotencyKey,
    linkedLedgerEntryIds: [...(transfer.linkedLedgerEntryIds || []), ...ledgerEntries.map((l) => l.id)],
    updatedAt: now
  };

  return { transfer: nextTransfer, sendingAccount: nextAccount, ledgerEntries };
}

export interface ReceiveMutationResult {
  transfer: BranchFundTransfer;
  receivingAccount: BranchAccount;
  sendingAccount?: BranchAccount;
  ledgerEntries: BranchFundLedgerEntry[];
  alreadyProcessed?: boolean;
}

/**
 * Pure atomic state transition: Confirm Receipt (supports full receipt, partial installments, and disputes).
 * Enforces idempotency so clicking Confirm Receipt twice NEVER double-credits.
 */
export function applyReceiveState(params: {
  transfer: BranchFundTransfer;
  receivingAccount: BranchAccount;
  sendingAccount?: BranchAccount;
  receivedAmountPaise: number;
  remarks?: string;
  markDisputed?: boolean;
  idempotencyKey: string;
  actor: AccountingActor;
  now: number;
  sendingBranchName: string;
  receivingBranchName: string;
  idFactory: (prefix: string) => string;
}): ReceiveMutationResult {
  const { transfer, receivingAccount, sendingAccount, idempotencyKey, actor, now, sendingBranchName, receivingBranchName, idFactory } = params;

  // Idempotency guard (Scenario Y)
  if ((transfer.receiptEntries || []).some((r) => r.idempotencyKey === idempotencyKey)) {
    return { transfer, receivingAccount, sendingAccount, ledgerEntries: [], alreadyProcessed: true };
  }

  const allowedStatuses: BranchTransferStatus[] = ['In Transit', 'Pending Receipt', 'Partially Received', 'Disputed'];
  if (!allowedStatuses.includes(transfer.status)) {
    throw new Error(`Cannot confirm receipt for transfer ${transfer.transferNumber} in status "${transfer.status}".`);
  }

  const amtPaise = Math.round(params.receivedAmountPaise);
  if (amtPaise <= 0) {
    throw new Error('Confirmed received amount must be greater than ₹0.');
  }

  const alreadyAccounted =
    (transfer.receivedAmountPaise || 0) +
    (transfer.returnedAmountPaise || 0) +
    (transfer.settledDiscrepancyPaise || 0);
  const remaining = transfer.dispatchedAmountPaise - alreadyAccounted;

  if (amtPaise > remaining) {
    throw new Error(
      `Received amount (${formatPaiseINR(amtPaise)}) exceeds remaining in-transit balance (${formatPaiseINR(remaining)}).`
    );
  }

  const isPartial = amtPaise < remaining;
  if ((isPartial || params.markDisputed) && !(params.remarks || '').trim()) {
    throw new Error('Remarks explaining the difference are required for partial receipt or dispute.');
  }

  const ledgerId = idFactory('led');
  const receiptId = idFactory('rcpt');
  const nextBalance = receivingAccount.balancePaise + amtPaise;
  const ledgerEntry: BranchFundLedgerEntry = {
    id: ledgerId,
    branchId: transfer.receivingBranchId,
    accountId: receivingAccount.id,
    accountType: transfer.receivingAccountType,
    transactionType: 'Branch Transfer In',
    direction: 'credit',
    amountPaise: amtPaise,
    balanceBeforePaise: receivingAccount.balancePaise,
    balanceAfterPaise: nextBalance,
    referenceId: transfer.transferNumber,
    transferDocId: transfer.id,
    counterpartyBranchId: transfer.sendingBranchId,
    counterpartyAccountType: transfer.sendingAccountType,
    paymentMethod: transfer.paymentMethod,
    externalReferenceNumber: transfer.externalReferenceNumber,
    description: `Funds received from ${sendingBranchName} ${ACCOUNT_LABELS[transfer.sendingAccountType]} into ${receivingBranchName} ${ACCOUNT_LABELS[transfer.receivingAccountType]}.`,
    remarks: params.remarks,
    idempotencyKey,
    recordedBy: actor.name,
    recordedByUserId: actor.id,
    timestamp: now
  };

  const nextReceivingAccount: BranchAccount = {
    ...receivingAccount,
    balancePaise: nextBalance,
    balance: fromPaise(nextBalance),
    updatedAt: now,
    updatedBy: actor.name
  };

  const nextSendingAccount = sendingAccount
    ? {
        ...sendingAccount,
        inTransitOutPaise: Math.max(0, (sendingAccount.inTransitOutPaise || 0) - amtPaise),
        updatedAt: now
      }
    : undefined;

  const newReceivedTotal = (transfer.receivedAmountPaise || 0) + amtPaise;
  const newOutstanding = Math.max(0, remaining - amtPaise);
  const nextStatus: BranchTransferStatus =
    newOutstanding === 0
      ? 'Completed'
      : params.markDisputed
        ? 'Disputed'
        : 'Partially Received';

  const nextTransfer: BranchFundTransfer = {
    ...transfer,
    receivedAmountPaise: newReceivedTotal,
    outstandingInTransitPaise: newOutstanding,
    receivedBy: actor.name,
    receivedByUserId: actor.id,
    receivedAt: now,
    status: nextStatus,
    discrepancyNote: isPartial || params.markDisputed ? params.remarks : transfer.discrepancyNote,
    remarks: params.remarks || transfer.remarks,
    receiptEntries: [
      ...(transfer.receiptEntries || []),
      {
        id: receiptId,
        idempotencyKey,
        amountPaise: amtPaise,
        receivedBy: actor.name,
        receivedByUserId: actor.id,
        receivedAt: now,
        remarks: params.remarks,
        ledgerEntryId: ledgerId
      }
    ],
    linkedLedgerEntryIds: [...(transfer.linkedLedgerEntryIds || []), ledgerId],
    updatedAt: now
  };

  return {
    transfer: nextTransfer,
    receivingAccount: nextReceivingAccount,
    sendingAccount: nextSendingAccount,
    ledgerEntries: [ledgerEntry]
  };
}

/**
 * Pure atomic state transition: Return dispatched / remaining in-transit funds back to originating account (Scenario X).
 */
export function applyReturnState(params: {
  transfer: BranchFundTransfer;
  returnAccount: BranchAccount;
  sendingAccount?: BranchAccount;
  returnAmountPaise: number;
  reason: string;
  idempotencyKey: string;
  actor: AccountingActor;
  now: number;
  returnBranchName: string;
  idFactory: (prefix: string) => string;
}): {
  transfer: BranchFundTransfer;
  returnAccount: BranchAccount;
  sendingAccount?: BranchAccount;
  ledgerEntry: BranchFundLedgerEntry;
  alreadyProcessed?: boolean;
} {
  const { transfer, returnAccount, sendingAccount, idempotencyKey, actor, now, returnBranchName, idFactory } = params;

  if ((transfer.returnEntries || []).some((r) => r.idempotencyKey === idempotencyKey)) {
    return {
      transfer,
      returnAccount,
      sendingAccount,
      ledgerEntry: {} as BranchFundLedgerEntry,
      alreadyProcessed: true
    };
  }

  const allowedStatuses: BranchTransferStatus[] = ['In Transit', 'Pending Receipt', 'Partially Received', 'Disputed'];
  if (!allowedStatuses.includes(transfer.status)) {
    throw new Error(`Cannot return funds for transfer ${transfer.transferNumber} in status "${transfer.status}".`);
  }
  if (!params.reason.trim()) {
    throw new Error('A return reason is required.');
  }

  const amtPaise = Math.round(params.returnAmountPaise);
  if (amtPaise <= 0) {
    throw new Error('Return amount must be greater than ₹0.');
  }
  const alreadyAccounted =
    (transfer.receivedAmountPaise || 0) +
    (transfer.returnedAmountPaise || 0) +
    (transfer.settledDiscrepancyPaise || 0);
  const remaining = transfer.dispatchedAmountPaise - alreadyAccounted;
  if (amtPaise > remaining) {
    throw new Error(`Return amount (${formatPaiseINR(amtPaise)}) exceeds remaining in-transit balance (${formatPaiseINR(remaining)}).`);
  }

  const ledgerId = idFactory('led');
  const retRef = idFactory('RET');
  const nextBalance = returnAccount.balancePaise + amtPaise;
  const ledgerEntry: BranchFundLedgerEntry = {
    id: ledgerId,
    branchId: returnAccount.branchId,
    accountId: returnAccount.id,
    accountType: returnAccount.accountType,
    transactionType: 'Branch Transfer Return',
    direction: 'credit',
    amountPaise: amtPaise,
    balanceBeforePaise: returnAccount.balancePaise,
    balanceAfterPaise: nextBalance,
    referenceId: transfer.transferNumber,
    transferDocId: transfer.id,
    counterpartyBranchId: transfer.receivingBranchId,
    counterpartyAccountType: transfer.receivingAccountType,
    description: `Returned in-transit funds for ${transfer.transferNumber} to ${returnBranchName} ${ACCOUNT_LABELS[returnAccount.accountType]}.`,
    remarks: params.reason,
    idempotencyKey,
    recordedBy: actor.name,
    recordedByUserId: actor.id,
    timestamp: now
  };

  const nextReturnAccount: BranchAccount = {
    ...returnAccount,
    balancePaise: nextBalance,
    balance: fromPaise(nextBalance),
    inTransitOutPaise:
      sendingAccount && sendingAccount.id === returnAccount.id
        ? Math.max(0, (returnAccount.inTransitOutPaise || 0) - amtPaise)
        : returnAccount.inTransitOutPaise || 0,
    updatedAt: now,
    updatedBy: actor.name
  };

  const nextSendingAccount =
    sendingAccount && sendingAccount.id !== returnAccount.id
      ? {
          ...sendingAccount,
          inTransitOutPaise: Math.max(0, (sendingAccount.inTransitOutPaise || 0) - amtPaise),
          updatedAt: now
        }
      : undefined;

  const newReturned = (transfer.returnedAmountPaise || 0) + amtPaise;
  const newOutstanding = Math.max(0, remaining - amtPaise);
  const nextStatus: BranchTransferStatus =
    newOutstanding === 0
      ? (transfer.receivedAmountPaise || 0) === 0
        ? 'Returned'
        : 'Completed'
      : transfer.status;

  const nextTransfer: BranchFundTransfer = {
    ...transfer,
    returnedAmountPaise: newReturned,
    outstandingInTransitPaise: newOutstanding,
    status: nextStatus,
    returnReferenceId: retRef,
    remarks: params.reason,
    returnEntries: [
      ...(transfer.returnEntries || []),
      {
        id: retRef,
        idempotencyKey,
        amountPaise: amtPaise,
        returnToBranchId: returnAccount.branchId,
        returnToAccountType: returnAccount.accountType,
        returnedBy: actor.name,
        returnedByUserId: actor.id,
        returnedAt: now,
        reason: params.reason,
        ledgerEntryId: ledgerId
      }
    ],
    linkedLedgerEntryIds: [...(transfer.linkedLedgerEntryIds || []), ledgerId],
    updatedAt: now
  };

  return {
    transfer: nextTransfer,
    returnAccount: nextReturnAccount,
    sendingAccount: nextSendingAccount,
    ledgerEntry
  };
}

/**
 * Pure atomic state transition: Settle remaining discrepancy (authorized admin only).
 */
export function applyDiscrepancySettlementState(params: {
  transfer: BranchFundTransfer;
  sendingAccount?: BranchAccount;
  settleAmountPaise: number;
  reason: string;
  idempotencyKey: string;
  actor: AccountingActor;
  now: number;
  idFactory: (prefix: string) => string;
}): {
  transfer: BranchFundTransfer;
  sendingAccount?: BranchAccount;
  ledgerEntry: BranchFundLedgerEntry;
} {
  const { transfer, sendingAccount, idempotencyKey, actor, now, idFactory } = params;
  if (!params.reason.trim()) throw new Error('Discrepancy settlement reason is required.');
  const amtPaise = Math.round(params.settleAmountPaise);
  if (amtPaise <= 0) throw new Error('Settlement amount must be greater than ₹0.');
  const alreadyAccounted =
    (transfer.receivedAmountPaise || 0) +
    (transfer.returnedAmountPaise || 0) +
    (transfer.settledDiscrepancyPaise || 0);
  const remaining = transfer.dispatchedAmountPaise - alreadyAccounted;
  if (amtPaise > remaining) {
    throw new Error(`Settlement amount (${formatPaiseINR(amtPaise)}) exceeds remaining in-transit balance (${formatPaiseINR(remaining)}).`);
  }

  const ledgerId = idFactory('led');
  const ledgerEntry: BranchFundLedgerEntry = {
    id: ledgerId,
    branchId: transfer.sendingBranchId,
    accountId: transfer.sendingAccountId,
    accountType: transfer.sendingAccountType,
    transactionType: 'Branch Transfer Discrepancy Settlement',
    direction: 'debit',
    amountPaise: amtPaise,
    balanceBeforePaise: sendingAccount?.balancePaise ?? 0,
    balanceAfterPaise: sendingAccount?.balancePaise ?? 0,
    referenceId: transfer.transferNumber,
    transferDocId: transfer.id,
    description: `Authorized discrepancy settlement on ${transfer.transferNumber}.`,
    remarks: params.reason,
    idempotencyKey,
    recordedBy: actor.name,
    recordedByUserId: actor.id,
    timestamp: now
  };

  const nextSendingAccount = sendingAccount
    ? {
        ...sendingAccount,
        inTransitOutPaise: Math.max(0, (sendingAccount.inTransitOutPaise || 0) - amtPaise),
        updatedAt: now
      }
    : undefined;

  const newSettled = (transfer.settledDiscrepancyPaise || 0) + amtPaise;
  const newOutstanding = Math.max(0, remaining - amtPaise);
  const nextTransfer: BranchFundTransfer = {
    ...transfer,
    settledDiscrepancyPaise: newSettled,
    outstandingInTransitPaise: newOutstanding,
    status: newOutstanding === 0 ? 'Completed' : transfer.status,
    discrepancyNote: params.reason,
    settlementEntries: [
      ...(transfer.settlementEntries || []),
      {
        id: idFactory('stl'),
        idempotencyKey,
        amountPaise: amtPaise,
        settledBy: actor.name,
        settledByUserId: actor.id,
        settledAt: now,
        reason: params.reason,
        ledgerEntryId: ledgerId
      }
    ],
    linkedLedgerEntryIds: [...(transfer.linkedLedgerEntryIds || []), ledgerId],
    updatedAt: now
  };

  return { transfer: nextTransfer, sendingAccount: nextSendingAccount, ledgerEntry };
}

/**
 * Pure atomic state transition: Cancel or Reject strictly BEFORE dispatch (zero balance impact).
 */
export function applyPreDispatchCancelOrReject(params: {
  transfer: BranchFundTransfer;
  decision: 'Cancelled' | 'Rejected';
  reason: string;
  actor: AccountingActor;
  now: number;
}): BranchFundTransfer {
  const { transfer, decision, reason, actor, now } = params;
  const allowed: BranchTransferStatus[] = ['Draft', 'Pending Approval', 'Approved'];
  if (!allowed.includes(transfer.status)) {
    throw new Error(`Cannot mark transfer ${transfer.transferNumber} as ${decision} after dispatch. Use Return Funds or Discrepancy Settlement.`);
  }
  return {
    ...transfer,
    status: decision,
    remarks: reason || transfer.remarks,
    approvedBy: decision === 'Rejected' ? actor.name : transfer.approvedBy,
    approvedByUserId: decision === 'Rejected' ? actor.id : transfer.approvedByUserId,
    approvedAt: decision === 'Rejected' ? now : transfer.approvedAt,
    updatedAt: now
  };
}

/**
 * Pure atomic state transition: Device purchase paid from a branch Cash Drawer or Business Wallet (Scenario AA).
 */
export function applyDevicePurchaseFromAccount(params: {
  account: BranchAccount;
  amountPaise: number;
  deviceId: string;
  imei: string;
  purchaseId: string;
  deviceTitle: string;
  actor: AccountingActor;
  now: number;
  idFactory: (prefix: string) => string;
}): { account: BranchAccount; ledgerEntry: BranchFundLedgerEntry } {
  const { account, amountPaise, deviceId, imei, purchaseId, deviceTitle, actor, now, idFactory } = params;
  const amt = Math.round(amountPaise);
  if (amt <= 0) throw new Error('Purchase amount must be greater than ₹0.');
  if (account.balancePaise < amt) {
    throw new Error(
      `Insufficient balance in ${ACCOUNT_LABELS[account.accountType]}. Available ${formatPaiseINR(account.balancePaise)}, required ${formatPaiseINR(amt)}.`
    );
  }
  const nextBal = account.balancePaise - amt;
  const ledgerEntry: BranchFundLedgerEntry = {
    id: idFactory('led'),
    branchId: account.branchId,
    accountId: account.id,
    accountType: account.accountType,
    transactionType: 'Device Purchase Out',
    direction: 'debit',
    amountPaise: amt,
    balanceBeforePaise: account.balancePaise,
    balanceAfterPaise: nextBal,
    referenceId: purchaseId,
    deviceId,
    imei,
    purchaseId,
    description: `Device purchase: ${deviceTitle} (IMEI ${imei}) paid from ${ACCOUNT_LABELS[account.accountType]}.`,
    recordedBy: actor.name,
    recordedByUserId: actor.id,
    timestamp: now
  };
  return {
    account: {
      ...account,
      balancePaise: nextBal,
      balance: fromPaise(nextBal),
      updatedAt: now,
      updatedBy: actor.name
    },
    ledgerEntry
  };
}

export interface BranchFundSummary {
  branchId: string;
  cashBalancePaise: number;
  walletBalancePaise: number;
  totalAvailablePaise: number;
  incomingCount: number;
  outgoingCount: number;
  inTransitOutPaise: number;
  expectedInPaise: number;
  devicePurchasesCashPaise: number;
  devicePurchasesWalletPaise: number;
  todayInflowPaise: number;
  todayOutflowPaise: number;
  pendingApprovalsCount: number;
  pendingReceiptsCount: number;
  disputedCount: number;
}

export interface CompanyFundSummary {
  totalCashPaise: number;
  totalWalletPaise: number;
  totalAvailablePaise: number;
  totalInTransitPaise: number;
  totalTrackedFundsPaise: number;
  pendingIncomingCount: number;
  pendingOutgoingCount: number;
  completedCount: number;
  disputedCount: number;
  byBranch: Record<string, BranchFundSummary>;
}

/**
 * Computes exact branch-wise and company-wide tracked funds.
 * Formula: Total Tracked Funds = Sum(Cash Drawers) + Sum(Business Wallets) + Sum(Outstanding Funds in Transit).
 * Never double-counts transfers as revenue, expense, or duplicate available funds.
 */
export function computeCompanyFundSummary(
  branchIds: string[],
  accounts: BranchAccount[],
  transfers: BranchFundTransfer[],
  ledger: BranchFundLedgerEntry[],
  nowMs: number = Date.now()
): CompanyFundSummary {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayStartMs = startOfToday.getTime();

  const byBranch: Record<string, BranchFundSummary> = {};
  const ensureBranch = (bid: string) => {
    if (!byBranch[bid]) {
      byBranch[bid] = {
        branchId: bid,
        cashBalancePaise: 0,
        walletBalancePaise: 0,
        totalAvailablePaise: 0,
        incomingCount: 0,
        outgoingCount: 0,
        inTransitOutPaise: 0,
        expectedInPaise: 0,
        devicePurchasesCashPaise: 0,
        devicePurchasesWalletPaise: 0,
        todayInflowPaise: 0,
        todayOutflowPaise: 0,
        pendingApprovalsCount: 0,
        pendingReceiptsCount: 0,
        disputedCount: 0
      };
    }
    return byBranch[bid];
  };

  for (const bid of branchIds) ensureBranch(bid);

  let totalCashPaise = 0;
  let totalWalletPaise = 0;
  for (const acc of accounts) {
    const b = ensureBranch(acc.branchId);
    if (acc.accountType === 'cash_drawer') {
      b.cashBalancePaise += acc.balancePaise;
      totalCashPaise += acc.balancePaise;
    } else {
      b.walletBalancePaise += acc.balancePaise;
      totalWalletPaise += acc.balancePaise;
    }
    b.totalAvailablePaise = b.cashBalancePaise + b.walletBalancePaise;
  }

  let totalInTransitPaise = 0;
  let pendingIncomingCount = 0;
  let pendingOutgoingCount = 0;
  let completedCount = 0;
  let disputedCount = 0;

  const activeInTransitStatuses = new Set<BranchTransferStatus>([
    'In Transit',
    'Pending Receipt',
    'Partially Received',
    'Disputed'
  ]);

  for (const t of transfers) {
    const sendB = ensureBranch(t.sendingBranchId);
    const recvB = ensureBranch(t.receivingBranchId);
    if (t.status === 'Pending Approval') {
      sendB.pendingApprovalsCount += 1;
    }
    if (activeInTransitStatuses.has(t.status)) {
      const out = Math.max(0, t.outstandingInTransitPaise || 0);
      totalInTransitPaise += out;
      sendB.outgoingCount += 1;
      sendB.inTransitOutPaise += out;
      recvB.incomingCount += 1;
      recvB.expectedInPaise += out;
      recvB.pendingReceiptsCount += 1;
      pendingOutgoingCount += 1;
      pendingIncomingCount += 1;
    }
    if (t.status === 'Disputed') {
      disputedCount += 1;
      sendB.disputedCount += 1;
      recvB.disputedCount += 1;
    }
    if (t.status === 'Completed') {
      completedCount += 1;
    }
  }

  for (const entry of ledger) {
    const b = ensureBranch(entry.branchId);
    if (entry.transactionType === 'Device Purchase Out') {
      if (entry.accountType === 'cash_drawer') {
        b.devicePurchasesCashPaise += entry.amountPaise;
      } else {
        b.devicePurchasesWalletPaise += entry.amountPaise;
      }
    }
    if (entry.timestamp >= todayStartMs) {
      if (entry.direction === 'credit') b.todayInflowPaise += entry.amountPaise;
      if (entry.direction === 'debit') b.todayOutflowPaise += entry.amountPaise;
    }
  }

  const totalAvailablePaise = totalCashPaise + totalWalletPaise;
  return {
    totalCashPaise,
    totalWalletPaise,
    totalAvailablePaise,
    totalInTransitPaise,
    totalTrackedFundsPaise: totalAvailablePaise + totalInTransitPaise,
    pendingIncomingCount,
    pendingOutgoingCount,
    completedCount,
    disputedCount,
    byBranch
  };
}

/**
 * Pure atomic state transition: Same-branch Internal Account Transfer (Cash ↔ Wallet).
 * Validates balance, enforces settlement method, and produces linked debit & credit ledger entries.
 */
export function applyInternalAccountTransferState(params: {
  sourceAccount: BranchAccount;
  destAccount: BranchAccount;
  amountPaise: number;
  chargesPaise?: number;
  paymentMethod: string;
  referenceId: string;
  externalReferenceNumber?: string;
  remarks?: string;
  branchNameLabel: string;
  actor: AccountingActor;
  now: number;
  idFactory: (prefix: string) => string;
}): {
  sourceAccount: BranchAccount;
  destAccount: BranchAccount;
  ledgerEntries: BranchFundLedgerEntry[];
} {
  const { sourceAccount, destAccount, amountPaise, paymentMethod, referenceId, branchNameLabel, actor, now, idFactory } = params;
  if (sourceAccount.branchId !== destAccount.branchId) {
    throw new Error('Use Branch-to-Branch Transfer for transfers between different branches.');
  }
  if (sourceAccount.accountType === destAccount.accountType) {
    throw new Error('Source and destination accounts must be different.');
  }
  const amt = Math.round(amountPaise);
  if (amt <= 0) throw new Error('Transfer amount must be greater than ₹0.');
  const chg = Math.max(0, Math.round(params.chargesPaise || 0));
  const allowed = getAllowedMethodsForCombo(sourceAccount.accountType, destAccount.accountType);
  if (!allowed.includes(paymentMethod)) {
    throw new Error(`Select a valid settlement method (${allowed.join(', ')}).`);
  }
  if (sourceAccount.balancePaise < amt + chg) {
    throw new Error(
      `Insufficient balance in ${branchNameLabel} ${ACCOUNT_LABELS[sourceAccount.accountType]}. Available ${formatPaiseINR(sourceAccount.balancePaise)}, required ${formatPaiseINR(amt + chg)}.`
    );
  }

  const afterDebit = sourceAccount.balancePaise - amt;
  const debitEntry: BranchFundLedgerEntry = {
    id: idFactory('led'),
    branchId: sourceAccount.branchId,
    accountId: sourceAccount.id,
    accountType: sourceAccount.accountType,
    transactionType: 'Internal Account Transfer',
    direction: 'debit',
    amountPaise: amt,
    balanceBeforePaise: sourceAccount.balancePaise,
    balanceAfterPaise: afterDebit,
    referenceId,
    counterpartyBranchId: destAccount.branchId,
    counterpartyAccountType: destAccount.accountType,
    paymentMethod,
    externalReferenceNumber: params.externalReferenceNumber,
    description: `Internal transfer from ${ACCOUNT_LABELS[sourceAccount.accountType]} to ${ACCOUNT_LABELS[destAccount.accountType]} (${paymentMethod}).`,
    remarks: params.remarks,
    recordedBy: actor.name,
    recordedByUserId: actor.id,
    timestamp: now
  };

  const ledgerEntries: BranchFundLedgerEntry[] = [debitEntry];
  let finalSrcBal = afterDebit;
  if (chg > 0) {
    finalSrcBal = afterDebit - chg;
    ledgerEntries.push({
      id: idFactory('led'),
      branchId: sourceAccount.branchId,
      accountId: sourceAccount.id,
      accountType: sourceAccount.accountType,
      transactionType: 'Transfer Charge Expense',
      direction: 'debit',
      amountPaise: chg,
      balanceBeforePaise: afterDebit,
      balanceAfterPaise: finalSrcBal,
      referenceId,
      paymentMethod,
      description: `Charges on internal transfer ${referenceId}.`,
      remarks: params.remarks,
      recordedBy: actor.name,
      recordedByUserId: actor.id,
      timestamp: now
    });
  }

  const nextDestBal = destAccount.balancePaise + amt;
  ledgerEntries.push({
    id: idFactory('led'),
    branchId: destAccount.branchId,
    accountId: destAccount.id,
    accountType: destAccount.accountType,
    transactionType: 'Internal Account Transfer',
    direction: 'credit',
    amountPaise: amt,
    balanceBeforePaise: destAccount.balancePaise,
    balanceAfterPaise: nextDestBal,
    referenceId,
    counterpartyBranchId: sourceAccount.branchId,
    counterpartyAccountType: sourceAccount.accountType,
    paymentMethod,
    externalReferenceNumber: params.externalReferenceNumber,
    description: `Internal transfer received from ${ACCOUNT_LABELS[sourceAccount.accountType]} into ${ACCOUNT_LABELS[destAccount.accountType]} (${paymentMethod}).`,
    remarks: params.remarks,
    recordedBy: actor.name,
    recordedByUserId: actor.id,
    timestamp: now
  });

  return {
    sourceAccount: {
      ...sourceAccount,
      balancePaise: finalSrcBal,
      balance: fromPaise(finalSrcBal),
      updatedAt: now,
      updatedBy: actor.name
    },
    destAccount: {
      ...destAccount,
      balancePaise: nextDestBal,
      balance: fromPaise(nextDestBal),
      updatedAt: now,
      updatedBy: actor.name
    },
    ledgerEntries
  };
}
