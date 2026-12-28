import type { PageId, UserRole } from '@/types';

export type Permission =
  | 'dashboard:view_full_financials'
  | 'pos:sell'
  | 'pos:apply_any_discount'
  | 'products:view'
  | 'products:manage'
  | 'products:view_cost'
  | 'products:delete'
  | 'inventory:adjust'
  | 'sales:view_all'
  | 'sales:view_own'
  | 'sales:return'
  | 'sales:reverse'
  | 'expenses:view'
  | 'expenses:manage'
  | 'customers:view'
  | 'customers:manage'
  | 'customers:collect_payment'
  | 'customers:delete'
  | 'suppliers:view'
  | 'suppliers:manage'
  | 'suppliers:delete'
  | 'reports:view_financial'
  | 'audit:view'
  | 'employees:manage'
  | 'settings:manage'
  | 'backups:manage';

const ROLE_PERMISSIONS: Record<UserRole, Set<Permission>> = {
  OWNER: new Set<Permission>([
    'dashboard:view_full_financials',
    'pos:sell',
    'pos:apply_any_discount',
    'products:view',
    'products:manage',
    'products:view_cost',
    'products:delete',
    'inventory:adjust',
    'sales:view_all',
    'sales:view_own',
    'sales:return',
    'sales:reverse',
    'expenses:view',
    'expenses:manage',
    'customers:view',
    'customers:manage',
    'customers:collect_payment',
    'customers:delete',
    'suppliers:view',
    'suppliers:manage',
    'suppliers:delete',
    'reports:view_financial',
    'audit:view',
    'employees:manage',
    'settings:manage',
    'backups:manage',
  ]),
  MANAGER: new Set<Permission>([
    'pos:sell',
    'products:view',
    'products:manage',
    'products:view_cost',
    'inventory:adjust',
    'sales:view_all',
    'sales:view_own',
    'sales:return',
    'customers:view',
    'customers:manage',
    'customers:collect_payment',
    'suppliers:view',
    'suppliers:manage',
    'reports:view_financial',
  ]),
  CASHIER: new Set<Permission>([
    'pos:sell',
    'products:view',
    'sales:view_own',
    'customers:view',
    'customers:collect_payment',
  ]),
};

export function hasPermission(role: UserRole | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function canAccessPage(role: UserRole | undefined | null, page: PageId): boolean {
  if (!role) return false;
  switch (page) {
    case 'dashboard':
    case 'pos':
    case 'products':
    case 'deliveries':
    case 'sales':
    case 'customers':
      return true;
    case 'suppliers':
      return hasPermission(role, 'suppliers:view');
    case 'expenses':
      return hasPermission(role, 'expenses:view');
    case 'reports':
      return hasPermission(role, 'reports:view_financial');
    case 'audit':
      return hasPermission(role, 'audit:view');
    case 'settings':
      return hasPermission(role, 'settings:manage');
    default:
      return false;
  }
}

export function getDefaultDiscountLimit(role: UserRole): number {
  if (role === 'OWNER') return 100;
  if (role === 'MANAGER') return 30;
  return 10;
}

export const COLOR_PALETTE_PRESETS = [
  { nameAr: 'أسود', nameFr: 'Noir', hex: '#171717' },
  { nameAr: 'بيج', nameFr: 'Beige', hex: '#D8C8B4' },
  { nameAr: 'أبيض', nameFr: 'Blanc', hex: '#FAF8F5' },
  { nameAr: 'عاجي', nameFr: 'Ivoire', hex: '#EFECE3' },
  { nameAr: 'ذهبي', nameFr: 'Champagne', hex: '#C6A46C' },
  { nameAr: 'بني', nameFr: 'Marron', hex: '#6F4E37' },
  { nameAr: 'زيتوني', nameFr: 'Olive', hex: '#5A6340' },
  { nameAr: 'عنابي', nameFr: 'Bordeaux', hex: '#6B2430' },
  { nameAr: 'كحلي', nameFr: 'Marine', hex: '#1E2A44' },
  { nameAr: 'وردي هادئ', nameFr: 'Rose poudré', hex: '#D9AEB5' },
  { nameAr: 'رمادي', nameFr: 'Gris', hex: '#7D7D7D' },
  { nameAr: 'أخضر زمردي', nameFr: 'Émeraude', hex: '#1F5F4A' },
];
