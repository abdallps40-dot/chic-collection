import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Cloud,
  Download,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import { db } from '@/db/schema';
import {
  clearAllLocalData,
  createOrUpdateEmployee,
  exportFullBackup,
  restoreFullBackup,
  updateSettings,
} from '@/db/operations';
import { loadDemoEnvironment } from '@/lib/demoSeed';
import { useApp } from '@/contexts/AppContext';
import { getDefaultDiscountLimit, hasPermission } from '@/lib/permissions';
import { downloadJson, exportInventoryExcel, exportSalesExcel } from '@/lib/export';
import { compressImageToDataUrl } from '@/lib/utils';
import type { Employee, UserRole } from '@/types';
import { Badge } from '@/components/ui/StatCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export const SettingsPage: React.FC = () => {
  const {
    actor,
    employee,
    settings,
    lang,
    theme,
    t,
    setLanguage,
    setTheme,
    refreshSettings,
    cloudConfigured,
    notify,
    recheckSetup,
    logout,
  } = useApp();

  const canManage = hasPermission(employee?.role, 'settings:manage');
  const [tab, setTab] = useState<'store' | 'employees' | 'sync'>('store');

  const employees = useLiveQuery(() => db.employees.toArray(), []) || [];

  // Store Form State
  const [storeName, setStoreName] = useState(settings?.storeName || "D'alli luxe");
  const [storeSubtitle, setStoreSubtitle] = useState(settings?.storeSubtitle || '');
  const [address, setAddress] = useState(settings?.address || '');
  const [phone, setPhone] = useState(settings?.phone || '');
  const [receiptFooterAr, setReceiptFooterAr] = useState(settings?.receiptFooterAr || '');
  const [receiptFooterFr, setReceiptFooterFr] = useState(settings?.receiptFooterFr || '');
  const [receiptFormat, setReceiptFormat] = useState<'80MM' | 'A4'>(settings?.receiptFormat || '80MM');
  const [defaultLowStock, setDefaultLowStock] = useState(String(settings?.defaultLowStockThreshold ?? 2));
  const [allowNegative, setAllowNegative] = useState(settings?.allowNegativeStock ?? false);

  useEffect(() => {
    if (!settings) return;
    setStoreName(settings.storeName);
    setStoreSubtitle(settings.storeSubtitle);
    setAddress(settings.address);
    setPhone(settings.phone);
    setReceiptFooterAr(settings.receiptFooterAr);
    setReceiptFooterFr(settings.receiptFooterFr);
    setReceiptFormat(settings.receiptFormat);
    setDefaultLowStock(String(settings.defaultLowStockThreshold));
    setAllowNegative(settings.allowNegativeStock);
  }, [settings]);

  // Employee modal
  const [empModal, setEmpModal] = useState(false);
  const [editEmp, setEditEmp] = useState<Employee | null>(null);
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empRole, setEmpRole] = useState<UserRole>('CASHIER');
  const [empDiscount, setEmpDiscount] = useState('10');

  const [clearConfirm, setClearConfirm] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  if (!canManage) {
    return (
      <div className="card-luxury py-16 text-center space-y-3">
        <Lock className="w-10 h-10 mx-auto text-[#D94B4B]" />
        <p className="text-sm font-bold">{t.common.unauthorized}</p>
      </div>
    );
  }

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    await updateSettings(actor, {
      storeName,
      storeSubtitle,
      address,
      phone,
      receiptFooterAr,
      receiptFooterFr,
      receiptFormat,
      defaultLowStockThreshold: Math.max(0, parseInt(defaultLowStock || '2', 10)),
      allowNegativeStock: allowNegative,
    });
    await refreshSettings();
    notify(t.common.success, 'success');
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !actor) return;
    const url = await compressImageToDataUrl(file, 360, 0.85);
    await updateSettings(actor, { storeLogoUrl: url });
    await refreshSettings();
    notify(t.common.success, 'success');
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !empName.trim() || !empEmail.trim()) return;
    await createOrUpdateEmployee(actor, {
      id: editEmp?.id,
      name: empName,
      email: empEmail,
      phone: empPhone,
      role: empRole,
      active: editEmp ? editEmp.active : true,
      maxDiscountPct: Number(empDiscount) || getDefaultDiscountLimit(empRole),
    });
    notify(t.common.success, 'success');
    setEmpModal(false);
  };

  const handleExportBackup = async () => {
    if (!actor) return;
    const data = await exportFullBackup(actor);
    downloadJson(data, `dalli-luxe-backup-${new Date().toISOString().slice(0, 10)}.json`);
    notify(t.common.success, 'success');
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !actor) return;
    try {
      const text = await file.text();
      await restoreFullBackup(actor, JSON.parse(text));
      await refreshSettings();
      notify(t.common.success, 'success');
    } catch {
      notify(t.common.error, 'error');
    }
    e.target.value = '';
  };

  const handleExportAllExcel = async () => {
    const [products, variants, sales, expenses] = await Promise.all([
      db.products.toArray(),
      db.productVariants.toArray(),
      db.sales.toArray(),
      db.expenses.toArray(),
    ]);
    exportInventoryExcel(products, variants);
    exportSalesExcel(sales, expenses);
    notify(t.common.success, 'success');
  };

  return (
    <div className="space-y-5 animate-fade-in-up">
      <h2 className="text-xl font-bold">{t.settings.title}</h2>

      <div className="inline-flex flex-wrap rounded-xl bg-[var(--bg-subtle)] p-1 gap-1">
        {(['store', 'employees', 'sync'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === k ? 'bg-[#171717] text-[#F6F4F0]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {k === 'store'
              ? t.settings.storeTab
              : k === 'employees'
                ? t.settings.employeesTab
                : t.settings.syncTab}
          </button>
        ))}
      </div>

      {tab === 'store' && (
        <form onSubmit={handleSaveStore} className="card-luxury p-5 space-y-4 max-w-2xl">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-center justify-center overflow-hidden">
              {settings?.storeLogoUrl ? (
                <img src={settings.storeLogoUrl} alt="Logo" className="w-full h-full object-contain" />
              ) : (
                <span className="font-luxury font-bold text-[#C6A46C]">DL</span>
              )}
            </div>
            <div>
              <button type="button" onClick={() => logoInputRef.current?.click()} className="btn-ghost px-3 py-1.5 text-xs cursor-pointer">
                {t.products.uploadImage}
              </button>
              <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.storeName}</label>
              <input className="input-luxury" value={storeName} onChange={(e) => setStoreName(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.storeSubtitle}</label>
              <input className="input-luxury" value={storeSubtitle} onChange={(e) => setStoreSubtitle(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.address}</label>
              <input className="input-luxury" value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.phone}</label>
              <input dir="ltr" className="input-luxury ltr-nums text-start" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.language}</label>
              <select className="input-luxury" value={lang} onChange={(e) => setLanguage(e.target.value as 'ar' | 'fr')}>
                <option value="ar">العربية (RTL)</option>
                <option value="fr">Français (LTR)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.theme}</label>
              <select className="input-luxury" value={theme} onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}>
                <option value="light">{t.settings.light}</option>
                <option value="dark">{t.settings.dark}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.receiptFormat}</label>
              <select className="input-luxury" value={receiptFormat} onChange={(e) => setReceiptFormat(e.target.value as '80MM' | 'A4')}>
                <option value="80MM">80mm Thermal</option>
                <option value="A4">A4 PDF</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.defaultLowStock}</label>
              <input type="number" min="0" className="input-luxury tabular-nums" value={defaultLowStock} onChange={(e) => setDefaultLowStock(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.receiptFooterAr}</label>
              <input className="input-luxury" value={receiptFooterAr} onChange={(e) => setReceiptFooterAr(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.settings.receiptFooterFr}</label>
              <input className="input-luxury" value={receiptFooterFr} onChange={(e) => setReceiptFooterFr(e.target.value)} />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={allowNegative} onChange={(e) => setAllowNegative(e.target.checked)} />
            {t.settings.allowNegativeStock}
          </label>

          <button type="submit" className="btn-primary px-6 py-2.5 text-sm cursor-pointer">
            {t.common.save}
          </button>
        </form>
      )}

      {tab === 'employees' && (
        <div className="space-y-4 max-w-3xl">
          <div className="flex justify-end">
            <button
              onClick={() => {
                setEditEmp(null);
                setEmpName('');
                setEmpEmail('');
                setEmpPhone('');
                setEmpRole('CASHIER');
                setEmpDiscount('10');
                setEmpModal(true);
              }}
              className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t.settings.addEmployee}
            </button>
          </div>
          <div className="space-y-2.5">
            {employees.map((emp) => (
              <div key={emp.id} className="card-luxury p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#171717] text-[#C6A46C] flex items-center justify-center font-bold">
                    {emp.name.slice(0, 1)}
                  </div>
                  <div>
                    <div className="text-sm font-bold flex items-center gap-2">
                      {emp.name}
                      <Badge tone={emp.role === 'OWNER' ? 'gold' : emp.role === 'MANAGER' ? 'success' : 'neutral'}>
                        {t.roles[emp.role]}
                      </Badge>
                      {!emp.active && <Badge tone="danger">{t.common.inactive}</Badge>}
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {emp.email} • {t.settings.maxDiscount}: {emp.maxDiscountPct}%
                    </div>
                  </div>
                </div>
                {emp.id !== employee?.id && actor && (
                  <button
                    onClick={async () => {
                      await createOrUpdateEmployee(actor, {
                        ...emp,
                        active: !emp.active,
                      });
                      notify(t.common.success, 'success');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                      emp.active
                        ? 'border-[#D94B4B]/40 text-[#D94B4B] hover:bg-[#D94B4B]/10'
                        : 'border-[#27865B]/40 text-[#27865B] hover:bg-[#27865B]/10'
                    }`}
                  >
                    {emp.active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                    {emp.active ? t.settings.deactivate : t.settings.activate}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'sync' && (
        <div className="space-y-4 max-w-2xl">
          <div className="card-luxury p-5 space-y-2">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#C6A46C]" />
              {t.settings.cloudConfigStatus}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {cloudConfigured ? t.settings.cloudConnected : t.settings.cloudMissing}
            </p>
          </div>

          <div className="card-luxury p-5 space-y-3">
            <h3 className="text-sm font-bold">{t.settings.backupTitle}</h3>
            <div className="flex flex-wrap gap-2">
              <button onClick={handleExportBackup} className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                <Download className="w-3.5 h-3.5" />
                {t.settings.exportBackupJson}
              </button>
              <button onClick={() => restoreInputRef.current?.click()} className="btn-ghost px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                {t.settings.restoreBackupJson}
              </button>
              <input ref={restoreInputRef} type="file" accept=".json" className="hidden" onChange={handleRestoreBackup} />
              <button onClick={handleExportAllExcel} className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                <Download className="w-3.5 h-3.5" />
                {t.settings.exportAllExcel}
              </button>
            </div>
          </div>

          <div className="card-luxury p-5 space-y-3 border-[#C6A46C]/35">
            <h3 className="text-sm font-bold">{t.settings.demoEnvironment}</h3>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={async () => {
                  await clearAllLocalData();
                  await loadDemoEnvironment();
                  await recheckSetup();
                  const owner = await db.employees.where('role').equals('OWNER').first();
                  if (owner) await refreshSettings();
                  notify(t.common.success, 'info');
                }}
                className="btn-ghost px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#C6A46C]" />
                {t.settings.loadDemoBtn}
              </button>
              <button
                onClick={() => setClearConfirm(true)}
                className="px-4 py-2 rounded-xl border border-[#D94B4B]/40 text-[#D94B4B] hover:bg-[#D94B4B]/10 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.settings.clearAllBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      <Modal isOpen={empModal} onClose={() => setEmpModal(false)} title={t.settings.addEmployee} size="sm">
        <form onSubmit={handleSaveEmployee} className="space-y-3">
          <input className="input-luxury" placeholder={t.common.name} value={empName} onChange={(e) => setEmpName(e.target.value)} required />
          <input type="email" className="input-luxury" placeholder={t.common.email} value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} required />
          <input className="input-luxury" placeholder={t.common.phone} value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} />
          <select
            className="input-luxury"
            value={empRole}
            onChange={(e) => {
              const r = e.target.value as UserRole;
              setEmpRole(r);
              setEmpDiscount(String(getDefaultDiscountLimit(r)));
            }}
          >
            <option value="CASHIER">{t.roles.CASHIER}</option>
            <option value="MANAGER">{t.roles.MANAGER}</option>
            <option value="OWNER">{t.roles.OWNER}</option>
          </select>
          <div>
            <label className="block text-xs font-semibold mb-1">{t.settings.maxDiscount}</label>
            <input type="number" min="0" max="100" className="input-luxury tabular-nums" value={empDiscount} onChange={(e) => setEmpDiscount(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">{t.common.save}</button>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={clearConfirm}
        onClose={() => setClearConfirm(false)}
        onConfirm={async () => {
          await clearAllLocalData();
          await logout();
          await recheckSetup();
          notify(t.common.success, 'info');
        }}
        title={t.settings.clearAllBtn}
        message={
          lang === 'ar'
            ? 'سيتم مسح جميع البيانات المحلية نهائياً من هذا الجهاز. تأكد من تحميل نسخة احتياطية أولاً.'
            : 'Toutes les données locales seront supprimées de cet appareil. Pensez à sauvegarder avant.'
        }
      />
    </div>
  );
};
