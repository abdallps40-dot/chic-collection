import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Archive,
  Banknote,
  CheckCircle2,
  Edit2,
  PackageCheck,
  Plus,
  RotateCcw,
  Trash2,
  Truck,
} from 'lucide-react';
import { db } from '@/db/schema';
import {
  createPurchase,
  deleteSupplier,
  getSupplierLinkedCounts,
  paySupplier,
  receivePurchaseGoods,
  saveSupplier,
  setSupplierActive,
  type PurchaseItemInput,
  type SupplierLinkedCounts,
} from '@/db/operations';
import { useApp } from '@/contexts/AppContext';
import { formatDZD } from '@/lib/money';
import { hasPermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import type { PaymentMethod, Supplier } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export const SuppliersPage: React.FC = () => {
  const { actor, lang, t, notify } = useApp();
  const [tab, setTab] = useState<'suppliers' | 'purchases'>('suppliers');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived'>('active');

  const allSuppliers = useLiveQuery(() => db.suppliers.orderBy('name').toArray(), []) || [];
  const activeSuppliers = allSuppliers.filter((s) => s.active !== false && !s.deleted);
  const archivedSuppliers = allSuppliers.filter((s) => s.active === false || Boolean(s.deleted));
  const displayedSuppliers = statusFilter === 'active' ? activeSuppliers : archivedSuppliers;

  const purchases = useLiveQuery(() => db.purchases.orderBy('createdAt').reverse().toArray(), []) || [];
  const variants = useLiveQuery(() => db.productVariants.filter((v) => v.active && !v.deleted).toArray(), []) || [];
  const products = useLiveQuery(() => db.products.filter((p) => p.active && !p.deleted).toArray(), []) || [];

  const canHardDelete = hasPermission(actor?.role, 'suppliers:delete');

  const [supModal, setSupModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sNotes, setSNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<{
    supplier: Supplier;
    linked: SupplierLinkedCounts;
    ownerRestricted: boolean;
  } | null>(null);

  const [paySup, setPaySup] = useState<Supplier | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');

  // Purchase Order Modal
  const [poModal, setPoModal] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poVariantId, setPoVariantId] = useState('');
  const [poQty, setPoQty] = useState('1');
  const [poCost, setPoCost] = useState('');
  const [poItems, setPoItems] = useState<PurchaseItemInput[]>([]);
  const [poPaid, setPoPaid] = useState('0');
  const [poNotes, setPoNotes] = useState('');

  const openCreateSupplier = () => {
    setEditingSupplier(null);
    setSName('');
    setSPhone('');
    setSAddress('');
    setSNotes('');
    setSupModal(true);
  };

  const openEditSupplier = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setSName(supplier.name);
    setSPhone(supplier.phone);
    setSAddress(supplier.address);
    setSNotes(supplier.notes);
    setSupModal(true);
  };

  const closeSupplierModal = () => {
    setSupModal(false);
    setEditingSupplier(null);
    setSName('');
    setSPhone('');
    setSAddress('');
    setSNotes('');
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !sName.trim()) return;
    try {
      await saveSupplier(actor, {
        id: editingSupplier?.id,
        name: sName,
        phone: sPhone,
        address: sAddress,
        notes: sNotes,
      });
      notify(t.common.success, 'success');
      closeSupplierModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const handleDeleteClick = async (supplier: Supplier) => {
    try {
      const linked = await getSupplierLinkedCounts(supplier.id);
      if (linked.total === 0 && canHardDelete) {
        setDeleteTarget(supplier);
      } else {
        setArchiveTarget({
          supplier,
          linked,
          ownerRestricted: linked.total === 0 && !canHardDelete,
        });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!actor || !deleteTarget) return;
    try {
      await deleteSupplier(actor, deleteTarget.id);
      notify(t.common.success, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      if (msg === 'SUPPLIER_HAS_LINKED_RECORDS') {
        const linked = await getSupplierLinkedCounts(deleteTarget.id);
        setArchiveTarget({ supplier: deleteTarget, linked, ownerRestricted: false });
      } else {
        notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
      }
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleArchiveSupplier = async () => {
    if (!actor || !archiveTarget) return;
    try {
      await setSupplierActive(actor, archiveTarget.supplier.id, false);
      notify(t.common.success, 'success');
      setArchiveTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const handleRestoreSupplier = async (supplier: Supplier) => {
    if (!actor) return;
    try {
      await setSupplierActive(actor, supplier.id, true);
      notify(t.common.success, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !paySup) return;
    try {
      await paySupplier(actor, {
        supplierId: paySup.id,
        amount: Number(payAmt) || 0,
        method: payMethod,
      });
      notify(t.common.success, 'success');
      setPaySup(null);
      setPayAmt('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const addPoLine = () => {
    const v = variants.find((x) => x.id === poVariantId);
    if (!v) return;
    const p = products.find((x) => x.id === v.productId);
    const cost = Number(poCost) || p?.purchasePrice || 0;
    const qty = Math.max(1, parseInt(poQty || '1', 10));
    setPoItems((prev) => [
      ...prev,
      {
        productId: v.productId,
        productName: v.productName,
        variantId: v.id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        quantity: qty,
        unitCost: cost,
      },
    ]);
    setPoQty('1');
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !poSupplierId || poItems.length === 0) {
      notify(t.common.required, 'warning');
      return;
    }
    try {
      await createPurchase(actor, {
        supplierId: poSupplierId,
        items: poItems,
        paidAmount: Number(poPaid) || 0,
        paymentMethod: 'CASH',
        notes: poNotes,
        receiveImmediately: false,
      });
      notify(t.common.success, 'success');
      setPoItems([]);
      setPoPaid('0');
      setPoNotes('');
      setPoModal(false);
      setTab('purchases');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  const handleReceive = async (purchaseId: string) => {
    if (!actor) return;
    try {
      await receivePurchaseGoods(actor, purchaseId);
      notify(t.common.success, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.common.error;
      notify(msg === 'UNAUTHORIZED' ? t.common.unauthorized : msg, 'error');
    }
  };

  return (
    <div className="space-y-5 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{t.suppliers.title}</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 flex items-center gap-1.5">
            <PackageCheck className="w-3.5 h-3.5 text-[#C6A46C]" />
            {t.suppliers.stockRuleNote}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={openCreateSupplier} className="btn-ghost px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            {t.suppliers.addSupplier}
          </button>
          <button
            onClick={() => {
              setPoSupplierId(activeSuppliers[0]?.id || '');
              setPoVariantId(variants[0]?.id || '');
              setPoModal(true);
            }}
            className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.suppliers.addPurchase}
          </button>
        </div>
      </div>

      {/* Tabs & Active/Archived Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
          {(['suppliers', 'purchases'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === k ? 'bg-[#171717] text-[#F6F4F0]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {k === 'suppliers' ? t.suppliers.suppliersTab : t.suppliers.purchasesTab}
            </button>
          ))}
        </div>

        {tab === 'suppliers' && (archivedSuppliers.length > 0 || statusFilter === 'archived') && (
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 text-xs">
            <button
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.suppliers.activeFilter} ({activeSuppliers.length})
            </button>
            <button
              onClick={() => setStatusFilter('archived')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                statusFilter === 'archived'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Archive className="w-3 h-3" />
              {t.suppliers.archivedFilter}
              {archivedSuppliers.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-[#C6A46C]/20 text-[#9F7F48] tabular-nums">
                  {archivedSuppliers.length}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {tab === 'suppliers' ? (
        displayedSuppliers.length === 0 ? (
          <div className="card-luxury py-12 text-center text-[var(--text-muted)]">
            <Truck className="w-10 h-10 mx-auto text-[#C6A46C]/50 mb-2" />
            {t.common.noData}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {displayedSuppliers.map((s) => {
              const isArchived = s.active === false || Boolean(s.deleted);
              return (
                <div
                  key={s.id}
                  className={`card-luxury p-4 space-y-3 transition ${isArchived ? 'opacity-80 border-dashed' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold truncate">{s.name}</span>
                        {isArchived && <Badge tone="warning">{t.suppliers.archived}</Badge>}
                      </div>
                      {s.phone && (
                        <div className="text-xs text-[var(--text-muted)] tabular-nums ltr-nums mt-0.5" dir="ltr">
                          {s.phone}
                        </div>
                      )}
                      {s.address && (
                        <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">{s.address}</div>
                      )}
                    </div>
                    <Badge tone={s.totalDebt > 0 ? 'danger' : 'success'}>
                      {formatDZD(s.totalDebt, lang)}
                    </Badge>
                  </div>

                  <div className="text-xs bg-[var(--bg-subtle)]/55 p-2.5 rounded-xl flex justify-between">
                    <span className="text-[var(--text-muted)]">{t.suppliers.totalPurchased}</span>
                    <span className="font-bold tabular-nums">{formatDZD(s.totalPurchased, lang)}</span>
                  </div>

                  {s.totalDebt > 0 && (
                    <button
                      onClick={() => {
                        setPaySup(s);
                        setPayAmt(String(s.totalDebt));
                      }}
                      className="btn-primary w-full py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      {t.suppliers.paySupplier}
                    </button>
                  )}

                  <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditSupplier(s)}
                      className="btn-ghost flex-1 py-2 px-3 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#C6A46C]" />
                      {t.common.edit}
                    </button>
                    {isArchived ? (
                      <button
                        type="button"
                        onClick={() => handleRestoreSupplier(s)}
                        className="flex-1 py-2 px-3 text-xs rounded-xl font-semibold border border-[#27865B]/30 bg-[#27865B]/10 text-[#27865B] hover:bg-[#27865B]/18 transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {t.suppliers.restoreSupplier}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleDeleteClick(s)}
                        className="flex-1 py-2 px-3 text-xs rounded-xl font-semibold border border-[#D94B4B]/25 bg-[#D94B4B]/8 text-[#D94B4B] hover:bg-[#D94B4B]/15 transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t.common.delete}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {purchases.length === 0 ? (
            <div className="card-luxury py-12 text-center text-sm text-[var(--text-muted)]">{t.common.noData}</div>
          ) : (
            purchases.map((po) => (
              <div key={po.id} className="card-luxury p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold tabular-nums">{po.purchaseNumber}</span>
                    <Badge tone={po.status === 'RECEIVED' ? 'success' : 'warning'}>
                      {po.status === 'RECEIVED' ? t.suppliers.statusReceived : t.suppliers.statusOrdered}
                    </Badge>
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-1">
                    {po.supplierName} • {formatDateTime(po.createdAt, lang)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-end tabular-nums text-xs">
                    <div className="font-bold text-sm">{formatDZD(po.totalAmount, lang)}</div>
                    {po.remainingAmount > 0 && (
                      <div className="text-[#D94B4B]">{t.sales.remaining}: {formatDZD(po.remainingAmount, lang)}</div>
                    )}
                  </div>
                  {po.status !== 'RECEIVED' && (
                    <button
                      onClick={() => handleReceive(po.id)}
                      className="btn-gold px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t.suppliers.receiveGoods}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Add / Edit Supplier Modal */}
      <Modal
        isOpen={supModal}
        onClose={closeSupplierModal}
        title={editingSupplier ? t.suppliers.editSupplier : t.suppliers.addSupplier}
        size="sm"
      >
        <form onSubmit={handleSaveSupplier} className="space-y-3">
          <input className="input-luxury" placeholder={t.common.name} value={sName} onChange={(e) => setSName(e.target.value)} required />
          <input dir="ltr" className="input-luxury ltr-nums text-start" placeholder={t.common.phone} value={sPhone} onChange={(e) => setSPhone(e.target.value)} />
          <input className="input-luxury" placeholder={t.common.address} value={sAddress} onChange={(e) => setSAddress(e.target.value)} />
          <textarea className="input-luxury" rows={2} placeholder={t.common.notes} value={sNotes} onChange={(e) => setSNotes(e.target.value)} />
          <div className="flex items-center gap-2 pt-1">
            <button type="button" onClick={closeSupplierModal} className="btn-ghost flex-1 py-2.5 text-sm cursor-pointer">
              {t.common.cancel}
            </button>
            <button type="submit" className="btn-primary flex-1 py-2.5 text-sm cursor-pointer">
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Hard Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={t.suppliers.deleteSupplier}
        message={deleteTarget ? `${deleteTarget.name} — ${t.suppliers.deleteConfirm}` : t.suppliers.deleteConfirm}
        confirmLabel={t.common.delete}
        danger
      />

      {/* Archive / Deactivate Modal for Linked Records or Manager Role */}
      <Modal
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={t.suppliers.linkedRecordsTitle}
        subtitle={archiveTarget?.supplier.name}
        size="sm"
      >
        {archiveTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#C6A46C]/15 text-[#9F7F48] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {archiveTarget.ownerRestricted ? t.suppliers.ownerOnlyDeleteDesc : t.suppliers.linkedRecordsDesc}
              </p>
            </div>

            {archiveTarget.linked.total > 0 && (
              <div className="rounded-xl bg-[var(--bg-subtle)]/70 p-3 space-y-2 text-xs">
                {archiveTarget.linked.products > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">{t.suppliers.linkedProducts}</span>
                    <span className="font-bold tabular-nums">{archiveTarget.linked.products}</span>
                  </div>
                )}
                {archiveTarget.linked.purchases > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">{t.suppliers.linkedPurchases}</span>
                    <span className="font-bold tabular-nums">{archiveTarget.linked.purchases}</span>
                  </div>
                )}
                {archiveTarget.linked.payments > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">{t.suppliers.linkedPayments}</span>
                    <span className="font-bold tabular-nums">{archiveTarget.linked.payments}</span>
                  </div>
                )}
                {archiveTarget.linked.hasDebt && (
                  <div className="flex justify-between text-[#D94B4B]">
                    <span>{t.suppliers.linkedDebt}</span>
                    <span className="font-bold tabular-nums">
                      {formatDZD(archiveTarget.supplier.totalDebt, lang)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button type="button" onClick={() => setArchiveTarget(null)} className="btn-ghost px-4 py-2 text-sm cursor-pointer">
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleArchiveSupplier}
                className="btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Archive className="w-4 h-4" />
                {t.suppliers.archiveSupplier}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Pay Supplier Modal */}
      <Modal isOpen={Boolean(paySup)} onClose={() => setPaySup(null)} title={t.suppliers.paySupplier} subtitle={paySup?.name} size="sm">
        <form onSubmit={handlePaySupplier} className="space-y-3">
          <input type="number" min="1" className="input-luxury tabular-nums" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} required />
          <select className="input-luxury" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
            <option value="CASH">{t.pos.cash}</option>
            <option value="TRANSFER">{t.pos.transfer}</option>
            <option value="CARD">{t.pos.card}</option>
          </select>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">{t.common.confirm}</button>
        </form>
      </Modal>

      {/* Create Purchase Order Modal */}
      <Modal isOpen={poModal} onClose={() => setPoModal(false)} title={t.suppliers.addPurchase} size="lg">
        <form onSubmit={handleCreatePo} className="space-y-4">
          <select className="input-luxury" value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} required>
            <option value="">{t.products.supplier}</option>
            {activeSuppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select className="input-luxury sm:col-span-6 text-xs" value={poVariantId} onChange={(e) => setPoVariantId(e.target.value)}>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.productName} ({v.color}/{v.size})
                </option>
              ))}
            </select>
            <input type="number" min="1" className="input-luxury sm:col-span-2 text-xs tabular-nums" placeholder={t.common.quantity} value={poQty} onChange={(e) => setPoQty(e.target.value)} />
            <input type="number" min="0" className="input-luxury sm:col-span-2 text-xs tabular-nums" placeholder={t.products.purchasePrice} value={poCost} onChange={(e) => setPoCost(e.target.value)} />
            <button type="button" onClick={addPoLine} className="btn-primary sm:col-span-2 text-xs py-2 cursor-pointer">+ {t.common.add}</button>
          </div>
          {poItems.length > 0 && (
            <div className="space-y-1.5">
              {poItems.map((i, idx) => (
                <div key={idx} className="flex justify-between text-xs p-2 rounded-xl bg-[var(--bg-subtle)]">
                  <span>{i.productName} ({i.color}/{i.size}) ×{i.quantity}</span>
                  <span className="font-bold tabular-nums">{formatDZD(i.unitCost * i.quantity, lang)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{t.pos.paidAmount}</label>
              <input type="number" min="0" className="input-luxury tabular-nums" value={poPaid} onChange={(e) => setPoPaid(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.notes}</label>
              <input className="input-luxury" value={poNotes} onChange={(e) => setPoNotes(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="btn-gold w-full py-2.5 text-sm cursor-pointer">{t.common.save}</button>
        </form>
      </Modal>
    </div>
  );
};
