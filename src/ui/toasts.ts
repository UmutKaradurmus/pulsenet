import type { Lang } from '../contracts';
import type { GameEvent, World } from '../core/types';
import { el } from './dom';
import { formatNumber, t } from './i18n';

type HintKey = 'hint_node' | 'hint_link' | 'hint_firewall' | 'hint_overload' | 'hint_hijack';

export interface ToastsView {
  readonly root: HTMLElement;
  consume(events: readonly GameEvent[], world: World): void;
  tick(world: World): void;
  onRunStart(): void;
  setLang(lang: Lang): void;
}

export function createToasts(doc: Document, initialLang: Lang): ToastsView {
  let lang = initialLang;
  const root = el(doc, 'div', 'pn-toasts');
  const waveBanner = el(doc, 'div', 'pn-wave-banner');
  waveBanner.setAttribute('aria-live', 'polite');
  waveBanner.hidden = true;
  const hintPill = el(doc, 'div', 'pn-hint');
  hintPill.hidden = true;
  root.append(waveBanner, hintPill);

  const doneHints = new Set<HintKey>();
  let activeHint: HintKey | null = null;
  let overloadPending = false;
  let hijackPending = false;
  let bannerHideAt = -1;
  let bannerTextFactory: (() => string) | null = null;

  function showHint(key: HintKey | null): void {
    activeHint = key;
    if (!key) {
      hintPill.hidden = true;
      hintPill.textContent = '';
      return;
    }
    hintPill.hidden = false;
    hintPill.textContent = t(lang, key);
  }

  function advanceHint(world: World): void {
    if (hijackPending && !doneHints.has('hint_hijack')) {
      showHint('hint_hijack');
    } else if (!doneHints.has('hint_node')) {
      showHint('hint_node');
    } else if (!doneHints.has('hint_link')) {
      showHint('hint_link');
    } else if (!doneHints.has('hint_firewall')) {
      showHint('hint_firewall');
    } else if ((overloadPending || world.overload >= 1) && !doneHints.has('hint_overload')) {
      overloadPending = true;
      showHint('hint_overload');
    } else {
      showHint(null);
    }
  }

  function showBanner(isBoss: boolean, factory: () => string, until: number): void {
    bannerTextFactory = factory;
    bannerHideAt = until;
    waveBanner.classList.toggle('is-boss', isBoss);
    waveBanner.textContent = factory();
    waveBanner.hidden = false;
  }

  function consume(events: readonly GameEvent[], world: World): void {
    let hintDirty = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (world.time < 0.1 && ev.type !== 'node_hijacked' && ev.type !== 'node_reclaimed') {
        continue;
      }
      switch (ev.type) {
        case 'node_hijacked':
          if (!doneHints.has('hint_hijack')) {
            hijackPending = true;
            hintDirty = true;
          }
          break;
        case 'node_reclaimed':
          if (ev.byPlayer) doneHints.add('hint_hijack');
          hijackPending = !doneHints.has('hint_hijack') &&
            world.nodes.some(n => n.hijacked > 0);
          hintDirty = true;
          break;
        case 'tether_start':
          if (ev.node !== 0 && !doneHints.has('hint_node')) {
            doneHints.add('hint_node');
            hintDirty = true;
          }
          break;
        case 'link_created':
          doneHints.add('hint_node');
          if (!doneHints.has('hint_link')) {
            doneHints.add('hint_link');
            hintDirty = true;
          }
          break;
        case 'firewall_formed':
          doneHints.add('hint_node');
          doneHints.add('hint_link');
          if (!doneHints.has('hint_firewall')) {
            doneHints.add('hint_firewall');
            hintDirty = true;
          }
          break;
        case 'overload_ready':
          if (!doneHints.has('hint_overload')) {
            overloadPending = true;
            hintDirty = true;
          }
          break;
        case 'overload':
          if (!doneHints.has('hint_overload')) {
            doneHints.add('hint_overload');
            overloadPending = false;
            hintDirty = true;
          }
          break;
        case 'wave_start': {
          const idx = ev.index;
          const boss = ev.isBoss;
          const endless = world.wave.endless;
          const rootkit = boss && (
            world.viruses.some(v => v.kind === 'boss_rootkit') ||
            events.some(e => e.type === 'virus_spawned' && e.kind === 'boss_rootkit')
          );
          showBanner(boss, () => {
            if (boss) {
              const bossName = t(lang, rootkit ? 'bossRootkit' :
                idx % 10 === 0 ? 'bossHydra' : 'bossTrojan');
              return t(lang, 'waveBannerBoss', { name: bossName });
            }
            return endless
              ? t(lang, 'waveBannerEndless', { n: idx })
              : t(lang, 'waveBanner', { n: idx });
          }, world.time + 2.4);
          break;
        }
        case 'wave_cleared': {
          const idx = ev.index;
          const bonus = ev.bonus;
          showBanner(false, () => t(lang, 'waveCleared', {
            n: idx, bonus: formatNumber(bonus, lang),
          }), world.time + 1.9);
          break;
        }
        default:
          break;
      }
    }
    if (hintDirty) advanceHint(world);
  }

  function tick(world: World): void {
    if (bannerHideAt >= 0 && world.time >= bannerHideAt) {
      bannerHideAt = -1;
      bannerTextFactory = null;
      waveBanner.hidden = true;
    }
  }

  function onRunStart(): void {
    bannerHideAt = -1;
    bannerTextFactory = null;
    waveBanner.hidden = true;
    overloadPending = false;
    hijackPending = false;
    if (!doneHints.has('hint_node')) {
      showHint('hint_node');
    } else if (!doneHints.has('hint_link')) {
      showHint('hint_link');
    } else if (!doneHints.has('hint_firewall')) {
      showHint('hint_firewall');
    } else {
      showHint(null);
    }
  }

  function setLang(l: Lang): void {
    lang = l;
    if (activeHint) hintPill.textContent = t(lang, activeHint);
    if (bannerTextFactory && !waveBanner.hidden) {
      waveBanner.textContent = bannerTextFactory();
    }
  }

  return { root, consume, tick, onRunStart, setLang };
}
