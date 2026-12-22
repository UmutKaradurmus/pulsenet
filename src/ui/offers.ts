import type { Lang, UiCallbacks } from '../contracts';
import { UPGRADES } from '../core';
import type { UpgradeId, World } from '../core/types';
import { btn, clear, el, trapPanelFocus } from './dom';
import { t } from './i18n';
import { createUpgradeIcon } from './icons';
import type { StringKey } from './strings';

export interface OffersView {
  readonly root: HTMLElement;
  show(offers: readonly UpgradeId[], levels: World['upgrades']): void;
  setLang(lang: Lang): void;
  focusPrimary(): void;
  confirm(): void;
}

const GUARD_MS = 250;

function nowMs(): number {
  return typeof globalThis.performance !== 'undefined' ? globalThis.performance.now() : Date.now();
}

export function createOffers(doc: Document, callbacks: UiCallbacks, initialLang: Lang): OffersView {
  let lang = initialLang;
  let openedAt = 0;
  let currentOffers: UpgradeId[] = [];
  let currentLevels: World['upgrades'] = {};

  const overlay = el(doc, 'div', 'pn-overlay pn-overlay-levelup');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.hidden = true;

  const panel = el(doc, 'div', 'pn-panel pn-levelup-panel');
  const header = el(doc, 'div', 'pn-levelup-header');
  const title = el(doc, 'h2', 'pn-panel-title', t(lang, 'levelupTitle'));
  const subtitle = el(doc, 'p', 'pn-panel-sub');
  header.append(title, subtitle);

  const grid = el(doc, 'div', 'pn-cards');
  panel.append(header, grid);
  overlay.appendChild(panel);

  overlay.addEventListener('keydown', (e) => {
    trapPanelFocus(panel, e);
  });

  function pick(index: number): void {
    if (nowMs() - openedAt < GUARD_MS) return;
    if (index < 0 || index >= currentOffers.length) return;
    callbacks.onUiSound('pick');
    callbacks.onChoose(index);
  }

  function renderCards(): void {
    title.textContent = t(lang, 'levelupTitle');
    overlay.setAttribute('aria-label', t(lang, 'levelupTitle'));
    subtitle.textContent = t(lang, 'levelupHint', { count: currentOffers.length });
    clear(grid);

    for (let i = 0; i < currentOffers.length; i++) {
      const id = currentOffers[i]!;
      const def = UPGRADES[id];
      const curLv = currentLevels[id] ?? 0;
      const nextLv = Math.min(def.maxLevel, curLv + 1);

      const card = btn(doc, 'pn-card');
      card.dataset.branch = def.branch;
      card.dataset.rarity = def.rarity;
      card.dataset.offerIndex = String(i);

      const topRow = el(doc, 'div', 'pn-card-top');
      const badges = el(doc, 'div', 'pn-card-badges');
      const branchTag = el(doc, 'span', 'pn-tag-branch', t(lang, `branch_${def.branch}` as StringKey));
      const rarityTag = el(doc, 'span', 'pn-tag-rarity', t(lang, `rarity_${def.rarity}` as StringKey));
      badges.append(branchTag, rarityTag);

      const keyHint = el(doc, 'span', 'pn-key-hint pn-digits', String(i + 1));
      topRow.append(badges, keyHint);

      const body = el(doc, 'div', 'pn-card-body');
      const iconBox = el(doc, 'div', 'pn-card-icon');
      iconBox.appendChild(createUpgradeIcon(doc, id));

      const copy = el(doc, 'div', 'pn-card-copy');
      const name = el(doc, 'div', 'pn-card-name', t(lang, `upg_${id}_name` as StringKey));
      const desc = el(doc, 'p', 'pn-card-desc', t(lang, `upg_${id}_desc` as StringKey));
      copy.append(name, desc);
      body.append(iconBox, copy);

      const foot = el(doc, 'div', 'pn-card-foot');
      const pips = el(doc, 'div', 'pn-pips');
      for (let p = 1; p <= def.maxLevel; p++) {
        const pip = el(doc, 'span', 'pn-pip');
        if (p <= curLv) pip.classList.add('is-filled');
        else if (p === nextLv) pip.classList.add('is-next');
        pips.appendChild(pip);
      }
      const lvText = el(
        doc,
        'span',
        'pn-card-lvl pn-digits',
        t(lang, 'cardLevel', { next: nextLv, max: def.maxLevel }),
      );
      foot.append(pips, lvText);

      card.append(topRow, body, foot);
      card.addEventListener('pointerenter', () => callbacks.onUiSound('hover'));
      card.addEventListener('click', () => pick(i));
      grid.appendChild(card);
    }
  }

  function show(offers: readonly UpgradeId[], levels: World['upgrades']): void {
    openedAt = nowMs();
    currentOffers = offers.slice();
    currentLevels = { ...levels };
    renderCards();
  }

  function setLang(l: Lang): void {
    lang = l;
    if (currentOffers.length > 0) renderCards();
  }

  function focusPrimary(): void {
    const first = grid.querySelector<HTMLButtonElement>('.pn-card');
    first?.focus({ preventScroll: true });
  }

  function confirm(): void {
    if (nowMs() - openedAt < GUARD_MS) return;
    const active = doc.activeElement;
    if (active instanceof HTMLButtonElement && panel.contains(active) && !active.disabled) {
      active.click();
      return;
    }
    const first = grid.querySelector<HTMLButtonElement>('.pn-card');
    first?.click();
  }

  return { root: overlay, show, setLang, focusPrimary, confirm };
}
