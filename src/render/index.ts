import type { Quality, Renderer } from '../contracts';
import { STEP } from '../core';
import type { World } from '../core/types';
import { Batch, InstanceBuffer } from './batch';
import { Camera } from './camera';
import { Effects } from './fx';
import {
  Program, bindTexture, createTarget, deleteTarget, destination, supportsHdr,
} from './gl';
import type { GL, Target } from './gl';
import { drawNetwork, drawNodes, drawWaves } from './scene-network';
import { drawBits, drawPulse, drawShots, drawTelegraphs, drawViruses } from './scene-actors';
import { drawIdle } from './scene-idle';
import { background, gridFragment, gridVertex } from './shaders/grid';
import { vertex, fragment } from './shaders/sdf';
import { composite, downsample, flashOverlay, fullscreen, upsample } from './shaders/post';

const SCALES = [0.6, 0.8, 1] as const;

class Graphics {
  private readonly programs: Program[] = [];
  private readonly sky: Program;
  private readonly grid: Program;
  private readonly entities: Program;
  private readonly down: Program;
  private readonly up: Program;
  private readonly finish: Program;
  private readonly overlay: Program;
  private readonly instances: InstanceBuffer;
  private readonly hdr: boolean;
  private scene: Target | null = null;
  private levels: Target[] = [];
  private width = 0;
  private height = 0;
  private quality: Quality = 2;

  constructor(private readonly gl: GL) {
    this.hdr = supportsHdr(gl);
    this.instances = new InstanceBuffer(gl);
    try {
      this.sky = this.program(fullscreen, background);
      this.grid = this.program(gridVertex, gridFragment);
      this.entities = this.program(vertex, fragment);
      this.down = this.program(fullscreen, downsample);
      this.up = this.program(fullscreen, upsample);
      this.finish = this.program(fullscreen, composite);
      this.overlay = this.program(fullscreen, flashOverlay);
      this.finish.use();
      gl.uniform1i(this.finish.at('scene'), 0);
      gl.uniform1i(this.finish.at('bloom'), 1);
      this.down.use();
      gl.uniform1i(this.down.at('source'), 0);
      this.up.use();
      gl.uniform1i(this.up.at('source'), 0);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DITHER);
    } catch (error) {
      this.destroy();
      throw error;
    }
  }

  private program(vs: string, fs: string): Program {
    const program = new Program(this.gl, vs, fs);
    this.programs.push(program);
    return program;
  }

  private releaseTargets(): void {
    if (this.scene) deleteTarget(this.gl, this.scene);
    this.scene = null;
    for (const level of this.levels) deleteTarget(this.gl, level);
    this.levels.length = 0;
  }

  resize(width: number, height: number, quality: Quality): void {
    if (width === this.width && height === this.height && quality === this.quality) return;
    this.releaseTargets();
    this.width = 0;
    this.height = 0;
    this.quality = quality;
    if (quality > 0) {
      try {
        this.scene = createTarget(this.gl, width, height, this.hdr);
        let w = width;
        let h = height;
        for (let i = 0; i < (quality === 2 ? 5 : 4); i++) {
          w = Math.max(2, Math.ceil(w / 2));
          h = Math.max(2, Math.ceil(h / 2));
          this.levels.push(createTarget(this.gl, w, h, this.hdr));
        }
      } catch (error) {
        this.releaseTargets();
        throw error;
      }
    }
    this.width = width;
    this.height = height;
  }

  private common(program: Program, camera: Camera, fx: Effects): void {
    const gl = this.gl;
    program.use();
    gl.uniform2f(program.at('extent'), camera.width / (2 * camera.scale), camera.height / (2 * camera.scale));
    gl.uniform2f(program.at('view'), camera.shakeX - camera.x, camera.shakeY - camera.y);
    gl.uniform1f(program.at('time'), fx.time);
    gl.uniform1f(program.at('pixel'), camera.height / (camera.scale * Math.max(1, this.height)));
    gl.uniform1f(program.at('storageScale'), this.hdr || this.quality === 0 ? 1 : 0.5);
    gl.uniform1i(program.at('direct'), this.quality === 0 ? 1 : 0);
  }

  draw(
    batch: Batch, camera: Camera, fx: Effects, pulseX: number, pulseY: number,
  ): void {
    const gl = this.gl;
    destination(gl, this.scene);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    this.common(this.sky, camera, fx);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.common(this.grid, camera, fx);
    gl.uniform2f(this.grid.at('pulse'), pulseX, pulseY);
    gl.uniform1f(this.grid.at('warp'), fx.warp);
    gl.uniform4fv(this.grid.at('impulses[0]'), fx.impulses);
    gl.drawArrays(gl.TRIANGLES, 0, 64 * 64 * 6);

    this.common(this.entities, camera, fx);
    this.instances.draw(batch);
    if (this.scene) {
      this.bloom(this.scene, camera, fx);
    } else if (fx.flash > 0) {
      this.overlay.use();
      gl.uniform1f(this.overlay.at('flash'), fx.flash);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
  }

  private bloom(scene: Target, camera: Camera, fx: Effects): void {
    const gl = this.gl;
    const scale = this.hdr ? 1 : 0.5;
    gl.disable(gl.BLEND);
    this.down.use();
    gl.uniform1f(this.down.at('storageScale'), scale);
    let source = scene;
    for (let i = 0; i < this.levels.length; i++) {
      const level = this.levels[i];
      destination(gl, level);
      bindTexture(gl, 0, source.texture);
      gl.uniform2f(this.down.at('texel'), 1 / source.width, 1 / source.height);
      gl.uniform1i(this.down.at('firstLevel'), i === 0 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      source = level;
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.up.use();
    for (let i = this.levels.length - 1; i > 0; i--) {
      source = this.levels[i];
      destination(gl, this.levels[i - 1]);
      bindTexture(gl, 0, source.texture);
      gl.uniform2f(this.up.at('texel'), 1 / source.width, 1 / source.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.disable(gl.BLEND);
    destination(gl, null);
    this.finish.use();
    bindTexture(gl, 0, scene.texture);
    bindTexture(gl, 1, this.levels[0].texture);
    gl.uniform1f(this.finish.at('storageScale'), scale);
    gl.uniform1f(this.finish.at('chroma'), fx.chroma);
    gl.uniform1f(this.finish.at('flash'), fx.flash);
    const minimum = Math.min(camera.width, camera.height);
    gl.uniform2f(this.finish.at('aspect'), camera.width / minimum, camera.height / minimum);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy(): void {
    this.releaseTargets();
    this.instances.destroy();
    for (const program of this.programs) program.destroy();
    this.programs.length = 0;
  }
}

export function buildScene(
  batch: Batch, world: World, fx: Effects, actorScale: number, alpha: number, dt: number,
): void {
  batch.reset();
  const offset = Math.max(0, Math.min(1, alpha)) * STEP;
  drawNetwork(batch, world, fx.time, offset, actorScale, fx.warp === 0);
  drawTelegraphs(batch, world, fx.time, actorScale);
  drawBits(batch, world, fx.time, offset, actorScale);
  drawNodes(batch, world, actorScale);
  drawViruses(batch, world, fx.time, offset, actorScale);
  drawShots(batch, world, offset, actorScale);
  drawPulse(batch, world, fx.trails, fx.time, offset, dt, actorScale);
  fx.draw(batch);
  drawWaves(batch, world);
}

export function createRenderer(
  canvas: HTMLCanvasElement, opts: { reducedMotion: boolean },
): Renderer {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  });
  if (!context) throw new Error('webgl2-unavailable');
  const gl: GL = context;
  const camera = new Camera();
  const batch = new Batch();
  const fx = new Effects(opts.reducedMotion);
  let graphics: Graphics | null = null;
  let quality: Quality = 2;
  let dpr = 1;
  let lost = false;
  let destroyed = false;
  let previousWorld: World | null = null;

  function resizeBuffers(): void {
    if (lost || destroyed || !graphics) return;
    const factor = dpr * SCALES[quality];
    const width = Math.max(1, Math.round(camera.width * factor));
    const height = Math.max(1, Math.round(camera.height * factor));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    graphics.resize(gl.drawingBufferWidth, gl.drawingBufferHeight, quality);
  }

  function init(): void {
    const created = new Graphics(gl);
    graphics = created;
    try {
      resizeBuffers();
    } catch (error) {
      created.destroy();
      graphics = null;
      throw error;
    }
  }

  function onLost(event: Event): void {
    event.preventDefault();
    lost = true;
    graphics = null;
  }

  function onRestored(): void {
    if (destroyed) return;
    lost = false;
    try {
      init();
    } catch {
      graphics = null;
    }
  }

  function advance(dt: number): number {
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    fx.advance(delta);
    camera.shake(fx.trauma, fx.time);
    return delta;
  }

  camera.resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height);
  dpr = Math.min(2, Math.max(0.1, window.devicePixelRatio || 1));
  init();
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  return {
    resize(cssWidth, cssHeight, devicePixelRatio) {
      camera.resize(cssWidth, cssHeight);
      dpr = Math.min(2, Math.max(0.1, devicePixelRatio || 1));
      resizeBuffers();
    },
    setQuality(q) {
      quality = q;
      fx.setQuality(q);
      resizeBuffers();
    },
    setReducedMotion(on) {
      fx.setReducedMotion(on);
      if (on) camera.shake(0, fx.time);
    },
    consume(events) {
      if (!destroyed) fx.consume(events);
    },
    render(world, alpha, dt) {
      if (destroyed || lost || !graphics) return;
      const fresh = previousWorld !== world;
      if (fresh) {
        fx.clear();
        previousWorld = world;
      }
      const delta = advance(dt);
      const { x, y } = world.pulse;
      camera.follow(x, y, delta, fresh);
      buildScene(batch, world, fx, camera.actorScale, alpha, delta);
      const p = world.pulse;
      const offset = Math.max(0, Math.min(1, alpha)) * STEP;
      graphics.draw(
        batch, camera, fx,
        p.alive ? p.x + p.vx * offset : 10000,
        p.alive ? p.y + p.vy * offset : 10000,
      );
    },
    renderIdle(dt) {
      if (destroyed || lost || !graphics) return;
      if (previousWorld) {
        previousWorld = null;
        fx.clear();
      }
      camera.follow(0, 0, advance(dt));
      batch.reset();
      drawIdle(batch, fx.time, camera.actorScale);
      graphics.draw(batch, camera, fx, 10000, 10000);
    },
    screenToWorld(x, y) {
      return camera.screenToWorld(x, y);
    },
    worldToScreen(x, y) {
      return camera.worldToScreen(x, y);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (!lost) graphics?.destroy();
      graphics = null;
      previousWorld = null;
      fx.particles.clear();
      fx.trails.clear();
    },
  };
}
