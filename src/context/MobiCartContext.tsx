import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  User,
  EmailAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updatePassword
} from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  addDoc,
  updateDoc,
  runTransaction,
  writeBatch,
  query,
  getDoc,
  getDocs,
  where,
  limit
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, db, storage, firebaseConfig } from '../firebase/config';
import {
  AppNotification,
  AuditLogEntry,
  Branch,
  BranchAccount,
  BranchAccountType,
  BranchFundLedgerEntry,
  BranchFundTransfer,
  CashDeposit,
  CashifyMarketRate,
  Collections,
  Dealer,
  DeviceStatus,
  ExpenseEntry,
  FollowUpReminder,
  GstPeriodLock,
  LedgerEntry,
  LiquidationLot,
  OverrideRequest,
  PaymentMode,
  PaymentStatus,
  PendingItem,
  PhoneDevice,
  PurchaseOrder,
  RepairTicket,
  RestockRequest,
  ReturnRequest,
  RewardLedgerEntry,
  RoleDefinition,
  PendingSessionConflict,
  SecurityAuditEvent,
  SecurityPolicyConfig,
  ShopConfig,
  SimSale,
  StaffUser,
  StockAuditRecord,
  StockTransfer,
  TacSpec,
  Transaction,
  TransactionType,
  UserSessionRecord
} from '../types/models';
import {
  DEFAULT_SECURITY_POLICY,
  allowsDualDevice,
  appendSecurityAuditEvent,
  clearFailedLoginAttempts,
  clearStoredLocalSessionId,
  createOrReplaceUserSession,
  detectDeviceInfo,
  getActiveWebSessionId,
  getLoginLockoutRemainingMs,
  getRoleTimeoutMinutes,
  getStoredLocalSessionId,
  recordFailedLoginAttempt,
  revokeAllSessionsForUser,
  saveSecurityPolicyDoc,
  terminateUserSession,
  touchUserSessionActivity,
  validateStrongPassword
} from '../services/securityService';
import { toStandardStockRecord } from '../data/standardStockSchema';
import {
  DEFAULT_ROLES,
  canDeactivateUser,
  getSystemRoles,
  hasModulePerm,
  isAdminOrAbove,
  isSellerRestricted,
  isSuperAdminUser,
  isUserApproved,
  normalizeRoleKey,
  resolveRoleForUser,
  sanitizeDeviceForRole,
  sanitizeTxnForRole
} from '../services/rbac';
import { computeGstBreakdown, computeRewardPointsForProfit } from '../services/gstAndMath';
import {
  ACCOUNT_LABELS,
  applyDevicePurchaseFromAccount,
  applyDiscrepancySettlementState,
  applyDispatchState,
  applyInternalAccountTransferState,
  applyPreDispatchCancelOrReject,
  applyReceiveState,
  applyReturnState,
  formatPaiseINR,
  fromPaise,
  makeBranchAccountId,
  toPaise,
  validateBranchTransferRequest
} from '../services/branchFundAccounting';
import { QueuedMutation, enqueueOfflineMutation, readOfflineQueue, writeOfflineQueue } from '../services/offlineSync';

interface MobiCartContextValue {
  firebaseUser: User | null;
  authLoading: boolean;
  currentUser: StaffUser | null;
  activeRole: RoleDefinition;
  isApproved: boolean;
  isSeller: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  selectedBranchId: string;
  setSelectedBranchId: (id: string) => void;
  isOnline: boolean;
  syncState: 'online' | 'offline' | 'syncing';
  latencyMs: number | null;
  retrySeconds: number;
  offlineQueue: QueuedMutation[];
  branches: Branch[];
  roles: RoleDefinition[];
  users: StaffUser[];
  devices: PhoneDevice[];
  rawDevicesForAdmin: PhoneDevice[];
  transactions: Transaction[];
  dealers: Dealer[];
  ledgerEntries: LedgerEntry[];
  followUps: FollowUpReminder[];
  appNotifications: AppNotification[];
  unreadNotifications: AppNotification[];
  stockTransfers: StockTransfer[];
  stockAudits: StockAuditRecord[];
  tacSpecs: TacSpec[];
  cashifyRates: CashifyMarketRate[];
  overrideRequests: OverrideRequest[];
  repairTickets: RepairTicket[];
  returnRequests: ReturnRequest[];
  restockRequests: RestockRequest[];
  liquidationLots: LiquidationLot[];
  cashDeposits: CashDeposit[];
  branchAccounts: BranchAccount[];
  allBranchAccounts: BranchAccount[];
  branchFundTransfers: BranchFundTransfer[];
  branchFundLedger: BranchFundLedgerEntry[];
  fundSyncError: string | null;
  purchaseOrders: PurchaseOrder[];
  expenses: ExpenseEntry[];
  gstPeriodLocks: GstPeriodLock[];
  rewardLedger: RewardLedgerEntry[];
  auditLogs: AuditLogEntry[];
  simSales: SimSale[];
  pendingItems: PendingItem[];
  shopConfig: ShopConfig;
  toast: string | null;
  showToast: (msg: string) => void;
  hasPermission: (moduleKey: string, action?: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export') => boolean;
  branchName: (branchId: string) => string;
  loginEmail: (email: string, pass: string) => Promise<void>;
  registerAccount: (name: string, email: string, phone: string, pass: string, role: string) => Promise<{ pending: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  // Single-device session & security management
  securityPolicy: SecurityPolicyConfig;
  userSessions: UserSessionRecord[];
  securityAuditLogs: SecurityAuditEvent[];
  currentSessionId: string;
  isSessionVerified: boolean;
  pendingSessionConflict: PendingSessionConflict | null;
  sessionEndedNotice: { title: string; message: string } | null;
  timeoutWarningSeconds: number | null;
  confirmReplaceSession: () => Promise<void>;
  cancelPendingSessionConflict: () => Promise<void>;
  dismissSessionEndedNotice: () => void;
  logoutAllDevices: (targetUser?: StaffUser) => Promise<number>;
  terminateSpecificSession: (session: UserSessionRecord) => Promise<void>;
  emergencyLogoutAllUsers: (adminPassword: string) => Promise<number>;
  setUserBlockedStatus: (targetUser: StaffUser, blocked: boolean, reason?: string) => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  saveSecurityPolicyConfig: (patch: Partial<SecurityPolicyConfig>) => Promise<void>;
  stayLoggedIn: () => void;
  uploadCompressedImage: (blobOrFile: Blob, folder: string, prefix: string) => Promise<string>;
  uploadFileToStorage: (blobOrFile: Blob, folder: string, fileName: string, contentType?: string) => Promise<string>;
  attachFilesToRecords: (params: {
    txnId?: string;
    deviceIds?: string[];
    repairTicketId?: string;
    patch: {
      photoUrls?: string[];
      documentUrls?: string[];
      invoicePdfUrl?: string;
      shapathPdfUrl?: string;
      repairPdfUrl?: string;
      sourceFileUrl?: string;
      purchaseDocumentUrls?: string[];
      salePhotoUrls?: string[];
      saleDocumentUrls?: string[];
    };
  }) => Promise<void>;
  logAudit: (entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'userId' | 'userName' | 'role'>) => Promise<void>;
  generateSeqNumber: (key: string, prefix: string) => Promise<string>;
  submitCustomerPurchase: (device: Omit<PhoneDevice, 'id'>, reminders?: Partial<FollowUpReminder>[]) => Promise<string>;
  bulkImportDevices: (
    devices: Omit<PhoneDevice, 'id'>[],
    lotCode?: string,
    sourceFileUrl?: string
  ) => Promise<{ imported: number; skippedDuplicates: number; lotId: string }>;
  updateDeviceRecord: (device: PhoneDevice) => Promise<void>;
  sellPhonePos: (params: {
    device: PhoneDevice;
    customerName: string;
    customerPhone: string;
    customerGstin?: string;
    dealerId?: string;
    sellingPrice: number;
    discount: number;
    paidAmount: number;
    cashAmount: number;
    upiAmount: number;
    cardAmount: number;
    paymentMode: string;
    warrantyDays: number;
    gstTreatment: 'normal' | 'margin_scheme';
    interstate?: boolean;
    overrideCodeUsed?: string;
    overrideRequestId?: string;
    sellingDate: number;
    salePhotoUrls?: string[];
    saleDocumentUrls?: string[];
  }) => Promise<Transaction>;
  sellDealerLotPos: (params: {
    items: { device: PhoneDevice; sellingPrice: number }[];
    customerName: string;
    customerPhone: string;
    customerGstin?: string;
    dealerId?: string;
    discount: number;
    paidAmount: number;
    cashAmount: number;
    upiAmount: number;
    cardAmount: number;
    paymentMode: string;
    warrantyDays: number;
    gstTreatment: 'normal' | 'margin_scheme';
    interstate?: boolean;
    sellingDate: number;
    salePhotoUrls?: string[];
    saleDocumentUrls?: string[];
  }) => Promise<Transaction>;
  requestPriceOverride: (device: PhoneDevice, requestedPrice: number, reason: string) => Promise<string>;
  reviewOverrideRequest: (req: OverrideRequest, decision: 'approved' | 'counter_offer' | 'declined', counterPrice?: number, note?: string) => Promise<void>;
  initiateStockShift: (device: PhoneDevice, toBranch: Branch, carrier: string, tracking: string, notes: string) => Promise<void>;
  transferDeviceBranchDirect: (device: PhoneDevice, toBranch: Branch, notes: string) => Promise<void>;
  saveStockAuditReport: (branchId: string, matchedCount: number, missingImeis: string[], unrecordedImeis: string[], totalExpected: number) => Promise<void>;
  receiveStockShift: (transfer: StockTransfer, hasDiscrepancy: boolean, discrepancyNote?: string) => Promise<void>;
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
  saveFollowUp: (rem: Omit<FollowUpReminder, 'id'>) => Promise<void>;
  completeFollowUp: (rem: FollowUpReminder) => Promise<void>;
  recordPartialDuePayment: (entry: LedgerEntry, paidAmount: number, mode: string, paymentDate: number, nextDueDate: number) => Promise<void>;
  createRepairTicket: (ticket: Omit<RepairTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateRepairTicketStage: (ticket: RepairTicket, nextStage: RepairTicket['stage'], partsCost?: number, labor?: number) => Promise<void>;
  createInventoryTicketFromDevice: (device: PhoneDevice, purchaseId?: string) => Promise<string>;
  createCustomerServiceTicket: (input: {
    branchId: string;
    customerName: string;
    customerPhone: string;
    imei: string;
    brand: string;
    model: string;
    ram: string;
    storage: string;
    color: string;
    issueDescription: string;
    physicalCondition: string;
    devicePhotoUrls: string[];
  }) => Promise<RepairTicket>;
  saveRepairDiagnosis: (
    ticket: RepairTicket,
    diagnosis: {
      actualFault: string;
      repairDescription: string;
      requiredSpareParts: string;
      estimatedPartsCost: number;
      estimatedLaborCost: number;
      estimatedCompletionTime?: string;
      technicianNotes: string;
    },
    submitForApproval: boolean
  ) => Promise<void>;
  reviewRepairCostApproval: (
    ticket: RepairTicket,
    decision: 'approved' | 'rejected',
    rejectionReason?: string,
    newSellingPrice?: number
  ) => Promise<void>;
  startRepairWork: (ticket: RepairTicket) => Promise<void>;
  updateCustomerServiceRepair: (
    ticket: RepairTicket,
    patch: {
      sparePartsUsed: string;
      actualRepairExpenses: number;
      repairDescription: string;
      finalServiceCharge: number;
      stage?: RepairTicket['stage'];
    }
  ) => Promise<void>;
  completeInventoryRepair: (
    ticket: RepairTicket,
    completion: {
      actualRepairExpenses: number;
      sparePartsUsed: string;
      finalRepairDescription: string;
      updatedCondition: string;
      updatedGrade: string;
    }
  ) => Promise<number>;
  completeCustomerService: (
    ticket: RepairTicket,
    completion: {
      finalRepairDescription: string;
      componentsReplaced: string;
      finalServiceCharge: number;
      taxRatePercent: number;
      repairWarranty: string;
      completedAt: number;
    }
  ) => Promise<RepairTicket>;
  recordServicePaymentAndDelivery: (
    ticket: RepairTicket,
    payment: {
      paidAmount: number;
      paymentMode: string;
    },
    markDelivered: boolean
  ) => Promise<void>;
  markCustomerServiceNotified: (ticket: RepairTicket) => Promise<void>;
  completeDeviceRepair: (device: PhoneDevice, addedRepairCost: number, markReadyForSale?: boolean, notes?: string) => Promise<void>;
  createReturnRequest: (params: { invoiceNumber: string; device: PhoneDevice; reason: string; refundAmount: number; refundMode: string }) => Promise<void>;
  approveRestockDisposition: (rst: RestockRequest, disposition: NonNullable<RestockRequest['disposition']>) => Promise<void>;
  createLiquidationLot: (lot: Omit<LiquidationLot, 'id'>) => Promise<void>;
  submitCashDeposit: (branchId: string, declaredAmount: number) => Promise<string>;
  confirmCashDeposit: (dep: CashDeposit, countedAmount: number, vaultNote: string) => Promise<void>;
  setBranchAccountOpeningBalance: (branchId: string, accountType: BranchAccountType, amountRupees: number, note?: string) => Promise<void>;
  initiateBranchFundTransfer: (params: {
    sendingBranchId: string;
    sendingAccountType: BranchAccountType;
    receivingBranchId: string;
    receivingAccountType: BranchAccountType;
    amountRupees: number;
    chargesRupees?: number;
    purpose: string;
    paymentMethod: string;
    externalReferenceNumber?: string;
    remarks?: string;
    supportingDocumentUrls?: string[];
    asDraft?: boolean;
  }) => Promise<BranchFundTransfer>;
  approveBranchFundTransfer: (transferId: string) => Promise<void>;
  rejectBranchFundTransfer: (transferId: string, reason: string) => Promise<void>;
  cancelBranchFundTransfer: (transferId: string, reason: string) => Promise<void>;
  dispatchBranchFundTransfer: (transferId: string, params: {
    dispatchedAmountRupees?: number;
    chargesRupees?: number;
    externalReferenceNumber?: string;
    remarks?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  confirmBranchFundReceipt: (transferId: string, params: {
    receivedAmountRupees: number;
    remarks?: string;
    markDisputed?: boolean;
    idempotencyKey?: string;
  }) => Promise<void>;
  returnBranchFundTransfer: (transferId: string, params: {
    returnAmountRupees: number;
    returnToBranchId?: string;
    returnToAccountType?: BranchAccountType;
    reason: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  settleBranchFundDiscrepancy: (transferId: string, amountRupees: number, reason: string) => Promise<void>;
  recordBranchAccountDevicePurchase: (params: {
    branchId: string;
    accountType: BranchAccountType;
    amountRupees: number;
    deviceId: string;
    imei: string;
    purchaseId: string;
    deviceTitle: string;
  }) => Promise<void>;
  executeInternalAccountTransfer: (params: {
    branchId: string;
    fromAccountType: BranchAccountType;
    toAccountType: BranchAccountType;
    amountRupees: number;
    chargesRupees?: number;
    paymentMethod: string;
    externalReferenceNumber?: string;
    remarks?: string;
  }) => Promise<string>;
  createPurchaseOrder: (po: Omit<PurchaseOrder, 'id' | 'poNumber' | 'createdAt'>) => Promise<void>;
  receivePurchaseOrder: (po: PurchaseOrder) => Promise<void>;
  recordExpense: (exp: Omit<ExpenseEntry, 'id'>) => Promise<void>;
  lockGstPeriod: (period: string, arn: string, outputTax: number, itc: number) => Promise<void>;
  redeemStaffPoints: (points: number, itemLabel: string) => Promise<void>;
  approveUserAccount: (user: StaffUser, role: string, branchId: string, isCashHandler?: boolean) => Promise<void>;
  createStaffUser: (params: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role: string;
    branchId: string;
    isCashHandler?: boolean;
  }) => Promise<StaffUser>;
  updateStaffUser: (
    user: StaffUser,
    patch: { name: string; phone: string; role: string; branchId: string; isCashHandler: boolean }
  ) => Promise<void>;
  toggleUserStatus: (user: StaffUser, status: 'approved' | 'disabled' | 'rejected') => Promise<void>;
  transferSuperAdmin: (targetUser: StaffUser) => Promise<void>;
  saveRoleDefinition: (role: RoleDefinition) => Promise<void>;
  saveBranch: (branch: Branch) => Promise<void>;
  shiftAllRecordsToBranch: (targetBranchId: string) => Promise<{ totalUpdated: number; breakdown: Record<string, number> }>;
  resetOperationalData: () => Promise<{ totalDeleted: number; breakdown: Record<string, number>; skipped: Record<string, string> }>;
  clearRemindersAndNotifications: () => Promise<{ totalDeleted: number; breakdown: Record<string, number> }>;
  exportFullBackupJson: () => Promise<{
    filename: string;
    totalRecords: number;
    counts: Record<string, number>;
    skipped: Record<string, string>;
    storageUrl?: string;
  }>;
  saveShopConfig: (cfg: ShopConfig) => Promise<void>;
  saveDealer: (dealer: Omit<Dealer, 'id'> & { id?: string }) => Promise<void>;
  saveDiagnosticReport: (device: PhoneDevice, report: NonNullable<PhoneDevice['diagnosticReport']>) => Promise<void>;
  broadcastNotificationToAllUsers: (title: string, message: string) => Promise<void>;
  markAppNotificationRead: (notif: AppNotification) => Promise<void>;
  markAllAppNotificationsRead: () => Promise<void>;
}

const DEFAULT_SHOP_CONFIG: ShopConfig = {
  id: 'default',
  shopName: 'M K COMMUNICATION',
  ownerName: 'Store Owner',
  gstin: '29AABCM1234F1Z5',
  phone: '+91 98450 00111',
  email: 'support@mkcommunication.in',
  address: 'MG Road, Bengaluru, Karnataka 560001',
  stateCode: '29',
  invoiceFooter: 'Thank you for your business! Warranty as per invoice terms.',
  staffPin: '1234',
  defaultWarrantyDays: 7,
  defaultPrintFormat: 'A4',
  openingFloatDefault: 5000,
  subscriptionPlan: 'Pro (Unlimited + Full Reports)'
};

const MobiCartContext = createContext<MobiCartContextValue | null>(null);

export const MobiCartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<StaffUser | null>(null);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [rawDevices, setRawDevices] = useState<PhoneDevice[]>([]);
  const [rawTransactions, setRawTransactions] = useState<Transaction[]>([]);
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpReminder[]>([]);
  const [appNotifications, setAppNotifications] = useState<AppNotification[]>([]);
  const [stockTransfers, setStockTransfers] = useState<StockTransfer[]>([]);
  const [stockAudits, setStockAudits] = useState<StockAuditRecord[]>([]);
  const [tacSpecs, setTacSpecs] = useState<TacSpec[]>([]);
  const [cashifyRates, setCashifyRates] = useState<CashifyMarketRate[]>([]);
  const [overrideRequests, setOverrideRequests] = useState<OverrideRequest[]>([]);
  const [repairTickets, setRepairTickets] = useState<RepairTicket[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [restockRequests, setRestockRequests] = useState<RestockRequest[]>([]);
  const [liquidationLots, setLiquidationLots] = useState<LiquidationLot[]>([]);
  const [cashDeposits, setCashDeposits] = useState<CashDeposit[]>([]);
  const [rawBranchAccounts, setRawBranchAccounts] = useState<BranchAccount[]>([]);
  const [rawBranchFundTransfers, setRawBranchFundTransfers] = useState<BranchFundTransfer[]>([]);
  const [rawBranchFundLedger, setRawBranchFundLedger] = useState<BranchFundLedgerEntry[]>([]);
  const [fundSyncError, setFundSyncError] = useState<string | null>(null);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [gstPeriodLocks, setGstPeriodLocks] = useState<GstPeriodLock[]>([]);
  const [rewardLedger, setRewardLedger] = useState<RewardLedgerEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [simSales, setSimSales] = useState<SimSale[]>([]);
  const [pendingItems, setPendingItems] = useState<PendingItem[]>([]);
  const [shopConfig, setShopConfig] = useState<ShopConfig>(DEFAULT_SHOP_CONFIG);
  // Single-device session & security state
  const [securityPolicy, setSecurityPolicy] = useState<SecurityPolicyConfig>(DEFAULT_SECURITY_POLICY);
  const [userSessions, setUserSessions] = useState<UserSessionRecord[]>([]);
  const [securityAuditLogs, setSecurityAuditLogs] = useState<SecurityAuditEvent[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [isSessionVerified, setIsSessionVerified] = useState<boolean>(false);
  const [pendingSessionConflict, setPendingSessionConflict] = useState<PendingSessionConflict | null>(null);
  const [sessionEndedNotice, setSessionEndedNotice] = useState<{ title: string; message: string } | null>(null);
  const [timeoutWarningSeconds, setTimeoutWarningSeconds] = useState<number | null>(null);
  const lastActivityRef = React.useRef<number>(Date.now());
  const sessionAdmittedRef = React.useRef<boolean>(false);
  const loginInFlightRef = React.useRef<boolean>(false);
  const forcedSignOutRef = React.useRef<boolean>(false);

  const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL');
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [syncState, setSyncState] = useState<'online' | 'offline' | 'syncing'>('online');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [retrySeconds, setRetrySeconds] = useState<number>(0);
  const [offlineQueue, setOfflineQueue] = useState<QueuedMutation[]>(readOfflineQueue());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  };

  // Connectivity & latency monitor
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setSyncState('syncing');
      setRetrySeconds(0);
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncState('offline');
      setRetrySeconds(15);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const timer = setInterval(async () => {
      if (!navigator.onLine) {
        setRetrySeconds((s) => (s > 1 ? s - 1 : 15));
        return;
      }
      const start = performance.now();
      try {
        await getDocs(query(collection(db, Collections.SHOP_CONFIG), limit(1)));
        setLatencyMs(Math.round(performance.now() - start));
        setSyncState('online');
      } catch {
        setSyncState('offline');
      }
    }, 15000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      clearInterval(timer);
    };
  }, []);

  // Auth listener + real-time profile & single-device session revocation subscription
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (!fbUser) {
        setCurrentUser(null);
        setCurrentSessionId('');
        setIsSessionVerified(false);
        setPendingSessionConflict(null);
        setTimeoutWarningSeconds(null);
        sessionAdmittedRef.current = false;
        forcedSignOutRef.current = false;
        setAuthLoading(false);
        return;
      }
      unsubProfile = onSnapshot(
        doc(db, Collections.USERS, fbUser.uid),
        async (snap) => {
          if (snap.exists()) {
            const profile = { ...(snap.data() as StaffUser), id: snap.id };
            setCurrentUser(profile);

            // Skip conflict/revocation decisions while loginEmail() is running its explicit handshake
            if (loginInFlightRef.current || forcedSignOutRef.current) {
              setAuthLoading(false);
              return;
            }

            // Blocked account gate (immediate kickout)
            if (profile.accountBlocked === true) {
              forcedSignOutRef.current = true;
              clearStoredLocalSessionId(profile.id);
              sessionAdmittedRef.current = false;
              setIsSessionVerified(false);
              setSessionEndedNotice({
                title: 'Account Blocked',
                message: profile.blockedReason
                  ? `Your account has been blocked: ${profile.blockedReason}. Contact the Super Admin.`
                  : 'Your account has been blocked for security reasons. Contact the Super Admin.'
              });
              try {
                await signOut(auth);
              } catch {
                // ignore
              }
              setAuthLoading(false);
              return;
            }

            const localSid = getStoredLocalSessionId(profile.id);
            const dual = allowsDualDevice(profile.role);
            const remoteSid = dual
              ? getActiveWebSessionId(profile)
              : profile.activeSessionId || '';

            // Case 1: Active admitted session was revoked, cleared, or replaced on another device
            // (For Super Admin & Branch Manager, Android logins occupy the separate activeAndroidSessionId slot.)
            if (sessionAdmittedRef.current && localSid && remoteSid !== localSid) {
              forcedSignOutRef.current = true;
              clearStoredLocalSessionId(profile.id);
              sessionAdmittedRef.current = false;
              setIsSessionVerified(false);
              setCurrentSessionId('');
              setTimeoutWarningSeconds(null);
              const reason = (profile.lastLogoutReason || '').toLowerCase();
              const replaced = Boolean(remoteSid);
              setSessionEndedNotice(
                replaced
                  ? {
                      title: 'Session Ended',
                      message:
                        'Your account was signed in on another device. For security reasons, this session has been closed.'
                    }
                  : {
                      title: 'Session Ended',
                      message: reason.includes('emergency')
                        ? 'All active sessions were closed by the Super Admin. Please sign in again.'
                        : reason.includes('admin') || reason.includes('terminated')
                          ? 'Your session was closed by an administrator. Please sign in again.'
                          : reason.includes('all devices')
                            ? 'You were logged out from all devices. Please sign in again.'
                            : 'For security reasons, this session has been closed. Please sign in again.'
                    }
              );
              try {
                await signOut(auth);
              } catch {
                // ignore
              }
              setAuthLoading(false);
              return;
            }

            // Case 2: Page reload on an already authorized browser tab
            if (!sessionAdmittedRef.current && isUserApproved(profile)) {
              if (localSid && remoteSid === localSid) {
                // Check server-side expiry if configured
                if (profile.sessionExpiresAt && profile.sessionExpiresAt > 0 && Date.now() >= profile.sessionExpiresAt) {
                  forcedSignOutRef.current = true;
                  clearStoredLocalSessionId(profile.id);
                  setIsSessionVerified(false);
                  setSessionEndedNotice({
                    title: 'Session Expired',
                    message: 'Your session expired due to inactivity. Please sign in again.'
                  });
                  try {
                    await terminateUserSession({
                      userId: profile.id,
                      sessionId: localSid,
                      status: 'Expired',
                      reason: 'Automatic inactivity timeout'
                    });
                    await signOut(auth);
                  } catch {
                    // ignore
                  }
                  setAuthLoading(false);
                  return;
                }
                setCurrentSessionId(localSid);
                setIsSessionVerified(true);
                sessionAdmittedRef.current = true;
                lastActivityRef.current = Date.now();
              } else if (remoteSid && remoteSid !== localSid) {
                // Another device on the same slot holds the active session — hold at conflict popup
                setPendingSessionConflict({
                  uid: profile.id,
                  user: profile,
                  existingSessionId: remoteSid,
                  deviceLabel: (dual ? profile.activeWebSessionDevice : profile.activeSessionDevice) || profile.activeSessionDevice || 'Another Device',
                  lastActivityAt: (dual ? profile.activeWebSessionLastActivityAt : profile.activeSessionLastActivityAt) || profile.activeSessionLoginAt || Date.now(),
                  approxLocation: (dual ? profile.activeWebSessionLocation : profile.activeSessionLocation) || '',
                  dualDeviceAllowed: dual
                });
                setIsSessionVerified(false);
              } else {
                // Migration: existing logged-in user before single-device session fields existed
                try {
                  const ses = await createOrReplaceUserSession({
                    user: profile,
                    policy: DEFAULT_SECURITY_POLICY
                  });
                  setCurrentSessionId(ses.id);
                  setIsSessionVerified(true);
                  sessionAdmittedRef.current = true;
                  lastActivityRef.current = Date.now();
                } catch {
                  setIsSessionVerified(false);
                }
              }
            }
          } else {
            setCurrentUser({
              id: fbUser.uid,
              name: fbUser.email?.split('@')[0] || 'User',
              email: fbUser.email || '',
              phone: fbUser.phoneNumber || '',
              role: 'Seller',
              roleId: 'role-seller',
              branchId: '',
              storeId: 'default',
              status: 'pending',
              pinCode: '1234',
              createdAt: Date.now()
            });
          }
          setAuthLoading(false);
        },
        () => setAuthLoading(false)
      );
    });
    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const activeRole = useMemo(() => resolveRoleForUser(currentUser, roles), [currentUser, roles]);
  const isApproved = useMemo(() => isUserApproved(currentUser), [currentUser]);
  const isSeller = useMemo(() => isSellerRestricted(currentUser, activeRole), [currentUser, activeRole]);
  const isAdmin = useMemo(() => isAdminOrAbove(currentUser, activeRole), [currentUser, activeRole]);
  const isSuperAdmin = useMemo(() => isSuperAdminUser(currentUser), [currentUser]);

  // Enforce assigned branch lock for non-multi-branch roles
  useEffect(() => {
    if (currentUser && activeRole.branchRestriction !== 'ALL_BRANCHES' && currentUser.branchId && currentUser.branchId !== 'ALL') {
      setSelectedBranchId(currentUser.branchId);
    }
  }, [currentUser, activeRole]);

  // Subscribe to Firestore collections once signed in & approved
  useEffect(() => {
    if (!firebaseUser) return;
    const unsubs: (() => void)[] = [];
    const bind = <T extends { id?: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      onErr?: (err: Error) => void
    ) => {
      unsubs.push(
        onSnapshot(
          collection(db, colName),
          (snap) => {
            setter(snap.docs.map((d) => ({ ...(d.data() as T), id: d.id })));
            if (onErr) setFundSyncError(null);
          },
          (err) => {
            console.warn(`[MobiCart] Firestore listener error on "${colName}":`, err.message);
            if (onErr) onErr(err);
          }
        )
      );
    };

    bind<Branch>(Collections.BRANCHES, setBranches);
    bind<RoleDefinition>(Collections.ROLES, setRoles);
    bind<StaffUser>(Collections.USERS, setUsers);

    if (isApproved) {
      bind<PhoneDevice>(Collections.DEVICES, setRawDevices);
      bind<Transaction>(Collections.TRANSACTIONS, setRawTransactions);
      bind<Dealer>(Collections.DEALERS, setDealers);
      bind<LedgerEntry>(Collections.LEDGER_ENTRIES, setLedgerEntries);
      bind<FollowUpReminder>(Collections.FOLLOW_UPS, setFollowUps);
      bind<AppNotification>(Collections.APP_NOTIFICATIONS, setAppNotifications);
      bind<StockTransfer>(Collections.STOCK_TRANSFERS, setStockTransfers);
      bind<StockAuditRecord>(Collections.STOCK_AUDITS, setStockAudits);
      bind<TacSpec>(Collections.TAC_CATALOG, setTacSpecs);
      bind<CashifyMarketRate>(Collections.CASHIFY_RATES, setCashifyRates);
      bind<OverrideRequest>(Collections.OVERRIDE_REQUESTS, setOverrideRequests);
      bind<RepairTicket>(Collections.REPAIR_TICKETS, setRepairTickets);
      bind<ReturnRequest>(Collections.RETURN_REQUESTS, setReturnRequests);
      bind<RestockRequest>(Collections.RESTOCK_REQUESTS, setRestockRequests);
      bind<LiquidationLot>(Collections.LIQUIDATION_LOTS, setLiquidationLots);
      bind<CashDeposit>(Collections.CASH_DEPOSITS, setCashDeposits);
      const onFundErr = (err: Error) =>
        setFundSyncError(`Cash & Wallet sync error: ${err.message || 'Check Firestore permissions.'}`);
      bind<BranchAccount>(Collections.BRANCH_ACCOUNTS, setRawBranchAccounts, onFundErr);
      bind<BranchFundTransfer>(Collections.BRANCH_FUND_TRANSFERS, setRawBranchFundTransfers, onFundErr);
      bind<BranchFundLedgerEntry>(Collections.BRANCH_FUND_LEDGER, setRawBranchFundLedger, onFundErr);
      bind<PurchaseOrder>(Collections.PURCHASE_ORDERS, setPurchaseOrders);
      bind<ExpenseEntry>(Collections.EXPENSES, setExpenses);
      bind<GstPeriodLock>(Collections.GST_PERIOD_LOCKS, setGstPeriodLocks);
      bind<RewardLedgerEntry>(Collections.REWARD_LEDGER, setRewardLedger);
      bind<AuditLogEntry>(Collections.AUDIT_LOGS, setAuditLogs);
      bind<SimSale>(Collections.SIM_SALES, setSimSales);
      bind<PendingItem>(Collections.PENDING_ITEMS, setPendingItems);
      // Scope user_sessions listener to own sessions for non-Super-Admins (matches Firestore rules)
      unsubs.push(
        onSnapshot(
          isSuperAdmin
            ? collection(db, Collections.USER_SESSIONS)
            : query(collection(db, Collections.USER_SESSIONS), where('userId', '==', firebaseUser.uid)),
          (snap) => {
            setUserSessions(snap.docs.map((d) => ({ ...(d.data() as UserSessionRecord), id: d.id })));
          },
          (err) => {
            console.warn('[MobiCart] Firestore listener error on "user_sessions":', err.message);
          }
        )
      );
      if (isSuperAdmin) {
        bind<SecurityAuditEvent>(Collections.SECURITY_AUDIT_LOGS, setSecurityAuditLogs);
      } else {
        setSecurityAuditLogs([]);
      }
      unsubs.push(
        onSnapshot(doc(db, Collections.SECURITY_CONFIG, 'policy'), (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Partial<SecurityPolicyConfig>;
            setSecurityPolicy({
              ...DEFAULT_SECURITY_POLICY,
              ...raw,
              singleDeviceEnabled: true,
              roleTimeoutsMinutes: {
                ...DEFAULT_SECURITY_POLICY.roleTimeoutsMinutes,
                ...(raw.roleTimeoutsMinutes || {})
              }
            });
          }
        })
      );
      unsubs.push(
        onSnapshot(doc(db, Collections.SHOP_CONFIG, 'default'), (snap) => {
          if (snap.exists()) {
            setShopConfig({ ...DEFAULT_SHOP_CONFIG, ...(snap.data() as ShopConfig), id: snap.id });
          }
        })
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [firebaseUser, isApproved, isSuperAdmin]);

  // Flush queued mutations when online
  useEffect(() => {
    if (!isOnline || offlineQueue.length === 0 || !isApproved) return;
    let active = true;
    const flush = async () => {
      const remaining: QueuedMutation[] = [];
      for (const item of offlineQueue) {
        try {
          await addDoc(collection(db, item.collection), item.payload);
        } catch {
          remaining.push({ ...item, retries: item.retries + 1 });
        }
      }
      if (active) {
        writeOfflineQueue(remaining);
        setOfflineQueue(remaining);
      }
    };
    flush();
    return () => {
      active = false;
    };
  }, [isOnline, isApproved, offlineQueue.length]);

  const branchScopeFilter = <T extends { branchId?: string }>(items: T[]): T[] => {
    if (selectedBranchId === 'ALL' && activeRole.branchRestriction === 'ALL_BRANCHES') return items;
    const target = selectedBranchId !== 'ALL' ? selectedBranchId : currentUser?.branchId;
    if (!target || target === 'ALL') return items;
    return items.filter((i) => i.branchId === target);
  };

  // Strict Cost & Profit Concealment projection
  const devices = useMemo(
    () => branchScopeFilter(rawDevices).map((d) => sanitizeDeviceForRole(d, activeRole)),
    [rawDevices, selectedBranchId, activeRole, currentUser]
  );

  const transactions = useMemo(
    () =>
      branchScopeFilter(rawTransactions)
        .map((t) => sanitizeTxnForRole(t, activeRole))
        .sort((a, b) => b.timestamp - a.timestamp),
    [rawTransactions, selectedBranchId, activeRole, currentUser]
  );

  const hasPermission = (
    moduleKey: string,
    action: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export' = 'view'
  ) => hasModulePerm(currentUser, activeRole, moduleKey, action);

  const branchName = (branchId: string) => {
    if (branchId === 'ALL') return 'All Branches';
    return branches.find((b) => b.id === branchId)?.name || branchId || 'Main Branch';
  };

  const activeWriteBranch = () => {
    if (selectedBranchId !== 'ALL') return selectedBranchId;
    return currentUser?.branchId && currentUser.branchId !== 'ALL'
      ? currentUser.branchId
      : branches[0]?.id || 'branch-kora';
  };

  const logAudit = async (entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'userId' | 'userName' | 'role'>) => {
    if (!currentUser) return;
    await addDoc(collection(db, Collections.AUDIT_LOGS), {
      ...entry,
      timestamp: Date.now(),
      userId: currentUser.id,
      userName: currentUser.name,
      role: activeRole.name
    });
  };

  const stripUndefined = <T,>(obj: T): T => {
    if (Array.isArray(obj)) {
      return obj.map((v) => stripUndefined(v)) as unknown as T;
    }
    if (obj && typeof obj === 'object') {
      const entries = Object.entries(obj as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, stripUndefined(v)]);
      return Object.fromEntries(entries) as T;
    }
    return obj;
  };

  const generateSeqNumber = async (key: string, prefix: string): Promise<string> => {
    const seqRef = doc(db, Collections.SYSTEM_SEQUENCES, key);
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const customPrefix = shopConfig.idPrefixes?.[key] || prefix;
    try {
      const nextNum = await runTransaction(db, async (tx) => {
        const snap = await tx.get(seqRef);
        const cur = snap.exists() ? Number((snap.data() as { count?: number }).count || 0) : 0;
        const next = cur + 1;
        tx.set(seqRef, { count: next, updatedAt: Date.now() }, { merge: true });
        return next;
      });
      return `${customPrefix}-${today}-${String(nextNum).padStart(3, '0')}`;
    } catch {
      return `${customPrefix}-${today}-${Math.floor(100 + Math.random() * 900)}`;
    }
  };

  // Inactivity timeout monitor (only genuine user actions in visible tab reset timer)
  useEffect(() => {
    if (!firebaseUser || !isApproved || !isSessionVerified || !currentUser || !currentSessionId) {
      setTimeoutWarningSeconds(null);
      return;
    }
    const timeoutMin = getRoleTimeoutMinutes(currentUser.role, securityPolicy);
    if (timeoutMin <= 0) {
      // "Till logout" mode
      setTimeoutWarningSeconds(null);
      return;
    }
    const timeoutMs = timeoutMin * 60 * 1000;
    const warningMs = 2 * 60 * 1000;
    let lastHeartbeat = 0;

    const markActive = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      lastActivityRef.current = now;
      setTimeoutWarningSeconds(null);
      if (now - lastHeartbeat > 60 * 1000) {
        lastHeartbeat = now;
        void touchUserSessionActivity(currentUser.id, currentSessionId, now + timeoutMs);
      }
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const timer = setInterval(async () => {
      const remaining = timeoutMs - (Date.now() - lastActivityRef.current);
      if (remaining <= 0) {
        clearInterval(timer);
        forcedSignOutRef.current = true;
        sessionAdmittedRef.current = false;
        setIsSessionVerified(false);
        setTimeoutWarningSeconds(null);
        clearStoredLocalSessionId(currentUser.id);
        setSessionEndedNotice({
          title: 'Session Expired',
          message: 'Your session expired due to inactivity. Please sign in again.'
        });
        await terminateUserSession({
          userId: currentUser.id,
          sessionId: currentSessionId,
          status: 'Expired',
          reason: 'Automatic inactivity timeout'
        });
        await appendSecurityAuditEvent({
          eventType: 'Automatic Timeout',
          userId: currentUser.id,
          userName: currentUser.name,
          userEmail: currentUser.email,
          role: currentUser.role,
          branchId: currentUser.branchId,
          sessionId: currentSessionId,
          deviceLabel: detectDeviceInfo().deviceLabel,
          details: `Session automatically closed after ${timeoutMin} minute(s) of inactivity.`
        });
        await signOut(auth);
      } else if (remaining <= warningMs) {
        setTimeoutWarningSeconds(Math.ceil(remaining / 1000));
      } else {
        setTimeoutWarningSeconds(null);
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      clearInterval(timer);
    };
  }, [firebaseUser, isApproved, isSessionVerified, currentUser?.id, currentUser?.role, currentSessionId, securityPolicy]);

  const stayLoggedIn = () => {
    const now = Date.now();
    lastActivityRef.current = now;
    setTimeoutWarningSeconds(null);
    if (currentUser && currentSessionId) {
      const timeoutMin = getRoleTimeoutMinutes(currentUser.role, securityPolicy);
      const nextExp = timeoutMin > 0 ? now + timeoutMin * 60 * 1000 : 0;
      void touchUserSessionActivity(currentUser.id, currentSessionId, nextExp);
    }
  };

  const loginEmail = async (email: string, pass: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const lockMs = getLoginLockoutRemainingMs(cleanEmail);
    if (lockMs > 0) {
      const mins = Math.ceil(lockMs / 60000);
      throw new Error(`Too many failed login attempts. Try again in ${mins} minute(s).`);
    }

    setSessionEndedNotice(null);
    loginInFlightRef.current = true;
    forcedSignOutRef.current = false;
    try {
      let cred;
      try {
        cred = await signInWithEmailAndPassword(auth, cleanEmail, pass);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/too-many-requests') {
          throw new Error('Too many failed attempts. Please wait a few minutes or use Forgot Password.');
        }
        if (code === 'auth/user-disabled') {
          throw new Error('This account has been disabled in Firebase Authentication. Contact the Super Admin.');
        }
        if (code === 'auth/network-request-failed') {
          throw new Error('Network error while connecting to Firebase. Check your internet connection and try again.');
        }
        if (code === 'auth/operation-not-allowed') {
          throw new Error('Email/Password sign-in is disabled in Firebase Console.');
        }
        const isCredentialError =
          code === 'auth/invalid-credential' ||
          code === 'auth/invalid-login-credentials' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found' ||
          code === 'auth/invalid-email';
        if (!isCredentialError) {
          throw new Error(`Sign-in error (${code || 'unknown'}). Please try again.`);
        }
        const res = recordFailedLoginAttempt(cleanEmail, securityPolicy);
        const lockNote =
          res.lockedMs > 0
            ? ` Account temporarily locked for ${Math.ceil(res.lockedMs / 60000)} minute(s).`
            : '';
        // Non-enumerating failure message for credential errors only
        throw new Error(`Invalid email or password.${lockNote}`);
      }

      clearFailedLoginAttempts(cleanEmail);
      const uid = cred.user.uid;
      const userSnap = await getDoc(doc(db, Collections.USERS, uid));
      const profile: StaffUser = userSnap.exists()
        ? ({ ...(userSnap.data() as StaffUser), id: userSnap.id })
        : {
            id: uid,
            name: cred.user.email?.split('@')[0] || 'User',
            email: cred.user.email || cleanEmail,
            phone: cred.user.phoneNumber || '',
            role: 'Sales Person',
            roleId: 'role-seller',
            branchId: '',
            storeId: 'default',
            status: 'pending',
            pinCode: '1234',
            createdAt: Date.now()
          };

      setCurrentUser(profile);

      if (profile.accountBlocked === true) {
        await appendSecurityAuditEvent({
          eventType: 'Failed Login',
          userId: profile.id,
          userName: profile.name,
          userEmail: profile.email,
          role: profile.role,
          branchId: profile.branchId,
          deviceLabel: detectDeviceInfo().deviceLabel,
          details: 'Login denied because account is blocked.'
        });
        await signOut(auth);
        throw new Error(
          profile.blockedReason
            ? `Your account is blocked: ${profile.blockedReason}. Contact the Super Admin.`
            : 'Your account is blocked. Contact the Super Admin.'
        );
      }

      if (!isUserApproved(profile)) {
        setIsSessionVerified(false);
        return;
      }

      const localSid = getStoredLocalSessionId(profile.id);
      const dual = allowsDualDevice(profile.role);
      const remoteSid = dual ? getActiveWebSessionId(profile) : profile.activeSessionId || '';
      const remoteExpired = Boolean(profile.sessionExpiresAt && profile.sessionExpiresAt > 0 && Date.now() >= profile.sessionExpiresAt);

      if (securityPolicy.singleDeviceEnabled && remoteSid && remoteSid !== localSid && !remoteExpired) {
        // Hold login and show "Account Already Logged In" popup
        setPendingSessionConflict({
          uid: profile.id,
          user: profile,
          existingSessionId: remoteSid,
          deviceLabel: (dual ? profile.activeWebSessionDevice : profile.activeSessionDevice) || profile.activeSessionDevice || 'Another Device',
          lastActivityAt: (dual ? profile.activeWebSessionLastActivityAt : profile.activeSessionLastActivityAt) || profile.activeSessionLoginAt || Date.now(),
          approxLocation: (dual ? profile.activeWebSessionLocation : profile.activeSessionLocation) || '',
          dualDeviceAllowed: dual
        });
        setIsSessionVerified(false);
        return;
      }

      const branchLabel = branches.find((b) => b.id === profile.branchId)?.name || profile.branchId || '';
      const ses = await createOrReplaceUserSession({
        user: profile,
        branchName: branchLabel,
        policy: securityPolicy
      });
      setCurrentSessionId(ses.id);
      setIsSessionVerified(true);
      sessionAdmittedRef.current = true;
      lastActivityRef.current = Date.now();
    } finally {
      loginInFlightRef.current = false;
    }
  };

  const confirmReplaceSession = async () => {
    if (!pendingSessionConflict) return;
    const { user, existingSessionId } = pendingSessionConflict;
    const branchLabel = branches.find((b) => b.id === user.branchId)?.name || user.branchId || '';
    const ses = await createOrReplaceUserSession({
      user,
      branchName: branchLabel,
      policy: securityPolicy,
      replaceExistingSessionId: existingSessionId
    });
    setPendingSessionConflict(null);
    setCurrentSessionId(ses.id);
    setIsSessionVerified(true);
    sessionAdmittedRef.current = true;
    lastActivityRef.current = Date.now();
    showToast('Previous device session closed. You are now signed in.');
  };

  const cancelPendingSessionConflict = async () => {
    forcedSignOutRef.current = true;
    setPendingSessionConflict(null);
    setIsSessionVerified(false);
    sessionAdmittedRef.current = false;
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  };

  const dismissSessionEndedNotice = () => setSessionEndedNotice(null);

  const registerAccount = async (name: string, email: string, phone: string, pass: string, role: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
    const existing = await getDocs(query(collection(db, Collections.USERS), limit(1)));
    const isFirst = existing.empty;
    const profile: StaffUser = {
      id: cred.user.uid,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      role: isFirst ? 'Super Admin' : role,
      roleId: isFirst ? 'role-super-admin' : 'role-seller',
      branchId: isFirst ? 'ALL' : '',
      storeId: 'default',
      status: isFirst ? 'approved' : 'pending',
      isApproved: isFirst,
      pinCode: '1234',
      rewardPoints: 0,
      createdAt: Date.now()
    };
    await setDoc(doc(db, Collections.USERS, cred.user.uid), profile);
    return { pending: !isFirst };
  };

  const resetPassword = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch {
      // Swallow user-not-found to prevent account enumeration
    }
    await appendSecurityAuditEvent({
      eventType: 'Password Reset Requested',
      userEmail: cleanEmail,
      deviceLabel: detectDeviceInfo().deviceLabel,
      details: `Password reset email requested for ${cleanEmail}.`
    });
  };

  const logout = async () => {
    forcedSignOutRef.current = true;
    const user = currentUser;
    const sid = currentSessionId || (user ? getStoredLocalSessionId(user.id) : '');
    if (user) {
      clearStoredLocalSessionId(user.id);
      try {
        await terminateUserSession({
          userId: user.id,
          sessionId: sid,
          status: 'Logged Out',
          reason: 'User logged out'
        });
        await appendSecurityAuditEvent({
          eventType: 'User Logout',
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          role: user.role,
          branchId: user.branchId,
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          sessionId: sid,
          deviceLabel: detectDeviceInfo().deviceLabel,
          details: 'User signed out manually.'
        });
      } catch {
        // continue signing out even if offline
      }
    }
    sessionAdmittedRef.current = false;
    setIsSessionVerified(false);
    setCurrentSessionId('');
    setTimeoutWarningSeconds(null);
    await signOut(auth);
  };

  const logoutAllDevices = async (targetUser?: StaffUser): Promise<number> => {
    const target = targetUser || currentUser;
    if (!target) return 0;
    const isSelf = target.id === currentUser?.id;
    if (!isSelf && !isSuperAdmin) {
      throw new Error('Only Super Admin can terminate other users’ sessions.');
    }
    const reason = isSelf
      ? 'Logged out from all devices by user'
      : `Terminated by admin (${currentUser?.name || 'Super Admin'})`;
    const status = isSelf ? 'Logged Out' : 'Terminated by Admin';
    const count = await revokeAllSessionsForUser({ targetUser: target, status, reason });
    await appendSecurityAuditEvent({
      eventType: isSelf ? 'Logout All Devices' : 'Admin Force Logout',
      userId: target.id,
      userName: target.name,
      userEmail: target.email,
      role: target.role,
      branchId: target.branchId,
      actorId: currentUser?.id,
      actorName: currentUser?.name,
      actorRole: currentUser?.role,
      details: `${reason}. Revoked ${count} active session(s).`
    });
    if (isSelf) {
      forcedSignOutRef.current = true;
      clearStoredLocalSessionId(target.id);
      sessionAdmittedRef.current = false;
      setIsSessionVerified(false);
      setCurrentSessionId('');
      setSessionEndedNotice({
        title: 'Logged Out from All Devices',
        message: 'All active sessions associated with your account have been closed.'
      });
      await signOut(auth);
    } else {
      showToast(`Force logged out ${target.name}.`);
    }
    return count;
  };

  const terminateSpecificSession = async (session: UserSessionRecord): Promise<void> => {
    const isSelf = session.userId === currentUser?.id;
    if (!isSelf && !isSuperAdmin) {
      throw new Error('Only Super Admin can terminate other users’ sessions.');
    }
    const reason = isSelf
      ? 'Session terminated by user'
      : `Terminated by admin (${currentUser?.name || 'Super Admin'})`;
    await terminateUserSession({
      userId: session.userId,
      sessionId: session.id,
      status: isSelf ? 'Logged Out' : 'Terminated by Admin',
      reason
    });
    await appendSecurityAuditEvent({
      eventType: isSelf ? 'User Logout' : 'Admin Force Logout',
      userId: session.userId,
      userName: session.userName,
      userEmail: session.userEmail,
      role: session.role,
      branchId: session.branchId,
      actorId: currentUser?.id,
      actorName: currentUser?.name,
      actorRole: currentUser?.role,
      sessionId: session.id,
      deviceLabel: session.deviceLabel,
      details: `${reason} (${session.deviceLabel}).`
    });
    if (isSelf && session.id === currentSessionId) {
      await logout();
    } else {
      showToast('Session terminated.');
    }
  };

  const emergencyLogoutAllUsers = async (adminPassword: string): Promise<number> => {
    if (!isSuperAdmin || !currentUser || !firebaseUser?.email) {
      throw new Error('Only Super Admin can execute emergency logout.');
    }
    if (!adminPassword) {
      throw new Error('Re-enter your Super Admin password to confirm.');
    }
    // Step-up authentication check
    const cred = EmailAuthProvider.credential(firebaseUser.email, adminPassword);
    await reauthenticateWithCredential(firebaseUser, cred);

    let revokedTotal = 0;
    for (const u of users) {
      const count = await revokeAllSessionsForUser({
        targetUser: u,
        status: 'Terminated by Admin',
        reason: `Emergency Logout All Users by ${currentUser.name || 'Super Admin'}`
      });
      revokedTotal += count;
    }
    await appendSecurityAuditEvent({
      eventType: 'Emergency Logout All',
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      details: `Emergency logout executed across all branches (${users.length} users, ${revokedTotal} active sessions closed).`
    });
    forcedSignOutRef.current = true;
    clearStoredLocalSessionId(currentUser.id);
    sessionAdmittedRef.current = false;
    setIsSessionVerified(false);
    setCurrentSessionId('');
    setSessionEndedNotice({
      title: 'Emergency Logout Executed',
      message: 'All active sessions across all branches were closed. Please sign in again.'
    });
    await signOut(auth);
    return revokedTotal;
  };

  const setUserBlockedStatus = async (targetUser: StaffUser, blocked: boolean, reason = '') => {
    if (!isSuperAdmin || !currentUser) {
      throw new Error('Only Super Admin can block or unblock user accounts.');
    }
    if (blocked && targetUser.id === currentUser.id) {
      throw new Error('You cannot block your own Super Admin account.');
    }
    if (blocked) {
      const check = canDeactivateUser(targetUser, users);
      if (!check.allowed) throw new Error(check.reason);
      await revokeAllSessionsForUser({
        targetUser,
        status: 'Blocked',
        reason: reason.trim() || 'Account blocked by Super Admin'
      });
    }
    await updateDoc(doc(db, Collections.USERS, targetUser.id), {
      accountBlocked: blocked,
      blockedReason: blocked ? reason.trim() || 'Blocked by Super Admin' : '',
      blockedAt: blocked ? Date.now() : 0,
      blockedBy: blocked ? currentUser.name || 'Super Admin' : '',
      status: blocked ? 'disabled' : 'approved',
      isApproved: !blocked
    });
    await appendSecurityAuditEvent({
      eventType: blocked ? 'Account Blocked' : 'Account Unblocked',
      userId: targetUser.id,
      userName: targetUser.name,
      userEmail: targetUser.email,
      role: targetUser.role,
      branchId: targetUser.branchId,
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      details: blocked
        ? `Account blocked. Reason: ${reason.trim() || 'No reason provided'}.`
        : 'Account access restored by Super Admin.'
    });
    showToast(blocked ? `${targetUser.name} has been blocked.` : `${targetUser.name} access restored.`);
  };

  const changeOwnPassword = async (currentPassword: string, newPassword: string) => {
    if (!firebaseUser || !firebaseUser.email || !currentUser) {
      throw new Error('No active user session found.');
    }
    const check = validateStrongPassword(newPassword, securityPolicy);
    if (!check.valid) {
      throw new Error(`Weak password: ${check.errors.join(', ')}.`);
    }
    const cred = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
    await reauthenticateWithCredential(firebaseUser, cred);
    await updatePassword(firebaseUser, newPassword);
    await revokeAllSessionsForUser({
      targetUser: currentUser,
      status: 'Logged Out',
      reason: 'Password changed — please sign in again'
    });
    await appendSecurityAuditEvent({
      eventType: 'Password Changed',
      userId: currentUser.id,
      userName: currentUser.name,
      userEmail: currentUser.email,
      role: currentUser.role,
      branchId: currentUser.branchId,
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      details: 'Password updated successfully. All active sessions revoked.'
    });
    forcedSignOutRef.current = true;
    clearStoredLocalSessionId(currentUser.id);
    sessionAdmittedRef.current = false;
    setIsSessionVerified(false);
    setCurrentSessionId('');
    setSessionEndedNotice({
      title: 'Password Updated',
      message: 'Your password was changed and existing sessions were closed. Please sign in with your new password.'
    });
    await signOut(auth);
  };

  const saveSecurityPolicyConfig = async (patch: Partial<SecurityPolicyConfig>) => {
    if (!isSuperAdmin || !currentUser) {
      throw new Error('Only Super Admin can update security settings.');
    }
    const next: SecurityPolicyConfig = {
      ...securityPolicy,
      ...patch,
      singleDeviceEnabled: true, // Always enforced
      otpEnabled: false, // Deferred per configuration
      roleTimeoutsMinutes: {
        ...securityPolicy.roleTimeoutsMinutes,
        ...(patch.roleTimeoutsMinutes || {})
      }
    };
    await saveSecurityPolicyDoc(next, currentUser);
    await appendSecurityAuditEvent({
      eventType: 'Security Settings Changed',
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      details: `Updated security policy (timeouts: SA ${next.roleTimeoutsMinutes.superAdmin}m / BM ${next.roleTimeoutsMinutes.branchManager}m / SP ${next.roleTimeoutsMinutes.salesPerson}m; max fails: ${next.failedLoginMaxAttempts}; lock: ${next.failedLoginLockoutMinutes}m; min pass: ${next.passwordMinLength}).`
    });
    showToast('Security policy saved.');
  };

  const uploadCompressedImage = async (blobOrFile: Blob, folder: string, prefix: string): Promise<string> => {
    const compressToDataUrl = (maxDim: number, quality: number) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('Invalid or unsupported image format.'));
          img.onload = () => {
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, width);
            canvas.height = Math.max(1, height);
            const ctx = canvas.getContext('2d');
            ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', quality));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(blobOrFile);
      });

    const dataUrl = await compressToDataUrl(1280, 0.72);

    try {
      const resp = await fetch(dataUrl);
      const compressedBlob = await resp.blob();
      const cleanPrefix = (prefix || 'photo').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);
      const storageRef = ref(storage, `mobicart/${folder}/${cleanPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`);
      await uploadBytes(storageRef, compressedBlob, { contentType: 'image/jpeg' });
      return await getDownloadURL(storageRef);
    } catch (err) {
      console.warn('[Storage] uploadCompressedImage failed, using compact inline fallback:', err);
      // Compact inline fallback keeps multi-photo payloads safely under Firestore's 1MB doc limit
      return await compressToDataUrl(720, 0.5);
    }
  };

  const uploadFileToStorage = async (
    blobOrFile: Blob,
    folder: string,
    fileName: string,
    contentType?: string
  ): Promise<string> => {
    const safeFolder = (folder || 'documents').replace(/[^a-zA-Z0-9_/-]/g, '_').replace(/^\/+|\/+$/g, '');
    const rawName = (fileName || `file_${Date.now()}`).trim();
    const dotIdx = rawName.lastIndexOf('.');
    const base = (dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'file';
    const ext = dotIdx > 0 ? rawName.slice(dotIdx).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12) : '';
    const resolvedType =
      contentType ||
      blobOrFile.type ||
      (ext.toLowerCase() === '.pdf'
        ? 'application/pdf'
        : ext.toLowerCase() === '.png'
          ? 'image/png'
          : ext.toLowerCase() === '.csv'
            ? 'text/csv'
            : ext.toLowerCase() === '.xlsx'
              ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
              : ext.toLowerCase() === '.json'
                ? 'application/json'
                : 'application/octet-stream');
    const finalPath = `mobicart/${safeFolder}/${base}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`;
    const storageRef = ref(storage, finalPath);
    await uploadBytes(storageRef, blobOrFile, { contentType: resolvedType });
    return await getDownloadURL(storageRef);
  };

  const attachFilesToRecords: MobiCartContextValue['attachFilesToRecords'] = async ({
    txnId,
    deviceIds,
    repairTicketId,
    patch
  }) => {
    const ops: Promise<unknown>[] = [];
    if (txnId) {
      const txnPatch = stripUndefined({
        photoUrls: patch.photoUrls,
        documentUrls: patch.documentUrls,
        invoicePdfUrl: patch.invoicePdfUrl,
        sourceFileUrl: patch.sourceFileUrl
      });
      if (Object.keys(txnPatch).length) {
        ops.push(setDoc(doc(db, Collections.TRANSACTIONS, txnId), txnPatch, { merge: true }));
      }
    }
    if (deviceIds && deviceIds.length > 0) {
      const devPatch = stripUndefined({
        invoicePdfUrl: patch.invoicePdfUrl,
        shapathPdfUrl: patch.shapathPdfUrl,
        sourceFileUrl: patch.sourceFileUrl,
        purchaseDocumentUrls: patch.purchaseDocumentUrls,
        salePhotoUrls: patch.salePhotoUrls,
        saleDocumentUrls: patch.saleDocumentUrls
      });
      if (Object.keys(devPatch).length) {
        deviceIds.forEach((dId) => {
          ops.push(setDoc(doc(db, Collections.DEVICES, dId), devPatch, { merge: true }));
        });
      }
    }
    if (repairTicketId) {
      const repPatch = stripUndefined({
        documentUrls: patch.documentUrls,
        repairPdfUrl: patch.repairPdfUrl
      });
      if (Object.keys(repPatch).length) {
        ops.push(setDoc(doc(db, Collections.REPAIR_TICKETS, repairTicketId), repPatch, { merge: true }));
      }
    }
    await Promise.all(ops);
  };

  const submitCustomerPurchase = async (
    deviceInput: Omit<PhoneDevice, 'id'>,
    reminders: Partial<FollowUpReminder>[] = []
  ): Promise<string> => {
    const branchId = deviceInput.branchId && deviceInput.branchId !== 'ALL' ? deviceInput.branchId : activeWriteBranch();
    const invNo = await generateSeqNumber('PURCHASE', 'PUR');
    const devRef = doc(collection(db, Collections.DEVICES));
    const batch = writeBatch(db);
    const fullDevice = stripUndefined<PhoneDevice>({
      ...deviceInput,
      id: devRef.id,
      branchId,
      devicePhotoUrls: Array.from(new Set((deviceInput.devicePhotoUrls || []).filter((u) => Boolean(u && u.trim())))),
      kycImageUrls: Array.from(new Set((deviceInput.kycImageUrls || []).filter((u) => Boolean(u && u.trim())))),
      purchaseDocumentUrls: Array.from(new Set((deviceInput.purchaseDocumentUrls || []).filter((u) => Boolean(u && u.trim())))),
      sellerSignatureUrl: (deviceInput.sellerSignatureUrl || '').trim(),
      ...toStandardStockRecord(deviceInput, branchName(branchId))
    });
    batch.set(devRef, fullDevice);

    const dueAmount = Math.max(0, fullDevice.buyPrice - fullDevice.paidAmount);
    const txnRef = doc(collection(db, Collections.TRANSACTIONS));
    batch.set(txnRef, stripUndefined({
      id: txnRef.id,
      branchId,
      type: TransactionType.CUSTOMER_BUY,
      invoiceNumber: invNo,
      deviceId: devRef.id,
      imei: fullDevice.imei,
      itemTitle: `${fullDevice.brand} ${fullDevice.model} ${fullDevice.storage}`.trim(),
      partyId: fullDevice.customerPhone,
      partyName: fullDevice.customerName,
      partyPhone: fullDevice.customerPhone,
      amount: fullDevice.buyPrice,
      discount: 0,
      costBasis: fullDevice.buyPrice,
      profit: 0,
      paidAmount: fullDevice.paidAmount,
      cashAmount: fullDevice.cashPaid,
      upiAmount: fullDevice.upiPaid,
      dueAmount,
      dueDate: fullDevice.purchasedAt + 7 * 86400000,
      warrantyDays: fullDevice.warrantyDays,
      gstNumber: '',
      paymentMode: fullDevice.paymentMode,
      paymentStatus: fullDevice.paymentStatus,
      itemCount: 1,
      photoUrls: [...(fullDevice.devicePhotoUrls || []), ...(fullDevice.kycImageUrls || [])],
      documentUrls: fullDevice.purchaseDocumentUrls || [],
      staffUserId: currentUser?.id || '',
      staffName: currentUser?.name || '',
      timestamp: fullDevice.purchasedAt,
      notes: fullDevice.notes || ''
    }));

    if (dueAmount > 0) {
      const lRef = doc(collection(db, Collections.LEDGER_ENTRIES));
      batch.set(lRef, {
        id: lRef.id,
        branchId,
        partyType: 'CustomerBuyDue',
        partyId: fullDevice.customerPhone || fullDevice.customerName,
        partyName: fullDevice.customerName,
        partyPhone: fullDevice.customerPhone,
        entryType: 'Credit',
        amount: dueAmount,
        originalAmount: dueAmount,
        paidTowardDue: fullDevice.paidAmount,
        balanceAfter: dueAmount,
        paymentMode: fullDevice.paymentMode,
        referenceId: devRef.id,
        imei: fullDevice.imei,
        dueDate: fullDevice.purchasedAt + 7 * 86400000,
        lastPaymentAt: 0,
        settled: false,
        description: `Balance payable to seller for ${fullDevice.brand} ${fullDevice.model}`,
        timestamp: fullDevice.purchasedAt
      });
    }

    reminders.forEach((r) => {
      const rRef = doc(collection(db, Collections.FOLLOW_UPS));
      batch.set(rRef, {
        id: rRef.id,
        branchId,
        module: 'Buy Phone',
        category: r.category || 'Follow-up',
        title: r.title || `Follow-up: ${fullDevice.brand} ${fullDevice.model}`,
        partyName: fullDevice.customerName,
        partyPhone: fullDevice.customerPhone,
        imei: fullDevice.imei,
        referenceId: devRef.id,
        scheduledAt: r.scheduledAt || Date.now() + 86400000,
        completed: false,
        approved: false,
        completedAt: 0,
        notes: r.notes || '',
        createdBy: currentUser?.name || '',
        createdAt: Date.now()
      });
    });

    if (fullDevice.status === DeviceStatus.IN_REPAIR) {
      const repNo = await generateSeqNumber('REPAIR', 'REP');
      const repRef = doc(collection(db, Collections.REPAIR_TICKETS));
      const nowMs = Date.now();
      batch.set(repRef, stripUndefined<RepairTicket>({
        id: repRef.id,
        ticketNumber: repNo,
        branchId,
        repairType: 'inventory',
        purchaseId: invNo,
        deviceId: devRef.id,
        imei: fullDevice.imei,
        brand: fullDevice.brand,
        model: fullDevice.model,
        ram: fullDevice.ram,
        storage: fullDevice.storage,
        color: fullDevice.color,
        grade: fullDevice.grade,
        brandModel: `${fullDevice.brand} ${fullDevice.model}`.trim(),
        customerName: fullDevice.customerName || fullDevice.dealerName || 'Seller',
        customerPhone: fullDevice.customerPhone || '',
        issueDescription: fullDevice.notes || 'Marked Under Repair during purchase',
        warrantyType: 'Out-of-Warranty Paid',
        stage: 'Received',
        originalPurchaseCost: Number(fullDevice.buyPrice || 0),
        revisedPurchaseCost: Number(fullDevice.buyPrice || 0),
        expenseApplied: false,
        costApprovalStatus: 'not_required',
        sparePartsCost: 0,
        laborCharge: 0,
        totalCharge: 0,
        technicianName: currentUser?.name || 'Tech Desk',
        notes: fullDevice.notes || '',
        createdAt: nowMs,
        updatedAt: nowMs
      }));
    }

    await batch.commit();
    void logAudit({
      action: 'BUY_DEVICE',
      module: 'Buy Mobile',
      severity: 'info',
      branchId,
      summary: `Purchased ${fullDevice.brand} ${fullDevice.model} (IMEI ${fullDevice.imei})`
    }).catch(() => {});
    void publishAppNotification({
      branchId,
      title: `New Purchase: ${fullDevice.brand} ${fullDevice.model}`,
      message: `${currentUser?.name || 'Staff'} bought ${fullDevice.brand} ${fullDevice.model} (${fullDevice.imei.slice(-6)}) at ${branchName(branchId)}.`,
      type: 'BUY',
      referenceId: devRef.id
    }).catch(() => {});
    return devRef.id;
  };

  const bulkImportDevices = async (
    items: Omit<PhoneDevice, 'id'>[],
    lotCode?: string,
    sourceFileUrl?: string
  ): Promise<{ imported: number; skippedDuplicates: number; lotId: string }> => {
    const activeExistingImeis = new Set(
      rawDevices.filter((d) => d.status !== DeviceStatus.SOLD).map((d) => (d.imei || '').trim())
    );
    const seenInBatch = new Set<string>();
    const unique: Omit<PhoneDevice, 'id'>[] = [];
    let skippedDuplicates = 0;

    items.forEach((item) => {
      const cleanImei = (item.imei || '').trim();
      if (!cleanImei || activeExistingImeis.has(cleanImei) || seenInBatch.has(cleanImei)) {
        skippedDuplicates++;
        return;
      }
      seenInBatch.add(cleanImei);
      unique.push({ ...item, imei: cleanImei });
    });

    const lotId = (lotCode || '').trim() || (await generateSeqNumber('LOT', 'LOT-BULK'));
    if (!unique.length) return { imported: 0, skippedDuplicates, lotId };

    const batch = writeBatch(db);
    const primaryBranch =
      unique[0].branchId && unique[0].branchId !== 'ALL' ? unique[0].branchId : activeWriteBranch();
    let totalBuy = 0;

    for (const item of unique) {
      const dRef = doc(collection(db, Collections.DEVICES));
      const bId = item.branchId && item.branchId !== 'ALL' ? item.branchId : primaryBranch;
      const cleanDevice = stripUndefined<PhoneDevice>({
        ...item,
        id: dRef.id,
        branchId: bId,
        lotId,
        sourceFileUrl: sourceFileUrl || item.sourceFileUrl,
        ...toStandardStockRecord(item, branchName(bId))
      });
      totalBuy += cleanDevice.buyPrice || 0;
      batch.set(dRef, cleanDevice);

      if (cleanDevice.status === DeviceStatus.IN_REPAIR) {
        const repNo = await generateSeqNumber('REPAIR', 'REP');
        const repRef = doc(collection(db, Collections.REPAIR_TICKETS));
        const nowMs = Date.now();
        batch.set(repRef, stripUndefined<RepairTicket>({
          id: repRef.id,
          ticketNumber: repNo,
          branchId: bId,
          repairType: 'inventory',
          purchaseId: lotId,
          deviceId: dRef.id,
          imei: cleanDevice.imei,
          brand: cleanDevice.brand,
          model: cleanDevice.model,
          ram: cleanDevice.ram,
          storage: cleanDevice.storage,
          color: cleanDevice.color,
          grade: cleanDevice.grade,
          brandModel: `${cleanDevice.brand} ${cleanDevice.model}`.trim(),
          customerName: cleanDevice.customerName || cleanDevice.dealerName || 'Bulk Vendor',
          customerPhone: cleanDevice.customerPhone || '',
          issueDescription: cleanDevice.notes || 'Marked Under Repair during bulk import',
          warrantyType: 'Out-of-Warranty Paid',
          stage: 'Received',
          originalPurchaseCost: Number(cleanDevice.buyPrice || 0),
          revisedPurchaseCost: Number(cleanDevice.buyPrice || 0),
          expenseApplied: false,
          costApprovalStatus: 'not_required',
          sparePartsCost: 0,
          laborCharge: 0,
          totalCharge: 0,
          technicianName: currentUser?.name || 'Tech Desk',
          notes: cleanDevice.notes || '',
          createdAt: nowMs,
          updatedAt: nowMs
        }));
      }
    }

    const txnRef = doc(collection(db, Collections.TRANSACTIONS));
    batch.set(txnRef, stripUndefined({
      id: txnRef.id,
      branchId: primaryBranch,
      type: TransactionType.DEALER_BUY,
      invoiceNumber: lotId,
      deviceId: '',
      imei: unique.map((u) => u.imei).join(','),
      itemTitle: `Bulk CSV Import (${unique.length} Units • ${lotId})`,
      partyId: 'BULK-CSV',
      partyName: unique[0].customerName || 'Bulk CSV Import',
      partyPhone: unique[0].customerPhone || '',
      amount: totalBuy,
      discount: 0,
      costBasis: totalBuy,
      profit: 0,
      paidAmount: totalBuy,
      cashAmount: 0,
      upiAmount: 0,
      dueAmount: 0,
      dueDate: Date.now(),
      warrantyDays: shopConfig.defaultWarrantyDays,
      gstNumber: '',
      paymentMode: PaymentMode.BANK,
      paymentStatus: PaymentStatus.PAID,
      itemCount: unique.length,
      sourceFileUrl: sourceFileUrl || undefined,
      documentUrls: sourceFileUrl ? [sourceFileUrl] : undefined,
      staffUserId: currentUser?.id || '',
      staffName: currentUser?.name || '',
      timestamp: Date.now(),
      notes: `CSV Bulk Import (${lotId})`
    }));

    await batch.commit();
    void logAudit({
      action: 'BULK_IMPORT',
      module: 'Inventory',
      severity: 'info',
      branchId: primaryBranch,
      summary: `Bulk imported ${unique.length} devices under Lot ${lotId}`
    }).catch(() => {});
    return { imported: unique.length, skippedDuplicates, lotId };
  };

  const updateDeviceRecord = async (device: PhoneDevice) => {
    const existing = rawDevices.find((d) => d.id === device.id);
    if (existing?.status === DeviceStatus.IN_TRANSIT) {
      throw new Error('This device is In Transit and locked from editing until received or cancelled.');
    }
    const synced = stripUndefined<PhoneDevice>({
      ...device,
      ...toStandardStockRecord(device, branchName(device.branchId))
    });
    await setDoc(doc(db, Collections.DEVICES, device.id), synced, { merge: true });
    await logAudit({
      action: 'UPDATE_DEVICE',
      module: 'Inventory',
      severity: 'info',
      branchId: device.branchId,
      summary: `Updated ${device.brand} ${device.model} (${device.imei})`
    });
  };

  const sellPhonePos = async (params: {
    device: PhoneDevice;
    customerName: string;
    customerPhone: string;
    customerGstin?: string;
    dealerId?: string;
    sellingPrice: number;
    discount: number;
    paidAmount: number;
    cashAmount: number;
    upiAmount: number;
    cardAmount: number;
    paymentMode: string;
    warrantyDays: number;
    gstTreatment: 'normal' | 'margin_scheme';
    interstate?: boolean;
    overrideCodeUsed?: string;
    overrideRequestId?: string;
    sellingDate: number;
    salePhotoUrls?: string[];
    saleDocumentUrls?: string[];
  }): Promise<Transaction> => {
    const { device, sellingPrice, discount, paidAmount, paymentMode } = params;
    const realDevice = rawDevices.find((d) => d.id === device.id) || device;
    if (realDevice.status === DeviceStatus.SOLD) {
      throw new Error(`Device ${realDevice.imei} is already Sold.`);
    }
    if (realDevice.status === DeviceStatus.IN_TRANSIT) {
      throw new Error(`Device ${realDevice.imei} is currently In Transit and locked from sale.`);
    }
    const netSale = Math.max(0, sellingPrice - discount);
    const totalDeviceCost = (realDevice.buyPrice || 0) + (realDevice.repairCost || 0);
    if (
      totalDeviceCost > 0 &&
      netSale < totalDeviceCost &&
      !params.overrideCodeUsed
    ) {
      throw new Error(
        `Cannot sell below total cost (₹${Math.round(totalDeviceCost)}). Request Super Admin / Admin / Branch Manager approval.`
      );
    }
    if (
      isSeller &&
      realDevice.minSellingPrice > 0 &&
      netSale < realDevice.minSellingPrice &&
      !params.overrideCodeUsed
    ) {
      throw new Error(`Price ₹${netSale} is below Admin Minimum ₹${realDevice.minSellingPrice}. Request an Admin Override.`);
    }

    // Wholesale credit limit enforcement
    if (paymentMode === PaymentMode.DUE && params.dealerId) {
      const dealer = dealers.find((d) => d.id === params.dealerId);
      const dueDelta = Math.max(0, netSale - paidAmount);
      if (dealer?.creditLimit && dealer.currentBalance + dueDelta > dealer.creditLimit) {
        throw new Error(`Wholesale credit limit exceeded for ${dealer.shopName} (Limit ₹${dealer.creditLimit}).`);
      }
    }

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const seqRef = doc(db, Collections.SYSTEM_SEQUENCES, 'INVOICE');
    const customPrefix = shopConfig.idPrefixes?.INVOICE || 'INV';
    const costBasis = (realDevice.buyPrice || 0) + (realDevice.repairCost || 0);
    const profit = netSale - costBasis;
    const dueAmount = Math.max(0, netSale - paidAmount);
    const gst = computeGstBreakdown({
      sellingAmount: netSale,
      costBasis,
      treatment: params.gstTreatment,
      interstate: params.interstate
    });
    const payStatus = dueAmount <= 0 ? PaymentStatus.PAID : paidAmount <= 0 ? PaymentStatus.DUE : PaymentStatus.PARTIAL;
    const txnRef = doc(collection(db, Collections.TRANSACTIONS));
    const buildTxn = (invNo: string): Transaction => ({
      id: txnRef.id,
      branchId: realDevice.branchId,
      type: TransactionType.PHONE_SALE,
      invoiceNumber: invNo,
      deviceId: realDevice.id,
      imei: realDevice.imei,
      itemTitle: `${realDevice.brand} ${realDevice.model} ${realDevice.storage}`.trim(),
      partyId: params.dealerId || params.customerPhone,
      partyName: params.customerName,
      partyPhone: params.customerPhone,
      partyGstin: params.customerGstin || '',
      amount: netSale,
      discount,
      costBasis,
      profit,
      gstAmount: gst.totalGst,
      cgstAmount: gst.cgst,
      sgstAmount: gst.sgst,
      igstAmount: gst.igst,
      gstTreatment: params.gstTreatment,
      hsnCode: '8517',
      paidAmount,
      cashAmount: params.cashAmount,
      upiAmount: params.upiAmount,
      cardAmount: params.cardAmount,
      dueAmount,
      dueDate: params.sellingDate + 7 * 86400000,
      warrantyDays: params.warrantyDays,
      gstNumber: params.customerGstin || shopConfig.gstin,
      paymentMode,
      paymentStatus: payStatus,
      itemCount: 1,
      staffUserId: currentUser?.id || '',
      staffName: currentUser?.name || '',
      overrideCodeUsed: params.overrideCodeUsed || '',
      photoUrls: Array.from(new Set([...(realDevice.devicePhotoUrls || []), ...(params.salePhotoUrls || [])])),
      documentUrls: Array.from(new Set(params.saleDocumentUrls || [])),
      timestamp: params.sellingDate,
      notes: ''
    });

    let finalizedTxn = buildTxn(`${customPrefix}-${today}-${String(Math.floor(100 + Math.random() * 900))}`);
    try {
      await runTransaction(db, async (tx) => {
        const dRef = doc(db, Collections.DEVICES, realDevice.id);
        const [snap, seqSnap] = await Promise.all([tx.get(dRef), tx.get(seqRef)]);
        if (snap.exists() && (snap.data() as PhoneDevice).status === DeviceStatus.SOLD) {
          throw new Error('Device already sold in another terminal.');
        }
        const nextNum = (seqSnap.exists() ? Number((seqSnap.data() as { count?: number }).count || 0) : 0) + 1;
        const invoiceNumber = `${customPrefix}-${today}-${String(nextNum).padStart(3, '0')}`;
        finalizedTxn = buildTxn(invoiceNumber);

        tx.set(seqRef, { count: nextNum, updatedAt: Date.now() }, { merge: true });
        tx.update(dRef, {
          status: DeviceStatus.SOLD,
          Status: 'Sold',
          readyToSell: false,
          soldPrice: sellingPrice,
          discount,
          warrantyDays: params.warrantyDays,
          soldToCustomerName: params.customerName,
          soldToCustomerPhone: params.customerPhone,
          paymentMode,
          paymentStatus: payStatus,
          paidAmount,
          cashPaid: params.cashAmount,
          upiPaid: params.upiAmount,
          salePhotoUrls: Array.from(new Set([...(realDevice.salePhotoUrls || []), ...(params.salePhotoUrls || [])])),
          saleDocumentUrls: Array.from(new Set([...(realDevice.saleDocumentUrls || []), ...(params.saleDocumentUrls || [])])),
          soldAt: params.sellingDate
        });
        tx.set(txnRef, stripUndefined(finalizedTxn));

        if (dueAmount > 0) {
          const lRef = doc(collection(db, Collections.LEDGER_ENTRIES));
          tx.set(lRef, {
            id: lRef.id,
            branchId: realDevice.branchId,
            partyType: 'Customer',
            partyId: params.customerPhone || params.customerName,
            partyName: params.customerName,
            partyPhone: params.customerPhone,
            entryType: 'Credit',
            amount: dueAmount,
            originalAmount: dueAmount,
            paidTowardDue: paidAmount,
            balanceAfter: dueAmount,
            paymentMode,
            referenceId: txnRef.id,
            imei: realDevice.imei,
            dueDate: params.sellingDate + 7 * 86400000,
            lastPaymentAt: 0,
            settled: false,
            description: `Receivable on ${finalizedTxn.itemTitle} (${invoiceNumber})`,
            timestamp: params.sellingDate
          });
        }

        if (params.overrideRequestId) {
          tx.update(doc(db, Collections.OVERRIDE_REQUESTS, params.overrideRequestId), { status: 'consumed' });
        }

        const earnedPts = computeRewardPointsForProfit(profit);
        if (earnedPts > 0 && currentUser) {
          const rwRef = doc(collection(db, Collections.REWARD_LEDGER));
          tx.set(rwRef, {
            id: rwRef.id,
            staffId: currentUser.id,
            staffName: currentUser.name,
            branchId: realDevice.branchId,
            points: earnedPts,
            profitBasis: profit,
            invoiceNumber,
            description: `Earned on sale ${invoiceNumber} (10 pts / ₹100 gross profit)`,
            timestamp: Date.now()
          });
        }
      });
    } catch (e) {
      if (!navigator.onLine) {
        setOfflineQueue(enqueueOfflineMutation({ label: `POS Sale ${finalizedTxn.invoiceNumber}`, collection: Collections.TRANSACTIONS, payload: finalizedTxn as unknown as Record<string, unknown> }));
        return finalizedTxn;
      }
      throw e;
    }

    void logAudit({
      action: 'POS_SALE',
      module: 'Sell Mobile',
      severity: params.overrideCodeUsed ? 'warning' : 'info',
      branchId: realDevice.branchId,
      summary: `Sold ${finalizedTxn.itemTitle} (${finalizedTxn.invoiceNumber}) for ${netSale}${params.overrideCodeUsed ? ` with override ${params.overrideCodeUsed}` : ''}`
    }).catch(() => {});
    void publishAppNotification({
      branchId: realDevice.branchId,
      title: `Sold: ${finalizedTxn.itemTitle}`,
      message: `Invoice ${finalizedTxn.invoiceNumber} to ${params.customerName} (${branchName(realDevice.branchId)}) by ${currentUser?.name || 'Staff'}.`,
      type: 'SALE',
      referenceId: finalizedTxn.id
    }).catch(() => {});
    return finalizedTxn;
  };

  const sellDealerLotPos: MobiCartContextValue['sellDealerLotPos'] = async (params) => {
    if (!params.items.length) {
      throw new Error('Select at least one phone for the Dealer B2B Lot.');
    }
    const resolved = params.items.map((item) => ({
      device: rawDevices.find((d) => d.id === item.device.id) || item.device,
      sellingPrice: item.sellingPrice
    }));
    const alreadySold = resolved.find((x) => x.device.status === DeviceStatus.SOLD);
    if (alreadySold) {
      throw new Error(`Device ${alreadySold.device.brand} ${alreadySold.device.model} (${alreadySold.device.imei}) is already Sold.`);
    }
    const inTransitItem = resolved.find((x) => x.device.status === DeviceStatus.IN_TRANSIT);
    if (inTransitItem) {
      throw new Error(`Device ${inTransitItem.device.brand} ${inTransitItem.device.model} (${inTransitItem.device.imei}) is In Transit and locked from sale.`);
    }
    const badPrice = resolved.find((x) => x.sellingPrice <= 0);
    if (badPrice) {
      throw new Error(`Enter a valid B2B price for ${badPrice.device.brand} ${badPrice.device.model}.`);
    }

    const grossTotal = resolved.reduce((acc, x) => acc + x.sellingPrice, 0);
    const effectiveDiscount = Math.min(Math.max(0, params.discount), grossTotal);
    resolved.forEach(({ device, sellingPrice }) => {
      const ratio = grossTotal > 0 ? sellingPrice / grossTotal : 0;
      const unitNet = Math.max(0, sellingPrice - effectiveDiscount * ratio);
      const unitCost = (device.buyPrice || 0) + (device.repairCost || 0);
      if (unitCost > 0 && unitNet < unitCost) {
        throw new Error(
          `${device.brand} ${device.model} net price ₹${Math.round(unitNet)} is below total cost ₹${Math.round(unitCost)}. Request Super Admin / Admin / Branch Manager approval.`
        );
      }
      if (isSeller && device.minSellingPrice > 0 && unitNet < device.minSellingPrice) {
        throw new Error(
          `${device.brand} ${device.model} net price ₹${Math.round(unitNet)} is below Admin Minimum ₹${device.minSellingPrice}.`
        );
      }
    });

    const netSale = Math.max(0, grossTotal - effectiveDiscount);
    const clampedPaid = Math.min(Math.max(0, params.paidAmount), netSale);
    const dueAmount = Math.max(0, netSale - clampedPaid);

    if (params.paymentMode === PaymentMode.DUE && params.dealerId) {
      const dealer = dealers.find((d) => d.id === params.dealerId);
      if (dealer?.creditLimit && dealer.currentBalance + dueAmount > dealer.creditLimit) {
        throw new Error(`Wholesale credit limit exceeded for ${dealer.shopName} (Limit ₹${dealer.creditLimit}).`);
      }
    }

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const seqRef = doc(db, Collections.SYSTEM_SEQUENCES, 'B2B_INVOICE');
    const customPrefix = shopConfig.idPrefixes?.B2B_INVOICE || 'B2B-INV';
    const primaryDevice = resolved[0].device;
    const totalCostBasis = resolved.reduce(
      (acc, { device }) => acc + (device.buyPrice || 0) + (device.repairCost || 0),
      0
    );
    const profit = netSale - totalCostBasis;
    const gst = computeGstBreakdown({
      sellingAmount: netSale,
      costBasis: totalCostBasis,
      treatment: params.gstTreatment,
      interstate: params.interstate
    });
    const payStatus = dueAmount <= 0 ? PaymentStatus.PAID : clampedPaid <= 0 ? PaymentStatus.DUE : PaymentStatus.PARTIAL;
    const lotImeis = resolved.map((x) => x.device.imei || x.device.id).join(',');
    const txnRef = doc(collection(db, Collections.TRANSACTIONS));
    const buildLotTxn = (invNo: string): Transaction => ({
      id: txnRef.id,
      branchId: primaryDevice.branchId,
      type: TransactionType.PHONE_SALE,
      invoiceNumber: invNo,
      deviceId: primaryDevice.id,
      imei: lotImeis,
      itemTitle: `${params.customerName || 'Dealer'} B2B Lot (${resolved.length} Units)`,
      partyId: params.dealerId || params.customerPhone,
      partyName: params.customerName,
      partyPhone: params.customerPhone,
      partyGstin: params.customerGstin || '',
      amount: netSale,
      discount: effectiveDiscount,
      costBasis: totalCostBasis,
      profit,
      gstAmount: gst.totalGst,
      cgstAmount: gst.cgst,
      sgstAmount: gst.sgst,
      igstAmount: gst.igst,
      gstTreatment: params.gstTreatment,
      hsnCode: '8517',
      paidAmount: clampedPaid,
      cashAmount: params.cashAmount,
      upiAmount: params.upiAmount,
      cardAmount: params.cardAmount,
      dueAmount,
      dueDate: params.sellingDate + 7 * 86400000,
      warrantyDays: params.warrantyDays,
      gstNumber: params.customerGstin || shopConfig.gstin,
      paymentMode: params.paymentMode,
      paymentStatus: payStatus,
      itemCount: resolved.length,
      staffUserId: currentUser?.id || '',
      staffName: currentUser?.name || '',
      overrideCodeUsed: '',
      photoUrls: Array.from(new Set(params.salePhotoUrls || [])),
      documentUrls: Array.from(new Set(params.saleDocumentUrls || [])),
      timestamp: params.sellingDate,
      notes: resolved
        .map(({ device, sellingPrice }) => `${device.brand} ${device.model} (${device.imei}): ₹${Math.round(sellingPrice)}`)
        .join(' | ')
    });

    let finalizedLotTxn = buildLotTxn(`${customPrefix}-${today}-${String(Math.floor(100 + Math.random() * 900))}`);
    try {
      await runTransaction(db, async (tx) => {
        const [seqSnap, ...refsAndSnaps] = await Promise.all([
          tx.get(seqRef),
          ...resolved.map(async (item) => {
            const dRef = doc(db, Collections.DEVICES, item.device.id);
            const snap = await tx.get(dRef);
            return { item, dRef, snap };
          })
        ]);

        refsAndSnaps.forEach(({ item, snap }) => {
          if (snap.exists() && (snap.data() as PhoneDevice).status === DeviceStatus.SOLD) {
            throw new Error(`Device ${item.device.brand} ${item.device.model} was already sold in another terminal.`);
          }
        });

        const nextNum = (seqSnap.exists() ? Number((seqSnap.data() as { count?: number }).count || 0) : 0) + 1;
        const invoiceNumber = `${customPrefix}-${today}-${String(nextNum).padStart(3, '0')}`;
        finalizedLotTxn = buildLotTxn(invoiceNumber);

        tx.set(seqRef, { count: nextNum, updatedAt: Date.now() }, { merge: true });

        refsAndSnaps.forEach(({ item, dRef }) => {
          const ratio = grossTotal > 0 ? item.sellingPrice / grossTotal : 1 / resolved.length;
          const unitDiscount = effectiveDiscount * ratio;
          const unitPaid = clampedPaid * ratio;
          const unitCash = params.cashAmount * ratio;
          const unitUpi = params.upiAmount * ratio;
          const tags = Array.from(new Set([...(item.device.inventoryTags || []), 'Dealer Liquidation']));
          tx.update(dRef, {
            status: DeviceStatus.SOLD,
            Status: 'Sold',
            readyToSell: false,
            soldPrice: item.sellingPrice,
            discount: unitDiscount,
            warrantyDays: params.warrantyDays,
            soldToCustomerName: params.customerName,
            soldToCustomerPhone: params.customerPhone,
            saleChannel: 'Dealer',
            soldToDealerId: params.dealerId || '',
            inventoryTags: tags,
            paymentMode: params.paymentMode,
            paymentStatus: payStatus,
            paidAmount: unitPaid,
            cashPaid: unitCash,
            upiPaid: unitUpi,
            salePhotoUrls: Array.from(new Set([...(item.device.salePhotoUrls || []), ...(params.salePhotoUrls || [])])),
            saleDocumentUrls: Array.from(new Set([...(item.device.saleDocumentUrls || []), ...(params.saleDocumentUrls || [])])),
            soldAt: params.sellingDate
          });
        });

        tx.set(txnRef, stripUndefined(finalizedLotTxn));

        if (dueAmount > 0) {
          const lRef = doc(collection(db, Collections.LEDGER_ENTRIES));
          tx.set(lRef, {
            id: lRef.id,
            branchId: primaryDevice.branchId,
            partyType: 'Customer',
            partyId: params.dealerId || params.customerPhone || params.customerName,
            partyName: params.customerName,
            partyPhone: params.customerPhone,
            entryType: 'Credit',
            amount: dueAmount,
            originalAmount: dueAmount,
            paidTowardDue: clampedPaid,
            balanceAfter: dueAmount,
            paymentMode: params.paymentMode,
            referenceId: txnRef.id,
            imei: lotImeis,
            dueDate: params.sellingDate + 7 * 86400000,
            lastPaymentAt: 0,
            settled: false,
            description: `B2B lot receivable (${resolved.length} units • ${invoiceNumber})`,
            timestamp: params.sellingDate
          });
        }

        const earnedPts = computeRewardPointsForProfit(profit);
        if (earnedPts > 0 && currentUser) {
          const rwRef = doc(collection(db, Collections.REWARD_LEDGER));
          tx.set(rwRef, {
            id: rwRef.id,
            staffId: currentUser.id,
            staffName: currentUser.name,
            branchId: primaryDevice.branchId,
            points: earnedPts,
            profitBasis: profit,
            invoiceNumber,
            description: `Earned on B2B lot ${invoiceNumber} (${resolved.length} units)`,
            timestamp: Date.now()
          });
        }
      });
    } catch (e) {
      if (!navigator.onLine) {
        setOfflineQueue(
          enqueueOfflineMutation({
            label: `B2B Lot Sale ${finalizedLotTxn.invoiceNumber}`,
            collection: Collections.TRANSACTIONS,
            payload: finalizedLotTxn as unknown as Record<string, unknown>
          })
        );
        return finalizedLotTxn;
      }
      throw e;
    }

    void logAudit({
      action: 'B2B_LOT_SALE',
      module: 'Sell Mobile',
      severity: 'info',
      branchId: primaryDevice.branchId,
      summary: `Sold B2B lot ${finalizedLotTxn.itemTitle} (${finalizedLotTxn.invoiceNumber}) for ${netSale}`
    }).catch(() => {});
    void publishAppNotification({
      branchId: primaryDevice.branchId,
      title: `Dealer Sell: ${resolved.length} Units`,
      message: `B2B lot ${finalizedLotTxn.invoiceNumber} to ${params.customerName} (${branchName(primaryDevice.branchId)}).`,
      type: 'SALE',
      referenceId: finalizedLotTxn.id
    }).catch(() => {});
    return finalizedLotTxn;
  };

  const requestPriceOverride = async (device: PhoneDevice, requestedPrice: number, reason: string): Promise<string> => {
    const reqNumber = await generateSeqNumber('OVERRIDE', 'REQ');
    const full = rawDevices.find((d) => d.id === device.id) || device;
    const refDoc = doc(collection(db, Collections.OVERRIDE_REQUESTS));
    const req: OverrideRequest = {
      id: refDoc.id,
      requestNumber: reqNumber,
      branchId: full.branchId,
      deviceId: full.id,
      imei: full.imei,
      deviceTitle: `${full.brand} ${full.model}`.trim(),
      sellerId: currentUser?.id || '',
      sellerName: currentUser?.name || '',
      costPrice: (full.buyPrice || 0) + (full.repairCost || 0),
      minSellingPrice: full.minSellingPrice,
      requestedPrice,
      status: 'pending',
      reason,
      createdAt: Date.now()
    };
    await setDoc(refDoc, req);
    return req.id;
  };

  const reviewOverrideRequest = async (
    req: OverrideRequest,
    decision: 'approved' | 'counter_offer' | 'declined',
    counterPrice?: number,
    note?: string
  ) => {
    const overrideCode =
      decision === 'approved' || decision === 'counter_offer'
        ? `OVR-${Math.floor(100000 + Math.random() * 900000)}`
        : undefined;
    await updateDoc(doc(db, Collections.OVERRIDE_REQUESTS, req.id), {
      status: decision,
      counterOfferPrice: counterPrice ?? null,
      overrideCode: overrideCode ?? null,
      adminNote: note || '',
      reviewedBy: currentUser?.name || 'Admin',
      reviewedAt: Date.now()
    });
    await logAudit({
      action: `OVERRIDE_${decision.toUpperCase()}`,
      module: 'POS Override',
      severity: decision === 'approved' ? 'warning' : 'info',
      branchId: req.branchId,
      summary: `${decision} override ${req.requestNumber} for ${req.deviceTitle} (Requested ₹${req.requestedPrice})`
    });
  };

  const initiateStockShift = async (device: PhoneDevice, toBranch: Branch, carrier: string, tracking: string, notes: string) => {
    const shiftNumber = await generateSeqNumber('SHIFT', 'SHIFT');
    const tRef = doc(collection(db, Collections.STOCK_TRANSFERS));
    const batch = writeBatch(db);
    batch.set(tRef, {
      id: tRef.id,
      shiftNumber,
      deviceId: device.id,
      imei: device.imei,
      deviceTitle: `${device.brand} ${device.model}`,
      fromBranchId: device.branchId,
      fromBranchName: branchName(device.branchId),
      toBranchId: toBranch.id,
      toBranchName: toBranch.name,
      carrierName: carrier,
      trackingCode: tracking,
      status: 'in_transit',
      transferredBy: currentUser?.name || '',
      notes,
      timestamp: Date.now()
    });
    batch.update(doc(db, Collections.DEVICES, device.id), { status: DeviceStatus.IN_TRANSIT, readyToSell: false });
    await batch.commit();
    await publishAppNotification({
      branchId: 'ALL',
      title: `Stock Transfer: ${device.brand} ${device.model}`,
      message: `Moved from ${branchName(device.branchId)} to ${toBranch.name} by ${currentUser?.name || 'Manager'}.`,
      type: 'TRANSFER',
      referenceId: device.id
    });
  };

  const transferDeviceBranchDirect = async (device: PhoneDevice, toBranch: Branch, notes: string) => {
    const shiftNumber = await generateSeqNumber('SHIFT', 'XFER');
    const tRef = doc(collection(db, Collections.STOCK_TRANSFERS));
    const batch = writeBatch(db);
    const fromName = branchName(device.branchId);
    batch.set(tRef, {
      id: tRef.id,
      shiftNumber,
      deviceId: device.id,
      imei: device.imei,
      deviceTitle: `${device.brand} ${device.model}`,
      fromBranchId: device.branchId,
      fromBranchName: fromName,
      toBranchId: toBranch.id,
      toBranchName: toBranch.name,
      carrierName: 'Direct Reassignment',
      trackingCode: shiftNumber,
      status: 'received',
      transferredBy: currentUser?.name || 'Manager',
      receivedBy: currentUser?.name || 'Manager',
      receivedAt: Date.now(),
      notes,
      timestamp: Date.now()
    });
    batch.update(doc(db, Collections.DEVICES, device.id), { branchId: toBranch.id });
    await batch.commit();
    await publishAppNotification({
      branchId: 'ALL',
      title: `IMEI Transfer: ${device.brand} ${device.model}`,
      message: `Reassigned (${device.imei.slice(-6)}) from ${fromName} to ${toBranch.name}.`,
      type: 'TRANSFER',
      referenceId: device.id
    });
  };

  const saveStockAuditReport = async (
    branchId: string,
    matchedCount: number,
    missingImeis: string[],
    unrecordedImeis: string[],
    totalExpected: number
  ) => {
    const aRef = doc(collection(db, Collections.STOCK_AUDITS));
    await setDoc(aRef, {
      id: aRef.id,
      branchId,
      branchName: branchName(branchId),
      totalExpected,
      matchedCount,
      missingImeis,
      unrecordedImeis,
      auditedBy: currentUser?.name || 'Staff',
      timestamp: Date.now()
    });
    showToast(`Stock Audit saved (${matchedCount}/${totalExpected} matched)`);
  };

  const receiveStockShift = async (transfer: StockTransfer, hasDiscrepancy: boolean, discrepancyNote?: string) => {
    const batch = writeBatch(db);
    batch.update(doc(db, Collections.STOCK_TRANSFERS, transfer.id), {
      status: hasDiscrepancy ? 'discrepancy' : 'received',
      discrepancyNote: discrepancyNote || '',
      receivedBy: currentUser?.name || '',
      receivedAt: Date.now()
    });
    if (hasDiscrepancy) {
      // Leave in sending branch stock and flag Missing / Discrepancy
      batch.update(doc(db, Collections.DEVICES, transfer.deviceId), {
        status: DeviceStatus.IN_STOCK,
        Status: 'Ready to sell',
        readyToSell: false,
        discrepancyFlag: true,
        discrepancyNote: discrepancyNote || 'Missing / Discrepancy during receipt',
        activeTransferId: '',
        activeTransferCode: ''
      });
    } else {
      batch.update(doc(db, Collections.DEVICES, transfer.deviceId), {
        branchId: transfer.toBranchId,
        DefaultLocation: transfer.toBranchName || branchName(transfer.toBranchId),
        status: DeviceStatus.IN_STOCK,
        Status: 'Ready to sell',
        readyToSell: true,
        discrepancyFlag: false,
        discrepancyNote: '',
        activeTransferId: '',
        activeTransferCode: ''
      });
    }
    await batch.commit();
  };

  const generateShortTransferCode = async (): Promise<string> => {
    const seqRef = doc(db, Collections.SYSTEM_SEQUENCES, 'TRF_SHORT');
    try {
      const nextNum = await runTransaction(db, async (tx) => {
        const snap = await tx.get(seqRef);
        const cur = snap.exists() ? Number((snap.data() as { count?: number }).count || 1000) : 1000;
        const next = Math.max(1001, cur + 1);
        tx.set(seqRef, { count: next, updatedAt: Date.now() }, { merge: true });
        return next;
      });
      return `TRF-${nextNum}`;
    } catch {
      return `TRF-${1000 + (Date.now() % 9000)}`;
    }
  };

  const dispatchBatchTransfer: MobiCartContextValue['dispatchBatchTransfer'] = async ({
    fromBranch,
    toBranch,
    devices: list,
    notes,
    courier
  }) => {
    if (!list.length) {
      throw new Error('Select at least 1 Ready to Sell device to dispatch.');
    }
    if (fromBranch.id === toBranch.id) {
      throw new Error('From Branch and To Branch must be different.');
    }
    const now = Date.now();
    const transferCode = await generateShortTransferCode();
    const batchId = `batch-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const senderName = currentUser?.name || currentUser?.email || 'Staff';
    const batch = writeBatch(db);

    for (const dev of list) {
      const live = rawDevices.find((d) => d.id === dev.id) || dev;
      if (live.status === DeviceStatus.SOLD) {
        throw new Error(`${live.brand} ${live.model} (${live.imei}) is already Sold.`);
      }
      if (live.status === DeviceStatus.IN_TRANSIT) {
        throw new Error(`${live.brand} ${live.model} (${live.imei}) is already In Transit.`);
      }
      if (live.branchId !== fromBranch.id) {
        throw new Error(`${live.brand} ${live.model} (${live.imei}) is not in ${fromBranch.name}.`);
      }

      const tRef = doc(collection(db, Collections.STOCK_TRANSFERS));
      const cleanSpecs = [live.ram || live.RAM, live.storage || live.Storage, live.color || live.Color]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
        .join(' · ');

      batch.set(tRef, stripUndefined({
        id: tRef.id,
        batchId,
        transferCode,
        shiftNumber: transferCode,
        deviceId: live.id,
        imei: live.imei || live.IMEI1 || '',
        deviceTitle: `${live.brand || live.Brand || ''} ${live.model || live.Model || ''}`.trim(),
        configSnapshot: cleanSpecs,
        buyPriceSnapshot: Number(live.buyPrice ?? live.BuyingPrice ?? 0) || 0,
        fromBranchId: fromBranch.id,
        fromBranchName: fromBranch.name,
        toBranchId: toBranch.id,
        toBranchName: toBranch.name,
        carrierName: (courier || '').trim(),
        trackingCode: transferCode,
        status: 'in_transit',
        transferredBy: senderName,
        notes: (notes || '').trim(),
        timestamp: now
      }));

      // CRITICAL: Keep branchId & DefaultLocation at sending branch until destination confirms receipt!
      batch.update(doc(db, Collections.DEVICES, live.id), {
        status: DeviceStatus.IN_TRANSIT,
        Status: 'In Transit',
        readyToSell: false,
        discrepancyFlag: false,
        discrepancyNote: '',
        activeTransferId: batchId,
        activeTransferCode: transferCode
      });
    }

    await batch.commit();
    await publishAppNotification({
      branchId: 'ALL',
      title: `Transfer #${transferCode}: ${list.length} unit(s)`,
      message: `Dispatched from ${fromBranch.name} to ${toBranch.name} by ${senderName}.`,
      type: 'TRANSFER',
      referenceId: batchId
    });
    await logAudit({
      action: 'DISPATCH_TRANSFER',
      module: 'Branch Transfers',
      severity: 'info',
      branchId: fromBranch.id,
      summary: `Dispatched #${transferCode} (${list.length} unit(s)) from ${fromBranch.name} to ${toBranch.name}`
    });
    return transferCode;
  };

  const receiveBatchTransfer: MobiCartContextValue['receiveBatchTransfer'] = async ({
    batchTransfers,
    verifiedDeviceIds,
    discrepancyNote
  }) => {
    const pending = batchTransfers.filter((t) => (t.status || 'in_transit') === 'in_transit');
    if (!pending.length) {
      throw new Error('No pending In Transit devices remain in this transfer.');
    }
    const verifiedSet = new Set(verifiedDeviceIds);
    const now = Date.now();
    const receiverName = currentUser?.name || currentUser?.email || 'Staff';
    const batch = writeBatch(db);
    let receivedCount = 0;
    let missingCount = 0;

    for (const t of pending) {
      const isVerified = verifiedSet.has(t.deviceId);
      if (isVerified) {
        receivedCount++;
        batch.update(doc(db, Collections.STOCK_TRANSFERS, t.id), {
          status: 'received',
          discrepancyNote: '',
          receivedBy: receiverName,
          receivedAt: now
        });
        batch.update(doc(db, Collections.DEVICES, t.deviceId), {
          branchId: t.toBranchId,
          DefaultLocation: t.toBranchName || branchName(t.toBranchId),
          status: DeviceStatus.IN_STOCK,
          Status: 'Ready to sell',
          readyToSell: true,
          discrepancyFlag: false,
          discrepancyNote: '',
          activeTransferId: '',
          activeTransferCode: ''
        });
      } else {
        missingCount++;
        const noteText = (discrepancyNote || '').trim() || 'Missing / Discrepancy during transfer receipt';
        batch.update(doc(db, Collections.STOCK_TRANSFERS, t.id), {
          status: 'discrepancy',
          discrepancyNote: noteText,
          receivedBy: receiverName,
          receivedAt: now
        });
        // Leave device in SENDING branch stock with Missing / Discrepancy flag
        batch.update(doc(db, Collections.DEVICES, t.deviceId), {
          status: DeviceStatus.IN_STOCK,
          Status: 'Ready to sell',
          readyToSell: false,
          discrepancyFlag: true,
          discrepancyNote: noteText,
          activeTransferId: '',
          activeTransferCode: ''
        });
      }
    }

    await batch.commit();
    const first = pending[0];
    const code = first.transferCode || first.shiftNumber || first.id.slice(-6).toUpperCase();
    await publishAppNotification({
      branchId: 'ALL',
      title: `Receipt #${code}: ${receivedCount} received${missingCount ? `, ${missingCount} missing` : ''}`,
      message: `Processed at ${first.toBranchName || branchName(first.toBranchId)} by ${receiverName}.`,
      type: 'TRANSFER',
      referenceId: first.batchId || first.id
    });
    await logAudit({
      action: missingCount ? 'RECEIVE_TRANSFER_DISCREPANCY' : 'RECEIVE_TRANSFER',
      module: 'Branch Transfers',
      severity: missingCount ? 'warning' : 'info',
      branchId: first.toBranchId,
      summary: `Received #${code}: ${receivedCount} verified, ${missingCount} flagged missing/discrepancy`
    });
    return { receivedCount, missingCount };
  };

  const cancelBatchTransfer: MobiCartContextValue['cancelBatchTransfer'] = async (batchTransfers) => {
    const pending = batchTransfers.filter((t) => (t.status || 'in_transit') === 'in_transit');
    if (!pending.length) {
      throw new Error('Only In Transit transfers can be cancelled.');
    }
    const now = Date.now();
    const cancellerName = currentUser?.name || currentUser?.email || 'Staff';
    const batch = writeBatch(db);

    for (const t of pending) {
      batch.update(doc(db, Collections.STOCK_TRANSFERS, t.id), {
        status: 'cancelled',
        cancelledBy: cancellerName,
        cancelledAt: now
      });
      // Revert to Ready to Sell with NO change to LOCATION
      batch.update(doc(db, Collections.DEVICES, t.deviceId), {
        status: DeviceStatus.IN_STOCK,
        Status: 'Ready to sell',
        readyToSell: true,
        activeTransferId: '',
        activeTransferCode: ''
      });
    }

    await batch.commit();
    const first = pending[0];
    const code = first.transferCode || first.shiftNumber || first.id.slice(-6).toUpperCase();
    await logAudit({
      action: 'CANCEL_TRANSFER',
      module: 'Branch Transfers',
      severity: 'info',
      branchId: first.fromBranchId,
      summary: `Cancelled #${code} (${pending.length} unit(s)) — reverted to Ready to Sell at ${first.fromBranchName}`
    });
    return pending.length;
  };

  const resolveDiscrepancyTransfer: MobiCartContextValue['resolveDiscrepancyTransfer'] = async (
    transfer,
    resolution
  ) => {
    const now = Date.now();
    const actor = currentUser?.name || currentUser?.email || 'Staff';
    const batch = writeBatch(db);
    if (resolution === 'confirm_received') {
      batch.update(doc(db, Collections.STOCK_TRANSFERS, transfer.id), {
        status: 'received',
        discrepancyNote: `Resolved: confirmed received by ${actor}`,
        receivedBy: actor,
        receivedAt: now
      });
      batch.update(doc(db, Collections.DEVICES, transfer.deviceId), {
        branchId: transfer.toBranchId,
        DefaultLocation: transfer.toBranchName || branchName(transfer.toBranchId),
        status: DeviceStatus.IN_STOCK,
        Status: 'Ready to sell',
        readyToSell: true,
        discrepancyFlag: false,
        discrepancyNote: '',
        activeTransferId: '',
        activeTransferCode: ''
      });
    } else {
      batch.update(doc(db, Collections.STOCK_TRANSFERS, transfer.id), {
        status: 'cancelled',
        discrepancyNote: `Resolved: located at sending branch by ${actor}`,
        cancelledBy: actor,
        cancelledAt: now
      });
      batch.update(doc(db, Collections.DEVICES, transfer.deviceId), {
        status: DeviceStatus.IN_STOCK,
        Status: 'Ready to sell',
        readyToSell: true,
        discrepancyFlag: false,
        discrepancyNote: '',
        activeTransferId: '',
        activeTransferCode: ''
      });
    }
    await batch.commit();
    await logAudit({
      action: 'RESOLVE_TRANSFER_DISCREPANCY',
      module: 'Branch Transfers',
      severity: 'info',
      branchId: resolution === 'confirm_received' ? transfer.toBranchId : transfer.fromBranchId,
      summary: `Resolved discrepancy for ${transfer.deviceTitle} (${transfer.imei}) → ${resolution}`
    });
  };

  const saveFollowUp = async (rem: Omit<FollowUpReminder, 'id'>) => {
    const refDoc = doc(collection(db, Collections.FOLLOW_UPS));
    await setDoc(refDoc, { ...rem, id: refDoc.id });
    await publishAppNotification({
      branchId: rem.branchId || 'ALL',
      title: `Reminder: ${rem.title}`,
      message: rem.notes || `${rem.module} follow-up scheduled`,
      type: 'REMINDER',
      referenceId: refDoc.id
    });
  };

  const completeFollowUp = async (rem: FollowUpReminder) => {
    await updateDoc(doc(db, Collections.FOLLOW_UPS, rem.id), {
      completed: true,
      approved: true,
      completedAt: Date.now()
    });
  };

  const recordPartialDuePayment = async (entry: LedgerEntry, paidAmount: number, mode: string, paymentDate: number, nextDueDate: number) => {
    if (paidAmount <= 0 || paidAmount > entry.amount + 0.01) {
      throw new Error('Payment amount must be > 0 and <= outstanding balance.');
    }
    const eff = Math.min(paidAmount, entry.amount);
    const remaining = Math.max(0, entry.amount - eff) < 0.01 ? 0 : Math.max(0, entry.amount - eff);
    const settled = remaining <= 0;
    const batch = writeBatch(db);
    batch.update(doc(db, Collections.LEDGER_ENTRIES, entry.id), {
      amount: remaining,
      paidTowardDue: (entry.paidTowardDue || 0) + eff,
      balanceAfter: remaining,
      settled,
      lastPaymentAt: paymentDate,
      dueDate: !settled && nextDueDate > 0 ? nextDueDate : entry.dueDate
    });
    const receiptRef = doc(collection(db, Collections.LEDGER_ENTRIES));
    batch.set(receiptRef, {
      id: receiptRef.id,
      branchId: entry.branchId,
      partyType: entry.partyType,
      partyId: entry.partyId,
      partyName: entry.partyName,
      partyPhone: entry.partyPhone,
      entryType: 'Debit',
      amount: eff,
      originalAmount: entry.originalAmount,
      paidTowardDue: eff,
      balanceAfter: remaining,
      paymentMode: mode,
      referenceId: entry.id,
      imei: entry.imei,
      dueDate: entry.dueDate,
      lastPaymentAt: paymentDate,
      settled: true,
      description: `Partial payment against ${entry.description}`,
      timestamp: paymentDate
    });
    await batch.commit();
  };

  const createRepairTicket = async (ticket: Omit<RepairTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>): Promise<string> => {
    const ticketNumber = await generateSeqNumber('REPAIR', 'REP');
    const refDoc = doc(collection(db, Collections.REPAIR_TICKETS));
    const batch = writeBatch(db);
    batch.set(refDoc, {
      ...ticket,
      id: refDoc.id,
      ticketNumber,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    if (ticket.deviceId) {
      batch.update(doc(db, Collections.DEVICES, ticket.deviceId), { status: DeviceStatus.IN_REPAIR, readyToSell: false });
    }
    await batch.commit();
    return ticketNumber;
  };

  const updateRepairTicketStage = async (ticket: RepairTicket, nextStage: RepairTicket['stage'], partsCost?: number, labor?: number) => {
    const sp = partsCost ?? ticket.sparePartsCost;
    const lb = labor ?? ticket.laborCharge;
    if (!Number.isFinite(sp) || sp < 0 || !Number.isFinite(lb) || lb < 0) {
      throw new Error('Repair parts and labor costs must be non-negative numbers.');
    }
    const total = sp + lb;
    const batch = writeBatch(db);
    batch.update(doc(db, Collections.REPAIR_TICKETS, ticket.id), {
      stage: nextStage,
      sparePartsCost: sp,
      laborCharge: lb,
      totalCharge: total,
      updatedAt: Date.now()
    });
    if (nextStage === 'Ready' || nextStage === 'Delivered') {
      const dev =
        (ticket.deviceId ? rawDevices.find((d) => d.id === ticket.deviceId) : undefined) ||
        rawDevices.find((d) => ticket.imei && d.imei === ticket.imei && d.status !== DeviceStatus.SOLD);
      if (dev) {
        const addedCost = total > 0 ? total : sp;
        batch.update(doc(db, Collections.DEVICES, dev.id), {
          repairCost: (dev.repairCost || 0) + addedCost,
          status: DeviceStatus.IN_STOCK,
          readyToSell: true,
          diagnosticPassed: true
        });
        if (addedCost > 0) {
          const tRef = doc(collection(db, Collections.TRANSACTIONS));
          batch.set(tRef, {
            id: tRef.id,
            branchId: dev.branchId,
            type: TransactionType.REPAIR,
            invoiceNumber: ticket.ticketNumber || `REP-${Date.now().toString().slice(-4)}`,
            deviceId: dev.id,
            imei: dev.imei,
            itemTitle: `${dev.brand} ${dev.model} (Repair)`,
            partyId: dev.id,
            partyName: ticket.technicianName || 'Repair Desk',
            partyPhone: '',
            amount: addedCost,
            discount: 0,
            costBasis: addedCost,
            profit: 0,
            paidAmount: addedCost,
            cashAmount: addedCost,
            upiAmount: 0,
            dueAmount: 0,
            dueDate: 0,
            warrantyDays: 0,
            gstNumber: '',
            paymentMode: PaymentMode.CASH,
            paymentStatus: PaymentStatus.PAID,
            itemCount: 1,
            timestamp: Date.now(),
            notes: `Ticket ${ticket.ticketNumber} moved to ${nextStage}`
          });
        }
      }
    }
    await batch.commit();
  };

  const generateSeqPadded = async (key: string, prefix: string, digits = 5): Promise<string> => {
    const seqRef = doc(db, Collections.SYSTEM_SEQUENCES, key);
    try {
      const nextNum = await runTransaction(db, async (tx) => {
        const snap = await tx.get(seqRef);
        const cur = snap.exists() ? Number((snap.data() as { count?: number }).count || 0) : 0;
        const next = cur + 1;
        tx.set(seqRef, { count: next, updatedAt: Date.now() }, { merge: true });
        return next;
      });
      return `${prefix}-${String(nextNum).padStart(digits, '0')}`;
    } catch {
      return `${prefix}-${String(Date.now() % Math.pow(10, digits)).padStart(digits, '0')}`;
    }
  };

  const formatCurrencyLocal = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

  const createInventoryTicketFromDevice: MobiCartContextValue['createInventoryTicketFromDevice'] = async (
    device,
    purchaseId
  ) => {
    const existingActive = repairTickets.find(
      (t) =>
        (t.repairType === 'inventory' || Boolean(t.deviceId)) &&
        t.deviceId === device.id &&
        t.stage !== 'Ready' &&
        t.stage !== 'Delivered'
    );
    if (existingActive) return existingActive.ticketNumber;

    const ticketNumber = await generateSeqNumber('REPAIR', 'REP');
    const refDoc = doc(collection(db, Collections.REPAIR_TICKETS));
    const now = Date.now();
    const buyCost = Number(device.buyPrice ?? device.BuyingPrice ?? 0) || 0;
    const matchedPur = rawTransactions.find(
      (tx) =>
        (tx.type === TransactionType.CUSTOMER_BUY || tx.type === TransactionType.DEALER_BUY) &&
        (tx.deviceId === device.id || (device.imei && tx.imei === device.imei))
    );

    const payload = stripUndefined<RepairTicket>({
      id: refDoc.id,
      ticketNumber,
      branchId: device.branchId || activeWriteBranch(),
      repairType: 'inventory',
      purchaseId: purchaseId || matchedPur?.invoiceNumber || device.lotId || '',
      deviceId: device.id,
      imei: device.imei || device.IMEI1 || '',
      brand: device.brand || device.Brand || '',
      model: device.model || device.Model || '',
      ram: device.ram || device.RAM || '',
      storage: device.storage || device.Storage || '',
      color: device.color || device.Color || '',
      grade: device.grade || device.Grade || '',
      brandModel: `${device.brand || device.Brand || ''} ${device.model || device.Model || ''}`.trim(),
      customerName: device.customerName || device.dealerName || device.SellerName || 'Seller',
      customerPhone: device.customerPhone || device.SellerPhone || '',
      issueDescription: device.notes || device.Notes || 'Marked Under Repair',
      warrantyType: 'Out-of-Warranty Paid',
      stage: 'Received',
      originalPurchaseCost: buyCost,
      revisedPurchaseCost: buyCost + Number(device.repairCost || 0),
      expenseApplied: false,
      costApprovalStatus: 'not_required',
      sparePartsCost: 0,
      laborCharge: 0,
      totalCharge: 0,
      technicianName: currentUser?.name || 'Tech Desk',
      notes: device.notes || device.Notes || '',
      createdAt: now,
      updatedAt: now
    });
    await setDoc(refDoc, payload);
    return ticketNumber;
  };

  const createCustomerServiceTicket: MobiCartContextValue['createCustomerServiceTicket'] = async (input) => {
    const ticketNumber = await generateSeqPadded('SRV_TICKET', 'SRV', 5);
    const refDoc = doc(collection(db, Collections.REPAIR_TICKETS));
    const now = Date.now();
    const bId = input.branchId && input.branchId !== 'ALL' ? input.branchId : activeWriteBranch();
    // NEVER write walk-in customer-owned devices to Collections.DEVICES!
    const ticket = stripUndefined<RepairTicket>({
      id: refDoc.id,
      ticketNumber,
      branchId: bId,
      repairType: 'customer_service',
      imei: input.imei.trim(),
      brand: input.brand.trim(),
      model: input.model.trim(),
      ram: input.ram.trim(),
      storage: input.storage.trim(),
      color: input.color.trim(),
      brandModel: `${input.brand.trim()} ${input.model.trim()}`.trim(),
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      issueDescription: input.issueDescription.trim(),
      physicalCondition: input.physicalCondition.trim(),
      devicePhotoUrls: Array.from(new Set((input.devicePhotoUrls || []).filter(Boolean))),
      warrantyType: 'Out-of-Warranty Paid',
      stage: 'Received',
      costApprovalStatus: 'not_required',
      sparePartsCost: 0,
      laborCharge: 0,
      totalCharge: 0,
      paidAmount: 0,
      balanceDue: 0,
      paymentStatus: 'Due',
      technicianName: currentUser?.name || 'Tech Desk',
      notes: '',
      createdAt: now,
      updatedAt: now
    });
    await setDoc(refDoc, ticket);
    void logAudit({
      action: 'CREATE_SERVICE_TICKET',
      module: 'Customer Service',
      severity: 'info',
      branchId: bId,
      summary: `Created walk-in service ticket ${ticketNumber} for ${ticket.customerName} (${ticket.brandModel})`
    }).catch(() => {});
    return ticket;
  };

  const saveRepairDiagnosis: MobiCartContextValue['saveRepairDiagnosis'] = async (
    ticket,
    diagnosis,
    submitForApproval
  ) => {
    const estParts = Math.max(0, Number(diagnosis.estimatedPartsCost) || 0);
    const estLabor = Math.max(0, Number(diagnosis.estimatedLaborCost) || 0);
    const estTotal = estParts + estLabor;
    const isInventory = (ticket.repairType || (ticket.deviceId ? 'inventory' : 'customer_service')) === 'inventory';
    const needsApproval = isInventory && submitForApproval;
    const origCost = Number(ticket.originalPurchaseCost ?? 0) || 0;

    await updateDoc(doc(db, Collections.REPAIR_TICKETS, ticket.id), stripUndefined({
      actualFault: diagnosis.actualFault.trim(),
      repairDescription: diagnosis.repairDescription.trim(),
      requiredSpareParts: diagnosis.requiredSpareParts.trim(),
      estimatedPartsCost: estParts,
      estimatedLaborCost: estLabor,
      estimatedExtraCost: estTotal,
      estimatedCompletionTime: (diagnosis.estimatedCompletionTime || '').trim(),
      technicianNotes: diagnosis.technicianNotes.trim(),
      diagnosedAt: Date.now(),
      diagnosedBy: currentUser?.name || currentUser?.email || 'Technician',
      sparePartsCost: estParts,
      laborCharge: estLabor,
      totalCharge: estTotal,
      // Customer Service NEVER requires approval!
      costApprovalStatus: needsApproval ? 'pending' : isInventory ? 'approved' : 'not_required',
      stage: needsApproval ? 'Awaiting Cost Approval' : 'Diagnosed',
      revisedPurchaseCost: isInventory ? origCost + estTotal : undefined,
      updatedAt: Date.now()
    }));
  };

  const reviewRepairCostApproval: MobiCartContextValue['reviewRepairCostApproval'] = async (
    ticket,
    decision,
    rejectionReason,
    newSellingPrice
  ) => {
    if (!isAdmin) {
      throw new Error('Only Admin users can approve or reject extra repair costs.');
    }
    const now = Date.now();
    const batch = writeBatch(db);
    const dev =
      (ticket.deviceId ? rawDevices.find((d) => d.id === ticket.deviceId) : undefined) ||
      rawDevices.find((d) => ticket.imei && d.imei === ticket.imei && d.status !== DeviceStatus.SOLD);

    const approvedExtra = Math.max(0, Number(ticket.estimatedExtraCost ?? ticket.totalCharge ?? 0) || 0);
    const alreadyApplied = ticket.expenseApplied ? Math.max(0, Number(ticket.appliedRepairExpense || 0)) : 0;
    const deltaExtra = decision === 'approved' ? approvedExtra - alreadyApplied : 0;

    const origBuyCost = Number(
      ticket.originalPurchaseCost ?? dev?.buyPrice ?? dev?.BuyingPrice ?? 0
    ) || 0;
    const currentSell = Number(dev?.targetSellPrice ?? dev?.SellingPrice ?? 0) || 0;
    const finalSell =
      decision === 'approved'
        ? newSellingPrice !== undefined && Number.isFinite(newSellingPrice) && newSellingPrice > 0
          ? Math.round(newSellingPrice)
          : currentSell > 0
            ? Math.round(currentSell + approvedExtra)
            : 0
        : currentSell;

    batch.update(doc(db, Collections.REPAIR_TICKETS, ticket.id), stripUndefined({
      costApprovalStatus: decision,
      costApprovedBy: currentUser?.name || currentUser?.email || 'Admin',
      costApprovedAt: now,
      costRejectionReason: decision === 'rejected' ? (rejectionReason || '').trim() : '',
      stage: decision === 'approved' ? 'Diagnosed' : 'Rejected',
      ...(decision === 'approved'
        ? {
            originalPurchaseCost: origBuyCost,
            revisedPurchaseCost: origBuyCost + approvedExtra,
            expenseApplied: true,
            appliedRepairExpense: approvedExtra,
            approvedSellingPrice: finalSell > 0 ? finalSell : undefined
          }
        : {}),
      updatedAt: now
    }));

    if (decision === 'approved' && dev) {
      // Fold approved repair cost directly into buyPrice so buyPrice IS the new total cost everywhere (no double-counting!)
      const preservedOrigBuy = Number(
        dev.originalBuyPrice ?? ticket.originalPurchaseCost ?? dev.buyPrice ?? dev.BuyingPrice ?? 0
      ) || 0;
      const newBuyingPrice = preservedOrigBuy + approvedExtra;
      const devPatch: Record<string, unknown> = {
        originalBuyPrice: preservedOrigBuy,
        lastApprovedRepairCost: approvedExtra,
        buyPrice: newBuyingPrice,
        BuyingPrice: newBuyingPrice,
        repairCost: 0
      };
      if (finalSell > 0) {
        devPatch.targetSellPrice = finalSell;
        devPatch.SellingPrice = finalSell;
      }
      batch.update(doc(db, Collections.DEVICES, dev.id), devPatch);

      if (deltaExtra > 0) {
        const tRef = doc(collection(db, Collections.TRANSACTIONS));
        batch.set(tRef, {
          id: tRef.id,
          branchId: dev.branchId,
          type: TransactionType.REPAIR,
          invoiceNumber: ticket.ticketNumber || `REP-${now.toString().slice(-4)}`,
          deviceId: dev.id,
          imei: dev.imei,
          itemTitle: `${dev.brand} ${dev.model} (Approved Repair Cost)`,
          partyId: dev.id,
          partyName: currentUser?.name || 'Admin Approval',
          partyPhone: '',
          amount: deltaExtra,
          discount: 0,
          costBasis: deltaExtra,
          profit: 0,
          paidAmount: deltaExtra,
          cashAmount: deltaExtra,
          upiAmount: 0,
          dueAmount: 0,
          dueDate: 0,
          warrantyDays: 0,
          gstNumber: '',
          paymentMode: PaymentMode.CASH,
          paymentStatus: PaymentStatus.PAID,
          itemCount: 1,
          timestamp: now,
          notes: `${ticket.ticketNumber}: Approved extra repair cost`
        });
      }
    }

    await batch.commit();
    void logAudit({
      action: decision === 'approved' ? 'REPAIR_COST_APPROVED' : 'REPAIR_COST_REJECTED',
      module: 'Inventory Repair',
      severity: decision === 'approved' ? 'info' : 'warning',
      branchId: ticket.branchId,
      summary:
        decision === 'approved'
          ? `Approved extra repair cost ${formatCurrencyLocal(approvedExtra)} for ${ticket.ticketNumber}${finalSell > 0 ? ` — new sell price ${formatCurrencyLocal(finalSell)}` : ''}`
          : `Rejected extra repair cost ${formatCurrencyLocal(approvedExtra)} for ${ticket.ticketNumber}`
    }).catch(() => {});
  };

  const startRepairWork: MobiCartContextValue['startRepairWork'] = async (ticket) => {
    const isInventory = (ticket.repairType || (ticket.deviceId ? 'inventory' : 'customer_service')) === 'inventory';
    if (isInventory && ticket.costApprovalStatus === 'pending') {
      throw new Error('Waiting for Admin approval before starting repair.');
    }
    await updateDoc(doc(db, Collections.REPAIR_TICKETS, ticket.id), {
      stage: 'Repairing',
      technicianName: currentUser?.name || ticket.technicianName || 'Tech Desk',
      updatedAt: Date.now()
    });
  };

  const updateCustomerServiceRepair: MobiCartContextValue['updateCustomerServiceRepair'] = async (
    ticket,
    patch
  ) => {
    const charge = Math.max(0, Number(patch.finalServiceCharge) || 0);
    const expense = Math.max(0, Number(patch.actualRepairExpenses) || 0);
    await updateDoc(doc(db, Collections.REPAIR_TICKETS, ticket.id), stripUndefined({
      sparePartsUsed: patch.sparePartsUsed.trim(),
      actualRepairExpenses: expense,
      repairDescription: patch.repairDescription.trim(),
      finalServiceCharge: charge,
      totalCharge: charge,
      stage: patch.stage || ticket.stage,
      updatedAt: Date.now()
    }));
  };

  const completeInventoryRepair: MobiCartContextValue['completeInventoryRepair'] = async (
    ticket,
    completion
  ) => {
    const actualExpense = Math.max(0, Number(completion.actualRepairExpenses) || 0);
    const dev =
      (ticket.deviceId ? rawDevices.find((d) => d.id === ticket.deviceId) : undefined) ||
      rawDevices.find((d) => ticket.imei && d.imei === ticket.imei && d.status !== DeviceStatus.SOLD);

    const origBuyCost = Number(
      ticket.originalPurchaseCost ?? dev?.buyPrice ?? dev?.BuyingPrice ?? 0
    ) || 0;
    const now = Date.now();
    const batch = writeBatch(db);

    // IDEMPOTENCY (delta-safe): If extra cost was already applied at Approval, only adjust by (actual - applied)!
    const alreadyApplied = ticket.expenseApplied ? Math.max(0, Number(ticket.appliedRepairExpense || 0)) : 0;
    const deltaExpense = actualExpense - alreadyApplied;
    const revisedCost = origBuyCost + actualExpense;

    batch.update(doc(db, Collections.REPAIR_TICKETS, ticket.id), stripUndefined({
      stage: 'Ready',
      actualRepairExpenses: actualExpense,
      sparePartsUsed: completion.sparePartsUsed.trim(),
      finalRepairDescription: completion.finalRepairDescription.trim(),
      updatedCondition: completion.updatedCondition.trim(),
      updatedGrade: completion.updatedGrade.trim(),
      originalPurchaseCost: origBuyCost,
      revisedPurchaseCost: revisedCost,
      expenseApplied: true,
      appliedRepairExpense: actualExpense,
      sparePartsCost: actualExpense,
      totalCharge: actualExpense,
      completedAt: now,
      updatedAt: now
    }));

    if (dev) {
      // Fold actual repair cost directly into buyPrice (keep originalBuyPrice for audit, repairCost = 0 to avoid double-counting!)
      const preservedOrigBuy = Number(
        dev.originalBuyPrice ?? ticket.originalPurchaseCost ?? dev.buyPrice ?? dev.BuyingPrice ?? 0
      ) || 0;
      const newBuyingPrice = preservedOrigBuy + actualExpense;
      const nextGrade = completion.updatedGrade.trim() || dev.grade;
      batch.update(doc(db, Collections.DEVICES, dev.id), {
        originalBuyPrice: preservedOrigBuy,
        lastApprovedRepairCost: actualExpense,
        buyPrice: newBuyingPrice,
        BuyingPrice: newBuyingPrice,
        repairCost: 0,
        grade: nextGrade,
        Grade: nextGrade,
        status: DeviceStatus.IN_STOCK,
        Status: 'Ready to sell',
        readyToSell: true,
        diagnosticPassed: true
      });

      if (deltaExpense > 0) {
        const tRef = doc(collection(db, Collections.TRANSACTIONS));
        batch.set(tRef, {
          id: tRef.id,
          branchId: dev.branchId,
          type: TransactionType.REPAIR,
          invoiceNumber: ticket.ticketNumber || `REP-${now.toString().slice(-4)}`,
          deviceId: dev.id,
          imei: dev.imei,
          itemTitle: `${dev.brand} ${dev.model} (Inventory Repair)`,
          partyId: dev.id,
          partyName: currentUser?.name || ticket.technicianName || 'Repair Desk',
          partyPhone: '',
          amount: deltaExpense,
          discount: 0,
          costBasis: deltaExpense,
          profit: 0,
          paidAmount: deltaExpense,
          cashAmount: deltaExpense,
          upiAmount: 0,
          dueAmount: 0,
          dueDate: 0,
          warrantyDays: 0,
          gstNumber: '',
          paymentMode: PaymentMode.CASH,
          paymentStatus: PaymentStatus.PAID,
          itemCount: 1,
          timestamp: now,
          notes: `${ticket.ticketNumber}: ${completion.finalRepairDescription.trim() || 'Repair cost adjustment'}`
        });
      }
    }

    await batch.commit();
    void logAudit({
      action: 'INVENTORY_REPAIR_COMPLETED',
      module: 'Inventory Repair',
      severity: 'info',
      branchId: ticket.branchId,
      summary: `Completed ${ticket.ticketNumber} (Orig ${formatCurrencyLocal(origBuyCost)} + Repair ${formatCurrencyLocal(actualExpense)} = Revised ${formatCurrencyLocal(revisedCost)}) → Ready to Sell`
    }).catch(() => {});
    return revisedCost;
  };

  const completeCustomerService: MobiCartContextValue['completeCustomerService'] = async (
    ticket,
    completion
  ) => {
    const subtotal = Math.max(0, Number(completion.finalServiceCharge) || 0);
    const taxRate = Math.max(0, Number(completion.taxRatePercent) || 0);
    const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100;
    const total = Math.round((subtotal + taxAmount) * 100) / 100;
    const alreadyPaid = Math.max(0, Number(ticket.paidAmount || 0));
    const balance = Math.max(0, Math.round((total - alreadyPaid) * 100) / 100);
    const paymentStatus: 'Paid' | 'Partial' | 'Due' =
      balance <= 0.01 && total > 0 ? 'Paid' : alreadyPaid > 0.01 ? 'Partial' : 'Due';

    const invNo =
      ticket.serviceInvoiceNumber || (await generateSeqPadded('SRV_INV', 'SINV', 5));
    const now = Date.now();
    const patch = stripUndefined<Partial<RepairTicket>>({
      stage: 'Ready',
      serviceInvoiceNumber: invNo,
      finalRepairDescription: completion.finalRepairDescription.trim(),
      componentsReplaced: completion.componentsReplaced.trim(),
      finalServiceCharge: subtotal,
      taxRatePercent: taxRate,
      taxAmount,
      totalCharge: total,
      paidAmount: alreadyPaid,
      balanceDue: balance,
      paymentStatus,
      repairWarranty: completion.repairWarranty.trim() || 'No Warranty',
      completedAt: completion.completedAt || now,
      updatedAt: now
    });
    // NEVER add customer-owned device to Collections.DEVICES!
    await updateDoc(doc(db, Collections.REPAIR_TICKETS, ticket.id), patch);
    return { ...ticket, ...patch } as RepairTicket;
  };

  const recordServicePaymentAndDelivery: MobiCartContextValue['recordServicePaymentAndDelivery'] = async (
    ticket,
    payment,
    markDelivered
  ) => {
    const subtotal = Math.max(0, Number(ticket.finalServiceCharge ?? ticket.totalCharge ?? 0));
    const taxRate = Math.max(0, Number(ticket.taxRatePercent ?? 0));
    const total = Math.round((subtotal + (subtotal * taxRate) / 100) * 100) / 100;
    const paid = Math.max(0, Number(payment.paidAmount) || 0);
    const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
    const paymentStatus: 'Paid' | 'Partial' | 'Due' =
      balance <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Due';
    const now = Date.now();

    await updateDoc(doc(db, Collections.REPAIR_TICKETS, ticket.id), stripUndefined({
      paidAmount: paid,
      balanceDue: balance,
      paymentMode: payment.paymentMode,
      paymentStatus,
      stage: markDelivered ? 'Delivered' : ticket.stage,
      deliveredAt: markDelivered ? now : ticket.deliveredAt,
      updatedAt: now
    }));
  };

  const markCustomerServiceNotified: MobiCartContextValue['markCustomerServiceNotified'] = async (ticket) => {
    await updateDoc(doc(db, Collections.REPAIR_TICKETS, ticket.id), {
      customerNotifiedAt: Date.now(),
      updatedAt: Date.now()
    });
  };

  const completeDeviceRepair = async (device: PhoneDevice, addedRepairCost: number, markReadyForSale = true, notes = '') => {
    if (!Number.isFinite(addedRepairCost) || addedRepairCost < 0) {
      throw new Error('Repair cost must be a valid non-negative number.');
    }
    const batch = writeBatch(db);
    const updatedRepairCost = (device.repairCost || 0) + addedRepairCost;
    const mergedNotes = notes.trim() ? [device.notes, `Repair: ${notes.trim()}`].filter(Boolean).join(' • ') : device.notes;
    batch.update(doc(db, Collections.DEVICES, device.id), {
      status: DeviceStatus.IN_STOCK,
      readyToSell: markReadyForSale,
      diagnosticPassed: markReadyForSale ? true : device.diagnosticPassed,
      repairCost: updatedRepairCost,
      notes: mergedNotes
    });
    if (addedRepairCost > 0) {
      const repNo = await generateSeqNumber('REPAIR_TXN', 'REP');
      const tRef = doc(collection(db, Collections.TRANSACTIONS));
      batch.set(tRef, {
        id: tRef.id,
        branchId: device.branchId,
        type: TransactionType.REPAIR,
        invoiceNumber: repNo,
        deviceId: device.id,
        imei: device.imei,
        itemTitle: `${device.brand} ${device.model} (Repair)`,
        partyId: device.id,
        partyName: notes.trim() || 'Refurb / Parts',
        partyPhone: '',
        amount: addedRepairCost,
        discount: 0,
        costBasis: addedRepairCost,
        profit: 0,
        paidAmount: addedRepairCost,
        cashAmount: addedRepairCost,
        upiAmount: 0,
        dueAmount: 0,
        dueDate: 0,
        warrantyDays: 0,
        gstNumber: '',
        paymentMode: PaymentMode.CASH,
        paymentStatus: PaymentStatus.PAID,
        itemCount: 1,
        timestamp: Date.now(),
        notes: notes.trim() || 'Moved In Repair -> In Stock'
      });
    }
    await batch.commit();
    await logAudit({
      action: 'REPAIR_COMPLETED',
      module: 'Inventory',
      severity: 'info',
      branchId: device.branchId,
      summary: `Moved ${device.brand} ${device.model} (${device.imei}) to In Stock (+₹${addedRepairCost} repair)`
    });
    await publishAppNotification({
      branchId: device.branchId,
      title: `Repair Done: ${device.brand} ${device.model}`,
      message: `${device.brand} ${device.model} moved to In Stock${markReadyForSale ? ' & Ready to Sell' : ''} (${branchName(device.branchId)}).`,
      type: 'REPAIR_DONE',
      referenceId: device.id
    });
  };

  const createReturnRequest = async (params: { invoiceNumber: string; device: PhoneDevice; reason: string; refundAmount: number; refundMode: string }) => {
    const returnNumber = await generateSeqNumber('RETURN', 'RTN');
    const restockNumber = await generateSeqNumber('RESTOCK', 'RST');
    const batch = writeBatch(db);
    const rtnRef = doc(collection(db, Collections.RETURN_REQUESTS));
    batch.set(rtnRef, {
      id: rtnRef.id,
      returnNumber,
      branchId: params.device.branchId,
      invoiceNumber: params.invoiceNumber,
      deviceId: params.device.id,
      imei: params.device.imei,
      deviceTitle: `${params.device.brand} ${params.device.model}`,
      customerName: params.device.soldToCustomerName,
      reason: params.reason,
      refundAmount: params.refundAmount,
      refundMode: params.refundMode,
      restockStatus: 'pending_approval',
      createdBy: currentUser?.name || '',
      createdAt: Date.now()
    });
    const rstRef = doc(collection(db, Collections.RESTOCK_REQUESTS));
    batch.set(rstRef, {
      id: rstRef.id,
      restockNumber,
      returnId: rtnRef.id,
      branchId: params.device.branchId,
      deviceId: params.device.id,
      imei: params.device.imei,
      deviceTitle: `${params.device.brand} ${params.device.model}`,
      status: 'pending',
      createdAt: Date.now()
    });
    await batch.commit();
  };

  const approveRestockDisposition = async (rst: RestockRequest, disposition: NonNullable<RestockRequest['disposition']>) => {
    const batch = writeBatch(db);
    batch.update(doc(db, Collections.RESTOCK_REQUESTS, rst.id), {
      status: 'approved',
      disposition,
      approvedBy: currentUser?.name || '',
      approvedAt: Date.now()
    });
    batch.update(doc(db, Collections.RETURN_REQUESTS, rst.returnId), { restockStatus: 'completed' });
    const nextStatus =
      disposition === 'return_to_resale'
        ? DeviceStatus.IN_STOCK
        : disposition === 'route_to_repair'
          ? DeviceStatus.IN_REPAIR
          : DeviceStatus.IN_REPAIR;
    batch.update(doc(db, Collections.DEVICES, rst.deviceId), {
      status: nextStatus,
      readyToSell: disposition === 'return_to_resale'
    });
    await batch.commit();
  };

  const createLiquidationLot = async (lot: Omit<LiquidationLot, 'id'>) => {
    const refDoc = doc(collection(db, Collections.LIQUIDATION_LOTS));
    await setDoc(refDoc, { ...lot, id: refDoc.id });
  };

  const submitCashDeposit = async (branchId: string, declaredAmount: number): Promise<string> => {
    const depositNumber = await generateSeqNumber('DEPOSIT', 'DEP');
    const refDoc = doc(collection(db, Collections.CASH_DEPOSITS));
    await setDoc(refDoc, {
      id: refDoc.id,
      depositNumber,
      branchId,
      cashierId: currentUser?.id || '',
      cashierName: currentUser?.name || '',
      declaredAmount,
      status: 'pending',
      createdAt: Date.now()
    });
    return depositNumber;
  };

  const confirmCashDeposit = async (dep: CashDeposit, countedAmount: number, vaultNote: string) => {
    const discrepancy = countedAmount - dep.declaredAmount;
    await updateDoc(doc(db, Collections.CASH_DEPOSITS, dep.id), {
      countedAmount,
      discrepancy,
      status: discrepancy === 0 ? 'confirmed' : 'discrepancy_logged',
      handlerName: currentUser?.name || 'Cash Handler',
      vaultHandoverNote: vaultNote,
      confirmedAt: Date.now()
    });
    await logAudit({
      action: 'CASH_DEPOSIT_CONFIRMED',
      module: 'Cash Register',
      severity: discrepancy !== 0 ? 'warning' : 'info',
      branchId: dep.branchId,
      summary: `Confirmed ${dep.depositNumber}: Declared ₹${dep.declaredAmount}, Counted ₹${countedAmount}`
    });
  };

  /* ===== Branch-to-Branch Cash & Wallet Management (Atomic Firestore Transactions) ===== */

  const pushFundNotification = async (params: {
    branchId: string;
    title: string;
    message: string;
    referenceId: string;
  }) => {
    try {
      const refDoc = doc(collection(db, Collections.APP_NOTIFICATIONS));
      await setDoc(refDoc, {
        id: refDoc.id,
        branchId: params.branchId,
        title: params.title,
        message: params.message,
        type: 'branch_fund_transfer',
        referenceId: params.referenceId,
        createdBy: currentUser?.name || 'System',
        createdByUserId: currentUser?.id || '',
        createdAt: Date.now(),
        readByUserIds: []
      });
    } catch {
      // Non-fatal notification failure must never corrupt committed financial transaction
    }
  };

  const canAccessBranchForFunds = (branchId: string): boolean => {
    if (isSuperAdmin || activeRole.branchRestriction === 'ALL_BRANCHES' || currentUser?.branchId === 'ALL') {
      return true;
    }
    return Boolean(currentUser?.branchId && currentUser.branchId === branchId);
  };

  const generateBtrNumber = async (): Promise<string> => {
    const seqRef = doc(db, Collections.SYSTEM_SEQUENCES, 'BRANCH_FUND_TRANSFER');
    try {
      const nextNum = await runTransaction(db, async (tx) => {
        const snap = await tx.get(seqRef);
        const cur = snap.exists() ? Number((snap.data() as { count?: number }).count || 0) : 0;
        const next = cur + 1;
        tx.set(seqRef, { count: next, updatedAt: Date.now() }, { merge: true });
        return next;
      });
      return `BTR-${String(nextNum).padStart(4, '0')}`;
    } catch {
      return `BTR-${String(Math.floor(1000 + (Date.now() % 9000))).padStart(4, '0')}`;
    }
  };

  const setBranchAccountOpeningBalance = async (
    branchId: string,
    accountType: BranchAccountType,
    amountRupees: number,
    note?: string
  ) => {
    if (!isAdmin && !isSuperAdmin && !currentUser?.isCashHandler) {
      throw new Error('Only authorized admins or cash handlers can set account balances.');
    }
    if (!canAccessBranchForFunds(branchId)) {
      throw new Error('You do not have access to this branch.');
    }
    const targetPaise = toPaise(amountRupees);
    if (targetPaise < 0) {
      throw new Error('Balance cannot be negative.');
    }
    const accId = makeBranchAccountId(branchId, accountType);
    const accRef = doc(db, Collections.BRANCH_ACCOUNTS, accId);
    const ledRef = doc(collection(db, Collections.BRANCH_FUND_LEDGER));
    const now = Date.now();
    const actorName = currentUser?.name || 'Admin';
    const actorId = currentUser?.id || '';

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(accRef);
      const prevPaise = snap.exists() ? Number((snap.data() as BranchAccount).balancePaise || 0) : 0;
      const prevTransit = snap.exists() ? Number((snap.data() as BranchAccount).inTransitOutPaise || 0) : 0;
      const diff = targetPaise - prevPaise;
      const accountName = `${branchName(branchId)} ${ACCOUNT_LABELS[accountType]}`;

      tx.set(accRef, {
        id: accId,
        branchId,
        accountType,
        accountName,
        balancePaise: targetPaise,
        balance: fromPaise(targetPaise),
        inTransitOutPaise: prevTransit,
        updatedAt: now,
        updatedBy: actorName
      });

      const txnType = snap.exists() ? 'Balance Adjustment' : 'Opening Balance';
      tx.set(ledRef, {
        id: ledRef.id,
        branchId,
        accountId: accId,
        accountType,
        transactionType: txnType,
        direction: diff >= 0 ? 'credit' : 'debit',
        amountPaise: Math.abs(diff),
        balanceBeforePaise: prevPaise,
        balanceAfterPaise: targetPaise,
        referenceId: `BAL-${accId}`,
        description: `${txnType} for ${accountName}: ${formatPaiseINR(prevPaise)} → ${formatPaiseINR(targetPaise)}.`,
        remarks: note || '',
        recordedBy: actorName,
        recordedByUserId: actorId,
        timestamp: now
      });
    });

    await logAudit({
      action: 'BRANCH_ACCOUNT_BALANCE_SET',
      module: 'Cash & Wallet Management',
      severity: 'warning',
      branchId,
      summary: `Updated ${branchName(branchId)} ${ACCOUNT_LABELS[accountType]} to ${formatPaiseINR(targetPaise)}`
    });
  };

  const initiateBranchFundTransfer = async (params: {
    sendingBranchId: string;
    sendingAccountType: BranchAccountType;
    receivingBranchId: string;
    receivingAccountType: BranchAccountType;
    amountRupees: number;
    chargesRupees?: number;
    purpose: string;
    paymentMethod: string;
    externalReferenceNumber?: string;
    remarks?: string;
    supportingDocumentUrls?: string[];
    asDraft?: boolean;
  }): Promise<BranchFundTransfer> => {
    if (!canAccessBranchForFunds(params.sendingBranchId)) {
      throw new Error('You do not have permission to initiate transfers from this sending branch.');
    }
    const validationErr = validateBranchTransferRequest({
      sendingBranchId: params.sendingBranchId,
      sendingAccountType: params.sendingAccountType,
      receivingBranchId: params.receivingBranchId,
      receivingAccountType: params.receivingAccountType,
      amountRupees: params.amountRupees,
      chargesRupees: params.chargesRupees,
      paymentMethod: params.paymentMethod,
      purpose: params.purpose,
      checkBalance: false
    });
    if (validationErr) throw new Error(validationErr);

    const transferNumber = await generateBtrNumber();
    const docRef = doc(collection(db, Collections.BRANCH_FUND_TRANSFERS));
    const now = Date.now();
    const reqPaise = toPaise(params.amountRupees);
    const chgPaise = toPaise(params.chargesRupees || 0);
    const status = params.asDraft ? 'Draft' : 'Pending Approval';

    const record: BranchFundTransfer = stripUndefined({
      id: docRef.id,
      transferNumber,
      sendingBranchId: params.sendingBranchId,
      sendingAccountId: makeBranchAccountId(params.sendingBranchId, params.sendingAccountType),
      sendingAccountType: params.sendingAccountType,
      receivingBranchId: params.receivingBranchId,
      receivingAccountId: makeBranchAccountId(params.receivingBranchId, params.receivingAccountType),
      receivingAccountType: params.receivingAccountType,
      requestedAmountPaise: reqPaise,
      dispatchedAmountPaise: 0,
      receivedAmountPaise: 0,
      returnedAmountPaise: 0,
      settledDiscrepancyPaise: 0,
      outstandingInTransitPaise: 0,
      transferChargesPaise: chgPaise,
      purpose: params.purpose.trim(),
      paymentMethod: params.paymentMethod.trim(),
      externalReferenceNumber: (params.externalReferenceNumber || '').trim() || undefined,
      initiatedBy: currentUser?.name || 'Admin',
      initiatedByUserId: currentUser?.id || '',
      initiatedAt: now,
      status,
      remarks: (params.remarks || '').trim() || undefined,
      supportingDocumentUrls: params.supportingDocumentUrls?.length ? params.supportingDocumentUrls : undefined,
      linkedLedgerEntryIds: [],
      receiptEntries: [],
      returnEntries: [],
      settlementEntries: [],
      updatedAt: now
    });

    await setDoc(docRef, record);

    const routeDesc = `${branchName(params.sendingBranchId)} ${ACCOUNT_LABELS[params.sendingAccountType]} → ${branchName(params.receivingBranchId)} ${ACCOUNT_LABELS[params.receivingAccountType]}`;
    await logAudit({
      action: 'BRANCH_FUND_TRANSFER_INITIATED',
      module: 'Cash & Wallet Management',
      severity: 'info',
      branchId: params.sendingBranchId,
      summary: `Initiated ${transferNumber} (${status}): ${formatPaiseINR(reqPaise)} | ${routeDesc}`
    });

    if (!params.asDraft) {
      await pushFundNotification({
        branchId: params.sendingBranchId,
        title: `Transfer ${transferNumber} Pending Approval`,
        message: `${formatPaiseINR(reqPaise)} (${routeDesc}) — Purpose: ${params.purpose}`,
        referenceId: transferNumber
      });
      await pushFundNotification({
        branchId: params.receivingBranchId,
        title: `Incoming Transfer ${transferNumber} Initiated`,
        message: `${formatPaiseINR(reqPaise)} expected from ${branchName(params.sendingBranchId)} ${ACCOUNT_LABELS[params.sendingAccountType]} into ${ACCOUNT_LABELS[params.receivingAccountType]}.`,
        referenceId: transferNumber
      });
    }

    return record;
  };

  const approveBranchFundTransfer = async (transferId: string) => {
    if (!isAdmin && !isSuperAdmin && !hasPermission('cash_register', 'approve')) {
      throw new Error('Only authorized admins can approve branch fund transfers.');
    }
    const tRef = doc(db, Collections.BRANCH_FUND_TRANSFERS, transferId);
    let transferNum = '';
    let sendBranch = '';
    let recvBranch = '';
    let reqPaise = 0;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(tRef);
      if (!snap.exists()) throw new Error('Transfer record not found.');
      const t = snap.data() as BranchFundTransfer;
      if (!canAccessBranchForFunds(t.sendingBranchId) && !isSuperAdmin) {
        throw new Error('Not authorized for the sending branch.');
      }
      if (t.status !== 'Pending Approval' && t.status !== 'Draft') {
        throw new Error(`Cannot approve transfer in status "${t.status}".`);
      }
      transferNum = t.transferNumber;
      sendBranch = t.sendingBranchId;
      recvBranch = t.receivingBranchId;
      reqPaise = t.requestedAmountPaise;
      tx.update(tRef, {
        status: 'Approved',
        approvedBy: currentUser?.name || 'Admin',
        approvedByUserId: currentUser?.id || '',
        approvedAt: Date.now(),
        updatedAt: Date.now()
      });
    });

    await logAudit({
      action: 'BRANCH_FUND_TRANSFER_APPROVED',
      module: 'Cash & Wallet Management',
      severity: 'info',
      branchId: sendBranch,
      summary: `Approved ${transferNum} for ${formatPaiseINR(reqPaise)}`
    });
    await pushFundNotification({
      branchId: sendBranch,
      title: `Transfer ${transferNum} Approved`,
      message: `${formatPaiseINR(reqPaise)} to ${branchName(recvBranch)} is approved and ready to dispatch.`,
      referenceId: transferNum
    });
  };

  const rejectBranchFundTransfer = async (transferId: string, reason: string) => {
    if (!isAdmin && !isSuperAdmin && !hasPermission('cash_register', 'approve')) {
      throw new Error('Only authorized admins can reject branch fund transfers.');
    }
    const tRef = doc(db, Collections.BRANCH_FUND_TRANSFERS, transferId);
    let updated: BranchFundTransfer | null = null;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(tRef);
      if (!snap.exists()) throw new Error('Transfer record not found.');
      const t = snap.data() as BranchFundTransfer;
      const next = applyPreDispatchCancelOrReject({
        transfer: t,
        decision: 'Rejected',
        reason: reason.trim() || 'Rejected by admin',
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now()
      });
      updated = next;
      tx.update(tRef, {
        status: next.status,
        remarks: next.remarks || '',
        approvedBy: next.approvedBy || '',
        approvedByUserId: next.approvedByUserId || '',
        approvedAt: next.approvedAt || Date.now(),
        updatedAt: next.updatedAt
      });
    });
    if (updated) {
      const u = updated as BranchFundTransfer;
      await logAudit({
        action: 'BRANCH_FUND_TRANSFER_REJECTED',
        module: 'Cash & Wallet Management',
        severity: 'warning',
        branchId: u.sendingBranchId,
        summary: `Rejected ${u.transferNumber} before dispatch: ${reason}`
      });
      await pushFundNotification({
        branchId: u.sendingBranchId,
        title: `Transfer ${u.transferNumber} Rejected`,
        message: `No funds were deducted. Reason: ${reason || 'Rejected by admin'}`,
        referenceId: u.transferNumber
      });
    }
  };

  const cancelBranchFundTransfer = async (transferId: string, reason: string) => {
    const tRef = doc(db, Collections.BRANCH_FUND_TRANSFERS, transferId);
    let updated: BranchFundTransfer | null = null;
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(tRef);
      if (!snap.exists()) throw new Error('Transfer record not found.');
      const t = snap.data() as BranchFundTransfer;
      if (!canAccessBranchForFunds(t.sendingBranchId)) {
        throw new Error('Not authorized to cancel transfers for this branch.');
      }
      const next = applyPreDispatchCancelOrReject({
        transfer: t,
        decision: 'Cancelled',
        reason: reason.trim() || 'Cancelled before dispatch',
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now()
      });
      updated = next;
      tx.update(tRef, {
        status: next.status,
        remarks: next.remarks || '',
        updatedAt: next.updatedAt
      });
    });
    if (updated) {
      const u = updated as BranchFundTransfer;
      await logAudit({
        action: 'BRANCH_FUND_TRANSFER_CANCELLED',
        module: 'Cash & Wallet Management',
        severity: 'info',
        branchId: u.sendingBranchId,
        summary: `Cancelled ${u.transferNumber} before dispatch (no balance impact)`
      });
      await pushFundNotification({
        branchId: u.receivingBranchId,
        title: `Transfer ${u.transferNumber} Cancelled`,
        message: `Cancelled by ${branchName(u.sendingBranchId)} before dispatch.`,
        referenceId: u.transferNumber
      });
    }
  };

  const dispatchBranchFundTransfer = async (
    transferId: string,
    params: {
      dispatchedAmountRupees?: number;
      chargesRupees?: number;
      externalReferenceNumber?: string;
      remarks?: string;
      idempotencyKey?: string;
    }
  ) => {
    const tRef = doc(db, Collections.BRANCH_FUND_TRANSFERS, transferId);
    const idempKey = params.idempotencyKey || `dispatch-${transferId}`;
    let committedTransfer: BranchFundTransfer | null = null;
    let chargePaise = 0;

    await runTransaction(db, async (tx) => {
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists()) throw new Error('Transfer record not found.');
      const t = tSnap.data() as BranchFundTransfer;
      if (!canAccessBranchForFunds(t.sendingBranchId)) {
        throw new Error('Not authorized to dispatch from the sending branch.');
      }

      const accRef = doc(db, Collections.BRANCH_ACCOUNTS, t.sendingAccountId);
      const accSnap = await tx.get(accRef);
      const currentAcc: BranchAccount = accSnap.exists()
        ? (accSnap.data() as BranchAccount)
        : {
            id: t.sendingAccountId,
            branchId: t.sendingBranchId,
            accountType: t.sendingAccountType,
            accountName: `${branchName(t.sendingBranchId)} ${ACCOUNT_LABELS[t.sendingAccountType]}`,
            balancePaise: 0,
            balance: 0,
            inTransitOutPaise: 0,
            updatedAt: Date.now()
          };

      const dispatchPaise =
        params.dispatchedAmountRupees !== undefined
          ? toPaise(params.dispatchedAmountRupees)
          : t.requestedAmountPaise;
      const chargesPaise =
        params.chargesRupees !== undefined
          ? toPaise(params.chargesRupees)
          : t.transferChargesPaise || 0;

      const res = applyDispatchState({
        transfer: t,
        sendingAccount: currentAcc,
        dispatchedAmountPaise: dispatchPaise,
        transferChargesPaise: chargesPaise,
        externalReferenceNumber: params.externalReferenceNumber,
        remarks: params.remarks,
        idempotencyKey: idempKey,
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now(),
        sendingBranchName: branchName(t.sendingBranchId),
        receivingBranchName: branchName(t.receivingBranchId),
        idFactory: (prefix) => doc(collection(db, Collections.BRANCH_FUND_LEDGER)).id || `${prefix}_${Date.now()}`
      });

      if (res.alreadyProcessed) {
        committedTransfer = res.transfer;
        return;
      }

      tx.set(accRef, stripUndefined(res.sendingAccount));
      tx.set(tRef, stripUndefined(res.transfer));
      for (const entry of res.ledgerEntries) {
        tx.set(doc(db, Collections.BRANCH_FUND_LEDGER, entry.id), stripUndefined(entry));
      }
      if (chargesPaise > 0) {
        chargePaise = chargesPaise;
      }
      committedTransfer = res.transfer;
    });

    if (committedTransfer) {
      const ct = committedTransfer as BranchFundTransfer;
      if (chargePaise > 0) {
        try {
          const expRef = doc(collection(db, Collections.EXPENSES));
          await setDoc(expRef, {
            id: expRef.id,
            branchId: ct.sendingBranchId,
            category: 'Other',
            amount: fromPaise(chargePaise),
            paymentMode: ct.sendingAccountType === 'cash_drawer' ? 'Cash' : 'Bank',
            isPettyCash: ct.sendingAccountType === 'cash_drawer',
            description: `Transfer charges for ${ct.transferNumber} (${branchName(ct.sendingBranchId)} → ${branchName(ct.receivingBranchId)})`,
            recordedBy: currentUser?.name || 'Admin',
            timestamp: Date.now()
          });
        } catch (err) {
          console.warn('[MobiCart] Non-fatal expense mirror write failed:', err);
        }
      }
      await logAudit({
        action: 'BRANCH_FUND_TRANSFER_DISPATCHED',
        module: 'Cash & Wallet Management',
        severity: 'info',
        branchId: ct.sendingBranchId,
        summary: `Dispatched ${ct.transferNumber}: ${formatPaiseINR(ct.dispatchedAmountPaise)} moved to Funds in Transit${chargePaise > 0 ? ` (+ ${formatPaiseINR(chargePaise)} charge expense)` : ''}`
      });
      await pushFundNotification({
        branchId: ct.sendingBranchId,
        title: `Transfer ${ct.transferNumber} Dispatched`,
        message: `${formatPaiseINR(ct.dispatchedAmountPaise)} deducted from ${ACCOUNT_LABELS[ct.sendingAccountType]} and moved to Funds in Transit.`,
        referenceId: ct.transferNumber
      });
      await pushFundNotification({
        branchId: ct.receivingBranchId,
        title: `Receipt Required: ${ct.transferNumber}`,
        message: `${formatPaiseINR(ct.dispatchedAmountPaise)} dispatched from ${branchName(ct.sendingBranchId)} ${ACCOUNT_LABELS[ct.sendingAccountType]} to ${ACCOUNT_LABELS[ct.receivingAccountType]}. Confirm receipt on arrival.`,
        referenceId: ct.transferNumber
      });
    }
  };

  const confirmBranchFundReceipt = async (
    transferId: string,
    params: {
      receivedAmountRupees: number;
      remarks?: string;
      markDisputed?: boolean;
      idempotencyKey?: string;
    }
  ) => {
    const tRef = doc(db, Collections.BRANCH_FUND_TRANSFERS, transferId);
    const idempKey = params.idempotencyKey || `rcpt-${transferId}-${toPaise(params.receivedAmountRupees)}-${Date.now()}`;
    let committedTransfer: BranchFundTransfer | null = null;
    let wasDuplicate = false;

    await runTransaction(db, async (tx) => {
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists()) throw new Error('Transfer record not found.');
      const t = tSnap.data() as BranchFundTransfer;
      if (!canAccessBranchForFunds(t.receivingBranchId) && !isSuperAdmin) {
        throw new Error('Only the receiving branch or an authorized Super Admin can confirm receipt.');
      }

      const recvAccRef = doc(db, Collections.BRANCH_ACCOUNTS, t.receivingAccountId);
      const sendAccRef = doc(db, Collections.BRANCH_ACCOUNTS, t.sendingAccountId);
      const [recvSnap, sendSnap] = await Promise.all([tx.get(recvAccRef), tx.get(sendAccRef)]);

      const recvAcc: BranchAccount = recvSnap.exists()
        ? (recvSnap.data() as BranchAccount)
        : {
            id: t.receivingAccountId,
            branchId: t.receivingBranchId,
            accountType: t.receivingAccountType,
            accountName: `${branchName(t.receivingBranchId)} ${ACCOUNT_LABELS[t.receivingAccountType]}`,
            balancePaise: 0,
            balance: 0,
            inTransitOutPaise: 0,
            updatedAt: Date.now()
          };
      const sendAcc = canAccessBranchForFunds(t.sendingBranchId) && sendSnap.exists() ? (sendSnap.data() as BranchAccount) : undefined;

      const res = applyReceiveState({
        transfer: t,
        receivingAccount: recvAcc,
        sendingAccount: sendAcc,
        receivedAmountPaise: toPaise(params.receivedAmountRupees),
        remarks: params.remarks,
        markDisputed: params.markDisputed,
        idempotencyKey: idempKey,
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now(),
        sendingBranchName: branchName(t.sendingBranchId),
        receivingBranchName: branchName(t.receivingBranchId),
        idFactory: (prefix) => doc(collection(db, Collections.BRANCH_FUND_LEDGER)).id || `${prefix}_${Date.now()}`
      });

      if (res.alreadyProcessed) {
        wasDuplicate = true;
        committedTransfer = res.transfer;
        return;
      }

      tx.set(recvAccRef, stripUndefined(res.receivingAccount));
      if (res.sendingAccount) tx.set(sendAccRef, stripUndefined(res.sendingAccount));
      tx.set(tRef, stripUndefined(res.transfer));
      for (const entry of res.ledgerEntries) {
        tx.set(doc(db, Collections.BRANCH_FUND_LEDGER, entry.id), stripUndefined(entry));
      }
      committedTransfer = res.transfer;
    });

    if (committedTransfer && !wasDuplicate) {
      const ct = committedTransfer as BranchFundTransfer;
      const isIssue = ct.status === 'Partially Received' || ct.status === 'Disputed';
      await logAudit({
        action: isIssue ? 'BRANCH_FUND_TRANSFER_PARTIAL_OR_DISPUTED' : 'BRANCH_FUND_TRANSFER_RECEIVED',
        module: 'Cash & Wallet Management',
        severity: isIssue ? 'warning' : 'info',
        branchId: ct.receivingBranchId,
        summary: `${ct.transferNumber} (${ct.status}): Confirmed ${formatPaiseINR(toPaise(params.receivedAmountRupees))}, Outstanding in transit: ${formatPaiseINR(ct.outstandingInTransitPaise)}`
      });
      await pushFundNotification({
        branchId: ct.sendingBranchId,
        title: `${ct.transferNumber}: ${ct.status}`,
        message: `${branchName(ct.receivingBranchId)} confirmed ${formatPaiseINR(toPaise(params.receivedAmountRupees))}${ct.outstandingInTransitPaise > 0 ? ` (${formatPaiseINR(ct.outstandingInTransitPaise)} still in transit)` : ''}.`,
        referenceId: ct.transferNumber
      });
      if (isIssue) {
        await pushFundNotification({
          branchId: ct.receivingBranchId,
          title: `Discrepancy Logged: ${ct.transferNumber}`,
          message: `Outstanding ${formatPaiseINR(ct.outstandingInTransitPaise)} retained in Funds in Transit. Note: ${params.remarks || 'Check transfer'}`,
          referenceId: ct.transferNumber
        });
      }
    }
  };

  const returnBranchFundTransfer = async (
    transferId: string,
    params: {
      returnAmountRupees: number;
      returnToBranchId?: string;
      returnToAccountType?: BranchAccountType;
      reason: string;
      idempotencyKey?: string;
    }
  ) => {
    const tRef = doc(db, Collections.BRANCH_FUND_TRANSFERS, transferId);
    const idempKey = params.idempotencyKey || `ret-${transferId}-${Date.now()}`;
    let committedTransfer: BranchFundTransfer | null = null;

    await runTransaction(db, async (tx) => {
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists()) throw new Error('Transfer record not found.');
      const t = tSnap.data() as BranchFundTransfer;
      if (!canAccessBranchForFunds(t.sendingBranchId) && !canAccessBranchForFunds(t.receivingBranchId) && !isSuperAdmin) {
        throw new Error('Not authorized to return funds for this transfer.');
      }

      const retBranchId = params.returnToBranchId || t.sendingBranchId;
      const retAccType = params.returnToAccountType || t.sendingAccountType;
      const retAccId = makeBranchAccountId(retBranchId, retAccType);
      const retAccRef = doc(db, Collections.BRANCH_ACCOUNTS, retAccId);
      const sendAccRef = doc(db, Collections.BRANCH_ACCOUNTS, t.sendingAccountId);

      const retSnap = await tx.get(retAccRef);
      const sendSnap = retAccId === t.sendingAccountId ? retSnap : await tx.get(sendAccRef);

      const retAcc: BranchAccount = retSnap.exists()
        ? (retSnap.data() as BranchAccount)
        : {
            id: retAccId,
            branchId: retBranchId,
            accountType: retAccType,
            accountName: `${branchName(retBranchId)} ${ACCOUNT_LABELS[retAccType]}`,
            balancePaise: 0,
            balance: 0,
            inTransitOutPaise: 0,
            updatedAt: Date.now()
          };
      const sendAcc = canAccessBranchForFunds(t.sendingBranchId) && sendSnap.exists() ? (sendSnap.data() as BranchAccount) : undefined;

      const res = applyReturnState({
        transfer: t,
        returnAccount: retAcc,
        sendingAccount: sendAcc,
        returnAmountPaise: toPaise(params.returnAmountRupees),
        reason: params.reason,
        idempotencyKey: idempKey,
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now(),
        returnBranchName: branchName(retBranchId),
        idFactory: (prefix) => doc(collection(db, Collections.BRANCH_FUND_LEDGER)).id || `${prefix}_${Date.now()}`
      });

      if (res.alreadyProcessed) {
        committedTransfer = res.transfer;
        return;
      }

      tx.set(retAccRef, stripUndefined(res.returnAccount));
      if (res.sendingAccount) tx.set(sendAccRef, stripUndefined(res.sendingAccount));
      tx.set(tRef, stripUndefined(res.transfer));
      tx.set(doc(db, Collections.BRANCH_FUND_LEDGER, res.ledgerEntry.id), stripUndefined(res.ledgerEntry));
      committedTransfer = res.transfer;
    });

    if (committedTransfer) {
      const ct = committedTransfer as BranchFundTransfer;
      await logAudit({
        action: 'BRANCH_FUND_TRANSFER_RETURNED',
        module: 'Cash & Wallet Management',
        severity: 'warning',
        branchId: ct.sendingBranchId,
        summary: `Returned ${formatPaiseINR(toPaise(params.returnAmountRupees))} on ${ct.transferNumber}: ${params.reason}`
      });
      await pushFundNotification({
        branchId: ct.sendingBranchId,
        title: `Funds Returned: ${ct.transferNumber}`,
        message: `${formatPaiseINR(toPaise(params.returnAmountRupees))} returned. Reason: ${params.reason}`,
        referenceId: ct.transferNumber
      });
    }
  };

  const settleBranchFundDiscrepancy = async (transferId: string, amountRupees: number, reason: string) => {
    if (!isAdmin && !isSuperAdmin) {
      throw new Error('Only authorized admins can settle discrepancies.');
    }
    const tRef = doc(db, Collections.BRANCH_FUND_TRANSFERS, transferId);
    let committedTransfer: BranchFundTransfer | null = null;
    await runTransaction(db, async (tx) => {
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists()) throw new Error('Transfer record not found.');
      const t = tSnap.data() as BranchFundTransfer;
      const sendAccRef = doc(db, Collections.BRANCH_ACCOUNTS, t.sendingAccountId);
      const sendSnap = await tx.get(sendAccRef);
      const sendAcc = canAccessBranchForFunds(t.sendingBranchId) && sendSnap.exists() ? (sendSnap.data() as BranchAccount) : undefined;
      const res = applyDiscrepancySettlementState({
        transfer: t,
        sendingAccount: sendAcc,
        settleAmountPaise: toPaise(amountRupees),
        reason,
        idempotencyKey: `stl-${transferId}-${Date.now()}`,
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now(),
        idFactory: (prefix) => doc(collection(db, Collections.BRANCH_FUND_LEDGER)).id || `${prefix}_${Date.now()}`
      });
      if (res.sendingAccount) tx.set(sendAccRef, stripUndefined(res.sendingAccount));
      tx.set(tRef, stripUndefined(res.transfer));
      tx.set(doc(db, Collections.BRANCH_FUND_LEDGER, res.ledgerEntry.id), stripUndefined(res.ledgerEntry));
      committedTransfer = res.transfer;
    });

    if (committedTransfer) {
      const ct = committedTransfer as BranchFundTransfer;
      await logAudit({
        action: 'BRANCH_FUND_DISCREPANCY_SETTLED',
        module: 'Cash & Wallet Management',
        severity: 'warning',
        branchId: ct.sendingBranchId,
        summary: `Settled ${formatPaiseINR(toPaise(amountRupees))} discrepancy on ${ct.transferNumber}: ${reason}`
      });
    }
  };

  const recordBranchAccountDevicePurchase = async (params: {
    branchId: string;
    accountType: BranchAccountType;
    amountRupees: number;
    deviceId: string;
    imei: string;
    purchaseId: string;
    deviceTitle: string;
  }) => {
    const accId = makeBranchAccountId(params.branchId, params.accountType);
    const accRef = doc(db, Collections.BRANCH_ACCOUNTS, accId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(accRef);
      if (!snap.exists()) {
        throw new Error(`${branchName(params.branchId)} ${ACCOUNT_LABELS[params.accountType]} has no initialized balance.`);
      }
      const res = applyDevicePurchaseFromAccount({
        account: snap.data() as BranchAccount,
        amountPaise: toPaise(params.amountRupees),
        deviceId: params.deviceId,
        imei: params.imei,
        purchaseId: params.purchaseId,
        deviceTitle: params.deviceTitle,
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now(),
        idFactory: (prefix) => doc(collection(db, Collections.BRANCH_FUND_LEDGER)).id || `${prefix}_${Date.now()}`
      });
      tx.set(accRef, stripUndefined(res.account));
      tx.set(doc(db, Collections.BRANCH_FUND_LEDGER, res.ledgerEntry.id), stripUndefined(res.ledgerEntry));
    });
  };

  const executeInternalAccountTransfer = async (params: {
    branchId: string;
    fromAccountType: BranchAccountType;
    toAccountType: BranchAccountType;
    amountRupees: number;
    chargesRupees?: number;
    paymentMethod: string;
    externalReferenceNumber?: string;
    remarks?: string;
  }): Promise<string> => {
    if (!canAccessBranchForFunds(params.branchId)) {
      throw new Error('You do not have access to this branch.');
    }
    const refId = await generateSeqNumber('INTERNAL_TRANSFER', 'INT');
    const srcId = makeBranchAccountId(params.branchId, params.fromAccountType);
    const dstId = makeBranchAccountId(params.branchId, params.toAccountType);
    const srcRef = doc(db, Collections.BRANCH_ACCOUNTS, srcId);
    const dstRef = doc(db, Collections.BRANCH_ACCOUNTS, dstId);
    const chargePaise = toPaise(params.chargesRupees || 0);

    await runTransaction(db, async (tx) => {
      const [srcSnap, dstSnap] = await Promise.all([tx.get(srcRef), tx.get(dstRef)]);
      const srcAcc: BranchAccount = srcSnap.exists()
        ? (srcSnap.data() as BranchAccount)
        : {
            id: srcId,
            branchId: params.branchId,
            accountType: params.fromAccountType,
            accountName: `${branchName(params.branchId)} ${ACCOUNT_LABELS[params.fromAccountType]}`,
            balancePaise: 0,
            balance: 0,
            inTransitOutPaise: 0,
            updatedAt: Date.now()
          };
      const dstAcc: BranchAccount = dstSnap.exists()
        ? (dstSnap.data() as BranchAccount)
        : {
            id: dstId,
            branchId: params.branchId,
            accountType: params.toAccountType,
            accountName: `${branchName(params.branchId)} ${ACCOUNT_LABELS[params.toAccountType]}`,
            balancePaise: 0,
            balance: 0,
            inTransitOutPaise: 0,
            updatedAt: Date.now()
          };

      const res = applyInternalAccountTransferState({
        sourceAccount: srcAcc,
        destAccount: dstAcc,
        amountPaise: toPaise(params.amountRupees),
        chargesPaise: chargePaise,
        paymentMethod: params.paymentMethod,
        referenceId: refId,
        externalReferenceNumber: params.externalReferenceNumber,
        remarks: params.remarks,
        branchNameLabel: branchName(params.branchId),
        actor: { id: currentUser?.id || '', name: currentUser?.name || 'Admin' },
        now: Date.now(),
        idFactory: (prefix) => doc(collection(db, Collections.BRANCH_FUND_LEDGER)).id || `${prefix}_${Date.now()}`
      });

      tx.set(srcRef, stripUndefined(res.sourceAccount));
      tx.set(dstRef, stripUndefined(res.destAccount));
      for (const entry of res.ledgerEntries) {
        tx.set(doc(db, Collections.BRANCH_FUND_LEDGER, entry.id), stripUndefined(entry));
      }
    });

    if (chargePaise > 0) {
      try {
        const expRef = doc(collection(db, Collections.EXPENSES));
        await setDoc(expRef, {
          id: expRef.id,
          branchId: params.branchId,
          category: 'Other',
          amount: fromPaise(chargePaise),
          paymentMode: params.fromAccountType === 'cash_drawer' ? 'Cash' : 'Bank',
          isPettyCash: params.fromAccountType === 'cash_drawer',
          description: `Charges on internal transfer ${refId} (${ACCOUNT_LABELS[params.fromAccountType]} → ${ACCOUNT_LABELS[params.toAccountType]})`,
          recordedBy: currentUser?.name || 'Admin',
          timestamp: Date.now()
        });
      } catch (err) {
        console.warn('[MobiCart] Non-fatal internal charge expense write failed:', err);
      }
    }

    await logAudit({
      action: 'INTERNAL_ACCOUNT_TRANSFER',
      module: 'Cash & Wallet Management',
      severity: 'info',
      branchId: params.branchId,
      summary: `${refId}: ${formatPaiseINR(toPaise(params.amountRupees))} (${ACCOUNT_LABELS[params.fromAccountType]} → ${ACCOUNT_LABELS[params.toAccountType]})`
    });
    return refId;
  };

  const scopedBranchAccounts = useMemo(
    () => (selectedBranchId === 'ALL' && (isSuperAdmin || activeRole.branchRestriction === 'ALL_BRANCHES') ? rawBranchAccounts : branchScopeFilter(rawBranchAccounts)),
    [rawBranchAccounts, selectedBranchId, activeRole, currentUser, isSuperAdmin]
  );

  const scopedBranchFundTransfers = useMemo(() => {
    if (selectedBranchId === 'ALL' && (isSuperAdmin || activeRole.branchRestriction === 'ALL_BRANCHES')) {
      return [...rawBranchFundTransfers].sort((a, b) => (b.initiatedAt || 0) - (a.initiatedAt || 0));
    }
    const target = selectedBranchId !== 'ALL' ? selectedBranchId : currentUser?.branchId;
    if (!target || target === 'ALL') return [...rawBranchFundTransfers].sort((a, b) => (b.initiatedAt || 0) - (a.initiatedAt || 0));
    return rawBranchFundTransfers
      .filter((t) => t.sendingBranchId === target || t.receivingBranchId === target)
      .sort((a, b) => (b.initiatedAt || 0) - (a.initiatedAt || 0));
  }, [rawBranchFundTransfers, selectedBranchId, activeRole, currentUser, isSuperAdmin]);

  const scopedBranchFundLedger = useMemo(() => {
    return [...branchScopeFilter(rawBranchFundLedger)].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, [rawBranchFundLedger, selectedBranchId, activeRole, currentUser]);

  const createPurchaseOrder = async (po: Omit<PurchaseOrder, 'id' | 'poNumber' | 'createdAt'>) => {
    const poNumber = await generateSeqNumber('PO', 'PO');
    const refDoc = doc(collection(db, Collections.PURCHASE_ORDERS));
    await setDoc(refDoc, { ...po, id: refDoc.id, poNumber, createdAt: Date.now() });
  };

  const receivePurchaseOrder = async (po: PurchaseOrder) => {
    await updateDoc(doc(db, Collections.PURCHASE_ORDERS, po.id), { status: 'received' });
  };

  const recordExpense = async (exp: Omit<ExpenseEntry, 'id'>) => {
    const refDoc = doc(collection(db, Collections.EXPENSES));
    await setDoc(refDoc, { ...exp, id: refDoc.id });
  };

  const lockGstPeriod = async (period: string, arn: string, outputTax: number, itc: number) => {
    await setDoc(doc(db, Collections.GST_PERIOD_LOCKS, period), {
      id: period,
      period,
      arnNumber: arn,
      totalOutputTax: outputTax,
      eligibleItc: itc,
      netPayable: Math.max(0, outputTax - itc),
      lockedBy: currentUser?.name || '',
      lockedAt: Date.now()
    });
    await logAudit({
      action: 'GST_PERIOD_LOCKED',
      module: 'GST Compliance',
      severity: 'critical',
      branchId: 'ALL',
      summary: `Locked GST period ${period} with ARN ${arn}`
    });
  };

  const redeemStaffPoints = async (points: number, itemLabel: string) => {
    if (!currentUser) return;
    const rwRef = doc(collection(db, Collections.REWARD_LEDGER));
    await setDoc(rwRef, {
      id: rwRef.id,
      staffId: currentUser.id,
      staffName: currentUser.name,
      branchId: currentUser.branchId || activeWriteBranch(),
      points: -Math.abs(points),
      profitBasis: 0,
      invoiceNumber: `RWD-${Date.now().toString().slice(-4)}`,
      description: `Redeemed: ${itemLabel}`,
      timestamp: Date.now()
    });
  };

  const approveUserAccount = async (user: StaffUser, role: string, branchId: string, isCashHandler = false) => {
    const canonicalRole = normalizeRoleKey(role);
    const matchedRole = getSystemRoles(roles).find((r) => r.name === canonicalRole) || DEFAULT_ROLES[2];
    const effectiveBranch = canonicalRole === 'Super Admin' ? 'ALL' : branchId;
    await updateDoc(doc(db, Collections.USERS, user.id), {
      status: 'approved',
      isApproved: true,
      role: canonicalRole,
      roleId: matchedRole.id,
      branchId: effectiveBranch,
      isCashHandler,
      approvedBy: currentUser?.name || 'Super Admin',
      approvedAt: Date.now()
    });
    await logAudit({
      action: 'USER_APPROVED',
      module: 'User Management',
      severity: 'warning',
      branchId: effectiveBranch,
      summary: `Approved ${user.name} as ${canonicalRole} on ${effectiveBranch}`
    });
  };

  const createStaffUser = async (params: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role: string;
    branchId: string;
    isCashHandler?: boolean;
  }): Promise<StaffUser> => {
    if (!isSuperAdmin) {
      throw new Error('Only Super Admin can create new user accounts.');
    }
    const cleanName = params.name.trim();
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanPhone = params.phone.trim();
    if (!cleanName || !cleanEmail || !params.password) {
      throw new Error('Name, email, and password are required.');
    }
    const pwCheck = validateStrongPassword(params.password, securityPolicy);
    if (!pwCheck.valid) {
      throw new Error(`Password requirements: ${pwCheck.errors.join(', ')}.`);
    }

    // Use a secondary Firebase app so creating a staff Auth account does NOT sign out the Super Admin
    const secondaryApp =
      getApps().find((a) => a.name === 'secondary-user-creator') ||
      initializeApp(firebaseConfig, 'secondary-user-creator');
    const secondaryAuth = getAuth(secondaryApp);
    let newUid = '';
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, params.password);
      newUid = cred.user.uid;
    } finally {
      try {
        await signOut(secondaryAuth);
      } catch {
        // ignore secondary signout errors
      }
    }

    const canonicalRole = normalizeRoleKey(params.role);
    const matchedRole = getSystemRoles(roles).find((r) => r.name === canonicalRole) || DEFAULT_ROLES[2];
    const effectiveBranch = canonicalRole === 'Super Admin' ? 'ALL' : params.branchId || 'ALL';
    if (canonicalRole !== 'Super Admin' && (!effectiveBranch || effectiveBranch === 'ALL')) {
      throw new Error(`Please assign a specific branch for ${canonicalRole}.`);
    }
    const now = Date.now();
    const profile: StaffUser = {
      id: newUid,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      role: canonicalRole,
      roleId: matchedRole.id,
      branchId: effectiveBranch,
      storeId: 'default',
      status: 'approved',
      isApproved: true,
      isCashHandler: Boolean(params.isCashHandler),
      pinCode: '1234',
      createdAt: now,
      approvedBy: currentUser?.name || 'Super Admin',
      approvedAt: now
    };
    await setDoc(doc(db, Collections.USERS, newUid), stripUndefined(profile));
    await logAudit({
      action: 'STAFF_USER_CREATED',
      module: 'Settings / User Management',
      severity: 'warning',
      branchId: profile.branchId,
      summary: `Super Admin created user ${cleanName} (${cleanEmail}) with role ${profile.role}`
    });
    return profile;
  };

  const updateStaffUser = async (
    user: StaffUser,
    patch: { name: string; phone: string; role: string; branchId: string; isCashHandler: boolean }
  ) => {
    if (!isSuperAdmin) {
      throw new Error('Only Super Admin can edit user accounts.');
    }
    const canonicalRole = normalizeRoleKey(patch.role);
    const matchedRole = getSystemRoles(roles).find((r) => r.name === canonicalRole) || DEFAULT_ROLES[2];
    const effectiveBranch = canonicalRole === 'Super Admin' ? 'ALL' : patch.branchId;
    if (canonicalRole !== 'Super Admin' && (!effectiveBranch || effectiveBranch === 'ALL')) {
      throw new Error(`Please assign a specific branch for ${canonicalRole}.`);
    }
    // Prevent demoting the sole active Super Admin
    if (normalizeRoleKey(user.role) === 'Super Admin' && canonicalRole !== 'Super Admin') {
      const otherSuper = users.some(
        (u) => u.id !== user.id && normalizeRoleKey(u.role) === 'Super Admin' && isUserApproved(u)
      );
      if (!otherSuper) {
        throw new Error('Cannot change role of the sole active Super Admin. Assign another Super Admin first.');
      }
    }
    await updateDoc(doc(db, Collections.USERS, user.id), {
      name: patch.name.trim() || user.name,
      phone: patch.phone.trim(),
      role: canonicalRole,
      roleId: matchedRole.id,
      branchId: effectiveBranch,
      isCashHandler: Boolean(patch.isCashHandler)
    });
    await logAudit({
      action: 'STAFF_USER_UPDATED',
      module: 'Settings / User Management',
      severity: 'warning',
      branchId: effectiveBranch,
      summary: `Updated ${user.email}: role ${canonicalRole}, branch ${effectiveBranch}`
    });
  };

  const toggleUserStatus = async (user: StaffUser, status: 'approved' | 'disabled' | 'rejected') => {
    if (!isSuperAdmin) {
      throw new Error('Only Super Admin can change user account status.');
    }
    if (status !== 'approved') {
      const check = canDeactivateUser(user, users);
      if (!check.allowed) throw new Error(check.reason);
    }
    await updateDoc(doc(db, Collections.USERS, user.id), {
      status,
      isApproved: status === 'approved'
    });
    await logAudit({
      action: `USER_${status.toUpperCase()}`,
      module: 'User Management',
      severity: 'critical',
      branchId: user.branchId,
      summary: `Set ${user.name} status to ${status}`
    });
  };

  const transferSuperAdmin = async (targetUser: StaffUser) => {
    if (!isSuperAdmin || !currentUser) throw new Error('Only active Super Admin can transfer root authority.');
    if (!isUserApproved(targetUser)) throw new Error('Target user must be an approved verified user.');
    const batch = writeBatch(db);
    batch.update(doc(db, Collections.USERS, targetUser.id), { role: 'Super Admin', roleId: 'role-super-admin', branchId: 'ALL' });
    batch.update(doc(db, Collections.USERS, currentUser.id), { role: 'Branch Manager', roleId: 'role-branch-manager' });
    await batch.commit();
    await logAudit({
      action: 'SUPER_ADMIN_TRANSFERRED',
      module: 'Governance',
      severity: 'critical',
      branchId: 'ALL',
      summary: `Transferred Super Admin root authority from ${currentUser.name} to ${targetUser.name}`
    });
  };

  const saveRoleDefinition = async (role: RoleDefinition) => {
    await setDoc(doc(db, Collections.ROLES, role.id), role, { merge: true });
  };

  const saveBranch = async (branch: Branch) => {
    if (!isSuperAdmin) {
      throw new Error('Only Super Admin can create or edit branches.');
    }
    const id = branch.id || `branch-${Date.now()}`;
    await setDoc(doc(db, Collections.BRANCHES, id), { ...branch, id }, { merge: true });
  };

  const shiftAllRecordsToBranch = async (
    targetBranchId: string
  ): Promise<{ totalUpdated: number; breakdown: Record<string, number> }> => {
    if (!isAdmin && !isSuperAdmin) {
      throw new Error('Only Super Admin or Branch Manager can shift all stock and records across branches.');
    }
    const targetBranch = branches.find((b) => b.id === targetBranchId);
    if (!targetBranch) {
      throw new Error('Selected target branch does not exist.');
    }
    const shortLabel = (targetBranch.code || targetBranch.name || targetBranchId).trim();

    const collectionsToShift: string[] = [
      Collections.DEVICES,
      Collections.TRANSACTIONS,
      Collections.LEDGER_ENTRIES,
      Collections.DEALERS,
      Collections.FOLLOW_UPS,
      Collections.REPAIR_TICKETS,
      Collections.RETURN_REQUESTS,
      Collections.RESTOCK_REQUESTS,
      Collections.LIQUIDATION_LOTS,
      Collections.CASH_DEPOSITS,
      Collections.PURCHASE_ORDERS,
      Collections.EXPENSES,
      Collections.SIM_SALES,
      Collections.PENDING_ITEMS,
      Collections.OVERRIDE_REQUESTS,
      Collections.STOCK_AUDITS,
      Collections.APP_NOTIFICATIONS
    ];

    const breakdown: Record<string, number> = {};
    let totalUpdated = 0;

    for (const colName of collectionsToShift) {
      const snap = await getDocs(collection(db, colName));
      const toUpdate = snap.docs.filter((d) => {
        const data = d.data() as { branchId?: string; DefaultLocation?: string };
        if (colName === Collections.DEVICES) {
          return data.branchId !== targetBranchId || data.DefaultLocation !== shortLabel;
        }
        return data.branchId !== targetBranchId;
      });

      if (toUpdate.length === 0) continue;

      for (let i = 0; i < toUpdate.length; i += 400) {
        const chunk = toUpdate.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const docSnap of chunk) {
          const patch: Record<string, unknown> = { branchId: targetBranchId };
          if (colName === Collections.DEVICES) {
            patch.DefaultLocation = shortLabel;
          }
          batch.update(docSnap.ref, patch);
        }
        await batch.commit();
      }

      breakdown[colName] = toUpdate.length;
      totalUpdated += toUpdate.length;
    }

    await logAudit({
      action: 'ALL_RECORDS_SHIFTED_TO_BRANCH',
      module: 'Admin & Roles',
      severity: 'critical',
      branchId: targetBranchId,
      summary: `Shifted ${totalUpdated} record(s) across ${Object.keys(breakdown).length} collection(s) to ${targetBranch.name} (${shortLabel})`
    });

    return { totalUpdated, breakdown };
  };

  const resetOperationalData = async (): Promise<{
    totalDeleted: number;
    breakdown: Record<string, number>;
    skipped: Record<string, string>;
  }> => {
    if (!isAdmin && !isSuperAdmin) {
      throw new Error('Only Super Admin or Branch Manager can reset operational data.');
    }

    const collectionsToClear: string[] = [
      // Stock
      Collections.DEVICES,
      Collections.STOCK_TRANSFERS,
      Collections.STOCK_AUDITS,
      Collections.PENDING_ITEMS,
      // Purchases, Sales & Transactions
      Collections.TRANSACTIONS,
      Collections.LEDGER_ENTRIES,
      Collections.PURCHASE_ORDERS,
      Collections.VENDOR_BILLS,
      Collections.RETURN_REQUESTS,
      Collections.RESTOCK_REQUESTS,
      Collections.LIQUIDATION_LOTS,
      Collections.OVERRIDE_REQUESTS,
      // Cash & Wallet
      Collections.CASH_DEPOSITS,
      Collections.EXPENSES,
      Collections.BRANCH_ACCOUNTS,
      Collections.BRANCH_FUND_TRANSFERS,
      Collections.BRANCH_FUND_LEDGER,
      // Repair Data
      Collections.REPAIR_TICKETS
    ];

    const breakdown: Record<string, number> = {};
    const skipped: Record<string, string> = {};
    let totalDeleted = 0;

    for (const colName of collectionsToClear) {
      try {
        const snap = await getDocs(collection(db, colName));
        if (snap.empty) continue;
        for (let i = 0; i < snap.docs.length; i += 400) {
          const chunk = snap.docs.slice(i, i + 400);
          const batch = writeBatch(db);
          for (const docSnap of chunk) {
            batch.delete(docSnap.ref);
          }
          await batch.commit();
        }
        breakdown[colName] = snap.docs.length;
        totalDeleted += snap.docs.length;
      } catch (err) {
        skipped[colName] = err instanceof Error ? err.message : 'Delete blocked';
      }
    }

    await logAudit({
      action: 'OPERATIONAL_DATA_RESET',
      module: 'Admin & Roles',
      severity: 'critical',
      branchId: 'ALL',
      summary: `Reset operational data: deleted ${totalDeleted} doc(s) across ${Object.keys(breakdown).length} collection(s)${Object.keys(skipped).length ? ` (skipped: ${Object.keys(skipped).join(', ')})` : ''}. Branches, users, roles & settings preserved.`
    });

    return { totalDeleted, breakdown, skipped };
  };

  const clearRemindersAndNotifications = async (): Promise<{
    totalDeleted: number;
    breakdown: Record<string, number>;
  }> => {
    if (!isAdmin && !isSuperAdmin) {
      throw new Error('Only Super Admin or Branch Manager can clear reminders and notifications.');
    }
    const cols: string[] = [Collections.FOLLOW_UPS, Collections.APP_NOTIFICATIONS];
    const breakdown: Record<string, number> = {};
    let totalDeleted = 0;
    for (const colName of cols) {
      const snap = await getDocs(collection(db, colName));
      if (snap.empty) continue;
      for (let i = 0; i < snap.docs.length; i += 400) {
        const chunk = snap.docs.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const docSnap of chunk) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
      }
      breakdown[colName] = snap.docs.length;
      totalDeleted += snap.docs.length;
    }
    await logAudit({
      action: 'REMINDERS_NOTIFICATIONS_CLEARED',
      module: 'Admin & Roles',
      severity: 'warning',
      branchId: 'ALL',
      summary: `Cleared ${totalDeleted} reminder(s) & notification(s) (${Object.entries(breakdown).map(([k, v]) => `${k}: ${v}`).join(', ') || 'none'})`
    });
    return { totalDeleted, breakdown };
  };

  const exportFullBackupJson = async (): Promise<{
    filename: string;
    totalRecords: number;
    counts: Record<string, number>;
    skipped: Record<string, string>;
    storageUrl?: string;
  }> => {
    if (!isAdmin && !isSuperAdmin) {
      throw new Error('Only Admin or Super Admin can export a full database backup.');
    }
    const allCollections = Array.from(new Set<string>(Object.values(Collections)));
    const data: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};
    const skipped: Record<string, string> = {};
    let totalRecords = 0;

    for (const colName of allCollections) {
      try {
        const snap = await getDocs(collection(db, colName));
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        data[colName] = docs;
        counts[colName] = docs.length;
        totalRecords += docs.length;
      } catch (err) {
        skipped[colName] = err instanceof Error ? err.message : 'Read denied';
      }
    }

    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const filename = `MobiCart_Full_Backup_${stamp}.json`;
    const payload = JSON.stringify(
      {
        metadata: {
          application: 'MobiCart / Prime Mobile Store',
          projectId: firebaseConfig.projectId,
          exportedAt: now.getTime(),
          exportedAtIso: now.toISOString(),
          exportedBy: currentUser?.name || currentUser?.email || 'Admin',
          exportedByEmail: currentUser?.email || '',
          totalRecords,
          collectionCount: Object.keys(counts).length,
          counts,
          skipped
        },
        collections: data
      },
      null,
      2
    );

    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    let storageUrl: string | undefined;
    try {
      storageUrl = await uploadFileToStorage(blob, 'backups', filename, 'application/json');
    } catch (err) {
      console.warn('[Storage] Cloud backup upload failed:', err);
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    await logAudit({
      action: 'FULL_BACKUP_EXPORTED',
      module: 'Settings / Backup',
      severity: 'info',
      branchId: 'ALL',
      summary: `Exported full JSON backup (${totalRecords} record(s) across ${Object.keys(counts).length} collection(s))${storageUrl ? ' + saved to Firebase Storage' : ''}`
    });

    return { filename, totalRecords, counts, skipped, storageUrl };
  };

  const saveShopConfig = async (cfg: ShopConfig) => {
    if (!isSuperAdmin) {
      // Preserve Business Details fields — only Super Admin may modify them
      const sanitized: ShopConfig = {
        ...cfg,
        shopName: shopConfig.shopName,
        ownerName: shopConfig.ownerName,
        gstin: shopConfig.gstin,
        stateCode: shopConfig.stateCode,
        phone: shopConfig.phone,
        email: shopConfig.email,
        address: shopConfig.address,
        openingFloatDefault: shopConfig.openingFloatDefault,
        idPrefixes: shopConfig.idPrefixes
      };
      await setDoc(doc(db, Collections.SHOP_CONFIG, 'default'), sanitized, { merge: true });
      return;
    }
    await setDoc(doc(db, Collections.SHOP_CONFIG, 'default'), cfg, { merge: true });
  };

  const saveDealer = async (dealer: Omit<Dealer, 'id'> & { id?: string }) => {
    const id = dealer.id || `dealer-${Date.now()}`;
    await setDoc(doc(db, Collections.DEALERS, id), { ...dealer, id }, { merge: true });
  };

  const saveDiagnosticReport = async (device: PhoneDevice, report: NonNullable<PhoneDevice['diagnosticReport']>) => {
    const passed =
      report.displayOk &&
      report.touchOk &&
      report.frontCameraOk &&
      report.backCameraOk &&
      report.micOk &&
      report.speakerOk &&
      report.earpieceOk &&
      report.chargingPortOk &&
      report.wifiBluetoothOk &&
      report.biometricsOk &&
      report.networkSimOk;
    await updateDoc(doc(db, Collections.DEVICES, device.id), {
      diagnosticReport: report,
      diagnosticPassed: passed,
      readyToSell: passed && device.status === DeviceStatus.IN_STOCK
    });
  };

  const scopedAppNotifications = useMemo(
    () =>
      [...appNotifications]
        .filter((n) => selectedBranchId === 'ALL' || !n.branchId || n.branchId === 'ALL' || n.branchId === selectedBranchId)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 40),
    [appNotifications, selectedBranchId]
  );

  const unreadNotifications = useMemo(() => {
    const uid = currentUser?.id || '';
    if (!uid) return scopedAppNotifications;
    return scopedAppNotifications.filter((n) => !(n.readByUserIds || []).includes(uid));
  }, [scopedAppNotifications, currentUser]);

  // Browser Web Push Notification dispatch for newly arriving appNotifications
  useEffect(() => {
    if (!currentUser || typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    const seenRaw = localStorage.getItem('mobicart_seen_push_ids');
    const seen = new Set<string>(seenRaw ? (JSON.parse(seenRaw) as string[]) : []);
    const cutoff = Date.now() - 86400000;
    let changed = false;
    unreadNotifications
      .filter((n) => (n.createdAt || 0) >= cutoff && !seen.has(n.id))
      .forEach((n) => {
        try {
          new Notification(n.title || 'MobiCart Alert', {
            body: n.message || 'New store activity',
            icon: './mobicart-logo.jpg',
            badge: './mobicart-logo.jpg'
          });
          seen.add(n.id);
          changed = true;
        } catch {
          // ignore browser notification restrictions
        }
      });
    if (changed) {
      localStorage.setItem('mobicart_seen_push_ids', JSON.stringify(Array.from(seen).slice(-200)));
    }
  }, [unreadNotifications, currentUser]);

  const publishAppNotification = async (params: {
    branchId?: string;
    title: string;
    message: string;
    type?: string;
    referenceId?: string;
  }) => {
    const nRef = doc(collection(db, Collections.APP_NOTIFICATIONS));
    await setDoc(nRef, {
      id: nRef.id,
      branchId: params.branchId || 'ALL',
      title: params.title,
      message: params.message,
      type: params.type || 'ALERT',
      referenceId: params.referenceId || '',
      createdBy: currentUser?.name || 'Staff',
      createdByUserId: currentUser?.id || '',
      createdAt: Date.now(),
      readByUserIds: []
    });
  };

  const broadcastNotificationToAllUsers = async (title: string, message: string) => {
    const t = title.trim();
    const m = message.trim();
    if (!t || !m) {
      showToast('Enter both title and message.');
      return;
    }
    await publishAppNotification({ branchId: 'ALL', title: t, message: m, type: 'BROADCAST' });
    showToast('Push & in-app alert sent to all users!');
  };

  const markAppNotificationRead = async (notif: AppNotification) => {
    const uid = currentUser?.id || '';
    if (!uid || !notif.id) return;
    const next = Array.from(new Set([...(notif.readByUserIds || []), uid]));
    await updateDoc(doc(db, Collections.APP_NOTIFICATIONS, notif.id), { readByUserIds: next });
  };

  const markAllAppNotificationsRead = async () => {
    const uid = currentUser?.id || '';
    if (!uid || unreadNotifications.length === 0) return;
    const batch = writeBatch(db);
    unreadNotifications.forEach((n) => {
      if (n.id) {
        batch.update(doc(db, Collections.APP_NOTIFICATIONS, n.id), {
          readByUserIds: Array.from(new Set([...(n.readByUserIds || []), uid]))
        });
      }
    });
    await batch.commit();
  };

  return (
    <MobiCartContext.Provider
      value={{
        firebaseUser,
        authLoading,
        currentUser,
        activeRole,
        isApproved,
        isSeller,
        isAdmin,
        isSuperAdmin,
        selectedBranchId,
        setSelectedBranchId,
        isOnline,
        syncState,
        latencyMs,
        retrySeconds,
        offlineQueue,
        branches,
        roles,
        users,
        devices,
        rawDevicesForAdmin: isAdmin ? branchScopeFilter(rawDevices) : [],
        transactions,
        dealers,
        ledgerEntries: branchScopeFilter(ledgerEntries),
        followUps: branchScopeFilter(followUps),
        appNotifications: scopedAppNotifications,
        unreadNotifications,
        stockTransfers,
        stockAudits,
        tacSpecs,
        cashifyRates,
        overrideRequests: branchScopeFilter(overrideRequests),
        repairTickets: branchScopeFilter(repairTickets),
        returnRequests: branchScopeFilter(returnRequests),
        restockRequests: branchScopeFilter(restockRequests),
        liquidationLots: branchScopeFilter(liquidationLots),
        cashDeposits: branchScopeFilter(cashDeposits),
        branchAccounts: scopedBranchAccounts,
        allBranchAccounts: rawBranchAccounts,
        branchFundTransfers: scopedBranchFundTransfers,
        branchFundLedger: scopedBranchFundLedger,
        fundSyncError,
        purchaseOrders: branchScopeFilter(purchaseOrders),
        expenses: branchScopeFilter(expenses),
        gstPeriodLocks,
        rewardLedger,
        auditLogs,
        simSales: branchScopeFilter(simSales),
        pendingItems: branchScopeFilter(pendingItems),
        shopConfig,
        toast,
        showToast,
        hasPermission,
        branchName,
        loginEmail,
        registerAccount,
        resetPassword,
        logout,
        securityPolicy,
        userSessions,
        securityAuditLogs,
        currentSessionId,
        isSessionVerified,
        pendingSessionConflict,
        sessionEndedNotice,
        timeoutWarningSeconds,
        confirmReplaceSession,
        cancelPendingSessionConflict,
        dismissSessionEndedNotice,
        logoutAllDevices,
        terminateSpecificSession,
        emergencyLogoutAllUsers,
        setUserBlockedStatus,
        changeOwnPassword,
        saveSecurityPolicyConfig,
        stayLoggedIn,
        uploadCompressedImage,
        uploadFileToStorage,
        attachFilesToRecords,
        logAudit,
        generateSeqNumber,
        submitCustomerPurchase,
        bulkImportDevices,
        updateDeviceRecord,
        sellPhonePos,
        sellDealerLotPos,
        requestPriceOverride,
        reviewOverrideRequest,
        initiateStockShift,
        transferDeviceBranchDirect,
        saveStockAuditReport,
        receiveStockShift,
        dispatchBatchTransfer,
        receiveBatchTransfer,
        cancelBatchTransfer,
        resolveDiscrepancyTransfer,
        saveFollowUp,
        completeFollowUp,
        recordPartialDuePayment,
        createRepairTicket,
        updateRepairTicketStage,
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
        completeDeviceRepair,
        createReturnRequest,
        approveRestockDisposition,
        createLiquidationLot,
        submitCashDeposit,
        confirmCashDeposit,
        setBranchAccountOpeningBalance,
        initiateBranchFundTransfer,
        approveBranchFundTransfer,
        rejectBranchFundTransfer,
        cancelBranchFundTransfer,
        dispatchBranchFundTransfer,
        confirmBranchFundReceipt,
        returnBranchFundTransfer,
        settleBranchFundDiscrepancy,
        recordBranchAccountDevicePurchase,
        executeInternalAccountTransfer,
        createPurchaseOrder,
        receivePurchaseOrder,
        recordExpense,
        lockGstPeriod,
        redeemStaffPoints,
        approveUserAccount,
        createStaffUser,
        updateStaffUser,
        toggleUserStatus,
        transferSuperAdmin,
        saveRoleDefinition,
        saveBranch,
        shiftAllRecordsToBranch,
        resetOperationalData,
        clearRemindersAndNotifications,
        exportFullBackupJson,
        saveShopConfig,
        saveDealer,
        saveDiagnosticReport,
        broadcastNotificationToAllUsers,
        markAppNotificationRead,
        markAllAppNotificationsRead
      }}
    >
      {children}
    </MobiCartContext.Provider>
  );
};

export const useMobiCart = () => {
  const ctx = useContext(MobiCartContext);
  if (!ctx) throw new Error('useMobiCart must be used inside MobiCartProvider');
  return ctx;
};
