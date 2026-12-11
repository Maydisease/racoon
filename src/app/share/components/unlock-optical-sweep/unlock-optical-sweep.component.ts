import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';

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
 * Single-pass WebGL 2 optical sweep inspired by Gemini's samsyOpticalShader.
 * Combines an organic curved contour wave, pearlescent highlight band, and
 * 45-deg rotated honeycomb 2D SDF particle lattice with turbulence & fBm breathing.
 * Designed for transparent screen-blended compositing directly over live UI
 * without blocking pointer events or capturing DOM screenshots.
 */
const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 FragColor;

uniform vec2 u_resolution;
uniform vec2 u_origin;
uniform float u_progress;
uniform float u_time;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(
    mix(hash12(cell), hash12(cell + vec2(1.0, 0.0)), t.x),
    mix(hash12(cell + vec2(0.0, 1.0)), hash12(cell + vec2(1.0, 1.0)), t.x),
    t.y
  );
}

const mat3 M3_TRIG = mat3(
   0.00,  0.80,  0.60,
  -0.80,  0.36, -0.48,
  -0.60, -0.48,  0.64
);

float fbm3D(vec3 p) {
  vec3 q = p;
  q += 0.35 * sin(q.yzx * 1.4 + vec3(0.0, 2.1, 4.2));
  q += 0.25 * cos(q.zxy * 2.3 + vec3(1.5, 3.7, 0.8));

  float val = 0.0;
  float amp = 0.5;
  const vec3 dir1 = vec3(0.81, 0.43, -0.39);
  const vec3 dir2 = vec3(-0.42, 0.77, 0.48);
  const vec3 dir3 = vec3(0.41, -0.47, 0.78);

  for (int i = 0; i < 3; i++) {
    float d1 = dot(q, dir1);
    float d2 = dot(q, dir2);
    float d3 = dot(q, dir3);

    float wave = sin(d1) * cos(d2) + sin(d2) * cos(d3) + sin(d3) * cos(d1);
    wave += 0.3 * sin(d1 * 1.3 - d2 * 1.7 + d3 * 1.1);

    val += amp * wave;
    q = M3_TRIG * q * 1.97 + vec3(1.71, 2.93, 4.17);
    q += 0.15 * sin(q.yzx * 1.8);
    amp *= 0.5;
  }
  return val * 0.6;
}

vec2 turbulenceNoise2D(vec2 p) {
  vec3 p1 = vec3(p.x * 3.6 + 12.34, p.y * 4.0 + 56.78, (p.x + p.y) * 2.4 + 91.23);
  vec3 p2 = p1 + vec3(74.52, 128.6, 140.1);
  vec2 val = vec2(dot(sin(p1), vec3(1.0)), dot(sin(p2), vec3(1.0)));

  p1 *= 2.0; p2 *= 2.0;
  val += 0.5 * vec2(dot(sin(p1), vec3(1.0)), dot(sin(p2), vec3(1.0)));

  p1 *= 2.0; p2 *= 2.0;
  val += 0.25 * vec2(dot(sin(p1), vec3(1.0)), dot(sin(p2), vec3(1.0)));

  return val * 0.57142857;
}

float evalContourField(vec2 uv, float aspect) {
  // Expand radially from u_origin (default left-middle (-0.02, 0.5), or clicked nav button)
  vec2 delta = (uv - u_origin) * vec2(aspect, 1.0);
  vec2 d00 = (vec2(0.0, 0.0) - u_origin) * vec2(aspect, 1.0);
  vec2 d10 = (vec2(1.0, 0.0) - u_origin) * vec2(aspect, 1.0);
  vec2 d01 = (vec2(0.0, 1.0) - u_origin) * vec2(aspect, 1.0);
  vec2 d11 = (vec2(1.0, 1.0) - u_origin) * vec2(aspect, 1.0);
  float maxR = max(max(length(d00), length(d10)), max(length(d01), length(d11)));
  float radial = length(delta) / max(0.001, maxR);

  vec2 p = uv * vec2(clamp(aspect, 0.85, 2.4), 1.0);
  float broad = valueNoise(p * 2.25 + vec2(8.3, 1.7)) - 0.5;
  float detail = valueNoise(p * 5.2 + vec2(2.3, 9.5)) - 0.5;
  float angle = atan(delta.y, max(0.0001, abs(delta.x)));
  float bend = 0.042 * sin(angle * 3.0 + 0.45)
             + 0.105 * broad
             + 0.038 * detail;
  float bendScale = smoothstep(0.0, 0.2, radial);
  return clamp(radial + bend * bendScale, 0.0, 1.25);
}

float evalBandLuma(float field, float scanPos, float bandWidth, float envelope) {
  float band = smoothstep(bandWidth, 0.0, abs(field - scanPos));
  return pow(max(0.0, band), 1.25) * envelope;
}

vec3 evalParticlesSDF(
  vec2 uv,
  vec2 canvasRes,
  float aspect,
  float scanPos,
  float bandWidth,
  float envelope,
  float time
) {
  // 45 deg rotated honeycomb lattice matching Gemini optical shader
  const float cA = 0.70710678;
  const float sA = -0.70710678;
  const mat2 rotMat = mat2(cA, -sA, sA, cA);
  const mat2 unrotMat = mat2(cA, sA, -sA, cA);

  const float spacing = 0.56;
  const float invSpacing = 1.0 / spacing;
  const float uvMultiplier = 0.042;
  const float dispForceHalf = 0.65;
  const float minStableRadius = 0.08;
  const float baseDotSize = 56.0;
  const float innerFeatherCircle = 0.48;

  // Subtle microscopic RGB chromatic dispersion
  const vec2 rgbShiftVec = vec2(0.042, 0.022);

  vec2 basePixel = (uv - 0.5) * canvasRes * 0.1;
  vec2 pUnrot = unrotMat * basePixel;
  float centerRowF = floor(pUnrot.y * invSpacing + 0.5);

  const float maxRawRadius = baseDotSize * 0.002 * 1.85;
  const float maxDotRadius = max(minStableRadius, maxRawRadius);
  const float maxOuterRadius = maxDotRadius * 1.12;
  const float maxOuterRadiusSq = maxOuterRadius * maxOuterRadius;
  const float preNoiseRadius = maxOuterRadius + dispForceHalf * 1.41421356 + 0.05;
  const float preNoiseRadiusSq = preNoiseRadius * preNoiseRadius;

  const int searchRad = 2;
  const vec2 cStep = rotMat * vec2(spacing, 0.0);
  vec2 turbDrift = vec2(time * 0.24, time * 0.21);
  vec3 waveDrift = vec3(time * 0.42, time * 0.38, time * 0.32);

  vec3 accumWeights = vec3(0.0);

  for (int r = -searchRad; r <= searchRad; r++) {
    float row = centerRowF + float(r);
    float isEven = 1.0 - fract(row * 0.5) * 2.0;
    float offsetHoneycomb = isEven * spacing * 0.5;

    float centerColF = floor((pUnrot.x - offsetHoneycomb) * invSpacing + 0.5);
    float startCol = centerColF - float(searchRad);
    vec2 localStart = vec2(startCol * spacing + offsetHoneycomb, row * spacing);
    vec2 gridCenter = rotMat * localStart;

    for (int cIdx = 0; cIdx <= searchRad * 2; cIdx++) {
      vec2 preDiff = basePixel - gridCenter;
      if (dot(preDiff, preDiff) >= preNoiseRadiusSq) {
        gridCenter += cStep;
        continue;
      }

      vec2 sampleP = gridCenter * uvMultiplier + turbDrift;
      vec2 rawNoise2D = turbulenceNoise2D(sampleP);
      vec2 normNoise2D = clamp(rawNoise2D * 0.5 + 0.5, 0.0, 1.0);
      vec2 smoothNoise2D = smoothstep(0.0, 0.74, normNoise2D);
      vec2 noiseDisp = (smoothNoise2D * 2.0 - 1.0) * dispForceHalf;

      vec2 displacedCenter = gridCenter + noiseDisp;
      vec2 diff = basePixel - displacedCenter;
      float distGSq = dot(diff, diff);

      if (distGSq < maxOuterRadiusSq * 1.35) {
        vec2 dotUv = displacedCenter * 10.0 / canvasRes + 0.5;
        float fieldAtDot = evalContourField(dotUv, aspect);
        float lumaAtDot = evalBandLuma(fieldAtDot, scanPos, bandWidth, envelope);
        float dotLumaMatte = smoothstep(0.22, 0.64, lumaAtDot);

        if (dotLumaMatte > 0.001) {
          vec2 diffR = diff - rgbShiftVec;
          vec2 diffB = diff + rgbShiftVec;
          float distRSq = dot(diffR, diffR);
          float distBSq = dot(diffB, diffB);

          vec3 noisePos3D = vec3(displacedCenter * 0.085, 0.0) + waveDrift;
          float noiseVal3D = fbm3D(noisePos3D);
          float normN3D = clamp(noiseVal3D * 0.5 + 0.5, 0.0, 1.0);
          float powN3D = pow(max(0.0, normN3D), 2.55);
          float noiseMod = mix(0.26, 1.82, powN3D);

          float rawRadius = baseDotSize * 0.002 * noiseMod;
          float dotRadius = max(minStableRadius, rawRadius);
          float outerRadius = dotRadius * 1.12;

          float minDistSq = min(distGSq, min(distRSq, distBSq));
          if (rawRadius > 0.0001 && minDistSq < outerRadius * outerRadius) {
            float subpixelFade = smoothstep(0.0, minStableRadius, rawRadius);
            float innerRadius = dotRadius * innerFeatherCircle;
            vec3 dists = sqrt(vec3(distRSq, distGSq, distBSq));
            vec3 covRGB = smoothstep(vec3(outerRadius), vec3(innerRadius), dists) * subpixelFade;
            vec3 dotOpacity = covRGB * dotLumaMatte;
            accumWeights = accumWeights + dotOpacity * (1.0 - accumWeights);
          }
        }
      }

      gridCenter += cStep;
    }
  }

  return accumWeights;
}

void main() {
  vec2 canvasRes = max(vec2(1.0), u_resolution);
  float aspect = max(0.001, canvasRes.x / canvasRes.y);

  // Smooth single radial fan expansion from left-middle outward to top-right & bottom-right
  float p = clamp(u_progress, 0.0, 1.0);
  float sCurve = p * p * (3.0 - 2.0 * p);
  float easeOut = 1.0 - pow(1.0 - p, 2.35);
  float eased = mix(sCurve, easeOut, 0.35);

  float scanPos = mix(-0.18, 1.32, eased);
  float envelope = smoothstep(0.0, 0.09, p) * smoothstep(1.0, 0.80, p);
  const float bandWidth = 0.27;

  // Dual crossing travelling sine waves for organic optical ripple
  vec2 wp = vUv * vec2(aspect, 1.0);
  float wA = sin(dot(wp, vec2(0.8, 0.6)) * 5.2 + u_time * 1.6);
  float wB = sin(dot(wp, vec2(-0.6, 0.8)) * 7.1 - u_time * 1.15) * 0.5;
  vec2 rippleUv = vUv + (vec2(-0.6, 0.8) * wA + vec2(0.8, 0.6) * wB) * 0.0038 * envelope;
  float waveMod = 0.5 + 0.5 * clamp((wA + wB) * 0.58, -1.0, 1.0);

  float field = evalContourField(rippleUv, aspect);
  float bandDist = abs(field - scanPos);
  float broad = pow(smoothstep(bandWidth * 1.42, 0.0, bandDist), 1.85) * envelope;

  // Fast GPU early-out outside the sweeping optical curtain (~75% of screen pixels)
  if (broad <= 0.002) {
    FragColor = vec4(0.0);
    return;
  }

  float crest = pow(smoothstep(bandWidth * 0.48, 0.0, bandDist), 1.6) * envelope;

  // Subtle warm-champagne to cool-pearl optical ribbon tint
  float side = clamp((field - scanPos) / bandWidth, -1.0, 1.0);
  vec3 warmPearl = vec3(1.0, 0.962, 0.875);
  vec3 coolPearl = vec3(0.855, 0.935, 1.0);
  vec3 bandTint = mix(coolPearl, warmPearl, smoothstep(-0.65, 0.7, side));

  vec3 highlightRGB = bandTint * (broad * 0.14 + crest * (0.15 + 0.055 * waveMod));

  // Signature 45 deg honeycomb 2D SDF particle stardust inside the wave
  vec3 pWeights = evalParticlesSDF(vUv, canvasRes, aspect, scanPos, bandWidth, envelope, u_time);
  float pAvg = (pWeights.r + pWeights.g + pWeights.b) * 0.3333333;
  vec3 effectiveDots = mix(vec3(pAvg), pWeights, 0.42);
  vec3 pChroma = (pWeights - vec3(pAvg)) * 0.48;
  vec3 particleRGB = (effectiveDots * mix(vec3(1.0, 0.99, 0.96), bandTint, 0.35) + pChroma) * 0.84;

  // Subtle edge feather so the wave breathes cleanly against window chrome
  vec2 edgeDistPx = min(vUv, 1.0 - vUv) * canvasRes;
  float edgeFeather = smoothstep(0.0, 12.0, min(edgeDistPx.x, edgeDistPx.y));

  vec3 outRGB = clamp(highlightRGB + particleRGB, 0.0, 1.0) * edgeFeather;
  float outA = clamp(max(outRGB.r, max(outRGB.g, outRGB.b)), 0.0, 1.0);
  FragColor = vec4(outRGB, outA);
}
`;

const SWEEP_DURATION_MS = 1650;

@Component({
  selector: 'app-unlock-optical-sweep',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #sweepCanvas class="unlock-sweep-canvas" aria-hidden="true"></canvas>`,
  styles: [
    `
      :host {
        position: fixed;
        inset: 0;
        z-index: 280;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        display: block;
      }

      .unlock-sweep-canvas {
        display: block;
        width: 100%;
        height: 100%;
        pointer-events: none;
        mix-blend-mode: screen;
      }
    `,
  ],
})
export class UnlockOpticalSweepComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('sweepCanvas', {static: true})
  private canvasRef!: ElementRef<HTMLCanvasElement>;

  @Input() originX = -0.02;
  @Input() originY = 0.5;
  @Input() triggerSeq = 0;

  @Output() done = new EventEmitter<void>();

  private rafId = 0;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private startTime = 0;
  private destroyed = false;
  private viewReady = false;

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    this.viewReady = true;
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      this.finish();
      return;
    }

    this.zone.runOutsideAngular(() => {
      this.startSweep();
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.viewReady && changes['triggerSeq'] && !changes['triggerSeq'].firstChange) {
      this.startTime = performance.now();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.cleanupWebGL();
  }

  private startSweep(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) {
      this.finish();
      return;
    }

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      depth: false,
      stencil: false,
      antialias: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      this.finish();
      return;
    }

    this.gl = gl;
    const program = this.createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    if (!program) {
      this.cleanupWebGL();
      this.finish();
      return;
    }
    this.program = program;

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      this.cleanupWebGL();
      this.finish();
      return;
    }
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const posLoc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);

    const uResolution = gl.getUniformLocation(program, 'u_resolution');
    const uOrigin = gl.getUniformLocation(program, 'u_origin');
    const uProgress = gl.getUniformLocation(program, 'u_progress');
    const uTime = gl.getUniformLocation(program, 'u_time');

    this.startTime = performance.now();

    const renderFrame = (now: number) => {
      if (this.destroyed || !this.gl || !this.program) {
        return;
      }

      const elapsed = Math.max(0, now - this.startTime);
      const progress = Math.min(1, Math.max(0, elapsed / SWEEP_DURATION_MS));

      const cssW = Math.max(1, canvas.clientWidth || window.innerWidth);
      const cssH = Math.max(1, canvas.clientHeight || window.innerHeight);
      const dpr = Math.min(1.35, Math.max(1, window.devicePixelRatio || 1));
      const targetW = Math.max(1, Math.round(cssW * dpr));
      const targetH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      gl.viewport(0, 0, targetW, targetH);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);
      gl.uniform2f(uResolution, cssW, cssH);
      gl.uniform2f(uOrigin, this.originX, this.originY);
      gl.uniform1f(uProgress, progress);
      gl.uniform1f(uTime, elapsed * 0.001);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (progress >= 1) {
        this.cleanupWebGL();
        this.finish();
        return;
      }
      this.rafId = requestAnimationFrame(renderFrame);
    };

    this.rafId = requestAnimationFrame(renderFrame);
  }

  private createProgram(
    gl: WebGL2RenderingContext,
    vsSource: string,
    fsSource: string,
  ): WebGLProgram | null {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSource);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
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

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    source: string,
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private cleanupWebGL(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    const gl = this.gl;
    if (!gl) return;
    if (this.program) {
      gl.deleteProgram(this.program);
      this.program = null;
    }
    if (this.vao) {
      gl.deleteVertexArray(this.vao);
      this.vao = null;
    }
    if (this.vbo) {
      gl.deleteBuffer(this.vbo);
      this.vbo = null;
    }
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // ignore
    }
    this.gl = null;
  }

  private finish(): void {
    if (this.destroyed) return;
    this.zone.run(() => {
      this.done.emit();
    });
  }
}
