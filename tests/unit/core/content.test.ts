import { describe, expect, it } from 'vitest';
import { createWorld, stepWorld } from '../../../src/core';
import type { MutatorId, VirusKind } from '../../../src/core';
import { updateBoss } from '../../../src/core/bosses';
import { compact, damageVirus, lightFuse, targetable } from '../../../src/core/combat';
import {
  BOMBER, MEDIC, NET, PHANTOM, PLAYER, POWER, ROOTKIT, STEP, VIRUSES,
} from '../../../src/core/config';
import { rebuildGrid } from '../../../src/core/grid';
import {
  connect, fireTurrets, hijackNode, networkDamage, offlineNode,
  reclaimNode, recomputePower, regenerateNetwork, updateTether,
} from '../../../src/core/network';
import { activateOverload, advanceShockwaves } from '../../../src/core/overload';
import { autoFire, movePulse } from '../../../src/core/pulse';
import { chance, createRng, range } from '../../../src/core/rng';
import { advanceShots, fireShot, nearestVirus } from '../../../src/core/shots';
import type { SimWorld } from '../../../src/core/state';
import { derive } from '../../../src/core/upgrades';
import { advanceViruses } from '../../../src/core/viruses';
import { checkWave, startWave, summon } from '../../../src/core/waves';
import { enemy, godStep, idle, sandbox } from './helpers';

function advance(w: SimWorld, count = 1): void {
  for (let i = 0; i < count; i++) {
    w.sim.steps++;
    rebuildGrid(w);
    advanceViruses(w);
    compact(w);
  }
}

function daily(rule: MutatorId): SimWorld {
  const w = createWorld(419, rule);
  w.wave.countdown = 1e6;
  w.events.length = 0;
  return w;
}

describe('version 0.2 virus specifications', () => {
  it.each([
    ['phantom', 30, 105, 19, 8, 7, 8, 30, 2, 0.05],
    ['medic', 55, 62, 22, 8, 4, 5, 40, 3, 0.06],
    ['bomber', 40, 92, 24, 10, 0, 0, 35, 2, 0.05],
    ['boss_rootkit', 1250, 60, 74, 30, 0, 0, 1200, 25, 0.3],
  ] as const)('%s has the specified stats', (kind, hp, speed, radius, contact, core, node, score, bits, charge) => {
    expect(VIRUSES[kind]).toMatchObject({
      hp, speed, radius, contact, core, node, score, bits, charge, link: 0,
    });
  });

  it.each(['phantom', 'medic', 'bomber'] as const)('scales %s and its elite version', kind => {
    const w = sandbox();
    startWave(w, 8);
    const normal = enemy(w, kind, 700, 0);
    const elite = enemy(w, kind, -700, 0, true);
    expect(normal.maxHp).toBeCloseTo(VIRUSES[kind].hp * 1.49);
    expect(elite.maxHp / normal.maxHp).toBeCloseTo(2.2);
    expect(elite.damageScale / normal.damageScale).toBeCloseTo(1.5);
    expect(elite.radius / normal.radius).toBeCloseTo(1.15);
    expect(normal.phased).toBe(kind === 'phantom');
  });

  it.each(['phantom', 'medic', 'bomber', 'boss_rootkit'] as const)(
    '%s applies contact damage outside the spawn warning', kind => {
      const w = sandbox();
      w.pulse.x = 700;
      w.pulse.y = 0;
      enemy(w, kind, 700, 0);
      advance(w);
      expect(w.pulse.hp).toBe(PLAYER.hp - VIRUSES[kind].contact);
    },
  );

  it.each(['phantom', 'medic'] as const)('%s bites the core on its interval', kind => {
    const w = sandbox();
    const v = enemy(w, kind, 0, 0);
    v.bite = 0;
    advance(w);
    expect(w.nodes[0].hp).toBe(NET.coreHp - VIRUSES[kind].core);
    advance(w, 47);
    expect(w.nodes[0].hp).toBe(NET.coreHp - VIRUSES[kind].core);
    advance(w);
    expect(w.nodes[0].hp).toBe(NET.coreHp - 2 * VIRUSES[kind].core);
  });
});

describe('phantom', () => {
  it('phases outside all reveal sources and remains visible for exactly 0.35 seconds', () => {
    const w = sandbox();
    const v = enemy(w, 'phantom', 700, 0);
    v.speed = 0;
    advance(w);
    expect(v.phased).toBe(true);
    w.pulse.x = 700 - PHANTOM.reveal;
    w.pulse.y = 0;
    advance(w);
    expect(v.phased).toBe(false);
    w.pulse.alive = false;
    advance(w, 20);
    expect(v.phased).toBe(false);
    advance(w);
    expect(v.phased).toBe(true);
  });

  it('ignores link fencing, receives zaps and becomes targetable', () => {
    const w = sandbox();
    w.pulse.alive = false;
    const n = w.nodes[1];
    const v = enemy(w, 'phantom', n.x * 0.65, n.y * 0.65);
    const hp = w.links[0].hp;
    advance(w);
    expect(v.phased).toBe(false);
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(105);
    expect(w.links[0].hp).toBe(hp);
    networkDamage(w);
    expect(v.hp).toBe(24);
  });

  it('reveals inside a firewall and takes continuous damage', () => {
    const w = sandbox();
    w.pulse.alive = false;
    connect(w, 1, 2);
    recomputePower(w);
    const a = w.nodes[1];
    const b = w.nodes[2];
    const v = enemy(w, 'phantom', (a.x + b.x) / 3, (a.y + b.y) / 3);
    advance(w);
    expect(v.phased).toBe(false);
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(105 * NET.slow);
    networkDamage(w);
    expect(v.hp).toBeCloseTo(30 - NET.burn * STEP);
  });

  it('reveals on powered node and core contact', () => {
    for (const id of [0, 1]) {
      const w = sandbox();
      w.pulse.alive = false;
      const n = w.nodes[id];
      const v = enemy(w, 'phantom', n.x, n.y);
      v.bite = 0;
      advance(w);
      expect(v.phased).toBe(false);
      expect(n.maxHp - n.hp).toBe(id ? 8 : 7);
    }
  });

  it('excludes a phased target from auto-fire, turret shots, projectiles and overload', () => {
    const w = sandbox();
    const v = enemy(w, 'phantom', 130, 100);
    expect(nearestVirus(w, w.pulse, 420)).toBeUndefined();
    autoFire(w);
    fireTurrets(w);
    expect(w.shots).toHaveLength(0);
    rebuildGrid(w);
    fireShot(w, v, 0, 'pulse', 0, 8, 1, 20);
    advanceShots(w);
    expect(w.shots[0].dead).toBe(false);
    w.shockwaves.push({ x: v.x, y: v.y, radius: 0, maxRadius: 170, delay: 0, damage: 45, hits: [] });
    advanceShockwaves(w);
    expect(v.hp).toBe(30);
  });

  it('excludes phased and lit targets from chain lightning', () => {
    const w = sandbox();
    w.sim.stats.chain = 2;
    const first = enemy(w, 'tank', 700, 0);
    const ghost = enemy(w, 'phantom', 760, 0);
    const bomb = enemy(w, 'bomber', 700, 65);
    lightFuse(w, bomb, false);
    const last = enemy(w, 'crawler', 820, 0);
    rebuildGrid(w);
    fireShot(w, first, 0, 'turret', 0, 8, 1, 10);
    advanceShots(w);
    expect(ghost.hp).toBe(30);
    expect(bomb.hp).toBe(40);
    expect(last.hp).toBe(19);
  });

  it('allows a direct dash through a phased phantom', () => {
    const w = sandbox();
    const v = enemy(w, 'phantom', w.pulse.x, w.pulse.y);
    movePulse(w, { ...idle, dash: true, moveX: 1 });
    expect(v.dead).toBe(true);
  });
});

describe('medic', () => {
  it('follows the nearest eligible ally, stops inside 90 and falls back to the core', () => {
    const w = sandbox();
    const m = enemy(w, 'medic', 600, 0);
    const ally = enemy(w, 'crawler', 600, 160);
    ally.speed = 0;
    enemy(w, 'medic', 700, 0).speed = 0;
    const boss = enemy(w, 'boss_rootkit', 640, 0);
    advance(w);
    expect(m.vy).toBeCloseTo(62);
    ally.y = m.y + 80;
    advance(w);
    expect(m.vx).toBe(0);
    expect(m.vy).toBe(0);
    ally.dead = true;
    boss.dead = true;
    advance(w);
    expect(m.vx).toBeLessThan(0);
  });

  it('heals after 1.5 seconds, then every 2.6 seconds, with boss reduction and a cap', () => {
    const w = sandbox();
    const m = enemy(w, 'medic', 650, 0);
    const ally = enemy(w, 'tank', 710, 0);
    const other = enemy(w, 'medic', 650, 90);
    const boss = enemy(w, 'boss_rootkit', 650, -90);
    const far = enemy(w, 'tank', 900, 0);
    m.speed = ally.speed = other.speed = far.speed = 0;
    other.timer = 100;
    boss.speed = 0;
    boss.hp -= 100;
    ally.hp = 100;
    other.hp -= 5;
    far.hp = 100;
    m.hp -= 10;
    advance(w, 89);
    expect(ally.hp).toBe(100);
    boss.x = 650;
    boss.y = -90;
    const bossHp = boss.hp;
    advance(w);
    expect(ally.hp).toBe(114);
    expect(boss.hp).toBeCloseTo(bossHp + 3.5);
    expect(other.hp).toBe(other.maxHp);
    expect(far.hp).toBe(100);
    expect(m.hp).toBe(45);
    expect(w.events).toContainEqual({ type: 'heal', x: 650, y: 0, radius: 190 });
    advance(w, 155);
    expect(ally.hp).toBe(114);
    advance(w);
    expect(ally.hp).toBe(128);
  });

  it('uses the wave HP scale without the elite HP multiplier', () => {
    const w = sandbox();
    startWave(w, 8);
    const m = enemy(w, 'medic', 700, 0, true);
    const ally = enemy(w, 'tank', 780, 0);
    ally.hp = 10;
    m.timer = STEP;
    advance(w);
    expect(ally.hp).toBeCloseTo(10 + 14 * 1.49);
  });

  it('suppresses healing inside a firewall and resumes on exit', () => {
    const w = sandbox();
    connect(w, 1, 2);
    recomputePower(w);
    const a = w.nodes[1];
    const b = w.nodes[2];
    const m = enemy(w, 'medic', (a.x + b.x) / 3, (a.y + b.y) / 3);
    m.timer = STEP;
    m.speed = 0;
    advance(w);
    expect(w.events.some(e => e.type === 'heal')).toBe(false);
    m.x = 700;
    m.y = 0;
    advance(w);
    expect(w.events.some(e => e.type === 'heal')).toBe(true);
    expect(m.timer).toBe(MEDIC.interval);
  });
});

describe('bomber', () => {
  it('targets the nearest powered edge and ignores links', () => {
    const w = sandbox();
    const n = w.nodes[1];
    const v = enemy(w, 'bomber', n.x * 0.7, n.y * 0.7);
    advance(w);
    expect(v.vx * n.x + v.vy * n.y).toBeGreaterThan(0);
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(92);
    hijackNode(w, n);
    advance(w);
    expect(v.vx * n.x + v.vy * n.y).toBeLessThan(0);
  });

  it('starts an invulnerable stationary fuse and grants no reward for reaching the core', () => {
    const w = sandbox();
    w.pulse.alive = false;
    const v = enemy(w, 'bomber', NET.coreRadius + BOMBER.trigger, 0);
    advance(w);
    expect(v.state).toBe('fuse');
    expect(targetable(v)).toBe(false);
    expect(v.vx).toBe(0);
    expect(v.vy).toBe(0);
    damageVirus(w, v, 1000);
    expect(v.hp).toBe(40);
    const x = v.x;
    advance(w, 41);
    expect(v.x).toBe(x);
    expect(v.dead).toBe(false);
    expect(v.telegraph).toBeCloseTo(41 / 42);
    advance(w);
    expect(v.dead).toBe(true);
    expect(w.kills).toBe(0);
    expect(w.bits).toHaveLength(0);
    expect(w.score).toBe(0);
    expect(w.overload).toBe(0);
    expect(w.nodes[0].hp).toBe(215);
    expect(w.events).toContainEqual({ type: 'explosion', x, y: 0, radius: 150 });
  });

  it('delays all kill rewards until detonation', () => {
    const w = sandbox();
    const v = enemy(w, 'bomber', 800, 0);
    damageVirus(w, v, 40);
    expect(v.hp).toBe(0);
    expect(v.dead).toBe(false);
    expect(w.kills).toBe(0);
    expect(w.combo).toBe(0);
    expect(w.bits).toHaveLength(0);
    expect(w.overload).toBe(0);
    advance(w, 41);
    expect(w.score).toBe(0);
    advance(w);
    expect(w.kills).toBe(1);
    expect(w.combo).toBe(1);
    expect(w.score).toBe(37);
    expect(w.bits[0].value).toBe(2);
    expect(w.overload).toBeCloseTo(0.05);
  });

  it('scales network and pulse damage while leaving virus damage unscaled', () => {
    const w = sandbox();
    startWave(w, 6);
    const n = w.nodes[1];
    const v = enemy(w, 'bomber', n.x, n.y, true);
    const other = enemy(w, 'boss_rootkit', n.x + 60, n.y);
    other.speed = 0;
    w.pulse.x = n.x;
    w.pulse.y = n.y;
    const hp = other.hp;
    lightFuse(w, v, false);
    v.timer = STEP;
    advance(w);
    const damage = 35 * 1.2 * 1.5;
    expect(n.hp).toBeCloseTo(n.maxHp - damage);
    expect(w.links[0].hp).toBeCloseTo(80 - damage);
    expect(w.pulse.hp).toBeCloseTo(100 - damage);
    expect(other.hp).toBeCloseTo(hp - 70);
  });

  it('chains fuses independently of iteration order without immediate secondary explosions', () => {
    for (const reverse of [false, true]) {
      const w = sandbox();
      const first = enemy(w, 'bomber', 700, 0);
      const second = enemy(w, 'bomber', 820, 0);
      second.speed = 0;
      if (reverse) w.viruses.reverse();
      damageVirus(w, first, 100);
      advance(w, 42);
      expect(first.dead).toBe(true);
      expect(second.state).toBe('fuse');
      expect(second.timer).toBe(BOMBER.fuse);
      expect(w.kills).toBe(1);
      advance(w, 41);
      expect(second.dead).toBe(false);
      advance(w);
      expect(second.dead).toBe(true);
      expect(w.events.filter(e => e.type === 'explosion')).toHaveLength(2);
    }
  });

  it('counts a zero-HP lit bomber as a survivor', () => {
    const w = sandbox();
    startWave(w, 5);
    w.wave.countdown = w.wave.remaining = 0;
    const b = enemy(w, 'bomber', 700, 0);
    damageVirus(w, b, 100);
    compact(w);
    checkWave(w);
    expect(w.wave.index).toBe(5);
    advance(w, 42);
    checkWave(w);
    expect(w.wave.index).toBe(6);
  });

  it('does not displace a lit bomber during separation or consume a projectile on it', () => {
    const w = sandbox();
    const b = enemy(w, 'bomber', 700, 0);
    lightFuse(w, b, false);
    const ally = enemy(w, 'crawler', 701, 0);
    ally.speed = 0;
    advance(w, 2);
    expect(b.x).toBe(700);
    expect(ally.x).toBe(701);
    ally.dead = true;
    rebuildGrid(w);
    fireShot(w, b, 0, 'pulse', 0, 8, 1, 10);
    advanceShots(w);
    expect(w.shots[0].dead).toBe(false);
  });
});

describe('Rootkit', () => {
  it('orbits, warns at 2.5 seconds and hijacks after another 1.2 seconds', () => {
    const w = sandbox();
    const boss = enemy(w, 'boss_rootkit', 520, 0);
    for (let i = 0; i < 149; i++) updateBoss(w, boss);
    expect(boss.telegraphTarget).toBe(-1);
    updateBoss(w, boss);
    const id = boss.telegraphTarget;
    expect(id).toBeGreaterThan(0);
    expect(Math.hypot(boss.x, boss.y)).toBeCloseTo(520);
    expect(Math.atan2(boss.y, boss.x)).toBeCloseTo(0.45);
    expect(w.events).toContainEqual(expect.objectContaining({
      type: 'telegraph', kind: 'boss_rootkit', duration: 1.2,
    }));
    for (let i = 0; i < 71; i++) updateBoss(w, boss);
    expect(w.nodes[id].hijacked).toBe(0);
    updateBoss(w, boss);
    expect(w.nodes[id].hijacked).toBe(16);
    expect(w.nodes[id].powered).toBe(false);
    expect(w.sim.deferred).toHaveLength(3);
    expect(w.sim.deferred.every(s => s.kind === 'crawler')).toBe(true);
    expect(w.events).toContainEqual({ type: 'node_hijacked', node: id });
  });

  it('fizzles when the selected node goes offline', () => {
    const w = sandbox();
    const boss = enemy(w, 'boss_rootkit', 520, 0);
    boss.timer = STEP;
    updateBoss(w, boss);
    const n = w.nodes[boss.telegraphTarget];
    offlineNode(w, n);
    for (let i = 0; i < 72; i++) updateBoss(w, boss);
    expect(n.hijacked).toBe(0);
    expect(boss.telegraphTarget).toBe(-1);
    expect(w.sim.deferred).toHaveLength(0);
  });

  it('respects both hijack caps and reverses orbit in phase one', () => {
    const w = sandbox();
    connect(w, 0, 3);
    connect(w, 0, 4);
    recomputePower(w);
    const boss = enemy(w, 'boss_rootkit', 520, 0);
    hijackNode(w, w.nodes[1]);
    hijackNode(w, w.nodes[2]);
    boss.timer = STEP;
    updateBoss(w, boss);
    expect(boss.telegraphTarget).toBe(-1);
    expect(boss.timer).toBe(6.5);
    boss.hp = boss.maxHp / 2;
    boss.timer = STEP;
    const before = boss.angle;
    updateBoss(w, boss);
    expect(boss.phase).toBe(1);
    expect(boss.angle).toBeLessThan(before);
    expect(boss.timer).toBe(5);
    expect(boss.telegraphTarget).toBeGreaterThan(0);
    for (let i = 0; i < 72; i++) updateBoss(w, boss);
    expect(w.nodes.filter(n => n.hijacked)).toHaveLength(3);
    boss.timer = STEP;
    updateBoss(w, boss);
    expect(boss.telegraphTarget).toBe(-1);
  });

  it('fires rings after the warning with the specified count, speed and life', () => {
    for (const phase of [0, 1]) {
      const w = sandbox();
      const boss = enemy(w, 'boss_rootkit', 520, 0);
      boss.hp = phase ? 500 : 1250;
      boss.timer = 100;
      boss.shotTimer = ROOTKIT.warning + STEP;
      updateBoss(w, boss);
      expect(boss.ringWarning).toBeGreaterThan(0);
      expect(w.shots).toHaveLength(0);
      for (let i = 0; i < 42; i++) updateBoss(w, boss);
      expect(w.shots).toHaveLength(phase ? 10 : 8);
      expect(boss.shotTimer).toBe(phase ? 4.5 : 5.5);
      for (const shot of w.shots) {
        expect(Math.hypot(shot.vx, shot.vy)).toBeCloseTo(190);
        expect(shot.life).toBe(4);
      }
    }
  });

  it('keeps links but removes power, firewall, downstream hops and tether', () => {
    const w = sandbox();
    connect(w, 1, 4);
    connect(w, 1, 2);
    recomputePower(w);
    const count = w.links.length;
    w.pulse.tether = 1;
    expect(w.sim.hops[4]).toBe(2);
    expect(w.firewalls).toHaveLength(1);
    expect(hijackNode(w, w.nodes[1])).toBe(true);
    expect(w.pulse.tether).toBe(-1);
    expect(w.links).toHaveLength(count);
    expect(w.sim.hops[1]).toBe(-1);
    expect(w.sim.hops[4]).toBe(-1);
    expect(w.firewalls).toHaveLength(0);
    expect(w.nodes[4].powered).toBe(false);
    expect(connect(w, 1, 3)).toBe(false);
    w.overload = 1;
    activateOverload(w);
    expect(w.shockwaves).toHaveLength(2);
    expect(w.shockwaves[1].delay).toBe(POWER.delay);
    reclaimNode(w, w.nodes[1], false);
    expect(w.sim.hops[4]).toBe(2);
    expect(w.firewalls).toHaveLength(1);
  });

  it('prevents bites and regeneration and frees the node after 16 seconds', () => {
    const w = sandbox();
    const n = w.nodes[1];
    n.hp = 50;
    w.sim.stats.repair = 12;
    hijackNode(w, n);
    const crawler = enemy(w, 'crawler', n.x, n.y);
    crawler.bite = 0;
    advance(w);
    expect(n.hp).toBe(50);
    regenerateNetwork(w);
    for (let i = 1; i < 959; i++) {
      w.sim.steps++;
      regenerateNetwork(w);
    }
    expect(n.hp).toBe(50);
    expect(n.hijacked).toBeGreaterThan(0);
    w.sim.steps++;
    regenerateNetwork(w);
    expect(n.hijacked).toBe(0);
    expect(n.powered).toBe(true);
    expect(w.events).toContainEqual({ type: 'node_reclaimed', node: 1, byPlayer: false });
    expect(w.shockwaves).toHaveLength(0);
  });

  it('aims at the pulse for half a second and fires every 1.7 seconds', () => {
    const w = sandbox();
    const n = w.nodes[1];
    hijackNode(w, n);
    w.pulse.x = n.x + 150;
    w.pulse.y = n.y;
    for (let i = 0; i < 72; i++) {
      w.sim.steps++;
      fireTurrets(w);
    }
    expect(w.sim.hostileAim[1]).toBe(0.5);
    expect(n.aim).toBeCloseTo(0);
    w.pulse.x = n.x;
    w.pulse.y = n.y + 150;
    for (let i = 0; i < 29; i++) {
      w.sim.steps++;
      fireTurrets(w);
    }
    expect(w.shots).toHaveLength(0);
    w.sim.steps++;
    fireTurrets(w);
    expect(w.shots).toHaveLength(1);
    expect(w.shots[0].vy).toBeCloseTo(230);
    expect(w.shots[0].owner).toBe('virus');
    for (let i = 0; i < 102; i++) {
      w.sim.steps++;
      fireTurrets(w);
    }
    expect(w.shots).toHaveLength(2);
  });

  it('falls back to the core when the pulse is out of range', () => {
    const w = sandbox();
    const n = w.nodes[1];
    hijackNode(w, n);
    w.pulse.alive = false;
    for (let i = 0; i < 102; i++) {
      w.sim.steps++;
      fireTurrets(w);
    }
    const shot = w.shots[0];
    expect(shot.vx * n.x + shot.vy * n.y).toBeLessThan(0);
    expect(shot.nodeDamage).toBe(5);
  });

  it('reclaims by touch, starts tether, shocks nearby enemies and deals remote feedback', () => {
    const w = sandbox();
    const n = w.nodes[1];
    const boss = enemy(w, 'boss_rootkit', 800, 0);
    const ally = enemy(w, 'splitter', n.x, n.y);
    hijackNode(w, n);
    w.pulse.x = n.x;
    w.pulse.y = n.y;
    updateTether(w);
    expect(n.hijacked).toBe(0);
    expect(n.powered).toBe(true);
    expect(w.pulse.tether).toBe(1);
    expect(boss.hp).toBe(1160);
    expect(w.shockwaves[0]).toMatchObject({
      x: n.x, y: n.y, maxRadius: 170, damage: 45, delay: 0,
    });
    rebuildGrid(w);
    advanceShockwaves(w);
    expect(ally.hp).toBe(15);
    expect(w.events).toContainEqual({ type: 'node_reclaimed', node: 1, byPlayer: true });
    updateTether(w);
    expect(boss.hp).toBe(1160);
  });

  it('frees every remaining node on death without extra feedback or shockwaves', () => {
    const w = sandbox();
    const boss = enemy(w, 'boss_rootkit', 700, 0);
    hijackNode(w, w.nodes[1]);
    hijackNode(w, w.nodes[2]);
    damageVirus(w, boss, 1250);
    expect(w.nodes.every(n => !n.hijacked)).toBe(true);
    expect(w.nodes[1].powered).toBe(true);
    expect(w.nodes[2].powered).toBe(true);
    expect(w.events.filter(e => e.type === 'node_reclaimed')).toHaveLength(2);
    expect(w.shockwaves).toHaveLength(0);
    expect(w.kills).toBe(1);
    expect(w.bits[0].value).toBe(25);
    expect(w.overload).toBeCloseTo(0.3);
  });

  it('takes half damage from powered links and overload', () => {
    const w = sandbox();
    const n = w.nodes[1];
    const boss = enemy(w, 'boss_rootkit', n.x * 0.6, n.y * 0.6);
    networkDamage(w);
    expect(boss.hp).toBe(1247);
    w.shockwaves.push({
      x: boss.x, y: boss.y, radius: 0, maxRadius: 260, damage: 60, delay: 0, hits: [],
    });
    rebuildGrid(w);
    advanceShockwaves(w);
    expect(boss.hp).toBe(1217);
  });
});

describe('campaign schedule', () => {
  it('selects both seeded wave-five bosses and always uses the counterpart in endless', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 64; seed++) {
      const w = sandbox(seed);
      const twin = sandbox(seed);
      startWave(w, 5);
      startWave(twin, 5);
      const first = w.sim.schedule[0].kind;
      expect(first).toBe(twin.sim.schedule[0].kind);
      seen.add(first);
      const opposite = first === 'boss_rootkit' ? 'boss_trojan' : 'boss_rootkit';
      for (const wave of [15, 25, 35]) {
        startWave(w, wave);
        expect(w.sim.schedule[0].kind).toBe(opposite);
      }
      startWave(w, 20);
      expect(w.sim.schedule[0].kind).toBe('boss_hydra');
    }
    expect(seen).toEqual(new Set(['boss_rootkit', 'boss_trojan']));
  });

  it('uses the replacement batches and spawn windows for waves six through nine', () => {
    const kinds: VirusKind[] = [
      'crawler', 'worm', 'shooter', 'tank', 'splitter', 'phantom', 'bomber', 'medic',
    ];
    const rows = [
      [[16, 0, 16], [5, 2, 14], [3, 5, 14], [2, 3, 11], [3, 2, 14], [5, 3, 14]],
      [[18, 0, 17], [5, 2, 15], [4, 4, 15], [3, 2, 13], [3, 2, 16], [3, 4, 12], [5, 3, 15]],
      [[20, 0, 18], [6, 2, 16], [5, 3, 16], [4, 2, 14], [4, 2, 16], [4, 3, 14], [4, 4, 16], [2, 5, 12]],
      [[21, 0, 18], [6, 2, 16], [5, 2, 17], [5, 1, 14], [5, 1, 17], [5, 2, 15], [5, 2, 17], [3, 4, 14]],
    ];
    const times = [[5, 12], [3, 9, 14], [3, 10, 16], [2, 7, 12, 17]];
    const w = sandbox();
    for (let i = 0; i < rows.length; i++) {
      startWave(w, 6 + i);
      for (let j = 0; j < kinds.length; j++) {
        const batch = w.sim.schedule.filter(s => s.kind === kinds[j]);
        const row = rows[i][j];
        expect(batch).toHaveLength(row?.[0] ?? 0);
        if (!row) continue;
        for (let k = 0; k < batch.length; k++) {
          expect(batch[k].time).toBeCloseTo(row[1] + (row[2] - row[1]) * k / (row[0] - 1));
        }
      }
      const swarm = w.sim.schedule.filter(s => s.kind === 'swarm');
      expect(swarm).toHaveLength(times[i].length * 8);
      for (const time of times[i]) expect(swarm.filter(s => s.time === time)).toHaveLength(8);
    }
  });
});

describe('daily rules', () => {
  it('swarm increases rounded group sizes and guarantees drops', () => {
    const w = daily('swarm');
    expect(w.sim.schedule.filter(s => s.kind === 'swarm')).toHaveLength(10);
    startWave(w, 6);
    expect(w.sim.schedule.filter(s => s.kind === 'swarm')).toHaveLength(26);
    const parent = enemy(w, 'splitter', 700, 0);
    summon(w, parent, 'swarm', 3, 20, 0.6);
    expect(w.sim.deferred).toHaveLength(5);
    for (let i = 0; i < 24; i++) damageVirus(w, enemy(w, 'swarm', 700, i), 100);
    expect(w.bits).toHaveLength(24);
    expect(w.bits.every(b => b.value === 1)).toBe(true);
  });

  it('glass changes pulse HP and shot damage through upgrades and respawn', () => {
    const w = daily('glass');
    expect(w.pulse.hp).toBe(60);
    expect(w.pulse.maxHp).toBe(60);
    expect(w.sim.stats.damage).toBe(16);
    w.upgrades.pulse_damage = 1;
    derive(w);
    expect(w.sim.stats.damage).toBeCloseTo(19.2);
    w.pulse.alive = false;
    w.pulse.hp = 0;
    w.pulse.respawn = STEP;
    movePulse(w, idle);
    expect(w.pulse.hp).toBe(60);
  });

  it('brittle changes initial and newly constructed links and stacks with upgrades', () => {
    const w = daily('brittle');
    expect(w.maxLinks).toBe(10);
    expect(w.links[0].maxHp).toBe(48);
    connect(w, 0, 3);
    expect(w.links[2].hp).toBe(48);
    w.upgrades.link_hp = 1;
    w.upgrades.link_capacity = 1;
    derive(w);
    expect(w.maxLinks).toBe(12);
    expect(w.links.every(l => l.hp === 72 && l.maxHp === 72)).toBe(true);
  });

  it('overclock increases virus speed and friendly turret rate', () => {
    const w = daily('overclock');
    for (const kind of Object.keys(VIRUSES) as VirusKind[]) {
      expect(enemy(w, kind, 700, 0).speed).toBeCloseTo(VIRUSES[kind].speed * 1.15);
    }
    expect(w.sim.stats.turretInterval).toBeCloseTo(0.8 / 1.25);
    w.upgrades.turret_rate = 1;
    derive(w);
    expect(w.sim.stats.turretInterval).toBeCloseTo(0.8 / 1.2 / 1.25);
  });

  it('blackout reduces range and lifetime and scales only kill charge', () => {
    const w = daily('blackout');
    expect(w.sim.stats.turretRange).toBe(225);
    expect(w.sim.stats.turretLife).toBeCloseTo(0.55 * 0.75);
    damageVirus(w, enemy(w, 'crawler', 700, 0), 100);
    expect(w.overload).toBeCloseTo(0.03 * 1.6);
    const before = w.overload;
    stepWorld(w, idle);
    expect(w.overload - before).toBeCloseTo(POWER.passive * STEP);
    w.upgrades.turret_range = 1;
    derive(w);
    expect(w.sim.stats.turretRange).toBeCloseTo(300 * 1.15 * 0.75);
  });
});

describe('mixed replay determinism', () => {
  it('produces identical JSON over 3000 random-input steps on five seeds', () => {
    const rules: MutatorId[] = ['swarm', 'glass', 'brittle', 'overclock', 'blackout'];
    const kinds = Object.keys(VIRUSES) as VirusKind[];
    for (let seed = 1; seed <= 5; seed++) {
      const a = createWorld(seed, rules[seed - 1]);
      const b = createWorld(seed, rules[seed - 1]);
      const rng = createRng(seed + 1009);
      for (const w of [a, b]) {
        startWave(w, 8);
        w.wave.countdown = 1e6;
        for (let i = 0; i < kinds.length; i++) {
          const angle = Math.PI * 2 * i / kinds.length;
          enemy(w, kinds[i], 650 * Math.cos(angle), 650 * Math.sin(angle));
        }
      }
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      for (let i = 0; i < 3000; i++) {
        const angle = range(rng, 0, Math.PI * 2);
        const magnitude = range(rng, 0, 1);
        const input = {
          moveX: Math.cos(angle) * magnitude,
          moveY: Math.sin(angle) * magnitude,
          dash: chance(rng, 0.025),
          overload: chance(rng, 0.02),
        };
        godStep(a, input);
        godStep(b, input);
        if (i % 100 === 0) expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      }
      expect(a.sim.steps).toBe(3000);
      expect(b.sim.steps).toBe(3000);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(JSON.parse(JSON.stringify(a))).toEqual(JSON.parse(JSON.stringify(b)));
    }
  }, 60000);
});
