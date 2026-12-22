import { ARENA_RADIUS } from '../core';

/** Viewport sizes (CSS px, short side) between which the zoom blends from close to wide. */
const SMALL = 420;
const LARGE = 900;

/**
 * Slightly closer than "whole arena in view", drifting with the pulse. The drift is chosen so that the arena edge
 * next to the pulse and every node stay on screen wherever the pulse is.
 */
export class Camera {
  width = 1;
  height = 1;
  scale = 1 / (ARENA_RADIUS * 2);
  zoom = 1;
  actorScale = 1.35;
  x = 0;
  y = 0;
  shakeX = 0;
  shakeY = 0;

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const short = Math.min(this.width, this.height);
    const f = Math.min(1, Math.max(0, (short - SMALL) / (LARGE - SMALL)));
    this.zoom = 1.3 - 0.16 * f;
    this.scale = short * this.zoom / (ARENA_RADIUS * 2);
    this.actorScale = Math.min(1.35, Math.max(1, 0.38 / this.scale));
  }

  /** Ease towards the pulse. `snap` jumps there, for a new run. */
  follow(x: number, y: number, dt: number, snap = false): void {
    const lead = (1 - 1 / this.zoom) * 0.9;
    const k = snap ? 1 : 1 - Math.exp(-3.2 * dt);
    this.x += (x * lead - this.x) * k;
    this.y += (y * lead - this.y) * k;
  }

  shake(trauma: number, time: number): void {
    const amplitude = 18 * trauma * trauma;
    this.shakeX = amplitude * (0.64 * Math.sin(time * 73) + 0.36 * Math.sin(time * 113));
    this.shakeY = amplitude * (0.61 * Math.cos(time * 89) + 0.39 * Math.sin(time * 131));
  }

  screenToWorld(x: number, y: number): { x: number; y: number } {
    return {
      x: (x - this.width * 0.5) / this.scale + this.x,
      y: (y - this.height * 0.5) / this.scale + this.y,
    };
  }

  worldToScreen(x: number, y: number): { x: number; y: number } {
    return {
      x: (x - this.x) * this.scale + this.width * 0.5,
      y: (y - this.y) * this.scale + this.height * 0.5,
    };
  }
}
