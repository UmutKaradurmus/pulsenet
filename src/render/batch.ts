import type { Colour } from './palette';

export const CAPACITY = 4096;
export const STRIDE = 16;

export enum Shape {
  Spark,
  Shard,
  Smoke,
  Ring,
  Bit,
  Bolt,
  Orb,
  Link,
  Thread,
  Preview,
  Bracket,
  Firewall,
  Node,
  Barrel,
  Core,
  Shell,
  Pulse,
  Ready,
  Crawler,
  Swarm,
  Worm,
  Segment,
  Tank,
  Shooter,
  Splitter,
  Trojan,
  Hydra,
  Portal,
  Lane,
  Warning,
  Wave,
  Elite,
  Phantom,
  Medic,
  Bomber,
  Rootkit,
  Danger,
  Heal,
  Blast,
}

export class Batch {
  readonly data = new Float32Array(CAPACITY * STRIDE);
  count = 0;

  reset(): void {
    this.count = 0;
  }

  push(
    shape: Shape,
    x: number,
    y: number,
    halfW: number,
    halfH: number,
    colour: Colour,
    angle = 0,
    alpha = 1,
    glow = 0.22,
    additive = 0,
    p0 = 0,
    p1 = 0,
    p2 = 0,
    seed = 0,
  ): void {
    if (this.count >= CAPACITY || alpha <= 0 || halfW <= 0 || halfH <= 0) return;
    const d = this.data;
    const i = this.count++ * STRIDE;
    d[i] = x;
    d[i + 1] = y;
    d[i + 2] = halfW;
    d[i + 3] = halfH;
    d[i + 4] = angle;
    d[i + 5] = shape;
    d[i + 6] = p0;
    d[i + 7] = p1;
    d[i + 8] = colour[0];
    d[i + 9] = colour[1];
    d[i + 10] = colour[2];
    d[i + 11] = alpha;
    d[i + 12] = glow;
    d[i + 13] = additive;
    d[i + 14] = p2;
    d[i + 15] = seed;
  }

  line(
    shape: Shape,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    radius: number,
    colour: Colour,
    alpha = 1,
    glow = 0.2,
    p0 = 0,
    p1 = 0,
    p2 = 0,
    seed = 0,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    this.push(
      shape, (ax + bx) * 0.5, (ay + by) * 0.5,
      Math.max(0.01, Math.hypot(dx, dy) * 0.5), radius,
      colour, Math.atan2(dy, dx), alpha, glow, 1, p0, p1, p2, seed,
    );
  }
}

export class InstanceBuffer {
  private readonly buffer: WebGLBuffer;
  readonly vao: WebGLVertexArrayObject;

  constructor(private readonly gl: WebGL2RenderingContext) {
    const buffer = gl.createBuffer();
    const vao = gl.createVertexArray();
    if (!buffer || !vao) {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      throw new Error('render-instance-allocation');
    }
    this.buffer = buffer;
    this.vao = vao;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  draw(batch: Batch): void {
    if (!batch.count) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.byteLength, gl.STREAM_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.count * STRIDE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
    gl.bindVertexArray(null);
  }

  destroy(): void {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteVertexArray(this.vao);
  }
}
