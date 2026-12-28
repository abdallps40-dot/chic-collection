import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/schema';
import {
  clearAllLocalData,
  completeSale,
  computeFinancialSummary,
  createDeliveryOrder,
  createExpense,
  createOrUpdateEmployee,
  createPurchase,
  deleteCategory,
  deleteCustomer,
  deleteDeliveryOrder,
  deleteSupplier,
  getSupplierLinkedCounts,
  initializeOwnerAccount,
  markDeliveryDelivered,
  markDeliveryReturned,
  processSaleReturn,
  receivePurchaseGoods,
  recordCustomerPayment,
  saveCategory,
  saveCustomer,
  saveProductWithVariants,
  saveSupplier,
  setSupplierActive,
  updateDeliveryOrder,
  type Actor,
} from '@/db/operations';
import { ALGERIA_COMMUNES, ALGERIA_WILAYAS, getCommunesByWilaya } from '@/data/algeria69';
import { syncEngine } from '@/db/syncEngine';
import { canAccessPage, hasPermission } from '@/lib/permissions';
import { setTestDeviceId } from '@/lib/ids';
import { todayISO } from '@/lib/utils';
import { stripUndefined } from '@/lib/firebase';

describe("D'alli luxe — 10 Real Store Scenarios", () => {
  let owner: Actor;
  let cashier: Actor;

  beforeEach(async () => {
    await clearAllLocalData();
    syncEngine.setSimulatedOffline(false);
    setTestDeviceId('DEV-A');

    const { employee } = await initializeOwnerAccount({
      storeName: "D'alli luxe",
      ownerName: 'أمينة بن علي',
      email: 'owner@dalliluxe.dz',
      phone: '0550123456',
    });
    owner = { id: employee.id, name: employee.name, role: 'OWNER', maxDiscountPct: 100 };

    const cashierEmp = await createOrUpdateEmployee(owner, {
      name: 'ياسمين قاسمي',
      email: 'cashier@chic-collection.dz',
      phone: '0770345678',
      role: 'CASHIER',
      active: true,
      maxDiscountPct: 10,
    });
    cashier = { id: cashierEmp.id, name: cashierEmp.name, role: 'CASHIER', maxDiscountPct: 10 };
  });

  it('Scenarios 1, 2 & 3: Creates a dress with colors/sizes, sells 2 black M dresses, and decrements ONLY that variant', async () => {
    const { product, variants } = await saveProductWithVariants(owner, {
      name: "Women's Dress",
      code: 'DRS-100',
      categoryId: 'cat-dresses',
      categoryName: 'فساتين',
      purchasePrice: 4000,
      sellingPrice: 8000,
      description: 'Evening dress',
      variants: [
        { color: 'Black', colorHex: '#171717', size: 'S', quantity: 3 },
        { color: 'Black', colorHex: '#171717', size: 'M', quantity: 5 },
        { color: 'Black', colorHex: '#171717', size: 'L', quantity: 2 },
        { color: 'Beige', colorHex: '#D8C8B4', size: 'S', quantity: 4 },
        { color: 'Beige', colorHex: '#D8C8B4', size: 'M', quantity: 2 },
      ],
    });

    const blackM = variants.find((v) => v.color === 'Black' && v.size === 'M')!;
    const blackS = variants.find((v) => v.color === 'Black' && v.size === 'S')!;
    const beigeM = variants.find((v) => v.color === 'Beige' && v.size === 'M')!;

    expect(variants).toHaveLength(5);

    const { sale } = await completeSale(cashier, {
      cart: [
        {
          variantId: blackM.id,
          productId: product.id,
          productName: product.name,
          sku: blackM.sku,
          size: 'M',
          color: 'Black',
          colorHex: '#171717',
          availableStock: blackM.quantity,
          unitPurchasePrice: 4000,
          unitSellingPrice: 8000,
          quantity: 2,
        },
      ],
      payments: [{ method: 'CASH', amount: 16000 }],
    });

    expect(sale.total).toBe(16000);
    expect(sale.costOfGoodsSold).toBe(8000);
    expect(sale.grossProfit).toBe(8000);
    expect(sale.employeeId).toBe(cashier.id);

    // Only Black M decreases from 5 -> 3
    expect((await db.productVariants.get(blackM.id))?.quantity).toBe(3);
    expect((await db.productVariants.get(blackS.id))?.quantity).toBe(3);
    expect((await db.productVariants.get(beigeM.id))?.quantity).toBe(2);

    // Stock movement ledger recorded
    const movements = await db.stockMovements.where('variantId').equals(blackM.id).toArray();
    expect(movements.some((m) => m.type === 'SALE' && m.quantityDelta === -2)).toBe(true);
  });

  it('Scenario 4: Registers a partial payment and tracks remaining customer debt', async () => {
    const { product, variants } = await saveProductWithVariants(owner, {
      name: 'Silk Abaya',
      code: 'ABY-200',
      categoryId: 'cat-abayas',
      categoryName: 'عبايات',
      purchasePrice: 3000,
      sellingPrice: 7000,
      description: '',
      variants: [{ color: 'Beige', colorHex: '#D8C8B4', size: 'M', quantity: 4 }],
    });

    const customer = await saveCustomer(cashier, {
      name: 'نادية',
      phone: '0552112233',
      address: 'Algiers',
      notes: '',
    });

    const { sale } = await completeSale(cashier, {
      cart: [
        {
          variantId: variants[0].id,
          productId: product.id,
          productName: product.name,
          sku: variants[0].sku,
          size: 'M',
          color: 'Beige',
          colorHex: '#D8C8B4',
          availableStock: 4,
          unitPurchasePrice: 3000,
          unitSellingPrice: 7000,
          quantity: 1,
        },
      ],
      customerId: customer.id,
      customerName: customer.name,
      payments: [{ method: 'CASH', amount: 3000 }],
    });

    expect(sale.status).toBe('PARTIAL');
    expect(sale.paidAmount).toBe(3000);
    expect(sale.remainingAmount).toBe(4000);
    expect((await db.customers.get(customer.id))?.totalDebt).toBe(4000);

    // Collect 2500 DZD later
    await recordCustomerPayment(cashier, {
      customerId: customer.id,
      saleId: sale.id,
      amount: 2500,
      method: 'CASH',
    });

    expect((await db.customers.get(customer.id))?.totalDebt).toBe(1500);
    expect((await db.sales.get(sale.id))?.remainingAmount).toBe(1500);
  });

  it('Scenarios 5 & 6: Completes a sale offline (ORANGE) then reconnects and auto-syncs idempotently (GREEN)', async () => {
    const { product, variants } = await saveProductWithVariants(owner, {
      name: 'Blazer Set',
      code: 'SET-300',
      categoryId: 'cat-sets',
      categoryName: 'أطقم',
      purchasePrice: 5000,
      sellingPrice: 9500,
      description: '',
      variants: [{ color: 'Black', colorHex: '#171717', size: 'L', quantity: 5 }],
    });

    // Disconnect internet
    syncEngine.setSimulatedOffline(true);
    const offlineSnap = await syncEngine.getSnapshot();
    expect(offlineSnap.isOnline).toBe(false);
    expect(offlineSnap.badge).toBe('ORANGE');

    const { sale } = await completeSale(cashier, {
      cart: [
        {
          variantId: variants[0].id,
          productId: product.id,
          productName: product.name,
          sku: variants[0].sku,
          size: 'L',
          color: 'Black',
          colorHex: '#171717',
          availableStock: 5,
          unitPurchasePrice: 5000,
          unitSellingPrice: 9500,
          quantity: 1,
        },
      ],
      payments: [{ method: 'CASH', amount: 9500 }],
    });

    expect(sale.madeOffline).toBe(true);
    expect(sale.syncStatus).toBe('pending');
    expect((await syncEngine.getSnapshot()).pendingCount).toBeGreaterThan(0);

    // Reconnect and sync via idempotent remote transport
    const seenIds = new Set<string>();
    syncEngine.setSimulatedOffline(false);
    const result = await syncEngine.syncPending(async (item) => {
      // Simulate duplicate prevention on server
      if (seenIds.has(item.id)) return { ok: true };
      seenIds.add(item.id);
      return { ok: true };
    });

    expect(result.synced).toBeGreaterThan(0);
    expect(result.failed).toBe(0);
    expect((await db.sales.get(sale.id))?.syncStatus).toBe('synced');
    const reconnectedSnap = await syncEngine.getSnapshot();
    expect(reconnectedSnap.badge).toBe('GREEN');
    expect(reconnectedSnap.pendingCount).toBe(0);
  });

  it('Scenario 7: Independent offline sales from two employees/devices merge safely without collisions', async () => {
    const { product, variants } = await saveProductWithVariants(owner, {
      name: 'Cotton Shirt',
      code: 'SHT-010',
      categoryId: 'cat-shirts',
      categoryName: 'قمصان',
      purchasePrice: 1500,
      sellingPrice: 3500,
      description: '',
      variants: [{ color: 'White', colorHex: '#FAF8F5', size: 'M', quantity: 10 }],
    });

    syncEngine.setSimulatedOffline(true);

    setTestDeviceId('DEV-1');
    const s1 = await completeSale(cashier, {
      cart: [
        {
          variantId: variants[0].id,
          productId: product.id,
          productName: product.name,
          sku: variants[0].sku,
          size: 'M',
          color: 'White',
          colorHex: '#FAF8F5',
          availableStock: 10,
          unitPurchasePrice: 1500,
          unitSellingPrice: 3500,
          quantity: 1,
        },
      ],
      payments: [{ method: 'CASH', amount: 3500 }],
    });

    setTestDeviceId('DEV-2');
    const s2 = await completeSale(owner, {
      cart: [
        {
          variantId: variants[0].id,
          productId: product.id,
          productName: product.name,
          sku: variants[0].sku,
          size: 'M',
          color: 'White',
          colorHex: '#FAF8F5',
          availableStock: 9,
          unitPurchasePrice: 1500,
          unitSellingPrice: 3500,
          quantity: 2,
        },
      ],
      payments: [{ method: 'CASH', amount: 7000 }],
    });

    expect(s1.sale.id).not.toBe(s2.sale.id);
    expect(s1.sale.invoiceNumber).not.toBe(s2.sale.invoiceNumber);
    expect(s1.sale.employeeId).toBe(cashier.id);
    expect(s2.sale.employeeId).toBe(owner.id);
    expect((await db.productVariants.get(variants[0].id))?.quantity).toBe(7);

    // Sync detects both independent sales
    const syncedSales: string[] = [];
    syncEngine.setSimulatedOffline(false);
    await syncEngine.syncPending(async (item) => {
      if (item.collection === 'sales') syncedSales.push(item.docId);
      return { ok: true };
    });
    expect(syncedSales).toContain(s1.sale.id);
    expect(syncedSales).toContain(s2.sale.id);
  });

  it('Scenario 8: Cashier is strictly blocked from owner-only financial reports, expenses, settings, and audit logs', async () => {
    expect(canAccessPage('CASHIER', 'reports')).toBe(false);
    expect(canAccessPage('CASHIER', 'expenses')).toBe(false);
    expect(canAccessPage('CASHIER', 'settings')).toBe(false);
    expect(canAccessPage('CASHIER', 'audit')).toBe(false);
    expect(hasPermission('CASHIER', 'dashboard:view_full_financials')).toBe(false);
    expect(hasPermission('CASHIER', 'products:view_cost')).toBe(false);

    // Backend operation guard also rejects cashier expense creation
    await expect(
      createExpense(cashier, {
        description: 'Unauthorized',
        amount: 1000,
        category: 'OTHER',
        date: todayISO(),
        paymentMethod: 'CASH',
      })
    ).rejects.toThrow('UNAUTHORIZED');

    // Owner has full access
    expect(canAccessPage('OWNER', 'reports')).toBe(true);
    expect(canAccessPage('OWNER', 'expenses')).toBe(true);
    expect(hasPermission('OWNER', 'products:view_cost')).toBe(true);
  });

  it('Scenarios 9 & 10: Expense & return accurately update revenue, COGS, gross profit, net operating result, and stock', async () => {
    const { product, variants } = await saveProductWithVariants(owner, {
      name: 'Trench Coat',
      code: 'COT-500',
      categoryId: 'cat-coats',
      categoryName: 'معاطف',
      purchasePrice: 6000,
      sellingPrice: 11000,
      description: '',
      variants: [{ color: 'Beige', colorHex: '#D8C8B4', size: 'M', quantity: 5 }],
    });

    const { sale, items } = await completeSale(owner, {
      cart: [
        {
          variantId: variants[0].id,
          productId: product.id,
          productName: product.name,
          sku: variants[0].sku,
          size: 'M',
          color: 'Beige',
          colorHex: '#D8C8B4',
          availableStock: 5,
          unitPurchasePrice: 6000,
          unitSellingPrice: 11000,
          quantity: 2,
        },
      ],
      payments: [{ method: 'CASH', amount: 22000 }],
    });

    // Register expense of 3000 DZD
    await createExpense(owner, {
      description: 'Transport',
      amount: 3000,
      category: 'TRANSPORT',
      date: todayISO(),
      paymentMethod: 'CASH',
    });

    const beforeReturn = await computeFinancialSummary(todayISO(), todayISO());
    expect(beforeReturn.totalRevenue).toBe(22000);
    expect(beforeReturn.costOfGoodsSold).toBe(12000);
    expect(beforeReturn.grossProfit).toBe(10000);
    expect(beforeReturn.operatingExpenses).toBe(3000);
    expect(beforeReturn.netOperatingResult).toBe(7000);
    expect((await db.productVariants.get(variants[0].id))?.quantity).toBe(3);

    // Return 1 coat and restock it
    const ret = await processSaleReturn(owner, {
      saleId: sale.id,
      items: [{ saleItemId: items[0].id, quantity: 1, restock: true }],
      refundMethod: 'CASH',
      reason: 'Size exchange',
    });
    expect(ret.refundAmount).toBe(11000);
    expect(ret.costReversal).toBe(6000);

    // Original sale preserved immutably with PARTIAL_RETURN status
    const updatedSale = await db.sales.get(sale.id);
    expect(updatedSale?.status).toBe('PARTIAL_RETURN');
    expect(updatedSale?.returnedAmount).toBe(11000);

    // Variant stock restored 3 -> 4
    expect((await db.productVariants.get(variants[0].id))?.quantity).toBe(4);

    // Updated financial summary after return
    const afterReturn = await computeFinancialSummary(todayISO(), todayISO());
    expect(afterReturn.totalRevenue).toBe(11000);
    expect(afterReturn.costOfGoodsSold).toBe(6000);
    expect(afterReturn.grossProfit).toBe(5000);
    expect(afterReturn.operatingExpenses).toBe(3000);
    expect(afterReturn.netOperatingResult).toBe(2000);
    expect(afterReturn.cashReceived).toBe(11000);
  });

  it('Purchase Order rule: stock increases ONLY after goods receipt is confirmed', async () => {
    const supplier = await saveSupplier(owner, {
      name: 'Maison Alger',
      phone: '0551001122',
      address: 'Algiers',
      notes: '',
    });
    const { product, variants } = await saveProductWithVariants(owner, {
      name: 'Evening Gown',
      code: 'GWN-01',
      categoryId: 'cat-dresses',
      categoryName: 'فساتين',
      purchasePrice: 5000,
      sellingPrice: 10000,
      description: '',
      supplierId: supplier.id,
      supplierName: supplier.name,
      variants: [{ color: 'Black', colorHex: '#171717', size: 'S', quantity: 2 }],
    });

    const { purchase } = await createPurchase(owner, {
      supplierId: supplier.id,
      items: [
        {
          productId: product.id,
          productName: product.name,
          variantId: variants[0].id,
          sku: variants[0].sku,
          size: 'S',
          color: 'Black',
          quantity: 5,
          unitCost: 5200,
        },
      ],
      paidAmount: 10000,
      paymentMethod: 'CASH',
      notes: 'Restock order',
      receiveImmediately: false,
    });

    // Before goods received: stock MUST still be 2!
    expect((await db.productVariants.get(variants[0].id))?.quantity).toBe(2);
    expect((await db.suppliers.get(supplier.id))?.totalDebt).toBe(16000);

    // After confirming receipt: stock becomes 7
    await receivePurchaseGoods(owner, purchase.id);
    expect((await db.productVariants.get(variants[0].id))?.quantity).toBe(7);
  });

  it('Firestore sanitization: strips nested undefined values and recovers stuck FAILED products • CREATE queue items', async () => {
    const sampleDate = new Date('2026-12-28T00:00:00.000Z');
    const cleaned = stripUndefined({
      name: 'Silk Dress',
      supplierId: undefined,
      supplierName: undefined,
      imageUrl: undefined,
      price: 0,
      note: '',
      active: false,
      optional: null,
      created: sampleDate,
      meta: { a: 1, b: undefined, nested: { keep: true, drop: undefined } },
      items: [{ sku: 'DL-1', tag: undefined }, undefined, { sku: 'DL-2' }],
    });

    expect('supplierId' in cleaned).toBe(false);
    expect('supplierName' in cleaned).toBe(false);
    expect('imageUrl' in cleaned).toBe(false);
    expect(cleaned.price).toBe(0);
    expect(cleaned.note).toBe('');
    expect(cleaned.active).toBe(false);
    expect(cleaned.optional).toBeNull();
    expect(cleaned.created).toBe(sampleDate);
    expect('b' in cleaned.meta).toBe(false);
    expect('drop' in cleaned.meta.nested).toBe(false);
    expect(cleaned.items).toEqual([{ sku: 'DL-1' }, { sku: 'DL-2' }]);

    // Simulate a stuck legacy FAILED products • CREATE item with undefined fields
    await db.syncQueue.clear();
    const stuckId = 'stuck-product-op-1';
    await db.syncQueue.put({
      id: stuckId,
      collection: 'products',
      docId: 'prod-stuck-1',
      operation: 'CREATE',
      payload: {
        id: 'prod-stuck-1',
        name: 'Test Abaya',
        supplierId: undefined,
        supplierName: undefined,
        imageUrl: undefined,
        nested: { x: 1, y: undefined },
      },
      createdAt: new Date().toISOString(),
      deviceId: 'DEV-A',
      employeeId: owner.id,
      attempts: 1,
      lastError: 'Function setDoc() called with invalid data. Unsupported field value: undefined',
      status: 'FAILED',
    });

    const healed = await syncEngine.sanitizeQueuedItems();
    expect(healed).toBe(1);
    const healedItem = await db.syncQueue.get(stuckId);
    expect(healedItem?.status).toBe('PENDING');
    expect(healedItem?.lastError).toBeUndefined();
    expect('supplierId' in (healedItem?.payload || {})).toBe(false);
    expect('y' in ((healedItem?.payload?.nested as Record<string, unknown>) || {})).toBe(false);

    const res = await syncEngine.syncPending(async (item) => {
      // Ensure zero undefined keys anywhere in transmitted payload
      expect('supplierId' in item.payload).toBe(false);
      expect('imageUrl' in item.payload).toBe(false);
      expect('y' in (item.payload.nested as Record<string, unknown>)).toBe(false);
      return { ok: true };
    });
    expect(res.synced).toBe(1);
    expect(res.failed).toBe(0);
    expect((await syncEngine.getSnapshot()).badge).toBe('GREEN');
  });

  it('Suppliers: edit, delete unlinked (syncs DELETE), archive/restore linked, and enforce OWNER-only hard delete', async () => {
    const managerEmp = await createOrUpdateEmployee(owner, {
      name: 'سارة مديرة',
      email: 'manager@dalliluxe.dz',
      phone: '0660112233',
      role: 'MANAGER',
      active: true,
      maxDiscountPct: 30,
    });
    const manager: Actor = { id: managerEmp.id, name: managerEmp.name, role: 'MANAGER', maxDiscountPct: 30 };

    // 1. Create unlinked supplier
    const s1 = await saveSupplier(owner, {
      name: 'Atelier Oran',
      phone: '0550111222',
      address: 'Oran',
      notes: 'Initial note',
    });
    expect(s1.active).toBe(true);
    expect(s1.version).toBe(1);

    // Simulate existing financial totals to verify edit preserves them
    await db.suppliers.update(s1.id, { totalPurchased: 50000, totalDebt: 12000 });

    // 2. Edit supplier (as MANAGER) updates fields, increments version, preserves totals, and enqueues UPDATE
    const edited = await saveSupplier(manager, {
      id: s1.id,
      name: 'Atelier Oran Luxe',
      phone: '0550999888',
      address: 'Oran Centre',
      notes: 'Updated note',
    });
    expect(edited.name).toBe('Atelier Oran Luxe');
    expect(edited.phone).toBe('0550999888');
    expect(edited.address).toBe('Oran Centre');
    expect(edited.version).toBe(2);
    expect(edited.totalPurchased).toBe(50000);
    expect(edited.totalDebt).toBe(12000);

    const editQueue = await db.syncQueue
      .where('docId')
      .equals(s1.id)
      .filter((q) => q.collection === 'suppliers' && q.operation === 'UPDATE')
      .toArray();
    expect(editQueue.length).toBe(1);

    // 3. Supplier with linked debt cannot be hard deleted
    const linkedDebtCounts = await getSupplierLinkedCounts(s1.id);
    expect(linkedDebtCounts.hasDebt).toBe(true);
    expect(linkedDebtCounts.total).toBeGreaterThan(0);
    await expect(deleteSupplier(owner, s1.id)).rejects.toThrow('SUPPLIER_HAS_LINKED_RECORDS');

    // 4. Manager can archive & restore linked supplier, enqueuing UPDATE
    const archived = await setSupplierActive(manager, s1.id, false);
    expect(archived.active).toBe(false);
    expect(archived.deleted).toBe(true);
    const restored = await setSupplierActive(manager, s1.id, true);
    expect(restored.active).toBe(true);
    expect(restored.deleted).toBe(false);

    // 5. Unlinked supplier with linked product is also blocked from hard delete
    const s2 = await saveSupplier(owner, {
      name: 'Boutique Setif',
      phone: '0553222333',
      address: 'Setif',
      notes: '',
    });
    await saveProductWithVariants(owner, {
      name: 'Linen Tunic',
      code: 'TUN-01',
      categoryId: 'cat-shirts',
      categoryName: 'قمصان',
      purchasePrice: 2000,
      sellingPrice: 4000,
      description: '',
      supplierId: s2.id,
      supplierName: s2.name,
      variants: [{ color: 'White', colorHex: '#FFFFFF', size: 'M', quantity: 3 }],
    });
    const prodCounts = await getSupplierLinkedCounts(s2.id);
    expect(prodCounts.products).toBe(1);
    await expect(deleteSupplier(owner, s2.id)).rejects.toThrow('SUPPLIER_HAS_LINKED_RECORDS');

    // 6. Clean unlinked supplier: MANAGER blocked (UNAUTHORIZED), OWNER succeeds & enqueues DELETE
    const s3 = await saveSupplier(owner, {
      name: 'Temp Supplier',
      phone: '0554000111',
      address: 'Algiers',
      notes: '',
    });
    expect((await getSupplierLinkedCounts(s3.id)).total).toBe(0);
    await expect(deleteSupplier(manager, s3.id)).rejects.toThrow('UNAUTHORIZED');
    expect(await db.suppliers.get(s3.id)).toBeDefined();

    await deleteSupplier(owner, s3.id);
    expect(await db.suppliers.get(s3.id)).toBeUndefined();
    const deleteQueue = await db.syncQueue
      .where('docId')
      .equals(s3.id)
      .filter((q) => q.collection === 'suppliers' && q.operation === 'DELETE')
      .toArray();
    expect(deleteQueue.length).toBe(1);
  });

  it('Categories: quick create/edit (Arabic fallback for French), in-use guard, and OWNER-only delete sync', async () => {
    const managerEmp = await createOrUpdateEmployee(owner, {
      name: 'لينا مديرة',
      email: 'lina@dalliluxe.dz',
      phone: '0661112233',
      role: 'MANAGER',
      active: true,
      maxDiscountPct: 30,
    });
    const manager: Actor = { id: managerEmp.id, name: managerEmp.name, role: 'MANAGER', maxDiscountPct: 30 };

    // Blank Arabic name rejected
    await expect(saveCategory(owner, { nameAr: '   ' })).rejects.toThrow('CATEGORY_NAME_REQUIRED');

    // Quick create with Arabic only falls back to Arabic for nameFr
    const cat = await saveCategory(manager, { nameAr: 'قفاطين' });
    expect(cat.nameAr).toBe('قفاطين');
    expect(cat.nameFr).toBe('قفاطين');

    // Edit adds French name & increments version
    const updated = await saveCategory(manager, { id: cat.id, nameAr: 'قفاطين فاخرة', nameFr: 'Caftans' });
    expect(updated.version).toBe(2);
    expect(updated.nameFr).toBe('Caftans');

    // Category used by a product cannot be deleted
    await saveProductWithVariants(owner, {
      name: 'Royal Caftan',
      code: 'CFT-01',
      categoryId: cat.id,
      categoryName: cat.nameAr,
      purchasePrice: 8000,
      sellingPrice: 15000,
      description: '',
      variants: [{ color: 'Gold', colorHex: '#C6A46C', size: 'M', quantity: 2 }],
    });
    await expect(deleteCategory(owner, cat.id)).rejects.toThrow('CATEGORY_IN_USE');

    // Unused category: MANAGER blocked, OWNER deletes and enqueues DELETE
    const unused = await saveCategory(owner, { nameAr: 'شالات' });
    await expect(deleteCategory(manager, unused.id)).rejects.toThrow('UNAUTHORIZED');
    await deleteCategory(owner, unused.id);
    expect(await db.categories.get(unused.id)).toBeUndefined();
    const q = await db.syncQueue
      .where('docId')
      .equals(unused.id)
      .filter((x) => x.collection === 'categories' && x.operation === 'DELETE')
      .toArray();
    expect(q.length).toBe(1);
  });

  it('Deliveries: 69 wilayas & 1541 communes, SENT reserves stock, DELIVERED creates Sale, RETURNED restores stock without inflating sales', async () => {
    // 1. Official 69 wilayas & 1541 communes (Loi 26-06 / Décret 26-206)
    expect(ALGERIA_WILAYAS).toHaveLength(69);
    expect(ALGERIA_COMMUNES).toHaveLength(1541);
    expect(getCommunesByWilaya(60)).toHaveLength(8); // Barika
    expect(getCommunesByWilaya(67)).toHaveLength(21); // Ksar El Boukhari
    expect(getCommunesByWilaya(68)).toHaveLength(23); // Bou Saâda
    expect(getCommunesByWilaya(26)).toHaveLength(43); // Médéa
    for (let code = 1; code <= 69; code++) {
      expect(getCommunesByWilaya(code).length).toBeGreaterThan(0);
    }

    const { variants } = await saveProductWithVariants(owner, {
      name: 'Velvet Dress',
      code: 'VLV-01',
      categoryId: 'cat-dresses',
      categoryName: 'فساتين',
      purchasePrice: 4000,
      sellingPrice: 9000,
      description: '',
      variants: [{ color: 'Black', colorHex: '#171717', size: 'M', quantity: 10 }],
    });
    const v = variants[0];
    const w60 = ALGERIA_WILAYAS.find((w) => w.code === 60)!;
    const c60 = getCommunesByWilaya(60)[0];

    // 2. Dispatch order #1 to Wilaya 60 (Barika): stock 10 -> 8, NOT in sales/revenue yet
    const o1 = await createDeliveryOrder(cashier, {
      customerName: 'مريم بن عمر',
      customerPhone: '0551223344',
      wilayaCode: w60.code,
      wilayaNameAr: w60.ar,
      wilayaNameFr: w60.fr,
      communeId: c60.id,
      communeNameAr: c60.ar,
      communeNameFr: c60.fr,
      deliveryCompany: 'Yalidine',
      deliveryFee: 700,
      discountAmount: 1000,
      items: [{ variantId: v.id, quantity: 2 }],
    });
    expect(o1.status).toBe('SENT');
    expect(o1.subtotal).toBe(18000);
    expect(o1.productTotal).toBe(17000);
    expect(o1.totalCod).toBe(17700);
    expect((await db.productVariants.get(v.id))?.quantity).toBe(8);

    const beforeDelivery = await computeFinancialSummary(todayISO(), todayISO());
    expect(beforeDelivery.totalRevenue).toBe(0);

    // 3. Mark order #1 DELIVERED -> creates Sale, counts in revenue/profit, NO double stock deduction
    const { order: delivered, sale } = await markDeliveryDelivered(cashier, o1.id, 'CASH');
    expect(delivered.status).toBe('DELIVERED');
    expect(delivered.saleId).toBe(sale.id);
    expect(sale.total).toBe(17000);
    expect(sale.costOfGoodsSold).toBe(8000);
    expect(sale.grossProfit).toBe(9000);
    expect((await db.productVariants.get(v.id))?.quantity).toBe(8); // Still 8!

    const afterDelivery = await computeFinancialSummary(todayISO(), todayISO());
    expect(afterDelivery.totalRevenue).toBe(17000);
    expect(afterDelivery.costOfGoodsSold).toBe(8000);
    expect(afterDelivery.grossProfit).toBe(9000);
    expect(afterDelivery.cashReceived).toBe(17000);

    // Delivered order is immutable against delete
    await expect(deleteDeliveryOrder(owner, o1.id)).rejects.toThrow('DELIVERED_ORDER_IMMUTABLE');

    // 4. Dispatch order #2 then mark RETURNED (روتور) with restock: stock 8 -> 7 -> 8, revenue unchanged
    const o2 = await createDeliveryOrder(cashier, {
      customerName: 'سعاد حداد',
      customerPhone: '0661998877',
      wilayaCode: 16,
      wilayaNameAr: 'الجزائر',
      wilayaNameFr: 'Alger',
      communeId: getCommunesByWilaya(16)[0].id,
      communeNameAr: getCommunesByWilaya(16)[0].ar,
      communeNameFr: getCommunesByWilaya(16)[0].fr,
      items: [{ variantId: v.id, quantity: 1 }],
    });
    expect((await db.productVariants.get(v.id))?.quantity).toBe(7);

    const returned = await markDeliveryReturned(cashier, o2.id, { reason: 'لا يرد على الهاتف', restock: true });
    expect(returned.status).toBe('RETURNED');
    expect(returned.restocked).toBe(true);
    expect((await db.productVariants.get(v.id))?.quantity).toBe(8);

    const afterReturn = await computeFinancialSummary(todayISO(), todayISO());
    expect(afterReturn.totalRevenue).toBe(17000); // Unchanged! Not subtracted from sales!

    // Double transition rejected
    await expect(markDeliveryDelivered(cashier, o2.id, 'CASH')).rejects.toThrow('INVALID_ORDER_STATUS');

    // 5. Delete SENT order restores stock (OWNER only)
    const o3 = await createDeliveryOrder(owner, {
      customerName: 'Test Cancel',
      customerPhone: '0770000000',
      wilayaCode: 31,
      wilayaNameAr: 'وهران',
      wilayaNameFr: 'Oran',
      communeId: getCommunesByWilaya(31)[0].id,
      communeNameAr: getCommunesByWilaya(31)[0].ar,
      communeNameFr: getCommunesByWilaya(31)[0].fr,
      items: [{ variantId: v.id, quantity: 2 }],
    });
    expect((await db.productVariants.get(v.id))?.quantity).toBe(6);
    await expect(deleteDeliveryOrder(cashier, o3.id)).rejects.toThrow('UNAUTHORIZED');
    await deleteDeliveryOrder(owner, o3.id);
    expect(await db.deliveryOrders.get(o3.id)).toBeUndefined();
    expect((await db.productVariants.get(v.id))?.quantity).toBe(8);
  });

  it('Deliveries: free-text parcel content & edit work without pre-saved inventory products', async () => {
    const customOrder = await createDeliveryOrder(cashier, {
      customerName: 'نور الهدى',
      customerPhone: '0559112233',
      wilayaCode: 69,
      wilayaNameAr: 'الأبيض سيدي الشيخ',
      wilayaNameFr: 'El Abiodh Sidi Cheikh',
      communeId: getCommunesByWilaya(69)[0].id,
      communeNameAr: getCommunesByWilaya(69)[0].ar,
      communeNameFr: getCommunesByWilaya(69)[0].fr,
      parcelContent: 'فستان عنابي L + شال ذهبي',
      manualProductTotal: 6500,
      deliveryFee: 800,
      items: [],
    });

    expect(customOrder.items).toHaveLength(0);
    expect(customOrder.parcelContent).toBe('فستان عنابي L + شال ذهبي');
    expect(customOrder.productTotal).toBe(6500);
    expect(customOrder.totalCod).toBe(7300);

    // Edit parcel content and total
    const edited = await updateDeliveryOrder(cashier, customOrder.id, {
      customerName: 'نور الهدى',
      customerPhone: '0559112233',
      wilayaCode: 69,
      wilayaNameAr: 'الأبيض سيدي الشيخ',
      wilayaNameFr: 'El Abiodh Sidi Cheikh',
      communeId: getCommunesByWilaya(69)[0].id,
      communeNameAr: getCommunesByWilaya(69)[0].ar,
      communeNameFr: getCommunesByWilaya(69)[0].fr,
      parcelContent: 'فستان عنابي L + شال ذهبي + حقيبة صغيرة',
      manualProductTotal: 8000,
      deliveryFee: 800,
      discountAmount: 500,
    });
    expect(edited.version).toBe(2);
    expect(edited.parcelContent).toBe('فستان عنابي L + شال ذهبي + حقيبة صغيرة');
    expect(edited.productTotal).toBe(7500);
    expect(edited.totalCod).toBe(8300);

    // Return on free-text parcel sets restocked: false
    const retOrder = await createDeliveryOrder(cashier, {
      customerName: 'هاجر',
      customerPhone: '0662001122',
      wilayaCode: 16,
      wilayaNameAr: 'الجزائر',
      wilayaNameFr: 'Alger',
      communeId: getCommunesByWilaya(16)[0].id,
      communeNameAr: getCommunesByWilaya(16)[0].ar,
      communeNameFr: getCommunesByWilaya(16)[0].fr,
      parcelContent: 'قميص أبيض M',
      manualProductTotal: 3500,
      items: [],
    });
    const returned = await markDeliveryReturned(cashier, retOrder.id, { reason: 'رقم مغلق', restock: true });
    expect(returned.status).toBe('RETURNED');
    expect(returned.restocked).toBe(false);

    // Deliver free-text parcel converts into real Sale with custom itemsSummary
    const { sale } = await markDeliveryDelivered(cashier, edited.id, 'CASH');
    expect(sale.total).toBe(7500);
    expect(sale.itemsSummary).toBe('فستان عنابي L + شال ذهبي + حقيبة صغيرة');
    const summary = await computeFinancialSummary(todayISO(), todayISO());
    expect(summary.totalRevenue).toBe(7500);
  });

  it('Customers: OWNER can delete customers (including those with debt) and syncs DELETE; non-owners blocked', async () => {
    const managerEmp = await createOrUpdateEmployee(owner, {
      name: 'آمنة مديرة',
      email: 'amna@dalliluxe.dz',
      phone: '0663112233',
      role: 'MANAGER',
      active: true,
      maxDiscountPct: 30,
    });
    const manager: Actor = { id: managerEmp.id, name: managerEmp.name, role: 'MANAGER', maxDiscountPct: 30 };

    const cust = await saveCustomer(owner, {
      name: 'زبونة تجريبية',
      phone: '0550998877',
      address: 'Algiers',
      notes: 'Demo debt',
    });
    await db.customers.update(cust.id, { totalDebt: 4500 });

    // Non-owners cannot delete customers
    await expect(deleteCustomer(cashier, cust.id)).rejects.toThrow('UNAUTHORIZED');
    await expect(deleteCustomer(manager, cust.id)).rejects.toThrow('UNAUTHORIZED');
    expect(await db.customers.get(cust.id)).toBeDefined();

    // Owner deletes customer even with debt, enqueues DELETE, logs audit
    await deleteCustomer(owner, cust.id);
    expect(await db.customers.get(cust.id)).toBeUndefined();
    const deleteQueue = await db.syncQueue
      .where('docId')
      .equals(cust.id)
      .filter((q) => q.collection === 'customers' && q.operation === 'DELETE')
      .toArray();
    expect(deleteQueue.length).toBe(1);
    const logs = await db.auditLogs
      .where('relatedId')
      .equals(cust.id)
      .filter((l) => l.action === 'CUSTOMER_DELETED')
      .toArray();
    expect(logs.length).toBe(1);
  });
});
