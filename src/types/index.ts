export type UserRole = 'OWNER' | 'MANAGER' | 'CASHIER';

export type Language = 'ar' | 'fr';

export type ThemeMode = 'light' | 'dark';

export type SyncStatus = 'synced' | 'pending' | 'error';

export type SyncBadgeState = 'GREEN' | 'ORANGE' | 'RED';

export type SizeOption = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';

export const SIZES: SizeOption[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'MOBILE' | 'CREDIT';

export type SaleStatus = 'COMPLETED' | 'PARTIAL' | 'DEBT' | 'RETURNED' | 'PARTIAL_RETURN' | 'REVERSED';

export type ExpenseCategory =
  | 'RENT'
  | 'ELECTRICITY'
  | 'INTERNET'
  | 'TRANSPORT'
  | 'SALARIES'
  | 'MARKETING'
  | 'MAINTENANCE'
  | 'OTHER';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'RENT',
  'ELECTRICITY',
  'INTERNET',
  'TRANSPORT',
  'SALARIES',
  'MARKETING',
  'MAINTENANCE',
  'OTHER',
];

export type StockMovementType =
  | 'SALE'
  | 'RETURN'
  | 'PURCHASE_RECEIVED'
  | 'ADJUSTMENT'
  | 'INITIAL_STOCK'
  | 'DAMAGE'
  | 'REVERSAL'
  | 'DELIVERY_SENT'
  | 'DELIVERY_RETURN';

export type PurchaseStatus = 'DRAFT' | 'ORDERED' | 'RECEIVED' | 'CANCELLED';

export type DeliveryStatus = 'SENT' | 'DELIVERED' | 'RETURNED' | 'CANCELLED';

export type PageId =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'deliveries'
  | 'sales'
  | 'customers'
  | 'suppliers'
  | 'expenses'
  | 'reports'
  | 'audit'
  | 'settings';

export interface BaseEntity {
  id: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
  userId: string; // employee id responsible for creation/last update
  deviceId: string;
  version: number;
  syncStatus: SyncStatus;
  deleted?: boolean;
}

export interface UserAccount extends BaseEntity {
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  lastLoginAt: string;
}

export interface Employee extends BaseEntity {
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  active: boolean;
  maxDiscountPct: number;
  authUid?: string;
}

export interface Category extends BaseEntity {
  nameAr: string;
  nameFr: string;
  description?: string;
  sortOrder: number;
}

export interface Product extends BaseEntity {
  name: string;
  code: string;
  barcode: string;
  categoryId: string;
  categoryName: string;
  purchasePrice: number; // DZD exact integer/decimal rounded to 2dp
  sellingPrice: number;
  description: string;
  supplierId?: string;
  supplierName?: string;
  imageUrl?: string;
  active: boolean;
}

export interface ProductVariant extends BaseEntity {
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  size: SizeOption;
  color: string;
  colorHex: string;
  quantity: number;
  lowStockThreshold: number;
  active: boolean;
}

export interface Supplier extends BaseEntity {
  name: string;
  phone: string;
  address: string;
  notes: string;
  totalDebt: number;
  totalPurchased: number;
  active?: boolean;
}

export interface Purchase extends BaseEntity {
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseStatus;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  receivedAt?: string;
  notes: string;
  employeeId: string;
  employeeName: string;
}

export interface PurchaseItem extends BaseEntity {
  purchaseId: string;
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: SizeOption;
  color: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface PaymentEntry {
  method: PaymentMethod;
  amount: number;
  reference?: string;
}

export interface Sale extends BaseEntity {
  invoiceNumber: string;
  customerId?: string;
  customerName: string; // "عميل عابر" / walk-in when empty
  employeeId: string;
  employeeName: string;
  subtotal: number;
  discountAmount: number;
  discountPct: number;
  total: number;
  costOfGoodsSold: number;
  grossProfit: number;
  paidAmount: number;
  remainingAmount: number;
  paymentMethods: PaymentEntry[];
  primaryPaymentMethod: PaymentMethod;
  status: SaleStatus;
  returnedAmount: number;
  totalQuantity: number;
  itemsSummary: string;
  notes?: string;
  originalStockTimestamp?: string; // Tracks staleness when made offline
  madeOffline: boolean;
}

export interface SaleItem extends BaseEntity {
  saleId: string;
  invoiceNumber: string;
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: SizeOption;
  color: string;
  colorHex: string;
  quantity: number;
  returnedQuantity: number;
  unitPurchasePrice: number;
  unitSellingPrice: number;
  lineTotal: number;
  lineCost: number;
  lineProfit: number;
}

export interface Payment extends BaseEntity {
  transactionType: 'SALE' | 'DEBT_PAYMENT' | 'PURCHASE' | 'SUPPLIER_PAYMENT' | 'REFUND';
  relatedId: string; // saleId | customerId | purchaseId | returnId
  relatedNumber?: string;
  customerId?: string;
  customerName?: string;
  supplierId?: string;
  supplierName?: string;
  amount: number; // Always positive; transactionType indicates direction
  method: PaymentMethod;
  employeeId: string;
  employeeName: string;
  notes?: string;
  date: string; // YYYY-MM-DD
}

export interface Customer extends BaseEntity {
  name: string;
  phone: string;
  address: string;
  notes: string;
  totalSpent: number;
  totalDebt: number;
  purchaseCount: number;
}

export interface Expense extends BaseEntity {
  description: string;
  amount: number;
  category: ExpenseCategory;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  employeeId: string;
  employeeName: string;
  receiptImageUrl?: string;
  isReversal?: boolean;
  reversedExpenseId?: string;
}

export interface StockMovement extends BaseEntity {
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: SizeOption;
  color: string;
  type: StockMovementType;
  quantityDelta: number; // negative for sale/damage, positive for return/purchase
  previousQuantity: number;
  newQuantity: number;
  relatedId?: string;
  relatedNumber?: string;
  reason: string;
  employeeId: string;
  employeeName: string;
}

export interface ReturnItem {
  saleItemId: string;
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: SizeOption;
  color: string;
  quantity: number;
  unitSellingPrice: number;
  unitPurchasePrice: number;
  refundAmount: number;
  costReversal: number;
  restock: boolean;
}

export interface SaleReturn extends BaseEntity {
  returnNumber: string;
  saleId: string;
  invoiceNumber: string;
  customerId?: string;
  customerName: string;
  items: ReturnItem[];
  refundAmount: number;
  costReversal: number;
  profitAdjustment: number;
  refundMethod: PaymentMethod;
  debtReduction: number;
  reason: string;
  employeeId: string;
  employeeName: string;
}

export interface DeliveryOrderItem {
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: SizeOption;
  color: string;
  colorHex: string;
  quantity: number;
  unitPurchasePrice: number;
  unitSellingPrice: number;
  lineTotal: number;
  lineCost: number;
}

export interface DeliveryOrder extends BaseEntity {
  orderNumber: string;
  status: DeliveryStatus;
  customerName: string;
  customerPhone: string;
  wilayaCode: number; // 1..69
  wilayaNameAr: string;
  wilayaNameFr: string;
  communeId: number;
  communeNameAr: string;
  communeNameFr: string;
  address?: string;
  deliveryCompany?: string;
  trackingCode?: string;
  notes?: string;
  parcelContent?: string; // Free-text parcel description written manually by user
  items: DeliveryOrderItem[];
  subtotal: number;
  discountAmount: number;
  productTotal: number; // Revenue once DELIVERED (subtotal - discountAmount)
  deliveryFee: number; // Shipping fee collected by courier (kept separate from product revenue)
  totalCod: number; // productTotal + deliveryFee
  totalCost: number; // COGS of dispatched items
  totalQuantity: number;
  employeeId: string;
  employeeName: string;
  sentAt: string;
  deliveredAt?: string;
  returnedAt?: string;
  returnReason?: string;
  restocked?: boolean;
  saleId?: string;
  invoiceNumber?: string;
  paymentMethod?: PaymentMethod;
}

export interface AuditLog extends BaseEntity {
  employeeId: string;
  employeeName: string;
  employeeRole: UserRole;
  action:
    | 'PRODUCT_CREATED'
    | 'PRODUCT_UPDATED'
    | 'PRODUCT_DELETED'
    | 'STOCK_ADJUSTED'
    | 'SALE_COMPLETED'
    | 'SALE_REVERSED'
    | 'RETURN_PROCESSED'
    | 'DELIVERY_CREATED'
    | 'DELIVERY_UPDATED'
    | 'DELIVERY_DELIVERED'
    | 'DELIVERY_RETURNED'
    | 'DELIVERY_CANCELLED'
    | 'EXPENSE_CREATED'
    | 'EXPENSE_REVERSED'
    | 'CUSTOMER_PAYMENT'
    | 'CUSTOMER_CREATED'
    | 'CUSTOMER_DELETED'
    | 'PURCHASE_CREATED'
    | 'PURCHASE_RECEIVED'
    | 'SUPPLIER_CREATED'
    | 'SUPPLIER_UPDATED'
    | 'SUPPLIER_ARCHIVED'
    | 'SUPPLIER_DELETED'
    | 'SUPPLIER_PAYMENT'
    | 'EMPLOYEE_UPDATED'
    | 'SETTINGS_UPDATED'
    | 'LOGIN'
    | 'LOGOUT'
    | 'BACKUP_EXPORTED'
    | 'BACKUP_RESTORED'
    | 'DEMO_DATA_LOADED';
  entityType: string;
  relatedId: string;
  details: string;
}

export interface StoreSettings extends BaseEntity {
  storeName: string;
  storeSubtitle: string;
  storeLogoUrl?: string;
  address: string;
  phone: string;
  currency: string; // 'DZD'
  language: Language;
  theme: ThemeMode;
  receiptFooterAr: string;
  receiptFooterFr: string;
  receiptFormat: '80MM' | 'A4';
  showLogoOnReceipt: boolean;
  defaultLowStockThreshold: number;
  allowNegativeStock: boolean;
  autoSyncEnabled: boolean;
  syncIntervalSeconds: number;
  isDemoMode: boolean;
  ownerInitialized: boolean;
}

export interface SyncQueueItem {
  id: string; // unique operation ID (idempotency key)
  collection: string;
  docId: string;
  operation: 'CREATE' | 'UPDATE' | 'DELETE';
  payload: Record<string, unknown>;
  createdAt: string;
  deviceId: string;
  employeeId: string;
  attempts: number;
  lastAttemptAt?: string;
  lastError?: string;
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED';
  baseVersion?: number;
}

export interface SyncMeta {
  id: string; // 'global'
  lastSyncAt: string | null;
  lastSuccessfulPullAt: string | null;
  lastError: string | null;
  deviceId: string;
  conflictCount: number;
  stockSnapshotAt: string | null;
}

export interface SyncConflict {
  id: string;
  collection: string;
  docId: string;
  field: string;
  localValue: unknown;
  remoteValue: unknown;
  detectedAt: string;
  resolved: boolean;
  resolution?: 'KEEP_LOCAL' | 'KEEP_REMOTE' | 'MERGED';
  description: string;
}

export interface CartItem {
  variantId: string;
  productId: string;
  productName: string;
  sku: string;
  size: SizeOption;
  color: string;
  colorHex: string;
  availableStock: number;
  unitPurchasePrice: number;
  unitSellingPrice: number;
  quantity: number;
  imageUrl?: string;
}

export interface FinancialSummary {
  totalRevenue: number;
  grossSales: number;
  totalDiscounts: number;
  totalReturns: number;
  costOfGoodsSold: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpenses: number;
  netOperatingResult: number;
  cashReceived: number;
  customerReceivables: number;
  supplierPayables: number;
  salesCount: number;
  unitsSold: number;
  inventoryValuationCost: number;
  inventoryValuationRetail: number;
  lowStockCount: number;
  totalProducts: number;
  totalVariants: number;
}
