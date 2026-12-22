import type { Best, Lang } from '../contracts';

const KEY = { best: 'pulsenet:best', muted: 'pulsenet:muted', lang: 'pulsenet:lang', motion: 'pulsenet:motion', daily: 'pulsenet:daily' } as const;

export interface Store {
  getBest(): Best;
  setBest(b: Best): void;
  /** Best result of one day's challenge. */
  getDailyBest(day: string): Best;
  setDailyBest(day: string, b: Best): void;
  getMuted(): boolean;
  setMuted(m: boolean): void;
  getLang(): string | null;
  setLang(l: Lang): void;
  /** null = the player has not chosen; follow the system setting. */
  getReducedMotion(): boolean | null;
  setReducedMotion(on: boolean): void;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** `access` is called inside try: merely reading window.localStorage throws in sandboxed iframes. */
export function createStore(access: () => StorageLike): Store {
  const memory = new Map<string, string>();

  const read = (key: string): string | null => {
    if (memory.has(key)) return memory.get(key)!;
    try { return access().getItem(key); } catch { return null; }
  };
  const write = (key: string, value: string): void => {
    memory.set(key, value);
    try { access().setItem(key, value); } catch { /* blocked or full: the session copy is enough */ }
  };

  return {
    getBest: () => parseBest(read(KEY.best)),
    setBest: (b) => write(KEY.best, JSON.stringify({ score: b.score, wave: b.wave })),
    getDailyBest: (day) => {
      const raw = read(KEY.daily);
      return raw?.startsWith(`${day} `) ? parseBest(raw.slice(day.length + 1)) : { score: 0, wave: 0 };
    },
    setDailyBest: (day, b) => write(KEY.daily, `${day} ${JSON.stringify({ score: b.score, wave: b.wave })}`),
    getMuted: () => read(KEY.muted) === '1',
    setMuted: (m) => write(KEY.muted, m ? '1' : '0'),
    getLang: () => read(KEY.lang),
    setLang: (l) => write(KEY.lang, l),
    getReducedMotion: () => { const v = read(KEY.motion); return v === 'reduced' ? true : v === 'full' ? false : null; },
    setReducedMotion: (on) => write(KEY.motion, on ? 'reduced' : 'full'),
  };
}

function parseBest(raw: string | null): Best {
  if (raw !== null) {
    try {
      const v: unknown = JSON.parse(raw);
      if (typeof v === 'object' && v !== null) {
        const { score, wave } = v as Record<string, unknown>;
        if (isCount(score) && isCount(wave)) return { score, wave };
      }
    } catch { /* corrupt entry: start over */ }
  }
  return { score: 0, wave: 0 };
}

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}
