import type { Language } from '@/types';

/**
 * Round monetary amount accurately to 2 decimal places (prevents IEEE 754 float drift).
 */
export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function addMoney(a: number, b: number): number {
  return roundMoney(a + b);
}

export function subMoney(a: number, b: number): number {
  return roundMoney(a - b);
}

export function mulMoney(amount: number, qty: number): number {
  return roundMoney(amount * qty);
}

export function calcDiscount(subtotal: number, discountPct: number): number {
  const clamped = Math.max(0, Math.min(100, discountPct));
  return roundMoney((subtotal * clamped) / 100);
}

export function calcMargin(purchasePrice: number, sellingPrice: number): {
  profit: number;
  marginPct: number;
  markupPct: number;
} {
  const profit = subMoney(sellingPrice, purchasePrice);
  const marginPct = sellingPrice > 0 ? roundMoney((profit / sellingPrice) * 100) : 0;
  const markupPct = purchasePrice > 0 ? roundMoney((profit / purchasePrice) * 100) : 0;
  return { profit, marginPct, markupPct };
}

export function formatDZD(amount: number, lang: Language = 'ar'): string {
  const safe = Number.isFinite(amount) ? roundMoney(amount) : 0;
  const formatted = new Intl.NumberFormat('fr-DZ', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(safe)
    .replace(/\u202f/g, ' ');
  return lang === 'ar' ? `\u2066${formatted}\u2069 دج` : `${formatted} DZD`;
}

export function formatCompactDZD(amount: number, lang: Language = 'ar'): string {
  const abs = Math.abs(amount);
  const suffix = lang === 'ar' ? 'دج' : 'DZD';
  if (abs >= 1_000_000) {
    return `\u2066${(amount / 1_000_000).toFixed(1)}M\u2069 ${suffix}`;
  }
  if (abs >= 10_000) {
    return `\u2066${(amount / 1_000).toFixed(0)}k\u2069 ${suffix}`;
  }
  return formatDZD(amount, lang);
}
