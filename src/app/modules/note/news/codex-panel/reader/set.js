import * as T from 'three'
import {v,group,obj,pi,sin,cos,rnd,cl,curve,contact,raster,ink} from './atelier.js'
// Crop the original illustration into three small independent ink layers.
// Their coordinates remain in the 1032 × 600 drawing used by the camera.
export function backdrop(root){
 function layer(name,x,y,w,h){
   const el=root.querySelector('.reader-'+name)
   el.width=w*2;el.height=h*2
   Object.assign(el.style,{left:100*x/1032+'%',top:100*y/600+'%',width:100*w/1032+'%',height:100*h/600+'%'})
   const ctx=el.getContext('2d')
   ctx.scale(2,2)
   ctx.translate(-x,-y)
   return ctx
 }
 let c=layer('sun',752,94,116,114)
 c.fillStyle='#c63d29'
 c.save();c.beginPath();c.arc(810,151,55,0,pi*2);c.clip();c.fill()
 for(let i=0;i<680;i++){
  const y=98+rnd()*109,x=746+127*rnd()
  c.clearRect(x,y,rnd()**4*12,.12+rnd()*.72)
 }
 for(let y=166;y<213;y+=2.38)c.clearRect(725+22*rnd(),y,186,(y-164)*.088)
 c.restore()
 c=layer('hills',697,172,295,151)
 function hills(x,y,w,h,fade,offset){
   const line=u=>y-h*(Math.exp(-((u-.55)**2)*21)+.38*Math.exp(-((u-.236)**2)*93)+.32*Math.exp(-((u-.77)**2)*90))*.75+3*sin(u*46+offset)+1.5*sin(u*77)+2*sin(u*14)
   for(let j=0;j<3;j++)for(let u=0;u<1;u+=.003){
    const a=x+w*u,Y=line(u)+rnd()*2.8
    c.strokeStyle='rgba(62,53,44,'+(fade*(.38+.62*rnd())*sin(pi*u))+')'
    c.lineWidth=rnd()+.28;c.beginPath();c.moveTo(a,Y)
    let sign=sin(34*u+offset)+(rnd()-.5)*.96>0?-1:1
    for(let k=1;k<3+rnd()*6;k++){
     c.lineTo(a+sign*k*1.88+rnd()*3,Y+k*(1.28+j*.48)+rnd()*1.7)
    }
    c.stroke()
   }
 }
 hills(704,243,271,52,.31,.1);hills(715,278,228,47,.39,1.6)
 c=layer('birds',871,81,101,59)
 for(let [x,y,s] of [[891,126,.76],[925,94,1],[954,115,.62]]){
    c.save();c.translate(x,y);c.scale(s,s);c.fillStyle='#302a21';c.fill(new Path2D('M-18 -5 Q-8 -5 0 0Q10 -10 19 -7Q8 -6 1 5L-2 4Q-9 -3 -18 -5'));c.restore()
 }
}
export function desk(scene){
 const m=raster(1600,540,(c,w,h)=>{
   c.strokeStyle='#46382e'
   for(let i=0;i<1560;i++){
     let y=rnd()*h,x=rnd()*w,len=8+rnd()**2*212
     c.globalAlpha=rnd()*.72*Math.pow(Math.max(0,1-((x-w*.5)/(w*.5))**2-((y-h*.53)/(h*.49))**2),.86)
     c.lineWidth=1+rnd()*2;c.beginPath();c.moveTo(x-len/2,y);c.lineTo(x+len/2,y-.8+rnd()*1.6);c.stroke()
   }
 })
 const plane=obj(scene,new T.PlaneGeometry(9.11,4.23),new T.MeshBasicMaterial({map:m,transparent:true,depthWrite:false}),-.17,-.015,1.21)
 plane.rotation.x=-pi/2
 contact(scene,0,0,.43,3.73,1.56,.92)
 contact(scene,0,.002,2.07,2.73,.51,.96)
}
// A wisp samples the past path of its source, in world space. A fixed time
// step keeps the trail length independent of frame rate. Orbiting while
// paused must not change the age or position of a single wisp.
function puff(scene,steam){
 const N=54,strokes=steam?7:5,life=steam?1.29:1.06
 const xyz=new T.BufferAttribute(new Float32Array(N*3*strokes),3).setUsage(T.DynamicDrawUsage)
 const colour=new T.BufferAttribute(new Float32Array(N*4*strokes),4).setUsage(T.DynamicDrawUsage)
 const idx=[],g=new T.BufferGeometry()
 for(let k=0;k<strokes;k++)for(let j=0;j<N;j++){
   let i=N*k+j
   colour.setXYZW(i,.093,.078,.061,0)
   if(j<N-1)idx.push(i,i+1)
 }
 g.setAttribute('position',xyz);g.setAttribute('color',colour);g.setIndex(idx)
 const o=new T.LineSegments(g,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}))
 o.name=steam?'teacup-vapour':'ember-wisp'
 o.frustumCulled=false;scene.add(o)
 const path=Array.from({length:120},()=>v()),interval=1/84
 const last=v(),q=v(),prior=v()
 // The curve's falloff and cross sections are fixed. Keep its moving
 // centreline and history at full resolution for every stroke.
 const shape=Array.from({length:N},(_,j)=>{
   const u=j/(N-1)
   return {
     weight:(1-curve(.43,1,u))*(.49+.51*sin(pi*Math.sqrt(u))),
     bend:(steam?.137:.098)*u**.62,
     spread:(steam?.178:.114)*u**1.56,
     neck:(steam?.15:.014)*(1-.69*curve(0,.33,u))
   }
 })
 let lastTime=-1,stamp=-1,tip=0
 return (source,t,amount=1)=>{
   if(t===lastTime&&source.distanceToSquared(last)<1e-9)return
   if(lastTime<0||t<=lastTime||t-lastTime>.28){
      stamp=t
      for(const sample of path)sample.copy(source)
   }
   while(stamp+interval<=t){
      stamp+=interval;tip=(tip+1)%path.length
      path[tip].lerpVectors(last,source,(stamp-lastTime)/(t-lastTime))
   }
   lastTime=t;last.copy(source)
   const span=steam?1.29:1.02
   for(let j=0;j<N;j++){
     const u=j/(N-1),age=u*life,depth=(age-t+stamp)/interval
     const i=Math.floor(depth),off=(tip-i+path.length)%path.length
     if(depth<0)q.lerpVectors(source,path[tip],cl(age/Math.max(.0001,t-stamp)))
     else q.lerpVectors(path[off],path[(off+path.length-1)%path.length],depth-i)
     const trail=j===0?1:1/(1+1130*prior.distanceToSquared(q))
     const profile=shape[j]
     const fade=amount*trail*profile.weight
     const swirl=sin(7.43*u-2.82*t)+.43*sin(12.83*u-1.64*t+.73)
     const axis=1.3*age-.41*t
     const arc=profile.bend*swirl,spread=profile.spread,around=cos(axis),upward=cos(axis+3*u)
     prior.copy(q)
     for(let k=0;k<strokes;k++){
       const s=k/(strokes-1)-.5
       const phase=s*4.8+.47*t+u*5.8
       const neck=profile.neck*s,rise=sin(phase)
       const x=q.x+neck+arc+spread*(.56*rise+s*around)-.063*u*u
       const y=q.y+span*u*(1+.041*s+.036*u*rise)
       const z=q.z+.081*u*sin(phase+1)+.125*u*upward
       const index=N*k+j
       xyz.setXYZ(index,x,y,z)
       colour.setW(index,(steam?.34:.368)*fade*(.77+.23*cos(phase+axis)))
     }
   }
   xyz.needsUpdate=colour.needsUpdate=true
 }
}
export function vapour(scene){
 const steam=puff(scene,true),smoke=puff(scene,false)
 const puffs=[],sprite=raster(128,128,c=>{
   let g=c.createRadialGradient(64,64,0,64,64,61)
   g.addColorStop(0,'#fffcedee');g.addColorStop(.59,'#fffbed95');g.addColorStop(1,'#fffdf400')
   c.fillStyle=g;c.fillRect(0,0,128,128)
 })
 for(let i=0;i<18;i++){
    let m=new T.Sprite(new T.SpriteMaterial({map:sprite,transparent:true,depthWrite:false}))
    scene.add(m);puffs.push(m)
 }
 return (p,points)=>{
   steam(points.water,p.t,1-.74*p.drink);smoke(points.tip,p.t+.47,1-.36*p.coal)
   for(let i=0;i<puffs.length;i++){
     let a=p.breatheOut-i*.018,m=puffs[i]
     m.visible=a>0&&a<.88
     if(!m.visible)continue
     m.position.copy(points.mouth).add(v(-a*3-.164*sin(14*a+i*.3)*a,1.43*a*a+.18*sin(11*a+i*.284)*a,.174+a*1.1))
     m.scale.setScalar(.083+.568*a)
     m.material.opacity=.34*cl(1-a/.88)*cl(1.11-p.breatheOut)*cl(42*a)
   }
 }
}
