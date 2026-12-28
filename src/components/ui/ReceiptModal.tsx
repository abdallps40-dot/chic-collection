import React, { useState } from 'react';
import { Printer, FileDown } from 'lucide-react';
import { Modal } from './Modal';
import { useApp } from '@/contexts/AppContext';
import { formatDZD } from '@/lib/money';
import { formatDateTime } from '@/lib/utils';
import type { Sale, SaleItem } from '@/types';

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: Sale | null;
  items: SaleItem[];
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ isOpen, onClose, sale, items }) => {
  const { settings, lang, t } = useApp();
  const [format, setFormat] = useState<'80MM' | 'A4'>(settings?.receiptFormat || '80MM');

  if (!sale) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${t.pos.invoiceNumber}: ${sale.invoiceNumber}`}
      size={format === 'A4' ? 'lg' : 'sm'}
    >
      <div className="space-y-4">
        {/* Format Toggle */}
        <div className="flex items-center justify-between gap-2 no-print">
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
            {(['80MM', 'A4'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  format === f
                    ? 'bg-[#171717] text-[#F6F4F0]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {f === '80MM' ? (lang === 'ar' ? 'وصل حراري 80mm' : 'Ticket 80mm') : 'A4 PDF'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handlePrint} className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Printer className="w-3.5 h-3.5" />
              {t.common.print}
            </button>
            <button onClick={handlePrint} className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <FileDown className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        {/* Printable Receipt Surface */}
        <div
          id="chic-print-receipt"
          className={`mx-auto bg-white text-[#171717] border border-[#E3DBD0] rounded-2xl p-5 shadow-sm ${
            format === 'A4' ? 'receipt-a4 max-w-2xl' : 'max-w-[330px]'
          }`}
        >
          <div className="text-center border-b border-dashed border-[#C6A46C]/70 pb-3.5 mb-3.5">
            {settings?.storeLogoUrl ? (
              <img src={settings.storeLogoUrl} alt={settings.storeName} className="h-12 mx-auto mb-2 object-contain" />
            ) : (
              <div className="font-luxury font-bold text-xl tracking-[0.2em]">
                {settings?.storeName || "D'alli luxe"}
              </div>
            )}
            <div className="text-[11px] text-[#5C5852] mt-0.5">{settings?.storeSubtitle}</div>
            {settings?.address && <div className="text-[11px] text-[#5C5852]">{settings.address}</div>}
            {settings?.phone && <div dir="ltr" className="text-[11px] text-[#5C5852] ltr-nums inline-block">{settings.phone}</div>}
          </div>

          <div className="text-[11px] space-y-1 mb-3 pb-3 border-b border-dashed border-[#D6CFC4]">
            <div className="flex justify-between">
              <span className="text-[#5C5852]">{t.sales.invoice}</span>
              <span className="font-bold tabular-nums">{sale.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C5852]">{t.common.date}</span>
              <span className="tabular-nums">{formatDateTime(sale.createdAt, lang)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C5852]">{t.sales.employee}</span>
              <span>{sale.employeeName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C5852]">{t.pos.customer}</span>
              <span>{sale.customerName}</span>
            </div>
          </div>

          <table className="w-full text-[11px] mb-3">
            <thead>
              <tr className="border-b border-[#E3DBD0] text-[#5C5852]">
                <th className="py-1.5 text-start font-semibold">{t.sales.items}</th>
                <th className="py-1.5 text-center font-semibold">{t.common.quantity}</th>
                <th className="py-1.5 text-end font-semibold">{t.common.total}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1ECE4]">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2 pe-2">
                    <div className="font-semibold leading-tight">{item.productName}</div>
                    <div className="text-[10px] text-[#6B655D]">
                      {item.color} • {item.size} • {formatDZD(item.unitSellingPrice, lang)}
                    </div>
                  </td>
                  <td className="py-2 text-center tabular-nums">{item.quantity}</td>
                  <td className="py-2 text-end font-semibold tabular-nums whitespace-nowrap">
                    {formatDZD(item.lineTotal, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-dashed border-[#171717]/30 pt-2.5 space-y-1 text-xs">
            <div className="flex justify-between text-[#5C5852]">
              <span>{t.pos.subtotal}</span>
              <span className="tabular-nums">{formatDZD(sale.subtotal, lang)}</span>
            </div>
            {sale.discountAmount > 0 && (
              <div className="flex justify-between text-[#D94B4B]">
                <span>{t.pos.discount} ({sale.discountPct}%)</span>
                <span className="tabular-nums">-{formatDZD(sale.discountAmount, lang)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold pt-1.5 border-t border-[#E3DBD0]">
              <span>{t.pos.finalTotal}</span>
              <span className="tabular-nums">{formatDZD(sale.total, lang)}</span>
            </div>
            <div className="flex justify-between text-[#27865B]">
              <span>{t.pos.paidAmount}</span>
              <span className="font-semibold tabular-nums">{formatDZD(sale.paidAmount, lang)}</span>
            </div>
            {sale.remainingAmount > 0 && (
              <div className="flex justify-between text-[#D94B4B] font-semibold">
                <span>{t.pos.remainingAmount}</span>
                <span className="tabular-nums">{formatDZD(sale.remainingAmount, lang)}</span>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-dashed border-[#C6A46C]/70 text-center text-[10px] text-[#5C5852] space-y-0.5">
            <p>{lang === 'ar' ? settings?.receiptFooterAr : settings?.receiptFooterFr}</p>
            <p className="opacity-70">{t.brand.internalNotice}</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
