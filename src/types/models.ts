export const Collections = {
  BRANCHES: 'branches',
  DEVICES: 'devices',
  TRANSACTIONS: 'transactions',
  DEALERS: 'dealers',
  LEDGER_ENTRIES: 'ledger_entries',
  SIM_SALES: 'sim_sales',
  PENDING_ITEMS: 'pending_items',
  STOCK_TRANSFERS: 'stock_transfers',
  STOCK_AUDITS: 'stock_audits',
  TAC_CATALOG: 'tac_catalog',
  SHOP_CONFIG: 'shop_config',
  USERS: 'users',
  ROLES: 'roles',
  FOLLOW_UPS: 'follow_ups',
  APP_NOTIFICATIONS: 'app_notifications',
  CASHIFY_RATES: 'cashify_market_rates',
  BUYBACK_QUOTES: 'buyback_quotes',
  // Web Parity & Extended Enterprise Modules
  OVERRIDE_REQUESTS: 'override_requests',
  REPAIR_TICKETS: 'repair_tickets',
  RETURN_REQUESTS: 'return_requests',
  RESTOCK_REQUESTS: 'restock_requests',
  LIQUIDATION_LOTS: 'liquidation_lots',
  CASH_DEPOSITS: 'cash_deposits',
  PURCHASE_ORDERS: 'purchase_orders',
  VENDOR_BILLS: 'vendor_bills',
  EXPENSES: 'expenses',
  GST_PERIOD_LOCKS: 'gst_period_locks',
  REWARD_LEDGER: 'reward_ledger',
  AUDIT_LOGS: 'audit_logs',
  SYSTEM_SEQUENCES: 'system_sequences',
  // Branch-to-Branch Cash & Wallet Management
  BRANCH_ACCOUNTS: 'branch_accounts',
  BRANCH_FUND_TRANSFERS: 'branch_fund_transfers',
  BRANCH_FUND_LEDGER: 'branch_fund_ledger',
  // Security & Single-Device Session Management
  USER_SESSIONS: 'user_sessions',
  SECURITY_AUDIT_LOGS: 'security_audit_logs',
  SECURITY_CONFIG: 'security_config'
} as const;

export const DeviceStatus = {
  IN_STOCK: 'In Stock',
  IN_REPAIR: 'In Repair',
  RESERVED: 'Reserved',
  IN_TRANSIT: 'In Transit',
  SOLD: 'Sold'
} as const;

export const DeviceGrade = {
  A: 'Grade A',
  B: 'Grade B',
  C: 'Grade C',
  D: 'Grade D',
  NEW: 'New',
  OPEN_BOX: 'Open Box',
  USED: 'Used',
  DAMAGED: 'Damaged',
  DEFECTIVE: 'Defective',
  PARTS: 'Parts-missing-or-damaged'
} as const;

export const PaymentMode = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  SPLIT: 'Split (Cash+UPI)',
  DUE: 'Due / Credit',
  FINANCE: 'Finance',
  BANK: 'Bank'
} as const;

export const PaymentStatus = {
  PAID: 'Paid',
  PARTIAL: 'Partial',
  DUE: 'Due'
} as const;

export const TransactionType = {
  CUSTOMER_BUY: 'Customer Buy',
  DEALER_BUY: 'Dealer Buy',
  PHONE_SALE: 'Phone Sale',
  REPAIR: 'Repair'
} as const;

export type AppModuleKeyType =
  | 'dashboard_analytics'
  | 'buy_phone'
  | 'sell_phone'
  | 'dealer_buy'
  | 'dues_management'
  | 'partial_due_payments'
  | 'kyc_register'
  | 'share_stock'
  | 'inventory_management'
  | 'transaction_history'
  | 'notifications_followups'
  | 'buy_back_guess'
  | 'phone_check'
  | 'repair_desk'
  | 'cash_register'
  | 'gst_compliance'
  | 'audit_trail';

export interface ModulePermissionSet {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  approve: boolean;
  export?: boolean;
}

export interface CalendarPermissions {
  viewCalendar: boolean;
  createReminder: boolean;
  editReschedule: boolean;
  completeApprove: boolean;
  deleteReminder: boolean;
  selectCustomTransactionDates: boolean;
}

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  isSystemRole: boolean;
  branchRestriction: 'ALL_BRANCHES' | 'ASSIGNED_BRANCH_ONLY';
  storeRestriction: 'ALL_STORES' | 'ASSIGNED_STORE_ONLY';
  canViewPurchaseAmounts: boolean;
  canViewSellingPrices: boolean;
  canViewProfitMargins: boolean;
  canViewOutstandingDues: boolean;
  modulePermissions: Record<string, ModulePermissionSet>;
  calendarPermissions: CalendarPermissions;
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  roleId: string;
  branchId: string;
  storeId: string;
  status: 'pending' | 'approved' | 'rejected' | 'disabled' | string;
  isApproved?: boolean;
  isCashHandler?: boolean;
  featureOverrides?: Record<string, boolean>;
  pinCode: string;
  rewardPoints?: number;
  creditLimit?: number;
  approvedBy?: string;
  approvedAt?: number;
  createdAt: number;
  // Single-device session & account security fields
  activeSessionId?: string;
  activeSessionDevice?: string;
  activeSessionBrowser?: string;
  activeSessionLocation?: string;
  activeSessionLoginAt?: number;
  activeSessionLastActivityAt?: number;
  // Dual-device slot tracking (Super Admin & Branch Manager: 1 Web + 1 Android)
  activeWebSessionId?: string;
  activeWebSessionDevice?: string;
  activeWebSessionLocation?: string;
  activeWebSessionLoginAt?: number;
  activeWebSessionLastActivityAt?: number;
  activeAndroidSessionId?: string;
  activeAndroidSessionDevice?: string;
  activeAndroidSessionLocation?: string;
  activeAndroidSessionLoginAt?: number;
  activeAndroidSessionLastActivityAt?: number;
  sessionEpoch?: number;
  sessionExpiresAt?: number;
  lastLogoutReason?: string;
  accountBlocked?: boolean;
  blockedReason?: string;
  blockedAt?: number;
  blockedBy?: string;
  lastLoginAt?: number;
}

export type SessionStatus =
  | 'Active'
  | 'Expired'
  | 'Logged Out'
  | 'Replaced by New Login'
  | 'Terminated by Admin'
  | 'Blocked';

export interface UserSessionRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
  branchId: string;
  branchName?: string;
  deviceType: string;
  platform?: 'web' | 'android';
  browserName: string;
  osName: string;
  deviceLabel: string;
  approxLocation?: string;
  loginAt: number;
  lastActivityAt: number;
  expiresAt: number; // 0 = till logout
  status: SessionStatus;
  logoutAt?: number;
  logoutReason?: string;
  sessionEpoch: number;
}

export interface SecurityPolicyConfig {
  id: string;
  singleDeviceEnabled: boolean;
  otpEnabled: boolean; // Kept false until a backend OTP provider is configured
  roleTimeoutsMinutes: {
    superAdmin: number; // 0 = Till logout
    branchManager: number; // 0 = Till logout
    salesPerson: number; // 0 = Till logout
  };
  failedLoginMaxAttempts: number;
  failedLoginLockoutMinutes: number;
  passwordMinLength: number;
  requireStrongPassword: boolean;
  updatedAt?: number;
  updatedBy?: string;
}

export type SecurityAuditEventType =
  | 'Successful Login'
  | 'Failed Login'
  | 'New Device Login'
  | 'Previous Session Replaced'
  | 'User Logout'
  | 'Logout All Devices'
  | 'Automatic Timeout'
  | 'Admin Force Logout'
  | 'Emergency Logout All'
  | 'Account Blocked'
  | 'Account Unblocked'
  | 'Password Changed'
  | 'Password Reset Requested'
  | 'Security Settings Changed'
  | 'User Role Changed'
  | 'Unauthorized Access Attempt';

export interface SecurityAuditEvent {
  id: string;
  eventType: SecurityAuditEventType;
  userId?: string;
  userName?: string;
  userEmail?: string;
  role?: string;
  branchId?: string;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  sessionId?: string;
  deviceLabel?: string;
  details: string;
  timestamp: number;
}

export interface PendingSessionConflict {
  uid: string;
  user: StaffUser;
  existingSessionId: string;
  deviceLabel: string;
  lastActivityAt: number;
  approxLocation?: string;
  dualDeviceAllowed?: boolean;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  gstin: string;
  isHeadquarters: boolean;
  isActive: boolean;
  createdAt: number;
}

export interface DiagnosticReport {
  displayOk: boolean;
  touchOk: boolean;
  frontCameraOk: boolean;
  backCameraOk: boolean;
  micOk: boolean;
  speakerOk: boolean;
  earpieceOk: boolean;
  chargingPortOk: boolean;
  batteryHealthPercent: number;
  wifiBluetoothOk: boolean;
  biometricsOk: boolean;
  networkSimOk: boolean;
  physicalFrameOk: boolean;
  technicianName: string;
  notes: string;
  checkedAt: number;
}

export interface PhoneDevice {
  id: string;
  branchId: string;
  imei: string;
  imei2?: string;
  sku?: string;
  lotId?: string;
  brand: string;
  model: string;
  ram: string;
  storage: string;
  color: string;
  grade: string;
  category?: string;
  status: string;
  readyToSell: boolean;
  sourceType: 'Customer' | 'Dealer' | 'Liquidation' | string;
  dealerId?: string;
  dealerName?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  kycDocType: string;
  kycDocNumber: string;
  kycComplete: boolean;
  kycSubmittedAt: number;
  kycImageUrls: string[];
  devicePhotoUrls: string[];
  purchaseDocumentUrls?: string[];
  sellerSignatureUrl: string;
  shapathGenerated: boolean;
  shapathPdfUrl?: string;
  salePhotoUrls?: string[];
  saleDocumentUrls?: string[];
  invoicePdfUrl?: string;
  sourceFileUrl?: string;
  hasBox: boolean;
  hasCharger: boolean;
  hasBill: boolean;
  gstTreatment?: 'normal' | 'margin_scheme';
  buyPrice: number;
  originalBuyPrice?: number;
  lastApprovedRepairCost?: number;
  repairCost: number;
  mrp?: number;
  wholesalePrice?: number;
  targetSellPrice: number;
  minSellingPrice: number;
  soldPrice: number;
  discount: number;
  warrantyDays: number;
  companyWarranty?: string;
  batteryHealthPercent?: number | null;
  conditionChecklist?: Record<string, boolean>;
  paymentMode: string;
  paymentStatus: string;
  paidAmount: number;
  cashPaid: number;
  upiPaid: number;
  soldToCustomerName: string;
  soldToCustomerPhone: string;
  soldAt: number;
  purchasedAt: number;
  diagnosticPassed: boolean;
  diagnosticReport?: DiagnosticReport;
  cashifyRateSnapshot?: number | null;
  cashifySourceMode?: string;
  cashifySyncedAt?: number;
  buybackQuoteId?: string;
  inventoryTags?: string[];
  saleChannel?: 'Customer' | 'Dealer' | string;
  soldToDealerId?: string;
  discrepancyFlag?: boolean;
  discrepancyNote?: string;
  activeTransferId?: string;
  activeTransferCode?: string;
  notes: string;
  // Standardized 18-column schema mirrors saved on every device for uniform DB / CSV / Bulk Import parity
  IMEI1?: string;
  IMEI2?: string;
  DefaultLocation?: string;
  Brand?: string;
  Model?: string;
  RAM?: string;
  Storage?: string;
  Color?: string;
  Grade?: string;
  Status?: string;
  BuyingPrice?: number;
  SellingPrice?: number;
  WholesalePrice?: number;
  BatteryHealthPercent?: number | string;
  CompanyWarranty?: string;
  SellerName?: string;
  SellerPhone?: string;
  Notes?: string;
}

export const INVENTORY_TAG_PRESETS = [
  'Walk-in KYC',
  'B2B Verified Lot',
  'Ready for Retail',
  'Dealer Liquidation',
  'High Margin',
  'QC Cleared',
  'Box Missing'
];

export interface Transaction {
  id: string;
  branchId: string;
  type: string;
  invoiceNumber: string;
  deviceId: string;
  imei: string;
  itemTitle: string;
  partyId: string;
  partyName: string;
  partyPhone: string;
  partyGstin?: string;
  placeOfSupply?: string;
  amount: number;
  discount: number;
  costBasis: number;
  profit: number;
  gstAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  gstTreatment?: 'normal' | 'margin_scheme';
  hsnCode?: string;
  paidAmount: number;
  cashAmount: number;
  upiAmount: number;
  cardAmount?: number;
  dueAmount: number;
  dueDate: number;
  warrantyDays: number;
  gstNumber: string;
  paymentMode: string;
  paymentStatus: string;
  itemCount: number;
  staffUserId?: string;
  staffName?: string;
  overrideCodeUsed?: string;
  photoUrls?: string[];
  documentUrls?: string[];
  invoicePdfUrl?: string;
  sourceFileUrl?: string;
  timestamp: number;
  notes: string;
}

export interface Dealer {
  id: string;
  branchId: string;
  shopName: string;
  contactPerson: string;
  phone: string;
  address: string;
  gstin: string;
  isVerifiedDealer?: boolean;
  verificationCode?: string;
  verifiedBy?: string;
  verifiedAt?: number;
  creditLimit?: number;
  paymentTermDays?: number;
  totalPurchased: number;
  totalPaid: number;
  currentBalance: number;
  notes: string;
  createdAt: number;
}

export interface LedgerEntry {
  id: string;
  branchId: string;
  partyType: string;
  partyId: string;
  partyName: string;
  partyPhone: string;
  entryType: 'Credit' | 'Debit' | string;
  amount: number;
  originalAmount: number;
  paidTowardDue: number;
  balanceAfter: number;
  paymentMode: string;
  referenceId: string;
  imei: string;
  dueDate: number;
  lastPaymentAt: number;
  settled: boolean;
  description: string;
  timestamp: number;
}

export interface FollowUpReminder {
  id: string;
  branchId: string;
  module: string;
  category: string;
  title: string;
  partyName: string;
  partyPhone: string;
  imei: string;
  referenceId: string;
  scheduledAt: number;
  completed: boolean;
  approved: boolean;
  completedAt: number;
  notes: string;
  createdBy: string;
  createdAt: number;
}

export interface StockTransfer {
  id: string;
  batchId?: string;
  transferCode?: string;
  shiftNumber?: string;
  deviceId: string;
  imei: string;
  deviceTitle: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  carrierName?: string;
  trackingCode?: string;
  status?: 'in_transit' | 'received' | 'discrepancy' | 'cancelled';
  discrepancyNote?: string;
  configSnapshot?: string;
  buyPriceSnapshot?: number;
  transferredBy: string;
  receivedBy?: string;
  cancelledBy?: string;
  cancelledAt?: number;
  notes: string;
  timestamp: number;
  receivedAt?: number;
}

export interface OverrideRequest {
  id: string;
  requestNumber: string; // REQ-YYYYMMDD-XXXX
  branchId: string;
  deviceId: string;
  imei: string;
  deviceTitle: string;
  sellerId: string;
  sellerName: string;
  costPrice: number;
  minSellingPrice: number;
  requestedPrice: number;
  counterOfferPrice?: number;
  overrideCode?: string; // OVR-XXXXXX
  status: 'pending' | 'approved' | 'counter_offer' | 'declined' | 'consumed';
  reason: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: number;
  reviewedAt?: number;
}

export interface RepairTicket {
  id: string;
  ticketNumber: string; // REP-YYYYMMDD-XXX or SRV-00001
  branchId: string;
  repairType?: 'inventory' | 'customer_service';
  purchaseId?: string;
  deviceId?: string;
  imei: string;
  brand?: string;
  model?: string;
  ram?: string;
  storage?: string;
  color?: string;
  grade?: string;
  physicalCondition?: string;
  devicePhotoUrls?: string[];
  brandModel: string;
  customerName: string;
  customerPhone: string;
  passcode?: string;
  issueDescription: string;
  warrantyType: 'Brand Authorized' | 'Out-of-Warranty Paid' | 'Store Warranty';
  stage:
    | 'Received'
    | 'Diagnosed'
    | 'Awaiting Cost Approval'
    | 'Repairing'
    | 'Ready'
    | 'Delivered'
    | 'Rejected';
  // Inventory cost preservation (originalPurchaseCost is never overwritten)
  originalPurchaseCost?: number;
  revisedPurchaseCost?: number;
  expenseApplied?: boolean;
  appliedRepairExpense?: number;
  // Diagnosis
  actualFault?: string;
  repairDescription?: string;
  requiredSpareParts?: string;
  estimatedPartsCost?: number;
  estimatedLaborCost?: number;
  estimatedExtraCost?: number;
  estimatedCompletionTime?: string;
  technicianNotes?: string;
  diagnosedAt?: number;
  diagnosedBy?: string;
  // Extra cost approval (Inventory Repair only)
  costApprovalStatus?: 'not_required' | 'pending' | 'approved' | 'rejected';
  costApprovedBy?: string;
  costApprovedAt?: number;
  costRejectionReason?: string;
  approvedSellingPrice?: number;
  // Repair & completion
  sparePartsUsed?: string;
  sparePartsCost: number;
  laborCharge: number;
  totalCharge: number;
  actualRepairExpenses?: number;
  finalRepairDescription?: string;
  updatedCondition?: string;
  updatedGrade?: string;
  componentsReplaced?: string;
  finalServiceCharge?: number;
  repairWarranty?: string;
  completedAt?: number;
  // Customer Service Invoice & Payment
  serviceInvoiceNumber?: string;
  taxRatePercent?: number;
  taxAmount?: number;
  paidAmount?: number;
  balanceDue?: number;
  paymentMode?: string;
  paymentStatus?: 'Paid' | 'Partial' | 'Due';
  customerNotifiedAt?: number;
  deliveredAt?: number;
  technicianName: string;
  documentUrls?: string[];
  repairPdfUrl?: string;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReturnRequest {
  id: string;
  returnNumber: string; // RTN-YYYYMMDD-XXX
  branchId: string;
  invoiceNumber: string;
  deviceId: string;
  imei: string;
  deviceTitle: string;
  customerName: string;
  reason: string;
  refundAmount: number;
  refundMode: string;
  restockStatus: 'pending_approval' | 'approved' | 'completed';
  createdBy: string;
  createdAt: number;
}

export interface RestockRequest {
  id: string;
  restockNumber: string; // RST-YYYYMMDD-XXX
  returnId: string;
  branchId: string;
  deviceId: string;
  imei: string;
  deviceTitle: string;
  disposition?: 'return_to_resale' | 'route_to_repair' | 'spare_parts_harvest' | 'write_off_unsellable';
  status: 'pending' | 'approved';
  approvedBy?: string;
  createdAt: number;
  approvedAt?: number;
}

export interface LiquidationLot {
  id: string;
  lotCode: string; // LOT-AMZ-YYYY-XX
  branchId: string;
  vendorName: string;
  totalCost: number;
  unitCount: number;
  gradedCount: number;
  harvestedPartsValue: number;
  status: 'intake' | 'grading' | 'completed';
  notes: string;
  createdAt: number;
}

export interface CashDeposit {
  id: string;
  depositNumber: string; // DEP-YYYYMMDD-XXX
  branchId: string;
  cashierId: string;
  cashierName: string;
  declaredAmount: number;
  countedAmount?: number;
  discrepancy?: number;
  status: 'pending' | 'confirmed' | 'discrepancy_logged';
  handlerName?: string;
  vaultHandoverNote?: string;
  createdAt: number;
  confirmedAt?: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string; // PO-YYYY-XXX
  branchId: string;
  vendorId: string;
  vendorName: string;
  vendorGstin: string;
  itemsSummary: string;
  taxableValue: number;
  gstItcAmount: number;
  totalAmount: number;
  status: 'draft' | 'ordered' | 'received' | 'billed';
  createdAt: number;
}

export interface ExpenseEntry {
  id: string;
  branchId: string;
  category: 'Rent' | 'Salaries' | 'Utilities' | 'Petty Cash' | 'Parts & Supplies' | 'Marketing' | 'Other';
  amount: number;
  paymentMode: string;
  isPettyCash: boolean;
  description: string;
  recordedBy: string;
  timestamp: number;
}

export interface GstPeriodLock {
  id: string; // YYYY-MM
  period: string;
  arnNumber: string;
  totalOutputTax: number;
  eligibleItc: number;
  netPayable: number;
  lockedBy: string;
  lockedAt: number;
}

export interface RewardLedgerEntry {
  id: string;
  staffId: string;
  staffName: string;
  branchId: string;
  points: number; // +earned, -redeemed
  profitBasis: number;
  invoiceNumber: string;
  description: string;
  timestamp: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  userId: string;
  userName: string;
  role: string;
  action: string;
  module: string;
  severity: 'info' | 'warning' | 'critical';
  branchId: string;
  summary: string;
  beforeDiff?: string;
  afterDiff?: string;
}

export interface ShopConfig {
  id: string;
  shopName: string;
  ownerName: string;
  gstin: string;
  phone: string;
  email: string;
  address: string;
  stateCode?: string;
  invoiceFooter: string;
  staffPin: string;
  defaultWarrantyDays: number;
  defaultPrintFormat: 'A4' | 'Thermal 80mm' | string;
  openingFloatDefault?: number;
  idPrefixes?: Record<string, string>;
  subscriptionPlan: string;
  invoiceDesign?: {
    titleLabel?: string;
    accentColor?: string;
    headerNote?: string;
    termsText?: string;
    showGstin?: boolean;
    showAddress?: boolean;
    showPhone?: boolean;
    showImei?: boolean;
    showWarranty?: boolean;
    showTerms?: boolean;
    showSignatureBox?: boolean;
    thermalWidthMm?: 58 | 80;
  };
  displayPrefs?: {
    compactTables?: boolean;
    defaultSidebarCollapsed?: boolean;
    dateFormat?: 'DD MMM YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD';
    showLatencyBadge?: boolean;
  };
  notificationPrefs?: {
    enableSound?: boolean;
    enableBrowserPush?: boolean;
    lowMarginAlerts?: boolean;
    transferAlerts?: boolean;
    repairReadyAlerts?: boolean;
    dailySummaryAlerts?: boolean;
  };
  financeCompanies?: {
    id: string;
    name: string;
    code?: string;
    contactPhone?: string;
    active: boolean;
  }[];
  labelSettings?: {
    shopName?: string;
    defaultSize?: '38x25' | '50x25';
    defaultCopies?: number;
    imeiFormat?: 'full' | 'last5';
    showShopName?: boolean;
    showColor?: boolean;
    showSpecs?: boolean;
    showPrice?: boolean;
    showWarranty?: boolean;
  };
  invoiceStudio?: InvoiceStudioConfig;
}

export type InvoiceDocType =
  | 'sales_invoice'
  | 'purchase_receipt'
  | 'service_invoice'
  | 'service_quotation';

export type InvoiceSectionKey =
  | 'customer'
  | 'items'
  | 'totals'
  | 'payment'
  | 'terms'
  | 'signatures';

export interface ThermalTemplateSettings {
  paperWidthMm: 58 | 80;
  showLogo: boolean;
  logoSize: 'small' | 'medium' | 'large';
  fontSize: 'compact' | 'standard' | 'large';
  showBusinessDetails: boolean;
  showCustomerDetails: boolean;
  showImei: boolean;
  showGstBreakdown: boolean;
  showAmountInWords: boolean;
  showPaymentDetails: boolean;
  showTerms: boolean;
  showSignature: boolean;
  showFooterContact: boolean;
  copyTitle: 'ORIGINAL' | 'DUPLICATE' | 'OFFICE COPY' | '';
}

export interface InvoiceTemplateConfig {
  // Business details
  businessName: string;
  tagline: string;
  logoUrl: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  stateCode?: string;
  cinNo?: string;
  website?: string;
  signatureUrl: string;
  sealUrl: string;
  // Appearance
  layoutStyle?: 'standard' | 'vyapar_grid' | 'retail_landscape' | 'thermal';
  thermal?: ThermalTemplateSettings;
  titleLabel: string;
  primaryColor: string;
  secondaryColor: string;
  fontFamily: 'sans' | 'serif' | 'mono';
  logoPosition: 'left' | 'center' | 'right';
  headerStyle: 'split' | 'centered' | 'banner';
  footerStyle: 'minimal' | 'bordered' | 'accent';
  tableStyle: 'striped' | 'grid' | 'minimal';
  borderStyle: 'none' | 'light' | 'strong';
  marginSize: 'compact' | 'normal' | 'spacious';
  paperSize: 'A4' | 'A5' | 'Letter' | 'Thermal 80mm' | 'Thermal 58mm';
  orientation?: 'portrait' | 'landscape';
  // Numbering
  numberPrefix: string;
  startingNumber: number;
  autoNumbering: boolean;
  branchWiseNumbering: boolean;
  // Show / Hide fields
  fields: {
    customerDetails: boolean;
    productImage: boolean;
    productName: boolean;
    skuImei: boolean;
    quantity: boolean;
    price: boolean;
    discount: boolean;
    gst: boolean;
    subtotal: boolean;
    grandTotal: boolean;
    paymentStatus: boolean;
    warranty: boolean;
    qrCode: boolean;
  };
  // Payment details
  payment: {
    showBankDetails: boolean;
    bankName: string;
    accountHolder: string;
    accountNumber: string;
    ifscCode: string;
    bankBranch: string;
    upiId: string;
    showUpiQr: boolean;
  };
  // Terms & Footer
  warrantyTerms: string;
  returnPolicy: string;
  termsText: string;
  thankYouMessage: string;
  customFooter: string;
  // Advanced editing
  sectionOrder: InvoiceSectionKey[];
  columnWidths: {
    item: number;
    imei: number;
    qty: number;
    price: number;
    amount: number;
  };
  sectionSpacing: 'compact' | 'normal' | 'relaxed';
  textAlign: 'left' | 'center' | 'right';
}

export interface SavedInvoiceTemplate {
  id: string;
  name: string;
  docType: InvoiceDocType;
  builtIn?: boolean;
  config: InvoiceTemplateConfig;
  updatedAt: number;
}

export interface InvoiceStudioConfig {
  templates: SavedInvoiceTemplate[];
  defaultTemplateByDoc: Partial<Record<InvoiceDocType, string>>;
  branchAssignments: Record<string, Partial<Record<InvoiceDocType, string>>>;
  branchConfigs: Record<string, Partial<Record<InvoiceDocType, InvoiceTemplateConfig>>>;
  defaultConfigs: Partial<Record<InvoiceDocType, InvoiceTemplateConfig>>;
}

export interface TacSpec {
  id: string;
  tac: string;
  brand: string;
  model: string;
  ram: string;
  storage: string;
  color: string;
  baseBuybackPrice: number;
  typicalRetailPrice: number;
}

export interface CashifyMarketRate {
  id: string;
  skuId: string;
  brand: string;
  model: string;
  storage: string;
  conditionGrade: string;
  cashifySlug: string;
  rateAmount: number;
  sourceMode: 'AUTO_SYNC' | 'MANUAL_WEBVIEW' | 'UNAVAILABLE' | string;
  fetchedAt: number;
  ttlExpiresAt: number;
  quoteReferenceUrl: string;
}

export interface SimSale {
  id: string;
  branchId: string;
  operatorName: string;
  mobileNumber: string;
  planName: string;
  customerName: string;
  saleAmount: number;
  commission: number;
  paymentMode: string;
  timestamp: number;
}

export interface PendingItem {
  id: string;
  branchId: string;
  deviceId: string;
  imei: string;
  deviceTitle: string;
  category: string;
  description: string;
  assignedTo?: string;
  estimatedCost: number;
  resolved: boolean;
  createdAt: number;
}

export interface StockAuditRecord {
  id: string;
  branchId: string;
  branchName: string;
  totalExpected: number;
  matchedCount: number;
  missingImeis: string[];
  unrecordedImeis: string[];
  auditedBy: string;
  timestamp: number;
}

export interface AppNotification {
  id: string;
  branchId: string;
  title: string;
  message: string;
  type: string;
  referenceId?: string;
  createdBy: string;
  createdByUserId: string;
  createdAt: number;
  readByUserIds: string[];
}

/* ===== Branch-to-Branch Cash & Wallet Transfer Types ===== */

export type BranchAccountType = 'cash_drawer' | 'business_wallet';

export type BranchTransferStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'Rejected'
  | 'In Transit'
  | 'Pending Receipt'
  | 'Partially Received'
  | 'Completed'
  | 'Disputed'
  | 'Cancelled'
  | 'Returned'
  | 'Reversed';

export type FundLedgerTxnType =
  | 'Opening Balance'
  | 'Branch Transfer Out'
  | 'Branch Transfer In'
  | 'Branch Transfer Return'
  | 'Branch Transfer Discrepancy Settlement'
  | 'Branch Transfer Reversal'
  | 'Transfer Charge Expense'
  | 'Device Purchase Out'
  | 'Internal Account Transfer'
  | 'Balance Adjustment';

export interface BranchAccount {
  id: string; // `${branchId}__${accountType}`
  branchId: string;
  accountType: BranchAccountType;
  accountName: string;
  balancePaise: number; // Integer minor units (1 INR = 100 paise)
  balance: number; // Derived display value (balancePaise / 100)
  inTransitOutPaise: number;
  updatedAt: number;
  updatedBy?: string;
}

export interface BranchTransferReceiptEntry {
  id: string;
  idempotencyKey: string;
  amountPaise: number;
  receivedBy: string;
  receivedByUserId: string;
  receivedAt: number;
  remarks?: string;
  ledgerEntryId: string;
}

export interface BranchTransferReturnEntry {
  id: string;
  idempotencyKey: string;
  amountPaise: number;
  returnToBranchId: string;
  returnToAccountType: BranchAccountType;
  returnedBy: string;
  returnedByUserId: string;
  returnedAt: number;
  reason: string;
  ledgerEntryId: string;
}

export interface BranchTransferSettlementEntry {
  id: string;
  idempotencyKey: string;
  amountPaise: number;
  settledBy: string;
  settledByUserId: string;
  settledAt: number;
  reason: string;
  ledgerEntryId: string;
}

export interface BranchFundTransfer {
  id: string;
  transferNumber: string; // BTR-0001, BTR-0002, ...
  sendingBranchId: string;
  sendingAccountId: string;
  sendingAccountType: BranchAccountType;
  receivingBranchId: string;
  receivingAccountId: string;
  receivingAccountType: BranchAccountType;
  requestedAmountPaise: number;
  dispatchedAmountPaise: number;
  receivedAmountPaise: number;
  returnedAmountPaise: number;
  settledDiscrepancyPaise: number;
  outstandingInTransitPaise: number;
  transferChargesPaise: number;
  purpose: string;
  paymentMethod: string;
  externalReferenceNumber?: string;
  initiatedBy: string;
  initiatedByUserId: string;
  approvedBy?: string;
  approvedByUserId?: string;
  dispatchedBy?: string;
  dispatchedByUserId?: string;
  receivedBy?: string;
  receivedByUserId?: string;
  initiatedAt: number;
  approvedAt?: number;
  dispatchedAt?: number;
  receivedAt?: number;
  status: BranchTransferStatus;
  remarks?: string;
  discrepancyNote?: string;
  supportingDocumentUrls?: string[];
  linkedLedgerEntryIds: string[];
  receiptEntries?: BranchTransferReceiptEntry[];
  returnEntries?: BranchTransferReturnEntry[];
  settlementEntries?: BranchTransferSettlementEntry[];
  dispatchIdempotencyKey?: string;
  reversalReferenceId?: string;
  returnReferenceId?: string;
  updatedAt: number;
}

export interface BranchFundLedgerEntry {
  id: string;
  branchId: string;
  accountId: string;
  accountType: BranchAccountType;
  transactionType: FundLedgerTxnType;
  direction: 'debit' | 'credit';
  amountPaise: number;
  balanceBeforePaise: number;
  balanceAfterPaise: number;
  referenceId: string; // BTR-0001 or PUR-...
  transferDocId?: string;
  counterpartyBranchId?: string;
  counterpartyAccountType?: BranchAccountType;
  paymentMethod?: string;
  externalReferenceNumber?: string;
  deviceId?: string;
  imei?: string;
  purchaseId?: string;
  description: string;
  remarks?: string;
  idempotencyKey?: string;
  recordedBy: string;
  recordedByUserId: string;
  timestamp: number;
}

export type BranchObligationKind = 'vendor_payable' | 'money_borrowed' | 'money_receivable';

export interface BranchObligationPayment {
  id: string;
  amount: number;
  accountType: BranchAccountType;
  namedAccountId?: string;
  namedAccountName?: string;
  method: string;
  note?: string;
  recordedBy: string;
  recordedByUserId: string;
  timestamp: number;
}

export type NamedAccountType = 'cash_drawer' | 'bank' | 'overdraft' | 'upi' | 'other';

export interface BranchNamedAccount {
  id: string;
  branchId: string;
  name: string;
  accountType: NamedAccountType;
  openingBalancePaise: number;
  currentBalancePaise: number;
  accountNumberLast4?: string;
  ifsc?: string;
  upiId?: string;
  isActive: boolean;
  notes?: string;
  createdAt: number;
  updatedAt: number;
  updatedBy?: string;
}

export interface BranchObligationRecord {
  id: string;
  branchId: string;
  kind: BranchObligationKind;
  partyName: string;
  partyPhone?: string;
  totalAmount: number;
  settledAmount: number;
  pendingAmount: number;
  dueDate?: number;
  receivingAccountType?: BranchAccountType;
  linkedTxnId?: string;
  linkedInvoiceNo?: string;
  remarks?: string;
  payments: BranchObligationPayment[];
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}
