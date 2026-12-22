import { atan2, cos, power, sin } from './math';
import {
  DAILY, DEG, ENEMY, EPS, isBoss, MAX_VIRUSES, MEDIC, NET,
  ROOTKIT, STEP, TAU, tick, TROJAN, VIRUSES,
} from './config';
import { chance, range } from './rng';
import type { SimVirus, SimWorld, Spawn } from './state';
import type { VirusKind, World } from './types';
import { awardWave } from './combat';
import { openOffers } from './upgrades';

type Batch = readonly [VirusKind, number, number, number];
interface WaveDef {
  breaches: number;
  elite: number;
  limit: number;
  batches: Batch[];
  swarm: number;
  times: number[];
}

const table: WaveDef[] = [
  { breaches: 1, elite: 0, limit: 0, batches: [['crawler', 14, 0, 16]], swarm: 6, times: [10] },
  { breaches: 2, elite: 0, limit: 2, batches: [['crawler', 16, 0, 14]], swarm: 7, times: [4, 11] },
  { breaches: 2, elite: 0, limit: 3, batches: [
    ['crawler', 20, 0, 16], ['worm', 5, 2, 14], ['shooter', 2, 7, 12],
  ], swarm: 7, times: [5, 13] },
  { breaches: 3, elite: 0, limit: 3, batches: [
    ['crawler', 22, 0, 16], ['worm', 4, 3, 13], ['shooter', 3, 6, 14], ['tank', 3, 2, 10],
  ], swarm: 8, times: [4, 14] },
  { breaches: 3, elite: 0, limit: 0, batches: [['crawler', 6, 8, 24]], swarm: 0, times: [] },
  { breaches: 3, elite: 0.05, limit: 4, batches: [
    ['crawler', 16, 0, 16], ['worm', 5, 2, 14], ['shooter', 3, 5, 14],
    ['tank', 2, 3, 11], ['splitter', 3, 2, 14], ['phantom', 5, 3, 14],
  ], swarm: 8, times: [5, 12] },
  { breaches: 3, elite: 0.06, limit: 4, batches: [
    ['crawler', 18, 0, 17], ['worm', 5, 2, 15], ['shooter', 4, 4, 15],
    ['tank', 3, 2, 13], ['splitter', 3, 2, 16], ['phantom', 3, 4, 12],
    ['bomber', 5, 3, 15],
  ], swarm: 8, times: [3, 9, 14] },
  { breaches: 4, elite: 0.08, limit: 4, batches: [
    ['crawler', 20, 0, 18], ['worm', 6, 2, 16], ['shooter', 5, 3, 16],
    ['tank', 4, 2, 14], ['splitter', 4, 2, 16], ['phantom', 4, 3, 14],
    ['bomber', 4, 4, 16], ['medic', 2, 5, 12],
  ], swarm: 8, times: [3, 10, 16] },
  { breaches: 4, elite: 0.1, limit: 4, batches: [
    ['crawler', 21, 0, 18], ['worm', 6, 2, 16], ['shooter', 5, 2, 17],
    ['tank', 5, 1, 14], ['splitter', 5, 1, 17], ['phantom', 5, 2, 15],
    ['bomber', 5, 2, 17], ['medic', 3, 4, 14],
  ], swarm: 8, times: [2, 7, 12, 17] },
  { breaches: 4, elite: 0.1, limit: 0, batches: [
    ['crawler', 12, 6, 40], ['worm', 5, 8, 38],
  ], swarm: 8, times: [10, 24] },
];

const FIRST_RADIUS = 700;
const SPAWN_RADIUS = 860;
const WALK_SPREAD = 26 * DEG;
const GROUP_SPREAD = 12 * DEG;
const CLEAR_TIMEOUT = 15;
const FIRST_COUNTDOWN = 1;
const COUNTDOWN = 3;
export const CAMPAIGN = 10;

export function scaling(index: number, boss: boolean) {
  const extra = index - CAMPAIGN;
  if (extra <= 0) {
    return {
      hp: boss ? 1 : 1 + ENEMY.hpGrowth * (index - 1),
      damage: 1 + ENEMY.damageGrowth * (index - 1), speed: 1,
    };
  }
  return {
    hp: (boss ? 1 : 1.63) * power(1.12, extra),
    damage: 1.36 + 0.05 * extra,
    speed: Math.min(1.25, 1 + 0.02 * extra),
  };
}

function bossKind(w: SimWorld, index: number): VirusKind {
  if (index % CAMPAIGN === 0) return 'boss_hydra';
  if (w.sim.waveFiveRootkit === null) {
    w.sim.waveFiveRootkit = chance(w.sim.rng, ROOTKIT.chance);
  }
  const rootkit = index === 5 ? w.sim.waveFiveRootkit : !w.sim.waveFiveRootkit;
  return rootkit ? 'boss_rootkit' : 'boss_trojan';
}

export function startWave(w: SimWorld, index: number): void {
  const endless = index > CAMPAIGN;
  const extra = Math.max(0, index - CAMPAIGN);
  const def = table[endless ? 5 + (index - 11) % 4 : index - 1];
  const factor = 1 + 0.12 * extra;
  const elite = endless ? Math.min(0.3, 0.1 + 0.02 * extra) : def.elite;
  const radius = index === 1 ? FIRST_RADIUS : SPAWN_RADIUS;
  const boss = index % 5 === 0;
  const rng = w.sim.rng;
  const breaches: number[] = [];
  for (let i = 0; i < def.breaches; i++) {
    breaches.push(index === 1
      ? atan2(w.nodes[1].y + w.nodes[2].y, w.nodes[1].x + w.nodes[2].x)
      : range(rng, 0, TAU));
  }
  const schedule: Spawn[] = [];
  let breach = 0;
  function add(kind: VirusKind, time: number, angle: number): void {
    const major = isBoss(kind);
    schedule.push({
      time, kind, x: cos(angle) * radius, y: sin(angle) * radius,
      elite: !major && index >= ENEMY.eliteWave && chance(rng, elite),
      warning: major ? ENEMY.bossSpawn : ENEMY.spawn,
    });
  }
  if (boss) add(bossKind(w, index), 0, breaches[0]);
  for (let i = 0; i < def.batches.length; i++) {
    const [kind, base, from, to] = def.batches[i];
    const count = Math.round(base * factor);
    for (let j = 0; j < count; j++) {
      add(kind, from + (to - from) * j / Math.max(1, count - 1),
        breaches[breach++ % breaches.length] + range(rng, -WALK_SPREAD, WALK_SPREAD));
    }
  }
  const groupSize = Math.round(def.swarm * factor * (w.mutator === 'swarm' ? DAILY.swarm : 1));
  for (let i = 0; i < def.times.length; i++) {
    const angle = breaches[breach++ % breaches.length];
    for (let j = 0; j < groupSize; j++) {
      add('swarm', def.times[i], angle + range(rng, -GROUP_SPREAD, GROUP_SPREAD));
    }
  }
  schedule.sort((a, b) => a.time - b.time);
  w.wave = {
    index, endless, isBoss: boss, countdown: index === 1 ? FIRST_COUNTDOWN : COUNTDOWN,
    total: schedule.length, remaining: schedule.length,
  };
  w.sim.schedule = schedule;
  w.sim.cursor = 0;
  w.sim.waveTime = 0;
  w.sim.lastSpawn = schedule[schedule.length - 1].time;
  w.sim.clearLimit = def.limit;
  w.sim.hydraKilled = false;
}

export function spawnVirus(w: SimWorld, spawn: Spawn): SimVirus | undefined {
  if (w.viruses.length >= MAX_VIRUSES) {
    w.sim.deferred.push(spawn);
    return undefined;
  }
  const { kind, x, y, warning } = spawn;
  const boss = isBoss(kind);
  const elite = spawn.elite && !boss && w.wave.index >= ENEMY.eliteWave;
  const spec = VIRUSES[kind];
  const scale = scaling(w.wave.index, boss);
  const hp = spec.hp * scale.hp * (elite ? ENEMY.eliteHp : 1);
  const angle = atan2(-y, -x);
  const v: SimVirus = {
    id: w.sim.nextId++, kind, x, y, vx: 0, vy: 0, angle, elite,
    phased: kind === 'phantom',
    radius: spec.radius * (elite ? ENEMY.eliteRadius : 1),
    hp, maxHp: hp, spawning: warning, hitFlash: 0,
    telegraph: 0, telegraphAngle: angle, telegraphTarget: -1,
    phase: 0, age: 0, dead: false,
    speed: spec.speed * scale.speed * (w.mutator === 'overclock' ? DAILY.overclockSpeed : 1),
    hpScale: scale.hp,
    damageScale: scale.damage * (elite ? ENEMY.eliteDamage : 1),
    bite: range(w.sim.rng, 0, ENEMY.firstBite), zap: 0,
    burnTimer: 0, burnAmount: 0,
    shotTimer: kind === 'boss_rootkit' ? ROOTKIT.first + ROOTKIT.shotOffset : ENEMY.shotInterval,
    state: kind === 'boss_trojan' ? 'stalk' : kind === 'boss_hydra' ? 'quiet' : 'idle',
    timer: kind === 'boss_trojan' ? TROJAN.first :
      kind === 'boss_rootkit' ? ROOTKIT.first : kind === 'medic' ? MEDIC.first : 0,
    hits: [], charges: 0, beam: 0, rotation: angle, direction: 1, entered: false,
    fuseReward: false, fuseStep: -1, ringWarning: 0,
  };
  w.viruses.push(v);
  w.events.push({ type: 'virus_spawned', kind, x, y });
  return v;
}

export function summon(
  w: SimWorld, parent: SimVirus, kind: VirusKind, count: number,
  radius: number, warning: number,
): void {
  const angle = range(w.sim.rng, 0, TAU);
  if (kind === 'swarm' && w.mutator === 'swarm') count = Math.round(count * DAILY.swarm);
  for (let i = 0; i < count; i++) {
    const a = angle + TAU * i / count;
    w.sim.deferred.push({
      kind, time: 0, elite: false, warning,
      x: parent.x + cos(a) * radius,
      y: parent.y + sin(a) * radius,
    });
  }
}

export function advanceWave(w: SimWorld): void {
  const s = w.sim;
  let consumed = 0;
  while (consumed < s.deferred.length && w.viruses.length < MAX_VIRUSES) {
    spawnVirus(w, s.deferred[consumed++]);
  }
  if (consumed) {
    s.deferred.copyWithin(0, consumed);
    s.deferred.length -= consumed;
  }
  if (w.wave.countdown > 0) {
    w.wave.countdown = tick(w.wave.countdown);
    if (w.wave.countdown > 0) return;
    w.events.push({ type: 'wave_start', index: w.wave.index, isBoss: w.wave.isBoss });
  } else {
    s.waveTime += STEP;
  }
  while (s.cursor < s.schedule.length && w.viruses.length < MAX_VIRUSES &&
         s.schedule[s.cursor].time <= s.waveTime + EPS) {
    spawnVirus(w, s.schedule[s.cursor++]);
    w.wave.remaining--;
    if (!w.wave.remaining) s.lastSpawn = s.waveTime;
  }
}

function clearWave(w: SimWorld): void {
  awardWave(w);
  const core = w.nodes[0];
  core.hp = Math.min(core.maxHp, core.hp + NET.waveHeal);
  for (let i = 0; i < w.bits.length; i++) w.bits[i].homing = true;
}

export function checkWave(w: SimWorld): void {
  if (w.nodes[0].hp <= 0) {
    w.phase = 'gameover';
    w.events.push({ type: 'gameover' });
    return;
  }
  if (w.wave.index === CAMPAIGN && w.sim.hydraKilled) {
    w.viruses.length = 0;
    w.sim.deferred.length = 0;
    w.sim.cursor = w.sim.schedule.length;
    w.wave.remaining = 0;
    let count = 0;
    for (let i = 0; i < w.shots.length; i++) {
      if (w.shots[i].owner !== 'virus') w.shots[count++] = w.shots[i];
    }
    w.shots.length = count;
    clearWave(w);
    w.phase = 'victory';
    w.events.push({ type: 'victory' });
    return;
  }
  if (w.wave.countdown || w.wave.remaining || w.sim.deferred.length) return;
  if (w.wave.isBoss) {
    for (let i = 0; i < w.viruses.length; i++) {
      if (isBoss(w.viruses[i].kind)) return;
    }
    if (!w.wave.endless && w.viruses.length) return;
  }
  if (w.viruses.length > w.sim.clearLimit &&
      w.sim.waveTime + EPS < w.sim.lastSpawn + CLEAR_TIMEOUT) return;
  clearWave(w);
  startWave(w, w.wave.index + 1);
}

export function continueEndless(world: World): void {
  const w = world as SimWorld;
  if (w.phase !== 'victory') return;
  w.phase = 'playing';
  startWave(w, CAMPAIGN + 1);
  openOffers(w);
}
