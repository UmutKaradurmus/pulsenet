import type { Lang } from '../contracts';

export interface Params {
  test: boolean;
  /** Only honoured together with `test=1`. */
  seed: number | null;
  lang: Lang | null;
}

export function parseParams(search: string): Params {
  const q = new URLSearchParams(search);
  const test = q.get('test') === '1';
  const rawSeed = q.get('seed');
  const seed = test && rawSeed !== null && /^\d{1,10}$/.test(rawSeed) && Number(rawSeed) <= 0xffffffff ? Number(rawSeed) : null;
  const lang = q.get('lang');
  return { test, seed, lang: lang === 'tr' || lang === 'en' ? lang : null };
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
