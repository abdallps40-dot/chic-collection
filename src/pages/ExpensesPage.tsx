import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ImagePlus, Plus, RotateCcw, Wallet } from 'lucide-react';
import { db } from '@/db/schema';
import { createExpense, reverseExpense } from '@/db/operations';
import { syncEngine } from '@/db/syncEngine';
import { useApp } from '@/contexts/AppContext';
import { addMoney, formatDZD } from '@/lib/money';
import { generateId } from '@/lib/ids';
import { compressImageToDataUrl, startOfMonthISO, todayISO } from '@/lib/utils';
import { EXPENSE_CATEGORIES, type ExpenseCategory, type PaymentMethod } from '@/types';
import { Badge, StatCard } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';

export const ExpensesPage: React.FC = () => {
  const { actor, lang, t, notify } = useApp();
  const expenses = useLiveQuery(() => db.expenses.orderBy('createdAt').reverse().toArray(), []) || [];

  const [modalOpen, setModalOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('OTHER');
  const [date, setDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [receiptUrl, setReceiptUrl] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const today = todayISO();
  const monthStart = startOfMonthISO();

  const dailyTotal = useMemo(
    () => expenses.filter((e) => e.date === today).reduce((acc, e) => addMoney(acc, e.amount), 0),
    [expenses, today]
  );
  const monthlyTotal = useMemo(
    () => expenses.filter((e) => e.date >= monthStart).reduce((acc, e) => addMoney(acc, e.amount), 0),
    [expenses, monthStart]
  );

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageToDataUrl(file, 640, 0.72);
    const url = await syncEngine.uploadImageIfOnline('receipts', generateId(), compressed);
    setReceiptUrl(url);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !description.trim() || Number(amount) <= 0) return;
    try {
      await createExpense(actor, {
        description,
        amount: Number(amount),
        category,
        date,
        paymentMethod,
        receiptImageUrl: receiptUrl || undefined,
      });
      notify(t.common.success, 'success');
      setDescription('');
      setAmount('');
      setReceiptUrl('');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : t.common.error, 'error');
    }
  };

  return (
    <div className="space-y-5 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{t.expenses.title}</h2>
        </div>
        <button
          id="add-expense-btn"
          onClick={() => setModalOpen(true)}
          className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t.expenses.addExpense}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard
          variant="danger"
          label={t.expenses.dailyTotal}
          value={formatDZD(dailyTotal, lang)}
          icon={<Wallet className="w-4.5 h-4.5" />}
        />
        <StatCard
          variant="obsidian"
          label={t.expenses.monthlyTotal}
          value={formatDZD(monthlyTotal, lang)}
          icon={<Wallet className="w-4.5 h-4.5" />}
        />
      </div>

      <div className="space-y-2.5">
        {expenses.length === 0 ? (
          <div className="card-luxury py-12 text-center text-sm text-[var(--text-muted)]">
            {t.common.noData}
          </div>
        ) : (
          expenses.map((ex) => (
            <div key={ex.id} className="card-luxury p-4 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold truncate">{ex.description}</span>
                  <Badge tone={ex.isReversal ? 'success' : 'gold'}>
                    {t.expenses.categories[ex.category]}
                  </Badge>
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-1">
                  {ex.date} • {ex.employeeName} • {ex.paymentMethod}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`text-sm font-bold tabular-nums ${ex.amount < 0 ? 'text-[#27865B]' : 'text-[#D94B4B]'}`}>
                  {formatDZD(ex.amount, lang)}
                </span>
                {!ex.isReversal && actor && (
                  <button
                    onClick={async () => {
                      await reverseExpense(actor, ex.id, 'تصحيح قيد');
                      notify(t.common.success, 'success');
                    }}
                    className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[#D94B4B] cursor-pointer"
                    title={t.expenses.reverseExpense}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={t.expenses.addExpense} size="sm">
        <form onSubmit={handleSave} className="space-y-3">
          <input
            className="input-luxury"
            placeholder={t.expenses.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              min="1"
              step="0.01"
              className="input-luxury tabular-nums"
              placeholder={t.common.amount}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <input
              type="date"
              className="input-luxury"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <select className="input-luxury" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{t.expenses.categories[c]}</option>
            ))}
          </select>
          <select className="input-luxury" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
            <option value="CASH">{t.pos.cash}</option>
            <option value="CARD">{t.pos.card}</option>
            <option value="TRANSFER">{t.pos.transfer}</option>
          </select>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-color)] p-3">
            <span className="text-xs text-[var(--text-secondary)]">
              {receiptUrl ? (lang === 'ar' ? 'تم إرفاق الوصل' : 'Reçu joint') : t.expenses.receipt}
            </span>
            <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              {t.products.uploadImage}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleReceiptUpload} />
          </div>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">{t.common.save}</button>
        </form>
      </Modal>
    </div>
  );
};
