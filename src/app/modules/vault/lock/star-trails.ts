const TRAILS_PER_ORBIT = 12;
const ARC_SEGMENTS = 20;

interface OrbitTrail {
  radius: number;
  angleRad: number;
  sweepRad: number;
  light: number;
}

interface OrbitGroup {
  period: number;
  phase: number;
  trails: OrbitTrail[];
}

function parseInkRgb(inkRgb: string): [number, number, number] {
  const parts = inkRgb
    .split(/[,\s]+/)
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isFinite(v));
  if (parts.length >= 3) {
    return [
      Math.max(0, Math.min(255, parts[0])) / 255,
      Math.max(0, Math.min(255, parts[1])) / 255,
      Math.max(0, Math.min(255, parts[2])) / 255,
    ];
  }
  return [243 / 255, 247 / 255, 255 / 255];
}

interface GlState {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  ribbonProgram: WebGLProgram;
  headProgram: WebGLProgram;
  ribbonVao: WebGLVertexArrayObject;
  headVao: WebGLVertexArrayObject;
  ribbonGeoBuf: WebGLBuffer;
  headGeoBuf: WebGLBuffer;
  instanceBuf: WebGLBuffer;
  instanceCount: number;
  ribbonLocs: {
    time: WebGLUniformLocation | null;
    viewport: WebGLUniformLocation | null;
    dpr: WebGLUniformLocation | null;
    ink: WebGLUniformLocation | null;
  };
  headLocs: {
    time: WebGLUniformLocation | null;
    viewport: WebGLUniformLocation | null;
    dpr: WebGLUniformLocation | null;
    ink: WebGLUniformLocation | null;
  };
  inkDirty: boolean;
  viewportDirty: boolean;
  lastW: number;
  lastH: number;
  lastDpr: number;
}

function compileProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    if (prog) gl.deleteProgram(prog);
    return null;
  }
  gl.shaderSource(vs, vertSrc);
  gl.compileShader(vs);
  gl.shaderSource(fs, fragSrc);
  gl.compileShader(fs);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

const SHARED_ORBIT_GLSL = `#version 300 es
precision highp float;

uniform float uTime;
uniform vec2 uViewport;

void evalArc(float arcIdx, out vec2 center, out vec2 rotCS) {
  if (arcIdx < 0.5) {
    center = vec2(0.21 * uViewport.x, -0.35 * uViewport.y);
    rotCS = vec2(0.92718385, -0.37460659);
  } else {
    center = vec2(0.84 * uViewport.x, 1.39 * uViewport.y);
    rotCS = vec2(-0.92718385, 0.37460659);
  }
}

vec2 rot2(vec2 p, vec2 cs) {
  return vec2(p.x * cs.x - p.y * cs.y, p.x * cs.y + p.y * cs.x);
}

vec2 pxToNdc(vec2 px) {
  return vec2((px.x / uViewport.x) * 2.0 - 1.0, 1.0 - (px.y / uViewport.y) * 2.0);
}
`;

const RIBBON_VERT = `${SHARED_ORBIT_GLSL}
layout(location = 0) in vec2 aStrip;   // x = u in [0,1], y = side in [-1,1]
layout(location = 1) in vec4 aOrbit;   // radius, angleRad, sweepRad, light
layout(location = 2) in vec4 aMotion;  // period, phaseTotal, arcIdx, brightNorm

out vec2 vUv;
out float vAlpha;

void main() {
  float t = fract((uTime + aMotion.y) / aMotion.x);
  float orbitAlpha = min(min(t / 0.06, (1.0 - t) / 0.06), 1.0);
  if (orbitAlpha <= 0.005) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vUv = vec2(0.0);
    vAlpha = 0.0;
    return;
  }

  float orbitRot = radians(-62.0 + 128.0 * t);
  float u = aStrip.x;
  float theta = 1.57079633 - u * aOrbit.z + aOrbit.y + orbitRot;
  float cs = cos(theta);
  float sn = sin(theta);

  vec2 ellScale = vec2(1.4 * uViewport.x, 1.2 * uViewport.y) * 0.001;
  vec2 pEll = vec2(cs, sn) * aOrbit.x * ellScale;
  vec2 dEll = vec2(-sn, cs) * (-aOrbit.z * aOrbit.x) * ellScale;

  vec2 center;
  vec2 arcRot;
  evalArc(aMotion.z, center, arcRot);

  vec2 posPx = center + rot2(pEll, arcRot);
  vec2 tanPx = rot2(dEll, arcRot);
  float tanLen = length(tanPx);
  vec2 dir = tanLen > 1e-5 ? tanPx / tanLen : vec2(1.0, 0.0);
  vec2 normal = vec2(-dir.y, dir.x);

  float halfExtentCss = 2.2;
  vec2 finalPx = posPx + normal * (aStrip.y * halfExtentCss);
  gl_Position = vec4(pxToNdc(finalPx), 0.0, 1.0);
  vUv = vec2(u, aStrip.y * halfExtentCss);
  vAlpha = aOrbit.w * orbitAlpha;
}
`;

const RIBBON_FRAG = `#version 300 es
precision highp float;

uniform vec3 uInk;
uniform float uDpr;

in vec2 vUv;
in float vAlpha;
out vec4 outColor;

void main() {
  float distPx = abs(vUv.y) * uDpr;
  float halfWidthPx = mix(0.56, 0.18, vUv.x) * uDpr;
  float aa = 0.62;
  float stroke = 1.0 - smoothstep(max(0.0, halfWidthPx - aa), halfWidthPx + aa, distPx);
  float tailFade = pow(clamp(1.0 - vUv.x, 0.0, 1.0), 1.55);
  float headJoin = mix(0.65, 1.0, smoothstep(0.0, 0.035, vUv.x));
  float a = stroke * tailFade * headJoin * vAlpha * 0.88;
  if (a <= 0.002) discard;
  outColor = vec4(uInk * a, a);
}
`;

const HEAD_VERT = `${SHARED_ORBIT_GLSL}
layout(location = 0) in vec2 aQuad;    // [-1,1] x [-1,1]
layout(location = 1) in vec4 aOrbit;   // radius, angleRad, sweepRad, light
layout(location = 2) in vec4 aMotion;  // period, phaseTotal, arcIdx, brightNorm

out vec2 vLocalCss;
out float vAlpha;
out float vBright;

void main() {
  float t = fract((uTime + aMotion.y) / aMotion.x);
  float orbitAlpha = min(min(t / 0.06, (1.0 - t) / 0.06), 1.0);
  if (orbitAlpha <= 0.005) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vLocalCss = vec2(0.0);
    vAlpha = 0.0;
    vBright = 0.0;
    return;
  }

  float orbitRot = radians(-62.0 + 128.0 * t);
  float theta = 1.57079633 + aOrbit.y + orbitRot;
  vec2 ellScale = vec2(1.4 * uViewport.x, 1.2 * uViewport.y) * 0.001;
  vec2 pEll = vec2(cos(theta), sin(theta)) * aOrbit.x * ellScale;

  vec2 center;
  vec2 arcRot;
  evalArc(aMotion.z, center, arcRot);

  float halfBoxCss = 3.4;
  vec2 localCss = aQuad * halfBoxCss;
  vec2 finalPx = center + rot2(pEll, arcRot) + localCss;
  gl_Position = vec4(pxToNdc(finalPx), 0.0, 1.0);
  vLocalCss = localCss;
  vAlpha = aOrbit.w * orbitAlpha;
  vBright = aMotion.w;
}
`;

const HEAD_FRAG = `#version 300 es
precision highp float;

uniform vec3 uInk;
uniform float uDpr;

in vec2 vLocalCss;
in float vAlpha;
in float vBright;
out vec4 outColor;

void main() {
  float rPx = length(vLocalCss) * uDpr;
  float coreR = mix(0.88, 1.32, vBright) * uDpr;
  float aa = 0.55;
  float core = 1.0 - smoothstep(max(0.0, coreR - aa), coreR + aa, rPx);
  float glintSigma = 1.5 * uDpr;
  float glint = exp(-(rPx * rPx) / (2.0 * glintSigma * glintSigma)) * 0.22;
  float a = clamp((core * 1.42 + glint) * vAlpha, 0.0, 1.0);
  if (a <= 0.002) discard;
  outColor = vec4(uInk * a, a);
}
`;

/**
 * Analytical GPU WebGL2 star-trail renderer with native Retina sharpness.
 * Zero per-frame CPU buffer uploads: all 264 trails + heads advance on the GPU
 * via a single `uTime` uniform in two instanced draw calls, with crisp Canvas 2D
 * vector fallback if WebGL2 is unavailable.
 */
export class StarTrails {
  private starSimTime = 0;
  private inkRgb: string;
  private inkVec: [number, number, number];
  private glState?: GlState;

  private readonly orbits: OrbitGroup[] = [
    {period: 52, phase: 27}, {period: 48, phase: 7}, {period: 59, phase: 38},
    {period: 46, phase: 18}, {period: 55, phase: 25}, {period: 64, phase: 48},
    {period: 50, phase: 9}, {period: 62, phase: 33}, {period: 53, phase: 14},
    {period: 58, phase: 40}, {period: 67, phase: 29},
  ].map((orbit, group, groups) => ({
    ...orbit,
    trails: Array.from({length: TRAILS_PER_ORBIT}, (_, band) => {
      const index = band * groups.length + (group + band * 7) % groups.length;
      const radius = 269 + 225 * index / (groups.length * TRAILS_PER_ORBIT);
      // Golden-ratio spacing avoids lining up the heads of adjacent trails.
      const angle = (index * .618034 % 1 - .5) * 90;
      const light = .16 + .28 * ((index * 17 % 31) / 30) ** 2;
      const long = index % 5 < 2;
      return {
        radius,
        angleRad: (angle * Math.PI) / 180,
        sweepRad: ((long ? 15 : 7) * Math.PI) / 180,
        light,
      };
    }),
  }));

  constructor(baseCanvas: HTMLCanvasElement, inkRgb: string) {
    this.inkRgb = inkRgb;
    this.inkVec = parseInkRgb(inkRgb);
    this.glState = this.initWebGl(baseCanvas);
  }

  /** `0` signals native display vsync (60fps on 60Hz, 120fps on ProMotion) when WebGL2 is active. */
  get fps(): number {
    return this.glState ? 0 : 60;
  }

  get uses2dCanvas(): boolean {
    return !this.glState;
  }

  scale(): number {
    return Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, 2);
  }

  setInk(inkRgb: string) {
    if (this.inkRgb === inkRgb) return;
    this.inkRgb = inkRgb;
    this.inkVec = parseInkRgb(inkRgb);
    if (this.glState) {
      this.glState.inkDirty = true;
    }
  }

  private initWebGl(baseCanvas: HTMLCanvasElement): GlState | undefined {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    });
    if (!gl) return undefined;

    const ribbonProgram = compileProgram(gl, RIBBON_VERT, RIBBON_FRAG);
    const headProgram = compileProgram(gl, HEAD_VERT, HEAD_FRAG);
    const ribbonVao = gl.createVertexArray();
    const headVao = gl.createVertexArray();
    const ribbonGeoBuf = gl.createBuffer();
    const headGeoBuf = gl.createBuffer();
    const instanceBuf = gl.createBuffer();

    if (!ribbonProgram || !headProgram || !ribbonVao || !headVao || !ribbonGeoBuf || !headGeoBuf || !instanceBuf) {
      if (ribbonProgram) gl.deleteProgram(ribbonProgram);
      if (headProgram) gl.deleteProgram(headProgram);
      if (ribbonVao) gl.deleteVertexArray(ribbonVao);
      if (headVao) gl.deleteVertexArray(headVao);
      if (ribbonGeoBuf) gl.deleteBuffer(ribbonGeoBuf);
      if (headGeoBuf) gl.deleteBuffer(headGeoBuf);
      if (instanceBuf) gl.deleteBuffer(instanceBuf);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return undefined;
    }

    // Static ribbon strip geometry: (ARC_SEGMENTS + 1) * 2 vertices
    const stripVerts = new Float32Array((ARC_SEGMENTS + 1) * 4);
    for (let i = 0; i <= ARC_SEGMENTS; i++) {
      const u = i / ARC_SEGMENTS;
      const offset = i * 4;
      stripVerts[offset] = u;
      stripVerts[offset + 1] = -1;
      stripVerts[offset + 2] = u;
      stripVerts[offset + 3] = 1;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonGeoBuf);
    gl.bufferData(gl.ARRAY_BUFFER, stripVerts, gl.STATIC_DRAW);

    // Static star head quad geometry
    const quadVerts = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, headGeoBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

    // Static instance buffer for both corner arcs (264 instances * 8 floats)
    const arcOffsets = [0, 13];
    const totalInstances = arcOffsets.length * this.orbits.length * TRAILS_PER_ORBIT;
    const instances = new Float32Array(totalInstances * 8);
    let cursor = 0;
    for (let arcIdx = 0; arcIdx < arcOffsets.length; arcIdx++) {
      const phaseOffset = arcOffsets[arcIdx];
      for (const orbit of this.orbits) {
        for (const trail of orbit.trails) {
          instances[cursor++] = trail.radius;
          instances[cursor++] = trail.angleRad;
          instances[cursor++] = trail.sweepRad;
          instances[cursor++] = trail.light;
          instances[cursor++] = orbit.period;
          instances[cursor++] = orbit.phase + phaseOffset;
          instances[cursor++] = arcIdx;
          instances[cursor++] = Math.max(0, Math.min(1, (trail.light - 0.16) / 0.28));
        }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STATIC_DRAW);

    const bindInstances = () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
      gl.vertexAttribDivisor(2, 1);
    };

    // Ribbon VAO
    gl.bindVertexArray(ribbonVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonGeoBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    bindInstances();

    // Head VAO
    gl.bindVertexArray(headVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, headGeoBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    bindInstances();

    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    canvas.className = 'lock-scene';
    canvas.setAttribute('data-scene', 'star-trails');
    for (const attr of Array.from(baseCanvas.attributes)) {
      if (attr.name.startsWith('_ngcontent-')) {
        canvas.setAttribute(attr.name, attr.value);
      }
    }
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    baseCanvas.after(canvas);

    return {
      canvas,
      gl,
      ribbonProgram,
      headProgram,
      ribbonVao,
      headVao,
      ribbonGeoBuf,
      headGeoBuf,
      instanceBuf,
      instanceCount: totalInstances,
      ribbonLocs: {
        time: gl.getUniformLocation(ribbonProgram, 'uTime'),
        viewport: gl.getUniformLocation(ribbonProgram, 'uViewport'),
        dpr: gl.getUniformLocation(ribbonProgram, 'uDpr'),
        ink: gl.getUniformLocation(ribbonProgram, 'uInk'),
      },
      headLocs: {
        time: gl.getUniformLocation(headProgram, 'uTime'),
        viewport: gl.getUniformLocation(headProgram, 'uViewport'),
        dpr: gl.getUniformLocation(headProgram, 'uDpr'),
        ink: gl.getUniformLocation(headProgram, 'uInk'),
      },
      inkDirty: true,
      viewportDirty: true,
      lastW: 0,
      lastH: 0,
      lastDpr: 0,
    };
  }

  draw(ctx: CanvasRenderingContext2D | undefined, w: number, h: number, dt: number) {
    this.starSimTime += dt;
    if (this.glState) {
      if (this.glState.gl.isContextLost()) {
        this.destroyWebGl();
      } else {
        this.drawWebGl(this.glState, w, h);
        return;
      }
    }
    if (ctx) {
      this.draw2dFallback(ctx, w, h);
    }
  }

  private drawWebGl(state: GlState, w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    const {gl, canvas} = state;
    const dpr = this.scale();
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH || state.lastW !== w || state.lastH !== h || state.lastDpr !== dpr) {
      canvas.width = targetW;
      canvas.height = targetH;
      gl.viewport(0, 0, targetW, targetH);
      state.lastW = w;
      state.lastH = h;
      state.lastDpr = dpr;
      state.viewportDirty = true;
    }

    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1. Draw all 264 analytical curved star trails
    gl.useProgram(state.ribbonProgram);
    if (state.viewportDirty) {
      gl.uniform2f(state.ribbonLocs.viewport, w, h);
      gl.uniform1f(state.ribbonLocs.dpr, dpr);
    }
    if (state.inkDirty) {
      gl.uniform3f(state.ribbonLocs.ink, this.inkVec[0], this.inkVec[1], this.inkVec[2]);
    }
    gl.uniform1f(state.ribbonLocs.time, this.starSimTime);
    gl.bindVertexArray(state.ribbonVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (ARC_SEGMENTS + 1) * 2, state.instanceCount);

    // 2. Draw all 264 crisp pinpoint star heads
    gl.useProgram(state.headProgram);
    if (state.viewportDirty) {
      gl.uniform2f(state.headLocs.viewport, w, h);
      gl.uniform1f(state.headLocs.dpr, dpr);
    }
    if (state.inkDirty) {
      gl.uniform3f(state.headLocs.ink, this.inkVec[0], this.inkVec[1], this.inkVec[2]);
    }
    gl.uniform1f(state.headLocs.time, this.starSimTime);
    gl.bindVertexArray(state.headVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, state.instanceCount);

    state.viewportDirty = false;
    state.inkDirty = false;
  }

  /** High-DPI crisp Canvas 2D fallback (direct vector paths, zero upscaled bitmaps). */
  private draw2dFallback(ctx: CanvasRenderingContext2D, w: number, h: number) {
    ctx.clearRect(0, 0, w, h);
    const arcs = [
      {cx: 0.21 * w, cy: -0.35 * h, rot: (-22 * Math.PI) / 180, phaseOffset: 0},
      {cx: 0.84 * w, cy: 1.39 * h, rot: (158 * Math.PI) / 180, phaseOffset: 13},
    ];
    const sx = (1.4 * w) / 1000;
    const sy = (1.2 * h) / 1000;
    const invScale = 1 / Math.max(0.5, (sx + sy) * 0.5);

    for (const arc of arcs) {
      ctx.save();
      ctx.translate(arc.cx, arc.cy);
      ctx.rotate(arc.rot);
      ctx.scale(sx, sy);

      for (const orbit of this.orbits) {
        const period = orbit.period;
        const t = ((((this.starSimTime + orbit.phase + arc.phaseOffset) % period) + period) % period) / period;
        let alpha = 1;
        if (t < 0.06) alpha = t / 0.06;
        else if (t > 0.94) alpha = (1 - t) / 0.06;
        if (alpha <= 0.005) continue;

        const deg = -62 + 128 * t;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.rotate((deg * Math.PI) / 180);

        for (const trail of orbit.trails) {
          const r = trail.radius;
          const startAng = Math.PI / 2 + trail.angleRad;
          const endAng = startAng - trail.sweepRad;
          const x0 = Math.cos(startAng) * r;
          const y0 = Math.sin(startAng) * r;
          const x1 = Math.cos(endAng) * r;
          const y1 = Math.sin(endAng) * r;

          const grad = ctx.createLinearGradient(x0, y0, x1, y1);
          grad.addColorStop(0, `rgba(${this.inkRgb}, ${(0.72 * trail.light).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${this.inkRgb}, 0)`);

          ctx.beginPath();
          ctx.arc(0, 0, r, startAng, endAng, true);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.05 * invScale;
          ctx.stroke();

          ctx.fillStyle = `rgba(${this.inkRgb}, ${Math.min(1, trail.light * 1.35).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x0, y0, 1.15 * invScale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }

  private destroyWebGl() {
    const state = this.glState;
    if (!state) return;
    this.glState = undefined;
    const {gl, canvas} = state;
    canvas.remove();
    gl.deleteVertexArray(state.ribbonVao);
    gl.deleteVertexArray(state.headVao);
    gl.deleteBuffer(state.ribbonGeoBuf);
    gl.deleteBuffer(state.headGeoBuf);
    gl.deleteBuffer(state.instanceBuf);
    gl.deleteProgram(state.ribbonProgram);
    gl.deleteProgram(state.headProgram);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  destroy() {
    this.destroyWebGl();
  }
}
