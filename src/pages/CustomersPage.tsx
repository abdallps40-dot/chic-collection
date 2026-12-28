import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, Edit2, History, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import { db } from '@/db/schema';
import { deleteCustomer, recordCustomerPayment, saveCustomer } from '@/db/operations';
import { useApp } from '@/contexts/AppContext';
import { formatDZD } from '@/lib/money';
import { hasPermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import type { Customer, PaymentMethod } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export const CustomersPage: React.FC = () => {
  const { actor, lang, t, notify } = useApp();
  const canDelete = hasPermission(actor?.role, 'customers:delete');
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) || [];
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [payCustomer, setPayCustomer] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');

  const detailSales = useLiveQuery(
    async () =>
      detailCustomer
        ? db.sales.where('customerId').equals(detailCustomer.id).reverse().sortBy('createdAt')
        : [],
    [detailCustomer?.id]
  ) || [];

  const detailPayments = useLiveQuery(
    async () =>
      detailCustomer
        ? db.payments.where('customerId').equals(detailCustomer.id).reverse().sortBy('createdAt')
        : [],
    [detailCustomer?.id]
  ) || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setName(customer.name);
    setPhone(customer.phone);
    setAddress(customer.address);
    setNotes(customer.notes);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !name.trim()) return;
    try {
      await saveCustomer(actor, { id: editing?.id, name, phone, address, notes });
      notify(t.common.success, 'success');
      setModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!actor || !deleteTarget) return;
    try {
      await deleteCustomer(actor, deleteTarget.id);
      if (detailCustomer?.id === deleteTarget.id) setDetailCustomer(null);
      if (payCustomer?.id === deleteTarget.id) setPayCustomer(null);
      notify(t.common.success, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleCollectDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !payCustomer) return;
    try {
      await recordCustomerPayment(actor, {
        customerId: payCustomer.id,
        amount: Number(payAmount) || 0,
        method: payMethod,
      });
      notify(t.common.success, 'success');
      setPayCustomer(null);
      setPayAmount('');
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    }
  };

  return (
    <div className="space-y-5 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{t.customers.title}</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {customers.length} {lang === 'ar' ? 'زبونة مسجلة' : 'clientes enregistrées'}
          </p>
        </div>
        <button onClick={openCreate} className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" />
          {t.customers.addCustomer}
        </button>
      </div>

      <div className="card-luxury p-3.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            className="input-luxury ps-9 py-2 text-xs"
            placeholder={t.common.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card-luxury py-12 text-center space-y-2 text-[var(--text-muted)]">
          <Users className="w-10 h-10 mx-auto text-[#C6A46C]/50" />
          <p className="text-sm">{t.common.noData}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <div key={c.id} className="card-luxury p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{c.name}</div>
                  {c.phone && (
                    <div className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1 mt-0.5 tabular-nums ltr-nums" dir="ltr">
                      <Phone className="w-3 h-3" />
                      {c.phone}
                    </div>
                  )}
                </div>
                <Badge tone={c.totalDebt > 0 ? 'danger' : 'success'}>
                  {c.totalDebt > 0 ? formatDZD(c.totalDebt, lang) : t.customers.noDebt}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs bg-[var(--bg-subtle)]/55 rounded-xl p-2.5">
                <div>
                  <span className="text-[var(--text-muted)] block text-[10px]">{t.customers.totalSpent}</span>
                  <span className="font-bold tabular-nums">{formatDZD(c.totalSpent, lang)}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[10px]">{t.customers.purchaseCount}</span>
                  <span className="font-bold tabular-nums">{c.purchaseCount}</span>
                </div>
              </div>

              {c.totalDebt > 0 && (
                <button
                  onClick={() => {
                    setPayCustomer(c);
                    setPayAmount(String(c.totalDebt));
                  }}
                  className="btn-primary w-full py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Banknote className="w-3.5 h-3.5" />
                  {t.customers.registerPayment}
                </button>
              )}

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailCustomer(c)}
                  className="btn-ghost flex-1 py-1.5 px-2.5 text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  {t.common.details}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="btn-ghost py-1.5 px-2.5 text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                  aria-label={t.common.edit}
                  title={t.common.edit}
                >
                  <Edit2 className="w-3.5 h-3.5 text-[#C6A46C]" />
                  {t.common.edit}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    className="py-1.5 px-2.5 text-xs rounded-xl font-semibold border border-[#D94B4B]/25 bg-[#D94B4B]/8 text-[#D94B4B] hover:bg-[#D94B4B]/15 transition inline-flex items-center justify-center gap-1 cursor-pointer"
                    aria-label={t.common.delete}
                    title={t.common.delete}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.common.delete}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Customer Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.customers.editCustomer : t.customers.addCustomer}
        size="sm"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <input className="input-luxury" placeholder={t.common.name} value={name} onChange={(e) => setName(e.target.value)} required />
          <input dir="ltr" className="input-luxury ltr-nums text-start" placeholder={t.common.phone} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <input className="input-luxury" placeholder={t.common.address} value={address} onChange={(e) => setAddress(e.target.value)} />
          <textarea className="input-luxury" rows={2} placeholder={t.common.notes} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">{t.common.save}</button>
        </form>
      </Modal>

      {/* Register Debt Payment Modal */}
      <Modal
        isOpen={Boolean(payCustomer)}
        onClose={() => setPayCustomer(null)}
        title={t.customers.registerPayment}
        subtitle={payCustomer?.name}
        size="sm"
      >
        <form onSubmit={handleCollectDebt} className="space-y-3">
          <div className="bg-[var(--bg-subtle)] p-3 rounded-xl flex justify-between text-xs">
            <span>{t.customers.outstandingDebt}</span>
            <span className="font-bold text-[#D94B4B] tabular-nums">{formatDZD(payCustomer?.totalDebt || 0, lang)}</span>
          </div>
          <input
            type="number"
            min="1"
            className="input-luxury tabular-nums"
            placeholder={t.common.amount}
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            required
          />
          <select className="input-luxury" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
            <option value="CASH">{t.pos.cash}</option>
            <option value="CARD">{t.pos.card}</option>
            <option value="TRANSFER">{t.pos.transfer}</option>
            <option value="MOBILE">{t.pos.mobile}</option>
          </select>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">{t.common.confirm}</button>
        </form>
      </Modal>

      {/* Delete Customer Confirm Dialog (OWNER only) */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={t.customers.deleteCustomer}
        message={
          deleteTarget
            ? deleteTarget.totalDebt > 0
              ? `${deleteTarget.name} — ${t.customers.deleteDebtWarning} ${formatDZD(deleteTarget.totalDebt, lang)}. ${t.customers.deleteConfirm}`
              : `${deleteTarget.name} — ${t.customers.deleteConfirm}`
            : t.customers.deleteConfirm
        }
        confirmLabel={t.common.delete}
        danger
      />

      {/* Customer Detail History Modal */}
      <Modal
        isOpen={Boolean(detailCustomer)}
        onClose={() => setDetailCustomer(null)}
        title={detailCustomer?.name || ''}
        subtitle={detailCustomer?.phone}
        size="lg"
      >
        <div className="space-y-5">
          <div>
            <h4 className="text-xs font-bold text-[var(--text-secondary)] mb-2">{t.customers.purchaseHistory}</h4>
            {detailSales.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">{t.common.noData}</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {detailSales.map((s) => (
                  <div key={s.id} className="flex items-center justify-between p-2.5 rounded-xl border border-[var(--border-color)] text-xs">
                    <div>
                      <div className="font-bold tabular-nums">{s.invoiceNumber}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{formatDateTime(s.createdAt, lang)}</div>
                    </div>
                    <div className="text-end tabular-nums">
                      <div className="font-bold">{formatDZD(s.total, lang)}</div>
                      {s.remainingAmount > 0 && <div className="text-[10px] text-[#D94B4B]">{formatDZD(s.remainingAmount, lang)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <h4 className="text-xs font-bold text-[var(--text-secondary)] mb-2">{t.customers.paymentHistory}</h4>
            {detailPayments.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">{t.common.noData}</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {detailPayments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-subtle)]/55 text-xs">
                    <div>
                      <div className="font-semibold">{p.notes || p.transactionType}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{formatDateTime(p.createdAt, lang)} • {p.method}</div>
                    </div>
                    <span className="font-bold tabular-nums text-[#27865B]">{formatDZD(p.amount, lang)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
