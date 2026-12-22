/**
 * Verbatim port of the WebGL2 + Canvas 2D Liquid Glass optical renderer from Liquid-Glass.html.
 * Preserves exact shader formulas, optical parameters, and rim lighting without visual alteration,
 * adapted only to sample coordinates relative to a scoped wallpaper stage element instead of the full viewport.
 */

import {TranslationKey} from '../../../share/i18n';

export interface LiquidGlassConfig {
  blur: number;
  bend: number;
  tint: number;
  rim: number;
  width: number;
  angle: number;
}

export interface LiquidGlassItem {
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  kind: 'card' | 'bar';
}

export interface MacOsWallpaperScene {
  id: string;
  labelKey: TranslationKey;
  src: string;
  thumb: string;
  posY: number;
  blendColor: string;
  isDark: boolean;
}

export const LIQUID_GLASS_DEFAULTS: LiquidGlassConfig = {
  blur: 20,
  bend: 65,
  tint: 30,
  rim: 100,
  width: 16,
  angle: 330,
};

export const MACOS26_WALLPAPERS: MacOsWallpaperScene[] = [
  {
    id: 'clear-sky',
    labelKey: 'transform.png2Icon.wallpaper.clearSky',
    src: 'assets/macos-preview/wallpapers/clear-sky.jpg',
    thumb: 'assets/macos-preview/wallpapers/clear-sky-thumb.jpg',
    posY: 27,
    blendColor: '#dae7f6',
    isDark: false,
  },
  {
    id: 'dusk',
    labelKey: 'transform.png2Icon.wallpaper.dusk',
    src: 'assets/macos-preview/wallpapers/dusk.jpg',
    thumb: 'assets/macos-preview/wallpapers/dusk-thumb.jpg',
    posY: 36,
    blendColor: '#ffffff',
    isDark: true,
  },
  {
    id: 'mountain-mist',
    labelKey: 'transform.png2Icon.wallpaper.mountainMist',
    src: 'assets/macos-preview/wallpapers/mountain-mist.jpg',
    thumb: 'assets/macos-preview/wallpapers/mountain-mist-thumb.jpg',
    posY: 53,
    blendColor: '#b0bbce',
    isDark: false,
  },
  {
    id: 'tahoe',
    labelKey: 'transform.png2Icon.wallpaper.tahoe',
    src: 'assets/macos-preview/wallpapers/tahoe.jpg',
    thumb: 'assets/macos-preview/wallpapers/tahoe-thumb.jpg',
    posY: 50,
    blendColor: '#d0dfef',
    isDark: false,
  },
  {
    id: 'starry-night',
    labelKey: 'transform.png2Icon.wallpaper.starryNight',
    src: 'assets/macos-preview/wallpapers/starry-night.jpg',
    thumb: 'assets/macos-preview/wallpapers/starry-night-thumb.jpg',
    posY: 54,
    blendColor: '#dce2f2',
    isDark: true,
  },
];

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b));

interface GpuDriver {
  render(
    sky: HTMLElement,
    wall: HTMLImageElement | null,
    pale: boolean,
    cfg: LiquidGlassConfig,
    items: LiquidGlassItem[],
  ): void;
  invalidate(): void;
  destroy(): void;
}

function makeGlassGPU(onLoss: () => void): GpuDriver {
  const stage = document.createElement('canvas');
  const gl = stage.getContext('webgl2', {
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) throw Error('WebGL 2 unavailable');
  let disposed = false;
  stage.addEventListener('webglcontextlost', () => {
    if (!disposed) onLoss();
  });
  gl.disable(gl.DITHER);

  const vertex = `#version 300 es
    void main(){
      vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(p*2.0-1.0,0.,1.);
    }`;
  const preamble = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    uniform sampler2D src;
    out vec4 color;
    vec3 fetchAt(sampler2D s,ivec2 p){
      return texelFetch(s,clamp(p,ivec2(0),textureSize(s,0)-1),0).rgb;
    }
  `;

  function compileShader(type: number, source: string): WebGLShader {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, source);
    gl!.compileShader(s);
    if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) {
      throw Error(gl!.getShaderInfoLog(s) || 'Shader compile error');
    }
    return s;
  }

  function createProgram(fragment: string): {p: WebGLProgram; [key: string]: any} {
    const p = gl!.createProgram()!;
    for (const s of [
      compileShader(gl!.VERTEX_SHADER, vertex),
      compileShader(gl!.FRAGMENT_SHADER, preamble + fragment),
    ]) {
      gl!.attachShader(p, s);
      gl!.deleteShader(s);
    }
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) {
      throw Error(gl!.getProgramInfoLog(p) || 'Program link error');
    }
    const loc: Record<string, any> = {p};
    const count = gl!.getProgramParameter(p, gl!.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl!.getActiveUniform(p, i);
      if (info) loc[info.name] = gl!.getUniformLocation(p, info.name);
    }
    return loc as {p: WebGLProgram; [key: string]: any};
  }

  const blur = createProgram(`
    uniform ivec2 axis;
    uniform int span;
    void main(){
      ivec2 p=ivec2(gl_FragCoord.xy);
      vec3 sum=fetchAt(src,p);
      for(int i=1;i<=span;i++){
        sum+=fetchAt(src,p-i*axis)+fetchAt(src,p+i*axis);
      }
      color=vec4(sum/float(2*span+1),1.);
    }`);

  const optics = `
    uniform float scale,bend,height;
    uniform bool pale;
    uniform vec2 origin;
    ivec2 coord(vec2 pos){return ivec2(floor((origin+pos)*scale+0.5));}
    vec2 localPos(){return vec2(gl_FragCoord.x,height-gl_FragCoord.y);}
  `;

  const pane = createProgram(
    optics +
      `
    uniform sampler2D frost;
    uniform vec2 size,lightDir;
    uniform float radius,tint,strength,bandWidth;
    uniform bool card;
    void main(){
      vec2 p=localPos()/1.25;
      vec2 v=p-clamp(p,vec2(radius),size-radius);
      float len=length(v),d=max(0.,radius-len);
      vec2 normal=v/max(len,0.000001);
      float u=max(0.,1.-d/min(radius*.65,16.)),q=u*u;
      vec3 soft=fetchAt(frost,coord(p))*255.;
      vec3 sharp=fetchAt(src,coord(p-normal*(q*bend*.83)))*255.;
      float b=max(0.,1.-d/min(bandWidth,radius)),L=dot(normal,lightDir);
      float glow=strength*(b*b*(22.+20.*L)+pow(b,10.)*(55.+45.*L));
      float dark=pale?.035:(card?.16+max(0.,soft.g-140.)*.0025:.05);
      vec3 rgb=mix(soft,sharp,q)*(1.-dark-tint*.45)+tint*vec3(118,135,152)+vec3(0,9,26)*dark+glow;
      color=vec4(rgb/255.,1.);
    }`,
  );

  function bind(t: WebGLTexture, i = 0) {
    gl!.activeTexture(gl!.TEXTURE0 + i);
    gl!.bindTexture(gl!.TEXTURE_2D, t);
  }

  function makeTexture(): WebGLTexture {
    const t = gl!.createTexture()!;
    bind(t);
    for (const axis of [gl!.TEXTURE_WRAP_S, gl!.TEXTURE_WRAP_T]) {
      gl!.texParameteri(gl!.TEXTURE_2D, axis, gl!.CLAMP_TO_EDGE);
    }
    for (const filter of [gl!.TEXTURE_MIN_FILTER, gl!.TEXTURE_MAG_FILTER]) {
      gl!.texParameteri(gl!.TEXTURE_2D, filter, gl!.NEAREST);
    }
    return t;
  }

  const raw = makeTexture();
  const xblur = makeTexture();
  const yblur = makeTexture();
  const fbo = gl.createFramebuffer()!;
  let imageKey = '';
  let source: HTMLImageElement | null = null;
  let lastSpan = -1;
  let soft: WebGLTexture = raw;
  let revision = 0;
  const stamps = new WeakMap<HTMLCanvasElement, string>();

  function upload(wall: HTMLImageElement | null, sky: HTMLElement, W: number, H: number, span: number) {
    const posY = parseFloat(sky.style.backgroundPositionY || '50') || 50;
    const key = [W, H, sky.style.backgroundColor, posY].join();
    if (key !== imageKey || wall !== source) {
      const raster = document.createElement('canvas');
      raster.width = wall ? W : 1;
      raster.height = wall ? H : 1;
      const ctx = raster.getContext('2d')!;
      ctx.fillStyle = sky.style.backgroundColor || '#ffffff';
      ctx.fillRect(0, 0, raster.width, raster.height);
      if (wall) {
        const s = Math.max(W / wall.width, H / wall.height);
        ctx.globalCompositeOperation = 'multiply';
        ctx.drawImage(
          wall,
          (W - wall.width * s) / 2,
          ((H - wall.height * s) * posY) / 100,
          wall.width * s,
          wall.height * s,
        );
      }
      bind(raw);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE, raster);
      if (wall) {
        for (const t of [xblur, yblur]) {
          bind(t);
          gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, W, H, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
        }
      }
      imageKey = key;
      source = wall;
      lastSpan = -1;
    }
    if (lastSpan === span) return;
    lastSpan = span;
    revision++;
    soft = raw;
    if (!wall || !span) return;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
    gl!.viewport(0, 0, W, H);
    gl!.useProgram(blur.p);
    gl!.uniform1i(blur['span'], span);
    for (const [input, output, dx, dy] of [
      [raw, xblur, 1, 0],
      [xblur, yblur, 0, 1],
    ] as [WebGLTexture, WebGLTexture, number, number][]) {
      bind(input);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, output, 0);
      if (gl!.checkFramebufferStatus(gl!.FRAMEBUFFER) !== gl!.FRAMEBUFFER_COMPLETE) {
        throw Error('Incomplete blur target');
      }
      gl!.uniform2i(blur['axis'], dx, dy);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    soft = yblur;
  }

  function render(
    sky: HTMLElement,
    wall: HTMLImageElement | null,
    pale: boolean,
    cfg: LiquidGlassConfig,
    items: LiquidGlassItem[],
  ) {
    if (gl!.isContextLost()) throw Error('WebGL context lost');
    const skyBox = sky.getBoundingClientRect();
    if (!skyBox.width || !skyBox.height) return;
    const scale = Math.min(0.75, 1400 / skyBox.width);
    upload(
      wall,
      sky,
      Math.max(1, Math.round(skyBox.width * scale)),
      Math.max(1, Math.round(skyBox.height * scale)),
      Math.round(cfg.blur * scale),
    );
    const dirty: Array<LiquidGlassItem & {stamp: string; iw: number; ih: number; x: number; y: number; w: number; h: number; r: number}> = [];
    for (const item of items) {
      const {el, canvas, kind} = item;
      const box = el.getBoundingClientRect();
      const x = box.left - skyBox.left;
      const y = box.top - skyBox.top;
      const w = box.width;
      const h = box.height;
      if (!w || !h) continue;
      const dp = 1.25;
      const iw = Math.ceil(w * dp);
      const ih = Math.ceil(h * dp);
      const r = Math.min(w / 2, h / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0);
      el.style.setProperty('--rim-opacity', String(Math.min(1, cfg.rim / 100)));
      el.style.setProperty('--rim-angle', cfg.angle + 180 + 'deg');
      el.style.setProperty('--rim-line', 0.65 + cfg.width * 0.034 + 'px');
      if (!r) continue;
      const stamp = [revision, Math.round(x), Math.round(y), Math.round(w), Math.round(h), Math.round(r), kind, pale, cfg.bend, cfg.rim, cfg.angle, cfg.width, cfg.tint].join();
      if (stamps.get(canvas) !== stamp) {
        dirty.push({...item, stamp, iw, ih, x, y, w, h, r});
      }
    }
    if (!dirty.length) return;
    const width = Math.max(...dirty.map((item) => item.iw));
    const height = Math.max(...dirty.map((item) => item.ih));
    if (stage.width < width) stage.width = width;
    if (stage.height < height) stage.height = height;
    if (gl!.drawingBufferWidth < width || gl!.drawingBufferHeight < height) {
      throw Error('GPU canvas size exceeded');
    }
    for (const item of dirty) {
      const {canvas, stamp, iw, ih, x, y, w, h, r, kind} = item;
      gl!.useProgram(pane.p);
      gl!.viewport(0, 0, iw, ih);
      bind(raw, 0);
      gl!.uniform1i(pane['src'], 0);
      bind(soft, 1);
      gl!.uniform1i(pane['frost'], 1);
      gl!.uniform2f(pane['origin'], x, y);
      gl!.uniform1f(pane['height'], ih);
      gl!.uniform1f(pane['bend'], cfg.bend);
      gl!.uniform1i(pane['pale'], pale ? 1 : 0);
      gl!.uniform1f(pane['scale'], scale);
      const a = (cfg.angle * Math.PI) / 180;
      gl!.uniform2f(pane['lightDir'], Math.sin(a), -Math.cos(a));
      gl!.uniform2f(pane['size'], w, h);
      gl!.uniform1f(pane['radius'], r);
      gl!.uniform1f(pane['strength'], cfg.rim / 100);
      gl!.uniform1f(pane['bandWidth'], cfg.width);
      gl!.uniform1f(pane['tint'], cfg.tint / 100);
      gl!.uniform1i(pane['card'], kind === 'card' ? 1 : 0);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      if (canvas.width !== iw) canvas.width = iw;
      if (canvas.height !== ih) canvas.height = ih;
      const out = canvas.getContext('2d')!;
      out.globalCompositeOperation = 'copy';
      out.drawImage(stage, 0, stage.height - ih, iw, ih, 0, 0, iw, ih);
      out.globalCompositeOperation = 'source-over';
      stamps.set(canvas, stamp);
    }
    if (gl!.getError() !== gl!.NO_ERROR || gl!.isContextLost()) {
      throw Error('WebGL draw failed');
    }
  }

  function destroy() {
    disposed = true;
    source = null;
    if (!gl!.isContextLost()) {
      for (const t of [raw, xblur, yblur]) gl!.deleteTexture(t);
      for (const u of [blur, pane]) gl!.deleteProgram(u.p);
      gl!.deleteFramebuffer(fbo);
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }

  return {
    render,
    destroy,
    invalidate() {
      revision++;
    },
  };
}

export class LiquidGlassStageRenderer {
  private gpu: GpuDriver | null = null;
  private useWebGL = true;
  private destroyed = false;
  private canvasSurface: {
    key: string;
    wall: HTMLImageElement | null;
    pixels: Uint8ClampedArray;
    frosted: Uint8ClampedArray;
    W: number;
    H: number;
    scale: number;
  } | null = null;
  private canvasStamps = new WeakMap<HTMLCanvasElement, string>();

  constructor(private cfg: LiquidGlassConfig = {...LIQUID_GLASS_DEFAULTS}) {}

  invalidate(): void {
    this.gpu?.invalidate();
    this.canvasSurface = null;
    this.canvasStamps = new WeakMap();
  }

  render(sky: HTMLElement, wall: HTMLImageElement | null, items: LiquidGlassItem[], pale = false): void {
    if (this.destroyed || !wall || !items.length) return;
    if (this.useWebGL) {
      try {
        if (!this.gpu) {
          this.gpu = makeGlassGPU(() => {
            this.gpu?.destroy();
            this.gpu = null;
            this.useWebGL = false;
          });
        }
        this.gpu.render(sky, wall, pale, this.cfg, items);
        return;
      } catch {
        this.gpu?.destroy();
        this.gpu = null;
        this.useWebGL = false;
      }
    }
    this.renderCanvasFallback(sky, wall, items, pale);
  }

  private renderCanvasFallback(
    sky: HTMLElement,
    wall: HTMLImageElement,
    items: LiquidGlassItem[],
    pale: boolean,
  ): void {
    const skyBox = sky.getBoundingClientRect();
    const sw = skyBox.width;
    const sh = skyBox.height;
    if (!sw || !sh) return;
    const scale = Math.min(0.75, 1400 / sw);
    const W = Math.max(1, Math.round(sw * scale));
    const H = Math.max(1, Math.round(sh * scale));
    const posY = parseFloat(sky.style.backgroundPositionY || '50') || 50;
    const cacheKey = [W, H, sky.style.backgroundColor, posY, this.cfg.blur].join();

    if (!this.canvasSurface || this.canvasSurface.key !== cacheKey || this.canvasSurface.wall !== wall) {
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const ctx = off.getContext('2d', {willReadFrequently: true})!;
      const ratio = Math.max(W / wall.width, H / wall.height);
      ctx.fillStyle = sky.style.backgroundColor || '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(wall, (W - wall.width * ratio) / 2, ((H - wall.height * ratio) * posY) / 100, wall.width * ratio, wall.height * ratio);
      const pixels = ctx.getImageData(0, 0, W, H).data;
      const radius = Math.round(this.cfg.blur * scale);
      const tmp = new Uint8ClampedArray(pixels.length);
      const frosted = new Uint8ClampedArray(pixels.length);
      const sweep = (src: Uint8ClampedArray, dst: Uint8ClampedArray, count: number, len: number, step: number, stride: number) => {
        const width = radius * 2 + 1;
        for (let line = 0; line < count; line++) {
          const base = line * stride;
          for (let channel = 0; channel < 3; channel++) {
            let sum = 0;
            const k = base + channel;
            for (let n = -radius; n <= radius; n++) sum += src[k + clamp(n, 0, len - 1) * step];
            for (let j = 0; j < len; j++) {
              dst[k + j * step] = sum / width;
              sum += src[k + Math.min(len - 1, j + radius + 1) * step] - src[k + Math.max(j - radius, 0) * step];
            }
          }
        }
      };
      if (radius > 0) {
        sweep(pixels, tmp, H, W, 4, W * 4);
        sweep(tmp, frosted, W, H, W * 4, 4);
      } else {
        frosted.set(pixels);
      }
      this.canvasSurface = {key: cacheKey, wall, pixels, frosted, W, H, scale};
    }

    const {pixels, frosted} = this.canvasSurface;
    const sample = (x: number, y: number) =>
      4 * (clamp(Math.round(y * scale), 0, H - 1) * W + clamp(Math.round(x * scale), 0, W - 1));
    const strength = this.cfg.rim / 100;
    const theta = (this.cfg.angle * Math.PI) / 180;
    const lx = Math.sin(theta);
    const ly = -Math.cos(theta);

    for (const {el, canvas, kind} of items) {
      const box = el.getBoundingClientRect();
      const bx = box.left - skyBox.left;
      const by = box.top - skyBox.top;
      const w = box.width;
      const h = box.height;
      if (!w || !h) continue;
      const r = Math.min(w / 2, h / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0);
      el.style.setProperty('--rim-opacity', String(Math.min(1, strength)));
      el.style.setProperty('--rim-angle', this.cfg.angle + 180 + 'deg');
      el.style.setProperty('--rim-line', 0.65 + this.cfg.width * 0.034 + 'px');
      if (!r) continue;
      const stamp = [cacheKey, Math.round(bx), Math.round(by), Math.round(w), Math.round(h), Math.round(r), kind].join();
      if (this.canvasStamps.get(canvas) === stamp) continue;
      this.canvasStamps.set(canvas, stamp);

      const dp = 1.25;
      const iw = (canvas.width = Math.ceil(w * dp));
      const ih = (canvas.height = Math.ceil(h * dp));
      const out = canvas.getContext('2d')!;
      const img = out.createImageData(iw, ih);
      const buf = img.data;
      const edge = Math.min(r * 0.65, 16);
      const t = this.cfg.tint * 0.01;
      const isWidget = kind === 'card';
      for (let j = 0, k = 0; j < ih; j++) {
        for (let i = 0; i < iw; i++, k += 4) {
          const x = (i + 0.5) / dp;
          const y = (j + 0.5) / dp;
          const dx = x - clamp(x, r, w - r);
          const dy = y - clamp(y, r, h - r);
          const norm = Math.sqrt(dx * dx + dy * dy);
          const d = Math.max(0, r - norm);
          const u = Math.max(0, 1 - d / edge);
          const q = u * u;
          const shift = (q * this.cfg.bend * 0.83) / (norm || 1);
          const ix = sample(bx + x - shift * dx, by + y - shift * dy);
          const a = sample(bx + x, by + y);
          const light = (dx * lx + dy * ly) / (norm || 1);
          const band = Math.max(0, 1 - d / Math.min(this.cfg.width, r));
          const glow = strength * (band * band * (22 + 20 * light) + Math.pow(band, 10) * (55 + 45 * light));
          const dark = pale ? 0.035 : isWidget ? 0.16 + Math.max(0, frosted[a + 1] - 140) * 0.0025 : 0.05;
          for (let z = 0; z < 3; z++) {
            const c = frosted[a + z] * (1 - q) + pixels[ix + z] * q;
            buf[k + z] = c * (1 - dark - t * 0.45) + t * (118 + z * 17) + [0, 9, 26][z] * dark + glow;
          }
          buf[k + 3] = 255;
        }
      }
      out.putImageData(img, 0, 0);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.gpu?.destroy();
    this.gpu = null;
    this.canvasSurface = null;
  }
}
