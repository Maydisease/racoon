import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
} from '@angular/core';

/**
 * Deterministic multi-octave organic erosion contour shared 1:1 between TypeScript
 * (CSS clip-path polygon on the incoming paper layer) and WebGL2 GLSL
 * (paper-matched fBm ink-dissolve veil straddling the contour seam).
 */
export function evalBurnEasedProgress(p: number): number {
  const t = Math.max(0, Math.min(1, p));
  const easeOut = 1 - Math.pow(1 - t, 2.3);
  const sCurve = t * t * (3 - 2 * t);
  return sCurve * 0.4 + easeOut * 0.6;
}

export function evalBurnHarmonicMod(angle: number, p: number, seed: number): number {
  let m = 0;
  m += 0.095 * Math.sin(angle * 3.0 + seed * 1.7 + p * 0.9);
  m += 0.068 * Math.sin(angle * 5.0 - seed * 2.3 - p * 1.15);
  m += 0.048 * Math.sin(angle * 8.0 + seed * 3.1 + p * 1.35);
  m += 0.030 * Math.sin(angle * 13.0 - seed * 4.7 + p * 1.05);
  m += 0.018 * Math.sin(angle * 21.0 + seed * 6.2 - p * 0.8);
  m += 0.011 * Math.sin(angle * 34.0 - seed * 2.9 + p * 1.25);
  return m;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function evalBurnContourRadius(
  angle: number,
  p: number,
  maxR: number,
  seed: number,
): number {
  const eased = evalBurnEasedProgress(p);
  const baseR = eased * (maxR * 1.18 + 84);
  const modScale =
    smoothstep(0.0, 0.12, p) * (1.0 - 0.15 * smoothstep(0.84, 1.0, p));
  const r = baseR * (1.0 + evalBurnHarmonicMod(angle, p, seed) * modScale);
  return Math.max(0, r);
}

const POLY_VERTS = 128;

export function buildBurnClipPolygon(
  ox: number,
  oy: number,
  p: number,
  maxR: number,
  seed: number,
): string {
  const pts = new Array<string>(POLY_VERTS);
  const step = (Math.PI * 2) / POLY_VERTS;
  for (let i = 0; i < POLY_VERTS; i++) {
    const angle = -Math.PI + i * step;
    const r = evalBurnContourRadius(angle, p, maxR, seed);
    const vx = (ox + Math.cos(angle) * r).toFixed(1);
    const vy = (oy + Math.sin(angle) * r).toFixed(1);
    pts[i] = `${vx}px ${vy}px`;
  }
  return `polygon(${pts.join(',')})`;
}

const VERTEX_SHADER = `#version 300 es
precision highp float;

in vec2 a_pos;
out vec2 vUv;

void main() {
  vUv = a_pos * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * Pure Paper-Ink Organic Erosion Dissolve Shader (WebGL 2, premultiplied alpha).
 * Zero flames, zero charcoal, zero neon — renders a pixel-accurate newsprint-matched
 * organic fBm erosion band straddling the advancing clip-path contour so old ink
 * nibbles away cleanly into warm paper fibers and new typography emerges seamlessly.
 */
const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 FragColor;

uniform vec2 u_resolution;
uniform vec2 u_origin;
uniform float u_maxR;
uniform float u_progress;
uniform float u_seed;
uniform float u_time;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(cell), hash12(cell + vec2(1.0, 0.0)), f.x),
    mix(hash12(cell + vec2(0.0, 1.0)), hash12(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm2D(vec2 p) {
  float val = 0.0;
  float amp = 0.52;
  const mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    val += amp * valueNoise(p);
    p = rot * p * 2.05 + vec2(19.7, 29.3);
    amp *= 0.5;
  }
  return val;
}

float evalEased(float p) {
  float t = clamp(p, 0.0, 1.0);
  float easeOut = 1.0 - pow(1.0 - t, 2.3);
  float sCurve = t * t * (3.0 - 2.0 * t);
  return sCurve * 0.4 + easeOut * 0.6;
}

float evalHarmonicMod(float angle, float p, float seed) {
  float m = 0.0;
  m += 0.095 * sin(angle * 3.0 + seed * 1.7 + p * 0.9);
  m += 0.068 * sin(angle * 5.0 - seed * 2.3 - p * 1.15);
  m += 0.048 * sin(angle * 8.0 + seed * 3.1 + p * 1.35);
  m += 0.030 * sin(angle * 13.0 - seed * 4.7 + p * 1.05);
  m += 0.018 * sin(angle * 21.0 + seed * 6.2 - p * 0.8);
  m += 0.011 * sin(angle * 34.0 - seed * 2.9 + p * 1.25);
  return m;
}

float evalContourR(float angle, float p, float maxR, float seed) {
  float eased = evalEased(p);
  float baseR = eased * (maxR * 1.18 + 84.0);
  float modScale = smoothstep(0.0, 0.12, p) * (1.0 - 0.15 * smoothstep(0.84, 1.0, p));
  return max(0.0, baseR * (1.0 + evalHarmonicMod(angle, p, seed) * modScale));
}

// Matches CSS radial-gradient(ellipse at 52% 28%, #faf8f1 0%, #f7f5ed 65%, #f2f0e7 100%)
vec3 evalPaperColor(vec2 uv) {
  vec2 d = (uv - vec2(0.52, 0.28)) / vec2(0.52, 0.72);
  float t = clamp(length(d), 0.0, 1.0);
  vec3 c0 = vec3(0.9804, 0.9725, 0.9451); // #faf8f1
  vec3 c1 = vec3(0.9686, 0.9608, 0.9294); // #f7f5ed
  vec3 c2 = vec3(0.9490, 0.9412, 0.9059); // #f2f0e7
  return t < 0.65
    ? mix(c0, c1, t / 0.65)
    : mix(c1, c2, (t - 0.65) / 0.35);
}

void main() {
  vec2 pos = vUv * u_resolution;
  vec2 delta = pos - u_origin;
  float dist = length(delta);
  float angle = atan(delta.y, delta.x);
  float contourR = evalContourR(angle, u_progress, u_maxR, u_seed);

  // Signed distance in CSS px from the incoming view's clip-path edge
  float sd = dist - contourR;

  // Fast GPU early-out outside the soft paper-erosion corridor (~85% of pixels)
  if (abs(sd) > 74.0) {
    FragColor = vec4(0.0);
    return;
  }

  float env = smoothstep(0.0, 0.06, u_progress) * smoothstep(1.0, 0.88, u_progress);
  if (env <= 0.001) {
    FragColor = vec4(0.0);
    return;
  }

  // Multi-scale organic paper-fiber erosion fields
  float coarse = fbm2D(pos * 0.026 + vec2(u_seed * 9.7, -u_time * 0.14));
  float medium = fbm2D(pos * 0.072 - vec2(u_time * 0.22, u_seed * 5.3));
  float grain  = valueNoise(pos * 0.28 + vec2(u_seed * 23.1, u_time * 0.3));

  // Organic erosion front: wide, soft paper-colored veil that completely hides the
  // clip-path seam and dissolves old typography into paper fibers while emerging new ink
  float offsetPx = (coarse - 0.5) * 34.0 + (medium - 0.5) * 14.0;
  float bandDist = abs(sd + offsetPx);

  // Solid paper-colored core straddling sd == 0 (guarantees zero visible hard clip edge)
  float seamCover = smoothstep(14.0, 3.0, abs(sd + (coarse - 0.5) * 8.0));

  // Organic nibbled paper-dissolve veil expanding smoothly outward & inward
  float organicVeil = smoothstep(54.0, 7.0, bandDist);
  float erodedAlpha = smoothstep(0.16, 0.78, organicVeil + (medium - 0.48) * 0.42 + (grain - 0.5) * 0.14);

  float alpha = clamp(max(erodedAlpha, seamCover), 0.0, 1.0) * env;

  // Subtle tactile warm-paper depth along the active crest (pure monochromatic paper tone)
  vec3 paper = evalPaperColor(vUv);
  float crest = smoothstep(26.0, 0.0, bandDist) * (0.55 + 0.45 * medium);
  float outerShade = smoothstep(38.0, 4.0, sd + offsetPx) * smoothstep(-4.0, 14.0, sd + offsetPx);

  // Whisper-soft warm archival paper shading + delicate ivory fiber highlight (no fire/color)
  vec3 warmShadow = paper * vec3(0.955, 0.942, 0.918);
  vec3 softIvory  = min(vec3(1.0), paper * vec3(1.018, 1.014, 1.006));
  vec3 col = mix(paper, warmShadow, outerShade * 0.55);
  col = mix(col, softIvory, crest * 0.42);
  col += (grain - 0.5) * 0.016 * alpha;

  col = clamp(col, 0.0, 1.0);
  FragColor = vec4(col * alpha, alpha);
}
`;

export interface PaperBurnPlayOptions {
  originX: number;
  originY: number;
  durationMs?: number;
  seed?: number;
  onFrame: (progress: number, clipPolygon: string) => void;
  onComplete: () => void;
}

@Component({
  selector: 'racoon-paper-burn-transition',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #burnCanvas class="paper-burn-canvas" aria-hidden="true"></canvas>`,
  styles: [
    `
      :host {
        position: absolute;
        inset: 0;
        z-index: 40;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        display: block;
      }

      .paper-burn-canvas {
        display: block;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }
    `,
  ],
})
export class PaperBurnTransitionComponent implements AfterViewInit, OnDestroy {
  @ViewChild('burnCanvas', { static: true })
  private canvasRef!: ElementRef<HTMLCanvasElement>;

  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;

  private uResolution: WebGLUniformLocation | null = null;
  private uOrigin: WebGLUniformLocation | null = null;
  private uMaxR: WebGLUniformLocation | null = null;
  private uProgress: WebGLUniformLocation | null = null;
  private uSeed: WebGLUniformLocation | null = null;
  private uTime: WebGLUniformLocation | null = null;

  private rafId = 0;
  private active = false;
  private contextInitialized = false;
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    // WebGL2 context & GLSL shader compilation are initialized lazily on first transition
    // so entering the Note / Daily module stays instant.
  }

  private ensureContext(): void {
    if (this.contextInitialized) return;
    this.contextInitialized = true;
    this.initContext();
  }

  ngOnDestroy(): void {
    this.stop();
    if (this.gl) {
      if (this.program) this.gl.deleteProgram(this.program);
      if (this.vbo) this.gl.deleteBuffer(this.vbo);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
      this.gl = null;
    }
    this.ctx2d = null;
  }

  play(opts: PaperBurnPlayOptions): void {
    this.stop();

    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      opts.onComplete();
      return;
    }

    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) {
      opts.onComplete();
      return;
    }

    this.zone.runOutsideAngular(() => {
      this.ensureContext();
      this.syncCanvasSize();
      const W = Math.max(1, this.cssW);
      const H = Math.max(1, this.cssH);
      const ox = Math.max(-20, Math.min(W + 20, opts.originX));
      const oy = Math.max(-20, Math.min(H + 20, opts.originY));
      const maxR = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy));
      const durationMs = opts.durationMs ?? 680;
      const seed = opts.seed ?? (Math.random() * 10 + 1.3);
      const startTime = performance.now();

      this.active = true;

      const step = (now: number) => {
        if (!this.active) return;
        const elapsed = now - startTime;
        const p = Math.min(1, Math.max(0, elapsed / durationMs));
        const poly = buildBurnClipPolygon(ox, oy, p, maxR, seed);

        opts.onFrame(p, poly);
        this.renderFrame(ox, oy, maxR, p, seed, elapsed * 0.001);

        if (p < 1) {
          this.rafId = requestAnimationFrame(step);
        } else {
          this.active = false;
          this.rafId = 0;
          this.clearCanvas();
          this.zone.run(() => opts.onComplete());
        }
      };

      opts.onFrame(0, buildBurnClipPolygon(ox, oy, 0, maxR, seed));
      this.renderFrame(ox, oy, maxR, 0, seed, 0);
      this.rafId = requestAnimationFrame(step);
    });
  }

  renderStaticFrame(
    originX: number,
    originY: number,
    progress: number,
    seed = 2.7,
    onFrame?: (progress: number, clipPolygon: string) => void,
  ): void {
    this.stop();
    this.ensureContext();
    this.syncCanvasSize();
    const W = Math.max(1, this.cssW);
    const H = Math.max(1, this.cssH);
    const ox = Math.max(-20, Math.min(W + 20, originX));
    const oy = Math.max(-20, Math.min(H + 20, originY));
    const maxR = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy));
    const poly = buildBurnClipPolygon(ox, oy, progress, maxR, seed);
    if (onFrame) onFrame(progress, poly);
    this.renderFrame(ox, oy, maxR, progress, seed, progress * 0.68);
  }

  stop(): void {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.clearCanvas();
  }

  private initContext(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    if (gl) {
      const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (vs && fs) {
        const prog = gl.createProgram();
        if (prog) {
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          gl.deleteShader(vs);
          gl.deleteShader(fs);
          if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            this.gl = gl;
            this.program = prog;
            this.vao = gl.createVertexArray();
            this.vbo = gl.createBuffer();
            gl.bindVertexArray(this.vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
            gl.bufferData(
              gl.ARRAY_BUFFER,
              new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
              gl.STATIC_DRAW,
            );
            const loc = gl.getAttribLocation(prog, 'a_pos');
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            gl.bindVertexArray(null);

            this.uResolution = gl.getUniformLocation(prog, 'u_resolution');
            this.uOrigin = gl.getUniformLocation(prog, 'u_origin');
            this.uMaxR = gl.getUniformLocation(prog, 'u_maxR');
            this.uProgress = gl.getUniformLocation(prog, 'u_progress');
            this.uSeed = gl.getUniformLocation(prog, 'u_seed');
            this.uTime = gl.getUniformLocation(prog, 'u_time');
            return;
          }
          gl.deleteProgram(prog);
        }
      }
    }

    this.ctx2d = canvas.getContext('2d');
  }

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    src: string,
  ): WebGLShader | null {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  private syncCanvasSize(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
  }

  private clearCanvas(): void {
    if (this.gl) {
      this.gl.viewport(0, 0, this.gl.drawingBufferWidth, this.gl.drawingBufferHeight);
      this.gl.clearColor(0, 0, 0, 0);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    } else if (this.ctx2d) {
      const c = this.canvasRef?.nativeElement;
      if (c) this.ctx2d.clearRect(0, 0, c.width, c.height);
    }
  }

  private renderFrame(
    ox: number,
    oy: number,
    maxR: number,
    p: number,
    seed: number,
    timeSec: number,
  ): void {
    if (this.gl && this.program && this.vao) {
      const gl = this.gl;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);
      gl.uniform2f(this.uResolution, this.cssW, this.cssH);
      gl.uniform2f(this.uOrigin, ox, oy);
      gl.uniform1f(this.uMaxR, maxR);
      gl.uniform1f(this.uProgress, p);
      gl.uniform1f(this.uSeed, seed);
      gl.uniform1f(this.uTime, timeSec);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      return;
    }

    if (this.ctx2d) {
      const ctx = this.ctx2d;
      const c = this.canvasRef?.nativeElement;
      if (!c) return;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.cssW, this.cssH);
      const env = smoothstep(0, 0.06, p) * smoothstep(1, 0.88, p);
      if (env > 0.01) {
        ctx.beginPath();
        const step = (Math.PI * 2) / POLY_VERTS;
        for (let i = 0; i <= POLY_VERTS; i++) {
          const angle = -Math.PI + (i % POLY_VERTS) * step;
          const r = evalBurnContourRadius(angle, p, maxR, seed);
          const x = ox + Math.cos(angle) * r;
          const y = oy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = `rgba(247, 245, 237, ${(0.92 * env).toFixed(3)})`;
        ctx.lineWidth = 28;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
