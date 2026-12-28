import {
  CalendarPermissions,
  ModulePermissionSet,
  PhoneDevice,
  RoleDefinition,
  StaffUser,
  Transaction
} from '../types/models';

export const SYSTEM_ROLE_NAMES = ['Super Admin', 'Branch Manager', 'Sales Person'] as const;
export type SystemRoleName = (typeof SYSTEM_ROLE_NAMES)[number];

export interface PermissionModuleMeta {
  key: string;
  label: string;
  description: string;
}

export const PERMISSION_MODULES: PermissionModuleMeta[] = [
  { key: 'dashboard_analytics', label: 'Dashboard & Reports', description: 'Branch KPIs, profit/loss & analytics' },
  { key: 'buy_phone', label: 'Buy Mobile', description: 'Purchase intake & declarations' },
  { key: 'sell_phone', label: 'Sell Mobile', description: 'Sales billing & invoices' },
  { key: 'dealer_buy', label: 'Bulk / Dealer Trade', description: 'Bulk purchase & B2B sales' },
  { key: 'inventory_management', label: 'Stock, Transfers & Audit', description: 'IMEI search, inventory, labels & audits' },
  { key: 'transaction_history', label: 'Sales & Transaction History', description: 'Invoices, register & edits' },
  { key: 'repair_desk', label: 'Service Desk', description: 'Customer service & inventory repair' },
  { key: 'cash_register', label: 'Cash & Wallet', description: 'Branch drawer, wallet & expenses' },
  { key: 'dues_management', label: 'CRM & Dues', description: 'Customer dues & receivables' },
  { key: 'partial_due_payments', label: 'Due Collections', description: 'Collect partial / pending payments' },
  { key: 'kyc_register', label: 'KYC Register', description: 'ID proof & customer compliance' },
  { key: 'share_stock', label: 'Share Ready Stock', description: 'Customer / dealer stock sharing' },
  { key: 'gst_compliance', label: 'GST Compliance', description: 'GST filings & summaries' },
  { key: 'audit_trail', label: 'Audit Trail', description: 'Immutable system logs' }
];

const ALL_MODULE_KEYS = PERMISSION_MODULES.map((m) => m.key);

const perm = (
  view: boolean,
  create: boolean,
  edit: boolean,
  del: boolean,
  approve: boolean,
  exp: boolean
): ModulePermissionSet => ({
  view,
  create,
  edit,
  delete: del,
  approve,
  export: exp
});

const fullMod = (): ModulePermissionSet => perm(true, true, true, true, true, true);
const managerMod = (): ModulePermissionSet => perm(true, true, true, false, true, true);
const viewAndExport = (): ModulePermissionSet => perm(true, false, false, false, false, true);
const viewAndCreate = (): ModulePermissionSet => perm(true, true, false, false, false, false);
const viewOnly = (): ModulePermissionSet => perm(true, false, false, false, false, false);
const noneMod = (): ModulePermissionSet => perm(false, false, false, false, false, false);

const fullCal = (): CalendarPermissions => ({
  viewCalendar: true,
  createReminder: true,
  editReschedule: true,
  completeApprove: true,
  deleteReminder: true,
  selectCustomTransactionDates: true
});

/** Exact 3 predefined system roles. */
export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'role-super-admin',
    name: 'Super Admin',
    description: 'Complete access to all branches, modules, users, branches, settings, reports & transfers.',
    isSystemRole: true,
    branchRestriction: 'ALL_BRANCHES',
    storeRestriction: 'ALL_STORES',
    canViewPurchaseAmounts: true,
    canViewSellingPrices: true,
    canViewProfitMargins: true,
    canViewOutstandingDues: true,
    modulePermissions: Object.fromEntries(ALL_MODULE_KEYS.map((k) => [k, fullMod()])),
    calendarPermissions: fullCal()
  },
  {
    id: 'role-branch-manager',
    name: 'Branch Manager',
    description: 'Manages their assigned branch operations, inventory, service desk, cash/wallet, expenses & branch P&L.',
    isSystemRole: true,
    branchRestriction: 'ASSIGNED_BRANCH_ONLY',
    storeRestriction: 'ALL_STORES',
    canViewPurchaseAmounts: true,
    canViewSellingPrices: true,
    canViewProfitMargins: true,
    canViewOutstandingDues: true,
    modulePermissions: {
      dashboard_analytics: viewAndExport(),
      buy_phone: managerMod(),
      sell_phone: managerMod(),
      dealer_buy: managerMod(),
      inventory_management: managerMod(),
      transaction_history: perm(true, true, true, false, true, true),
      repair_desk: managerMod(),
      cash_register: managerMod(),
      dues_management: managerMod(),
      partial_due_payments: managerMod(),
      kyc_register: managerMod(),
      share_stock: managerMod(),
      gst_compliance: viewAndExport(),
      audit_trail: noneMod()
    },
    calendarPermissions: {
      viewCalendar: true,
      createReminder: true,
      editReschedule: true,
      completeApprove: true,
      deleteReminder: false,
      selectCustomTransactionDates: true
    }
  },
  {
    id: 'role-sales-person',
    name: 'Sales Person',
    description: 'Assigned branch counter sales, buy intake, IMEI search, service tickets & own transactions (cost/profit hidden).',
    isSystemRole: true,
    branchRestriction: 'ASSIGNED_BRANCH_ONLY',
    storeRestriction: 'ASSIGNED_STORE_ONLY',
    canViewPurchaseAmounts: false,
    canViewSellingPrices: true,
    canViewProfitMargins: false,
    canViewOutstandingDues: false,
    modulePermissions: {
      dashboard_analytics: viewOnly(),
      buy_phone: viewAndCreate(),
      sell_phone: viewAndCreate(),
      dealer_buy: noneMod(),
      inventory_management: viewOnly(),
      transaction_history: viewOnly(),
      repair_desk: viewAndCreate(),
      cash_register: viewAndCreate(),
      dues_management: noneMod(),
      partial_due_payments: viewAndCreate(),
      kyc_register: noneMod(),
      share_stock: viewOnly(),
      gst_compliance: noneMod(),
      audit_trail: noneMod()
    },
    calendarPermissions: {
      viewCalendar: false,
      createReminder: false,
      editReschedule: false,
      completeApprove: false,
      deleteReminder: false,
      selectCustomTransactionDates: false
    }
  }
];

/** Returns only the 3 canonical system roles, overlaying any saved Firestore customizations. */
export function getSystemRoles(savedRoles: RoleDefinition[] = []): RoleDefinition[] {
  return DEFAULT_ROLES.map((def) => {
    const saved = savedRoles.find(
      (r) => r.id === def.id || normalizeRoleKey(r.name) === def.name
    );
    if (!saved) return def;
    const mergedModules: Record<string, ModulePermissionSet> = {};
    ALL_MODULE_KEYS.forEach((k) => {
      const dMod = def.modulePermissions[k] || noneMod();
      const sMod = saved.modulePermissions?.[k];
      mergedModules[k] = {
        view: sMod?.view ?? dMod.view,
        create: sMod?.create ?? dMod.create,
        edit: sMod?.edit ?? dMod.edit,
        delete: sMod?.delete ?? dMod.delete,
        approve: sMod?.approve ?? dMod.approve,
        export: sMod?.export ?? dMod.export ?? false
      };
    });
    return {
      ...def,
      canViewPurchaseAmounts: saved.canViewPurchaseAmounts ?? def.canViewPurchaseAmounts,
      canViewSellingPrices: saved.canViewSellingPrices ?? def.canViewSellingPrices,
      canViewProfitMargins: saved.canViewProfitMargins ?? def.canViewProfitMargins,
      canViewOutstandingDues: saved.canViewOutstandingDues ?? def.canViewOutstandingDues,
      modulePermissions: mergedModules,
      calendarPermissions: { ...def.calendarPermissions, ...(saved.calendarPermissions || {}) }
    };
  });
}

export function isUserApproved(user: StaffUser | null): boolean {
  if (!user) return false;
  if (user.isApproved === false) return false;
  return (user.status || '').toLowerCase() === 'approved';
}

export function normalizeRoleKey(roleName?: string): SystemRoleName {
  const r = (roleName || '').trim().toLowerCase();
  if (r === 'super_admin' || r === 'super admin' || r === 'owner') return 'Super Admin';
  if (r === 'branch_manager' || r === 'branch manager' || r === 'admin') return 'Branch Manager';
  return 'Sales Person';
}

export function resolveRoleForUser(user: StaffUser | null, customRoles: RoleDefinition[]): RoleDefinition {
  const systemRoles = getSystemRoles(customRoles);
  if (!user) return systemRoles[2]; // Sales Person fallback (least privilege)
  const normalized = normalizeRoleKey(user.role);
  return systemRoles.find((r) => r.name === normalized) || systemRoles[2];
}

export function isSuperAdminUser(user: StaffUser | null): boolean {
  if (!user) return false;
  return normalizeRoleKey(user.role) === 'Super Admin';
}

export function isAdminOrAbove(user: StaffUser | null, role?: RoleDefinition): boolean {
  if (!user) return false;
  const n = normalizeRoleKey(role?.name || user.role);
  return n === 'Super Admin' || n === 'Branch Manager';
}

export function isSellerRestricted(user: StaffUser | null, role: RoleDefinition): boolean {
  if (!user) return true;
  return normalizeRoleKey(role.name || user.role) === 'Sales Person';
}

export function hasModulePerm(
  user: StaffUser | null,
  role: RoleDefinition,
  moduleKey: string,
  action: keyof ModulePermissionSet = 'view'
): boolean {
  if (!user || !isUserApproved(user)) return false;
  if (isSuperAdminUser(user)) return true;
  if (user.featureOverrides && typeof user.featureOverrides[moduleKey] === 'boolean') {
    if (!user.featureOverrides[moduleKey]) return false;
    if (action === 'view') return true;
  }
  return Boolean(role.modulePermissions?.[moduleKey]?.[action]);
}

/**
 * Strict Cost & Profit Concealment Invariant:
 * Strips purchase costs, repair costs, costBasis, and profit from query projections
 * before Sales Person views ever consume them.
 */
export function sanitizeDeviceForRole(dev: PhoneDevice, role: RoleDefinition): PhoneDevice {
  if (role.canViewPurchaseAmounts && role.canViewProfitMargins) return dev;
  return {
    ...dev,
    buyPrice: role.canViewPurchaseAmounts ? dev.buyPrice : 0,
    BuyingPrice: role.canViewPurchaseAmounts ? dev.BuyingPrice : 0,
    originalBuyPrice: role.canViewPurchaseAmounts ? dev.originalBuyPrice : 0,
    lastApprovedRepairCost: role.canViewPurchaseAmounts ? dev.lastApprovedRepairCost : 0,
    repairCost: role.canViewPurchaseAmounts ? dev.repairCost : 0,
    cashifyRateSnapshot: role.canViewPurchaseAmounts ? dev.cashifyRateSnapshot : null
  };
}

export function sanitizeTxnForRole(txn: Transaction, role: RoleDefinition): Transaction {
  if (role.canViewPurchaseAmounts && role.canViewProfitMargins) return txn;
  return {
    ...txn,
    costBasis: role.canViewPurchaseAmounts ? txn.costBasis : 0,
    profit: role.canViewProfitMargins ? txn.profit : 0
  };
}

export function canDeactivateUser(
  target: StaffUser,
  allUsers: StaffUser[]
): { allowed: boolean; reason?: string } {
  if (normalizeRoleKey(target.role) === 'Super Admin') {
    const otherSuperAdmin = allUsers.some(
      (u) => u.id !== target.id && normalizeRoleKey(u.role) === 'Super Admin' && isUserApproved(u)
    );
    if (!otherSuperAdmin) {
      return {
        allowed: false,
        reason: 'Invariant violation: Cannot deactivate the sole active Super Admin. Transfer or create another Super Admin first.'
      };
    }
  }
  if (target.isCashHandler) {
    const otherCashHandler = allUsers.some(
      (u) => u.id !== target.id && u.isCashHandler && isUserApproved(u)
    );
    if (!otherCashHandler) {
      return {
        allowed: false,
        reason: 'Custody invariant: Cannot deactivate sole Designated Cash Handler without reassigning custody first.'
      };
    }
  }
  return { allowed: true };
}
