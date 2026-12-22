import type { Lang } from '../contracts';
import { en, tr, type StringKey } from './strings';

const dictionaries: Record<Lang, Record<StringKey, string>> = { en, tr };

const numberFormatters: Record<Lang, Intl.NumberFormat> = {
  en: new Intl.NumberFormat('en-US'),
  tr: new Intl.NumberFormat('tr-TR'),
};

function normalizeLang(raw: string | null | undefined): Lang | null {
  if (!raw) return null;
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (base === 'tr') return 'tr';
  if (base === 'en') return 'en';
  return null;
}

export function resolveLang(
  query?: string | null,
  stored?: string | null,
  navigatorLang?: string | null,
): Lang {
  const fromQuery = query && (query.startsWith('?') || query.includes('='))
    ? new URLSearchParams(query).get('lang')
    : query;
  return normalizeLang(fromQuery) ?? normalizeLang(stored) ?? normalizeLang(navigatorLang) ?? 'en';
}

export function t(
  lang: Lang,
  key: StringKey,
  vars?: Record<string, string | number>,
): string {
  const template = dictionaries[lang][key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    vars[k] !== undefined ? String(vars[k]) : `{${k}}`,
  );
}

export function formatNumber(n: number, lang: Lang): string {
  return numberFormatters[lang].format(Math.round(n));
}

export function formatMult(multiplier: number): string {
  const rounded = Math.round(multiplier * 100) / 100;
  return `×${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2).replace(/0$/, '')}`;
}
