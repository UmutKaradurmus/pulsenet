import { square } from './math';
import { LOOT, STEP, tick } from './config';
import type { SimBit, SimWorld } from './state';

function collect(w: SimWorld, bit: SimBit): void {
  w.xp += bit.value;
  w.events.push({ type: 'bit_collected', x: bit.x, y: bit.y, value: bit.value });
  while (w.xp >= w.xpToNext) {
    w.xp -= w.xpToNext;
    w.level++;
    w.xpToNext = LOOT.xp * w.level;
    w.sim.pending++;
    w.events.push({ type: 'level_up', level: w.level });
  }
}

export function advanceBits(w: SimWorld): void {
  const p = w.pulse;
  let count = 0;
  for (let i = 0; i < w.bits.length; i++) {
    const bit = w.bits[i];
    if (!bit.homing) {
      bit.life = tick(bit.life);
      if (!bit.life) continue;
    }
    const dx = p.x - bit.x;
    const dy = p.y - bit.y;
    const d2 = dx * dx + dy * dy;
    if (p.alive && d2 <= square(LOOT.collect)) {
      collect(w, bit);
      continue;
    }
    if (p.alive && (bit.homing || d2 <= square(w.sim.stats.magnet))) {
      const scale = LOOT.speed / Math.sqrt(d2);
      bit.vx = dx * scale;
      bit.vy = dy * scale;
      bit.x += bit.vx * STEP;
      bit.y += bit.vy * STEP;
      if (d2 <= square(LOOT.collect + LOOT.speed * STEP)) {
        collect(w, bit);
        continue;
      }
    } else {
      bit.vx = bit.vy = 0;
    }
    w.bits[count++] = bit;
  }
  w.bits.length = count;
}
