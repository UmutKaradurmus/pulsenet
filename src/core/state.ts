import { cos, sin } from './math';
import { DAILY, DEG, LOOT, NET, PLAYER, TAU } from './config';
import { createRng, range } from './rng';
import type { Rng } from './rng';
import type {
  Bit, Link, MutatorId, NetNode, Shockwave, Shot, Virus, VirusKind, World,
} from './types';
import { effectiveStats } from './upgrades';
import { startWave } from './waves';
import { connect, recomputePower } from './network';

export interface Spawn {
  time: number;
  kind: VirusKind;
  x: number;
  y: number;
  elite: boolean;
  warning: number;
}

export interface SimVirus extends Virus {
  dead: boolean;
  speed: number;
  hpScale: number;
  damageScale: number;
  bite: number;
  zap: number;
  burnTimer: number;
  burnAmount: number;
  shotTimer: number;
  state: 'idle' | 'aim' | 'stalk' | 'charge' | 'stun' | 'quiet' | 'fire' | 'fuse';
  timer: number;
  hits: number[];
  charges: number;
  beam: number;
  rotation: number;
  direction: number;
  entered: boolean;
  fuseReward: boolean;
  fuseStep: number;
  ringWarning: number;
}

export interface SimShot extends Shot {
  hits: number[];
  crit: boolean;
  dead: boolean;
  nodeDamage: number;
}

export interface SimBit extends Bit { homing: boolean }
export interface SimShockwave extends Shockwave { hits: number[] }
export interface SimLink extends Link { dead: boolean }

export interface SimState {
  rng: Rng;
  nextId: number;
  steps: number;
  schedule: Spawn[];
  cursor: number;
  deferred: Spawn[];
  waveTime: number;
  lastSpawn: number;
  clearLimit: number;
  pending: number;
  offered: boolean;
  powerDirty: boolean;
  hops: number[];
  adjacency: number[];
  nodeDelay: number[];
  hostileAim: number[];
  hijackScale: number[];
  hijackStep: number[];
  shieldDelay: number;
  pulseDelay: number;
  fireTimer: number;
  dashHits: number[];
  dashAngle: number;
  hydraKilled: boolean;
  waveFiveRootkit: boolean | null;
  stats: ReturnType<typeof effectiveStats>;
}

export interface SimWorld extends World {
  sim: SimState;
  viruses: SimVirus[];
  links: SimLink[];
  shots: SimShot[];
  bits: SimBit[];
  shockwaves: SimShockwave[];
}

function makeNode(id: number, x: number, y: number): NetNode {
  const isCore = id === 0;
  const hp = isCore ? NET.coreHp : NET.nodeHp;
  return {
    id, x, y, isCore, hp, maxHp: hp,
    radius: isCore ? NET.coreRadius : NET.nodeRadius,
    powered: isCore, offline: 0, hijacked: 0, aim: 0, cooldown: 0, hitFlash: 0,
  };
}

export function createWorld(seed: number, mutator: MutatorId | null = null): SimWorld {
  const rng = createRng(seed);
  const rotation = range(rng, 0, TAU);
  const nodes = [makeNode(0, 0, 0)];
  for (let ring = 0; ring < 2; ring++) {
    const count = ring ? NET.outerCount : NET.innerCount;
    const radius = ring ? NET.outerRadius : NET.innerRadius;
    const offset = ring ? NET.offset : 0;
    for (let i = 0; i < count; i++) {
      const angle = rotation + offset + i * (360 / count) * DEG +
        range(rng, -NET.jitter, NET.jitter);
      nodes.push(makeNode(nodes.length, radius * cos(angle), radius * sin(angle)));
    }
  }
  const hp = mutator === 'glass' ? DAILY.glassHp : PLAYER.hp;
  const stats = effectiveStats({}, mutator);
  const w: SimWorld = {
    seed, mutator, time: 0, phase: 'playing',
    pulse: {
      x: 0, y: PLAYER.spawnY, vx: 0, vy: 0, angle: 0,
      hp, maxHp: hp, dashTime: 0, dashCooldown: 0,
      dashCooldownMax: PLAYER.dashCooldown, invuln: 0,
      alive: true, respawn: 0, tether: -1, tetherTarget: -1,
    },
    nodes, links: [], maxLinks: stats.links, linkRange: NET.range,
    firewalls: [], viruses: [], shots: [], bits: [], shockwaves: [],
    wave: { index: 1, countdown: 0, remaining: 0, total: 0, isBoss: false, endless: false },
    score: 0, kills: 0, combo: 0, comboTimer: 0, bestCombo: 0,
    level: 1, xp: 0, xpToNext: LOOT.xp, overload: 0,
    shield: 0, maxShield: 0, offers: [], upgrades: {}, events: [],
    sim: {
      rng, nextId: 1, steps: 0, schedule: [], cursor: 0, deferred: [],
      waveTime: 0, lastSpawn: 0, clearLimit: 0, pending: 0, offered: false,
      powerDirty: true, hops: new Array<number>(nodes.length).fill(-1),
      adjacency: new Array<number>(nodes.length).fill(0),
      nodeDelay: new Array<number>(nodes.length).fill(0),
      hostileAim: new Array<number>(nodes.length).fill(0),
      hijackScale: new Array<number>(nodes.length).fill(1),
      hijackStep: new Array<number>(nodes.length).fill(-1),
      shieldDelay: 0, pulseDelay: 0, fireTimer: 0, dashHits: [],
      dashAngle: 0, hydraKilled: false, waveFiveRootkit: null, stats,
    },
  };
  connect(w, 0, 1);
  connect(w, 0, 2);
  recomputePower(w);
  startWave(w, 1);
  return w;
}
