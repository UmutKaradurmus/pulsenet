import { atan2, square } from './math';
import { BONUS, ENEMY, FLASH_DECAY, isBoss, NET, ROOTKIT, STEP, tick } from './config';
import { distanceSq, inTriangle, leadAngle, segmentDistanceSq } from './geometry';
import type { Point } from './geometry';
import type { SimLink, SimVirus, SimWorld } from './state';
import type { Firewall, NetNode } from './types';
import { damageVirus } from './combat';
import { fireShot, nearestVirus } from './shots';

const queue = new Int32Array(1 + NET.innerCount + NET.outerCount);

function unavailable(n: NetNode): boolean {
  return n.offline > 0 || n.hijacked > 0;
}

export function linked(w: SimWorld, a: number, b: number): boolean {
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    if (!l.dead && ((l.a === a && l.b === b) || (l.a === b && l.b === a))) return true;
  }
  return false;
}

export function breakLink(w: SimWorld, link: SimLink, replaced = false): void {
  if (link.dead) return;
  link.dead = true;
  link.powered = false;
  const a = w.nodes[link.a];
  const b = w.nodes[link.b];
  w.events.push({
    type: 'link_broken', a: link.a, b: link.b,
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, replaced,
  });
  w.sim.powerDirty = true;
}

export function damageLink(w: SimWorld, link: SimLink, amount: number): void {
  if (link.dead) return;
  link.hp = Math.max(0, link.hp - amount);
  link.hitFlash = 1;
  if (!link.hp) {
    breakLink(w, link);
    recomputePower(w);
  }
}

export function connect(w: SimWorld, first: number, second: number): boolean {
  const a = Math.min(first, second);
  const b = Math.max(first, second);
  if (a === b || !w.nodes[a] || !w.nodes[b] ||
      unavailable(w.nodes[a]) || unavailable(w.nodes[b]) ||
      distanceSq(w.nodes[a], w.nodes[b]) > square(w.linkRange) || linked(w, a, b)) return false;
  let count = 0;
  let oldest: SimLink | undefined;
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    if (l.dead) continue;
    count++;
    if (!oldest || l.age > oldest.age || (l.age === oldest.age && l.id < oldest.id)) oldest = l;
  }
  if (count >= w.maxLinks && oldest) breakLink(w, oldest, true);
  const hp = w.sim.stats.linkHp;
  w.links.push({
    id: w.sim.nextId++, a, b, hp, maxHp: hp,
    powered: false, age: 0, hitFlash: 0, dead: false,
  });
  w.sim.powerDirty = true;
  w.events.push({ type: 'link_created', a, b });
  return true;
}

export function recomputePower(w: SimWorld): void {
  if (!w.sim.powerDirty) return;
  const { adjacency, hops } = w.sim;
  adjacency.fill(0);
  hops.fill(-1);
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    if (l.dead || unavailable(w.nodes[l.a]) || unavailable(w.nodes[l.b])) continue;
    adjacency[l.a] |= 1 << l.b;
    adjacency[l.b] |= 1 << l.a;
  }
  let head = 0;
  let tail = 1;
  queue[0] = 0;
  hops[0] = 0;
  while (head < tail) {
    const a = queue[head++];
    for (let b = 0; b < w.nodes.length; b++) {
      if (hops[b] < 0 && (adjacency[a] & (1 << b))) {
        hops[b] = hops[a] + 1;
        queue[tail++] = b;
      }
    }
  }
  for (let i = 0; i < w.nodes.length; i++) w.nodes[i].powered = hops[i] >= 0;
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    l.powered = !l.dead && hops[l.a] >= 0 && hops[l.b] >= 0;
  }
  const triangles: Firewall[] = [];
  for (let a = 0; a < w.nodes.length; a++) {
    if (hops[a] < 0) continue;
    for (let b = a + 1; b < w.nodes.length; b++) {
      if (!(adjacency[a] & (1 << b))) continue;
      const common = adjacency[a] & adjacency[b];
      for (let c = b + 1; c < w.nodes.length; c++) {
        if (!(common & (1 << c))) continue;
        let existing: Firewall | undefined;
        for (let i = 0; i < w.firewalls.length; i++) {
          const f = w.firewalls[i];
          if (f.a === a && f.b === b && f.c === c) {
            existing = f;
            break;
          }
        }
        if (!existing) w.events.push({ type: 'firewall_formed', a, b, c });
        triangles.push(existing ?? { a, b, c, age: 0 });
      }
    }
  }
  w.firewalls = triangles;
  w.sim.powerDirty = false;
}

export function snapTether(w: SimWorld): void {
  const p = w.pulse;
  if (p.tether >= 0) w.events.push({ type: 'tether_snap', x: p.x, y: p.y });
  p.tether = -1;
  p.tetherTarget = -1;
}

export function hijackNode(w: SimWorld, n: NetNode, scale = 1): boolean {
  if (n.isCore || unavailable(n) || !n.powered) return false;
  n.hijacked = ROOTKIT.duration;
  n.cooldown = ROOTKIT.turretInterval - ROOTKIT.turretWarning;
  w.sim.hostileAim[n.id] = 0;
  w.sim.hijackScale[n.id] = scale;
  w.sim.hijackStep[n.id] = w.sim.steps;
  if (w.pulse.tether === n.id) snapTether(w);
  if (w.pulse.tetherTarget === n.id) w.pulse.tetherTarget = -1;
  w.events.push({ type: 'node_hijacked', node: n.id });
  w.sim.powerDirty = true;
  recomputePower(w);
  return true;
}

export function reclaimNode(w: SimWorld, n: NetNode, byPlayer: boolean): void {
  if (!n.hijacked) return;
  n.hijacked = 0;
  n.cooldown = 0;
  w.sim.hostileAim[n.id] = 0;
  w.sim.hijackScale[n.id] = 1;
  w.sim.hijackStep[n.id] = -1;
  w.events.push({ type: 'node_reclaimed', node: n.id, byPlayer });
  w.sim.powerDirty = true;
  recomputePower(w);
  if (!byPlayer) return;
  w.shockwaves.push({
    x: n.x, y: n.y, radius: 0, maxRadius: ROOTKIT.reclaimRadius,
    damage: ROOTKIT.reclaimDamage, delay: 0, hits: [],
  });
  for (let i = 0; i < w.viruses.length; i++) {
    const v = w.viruses[i];
    if (v.kind === 'boss_rootkit' && !v.dead) damageVirus(w, v, ROOTKIT.feedback);
  }
}

export function updateTether(w: SimWorld): void {
  const p = w.pulse;
  if (!p.alive) return;
  const from = w.nodes[p.tether];
  if (from && (unavailable(from) || distanceSq(p, from) > square(w.linkRange))) snapTether(w);
  let touch = -1;
  let nearest = Infinity;
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (n.offline || i === p.tether) continue;
    const d = distanceSq(p, n);
    if (d < square(n.radius + NET.touch) && d < nearest) {
      nearest = d;
      touch = i;
    }
  }
  if (touch >= 0) {
    const n = w.nodes[touch];
    if (n.hijacked) reclaimNode(w, n, true);
    if (p.tether >= 0) connect(w, p.tether, touch);
    p.tether = touch;
    w.events.push({ type: 'tether_start', node: touch });
  }
  p.tetherTarget = -1;
  if (p.tether < 0) return;
  nearest = square(NET.hint);
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (unavailable(n) || i === p.tether) continue;
    const d = distanceSq(p, n);
    if (d <= nearest && distanceSq(n, w.nodes[p.tether]) <= square(w.linkRange) &&
        !linked(w, p.tether, i)) {
      nearest = d;
      p.tetherTarget = i;
    }
  }
}

export function offlineNode(w: SimWorld, node: NetNode): void {
  if (node.isCore || node.offline) return;
  node.hp = 0;
  node.offline = w.sim.stats.reboot;
  if (node.hijacked) reclaimNode(w, node, false);
  node.powered = false;
  if (w.pulse.tether === node.id) snapTether(w);
  if (w.pulse.tetherTarget === node.id) w.pulse.tetherTarget = -1;
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    if (l.a === node.id || l.b === node.id) breakLink(w, l);
  }
  w.events.push({ type: 'node_offline', node: node.id });
  w.sim.powerDirty = true;
  recomputePower(w);
}

export function damageNode(w: SimWorld, node: NetNode, amount: number): void {
  if (node.offline || amount <= 0 || node.hp <= 0) return;
  node.hitFlash = 1;
  if (node.isCore) {
    w.sim.shieldDelay = BONUS.shieldDelay;
    const absorbed = Math.min(w.shield, amount);
    w.shield -= absorbed;
    amount -= absorbed;
    w.events.push({ type: 'core_hit', amount });
  } else {
    w.sim.nodeDelay[node.id] = NET.regenDelay;
  }
  node.hp = Math.max(0, node.hp - amount);
  if (!node.hp && !node.isCore) offlineNode(w, node);
}

export function insideFirewall(w: SimWorld, p: Point): boolean {
  for (let i = 0; i < w.firewalls.length; i++) {
    const f = w.firewalls[i];
    if (inTriangle(p, w.nodes[f.a], w.nodes[f.b], w.nodes[f.c])) return true;
  }
  return false;
}

export function touchesLink(w: SimWorld, v: SimVirus, link: SimLink): boolean {
  return !link.dead && segmentDistanceSq(v, w.nodes[link.a], w.nodes[link.b]) <
    square(v.radius + NET.linkWidth);
}

export function networkDamage(w: SimWorld): void {
  for (let i = 0; i < w.viruses.length; i++) {
    const v = w.viruses[i];
    if (v.dead || v.spawning || v.state === 'fuse') continue;
    const resistance = isBoss(v.kind) ? NET.bossResistance : 1;
    if (!v.zap) {
      for (let j = 0; j < w.links.length; j++) {
        const l = w.links[j];
        if (!l.powered || !touchesLink(w, v, l)) continue;
        const factor = v.kind === 'worm' ? NET.wormResistance : resistance;
        damageVirus(w, v, w.sim.stats.zap * factor);
        w.events.push({ type: 'link_zap', x: v.x, y: v.y });
        v.zap = NET.zapInterval;
        if (v.dead || (v.kind === 'bomber' && v.hp <= 0)) break;
      }
    }
    if (!v.dead && insideFirewall(w, v)) {
      damageVirus(w, v, w.sim.stats.burn * resistance * STEP, false, true);
    }
  }
}

function hostileTarget(w: SimWorld, n: NetNode): Point | undefined {
  const range = square(ROOTKIT.turretRange);
  if (w.pulse.alive && distanceSq(w.pulse, n) <= range) return w.pulse;
  let best = range;
  let target: NetNode | undefined;
  for (let i = 0; i < w.nodes.length; i++) {
    const other = w.nodes[i];
    if (!other.powered || other.hijacked || other.offline || other === n) continue;
    const d = distanceSq(n, other);
    if (d <= best && (!target || d < best)) {
      best = d;
      target = other;
    }
  }
  return target;
}

function hostileTurret(w: SimWorld, n: NetNode): void {
  const s = w.sim;
  if (s.hijackStep[n.id] === s.steps) return;
  const target = hostileTarget(w, n);
  n.cooldown = tick(n.cooldown);
  if (!target) {
    s.hostileAim[n.id] = 0;
    // A cooldown of 0 means "aiming" to the renderer.
    n.cooldown = Math.max(n.cooldown, STEP);
    return;
  }
  n.aim = atan2(target.y - n.y, target.x - n.x);
  if (n.cooldown) return;
  if (!s.hostileAim[n.id]) {
    s.hostileAim[n.id] = ROOTKIT.turretWarning;
    w.events.push({
      type: 'telegraph', kind: 'boss_rootkit', x: n.x, y: n.y,
      duration: ROOTKIT.turretWarning,
    });
    return;
  }
  s.hostileAim[n.id] = tick(s.hostileAim[n.id]);
  if (s.hostileAim[n.id]) return;
  const scale = s.hijackScale[n.id];
  fireShot(w, n, n.aim, 'virus', ROOTKIT.turretSpeed, ENEMY.shotRadius,
    ENEMY.shotLife, ENEMY.shotPulse * scale, 0, false, ENEMY.shotNode * scale);
  n.cooldown = ROOTKIT.turretInterval - ROOTKIT.turretWarning;
}

export function fireTurrets(w: SimWorld): void {
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (n.hijacked) {
      hostileTurret(w, n);
      continue;
    }
    n.cooldown = tick(n.cooldown);
    if (!n.powered || n.cooldown || n.hp <= 0) continue;
    const target = nearestVirus(w, n, w.sim.stats.turretRange);
    if (!target) continue;
    n.aim = leadAngle(n, target, NET.turretSpeed);
    fireShot(w, n, n.aim, 'turret', NET.turretSpeed, NET.turretRadius,
      w.sim.stats.turretLife, NET.turretDamage);
    n.cooldown = w.sim.stats.turretInterval;
  }
}

export function regenerateNetwork(w: SimWorld): void {
  const s = w.sim;
  s.shieldDelay = tick(s.shieldDelay);
  if (!s.shieldDelay) w.shield = Math.min(w.maxShield, w.shield + s.stats.shieldRate * STEP);
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    n.hitFlash = Math.max(0, n.hitFlash - FLASH_DECAY);
    if (n.isCore) continue;
    if (n.hijacked) {
      if (s.hijackStep[i] !== s.steps) {
        const remaining = tick(n.hijacked);
        if (!remaining) reclaimNode(w, n, false);
        else n.hijacked = remaining;
      }
      continue;
    }
    if (n.offline > 0) {
      n.offline = tick(n.offline);
      if (!n.offline) {
        n.hp = n.maxHp;
        w.events.push({ type: 'node_online', node: i });
        s.powerDirty = true;
      }
      continue;
    }
    s.nodeDelay[i] = tick(s.nodeDelay[i]);
    const rate = s.stats.repair + (s.nodeDelay[i] ? 0 : NET.regen);
    n.hp = Math.min(n.maxHp, n.hp + rate * STEP);
  }
  for (let i = 0; i < w.links.length; i++) {
    w.links[i].age += STEP;
    w.links[i].hitFlash = Math.max(0, w.links[i].hitFlash - FLASH_DECAY);
  }
  for (let i = 0; i < w.firewalls.length; i++) w.firewalls[i].age += STEP;
  recomputePower(w);
}
