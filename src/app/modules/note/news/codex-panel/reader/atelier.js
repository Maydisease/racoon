import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {dynamicSurface} from './surface.js'
import {plate} from './cloth-ink.js'
import * as T from 'three'
export const v=(...a)=>new T.Vector3(...a), pi=Math.PI, sin=Math.sin, cos=Math.cos,
cl=(n,a=0,b=1)=>Math.min(b,Math.max(a,n)), mix=(a,b,k)=>a+(b-a)*k, ease=n=>(n=cl(n),n*n*(3-2*n)),
curve=(a,b,t)=>ease((t-a)/(b-a)),win=(t,a,b,c,d)=>curve(a,b,t)*(1-curve(c,d,t))
let seed=125
// Always start the landscape, fur and printed marks from the same seed.
export function resetGrain(){seed=125}
export const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
export const group=(parent,x=0,y=0,z=0)=>{const g=new T.Group();parent?.add(g);g.position.set(x,y,z);return g}
export function obj(parent,geo,mat,x=0,y=0,z=0){
 const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m
}
export const flat=c=>new T.MeshBasicMaterial({color:c,side:T.DoubleSide})
export const ink=flat(0x191510), ivory=flat(0xfffcef), glint=flat(0xffffff), brown=flat(0x645038)
const ball=new T.SphereGeometry(1,24,16)
export function egg(parent,mat,x,y,z,w,h,d){
 let o=obj(parent,ball,mat,x,y,z);o.scale.set(w,h,d);return o
}
export function stroke(parent,mat,coords,r,t=16){
 const curve=new T.CatmullRomCurve3(coords.map(p=>p.isVector3?p:v(...p)))
 return obj(parent,new T.TubeGeometry(curve,t,r,7,false),mat)
}
export function loop(parent,mat,x,y,z,r,d){
 return obj(parent,new T.TorusGeometry(r,d,9,64),mat,x,y,z)
}
export function pigment(tone=1,style=0,hz=1){
 return new T.ShaderMaterial({side:T.DoubleSide,uniforms:{work:{value:plate()},tone:{value:tone},kind:{value:style},hz:{value:hz}},vertexShader:`
 attribute vec3 grain;
 varying vec3 n,p,dye;varying vec2 tex;
 void main(){
   dye=grain;
   tex=uv;p=position;n=normalMatrix*normal;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
 fragmentShader:`
 varying vec3 n,p,dye;varying vec2 tex;uniform sampler2D work;uniform float tone,hz;uniform int kind;
 float band(float x){
   float f=fwidth(x);
   return mix(.5+.5*sin(x*6.283185),.5,smoothstep(.34,1.1,f));
 }
 void main(){
  vec3 N=normalize(n);if(N.z<0.)N=-N;
  float light=dot(N,normalize(vec3(-.51,.83,.48)));
  float rim=1.-smoothstep(.0,.34,N.z);
  vec2 q=vec2(p.x+p.z*.62,p.y-.28*p.z)*hz;
  float h=band((q.y+q.x*.62)*30.+.12*sin(q.x*44.));
  float g=band((q.x-q.y*.51)*39.);
  float diff=clamp(light*.59+.47,0.,1.);
  float hatch=smoothstep(.4,.68,(h*.75+g*.32)*.72+diff*.54);
  float val=tone*(.54+.46*diff)-.27*(1.-hatch);
  vec3 tint=vec3(1.,.977,.922);
  if(kind==1||kind==7){
    bool arm=kind==7;
    vec3 X=arm?dye:p;
    vec2 base=arm?vec2(X.x,X.y):vec2(abs(p.x)-p.z*.43,p.y-.25*p.z);
    base+=.018*vec2(sin(base.y*13.+base.x*5.),sin(base.x*10.-base.y*4.));
    vec3 cut=texture2D(work,base*.918).rgb;
    if(arm){
      // Two overlapping projections keep the weave even across the sleeve cap.
      vec2 flank=vec2(X.x+.14*X.z,X.z+.12);
      flank+=.019*vec2(sin(X.x*6.+X.z*13.),sin(X.x*8.-X.z*6.));
      cut=mix(cut,texture2D(work,flank*.963).rgb,smoothstep(.18,.414,abs(X.y)));
    }
    float occlusion=arm?1.:(.41+.59*smoothstep(.15,.94,abs(p.x)*.43+(2.11-p.y)));
    float value=clamp(diff*.78+.17*pow(N.z,3.),.0,1.);
    float hatch=clamp(.88*cut.r+.5*cut.g+.68*cut.b,0.,1.);
    float sparkle=smoothstep(.28,.91,hatch);
    float weave=.72+.28*band((base.y+.94*base.x)*18.);
    val=tone*(.106+.198*value)+(.064+.228*value)*sparkle*occlusion*weave;
    val+=.029*value;
    if(tone<.15)val=.81*val+.031*value;
    // A narrow chalk stripe follows the grain cut for each panel.
    float stripe=arm?atan(X.z,X.y)*2.387:(abs(X.x)-(tone<.15?.391:.052)*X.y+.094*X.z)*5.63;
    float width=.5*fwidth(stripe);
    float chalk=1.-smoothstep(.021-width,.021+width,abs(fract(stripe)-.5));
    val+=.102*chalk*weave*(.49+.51*value)*(1.-smoothstep(.18,.62,width));
    val*=1.-.51*smoothstep(.21,.8,cut.b*cut.r);
    val*=.46+.54*smoothstep(.01,.53,N.z);
    val+=.012*sin(68.*base.y)*value;
    if(arm){
      float shoulder=smoothstep(.0,.064,abs(X.x-.882));
      val*=.62+.38*shoulder;
      val+=.1*(1.-smoothstep(.0,.028,abs(X.x-.928)))*value;
    }
  }else if(kind==2){
    val=.08+tone*(.14+.54*pow(N.z,3.)+.15*diff)+.35*hatch*pow(max(0.,dot(N,normalize(vec3(-.27,.36,.9)))),26.);
    val+=.18*smoothstep(.9,.99,N.y);
  }else if(kind==3){
    val=tone*(.84+.16*diff)-(.88-.64*diff)*(1.-hatch)+.09*diff;
  }else if(kind==6){
    val=.91+.15*diff-.4*(1.-smoothstep(.23,.68,diff))-.123*(1.-band(q.y*19.));
  }else if(kind==4){
    val=.09+.44*diff+.76*smoothstep(.77,.9,sin(N.x*6.+N.y*4.+N.z*7.));
    tint=vec3(1.,.818,.54);
  }else if(kind==5){
    vec3 cut=texture2D(work,vec2(p.x+.48*p.z,p.y-.51*p.x)*1.27).rgb;
    val=.022+.07*diff+(.117+.469*diff)*smoothstep(.18,.91,cut.r+.63*cut.g);
    val*=.28+.72*smoothstep(.11,.7,N.z);
  }
  val=mix(val,.025,rim*.9);
  gl_FragColor=vec4(mix(vec3(.064,.052,.048),tint,clamp(val,0.,1.)),1.);
 }`})
}
export const suit=pigment(.233,1),wool=pigment(.233,7),lapel=pigment(.098,1),shirt=pigment(.96,3),china=pigment(1,3),gold=pigment(.71,4),ebony=pigment(.125,2),paw=pigment(.2,5),nail=pigment(.05,2),button=pigment(.24,2)
export function asset(kit,name,parent,mat){
 const m=kit.getObjectByName(name)
 if(!m)throw Error('Missing '+name)
 const o=obj(parent,m.geometry,mat)
 o.name=name
 return o
}
// A swept profile. The parallel frame follows the bend, so the cuff doesn't roll over at vertical.
export function sweep(parent,mat,buffers,rings=16,sides=12){
 const geo=new T.BufferGeometry(),P=new T.BufferAttribute(new Float32Array((rings+1)*sides*3),3),indices=[]
 geo.setAttribute('position',P)
 for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
  const a=i*sides+j,b=i*sides+(j+1)%sides
  indices.push(a,b,b+sides,a,b+sides,a+sides)
 }
 geo.setIndex(indices)
 const m=obj(parent,geo,mat),refresh=dynamicSurface(geo,buffers);m.frustumCulled=false
 const X=v(),Y=v(),Z=v(),pt=v()
 const spline=new T.CatmullRomCurve3([],false,'catmullrom',.42)
 const pts=Array.from({length:rings+1},()=>v()),up=v(0,1,0)
 const cx=Array.from({length:sides},(_,j)=>cos(j/sides*2*pi))
 const sy=Array.from({length:sides},(_,j)=>sin(j/sides*2*pi))
 m.bend=(nodes,radius,hint=up,ratio=1)=>{
   spline.points=nodes
   for(let i=0;i<=rings;i++)spline.getPoint(i/rings,pts[i])
   X.copy(hint)
   for(let i=0;i<=rings;i++){
    Z.subVectors(pts[Math.min(rings,i+1)],pts[Math.max(0,i-1)]).normalize()
    if(Math.abs(Z.dot(X))>.996)X.set(.2,.1,1)
    Y.crossVectors(Z,X).normalize();X.crossVectors(Y,Z).normalize()
    const f=i/rings,r=radius(f)
    for(let j=0;j<sides;j++){
      pt.copy(pts[i]).addScaledVector(X,r*cx[j]*ratio).addScaledVector(Y,r*sy[j])
      P.setXYZ(i*sides+j,pt.x,pt.y,pt.z)
    }
   }
   refresh()
 }
 return m
}
export function widths(...values){return f=>{const x=cl(f)*(values.length-1),i=Math.min(Math.floor(x),values.length-2);return mix(values[i],values[i+1],x-i)}}
export function raster(w,h,paint){
 let cvs=document.createElement('canvas');cvs.width=w;cvs.height=h;paint(cvs.getContext('2d'),w,h)
 const tex=new T.CanvasTexture(cvs);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex
}
export function contact(parent,x,y,z,rx,rz,alpha=.7){
 const tex=raster(192,192,c=>{
  const g=c.createRadialGradient(96,96,0,96,96,96)
  g.addColorStop(0,'#241e17ed');g.addColorStop(.62,'#332b2347');g.addColorStop(1,'#241e1700')
  c.fillStyle=g;c.fillRect(0,0,192,192)
  for(let i=0;i<96;i++){c.clearRect(0,2*i,192,1)}
 })
 let o=obj(parent,new T.PlaneGeometry(rx*2,rz*2),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,opacity:alpha}),x,y,z)
 o.rotation.x=-pi/2;return o
}

// Only combine opaque details with a common rigid parent. Keep the glass,
// moving eyelids, paws and every joint in their own coordinate frames.
export function gatherInk(parent,material){
 const pieces=parent.children.filter(o=>o.isMesh&&o.material===material)
 if(pieces.length<2)return
 const surfaces=pieces.map(o=>{
   o.updateMatrix()
   const g=o.geometry.clone().applyMatrix4(o.matrix)
   parent.remove(o)
   return g
 })
 return obj(parent,mergeGeometries(surfaces),material)
}
