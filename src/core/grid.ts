import { GRID, MAX_VIRUSES } from './config';
import type { SimWorld } from './state';

const cells = GRID.size * GRID.size;
const start = new Int32Array(cells + 1);
const cursor = new Int32Array(cells);
const items = new Int32Array(MAX_VIRUSES);
const keys = new Int32Array(MAX_VIRUSES);

export const candidates = new Int32Array(MAX_VIRUSES);
export const chainCandidates = new Int32Array(MAX_VIRUSES);

function cell(value: number): number {
  return Math.max(0, Math.min(GRID.size - 1, Math.floor((value + GRID.extent) / GRID.cell)));
}

export function rebuildGrid(w: SimWorld): void {
  start.fill(0);
  for (let i = 0; i < w.viruses.length; i++) {
    const v = w.viruses[i];
    const key = cell(v.y) * GRID.size + cell(v.x);
    keys[i] = key;
    start[key + 1]++;
  }
  for (let i = 0; i < cells; i++) {
    start[i + 1] += start[i];
    cursor[i] = start[i];
  }
  for (let i = 0; i < w.viruses.length; i++) {
    items[cursor[keys[i]]++] = i;
  }
}

export function query(
  x: number, y: number, radius: number, out = candidates,
): number {
  const reach = radius + GRID.radius;
  const left = cell(x - reach);
  const right = cell(x + reach);
  const top = cell(y - reach);
  const bottom = cell(y + reach);
  let count = 0;
  for (let row = top; row <= bottom; row++) {
    const offset = row * GRID.size;
    const end = start[offset + right + 1];
    for (let i = start[offset + left]; i < end; i++) out[count++] = items[i];
  }
  return count;
}
