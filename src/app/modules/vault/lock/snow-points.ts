// A single dynamic buffer for the entire snowfall. Keep the infrequently changing
// snowbank on the canvas below it, without copying the whole window each frame.
export function createSnowPoints(base: HTMLCanvasElement, atlas: HTMLCanvasElement, capacity: number) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {alpha: true, antialias: false, depth: false, powerPreference: 'low-power'});
  if (!gl) return;

  const program = gl.createProgram();
  if (!program) return;
  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };
  attach(gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec4 particle;
    layout(location=1) in float tile;
    out vec2 sprite;
    void main() {
      gl_Position = vec4(particle.xy * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
      gl_PointSize = particle.z;
      sprite = vec2(tile, particle.w);
    }`);
  attach(gl.FRAGMENT_SHADER, `#version 300 es
    precision mediump float;
    uniform sampler2D atlas;
    in vec2 sprite;
    out vec4 color;
    void main() {
      vec2 uv = vec2((sprite.x + gl_PointCoord.x) / ${atlas.width / atlas.height}.0, gl_PointCoord.y);
      color = texture(atlas, uv) * sprite.y;
    }`);
  gl.linkProgram(program);
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  const destroy = () => {
    canvas.remove();
    gl.deleteTexture(texture);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  if (!buffer || !texture || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    destroy();
    return;
  }
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const points = new Float32Array(capacity * 5);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, points.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);

  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none';
  base.after(canvas);
  return {
    points, destroy,
    lost: () => gl.isContextLost(),
    draw(count: number) {
      if (canvas.width !== base.width || canvas.height !== base.height) {
        canvas.width = base.width;
        canvas.height = base.height;
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, points, 0, count * 5);
      gl.drawArrays(gl.POINTS, 0, count);
    }
  };
}
