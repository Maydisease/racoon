import * as T from 'three'

// The light projection stays attached to the desk when the camera moves.
// Only the single lifting sheet casts onto the two underlying pages.
const light=`
  vec2 onStock(vec3 p){
    vec2 q=p.xy+vec2(-.255,.51)*(p.z-2.);
    return vec2(q.x/6.8+.5,(q.y-1.1)/3.4+.5);
  }
`
export const shadowGLSL=light+`
  uniform sampler2D leafDepth;
  float blocker(vec2 uv,float z){
    float gap=texture2D(leafDepth,uv).r*4.6-z;
    return smoothstep(.012,.07,gap)*(1.-.64*smoothstep(.12,1.8,gap));
  }
  float castShadow(vec3 p,float turn){
    float spread=sin(turn*3.14159265);
    if(spread<.001)return 0.;
    vec2 uv=onStock(p);
    float z=4.6-p.z;
    vec2 dx=vec2(.0029+.009*spread,0.),dy=vec2(0.,.006+.018*spread);
    float center=blocker(uv,z);
    float sides=blocker(uv-dx,z)+blocker(uv+dx,z)+blocker(uv-dy,z)+blocker(uv+dy,z);
    float corners=blocker(uv+dx+dy,z)+blocker(uv+dx-dy,z)+blocker(uv-dx+dy,z)+blocker(uv-dx-dy,z);
    return (.28*center+.135*sides+.045*corners)*smoothstep(.002,.097,spread);
  }
`
export function paperShadow(moving,left,right){
 const depth=new T.WebGLRenderTarget(360,180,{depthBuffer:true,stencilBuffer:false})
 for(const base of [left,right])base.material.uniforms.leafDepth.value=depth.texture
 const caster=new T.Mesh(moving.geometry,new T.ShaderMaterial({
   side:T.DoubleSide,
   vertexShader:light+`
   varying float depth;
   void main(){
     depth=1.-position.z/4.6;
     gl_Position=vec4(2.*onStock(position)-1.,1.-2.*depth,1.);
   }`,
   fragmentShader:`varying float depth;void main(){gl_FragColor=vec4(depth,0.,0.,1.);}`
 }))
 caster.frustumCulled=false
 const ink=new T.Scene();ink.add(caster)
 function cast(renderer,camera){
   if(!moving.visible)return
   const previous=renderer.getRenderTarget()
   renderer.setRenderTarget(depth)
   renderer.render(ink,camera)
   renderer.setRenderTarget(previous)
 }
 return {cast,dispose(){depth.dispose();caster.material.dispose()}}
}
