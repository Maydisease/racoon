// Liquid Glass 1.1. The scene samples only the configured background, never application content.
export type GlassKind = 'card' | 'bar';
export type GlassRenderer = 'webgl' | 'canvas';
export type GlassParams = {
  blur: number;
  bend: number;
  tint: number;
  rim: number;
  width: number;
  angle: number;
};
interface SurfaceNode {
  canvas: HTMLCanvasElement;
  kind: GlassKind;
  stamp?: string;
  surface?: Backdrop;
  unmount: () => void;
}
interface Backdrop {
  key: string;
  wall: HTMLImageElement | null;
  pixels: Uint8ClampedArray;
  frosted: Uint8ClampedArray;
}
interface Scene {
  clientWidth: number;
  clientHeight: number;
  color: string;
  y: number;
}
export const defaults: Readonly<GlassParams> = Object.freeze({
  blur: 20,
  bend: 65,
  tint: 30,
  rim: 100,
  width: 16,
  angle: 330,
});
const bounds = {
  blur: [0, 64],
  bend: [0, 120],
  tint: [0, 100],
  rim: [0, 200],
  width: [1, 32],
  angle: [0, 360],
};
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
// Shared offscreen WebGL2 renderer. Texture row 0 is the top of the source image.
function makeGlassGPU(onLoss: () => void) {
  const stage = document.createElement('canvas');
  const context = stage.getContext('webgl2', {
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
  });
  if (!context) throw Error('WebGL 2 unavailable');
  const gl = context;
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
  function shader(type: number, source: string) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(s) ?? 'Shader compilation failed');
    return s;
  }
  function program(fragment: string) {
    const p = gl.createProgram()!;
    for (const s of [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, preamble + fragment)]) {
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(p) ?? 'Shader link failed');
    const loc: Record<string, WebGLUniformLocation | null> = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i)!.name;
      loc[name] = gl.getUniformLocation(p, name);
    }
    return { p, loc };
  }
  const blur = program(`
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
  const pane = program(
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
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
  }
  function texture() {
    const t = gl.createTexture()!;
    bind(t);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    return t;
  }
  const raw = texture(),
    xblur = texture(),
    yblur = texture(),
    fbo = gl.createFramebuffer()!;
  let imageKey: string | undefined,
    source: HTMLImageElement | null | undefined,
    lastSpan = -1,
    soft = raw,
    revision = 0;
  const stamps = new WeakMap<HTMLCanvasElement, string>();
  function upload(wall: HTMLImageElement | null, sky: Scene, W: number, H: number, span: number) {
    const key = [W, H, sky.color, sky.y].join();
    if (key !== imageKey || wall !== source) {
      const raster = document.createElement('canvas');
      raster.width = wall ? W : 1;
      raster.height = wall ? H : 1;
      const ctx = raster.getContext('2d')!;
      ctx.fillStyle = sky.color;
      ctx.fillRect(0, 0, W, H);
      if (wall) {
        const s = Math.max(W / wall.width, H / wall.height);
        ctx.globalCompositeOperation = 'multiply';
        ctx.drawImage(
          wall,
          (W - wall.width * s) / 2,
          ((H - wall.height * s) * sky.y) / 100,
          wall.width * s,
          wall.height * s,
        );
      }
      bind(raw);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, raster);
      if (wall)
        for (const t of [xblur, yblur]) {
          bind(t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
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
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, W, H);
    gl.useProgram(blur.p);
    gl.uniform1i(blur.loc['span'], span);
    for (const [input, output, dx, dy] of [
      [raw, xblur, 1, 0],
      [xblur, yblur, 0, 1],
    ] as const) {
      bind(input);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, output, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Incomplete blur target');
      gl.uniform2i(blur.loc['axis'], dx, dy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    soft = yblur;
  }
  function render(
    sky: Scene,
    wall: HTMLImageElement | null,
    pale: boolean,
    cfg: GlassParams,
    items: (SurfaceNode & { el: HTMLElement })[],
    prefix: string,
  ) {
    if (gl.isContextLost()) throw Error('WebGL context lost');
    const scale = Math.min(0.75, 1400 / sky.clientWidth);
    upload(
      wall,
      sky,
      Math.round(sky.clientWidth * scale),
      Math.round(sky.clientHeight * scale),
      Math.round(cfg.blur * scale),
    );
    const dirty = [];
    for (const item of items) {
      const { el, canvas, kind } = item,
        box = el.getBoundingClientRect(),
        { x, y, width: w, height: h } = box;
      if (!w || !h) continue;
      const iw = Math.ceil(w * 1.25),
        ih = Math.ceil(h * 1.25);
      const r = Math.min(w / 2, h / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius));
      el.style.setProperty(prefix + 'opacity', String(Math.min(1, cfg.rim / 100)));
      el.style.setProperty(prefix + 'angle', cfg.angle + 180 + 'deg');
      el.style.setProperty(prefix + 'line', 0.65 + cfg.width * 0.034 + 'px');
      if (prefix === '--lg-rim-') el.toggleAttribute('data-lg-light', pale);
      if (!r) continue;
      const stamp = [
        revision,
        wall ? x : 0,
        wall ? y : 0,
        w,
        h,
        r,
        kind,
        pale,
        cfg.bend,
        cfg.rim,
        cfg.angle,
        cfg.width,
        cfg.tint,
      ].join();
      if (stamps.get(canvas) !== stamp) dirty.push({ ...item, stamp, iw, ih, x, y, w, h, r });
    }
    if (!dirty.length) return;
    const width = Math.max(...dirty.map((item) => item.iw)),
      height = Math.max(...dirty.map((item) => item.ih));
    if (stage.width < width) stage.width = width;
    if (stage.height < height) stage.height = height;
    if (gl.drawingBufferWidth < width || gl.drawingBufferHeight < height)
      throw Error('GPU canvas size exceeded');
    for (const item of dirty) {
      const { canvas, stamp, iw, ih, x, y, w, h, r, kind } = item;
      const u = pane;
      gl.useProgram(u.p);
      gl.viewport(0, 0, iw, ih);
      bind(raw);
      gl.uniform1i(u.loc['src'], 0);
      gl.uniform2f(u.loc['origin'], x, y);
      gl.uniform1f(u.loc['height'], ih);
      gl.uniform1f(u.loc['bend'], cfg.bend);
      gl.uniform1i(u.loc['pale'], pale ? 1 : 0);
      gl.uniform1f(u.loc['scale'], scale);
      bind(soft, 1);
      gl.uniform1i(u.loc['frost'], 1);
      const a = (cfg.angle * Math.PI) / 180;
      gl.uniform2f(u.loc['lightDir'], Math.sin(a), -Math.cos(a));
      gl.uniform2f(u.loc['size'], w, h);
      gl.uniform1f(u.loc['radius'], r);
      gl.uniform1f(u.loc['strength'], cfg.rim / 100);
      gl.uniform1f(u.loc['bandWidth'], cfg.width);
      gl.uniform1f(u.loc['tint'], cfg.tint / 100);
      gl.uniform1i(u.loc['card'], kind === 'card' ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (canvas.width !== iw) canvas.width = iw;
      if (canvas.height !== ih) canvas.height = ih;
      const out = canvas.getContext('2d')!;
      out.globalCompositeOperation = 'copy';
      out.drawImage(stage, 0, stage.height - ih, iw, ih, 0, 0, iw, ih);
      out.globalCompositeOperation = 'source-over';
      stamps.set(canvas, stamp);
    }
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL draw failed');
  }
  function destroy() {
    disposed = true;
    source = null;
    if (!gl.isContextLost()) {
      for (const t of [raw, xblur, yblur]) gl.deleteTexture(t);
      for (const u of [blur, pane]) gl.deleteProgram(u.p);
      gl.deleteFramebuffer(fbo);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
  return {render, destroy};
}
export function createGlass() {
  const cfg: GlassParams = { ...defaults },
    nodes = new Map<HTMLElement, SurfaceNode>();
  const sky: Scene = {
    get clientWidth() {
      return window.innerWidth;
    },
    get clientHeight() {
      return window.innerHeight;
    },
    color: '#000000',
    y: 50,
  };
  let frame = 0,
    surface: Backdrop | undefined,
    wall: HTMLImageElement | null = null,
    solidColor = '#000000',
    lightSolid = false,
    version = 0,
    closed = false;
  let gpu: ReturnType<typeof makeGlassGPU> | undefined;
  function stopGPU() {
    gpu?.destroy();
    gpu = undefined;
    for (const node of nodes.values()) node.stamp = undefined;
    refresh();
  }
  function setRenderer(mode: GlassRenderer) {
    if (mode === 'webgl' && !gpu) {
      try {
        gpu = makeGlassGPU(stopGPU);
      } catch {
        stopGPU();
      }
    } else if (mode === 'canvas') {
      stopGPU();
    }
    refresh();
  }
  function refresh() {
    if (!closed && !frame) frame = requestAnimationFrame(paint);
  }
  const observer = new ResizeObserver(refresh);
  function set(patch: Partial<GlassParams>) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch))
      throw new TypeError('Expected an object');
    for (const [key, val] of Object.entries(patch)) {
      if (
        !Object.hasOwn(bounds, key) ||
        !Number.isFinite(val) ||
        val < bounds[key as keyof GlassParams][0] ||
        val > bounds[key as keyof GlassParams][1]
      )
        throw new RangeError('Invalid parameter: ' + key);
    }
    Object.assign(cfg, patch);
    refresh();
  }
  function color(value: string) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) throw new TypeError('Expected #RRGGBB');
    version++;
    solidColor = value;
    wall = null;
    const rgb = solidColor
      .slice(1)
      .match(/../g)!
      .map((x) => parseInt(x, 16));
    const [r, g, b] = rgb.map((v) => (v < 11 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    lightSolid = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36;

    sky.color = value;
    refresh();
  }
  async function image(url: string, { y = 50, multiply = '#ffffff' } = {}) {
    if (!Number.isFinite(y) || y < 0 || y > 100 || !/^#[0-9a-f]{6}$/i.test(multiply))
      throw new RangeError('Invalid image parameters');
    const id = ++version,
      img = new Image();
    if (!/^(data:|blob:)/.test(url)) img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    if (id !== version || closed) return false;
    wall = img;
    lightSolid = false;
    sky.y = y;
    sky.color = multiply;
    refresh();
    return true;
  }
  function mount(el: HTMLElement, canvas: HTMLCanvasElement, kind: GlassKind) {
    const move = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--lg-x', e.clientX - rect.left + 'px');
      el.style.setProperty('--lg-y', e.clientY - rect.top + 'px');
    };
    const leave = () => el.style.setProperty('--lg-x', '-300px');
    function unmount() {
      if (nodes.get(el)?.canvas !== canvas) return;
      observer.unobserve(el);
      nodes.delete(el);

      delete el.dataset['lgLight'];
      for (const prop of ['x', 'y', 'rim-angle', 'rim-line', 'rim-opacity'])
        el.style.removeProperty('--lg-' + prop);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    }
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    nodes.set(el, { canvas, kind, unmount });
    observer.observe(el);
    refresh();
    return unmount;
  }
  function paint() {
    frame = 0;
    if (!nodes.size || !sky.clientWidth || !sky.clientHeight) return;
    if (gpu) {
      try {
        gpu.render(
          sky,
          wall,
          lightSolid,
          cfg,
          Array.from(nodes, ([el, entry]) => ({ el, ...entry })),
          '--lg-rim-',
        );
        return;
      } catch {
        stopGPU();
      }
    }
    const sw = sky.clientWidth,
      sh = sky.clientHeight,
      scale = Math.min(0.75, 1400 / sw),
      W = Math.round(sw * scale),
      H = Math.round(sh * scale);
    const cacheKey = [W, H, cfg.blur, solidColor, Boolean(wall)].join();
    if (!wall && surface?.key !== cacheKey) {
      const pixels = new Uint8ClampedArray(
        solidColor
          .slice(1)
          .match(/../g)!
          .map((x) => parseInt(x, 16)),
      );
      surface = { key: cacheKey, wall, pixels, frosted: pixels };
    }
    if (wall && (surface?.key !== cacheKey || surface.wall !== wall)) {
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const ctx = off.getContext('2d', { willReadFrequently: true })!,
        ratio = Math.max(W / wall.width, H / wall.height);
      ctx.fillStyle = sky.color;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(
        wall,
        (W - wall.width * ratio) / 2,
        ((H - wall.height * ratio) * sky.y) / 100,
        wall.width * ratio,
        wall.height * ratio,
      );
      const pixels = ctx.getImageData(0, 0, W, H).data;
      // A separable box blur keeps the frosted backdrop smooth across rendering engines.
      const radius = Math.round(cfg.blur * scale),
        tmp = new Uint8ClampedArray(pixels.length),
        frosted = new Uint8ClampedArray(pixels.length);
      function sweep(
        src: Uint8ClampedArray,
        dst: Uint8ClampedArray,
        count: number,
        len: number,
        step: number,
        stride: number,
      ) {
        const width = radius * 2 + 1;
        for (let line = 0; line < count; line++) {
          const base = line * stride;
          for (let channel = 0; channel < 3; channel++) {
            let sum = 0,
              k = base + channel;
            for (let n = -radius; n <= radius; n++) sum += src[k + clamp(n, 0, len - 1) * step];
            for (let j = 0; j < len; j++) {
              dst[k + j * step] = sum / width;
              sum +=
                src[k + Math.min(len - 1, j + radius + 1) * step] - src[k + Math.max(j - radius, 0) * step];
            }
          }
        }
      }
      sweep(pixels, tmp, H, W, 4, W * 4);
      sweep(tmp, frosted, W, H, W * 4, 4);
      surface = { pixels, frosted, key: cacheKey, wall };
    }
    if (!surface) return;
    const { pixels, frosted } = surface;
    function sample(x: number, y: number) {
      if (!wall) return 0;
      return 4 * (clamp(Math.round(y * scale), 0, H - 1) * W + clamp(Math.round(x * scale), 0, W - 1));
    }
    const strength = cfg.rim / 100,
      theta = (cfg.angle * Math.PI) / 180;
    const lx = Math.sin(theta),
      ly = -Math.cos(theta);
    for (const [el, entry] of nodes) {
      const vars = el.style;
      vars.setProperty('--lg-rim-opacity', Math.min(1, strength).toString());
      vars.setProperty('--lg-rim-angle', cfg.angle + 180 + 'deg');
      vars.setProperty('--lg-rim-line', 0.65 + cfg.width * 0.034 + 'px');

      const box = el.getBoundingClientRect(),
        w = box.width,
        h = box.height,
        c = entry.canvas,
        r = Math.min(w / 2, h / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius));
      if (!w || !h || !r) continue;
      el.toggleAttribute('data-lg-light', lightSolid);
      const stamp = [
        wall ? box.x : 0,
        wall ? box.y : 0,
        w,
        h,
        r,
        entry.kind,
        cfg.tint,
        cfg.bend,
        cfg.rim,
        cfg.width,
        cfg.angle,
      ].join();
      if (entry.stamp === stamp && entry.surface === surface) continue;
      entry.stamp = stamp;
      entry.surface = surface;
      const dp = 1.25,
        iw = (c.width = Math.ceil(w * dp)),
        ih = (c.height = Math.ceil(h * dp)),
        out = c.getContext('2d')!,
        img = out.createImageData(iw, ih),
        buf = img.data;
      const edge = Math.min(r * 0.65, 16),
        t = cfg.tint * 0.01,
        isWidget = entry.kind === 'card';
      for (let j = 0, k = 0; j < ih; j++)
        for (let i = 0; i < iw; i++, k += 4) {
          const x = (i + 0.5) / dp,
            y = (j + 0.5) / dp,
            dx = x - clamp(x, r, w - r),
            dy = y - clamp(y, r, h - r);
          const norm = Math.sqrt(dx * dx + dy * dy),
            d = Math.max(0, r - norm);
          const u = Math.max(0, 1 - d / edge),
            q = u * u,
            shift = (q * cfg.bend * 0.83) / (norm || 1);
          const ix = sample(box.x + x - shift * dx, box.y + y - shift * dy),
            a = sample(box.x + x, box.y + y);
          // The highlight follows the rounded normal independently of optical displacement.
          const light = (dx * lx + dy * ly) / (norm || 1);
          const band = Math.max(0, 1 - d / Math.min(cfg.width, r));
          const glow = strength * (band * band * (22 + 20 * light) + Math.pow(band, 10) * (55 + 45 * light));
          const dark = lightSolid
            ? 0.035
            : isWidget
              ? 0.16 + Math.max(0, frosted[a + 1] - 140) * 0.0025
              : 0.05;
          for (let z = 0; z < 3; z++) {
            const color = frosted[a + z] * (1 - q) + pixels[ix + z] * q;
            buf[k + z] = color * (1 - dark - t * 0.45) + t * (118 + z * 17) + [0, 9, 26][z] * dark + glow;
          }
          buf[k + 3] = 255;
        }
      out.putImageData(img, 0, 0);
    }
  }
  function destroy() {
    closed = true;
    gpu?.destroy();
    version++;
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('resize', refresh);
    window.removeEventListener('scroll', onScroll, true);
    for (const entry of nodes.values()) entry.unmount();

    surface = undefined;
    wall = null;
  }
  window.addEventListener('resize', refresh);
  function onScroll() {
    if (wall) refresh();
  }
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });
  return {
    mount,
    set,
    color,
    image,
    setRenderer,
    getRenderer: (): GlassRenderer => (gpu ? 'webgl' : 'canvas'),
    get: () => ({ ...cfg }),
    refresh,
    destroy,
  };
}
