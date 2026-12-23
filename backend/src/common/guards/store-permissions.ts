import { RoleMembre } from '@prisma/client';

export const STORE_PERMISSION_CATALOG = [
  { code: 'dashboard.view', module: 'dashboard', action: 'view' },
  {
    code: 'dashboard.view_orders',
    module: 'dashboard',
    action: 'view_orders',
  },
  {
    code: 'dashboard.view_stock',
    module: 'dashboard',
    action: 'view_stock',
  },
  {
    code: 'dashboard.view_customers',
    module: 'dashboard',
    action: 'view_customers',
  },
  {
    code: 'dashboard.view_revenue',
    module: 'dashboard',
    action: 'view_revenue',
  },
  {
    code: 'dashboard.view_finance',
    module: 'dashboard',
    action: 'view_finance',
  },
  // TEMPORARY COMPATIBILITY ALIAS: to remove after migration consumers are updated.
  // Resolution expands this code to dashboard.view_revenue and dashboard.view_finance.
  {
    code: 'dashboard.view_financials',
    module: 'dashboard',
    action: 'view_financials',
  },
  { code: 'inventory.view', module: 'inventory', action: 'view' },
  { code: 'inventory.create', module: 'inventory', action: 'create' },
  { code: 'inventory.update', module: 'inventory', action: 'update' },
  {
    code: 'inventory.adjust_stock',
    module: 'inventory',
    action: 'adjust_stock',
  },
  {
    code: 'inventory.view_history',
    module: 'inventory',
    action: 'view_history',
  },
  {
    code: 'inventory.manage_locations',
    module: 'inventory',
    action: 'manage_locations',
  },
  { code: 'inventory.delete', module: 'inventory', action: 'delete' },
  {
    code: 'inventory.view_purchase_prices',
    module: 'inventory',
    action: 'view_purchase_prices',
  },
  {
    code: 'inventory.view_margins',
    module: 'inventory',
    action: 'view_margins',
  },
  {
    code: 'inventory.manage_purchase_orders',
    module: 'inventory',
    action: 'manage_purchase_orders',
  },
  {
    code: 'inventory.view_prescription_data',
    module: 'inventory',
    action: 'view_prescription_data',
  },
  { code: 'orders.view', module: 'orders', action: 'view' },
  { code: 'orders.create', module: 'orders', action: 'create' },
  { code: 'orders.accept', module: 'orders', action: 'accept' },
  { code: 'orders.update_status', module: 'orders', action: 'update_status' },
  { code: 'orders.cancel', module: 'orders', action: 'cancel' },
  { code: 'customers.view', module: 'customers', action: 'view' },
  {
    code: 'customers.view_contact',
    module: 'customers',
    action: 'view_contact',
  },
  {
    code: 'customers.view_order_history',
    module: 'customers',
    action: 'view_order_history',
  },
  {
    code: 'customers.view_address',
    module: 'customers',
    action: 'view_address',
  },
  { code: 'clients.read', module: 'clients', action: 'read' },
  { code: 'clients.write', module: 'clients', action: 'write' },
  { code: 'employees.view', module: 'employees', action: 'view' },
  { code: 'employees.create', module: 'employees', action: 'create' },
  { code: 'employees.update', module: 'employees', action: 'update' },
  { code: 'employees.remove', module: 'employees', action: 'remove' },
  {
    code: 'employees.manage_permissions',
    module: 'employees',
    action: 'manage_permissions',
  },
  { code: 'transactions.view', module: 'transactions', action: 'view' },
  {
    code: 'transactions.record_payment',
    module: 'transactions',
    action: 'record_payment',
  },
  {
    code: 'transactions.view_refunds',
    module: 'transactions',
    action: 'view_refunds',
  },
  {
    code: 'transactions.create_refund',
    module: 'transactions',
    action: 'create_refund',
  },
  { code: 'invoices.view', module: 'invoices', action: 'view' },
  { code: 'invoices.issue', module: 'invoices', action: 'issue' },
  {
    code: 'invoices.create_credit_note',
    module: 'invoices',
    action: 'create_credit_note',
  },
  { code: 'shop.view', module: 'shop', action: 'view' },
  { code: 'shop.update', module: 'shop', action: 'update' },
  { code: 'shop.manage_products', module: 'shop', action: 'manage_products' },
  { code: 'activity.view_all', module: 'activity', action: 'view_all' },
  { code: 'activity.view_own', module: 'activity', action: 'view_own' },
  { code: 'appointments.view', module: 'appointments', action: 'view' },
  { code: 'appointments.update', module: 'appointments', action: 'update' },
  { code: 'appointments.cancel', module: 'appointments', action: 'cancel' },
  { code: 'loyalty.view', module: 'loyalty', action: 'view' },
  { code: 'loyalty.manage', module: 'loyalty', action: 'manage' },
  { code: 'after_sales.view', module: 'after_sales', action: 'view' },
  {
    code: 'after_sales.manage_consents',
    module: 'after_sales',
    action: 'manage_consents',
  },
  { code: 'after_sales.manage', module: 'after_sales', action: 'manage' },
] as const;

export type StorePermissionCode =
  (typeof STORE_PERMISSION_CATALOG)[number]['code'];

export const COLLABORATOR_PERMISSION_CODES = [
  'dashboard.view',
  'dashboard.view_orders',
  'dashboard.view_stock',
  'dashboard.view_customers',
  'dashboard.view_revenue',
  'dashboard.view_finance',
  'dashboard.view_financials',
  'inventory.view',
  'inventory.create',
  'inventory.update',
  'inventory.adjust_stock',
  'inventory.view_history',
  'inventory.manage_locations',
  'inventory.delete',
  'inventory.view_purchase_prices',
  'inventory.view_margins',
  'inventory.manage_purchase_orders',
  'inventory.view_prescription_data',
  'orders.view',
  'orders.create',
  'orders.accept',
  'orders.update_status',
  'orders.cancel',
  'invoices.view',
  'invoices.issue',
  'invoices.create_credit_note',
  'shop.manage_products',
  'appointments.view',
  'appointments.update',
  'appointments.cancel',
  'loyalty.view',
  'after_sales.view',
  'after_sales.manage_consents',
] as const satisfies readonly StorePermissionCode[];

const collaboratorPermissionSet = new Set<string>(
  COLLABORATOR_PERMISSION_CODES,
);

export function isCollaboratorPermissionCode(
  code: string,
): code is StorePermissionCode {
  return collaboratorPermissionSet.has(code);
}

export const STORE_PERMISSION_PRESETS = {
  read_only: [
    'inventory.view',
    'orders.view',
    'appointments.view',
    'dashboard.view',
    'dashboard.view_orders',
    'dashboard.view_stock',
  ],
  stock_manager: [
    'inventory.view',
    'inventory.create',
    'inventory.update',
    'inventory.adjust_stock',
    'inventory.view_history',
    'inventory.manage_locations',
    'inventory.delete',
    'inventory.view_purchase_prices',
    'inventory.view_margins',
    'dashboard.view',
    'dashboard.view_stock',
  ],
  order_manager: [
    'orders.view',
    'orders.create',
    'orders.accept',
    'orders.update_status',
    'inventory.view',
    'appointments.view',
    'dashboard.view',
    'dashboard.view_orders',
  ],
  customer_service: [
    'orders.view',
    'appointments.view',
    'dashboard.view',
    'dashboard.view_orders',
  ],
  custom: [],
} as const satisfies Record<string, readonly StorePermissionCode[]>;

export type StorePermissionPreset = keyof typeof STORE_PERMISSION_PRESETS;

const STORE_ROLE_HIERARCHY: Record<RoleMembre, number> = {
  [RoleMembre.PROPRIETAIRE]: 4,
  [RoleMembre.GERANT]: 3,
  [RoleMembre.OPTICIEN]: 2,
  [RoleMembre.EMPLOYE]: 1,
};

export function canAssignStoreRole(
  actorRole: RoleMembre,
  candidateRole: RoleMembre,
): boolean {
  return (
    candidateRole !== RoleMembre.PROPRIETAIRE &&
    STORE_ROLE_HIERARCHY[candidateRole] < STORE_ROLE_HIERARCHY[actorRole]
  );
}

export interface StorePermissionOverride {
  code: string;
  allowed: boolean;
}

export function isStorePermissionCode(
  code: string,
): code is StorePermissionCode {
  return STORE_PERMISSION_CATALOG.some(
    (permission) => permission.code === code,
  );
}

export function isStorePermissionPreset(
  preset: string,
): preset is StorePermissionPreset {
  return Object.prototype.hasOwnProperty.call(STORE_PERMISSION_PRESETS, preset);
}

export function permissionsForPreset(
  preset: StorePermissionPreset | null | undefined,
): StorePermissionCode[] {
  return preset ? [...STORE_PERMISSION_PRESETS[preset]] : [];
}

export function resolveStorePermissions(
  role: RoleMembre,
  preset: string | null,
  overrides: StorePermissionOverride[],
): Set<string> {
  if (role === RoleMembre.PROPRIETAIRE) {
    return new Set(STORE_PERMISSION_CATALOG.map(({ code }) => code));
  }
  const validPreset = preset && isStorePermissionPreset(preset) ? preset : null;
  const effective = new Set<string>(
    validPreset ? permissionsForPreset(validPreset) : [],
  );
  for (const override of overrides) {
    if (!isStorePermissionCode(override.code)) continue;
    if (override.allowed) effective.add(override.code);
    else effective.delete(override.code);
  }
  if (effective.has('dashboard.view_financials')) {
    effective.add('dashboard.view_revenue');
    effective.add('dashboard.view_finance');
  }
  if (
    [...effective].some(
      (code) =>
        code.startsWith('dashboard.view_orders') ||
        code.startsWith('dashboard.view_stock') ||
        code.startsWith('dashboard.view_customers') ||
        code.startsWith('dashboard.view_revenue') ||
        code.startsWith('dashboard.view_finance') ||
        code === 'dashboard.view_financials',
    )
  ) {
    effective.add('dashboard.view');
  }
  return new Set(
    [...effective].filter(isCollaboratorPermissionCode),
  );
}
