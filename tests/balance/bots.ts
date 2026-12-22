import type { InputFrame, UpgradeId, World } from '../../src/core/types';
import { chooseUpgrade, createWorld, stepWorld, type MutatorId, type Recorder } from '../../src/core';
import { createRng, int, next, type Rng } from '../../src/core/rng';

export type Skill = 'idle' | 'average' | 'good';
export interface Outcome { won: boolean; wave: number; time: number; level: number; score: number; kills: number }

const PRIORITY: UpgradeId[] = ['multishot', 'chain_lightning', 'pulse_damage', 'rapid_fire', 'turret_rate', 'link_capacity', 'link_damage',
  'core_hp', 'shield_regen', 'overload_charge', 'pierce', 'firewall_burn', 'link_hp', 'turret_range', 'node_repair', 'dash_cooldown', 'magnet', 'pulse_speed', 'dash_shockwave'];

/** Plays by the rules a person would: only position, never hidden state. */
export function playRun(seed: number, skill: Skill, maxTime = 600, recorder?: Recorder, mutator: MutatorId | null = null): { outcome: Outcome; world: World } {
  const w = createWorld(seed, mutator);
  const rng = createRng(seed ^ 0x5eed);
  const input: InputFrame = { moveX: 0, moveY: 0, dash: false, overload: false };
  const think = skill === 'good' ? 8 : 24;
  for (let i = 0; w.time < maxTime && w.phase !== 'gameover' && w.phase !== 'victory'; i++) {
    if (w.phase === 'levelup') {
      const choice = pick(w, skill, rng);
      recorder?.choose(choice);
      chooseUpgrade(w, choice);
      w.events.length = 0;
      continue;
    }
    input.dash = input.overload = false;
    if (skill !== 'idle' && i % think === 0) steer(w, skill, rng, input);
    // The recorder rounds the frame in place; keep the bot's own intent for the next steps.
    if (recorder) stepWorld(w, recorder.frame({ ...input }));
    else stepWorld(w, input);
    w.events.length = 0;
  }
  return { world: w, outcome: { won: w.phase === 'victory', wave: w.wave.index, time: w.time, level: w.level, score: w.score, kills: w.kills } };
}

export function pick(w: World, skill: Skill, rng: Rng): number {
  if (skill !== 'good') return int(rng, w.offers.length);
  let best = 0;
  w.offers.forEach((o, i) => { if (PRIORITY.indexOf(o) < PRIORITY.indexOf(w.offers[best]!)) best = i; });
  return best;
}

export function steer(w: World, skill: Skill, rng: Rng, out: InputFrame): void {
  const p = w.pulse;
  let tx = 0, ty = 0;
  const hijacked = w.nodes.find((n) => n.hijacked > 0);
  const goal = hijacked && skill === 'good' ? hijacked.id : nextLink(w);
  if (goal >= 0) { tx = w.nodes[goal]!.x; ty = w.nodes[goal]!.y; }
  else {
    // Patrol between the core and the closest threat to it.
    let bd = Infinity;
    for (const v of w.viruses) {
      const d = v.x * v.x + v.y * v.y;
      if (d < bd) { bd = d; tx = v.x * 0.55; ty = v.y * 0.55; }
    }
    if (skill === 'good') {
      let bb = 260 * 260;
      for (const b of w.bits) {
        const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
        if (d < bb) { bb = d; tx = b.x; ty = b.y; }
      }
    }
  }
  let dx = tx - p.x, dy = ty - p.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const pull = d < 15 ? 0 : 1;
  dx = (dx / d) * pull; dy = (dy / d) * pull;

  const reach = skill === 'good' ? 130 : 70;
  let danger = 0;
  const flee = (x: number, y: number, r: number) => {
    const ex = p.x - x, ey = p.y - y, dist = Math.sqrt(ex * ex + ey * ey) || 1, gap = dist - r;
    if (gap < reach) { const f = (1 - gap / reach) * 1.8; dx += (ex / dist) * f; dy += (ey / dist) * f; danger = Math.max(danger, 1 - gap / reach); }
  };
  for (const v of w.viruses) if (v.spawning <= 0) flee(v.x, v.y, v.radius);
  for (const s of w.shots) if (s.owner === 'virus') flee(s.x, s.y, s.radius + 10);
  if (skill === 'average') { dx += (next(rng) - 0.5) * 0.8; dy += (next(rng) - 0.5) * 0.8; }

  const m = Math.sqrt(dx * dx + dy * dy);
  out.moveX = m > 1 ? dx / m : dx; out.moveY = m > 1 ? dy / m : dy;
  out.dash = p.dashCooldown <= 0 && danger > (skill === 'good' ? 0.6 : 0.85);
  out.overload = w.overload >= 1 && w.viruses.length >= (skill === 'good' ? 9 : 5);
}

/** Next node to touch in order to extend or repair the network, or -1. */
function nextLink(w: World): number {
  if (w.links.length >= w.maxLinks || !w.pulse.alive) return -1;
  const linked = (a: number, b: number) => w.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  const near = (a: number, b: number) => (w.nodes[a]!.x - w.nodes[b]!.x) ** 2 + (w.nodes[a]!.y - w.nodes[b]!.y) ** 2 <= w.linkRange ** 2;
  const usable = (n: number) => w.nodes[n]!.offline <= 0 && w.nodes[n]!.hijacked <= 0;
  const free = (a: number, b: number) => a !== b && usable(a) && usable(b) && !linked(a, b) && near(a, b);
  const d2 = (n: number) => (w.nodes[n]!.x - w.pulse.x) ** 2 + (w.nodes[n]!.y - w.pulse.y) ** 2;
  let best = -1, cost = Infinity;
  const t = w.pulse.tether;
  if (t >= 0 && w.nodes[t]!.powered) {
    for (let b = 0; b < w.nodes.length; b++) if (free(t, b)) { const c = d2(b) * (w.nodes[b]!.powered ? 1.6 : 1); if (c < cost) { cost = c; best = b; } }
    if (best >= 0) return best;
  }
  for (let a = 0; a < w.nodes.length; a++) {
    if (!w.nodes[a]!.powered || a === t) continue;
    for (let b = 0; b < w.nodes.length; b++) if (free(a, b)) { const c = d2(a) * (w.nodes[b]!.powered ? 1.6 : 1); if (c < cost) { cost = c; best = a; } }
  }
  return best;
}
