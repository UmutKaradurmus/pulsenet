import type { Lang, Quality } from '../contracts';

export interface Params {
  test: boolean;
  /** Only honoured together with `test=1`. */
  seed: number | null;
  /** Fixed starting quality, for machines without a GPU. Only honoured together with `test=1`. */
  quality: Quality | null;
  lang: Lang | null;
}

export function parseParams(search: string): Params {
  const q = new URLSearchParams(search);
  const test = q.get('test') === '1';
  const rawSeed = q.get('seed');
  const seed = test && rawSeed !== null && /^\d{1,10}$/.test(rawSeed) && Number(rawSeed) <= 0xffffffff ? Number(rawSeed) : null;
  const lang = q.get('lang');
  const rawQuality = test ? q.get('quality') : null;
  const quality = rawQuality === '0' || rawQuality === '1' || rawQuality === '2' ? Number(rawQuality) as Quality : null;
  return { test, seed, quality, lang: lang === 'tr' || lang === 'en' ? lang : null };
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
