import { ar, type Translations } from './ar';
import { fr } from './fr';
import type { Language } from '@/types';

export const translations: Record<Language, Translations> = { ar, fr };

export function getDir(lang: Language): 'rtl' | 'ltr' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

export function getLocale(lang: Language): string {
  return lang === 'ar' ? 'ar-DZ' : 'fr-DZ';
}
