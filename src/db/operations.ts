import { db, DOMAIN_TABLES, getTable } from './schema';
import { syncEngine } from './syncEngine';
import {
  generateBarcode,
  generateDeliveryNumber,
  generateId,
  generateInvoiceNumber,
  generatePurchaseNumber,
  generateReturnNumber,
  generateSku,
  getDeviceId,
} from '@/lib/ids';
import { addMoney, calcDiscount, mulMoney, roundMoney, subMoney } from '@/lib/money';
import { hasPermission } from '@/lib/permissions';
import { dateOnly, todayISO } from '@/lib/utils';
import type {
  AuditLog,
  CartItem,
  Category,
  Customer,
  DeliveryOrder,
  DeliveryOrderItem,
  Employee,
  Expense,
  ExpenseCategory,
  FinancialSummary,
  Payment,
  PaymentEntry,
  PaymentMethod,
  Product,
  ProductVariant,
  Purchase,
  PurchaseItem,
  ReturnItem,
  Sale,
  SaleItem,
  SaleReturn,
  SizeOption,
  StockMovement,
  StoreSettings,
  Supplier,
  UserRole,
} from '@/types';

export interface Actor {
  id: string;
  name: string;
  role: UserRole;
  maxDiscountPct?: number;
}

function nowISO(): string {
  return new Date().toISOString();
}

function baseMeta(actor: Actor) {
  const ts = nowISO();
  return {
    id: generateId(),
    createdAt: ts,
    updatedAt: ts,
    userId: actor.id,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending' as const,
  };
}

export async function logAudit(
  actor: Actor,
  action: AuditLog['action'],
  entityType: string,
  relatedId: string,
  details: string
): Promise<AuditLog> {
  const log: AuditLog = {
    ...baseMeta(actor),
    employeeId: actor.id,
    employeeName: actor.name,
    employeeRole: actor.role,
    action,
    entityType,
    relatedId,
    details,
  };
  await db.auditLogs.put(log);
  await syncEngine.enqueue('auditLogs', log.id, 'CREATE', log as any, actor.id);
  return log;
}

// ─── Settings & Initialization ───────────────────────────────────────────────

export async function getOrCreateSettings(): Promise<StoreSettings> {
  const existing = await db.settings.get('store');
  if (existing) return existing;
  const ts = nowISO();
  const defaults: StoreSettings = {
    id: 'store',
    createdAt: ts,
    updatedAt: ts,
    userId: 'system',
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    storeName: "D'alli luxe",
    storeSubtitle: 'بوتيك الأزياء النسائية',
    address: 'الجزائر العاصمة',
    phone: '',
    currency: 'DZD',
    language: 'ar',
    theme: 'light',
    receiptFooterAr: "شكراً لتسوقكم من D'alli luxe — نرحب بكم دائماً",
    receiptFooterFr: "Merci pour votre visite chez D'alli luxe",
    receiptFormat: '80MM',
    showLogoOnReceipt: true,
    defaultLowStockThreshold: 2,
    allowNegativeStock: false,
    autoSyncEnabled: true,
    syncIntervalSeconds: 30,
    isDemoMode: false,
    ownerInitialized: false,
  };
  await db.settings.put(defaults);
  return defaults;
}

export async function updateSettings(
  actor: Actor,
  patch: Partial<StoreSettings>
): Promise<StoreSettings> {
  const current = await getOrCreateSettings();
  const updated: StoreSettings = {
    ...current,
    ...patch,
    id: 'store',
    updatedAt: nowISO(),
    userId: actor.id,
    version: current.version + 1,
    syncStatus: 'pending',
  };
  await db.settings.put(updated);
  await syncEngine.enqueue('settings', 'store', 'UPDATE', updated as any, actor.id, current.version);
  await logAudit(actor, 'SETTINGS_UPDATED', 'settings', 'store', 'تحديث إعدادات المتجر');
  return updated;
}

export async function initializeOwnerAccount(input: {
  storeName: string;
  ownerName: string;
  email: string;
  phone: string;
  authUid?: string;
}): Promise<{ employee: Employee; settings: StoreSettings }> {
  const ts = nowISO();
  const empId = input.authUid || generateId();
  const employee: Employee = {
    id: empId,
    authUid: input.authUid,
    createdAt: ts,
    updatedAt: ts,
    userId: empId,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    name: input.ownerName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    role: 'OWNER',
    active: true,
    maxDiscountPct: 100,
  };

  await db.employees.put(employee);
  await db.users.put({
    id: empId,
    createdAt: ts,
    updatedAt: ts,
    userId: empId,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    email: employee.email,
    displayName: employee.name,
    role: 'OWNER',
    active: true,
    lastLoginAt: ts,
  });

  // Seed default fashion categories
  const existingCats = await db.categories.count();
  if (existingCats === 0) {
    const defaultCats: Array<[string, string]> = [
      ['فساتين', 'Robes'],
      ['عبايات وعباءات', 'Abayas'],
      ['أطقم وتايور', 'Ensembles'],
      ['قمصان وبلوزات', 'Chemises & Blouses'],
      ['سراويل وتنانير', 'Pantalons & Jupes'],
      ['معاطف وجاكيتات', 'Manteaux & Vestes'],
      ['إكسسوارات وحقائب', 'Accessoires & Sacs'],
    ];
    for (let i = 0; i < defaultCats.length; i++) {
      const cat: Category = {
        id: generateId(),
        createdAt: ts,
        updatedAt: ts,
        userId: empId,
        deviceId: getDeviceId(),
        version: 1,
        syncStatus: 'pending',
        nameAr: defaultCats[i][0],
        nameFr: defaultCats[i][1],
        sortOrder: i + 1,
      };
      await db.categories.put(cat);
    }
  }

  const current = await getOrCreateSettings();
  const settings: StoreSettings = {
    ...current,
    storeName: input.storeName.trim() || "D'alli luxe",
    phone: input.phone.trim(),
    ownerInitialized: true,
    updatedAt: ts,
    userId: empId,
    version: current.version + 1,
  };
  await db.settings.put(settings);

  const actor: Actor = { id: empId, name: employee.name, role: 'OWNER', maxDiscountPct: 100 };
  await syncEngine.enqueue('employees', empId, 'CREATE', employee as any, empId);
  await logAudit(actor, 'LOGIN', 'employee', empId, `تأسيس حساب المالك: ${employee.name}`);
  return { employee, settings };
}

export async function createOrUpdateEmployee(
  actor: Actor,
  data: {
    id?: string;
    name: string;
    email: string;
    phone: string;
    role: UserRole;
    active: boolean;
    maxDiscountPct: number;
  }
): Promise<Employee> {
  if (!hasPermission(actor.role, 'employees:manage')) {
    throw new Error('UNAUTHORIZED');
  }
  const existing = data.id ? await db.employees.get(data.id) : undefined;
  const emp: Employee = existing
    ? {
        ...existing,
        name: data.name.trim(),
        email: data.email.trim().toLowerCase(),
        phone: data.phone.trim(),
        role: data.role,
        active: data.active,
        maxDiscountPct: data.maxDiscountPct,
        updatedAt: nowISO(),
        userId: actor.id,
        version: existing.version + 1,
        syncStatus: 'pending',
      }
    : {
        ...baseMeta(actor),
        name: data.name.trim(),
        email: data.email.trim().toLowerCase(),
        phone: data.phone.trim(),
        role: data.role,
        active: data.active,
        maxDiscountPct: data.maxDiscountPct,
      };

  await db.employees.put(emp);
  await syncEngine.enqueue(
    'employees',
    emp.id,
    existing ? 'UPDATE' : 'CREATE',
    emp as any,
    actor.id,
    existing?.version
  );
  await logAudit(
    actor,
    'EMPLOYEE_UPDATED',
    'employee',
    emp.id,
    `${existing ? 'تحديث' : 'إضافة'} موظف: ${emp.name} (${emp.role})`
  );
  return emp;
}

// ─── Categories ──────────────────────────────────────────────────────────────

export async function saveCategory(
  actor: Actor,
  data: { id?: string; nameAr: string; nameFr?: string; sortOrder?: number }
): Promise<Category> {
  if (!hasPermission(actor.role, 'products:manage')) throw new Error('UNAUTHORIZED');
  const cleanAr = data.nameAr.trim();
  const cleanFr = (data.nameFr ?? '').trim() || cleanAr;
  if (!cleanAr) throw new Error('CATEGORY_NAME_REQUIRED');

  const existing = data.id ? await db.categories.get(data.id) : undefined;
  const cat: Category = existing
    ? {
        ...existing,
        nameAr: cleanAr,
        nameFr: cleanFr,
        sortOrder: data.sortOrder ?? existing.sortOrder,
        updatedAt: nowISO(),
        userId: actor.id,
        version: existing.version + 1,
        syncStatus: 'pending',
      }
    : {
        ...baseMeta(actor),
        nameAr: cleanAr,
        nameFr: cleanFr,
        sortOrder: data.sortOrder ?? (await db.categories.count()) + 1,
      };
  await db.categories.put(cat);
  await syncEngine.enqueue(
    'categories',
    cat.id,
    existing ? 'UPDATE' : 'CREATE',
    cat as any,
    actor.id,
    existing?.version
  );
  return cat;
}

export async function deleteCategory(actor: Actor, categoryId: string): Promise<void> {
  if (!hasPermission(actor.role, 'products:delete')) throw new Error('UNAUTHORIZED');
  const existing = await db.categories.get(categoryId);
  if (!existing) return;

  const usedCount = await db.products
    .filter((p) => p.categoryId === categoryId && !p.deleted)
    .count();
  if (usedCount > 0) {
    throw new Error('CATEGORY_IN_USE');
  }

  await db.categories.delete(categoryId);
  await syncEngine.enqueue('categories', categoryId, 'DELETE', { id: categoryId }, actor.id, existing.version);
}

// ─── Products & Variants ─────────────────────────────────────────────────────

export interface VariantInput {
  id?: string;
  size: SizeOption;
  color: string;
  colorHex: string;
  quantity: number;
  sku?: string;
  barcode?: string;
  lowStockThreshold?: number;
}

export interface ProductInput {
  id?: string;
  name: string;
  code: string;
  barcode?: string;
  categoryId: string;
  categoryName: string;
  purchasePrice: number;
  sellingPrice: number;
  description: string;
  supplierId?: string;
  supplierName?: string;
  imageUrl?: string;
  variants: VariantInput[];
}

export async function saveProductWithVariants(
  actor: Actor,
  input: ProductInput
): Promise<{ product: Product; variants: ProductVariant[] }> {
  if (!hasPermission(actor.role, 'products:manage')) {
    throw new Error('UNAUTHORIZED');
  }
  const settings = await getOrCreateSettings();
  const isEdit = Boolean(input.id && (await db.products.get(input.id)));
  const existingProduct = isEdit && input.id ? await db.products.get(input.id) : undefined;

  const product: Product = existingProduct
    ? {
        ...existingProduct,
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        barcode: input.barcode?.trim() || existingProduct.barcode || generateBarcode(),
        categoryId: input.categoryId,
        categoryName: input.categoryName,
        purchasePrice: roundMoney(input.purchasePrice),
        sellingPrice: roundMoney(input.sellingPrice),
        description: input.description.trim(),
        supplierId: input.supplierId,
        supplierName: input.supplierName,
        imageUrl: input.imageUrl ?? existingProduct.imageUrl,
        updatedAt: nowISO(),
        userId: actor.id,
        version: existingProduct.version + 1,
        syncStatus: 'pending',
      }
    : {
        ...baseMeta(actor),
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        barcode: input.barcode?.trim() || generateBarcode(),
        categoryId: input.categoryId,
        categoryName: input.categoryName,
        purchasePrice: roundMoney(input.purchasePrice),
        sellingPrice: roundMoney(input.sellingPrice),
        description: input.description.trim(),
        supplierId: input.supplierId,
        supplierName: input.supplierName,
        imageUrl: input.imageUrl,
        active: true,
      };

  const savedVariants: ProductVariant[] = [];
  const pendingMovements: StockMovement[] = [];

  await db.transaction(
    'rw',
    [db.products, db.productVariants, db.stockMovements],
    async () => {
      await db.products.put(product);

      const existingVariants = await db.productVariants
        .where('productId')
        .equals(product.id)
        .toArray();
      const keptIds = new Set<string>();

      for (const v of input.variants) {
        const old = v.id ? existingVariants.find((ev) => ev.id === v.id) : undefined;
        const variant: ProductVariant = old
          ? {
              ...old,
              productName: product.name,
              sku: v.sku?.trim() || old.sku,
              barcode: v.barcode?.trim() || old.barcode,
              size: v.size,
              color: v.color.trim(),
              colorHex: v.colorHex || '#171717',
              quantity: Math.floor(v.quantity),
              lowStockThreshold: v.lowStockThreshold ?? old.lowStockThreshold,
              updatedAt: nowISO(),
              userId: actor.id,
              version: old.version + 1,
              syncStatus: 'pending',
            }
          : {
              ...baseMeta(actor),
              productId: product.id,
              productName: product.name,
              sku: v.sku?.trim() || generateSku(product.code, v.color, v.size),
              barcode: v.barcode?.trim() || generateBarcode(),
              size: v.size,
              color: v.color.trim(),
              colorHex: v.colorHex || '#171717',
              quantity: Math.floor(v.quantity),
              lowStockThreshold: v.lowStockThreshold ?? settings.defaultLowStockThreshold,
              active: true,
            };

        await db.productVariants.put(variant);
        savedVariants.push(variant);
        keptIds.add(variant.id);

        if (!old && variant.quantity !== 0) {
          pendingMovements.push({
            ...baseMeta(actor),
            productId: product.id,
            productName: product.name,
            variantId: variant.id,
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            type: 'INITIAL_STOCK',
            quantityDelta: variant.quantity,
            previousQuantity: 0,
            newQuantity: variant.quantity,
            relatedId: product.id,
            reason: 'مخزون افتتاحي للمنتج',
            employeeId: actor.id,
            employeeName: actor.name,
          });
        } else if (old && variant.quantity !== old.quantity) {
          pendingMovements.push({
            ...baseMeta(actor),
            productId: product.id,
            productName: product.name,
            variantId: variant.id,
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            type: 'ADJUSTMENT',
            quantityDelta: variant.quantity - old.quantity,
            previousQuantity: old.quantity,
            newQuantity: variant.quantity,
            relatedId: product.id,
            reason: 'تعديل من بطاقة المنتج',
            employeeId: actor.id,
            employeeName: actor.name,
          });
        }
      }

      // Soft-deactivate removed variants to keep historical sales intact
      for (const old of existingVariants) {
        if (!keptIds.has(old.id)) {
          await db.productVariants.update(old.id, {
            active: false,
            updatedAt: nowISO(),
            syncStatus: 'pending',
          });
        }
      }

      if (pendingMovements.length > 0) {
        await db.stockMovements.bulkPut(pendingMovements);
      }
    }
  );

  await syncEngine.enqueue(
    'products',
    product.id,
    isEdit ? 'UPDATE' : 'CREATE',
    product as any,
    actor.id,
    existingProduct?.version
  );
  for (const v of savedVariants) {
    await syncEngine.enqueue('productVariants', v.id, isEdit ? 'UPDATE' : 'CREATE', v as any, actor.id, v.version - 1);
  }
  for (const m of pendingMovements) {
    await syncEngine.enqueue('stockMovements', m.id, 'CREATE', m as any, actor.id);
  }
  await logAudit(
    actor,
    isEdit ? 'PRODUCT_UPDATED' : 'PRODUCT_CREATED',
    'product',
    product.id,
    `${isEdit ? 'تعديل' : 'إضافة'} المنتج: ${product.name} (${savedVariants.length} متغيرات)`
  );

  return { product, variants: savedVariants };
}

export async function deleteProduct(actor: Actor, productId: string): Promise<void> {
  if (!hasPermission(actor.role, 'products:delete')) {
    throw new Error('UNAUTHORIZED');
  }
  const product = await db.products.get(productId);
  if (!product) return;

  const ts = nowISO();
  await db.transaction('rw', [db.products, db.productVariants], async () => {
    await db.products.update(productId, { active: false, deleted: true, updatedAt: ts, syncStatus: 'pending' });
    const vars = await db.productVariants.where('productId').equals(productId).toArray();
    for (const v of vars) {
      await db.productVariants.update(v.id, { active: false, deleted: true, updatedAt: ts, syncStatus: 'pending' });
    }
  });

  await syncEngine.enqueue('products', productId, 'UPDATE', { ...product, active: false, deleted: true }, actor.id, product.version);
  await logAudit(actor, 'PRODUCT_DELETED', 'product', productId, `حذف المنتج (أرشفة): ${product.name}`);
}

export async function adjustVariantStock(
  actor: Actor,
  variantId: string,
  newQuantity: number,
  reason: string,
  type: StockMovement['type'] = 'ADJUSTMENT'
): Promise<ProductVariant> {
  if (!hasPermission(actor.role, 'inventory:adjust')) {
    throw new Error('UNAUTHORIZED');
  }
  const variant = await db.productVariants.get(variantId);
  if (!variant) throw new Error('VARIANT_NOT_FOUND');

  const safeNew = Math.floor(newQuantity);
  const delta = safeNew - variant.quantity;
  const updated: ProductVariant = {
    ...variant,
    quantity: safeNew,
    updatedAt: nowISO(),
    userId: actor.id,
    version: variant.version + 1,
    syncStatus: 'pending',
  };

  const movement: StockMovement = {
    ...baseMeta(actor),
    productId: variant.productId,
    productName: variant.productName,
    variantId: variant.id,
    sku: variant.sku,
    size: variant.size,
    color: variant.color,
    type,
    quantityDelta: delta,
    previousQuantity: variant.quantity,
    newQuantity: safeNew,
    reason: reason.trim() || 'تعديل مخزون يدوي',
    employeeId: actor.id,
    employeeName: actor.name,
  };

  await db.transaction('rw', [db.productVariants, db.stockMovements], async () => {
    await db.productVariants.put(updated);
    await db.stockMovements.put(movement);
  });

  await syncEngine.enqueue('productVariants', updated.id, 'UPDATE', updated as any, actor.id, variant.version);
  await syncEngine.enqueue('stockMovements', movement.id, 'CREATE', movement as any, actor.id);
  await logAudit(
    actor,
    'STOCK_ADJUSTED',
    'productVariant',
    variant.id,
    `${variant.productName} (${variant.color}/${variant.size}): ${variant.quantity} → ${safeNew} (${movement.reason})`
  );

  return updated;
}

// ─── Sales / POS Checkout ────────────────────────────────────────────────────

export interface CompleteSaleInput {
  cart: CartItem[];
  discountPct?: number;
  discountAmount?: number;
  customerId?: string;
  customerName?: string;
  payments: PaymentEntry[];
  notes?: string;
  allowNegativeOverride?: boolean;
}

export async function completeSale(
  actor: Actor,
  input: CompleteSaleInput
): Promise<{ sale: Sale; items: SaleItem[]; payments: Payment[] }> {
  if (!hasPermission(actor.role, 'pos:sell')) throw new Error('UNAUTHORIZED');
  if (input.cart.length === 0) throw new Error('EMPTY_CART');

  const settings = await getOrCreateSettings();
  const canNegative =
    input.allowNegativeOverride ||
    (actor.role === 'OWNER' && settings.allowNegativeStock);

  // Validate discount cap per role
  const subtotal = input.cart.reduce(
    (sum, item) => addMoney(sum, mulMoney(item.unitSellingPrice, item.quantity)),
    0
  );
  let discountAmount = 0;
  let discountPct = 0;
  if (input.discountAmount && input.discountAmount > 0) {
    discountAmount = Math.min(subtotal, roundMoney(input.discountAmount));
    discountPct = subtotal > 0 ? roundMoney((discountAmount / subtotal) * 100) : 0;
  } else if (input.discountPct && input.discountPct > 0) {
    discountPct = Math.min(100, Math.max(0, input.discountPct));
    discountAmount = calcDiscount(subtotal, discountPct);
  }

  const maxDiscount = actor.maxDiscountPct ?? (actor.role === 'OWNER' ? 100 : actor.role === 'MANAGER' ? 30 : 10);
  if (actor.role !== 'OWNER' && discountPct > maxDiscount + 0.01) {
    throw new Error('DISCOUNT_LIMIT_EXCEEDED');
  }

  const total = Math.max(0, subMoney(subtotal, discountAmount));
  const rawPaid = input.payments
    .filter((p) => p.method !== 'CREDIT')
    .reduce((sum, p) => addMoney(sum, Math.max(0, p.amount)), 0);
  const paidAmount = Math.min(total, roundMoney(rawPaid));
  const remainingAmount = Math.max(0, subMoney(total, paidAmount));

  if (remainingAmount > 0 && !input.customerId) {
    throw new Error('CUSTOMER_REQUIRED_FOR_DEBT');
  }

  const invoiceNumber = generateInvoiceNumber();
  const ts = nowISO();
  const saleId = generateId();
  const meta = await db.syncMeta.get('global');
  const madeOffline = !syncEngine.isOnline();

  const saleItems: SaleItem[] = [];
  const stockMovements: StockMovement[] = [];
  const updatedVariants: ProductVariant[] = [];
  let totalCost = 0;
  let totalQty = 0;

  await db.transaction(
    'rw',
    [db.sales, db.saleItems, db.productVariants, db.stockMovements, db.payments, db.customers],
    async () => {
      // 1. Validate and deduct exact variant stock
      for (const cartItem of input.cart) {
        const variant = await db.productVariants.get(cartItem.variantId);
        if (!variant) {
          throw new Error(`VARIANT_NOT_FOUND:${cartItem.sku}`);
        }
        const qty = Math.floor(cartItem.quantity);
        if (qty <= 0) continue;

        if (!canNegative && variant.quantity < qty) {
          throw new Error(`INSUFFICIENT_STOCK:${variant.productName} (${variant.color} / ${variant.size})`);
        }

        const prevQty = variant.quantity;
        const nextQty = prevQty - qty;
        const updatedVar: ProductVariant = {
          ...variant,
          quantity: nextQty,
          updatedAt: ts,
          userId: actor.id,
          version: variant.version + 1,
          syncStatus: 'pending',
        };
        await db.productVariants.put(updatedVar);
        updatedVariants.push(updatedVar);

        const lineTotal = mulMoney(cartItem.unitSellingPrice, qty);
        const lineCost = mulMoney(cartItem.unitPurchasePrice, qty);
        const lineProfit = subMoney(lineTotal, lineCost);
        totalCost = addMoney(totalCost, lineCost);
        totalQty += qty;

        const saleItem: SaleItem = {
          id: generateId(),
          createdAt: ts,
          updatedAt: ts,
          userId: actor.id,
          deviceId: getDeviceId(),
          version: 1,
          syncStatus: 'pending',
          saleId,
          invoiceNumber,
          productId: cartItem.productId,
          productName: cartItem.productName,
          variantId: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          colorHex: variant.colorHex,
          quantity: qty,
          returnedQuantity: 0,
          unitPurchasePrice: roundMoney(cartItem.unitPurchasePrice),
          unitSellingPrice: roundMoney(cartItem.unitSellingPrice),
          lineTotal,
          lineCost,
          lineProfit,
        };
        await db.saleItems.put(saleItem);
        saleItems.push(saleItem);

        const movement: StockMovement = {
          id: generateId(),
          createdAt: ts,
          updatedAt: ts,
          userId: actor.id,
          deviceId: getDeviceId(),
          version: 1,
          syncStatus: 'pending',
          productId: cartItem.productId,
          productName: cartItem.productName,
          variantId: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          type: 'SALE',
          quantityDelta: -qty,
          previousQuantity: prevQty,
          newQuantity: nextQty,
          relatedId: saleId,
          relatedNumber: invoiceNumber,
          reason: `بيع فاتورة ${invoiceNumber}`,
          employeeId: actor.id,
          employeeName: actor.name,
        };
        await db.stockMovements.put(movement);
        stockMovements.push(movement);
      }

      // 2. Compute exact gross profit (Net sales after discount - COGS)
      const grossProfit = subMoney(total, totalCost);
      const status: Sale['status'] =
        remainingAmount === 0 ? 'COMPLETED' : paidAmount > 0 ? 'PARTIAL' : 'DEBT';
      const activeMethods = input.payments.filter((p) => p.amount > 0 && p.method !== 'CREDIT');
      const primaryMethod: PaymentMethod =
        activeMethods.length > 0 ? activeMethods[0].method : 'CREDIT';

      const sale: Sale = {
        id: saleId,
        createdAt: ts,
        updatedAt: ts,
        userId: actor.id,
        deviceId: getDeviceId(),
        version: 1,
        syncStatus: 'pending',
        invoiceNumber,
        customerId: input.customerId,
        customerName: input.customerName?.trim() || 'زبونة عابرة',
        employeeId: actor.id,
        employeeName: actor.name,
        subtotal,
        discountAmount,
        discountPct,
        total,
        costOfGoodsSold: totalCost,
        grossProfit,
        paidAmount,
        remainingAmount,
        paymentMethods: input.payments.filter((p) => p.amount > 0),
        primaryPaymentMethod: primaryMethod,
        status,
        returnedAmount: 0,
        totalQuantity: totalQty,
        itemsSummary: saleItems
          .map((i) => `${i.productName} (${i.color}/${i.size}) ×${i.quantity}`)
          .join('، '),
        notes: input.notes,
        originalStockTimestamp: meta?.stockSnapshotAt || ts,
        madeOffline,
      };
      await db.sales.put(sale);

      // 3. Register actual received payments (capped at total to exclude change)
      let remainingToAllocate = paidAmount;
      const recordedPayments: Payment[] = [];
      for (const pe of activeMethods) {
        if (remainingToAllocate <= 0) break;
        const allocate = Math.min(remainingToAllocate, roundMoney(pe.amount));
        if (allocate <= 0) continue;
        remainingToAllocate = subMoney(remainingToAllocate, allocate);

        const payment: Payment = {
          id: generateId(),
          createdAt: ts,
          updatedAt: ts,
          userId: actor.id,
          deviceId: getDeviceId(),
          version: 1,
          syncStatus: 'pending',
          transactionType: 'SALE',
          relatedId: saleId,
          relatedNumber: invoiceNumber,
          customerId: input.customerId,
          customerName: sale.customerName,
          amount: allocate,
          method: pe.method,
          employeeId: actor.id,
          employeeName: actor.name,
          date: todayISO(),
          notes: pe.reference || `دفعة فاتورة ${invoiceNumber}`,
        };
        await db.payments.put(payment);
        recordedPayments.push(payment);
      }

      // 4. Update customer stats & debt
      if (input.customerId) {
        const customer = await db.customers.get(input.customerId);
        if (customer) {
          await db.customers.update(customer.id, {
            totalSpent: addMoney(customer.totalSpent, total),
            totalDebt: addMoney(customer.totalDebt, remainingAmount),
            purchaseCount: customer.purchaseCount + 1,
            updatedAt: ts,
            version: customer.version + 1,
            syncStatus: 'pending',
          });
        }
      }

      // Queue sync operations outside? No, store locally in queue right after tx commits
      (sale as any)._recordedPayments = recordedPayments;
    }
  );

  const sale = (await db.sales.get(saleId))!;
  const recordedPayments = await db.payments.where('relatedId').equals(saleId).toArray();

  // Enqueue idempotent sync operations
  await syncEngine.enqueue('sales', sale.id, 'CREATE', sale as any, actor.id);
  for (const item of saleItems) {
    await syncEngine.enqueue('saleItems', item.id, 'CREATE', item as any, actor.id);
  }
  for (const v of updatedVariants) {
    await syncEngine.enqueue('productVariants', v.id, 'UPDATE', v as any, actor.id, v.version - 1);
  }
  for (const m of stockMovements) {
    await syncEngine.enqueue('stockMovements', m.id, 'CREATE', m as any, actor.id);
  }
  for (const p of recordedPayments) {
    await syncEngine.enqueue('payments', p.id, 'CREATE', p as any, actor.id);
  }
  if (input.customerId) {
    const c = await db.customers.get(input.customerId);
    if (c) await syncEngine.enqueue('customers', c.id, 'UPDATE', c as any, actor.id, c.version - 1);
  }

  await logAudit(
    actor,
    'SALE_COMPLETED',
    'sale',
    sale.id,
    `فاتورة ${sale.invoiceNumber} — الإجمالي: ${sale.total} دج، المدفوع: ${sale.paidAmount} دج${sale.madeOffline ? ' (دون إنترنت)' : ''}`
  );

  return { sale, items: saleItems, payments: recordedPayments };
}

// ─── Additional Debt Payment on Sale or Customer ────────────────────────────

export async function recordCustomerPayment(
  actor: Actor,
  input: {
    customerId: string;
    saleId?: string;
    amount: number;
    method: PaymentMethod;
    notes?: string;
  }
): Promise<Payment> {
  if (!hasPermission(actor.role, 'customers:collect_payment')) throw new Error('UNAUTHORIZED');
  const amount = roundMoney(input.amount);
  if (amount <= 0) throw new Error('INVALID_AMOUNT');

  const customer = await db.customers.get(input.customerId);
  if (!customer) throw new Error('CUSTOMER_NOT_FOUND');

  const ts = nowISO();
  let relatedId = customer.id;
  let relatedNumber = customer.name;

  const payment: Payment = {
    ...baseMeta(actor),
    transactionType: 'DEBT_PAYMENT',
    relatedId,
    relatedNumber,
    customerId: customer.id,
    customerName: customer.name,
    amount,
    method: input.method,
    employeeId: actor.id,
    employeeName: actor.name,
    date: todayISO(),
    notes: input.notes?.trim() || 'تسديد دين',
  };

  await db.transaction('rw', [db.customers, db.sales, db.payments], async () => {
    let actualApplied = amount;

    if (input.saleId) {
      const sale = await db.sales.get(input.saleId);
      if (sale && sale.remainingAmount > 0) {
        actualApplied = Math.min(amount, sale.remainingAmount);
        const newPaid = addMoney(sale.paidAmount, actualApplied);
        const newRemaining = Math.max(0, subMoney(sale.total - sale.returnedAmount, newPaid));
        payment.relatedId = sale.id;
        payment.relatedNumber = sale.invoiceNumber;
        payment.amount = actualApplied;
        await db.sales.update(sale.id, {
          paidAmount: newPaid,
          remainingAmount: newRemaining,
          status: newRemaining === 0 ? 'COMPLETED' : 'PARTIAL',
          updatedAt: ts,
          version: sale.version + 1,
          syncStatus: 'pending',
        });
      }
    } else {
      // Allocate oldest unpaid sales first
      const openSales = await db.sales
        .where('customerId')
        .equals(customer.id)
        .filter((s) => s.remainingAmount > 0)
        .sortBy('createdAt');
      let pool = amount;
      for (const sale of openSales) {
        if (pool <= 0) break;
        const payHere = Math.min(pool, sale.remainingAmount);
        const newPaid = addMoney(sale.paidAmount, payHere);
        const newRemaining = Math.max(0, subMoney(sale.remainingAmount, payHere));
        pool = subMoney(pool, payHere);
        await db.sales.update(sale.id, {
          paidAmount: newPaid,
          remainingAmount: newRemaining,
          status: newRemaining === 0 ? 'COMPLETED' : 'PARTIAL',
          updatedAt: ts,
          version: sale.version + 1,
          syncStatus: 'pending',
        });
      }
    }

    await db.payments.put(payment);
    await db.customers.update(customer.id, {
      totalDebt: Math.max(0, subMoney(customer.totalDebt, payment.amount)),
      updatedAt: ts,
      version: customer.version + 1,
      syncStatus: 'pending',
    });
  });

  await syncEngine.enqueue('payments', payment.id, 'CREATE', payment as any, actor.id);
  await logAudit(
    actor,
    'CUSTOMER_PAYMENT',
    'customer',
    customer.id,
    `دفعة من الزبونة ${customer.name}: ${payment.amount} دج (${payment.method})`
  );

  return payment;
}

// ─── Returns & Reversals (Immutable Financial Ledger) ────────────────────────

export interface ProcessReturnInput {
  saleId: string;
  items: Array<{
    saleItemId: string;
    quantity: number;
    restock: boolean;
  }>;
  refundMethod: PaymentMethod;
  reason: string;
}

export async function processSaleReturn(
  actor: Actor,
  input: ProcessReturnInput
): Promise<SaleReturn> {
  if (!hasPermission(actor.role, 'sales:return')) throw new Error('UNAUTHORIZED');

  const sale = await db.sales.get(input.saleId);
  if (!sale) throw new Error('SALE_NOT_FOUND');

  const ts = nowISO();
  const returnNumber = generateReturnNumber();
  const returnId = generateId();
  const returnItems: ReturnItem[] = [];
  let totalRefund = 0;
  let totalCostReversal = 0;

  // Ratio to account for any invoice-level discount
  const discountFactor = sale.subtotal > 0 ? subMoney(sale.subtotal, sale.discountAmount) / sale.subtotal : 1;

  await db.transaction(
    'rw',
    [db.sales, db.saleItems, db.productVariants, db.stockMovements, db.returns, db.payments, db.customers],
    async () => {
      for (const reqItem of input.items) {
        const qty = Math.floor(reqItem.quantity);
        if (qty <= 0) continue;

        const saleItem = await db.saleItems.get(reqItem.saleItemId);
        if (!saleItem || saleItem.saleId !== sale.id) continue;

        const maxReturnable = saleItem.quantity - saleItem.returnedQuantity;
        if (qty > maxReturnable) {
          throw new Error(`RETURN_EXCEEDS_SOLD:${saleItem.productName}`);
        }

        const effectiveUnitPrice = roundMoney(saleItem.unitSellingPrice * discountFactor);
        const refundAmt = mulMoney(effectiveUnitPrice, qty);
        const costRev = mulMoney(saleItem.unitPurchasePrice, qty);

        totalRefund = addMoney(totalRefund, refundAmt);
        totalCostReversal = addMoney(totalCostReversal, costRev);

        await db.saleItems.update(saleItem.id, {
          returnedQuantity: saleItem.returnedQuantity + qty,
          updatedAt: ts,
          syncStatus: 'pending',
        });

        if (reqItem.restock) {
          const variant = await db.productVariants.get(saleItem.variantId);
          if (variant) {
            const prev = variant.quantity;
            const next = prev + qty;
            await db.productVariants.update(variant.id, {
              quantity: next,
              updatedAt: ts,
              version: variant.version + 1,
              syncStatus: 'pending',
            });
            await db.stockMovements.put({
              ...baseMeta(actor),
              productId: variant.productId,
              productName: variant.productName,
              variantId: variant.id,
              sku: variant.sku,
              size: variant.size,
              color: variant.color,
              type: 'RETURN',
              quantityDelta: qty,
              previousQuantity: prev,
              newQuantity: next,
              relatedId: returnId,
              relatedNumber: returnNumber,
              reason: `إرجاع من فاتورة ${sale.invoiceNumber}: ${input.reason}`,
              employeeId: actor.id,
              employeeName: actor.name,
            });
          }
        }

        returnItems.push({
          saleItemId: saleItem.id,
          productId: saleItem.productId,
          productName: saleItem.productName,
          variantId: saleItem.variantId,
          sku: saleItem.sku,
          size: saleItem.size,
          color: saleItem.color,
          quantity: qty,
          unitSellingPrice: effectiveUnitPrice,
          unitPurchasePrice: saleItem.unitPurchasePrice,
          refundAmount: refundAmt,
          costReversal: costRev,
          restock: reqItem.restock,
        });
      }

      if (returnItems.length === 0) throw new Error('NO_ITEMS_TO_RETURN');

      // Reduce debt first before cash refund
      const debtReduction = Math.min(sale.remainingAmount, totalRefund);
      const cashRefund = Math.max(0, subMoney(totalRefund, debtReduction));

      const saleReturn: SaleReturn = {
        id: returnId,
        createdAt: ts,
        updatedAt: ts,
        userId: actor.id,
        deviceId: getDeviceId(),
        version: 1,
        syncStatus: 'pending',
        returnNumber,
        saleId: sale.id,
        invoiceNumber: sale.invoiceNumber,
        customerId: sale.customerId,
        customerName: sale.customerName,
        items: returnItems,
        refundAmount: totalRefund,
        costReversal: totalCostReversal,
        profitAdjustment: subMoney(totalRefund, totalCostReversal),
        refundMethod: input.refundMethod,
        debtReduction,
        reason: input.reason.trim() || 'إرجاع زبونة',
        employeeId: actor.id,
        employeeName: actor.name,
      };
      await db.returns.put(saleReturn);

      // Update sale status immutably (never delete or wipe original totals)
      const newReturnedTotal = addMoney(sale.returnedAmount, totalRefund);
      const newRemaining = Math.max(0, subMoney(sale.remainingAmount, debtReduction));
      const allReturned = newReturnedTotal >= sale.total - 0.01;

      await db.sales.update(sale.id, {
        returnedAmount: newReturnedTotal,
        remainingAmount: newRemaining,
        status: allReturned ? 'RETURNED' : 'PARTIAL_RETURN',
        updatedAt: ts,
        version: sale.version + 1,
        syncStatus: 'pending',
      });

      if (cashRefund > 0) {
        await db.payments.put({
          ...baseMeta(actor),
          transactionType: 'REFUND',
          relatedId: returnId,
          relatedNumber: returnNumber,
          customerId: sale.customerId,
          customerName: sale.customerName,
          amount: cashRefund,
          method: input.refundMethod,
          employeeId: actor.id,
          employeeName: actor.name,
          date: todayISO(),
          notes: `استرجاع نقدي لفاتورة ${sale.invoiceNumber}`,
        });
      }

      if (sale.customerId && debtReduction > 0) {
        const cust = await db.customers.get(sale.customerId);
        if (cust) {
          await db.customers.update(cust.id, {
            totalDebt: Math.max(0, subMoney(cust.totalDebt, debtReduction)),
            totalSpent: Math.max(0, subMoney(cust.totalSpent, totalRefund)),
            updatedAt: ts,
            version: cust.version + 1,
            syncStatus: 'pending',
          });
        }
      }
    }
  );

  const saved = (await db.returns.get(returnId))!;
  await syncEngine.enqueue('returns', saved.id, 'CREATE', saved as any, actor.id);
  await logAudit(
    actor,
    'RETURN_PROCESSED',
    'return',
    saved.id,
    `إرجاع ${saved.returnNumber} لفاتورة ${sale.invoiceNumber} — مبلغ: ${saved.refundAmount} دج`
  );
  return saved;
}

// ─── Customers ───────────────────────────────────────────────────────────────

export async function saveCustomer(
  actor: Actor,
  data: { id?: string; name: string; phone: string; address: string; notes: string }
): Promise<Customer> {
  const existing = data.id ? await db.customers.get(data.id) : undefined;
  const cust: Customer = existing
    ? {
        ...existing,
        name: data.name.trim(),
        phone: data.phone.trim(),
        address: data.address.trim(),
        notes: data.notes.trim(),
        updatedAt: nowISO(),
        userId: actor.id,
        version: existing.version + 1,
        syncStatus: 'pending',
      }
    : {
        ...baseMeta(actor),
        name: data.name.trim(),
        phone: data.phone.trim(),
        address: data.address.trim(),
        notes: data.notes.trim(),
        totalSpent: 0,
        totalDebt: 0,
        purchaseCount: 0,
      };
  await db.customers.put(cust);
  await syncEngine.enqueue(
    'customers',
    cust.id,
    existing ? 'UPDATE' : 'CREATE',
    cust as any,
    actor.id,
    existing?.version
  );
  if (!existing) {
    await logAudit(actor, 'CUSTOMER_CREATED', 'customer', cust.id, `إضافة زبونة: ${cust.name}`);
  }
  return cust;
}

export async function deleteCustomer(actor: Actor, customerId: string): Promise<void> {
  if (!hasPermission(actor.role, 'customers:delete')) throw new Error('UNAUTHORIZED');
  const existing = await db.customers.get(customerId);
  if (!existing) return;

  await db.customers.delete(customerId);
  await syncEngine.enqueue('customers', customerId, 'DELETE', { id: customerId }, actor.id, existing.version);
  await logAudit(
    actor,
    'CUSTOMER_DELETED',
    'customer',
    customerId,
    `حذف زبونة: ${existing.name}${existing.totalDebt > 0 ? ` (دين سابق: ${existing.totalDebt} دج)` : ''}`
  );
}

// ─── Expenses ────────────────────────────────────────────────────────────────

export async function createExpense(
  actor: Actor,
  data: {
    description: string;
    amount: number;
    category: ExpenseCategory;
    date: string;
    paymentMethod: PaymentMethod;
    receiptImageUrl?: string;
  }
): Promise<Expense> {
  if (!hasPermission(actor.role, 'expenses:manage')) throw new Error('UNAUTHORIZED');
  const amount = roundMoney(data.amount);
  if (amount <= 0) throw new Error('INVALID_AMOUNT');

  const expense: Expense = {
    ...baseMeta(actor),
    description: data.description.trim(),
    amount,
    category: data.category,
    date: data.date || todayISO(),
    paymentMethod: data.paymentMethod,
    employeeId: actor.id,
    employeeName: actor.name,
    receiptImageUrl: data.receiptImageUrl,
  };
  await db.expenses.put(expense);
  await syncEngine.enqueue('expenses', expense.id, 'CREATE', expense as any, actor.id);
  await logAudit(
    actor,
    'EXPENSE_CREATED',
    'expense',
    expense.id,
    `مصروف ${expense.category}: ${expense.description} — ${expense.amount} دج`
  );
  return expense;
}

export async function reverseExpense(actor: Actor, expenseId: string, reason: string): Promise<Expense> {
  if (!hasPermission(actor.role, 'expenses:manage')) throw new Error('UNAUTHORIZED');
  const original = await db.expenses.get(expenseId);
  if (!original || original.isReversal) throw new Error('INVALID_EXPENSE');

  const reversal: Expense = {
    ...baseMeta(actor),
    description: `عكس قيد: ${original.description} (${reason || 'إلغاء'})`,
    amount: -Math.abs(original.amount),
    category: original.category,
    date: todayISO(),
    paymentMethod: original.paymentMethod,
    employeeId: actor.id,
    employeeName: actor.name,
    isReversal: true,
    reversedExpenseId: original.id,
  };
  await db.expenses.put(reversal);
  await syncEngine.enqueue('expenses', reversal.id, 'CREATE', reversal as any, actor.id);
  await logAudit(actor, 'EXPENSE_REVERSED', 'expense', reversal.id, reversal.description);
  return reversal;
}

// ─── Suppliers & Purchases ───────────────────────────────────────────────────

export async function saveSupplier(
  actor: Actor,
  data: { id?: string; name: string; phone: string; address: string; notes: string; active?: boolean }
): Promise<Supplier> {
  if (!hasPermission(actor.role, 'suppliers:manage')) throw new Error('UNAUTHORIZED');
  const existing = data.id ? await db.suppliers.get(data.id) : undefined;
  const sup: Supplier = existing
    ? {
        ...existing,
        name: data.name.trim(),
        phone: data.phone.trim(),
        address: data.address.trim(),
        notes: data.notes.trim(),
        active: data.active ?? (existing.active !== false),
        updatedAt: nowISO(),
        userId: actor.id,
        version: existing.version + 1,
        syncStatus: 'pending',
      }
    : {
        ...baseMeta(actor),
        name: data.name.trim(),
        phone: data.phone.trim(),
        address: data.address.trim(),
        notes: data.notes.trim(),
        totalDebt: 0,
        totalPurchased: 0,
        active: data.active ?? true,
      };
  await db.suppliers.put(sup);
  await syncEngine.enqueue(
    'suppliers',
    sup.id,
    existing ? 'UPDATE' : 'CREATE',
    sup as any,
    actor.id,
    existing?.version
  );
  await logAudit(
    actor,
    existing ? 'SUPPLIER_UPDATED' : 'SUPPLIER_CREATED',
    'supplier',
    sup.id,
    `${existing ? 'تعديل' : 'إضافة'} المورد: ${sup.name}`
  );
  return sup;
}

export interface SupplierLinkedCounts {
  products: number;
  purchases: number;
  payments: number;
  hasDebt: boolean;
  total: number;
}

export async function getSupplierLinkedCounts(supplierId: string): Promise<SupplierLinkedCounts> {
  const [supplier, productsCount, purchasesCount, paymentsCount] = await Promise.all([
    db.suppliers.get(supplierId),
    db.products.filter((p) => p.supplierId === supplierId && !p.deleted).count(),
    db.purchases.where('supplierId').equals(supplierId).count(),
    db.payments.where('supplierId').equals(supplierId).count(),
  ]);
  const hasDebt = (supplier?.totalDebt ?? 0) > 0;
  return {
    products: productsCount,
    purchases: purchasesCount,
    payments: paymentsCount,
    hasDebt,
    total: productsCount + purchasesCount + paymentsCount + (hasDebt ? 1 : 0),
  };
}

export async function setSupplierActive(
  actor: Actor,
  supplierId: string,
  active: boolean
): Promise<Supplier> {
  if (!hasPermission(actor.role, 'suppliers:manage')) throw new Error('UNAUTHORIZED');
  const existing = await db.suppliers.get(supplierId);
  if (!existing) throw new Error('SUPPLIER_NOT_FOUND');

  const updated: Supplier = {
    ...existing,
    active,
    deleted: !active,
    updatedAt: nowISO(),
    userId: actor.id,
    version: existing.version + 1,
    syncStatus: 'pending',
  };
  await db.suppliers.put(updated);
  await syncEngine.enqueue('suppliers', updated.id, 'UPDATE', updated as any, actor.id, existing.version);
  await logAudit(
    actor,
    active ? 'SUPPLIER_UPDATED' : 'SUPPLIER_ARCHIVED',
    'supplier',
    updated.id,
    `${active ? 'استعادة وتفعيل' : 'أرشفة وتعطيل'} المورد: ${updated.name}`
  );
  return updated;
}

export async function deleteSupplier(actor: Actor, supplierId: string): Promise<void> {
  if (!hasPermission(actor.role, 'suppliers:delete')) throw new Error('UNAUTHORIZED');
  const existing = await db.suppliers.get(supplierId);
  if (!existing) return;

  const linked = await getSupplierLinkedCounts(supplierId);
  if (linked.total > 0) {
    throw new Error('SUPPLIER_HAS_LINKED_RECORDS');
  }

  await db.suppliers.delete(supplierId);
  await syncEngine.enqueue('suppliers', supplierId, 'DELETE', { id: supplierId }, actor.id, existing.version);
  await logAudit(
    actor,
    'SUPPLIER_DELETED',
    'supplier',
    supplierId,
    `حذف المورد نهائياً: ${existing.name}`
  );
}

export interface PurchaseItemInput {
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: SizeOption;
  color: string;
  quantity: number;
  unitCost: number;
}

export async function createPurchase(
  actor: Actor,
  input: {
    supplierId: string;
    items: PurchaseItemInput[];
    paidAmount: number;
    paymentMethod: PaymentMethod;
    notes: string;
    receiveImmediately?: boolean;
  }
): Promise<{ purchase: Purchase; items: PurchaseItem[] }> {
  if (!hasPermission(actor.role, 'suppliers:manage')) throw new Error('UNAUTHORIZED');
  const supplier = await db.suppliers.get(input.supplierId);
  if (!supplier) throw new Error('SUPPLIER_NOT_FOUND');

  const totalAmount = input.items.reduce(
    (sum, i) => addMoney(sum, mulMoney(i.unitCost, i.quantity)),
    0
  );
  const paidAmount = Math.min(totalAmount, Math.max(0, roundMoney(input.paidAmount)));
  const remainingAmount = Math.max(0, subMoney(totalAmount, paidAmount));
  const purchaseNumber = generatePurchaseNumber();
  const ts = nowISO();
  const purchaseId = generateId();

  const purchase: Purchase = {
    id: purchaseId,
    createdAt: ts,
    updatedAt: ts,
    userId: actor.id,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    purchaseNumber,
    supplierId: supplier.id,
    supplierName: supplier.name,
    status: 'ORDERED',
    totalAmount,
    paidAmount,
    remainingAmount,
    notes: input.notes.trim(),
    employeeId: actor.id,
    employeeName: actor.name,
  };

  const purchaseItems: PurchaseItem[] = input.items.map((item) => ({
    id: generateId(),
    createdAt: ts,
    updatedAt: ts,
    userId: actor.id,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    purchaseId,
    productId: item.productId,
    productName: item.productName,
    variantId: item.variantId,
    sku: item.sku,
    size: item.size,
    color: item.color,
    quantity: Math.floor(item.quantity),
    unitCost: roundMoney(item.unitCost),
    totalCost: mulMoney(item.unitCost, Math.floor(item.quantity)),
  }));

  await db.transaction('rw', [db.purchases, db.purchaseItems, db.suppliers, db.payments], async () => {
    await db.purchases.put(purchase);
    await db.purchaseItems.bulkPut(purchaseItems);
    await db.suppliers.update(supplier.id, {
      totalPurchased: addMoney(supplier.totalPurchased, totalAmount),
      totalDebt: addMoney(supplier.totalDebt, remainingAmount),
      updatedAt: ts,
      version: supplier.version + 1,
      syncStatus: 'pending',
    });
    if (paidAmount > 0) {
      await db.payments.put({
        ...baseMeta(actor),
        transactionType: 'PURCHASE',
        relatedId: purchaseId,
        relatedNumber: purchaseNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        amount: paidAmount,
        method: input.paymentMethod,
        employeeId: actor.id,
        employeeName: actor.name,
        date: todayISO(),
        notes: `دفعة شراء ${purchaseNumber}`,
      });
    }
  });

  await syncEngine.enqueue('purchases', purchase.id, 'CREATE', purchase as any, actor.id);
  await logAudit(
    actor,
    'PURCHASE_CREATED',
    'purchase',
    purchase.id,
    `فاتورة شراء ${purchaseNumber} من ${supplier.name}: ${totalAmount} دج`
  );

  if (input.receiveImmediately) {
    await receivePurchaseGoods(actor, purchase.id);
  }

  return { purchase, items: purchaseItems };
}

/**
 * Crucial inventory rule: stock increases ONLY when goods receipt is confirmed.
 */
export async function receivePurchaseGoods(actor: Actor, purchaseId: string): Promise<void> {
  if (!hasPermission(actor.role, 'suppliers:manage')) throw new Error('UNAUTHORIZED');
  const purchase = await db.purchases.get(purchaseId);
  if (!purchase || purchase.status === 'RECEIVED' || purchase.status === 'CANCELLED') {
    return;
  }

  const items = await db.purchaseItems.where('purchaseId').equals(purchaseId).toArray();
  const ts = nowISO();

  await db.transaction('rw', [db.purchases, db.productVariants, db.products, db.stockMovements], async () => {
    for (const item of items) {
      const variant = await db.productVariants.get(item.variantId);
      if (!variant) continue;
      const prev = variant.quantity;
      const next = prev + item.quantity;
      await db.productVariants.update(variant.id, {
        quantity: next,
        updatedAt: ts,
        version: variant.version + 1,
        syncStatus: 'pending',
      });
      // Keep latest purchase price on product if specified
      if (item.unitCost > 0) {
        await db.products.update(item.productId, {
          purchasePrice: item.unitCost,
          updatedAt: ts,
          syncStatus: 'pending',
        });
      }
      await db.stockMovements.put({
        ...baseMeta(actor),
        productId: item.productId,
        productName: item.productName,
        variantId: item.variantId,
        sku: item.sku,
        size: item.size,
        color: item.color,
        type: 'PURCHASE_RECEIVED',
        quantityDelta: item.quantity,
        previousQuantity: prev,
        newQuantity: next,
        relatedId: purchase.id,
        relatedNumber: purchase.purchaseNumber,
        reason: `استلام بضاعة ${purchase.purchaseNumber}`,
        employeeId: actor.id,
        employeeName: actor.name,
      });
    }

    await db.purchases.update(purchase.id, {
      status: 'RECEIVED',
      receivedAt: ts,
      updatedAt: ts,
      version: purchase.version + 1,
      syncStatus: 'pending',
    });
  });

  await logAudit(
    actor,
    'PURCHASE_RECEIVED',
    'purchase',
    purchase.id,
    `تأكيد استلام البضاعة لفاتورة ${purchase.purchaseNumber}`
  );
}

export async function paySupplier(
  actor: Actor,
  input: { supplierId: string; amount: number; method: PaymentMethod; notes?: string }
): Promise<Payment> {
  if (!hasPermission(actor.role, 'suppliers:manage')) throw new Error('UNAUTHORIZED');
  const supplier = await db.suppliers.get(input.supplierId);
  if (!supplier) throw new Error('SUPPLIER_NOT_FOUND');
  const amount = roundMoney(input.amount);
  if (amount <= 0) throw new Error('INVALID_AMOUNT');

  const payment: Payment = {
    ...baseMeta(actor),
    transactionType: 'SUPPLIER_PAYMENT',
    relatedId: supplier.id,
    relatedNumber: supplier.name,
    supplierId: supplier.id,
    supplierName: supplier.name,
    amount,
    method: input.method,
    employeeId: actor.id,
    employeeName: actor.name,
    date: todayISO(),
    notes: input.notes?.trim() || 'دفعة للمورد',
  };

  await db.transaction('rw', [db.suppliers, db.payments, db.purchases], async () => {
    await db.payments.put(payment);
    await db.suppliers.update(supplier.id, {
      totalDebt: Math.max(0, subMoney(supplier.totalDebt, amount)),
      updatedAt: nowISO(),
      version: supplier.version + 1,
      syncStatus: 'pending',
    });
    const openPOs = await db.purchases
      .where('supplierId')
      .equals(supplier.id)
      .filter((p) => p.remainingAmount > 0)
      .sortBy('createdAt');
    let pool = amount;
    for (const po of openPOs) {
      if (pool <= 0) break;
      const payHere = Math.min(pool, po.remainingAmount);
      pool = subMoney(pool, payHere);
      await db.purchases.update(po.id, {
        paidAmount: addMoney(po.paidAmount, payHere),
        remainingAmount: Math.max(0, subMoney(po.remainingAmount, payHere)),
        updatedAt: nowISO(),
        syncStatus: 'pending',
      });
    }
  });

  await syncEngine.enqueue('payments', payment.id, 'CREATE', payment as any, actor.id);
  await logAudit(
    actor,
    'SUPPLIER_PAYMENT',
    'supplier',
    supplier.id,
    `دفعة للمورد ${supplier.name}: ${amount} دج`
  );
  return payment;
}

// ─── Delivery Orders (69 Algerian Wilayas & Communes) ────────────────────────

export interface CreateDeliveryOrderInput {
  customerName: string;
  customerPhone: string;
  wilayaCode: number;
  wilayaNameAr: string;
  wilayaNameFr: string;
  communeId: number;
  communeNameAr: string;
  communeNameFr: string;
  address?: string;
  deliveryCompany?: string;
  trackingCode?: string;
  notes?: string;
  parcelContent?: string;
  manualProductTotal?: number;
  manualCost?: number;
  deliveryFee?: number;
  discountAmount?: number;
  items?: Array<{
    variantId: string;
    quantity: number;
    unitSellingPrice?: number;
  }>;
  allowNegativeOverride?: boolean;
}

export async function createDeliveryOrder(
  actor: Actor,
  input: CreateDeliveryOrderInput
): Promise<DeliveryOrder> {
  if (!hasPermission(actor.role, 'pos:sell')) throw new Error('UNAUTHORIZED');
  const customerName = input.customerName.trim();
  const customerPhone = input.customerPhone.trim();
  if (!customerName || !customerPhone) throw new Error('CUSTOMER_INFO_REQUIRED');
  if (!input.wilayaCode || !input.communeId) throw new Error('LOCATION_REQUIRED');

  const rawItems = input.items || [];
  const customContent = (input.parcelContent || '').trim();
  if (rawItems.length === 0 && !customContent) throw new Error('EMPTY_ITEMS');

  const settings = await getOrCreateSettings();
  const canNegative =
    input.allowNegativeOverride || (actor.role === 'OWNER' && settings.allowNegativeStock);

  const ts = nowISO();
  const orderId = generateId();
  const orderNumber = generateDeliveryNumber();
  const deliveryFee = Math.max(0, roundMoney(input.deliveryFee || 0));

  const orderItems: DeliveryOrderItem[] = [];
  const updatedVariants: ProductVariant[] = [];
  const stockMovements: StockMovement[] = [];

  let subtotal = 0;
  let totalCost = 0;
  let totalQuantity = 0;

  await db.transaction(
    'rw',
    [db.deliveryOrders, db.products, db.productVariants, db.stockMovements],
    async () => {
      for (const line of rawItems) {
        const qty = Math.floor(line.quantity);
        if (qty <= 0) continue;
        const variant = await db.productVariants.get(line.variantId);
        if (!variant) throw new Error('VARIANT_NOT_FOUND');
        const product = await db.products.get(variant.productId);
        if (!product) throw new Error('PRODUCT_NOT_FOUND');
        if (!canNegative && variant.quantity < qty) {
          throw new Error(`INSUFFICIENT_STOCK:${variant.productName} (${variant.color} / ${variant.size})`);
        }

        const prevQty = variant.quantity;
        const nextQty = prevQty - qty;
        const updatedVar: ProductVariant = {
          ...variant,
          quantity: nextQty,
          updatedAt: ts,
          userId: actor.id,
          version: variant.version + 1,
          syncStatus: 'pending',
        };
        await db.productVariants.put(updatedVar);
        updatedVariants.push(updatedVar);

        const unitSell = roundMoney(line.unitSellingPrice ?? product.sellingPrice);
        const unitCost = roundMoney(product.purchasePrice);
        const lineTotal = mulMoney(unitSell, qty);
        const lineCost = mulMoney(unitCost, qty);

        subtotal = addMoney(subtotal, lineTotal);
        totalCost = addMoney(totalCost, lineCost);
        totalQuantity += qty;

        orderItems.push({
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          colorHex: variant.colorHex,
          quantity: qty,
          unitPurchasePrice: unitCost,
          unitSellingPrice: unitSell,
          lineTotal,
          lineCost,
        });

        const movement: StockMovement = {
          ...baseMeta(actor),
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          type: 'DELIVERY_SENT',
          quantityDelta: -qty,
          previousQuantity: prevQty,
          newQuantity: nextQty,
          relatedId: orderId,
          relatedNumber: orderNumber,
          reason: `إرسال طلبية توصيل ${orderNumber} — ${input.wilayaNameAr}`,
          employeeId: actor.id,
          employeeName: actor.name,
        };
        await db.stockMovements.put(movement);
        stockMovements.push(movement);
      }

      if (orderItems.length === 0 && !customContent) throw new Error('EMPTY_ITEMS');

      // Allow free-text parcel orders (or manual subtotal override) without forcing inventory picks
      if (orderItems.length === 0) {
        subtotal = Math.max(0, roundMoney(input.manualProductTotal || 0));
        totalCost = Math.max(0, roundMoney(input.manualCost || 0));
        totalQuantity = 1;
      } else if (typeof input.manualProductTotal === 'number' && input.manualProductTotal >= 0) {
        subtotal = roundMoney(input.manualProductTotal);
      }

      const discountAmount = Math.min(subtotal, Math.max(0, roundMoney(input.discountAmount || 0)));
      const productTotal = Math.max(0, subMoney(subtotal, discountAmount));
      const totalCod = addMoney(productTotal, deliveryFee);

      const order: DeliveryOrder = {
        ...baseMeta(actor),
        id: orderId,
        orderNumber,
        status: 'SENT',
        customerName,
        customerPhone,
        wilayaCode: input.wilayaCode,
        wilayaNameAr: input.wilayaNameAr,
        wilayaNameFr: input.wilayaNameFr,
        communeId: input.communeId,
        communeNameAr: input.communeNameAr,
        communeNameFr: input.communeNameFr,
        address: input.address?.trim() || undefined,
        deliveryCompany: input.deliveryCompany?.trim() || undefined,
        trackingCode: input.trackingCode?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        parcelContent: customContent || undefined,
        items: orderItems,
        subtotal,
        discountAmount,
        productTotal,
        deliveryFee,
        totalCod,
        totalCost,
        totalQuantity,
        employeeId: actor.id,
        employeeName: actor.name,
        sentAt: ts,
      };
      await db.deliveryOrders.put(order);
    }
  );

  const saved = (await db.deliveryOrders.get(orderId))!;
  for (const v of updatedVariants) {
    await syncEngine.enqueue('productVariants', v.id, 'UPDATE', v as any, actor.id, v.version - 1);
  }
  for (const m of stockMovements) {
    await syncEngine.enqueue('stockMovements', m.id, 'CREATE', m as any, actor.id);
  }
  await syncEngine.enqueue('deliveryOrders', saved.id, 'CREATE', saved as any, actor.id);
  await logAudit(
    actor,
    'DELIVERY_CREATED',
    'deliveryOrder',
    saved.id,
    `إرسال طلبية ${saved.orderNumber} — ${saved.customerName} (${saved.wilayaCode} ${saved.wilayaNameAr} / ${saved.communeNameAr})`
  );
  return saved;
}

export interface UpdateDeliveryOrderInput {
  customerName: string;
  customerPhone: string;
  wilayaCode: number;
  wilayaNameAr: string;
  wilayaNameFr: string;
  communeId: number;
  communeNameAr: string;
  communeNameFr: string;
  address?: string;
  deliveryCompany?: string;
  trackingCode?: string;
  notes?: string;
  parcelContent?: string;
  manualProductTotal?: number;
  deliveryFee?: number;
  discountAmount?: number;
}

export async function updateDeliveryOrder(
  actor: Actor,
  orderId: string,
  input: UpdateDeliveryOrderInput
): Promise<DeliveryOrder> {
  if (!hasPermission(actor.role, 'pos:sell')) throw new Error('UNAUTHORIZED');
  const existing = await db.deliveryOrders.get(orderId);
  if (!existing) throw new Error('ORDER_NOT_FOUND');
  if (existing.status === 'DELIVERED') throw new Error('DELIVERED_ORDER_IMMUTABLE');

  const customerName = input.customerName.trim();
  const customerPhone = input.customerPhone.trim();
  if (!customerName || !customerPhone) throw new Error('CUSTOMER_INFO_REQUIRED');
  if (!input.wilayaCode || !input.communeId) throw new Error('LOCATION_REQUIRED');

  const customContent = (input.parcelContent ?? '').trim();
  if (existing.items.length === 0 && !customContent) {
    throw new Error('EMPTY_ITEMS');
  }

  const subtotal =
    typeof input.manualProductTotal === 'number' && input.manualProductTotal >= 0
      ? roundMoney(input.manualProductTotal)
      : existing.subtotal;
  const discountAmount = Math.min(
    subtotal,
    Math.max(0, roundMoney(input.discountAmount ?? existing.discountAmount))
  );
  const productTotal = Math.max(0, subMoney(subtotal, discountAmount));
  const deliveryFee = Math.max(0, roundMoney(input.deliveryFee ?? existing.deliveryFee));
  const totalCod = addMoney(productTotal, deliveryFee);

  const updated: DeliveryOrder = {
    ...existing,
    customerName,
    customerPhone,
    wilayaCode: input.wilayaCode,
    wilayaNameAr: input.wilayaNameAr,
    wilayaNameFr: input.wilayaNameFr,
    communeId: input.communeId,
    communeNameAr: input.communeNameAr,
    communeNameFr: input.communeNameFr,
    address: input.address?.trim() || undefined,
    deliveryCompany: input.deliveryCompany?.trim() || undefined,
    trackingCode: input.trackingCode?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    parcelContent: customContent || undefined,
    subtotal,
    discountAmount,
    productTotal,
    deliveryFee,
    totalCod,
    updatedAt: nowISO(),
    userId: actor.id,
    version: existing.version + 1,
    syncStatus: 'pending',
  };

  await db.deliveryOrders.put(updated);
  await syncEngine.enqueue('deliveryOrders', updated.id, 'UPDATE', updated as any, actor.id, existing.version);
  await logAudit(
    actor,
    'DELIVERY_UPDATED',
    'deliveryOrder',
    updated.id,
    `تعديل طلبية ${updated.orderNumber} — ${updated.customerName}`
  );
  return updated;
}

/**
 * Confirms delivery receipt: converts the order into an official Sale + SaleItems + Payment
 * so it counts immediately in Sales, Dashboard, and Financial Reports WITHOUT double-deducting stock.
 */
export async function markDeliveryDelivered(
  actor: Actor,
  orderId: string,
  paymentMethod: PaymentMethod = 'CASH'
): Promise<{ order: DeliveryOrder; sale: Sale; items: SaleItem[]; payment: Payment }> {
  if (!hasPermission(actor.role, 'pos:sell')) throw new Error('UNAUTHORIZED');
  const existing = await db.deliveryOrders.get(orderId);
  if (!existing) throw new Error('ORDER_NOT_FOUND');
  if (existing.status !== 'SENT') throw new Error('INVALID_ORDER_STATUS');

  const ts = nowISO();
  const saleId = generateId();
  const invoiceNumber = generateInvoiceNumber();
  const meta = await db.syncMeta.get('global');
  const grossProfit = subMoney(existing.productTotal, existing.totalCost);
  const discountPct =
    existing.subtotal > 0 ? roundMoney((existing.discountAmount / existing.subtotal) * 100) : 0;

  const sale: Sale = {
    id: saleId,
    createdAt: ts,
    updatedAt: ts,
    userId: actor.id,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    invoiceNumber,
    customerName: `${existing.customerName} (${existing.wilayaCode} ${existing.wilayaNameAr})`,
    employeeId: actor.id,
    employeeName: actor.name,
    subtotal: existing.subtotal,
    discountAmount: existing.discountAmount,
    discountPct,
    total: existing.productTotal,
    paidAmount: existing.productTotal,
    remainingAmount: 0,
    returnedAmount: 0,
    costOfGoodsSold: existing.totalCost,
    grossProfit,
    totalQuantity: existing.totalQuantity,
    itemsSummary:
      existing.parcelContent?.trim() ||
      existing.items
        .map((i) => `${i.productName} (${i.color}/${i.size}) ×${i.quantity}`)
        .join('، '),
    status: 'COMPLETED',
    primaryPaymentMethod: paymentMethod,
    paymentMethods: [{ method: paymentMethod, amount: existing.productTotal }],
    notes: `توصيل ${existing.orderNumber} • ${existing.wilayaNameAr} - ${existing.communeNameAr} • ${existing.customerPhone}${existing.deliveryCompany ? ` • ${existing.deliveryCompany}` : ''}`,
    madeOffline: !syncEngine.isOnline(),
    originalStockTimestamp: meta?.stockSnapshotAt ?? undefined,
  };

  const saleItems: SaleItem[] = existing.items.map((item) => ({
    id: generateId(),
    createdAt: ts,
    updatedAt: ts,
    userId: actor.id,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    saleId,
    invoiceNumber,
    productId: item.productId,
    productName: item.productName,
    variantId: item.variantId,
    sku: item.sku,
    size: item.size,
    color: item.color,
    colorHex: item.colorHex,
    quantity: item.quantity,
    returnedQuantity: 0,
    unitPurchasePrice: item.unitPurchasePrice,
    unitSellingPrice: item.unitSellingPrice,
    lineTotal: item.lineTotal,
    lineCost: item.lineCost,
    lineProfit: subMoney(item.lineTotal, item.lineCost),
  }));

  const payment: Payment = {
    id: generateId(),
    createdAt: ts,
    updatedAt: ts,
    userId: actor.id,
    deviceId: getDeviceId(),
    version: 1,
    syncStatus: 'pending',
    transactionType: 'SALE',
    relatedId: saleId,
    relatedNumber: invoiceNumber,
    customerName: existing.customerName,
    amount: existing.productTotal,
    method: paymentMethod,
    employeeId: actor.id,
    employeeName: actor.name,
    notes: `تحصيل طلبية توصيل ${existing.orderNumber}`,
    date: todayISO(),
  };

  const updatedOrder: DeliveryOrder = {
    ...existing,
    status: 'DELIVERED',
    deliveredAt: ts,
    saleId,
    invoiceNumber,
    paymentMethod,
    updatedAt: ts,
    userId: actor.id,
    version: existing.version + 1,
    syncStatus: 'pending',
  };

  await db.transaction(
    'rw',
    [db.deliveryOrders, db.sales, db.saleItems, db.payments],
    async () => {
      await db.sales.put(sale);
      for (const si of saleItems) await db.saleItems.put(si);
      await db.payments.put(payment);
      await db.deliveryOrders.put(updatedOrder);
    }
  );

  await syncEngine.enqueue('sales', sale.id, 'CREATE', sale as any, actor.id);
  for (const si of saleItems) {
    await syncEngine.enqueue('saleItems', si.id, 'CREATE', si as any, actor.id);
  }
  await syncEngine.enqueue('payments', payment.id, 'CREATE', payment as any, actor.id);
  await syncEngine.enqueue('deliveryOrders', updatedOrder.id, 'UPDATE', updatedOrder as any, actor.id, existing.version);
  await logAudit(
    actor,
    'DELIVERY_DELIVERED',
    'deliveryOrder',
    updatedOrder.id,
    `استلام طلبية ${updatedOrder.orderNumber} وتحويلها لفاتورة مبيع ${invoiceNumber} — ${existing.productTotal} دج`
  );

  return { order: updatedOrder, sale, items: saleItems, payment };
}

/**
 * Marks a delivery order as NOT RECEIVED / RETURNED (روتور).
 * Does NOT count as revenue/profit, and restores variant stock when restock !== false.
 */
export async function markDeliveryReturned(
  actor: Actor,
  orderId: string,
  options: { reason?: string; restock?: boolean } = {}
): Promise<DeliveryOrder> {
  if (!hasPermission(actor.role, 'pos:sell')) throw new Error('UNAUTHORIZED');
  const existing = await db.deliveryOrders.get(orderId);
  if (!existing) throw new Error('ORDER_NOT_FOUND');
  if (existing.status !== 'SENT') throw new Error('INVALID_ORDER_STATUS');

  const restock = options.restock !== false;
  const ts = nowISO();
  const updatedVariants: ProductVariant[] = [];
  const stockMovements: StockMovement[] = [];

  await db.transaction(
    'rw',
    [db.deliveryOrders, db.productVariants, db.stockMovements],
    async () => {
      if (restock) {
        for (const item of existing.items) {
          const variant = await db.productVariants.get(item.variantId);
          if (!variant) continue;
          const prevQty = variant.quantity;
          const nextQty = prevQty + item.quantity;
          const updatedVar: ProductVariant = {
            ...variant,
            quantity: nextQty,
            updatedAt: ts,
            userId: actor.id,
            version: variant.version + 1,
            syncStatus: 'pending',
          };
          await db.productVariants.put(updatedVar);
          updatedVariants.push(updatedVar);

          const movement: StockMovement = {
            ...baseMeta(actor),
            productId: item.productId,
            productName: item.productName,
            variantId: variant.id,
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            type: 'DELIVERY_RETURN',
            quantityDelta: item.quantity,
            previousQuantity: prevQty,
            newQuantity: nextQty,
            relatedId: existing.id,
            relatedNumber: existing.orderNumber,
            reason: `روتور توصيل ${existing.orderNumber}${options.reason ? ` (${options.reason})` : ''}`,
            employeeId: actor.id,
            employeeName: actor.name,
          };
          await db.stockMovements.put(movement);
          stockMovements.push(movement);
        }
      }

      const actuallyRestocked = existing.items.length > 0 && restock;
      const updated: DeliveryOrder = {
        ...existing,
        status: 'RETURNED',
        returnedAt: ts,
        returnReason: options.reason?.trim() || 'عدم الاستلام',
        restocked: actuallyRestocked,
        updatedAt: ts,
        userId: actor.id,
        version: existing.version + 1,
        syncStatus: 'pending',
      };
      await db.deliveryOrders.put(updated);
    }
  );

  const saved = (await db.deliveryOrders.get(orderId))!;
  for (const v of updatedVariants) {
    await syncEngine.enqueue('productVariants', v.id, 'UPDATE', v as any, actor.id, v.version - 1);
  }
  for (const m of stockMovements) {
    await syncEngine.enqueue('stockMovements', m.id, 'CREATE', m as any, actor.id);
  }
  await syncEngine.enqueue('deliveryOrders', saved.id, 'UPDATE', saved as any, actor.id, existing.version);
  await logAudit(
    actor,
    'DELIVERY_RETURNED',
    'deliveryOrder',
    saved.id,
    `روتور طلبية ${saved.orderNumber} — ${saved.customerName} (${restock ? 'أُعيد للمخزون' : 'بدون إعادة للمخزون'})`
  );
  return saved;
}

export async function deleteDeliveryOrder(actor: Actor, orderId: string): Promise<void> {
  if (!hasPermission(actor.role, 'products:delete')) throw new Error('UNAUTHORIZED');
  const existing = await db.deliveryOrders.get(orderId);
  if (!existing) return;
  if (existing.status === 'DELIVERED') {
    throw new Error('DELIVERED_ORDER_IMMUTABLE');
  }

  const ts = nowISO();
  const updatedVariants: ProductVariant[] = [];
  const stockMovements: StockMovement[] = [];

  await db.transaction(
    'rw',
    [db.deliveryOrders, db.productVariants, db.stockMovements],
    async () => {
      if (existing.status === 'SENT') {
        for (const item of existing.items) {
          const variant = await db.productVariants.get(item.variantId);
          if (!variant) continue;
          const prevQty = variant.quantity;
          const nextQty = prevQty + item.quantity;
          const updatedVar: ProductVariant = {
            ...variant,
            quantity: nextQty,
            updatedAt: ts,
            userId: actor.id,
            version: variant.version + 1,
            syncStatus: 'pending',
          };
          await db.productVariants.put(updatedVar);
          updatedVariants.push(updatedVar);

          const movement: StockMovement = {
            ...baseMeta(actor),
            productId: item.productId,
            productName: item.productName,
            variantId: variant.id,
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            type: 'REVERSAL',
            quantityDelta: item.quantity,
            previousQuantity: prevQty,
            newQuantity: nextQty,
            relatedId: existing.id,
            relatedNumber: existing.orderNumber,
            reason: `إلغاء وحذف طلبية توصيل ${existing.orderNumber}`,
            employeeId: actor.id,
            employeeName: actor.name,
          };
          await db.stockMovements.put(movement);
          stockMovements.push(movement);
        }
      }
      await db.deliveryOrders.delete(orderId);
    }
  );

  for (const v of updatedVariants) {
    await syncEngine.enqueue('productVariants', v.id, 'UPDATE', v as any, actor.id, v.version - 1);
  }
  for (const m of stockMovements) {
    await syncEngine.enqueue('stockMovements', m.id, 'CREATE', m as any, actor.id);
  }
  await syncEngine.enqueue('deliveryOrders', orderId, 'DELETE', { id: orderId }, actor.id, existing.version);
  await logAudit(
    actor,
    'DELIVERY_CANCELLED',
    'deliveryOrder',
    orderId,
    `حذف طلبية توصيل ${existing.orderNumber}`
  );
}

// ─── Financial Aggregation Engine ────────────────────────────────────────────

export async function computeFinancialSummary(
  startDate: string, // YYYY-MM-DD
  endDate: string // YYYY-MM-DD
): Promise<FinancialSummary> {
  const [sales, returns, expenses, payments, customers, suppliers, products, variants] =
    await Promise.all([
      db.sales.toArray(),
      db.returns.toArray(),
      db.expenses.toArray(),
      db.payments.toArray(),
      db.customers.toArray(),
      db.suppliers.toArray(),
      db.products.filter((p) => p.active && !p.deleted).toArray(),
      db.productVariants.filter((v) => v.active && !v.deleted).toArray(),
    ]);

  const inRange = (isoDate: string) => {
    const d = dateOnly(isoDate);
    return d >= startDate && d <= endDate;
  };

  const rangeSales = sales.filter((s) => !s.deleted && inRange(s.createdAt));
  const rangeReturns = returns.filter((r) => inRange(r.createdAt));
  const rangeExpenses = expenses.filter((e) => e.date >= startDate && e.date <= endDate);
  const rangePayments = payments.filter((p) => p.date >= startDate && p.date <= endDate);

  const grossSales = rangeSales.reduce((acc, s) => addMoney(acc, s.subtotal), 0);
  const totalDiscounts = rangeSales.reduce((acc, s) => addMoney(acc, s.discountAmount), 0);
  const salesNetBeforeReturns = rangeSales.reduce((acc, s) => addMoney(acc, s.total), 0);
  const totalReturns = rangeReturns.reduce((acc, r) => addMoney(acc, r.refundAmount), 0);
  const totalRevenue = subMoney(salesNetBeforeReturns, totalReturns);

  const grossCogs = rangeSales.reduce((acc, s) => addMoney(acc, s.costOfGoodsSold), 0);
  const returnedCogs = rangeReturns.reduce((acc, r) => addMoney(acc, r.costReversal), 0);
  const costOfGoodsSold = subMoney(grossCogs, returnedCogs);

  const grossProfit = subMoney(totalRevenue, costOfGoodsSold);
  const grossMarginPct = totalRevenue > 0 ? roundMoney((grossProfit / totalRevenue) * 100) : 0;

  const operatingExpenses = rangeExpenses.reduce((acc, e) => addMoney(acc, e.amount), 0);
  const netOperatingResult = subMoney(grossProfit, operatingExpenses);

  const cashIn = rangePayments
    .filter((p) => p.transactionType === 'SALE' || p.transactionType === 'DEBT_PAYMENT')
    .reduce((acc, p) => addMoney(acc, p.amount), 0);
  const cashRefunds = rangePayments
    .filter((p) => p.transactionType === 'REFUND')
    .reduce((acc, p) => addMoney(acc, p.amount), 0);
  const cashReceived = subMoney(cashIn, cashRefunds);

  const customerReceivables = customers.reduce((acc, c) => addMoney(acc, Math.max(0, c.totalDebt)), 0);
  const supplierPayables = suppliers.reduce((acc, s) => addMoney(acc, Math.max(0, s.totalDebt)), 0);

  const productMap = new Map(products.map((p) => [p.id, p]));
  let inventoryValuationCost = 0;
  let inventoryValuationRetail = 0;
  let lowStockCount = 0;

  for (const v of variants) {
    const p = productMap.get(v.productId);
    if (!p) continue;
    const qty = Math.max(0, v.quantity);
    inventoryValuationCost = addMoney(inventoryValuationCost, mulMoney(p.purchasePrice, qty));
    inventoryValuationRetail = addMoney(inventoryValuationRetail, mulMoney(p.sellingPrice, qty));
    if (v.quantity <= v.lowStockThreshold) {
      lowStockCount += 1;
    }
  }

  const unitsSold = rangeSales.reduce((acc, s) => acc + s.totalQuantity, 0);

  return {
    totalRevenue,
    grossSales,
    totalDiscounts,
    totalReturns,
    costOfGoodsSold,
    grossProfit,
    grossMarginPct,
    operatingExpenses,
    netOperatingResult,
    cashReceived,
    customerReceivables,
    supplierPayables,
    salesCount: rangeSales.length,
    unitsSold,
    inventoryValuationCost,
    inventoryValuationRetail,
    lowStockCount,
    totalProducts: products.length,
    totalVariants: variants.length,
  };
}

// ─── Backups & Restore ───────────────────────────────────────────────────────

export async function exportFullBackup(actor: Actor): Promise<Record<string, unknown>> {
  const backup: Record<string, unknown> = {
    _app: "D'alli luxe",
    _version: 1,
    _exportedAt: nowISO(),
    _exportedBy: actor.name,
    tables: {},
  };
  const tablesObj: Record<string, unknown[]> = {};
  for (const name of DOMAIN_TABLES) {
    tablesObj[name] = await getTable(name).toArray();
  }
  backup.tables = tablesObj;
  await logAudit(actor, 'BACKUP_EXPORTED', 'backup', 'full', 'تصدير نسخة احتياطية كاملة');
  return backup;
}

export async function restoreFullBackup(
  actor: Actor,
  backupData: Record<string, any>
): Promise<void> {
  if (!hasPermission(actor.role, 'backups:manage')) throw new Error('UNAUTHORIZED');
  const validApp = backupData?._app === "D'alli luxe" || backupData?._app === 'CHIC COLLECTION';
  if (!backupData || !validApp || !backupData.tables) {
    throw new Error('INVALID_BACKUP_FILE');
  }

  await db.transaction('rw', DOMAIN_TABLES.map((n) => getTable(n)), async () => {
    for (const name of DOMAIN_TABLES) {
      const rows = backupData.tables[name];
      if (Array.isArray(rows)) {
        const table = getTable(name);
        await table.clear();
        if (rows.length > 0) {
          await table.bulkPut(rows);
        }
      }
    }
  });

  await logAudit(actor, 'BACKUP_RESTORED', 'backup', 'full', 'استعادة نسخة احتياطية كاملة');
}

export async function clearAllLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [...DOMAIN_TABLES.map((n) => getTable(n)), db.syncQueue, db.syncConflicts, db.syncMeta],
    async () => {
      for (const name of DOMAIN_TABLES) {
        await getTable(name).clear();
      }
      await db.syncQueue.clear();
      await db.syncConflicts.clear();
      await db.syncMeta.clear();
    }
  );
}
