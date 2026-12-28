import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Minus,
  Package,
  Plus,
  QrCode,
  Search,
  Shirt,
  ShoppingBag,
  Trash2,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import { db } from '@/db/schema';
import { completeSale, saveCustomer } from '@/db/operations';
import { useApp } from '@/contexts/AppContext';
import { addMoney, calcDiscount, formatDZD, mulMoney, subMoney } from '@/lib/money';
import type { CartItem, PaymentEntry, PaymentMethod, Product, ProductVariant, Sale, SaleItem } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';
import { ReceiptModal } from '@/components/ui/ReceiptModal';
import { QrScannerModal } from '@/components/ui/QrScannerModal';

export const PosPage: React.FC = () => {
  const { actor, employee, lang, t, notify, sync, setActivePage } = useApp();

  const products = useLiveQuery(
    () => db.products.filter((p) => p.active && !p.deleted).toArray(),
    []
  ) || [];
  const variants = useLiveQuery(
    () => db.productVariants.filter((v) => v.active && !v.deleted).toArray(),
    []
  ) || [];
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) || [];

  const [search, setSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpenMobile, setCartOpenMobile] = useState(false);

  const [discountPct, setDiscountPct] = useState('0');
  const [customerId, setCustomerId] = useState('');
  const [paymentLines, setPaymentLines] = useState<PaymentEntry[]>([
    { method: 'CASH', amount: 0 },
  ]);
  const [autoFillPaid, setAutoFillPaid] = useState(true);
  const [processing, setProcessing] = useState(false);

  // Quick customer add
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');

  // Completed Receipt
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptItems, setReceiptItems] = useState<SaleItem[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  const variantsByProduct = useMemo(() => {
    const map = new Map<string, ProductVariant[]>();
    for (const v of variants) {
      const list = map.get(v.productId) || [];
      list.push(v);
      map.set(v.productId, list);
    }
    return map;
  }, [variants]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => {
      if (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      ) {
        return true;
      }
      const pVars = variantsByProduct.get(p.id) || [];
      return pVars.some(
        (v) => v.sku.toLowerCase().includes(q) || v.barcode.toLowerCase().includes(q)
      );
    });
  }, [products, variantsByProduct, search]);

  const subtotal = useMemo(
    () => cart.reduce((acc, i) => addMoney(acc, mulMoney(i.unitSellingPrice, i.quantity)), 0),
    [cart]
  );
  const discountValue = useMemo(
    () => calcDiscount(subtotal, Number(discountPct) || 0),
    [subtotal, discountPct]
  );
  const finalTotal = Math.max(0, subMoney(subtotal, discountValue));

  const effectivePayments = useMemo<PaymentEntry[]>(() => {
    if (autoFillPaid && paymentLines.length === 1 && paymentLines[0].method !== 'CREDIT') {
      return [{ method: paymentLines[0].method, amount: finalTotal }];
    }
    return paymentLines;
  }, [autoFillPaid, paymentLines, finalTotal]);

  const paidTotal = useMemo(
    () =>
      effectivePayments
        .filter((p) => p.method !== 'CREDIT')
        .reduce((acc, p) => addMoney(acc, Math.max(0, Number(p.amount) || 0)), 0),
    [effectivePayments]
  );
  const remainingAmount = Math.max(0, subMoney(finalTotal, paidTotal));
  const changeAmount = Math.max(0, subMoney(paidTotal, finalTotal));

  const addVariantToCart = (product: Product, variant: ProductVariant) => {
    const existing = cart.find((i) => i.variantId === variant.id);
    const nextQty = (existing?.quantity || 0) + 1;
    if (nextQty > variant.quantity) {
      notify(t.pos.negativeStockBlocked, 'warning');
      return;
    }
    if (existing) {
      setCart((prev) =>
        prev.map((i) =>
          i.variantId === variant.id ? { ...i, quantity: nextQty } : i
        )
      );
    } else {
      setCart((prev) => [
        ...prev,
        {
          variantId: variant.id,
          productId: product.id,
          productName: product.name,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          colorHex: variant.colorHex,
          availableStock: variant.quantity,
          unitPurchasePrice: product.purchasePrice,
          unitSellingPrice: product.sellingPrice,
          quantity: 1,
          imageUrl: product.imageUrl,
        },
      ]);
    }
    notify(`${product.name} (${variant.color} / ${variant.size})`, 'success');
  };

  // Instant barcode Enter-to-add
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exactVar = variants.find(
      (v) => v.barcode.toLowerCase() === q || v.sku.toLowerCase() === q
    );
    if (exactVar) {
      const prod = products.find((p) => p.id === exactVar.productId);
      if (prod) {
        addVariantToCart(prod, exactVar);
        setSearch('');
      }
    }
  };

  const handleScannedCode = (rawCode: string) => {
    const q = rawCode.trim().toLowerCase();
    if (!q) return;

    const exactVar = variants.find(
      (v) => v.barcode.toLowerCase() === q || v.sku.toLowerCase() === q
    );
    if (exactVar) {
      const prod = products.find((p) => p.id === exactVar.productId);
      if (prod) {
        addVariantToCart(prod, exactVar);
        setSearch('');
        return;
      }
    }

    const exactProd = products.find(
      (p) => p.barcode.toLowerCase() === q || p.code.toLowerCase() === q
    );
    if (exactProd) {
      setSelectedProduct(exactProd);
      setSearch('');
      return;
    }

    setSearch(rawCode.trim());
    notify(`${t.products.scannerNotFoundProduct}: ${rawCode.trim()}`, 'warning');
  };

  const updateCartQty = (variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.variantId !== variantId) return i;
          const next = i.quantity + delta;
          if (next <= 0) return null;
          if (next > i.availableStock) {
            notify(t.pos.negativeStockBlocked, 'warning');
            return i;
          }
          return { ...i, quantity: next };
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleConfirmSale = async () => {
    if (!actor || cart.length === 0) return;
    const maxDisc = employee?.maxDiscountPct ?? 10;
    const dPct = Number(discountPct) || 0;
    if (employee?.role !== 'OWNER' && dPct > maxDisc) {
      notify(`${t.pos.discountLimitExceeded} (${maxDisc}%)`, 'error');
      return;
    }
    if (remainingAmount > 0 && !customerId) {
      notify(t.pos.customerRequiredForDebt, 'warning');
      return;
    }

    setProcessing(true);
    try {
      const customer = customers.find((c) => c.id === customerId);
      const { sale, items } = await completeSale(actor, {
        cart,
        discountPct: dPct,
        customerId: customer?.id,
        customerName: customer?.name,
        payments: effectivePayments,
      });
      setReceiptSale(sale);
      setReceiptItems(items);
      setCart([]);
      setDiscountPct('0');
      setCustomerId('');
      setPaymentLines([{ method: 'CASH', amount: 0 }]);
      setAutoFillPaid(true);
      setCartOpenMobile(false);
      notify(`${t.pos.saleSuccess} ${sale.invoiceNumber}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      if (msg.startsWith('INSUFFICIENT_STOCK')) {
        notify(t.pos.negativeStockBlocked, 'error');
      } else {
        notify(msg, 'error');
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !custName.trim()) return;
    const created = await saveCustomer(actor, {
      name: custName.trim(),
      phone: custPhone.trim(),
      address: '',
      notes: '',
    });
    setCustomerId(created.id);
    setCustName('');
    setCustPhone('');
    setNewCustomerOpen(false);
    notify(t.common.success, 'success');
  };

  const totalItemsInCart = cart.reduce((acc, i) => acc + i.quantity, 0);

  const CartPanel = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4.5 h-4.5 text-[#C6A46C]" />
          <h3 className="text-sm font-bold">{t.pos.cart}</h3>
          <Badge tone="gold">{totalItemsInCart}</Badge>
        </div>
        {cart.length > 0 && (
          <button
            onClick={() => setCart([])}
            className="text-xs text-[#D94B4B] font-semibold hover:underline cursor-pointer"
          >
            {t.common.clear}
          </button>
        )}
      </div>

      {/* Items List */}
      <div className="flex-1 overflow-y-auto py-3 space-y-2.5 min-h-[140px]">
        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-8 text-[var(--text-muted)]">
            <ShoppingBag className="w-8 h-8 opacity-35 mb-2" />
            <p className="text-xs">{t.pos.emptyCart}</p>
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.variantId}
              className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--bg-subtle)]/55 border border-[var(--border-color)]"
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold truncate">{item.productName}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] mt-0.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/20"
                    style={{ backgroundColor: item.colorHex }}
                  />
                  <span>{item.color}</span>
                  <span>•</span>
                  <span className="font-semibold">{item.size}</span>
                </div>
                <div className="text-[11px] font-bold tabular-nums text-[#8A6A32] dark:text-[#E5C994] mt-0.5">
                  {formatDZD(mulMoney(item.unitSellingPrice, item.quantity), lang)}
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => updateCartQty(item.variantId, -1)}
                  className="w-7 h-7 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-6 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                <button
                  onClick={() => updateCartQty(item.variantId, 1)}
                  className="w-7 h-7 rounded-lg bg-[#171717] text-[#F6F4F0] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setCart((prev) => prev.filter((c) => c.variantId !== item.variantId))}
                  className="p-1.5 text-[#D94B4B] hover:bg-[#D94B4B]/10 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Checkout Controls */}
      <div className="border-t border-[var(--border-color)] pt-3 space-y-3">
        {/* Customer */}
        <div className="flex items-center gap-2">
          <select
            className="input-luxury py-2 text-xs flex-1"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
          >
            <option value="">{t.pos.walkIn}</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.totalDebt > 0 ? `(${formatDZD(c.totalDebt, lang)})` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setNewCustomerOpen(true)}
            className="p-2.5 rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            title={t.customers.addCustomer}
          >
            <UserPlus className="w-4 h-4" />
          </button>
        </div>

        {/* Discount */}
        <div className="flex items-center justify-between gap-3">
          <label className="text-xs font-semibold text-[var(--text-secondary)]">
            {t.pos.discount} (%)
          </label>
          <input
            type="number"
            min="0"
            max={employee?.role === 'OWNER' ? 100 : employee?.maxDiscountPct ?? 10}
            className="input-luxury py-1.5 text-xs w-24 text-center tabular-nums"
            value={discountPct}
            onChange={(e) => setDiscountPct(e.target.value)}
          />
        </div>

        {/* Multi-Payment Controls */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              {t.pos.paymentMethod}
            </span>
            <button
              type="button"
              onClick={() => {
                setAutoFillPaid(false);
                setPaymentLines((prev) => [
                  ...prev.map((l, i) => (i === 0 && prev.length === 1 && l.amount === 0 ? { ...l, amount: finalTotal } : l)),
                  { method: 'CARD', amount: 0 },
                ]);
              }}
              className="text-[11px] font-semibold text-[#C6A46C] hover:underline cursor-pointer"
            >
              + {t.pos.addPaymentLine}
            </button>
          </div>
          {paymentLines.map((line, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <select
                className="input-luxury py-1.5 text-xs flex-1"
                value={line.method}
                onChange={(e) => {
                  const nextMethod = e.target.value as PaymentMethod;
                  if (nextMethod === 'CREDIT') setAutoFillPaid(false);
                  setPaymentLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, method: nextMethod, amount: nextMethod === 'CREDIT' ? 0 : l.amount } : l))
                  );
                }}
              >
                <option value="CASH">{t.pos.cash}</option>
                <option value="CARD">{t.pos.card}</option>
                <option value="TRANSFER">{t.pos.transfer}</option>
                <option value="MOBILE">{t.pos.mobile}</option>
                <option value="CREDIT">{t.pos.credit}</option>
              </select>
              {line.method !== 'CREDIT' && (
                <input
                  type="number"
                  min="0"
                  className="input-luxury py-1.5 text-xs w-28 tabular-nums"
                  value={autoFillPaid && idx === 0 && paymentLines.length === 1 ? finalTotal : line.amount}
                  onChange={(e) => {
                    setAutoFillPaid(false);
                    const amt = Math.max(0, Number(e.target.value) || 0);
                    setPaymentLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, amount: amt } : l))
                    );
                  }}
                />
              )}
              {paymentLines.length > 1 && (
                <button
                  onClick={() => setPaymentLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 text-[#D94B4B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Totals Summary */}
        <div className="rounded-2xl bg-[#171717] text-[#F6F4F0] p-3.5 space-y-1.5 text-xs">
          <div className="flex justify-between text-[#EDE7DE]/75">
            <span>{t.pos.subtotal}</span>
            <span className="tabular-nums">{formatDZD(subtotal, lang)}</span>
          </div>
          {discountValue > 0 && (
            <div className="flex justify-between text-[#F0A854]">
              <span>{t.pos.discount} ({discountPct}%)</span>
              <span className="tabular-nums">-{formatDZD(discountValue, lang)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold pt-1.5 border-t border-white/15">
            <span>{t.pos.finalTotal}</span>
            <span className="text-[#C6A46C] tabular-nums">{formatDZD(finalTotal, lang)}</span>
          </div>
          {remainingAmount > 0 && (
            <div className="flex justify-between text-[#F49B9B] font-semibold">
              <span>{t.pos.remainingAmount}</span>
              <span className="tabular-nums">{formatDZD(remainingAmount, lang)}</span>
            </div>
          )}
          {changeAmount > 0 && (
            <div className="flex justify-between text-[#78D4A8] font-semibold">
              <span>{t.pos.changeAmount}</span>
              <span className="tabular-nums">{formatDZD(changeAmount, lang)}</span>
            </div>
          )}
        </div>

        <button
          id="pos-confirm-sale-btn"
          disabled={cart.length === 0 || processing}
          onClick={handleConfirmSale}
          className="btn-gold w-full py-3.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="w-4.5 h-4.5" />
          <span>{t.pos.confirmSale}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 animate-fade-in-up">
      {!sync.isOnline && (
        <div className="rounded-2xl border border-[#D9822B]/35 bg-[#D9822B]/12 px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold">
          <WifiOff className="w-4 h-4 text-[#D9822B] shrink-0" />
          <span>{t.pos.offlineBanner}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#C6A46C]/10 border border-[#C6A46C]/30 px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold min-w-0">
          <Package className="w-4 h-4 text-[#C6A46C] shrink-0" />
          <span className="truncate">{t.deliveries.title}</span>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('deliveries')}
          className="px-3 py-1.5 rounded-xl bg-[#171717] text-[#F6F4F0] text-[11px] font-bold shrink-0 cursor-pointer"
        >
          {t.deliveries.newOrder}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Product Selection Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4.5 h-4.5 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3.5" />
              <input
                id="pos-search-input"
                className="input-luxury ps-10 py-3 text-sm"
                placeholder={t.pos.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                autoComplete="off"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="btn-gold h-[46px] px-3.5 rounded-xl shrink-0 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
              title={t.products.scanCode}
              aria-label={t.products.scanCode}
            >
              <QrCode className="w-5 h-5" />
              <span className="hidden sm:inline">{t.products.scanCode}</span>
            </button>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="card-luxury py-12 text-center text-sm text-[var(--text-muted)]">
              <Shirt className="w-10 h-10 mx-auto text-[#C6A46C]/50 mb-2" />
              {t.common.noData}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredProducts.map((p) => {
                const pVars = variantsByProduct.get(p.id) || [];
                const totalStock = pVars.reduce((acc, v) => acc + v.quantity, 0);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProduct(p)}
                    className="card-luxury card-luxury-interactive p-2.5 text-start flex flex-col cursor-pointer"
                  >
                    <div className="aspect-[4/5] w-full rounded-xl bg-[var(--bg-subtle)] overflow-hidden mb-2.5 flex items-center justify-center relative">
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Shirt className="w-9 h-9 text-[#C6A46C]/65" />
                      )}
                      <div className="absolute top-2 end-2">
                        <Badge tone={totalStock <= 0 ? 'danger' : totalStock <= 3 ? 'warning' : 'success'}>
                          {totalStock}
                        </Badge>
                      </div>
                    </div>
                    <div className="text-xs font-bold line-clamp-2 leading-snug min-h-[2.2rem]">
                      {p.name}
                    </div>
                    <div className="text-sm font-bold tabular-nums text-[#8A6A32] dark:text-[#E5C994] mt-1">
                      {formatDZD(p.sellingPrice, lang)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop Sticky Cart */}
        <div className="hidden lg:block lg:col-span-5 xl:col-span-4 card-luxury p-4 sticky top-20 max-h-[calc(100vh-6rem)] flex flex-col">
          {CartPanel}
        </div>
      </div>

      {/* Mobile Floating Cart Trigger */}
      {totalItemsInCart > 0 && (
        <div className="lg:hidden fixed bottom-19 inset-x-4 z-20">
          <button
            onClick={() => setCartOpenMobile(true)}
            className="btn-gold w-full py-3.5 px-4 flex items-center justify-between text-sm shadow-2xl cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4.5 h-4.5" />
              {t.pos.cart} ({totalItemsInCart})
            </span>
            <span className="font-bold tabular-nums">{formatDZD(finalTotal, lang)}</span>
          </button>
        </div>
      )}

      {/* Mobile Cart Sheet */}
      <Modal
        isOpen={cartOpenMobile}
        onClose={() => setCartOpenMobile(false)}
        title={t.pos.cart}
        size="md"
      >
        {CartPanel}
      </Modal>

      {/* Variant Picker Modal */}
      <Modal
        isOpen={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        title={selectedProduct?.name || ''}
        subtitle={t.pos.selectVariant}
        size="md"
      >
        {selectedProduct && (
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-[var(--bg-subtle)] rounded-xl p-3">
              <span className="text-xs font-semibold">{selectedProduct.code}</span>
              <span className="text-base font-bold tabular-nums text-[#8A6A32] dark:text-[#E5C994]">
                {formatDZD(selectedProduct.sellingPrice, lang)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(variantsByProduct.get(selectedProduct.id) || []).map((v) => {
                const disabled = v.quantity <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      addVariantToCart(selectedProduct, v);
                      setSelectedProduct(null);
                    }}
                    className={`rounded-2xl border p-3 text-start transition ${
                      disabled
                        ? 'opacity-40 border-[var(--border-color)] cursor-not-allowed'
                        : 'border-[var(--border-color)] hover:border-[#C6A46C] hover:bg-[var(--bg-subtle)]/60 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span
                        className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: v.colorHex }}
                      />
                      <span className="text-xs font-bold truncate">{v.color}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold">{v.size}</span>
                      <Badge tone={disabled ? 'danger' : v.quantity <= v.lowStockThreshold ? 'warning' : 'success'}>
                        {v.quantity}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      {/* Quick Customer Modal */}
      <Modal isOpen={newCustomerOpen} onClose={() => setNewCustomerOpen(false)} title={t.customers.addCustomer} size="sm">
        <form onSubmit={handleQuickAddCustomer} className="space-y-3">
          <input
            className="input-luxury"
            placeholder={t.common.name}
            value={custName}
            onChange={(e) => setCustName(e.target.value)}
            required
          />
          <input
            className="input-luxury"
            placeholder={t.common.phone}
            value={custPhone}
            onChange={(e) => setCustPhone(e.target.value)}
          />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">
            {t.common.save}
          </button>
        </form>
      </Modal>

      {/* Completed Sale Receipt */}
      <ReceiptModal
        isOpen={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        sale={receiptSale}
        items={receiptItems}
      />

      {/* QR & Barcode Scanner */}
      <QrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScannedCode}
      />
    </div>
  );
};
