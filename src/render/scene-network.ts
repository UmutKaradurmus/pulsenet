import type { NetNode, World } from '../core/types';
import { BONUS, DAILY, NET, ROOTKIT } from '../core/config';
import { Batch, Shape } from './batch';
import { AMBER, BLUE, CYAN, DIM, PINK, RED, VIOLET } from './palette';

function firewall(
  batch: Batch, a: NetNode, b: NetNode, c: NetNode, age: number,
): void {
  const ab = Math.hypot(b.x - a.x, b.y - a.y);
  const bc = Math.hypot(c.x - b.x, c.y - b.y);
  const ca = Math.hypot(a.x - c.x, a.y - c.y);
  if (bc > ab && bc >= ca) {
    const previous = a;
    a = b;
    b = c;
    c = previous;
  } else if (ca > ab) {
    const previous = b;
    b = a;
    a = c;
    c = previous;
  }
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return;
  dx /= length;
  dy /= length;
  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5;
  let altitude = (c.y - my) * dx - (c.x - mx) * dy;
  if (altitude < 0) {
    dx = -dx;
    dy = -dy;
    altitude = -altitude;
  }
  const top = (c.x - mx) * dx + (c.y - my) * dy;
  batch.push(
    Shape.Firewall, mx - dy * altitude * 0.5, my + dx * altitude * 0.5,
    length * 0.5, altitude * 0.5, VIOLET, Math.atan2(dy, dx),
    1, 0, 1, top, Math.min(1, age / 0.4),
  );
}

export function drawNetwork(
  batch: Batch, world: World, time: number, offset: number, scale: number, steady: boolean,
): void {
  const nodes = world.nodes;
  for (const f of world.firewalls) {
    firewall(batch, nodes[f.a], nodes[f.b], nodes[f.c], f.age);
  }
  for (const link of world.links) {
    let a = nodes[link.a];
    let b = nodes[link.b];
    if (a.x * a.x + a.y * a.y > b.x * b.x + b.y * b.y) {
      const swap = a;
      a = b;
      b = swap;
    }
    const hp = link.hp / Math.max(1, link.maxHp);
    const progress = Math.min(1, link.age / 0.25);
    const start = nodes[link.a];
    const end = nodes[link.b];
    const x = start.x + (end.x - start.x) * progress;
    const y = start.y + (end.y - start.y) * progress;
    const ax = a === start ? start.x : x;
    const ay = a === start ? start.y : y;
    const bx = a === start ? x : start.x;
    const by = a === start ? y : start.y;
    let flare = link.hitFlash;
    for (const wave of world.shockwaves) {
      if (wave.delay > 0) continue;
      const dx = bx - ax;
      const dy = by - ay;
      const projection = Math.min(1, Math.max(0,
        ((wave.x - ax) * dx + (wave.y - ay) * dy) / Math.max(1, dx * dx + dy * dy),
      ));
      const nearest = Math.hypot(ax + dx * projection - wave.x, ay + dy * projection - wave.y);
      const farthest = Math.max(
        Math.hypot(ax - wave.x, ay - wave.y), Math.hypot(bx - wave.x, by - wave.y),
      );
      if (wave.radius >= nearest - 8 && wave.radius <= farthest + 8) flare = 1;
    }
    const tint = !link.powered ? DIM : hp < 0.3 ? RED : hp < 0.6 ? AMBER : CYAN;
    batch.line(
      Shape.Link, ax, ay, bx, by, link.powered ? 1.8 + flare : 0.95,
      tint, link.powered ? 1 : 0.58, link.powered ? 0.33 : 0.08,
      link.powered ? 1 : 0, hp, flare, link.id,
    );
  }

  const pulse = world.pulse;
  if (!pulse.alive || pulse.tether < 0) return;
  const anchor = nodes[pulse.tether];
  if (!anchor || anchor.hijacked) return;
  const px = pulse.x + pulse.vx * offset;
  const py = pulse.y + pulse.vy * offset;
  const tension = Math.min(1, Math.hypot(px - anchor.x, py - anchor.y) / world.linkRange);
  const target = nodes[pulse.tetherTarget];
  const taut = !target && tension > 0.8;
  const tint = target ? CYAN : taut ? AMBER : DIM;
  const cx = (anchor.x + px) * 0.5 - pulse.vx * 0.085;
  const cy = (anchor.y + py) * 0.5 - pulse.vy * 0.085 + (1 - tension) * 25;
  let x = anchor.x;
  let y = anchor.y;
  for (let i = 1; i <= 12; i++) {
    const f = i / 12;
    const g = 1 - f;
    const jitter = taut && !steady ? Math.sin(f * Math.PI) * Math.sin(time * 32 + i * 2.3) * 4 : 0;
    const nx = g * g * anchor.x + 2 * g * f * cx + f * f * px + jitter;
    const ny = g * g * anchor.y + 2 * g * f * cy + f * f * py - jitter;
    batch.line(
      Shape.Thread, x, y, nx, ny, target ? 2.1 : 1.15, tint,
      (target ? 0.85 : 0.48) + tension * 0.15, target ? 0.31 : 0.13,
    );
    x = nx;
    y = ny;
  }
  if (target && !target.hijacked) {
    batch.line(Shape.Preview, px, py, target.x, target.y, 1.6, CYAN, 0.83, 0.16);
    const radius = target.radius * scale + 15 + Math.sin(time * 5) * 3;
    batch.push(Shape.Bracket, target.x, target.y, radius, radius, CYAN, time * 0.3, 0.92, 0.2, 1);
  }
}

export function drawNodes(batch: Batch, world: World, scale: number): void {
  for (const node of world.nodes) {
    if (node.isCore) continue;
    const r = node.radius * scale * (1 + node.hitFlash * 0.08);
    const offline = node.offline > 0;
    const hijacked = node.hijacked > 0;
    const reboot = NET.reboot - BONUS.reboot * (world.upgrades.node_repair ?? 0);
    const fraction = hijacked ? node.hijacked / ROOTKIT.duration :
      offline ? 1 - node.offline / reboot : node.hp / node.maxHp;
    const state = hijacked ? 2 : offline ? -1 : node.powered ? 1 : 0;
    const tint = hijacked ? PINK : offline ? RED : node.powered ? CYAN : BLUE;
    batch.push(
      Shape.Node, node.x, node.y, r, r, tint,
      0, 1, hijacked ? 0.48 : 0.27, 0, state, Math.max(0, fraction), node.hitFlash, node.id,
    );
    if (hijacked) {
      const pulse = 0.5 + 0.5 * Math.sin(world.time * 5.2);
      const bracket = r + 16 + pulse * 9;
      batch.push(Shape.Bracket, node.x, node.y, bracket, bracket, PINK,
        -world.time * 0.38, 0.55 + pulse * 0.45, 0.4, 1);
      if (!node.cooldown) {
        const length = ROOTKIT.turretRange;
        batch.line(Shape.Warning, node.x, node.y,
          node.x + Math.cos(node.aim) * length, node.y + Math.sin(node.aim) * length,
          1.6, PINK, 0.85, 0.3, 1);
      }
    }
    if (state === 1 || hijacked) {
      const interval = hijacked ? ROOTKIT.turretInterval : NET.turretInterval /
        (1 + BONUS.turretRate * (world.upgrades.turret_rate ?? 0)) /
        (world.mutator === 'overclock' ? DAILY.overclockRate : 1);
      const recoil = Math.max(0, (node.cooldown / interval - 0.75) * 4);
      const reach = r * (0.89 - recoil * 0.15);
      batch.push(
        Shape.Barrel, node.x + Math.cos(node.aim) * reach,
        node.y + Math.sin(node.aim) * reach, r * 0.33, r * 0.12,
        hijacked ? PINK : CYAN, node.aim, 1, 0.2,
      );
    }
  }
  const core = world.nodes[0];
  if (!core) return;
  const r = core.radius * (1 + core.hitFlash * 0.08);
  batch.push(
    Shape.Core, core.x, core.y, r, r, AMBER, 0, 1, 0.44, 0,
    core.hp / core.maxHp, 0, core.hitFlash,
  );
  if (world.shield > 0 && world.maxShield > 0) {
    batch.push(
      Shape.Shell, core.x, core.y, r + 22, r + 22, CYAN,
      0, world.shield / world.maxShield, 0.28, 1,
    );
  }
}

export function drawWaves(batch: Batch, world: World): void {
  for (const wave of world.shockwaves) {
    if (wave.delay > 0 || wave.radius <= 0) continue;
    const alpha = Math.min(1, (1 - wave.radius / Math.max(1, wave.maxRadius)) * 3);
    batch.push(Shape.Wave, wave.x, wave.y, wave.radius, wave.radius, CYAN, 0, alpha, 0.4, 1);
  }
}
