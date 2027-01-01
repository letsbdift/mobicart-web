import React, { useEffect, useState } from 'react';
import {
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
import { InvoiceDesignerStudio } from '../components/InvoiceDesignerStudio';
import { SecuritySettingsModule } from '../components/SecuritySettingsModule';
import type { WebRoute } from '../components/Layout';
import type { StockTabKey } from '../App';
import {
  DEFAULT_ROLES,
  PERMISSION_MODULES,
  getSystemRoles,
  normalizeRoleKey
} from '../services/rbac';
import { exportStockStandardCsv, printSaleInvoiceDirectly } from '../services/exporters';
import { formatCurrency } from '../services/gstAndMath';
import { PaymentMode, PaymentStatus, TransactionType, type ShopConfig, type Transaction } from '../types/models';

export type SettingsPanelKey =
  | 'hub'
  | 'admin_roles'
  | 'security'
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
    updateStaffUser,
    toggleUserStatus,
    logoutAllDevices,
    setUserBlockedStatus,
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

  // --- Create / Edit User (Super Admin only) — ONLY 3 predefined roles ---
  const allRoles = getSystemRoles(roles);
  const [selectedRoleTab, setSelectedRoleTab] = useState<string>('Branch Manager');
  const [roleDraft, setRoleDraft] = useState<typeof allRoles[number] | null>(null);
  const [roleSaving, setRoleSaving] = useState(false);

  useEffect(() => {
    const found = allRoles.find((r) => r.name === selectedRoleTab) || allRoles[1];
    setRoleDraft(found ? { ...found, modulePermissions: { ...found.modulePermissions } } : null);
  }, [selectedRoleTab, roles]);

  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uShowPass, setUShowPass] = useState(false);
  const [uRole, setURole] = useState('Sales Person');
  const [uBranchId, setUBranchId] = useState(branches[0]?.id || 'ALL');
  const [uCashHandler, setUCashHandler] = useState(false);
  const [uBusy, setUBusy] = useState(false);
  const [uError, setUError] = useState('');
  const [uSuccess, setUSuccess] = useState('');

  // Edit user modal state
  const [editingUser, setEditingUser] = useState<typeof users[number] | null>(null);
  const [editUName, setEditUName] = useState('');
  const [editUPhone, setEditUPhone] = useState('');
  const [editURole, setEditURole] = useState('Sales Person');
  const [editUBranchId, setEditUBranchId] = useState('');
  const [editUCashHandler, setEditUCashHandler] = useState(false);
  const [editUBusy, setEditUBusy] = useState(false);

  useEffect(() => {
    if (uRole === 'Super Admin') {
      setUBranchId('ALL');
    } else if (branches.length > 0 && uBranchId === 'ALL') {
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
    storageUrl?: string;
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
          badge: isSuperAdmin ? 'Super Admin' : 'Super Admin Only',
          meta: `${branches.length} branches`,
          onClick: () => setPanel('branches')
        },
        {
          id: 'users',
          title: 'User Management',
          subtitle: 'Create staff accounts, assign roles & manage access (signup disabled)',
          icon: <Users className="h-5 w-5" />,
          badge: isSuperAdmin ? 'Super Admin' : 'Super Admin Only',
          meta: `${users.length} users`,
          onClick: () => setPanel('users')
        },
        {
          id: 'security',
          title: 'Security & Login Management',
          subtitle: 'Single-device sessions, active devices, login history, timeouts & audit log',
          icon: <Lock className="h-5 w-5" />,
          badge: isSuperAdmin ? 'Protected' : 'Super Admin Only',
          meta: `${users.filter((u) => Boolean(u.activeSessionId)).length} online`,
          onClick: () => setPanel('security')
        },
        {
          id: 'business',
          title: 'Business Details',
          subtitle: 'Store name, owner, GSTIN, address, opening float & ID prefixes',
          icon: <Store className="h-5 w-5" />,
          badge: isSuperAdmin ? undefined : 'Super Admin Only',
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
    security: {
      title: 'Security & Login Management',
      subtitle: 'Single-device login enforcement, active sessions, timeout rules, admin controls & audit log.'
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
            <span className="font-semibold text-[#171717]">{isSuperAdmin ? 'Super Admin' : 'Branch Manager'}</span>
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

      {/* ================= 1. ADMIN & ROLES (3 System Roles + Permission Matrix) ================= */}
      {panel === 'admin_roles' && (
        <div className="space-y-5">
          <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#171717]">Roles &amp; Permissions Matrix</h2>
                <p className="mt-0.5 text-xs text-[#646464]">
                  Three default system roles — customize module permissions (View, Create, Edit, Delete, Export) and cost visibility below.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {allRoles.map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setSelectedRoleTab(role.name)}
                    className={`min-h-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      selectedRoleTab === role.name
                        ? 'bg-[#171717] text-white'
                        : 'border border-[#D4D4D4] bg-[#F5F5F5] text-[#404040] hover:bg-[#E5E5E5]'
                    }`}
                  >
                    {role.name}
                  </button>
                ))}
              </div>
            </div>

            {roleDraft && (() => {
              const isRootRole = roleDraft.name === 'Super Admin';
              const toggleMod = (modKey: string, field: 'view' | 'create' | 'edit' | 'delete' | 'export', checked: boolean) => {
                if (isRootRole || !isSuperAdmin) return;
                setRoleDraft((prev) => {
                  if (!prev) return prev;
                  const curr = prev.modulePermissions[modKey] || {
                    view: false,
                    create: false,
                    edit: false,
                    delete: false,
                    approve: false,
                    export: false
                  };
                  return {
                    ...prev,
                    modulePermissions: {
                      ...prev.modulePermissions,
                      [modKey]: { ...curr, [field]: checked }
                    }
                  };
                });
              };
              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-4 py-3 text-xs">
                    <div>
                      <p className="font-bold text-[#171717]">
                        {roleDraft.name}{' '}
                        <span className="ml-1.5 rounded-full bg-[#DFDFDF] px-2 py-0.5 text-[10px] font-semibold text-[#404040]">
                          {roleDraft.branchRestriction === 'ALL_BRANCHES' ? 'All Branches' : 'Assigned Branch Only'}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#646464]">{roleDraft.description}</p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <label className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                        <input
                          type="checkbox"
                          disabled={isRootRole || !isSuperAdmin}
                          className="h-3.5 w-3.5 accent-[#171717]"
                          checked={roleDraft.canViewPurchaseAmounts}
                          onChange={(e) => setRoleDraft({ ...roleDraft, canViewPurchaseAmounts: e.target.checked })}
                        />
                        View Purchase Cost
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                        <input
                          type="checkbox"
                          disabled={isRootRole || !isSuperAdmin}
                          className="h-3.5 w-3.5 accent-[#171717]"
                          checked={roleDraft.canViewSellingPrices}
                          onChange={(e) => setRoleDraft({ ...roleDraft, canViewSellingPrices: e.target.checked })}
                        />
                        View Selling Price
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                        <input
                          type="checkbox"
                          disabled={isRootRole || !isSuperAdmin}
                          className="h-3.5 w-3.5 accent-[#171717]"
                          checked={roleDraft.canViewProfitMargins}
                          onChange={(e) => setRoleDraft({ ...roleDraft, canViewProfitMargins: e.target.checked })}
                        />
                        View Profit
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-medium text-[#2A2A2A]">
                        <input
                          type="checkbox"
                          disabled={isRootRole || !isSuperAdmin}
                          className="h-3.5 w-3.5 accent-[#171717]"
                          checked={roleDraft.canViewOutstandingDues}
                          onChange={(e) => setRoleDraft({ ...roleDraft, canViewOutstandingDues: e.target.checked })}
                        />
                        View Dues
                      </label>
                    </div>
                  </div>

                  <div className="mc-table-shell">
                    <div className="overflow-x-auto">
                      <table className="mc-table mc-table--compact min-w-[600px] lg:min-w-0">
                        <thead>
                          <tr>
                            <th>Module</th>
                            <th className="text-center">View</th>
                            <th className="text-center">Create</th>
                            <th className="text-center">Edit</th>
                            <th className="text-center">Delete</th>
                            <th className="text-center">Export</th>
                          </tr>
                        </thead>
                        <tbody>
                          {PERMISSION_MODULES.map((mod) => {
                            const p = roleDraft.modulePermissions[mod.key] || {
                              view: false,
                              create: false,
                              edit: false,
                              delete: false,
                              approve: false,
                              export: false
                            };
                            return (
                              <tr key={mod.key}>
                                <td>
                                  <p className="text-xs font-semibold text-[#171717]">{mod.label}</p>
                                  <p className="text-[10.5px] text-[#646464]">{mod.description}</p>
                                </td>
                                {(['view', 'create', 'edit', 'delete', 'export'] as const).map((act) => (
                                  <td key={act} className="text-center">
                                    <input
                                      type="checkbox"
                                      aria-label={`${roleDraft.name} ${mod.label} ${act}`}
                                      disabled={isRootRole || !isSuperAdmin}
                                      checked={isRootRole ? true : Boolean(p[act])}
                                      onChange={(e) => toggleMod(mod.key, act, e.target.checked)}
                                      className="h-4 w-4 accent-[#171717] disabled:opacity-50"
                                    />
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {!isRootRole && isSuperAdmin && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const def = DEFAULT_ROLES.find((d) => d.name === roleDraft.name);
                          if (def) {
                            setRoleDraft({ ...def, modulePermissions: { ...def.modulePermissions } });
                            showToast(`Reset ${roleDraft.name} draft to default — click Save Permissions to apply`);
                          }
                        }}
                        className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#525252] hover:bg-[#F3F3F3]"
                      >
                        Reset to Default
                      </button>
                      <button
                        type="button"
                        disabled={roleSaving}
                        onClick={async () => {
                          setRoleSaving(true);
                          try {
                            await saveRoleDefinition(roleDraft);
                            showToast(`Saved permissions for ${roleDraft.name}`);
                          } catch (err) {
                            showToast(err instanceof Error ? err.message : 'Failed to save permissions');
                          } finally {
                            setRoleSaving(false);
                          }
                        }}
                        className="min-h-0 rounded-full bg-[#171717] px-5 py-2 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50"
                      >
                        {roleSaving ? 'Saving...' : `Save ${roleDraft.name} Permissions`}
                      </button>
                    </div>
                  )}
                  {isRootRole && (
                    <p className="text-[11px] text-[#646464]">
                      Super Admin has permanent full access across all branches, settings, users, and modules.
                    </p>
                  )}
                </div>
              );
            })()}
          </div>

          {(isAdmin || isSuperAdmin) && (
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
                Branch Management is restricted exclusively to the Super Admin.
              </p>
            </div>
          ) : (
          <>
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
          </>
          )}
        </div>
      )}

      {/* ================= 3. USER MANAGEMENT (SUPER ADMIN ONLY) ================= */}
      {panel === 'users' && (
        <div className="space-y-5">
          {!isSuperAdmin ? (
            <div className="rounded-[20px] border border-[#E2E2E2] bg-white p-8 text-center">
              <Lock className="mx-auto mb-3 h-8 w-8 text-[#737373]" />
              <h2 className="text-base font-bold text-[#171717]">Super Admin Only</h2>
              <p className="mt-1 text-xs text-[#646464]">
                User Management is restricted exclusively to the Super Admin.
              </p>
            </div>
          ) : (
          <>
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
                      minLength={10}
                      type={uShowPass ? 'text' : 'password'}
                      value={uPassword}
                      onChange={(e) => setUPassword(e.target.value)}
                      placeholder="Min 10 chars (A-z, 0-9, symbol)"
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
                  <select
                    value={uRole === 'Super Admin' ? 'ALL' : uBranchId}
                    disabled={uRole === 'Super Admin'}
                    onChange={(e) => setUBranchId(e.target.value)}
                    className="h-11 w-full rounded-xl border bg-white px-3 text-sm disabled:bg-[#F3F3F3] disabled:text-[#646464]"
                  >
                    {uRole === 'Super Admin' ? (
                      <option value="ALL">All Branches</option>
                    ) : (
                      branches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name} ({b.code || b.id})</option>
                      ))
                    )}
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
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                const canonical = normalizeRoleKey(u.role);
                                setEditingUser(u);
                                setEditUName(u.name || '');
                                setEditUPhone(u.phone || '');
                                setEditURole(canonical);
                                setEditUBranchId(canonical === 'Super Admin' ? 'ALL' : u.branchId && u.branchId !== 'ALL' ? u.branchId : branches[0]?.id || 'ALL');
                                setEditUCashHandler(Boolean(u.isCashHandler));
                              }}
                              className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-3 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#171717] hover:text-white"
                            >
                              Edit
                            </button>
                          )}
                          {(u.status || '').toLowerCase() === 'pending' && (
                            <>
                              <button type="button" onClick={() => approveUserAccount(u, 'Sales Person', branches[0]?.id || 'ALL', false)} className="min-h-0 rounded-full bg-[#171717] px-3 py-1 text-[11px] font-semibold text-white">Approve</button>
                              <button type="button" onClick={() => approveUserAccount(u, 'Branch Manager', branches[0]?.id || 'ALL', true)} className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1 text-[11px] font-semibold text-[#171717]">As Manager</button>
                            </>
                          )}
                          {u.activeSessionId && isSuperAdmin && u.id !== currentUser?.id && (
                            <button type="button" onClick={() => void logoutAllDevices(u)} className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-3 py-1 text-[11px] font-semibold text-[#855500] hover:bg-[#FFF1D6]">Force Logout</button>
                          )}
                          {u.status === 'approved' && u.id !== currentUser?.id && (
                            <button type="button" onClick={async () => { try { await toggleUserStatus(u, 'disabled'); } catch (err) { showToast((err as Error).message); } }} className="min-h-0 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1 text-[11px] font-semibold text-[#A52A2A] hover:bg-[#FDE3E3]">Deactivate</button>
                          )}
                          {isSuperAdmin && u.id !== currentUser?.id && (
                            <button type="button" onClick={() => void setUserBlockedStatus(u, !u.accountBlocked, u.accountBlocked ? '' : 'Blocked from User Management')} className={`min-h-0 rounded-full px-3 py-1 text-[11px] font-semibold ${u.accountBlocked ? 'bg-[#DCF2E4] text-[#23613D]' : 'bg-[#FDE3E3] text-[#A52A2A]'}`}>
                              {u.accountBlocked ? 'Restore' : 'Block'}
                            </button>
                          )}
                          {(u.status === 'disabled' || u.status === 'rejected') && isSuperAdmin && (
                            <button type="button" onClick={async () => { try { await toggleUserStatus(u, 'approved'); } catch (err) { showToast((err as Error).message); } }} className="min-h-0 rounded-full bg-[#DCF2E4] px-3 py-1 text-[11px] font-semibold text-[#23613D]">Reactivate</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {/* Edit User Modal */}
          {editingUser && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md space-y-4 rounded-[20px] border border-[#DCDCDC] bg-white p-5 shadow-xl">
                <div>
                  <h3 className="text-base font-bold text-[#171717]">Edit Staff User</h3>
                  <p className="text-xs text-[#646464]">{editingUser.email}</p>
                </div>
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold">Full Name</label>
                    <input value={editUName} onChange={(e) => setEditUName(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-3 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Mobile Number</label>
                    <input value={editUPhone} onChange={(e) => setEditUPhone(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-3 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Assign Role *</label>
                    <select
                      value={editURole}
                      onChange={(e) => {
                        const next = e.target.value;
                        setEditURole(next);
                        if (next === 'Super Admin') setEditUBranchId('ALL');
                        else if (editUBranchId === 'ALL' && branches.length > 0) setEditUBranchId(branches[0].id);
                      }}
                      className="h-10 w-full rounded-xl border bg-white px-3 text-sm"
                    >
                      {allRoles.map((r) => (
                        <option key={r.id} value={r.name}>{r.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Assign Branch *</label>
                    <select
                      value={editURole === 'Super Admin' ? 'ALL' : editUBranchId}
                      disabled={editURole === 'Super Admin'}
                      onChange={(e) => setEditUBranchId(e.target.value)}
                      className="h-10 w-full rounded-xl border bg-white px-3 text-sm disabled:bg-[#F3F3F3]"
                    >
                      {editURole === 'Super Admin' ? (
                        <option value="ALL">All Branches</option>
                      ) : (
                        branches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name} ({b.code || b.id})</option>
                        ))
                      )}
                    </select>
                  </div>
                  <label className="inline-flex items-center gap-2 font-semibold text-[#2A2A2A]">
                    <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={editUCashHandler} onChange={(e) => setEditUCashHandler(e.target.checked)} />
                    Designated Cash Handler
                  </label>
                </div>
                <div className="flex justify-end gap-2 border-t border-[#E5E5E5] pt-3">
                  <button type="button" onClick={() => setEditingUser(null)} className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#525252]">Cancel</button>
                  <button
                    type="button"
                    disabled={editUBusy}
                    onClick={async () => {
                      setEditUBusy(true);
                      try {
                        await updateStaffUser(editingUser, {
                          name: editUName,
                          phone: editUPhone,
                          role: editURole,
                          branchId: editUBranchId,
                          isCashHandler: editUCashHandler
                        });
                        showToast(`Updated "${editUName || editingUser.name}"`);
                        setEditingUser(null);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Failed to update user');
                      } finally {
                        setEditUBusy(false);
                      }
                    }}
                    className="min-h-0 rounded-full bg-[#171717] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {editUBusy ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </div>
          )}
          </>
          )}
        </div>
      )}
      {panel === 'business' && (
        !isSuperAdmin ? (
          <div className="rounded-[20px] border border-[#E2E2E2] bg-white p-8 text-center">
            <Lock className="mx-auto mb-3 h-8 w-8 text-[#737373]" />
            <h2 className="text-base font-bold text-[#171717]">Super Admin Only</h2>
            <p className="mt-1 text-xs text-[#646464]">
              Business Details are restricted exclusively to the Super Admin.
            </p>
          </div>
        ) : (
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
        )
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
      {panel === 'invoice' && <InvoiceDesignerStudio />}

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
                  {backupResult.storageUrl && (
                    <>
                      {' '}•{' '}
                      <a href={backupResult.storageUrl} target="_blank" rel="noreferrer" className="underline">
                        Open Cloud Backup in Firebase Storage
                      </a>
                    </>
                  )}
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
      {/* ================= 11. SECURITY & LOGIN MANAGEMENT (SUPER ADMIN ONLY) ================= */}
      {panel === 'security' && (
        !isSuperAdmin ? (
          <div className="rounded-[20px] border border-[#E2E2E2] bg-white p-8 text-center">
            <Lock className="mx-auto mb-3 h-8 w-8 text-[#737373]" />
            <h2 className="text-base font-bold text-[#171717]">Super Admin Only</h2>
            <p className="mt-1 text-xs text-[#646464]">
              Security &amp; Login Management is restricted exclusively to the Super Admin.
            </p>
          </div>
        ) : (
          <SecuritySettingsModule />
        )
      )}
    </div>
  );
};
