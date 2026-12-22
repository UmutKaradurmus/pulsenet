import type { Best, Lang, Screen, UiCallbacks } from '../contracts';
import { comboMultiplier } from '../core';
import type { MutatorId, World } from '../core/types';
import { btn, el, trapPanelFocus } from './dom';
import { formatMult, formatNumber, t } from './i18n';

export interface MenusView {
  readonly root: HTMLElement;
  show(screen: Exclude<Screen, 'playing' | 'levelup'>, world?: World, best?: Best, isRecord?: boolean): void;
  setLang(lang: Lang): void;
  setMuted(muted: boolean): void;
  setDailyRule(rule: MutatorId): void;
  setSubmittable(on: boolean): void;
  setReducedMotion(reduced: boolean): void;
  focusPrimary(): void;
  confirm(): void;
}

interface MenuOption {
  lang: Lang;
  muted: boolean;
  reducedMotion: boolean;
  best: Best;
}

const RESULT_GUARD_MS = 500;

export function createMenus(doc: Document, callbacks: UiCallbacks, init: MenuOption): MenusView {
  let lang = init.lang;
  let muted = init.muted;
  let reducedMotion = init.reducedMotion;
  let best: Best = { ...init.best };
  let activeScreen: Exclude<Screen, 'playing' | 'levelup'> = 'menu';
  let lastWorld: World | undefined;
  let lastIsRecord = false;
  /** The results open mid-action: a last dash must not press "play again". */
  let guardUntil = 0;

  const backdrop = el(doc, 'div', 'pn-overlay pn-overlay-menu');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  // Helper to wire UI sounds cleanly
  function wireBtn(b: HTMLButtonElement, fn: () => void): void {
    b.addEventListener('pointerenter', () => callbacks.onUiSound('hover'));
    b.addEventListener('click', () => {
      if (Date.now() < guardUntil) return;
      callbacks.onUiSound('click');
      fn();
    });
  }

  // Reusable settings strip builder (used in start menu & pause panel)
  function buildSettingsRow(): {
    row: HTMLElement;
    langEn: HTMLButtonElement;
    langTr: HTMLButtonElement;
    muteBtn: HTMLButtonElement;
    motionBtn: HTMLButtonElement;
    sync(): void;
  } {
    const row = el(doc, 'div', 'pn-settings-row');

    const langGroup = el(doc, 'div', 'pn-seg-group');
    const langEn = btn(doc, 'pn-btn pn-btn-seg', t(lang, 'langEn'));
    const langTr = btn(doc, 'pn-btn pn-btn-seg', t(lang, 'langTr'));
    wireBtn(langEn, () => callbacks.onLang('en'));
    wireBtn(langTr, () => callbacks.onLang('tr'));
    langGroup.append(langEn, langTr);

    const muteBtn = btn(doc, 'pn-btn pn-btn-toggle');
    wireBtn(muteBtn, () => callbacks.onToggleMute());

    const motionBtn = btn(doc, 'pn-btn pn-btn-toggle');
    wireBtn(motionBtn, () => callbacks.onToggleMotion());

    row.append(langGroup, muteBtn, motionBtn);

    function sync(): void {
      langEn.setAttribute('aria-pressed', String(lang === 'en'));
      langTr.setAttribute('aria-pressed', String(lang === 'tr'));
      langEn.classList.toggle('is-active', lang === 'en');
      langTr.classList.toggle('is-active', lang === 'tr');

      muteBtn.setAttribute('aria-pressed', String(muted));
      muteBtn.textContent = `${t(lang, 'soundLabel')}: ${t(lang, muted ? 'soundOff' : 'soundOn')}`;

      motionBtn.setAttribute('aria-pressed', String(reducedMotion));
      motionBtn.textContent = `${t(lang, 'motionLabel')}: ${t(lang, reducedMotion ? 'motionReduced' : 'motionFull')}`;
    }

    sync();
    return { row, langEn, langTr, muteBtn, motionBtn, sync };
  }

  // 1. Start menu panel
  const startPanel = el(doc, 'div', 'pn-panel pn-menu-panel');
  const titleEl = el(doc, 'h1', 'pn-hero-title', t(lang, 'title'));
  const subtitleEl = el(doc, 'p', 'pn-hero-sub', t(lang, 'subtitle'));
  const bestStrip = el(doc, 'div', 'pn-best-strip pn-digits');
  const playBtn = btn(doc, 'pn-btn pn-btn-primary pn-btn-lg', t(lang, 'play'));
  wireBtn(playBtn, () => callbacks.onStart());
  let rule: MutatorId = 'swarm';
  const dailyBtn = btn(doc, 'pn-btn pn-btn-daily');
  const dailyTitle = el(doc, 'span', 'pn-daily-title');
  const dailyRule = el(doc, 'span', 'pn-daily-rule');
  dailyBtn.append(dailyTitle, dailyRule);
  wireBtn(dailyBtn, () => callbacks.onDaily());
  const startSettings = buildSettingsRow();
  const controlsLine = el(doc, 'p', 'pn-controls-line pn-for-mouse', t(lang, 'controlsSummary'));
  const touchLine = el(doc, 'p', 'pn-controls-line pn-for-touch', t(lang, 'controlsTouch'));
  startPanel.append(titleEl, subtitleEl, bestStrip, playBtn, dailyBtn, startSettings.row, controlsLine, touchLine);

  // 2. Pause panel
  const pausePanel = el(doc, 'div', 'pn-panel pn-pause-panel');
  const pauseTitle = el(doc, 'h2', 'pn-panel-title', t(lang, 'pausedTitle'));
  const resumeBtn = btn(doc, 'pn-btn pn-btn-primary pn-btn-lg', t(lang, 'resume'));
  wireBtn(resumeBtn, () => callbacks.onResume());
  const pauseRow = el(doc, 'div', 'pn-btn-row');
  const pauseRestartBtn = btn(doc, 'pn-btn pn-btn-secondary', t(lang, 'restart'));
  const pauseQuitBtn = btn(doc, 'pn-btn pn-btn-secondary', t(lang, 'mainMenu'));
  wireBtn(pauseRestartBtn, () => callbacks.onRestart());
  wireBtn(pauseQuitBtn, () => callbacks.onQuit());
  pauseRow.append(pauseRestartBtn, pauseQuitBtn);
  const pauseSettings = buildSettingsRow();
  pausePanel.append(pauseTitle, resumeBtn, pauseRow, pauseSettings.row);

  // 3. Results panel (shared by gameover & victory)
  const resultPanel = el(doc, 'div', 'pn-panel pn-result-panel');
  const resultHead = el(doc, 'div', 'pn-result-head');
  const resultTitle = el(doc, 'h2', 'pn-panel-title');
  const recordBadge = el(doc, 'span', 'pn-record-badge', t(lang, 'newRecord'));
  resultHead.append(resultTitle, recordBadge);
  const resultSub = el(doc, 'p', 'pn-panel-sub', t(lang, 'victorySub'));

  const statsGrid = el(doc, 'div', 'pn-stats-grid');
  function makeStat(): { box: HTMLElement; label: HTMLElement; value: HTMLElement } {
    const box = el(doc, 'div', 'pn-stat-cell');
    const label = el(doc, 'span', 'pn-stat-cell-label');
    const value = el(doc, 'span', 'pn-stat-cell-val pn-digits');
    box.append(label, value);
    return { box, label, value };
  }
  const sScore = makeStat();
  const sWave = makeStat();
  const sCombo = makeStat();
  const sKills = makeStat();
  const sLevel = makeStat();
  const sBest = makeStat();
  statsGrid.append(sScore.box, sWave.box, sCombo.box, sKills.box, sLevel.box, sBest.box);

  const resultActions = el(doc, 'div', 'pn-btn-row pn-result-actions');
  const endlessBtn = btn(doc, 'pn-btn pn-btn-primary', t(lang, 'continueEndless'));
  wireBtn(endlessBtn, () => callbacks.onEndless());
  const retryBtn = btn(doc, 'pn-btn pn-btn-primary', t(lang, 'retry'));
  wireBtn(retryBtn, () => callbacks.onRestart());
  const resultQuitBtn = btn(doc, 'pn-btn pn-btn-secondary', t(lang, 'mainMenu'));
  wireBtn(resultQuitBtn, () => callbacks.onQuit());
  resultActions.append(endlessBtn, retryBtn, resultQuitBtn);
  const submitBtn = btn(doc, 'pn-btn pn-btn-submit');
  submitBtn.hidden = true;
  wireBtn(submitBtn, () => callbacks.onSubmitScore());
  resultPanel.append(resultHead, resultSub, statsGrid, submitBtn, resultActions);

  // 4. Unsupported WebGL2 panel
  const unsupPanel = el(doc, 'div', 'pn-panel pn-unsup-panel');
  const unsupTitle = el(doc, 'h2', 'pn-panel-title', t(lang, 'unsupportedTitle'));
  const unsupBody = el(doc, 'p', 'pn-panel-sub', t(lang, 'unsupportedBody'));
  const unsupLangRow = el(doc, 'div', 'pn-btn-row');
  const unsupEn = btn(doc, 'pn-btn pn-btn-seg', t(lang, 'langEn'));
  const unsupTr = btn(doc, 'pn-btn pn-btn-seg', t(lang, 'langTr'));
  wireBtn(unsupEn, () => callbacks.onLang('en'));
  wireBtn(unsupTr, () => callbacks.onLang('tr'));
  const reloadBtn = btn(doc, 'pn-btn pn-btn-primary', t(lang, 'reload'));
  wireBtn(reloadBtn, () => doc.defaultView?.location.reload());
  unsupLangRow.append(unsupEn, unsupTr, reloadBtn);
  unsupPanel.append(unsupTitle, unsupBody, unsupLangRow);

  backdrop.append(startPanel, pausePanel, resultPanel, unsupPanel);

  function currentPanel(): HTMLElement {
    if (activeScreen === 'menu') return startPanel;
    if (activeScreen === 'paused') return pausePanel;
    if (activeScreen === 'unsupported' || activeScreen === 'crashed') return unsupPanel;
    return resultPanel;
  }

  backdrop.addEventListener('keydown', (e) => {
    trapPanelFocus(currentPanel(), e);
  });

  function syncText(): void {
    titleEl.textContent = t(lang, 'title');
    subtitleEl.textContent = t(lang, 'subtitle');
    playBtn.textContent = t(lang, 'play');
    controlsLine.textContent = t(lang, 'controlsSummary');
    touchLine.textContent = t(lang, 'controlsTouch');
    dailyTitle.textContent = t(lang, 'daily');
    dailyRule.textContent = t(lang, `rule_${rule}`);
    submitBtn.textContent = t(lang, 'submitScore');
    if (best.score > 0 || best.wave > 0) {
      bestStrip.hidden = false;
      bestStrip.textContent = `${t(lang, 'bestRecord')}: ${t(lang, 'bestInline', {
        score: formatNumber(best.score, lang),
        wave: best.wave,
      })}`;
    } else {
      bestStrip.hidden = true;
    }

    pauseTitle.textContent = t(lang, 'pausedTitle');
    resumeBtn.textContent = t(lang, 'resume');
    pauseRestartBtn.textContent = t(lang, 'restart');
    pauseQuitBtn.textContent = t(lang, 'mainMenu');

    startSettings.sync();
    pauseSettings.sync();

    const crashed = activeScreen === 'crashed';
    unsupTitle.textContent = t(lang, crashed ? 'crashedTitle' : 'unsupportedTitle');
    unsupBody.textContent = t(lang, crashed ? 'crashedBody' : 'unsupportedBody');
    reloadBtn.textContent = t(lang, 'reload');
    reloadBtn.hidden = !crashed;
    unsupEn.setAttribute('aria-pressed', String(lang === 'en'));
    unsupTr.setAttribute('aria-pressed', String(lang === 'tr'));
    unsupEn.classList.toggle('is-active', lang === 'en');
    unsupTr.classList.toggle('is-active', lang === 'tr');

    const isVictory = activeScreen === 'victory';
    resultTitle.textContent = t(lang, isVictory ? 'victoryTitle' : 'gameoverTitle');
    resultPanel.classList.toggle('is-victory', isVictory);
    resultSub.textContent = t(lang, 'victorySub');
    resultSub.hidden = !isVictory;
    recordBadge.textContent = t(lang, 'newRecord');
    recordBadge.hidden = !lastIsRecord;

    sScore.label.textContent = t(lang, 'score');
    sWave.label.textContent = t(lang, 'wave');
    sCombo.label.textContent = t(lang, 'bestCombo');
    sKills.label.textContent = t(lang, 'kills');
    sLevel.label.textContent = t(lang, 'level');
    sBest.label.textContent = t(lang, 'bestRecord');

    if (lastWorld) {
      sScore.value.textContent = formatNumber(lastWorld.score, lang);
      sWave.value.textContent = lastWorld.wave.endless
        ? t(lang, 'endlessWave', { n: lastWorld.wave.index })
        : String(lastWorld.wave.index);
      sCombo.value.textContent = `${lastWorld.bestCombo} (${formatMult(comboMultiplier(lastWorld.bestCombo))})`;
      sKills.value.textContent = formatNumber(lastWorld.kills, lang);
      sLevel.value.textContent = String(lastWorld.level);
    }
    sBest.value.textContent = t(lang, 'bestInline', {
      score: formatNumber(best.score, lang),
      wave: best.wave,
    });

    endlessBtn.textContent = t(lang, 'continueEndless');
    endlessBtn.hidden = !isVictory;
    retryBtn.textContent = t(lang, 'retry');
    retryBtn.className = isVictory ? 'pn-btn pn-btn-secondary' : 'pn-btn pn-btn-primary';
    resultQuitBtn.textContent = t(lang, 'mainMenu');
    backdrop.setAttribute('aria-label', currentPanel().querySelector('h1, h2')?.textContent ?? '');
  }

  function show(
    screen: Exclude<Screen, 'playing' | 'levelup'>,
    world?: World,
    newBest?: Best,
    isRecord?: boolean,
  ): void {
    activeScreen = screen;
    guardUntil = screen === 'gameover' || screen === 'victory' ? Date.now() + RESULT_GUARD_MS : 0;
    if (world) lastWorld = world;
    if (newBest) best = { ...newBest };
    lastIsRecord = Boolean(isRecord);

    startPanel.hidden = screen !== 'menu';
    pausePanel.hidden = screen !== 'paused';
    resultPanel.hidden = screen !== 'gameover' && screen !== 'victory';
    unsupPanel.hidden = screen !== 'unsupported' && screen !== 'crashed';

    syncText();
  }

  function focusPrimary(): void {
    const panel = currentPanel();
    const primary =
      panel.querySelector<HTMLButtonElement>('.pn-btn-primary:not([hidden])') ??
      panel.querySelector<HTMLButtonElement>('button:not([hidden])');
    primary?.focus({ preventScroll: true });
  }

  function confirm(): void {
    const panel = currentPanel();
    const active = doc.activeElement;
    if (active instanceof HTMLButtonElement && panel.contains(active) && !active.hidden && !active.disabled) {
      active.click();
      return;
    }
    const primary =
      panel.querySelector<HTMLButtonElement>('.pn-btn-primary:not([hidden])') ??
      panel.querySelector<HTMLButtonElement>('button:not([hidden])');
    primary?.click();
  }

  return {
    root: backdrop,
    show,
    setLang(l) {
      lang = l;
      syncText();
    },
    setMuted(m) {
      muted = m;
      startSettings.sync();
      pauseSettings.sync();
    },
    setDailyRule(r) {
      rule = r;
      dailyRule.textContent = t(lang, `rule_${rule}`);
    },
    setSubmittable(on) {
      submitBtn.hidden = !on;
    },
    setReducedMotion(r) {
      reducedMotion = r;
      startSettings.sync();
      pauseSettings.sync();
    },
    focusPrimary,
    confirm,
  };
}
