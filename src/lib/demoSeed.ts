import { db } from '@/db/schema';
import {
  completeSale,
  createExpense,
  createOrUpdateEmployee,
  initializeOwnerAccount,
  saveCustomer,
  saveProductWithVariants,
  saveSupplier,
  updateSettings,
} from '@/db/operations';
import { daysAgoISO, todayISO } from '@/lib/utils';

/**
 * SEPARATE DEMO ENVIRONMENT SEEDER
 * Never loaded automatically into real business stores!
 * Triggered explicitly by the user via "Load Demo Data" in Onboarding or Settings.
 */
export async function loadDemoEnvironment(): Promise<void> {
  const { employee: owner } = await initializeOwnerAccount({
    storeName: "D'alli luxe",
    ownerName: 'أمينة بن علي',
    email: 'owner@chic-collection.dz',
    phone: '0550 12 34 56',
  });

  const ownerActor = { id: owner.id, name: owner.name, role: 'OWNER' as const, maxDiscountPct: 100 };

  const manager = await createOrUpdateEmployee(ownerActor, {
    name: 'سارة بوزيد',
    email: 'manager@chic-collection.dz',
    phone: '0661 23 45 67',
    role: 'MANAGER',
    active: true,
    maxDiscountPct: 30,
  });

  const cashier = await createOrUpdateEmployee(ownerActor, {
    name: 'ياسمين قاسمي',
    email: 'cashier@chic-collection.dz',
    phone: '0770 34 56 78',
    role: 'CASHIER',
    active: true,
    maxDiscountPct: 10,
  });

  const cashierActor = { id: cashier.id, name: cashier.name, role: 'CASHIER' as const, maxDiscountPct: 10 };
  const managerActor = { id: manager.id, name: manager.name, role: 'MANAGER' as const, maxDiscountPct: 30 };

  // Suppliers
  const sup1 = await saveSupplier(ownerActor, {
    name: 'دار الأناقة — الجزائر',
    phone: '0551 88 99 00',
    address: 'الحراش، الجزائر العاصمة',
    notes: 'فساتين سهرة وعبايات فاخرة',
  });
  const sup2 = await saveSupplier(ownerActor, {
    name: 'مودا اسطنبول للاستيراد',
    phone: '0662 77 44 11',
    address: 'وهران',
    notes: 'أطقم تركية وبلوزات موسمية',
  });

  const cats = await db.categories.toArray();
  const findCat = (keyword: string) =>
    cats.find((c) => c.nameAr.includes(keyword)) || cats[0];

  const dressCat = findCat('فساتين');
  const abayaCat = findCat('عبايات');
  const setCat = findCat('أطقم');
  const blouseCat = findCat('قمصان');
  const coatCat = findCat('معاطف');

  // Realistic Algerian women's clothing products with size/color variants
  const p1 = await saveProductWithVariants(ownerActor, {
    name: 'فستان سهرة ساتان كلاسيكي',
    code: 'DRS-001',
    categoryId: dressCat.id,
    categoryName: dressCat.nameAr,
    purchasePrice: 4800,
    sellingPrice: 8900,
    description: 'فستان سهرة طويل من الساتان الفاخر بقصة انسيابية أنيقة',
    supplierId: sup1.id,
    supplierName: sup1.name,
    variants: [
      { size: 'S', color: 'أسود', colorHex: '#171717', quantity: 4 },
      { size: 'M', color: 'أسود', colorHex: '#171717', quantity: 6 },
      { size: 'L', color: 'أسود', colorHex: '#171717', quantity: 3 },
      { size: 'S', color: 'بيج', colorHex: '#D8C8B4', quantity: 4 },
      { size: 'M', color: 'بيج', colorHex: '#D8C8B4', quantity: 5 },
      { size: 'L', color: 'بيج', colorHex: '#D8C8B4', quantity: 2 },
      { size: 'M', color: 'عنابي', colorHex: '#6B2430', quantity: 1 },
    ],
  });

  const p2 = await saveProductWithVariants(ownerActor, {
    name: 'عباية لينن فاخرة بتطريز ذهبي',
    code: 'ABY-014',
    categoryId: abayaCat.id,
    categoryName: abayaCat.nameAr,
    purchasePrice: 3600,
    sellingPrice: 6800,
    description: 'عباية صيفية من قماش اللينن الطبيعي بتفاصيل ذهبية ناعمة',
    supplierId: sup1.id,
    supplierName: sup1.name,
    variants: [
      { size: 'S', color: 'بيج', colorHex: '#D8C8B4', quantity: 5 },
      { size: 'M', color: 'بيج', colorHex: '#D8C8B4', quantity: 4 },
      { size: 'L', color: 'بيج', colorHex: '#D8C8B4', quantity: 3 },
      { size: 'XL', color: 'أسود', colorHex: '#171717', quantity: 2 },
      { size: 'M', color: 'زيتوني', colorHex: '#5A6340', quantity: 1 },
    ],
  });

  const p3 = await saveProductWithVariants(ownerActor, {
    name: 'طقم تايور رسمي مزدوج',
    code: 'SET-022',
    categoryId: setCat.id,
    categoryName: setCat.nameAr,
    purchasePrice: 5400,
    sellingPrice: 9800,
    description: 'بليزر قصير مع بنطلون عالي الخصر من قماش الكريب التركي',
    supplierId: sup2.id,
    supplierName: sup2.name,
    variants: [
      { size: 'S', color: 'عاجي', colorHex: '#EFECE3', quantity: 3 },
      { size: 'M', color: 'عاجي', colorHex: '#EFECE3', quantity: 4 },
      { size: 'L', color: 'كحلي', colorHex: '#1E2A44', quantity: 3 },
      { size: 'M', color: 'بني', colorHex: '#6F4E37', quantity: 2 },
    ],
  });

  const p4 = await saveProductWithVariants(ownerActor, {
    name: 'بلوزة حرير ناعمة',
    code: 'BLS-009',
    categoryId: blouseCat.id,
    categoryName: blouseCat.nameAr,
    purchasePrice: 1800,
    sellingPrice: 3600,
    description: 'قميص نسائي بأكمام منفوخة وأزرار ذهبية صغيرة',
    supplierId: sup2.id,
    supplierName: sup2.name,
    variants: [
      { size: 'XS', color: 'أبيض', colorHex: '#FAF8F5', quantity: 3 },
      { size: 'S', color: 'أبيض', colorHex: '#FAF8F5', quantity: 5 },
      { size: 'M', color: 'وردي هادئ', colorHex: '#D9AEB5', quantity: 4 },
      { size: 'L', color: 'وردي هادئ', colorHex: '#D9AEB5', quantity: 1 },
    ],
  });

  const p5 = await saveProductWithVariants(ownerActor, {
    name: 'معطف ترنش كلاسيكي',
    code: 'COT-005',
    categoryId: coatCat.id,
    categoryName: coatCat.nameAr,
    purchasePrice: 6200,
    sellingPrice: 11500,
    description: 'ترنش كوت مقاوم للرياح مع حزام خصر وتفاصيل فاخرة',
    supplierId: sup2.id,
    supplierName: sup2.name,
    variants: [
      { size: 'S', color: 'بيج', colorHex: '#D8C8B4', quantity: 2 },
      { size: 'M', color: 'بيج', colorHex: '#D8C8B4', quantity: 3 },
      { size: 'L', color: 'أسود', colorHex: '#171717', quantity: 2 },
    ],
  });

  // Customers
  const c1 = await saveCustomer(ownerActor, {
    name: 'نادية منصوري',
    phone: '0552 11 22 33',
    address: 'حيدرة، الجزائر',
    notes: 'زبونة دائمة — تفضل مقاس M',
  });
  const c2 = await saveCustomer(ownerActor, {
    name: 'إيمان بلقاسم',
    phone: '0663 44 55 66',
    address: 'بئر مراد رايس',
    notes: 'مهتمة بفساتين السهرة',
  });
  const c3 = await saveCustomer(ownerActor, {
    name: 'خديجة حمداني',
    phone: '0771 99 88 77',
    address: 'باب الزوار',
    notes: '',
  });

  // Helper to backdate created records for realistic charts
  const backdateSale = async (saleId: string, daysAgo: number) => {
    const target = `${daysAgoISO(daysAgo)}T14:25:00.000Z`;
    await db.sales.update(saleId, { createdAt: target, updatedAt: target });
    const items = await db.saleItems.where('saleId').equals(saleId).toArray();
    for (const i of items) await db.saleItems.update(i.id, { createdAt: target });
    const pays = await db.payments.where('relatedId').equals(saleId).toArray();
    for (const p of pays) await db.payments.update(p.id, { createdAt: target, date: daysAgoISO(daysAgo) });
  };

  // Sample sales over the last few days
  const s1 = await completeSale(cashierActor, {
    cart: [
      {
        variantId: p1.variants[1].id,
        productId: p1.product.id,
        productName: p1.product.name,
        sku: p1.variants[1].sku,
        size: p1.variants[1].size,
        color: p1.variants[1].color,
        colorHex: p1.variants[1].colorHex,
        availableStock: p1.variants[1].quantity,
        unitPurchasePrice: p1.product.purchasePrice,
        unitSellingPrice: p1.product.sellingPrice,
        quantity: 1,
      },
      {
        variantId: p4.variants[1].id,
        productId: p4.product.id,
        productName: p4.product.name,
        sku: p4.variants[1].sku,
        size: p4.variants[1].size,
        color: p4.variants[1].color,
        colorHex: p4.variants[1].colorHex,
        availableStock: p4.variants[1].quantity,
        unitPurchasePrice: p4.product.purchasePrice,
        unitSellingPrice: p4.product.sellingPrice,
        quantity: 2,
      },
    ],
    customerId: c1.id,
    customerName: c1.name,
    payments: [{ method: 'CASH', amount: 16100 }],
  });
  await backdateSale(s1.sale.id, 0);

  const s2 = await completeSale(managerActor, {
    cart: [
      {
        variantId: p3.variants[1].id,
        productId: p3.product.id,
        productName: p3.product.name,
        sku: p3.variants[1].sku,
        size: p3.variants[1].size,
        color: p3.variants[1].color,
        colorHex: p3.variants[1].colorHex,
        availableStock: p3.variants[1].quantity,
        unitPurchasePrice: p3.product.purchasePrice,
        unitSellingPrice: p3.product.sellingPrice,
        quantity: 1,
      },
    ],
    customerId: c2.id,
    customerName: c2.name,
    payments: [{ method: 'CASH', amount: 5000 }], // Partial payment leaving 4,800 DZD debt
  });
  await backdateSale(s2.sale.id, 0);

  const s3 = await completeSale(cashierActor, {
    cart: [
      {
        variantId: p2.variants[0].id,
        productId: p2.product.id,
        productName: p2.product.name,
        sku: p2.variants[0].sku,
        size: p2.variants[0].size,
        color: p2.variants[0].color,
        colorHex: p2.variants[0].colorHex,
        availableStock: p2.variants[0].quantity,
        unitPurchasePrice: p2.product.purchasePrice,
        unitSellingPrice: p2.product.sellingPrice,
        quantity: 2,
      },
    ],
    customerId: c3.id,
    customerName: c3.name,
    payments: [{ method: 'CARD', amount: 13600 }],
  });
  await backdateSale(s3.sale.id, 1);

  const s4 = await completeSale(ownerActor, {
    cart: [
      {
        variantId: p5.variants[1].id,
        productId: p5.product.id,
        productName: p5.product.name,
        sku: p5.variants[1].sku,
        size: p5.variants[1].size,
        color: p5.variants[1].color,
        colorHex: p5.variants[1].colorHex,
        availableStock: p5.variants[1].quantity,
        unitPurchasePrice: p5.product.purchasePrice,
        unitSellingPrice: p5.product.sellingPrice,
        quantity: 1,
      },
      {
        variantId: p1.variants[4].id,
        productId: p1.product.id,
        productName: p1.product.name,
        sku: p1.variants[4].sku,
        size: p1.variants[4].size,
        color: p1.variants[4].color,
        colorHex: p1.variants[4].colorHex,
        availableStock: p1.variants[4].quantity,
        unitPurchasePrice: p1.product.purchasePrice,
        unitSellingPrice: p1.product.sellingPrice,
        quantity: 1,
      },
    ],
    payments: [{ method: 'CASH', amount: 20400 }],
  });
  await backdateSale(s4.sale.id, 2);

  const s5 = await completeSale(cashierActor, {
    cart: [
      {
        variantId: p4.variants[2].id,
        productId: p4.product.id,
        productName: p4.product.name,
        sku: p4.variants[2].sku,
        size: p4.variants[2].size,
        color: p4.variants[2].color,
        colorHex: p4.variants[2].colorHex,
        availableStock: p4.variants[2].quantity,
        unitPurchasePrice: p4.product.purchasePrice,
        unitSellingPrice: p4.product.sellingPrice,
        quantity: 2,
      },
    ],
    payments: [{ method: 'CASH', amount: 7200 }],
  });
  await backdateSale(s5.sale.id, 4);

  // Realistic Expenses
  await createExpense(ownerActor, {
    description: 'فاتورة الكهرباء والإنترنت للمحل',
    amount: 2800,
    category: 'ELECTRICITY',
    date: todayISO(),
    paymentMethod: 'CASH',
  });
  await createExpense(ownerActor, {
    description: 'إيجار المحل الشهري',
    amount: 45000,
    category: 'RENT',
    date: daysAgoISO(3),
    paymentMethod: 'TRANSFER',
  });
  await createExpense(ownerActor, {
    description: 'إعلانات إنستغرام وتصوير التشكيلة',
    amount: 6500,
    category: 'MARKETING',
    date: daysAgoISO(1),
    paymentMethod: 'CARD',
  });

  await updateSettings(ownerActor, { isDemoMode: true });
}
