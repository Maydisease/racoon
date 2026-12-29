import type {LockSurface, LockSurfaceMotion} from '../lock-motion';
import {boundsOf, Brush, Cel, HEIGHT, paintLayers, Painter, randomStream, releaseLayers, WIDTH} from './paint';
import {mount, SafeFrame, Shot} from './direction';
import {hasFullProceduralStill, loadProceduralStill, saveProceduralStill} from './still-cache';

interface Scenery<S extends Shot> {
  // An optional sky is behind the movable rear arc. Then come the
  // atmosphere, horizon, main subject and near ground.
  readonly painters: readonly [Painter, Painter, Painter, Painter, Painter]
    | readonly [Painter, Painter, Painter, Painter, Painter, Painter];
  /** Index of the independently moving background in painter order. */
  readonly rearLayer?: number;
  readonly worker: () => Worker;
  /** Maps paper coordinates to a composited sRGB colour. */
  readonly fragment: string;
  readonly sample: (seconds: number, extra: number, safe?: SafeFrame) => S;
  readonly animate: (brush: Brush, shot: S) => void;
  /** A few light cues between the painted layers when WebGL is unavailable. */
  readonly illuminate?: (brush: Brush, shot: S, layer: number) => void;
}

export const centreStart = 505;
export const centreEnd = 1052;
const centreWidth = centreEnd - centreStart;

/** Offset an anchor on the flexible middle span without stretching the
 * object tethered to it. The GPU applies the inverse transform below. */
export function spanOffset(x: number, extra: number): number {
  return extra * Math.max(0, Math.min(1, (x - centreStart) / centreWidth));
}

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
  uv = vec2(q.x, 1.0 - q.y);
}`;

const fragmentHeader = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform vec4 view;
uniform float t;
uniform vec4 rearPose, farPose, nearPose;
uniform sampler2D skyPlate, back, middle, front, subject, foreground, paper;
const vec2 size = vec2(1586.0, 992.0);

// Undo the camera before closing the flexible centre span. In particular,
// a moving beam and its guy wires keep the same anchor on wide displays.
vec2 paperAt(vec2 p) {
  float extra = view.z + 2. * view.x - size.x;
  p.x -= extra * clamp((p.x-${centreStart}.) / (${centreWidth}. + extra), 0., 1.);
  return p;
}
vec2 local(vec2 p, vec4 m) {
  vec2 q = p - m.zw;
  return paperAt(vec2(dot(q,m.xy),dot(q,vec2(-m.y,m.x))) / dot(m.xy,m.xy));
}

// Alpha in a painted cel is coverage. Preserve the premultiplied colour of
// half-covered pen strokes at plate boundaries and along the horizon.
vec3 over(vec3 base, vec4 ink) { return base * (1.0 - ink.a) + ink.rgb; }
vec4 noise4(vec2 p) { return textureLod(paper, (p + .5) / 512.0, 0.0) - .5; }
`;

const fragmentFooter = `
void main() {
  vec2 position = view.xy + uv * view.zw;
  vec2 p = paperAt(position);
  vec3 col = scene(p, position);
  // Stationary tooth of the page, sampled in paper coordinates, never a
  // flickering noise pass. A second scale lends long strokes a dry edge.
  vec4 n = noise4(p * 1.48);
  vec2 b = noise4(vec2(p.x*.16, (p.x*.72 + p.y)*.76)).xy;
  float tooth = (n.x + n.y) * .029 + (b.x + b.y) * .013;
  col += vec3(tooth) * (.33 + .67 * smoothstep(.02,.28, max(max(col.r,col.g),col.b)));
  pixel = vec4(col,1.);
}`;

type GL = WebGL2RenderingContext;
type View = [number, number, number, number];

// Ordinary windows use a cover crop. A wide display must retain the figure's
// feet at y=783 as well as the eclipse at y=90. On tall displays we take at
// most 220 units out of the centre to keep the figure clear of the panel.
export function framing(width: number, height: number): View {
  const h = Math.max(848, Math.min(HEIGHT, WIDTH * height / width));
  const w = h * width / height;
  const crop = Math.max(0, (WIDTH - w) * .5);
  return [Math.max(Math.min(157, crop), crop - 110), (HEIGHT - h) * .37, w, h];
}

function paintFlat<S extends Shot>(ctx: Brush, layers: Cel[], frame: View, shot: S, scene: Scenery<S>) {
  const {painters, rearLayer = 1} = scene;
  const [x, y, w, h] = frame;
  const zoom = ctx.canvas.height / h;
  const extra = w + x * 2 - WIDTH;
  ctx.setTransform(zoom, 0, 0, zoom, -x * zoom, -y * zoom);
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    ctx.save();
    const index = i - layers.length;
    if (i === rearLayer && shot.rear) mount(ctx, shot.rear);
    if (index === -2) mount(ctx, shot.distant);
    if (index === -1) mount(ctx, shot.near);
    const [left,top,width,height] = boundsOf(painters[i]);
    if (Math.abs(extra)<.01) {
      ctx.drawImage(layer,left,top,width,height);
    } else {
      const sx = layer.width/width;
      let a = left;
      for (const limit of [centreStart, centreEnd, WIDTH]) {
        const b = Math.min(limit,left+width);
        if(b<=a) continue;
        const l = a+spanOffset(a,extra), r = b+spanOffset(b,extra);
        ctx.drawImage(layer,(a-left)*sx,0,(b-a)*sx,layer.height,l,top,r-l,height);
        a = b;
      }
    }
    ctx.restore();
    scene.illuminate?.(ctx,shot,i);
  }
}

async function compile(gl: GL, fragment: string, signal: AbortSignal) {
  const program = gl.createProgram()!;
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragmentHeader + fragment + fragmentFooter]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  if (parallel) {
    while (!gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
      if (gl.isContextLost()) throw new Error('Lost scene context');
      await new Promise(resolve => setTimeout(resolve, 12));
      signal.throwIfAborted();
    }
  }
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'Scene shader failed');
  }
  return program;
}

const samplers = ['skyPlate', 'back', 'middle', 'front', 'subject', 'foreground'];

// GLSL and Canvas share the cel bounds. The shader takes unnormalised
// paper coordinates and applies the same crop to explicit gradients.
function sampleFunctions(painters: readonly Painter[]): string {
  const names=samplers.slice(-painters.length);
  return painters.map((paint,i)=>{
    const name=names[i];
    const [x,y,w,h]=boundsOf(paint);
    return `
const vec2 ${name}Size = vec2(${w}.,${h}.);
vec2 ${name}UV(vec2 p) { return (p-vec2(${x}.,${y}.))/${name}Size; }
vec4 ${name}At(vec2 p) { return texture(${name}, ${name}UV(p)); }
vec4 ${name}At(vec2 p,float mip) { return textureLod(${name}, ${name}UV(p),mip); }
vec4 ${name}At(vec2 p,vec2 dx,vec2 dy) {
  return textureGrad(${name}, ${name}UV(p), dx/${name}Size, dy/${name}Size);
}
`;
  }).join('');
}

let paperGrain: Uint8Array | undefined;
function getPaperGrain(): Uint8Array {
  if (!paperGrain) {
    const random = randomStream(0x84a19);
    const grain = new Uint8Array(512 * 512 * 4);
    for (let j = 0; j < grain.length; j++) grain[j] = 256 * random();
    paperGrain = grain;
  }
  return paperGrain;
}

function upload(gl: GL, program: WebGLProgram, layers: Cel[], cues: string[]) {
  gl.useProgram(program);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const names = samplers.slice(-layers.length);
  const target = gl.TEXTURE_2D;
  // ImageBitmap uploads ignore UNPACK_PREMULTIPLY_ALPHA_WEBGL. In particular,
  // WebKit can return straight-alpha bitmaps from transferToImageBitmap().
  // Upload from the same kind of canvas as the local painter so translucent
  // paint has the same coverage on both paths, including in the mip levels.
  const staging = 'close' in layers[0] ? document.createElement('canvas') : null;
  const copy = staging?.getContext('2d');
  for (let i = 0; i <= layers.length; i++) {
    const isNoise = i === layers.length;
    gl.uniform1i(gl.getUniformLocation(program, isNoise ? 'paper' : names[i]), i);
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(target, gl.createTexture());
    if (isNoise) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(target, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, getPaperGrain());
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    } else {
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (copy && staging) {
        staging.width = layers[i].width;
        staging.height = layers[i].height;
        copy.drawImage(layers[i], 0, 0);
      }
      gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, copy?.canvas ?? layers[i]);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(target);
    }
  }
  if (staging) staging.width = staging.height = 0;
  const time = gl.getUniformLocation(program, 't');
  const view = gl.getUniformLocation(program, 'view');
  const rear = gl.getUniformLocation(program, 'rearPose');
  const distant = gl.getUniformLocation(program, 'farPose');
  const near = gl.getUniformLocation(program, 'nearPose');
  const lights = cues.map(name => gl.getUniformLocation(program, name));
  return (shot: Shot, frame: View) => {
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(time, shot.seconds);
    if (shot.rear) gl.uniform4f(rear, ...shot.rear);
    gl.uniform4f(distant, ...shot.distant);
    gl.uniform4f(near, ...shot.near);
    for (let i = 0; i < cues.length; i++) gl.uniform1f(lights[i], shot.light[cues[i]]);
    gl.uniform4fv(view, frame);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

export function paintedMotion<S extends Shot>(scene: Scenery<S>): LockSurfaceMotion {
  const cues = Object.keys(scene.sample(0, 0).light);
  const shaderSource = cues.map(name => 'uniform float ' + name + ';\n').join('') + sampleFunctions(scene.painters) + scene.fragment;
  return {
    layers: [],
    async paintPreview(canvas, signal, cacheKey) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      if (cacheKey) {
        const cached = await loadProceduralStill(cacheKey);
        if (signal.aborted) return;
        if (cached) {
          canvas.width = WIDTH / 2;
          canvas.height = HEIGHT / 2;
          ctx.drawImage(cached, 0, 0, canvas.width, canvas.height);
          return;
        }
      }
      const layers = await paintLayers(scene.painters, scene.worker, .5, signal);
      try {
        if (signal.aborted) return;
        canvas.width = WIDTH / 2;
        canvas.height = HEIGHT / 2;
        const still = scene.sample(0, 0);
        paintFlat(ctx, layers, [0, 0, WIDTH, HEIGHT], still, scene);
        scene.animate(ctx, still);
        if (cacheKey) saveProceduralStill(cacheKey, canvas, 'preview');
      } finally {
        releaseLayers(layers);
      }
    },
    async createSurface(canvas, _images, signal, software, cacheKey): Promise<LockSurface> {
      const gl = software ? null : canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, stencil: false});
      const scale = Math.min(1.5, Math.max(1, Math.ceil(canvas.width / WIDTH * 4) / 4));
      let layers: Cel[] = [];
      const destroy = () => {
        releaseLayers(layers);
        layers = [];
        if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
      };
      try {
        // Compile on the GPU while the worker draws the architecture, sky,
        // clouds and figure. No copies of the stills persist after upload.
        const shader = gl ? compile(gl, shaderSource, signal) : null;
        // If linking fails first, still take ownership of the worker's
        // transferred bitmaps so the catch path can release every layer.
        const [plates, linked] = await Promise.allSettled([
          paintLayers(scene.painters, scene.worker, scale, signal), shader,
        ]);
        if (plates.status === 'rejected') throw plates.reason;
        layers = plates.value;
        if (linked.status === 'rejected') throw linked.reason;
        const program = linked.value;
        signal.throwIfAborted();
        const composite = gl && program ? upload(gl, program, layers, cues) : null;
        const flat = !gl ? canvas.getContext('2d', {alpha: false}) : null;
        if (!composite && !flat) throw new Error('No graphics surface');
        if (gl && (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)) throw new Error('Scene upload failed');
        // Capture one canonical 1586:992 t=0 procedural still so future locks
        // and cold launches paint frame 0 instantaneously with zero black wait.
        if (cacheKey && !hasFullProceduralStill(cacheKey) && typeof document !== 'undefined') {
          const stillCanvas = document.createElement('canvas');
          stillCanvas.width = WIDTH / 2;
          stillCanvas.height = HEIGHT / 2;
          const stillCtx = stillCanvas.getContext('2d', {alpha: false});
          if (stillCtx) {
            const stillShot = scene.sample(0, 0);
            if (composite && gl) {
              const prevW = canvas.width, prevH = canvas.height;
              canvas.width = stillCanvas.width;
              canvas.height = stillCanvas.height;
              composite(stillShot, [0, 0, WIDTH, HEIGHT]);
              stillCtx.drawImage(canvas, 0, 0, stillCanvas.width, stillCanvas.height);
              canvas.width = prevW;
              canvas.height = prevH;
            } else {
              paintFlat(stillCtx, layers, [0, 0, WIDTH, HEIGHT], stillShot, scene);
            }
            const zoom = stillCanvas.height / HEIGHT;
            stillCtx.save();
            stillCtx.setTransform(zoom, 0, 0, zoom, 0, 0);
            scene.animate(stillCtx, stillShot);
            stillCtx.restore();
            saveProceduralStill(cacheKey, stillCanvas, 'full');
          }
          stillCanvas.width = stillCanvas.height = 0;
        }
        if (composite) {
          releaseLayers(layers);
          layers = [];
        }
        // Compute the pose once per frame. In particular the hand, its prop
        // and the prop's light must all use the identical time and camera.
        let shot = scene.sample(0, 0);
        return {
          draw(seconds, width, height, panel) {
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            const frame = framing(width, height);
            const [x,y,w,h] = frame;
            shot=scene.sample(seconds, w+2*x-WIDTH, {
              crop:x, top:panel ? y+h*panel.top : HEIGHT, bottom:panel ? y+h*panel.bottom : 0,
              left:x+w*(panel?.left ?? .5),
            });
            if (composite) composite(shot, frame);
            else if (flat) paintFlat(flat, layers, frame, shot, scene);
          },
          drawOverlay(ctx, seconds) {
            const {width, height} = ctx.canvas;
            const [x, y, w, h] = framing(width, height);
            ctx.save();
            ctx.resetTransform();
            ctx.clearRect(0, 0, width, height);
            ctx.setTransform(width / w, 0, 0, height / h, -x * width / w, -y * height / h);
            scene.animate(ctx, shot.seconds===seconds ? shot : scene.sample(seconds,w+2*x-WIDTH));
            ctx.restore();
          },
          destroy,
        };
      } catch (error) {
        destroy();
        throw error;
      }
    },
  };
}
