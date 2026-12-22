import { BOMBER, ENEMY, HYDRA, LOOT, PLAYER, ROOTKIT, TAU, TROJAN } from '../core/config';
import type { Virus, VirusKind, World } from '../core/types';
import { Batch, Shape } from './batch';
import { AMBER, CYAN, FIRE, PINK, RED, VIRUS_COLOUR, WHITE } from './palette';
import type { Trails } from './trails';

const SHAPES: Record<VirusKind, Shape> = {
  crawler: Shape.Crawler,
  swarm: Shape.Swarm,
  worm: Shape.Worm,
  tank: Shape.Tank,
  shooter: Shape.Shooter,
  splitter: Shape.Splitter,
  phantom: Shape.Phantom,
  medic: Shape.Medic,
  bomber: Shape.Bomber,
  boss_trojan: Shape.Trojan,
  boss_hydra: Shape.Hydra,
  boss_rootkit: Shape.Rootkit,
};

function armAngle(virus: Virus): number {
  if (virus.telegraph > 0 && virus.telegraphTarget < 0) return virus.telegraphAngle;
  return 'rotation' in virus && typeof virus.rotation === 'number'
    ? virus.rotation : virus.angle;
}

function lanes(
  batch: Batch, v: Virus, angle: number, count: number, length: number, progress: number,
): void {
  for (let i = 0; i < count; i++) {
    const direction = angle + TAU * i / count;
    batch.line(
      Shape.Warning, v.x, v.y,
      v.x + Math.cos(direction) * length, v.y + Math.sin(direction) * length,
      1.1 + progress * 0.6, PINK, 0.8, 0.2, progress,
    );
  }
}

export function drawTelegraphs(batch: Batch, world: World, time: number, scale: number): void {
  for (const virus of world.viruses) {
    const radius = virus.radius * scale;
    if (virus.spawning > 0) {
      const f = Math.min(1, virus.spawning / ENEMY.spawn);
      const r = radius * (1.12 + f * 0.78);
      batch.push(
        Shape.Portal, virus.x, virus.y, r, r, VIRUS_COLOUR[virus.kind],
        time * 0.55, 0.5 + f * 0.5, 0.3, 1,
      );
      continue;
    }
    const progress = virus.telegraph;
    if (progress <= 0 && virus.telegraphTarget < 0) continue;
    const a = virus.telegraphAngle;
    if (virus.kind === 'bomber') {
      batch.push(Shape.Danger, virus.x, virus.y, BOMBER.radius, BOMBER.radius,
        FIRE, 0, 1, 0.45, 1, progress);
      continue;
    }
    if (virus.kind === 'boss_trojan') {
      const length = TROJAN.length;
      batch.line(
        Shape.Lane, virus.x, virus.y,
        virus.x + Math.cos(a) * length, virus.y + Math.sin(a) * length,
        TROJAN.width * 0.5, RED, 0.9, 0.2, progress,
      );
      continue;
    }
    if ((virus.kind === 'boss_hydra' || virus.kind === 'boss_rootkit') &&
        virus.telegraphTarget >= 0) {
      const target = world.nodes[virus.telegraphTarget];
      if (target) {
        batch.line(
          Shape.Thread, virus.x, virus.y, target.x, target.y,
          1.5 + progress * 2.5, PINK, 0.3 + progress * 0.7, 0.36,
        );
        const r = target.radius * scale + 8 + (1 - progress) * 39;
        batch.push(Shape.Bracket, target.x, target.y, r, r, PINK, time * 0.62, 1, 0.38, 1);
      }
    }
    if (virus.kind === 'boss_rootkit') {
      const ring = 'ringWarning' in virus && typeof virus.ringWarning === 'number'
        ? virus.ringWarning : virus.telegraphTarget < 0 ? progress : 0;
      if (ring > 0) {
        lanes(batch, virus, armAngle(virus), ROOTKIT.shots[virus.phase],
          ROOTKIT.speed * ROOTKIT.life, ring);
      }
    } else if (virus.kind === 'boss_hydra' && virus.telegraphTarget < 0) {
      lanes(batch, virus, a, HYDRA.arms[virus.phase], HYDRA.speed * HYDRA.life, progress);
    } else if (virus.kind === 'shooter') {
      lanes(batch, virus, a, 1, ENEMY.shotSpeed * ENEMY.shotLife, progress);
    }
  }
}

export function drawBits(batch: Batch, world: World, time: number, offset: number, scale: number): void {
  for (const bit of world.bits) {
    const r = (7.5 + Math.min(3, bit.value)) * scale;
    const alpha = bit.life < LOOT.blink && bit.life > 0
      ? 0.65 + 0.35 * Math.sin(time * 13 + bit.id) : 1;
    batch.push(
      Shape.Bit, bit.x + bit.vx * offset, bit.y + bit.vy * offset,
      r, r, AMBER, time * 0.7 + bit.id, alpha, 0.36, 0, 0, 0, 0, bit.id,
    );
  }
}

export function drawViruses(
  batch: Batch, world: World, time: number, offset: number, scale: number,
): void {
  for (const virus of world.viruses) {
    const shape = SHAPES[virus.kind];
    if (shape === undefined) continue;
    const moving = virus.spawning <= 0 && (virus.vx !== 0 || virus.vy !== 0);
    const extrapolation = moving ? offset : 0;
    const x = virus.x + virus.vx * extrapolation;
    const y = virus.y + virus.vy * extrapolation;
    const r = virus.radius * scale * (1 + virus.hitFlash * 0.08);
    const hp = Math.max(0, virus.hp / Math.max(1, virus.maxHp));
    const tint = VIRUS_COLOUR[virus.kind];
    const spawn = Math.min(1, virus.spawning / ENEMY.spawn);
    const alpha = 1 - spawn;
    if (alpha <= 0) continue;
    const hydra = virus.kind === 'boss_hydra';
    const trojan = virus.kind === 'boss_trojan';
    const stunned = trojan && 'state' in virus && virus.state === 'stun';
    const charging = trojan && Math.hypot(virus.vx, virus.vy) > TROJAN.speed * 0.8;
    const angle = hydra ? armAngle(virus)
      : virus.kind === 'shooter' && virus.telegraph > 0 ? virus.telegraphAngle
      : virus.kind === 'medic' || virus.kind === 'boss_rootkit' ? 0
      : virus.angle + (stunned ? 0.31 : 0);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    if (virus.phased) {
      const opacity = 0.19 + 0.07 * Math.sin(time * TAU * 1.65 + virus.id);
      batch.push(Shape.Phantom, x, y, r, r, tint, angle, alpha * opacity,
        0, 1, hp, -1, 0, virus.id);
      continue;
    }
    if (virus.kind === 'worm') {
      for (let i = 5; i > 0; i--) {
        const distance = r * i * 0.69;
        const sway = Math.sin(time * 6.5 - i * 0.7 + virus.id) * r * i * 0.092;
        const s = r * (0.7 - i * 0.072);
        batch.push(
          Shape.Segment, x - dx * distance - dy * sway, y - dy * distance + dx * sway,
          s, s, tint, angle, alpha * (1 - i * 0.079), 0.19, 0, hp,
        );
      }
    } else if (virus.kind === 'swarm' || charging) {
      const length = r * (charging ? 2.1 : 1.6);
      batch.line(
        Shape.Thread, x - dx * length, y - dy * length, x, y,
        r * (charging ? 0.24 : 0.12), tint, alpha * 0.39, 0.3,
      );
    }
    const seed = hydra ? HYDRA.arms[virus.phase] ?? 3
      : virus.elite ? -Math.max(1, virus.id) : virus.id;
    batch.push(
      shape, x, y, r, r, tint, angle,
      alpha * (stunned ? 0.48 : 1), virus.elite ? 0.48 : 0.26,
      0, hp, virus.telegraph, virus.hitFlash, seed,
    );
    if (virus.elite) {
      batch.push(Shape.Elite, x, y, r + 10, r + 10, WHITE, 0, alpha, 0.3, 1);
    }
    if (spawn > 0) {
      const scanY = y + (0.5 - spawn) * r * 2;
      const half = Math.sqrt(Math.max(0, r * r - (scanY - y) * (scanY - y)));
      batch.line(Shape.Thread, x - half, scanY, x + half, scanY, 1.4, WHITE, 0.78, 0.27);
    }
    if (hp < 0.35 && virus.spawning <= 0) {
      const f = (time * 2.3 + virus.id * 0.381) % 1;
      const a = virus.id * 2.399 + Math.floor(time * 2.3 + virus.id * 0.381);
      const distance = r * (0.79 + f * 0.59);
      batch.push(
        Shape.Spark, x + Math.cos(a) * distance, y + Math.sin(a) * distance,
        5.5, 1.25, AMBER, a, 1 - f, 0.26, 1,
      );
    }
  }
}

export function drawShots(batch: Batch, world: World, offset: number, scale: number): void {
  for (const shot of world.shots) {
    const x = shot.x + shot.vx * offset;
    const y = shot.y + shot.vy * offset;
    const r = shot.radius * scale;
    if (shot.owner === 'virus') {
      batch.push(Shape.Orb, x, y, r, r, PINK, 0, 1, 0.49, 0, 0, 0, 0, shot.id);
    } else {
      const turret = shot.owner === 'turret';
      batch.push(
        Shape.Bolt, x, y, r * (turret ? 1.31 : 1.95), r * 0.55,
        turret ? AMBER : CYAN, Math.atan2(shot.vy, shot.vx), 1, 0.38, 1,
      );
    }
  }
}

export function drawPulse(
  batch: Batch, world: World, trails: Trails, time: number,
  offset: number, dt: number, scale: number,
): void {
  const p = world.pulse;
  if (!p.alive) {
    trails.clear();
    return;
  }
  const x = p.x + p.vx * offset;
  const y = p.y + p.vy * offset;
  const speed = Math.min(1, Math.hypot(p.vx, p.vy) / (PLAYER.acceleration / PLAYER.drag));
  const dash = p.dashTime > 0;
  const r = PLAYER.radius * scale * 1.3;
  trails.sample(x, y, dt);
  trails.draw(batch, scale, dash);
  if (dash) {
    for (let i = 5; i > 0; i--) {
      batch.push(
        Shape.Pulse, x - p.vx * i * 0.018, y - p.vy * i * 0.018,
        r * 1.8, r, CYAN, p.angle, (6 - i) * 0.045, 0.3, 1, speed,
      );
    }
  }
  batch.push(Shape.Smoke, x, y, r * 2.6, r * 2.6, CYAN, 0, 0.2, 0, 1);
  batch.push(Shape.Pulse, x, y, r * (dash ? 1.8 : 1), r, CYAN, p.angle, 1, 0.55, 0, speed);
  const ready = 1 - Math.min(1, p.dashCooldown / Math.max(0.001, p.dashCooldownMax));
  batch.push(Shape.Ready, x, y, r + 10, r + 10, CYAN, 0, 0.9, 0.2, 1, ready);
  if (p.invuln > 0) {
    const shell = r + 15;
    batch.push(
      Shape.Shell, x, y, shell, shell, CYAN, time * 0.4,
      0.48 + 0.27 * Math.sin(time * TAU * 2.4), 0.25, 1,
    );
  }
}
