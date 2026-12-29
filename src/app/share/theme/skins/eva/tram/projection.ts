import {Brush, Cel, HEIGHT, WIDTH} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';

type Anchor = {x:number; y:number; size:number};
type GL = WebGL2RenderingContext;

// railProject gives the position on paper and the reciprocal of the
// camera-space depth. Interpolate the texture through depth so that a single
// span has continuous rails, even when seen almost end-on.
const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec2 uv;
out vec2 tex;
void main() {
  tex = uv;
  vec2 p = point.xy * vec2(2.0 / ${WIDTH}.0, -2.0 / ${HEIGHT}.0) + vec2(-1.0, 1.0);
  gl_Position = vec4(p, 0.0, 1.0) / point.z;
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D plate;
in vec2 tex;
out vec4 color;
void main() { color = texture(plate, tex); }`;

function program(gl:GL) {
  const program = gl.createProgram();
  if (!program) return false;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return false;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
  gl.useProgram(program);
  return true;
}

class RailProjection {
  private readonly textures = new Map<Cel,WebGLTexture>();
  private points = new Float32Array(30 * 64);
  private count = 0;
  private failed = false;

  constructor(private canvas:HTMLCanvasElement, private gl:GL) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private upload(img:Cel) {
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) return false;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // As in the prologue, stage transferred bitmaps through a premultiplied
    // canvas. This keeps the transparent gaps in the bridge free of fringes.
    const plate = document.createElement('canvas');
    plate.width = img.width;
    plate.height = img.height;
    const brush = plate.getContext('2d');
    if (!brush) return false;
    brush.drawImage(img, 0, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate);
    plate.width = 0;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    if (gl.getError() !== gl.NO_ERROR) return false;
    this.textures.set(img, texture);
    return true;
  }

  begin(scale:number, img:Cel) {
    const {canvas,gl} = this;
    if (this.failed || gl.isContextLost()) return;
    const w = Math.ceil(scale * WIDTH), h = Math.ceil(scale * HEIGHT);
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    const texture = this.textures.get(img);
    if (texture) gl.bindTexture(gl.TEXTURE_2D, texture);
    else if (!this.upload(img)) {
      this.destroy();
      return;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.count = 0;
    return this;
  }

  private vertex(anchor:Anchor, offset:number, u:number, v:number) {
    const data = this.points;
    data[this.count++] = anchor.x;
    data[this.count++] = anchor.y + offset * anchor.size;
    data[this.count++] = anchor.size;
    data[this.count++] = u;
    data[this.count++] = v;
  }

  strip(a:Anchor, b:Anchor, top:number, height:number, u:number, v:number, du:number, dv:number) {
    if (this.count + 30 > this.points.length) {
      const extended = new Float32Array(this.points.length * 2);
      extended.set(this.points);
      this.points = extended;
    }
    this.vertex(a, top, u, v);
    this.vertex(a, top + height, u, v + dv);
    this.vertex(b, top, u + du, v);
    this.vertex(a, top + height, u, v + dv);
    this.vertex(b, top + height, u + du, v + dv);
    this.vertex(b, top, u + du, v);
  }

  flush(ctx:Brush) {
    if (!this.count) return;
    const gl = this.gl;
    gl.bufferData(gl.ARRAY_BUFFER, this.points.subarray(0, this.count), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, this.count / 5);
    ctx.drawImage(this.canvas, 0, 0, WIDTH, HEIGHT);
  }

  destroy() {
    this.failed = true;
    this.textures.clear();
    this.canvas.width = 0;
    if (!this.gl.isContextLost()) this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

function createProjection() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {antialias:false, depth:false, stencil:false, alpha:true});
  if (!gl) return null;
  if (!program(gl)) {
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  return new RailProjection(canvas, gl);
}

/** Tilted aerial views need overscan outside the paper. Retain the 2D path
 * there, in profile shots and when hardware acceleration is unavailable. */
export function perspective(ctx:Brush, f:ReelFrame, img:Cel, yaw = 0) {
  if (!f.surfaces || f.surfaces.software || Math.abs(yaw) < .045) return;
  const m = ctx.getTransform();
  if (Math.abs(m.b) + Math.abs(m.c) > .0001) return;
  return f.surfaces.get(createProjection)?.begin(Math.min(2, ctx.canvas.width / f.view[2]), img);
}
