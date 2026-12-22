export type GL = WebGL2RenderingContext;

export interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  width: number;
  height: number;
}

export class Program {
  readonly handle: WebGLProgram;
  private readonly locations: Record<string, WebGLUniformLocation | null> =
    Object.create(null) as Record<string, WebGLUniformLocation | null>;

  constructor(private readonly gl: GL, vertex: string, fragment: string) {
    const program = gl.createProgram();
    if (!program) throw new Error('render-program-allocation');
    this.handle = program;
    const shaders: WebGLShader[] = [];
    try {
      for (const type of [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER]) {
        const shader = gl.createShader(type);
        if (!shader) throw new Error('render-shader-allocation');
        shaders.push(shader);
        gl.shaderSource(shader, type === gl.VERTEX_SHADER ? vertex : fragment);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(shader) || 'render-shader-compile');
        }
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'render-program-link');
      }
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      for (const shader of shaders) gl.deleteShader(shader);
    }
  }

  use(): void {
    this.gl.useProgram(this.handle);
  }

  at(name: string): WebGLUniformLocation | null {
    if (!(name in this.locations)) {
      this.locations[name] = this.gl.getUniformLocation(this.handle, name);
    }
    return this.locations[name];
  }

  destroy(): void {
    this.gl.deleteProgram(this.handle);
  }
}

export function createTarget(gl: GL, width: number, height: number, hdr: boolean): Target {
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (!texture || !framebuffer) {
    gl.deleteTexture(texture);
    gl.deleteFramebuffer(framebuffer);
    throw new Error('render-target-allocation');
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0,
  );
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!complete) {
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(texture);
    throw new Error('render-incomplete-framebuffer');
  }
  return { texture, framebuffer, width, height };
}

export function supportsHdr(gl: GL): boolean {
  if (!gl.getExtension('EXT_color_buffer_float') &&
      !gl.getExtension('EXT_color_buffer_half_float')) return false;
  // Probe the actual attachment because extension availability varies by backend.
  try {
    const probe = createTarget(gl, 2, 2, true);
    deleteTarget(gl, probe);
    return true;
  } catch {
    return false;
  }
}

export function deleteTarget(gl: GL, target: Target): void {
  gl.deleteFramebuffer(target.framebuffer);
  gl.deleteTexture(target.texture);
}

export function bindTexture(gl: GL, unit: number, texture: WebGLTexture | null): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
}

export function destination(gl: GL, target: Target | null): void {
  bindTexture(gl, 1, null);
  bindTexture(gl, 0, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
  gl.viewport(
    0, 0,
    target ? target.width : gl.drawingBufferWidth,
    target ? target.height : gl.drawingBufferHeight,
  );
}
