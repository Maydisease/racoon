import type {LockSurfaceMotion, LockSurface} from '../../lock-motion';
import {curtainVertex, curtainFragment} from './curtains';
import {screenVertex, fjordFragment} from './fjord';

type GL = WebGL2RenderingContext;

function link(gl: GL, vertex: string, fragment: string) {
  const result = gl.createProgram()!;
  for (const [stage, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(stage)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(result, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  return result;
}

function uniforms(gl: GL, result: WebGLProgram) {
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(result) || 'Unable to render polar sky');
  }
  gl.useProgram(result);
  ['grains', 'night', 'coast', 'sky'].forEach((name, i) => {
    gl.uniform1i(gl.getUniformLocation(result, name), i);
  });
  return {
    shader: result,
    time: gl.getUniformLocation(result, 'time'),
    aspect: gl.getUniformLocation(result, 'aspect'),
  };
}

// Four deterministic noise channels shared by the moving folds and the water.
// Build once; the only per-frame inputs are the projection and the clock.
function installTextures(gl: GL, images: readonly HTMLImageElement[]) {
  const noise = new Uint8Array(512 * 512 * 4);
  let state = 5821;
  for (let i = 0; i < noise.length; i++) {
    state = Math.imul(1664525, state) + 1013904223 | 0;
    noise[i] = state >>> 24;
  }
  for (let unit = 0; unit < 3; unit++) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    if (unit === 0) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, images[unit - 1]);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}

async function renderer(gl: GL, images: readonly HTMLImageElement[], signal: AbortSignal): Promise<LockSurface> {
  // LINK_STATUS and uniform queries can block WebKit for hundreds of ms
  // on the first unlock. Submit both programs before waiting for either.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const arcs = link(gl, curtainVertex, curtainFragment);
  const water = link(gl, screenVertex, fjordFragment);
  if (parallel) {
    const ready = (program: WebGLProgram) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
    while (!ready(arcs) || !ready(water)) {
      if (gl.isContextLost()) throw new Error('Lost sky surface');
      await new Promise(resolve => setTimeout(resolve, 16));
      signal.throwIfAborted();
    }
  }
  const curtains = uniforms(gl, arcs);
  const composite = uniforms(gl, water);
  installTextures(gl, images);
  const sky = gl.createTexture();
  const frame = gl.createFramebuffer();
  const tex = gl.TEXTURE_2D;
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(tex, sky);
  gl.texParameteri(tex, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(tex, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(tex, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // More horizontal samples for the fine rays. The same energy pyramid feeds
  // the night sky, halo, reflected sky and light on the ice.
  const width = 1920, height = 768;
  const hdr = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  gl.texImage2D(tex, 0, hdr ? gl.RGBA16F : gl.RGBA8, width, height, 0, gl.RGBA,
    hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, sky, 0);
  if (!sky || !frame || gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Unavailable sky buffer');
  }
  gl.blendFunc(gl.ONE, gl.ONE);
  return {
    draw(time: number, w: number, h: number) {
      if (gl.canvas.width !== w) gl.canvas.width = w;
      if (gl.canvas.height !== h) gl.canvas.height = h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.useProgram(curtains.shader);
      gl.uniform1f(curtains.time, time);
      gl.uniform1f(curtains.aspect, w / h);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (1280 + 1) * 2, 4);

      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.generateMipmap(tex);
      gl.viewport(0, 0, w, h);
      gl.useProgram(composite.shader);
      gl.uniform1f(composite.time, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

export const motion: LockSurfaceMotion = {
  layers: ['night.webp', 'coast.webp'],
  async createSurface(canvas, images, signal) {
    const gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, stencil: false});
    if (!gl) throw new Error('WebGL2 unavailable');
    try {
      return await renderer(gl, images, signal);
    } catch (error) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      throw error;
    }
  },
};
