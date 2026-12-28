import rawData from './algeria69.json';

export interface Wilaya {
  code: number;
  ar: string;
  fr: string;
}

export interface Commune {
  id: number;
  w: number; // wilaya code (1..69)
  ar: string;
  fr: string;
}

export const ALGERIA_WILAYAS: Wilaya[] = rawData.wilayas;
export const ALGERIA_COMMUNES: Commune[] = rawData.communes;

const COMMUNES_BY_WILAYA = new Map<number, Commune[]>();
for (const c of ALGERIA_COMMUNES) {
  const list = COMMUNES_BY_WILAYA.get(c.w);
  if (list) {
    list.push(c);
  } else {
    COMMUNES_BY_WILAYA.set(c.w, [c]);
  }
}

export function getWilayaByCode(code: number): Wilaya | undefined {
  return ALGERIA_WILAYAS.find((w) => w.code === code);
}

export function getCommunesByWilaya(wilayaCode: number): Commune[] {
  return COMMUNES_BY_WILAYA.get(wilayaCode) ?? [];
}

export function formatWilayaLabel(w: Wilaya, lang: 'ar' | 'fr'): string {
  const num = String(w.code).padStart(2, '0');
  return `${num} - ${lang === 'ar' ? w.ar : w.fr}`;
}
