import * as T from 'three'
import {v,obj,group,egg,flat,ink,pi,sin,cos,loop,raster,stroke,cl,mix,curve} from './atelier.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// A hand-wound watch. In case space X points to the crown, Y up the
// twelve o'clock strap and Z through the dial and domed crystal.
const dark=flat(0x211e1a),rim=flat(0x443b30),tan=flat(0x775839)
const vert=`
 varying vec3 N,P,W;
 void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  N=normalMatrix*normal;P=position;
  W=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*mv;
 }`
function polish(brushed=0,crystal=false){
 const mat=new T.ShaderMaterial({vertexShader:vert,transparent:crystal,depthWrite:!crystal,
   uniforms:{brush:{value:brushed}},
   defines:crystal?{CRYSTAL:1}:{},fragmentShader:`
 varying vec3 N,P,W;uniform float brush;
 float soft(float a,float b,float w,float x){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
 void main(){
   vec3 n=normalize(N);
   vec3 r=reflect(vec3(0.,0.,-1.),n);
   vec3 world=normalize(W);
   float h=r.y-.32*r.x;
   float ceiling=smoothstep(-.3,.1,h);
   float highlight=soft(.236,.839,.046+brush*.19,h)+.91*soft(-.908,-.76,.029,h);
   float window=soft(-.614,-.338,.034,r.x+.24*r.y)*soft(.135,.951,.18,r.z);
   float black=soft(-.14,.073,.032+brush*.09,r.x+r.y*.7);
   float rim=pow(1.-abs(n.z),2.);
   #ifdef CRYSTAL
     float reflection=soft(.048,.164,.047,h-.374*r.x)*smoothstep(-.113,.163,-r.x);
     float band=soft(-.196,-.082,.018,h)*smoothstep(.061,.181,r.x);
     float opacity=clamp(.011+.254*reflection+.176*band+.67*rim,0.,.82);
     gl_FragColor=vec4(vec3(.99,.975,.91),opacity);
   #else
     float environment=.122+.241*ceiling+.51*highlight+.83*window-.11*black;
     environment+=.068*world.y+.06*rim;
     float line=sin(4740.*(P.z+.018*P.x))*.028*(1.-smoothstep(0.,.002,fwidth(P.z)));
     float value=mix(environment,.39+.25*world.y+line,brush);
     gl_FragColor=vec4(clamp(vec3(1.032,1.,.933)*value+vec3(.029,.018,.009),.045,1.),1.);
   #endif
 }`})
 return mat
}
const bright=polish(.042),satin=polish(.59),glass=polish(0,true)
const leather=new T.ShaderMaterial({side:T.DoubleSide,vertexShader:vert,fragmentShader:`
 varying vec3 N,P,W;
 float noise(vec2 f){
   vec2 i=floor(f),t=fract(f);
   t=t*t*(3.-2.*t);
   vec4 q=fract(sin(dot(i,vec2(3.7,95.)) + vec4(0.,3.7,95.,98.7))*19874.3);
   return mix(mix(q.x,q.y,t.x),mix(q.z,q.w,t.x),t.y);
 }
 void main(){
   vec3 n=normalize(N);
   float a=atan(P.y,P.z+.236);
   vec2 pos=vec2(P.x,a*.228);
   float grain=.51*noise(pos*170.)+.33*noise(pos*373.)+.16*noise(pos*811.);
   float fold=sin(290.*pos.y+1.28*noise(pos*59.));
   float light=clamp(.32+.66*dot(n,vec3(-.53,.78,.38)),.0,1.);
   float gloss=pow(max(0.,dot(n,normalize(vec3(-.48,.3,.793)))),16.);
   float edge=smoothstep(.069,.079,abs(P.x));
   float wear=.049+.089*light+.091*grain+.018*fold+.208*gloss+.058*edge;
   float stitch=(1.-smoothstep(.0011,.0025,abs(abs(P.x)-.064))) * smoothstep(-.21,.1,cos(85.*a));
   gl_FragColor=vec4(vec3(1.05,.804,.627)*wear+vec3(.213,.177,.119)*stitch,1.);
 }`})
function makeDial(){
 return raster(1024,1024,c=>{
   c.translate(512,512);c.scale(2,2)
   const g=c.createRadialGradient(-52,-48,19,0,0,252)
   g.addColorStop(0,'#fffcee');g.addColorStop(.77,'#f1eadb')
   g.addColorStop(.91,'#eae0c9');g.addColorStop(1,'#a5957b')
   c.fillStyle=g;c.fillRect(-256,-256,512,512)
   for(const r of [233,239]){
    c.lineWidth=r===239?1.9:.76;c.strokeStyle='#584f43'
    c.beginPath();c.arc(0,0,r,0,2*pi);c.stroke()
   }
   for(let i=0;i<60;i++){
     c.save();c.rotate(i*pi/30)
     c.fillStyle=i%5===0?'#2d2720':'#665846'
     c.fillRect(-1.5,-228,3,i%5===0?13:7)
     c.restore()
   }
   c.fillStyle='#51483c'
   for(const y of [-94,92])c.fillRect(-24,y,48,1.4)
   c.beginPath();c.moveTo(-15,-107);c.lineTo(0,-102);c.lineTo(15,-107);c.lineTo(0,-114);c.closePath();c.fill()
 })
}
function gather(parent,materials){
 for(const mat of materials){
   const parts=parent.children.filter(o=>o.isMesh&&o.material===mat)
   if(parts.length<2)continue
   const geometries=parts.map(o=>{
     o.updateMatrix()
     const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
     g.deleteAttribute('uv')
     g.applyMatrix4(o.matrix)
     parent.remove(o);return g
   })
   obj(parent,mergeGeometries(geometries),mat)
 }
}
function turned(parent,m,section){
 const lathe=new T.LatheGeometry(section.map(([r,z])=>new T.Vector2(r,z)),96)
 const o=obj(parent,lathe,m);o.rotation.x=pi/2
 return o
}
function curvedStrap(parent,s){
 // Tapered, padded leather wraps round the wrist and folds back over the
 // spring bar. The two straight sections start between the lugs.
 const K=80,N=26,pts=[],idx=[]
 const join=.827
 for(let i=0;i<=K;i++){
   const t=i/K,angle=mix(join,pi+.025,t)
   const r=.225+.002*Math.cos(t*7)
   const y0=.171,z0=-.025
   const k=curve(0,.16,t)
   const y=mix(y0+t*.392,r*sin(angle),k)
   const z=mix(z0-t*.521,r*cos(angle)-.232,k)
   const w=mix(.081,.069,curve(.08,.85,t))
   for(let j=0;j<N;j++){
     const a=2*pi*j/N,x=Math.sign(cos(a))*Math.abs(cos(a))**.51*w
     const h=.0121*Math.sign(sin(a))*Math.abs(sin(a))**.607+.0047*(1-(x/w)**2)
     pts.push(x,s*(y+h*sin(angle)),z+h*cos(angle))
     const b=i*N+j,c=i*N+(j+1)%N
     if(i<K)idx.push(b,b+N,c,c,b+N,c+N)
   }
 }
 const g=new T.BufferGeometry()
 g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.computeVertexNormals()
 obj(parent,g,leather)
 const hinge=obj(parent,new T.CylinderGeometry(.008,.008,.186,18),rim,0,.175*s,-.027)
 hinge.rotation.z=pi/2
 for(const i of [-1,1]){
   const path=new T.CatmullRomCurve3([v(.097*i,.112*s,.014),v(.093*i,.151*s,.005),v(.092*i,.176*s,-.017),v(.092*i,.185*s,-.034)])
   const lug=obj(parent,new T.TubeGeometry(path,14,.012,10),bright)
   egg(parent,satin,.104*i,.175*s,-.028,.003,.006,.006)
 }
}
function needle(parent,len,w,z,black,silver,tail=.015){
 const part=group(parent,0,0,z)
 const l=tail
 for(const [side,m] of [[1,black],[-1,silver]]){
   const geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.Float32BufferAttribute([0,-l,.001,0,len,.001,.32*side*w,-l,0,w*side,.024,0],3))
   geo.setIndex(side>0?[0,2,3,0,3,1]:[0,3,2,0,1,3]);geo.computeVertexNormals()
   obj(part,geo,m)
 }
 return part
}
export function wristwatch(root){
 const carrier=group(root);carrier.name='Watch'
 const frame=group(carrier,0,-.082,.232)
 frame.name='Watch case';frame.rotation.z=-pi/2
 for(let s of [-1,1])curvedStrap(frame,s)
 // Stepped case back, brushed middle, polished chamfer and recessed dial.
 turned(frame,dark,[[0,-.021],[.125,-.021],[.156,-.015],[.164,-.009]])
 turned(frame,satin,[[.158,-.013],[.167,-.009],[.17,.001],[.17,.019],[.168,.024]])
 turned(frame,bright,[[.168,.021],[.172,.025],[.171,.029],[.165,.036],[.156,.04],[.151,.039],[.147,.031]])
 loop(frame,dark,0,0,.023,.169,.0018)
 loop(frame,ink,0,0,.039,.151,.0021)
 loop(frame,satin,0,0,.039,.145,.0021)
 const face=obj(frame,new T.CircleGeometry(.149,96),new T.MeshBasicMaterial({map:makeDial()}),0,0,.032)
 face.name='Ivory dial'
 for(let i=0;i<12;i++){
   const a=i*pi/6
   for(let off of (i?[0]:[-.005,.005])){
     const l=(i%3===0?.033:.026)
     for(let [dx,w,color] of [[0,.0074,ink],[-.002,.0017,bright]]){
       const r=.122-l*.5,offset=off+dx
       const tick=obj(frame,new T.BoxGeometry(w,l,.0022),color,r*sin(a)+offset*cos(a),r*cos(a)-offset*sin(a),dx?.0352:.0336)
       tick.rotation.z=-a
     }
   }
 }
 const crown=group(frame,.179,0,.01)
 crown.rotation.z=-pi/2
 obj(crown,new T.CylinderGeometry(.017,.019,.018,32),satin)
 for(let i=0;i<30;i++){
   const a=i*pi/15
   obj(crown,new T.CylinderGeometry(.0013,.0013,.017,5),bright,.018*sin(a),0,.018*cos(a))
 }
 egg(crown,bright,0,.01,0,.017,.006,.017)
 gather(crown,[bright,satin])
 const handsteel=flat(0x706353)
 const hour=needle(frame,.09,.0082,.038,ink,rim),minute=needle(frame,.119,.0053,.041,ink,handsteel)
 const second=needle(frame,.128,.00154,.044,rim,tan,.041)
 egg(second,rim,0,-.032,0,.0038,.009,.0009)
 egg(frame,bright,0,0,.047,.009,.009,.003)
 egg(frame,ink,0,0,.049,.004,.004,.002)
 // The centre of the crystal clears the moving hands.
 turned(frame,glass,[[.151,.039],[.147,.045],[.132,.049],[.087,.053],[.054,.0545],[0,.0555]])
 gather(frame,[bright,satin,rim,dark,ink])
 hour.name="Hour hand";minute.name="Minute hand";second.name="Sweep hand"
 return p=>{
   const seconds=p.watchTime??p.t
   hour.rotation.z=-(seconds%43200)*pi/21600
   minute.rotation.z=-(seconds%3600)*pi/1800
   second.rotation.z=-(seconds%60)*pi/30
 }
}
