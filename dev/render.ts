import { createWorld } from '../src/core';
import { BOMBER, MEDIC, ROOTKIT, VIRUSES } from '../src/core/config';
import type { Quality } from '../src/contracts';
import type { Virus, VirusKind, World } from '../src/core/types';
import { createRenderer } from '../src/render';

function element<T extends HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error(`Missing gallery control ${id}`);
  return value as T;
}

const canvas = element<HTMLCanvasElement>('arena');
const motion = element<HTMLInputElement>('motion');
const target = element<HTMLInputElement>('target');
const idle = element<HTMLInputElement>('idle');
const freeze = element<HTMLInputElement>('freeze');
const quality = element<HTMLSelectElement>('quality');
const panel = element<HTMLElement>('panel');
const stats = element<HTMLOutputElement>('stats');
const renderer = createRenderer(canvas, { reducedMotion: false });
const world: World = createWorld(7303);
world.events.length = 0;
world.links.length = 0;
world.viruses.length = 0;
world.shots.length = 0;
world.bits.length = 0;
world.firewalls.length = 0;
world.shield = 30;
world.maxShield = 40;

const positions = [
  [0, 0], [-260, -150], [60, -295], [295, 65], [-45, 295],
  [-530, 0], [-360, -410], [210, -500], [535, -55], [290, 455],
];

for (const node of world.nodes) {
  const [x, y] = positions[node.id];
  node.x = x;
  node.y = y;
  node.powered = node.id <= 4 || node.id === 7;
  node.aim = node.id * 1.83;
  node.hp = node.maxHp * (node.id === 3 ? 0.24 : node.id === 0 ? 0.72 : 0.91);
}
world.nodes[5].offline = 6;
world.nodes[5].hp = 0;
world.nodes[8].hijacked = 12;

function link(a: number, b: number, hp: number, powered = true): void {
  world.links.push({
    id: world.links.length + 1, a, b, hp, maxHp: 80,
    powered, age: 1, hitFlash: 0,
  });
}

link(0, 1, 80);
link(0, 2, 80);
link(1, 2, 80);
link(0, 3, 17);
link(0, 4, 45);
link(2, 7, 80);
link(6, 1, 72, false);
link(8, 9, 60, false);
link(3, 8, 80, false);
world.firewalls.push({ a: 0, b: 1, c: 2, age: 1 });

Object.assign(world.pulse, {
  x: 218, y: 220, vx: 180, vy: -125, angle: -0.6,
  tether: 4, tetherTarget: 3, alive: true, invuln: 1,
  dashCooldown: 0, dashCooldownMax: 2.2,
});

function virus(kind: VirusKind, x: number, y: number, extra: Partial<Virus> = {}): Virus {
  const spec = VIRUSES[kind];
  const angle = Math.atan2(-y, -x);
  const v: Virus = {
    id: world.viruses.length + 1, kind, elite: false, phased: false,
    x, y, vx: 0, vy: 0, angle, radius: spec.radius,
    hp: spec.hp, maxHp: spec.hp, spawning: 0, hitFlash: 0,
    telegraph: 0, telegraphAngle: angle, telegraphTarget: -1, phase: 0, age: 2,
    ...extra,
  };
  world.viruses.push(v);
  return v;
}

virus('crawler', -410, 175);
virus('crawler', -300, 225, { elite: true, radius: 24 });
virus('crawler', -230, 345, { hp: 5 });
virus('swarm', -635, -220);
virus('swarm', -680, -255);
virus('swarm', -602, -281);
virus('swarm', -639, -309);
virus('worm', -60, -555, { angle: 1.03 });
virus('tank', 465, 272);
virus('tank', 605, 237, { elite: true, radius: 46 });
virus('shooter', 590, -355, { telegraph: 0.69, telegraphAngle: 2.64 });
virus('splitter', -433, 400, { hp: 8 });
virus('splitter', -590, 355);
virus('crawler', 410, -410, { spawning: 0.31 });
virus('tank', 26, 690, { spawning: 0.75 });
virus('phantom', -280, -590);
virus('phantom', -405, -585, { phased: true });
const medic = virus('medic', -260, 510);
const bomber = virus('bomber', 470, 515, { telegraph: 0.5 });
const rootkit = virus('boss_rootkit', 735, -140, {
  hp: 540, phase: 1, telegraph: 0.65, telegraphTarget: 3,
});
const trojan = virus('boss_trojan', -695, 90, {
  telegraph: 0.71, telegraphAngle: 0.24, angle: 0.24, hp: 517,
});
const hydra = virus('boss_hydra', 66, -762, {
  phase: 2, telegraph: 0.72, telegraphAngle: 0.57, hp: 1270,
});

for (let i = 0; i < 30; i++) {
  const a = i * 2.399963;
  const r = 115 + (i * 73) % 485;
  world.bits.push({
    id: i, x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0,
    value: 1 + i % 3, life: i % 7 === 0 ? 2 : 10,
  });
}

for (let i = 0; i < 15; i++) {
  const owner = i % 3 === 0 ? 'virus' : i % 3 === 1 ? 'pulse' : 'turret';
  const a = i * 2.17;
  const r = 160 + i * 33;
  world.shots.push({
    id: i, owner, x: Math.cos(a) * r, y: Math.sin(a) * r,
    vx: Math.cos(a) * 320, vy: Math.sin(a) * 320,
    radius: owner === 'virus' ? 11 : 8, damage: 10, life: 1, pierce: 0,
  });
}

world.shockwaves.push({ x: -45, y: 295, radius: 150, maxRadius: 260, delay: 0, damage: 60 });

function resize(): void {
  renderer.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
}

window.addEventListener('resize', resize);
resize();
quality.addEventListener('change', () => renderer.setQuality(Number(quality.value) as Quality));
motion.addEventListener('change', () => renderer.setReducedMotion(motion.checked));
element('burst').addEventListener('click', () => {
  renderer.consume([{
    type: 'virus_killed', kind: 'boss_trojan', elite: false,
    x: trojan.x, y: trojan.y, radius: trojan.radius, score: 1000,
  }, {
    type: 'heal', x: medic.x, y: medic.y, radius: MEDIC.radius,
  }, {
    type: 'explosion', x: bomber.x, y: bomber.y, radius: BOMBER.radius,
  }], world);
});
element('damage').addEventListener('click', () => {
  renderer.consume([{ type: 'core_hit', amount: 18 }], world);
});
element('restore').addEventListener('click', () => {
  const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
  if (!extension) return;
  extension.loseContext();
  window.setTimeout(() => extension.restoreContext(), 800);
});
element('hide').addEventListener('click', () => { panel.hidden = true; panel.style.display = 'none'; });
window.addEventListener('keydown', event => {
  if (event.key.toLowerCase() === 'h') {
    panel.hidden = !panel.hidden;
    panel.style.display = panel.hidden ? 'none' : 'grid';
  }
});

let last = performance.now();
let time = 0;
let frames = 0;
let accumulated = 0;

function frame(now: number): void {
  const elapsed = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const dt = freeze.checked ? 0 : elapsed;
  const before = time;
  time += dt;
  world.time = time;
  world.pulse.tetherTarget = target.checked ? 3 : -1;
  world.pulse.x = (target.checked ? 218 : 355) + Math.cos(time * 1.4) * 14;
  world.pulse.y = 220 + Math.sin(time * 1.4) * 19;
  world.pulse.dashTime = time % 6 > 5.6 ? 0.15 : 0;
  world.pulse.dashCooldown = Math.max(0, 2.2 - time % 6);
  world.nodes[5].offline = 12 - time % 12;
  world.nodes[1].cooldown = 0.8 - time % 0.8;
  world.nodes[2].aim = time * 0.55;
  const hostile = world.nodes[8];
  hostile.hijacked = ROOTKIT.duration - time % ROOTKIT.duration;
  hostile.aim = Math.atan2(world.pulse.y - hostile.y, world.pulse.x - hostile.x);
  hostile.cooldown = Math.max(0, ROOTKIT.turretInterval - ROOTKIT.turretWarning -
    time % ROOTKIT.turretInterval);
  hydra.telegraphTarget = time % 8 > 4 ? 7 : -1;
  hydra.telegraph = 0.24 + 0.75 * ((time * 0.31) % 1);
  hydra.telegraphAngle = time * 0.2 + 0.57;
  trojan.telegraph = 0.25 + (time * 0.3) % 0.75;
  rootkit.telegraphTarget = time % 6 < 3 ? 3 : -1;
  rootkit.telegraph = 0.1 + 0.9 * ((time * 0.5) % 1);
  rootkit.telegraphAngle = time * 0.3;
  bomber.telegraph = 0.01 + 0.99 * ((time / BOMBER.fuse) % 1);
  if (Math.floor(before / MEDIC.interval) !== Math.floor(time / MEDIC.interval)) {
    renderer.consume([{ type: 'heal', x: medic.x, y: medic.y, radius: MEDIC.radius }], world);
  }
  world.shockwaves[0].radius = 25 + (time * 65 + 125) % 230;
  if (idle.checked) renderer.renderIdle(dt);
  else renderer.render(world, 0.5, dt);
  frames++;
  accumulated += elapsed;
  if (accumulated >= 0.5) {
    stats.value = `${Math.round(frames / accumulated)} fps · ${canvas.width} × ${canvas.height}`;
    frames = 0;
    accumulated = 0;
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
