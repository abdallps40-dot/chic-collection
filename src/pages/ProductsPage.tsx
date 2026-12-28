import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowUpDown,
  Download,
  Edit2,
  FolderPlus,
  History,
  ImagePlus,
  Plus,
  QrCode,
  Search,
  Shirt,
  Trash2,
  Upload,
} from 'lucide-react';
import { db } from '@/db/schema';
import {
  adjustVariantStock,
  deleteCategory,
  deleteProduct,
  saveCategory,
  saveProductWithVariants,
  type VariantInput,
} from '@/db/operations';
import { syncEngine } from '@/db/syncEngine';
import { useApp } from '@/contexts/AppContext';
import { COLOR_PALETTE_PRESETS, hasPermission } from '@/lib/permissions';
import { calcMargin, formatDZD } from '@/lib/money';
import { exportInventoryExcel } from '@/lib/export';
import { generateBarcode, generateId, generateSku } from '@/lib/ids';
import { compressImageToDataUrl, formatDateTime } from '@/lib/utils';
import { SIZES, type Category, type Product, type ProductVariant, type SizeOption } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { QrScannerModal } from '@/components/ui/QrScannerModal';

export const ProductsPage: React.FC = () => {
  const { actor, employee, lang, t, notify } = useApp();
  const canManage = hasPermission(employee?.role, 'products:manage');
  const canViewCost = hasPermission(employee?.role, 'products:view_cost');
  const canDelete = hasPermission(employee?.role, 'products:delete');
  const canAdjust = hasPermission(employee?.role, 'inventory:adjust');

  const products = useLiveQuery(
    () => db.products.filter((p) => p.active && !p.deleted).reverse().sortBy('createdAt'),
    []
  ) || [];
  const variants = useLiveQuery(
    () => db.productVariants.filter((v) => v.active && !v.deleted).toArray(),
    []
  ) || [];
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) || [];
  const suppliers = useLiveQuery(
    () => db.suppliers.filter((s) => s.active !== false && !s.deleted).toArray(),
    []
  ) || [];

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [sizeFilter, setSizeFilter] = useState('ALL');
  const [colorFilter, setColorFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<ProductVariant | null>(null);
  const [adjustQty, setAdjustQty] = useState('0');
  const [adjustReason, setAdjustReason] = useState('');
  const [historyProductId, setHistoryProductId] = useState<string | null>(null);

  // Quick Category Manager State
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catNameAr, setCatNameAr] = useState('');
  const [catNameFr, setCatNameFr] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [deleteCatTarget, setDeleteCatTarget] = useState<Category | null>(null);

  // QR / Barcode Scanner State
  const [scannerMode, setScannerMode] = useState<'search' | 'barcode' | null>(null);

  const movements = useLiveQuery(
    async () =>
      historyProductId
        ? db.stockMovements.where('productId').equals(historyProductId).reverse().sortBy('createdAt')
        : [],
    [historyProductId]
  ) || [];

  // Product Form State
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [formVariants, setFormVariants] = useState<VariantInput[]>([]);
  const [newColorName, setNewColorName] = useState('أسود');
  const [newColorHex, setNewColorHex] = useState('#171717');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const variantsByProduct = useMemo(() => {
    const map = new Map<string, ProductVariant[]>();
    for (const v of variants) {
      const list = map.get(v.productId) || [];
      list.push(v);
      map.set(v.productId, list);
    }
    return map;
  }, [variants]);

  const allColors = useMemo(
    () => Array.from(new Set(variants.map((v) => v.color))).filter(Boolean),
    [variants]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'ALL' && p.categoryId !== catFilter) return false;
      const pVars = variantsByProduct.get(p.id) || [];
      if (sizeFilter !== 'ALL' && !pVars.some((v) => v.size === sizeFilter)) return false;
      if (colorFilter !== 'ALL' && !pVars.some((v) => v.color === colorFilter)) return false;
      if (q) {
        const matchProduct =
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q);
        const matchVar = pVars.some(
          (v) => v.sku.toLowerCase().includes(q) || v.barcode.toLowerCase().includes(q)
        );
        if (!matchProduct && !matchVar) return false;
      }
      return true;
    });
  }, [products, variantsByProduct, search, catFilter, sizeFilter, colorFilter]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setCode(`DL-${String(products.length + 1).padStart(3, '0')}`);
    setBarcode(generateBarcode());
    setCategoryId(categories[0]?.id || '');
    setSupplierId('');
    setPurchasePrice('');
    setSellingPrice('');
    setDescription('');
    setImageUrl('');
    setFormVariants([
      { size: 'S', color: lang === 'ar' ? 'أسود' : 'Noir', colorHex: '#171717', quantity: 0 },
      { size: 'M', color: lang === 'ar' ? 'أسود' : 'Noir', colorHex: '#171717', quantity: 0 },
      { size: 'L', color: lang === 'ar' ? 'أسود' : 'Noir', colorHex: '#171717', quantity: 0 },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setName(product.name);
    setCode(product.code);
    setBarcode(product.barcode);
    setCategoryId(product.categoryId);
    setSupplierId(product.supplierId || '');
    setPurchasePrice(String(product.purchasePrice));
    setSellingPrice(String(product.sellingPrice));
    setDescription(product.description);
    setImageUrl(product.imageUrl || '');
    const pVars = variantsByProduct.get(product.id) || [];
    setFormVariants(
      pVars.map((v) => ({
        id: v.id,
        size: v.size,
        color: v.color,
        colorHex: v.colorHex,
        quantity: v.quantity,
        sku: v.sku,
        barcode: v.barcode,
        lowStockThreshold: v.lowStockThreshold,
      }))
    );
    setModalOpen(true);
  };

  const addColorGroup = () => {
    if (!newColorName.trim()) return;
    const toAdd: VariantInput[] = (['S', 'M', 'L'] as SizeOption[]).map((size) => ({
      size,
      color: newColorName.trim(),
      colorHex: newColorHex,
      quantity: 0,
      sku: generateSku(code || 'PRD', newColorName.trim(), size),
      barcode: generateBarcode(),
    }));
    setFormVariants((prev) => [...prev, ...toAdd]);
  };

  const addSingleVariant = () => {
    setFormVariants((prev) => [
      ...prev,
      {
        size: 'M',
        color: newColorName.trim() || (lang === 'ar' ? 'أسود' : 'Noir'),
        colorHex: newColorHex,
        quantity: 0,
        barcode: generateBarcode(),
      },
    ]);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 640, 0.76);
      const uploaded = await syncEngine.uploadImageIfOnline('products', generateId(), compressed);
      setImageUrl(uploaded);
    } catch {
      notify(t.common.error, 'error');
    }
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!actor) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) return;
      let imported = 0;
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        const [pName, pCode, pBuy, pSell, vColor, vSize, vQty] = cols;
        if (!pName || !pCode) continue;
        const cat = categories[0];
        await saveProductWithVariants(actor, {
          name: pName,
          code: pCode,
          categoryId: cat?.id || 'default',
          categoryName: cat?.nameAr || 'عام',
          purchasePrice: Number(pBuy) || 0,
          sellingPrice: Number(pSell) || 0,
          description: '',
          variants: [
            {
              color: vColor || 'أسود',
              colorHex: '#171717',
              size: (SIZES.includes(vSize as SizeOption) ? vSize : 'M') as SizeOption,
              quantity: Math.max(0, parseInt(vQty || '0', 10)),
            },
          ],
        });
        imported += 1;
      }
      notify(`${t.common.success} (${imported})`, 'success');
    } catch {
      notify(t.common.error, 'error');
    }
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    if (!name.trim() || !code.trim()) {
      notify(t.common.required, 'warning');
      return;
    }
    if (formVariants.length === 0) {
      notify(t.products.noVariants, 'warning');
      return;
    }

    setSaving(true);
    try {
      const cat = categories.find((c) => c.id === categoryId) || categories[0];
      const sup = suppliers.find((s) => s.id === supplierId);
      await saveProductWithVariants(actor, {
        id: editingProduct?.id,
        name,
        code,
        barcode,
        categoryId: cat?.id || 'default',
        categoryName: lang === 'ar' ? cat?.nameAr || '' : cat?.nameFr || cat?.nameAr || '',
        purchasePrice: Number(purchasePrice) || 0,
        sellingPrice: Number(sellingPrice) || 0,
        description,
        supplierId: sup?.id,
        supplierName: sup?.name,
        imageUrl: imageUrl || undefined,
        variants: formVariants,
      });
      notify(t.common.success, 'success');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async () => {
    if (!actor || !adjustTarget) return;
    try {
      await adjustVariantStock(
        actor,
        adjustTarget.id,
        parseInt(adjustQty, 10) || 0,
        adjustReason || 'جرد يدوي'
      );
      notify(t.common.success, 'success');
      setAdjustTarget(null);
      setAdjustReason('');
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    }
  };

  const openCategoryManager = () => {
    setEditingCategory(null);
    setCatNameAr('');
    setCatNameFr('');
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !catNameAr.trim()) return;
    setSavingCategory(true);
    try {
      const saved = await saveCategory(actor, {
        id: editingCategory?.id,
        nameAr: catNameAr,
        nameFr: catNameFr,
      });
      // Automatically select the new/edited category inside the open Product modal
      if (modalOpen) {
        setCategoryId(saved.id);
      }
      setEditingCategory(null);
      setCatNameAr('');
      setCatNameFr('');
      notify(t.common.success, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!actor || !deleteCatTarget) return;
    try {
      await deleteCategory(actor, deleteCatTarget.id);
      if (categoryId === deleteCatTarget.id) setCategoryId('');
      if (catFilter === deleteCatTarget.id) setCatFilter('ALL');
      notify(t.common.success, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      if (msg === 'CATEGORY_IN_USE') {
        notify(t.products.categoryInUse, 'warning');
      } else {
        notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
      }
    } finally {
      setDeleteCatTarget(null);
    }
  };

  const handleProductScan = (codeValue: string) => {
    if (scannerMode === 'barcode') {
      setBarcode(codeValue);
      notify(codeValue, 'success');
    } else if (scannerMode === 'search') {
      setSearch(codeValue);
      notify(codeValue, 'info');
    }
  };

  const liveMargin = calcMargin(Number(purchasePrice) || 0, Number(sellingPrice) || 0);

  return (
    <div className="space-y-5 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{t.products.title}</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">{t.products.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => exportInventoryExcel(products, variants)}
            className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={openCategoryManager}
                className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#C6A46C]" />
                {t.products.manageCategories}
              </button>
              <button
                onClick={() => importRef.current?.click()}
                className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {t.products.importCsv}
              </button>
              <input ref={importRef} type="file" accept=".csv" className="hidden" onChange={handleCsvImport} />
              <button
                id="add-product-btn"
                onClick={openCreateModal}
                className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t.products.addProduct}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="card-luxury p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              className="input-luxury ps-9 py-2 text-xs"
              placeholder={t.common.search}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerMode('search')}
            className="btn-ghost h-[34px] px-2.5 shrink-0 inline-flex items-center justify-center cursor-pointer"
            title={t.products.scanCode}
            aria-label={t.products.scanCode}
          >
            <QrCode className="w-4 h-4 text-[#C6A46C]" />
          </button>
        </div>
        <select
          className="input-luxury py-2 text-xs"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
        >
          <option value="ALL">{t.products.filterCategory}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {lang === 'ar' ? c.nameAr : c.nameFr}
            </option>
          ))}
        </select>
        <select
          className="input-luxury py-2 text-xs"
          value={sizeFilter}
          onChange={(e) => setSizeFilter(e.target.value)}
        >
          <option value="ALL">{t.products.filterSize}</option>
          {SIZES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          className="input-luxury py-2 text-xs"
          value={colorFilter}
          onChange={(e) => setColorFilter(e.target.value)}
        >
          <option value="ALL">{t.products.filterColor}</option>
          {allColors.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Product Cards Grid */}
      {filteredProducts.length === 0 ? (
        <div className="card-luxury py-14 text-center space-y-3">
          <Shirt className="w-10 h-10 mx-auto text-[#C6A46C]/60" />
          <p className="text-sm text-[var(--text-secondary)]">{t.common.noData}</p>
          {canManage && (
            <button onClick={openCreateModal} className="btn-primary px-5 py-2.5 text-xs cursor-pointer">
              {t.products.addProduct}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProducts.map((p) => {
            const pVars = variantsByProduct.get(p.id) || [];
            const totalStock = pVars.reduce((acc, v) => acc + v.quantity, 0);
            const margin = calcMargin(p.purchasePrice, p.sellingPrice);
            const hasLow = pVars.some((v) => v.quantity <= v.lowStockThreshold);

            return (
              <div key={p.id} className="card-luxury overflow-hidden flex flex-col">
                <div className="flex gap-3.5 p-4 border-b border-[var(--border-color)]">
                  <div className="w-20 h-24 rounded-xl bg-[var(--bg-subtle)] overflow-hidden shrink-0 flex items-center justify-center border border-[var(--border-color)]">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                    ) : (
                      <Shirt className="w-8 h-8 text-[#C6A46C]/70" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{p.name}</div>
                        <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {p.code} • {p.categoryName}
                        </div>
                      </div>
                      <Badge tone={totalStock <= 0 ? 'danger' : hasLow ? 'warning' : 'success'}>
                        {totalStock} {t.common.pieces}
                      </Badge>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-base font-bold tabular-nums text-[var(--text-primary)]">
                        {formatDZD(p.sellingPrice, lang)}
                      </span>
                      {canViewCost && (
                        <>
                          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {t.products.purchasePrice}: {formatDZD(p.purchasePrice, lang)}
                          </span>
                          <Badge tone="gold">{margin.marginPct}%</Badge>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Variant Size/Color Pills */}
                <div className="p-3.5 flex-1 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {pVars.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          if (!canAdjust) return;
                          setAdjustTarget(v);
                          setAdjustQty(String(v.quantity));
                          setAdjustReason('');
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                          canAdjust ? 'cursor-pointer hover:border-[#C6A46C]' : 'cursor-default'
                        } ${
                          v.quantity <= 0
                            ? 'border-[#D94B4B]/40 bg-[#D94B4B]/8 text-[#D94B4B]'
                            : v.quantity <= v.lowStockThreshold
                              ? 'border-[#D9822B]/40 bg-[#D9822B]/10 text-[#B56515] dark:text-[#F0A854]'
                              : 'border-[var(--border-color)] bg-[var(--bg-subtle)]/55'
                        }`}
                        title={canAdjust ? t.products.adjustStock : v.sku}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                          style={{ backgroundColor: v.colorHex }}
                        />
                        <span>{v.color}</span>
                        <span className="opacity-60">•</span>
                        <span>{v.size}</span>
                        <span className="font-bold tabular-nums">({v.quantity})</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="px-3.5 py-2.5 bg-[var(--bg-subtle)]/40 border-t border-[var(--border-color)] flex items-center justify-between">
                  <button
                    onClick={() => setHistoryProductId(p.id)}
                    className="text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[#C6A46C] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    {t.products.stockHistory}
                  </button>
                  <div className="flex items-center gap-1.5">
                    {canManage && (
                      <button
                        onClick={() => openEditModal(p)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        title={t.common.edit}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => setDeleteTarget(p)}
                        className="p-1.5 rounded-lg hover:bg-[#D94B4B]/12 text-[#D94B4B] cursor-pointer"
                        title={t.common.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create/Edit Product Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingProduct ? t.products.editProduct : t.products.addProduct}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Image Picker */}
            <div className="sm:row-span-2 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-color)] p-3 bg-[var(--bg-subtle)]/35">
              {imageUrl ? (
                <img src={imageUrl} alt="Product" className="w-full h-36 object-cover rounded-xl mb-2" />
              ) : (
                <ImagePlus className="w-8 h-8 text-[#C6A46C] mb-2" />
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="btn-ghost px-3 py-1.5 text-xs cursor-pointer"
              >
                {t.products.uploadImage}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.productName} *
              </label>
              <input
                className="input-luxury"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder={lang === 'ar' ? 'مثال: فستان سهرة أسود' : 'Ex: Robe de soirée'}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.productCode} *
              </label>
              <input className="input-luxury tabular-nums" value={code} onChange={(e) => setCode(e.target.value)} required />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.barcode}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  dir="ltr"
                  className="input-luxury tabular-nums ltr-nums text-start flex-1"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setScannerMode('barcode')}
                  className="btn-gold h-[42px] px-3 rounded-xl shrink-0 inline-flex items-center justify-center cursor-pointer"
                  title={t.products.scanCode}
                  aria-label={t.products.scanCode}
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1 min-h-[22px]">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  {t.products.category}
                </label>
                {canManage && (
                  <button
                    type="button"
                    onClick={openCategoryManager}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-[#C6A46C]/15 text-[#9F7F48] hover:bg-[#C6A46C]/25 transition cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    {t.common.add}
                  </button>
                )}
              </div>
              <select className="input-luxury" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.length === 0 && (
                  <option value="">{t.products.noCategories}</option>
                )}
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'ar' ? c.nameAr : c.nameFr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="flex items-center min-h-[22px] text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.supplier}
              </label>
              <select className="input-luxury" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">—</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.purchasePrice} ({t.common.currency}) *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input-luxury tabular-nums"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.sellingPrice} ({t.common.currency}) *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input-luxury tabular-nums"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                required
              />
            </div>
          </div>

          {Number(sellingPrice) > 0 && (
            <div className="rounded-xl bg-[#C6A46C]/12 border border-[#C6A46C]/30 px-3.5 py-2 flex items-center justify-between text-xs">
              <span>{t.products.margin}</span>
              <span className="font-bold tabular-nums">
                {formatDZD(liveMargin.profit, lang)} ({liveMargin.marginPct}%)
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              {t.products.description}
            </label>
            <textarea className="input-luxury" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          {/* Fashion Variants Builder */}
          <div className="rounded-2xl border border-[var(--border-color)] p-4 space-y-3 bg-[var(--bg-subtle)]/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold">{t.products.variants}</h4>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="input-luxury w-28 py-1.5 text-xs"
                  value={newColorName}
                  onChange={(e) => setNewColorName(e.target.value)}
                  placeholder={t.products.color}
                />
                <input
                  type="color"
                  className="w-8 h-8 rounded-lg border border-[var(--border-color)] cursor-pointer"
                  value={newColorHex}
                  onChange={(e) => setNewColorHex(e.target.value)}
                />
                <button type="button" onClick={addColorGroup} className="btn-ghost px-2.5 py-1.5 text-[11px] cursor-pointer">
                  + S/M/L
                </button>
                <button type="button" onClick={addSingleVariant} className="btn-primary px-2.5 py-1.5 text-[11px] cursor-pointer">
                  + {t.products.addVariant}
                </button>
              </div>
            </div>

            {/* Color Presets */}
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PALETTE_PRESETS.slice(0, 8).map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => {
                    setNewColorName(lang === 'ar' ? c.nameAr : c.nameFr);
                    setNewColorHex(c.hex);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] hover:border-[#C6A46C] cursor-pointer"
                >
                  <span className="w-2.5 h-2.5 rounded-full border border-black/15" style={{ backgroundColor: c.hex }} />
                  {lang === 'ar' ? c.nameAr : c.nameFr}
                </button>
              ))}
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {formVariants.map((v, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-[var(--bg-surface)] p-2 rounded-xl border border-[var(--border-color)]">
                  <div className="col-span-4 flex items-center gap-1.5">
                    <input
                      type="color"
                      className="w-6 h-7 rounded border-0 shrink-0 cursor-pointer"
                      value={v.colorHex}
                      onChange={(e) => {
                        const copy = [...formVariants];
                        copy[idx] = { ...copy[idx], colorHex: e.target.value };
                        setFormVariants(copy);
                      }}
                    />
                    <input
                      className="input-luxury py-1 px-2 text-xs"
                      value={v.color}
                      onChange={(e) => {
                        const copy = [...formVariants];
                        copy[idx] = { ...copy[idx], color: e.target.value };
                        setFormVariants(copy);
                      }}
                    />
                  </div>
                  <div className="col-span-3">
                    <select
                      className="input-luxury py-1 px-2 text-xs"
                      value={v.size}
                      onChange={(e) => {
                        const copy = [...formVariants];
                        copy[idx] = { ...copy[idx], size: e.target.value as SizeOption };
                        setFormVariants(copy);
                      }}
                    >
                      {SIZES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min="0"
                      className="input-luxury py-1 px-2 text-xs tabular-nums"
                      value={v.quantity}
                      onChange={(e) => {
                        const copy = [...formVariants];
                        copy[idx] = { ...copy[idx], quantity: Math.max(0, parseInt(e.target.value || '0', 10)) };
                        setFormVariants(copy);
                      }}
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setFormVariants((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-[#D94B4B] hover:bg-[#D94B4B]/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-ghost px-4 py-2.5 text-sm cursor-pointer">
              {t.common.cancel}
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-6 py-2.5 text-sm cursor-pointer">
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal
        isOpen={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={t.products.adjustStock}
        subtitle={adjustTarget ? `${adjustTarget.productName} — ${adjustTarget.color} / ${adjustTarget.size}` : ''}
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs bg-[var(--bg-subtle)] p-3 rounded-xl">
            <span className="flex items-center gap-1.5">
              <ArrowUpDown className="w-4 h-4 text-[#C6A46C]" />
              {t.products.stock}
            </span>
            <span className="font-bold tabular-nums">{adjustTarget?.quantity} {t.common.pieces}</span>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.common.quantity}</label>
            <input
              type="number"
              className="input-luxury tabular-nums"
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.products.adjustmentReason}</label>
            <input
              className="input-luxury"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder={lang === 'ar' ? 'جرد دوري / تلف / إضافة كمية' : 'Inventaire / casse / réassort'}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setAdjustTarget(null)} className="btn-ghost px-4 py-2 text-xs cursor-pointer">
              {t.common.cancel}
            </button>
            <button onClick={handleAdjustStock} className="btn-primary px-4 py-2 text-xs cursor-pointer">
              {t.common.confirm}
            </button>
          </div>
        </div>
      </Modal>

      {/* Stock Movement History Modal */}
      <Modal
        isOpen={Boolean(historyProductId)}
        onClose={() => setHistoryProductId(null)}
        title={t.products.stockHistory}
        size="md"
      >
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {movements.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] text-center py-6">{t.common.noData}</p>
          ) : (
            movements.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[var(--border-color)] text-xs">
                <div>
                  <div className="font-bold">
                    {m.color} • {m.size} — <span className="font-normal opacity-75">{m.reason}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {m.employeeName} • {formatDateTime(m.createdAt, lang)}
                  </div>
                </div>
                <Badge tone={m.quantityDelta > 0 ? 'success' : 'danger'}>
                  {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta} ({m.newQuantity})
                </Badge>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (actor && deleteTarget) {
            await deleteProduct(actor, deleteTarget.id);
            notify(t.common.success, 'success');
          }
        }}
        title={t.common.delete}
        message={t.products.deleteConfirm}
      />

      {/* Quick Category Manager Modal */}
      <Modal
        isOpen={categoryModalOpen}
        onClose={() => {
          setCategoryModalOpen(false);
          setEditingCategory(null);
          setCatNameAr('');
          setCatNameFr('');
        }}
        title={editingCategory ? t.products.editCategory : t.products.manageCategories}
        size="sm"
      >
        <div className="space-y-4">
          <form onSubmit={handleSaveCategory} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.categoryNameAr} *
              </label>
              <input
                className="input-luxury"
                placeholder={t.products.categoryPlaceholder}
                value={catNameAr}
                onChange={(e) => setCatNameAr(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.products.categoryNameFr}
              </label>
              <input
                dir="ltr"
                className="input-luxury text-start"
                placeholder="Robes, Abayas..."
                value={catNameFr}
                onChange={(e) => setCatNameFr(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              {editingCategory && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setCatNameAr('');
                    setCatNameFr('');
                  }}
                  className="btn-ghost px-3 py-2 text-xs cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              )}
              <button
                type="submit"
                disabled={savingCategory}
                className="btn-gold flex-1 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {editingCategory ? t.common.save : t.products.addCategory}
              </button>
            </div>
          </form>

          <div className="border-t border-[var(--border-color)] pt-3 space-y-2 max-h-60 overflow-y-auto">
            {categories.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-4">{t.common.noData}</p>
            ) : (
              categories.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-subtle)]/55 border border-[var(--border-color)]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{c.nameAr}</div>
                    {c.nameFr && c.nameFr !== c.nameAr && (
                      <div className="text-[11px] text-[var(--text-muted)] truncate" dir="ltr">
                        {c.nameFr}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(c);
                        setCatNameAr(c.nameAr);
                        setCatNameFr(c.nameFr);
                      }}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[#C6A46C] cursor-pointer"
                      aria-label={t.common.edit}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteCatTarget(c)}
                        className="p-1.5 rounded-lg hover:bg-[#D94B4B]/12 text-[#D94B4B] cursor-pointer"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Delete Category Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteCatTarget)}
        onClose={() => setDeleteCatTarget(null)}
        onConfirm={handleConfirmDeleteCategory}
        title={t.common.delete}
        message={
          deleteCatTarget
            ? `${deleteCatTarget.nameAr} — ${t.products.deleteCategoryConfirm}`
            : t.products.deleteCategoryConfirm
        }
      />

      {/* QR & Barcode Scanner */}
      <QrScannerModal
        isOpen={Boolean(scannerMode)}
        onClose={() => setScannerMode(null)}
        onScan={handleProductScan}
      />
    </div>
  );
};
