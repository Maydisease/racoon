export interface GeniePlayOptions {
  /** 'open' = emerge out of badge (p: 1 -> 0); 'close' = suck into badge (p: 0 -> 1) */
  direction: 'open' | 'close';
  durationMs: number;
  /** Normalized X coordinate of the blue lock badge within the panel (0.08..0.92) */
  anchorU: number;
  /** True when panel is below input (mouth at top edge), false when flipped above input (mouth at bottom edge) */
  fromTop: boolean;
  /** 0.3..1.0 Genie S-curve intensity */
  warpStrength: number;
  /** 0.0..0.95 user-configured glass tint opacity (used to simulate frosted backing during warp) */
  tintOpacity: number;
}

const VERT_SRC = `
precision highp float;

attribute vec2 aGrid;
varying vec2 vUv;
varying float vDepth;

uniform float uProgress;
uniform float uAnchorU;
uniform float uFromTop;
uniform float uStrength;

float sstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

void main() {
  float u = aGrid.x;
  float v = aGrid.y;
  vUv = vec2(u, v);

  // dOrig = 0 at the anchor edge (blue lock badge), 1 at the far edge
  float dOrig = (uFromTop > 0.5) ? v : (1.0 - v);

  // Authentic 2-phase macOS Genie timing:
  // Phase 1 (0.00..0.46): left/right boundaries bend into deep cosine S-curves pointing at the badge.
  // Phase 2 (0.22..1.00): window slides & foreshortens smoothly along those curved S-rails.
  float pinch = sstep(0.0, 0.46, uProgress);
  float slide = sstep(0.22, 1.0, uProgress);

  float d = pow(max(dOrig, 0.0001), 1.0 + 0.36 * slide * uStrength) * (1.0 - slide * 0.985);

  float mouthHalf = mix(0.11, 0.028, uStrength);
  float mouthCenter = clamp(uAnchorU, mouthHalf + 0.02, 1.0 - mouthHalf - 0.02);
  float mouthL = mouthCenter - mouthHalf;
  float mouthR = mouthCenter + mouthHalf;

  // C1-smooth cosine S-curve rail (exact macOS Genie profile)
  float dShaped = pow(clamp(d, 0.0, 1.0), mix(1.0, 0.78, uStrength));
  float sCurve = 0.5 - 0.5 * cos(3.14159265 * dShaped);

  float funnelL = mix(mouthL, 0.0, sCurve);
  float funnelR = mix(mouthR, 1.0, sCurve);

  float pinchEff = pinch * mix(0.55, 1.0, uStrength);
  float xL = mix(0.0, funnelL, pinchEff);
  float xR = mix(1.0, funnelR, pinchEff);

  float x = mix(xL, xR, u);
  float y = (uFromTop > 0.5) ? d : (1.0 - d);

  vDepth = sCurve;

  // Map top-down [0,1]x[0,1] into WebGL clip space [-1,1]x[1,-1]
  vec2 clip = vec2(x * 2.0 - 1.0, 1.0 - y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

varying vec2 vUv;
varying float vDepth;

uniform sampler2D uTex;
uniform float uProgress;
uniform float uTintOpacity;
uniform float uStrength;

void main() {
  vec4 tex = texture2D(uTex, vUv);
  if (tex.a <= 0.004) {
    discard;
  }

  // Smooth tip fade right at the badge mouth so emergence/suction feels effortless
  float tipFade = 1.0 - smoothstep(0.84, 1.0, uProgress);

  // Porter-Duff Source-Over: composite snapshot (straight RGBA) OVER subtle frosted glass base
  // so even low-tint "Apple Liquid" presets stay richly glassy during the ~300ms warp
  float mask = smoothstep(0.02, 0.20, tex.a);
  float frostA = (1.0 - clamp(uTintOpacity, 0.0, 0.95)) * 0.46 * mask;
  vec3 frostRgb = vec3(0.10, 0.12, 0.16);
  float combinedAlpha = tex.a + frostA * (1.0 - tex.a);
  vec3 premulRgb = tex.rgb * tex.a + frostRgb * frostA * (1.0 - tex.a);

  // Subtle liquid specular sheen gliding along the S-curve inflection during peak distortion
  float warpWave = sin(clamp(uProgress, 0.0, 1.0) * 3.14159265);
  float bendGlow = warpWave * (1.0 - abs(vDepth * 2.0 - 1.0)) * 0.075 * uStrength * combinedAlpha;
  vec3 finalPremul = min(premulRgb + vec3(bendGlow), vec3(combinedAlpha));

  gl_FragColor = vec4(finalPremul * tipFade, combinedAlpha * tipFade);
}
`;

export class GenieWarpRenderer {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private indexCount = 0;
  private rafId = 0;
  private runToken = 0;

  private uProgress: WebGLUniformLocation | null = null;
  private uAnchorU: WebGLUniformLocation | null = null;
  private uFromTop: WebGLUniformLocation | null = null;
  private uStrength: WebGLUniformLocation | null = null;
  private uTintOpacity: WebGLUniformLocation | null = null;
  private uTex: WebGLUniformLocation | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.initWebGL();
  }

  get isReady(): boolean {
    return !!this.gl && !!this.program && !!this.texture;
  }

  private initWebGL() {
    const gl = this.canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) return;

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }

    // Build subdivided 28 x 36 mesh for silky C1 cosine S-curves
    const cols = 28;
    const rows = 36;
    const verts: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        verts.push(u, v);
      }
    }
    const indices: number[] = [];
    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i0 = r * stride + c;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    const aGrid = gl.getAttribLocation(prog, 'aGrid');
    gl.enableVertexAttribArray(aGrid);
    gl.vertexAttribPointer(aGrid, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.useProgram(prog);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    this.gl = gl;
    this.program = prog;
    this.texture = tex;
    this.indexCount = indices.length;
    this.uProgress = gl.getUniformLocation(prog, 'uProgress');
    this.uAnchorU = gl.getUniformLocation(prog, 'uAnchorU');
    this.uFromTop = gl.getUniformLocation(prog, 'uFromTop');
    this.uStrength = gl.getUniformLocation(prog, 'uStrength');
    this.uTintOpacity = gl.getUniformLocation(prog, 'uTintOpacity');
    this.uTex = gl.getUniformLocation(prog, 'uTex');
    gl.uniform1i(this.uTex, 0);
  }

  private compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  uploadImage(img: HTMLImageElement, cssWidth: number, cssHeight: number): boolean {
    const gl = this.gl;
    if (!gl || !this.texture) return false;
    const dpr = Math.min(window.devicePixelRatio || 2, 3);
    const bw = Math.max(2, Math.round(cssWidth * dpr));
    const bh = Math.max(2, Math.round(cssHeight * dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    gl.viewport(0, 0, bw, bh);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    return true;
  }

  drawFrame(progress: number, opts: GeniePlayOptions) {
    const gl = this.gl;
    if (!gl || !this.program) return;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(this.uProgress, Math.max(0, Math.min(1, progress)));
    gl.uniform1f(this.uAnchorU, Math.max(0.08, Math.min(0.92, opts.anchorU)));
    gl.uniform1f(this.uFromTop, opts.fromTop ? 1.0 : 0.0);
    gl.uniform1f(this.uStrength, Math.max(0.3, Math.min(1.0, opts.warpStrength)));
    gl.uniform1f(this.uTintOpacity, Math.max(0, Math.min(0.95, opts.tintOpacity)));
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  /**
   * Plays the GPU Genie animation at native display refresh rate (60/120Hz).
   * Resolves `true` if completed cleanly, `false` if cancelled by a newer animation.
   */
  play(opts: GeniePlayOptions): Promise<boolean> {
    this.cancel();
    const token = ++this.runToken;
    const duration = Math.max(120, Math.min(600, opts.durationMs));
    const isOpen = opts.direction === 'open';

    // Draw the exact first frame synchronously before the window unhides to eliminate any 1-frame flash.
    this.drawFrame(isOpen ? 1.0 : 0.0, opts);

    return new Promise((resolve) => {
      const start = performance.now();
      const tick = (now: number) => {
        if (token !== this.runToken) {
          resolve(false);
          return;
        }
        const raw = Math.min(1, (now - start) / duration);
        // Apple-calibrated easing:
        // Open: smooth emergence out of the badge so the S-curve funnel is unmistakably legible & silky
        // Close: crisp suction acceleration straight into the badge
        const eased = isOpen
          ? 1 - Math.pow(1 - raw, 2.15)
          : raw < 0.5
            ? 2 * raw * raw
            : 1 - Math.pow(-2 * raw + 2, 2) / 2;

        const progress = isOpen ? 1.0 - eased : eased;
        this.drawFrame(progress, opts);

        if (raw >= 1) {
          this.rafId = 0;
          resolve(true);
          return;
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    });
  }

  cancel() {
    this.runToken++;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  destroy() {
    this.cancel();
    const gl = this.gl;
    if (gl) {
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.gl = null;
    this.program = null;
    this.texture = null;
  }
}

export function loadImageDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode snapshot image'));
    img.src = dataUrl;
  });
}
