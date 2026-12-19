import {
  CalendarPermissions,
  ModulePermissionSet,
  PhoneDevice,
  RoleDefinition,
  StaffUser,
  Transaction
} from '../types/models';

const fullMod = (): ModulePermissionSet => ({ view: true, create: true, edit: true, delete: true, approve: true });
const viewCreateEditApprove = (): ModulePermissionSet => ({ view: true, create: true, edit: true, delete: false, approve: true });
const viewOnly = (): ModulePermissionSet => ({ view: true, create: false, edit: false, delete: false, approve: false });
const viewAndCreate = (): ModulePermissionSet => ({ view: true, create: true, edit: false, delete: false, approve: false });

const ALL_MODULE_KEYS = [
  'dashboard_analytics',
  'buy_phone',
  'sell_phone',
  'dealer_buy',
  'dues_management',
  'partial_due_payments',
  'kyc_register',
  'share_stock',
  'inventory_management',
  'transaction_history',
  'notifications_followups',
  'buy_back_guess',
  'phone_check',
  'repair_desk',
  'cash_register',
  'gst_compliance',
  'audit_trail'
];

const fullCal = (): CalendarPermissions => ({
  viewCalendar: true,
  createReminder: true,
  editReschedule: true,
  completeApprove: true,
  deleteReminder: true,
  selectCustomTransactionDates: true
});

export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'role-super-admin',
    name: 'Super Admin',
    description: 'Single-user root authority across all branches & stores',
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
    id: 'role-owner',
    name: 'Owner',
    description: 'Store Owner with full control across branches',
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
    id: 'role-admin',
    name: 'Admin',
    description: 'Branch Manager / Operations Lead',
    isSystemRole: true,
    branchRestriction: 'ASSIGNED_BRANCH_ONLY',
    storeRestriction: 'ALL_STORES',
    canViewPurchaseAmounts: true,
    canViewSellingPrices: true,
    canViewProfitMargins: true,
    canViewOutstandingDues: true,
    modulePermissions: Object.fromEntries(ALL_MODULE_KEYS.map((k) => [k, viewCreateEditApprove()])),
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
    id: 'role-repair-desk',
    name: 'Repair Desk Manager',
    description: 'Service intake, diagnostics, spare parts & warranty billing',
    isSystemRole: true,
    branchRestriction: 'ASSIGNED_BRANCH_ONLY',
    storeRestriction: 'ASSIGNED_STORE_ONLY',
    canViewPurchaseAmounts: false,
    canViewSellingPrices: true,
    canViewProfitMargins: false,
    canViewOutstandingDues: false,
    modulePermissions: {
      dashboard_analytics: viewOnly(),
      inventory_management: viewOnly(),
      phone_check: fullMod(),
      repair_desk: fullMod(),
      notifications_followups: viewAndCreate()
    },
    calendarPermissions: {
      viewCalendar: true,
      createReminder: true,
      editReschedule: true,
      completeApprove: true,
      deleteReminder: false,
      selectCustomTransactionDates: false
    }
  },
  {
    id: 'role-staff',
    name: 'Staff',
    description: 'Floor Sales & Intake Associate',
    isSystemRole: true,
    branchRestriction: 'ASSIGNED_BRANCH_ONLY',
    storeRestriction: 'ASSIGNED_STORE_ONLY',
    canViewPurchaseAmounts: false,
    canViewSellingPrices: true,
    canViewProfitMargins: false,
    canViewOutstandingDues: true,
    modulePermissions: {
      dashboard_analytics: viewOnly(),
      buy_phone: viewAndCreate(),
      sell_phone: viewAndCreate(),
      kyc_register: viewAndCreate(),
      share_stock: viewAndCreate(),
      inventory_management: viewAndCreate(),
      notifications_followups: viewAndCreate(),
      buy_back_guess: viewAndCreate(),
      phone_check: viewAndCreate(),
      dues_management: viewOnly(),
      transaction_history: viewOnly(),
      repair_desk: viewAndCreate(),
      cash_register: viewAndCreate()
    },
    calendarPermissions: {
      viewCalendar: true,
      createReminder: true,
      editReschedule: false,
      completeApprove: true,
      deleteReminder: false,
      selectCustomTransactionDates: false
    }
  },
  {
    id: 'role-cashier',
    name: 'Cashier',
    description: 'Billing & Counter Collections',
    isSystemRole: true,
    branchRestriction: 'ASSIGNED_BRANCH_ONLY',
    storeRestriction: 'ASSIGNED_STORE_ONLY',
    canViewPurchaseAmounts: false,
    canViewSellingPrices: true,
    canViewProfitMargins: false,
    canViewOutstandingDues: true,
    modulePermissions: {
      dashboard_analytics: viewOnly(),
      partial_due_payments: viewAndCreate(),
      kyc_register: viewAndCreate(),
      dues_management: viewOnly(),
      transaction_history: viewOnly(),
      cash_register: viewAndCreate()
    },
    calendarPermissions: {
      viewCalendar: true,
      createReminder: false,
      editReschedule: false,
      completeApprove: false,
      deleteReminder: false,
      selectCustomTransactionDates: false
    }
  },
  {
    id: 'role-seller',
    name: 'Seller',
    description: 'Counter Sales & Buyback Intake (Strict Cost & Profit Concealment)',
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
      inventory_management: viewOnly(),
      repair_desk: viewAndCreate(),
      cash_register: viewAndCreate()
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

export function isUserApproved(user: StaffUser | null): boolean {
  if (!user) return false;
  if (user.isApproved === false) return false;
  return (user.status || '').toLowerCase() === 'approved';
}

export function normalizeRoleKey(roleName?: string): string {
  const r = (roleName || '').trim().toLowerCase();
  if (r === 'super_admin' || r === 'super admin') return 'Super Admin';
  if (r === 'owner') return 'Owner';
  if (r === 'admin') return 'Admin';
  if (r === 'repair_desk_manager' || r === 'repair desk manager') return 'Repair Desk Manager';
  if (r === 'staff') return 'Staff';
  if (r === 'cashier') return 'Cashier';
  if (r === 'user' || r === 'seller') return 'Seller';
  return roleName || 'Seller';
}

export function resolveRoleForUser(user: StaffUser | null, customRoles: RoleDefinition[]): RoleDefinition {
  const pool = [...customRoles, ...DEFAULT_ROLES];
  if (!user) return DEFAULT_ROLES[DEFAULT_ROLES.length - 1];
  if (user.roleId) {
    const byId = pool.find((r) => r.id === user.roleId);
    if (byId) return byId;
  }
  const normalized = normalizeRoleKey(user.role);
  return (
    pool.find((r) => r.name.toLowerCase() === normalized.toLowerCase()) ||
    DEFAULT_ROLES[DEFAULT_ROLES.length - 1]
  );
}

export function isSuperAdminUser(user: StaffUser | null): boolean {
  if (!user) return false;
  const r = (user.role || '').toLowerCase();
  return r === 'super admin' || r === 'super_admin' || r === 'owner';
}

export function isAdminOrAbove(user: StaffUser | null, role?: RoleDefinition): boolean {
  if (!user) return false;
  const r = (role?.name || user.role || '').toLowerCase();
  return r === 'super admin' || r === 'super_admin' || r === 'owner' || r === 'admin';
}

export function isSellerRestricted(user: StaffUser | null, role: RoleDefinition): boolean {
  if (!user) return true;
  const n = normalizeRoleKey(role.name || user.role);
  return n === 'Seller' || n === 'Staff' || n === 'Cashier' || n === 'Repair Desk Manager';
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
 * Strips `buyPrice`, `repairCost`, `costBasis`, and `profit` from query projections
 * before Seller/Staff/Cashier views ever consume them.
 */
export function sanitizeDeviceForRole(dev: PhoneDevice, role: RoleDefinition): PhoneDevice {
  if (role.canViewPurchaseAmounts && role.canViewProfitMargins) return dev;
  return {
    ...dev,
    buyPrice: role.canViewPurchaseAmounts ? dev.buyPrice : 0,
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
  const norm = normalizeRoleKey(target.role);
  if (norm === 'Super Admin' || target.role === 'super_admin') {
    return {
      allowed: false,
      reason: 'Invariant violation: Active Super Admin cannot be deactivated or deleted. Transfer root authority first.'
    };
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
