import type { VirusKind } from './types';

export const STEP = 1 / 60;
export const ARENA_RADIUS = 1000;
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const EPS = 1e-9;
export const MAX_VIRUSES = 250;
export const MAX_EVENTS = 2000;
export const FLASH_DECAY = 1 / 9;

export const NET = {
  innerCount: 4, outerCount: 5, innerRadius: 300, outerRadius: 540,
  offset: 54 * DEG, jitter: 2 * DEG,
  range: 460, cap: 7, touch: 34, hint: 150,
  coreRadius: 56, coreHp: 250, waveHeal: 36,
  nodeRadius: 34, nodeHp: 120, regen: 2, regenDelay: 5, reboot: 12,
  linkWidth: 6, linkHp: 80, zap: 6, zapInterval: 0.25,
  fence: 0.25, fenceExclusion: 90, burn: 24, slow: 0.65,
  turretRange: 300, turretDamage: 9, turretInterval: 0.8,
  turretSpeed: 800, turretRadius: 8, turretLife: 0.55,
  bossResistance: 0.5, wormResistance: 0.25,
} as const;

export const PLAYER = {
  radius: 20, hp: 100, bound: 970, spawnY: 80,
  regen: 4, regenDelay: 4, acceleration: 2160, drag: 6,
  dragStep: 0.9048374180359595,
  range: 420, damage: 10, interval: 0.25,
  shotSpeed: 950, shotRadius: 8, shotLife: 0.5,
  critChance: 0.1, critFactor: 2,
  dashSpeed: 1000, dashDuration: 0.2, dashCooldown: 2.2,
  dashDamage: 40, dashReach: 30, dashInvuln: 0.35,
  hitInvuln: 0.5, respawnInvuln: 2, respawn: 3,
} as const;

export const LOOT = {
  magnet: 110, speed: 700, collect: 30, life: 14, blink: 3,
  xp: 8, comboTime: 3, comboCap: 60, comboStep: 0.05,
  waveBonus: 100, swarmChance: 0.5,
} as const;

export const ENEMY = {
  spawn: 0.8, bossSpawn: 1.6, firstBite: 0.5,
  separation: 0.8, separationPeriod: 2,
  armour: 2, minHit: 1, weave: 5, lateral: 0.6,
  shooterTarget: 500, retreat: 300, hold: 360, retreatFactor: 0.7,
  shotInterval: 2.4, shotRange: 420, warning: 0.6,
  shotSpeed: 230, shotRadius: 11, shotLife: 3.5,
  shotPulse: 10, shotNode: 5,
  children: 3, childRange: 20, childSpawn: 0.6,
  eliteWave: 6, eliteHp: 2.2, eliteDamage: 1.5,
  eliteBits: 5, eliteScore: 3, eliteCharge: 2, eliteRadius: 1.15,
  hpGrowth: 0.07, damageGrowth: 0.04, burnFlash: 0.25,
} as const;

export const PHANTOM = {
  reveal: 170, linger: 0.35,
} as const;

export const MEDIC = {
  follow: 90, radius: 190, heal: 14, bossFactor: 0.25,
  first: 1.5, interval: 2.6,
} as const;

export const BOMBER = {
  trigger: 30, fuse: 0.7, radius: 150, damage: 35, virusDamage: 70,
} as const;

export const ROOTKIT = {
  chance: 0.5, threshold: 0.5,
  orbit: [520, 440], angularSpeed: [0.18, -0.24],
  first: 2.5, interval: [6.5, 5], cap: [2, 3],
  beam: 1.2, duration: 16, adds: 3,
  shotOffset: 3, shotInterval: [5.5, 4.5], shots: [8, 10],
  warning: 0.7, speed: 190, life: 4,
  turretRange: 380, turretSpeed: 230, turretInterval: 1.7,
  turretWarning: 0.5,
  reclaimRadius: 170, reclaimDamage: 45, feedback: 90,
} as const;

export const DAILY = {
  swarm: 1.6,
  glassDamage: 1.6, glassHp: 60,
  brittleHp: 0.6, brittleCap: 3,
  overclockSpeed: 1.15, overclockRate: 1.25,
  blackoutRange: 0.75, blackoutCharge: 1.6,
} as const;

export interface VirusSpec {
  hp: number;
  speed: number;
  radius: number;
  contact: number;
  core: number;
  node: number;
  link: number;
  interval: number;
  score: number;
  bits: number;
  charge: number;
}

function spec(
  hp: number, speed: number, radius: number, contact: number,
  core: number, node: number, link: number, interval: number,
  score: number, bits: number, charge: number,
): VirusSpec {
  return { hp, speed, radius, contact, core, node, link, interval, score, bits, charge };
}

export const VIRUSES: Record<VirusKind, VirusSpec> = {
  crawler: spec(24, 82, 20, 10, 6, 8, 6, 0.8, 10, 1, 0.03),
  swarm: spec(8, 150, 13, 4, 3, 3, 0, 0.6, 5, 1, 0.015),
  worm: spec(36, 95, 20, 8, 6, 6, 12, 0.5, 20, 2, 0.04),
  tank: spec(170, 44, 40, 25, 20, 20, 20, 1.2, 60, 6, 0.1),
  shooter: spec(34, 85, 22, 8, 0, 0, 0, 0, 25, 2, 0.05),
  splitter: spec(60, 70, 28, 12, 8, 8, 8, 0.8, 30, 2, 0.05),
  phantom: spec(30, 105, 19, 8, 7, 8, 0, 0.8, 30, 2, 0.05),
  medic: spec(55, 62, 22, 8, 4, 5, 0, 0.8, 40, 3, 0.06),
  bomber: spec(40, 92, 24, 10, 0, 0, 0, 0, 35, 2, 0.05),
  boss_trojan: spec(1100, 55, 80, 35, 0, 0, 0, 0, 1000, 25, 0.3),
  boss_hydra: spec(4200, 60, 100, 25, 0, 20, 0, 1, 2500, 0, 0),
  boss_rootkit: spec(1250, 60, 74, 30, 0, 0, 0, 0, 1200, 25, 0.3),
};

export const TROJAN = {
  threshold: 0.5, near: 430, far: 470, retreat: 220,
  first: 2.5, stalk: 1.8, warning: [0.9, 0.7],
  width: 160, length: 825, speed: 750, duration: 1.1,
  bound: 900, charges: [2, 3], between: 0.5, stun: 1.6,
  vulnerability: 1.25, adds: [4, 6], pulseChance: 0.6,
  node: 40, link: 45, core: 18,
} as const;

export const HYDRA = {
  thresholds: [0.66, 0.33], orbit: [620, 560, 420],
  angularSpeed: [0.15, -0.22, 0.22], arms: [3, 4, 5],
  rotation: 0.7, quiet: 2.5, warning: 0.7, fire: 4,
  interval: 0.24, speed: 200, life: 4.5, adds: 8, beam: 1.2,
} as const;

export const POWER = {
  passive: 0.004, delay: 0.12, radius: 260, speed: 700, damage: 60,
} as const;

export const BONUS = {
  rapid: 0.15, multi: [1, 0.7, 0.6], spread: 8 * DEG,
  pierce: 0.8, damage: 0.2, speed: 0.1, magnet: 0.6,
  cooldown: 0.8, shockRadius: [0, 140, 190], shockDamage: [0, 30, 60],
  capacity: 2, zap: 0.4, linkHp: 0.5, turretRate: 0.2,
  turretRange: 0.15, chainRange: 160, chainDamage: 0.5,
  burn: 0.6, repair: 4, reboot: 2.5, coreHp: 60,
  shield: 40, shieldRate: 10, shieldDelay: 5,
  charge: 0.3, overload: 0.2, fallbackHeal: 50,
  weights: { common: 10, rare: 6, epic: 3 },
  epicLevel: 7, epicWeight: 4.5, offers: 3,
} as const;

export const GRID = { size: 22, cell: 100, extent: 1100, radius: 100 } as const;

export function tick(seconds: number): number {
  return seconds <= STEP + EPS ? 0 : seconds - STEP;
}

export function isBoss(kind: VirusKind): boolean {
  return kind === 'boss_trojan' || kind === 'boss_hydra' || kind === 'boss_rootkit';
}
