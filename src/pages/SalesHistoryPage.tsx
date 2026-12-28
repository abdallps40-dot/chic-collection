import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, Printer, RotateCcw, Search, ShieldAlert, WifiOff } from 'lucide-react';
import { db } from '@/db/schema';
import { processSaleReturn, recordCustomerPayment } from '@/db/operations';
import { useApp } from '@/contexts/AppContext';
import { hasPermission } from '@/lib/permissions';
import { formatDZD } from '@/lib/money';
import { dateOnly, formatDateTime } from '@/lib/utils';
import type { PaymentMethod, Sale, SaleItem } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';
import { ReceiptModal } from '@/components/ui/ReceiptModal';

export const SalesHistoryPage: React.FC = () => {
  const { actor, employee, lang, t, notify } = useApp();
  const canViewAll = hasPermission(employee?.role, 'sales:view_all');
  const canReturn = hasPermission(employee?.role, 'sales:return');

  const allSales = useLiveQuery(() => db.sales.orderBy('createdAt').reverse().toArray(), []) || [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) || [];

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [empFilter, setEmpFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');

  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptItems, setReceiptItems] = useState<SaleItem[]>([]);

  // Additional payment modal
  const [paySale, setPaySale] = useState<Sale | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');

  // Return modal
  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnSaleItems, setReturnSaleItems] = useState<SaleItem[]>([]);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [restockMap, setRestockMap] = useState<Record<string, boolean>>({});
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('CASH');

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSales.filter((s) => {
      if (!canViewAll && s.employeeId !== employee?.id) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (empFilter !== 'ALL' && s.employeeId !== empFilter) return false;
      if (dateFilter && dateOnly(s.createdAt) !== dateFilter) return false;
      if (q) {
        const hit =
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.itemsSummary.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [allSales, canViewAll, employee?.id, statusFilter, empFilter, dateFilter, search]);

  const openReceipt = async (sale: Sale) => {
    const items = await db.saleItems.where('saleId').equals(sale.id).toArray();
    setReceiptSale(sale);
    setReceiptItems(items);
  };

  const openReturnModal = async (sale: Sale) => {
    const items = await db.saleItems.where('saleId').equals(sale.id).toArray();
    setReturnSale(sale);
    setReturnSaleItems(items);
    const qtyObj: Record<string, number> = {};
    const restockObj: Record<string, boolean> = {};
    items.forEach((i) => {
      qtyObj[i.id] = 0;
      restockObj[i.id] = true;
    });
    setReturnQtyMap(qtyObj);
    setRestockMap(restockObj);
    setReturnReason('');
  };

  const handlePayDebt = async () => {
    if (!actor || !paySale || !paySale.customerId) return;
    try {
      await recordCustomerPayment(actor, {
        customerId: paySale.customerId,
        saleId: paySale.id,
        amount: Number(payAmount) || 0,
        method: payMethod,
      });
      notify(t.common.success, 'success');
      setPaySale(null);
      setPayAmount('');
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    }
  };

  const handleProcessReturn = async () => {
    if (!actor || !returnSale) return;
    const reqItems = Object.entries(returnQtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([saleItemId, quantity]) => ({
        saleItemId,
        quantity,
        restock: restockMap[saleItemId] ?? true,
      }));
    if (reqItems.length === 0) {
      notify(t.common.required, 'warning');
      return;
    }
    try {
      await processSaleReturn(actor, {
        saleId: returnSale.id,
        items: reqItems,
        refundMethod,
        reason: returnReason || 'إرجاع زبونة',
      });
      notify(t.common.success, 'success');
      setReturnSale(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    }
  };

  const statusTone = (status: Sale['status']) => {
    switch (status) {
      case 'COMPLETED':
        return 'success';
      case 'PARTIAL':
      case 'PARTIAL_RETURN':
        return 'warning';
      case 'DEBT':
      case 'RETURNED':
      case 'REVERSED':
        return 'danger';
      default:
        return 'neutral';
    }
  };

  const statusLabel = (status: Sale['status']) => {
    switch (status) {
      case 'COMPLETED':
        return t.sales.completed;
      case 'PARTIAL':
        return t.sales.partial;
      case 'DEBT':
        return t.sales.debt;
      case 'RETURNED':
        return t.sales.returned;
      case 'PARTIAL_RETURN':
        return t.sales.partialReturn;
      case 'REVERSED':
        return t.sales.reversed;
    }
  };

  return (
    <div className="space-y-5 animate-fade-in-up">
      <div>
        <h2 className="text-xl font-bold">{t.sales.title}</h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-[#C6A46C]" />
          {t.sales.immutableNote}
        </p>
      </div>

      {/* Filters */}
      <div className="card-luxury p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            className="input-luxury ps-9 py-2 text-xs"
            placeholder={t.common.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="input-luxury py-2 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="ALL">{t.sales.filterStatus}</option>
          <option value="COMPLETED">{t.sales.completed}</option>
          <option value="PARTIAL">{t.sales.partial}</option>
          <option value="DEBT">{t.sales.debt}</option>
          <option value="PARTIAL_RETURN">{t.sales.partialReturn}</option>
          <option value="RETURNED">{t.sales.returned}</option>
        </select>
        {canViewAll && (
          <select className="input-luxury py-2 text-xs" value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
            <option value="ALL">{t.audit.filterEmployee}</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.name}</option>
            ))}
          </select>
        )}
        <input
          type="date"
          className="input-luxury py-2 text-xs"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
        />
      </div>

      {/* Sales List */}
      {filteredSales.length === 0 ? (
        <div className="card-luxury py-12 text-center text-sm text-[var(--text-muted)]">
          {t.common.noData}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSales.map((s) => (
            <div key={s.id} className="card-luxury p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold tabular-nums">{s.invoiceNumber}</span>
                    <Badge tone={statusTone(s.status)}>{statusLabel(s.status)}</Badge>
                    {s.madeOffline && (
                      <Badge tone="warning">
                        <WifiOff className="w-3 h-3" />
                        OFFLINE
                      </Badge>
                    )}
                    <span
                      className={`w-2 h-2 rounded-full ${
                        s.syncStatus === 'synced' ? 'bg-[#27865B]' : s.syncStatus === 'error' ? 'bg-[#D94B4B]' : 'bg-[#D9822B]'
                      }`}
                      title={s.syncStatus}
                    />
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-1">
                    {formatDateTime(s.createdAt, lang)} • {s.employeeName} • {s.customerName}
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-base font-bold tabular-nums">{formatDZD(s.total, lang)}</div>
                  <div className="text-[11px] flex items-center justify-end gap-2 mt-0.5 tabular-nums">
                    <span className="text-[#27865B]">{t.sales.paid}: {formatDZD(s.paidAmount, lang)}</span>
                    {s.remainingAmount > 0 && (
                      <span className="text-[#D94B4B] font-semibold">
                        {t.sales.remaining}: {formatDZD(s.remainingAmount, lang)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)]/55 rounded-xl px-3 py-2">
                {s.itemsSummary}
                {s.returnedAmount > 0 && (
                  <span className="ms-2 text-[#D94B4B] font-semibold">
                    ({t.sales.returned}: {formatDZD(s.returnedAmount, lang)})
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  onClick={() => openReceipt(s)}
                  className="btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t.common.print} / PDF
                </button>
                {s.remainingAmount > 0 && s.customerId && (
                  <button
                    onClick={() => {
                      setPaySale(s);
                      setPayAmount(String(s.remainingAmount));
                    }}
                    className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    {t.sales.addPayment}
                  </button>
                )}
                {canReturn && s.status !== 'RETURNED' && (
                  <button
                    onClick={() => openReturnModal(s)}
                    className="px-3 py-1.5 rounded-xl border border-[#D94B4B]/40 text-[#D94B4B] hover:bg-[#D94B4B]/10 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t.sales.processReturn}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Receipt Modal */}
      <ReceiptModal
        isOpen={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        sale={receiptSale}
        items={receiptItems}
      />

      {/* Additional Debt Payment Modal */}
      <Modal
        isOpen={Boolean(paySale)}
        onClose={() => setPaySale(null)}
        title={t.sales.addPayment}
        subtitle={paySale ? `${paySale.invoiceNumber} — ${paySale.customerName}` : ''}
        size="sm"
      >
        <div className="space-y-4">
          <div className="text-xs bg-[var(--bg-subtle)] p-3 rounded-xl flex justify-between">
            <span>{t.sales.remaining}</span>
            <span className="font-bold text-[#D94B4B] tabular-nums">
              {formatDZD(paySale?.remainingAmount || 0, lang)}
            </span>
          </div>
          <input
            type="number"
            min="1"
            max={paySale?.remainingAmount || undefined}
            className="input-luxury tabular-nums"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            placeholder={t.common.amount}
          />
          <select className="input-luxury" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
            <option value="CASH">{t.pos.cash}</option>
            <option value="CARD">{t.pos.card}</option>
            <option value="TRANSFER">{t.pos.transfer}</option>
            <option value="MOBILE">{t.pos.mobile}</option>
          </select>
          <button onClick={handlePayDebt} className="btn-primary w-full py-2.5 text-sm cursor-pointer">
            {t.common.confirm}
          </button>
        </div>
      </Modal>

      {/* Process Return Modal */}
      <Modal
        isOpen={Boolean(returnSale)}
        onClose={() => setReturnSale(null)}
        title={t.sales.processReturn}
        subtitle={returnSale?.invoiceNumber}
        size="md"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {returnSaleItems.map((item) => {
              const available = item.quantity - item.returnedQuantity;
              return (
                <div key={item.id} className="p-3 rounded-xl border border-[var(--border-color)] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold">{item.productName}</div>
                      <div className="text-[var(--text-muted)]">
                        {item.color} • {item.size} • {formatDZD(item.unitSellingPrice, lang)}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={available}
                      disabled={available <= 0}
                      className="input-luxury w-20 py-1 text-xs text-center tabular-nums"
                      value={returnQtyMap[item.id] || 0}
                      onChange={(e) =>
                        setReturnQtyMap((prev) => ({
                          ...prev,
                          [item.id]: Math.min(available, Math.max(0, parseInt(e.target.value || '0', 10))),
                        }))
                      }
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={restockMap[item.id] ?? true}
                      onChange={(e) =>
                        setRestockMap((prev) => ({ ...prev, [item.id]: e.target.checked }))
                      }
                    />
                    {t.sales.restockItems}
                  </label>
                </div>
              );
            })}
          </div>
          <select className="input-luxury" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}>
            <option value="CASH">{t.pos.cash}</option>
            <option value="CARD">{t.pos.card}</option>
            <option value="TRANSFER">{t.pos.transfer}</option>
          </select>
          <input
            className="input-luxury"
            placeholder={t.sales.returnReason}
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
          />
          <button onClick={handleProcessReturn} className="w-full py-2.5 rounded-xl bg-[#D94B4B] text-white font-semibold text-sm hover:opacity-90 cursor-pointer">
            {t.sales.confirmReturn}
          </button>
        </div>
      </Modal>
    </div>
  );
};
