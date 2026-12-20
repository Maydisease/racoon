import * as T from 'three'
import {raster,pi,sin,cos} from './atelier.js'

// Short tapered engraving strokes follow the hand. Use a separate seed so
// the illustration on the paper and the guard hairs never change on reload.
function fur(){
 let seed=3281
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 let map=raster(640,640,c=>{
   c.fillStyle='#606060';c.fillRect(0,0,640,640)
   for(let i=0;i<7300;i++){
     const x=rnd()*640,y=rnd()*640
     const h=(.5+1.1*rnd())*(i<1700?4.5:1.51)
     const w=13+52*rnd(),rise=(rnd()-.5)*18+.117*w*sin(.029*y)
     const value=~~(rnd()<.45?rnd()*51:68+rnd()*182)
     c.fillStyle='rgb('+[value,value,value].join(',')+')'
     for(let dx=x>566?-640:0;dx<=0;dx+=640)
     for(let dy=y>612?-640:0;dy<=(y<28?640:0);dy+=640){
        const a=x+dx,b=y+dy
        c.beginPath();c.moveTo(a,b)
        c.quadraticCurveTo(a+.29*w,b-h*1.732+.39*rise,a+w,b+rise)
        c.quadraticCurveTo(a+.42*w,b+h+.22*rise,a,b);c.fill()
     }
   }
 })
 map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.NoColorSpace
 return map
}
let tex
export function pawShader(digit){
 const mat=new T.ShaderMaterial({
  uniforms:{coat:{value:tex??=fur()},digit:{value:digit}},
  side:T.DoubleSide,
  vertexShader:`
   varying vec3 p,n;
   void main(){
     p=position;n=normalMatrix*normal;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec3 n,p;uniform sampler2D coat;uniform bool digit;
   void main(){
     vec3 N=normalize(n);if(N.z<0.)N=-N;
     vec3 q=digit?p:p*vec3(.258,.256,.184)+vec3(-.34,-.106,-.074);
     float x=q.x+.26*q.z;
     float y=q.y+.27*q.z+.043*sin(x*7.+q.y*3.)+.022*x;
     vec2 uv=vec2(x,y);
     float tuft=texture2D(coat,uv*.864).r;
     float grain=texture2D(coat,uv*1.197+.2).r;
     float light=clamp(.45+.59*dot(N,normalize(vec3(-.29,.925,.46))),.0,1.);
     float tone=mix(.036+.125*tuft,.07+.286*grain+.727*tuft,light);
     tone=mix(tone,smoothstep(.139,.647,tone),.367);
     float crossline=.5+.5*sin(218.*y+2.41*sin(q.x*14.+q.y*5.));
     tone+=.041*crossline;
     float tip=1.-smoothstep(.056,.43,N.z);
     float val=mix(tone,.069,tip*.692);
     gl_FragColor=vec4(vec3(1.06,1.,.91)*val,1.);
   }`
 })
 return mat
}
