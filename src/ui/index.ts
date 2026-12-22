import './styles.css';
import './styles-menus.css';
import type { Best, Lang, Screen, Ui, UiCallbacks } from '../contracts';
import type { GameEvent, UpgradeId, World } from '../core/types';
import { createHud } from './hud';
import { createMenus } from './menus';
import { createOffers } from './offers';
import { createToasts } from './toasts';

export { resolveLang } from './i18n';

export interface UiOptions {
  lang: Lang;
  muted: boolean;
  reducedMotion: boolean;
  best: Best;
}

export function createUi(root: HTMLElement, callbacks: UiCallbacks, options: UiOptions): Ui {
  const doc = root.ownerDocument;
  let lang = options.lang;
  let screen: Screen = 'menu';
  let run: World | undefined;

  if (doc.documentElement) {
    doc.documentElement.lang = lang;
  }

  root.classList.add('pn-ui');
  root.classList.toggle('pn-reduced-motion', options.reducedMotion);
  root.dataset.screen = screen;

  const hud = createHud(doc, callbacks, lang, options.muted);
  const toasts = createToasts(doc, lang);
  const offers = createOffers(doc, callbacks, lang);
  const menus = createMenus(doc, callbacks, options);

  root.append(hud.root, toasts.root, offers.root, menus.root);

  function syncVisibility(): void {
    const playing = screen === 'playing';
    const levelup = screen === 'levelup';
    hud.root.hidden = !playing;
    toasts.root.hidden = !playing;
    offers.root.hidden = !levelup;
    menus.root.hidden = playing || levelup;
    root.dataset.screen = screen;
  }

  syncVisibility();

  return {
    get touch() {
      return hud.touch;
    },

    setScreen(s: Screen, world?: World, best?: Best, isRecord?: boolean): void {
      const prev = screen;
      screen = s;
      syncVisibility();

      if (s === 'playing') {
        if (world !== run || prev === 'victory') {
          run = world;
          hud.reset();
          toasts.onRunStart();
        }
        if (world) hud.update(world);
        return;
      }

      if (s === 'levelup') {
        if (world && world.offers.length > 0) {
          offers.show(world.offers, world.upgrades);
        }
        offers.focusPrimary();
        return;
      }

      menus.show(s, world, best, isRecord);
      menus.focusPrimary();
    },

    updateHud(world: World): void {
      if (screen !== 'playing') return;
      hud.update(world);
      toasts.tick(world);
    },

    consume(events: readonly GameEvent[], world: World): void {
      if (events.length === 0) return;
      toasts.consume(events, world);
    },

    showOffers(list: readonly UpgradeId[], levels: World['upgrades']): void {
      offers.show(list, levels);
      if (screen === 'levelup') offers.focusPrimary();
    },

    setMuted(m: boolean): void {
      hud.setMuted(m);
      menus.setMuted(m);
    },

    setDailyRule(rule): void {
      menus.setDailyRule(rule);
    },

    setSubmittable(on: boolean): void {
      menus.setSubmittable(on);
    },

    setReducedMotion(on: boolean): void {
      root.classList.toggle('pn-reduced-motion', on);
      menus.setReducedMotion(on);
    },

    setTouch(on: boolean): void {
      root.classList.toggle('pn-touch', on);
      hud.setTouch(on);
    },

    confirm(): void {
      if (screen === 'playing') return;
      if (screen === 'levelup') {
        offers.confirm();
      } else {
        menus.confirm();
      }
    },

    setLang(l: Lang): void {
      lang = l;
      if (doc.documentElement) {
        doc.documentElement.lang = l;
      }
      hud.setLang(l);
      toasts.setLang(l);
      offers.setLang(l);
      menus.setLang(l);
    },

    destroy(): void {
      root.replaceChildren();
      root.classList.remove('pn-ui', 'pn-reduced-motion', 'pn-touch');
      delete root.dataset.screen;
    },
  };
}
