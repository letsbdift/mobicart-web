import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Barcode,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Landmark,
  Lock,
  Monitor,
  Plus,
  Printer,
  Save,
  Settings,
  Share2,
  Shield,
  Store,
  Trash2,
  Truck,
  UserPlus,
  Users
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import type { WebRoute } from '../components/Layout';
import type { StockTabKey } from '../App';
import { DEFAULT_ROLES } from '../services/rbac';
import { exportStockStandardCsv, printSaleInvoiceDirectly } from '../services/exporters';
import { formatCurrency } from '../services/gstAndMath';
import { PaymentMode, PaymentStatus, TransactionType, type ShopConfig, type Transaction } from '../types/models';

export type SettingsPanelKey =
  | 'hub'
  | 'admin_roles'
  | 'branches'
  | 'users'
  | 'business'
  | 'finance_companies'
  | 'invoice'
  | 'labels'
  | 'display_notifications'
  | 'backup'
  | 'help';

const ACCENT_SWATCHES = [
  { label: 'Charcoal', hex: '#171717' },
  { label: 'Emerald', hex: '#134E35' },
  { label: 'Navy', hex: '#1E2E42' },
  { label: 'Espresso', hex: '#4A3728' },
  { label: 'Burgundy', hex: '#7C2D12' }
];

const SUGGESTED_FINANCE_PARTNERS = ['Bajaj Finserv', 'HDFC Consumer Loans', 'HDB Financial', 'TVS Credit', 'IDFC FIRST Bank', 'Home Credit'];

interface HubCardDef {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  badge?: string;
  meta?: string;
  onClick: () => void;
}

export const SettingsPage: React.FC<{
  onNavigate?: (r: WebRoute, opts?: { saleChannel?: 'Customer' | 'Dealer'; stockTab?: StockTabKey }) => void;
}> = ({ onNavigate }) => {
  const {
    currentUser,
    users,
    roles,
    branches,
    devices,
    transactions,
    dealers,
    repairTickets,
    expenses,
    ledgerEntries,
    branchFundTransfers,
    shopConfig,
    syncState,
    latencyMs,
    isAdmin,
    isSuperAdmin,
    approveUserAccount,
    createStaffUser,
    toggleUserStatus,
    transferSuperAdmin,
    saveRoleDefinition,
    saveBranch,
    shiftAllRecordsToBranch,
    resetOperationalData,
    clearRemindersAndNotifications,
    exportFullBackupJson,
    saveShopConfig,
    branchName,
    showToast
  } = useMobiCart();

  const [panel, setPanel] = useState<SettingsPanelKey>('hub');

  // --- Branch Management (Super Admin only) ---
  const [branchNameInput, setBranchNameInput] = useState('');
  const [branchCodeInput, setBranchCodeInput] = useState('');
  const [branchAddressInput, setBranchAddressInput] = useState('');
  const [branchPhoneInput, setBranchPhoneInput] = useState('');
  const [branchActive, setBranchActive] = useState(true);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [branchBusy, setBranchBusy] = useState(false);

  // --- Shift / Reset tools ---
  const [shiftTargetId, setShiftTargetId] = useState('');
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftResult, setShiftResult] = useState<{ totalUpdated: number; breakdown: Record<string, number> } | null>(null);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetResult, setResetResult] = useState<{ totalDeleted: number; breakdown: Record<string, number>; skipped: Record<string, string> } | null>(null);
  const [notifClearBusy, setNotifClearBusy] = useState(false);

  // --- Create User (Super Admin only) ---
  const allRoles = roles.length ? roles : DEFAULT_ROLES;
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uShowPass, setUShowPass] = useState(false);
  const [uRole, setURole] = useState('Seller');
  const [uBranchId, setUBranchId] = useState(branches[0]?.id || 'ALL');
  const [uCashHandler, setUCashHandler] = useState(false);
  const [uBusy, setUBusy] = useState(false);
  const [uError, setUError] = useState('');
  const [uSuccess, setUSuccess] = useState('');

  useEffect(() => {
    if (branches.length > 0 && uBranchId === 'ALL' && uRole !== 'Super Admin' && uRole !== 'Admin') {
      setUBranchId(branches[0].id);
    }
  }, [branches, uBranchId, uRole]);

  // --- Business Details state ---
  const [bizShopName, setBizShopName] = useState(shopConfig.shopName || '');
  const [bizOwner, setBizOwner] = useState(shopConfig.ownerName || '');
  const [bizGstin, setBizGstin] = useState(shopConfig.gstin || '');
  const [bizStateCode, setBizStateCode] = useState(shopConfig.stateCode || '29');
  const [bizPhone, setBizPhone] = useState(shopConfig.phone || '');
  const [bizEmail, setBizEmail] = useState(shopConfig.email || '');
  const [bizAddress, setBizAddress] = useState(shopConfig.address || '');
  const [bizFloat, setBizFloat] = useState(String(shopConfig.openingFloatDefault ?? 5000));
  const [bizInvPrefix, setBizInvPrefix] = useState(shopConfig.idPrefixes?.INVOICE || 'INV');
  const [bizPurPrefix, setBizPurPrefix] = useState(shopConfig.idPrefixes?.PURCHASE || 'PUR');
  const [bizB2bPrefix, setBizB2bPrefix] = useState(shopConfig.idPrefixes?.B2B_INVOICE || 'B2B-INV');
  const [bizRepPrefix, setBizRepPrefix] = useState(shopConfig.idPrefixes?.REPAIR || 'REP');
  const [bizDepPrefix, setBizDepPrefix] = useState(shopConfig.idPrefixes?.DEPOSIT || 'DEP');
  const [bizSaving, setBizSaving] = useState(false);

  // --- Finance Companies state ---
  const [finName, setFinName] = useState('');
  const [finCode, setFinCode] = useState('');
  const [finPhone, setFinPhone] = useState('');
  const [finBusy, setFinBusy] = useState(false);
  const financeCompanies = shopConfig.financeCompanies || [];

  // --- Barcode & Label Settings state ---
  const [lblShopName, setLblShopName] = useState(() => {
    if (shopConfig.labelSettings?.shopName) return shopConfig.labelSettings.shopName;
    try {
      return window.localStorage.getItem('mobicart_label_shop_name') || shopConfig.shopName || 'M K COMMUNICATION';
    } catch {
      return shopConfig.shopName || 'M K COMMUNICATION';
    }
  });
  const [lblSize, setLblSize] = useState<'38x25' | '50x25'>(shopConfig.labelSettings?.defaultSize || '50x25');
  const [lblCopies, setLblCopies] = useState(String(shopConfig.labelSettings?.defaultCopies ?? 1));
  const [lblImeiFmt, setLblImeiFmt] = useState<'full' | 'last5'>(shopConfig.labelSettings?.imeiFormat || 'full');
  const [lblShowShop, setLblShowShop] = useState(shopConfig.labelSettings?.showShopName !== false);
  const [lblShowColor, setLblShowColor] = useState(shopConfig.labelSettings?.showColor !== false);
  const [lblShowSpecs, setLblShowSpecs] = useState(shopConfig.labelSettings?.showSpecs !== false);
  const [lblShowPrice, setLblShowPrice] = useState(shopConfig.labelSettings?.showPrice !== false);
  const [lblShowWarranty, setLblShowWarranty] = useState(Boolean(shopConfig.labelSettings?.showWarranty));
  const [lblSaving, setLblSaving] = useState(false);

  // --- Invoice Designer state ---
  const [invShopName, setInvShopName] = useState(shopConfig.shopName || '');
  const [invGstin, setInvGstin] = useState(shopConfig.gstin || '');
  const [invPhone, setInvPhone] = useState(shopConfig.phone || '');
  const [invEmail, setInvEmail] = useState(shopConfig.email || '');
  const [invAddress, setInvAddress] = useState(shopConfig.address || '');
  const [invWarranty, setInvWarranty] = useState(String(shopConfig.defaultWarrantyDays ?? 7));
  const [invFormat, setInvFormat] = useState<string>(shopConfig.defaultPrintFormat || 'A4');
  const [invFooter, setInvFooter] = useState(shopConfig.invoiceFooter || '');
  const [invTitle, setInvTitle] = useState(shopConfig.invoiceDesign?.titleLabel || 'TAX / RETAIL INVOICE');
  const [invAccent, setInvAccent] = useState(shopConfig.invoiceDesign?.accentColor || '#171717');
  const [invHeaderNote, setInvHeaderNote] = useState(shopConfig.invoiceDesign?.headerNote || '');
  const [invTerms, setInvTerms] = useState(
    shopConfig.invoiceDesign?.termsText || 'Goods once sold will not be taken back. Physical/liquid damage not covered under warranty.'
  );
  const [invThermalWidth, setInvThermalWidth] = useState<58 | 80>(shopConfig.invoiceDesign?.thermalWidthMm === 58 ? 58 : 80);
  const [invShowGstin, setInvShowGstin] = useState(shopConfig.invoiceDesign?.showGstin !== false);
  const [invShowAddress, setInvShowAddress] = useState(shopConfig.invoiceDesign?.showAddress !== false);
  const [invShowPhone, setInvShowPhone] = useState(shopConfig.invoiceDesign?.showPhone !== false);
  const [invShowImei, setInvShowImei] = useState(shopConfig.invoiceDesign?.showImei !== false);
  const [invShowWarranty, setInvShowWarranty] = useState(shopConfig.invoiceDesign?.showWarranty !== false);
  const [invShowTerms, setInvShowTerms] = useState(shopConfig.invoiceDesign?.showTerms !== false);
  const [invShowSig, setInvShowSig] = useState(shopConfig.invoiceDesign?.showSignatureBox !== false);
  const [invPreviewMode, setInvPreviewMode] = useState<'a4' | 'thermal'>('a4');
  const [invSaving, setInvSaving] = useState(false);

  // --- Display & Notifications state ---
  const [compactTables, setCompactTables] = useState(Boolean(shopConfig.displayPrefs?.compactTables));
  const [defaultSidebarCollapsed, setDefaultSidebarCollapsed] = useState(Boolean(shopConfig.displayPrefs?.defaultSidebarCollapsed));
  const [dateFormat, setDateFormat] = useState<'DD MMM YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD'>(
    shopConfig.displayPrefs?.dateFormat || 'DD MMM YYYY'
  );
  const [showLatencyBadge, setShowLatencyBadge] = useState(shopConfig.displayPrefs?.showLatencyBadge !== false);

  const [enableSound, setEnableSound] = useState(shopConfig.notificationPrefs?.enableSound !== false);
  const [enableBrowserPush, setEnableBrowserPush] = useState(shopConfig.notificationPrefs?.enableBrowserPush !== false);
  const [lowMarginAlerts, setLowMarginAlerts] = useState(shopConfig.notificationPrefs?.lowMarginAlerts !== false);
  const [transferAlerts, setTransferAlerts] = useState(shopConfig.notificationPrefs?.transferAlerts !== false);
  const [repairReadyAlerts, setRepairReadyAlerts] = useState(shopConfig.notificationPrefs?.repairReadyAlerts !== false);
  const [dailySummaryAlerts, setDailySummaryAlerts] = useState(Boolean(shopConfig.notificationPrefs?.dailySummaryAlerts));
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [pushPerm, setPushPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  // --- Backup & Export state ---
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupResult, setBackupResult] = useState<{
    filename: string;
    totalRecords: number;
    counts: Record<string, number>;
    skipped: Record<string, string>;
  } | null>(null);
  const [backupError, setBackupError] = useState('');

  // Sync forms when Firestore shopConfig updates
  useEffect(() => {
    setBizShopName(shopConfig.shopName || '');
    setBizOwner(shopConfig.ownerName || '');
    setBizGstin(shopConfig.gstin || '');
    setBizStateCode(shopConfig.stateCode || '29');
    setBizPhone(shopConfig.phone || '');
    setBizEmail(shopConfig.email || '');
    setBizAddress(shopConfig.address || '');
    setBizFloat(String(shopConfig.openingFloatDefault ?? 5000));
    setBizInvPrefix(shopConfig.idPrefixes?.INVOICE || 'INV');
    setBizPurPrefix(shopConfig.idPrefixes?.PURCHASE || 'PUR');
    setBizB2bPrefix(shopConfig.idPrefixes?.B2B_INVOICE || 'B2B-INV');
    setBizRepPrefix(shopConfig.idPrefixes?.REPAIR || 'REP');
    setBizDepPrefix(shopConfig.idPrefixes?.DEPOSIT || 'DEP');

    setInvShopName(shopConfig.shopName || '');
    setInvGstin(shopConfig.gstin || '');
    setInvPhone(shopConfig.phone || '');
    setInvEmail(shopConfig.email || '');
    setInvAddress(shopConfig.address || '');
    setInvWarranty(String(shopConfig.defaultWarrantyDays ?? 7));
    setInvFormat(shopConfig.defaultPrintFormat || 'A4');
    setInvFooter(shopConfig.invoiceFooter || '');
    if (shopConfig.invoiceDesign) {
      setInvTitle(shopConfig.invoiceDesign.titleLabel || 'TAX / RETAIL INVOICE');
      setInvAccent(shopConfig.invoiceDesign.accentColor || '#171717');
      setInvHeaderNote(shopConfig.invoiceDesign.headerNote || '');
      if (shopConfig.invoiceDesign.termsText !== undefined) setInvTerms(shopConfig.invoiceDesign.termsText);
      setInvThermalWidth(shopConfig.invoiceDesign.thermalWidthMm === 58 ? 58 : 80);
      setInvShowGstin(shopConfig.invoiceDesign.showGstin !== false);
      setInvShowAddress(shopConfig.invoiceDesign.showAddress !== false);
      setInvShowPhone(shopConfig.invoiceDesign.showPhone !== false);
      setInvShowImei(shopConfig.invoiceDesign.showImei !== false);
      setInvShowWarranty(shopConfig.invoiceDesign.showWarranty !== false);
      setInvShowTerms(shopConfig.invoiceDesign.showTerms !== false);
      setInvShowSig(shopConfig.invoiceDesign.showSignatureBox !== false);
    }
    if (shopConfig.labelSettings) {
      if (shopConfig.labelSettings.shopName) setLblShopName(shopConfig.labelSettings.shopName);
      if (shopConfig.labelSettings.defaultSize) setLblSize(shopConfig.labelSettings.defaultSize);
      if (shopConfig.labelSettings.defaultCopies !== undefined) setLblCopies(String(shopConfig.labelSettings.defaultCopies));
      if (shopConfig.labelSettings.imeiFormat) setLblImeiFmt(shopConfig.labelSettings.imeiFormat);
      setLblShowShop(shopConfig.labelSettings.showShopName !== false);
      setLblShowColor(shopConfig.labelSettings.showColor !== false);
      setLblShowSpecs(shopConfig.labelSettings.showSpecs !== false);
      setLblShowPrice(shopConfig.labelSettings.showPrice !== false);
      setLblShowWarranty(Boolean(shopConfig.labelSettings.showWarranty));
    }
    if (shopConfig.displayPrefs) {
      setCompactTables(Boolean(shopConfig.displayPrefs.compactTables));
      setDefaultSidebarCollapsed(Boolean(shopConfig.displayPrefs.defaultSidebarCollapsed));
      if (shopConfig.displayPrefs.dateFormat) setDateFormat(shopConfig.displayPrefs.dateFormat);
      setShowLatencyBadge(shopConfig.displayPrefs.showLatencyBadge !== false);
    }
    if (shopConfig.notificationPrefs) {
      setEnableSound(shopConfig.notificationPrefs.enableSound !== false);
      setEnableBrowserPush(shopConfig.notificationPrefs.enableBrowserPush !== false);
      setLowMarginAlerts(shopConfig.notificationPrefs.lowMarginAlerts !== false);
      setTransferAlerts(shopConfig.notificationPrefs.transferAlerts !== false);
      setRepairReadyAlerts(shopConfig.notificationPrefs.repairReadyAlerts !== false);
      setDailySummaryAlerts(Boolean(shopConfig.notificationPrefs.dailySummaryAlerts));
    }
  }, [shopConfig]);

  if (!isAdmin && !isSuperAdmin) {
    return (
      <div className="page-section--settings">
        <div className="rounded-[20px] border border-[#E2E2E2] bg-white p-8 text-center">
          <Lock className="mx-auto mb-3 h-8 w-8 text-[#737373]" />
          <h2 className="text-base font-bold text-[#171717]">Settings Restricted</h2>
          <p className="mt-1 text-xs text-[#646464]">Only Admins and Super Admins can access Store Settings.</p>
        </div>
      </div>
    );
  }

  const readyStockCount = devices.filter((d) => d.status === 'In Stock' || d.readyToSell).length;
  const openDuesCount = ledgerEntries.filter((l) => !l.settled && l.amount > 0).length;

  const categories: { title: string; subtitle: string; cards: HubCardDef[] }[] = [
    {
      title: 'Administration & Access',
      subtitle: 'Roles, store locations, staff accounts & business profile',
      cards: [
        {
          id: 'admin_roles',
          title: 'Admin & Roles',
          subtitle: 'RBAC cost-concealment guardrails, branch data shift & reset tools',
          icon: <Shield className="h-5 w-5" />,
          meta: `${allRoles.length} roles`,
          onClick: () => setPanel('admin_roles')
        },
        {
          id: 'branches',
          title: 'Branch Management',
          subtitle: 'Create, edit & manage store branches and short codes',
          icon: <Building2 className="h-5 w-5" />,
          badge: 'Super Admin',
          meta: `${branches.length} branches`,
          onClick: () => setPanel('branches')
        },
        {
          id: 'users',
          title: 'User Management',
          subtitle: 'Create staff accounts, assign roles & manage access (signup disabled)',
          icon: <Users className="h-5 w-5" />,
          badge: 'Super Admin',
          meta: `${users.length} users`,
          onClick: () => setPanel('users')
        },
        {
          id: 'business',
          title: 'Business Details',
          subtitle: 'Store name, owner, GSTIN, address, opening float & ID prefixes',
          icon: <Store className="h-5 w-5" />,
          onClick: () => setPanel('business')
        }
      ]
    },
    {
      title: 'Operations & Directory',
      subtitle: 'Quick access to existing modules & finance partners (zero duplication)',
      cards: [
        {
          id: 'stock_audit',
          title: 'Stock Audit',
          subtitle: 'Physical inventory verification & audit reports',
          icon: <ClipboardCheck className="h-5 w-5" />,
          meta: `${devices.length} units`,
          onClick: () => onNavigate?.('stock', { stockTab: 'audit' })
        },
        {
          id: 'share_stock',
          title: 'Share Ready Stock',
          subtitle: 'Customer & dealer WhatsApp quotes, PDF & Excel catalogs',
          icon: <Share2 className="h-5 w-5" />,
          meta: `${readyStockCount} ready`,
          onClick: () => onNavigate?.('stock', { stockTab: 'ready' })
        },
        {
          id: 'dues',
          title: 'Dues & Pending Payments',
          subtitle: 'Customer receivables, buyback payables & aging buckets',
          icon: <CreditCard className="h-5 w-5" />,
          meta: `${openDuesCount} open`,
          onClick: () => onNavigate?.('dues')
        },
        {
          id: 'customers_vendors',
          title: 'Customers & Vendors',
          subtitle: 'Verified dealers, credit limits & purchase orders',
          icon: <Truck className="h-5 w-5" />,
          meta: `${dealers.length} dealers`,
          onClick: () => onNavigate?.('vendors_po')
        },
        {
          id: 'finance_companies',
          title: 'Finance Companies',
          subtitle: 'Manage NBFC & EMI financing partners offered at checkout',
          icon: <Landmark className="h-5 w-5" />,
          meta: `${financeCompanies.filter((f) => f.active).length} active`,
          onClick: () => setPanel('finance_companies')
        }
      ]
    },
    {
      title: 'Design, Preferences & System',
      subtitle: 'Branding, barcode stickers, alerts, full backups & support',
      cards: [
        {
          id: 'invoice',
          title: 'Invoice Designer',
          subtitle: 'Customize A4 & thermal invoice branding, fields & live preview',
          icon: <FileText className="h-5 w-5" />,
          onClick: () => setPanel('invoice')
        },
        {
          id: 'labels',
          title: 'Barcode & Label Settings',
          subtitle: 'Default sticker size, shop header, copies & IMEI format',
          icon: <Barcode className="h-5 w-5" />,
          meta: lblSize === '38x25' ? '38×25 mm' : '50×25 mm',
          onClick: () => setPanel('labels')
        },
        {
          id: 'display_notifications',
          title: 'Display & Notifications',
          subtitle: 'Table density, sidebar default, date format & push alerts',
          icon: <Monitor className="h-5 w-5" />,
          onClick: () => setPanel('display_notifications')
        },
        {
          id: 'backup',
          title: 'Backup & Export',
          subtitle: 'Download complete database JSON backup & stock CSV',
          icon: <DatabaseBackup className="h-5 w-5" />,
          onClick: () => setPanel('backup')
        },
        {
          id: 'help',
          title: 'Help & Support',
          subtitle: 'Workflow guides, scanner shortcuts, sync info & version',
          icon: <HelpCircle className="h-5 w-5" />,
          meta: 'v1.6.0',
          onClick: () => setPanel('help')
        }
      ]
    }
  ];

  const PANEL_TITLES: Record<SettingsPanelKey, { title: string; subtitle: string }> = {
    hub: {
      title: 'Settings',
      subtitle: 'Centralized control for governance, users, branches, branding, preferences & backups.'
    },
    admin_roles: {
      title: 'Admin & Roles',
      subtitle: 'RBAC cost-concealment guardrails, branch record shift & fresh-start reset tools.'
    },
    branches: {
      title: 'Branch Management',
      subtitle: 'Super Admin control for store branches, short codes & addresses.'
    },
    users: {
      title: 'User Management',
      subtitle: 'Create approved staff accounts and assign roles. Public signup is disabled.'
    },
    business: {
      title: 'Business Details',
      subtitle: 'Shop identity, GSTIN, default opening float & document ID prefixes.'
    },
    finance_companies: {
      title: 'Finance Companies',
      subtitle: 'Configure NBFC and EMI lending partners available for store sales.'
    },
    invoice: {
      title: 'Invoice Designer',
      subtitle: 'Customize A4 PDFs, direct prints & thermal receipts with live preview.'
    },
    labels: {
      title: 'Barcode & Label Settings',
      subtitle: 'Default sticker preferences synced with Stock & Labels → Label Studio.'
    },
    display_notifications: {
      title: 'Display & Notifications',
      subtitle: 'Layout density, sidebar behavior, date format & alert preferences.'
    },
    backup: {
      title: 'Backup & Export',
      subtitle: 'Export all Firestore database collections into a downloadable JSON file.'
    },
    help: {
      title: 'Help & Support',
      subtitle: 'Quick workflows, scanner tips, system health & version details.'
    }
  };

  const draftShopConfig = (): ShopConfig => ({
    ...shopConfig,
    shopName: invShopName.trim() || 'M K COMMUNICATION',
    gstin: invGstin.trim().toUpperCase(),
    phone: invPhone.trim(),
    email: invEmail.trim(),
    address: invAddress.trim(),
    defaultWarrantyDays: Math.max(0, Number(invWarranty) || 0),
    defaultPrintFormat: invFormat,
    invoiceFooter: invFooter.trim(),
    invoiceDesign: {
      titleLabel: invTitle.trim() || 'TAX / RETAIL INVOICE',
      accentColor: invAccent,
      headerNote: invHeaderNote.trim(),
      termsText: invTerms.trim(),
      thermalWidthMm: invThermalWidth,
      showGstin: invShowGstin,
      showAddress: invShowAddress,
      showPhone: invShowPhone,
      showImei: invShowImei,
      showWarranty: invShowWarranty,
      showTerms: invShowTerms,
      showSignatureBox: invShowSig
    }
  });

  const sampleTxn: Transaction = {
    id: 'sample-inv',
    branchId: branches[0]?.id || 'ALL',
    type: TransactionType.PHONE_SALE,
    invoiceNumber: 'INV-SAMPLE-001',
    deviceId: 'sample-dev',
    imei: '356789110001234',
    itemTitle: 'Apple iPhone 15 Pro 256 GB',
    partyId: 'sample-cust',
    partyName: 'Sample Customer',
    partyPhone: '+91 98765 43210',
    partyGstin: '',
    amount: 74900,
    discount: 0,
    costBasis: 65000,
    profit: 9900,
    gstAmount: 1782,
    gstTreatment: 'margin_scheme',
    paidAmount: 74900,
    cashAmount: 24900,
    upiAmount: 50000,
    cardAmount: 0,
    dueAmount: 0,
    dueDate: Date.now(),
    warrantyDays: Math.max(0, Number(invWarranty) || 7),
    gstNumber: invGstin || shopConfig.gstin,
    paymentMode: PaymentMode.SPLIT,
    paymentStatus: PaymentStatus.PAID,
    itemCount: 1,
    staffUserId: currentUser?.id || '',
    staffName: currentUser?.name || 'Admin',
    timestamp: Date.now(),
    notes: ''
  };

  return (
    <div className="page-section--wide space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {panel !== 'hub' && (
            <button
              type="button"
              onClick={() => setPanel('hub')}
              className="mb-2 inline-flex min-h-0 items-center gap-1.5 rounded-full border border-[#DCDCDC] bg-white px-3 py-1 text-xs font-semibold text-[#525252] hover:bg-[#EFEFEF] hover:text-[#171717]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Settings
            </button>
          )}
          <h1 className="page-title flex items-center gap-2 text-[#171717]">
            <Settings className="h-5 w-5 text-[#171717]" /> {PANEL_TITLES[panel].title}
          </h1>
          <p className="mt-0.5 text-xs text-[#646464]">{PANEL_TITLES[panel].subtitle}</p>
        </div>

        {panel === 'hub' && (
          <div className="flex items-center gap-2 rounded-full border border-[#E2E2E2] bg-white px-3.5 py-1.5 text-xs font-medium text-[#525252]">
            <span className={`h-2 w-2 rounded-full ${syncState === 'online' ? 'bg-[#2C7250]' : 'bg-[#917121]'}`} />
            <span>{shopConfig.shopName || 'MobiCart'}</span>
            <span className="text-[#BDBDBD]">·</span>
            <span className="font-semibold text-[#171717]">{isSuperAdmin ? 'Super Admin' : 'Admin'}</span>
          </div>
        )}
      </div>

      {/* ================= HUB VIEW: CATEGORIZED CARD GRID ================= */}
      {panel === 'hub' && (
        <div className="space-y-7">
          {categories.map((cat) => (
            <section key={cat.title} className="space-y-3">
              <div>
                <h2 className="text-sm font-bold text-[#171717]">{cat.title}</h2>
                <p className="text-xs text-[#737373]">{cat.subtitle}</p>
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {cat.cards.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={card.onClick}
                    className="group flex min-h-0 w-full items-start justify-between gap-3 rounded-[18px] border border-[#E2E2E2] bg-white p-4 text-left transition hover:border-[#BDBDBD] hover:bg-[#FAFAFA]"
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFEFEF] text-[#171717] transition group-hover:bg-[#171717] group-hover:text-white">
                        {card.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-[13.5px] font-bold text-[#171717]">{card.title}</p>
                          {card.badge && (
                            <span className="rounded-full bg-[#EFEFEF] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#525252]">
                              {card.badge}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-snug text-[#646464]">{card.subtitle}</p>
                        {card.meta && (
                          <p className="mt-1.5 text-[10.5px] font-semibold text-[#737373] mc-num">{card.meta}</p>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#9CA3AF] transition group-hover:translate-x-0.5 group-hover:text-[#171717]" />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* ================= 1. ADMIN & ROLES ================= */}
      {panel === 'admin_roles' && (
        <div className="space-y-5">
          <div className="space-y-3 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-[#171717]">RBAC Role Matrix &amp; Cost Concealment Guardrails</h2>
              <p className="mt-0.5 text-xs text-[#646464]">
                Control which roles can view purchase costs, profit margins, and outstanding dues. Changes apply instantly across all devices.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {allRoles.map((role) => (
                <div key={role.id} className="space-y-2 rounded-[14px] border border-[#E2E2E2] bg-[#F7F7F7] p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-[#171717]">{role.name}</p>
                    <span className="rounded-full bg-[#DFDFDF] px-2 py-0.5 text-[10px] font-semibold text-[#525252]">
                      {role.branchRestriction === 'ALL_BRANCHES' ? 'All Branches' : 'Single Branch'}
                    </span>
                  </div>
                  {role.description && <p className="text-[11px] text-[#646464]">{role.description}</p>}
                  <div className="flex flex-wrap gap-3 pt-1">
                    <label className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-[#171717]"
                        checked={role.canViewPurchaseAmounts}
                        onChange={(e) => saveRoleDefinition({ ...role, canViewPurchaseAmounts: e.target.checked })}
                      />
                      View Cost
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-[#171717]"
                        checked={role.canViewProfitMargins}
                        onChange={(e) => saveRoleDefinition({ ...role, canViewProfitMargins: e.target.checked })}
                      />
                      View Profit
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-[#171717]"
                        checked={role.canViewOutstandingDues}
                        onChange={(e) => saveRoleDefinition({ ...role, canViewOutstandingDues: e.target.checked })}
                      />
                      View Dues
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {isSuperAdmin && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {branches.length > 0 && (
                <div className="space-y-2.5 rounded-[20px] border border-[#E2E2E2] bg-white p-5 text-xs">
                  <p className="text-sm font-bold text-[#171717]">Shift All Stock &amp; Records to Branch</p>
                  <p className="text-[11px] text-[#646464]">
                    Reassigns all devices (plus DefaultLocation), transactions, ledgers, dealers, repair tickets, deposits, POs, expenses &amp; reminders to the selected branch.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Target Branch for Shift"
                      value={shiftTargetId}
                      onChange={(e) => setShiftTargetId(e.target.value)}
                      className="h-10 min-w-[180px] flex-1 rounded-xl border bg-white px-3 text-xs font-semibold"
                    >
                      <option value="">Select Target Branch...</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code || b.id})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!shiftTargetId || shiftBusy}
                      onClick={async () => {
                        setShiftBusy(true);
                        setShiftResult(null);
                        try {
                          const res = await shiftAllRecordsToBranch(shiftTargetId);
                          setShiftResult(res);
                          showToast(`Shifted ${res.totalUpdated} record(s) cleanly`);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Shift failed');
                        } finally {
                          setShiftBusy(false);
                        }
                      }}
                      className="h-10 rounded-xl bg-[#171717] px-4 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {shiftBusy ? 'Shifting...' : 'Shift All Records'}
                    </button>
                  </div>
                  {shiftResult && (
                    <div className="rounded-xl bg-[#DCF2E4] px-3 py-2 text-[11px] font-semibold text-[#23613D]">
                      Total updated: {shiftResult.totalUpdated} record(s)
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2.5 rounded-[20px] border border-[#F3C5C5] bg-[#FDF2F2] p-5 text-xs">
                <p className="flex items-center gap-1.5 text-sm font-bold text-[#A52A2A]">
                  <Trash2 className="h-4 w-4" /> Reset Operational Data (Start Fresh)
                </p>
                <p className="text-[11px] text-[#7A2020]">
                  Deletes all stock, purchases, sales, transactions, dues, cash &amp; wallet data, and repair tickets. Preserves branches, users, roles, dealers, settings &amp; audit logs.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="Type RESET to confirm"
                    className="h-10 min-w-[160px] flex-1 rounded-xl border border-[#E5B4B4] bg-white px-3 text-xs font-semibold text-[#171717]"
                  />
                  <button
                    type="button"
                    disabled={resetBusy || resetConfirmText.trim() !== 'RESET'}
                    onClick={async () => {
                      setResetBusy(true);
                      setResetResult(null);
                      try {
                        const res = await resetOperationalData();
                        setResetResult(res);
                        setResetConfirmText('');
                        showToast(`Deleted ${res.totalDeleted} record(s) — fresh start ready`);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Reset failed');
                      } finally {
                        setResetBusy(false);
                      }
                    }}
                    className="h-10 rounded-xl bg-[#A52A2A] px-4 text-xs font-bold text-white hover:bg-[#8A2222] disabled:opacity-45"
                  >
                    {resetBusy ? 'Resetting...' : 'Clear Data'}
                  </button>
                </div>
                {resetResult && (
                  <div className="rounded-xl border border-[#E5B4B4] bg-white px-3 py-2 text-[11px] text-[#171717]">
                    <span className="font-semibold text-[#23613D]">Deleted {resetResult.totalDeleted} record(s)</span>
                    {Object.keys(resetResult.skipped).length > 0 && (
                      <span className="ml-2 font-semibold text-[#A52A2A]">
                        Skipped: {Object.keys(resetResult.skipped).join(', ')}
                      </span>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5B4B4]/70 pt-2.5">
                  <span className="text-[11px] text-[#7A2020]">Clear follow-up reminders &amp; notifications.</span>
                  <button
                    type="button"
                    disabled={notifClearBusy}
                    onClick={async () => {
                      setNotifClearBusy(true);
                      try {
                        const res = await clearRemindersAndNotifications();
                        showToast(`Cleared ${res.totalDeleted} reminder(s) & notification(s)`);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Clear failed');
                      } finally {
                        setNotifClearBusy(false);
                      }
                    }}
                    className="h-8 rounded-xl border border-[#A52A2A]/40 bg-white px-3 text-[11px] font-bold text-[#A52A2A] hover:bg-[#A52A2A] hover:text-white disabled:opacity-45"
                  >
                    {notifClearBusy ? 'Clearing...' : 'Clear Reminders & Notifications'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= 2. BRANCH MANAGEMENT (SUPER ADMIN ONLY) ================= */}
      {panel === 'branches' && (
        <div className="space-y-5">
          {!isSuperAdmin ? (
            <div className="rounded-[20px] border border-[#E2E2E2] bg-white p-8 text-center">
              <Lock className="mx-auto mb-3 h-8 w-8 text-[#737373]" />
              <h2 className="text-base font-bold text-[#171717]">Super Admin Only</h2>
              <p className="mt-1 text-xs text-[#646464]">
                Branch creation and branch modification are restricted exclusively to the Super Admin.
              </p>
            </div>
          ) : (
            <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
              <div>
                <h2 className="text-sm font-bold text-[#171717]">Create / Edit Branch</h2>
                <p className="mt-0.5 text-xs text-[#646464]">
                  Short codes appear across Stock, Bulk Import, and Cash &amp; Wallet.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="lg:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">Branch Name *</label>
                  <input value={branchNameInput} onChange={(e) => setBranchNameInput(e.target.value)} placeholder="e.g. MK Communication" className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Short Code</label>
                  <input value={branchCodeInput} onChange={(e) => setBranchCodeInput(e.target.value.toUpperCase())} placeholder="e.g. MK" className="h-11 w-full rounded-xl border bg-white px-3 text-sm uppercase" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Phone (Optional)</label>
                  <input value={branchPhoneInput} onChange={(e) => setBranchPhoneInput(e.target.value)} placeholder="+91..." className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-xs font-semibold">Full Branch Address (with PIN)</label>
                  <input value={branchAddressInput} onChange={(e) => setBranchAddressInput(e.target.value)} placeholder="Street, Area, City, PIN" className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
                </div>
                <div className="flex items-end">
                  <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-[#D4D4D4] bg-[#F5F5F5] px-3 text-xs font-semibold">
                    <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={branchActive} onChange={(e) => setBranchActive(e.target.checked)} />
                    Active
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {editingBranchId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBranchId(null);
                      setBranchNameInput('');
                      setBranchCodeInput('');
                      setBranchAddressInput('');
                      setBranchPhoneInput('');
                      setBranchActive(true);
                    }}
                    className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#525252]"
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="button"
                  disabled={branchBusy}
                  onClick={async () => {
                    const cleanName = branchNameInput.trim();
                    if (!cleanName) {
                      showToast('Enter a branch name');
                      return;
                    }
                    const cleanCode =
                      branchCodeInput.trim().toUpperCase() ||
                      cleanName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
                    setBranchBusy(true);
                    try {
                      if (editingBranchId) {
                        const existing = branches.find((x) => x.id === editingBranchId);
                        await saveBranch({
                          id: editingBranchId,
                          name: cleanName,
                          code: cleanCode,
                          address: branchAddressInput.trim(),
                          phone: branchPhoneInput.trim(),
                          gstin: existing?.gstin || shopConfig.gstin,
                          isHeadquarters: Boolean(existing?.isHeadquarters),
                          isActive: branchActive,
                          createdAt: existing?.createdAt || Date.now()
                        });
                        setEditingBranchId(null);
                        showToast(`Updated branch "${cleanName}" (${cleanCode})`);
                      } else {
                        await saveBranch({
                          id: `branch-${Date.now()}`,
                          name: cleanName,
                          code: cleanCode,
                          address: branchAddressInput.trim(),
                          phone: branchPhoneInput.trim(),
                          gstin: shopConfig.gstin,
                          isHeadquarters: branches.length === 0,
                          isActive: branchActive,
                          createdAt: Date.now()
                        });
                        showToast(`Branch "${cleanName}" (${cleanCode}) created`);
                      }
                      setBranchNameInput('');
                      setBranchCodeInput('');
                      setBranchAddressInput('');
                      setBranchPhoneInput('');
                      setBranchActive(true);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Failed to save branch');
                    } finally {
                      setBranchBusy(false);
                    }
                  }}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-5 py-2 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {branchBusy ? 'Saving...' : editingBranchId ? 'Save Changes' : 'Create Branch'}
                </button>
              </div>
            </div>
          )}

          <div className="mc-table-shell">
            <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3 text-[13px] font-semibold text-[#171717]">
              Branches ({branches.length})
            </div>
            <div className="overflow-x-auto">
              <table className="mc-table mc-table--compact">
                <thead>
                  <tr>
                    <th>Branch Name</th>
                    <th>Short Code</th>
                    <th>Address</th>
                    <th>Phone</th>
                    <th>Status</th>
                    {isSuperAdmin && <th className="text-right">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {branches.length === 0 ? (
                    <tr><td colSpan={6} className="py-8 text-center text-[#646464]">No branches created yet.</td></tr>
                  ) : branches.map((b) => (
                    <tr key={b.id}>
                      <td className="font-semibold text-[#171717]">{b.name}</td>
                      <td className="font-mono text-xs font-bold mc-num">{b.code || b.id}</td>
                      <td className="wrap-content max-w-[300px] text-xs text-[#525252]">{b.address || '—'}</td>
                      <td className="whitespace-nowrap text-xs text-[#525252]">{b.phone || '—'}</td>
                      <td>
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${b.isActive === false ? 'bg-[#DFDFDF] text-[#525252]' : 'bg-[#DCF2E4] text-[#23613D]'}`}>
                          {b.isActive === false ? 'Inactive' : 'Active'}
                        </span>
                      </td>
                      {isSuperAdmin && (
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBranchId(b.id);
                              setBranchNameInput(b.name);
                              setBranchCodeInput(b.code || '');
                              setBranchAddressInput(b.address || '');
                              setBranchPhoneInput(b.phone || '');
                              setBranchActive(b.isActive !== false);
                            }}
                            className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-3 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                          >
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= 3. USER MANAGEMENT (SUPER ADMIN CREATES USERS) ================= */}
      {panel === 'users' && (
        <div className="space-y-5">
          {isSuperAdmin ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setUError('');
                setUSuccess('');
                setUBusy(true);
                try {
                  const created = await createStaffUser({
                    name: uName,
                    email: uEmail,
                    phone: uPhone,
                    password: uPassword,
                    role: uRole,
                    branchId: uBranchId,
                    isCashHandler: uCashHandler
                  });
                  setUSuccess(`Created "${created.name}" (${created.email}) as ${created.role}. They can sign in immediately.`);
                  showToast(`User "${created.name}" created`);
                  setUName('');
                  setUEmail('');
                  setUPhone('');
                  setUPassword('');
                  setUCashHandler(false);
                } catch (err) {
                  setUError(err instanceof Error ? err.message : 'Failed to create user');
                } finally {
                  setUBusy(false);
                }
              }}
              className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5"
            >
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-[#171717]">
                  <UserPlus className="h-4 w-4" /> Create New User Account (Super Admin Only)
                </h2>
                <p className="mt-0.5 text-xs text-[#646464]">
                  Public signup is disabled on the login screen. Create approved staff accounts here and assign their role and branch directly.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Full Name *</label>
                  <input required value={uName} onChange={(e) => setUName(e.target.value)} placeholder="e.g. Rahul Verma" className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Email Address *</label>
                  <input required type="email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} placeholder="staff@store.com" className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Mobile Number</label>
                  <input value={uPhone} onChange={(e) => setUPhone(e.target.value)} placeholder="+91 98765 43210" className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Initial Password *</label>
                  <div className="relative">
                    <input
                      required
                      minLength={6}
                      type={uShowPass ? 'text' : 'password'}
                      value={uPassword}
                      onChange={(e) => setUPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="h-11 w-full rounded-xl border bg-white pl-3 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setUShowPass((v) => !v)}
                      className="absolute right-2 top-1/2 min-h-0 -translate-y-1/2 p-1 text-[#646464] hover:text-[#171717]"
                      aria-label={uShowPass ? 'Hide password' : 'Show password'}
                    >
                      {uShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Assign Role *</label>
                  <select value={uRole} onChange={(e) => setURole(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm">
                    {allRoles.map((r) => (
                      <option key={r.id} value={r.name}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Assign Branch *</label>
                  <select value={uBranchId} onChange={(e) => setUBranchId(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm">
                    <option value="ALL">All Branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name} ({b.code || b.id})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2A2A2A]">
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={uCashHandler} onChange={(e) => setUCashHandler(e.target.checked)} />
                  Designated Cash Handler (can adjust &amp; verify vault deposits)
                </label>
                <button
                  type="submit"
                  disabled={uBusy}
                  className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {uBusy ? 'Creating...' : 'Create User'}
                </button>
              </div>
              {uError && <div className="rounded-xl bg-[#FDE3E3] px-3.5 py-2.5 text-xs font-semibold text-[#A52A2A]">{uError}</div>}
              {uSuccess && <div className="rounded-xl bg-[#DCF2E4] px-3.5 py-2.5 text-xs font-semibold text-[#23613D]">{uSuccess}</div>}
            </form>
          ) : (
            <div className="flex items-center gap-2 rounded-[16px] border border-[#E2E2E2] bg-[#F5F5F5] px-4 py-3 text-xs text-[#525252]">
              <Lock className="h-4 w-4 shrink-0" />
              <span>Only the <strong>Super Admin</strong> can create new staff accounts and assign initial roles.</span>
            </div>
          )}

          <div className="mc-table-shell">
            <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3 text-[13px] font-semibold text-[#171717]">
              Staff Users &amp; Approval Queue ({users.length})
            </div>
            <div className="overflow-x-auto">
              <table className="mc-table mc-table--compact min-w-[660px] lg:min-w-0">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Branch</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <p className="font-semibold text-[#171717]">{u.name}</p>
                        <p className="text-[11px] text-[#646464]">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p>
                      </td>
                      <td>
                        <span className="text-[#3F3F3F]">{u.role}</span>
                        {u.isCashHandler && (
                          <span className="ml-1.5 rounded-full bg-[#DFDFDF] px-2 py-0.5 text-[10px] font-medium text-[#3B3B3B]">Cash Handler</span>
                        )}
                      </td>
                      <td className="text-[#525252]">
                        {u.branchId === 'ALL'
                          ? 'All Branches'
                          : branches.find((b) => b.id === u.branchId)?.name || u.branchId || 'Unassigned'}
                      </td>
                      <td>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                            u.status === 'approved'
                              ? 'bg-[#DCF2E4] text-[#23613D]'
                              : u.status === 'pending'
                                ? 'bg-[#FFF1D6] text-[#855500]'
                                : 'bg-[#DFDFDF] text-[#3B3B3B]'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {(u.status || '').toLowerCase() === 'pending' && (
                            <>
                              <button type="button" onClick={() => approveUserAccount(u, u.role || 'Seller', branches[0]?.id || 'ALL', false)} className="min-h-0 rounded-full bg-[#171717] px-3 py-1 text-[11px] font-semibold text-white">Approve</button>
                              <button type="button" onClick={() => approveUserAccount(u, 'Cashier', branches[0]?.id || 'ALL', true)} className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1 text-[11px] font-semibold text-[#171717]">As Cash Handler</button>
                            </>
                          )}
                          {u.status === 'approved' && u.id !== currentUser?.id && (
                            <button type="button" onClick={async () => { try { await toggleUserStatus(u, 'disabled'); } catch (err) { showToast((err as Error).message); } }} className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1 text-[11px] font-semibold text-[#A52A2A] hover:bg-[#FDE3E3]">Deactivate</button>
                          )}
                          {(u.status === 'disabled' || u.status === 'rejected') && isSuperAdmin && (
                            <button type="button" onClick={async () => { try { await toggleUserStatus(u, 'approved'); } catch (err) { showToast((err as Error).message); } }} className="min-h-0 rounded-full bg-[#DCF2E4] px-3 py-1 text-[11px] font-semibold text-[#23613D]">Reactivate</button>
                          )}
                          {isSuperAdmin && u.id !== currentUser?.id && u.status === 'approved' && (
                            <button type="button" onClick={async () => { await transferSuperAdmin(u); showToast(`Transferred Super Admin authority to ${u.name}`); }} className="min-h-0 rounded-full bg-[#FFF1D6] px-3 py-1 text-[11px] font-semibold text-[#855500]">Make Super Admin</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= 4. BUSINESS DETAILS ================= */}
      {panel === 'business' && (
        <div className="page-section--form space-y-5 rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Shop / Business Name *</label>
              <input value={bizShopName} onChange={(e) => setBizShopName(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Owner Name</label>
              <input value={bizOwner} onChange={(e) => setBizOwner(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">GSTIN</label>
              <input value={bizGstin} onChange={(e) => setBizGstin(e.target.value.toUpperCase())} className="h-11 w-full rounded-xl border bg-white px-3 text-sm uppercase" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">GST State Code</label>
              <input value={bizStateCode} onChange={(e) => setBizStateCode(e.target.value)} placeholder="29 (Karnataka)" className="h-11 w-full rounded-xl border bg-white px-3 text-sm mc-num" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Default Opening Float (₹)</label>
              <input type="number" min="0" value={bizFloat} onChange={(e) => setBizFloat(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm mc-num" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Phone</label>
              <input value={bizPhone} onChange={(e) => setBizPhone(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Support Email</label>
              <input type="email" value={bizEmail} onChange={(e) => setBizEmail(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-semibold">Primary Business Address</label>
              <input value={bizAddress} onChange={(e) => setBizAddress(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
            </div>
          </div>

          <div className="space-y-2.5 border-t border-[#E2E2E2] pt-4">
            <p className="text-xs font-bold text-[#171717]">Document Number Prefixes</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Retail Invoice</label>
                <input value={bizInvPrefix} onChange={(e) => setBizInvPrefix(e.target.value.toUpperCase())} className="h-10 w-full rounded-xl border px-3 font-mono uppercase" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Purchase</label>
                <input value={bizPurPrefix} onChange={(e) => setBizPurPrefix(e.target.value.toUpperCase())} className="h-10 w-full rounded-xl border px-3 font-mono uppercase" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Bulk / B2B</label>
                <input value={bizB2bPrefix} onChange={(e) => setBizB2bPrefix(e.target.value.toUpperCase())} className="h-10 w-full rounded-xl border px-3 font-mono uppercase" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Repair Ticket</label>
                <input value={bizRepPrefix} onChange={(e) => setBizRepPrefix(e.target.value.toUpperCase())} className="h-10 w-full rounded-xl border px-3 font-mono uppercase" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Cash Deposit</label>
                <input value={bizDepPrefix} onChange={(e) => setBizDepPrefix(e.target.value.toUpperCase())} className="h-10 w-full rounded-xl border px-3 font-mono uppercase" />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={bizSaving}
              onClick={async () => {
                setBizSaving(true);
                try {
                  await saveShopConfig({
                    ...shopConfig,
                    shopName: bizShopName.trim() || 'M K COMMUNICATION',
                    ownerName: bizOwner.trim(),
                    gstin: bizGstin.trim().toUpperCase(),
                    stateCode: bizStateCode.trim(),
                    phone: bizPhone.trim(),
                    email: bizEmail.trim(),
                    address: bizAddress.trim(),
                    openingFloatDefault: Math.max(0, Number(bizFloat) || 0),
                    idPrefixes: {
                      ...(shopConfig.idPrefixes || {}),
                      INVOICE: bizInvPrefix.trim().toUpperCase() || 'INV',
                      PURCHASE: bizPurPrefix.trim().toUpperCase() || 'PUR',
                      B2B_INVOICE: bizB2bPrefix.trim().toUpperCase() || 'B2B-INV',
                      REPAIR: bizRepPrefix.trim().toUpperCase() || 'REP',
                      DEPOSIT: bizDepPrefix.trim().toUpperCase() || 'DEP'
                    }
                  });
                  showToast('Business details saved');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Failed to save business details');
                } finally {
                  setBizSaving(false);
                }
              }}
              className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {bizSaving ? 'Saving...' : 'Save Business Details'}
            </button>
          </div>
        </div>
      )}

      {/* ================= 5. FINANCE COMPANIES ================= */}
      {panel === 'finance_companies' && (
        <div className="space-y-5">
          <div className="space-y-3 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-[#171717]">Add Finance / EMI Partner</h2>
              <p className="mt-0.5 text-xs text-[#646464]">
                Track approved NBFC and consumer-finance companies supported at your store counter.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input value={finName} onChange={(e) => setFinName(e.target.value)} placeholder="Company Name (e.g. Bajaj Finserv) *" className="h-11 rounded-xl border bg-white px-3 text-sm" />
              <input value={finCode} onChange={(e) => setFinCode(e.target.value.toUpperCase())} placeholder="Merchant / Dealer Code" className="h-11 rounded-xl border bg-white px-3 text-sm uppercase" />
              <input value={finPhone} onChange={(e) => setFinPhone(e.target.value)} placeholder="Rep / Support Phone" className="h-11 rounded-xl border bg-white px-3 text-sm" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_FINANCE_PARTNERS.filter((s) => !financeCompanies.some((f) => f.name.toLowerCase() === s.toLowerCase())).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFinName(s)}
                    className="min-h-0 rounded-full border border-[#DCDCDC] bg-[#F5F5F5] px-2.5 py-1 text-[11px] font-medium text-[#525252] hover:border-[#171717] hover:text-[#171717]"
                  >
                    + {s}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={finBusy}
                onClick={async () => {
                  const clean = finName.trim();
                  if (!clean) {
                    showToast('Enter a finance company name');
                    return;
                  }
                  setFinBusy(true);
                  try {
                    const next = [
                      ...financeCompanies,
                      { id: `fin-${Date.now()}`, name: clean, code: finCode.trim(), contactPhone: finPhone.trim(), active: true }
                    ];
                    await saveShopConfig({ ...shopConfig, financeCompanies: next });
                    setFinName('');
                    setFinCode('');
                    setFinPhone('');
                    showToast(`Added "${clean}"`);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to save finance partner');
                  } finally {
                    setFinBusy(false);
                  }
                }}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-5 py-2 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add Partner
              </button>
            </div>
          </div>

          <div className="mc-table-shell">
            <div className="border-b border-[#D8D8D8] bg-[#E3E3E3] px-4 py-3 text-[13px] font-semibold text-[#171717]">
              Configured Finance Companies ({financeCompanies.length})
            </div>
            <div className="overflow-x-auto">
              <table className="mc-table mc-table--compact">
                <thead>
                  <tr>
                    <th>Company Name</th>
                    <th>Merchant Code</th>
                    <th>Contact Phone</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {financeCompanies.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-[#646464]">No finance companies configured yet. Use quick chips or add above.</td></tr>
                  ) : financeCompanies.map((fc) => (
                    <tr key={fc.id}>
                      <td className="font-semibold text-[#171717]">{fc.name}</td>
                      <td className="font-mono text-xs text-[#525252]">{fc.code || '—'}</td>
                      <td className="text-xs text-[#525252]">{fc.contactPhone || '—'}</td>
                      <td>
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${fc.active ? 'bg-[#DCF2E4] text-[#23613D]' : 'bg-[#DFDFDF] text-[#525252]'}`}>
                          {fc.active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const next = financeCompanies.map((x) => (x.id === fc.id ? { ...x, active: !x.active } : x));
                              await saveShopConfig({ ...shopConfig, financeCompanies: next });
                            }}
                            className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-3 py-1 text-[11px] font-semibold text-[#171717]"
                          >
                            {fc.active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const next = financeCompanies.filter((x) => x.id !== fc.id);
                              await saveShopConfig({ ...shopConfig, financeCompanies: next });
                              showToast(`Removed "${fc.name}"`);
                            }}
                            className="min-h-0 rounded-full bg-[#FDE3E3] px-3 py-1 text-[11px] font-semibold text-[#A52A2A]"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= 6. INVOICE DESIGNER ================= */}
      {panel === 'invoice' && (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,0.9fr)]">
          <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-[#171717]">Invoice Designer &amp; Branding</h2>
              <p className="mt-0.5 text-xs text-[#646464]">Changes apply live to all A4 PDFs, direct prints &amp; thermal receipts.</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Shop Name</label>
                <input value={invShopName} onChange={(e) => setInvShopName(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Invoice Title Label</label>
                <input value={invTitle} onChange={(e) => setInvTitle(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">GSTIN</label>
                <input value={invGstin} onChange={(e) => setInvGstin(e.target.value.toUpperCase())} className="h-10 w-full rounded-xl border px-3 text-sm uppercase" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Store Phone</label>
                <input value={invPhone} onChange={(e) => setInvPhone(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Store Email</label>
                <input value={invEmail} onChange={(e) => setInvEmail(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Default Warranty (Days)</label>
                <input type="number" min="0" value={invWarranty} onChange={(e) => setInvWarranty(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm mc-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Store Address</label>
                <input value={invAddress} onChange={(e) => setInvAddress(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Header Tagline (Optional)</label>
                <input value={invHeaderNote} onChange={(e) => setInvHeaderNote(e.target.value)} placeholder="e.g. Authorized Pre-Owned Mobile Specialists" className="h-10 w-full rounded-xl border px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Default Print Format</label>
                <select value={invFormat} onChange={(e) => setInvFormat(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-3 text-sm">
                  <option value="A4">A4 Tax Invoice</option>
                  <option value="Thermal 80mm">Thermal Receipt (80mm / 58mm)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Thermal Paper Width</label>
                <div className="flex gap-2">
                  {([80, 58] as const).map((mm) => (
                    <button key={mm} type="button" onClick={() => setInvThermalWidth(mm)} className={`min-h-0 h-10 flex-1 rounded-xl border text-xs font-semibold ${invThermalWidth === mm ? 'border-[#171717] bg-[#171717] text-white' : 'border-[#D4D4D4] bg-[#F5F5F5] text-[#525252]'}`}>
                      {mm} mm
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold">Accent Color</label>
              <div className="flex flex-wrap gap-2">
                {ACCENT_SWATCHES.map((sw) => (
                  <button key={sw.hex} type="button" onClick={() => setInvAccent(sw.hex)} className={`inline-flex min-h-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${invAccent === sw.hex ? 'border-[#171717] bg-[#171717] text-white' : 'border-[#CFCFCF] bg-white text-[#525252]'}`}>
                    <span className="h-3 w-3 rounded-full border border-white/40" style={{ backgroundColor: sw.hex }} />
                    {sw.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-[14px] border border-[#E2E2E2] bg-[#F5F5F5] p-3.5 text-xs">
              <p className="font-bold text-[#171717]">Visible Invoice Sections</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  { label: 'Show GSTIN', val: invShowGstin, set: setInvShowGstin },
                  { label: 'Show Address', val: invShowAddress, set: setInvShowAddress },
                  { label: 'Show Phone', val: invShowPhone, set: setInvShowPhone },
                  { label: 'Show IMEI', val: invShowImei, set: setInvShowImei },
                  { label: 'Show Warranty', val: invShowWarranty, set: setInvShowWarranty },
                  { label: 'Show Terms', val: invShowTerms, set: setInvShowTerms },
                  { label: 'Signature Box', val: invShowSig, set: setInvShowSig }
                ].map((t) => (
                  <label key={t.label} className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                    <input type="checkbox" className="h-3.5 w-3.5 accent-[#171717]" checked={t.val} onChange={(e) => t.set(e.target.checked)} />
                    {t.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Terms &amp; Conditions</label>
              <textarea rows={2} value={invTerms} onChange={(e) => setInvTerms(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Invoice Footer Message</label>
              <input value={invFooter} onChange={(e) => setInvFooter(e.target.value)} className="h-10 w-full rounded-xl border px-3 text-xs" />
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => printSaleInvoiceDirectly(sampleTxn, undefined, draftShopConfig(), invPreviewMode === 'thermal')} className="inline-flex min-h-0 items-center gap-1.5 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5]">
                <Printer className="h-3.5 w-3.5" /> Print Sample
              </button>
              <button
                type="button"
                disabled={invSaving}
                onClick={async () => {
                  setInvSaving(true);
                  try {
                    await saveShopConfig(draftShopConfig());
                    showToast('Invoice design saved');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to save invoice design');
                  } finally {
                    setInvSaving(false);
                  }
                }}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-5 py-2 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {invSaving ? 'Saving...' : 'Save Invoice Design'}
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-[20px] border border-[#E2E2E2] bg-[#EEEEEE] p-4 lg:sticky lg:top-[74px]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#171717]">Live Preview</p>
              <div className="inline-flex rounded-full border border-[#DCDCDC] bg-white p-0.5 text-[11px] font-semibold">
                <button type="button" onClick={() => setInvPreviewMode('a4')} className={`min-h-0 rounded-full px-3 py-1 ${invPreviewMode === 'a4' ? 'bg-[#171717] text-white' : 'text-[#525252]'}`}>A4</button>
                <button type="button" onClick={() => setInvPreviewMode('thermal')} className={`min-h-0 rounded-full px-3 py-1 ${invPreviewMode === 'thermal' ? 'bg-[#171717] text-white' : 'text-[#525252]'}`}>{invThermalWidth}mm</button>
              </div>
            </div>
            {invPreviewMode === 'thermal' ? (
              <div className={`mx-auto rounded-xl border border-[#D4D4D4] bg-white p-4 font-mono text-[10px] text-black shadow-sm ${invThermalWidth === 58 ? 'max-w-[210px]' : 'max-w-[270px]'}`}>
                <p className="text-center text-xs font-bold">{invShopName || 'M K COMMUNICATION'}</p>
                {invHeaderNote && <p className="text-center text-[9px] text-[#525252]">{invHeaderNote}</p>}
                {invShowAddress && invAddress && <p className="text-center text-[9px]">{invAddress}</p>}
                {invShowPhone && invPhone && <p className="text-center text-[9px]">Ph: {invPhone}</p>}
                {invShowGstin && invGstin && <p className="text-center text-[9px]">GSTIN: {invGstin}</p>}
                <div className="my-2 border-t border-dashed border-black" />
                <div className="flex justify-between"><span>Invoice:</span><span className="font-bold">INV-SAMPLE-001</span></div>
                <div className="flex justify-between"><span>Customer:</span><span>Sample Customer</span></div>
                <div className="my-2 border-t border-dashed border-black" />
                <p className="font-bold">Apple iPhone 15 Pro</p>
                <p>8 GB / 256 GB</p>
                {invShowImei && <p>IMEI: 356789110001234</p>}
                <div className="my-2 border-t border-dashed border-black" />
                <div className="flex justify-between font-bold"><span>Total:</span><span>{formatCurrency(74900)}</span></div>
                {invShowWarranty && <p className="mt-1">Warranty: {invWarranty || 0} Days</p>}
                {invShowTerms && invTerms && <><div className="my-2 border-t border-dashed border-black" /><p className="text-[8.5px] leading-tight text-[#444]">{invTerms}</p></>}
                <div className="my-2 border-t border-dashed border-black" />
                <p className="text-center text-[9px]">{invFooter || 'Thank you!'}</p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#D4D4D4] bg-white p-5 text-[10.5px] text-[#0f172a] shadow-sm">
                <div className="flex items-start justify-between gap-2 pb-2.5" style={{ borderBottom: `2px solid ${invAccent}` }}>
                  <div>
                    <p className="text-sm font-extrabold" style={{ color: invAccent }}>{invShopName || 'M K COMMUNICATION'}</p>
                    {invHeaderNote && <p className="text-[9.5px] text-[#646464]">{invHeaderNote}</p>}
                    {invShowAddress && invAddress && <p className="text-[9.5px]">{invAddress}</p>}
                    {invShowPhone && invPhone && <p className="text-[9.5px]">Ph: {invPhone}</p>}
                    {invShowGstin && invGstin && <p className="text-[9.5px] font-semibold">GSTIN: {invGstin}</p>}
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-extrabold">{invTitle || 'TAX / RETAIL INVOICE'}</p>
                    <p className="text-[9.5px]">INV-SAMPLE-001</p>
                    <span className="mt-1 inline-block rounded-full bg-[#DCF2E4] px-2 py-0.5 text-[9px] font-bold text-[#23613D]">SOLD</span>
                  </div>
                </div>
                <div className="my-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[9.5px]">
                  <strong>Customer:</strong> Sample Customer &nbsp;|&nbsp; <strong>Ph:</strong> +91 98765 43210
                </div>
                <table className="w-full border-collapse text-[9.5px]">
                  <thead>
                    <tr style={{ backgroundColor: invAccent }} className="text-white">
                      <th className="px-2 py-1.5 text-left">Model</th>
                      {invShowImei && <th className="px-2 py-1.5 text-left">IMEI</th>}
                      <th className="px-2 py-1.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[#E2E8F0]">
                      <td className="px-2 py-2 font-semibold">Apple iPhone 15 Pro (8/256)</td>
                      {invShowImei && <td className="px-2 py-2 font-mono">356789110001234</td>}
                      <td className="px-2 py-2 text-right font-bold">{formatCurrency(74900)}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="mt-2.5 flex justify-between text-[9.5px]">
                  <div>
                    <p><strong>Mode:</strong> Split (Cash+UPI)</p>
                    {invShowWarranty && <p><strong>Warranty:</strong> {invWarranty || 0} Days</p>}
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-extrabold">{formatCurrency(74900)}</p>
                    <p className="text-[#23613D]">Paid in full</p>
                  </div>
                </div>
                {invShowTerms && invTerms && <p className="mt-3 text-[8.5px] leading-snug text-[#646464]"><strong>Terms:</strong> {invTerms}</p>}
                {invShowSig && (
                  <div className="mt-5 flex justify-between text-[9px] text-[#646464]">
                    <span className="border-t border-[#CBD5E1] pt-1">Customer Signature</span>
                    <span className="border-t border-[#CBD5E1] pt-1">Authorized Signatory</span>
                  </div>
                )}
                <p className="mt-3 border-t border-dashed border-[#CBD5E1] pt-1.5 text-center text-[9px] text-[#646464]">{invFooter || 'Thank you for your business!'}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= 7. BARCODE & LABEL SETTINGS ================= */}
      {panel === 'labels' && (
        <div className="page-section--form space-y-5 rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#171717]">Thermal Barcode Sticker Defaults</h2>
              <p className="text-xs text-[#646464]">Syncs your sticker shop name and defaults with Stock &amp; Labels → Label Studio.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.('stock', { stockTab: 'labels' })}
              className="inline-flex min-h-0 items-center gap-1.5 rounded-full border border-[#CFCFCF] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5]"
            >
              Open Label Studio <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Shop Name on Sticker</label>
              <input value={lblShopName} onChange={(e) => setLblShopName(e.target.value)} placeholder="M K COMMUNICATION" className="h-11 w-full rounded-xl border bg-white px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Default Copies per Device</label>
              <input type="number" min="1" max="10" value={lblCopies} onChange={(e) => setLblCopies(e.target.value)} className="h-11 w-full rounded-xl border bg-white px-3 text-sm mc-num" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Default Label Size</label>
              <select value={lblSize} onChange={(e) => setLblSize(e.target.value as '38x25' | '50x25')} className="h-11 w-full rounded-xl border bg-white px-3 text-sm">
                <option value="50x25">50 × 25 mm (Standard)</option>
                <option value="38x25">38 × 25 mm (Compact)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">IMEI Format Below Barcode</label>
              <select value={lblImeiFmt} onChange={(e) => setLblImeiFmt(e.target.value as 'full' | 'last5')} className="h-11 w-full rounded-xl border bg-white px-3 text-sm">
                <option value="full">Full 15-Digit IMEI</option>
                <option value="last5">Last 5 Digits Only</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-[14px] border border-[#E2E2E2] bg-[#F5F5F5] p-3.5 text-xs">
            <p className="font-bold text-[#171717]">Default Sticker Fields</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { label: 'Show Shop Name', val: lblShowShop, set: setLblShowShop },
                { label: 'Show RAM / Storage', val: lblShowSpecs, set: setLblShowSpecs },
                { label: 'Show Color', val: lblShowColor, set: setLblShowColor },
                { label: 'Show Price', val: lblShowPrice, set: setLblShowPrice },
                { label: 'Show Warranty', val: lblShowWarranty, set: setLblShowWarranty }
              ].map((t) => (
                <label key={t.label} className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                  <input type="checkbox" className="h-3.5 w-3.5 accent-[#171717]" checked={t.val} onChange={(e) => t.set(e.target.checked)} />
                  {t.label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={lblSaving}
              onClick={async () => {
                setLblSaving(true);
                try {
                  const cleanName = lblShopName.trim() || shopConfig.shopName || 'M K COMMUNICATION';
                  await saveShopConfig({
                    ...shopConfig,
                    labelSettings: {
                      shopName: cleanName,
                      defaultSize: lblSize,
                      defaultCopies: Math.max(1, Math.min(10, Number(lblCopies) || 1)),
                      imeiFormat: lblImeiFmt,
                      showShopName: lblShowShop,
                      showColor: lblShowColor,
                      showSpecs: lblShowSpecs,
                      showPrice: lblShowPrice,
                      showWarranty: lblShowWarranty
                    }
                  });
                  try {
                    window.localStorage.setItem('mobicart_label_shop_name', cleanName);
                  } catch {
                    // ignore
                  }
                  showToast('Barcode & label settings saved');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Failed to save label settings');
                } finally {
                  setLblSaving(false);
                }
              }}
              className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {lblSaving ? 'Saving...' : 'Save Label Settings'}
            </button>
          </div>
        </div>
      )}

      {/* ================= 8. DISPLAY & NOTIFICATIONS ================= */}
      {panel === 'display_notifications' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
              <div className="flex items-center gap-2">
                <Monitor className="h-4 w-4 text-[#171717]" />
                <h2 className="text-sm font-bold text-[#171717]">Display Preferences</h2>
              </div>
              <div className="space-y-3 text-xs">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-[#171717]">Compact Table Density</p>
                    <p className="text-[11px] text-[#646464]">Tighter row heights for fitting more records on screen.</p>
                  </div>
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={compactTables} onChange={(e) => setCompactTables(e.target.checked)} />
                </label>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-[#171717]">Collapse Sidebar by Default</p>
                    <p className="text-[11px] text-[#646464]">Start desktop workspace with icon-only 72px sidebar.</p>
                  </div>
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={defaultSidebarCollapsed} onChange={(e) => setDefaultSidebarCollapsed(e.target.checked)} />
                </label>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-[#171717]">Show Sync Latency Indicator</p>
                    <p className="text-[11px] text-[#646464]">Display live Firestore ping ms in the top-right status pill.</p>
                  </div>
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={showLatencyBadge} onChange={(e) => setShowLatencyBadge(e.target.checked)} />
                </label>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Preferred Date Format</label>
                  <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value as 'DD MMM YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD')} className="h-10 w-full rounded-xl border bg-white px-3 text-xs">
                    <option value="DD MMM YYYY">27 Dec 2026 (DD MMM YYYY)</option>
                    <option value="DD/MM/YYYY">27/12/2026 (DD/MM/YYYY)</option>
                    <option value="YYYY-MM-DD">2026-12-27 (YYYY-MM-DD)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#171717]" />
                  <h2 className="text-sm font-bold text-[#171717]">Notification Settings</h2>
                </div>
                {pushPerm !== 'granted' && pushPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const perm = await Notification.requestPermission();
                      setPushPerm(perm);
                      showToast(perm === 'granted' ? 'Browser notifications enabled' : `Permission: ${perm}`);
                    }}
                    className="min-h-0 rounded-full border border-[#171717] px-3 py-1 text-[10.5px] font-semibold text-[#171717]"
                  >
                    Enable Push
                  </button>
                )}
                {pushPerm === 'granted' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#DCF2E4] px-2.5 py-0.5 text-[10px] font-bold text-[#23613D]">
                    <CheckCircle2 className="h-3 w-3" /> Push Allowed
                  </span>
                )}
              </div>
              <div className="space-y-2.5 text-xs">
                {[
                  { title: 'Notification Sound', desc: 'Play subtle chime on new sale or transfer alerts.', val: enableSound, set: setEnableSound },
                  { title: 'Browser Push Alerts', desc: 'Show OS desktop alerts while portal is open.', val: enableBrowserPush, set: setEnableBrowserPush },
                  { title: 'Low Margin & Override Requests', desc: 'Notify admins when staff request below-cost approval.', val: lowMarginAlerts, set: setLowMarginAlerts },
                  { title: 'Branch Stock & Fund Transfers', desc: 'Alert receiving branch on dispatch and discrepancy.', val: transferAlerts, set: setTransferAlerts },
                  { title: 'Repair Desk Ready Alerts', desc: 'Notify when repaired devices are ready for sale/pickup.', val: repairReadyAlerts, set: setRepairReadyAlerts },
                  { title: 'Daily Closing Summary', desc: 'Remind handlers to reconcile drawer & wallet at closing.', val: dailySummaryAlerts, set: setDailySummaryAlerts }
                ].map((n) => (
                  <label key={n.title} className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3.5 py-2.5">
                    <div>
                      <p className="font-semibold text-[#171717]">{n.title}</p>
                      <p className="text-[11px] text-[#646464]">{n.desc}</p>
                    </div>
                    <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={n.val} onChange={(e) => n.set(e.target.checked)} />
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={prefsSaving}
              onClick={async () => {
                setPrefsSaving(true);
                try {
                  await saveShopConfig({
                    ...shopConfig,
                    displayPrefs: { compactTables, defaultSidebarCollapsed, dateFormat, showLatencyBadge },
                    notificationPrefs: {
                      enableSound,
                      enableBrowserPush,
                      lowMarginAlerts,
                      transferAlerts,
                      repairReadyAlerts,
                      dailySummaryAlerts
                    }
                  });
                  try {
                    localStorage.setItem('mobicart_sidebar_collapsed', defaultSidebarCollapsed ? '1' : '0');
                  } catch {
                    // ignore
                  }
                  showToast('Display & notification preferences saved');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Failed to save preferences');
                } finally {
                  setPrefsSaving(false);
                }
              }}
              className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {prefsSaving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </div>
      )}

      {/* ================= 9. BACKUP & EXPORT ================= */}
      {panel === 'backup' && (
        <div className="space-y-5">
          <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-[#171717]">
                  <DatabaseBackup className="h-4 w-4" /> Full Database JSON Backup
                </h2>
                <p className="mt-0.5 text-xs text-[#646464]">
                  Extracts every Firestore collection (branches, users, roles, shop config, stock, transactions, dealers, ledgers, repairs, expenses, cash &amp; wallet accounts/transfers, reminders &amp; audit logs) into a single downloadable JSON file.
                </p>
              </div>
              <button
                type="button"
                disabled={backupBusy}
                onClick={async () => {
                  setBackupBusy(true);
                  setBackupError('');
                  try {
                    const res = await exportFullBackupJson();
                    setBackupResult(res);
                    showToast(`Exported ${res.totalRecords} record(s) to ${res.filename}`);
                  } catch (err) {
                    setBackupError(err instanceof Error ? err.message : 'Backup export failed');
                  } finally {
                    setBackupBusy(false);
                  }
                }}
                className="inline-flex min-h-0 shrink-0 items-center gap-1.5 rounded-full bg-[#171717] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {backupBusy ? 'Exporting Database...' : 'Export Backup (.json)'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Branches', val: branches.length },
                { label: 'Users', val: users.length },
                { label: 'Devices (Stock)', val: devices.length },
                { label: 'Transactions', val: transactions.length },
                { label: 'Dealers', val: dealers.length },
                { label: 'Repair Tickets', val: repairTickets.length },
                { label: 'Expenses', val: expenses.length },
                { label: 'Fund Transfers / Dues', val: branchFundTransfers.length + ledgerEntries.length }
              ].map((stat) => (
                <div key={stat.label} className="rounded-[14px] border border-[#E2E2E2] bg-[#F5F5F5] p-3">
                  <p className="text-[11px] text-[#646464]">{stat.label}</p>
                  <p className="mt-0.5 text-lg font-bold text-[#171717] mc-num">{stat.val}</p>
                </div>
              ))}
            </div>

            {backupError && <div className="rounded-xl bg-[#FDE3E3] px-3.5 py-2.5 text-xs font-semibold text-[#A52A2A]">{backupError}</div>}

            {backupResult && (
              <div className="space-y-2 rounded-[14px] border border-[#BBDDC8] bg-[#DCF2E4]/60 p-4 text-xs">
                <p className="font-bold text-[#23613D]">
                  Backup downloaded: <span className="font-mono">{backupResult.filename}</span> ({backupResult.totalRecords} total records)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(backupResult.counts)
                    .filter(([, count]) => count > 0)
                    .map(([col, count]) => (
                      <span key={col} className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#171717]">
                        {col}: {count}
                      </span>
                    ))}
                </div>
                {Object.keys(backupResult.skipped).length > 0 && (
                  <p className="text-[11px] font-semibold text-[#A52A2A]">
                    Skipped: {Object.entries(backupResult.skipped).map(([k, v]) => `${k} (${v})`).join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <div className="min-w-[200px] flex-1">
              <p className="text-sm font-bold text-[#171717]">Additional Quick Exports</p>
              <p className="text-xs text-[#646464]">Download standalone inventory CSV or current store settings JSON.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { exportStockStandardCsv(devices, undefined, branchName); showToast('Exported stock inventory CSV'); }} className="inline-flex min-h-0 items-center gap-1.5 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5]">
                <Download className="h-3.5 w-3.5" /> Stock CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  const payload = JSON.stringify({ shopConfig, branches, exportedAt: new Date().toISOString() }, null, 2);
                  const blob = new Blob([payload], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `MobiCart_Settings_${Date.now()}.json`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 3000);
                  showToast('Exported settings JSON');
                }}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5]"
              >
                <Download className="h-3.5 w-3.5" /> Settings JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= 10. HELP & SUPPORT ================= */}
      {panel === 'help' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-[20px] border border-[#E2E2E2] bg-white p-5 text-xs">
            <h2 className="text-sm font-bold text-[#171717]">Quick Workflow Guide</h2>
            <ul className="space-y-2 text-[#525252]">
              <li><strong className="text-[#171717]">1. Buy Mobile:</strong> Enter or scan 15-digit IMEI, pick branch, grade, photos &amp; seller KYC. Devices marked Under Repair auto-create Service Desk tickets.</li>
              <li><strong className="text-[#171717]">2. Stock &amp; Labels:</strong> Track inventory, run physical audits, share WhatsApp quotes/PDFs, move stock via Branch Transfers, and print thermal stickers.</li>
              <li><strong className="text-[#171717]">3. Sell Mobile:</strong> Add phones by IMEI or search, pick Customer or Bulk Sale, choose GST &amp; payment mode, then print or send on WhatsApp.</li>
              <li><strong className="text-[#171717]">4. Cash &amp; Wallet:</strong> Reflects live sales, purchases &amp; expenses automatically, plus internal Cash↔Wallet and Branch-to-Branch fund transfers.</li>
            </ul>
          </div>

          <div className="space-y-3 rounded-[20px] border border-[#E2E2E2] bg-white p-5 text-xs">
            <h2 className="text-sm font-bold text-[#171717]">System Status &amp; Support</h2>
            <div className="space-y-2 rounded-[14px] border border-[#E2E2E2] bg-[#F7F7F7] p-3.5">
              <div className="flex justify-between"><span className="text-[#646464]">Application</span><span className="font-semibold text-[#171717]">MobiCart Web v1.6.0</span></div>
              <div className="flex justify-between"><span className="text-[#646464]">Database Sync</span><span className="font-semibold text-[#23613D]">{syncState === 'online' ? `Online${latencyMs ? ` · ${latencyMs}ms` : ''}` : syncState}</span></div>
              <div className="flex justify-between"><span className="text-[#646464]">Signed In As</span><span className="font-semibold text-[#171717]">{currentUser?.email || '—'}</span></div>
              <div className="flex justify-between"><span className="text-[#646464]">Support Contact</span><span className="font-semibold text-[#171717]">{shopConfig.email || shopConfig.phone || '—'}</span></div>
            </div>
            <p className="text-[11px] text-[#646464]">
              <strong>Tip:</strong> USB &amp; Bluetooth barcode scanners work automatically inside IMEI inputs (auto-submits on Enter). If an update does not appear, press <code className="rounded bg-[#EFEFEF] px-1.5 py-0.5 font-mono">Ctrl + Shift + R</code> to refresh cached assets.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
