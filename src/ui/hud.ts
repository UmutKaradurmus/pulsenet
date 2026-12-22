import type { Lang, UiCallbacks } from '../contracts';
import { comboMultiplier } from '../core';
import type { VirusKind, World } from '../core/types';
import { btn, clear, el } from './dom';
import { formatMult, formatNumber, t } from './i18n';
import { createUiIcon } from './icons';

export interface HudView {
  readonly root: HTMLElement;
  readonly touch: { joystick: HTMLElement; dashButton: HTMLElement; overloadButton: HTMLElement };
  update(world: World): void;
  setLang(lang: Lang): void;
  setMuted(muted: boolean): void;
  setTouch(on: boolean): void;
  reset(): void;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function createHud(doc: Document, callbacks: UiCallbacks, initialLang: Lang, initialMuted: boolean): HudView {
  let lang = initialLang;
  let muted = initialMuted;

  const hud = el(doc, 'div', 'pn-hud');

  // Top bar (left: vitals, centre: wave + boss, right: score + actions)
  const top = el(doc, 'div', 'pn-hud-top');

  // Top-left vitals card
  const vitals = el(doc, 'div', 'pn-hud-card pn-hud-vitals');

  const coreRow = el(doc, 'div', 'pn-stat-line');
  const coreLabelWrap = el(doc, 'span', 'pn-stat-label-wrap');
  const coreWarnIcon = createUiIcon(doc, 'warning', 'pn-warn-icon');
  coreWarnIcon.toggleAttribute('hidden', true);
  const coreLabel = el(doc, 'span', 'pn-stat-label', t(lang, 'core'));
  const coreAlert = el(doc, 'span', 'pn-sr');
  coreAlert.setAttribute('role', 'alert');
  coreLabelWrap.append(coreWarnIcon, coreLabel, coreAlert);
  const coreValue = el(doc, 'span', 'pn-stat-val pn-digits', '250/250');
  coreRow.append(coreLabelWrap, coreValue);
  const coreTrack = el(doc, 'div', 'pn-bar-track pn-bar-core');
  const coreFill = el(doc, 'div', 'pn-bar-fill');
  coreTrack.appendChild(coreFill);

  const shieldWrap = el(doc, 'div', 'pn-shield-wrap');
  shieldWrap.hidden = true;
  const shieldRow = el(doc, 'div', 'pn-stat-line');
  const shieldLabel = el(doc, 'span', 'pn-stat-label', t(lang, 'shield'));
  const shieldValue = el(doc, 'span', 'pn-stat-val pn-digits', '0/0');
  shieldRow.append(shieldLabel, shieldValue);
  const shieldTrack = el(doc, 'div', 'pn-bar-track pn-bar-shield');
  const shieldFill = el(doc, 'div', 'pn-bar-fill');
  shieldTrack.appendChild(shieldFill);
  shieldWrap.append(shieldRow, shieldTrack);

  const pulseRow = el(doc, 'div', 'pn-stat-line');
  const pulseLabel = el(doc, 'span', 'pn-stat-label', t(lang, 'pulse'));
  const pulseValue = el(doc, 'span', 'pn-stat-val pn-pulse-val pn-digits', '100/100');
  pulseRow.append(pulseLabel, pulseValue);
  const pulseTrack = el(doc, 'div', 'pn-bar-track pn-bar-pulse');
  const pulseFill = el(doc, 'div', 'pn-bar-fill');
  pulseTrack.appendChild(pulseFill);

  vitals.append(coreRow, coreTrack, shieldWrap, pulseRow, pulseTrack);

  // Top-centre wave & boss
  const centre = el(doc, 'div', 'pn-hud-centre');
  const waveCard = el(doc, 'div', 'pn-hud-card pn-hud-wave');
  const waveTop = el(doc, 'div', 'pn-stat-line');
  const waveLabel = el(doc, 'span', 'pn-wave-title', t(lang, 'waveBanner', { n: 1 }));
  const waveTimer = el(doc, 'span', 'pn-stat-val pn-digits');
  waveTop.append(waveLabel, waveTimer);
  const waveTrack = el(doc, 'div', 'pn-bar-track pn-bar-wave');
  const waveFill = el(doc, 'div', 'pn-bar-fill');
  waveTrack.appendChild(waveFill);
  waveCard.append(waveTop, waveTrack);

  const bossCard = el(doc, 'div', 'pn-hud-card pn-hud-boss');
  bossCard.hidden = true;
  const bossTop = el(doc, 'div', 'pn-stat-line');
  const bossName = el(doc, 'span', 'pn-boss-name');
  const bossHpText = el(doc, 'span', 'pn-stat-val pn-digits');
  bossTop.append(bossName, bossHpText);
  const bossTrack = el(doc, 'div', 'pn-bar-track pn-bar-boss');
  const bossFill = el(doc, 'div', 'pn-bar-fill');
  const notchA = el(doc, 'div', 'pn-boss-notch');
  const notchB = el(doc, 'div', 'pn-boss-notch');
  bossTrack.append(bossFill, notchA, notchB);
  bossCard.append(bossTop, bossTrack);

  centre.append(waveCard, bossCard);

  // Top-right score, combo & controls
  const topRight = el(doc, 'div', 'pn-hud-right');
  const scoreCard = el(doc, 'div', 'pn-hud-card pn-hud-score');
  const scoreVal = el(doc, 'div', 'pn-score-val pn-digits', '0');
  const comboBadge = el(doc, 'div', 'pn-combo-badge pn-digits');
  comboBadge.hidden = true;
  scoreCard.append(scoreVal, comboBadge);

  const sysBtns = el(doc, 'div', 'pn-hud-sysbtns');
  const muteBtn = btn(doc, 'pn-icon-btn');
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.setAttribute('aria-label', t(lang, muted ? 'unmuteAria' : 'muteAria'));
  muteBtn.appendChild(createUiIcon(doc, muted ? 'mute' : 'unmute'));
  muteBtn.addEventListener('click', () => {
    callbacks.onUiSound('click');
    callbacks.onToggleMute();
  });

  const pauseBtn = btn(doc, 'pn-icon-btn');
  pauseBtn.setAttribute('aria-label', t(lang, 'pauseAria'));
  pauseBtn.appendChild(createUiIcon(doc, 'pause'));
  pauseBtn.addEventListener('click', () => {
    callbacks.onUiSound('click');
    callbacks.onPause();
  });

  sysBtns.append(muteBtn, pauseBtn);
  topRight.append(scoreCard, sysBtns);

  top.append(vitals, centre, topRight);

  // Bottom-left / bottom XP bar
  const xpWrap = el(doc, 'div', 'pn-hud-xp');
  const xpBadge = el(doc, 'span', 'pn-xp-lvl pn-digits', t(lang, 'levelBadge', { n: 1 }));
  const xpTrack = el(doc, 'div', 'pn-bar-track pn-bar-xp');
  const xpFill = el(doc, 'div', 'pn-bar-fill');
  xpTrack.appendChild(xpFill);
  const xpText = el(doc, 'span', 'pn-xp-nums pn-digits', '0/8');
  xpWrap.append(xpBadge, xpTrack, xpText);

  // Bottom-right action buttons (always present, driven visually by HUD and clicked via input layer)
  const actions = el(doc, 'div', 'pn-hud-actions');
  const dashButton = btn(doc, 'pn-action-btn pn-action-dash');
  dashButton.setAttribute('aria-label', t(lang, 'dash'));
  const dashIcon = createUiIcon(doc, 'dash', 'pn-action-icon');
  const dashText = el(doc, 'span', 'pn-action-text', t(lang, 'dash'));
  const dashKey = el(doc, 'span', 'pn-keycap', t(lang, 'dashKey'));
  dashButton.append(dashIcon, dashText, dashKey);

  const overloadButton = btn(doc, 'pn-action-btn pn-action-overload');
  overloadButton.setAttribute('aria-label', t(lang, 'overload'));
  const overloadIcon = createUiIcon(doc, 'overload', 'pn-action-icon');
  const overloadText = el(doc, 'span', 'pn-action-text', t(lang, 'overload'));
  overloadButton.append(overloadIcon, overloadText, el(doc, 'span', 'pn-keycap', 'E'));

  actions.append(dashButton, overloadButton);

  // Floating virtual joystick (owned by UI, positioned by input layer)
  const joystick = el(doc, 'div', 'pn-joystick');
  joystick.setAttribute('aria-hidden', 'true');
  joystick.appendChild(el(doc, 'div', 'pn-joystick-knob'));

  hud.append(top, xpWrap, actions, joystick);

  // Cached primitives to ensure zero redundant DOM writes and zero allocations
  let cCoreHp = -1;
  let cCoreMax = -1;
  let cCoreQ = -1;
  // null = unknown: the next update writes the DOM whatever the value is.
  let cCoreWarn: boolean | null = null;
  let cShield = -1;
  let cMaxShield = -1;
  let cShieldQ = -1;
  let cPulseHp = -1;
  let cPulseMax = -1;
  let cPulseQ = -1;
  let cRespawnTenth = -1;
  let cPulseAlive = true;
  let cScore = -1;
  let cCombo = -1;
  let cWaveIndex = -1;
  let cWaveEndless = false;
  let cWaveBoss = false;
  let cWaveQ = -1;
  let cCountdownTenth = -1;
  let cBossKind: VirusKind | '' = '';
  let cBossHp = -1;
  let cBossQ = -1;
  let cLevel = -1;
  let cXp = -1;
  let cXpNext = -1;
  let cXpQ = -1;
  let cDashQ = -1;
  let cOverloadQ = -1;
  let cOverloadReady: boolean | null = null;

  function reset(): void {
    cCoreHp = -1; cCoreMax = -1; cCoreQ = -1; cCoreWarn = null;
    cShield = -1; cMaxShield = -1; cShieldQ = -1;
    cPulseHp = -1; cPulseMax = -1; cPulseQ = -1; cRespawnTenth = -1; cPulseAlive = true;
    cScore = -1; cCombo = -1;
    cWaveIndex = -1; cWaveEndless = false; cWaveBoss = false; cWaveQ = -1; cCountdownTenth = -1;
    bossCard.hidden = true;
    cBossKind = ''; cBossHp = -1; cBossQ = -1;
    cLevel = -1; cXp = -1; cXpNext = -1; cXpQ = -1;
    cDashQ = -1; cOverloadQ = -1; cOverloadReady = null;
  }

  function update(world: World): void {
    // Core HP
    const core = world.nodes[0];
    if (core) {
      const chp = Math.max(0, Math.ceil(core.hp));
      const cmax = Math.max(1, Math.round(core.maxHp));
      const cq = Math.round(clamp01(core.hp / cmax) * 1000);
      if (chp !== cCoreHp || cmax !== cCoreMax) {
        cCoreHp = chp;
        cCoreMax = cmax;
        coreValue.textContent = `${chp}/${cmax}`;
      }
      if (cq !== cCoreQ) {
        cCoreQ = cq;
        coreFill.style.transform = `scaleX(${(cq / 1000).toFixed(3)})`;
      }
      const warn = core.hp / cmax <= 0.3;
      if (warn !== cCoreWarn) {
        cCoreWarn = warn;
        coreWarnIcon.toggleAttribute('hidden', !warn);
        vitals.classList.toggle('is-core-critical', warn);
        coreAlert.textContent = warn ? t(lang, 'coreWarningAria') : '';
      }
    }

    // Core Shield
    const sh = Math.max(0, Math.ceil(world.shield));
    const smax = Math.max(0, Math.round(world.maxShield));
    if (smax !== cMaxShield) {
      cMaxShield = smax;
      cShield = -1;
      shieldWrap.hidden = smax <= 0;
    }
    if (smax > 0) {
      const sq = Math.round(clamp01(world.shield / smax) * 1000);
      if (sh !== cShield) {
        cShield = sh;
        shieldValue.textContent = `${sh}/${smax}`;
      }
      if (sq !== cShieldQ) {
        cShieldQ = sq;
        shieldFill.style.transform = `scaleX(${(sq / 1000).toFixed(3)})`;
      }
    }

    // Pulse HP or respawn timer
    const alive = world.pulse.alive;
    const php = Math.max(0, Math.ceil(world.pulse.hp));
    const pmax = Math.max(1, Math.round(world.pulse.maxHp));
    const respTenth = alive ? 0 : Math.max(0, Math.ceil(world.pulse.respawn * 10));
    if (alive !== cPulseAlive || (alive && (php !== cPulseHp || pmax !== cPulseMax)) || (!alive && respTenth !== cRespawnTenth)) {
      cPulseAlive = alive;
      cPulseHp = php;
      cPulseMax = pmax;
      cRespawnTenth = respTenth;
      pulseValue.textContent = alive
        ? `${php}/${pmax}`
        : t(lang, 'respawn', { s: (respTenth / 10).toFixed(1) });
      vitals.classList.toggle('is-pulse-down', !alive);
    }
    const pq = alive ? Math.round(clamp01(world.pulse.hp / pmax) * 1000) : 0;
    if (pq !== cPulseQ) {
      cPulseQ = pq;
      pulseFill.style.transform = `scaleX(${(pq / 1000).toFixed(3)})`;
    }

    // Score & Combo
    const sc = Math.round(world.score);
    if (sc !== cScore) {
      cScore = sc;
      scoreVal.textContent = formatNumber(sc, lang);
    }
    if (world.combo !== cCombo) {
      cCombo = world.combo;
      comboBadge.hidden = cCombo <= 0;
      if (cCombo > 0) {
        comboBadge.textContent = `${formatMult(comboMultiplier(cCombo))} · ${cCombo}`;
      }
    }

    // Wave
    const w = world.wave;
    if (w.index !== cWaveIndex || w.endless !== cWaveEndless || w.isBoss !== cWaveBoss) {
      cWaveIndex = w.index;
      cWaveEndless = w.endless;
      cWaveBoss = w.isBoss;
      waveLabel.textContent = w.endless
        ? t(lang, 'waveBannerEndless', { n: w.index })
        : t(lang, 'waveBanner', { n: w.index });
      waveCard.classList.toggle('is-boss-wave', w.isBoss);
    }
    const cdTenth = w.countdown > 0 ? Math.ceil(w.countdown * 10) : 0;
    if (cdTenth !== cCountdownTenth) {
      cCountdownTenth = cdTenth;
      waveTimer.textContent = cdTenth > 0 ? t(lang, 'nextWave', { s: (cdTenth / 10).toFixed(1) }) : '';
    }
    const total = Math.max(1, w.total);
    const wq = w.countdown > 0 ? 0 : Math.round(clamp01((total - w.remaining) / total) * 1000);
    if (wq !== cWaveQ) {
      cWaveQ = wq;
      waveFill.style.transform = `scaleX(${(wq / 1000).toFixed(3)})`;
    }

    // Boss bar
    let boss = null;
    for (let i = 0; i < world.viruses.length; i++) {
      const v = world.viruses[i]!;
      if (v.kind === 'boss_trojan' || v.kind === 'boss_hydra' || v.kind === 'boss_rootkit') {
        boss = v;
        break;
      }
    }
    if (!boss) {
      if (cBossKind !== '') {
        cBossKind = '';
        bossCard.hidden = true;
      }
    } else {
      if (boss.kind !== cBossKind) {
        cBossKind = boss.kind;
        bossCard.hidden = false;
        bossName.textContent = t(lang, boss.kind === 'boss_rootkit' ? 'bossRootkit' :
          boss.kind === 'boss_trojan' ? 'bossTrojan' : 'bossHydra');
        if (boss.kind !== 'boss_hydra') {
          notchA.style.left = '50%';
          notchA.hidden = false;
          notchB.hidden = true;
        } else {
          notchA.style.left = '33%';
          notchB.style.left = '66%';
          notchA.hidden = false;
          notchB.hidden = false;
        }
      }
      const bhp = Math.max(0, Math.ceil(boss.hp));
      const bq = Math.round(clamp01(boss.hp / Math.max(1, boss.maxHp)) * 1000);
      if (bhp !== cBossHp) {
        cBossHp = bhp;
        bossHpText.textContent = formatNumber(bhp, lang);
      }
      if (bq !== cBossQ) {
        cBossQ = bq;
        bossFill.style.transform = `scaleX(${(bq / 1000).toFixed(3)})`;
      }
    }

    // XP & Level
    if (world.level !== cLevel) {
      cLevel = world.level;
      xpBadge.textContent = t(lang, 'levelBadge', { n: cLevel });
    }
    const xp = Math.floor(world.xp);
    const xpNext = Math.max(1, Math.round(world.xpToNext));
    const xpq = Math.round(clamp01(world.xp / xpNext) * 1000);
    if (xp !== cXp || xpNext !== cXpNext) {
      cXp = xp;
      cXpNext = xpNext;
      xpText.textContent = `${xp}/${xpNext}`;
    }
    if (xpq !== cXpQ) {
      cXpQ = xpq;
      xpFill.style.transform = `scaleX(${(xpq / 1000).toFixed(3)})`;
    }

    // Dash cooldown ring
    const cdMax = Math.max(0.001, world.pulse.dashCooldownMax);
    const dashFrac = world.pulse.dashCooldown <= 0 ? 1 : clamp01(1 - world.pulse.dashCooldown / cdMax);
    const dq = Math.round(dashFrac * 100);
    if (dq !== cDashQ) {
      cDashQ = dq;
      dashButton.style.setProperty('--ring', `${dq}%`);
      dashButton.classList.toggle('is-ready', dq >= 100);
    }

    // Overload charge ring
    const oq = Math.round(clamp01(world.overload) * 100);
    if (oq !== cOverloadQ) {
      cOverloadQ = oq;
      overloadButton.style.setProperty('--ring', `${oq}%`);
    }
    const oReady = world.overload >= 1 && world.pulse.alive;
    if (oReady !== cOverloadReady) {
      cOverloadReady = oReady;
      overloadButton.classList.toggle('is-ready', oReady);
    }
  }

  function setMuted(m: boolean): void {
    muted = m;
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', t(lang, muted ? 'unmuteAria' : 'muteAria'));
    clear(muteBtn);
    muteBtn.appendChild(createUiIcon(doc, muted ? 'mute' : 'unmute'));
  }

  function setLang(l: Lang): void {
    lang = l;
    coreLabel.textContent = t(lang, 'core');
    shieldLabel.textContent = t(lang, 'shield');
    pulseLabel.textContent = t(lang, 'pulse');
    dashText.textContent = t(lang, 'dash');
    dashKey.textContent = t(lang, 'dashKey');
    dashButton.setAttribute('aria-label', t(lang, 'dash'));
    overloadText.textContent = t(lang, 'overload');
    overloadButton.setAttribute('aria-label', t(lang, 'overload'));
    pauseBtn.setAttribute('aria-label', t(lang, 'pauseAria'));
    muteBtn.setAttribute('aria-label', t(lang, muted ? 'unmuteAria' : 'muteAria'));
    reset();
  }

  function setTouch(on: boolean): void {
    actions.classList.toggle('is-touch', on);
  }

  return {
    root: hud,
    touch: { joystick, dashButton, overloadButton },
    update,
    setLang,
    setMuted,
    setTouch,
    reset,
  };
}
