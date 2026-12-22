import type { VirusKind } from '../core/types';

export type Colour = readonly [number, number, number];

export const CYAN: Colour = [0.14, 1.51, 2];
export const BLUE: Colour = [0.4, 0.65, 2];
export const AMBER: Colour = [2, 0.91, 0.18];
export const VIOLET: Colour = [0.87, 0.4, 2];
export const RED: Colour = [2, 0.148, 0.306];
export const PINK: Colour = [2, 0.094, 1.74];
export const WHITE: Colour = [2.5, 2.7, 3];
export const DIM: Colour = [0.17, 0.31, 0.51];
export const MINT: Colour = [0.23, 2.1, 1.03];
export const FIRE: Colour = [2.65, 0.4, 0.08];

export const VIRUS_COLOUR: Record<VirusKind, Colour> = {
  crawler: RED,
  swarm: [2, 0.22, 0.39],
  worm: [2, 0.12, 0.72],
  tank: [2.3, 0.19, 0.25],
  shooter: PINK,
  splitter: [2, 0.12, 1.12],
  phantom: [1.15, 0.48, 2.35],
  medic: MINT,
  bomber: FIRE,
  boss_trojan: [2.65, 0.17, 0.22],
  boss_hydra: [2.4, 0.1, 1.65],
  boss_rootkit: [2.55, 0.12, 1.9],
};
