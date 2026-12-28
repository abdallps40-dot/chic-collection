import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, CheckCircle2, PackageCheck, Plus, Truck } from 'lucide-react';
import { db } from '@/db/schema';
import {
  createPurchase,
  paySupplier,
  receivePurchaseGoods,
  saveSupplier,
  type PurchaseItemInput,
} from '@/db/operations';
import { useApp } from '@/contexts/AppContext';
import { formatDZD } from '@/lib/money';
import { formatDateTime } from '@/lib/utils';
import type { PaymentMethod, Supplier } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';

export const SuppliersPage: React.FC = () => {
  const { actor, lang, t, notify } = useApp();
  const [tab, setTab] = useState<'suppliers' | 'purchases'>('suppliers');

  const suppliers = useLiveQuery(() => db.suppliers.orderBy('name').toArray(), []) || [];
  const purchases = useLiveQuery(() => db.purchases.orderBy('createdAt').reverse().toArray(), []) || [];
  const variants = useLiveQuery(() => db.productVariants.filter((v) => v.active && !v.deleted).toArray(), []) || [];
  const products = useLiveQuery(() => db.products.filter((p) => p.active && !p.deleted).toArray(), []) || [];

  const [supModal, setSupModal] = useState(false);
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sNotes, setSNotes] = useState('');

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

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !sName.trim()) return;
    await saveSupplier(actor, { name: sName, phone: sPhone, address: sAddress, notes: sNotes });
    notify(t.common.success, 'success');
    setSName('');
    setSPhone('');
    setSAddress('');
    setSNotes('');
    setSupModal(false);
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !paySup) return;
    await paySupplier(actor, {
      supplierId: paySup.id,
      amount: Number(payAmt) || 0,
      method: payMethod,
    });
    notify(t.common.success, 'success');
    setPaySup(null);
    setPayAmt('');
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
  };

  const handleReceive = async (purchaseId: string) => {
    if (!actor) return;
    await receivePurchaseGoods(actor, purchaseId);
    notify(t.common.success, 'success');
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
          <button onClick={() => setSupModal(true)} className="btn-ghost px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            {t.suppliers.addSupplier}
          </button>
          <button
            onClick={() => {
              setPoSupplierId(suppliers[0]?.id || '');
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

      {/* Tabs */}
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

      {tab === 'suppliers' ? (
        suppliers.length === 0 ? (
          <div className="card-luxury py-12 text-center text-[var(--text-muted)]">
            <Truck className="w-10 h-10 mx-auto text-[#C6A46C]/50 mb-2" />
            {t.common.noData}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {suppliers.map((s) => (
              <div key={s.id} className="card-luxury p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold">{s.name}</div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">{s.phone}</div>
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
              </div>
            ))}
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

      {/* Add Supplier Modal */}
      <Modal isOpen={supModal} onClose={() => setSupModal(false)} title={t.suppliers.addSupplier} size="sm">
        <form onSubmit={handleSaveSupplier} className="space-y-3">
          <input className="input-luxury" placeholder={t.common.name} value={sName} onChange={(e) => setSName(e.target.value)} required />
          <input className="input-luxury" placeholder={t.common.phone} value={sPhone} onChange={(e) => setSPhone(e.target.value)} />
          <input className="input-luxury" placeholder={t.common.address} value={sAddress} onChange={(e) => setSAddress(e.target.value)} />
          <textarea className="input-luxury" rows={2} placeholder={t.common.notes} value={sNotes} onChange={(e) => setSNotes(e.target.value)} />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">{t.common.save}</button>
        </form>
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
            {suppliers.map((s) => (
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
