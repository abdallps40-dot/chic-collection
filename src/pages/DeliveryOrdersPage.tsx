import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Edit2,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  Plus,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  Undo2,
} from 'lucide-react';
import { db } from '@/db/schema';
import {
  createDeliveryOrder,
  deleteDeliveryOrder,
  markDeliveryDelivered,
  markDeliveryReturned,
  updateDeliveryOrder,
} from '@/db/operations';
import {
  ALGERIA_WILAYAS,
  formatWilayaLabel,
  getCommunesByWilaya,
  getWilayaByCode,
} from '@/data/algeria69';
import { useApp } from '@/contexts/AppContext';
import { addMoney, formatDZD, mulMoney, roundMoney, subMoney } from '@/lib/money';
import { hasPermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import type { DeliveryOrder, DeliveryStatus, PaymentMethod, Sale, SaleItem } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ReceiptModal } from '@/components/ui/ReceiptModal';
import { QrScannerModal } from '@/components/ui/QrScannerModal';

interface OrderLineDraft {
  variantId: string;
  productName: string;
  color: string;
  size: string;
  sku: string;
  availableStock: number;
  quantity: number;
  unitSellingPrice: number;
}

const COURIER_PRESETS = ['Yalidine', 'ZR Express', 'Maystro', 'Guepex', 'Nord et Ouest'];

export const DeliveryOrdersPage: React.FC = () => {
  const { actor, lang, t, notify } = useApp();
  const canDelete = hasPermission(actor?.role, 'products:delete');

  const orders =
    useLiveQuery(() => db.deliveryOrders.orderBy('createdAt').reverse().toArray(), []) || [];
  const products =
    useLiveQuery(() => db.products.filter((p) => p.active && !p.deleted).toArray(), []) || [];
  const variants =
    useLiveQuery(() => db.productVariants.filter((v) => v.active && !v.deleted).toArray(), []) || [];

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const [statusFilter, setStatusFilter] = useState<'ALL' | DeliveryStatus>('ALL');
  const [search, setSearch] = useState('');

  // Create / Edit Delivery Order Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<DeliveryOrder | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [wilayaCode, setWilayaCode] = useState<number>(16); // Default Alger
  const [communeSearch, setCommuneSearch] = useState('');
  const [communeId, setCommuneId] = useState<number>(0);
  const [address, setAddress] = useState('');
  const [deliveryCompany, setDeliveryCompany] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [parcelContent, setParcelContent] = useState('');
  const [manualProductTotal, setManualProductTotal] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<OrderLineDraft[]>([]);
  const [showInventoryPicker, setShowInventoryPicker] = useState(false);
  const [pickVariantId, setPickVariantId] = useState('');
  const [pickQty, setPickQty] = useState('1');
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Confirm Delivered Modal
  const [deliverTarget, setDeliverTarget] = useState<DeliveryOrder | null>(null);
  const [deliverMethod, setDeliverMethod] = useState<PaymentMethod>('CASH');

  // Confirm Returned Modal
  const [returnTarget, setReturnTarget] = useState<DeliveryOrder | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnRestock, setReturnRestock] = useState(true);

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<DeliveryOrder | null>(null);

  // Receipt Modal for Delivered orders
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptItems, setReceiptItems] = useState<SaleItem[]>([]);

  const communesForWilaya = useMemo(() => {
    const list = getCommunesByWilaya(wilayaCode);
    const q = communeSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) => c.ar.toLowerCase().includes(q) || c.fr.toLowerCase().includes(q)
    );
  }, [wilayaCode, communeSearch]);

  const kpis = useMemo(() => {
    const sent = orders.filter((o) => o.status === 'SENT');
    const delivered = orders.filter((o) => o.status === 'DELIVERED');
    const returned = orders.filter((o) => o.status === 'RETURNED');
    const pendingValue = sent.reduce((acc, o) => addMoney(acc, o.productTotal), 0);
    return {
      sentCount: sent.length,
      deliveredCount: delivered.length,
      returnedCount: returned.length,
      pendingValue,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.wilayaNameAr.toLowerCase().includes(q) ||
        o.wilayaNameFr.toLowerCase().includes(q) ||
        o.communeNameAr.toLowerCase().includes(q) ||
        o.communeNameFr.toLowerCase().includes(q) ||
        (o.trackingCode || '').toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const linesSubtotal = useMemo(
    () => lines.reduce((acc, l) => addMoney(acc, mulMoney(l.unitSellingPrice, l.quantity)), 0),
    [lines]
  );
  const manualTotalNum = manualProductTotal.trim() !== '' ? Math.max(0, roundMoney(Number(manualProductTotal) || 0)) : null;
  const draftSubtotal =
    editingOrder
      ? manualTotalNum ?? editingOrder.subtotal
      : lines.length > 0
        ? manualTotalNum ?? linesSubtotal
        : manualTotalNum ?? 0;
  const draftDiscount = Math.min(draftSubtotal, Math.max(0, roundMoney(Number(discountAmount) || 0)));
  const draftProductTotal = Math.max(0, subMoney(draftSubtotal, draftDiscount));
  const draftFee = Math.max(0, roundMoney(Number(deliveryFee) || 0));
  const draftCod = addMoney(draftProductTotal, draftFee);

  const openCreateModal = () => {
    setEditingOrder(null);
    setCustomerName('');
    setCustomerPhone('');
    const defaultWilaya = 16;
    setWilayaCode(defaultWilaya);
    setCommuneSearch('');
    const firstCommune = getCommunesByWilaya(defaultWilaya)[0];
    setCommuneId(firstCommune?.id || 0);
    setAddress('');
    setDeliveryCompany('');
    setTrackingCode('');
    setParcelContent('');
    setManualProductTotal('');
    setDeliveryFee('');
    setDiscountAmount('0');
    setNotes('');
    setLines([]);
    setShowInventoryPicker(false);
    setPickVariantId(variants[0]?.id || '');
    setPickQty('1');
    setCreateOpen(true);
  };

  const openEditModal = (order: DeliveryOrder) => {
    setEditingOrder(order);
    setCustomerName(order.customerName);
    setCustomerPhone(order.customerPhone);
    setWilayaCode(order.wilayaCode);
    setCommuneSearch('');
    setCommuneId(order.communeId);
    setAddress(order.address || '');
    setDeliveryCompany(order.deliveryCompany || '');
    setTrackingCode(order.trackingCode || '');
    setParcelContent(
      order.parcelContent ||
        order.items
          .map((i) => `${i.productName} (${i.color}/${i.size}) ×${i.quantity}`)
          .join(' + ')
    );
    setManualProductTotal(String(order.subtotal));
    setDeliveryFee(order.deliveryFee > 0 ? String(order.deliveryFee) : '');
    setDiscountAmount(String(order.discountAmount || 0));
    setNotes(order.notes || '');
    setLines(
      order.items.map((i) => ({
        variantId: i.variantId,
        productName: i.productName,
        color: i.color,
        size: i.size,
        sku: i.sku,
        availableStock: 0,
        quantity: i.quantity,
        unitSellingPrice: i.unitSellingPrice,
      }))
    );
    setShowInventoryPicker(false);
    setCreateOpen(true);
  };

  const handleWilayaChange = (code: number) => {
    setWilayaCode(code);
    setCommuneSearch('');
    const list = getCommunesByWilaya(code);
    setCommuneId(list[0]?.id || 0);
  };

  const addVariantLine = (variantId: string, qtyToAdd: number) => {
    const v = variants.find((x) => x.id === variantId);
    if (!v) return;
    const p = productMap.get(v.productId);
    if (!p) return;
    const qty = Math.max(1, Math.floor(qtyToAdd));
    setLines((prev) => {
      const existing = prev.find((l) => l.variantId === v.id);
      if (existing) {
        return prev.map((l) =>
          l.variantId === v.id ? { ...l, quantity: l.quantity + qty } : l
        );
      }
      return [
        ...prev,
        {
          variantId: v.id,
          productName: v.productName,
          color: v.color,
          size: v.size,
          sku: v.sku,
          availableStock: v.quantity,
          quantity: qty,
          unitSellingPrice: p.sellingPrice,
        },
      ];
    });
  };

  const handleAddLine = () => {
    if (!pickVariantId) return;
    addVariantLine(pickVariantId, parseInt(pickQty || '1', 10));
    setPickQty('1');
  };

  const handleScannedVariant = (rawCode: string) => {
    const q = rawCode.trim().toLowerCase();
    const match = variants.find(
      (v) => v.barcode.toLowerCase() === q || v.sku.toLowerCase() === q
    );
    if (match) {
      addVariantLine(match.id, 1);
      setShowInventoryPicker(true);
      notify(`${match.productName} (${match.color}/${match.size})`, 'success');
      return;
    }
    const prod = products.find(
      (p) => p.barcode.toLowerCase() === q || p.code.toLowerCase() === q
    );
    if (prod) {
      const firstVar = variants.find((v) => v.productId === prod.id);
      if (firstVar) {
        addVariantLine(firstVar.id, 1);
        setShowInventoryPicker(true);
        notify(`${firstVar.productName} (${firstVar.color}/${firstVar.size})`, 'success');
        return;
      }
    }
    notify(`${t.products.scannerNotFoundProduct}: ${rawCode}`, 'warning');
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    if (!customerName.trim() || !customerPhone.trim()) {
      notify(t.common.required, 'warning');
      return;
    }
    const hasContent = parcelContent.trim().length > 0;
    const hasLines = lines.length > 0;
    if (!hasContent && !hasLines) {
      notify(t.deliveries.noItems, 'warning');
      return;
    }
    const wilaya = getWilayaByCode(wilayaCode);
    const commune = getCommunesByWilaya(wilayaCode).find((c) => c.id === communeId) || communesForWilaya[0];
    if (!wilaya || !commune) {
      notify(t.common.required, 'warning');
      return;
    }

    setSaving(true);
    try {
      if (editingOrder) {
        await updateDeliveryOrder(actor, editingOrder.id, {
          customerName,
          customerPhone,
          wilayaCode: wilaya.code,
          wilayaNameAr: wilaya.ar,
          wilayaNameFr: wilaya.fr,
          communeId: commune.id,
          communeNameAr: commune.ar,
          communeNameFr: commune.fr,
          address,
          deliveryCompany,
          trackingCode,
          notes,
          parcelContent,
          manualProductTotal: draftSubtotal,
          deliveryFee: draftFee,
          discountAmount: draftDiscount,
        });
      } else {
        await createDeliveryOrder(actor, {
          customerName,
          customerPhone,
          wilayaCode: wilaya.code,
          wilayaNameAr: wilaya.ar,
          wilayaNameFr: wilaya.fr,
          communeId: commune.id,
          communeNameAr: commune.ar,
          communeNameFr: commune.fr,
          address,
          deliveryCompany,
          trackingCode,
          notes,
          parcelContent,
          manualProductTotal: manualTotalNum ?? undefined,
          deliveryFee: draftFee,
          discountAmount: draftDiscount,
          items: lines.map((l) => ({
            variantId: l.variantId,
            quantity: l.quantity,
            unitSellingPrice: l.unitSellingPrice,
          })),
        });
      }
      notify(t.common.success, 'success');
      setCreateOpen(false);
      setEditingOrder(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      if (msg.startsWith('INSUFFICIENT_STOCK:')) {
        notify(`${t.pos.negativeStockBlocked}: ${msg.replace('INSUFFICIENT_STOCK:', '')}`, 'error');
      } else {
        notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelivered = async () => {
    if (!actor || !deliverTarget) return;
    try {
      const { sale, items } = await markDeliveryDelivered(actor, deliverTarget.id, deliverMethod);
      notify(t.common.success, 'success');
      setDeliverTarget(null);
      setReceiptSale(sale);
      setReceiptItems(items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const handleConfirmReturned = async () => {
    if (!actor || !returnTarget) return;
    try {
      await markDeliveryReturned(actor, returnTarget.id, {
        reason: returnReason,
        restock: returnRestock,
      });
      notify(t.common.success, 'success');
      setReturnTarget(null);
      setReturnReason('');
      setReturnRestock(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const handleViewInvoice = async (saleId: string) => {
    const sale = await db.sales.get(saleId);
    if (!sale) return;
    const items = await db.saleItems.where('saleId').equals(saleId).toArray();
    setReceiptSale(sale);
    setReceiptItems(items);
  };

  const statusBadge = (status: DeliveryStatus) => {
    if (status === 'DELIVERED') return <Badge tone="success">{t.deliveries.statusDelivered}</Badge>;
    if (status === 'RETURNED') return <Badge tone="danger">{t.deliveries.statusReturned}</Badge>;
    if (status === 'CANCELLED') return <Badge tone="neutral">{t.deliveries.statusCancelled}</Badge>;
    return <Badge tone="warning">{t.deliveries.statusSent}</Badge>;
  };

  return (
    <div className="space-y-5 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{t.deliveries.title}</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 flex items-center gap-1.5">
            <PackageCheck className="w-3.5 h-3.5 text-[#C6A46C]" />
            {t.deliveries.sentRuleNote}
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="btn-gold px-4 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t.deliveries.newOrder}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card-luxury p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5 text-[#D9822B]" />
            {t.deliveries.kpiSent}
          </div>
          <div className="text-xl font-bold tabular-nums mt-1">{kpis.sentCount}</div>
        </div>
        <div className="card-luxury p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#27865B]" />
            {t.deliveries.kpiDelivered}
          </div>
          <div className="text-xl font-bold tabular-nums text-[#27865B] mt-1">{kpis.deliveredCount}</div>
        </div>
        <div className="card-luxury p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <Undo2 className="w-3.5 h-3.5 text-[#D94B4B]" />
            {t.deliveries.kpiReturned}
          </div>
          <div className="text-xl font-bold tabular-nums text-[#D94B4B] mt-1">{kpis.returnedCount}</div>
        </div>
        <div className="card-luxury p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-[#C6A46C]" />
            {t.deliveries.kpiPendingValue}
          </div>
          <div className="text-base sm:text-lg font-bold tabular-nums text-[#8A6A32] dark:text-[#E5C994] mt-1 truncate">
            {formatDZD(kpis.pendingValue, lang)}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl w-fit">
          {(
            [
              ['ALL', t.deliveries.allTab, orders.length],
              ['SENT', t.deliveries.sentTab, kpis.sentCount],
              ['DELIVERED', t.deliveries.deliveredTab, kpis.deliveredCount],
              ['RETURNED', t.deliveries.returnedTab, kpis.returnedCount],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer ${
                statusFilter === key
                  ? 'bg-[#171717] text-[#F6F4F0]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <span>{label}</span>
              <span className="text-[10px] opacity-80 tabular-nums">({count})</span>
            </button>
          ))}
        </div>

        <div className="relative md:w-72">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            className="input-luxury ps-9 py-2 text-xs"
            placeholder={t.deliveries.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="card-luxury py-14 text-center text-[var(--text-muted)]">
          <Truck className="w-10 h-10 mx-auto text-[#C6A46C]/50 mb-2" />
          <p className="text-sm">{t.common.noData}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredOrders.map((o) => {
            const wilayaLabel = `${String(o.wilayaCode).padStart(2, '0')} - ${
              lang === 'ar' ? o.wilayaNameAr : o.wilayaNameFr
            }`;
            const communeLabel = lang === 'ar' ? o.communeNameAr : o.communeNameFr;
            return (
              <div key={o.id} className="card-luxury p-4 space-y-3 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)] tabular-nums">
                      {o.orderNumber} • {formatDateTime(o.sentAt, lang)}
                    </div>
                    <div className="text-sm font-bold mt-0.5 truncate">{o.customerName}</div>
                    <a
                      href={`tel:${o.customerPhone}`}
                      dir="ltr"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A6A32] dark:text-[#E5C994] ltr-nums hover:underline mt-0.5"
                    >
                      <Phone className="w-3 h-3" />
                      {o.customerPhone}
                    </a>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {statusBadge(o.status)}
                  </div>
                </div>

                {/* Location */}
                <div className="flex items-start gap-1.5 text-xs bg-[var(--bg-subtle)]/55 p-2.5 rounded-xl">
                  <MapPin className="w-3.5 h-3.5 text-[#C6A46C] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {wilayaLabel} — {communeLabel}
                    </div>
                    {(o.address || o.deliveryCompany || o.trackingCode) && (
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                        {[o.address, o.deliveryCompany, o.trackingCode].filter(Boolean).join(' • ')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Parcel Contents */}
                <div className="space-y-1 text-xs">
                  {o.parcelContent && (
                    <div className="font-semibold text-[var(--text-primary)] whitespace-pre-line break-words">
                      {o.parcelContent}
                    </div>
                  )}
                  {o.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                      <span className="truncate">
                        {item.productName} ({item.color}/{item.size}) ×{item.quantity}
                      </span>
                      <span className="font-semibold tabular-nums shrink-0">
                        {formatDZD(item.lineTotal, lang)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Totals */}
                <div className="border-t border-[var(--border-color)] pt-2.5 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">{t.deliveries.productTotal}</span>
                    <span className="font-bold tabular-nums">{formatDZD(o.productTotal, lang)}</span>
                  </div>
                  {o.deliveryFee > 0 && (
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>{t.deliveries.deliveryFee}</span>
                      <span className="tabular-nums">{formatDZD(o.deliveryFee, lang)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm pt-0.5">
                    <span>{t.deliveries.totalCod}</span>
                    <span className="tabular-nums text-[#8A6A32] dark:text-[#E5C994]">
                      {formatDZD(o.totalCod, lang)}
                    </span>
                  </div>
                </div>

                {/* Return / Invoice Metadata */}
                {o.status === 'RETURNED' && (
                  <div className="text-[11px] rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/20 p-2 text-[#D94B4B] flex items-center justify-between gap-2">
                    <span className="truncate">{o.returnReason || t.deliveries.statusReturned}</span>
                    <Badge tone={o.restocked ? 'success' : 'warning'}>
                      {o.restocked ? t.deliveries.restockedBadge : t.deliveries.notRestockedBadge}
                    </Badge>
                  </div>
                )}

                {o.status === 'DELIVERED' && o.saleId && (
                  <button
                    type="button"
                    onClick={() => handleViewInvoice(o.saleId!)}
                    className="btn-ghost w-full py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Receipt className="w-3.5 h-3.5 text-[#C6A46C]" />
                    {t.deliveries.viewInvoice} ({o.invoiceNumber})
                  </button>
                )}

                {/* Action Buttons for SENT Orders */}
                {o.status === 'SENT' && (
                  <div className="mt-auto pt-2 border-t border-[var(--border-subtle)] flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDeliverMethod('CASH');
                        setDeliverTarget(o);
                      }}
                      className="flex-1 py-2 px-2 rounded-xl bg-[#27865B] hover:bg-[#1f6d4a] text-white text-xs font-bold transition inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t.deliveries.markDelivered}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReturnReason('');
                        setReturnRestock(o.items.length > 0);
                        setReturnTarget(o);
                      }}
                      className="flex-1 py-2 px-2 rounded-xl bg-[#D94B4B]/12 hover:bg-[#D94B4B]/20 text-[#D94B4B] border border-[#D94B4B]/25 text-xs font-bold transition inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t.deliveries.markReturned}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(o)}
                      className="p-2 rounded-xl border border-[var(--border-color)] text-[#C6A46C] hover:bg-[var(--bg-subtle)] transition cursor-pointer shrink-0"
                      aria-label={t.common.edit}
                      title={t.common.edit}
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(o)}
                        className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[#D94B4B] hover:bg-[#D94B4B]/10 transition cursor-pointer shrink-0"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}

                {o.status === 'RETURNED' && (
                  <div className="mt-auto pt-1 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => openEditModal(o)}
                      className="text-[11px] text-[#C6A46C] font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" />
                      {t.common.edit}
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(o)}
                        className="text-[11px] text-[var(--text-muted)] hover:text-[#D94B4B] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        {t.common.delete}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* New Delivery Order Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t.deliveries.newOrder}
        size="lg"
      >
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.customerName} *
              </label>
              <input
                className="input-luxury"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.customerPhone} *
              </label>
              <input
                dir="ltr"
                type="tel"
                className="input-luxury ltr-nums text-start"
                placeholder="05XX XX XX XX"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                required
              />
            </div>
          </div>

          {/* 69 Wilayas & Communes Cascading Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)]/55 border border-[var(--border-color)]">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.wilaya} *
              </label>
              <select
                className="input-luxury"
                value={wilayaCode}
                onChange={(e) => handleWilayaChange(Number(e.target.value))}
                required
              >
                {ALGERIA_WILAYAS.map((w) => (
                  <option key={w.code} value={w.code}>
                    {formatWilayaLabel(w, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {t.deliveries.commune} * ({getCommunesByWilaya(wilayaCode).length})
              </label>
              <input
                className="input-luxury py-1.5 text-xs"
                placeholder={t.deliveries.searchCommune}
                value={communeSearch}
                onChange={(e) => {
                  const v = e.target.value;
                  setCommuneSearch(v);
                  const matches = getCommunesByWilaya(wilayaCode).filter(
                    (c) =>
                      c.ar.toLowerCase().includes(v.trim().toLowerCase()) ||
                      c.fr.toLowerCase().includes(v.trim().toLowerCase())
                  );
                  if (matches[0]) setCommuneId(matches[0].id);
                }}
              />
              <select
                className="input-luxury"
                value={communeId}
                onChange={(e) => setCommuneId(Number(e.target.value))}
                required
              >
                {communesForWilaya.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'ar' ? c.ar : c.fr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Address, Courier & Tracking */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.address}
              </label>
              <input
                className="input-luxury"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.deliveryCompany}
              </label>
              <input
                className="input-luxury"
                value={deliveryCompany}
                onChange={(e) => setDeliveryCompany(e.target.value)}
                placeholder="Yalidine / ZR Express..."
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {COURIER_PRESETS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setDeliveryCompany(name)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition ${
                      deliveryCompany === name
                        ? 'bg-[#C6A46C] text-[#171717] border-[#C6A46C]'
                        : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Custom Free-Text Parcel Content & Price */}
          <div className="space-y-3 p-3.5 rounded-2xl border border-[#C6A46C]/45 bg-[#C6A46C]/6">
            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1">
                {t.deliveries.parcelContent}
              </label>
              <textarea
                className="input-luxury text-sm"
                rows={2}
                placeholder={t.deliveries.parcelContentPlaceholder}
                value={parcelContent}
                onChange={(e) => setParcelContent(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.manualProductTotal} ({t.common.currency})
              </label>
              <input
                type="number"
                min="0"
                className="input-luxury tabular-nums"
                placeholder={lines.length > 0 ? String(linesSubtotal) : '0'}
                value={manualProductTotal}
                onChange={(e) => setManualProductTotal(e.target.value)}
              />
            </div>
          </div>

          {/* Optional Inventory Link (disabled while editing existing linked items) */}
          {!editingOrder && (
            <div className="rounded-2xl border border-[var(--border-color)] overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-[var(--bg-subtle)]/40">
                <button
                  type="button"
                  onClick={() => setShowInventoryPicker((v) => !v)}
                  className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className={`w-3.5 h-3.5 transition-transform ${showInventoryPicker ? 'rotate-45' : ''}`} />
                  {t.deliveries.optionalInventoryLink}
                  {lines.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#C6A46C]/20 text-[#8A6A32] tabular-nums">
                      {lines.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#C6A46C]/15 text-[#9F7F48] cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  {t.products.scanCode}
                </button>
              </div>

              {(showInventoryPicker || lines.length > 0) && (
                <div className="p-3 space-y-2 border-t border-[var(--border-color)]">
                  <div className="grid grid-cols-12 gap-2">
                    <select
                      className="input-luxury col-span-7 sm:col-span-8 text-xs"
                      value={pickVariantId}
                      onChange={(e) => setPickVariantId(e.target.value)}
                    >
                      {variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.productName} ({v.color}/{v.size}) — {v.quantity}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      className="input-luxury col-span-2 text-xs tabular-nums"
                      value={pickQty}
                      onChange={(e) => setPickQty(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={handleAddLine}
                      className="btn-primary col-span-3 sm:col-span-2 text-xs py-2 cursor-pointer"
                    >
                      + {t.common.add}
                    </button>
                  </div>

                  {lines.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {lines.map((l) => (
                        <div
                          key={l.variantId}
                          className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--bg-subtle)] text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">
                              {l.productName} ({l.color}/{l.size})
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                              ×{l.quantity} — {formatDZD(mulMoney(l.unitSellingPrice, l.quantity), lang)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))}
                            className="p-1.5 text-[#D94B4B] hover:bg-[#D94B4B]/10 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Delivery Fee, Discount, Tracking & Notes */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.deliveryFee} ({t.common.currency})
              </label>
              <input
                type="number"
                min="0"
                className="input-luxury tabular-nums"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                placeholder="600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.discount} ({t.common.currency})
              </label>
              <input
                type="number"
                min="0"
                className="input-luxury tabular-nums"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                {t.deliveries.trackingCode}
              </label>
              <input
                dir="ltr"
                className="input-luxury ltr-nums text-start"
                value={trackingCode}
                onChange={(e) => setTrackingCode(e.target.value)}
              />
            </div>
          </div>

          <textarea
            className="input-luxury text-xs"
            rows={2}
            placeholder={t.common.notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          {/* Totals Summary */}
          <div className="rounded-2xl bg-[#171717] text-[#F6F4F0] p-3.5 space-y-1 text-xs">
            <div className="flex justify-between opacity-80">
              <span>{t.deliveries.productTotal}</span>
              <span className="tabular-nums">{formatDZD(draftProductTotal, lang)}</span>
            </div>
            <div className="flex justify-between opacity-80">
              <span>{t.deliveries.deliveryFee}</span>
              <span className="tabular-nums">{formatDZD(draftFee, lang)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm text-[#C6A46C] pt-1 border-t border-white/10">
              <span>{t.deliveries.totalCod}</span>
              <span className="tabular-nums">{formatDZD(draftCod, lang)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="btn-ghost flex-1 py-2.5 text-sm cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-gold flex-1 py-2.5 text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? t.common.loading : t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delivered Modal (Converts to Sale!) */}
      <Modal
        isOpen={Boolean(deliverTarget)}
        onClose={() => setDeliverTarget(null)}
        title={t.deliveries.markDeliveredTitle}
        subtitle={deliverTarget ? `${deliverTarget.orderNumber} — ${deliverTarget.customerName}` : undefined}
        size="sm"
      >
        {deliverTarget && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {t.deliveries.markDeliveredDesc}
            </p>
            <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-3 flex justify-between text-sm font-bold">
              <span>{t.deliveries.productTotal}</span>
              <span className="tabular-nums text-[#27865B]">
                {formatDZD(deliverTarget.productTotal, lang)}
              </span>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.pos.paymentMethod}</label>
              <select
                className="input-luxury"
                value={deliverMethod}
                onChange={(e) => setDeliverMethod(e.target.value as PaymentMethod)}
              >
                <option value="CASH">{t.pos.cash}</option>
                <option value="TRANSFER">{t.pos.transfer}</option>
                <option value="MOBILE">{t.pos.mobile}</option>
                <option value="CARD">{t.pos.card}</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeliverTarget(null)}
                className="btn-ghost flex-1 py-2.5 text-xs cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelivered}
                className="flex-1 py-2.5 text-xs rounded-xl font-bold text-white bg-[#27865B] hover:bg-[#1f6d4a] cursor-pointer"
              >
                {t.common.confirm}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Returned Modal (روتور) */}
      <Modal
        isOpen={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={t.deliveries.markReturnedTitle}
        subtitle={returnTarget ? `${returnTarget.orderNumber} — ${returnTarget.customerName}` : undefined}
        size="sm"
      >
        {returnTarget && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {t.deliveries.markReturnedDesc}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.deliveries.returnReason}</label>
              <input
                className="input-luxury text-xs"
                placeholder={t.deliveries.returnReasonPlaceholder}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={returnRestock}
                onChange={(e) => setReturnRestock(e.target.checked)}
                className="w-4 h-4 accent-[#C6A46C]"
              />
              {t.deliveries.restockItems}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="btn-ghost flex-1 py-2.5 text-xs cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmReturned}
                className="flex-1 py-2.5 text-xs rounded-xl font-bold text-white bg-[#D94B4B] hover:bg-[#c13c3c] cursor-pointer"
              >
                {t.common.confirm}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (actor && deleteTarget) {
            try {
              await deleteDeliveryOrder(actor, deleteTarget.id);
              notify(t.common.success, 'success');
            } catch (err) {
              const msg = err instanceof Error ? err.message : t.common.error;
              notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
            }
          }
        }}
        title={t.common.delete}
        message={t.deliveries.deleteConfirm}
        danger
      />

      {/* Receipt Modal for Delivered Orders */}
      <ReceiptModal
        isOpen={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        sale={receiptSale}
        items={receiptItems}
      />

      {/* QR / Barcode Scanner for adding parcel items */}
      <QrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScannedVariant}
      />
    </div>
  );
};
