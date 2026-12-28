import Dexie, { type Table } from 'dexie';
import type {
  AuditLog,
  Category,
  Customer,
  DeliveryOrder,
  Employee,
  Expense,
  Payment,
  Product,
  ProductVariant,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  SaleReturn,
  StockMovement,
  StoreSettings,
  Supplier,
  SyncConflict,
  SyncMeta,
  SyncQueueItem,
  UserAccount,
} from '@/types';

const V1_STORES = {
  users: 'id, email, role, active, syncStatus',
  employees: 'id, email, role, active, syncStatus, authUid',
  products: 'id, name, code, barcode, categoryId, supplierId, active, syncStatus, updatedAt',
  productVariants: 'id, productId, sku, barcode, size, color, quantity, active, syncStatus',
  categories: 'id, nameAr, nameFr, sortOrder, syncStatus',
  suppliers: 'id, name, phone, totalDebt, syncStatus',
  purchases: 'id, purchaseNumber, supplierId, status, createdAt, syncStatus',
  purchaseItems: 'id, purchaseId, productId, variantId, syncStatus',
  sales: 'id, invoiceNumber, customerId, employeeId, status, createdAt, syncStatus, madeOffline',
  saleItems: 'id, saleId, productId, variantId, createdAt, syncStatus',
  payments: 'id, transactionType, relatedId, customerId, supplierId, employeeId, date, createdAt, syncStatus',
  customers: 'id, name, phone, totalDebt, syncStatus',
  expenses: 'id, category, date, employeeId, createdAt, syncStatus, isReversal',
  stockMovements: 'id, productId, variantId, type, relatedId, createdAt, syncStatus',
  returns: 'id, returnNumber, saleId, customerId, createdAt, syncStatus',
  auditLogs: 'id, employeeId, action, entityType, relatedId, createdAt, syncStatus',
  settings: 'id, syncStatus',
  syncQueue: 'id, collection, docId, status, createdAt, deviceId',
  syncMeta: 'id',
  syncConflicts: 'id, collection, docId, resolved, detectedAt',
};

export class ChicCollectionDB extends Dexie {
  users!: Table<UserAccount, string>;
  employees!: Table<Employee, string>;
  products!: Table<Product, string>;
  productVariants!: Table<ProductVariant, string>;
  categories!: Table<Category, string>;
  suppliers!: Table<Supplier, string>;
  purchases!: Table<Purchase, string>;
  purchaseItems!: Table<PurchaseItem, string>;
  sales!: Table<Sale, string>;
  saleItems!: Table<SaleItem, string>;
  payments!: Table<Payment, string>;
  customers!: Table<Customer, string>;
  deliveryOrders!: Table<DeliveryOrder, string>;
  expenses!: Table<Expense, string>;
  stockMovements!: Table<StockMovement, string>;
  returns!: Table<SaleReturn, string>;
  auditLogs!: Table<AuditLog, string>;
  settings!: Table<StoreSettings, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  syncMeta!: Table<SyncMeta, string>;
  syncConflicts!: Table<SyncConflict, string>;

  constructor() {
    super('ChicCollectionDB');
    this.version(1).stores(V1_STORES);
    this.version(2).stores({
      ...V1_STORES,
      deliveryOrders: 'id, orderNumber, status, wilayaCode, communeId, customerPhone, saleId, employeeId, createdAt, syncStatus',
    });
  }
}

export const db = new ChicCollectionDB();

export const DOMAIN_TABLES = [
  'users',
  'employees',
  'products',
  'productVariants',
  'categories',
  'suppliers',
  'purchases',
  'purchaseItems',
  'sales',
  'saleItems',
  'payments',
  'customers',
  'deliveryOrders',
  'expenses',
  'stockMovements',
  'returns',
  'auditLogs',
  'settings',
] as const;

export type DomainTableName = (typeof DOMAIN_TABLES)[number];

export function getTable(name: DomainTableName): Table<any, string> {
  return db[name] as Table<any, string>;
}
