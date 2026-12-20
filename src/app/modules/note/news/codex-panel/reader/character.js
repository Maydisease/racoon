import {textiles} from './weave.js'
import {tailoring,neck} from './tailoring.js'
import * as T from 'three'
import {gatherInk,v,group,egg,flat,pigment,loop,ink,ivory,glint,brown,suit,lapel,shirt,china,gold,ebony,paw,nail,button,asset,obj,stroke,cl,pi,cos,sin,mix,rnd,curve} from './atelier.js'
const coatInk=flat(0x443c31),dark=flat(0x181311),pale=flat(0xe7dec7)
function hairTone(p,ear){
 let x=Math.abs(p.x),y=p.y,z=p.z
 if(ear){
   let r=Math.hypot((p.x-ear*.36*y)/.39,y/.51)
   return z<0?.29:r>.92?.41:r>.68?.96:r>.52?.66:.08
 }
 if(z<.08)return .37
 const mask=Math.abs(y-.064+.11*Math.max(0,x-.55)) / (.245+.11*x)
 let color=.42
 if(y<-.14)color=.94
 if(y>.18&&y<.59-.4*(x-.88)**2)color=.96
 if(x>1.15&&y<.53)color=.9
 if(x<.23-.12*y&&y>-.18)color=.21
 if(mask<1&&x>.195-.15*y&&x<1.31+.07*sin(y*12))color=.042
 if(x<.41&&y<-.12)color=.94
 if(x>.26&&x<.58&&y<-.25)color=.95
 if(y<-.77)color=.47
 return color
}
// Geometry-attached tapered fibres, combed away from the eyes and muzzle.
async function groom(mesh,count,checkpoint,ear=0,neck=false){
 const G=mesh.geometry,{position:P,normal:N}=G.attributes,I=G.index.array
 const tone=[],pos=[],shades=[],tris=[]
 const A=v(),B=v(),C=v(),normal=v(),pt=v(),dir=v(),cross=v(),tmp=v()
 const lensNormal=!ear&&!neck?v(0,0,1).applyEuler(fitRim(1).e):null
 for(let i=0;i<P.count;i++){
   pt.fromBufferAttribute(P,i)
   const undercoat=.188+.212*(1-curve(.02,.81,Math.abs(pt.x)))-.166*curve(-.26,.19,pt.y)
   tone.push(neck?undercoat:hairTone(pt,ear))
 }
 G.setAttribute('aInk',new T.Float32BufferAttribute(tone,1))
 const mat=new T.ShaderMaterial({side:T.DoubleSide,vertexShader:`
 attribute float aInk;varying float intensity;
 void main(){vec3 N=normalize(normalMatrix*normal);
 float l=clamp(.46+.54*dot(N,vec3(-.47,.78,.47)),0.,1.);
 intensity=aInk*(.69+.4*l)-.09*(1.-l);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`, fragmentShader:`
 varying float intensity;
 void main(){gl_FragColor=vec4(mix(vec3(.055,.047,.04),vec3(.997,.977,.931),clamp(intensity,0.,1.)),1.);}`})
 mesh.material=mat
 let indices=[],total=0
 for(let i=0;i<I.length;i+=3){
  A.fromBufferAttribute(P,I[i]);B.fromBufferAttribute(P,I[i+1]);C.fromBufferAttribute(P,I[i+2])
  total+=B.sub(A).cross(C.sub(A)).length()*(A.z>0?1.55:.57)
  indices.push(total)
 }
 const normals=[]
 for(let h=0;h<count;h++){
   if(h%4096===0)await checkpoint()
   const q=rnd()*total;let lo=0,hi=indices.length-1
   while(lo<hi){let m=(lo+hi)>>1;if(indices[m]<q)lo=m+1;else hi=m}
   let j=lo*3,u=rnd(),w=rnd()
   if(u+w>1){u=1-u;w=1-w}
   for(let [a,o] of [[P,pt],[N,normal]])o.copy(A.fromBufferAttribute(a,I[j])).multiplyScalar(1-u-w).addScaledVector(B.fromBufferAttribute(a,I[j+1]),u).addScaledVector(C.fromBufferAttribute(a,I[j+2]),w)
   normal.normalize()
   let {x,y,z}=pt,X=Math.abs(x),s=x<0?-1:1
   if(ear)dir.set(ear*.5+1.5*x,1.13*y+.45,-.38)
   else dir.set(s*(.25+X*1.14),.78*y+.14*sin(6*X)+.14,-.55)
   if(neck)dir.set(.115*s+.714*x,-.96,-.13)
   dir.addScaledVector(normal,-dir.dot(normal)).normalize()
   dir.x+=(rnd()-.5)*.48;dir.y+=(rnd()-.5)*.47
   // The under-jaw hairs lie flat where the linen rubs against the fur.
   const contact=neck||ear?0:curve(.76,1.016,-y)*(1-curve(.716,1.051,z))
   const len=(neck?.054:ear?.048:.082)*(1+rnd()*.93)*(X>1.14?1.38:1)*(1-.87*contact)
   dir.addScaledVector(normal,.28+rnd()*.38).normalize()
   cross.crossVectors(normal,dir).normalize().multiplyScalar((ear?.004:.005)+rnd()*.009)
   let val=hairTone(pt,ear),inkval=cl(val+.26*(rnd()-.5))
   if(rnd()<(val<.22?.14:val>.7?.26:.74))inkval=rnd()<(val<.22?.1:val>.7?.92:.62)?.025:.975
   if(neck){
     inkval=.079+.43*inkval+.054*(1-curve(.1,.73,X))
     cross.multiplyScalar(.65)
   }
   pt.addScaledVector(normal,.001)
   const b=shades.length
   for(let k=0;k<3;k++){
    tmp.copy(pt).addScaledVector(dir,k===2?len:0).addScaledVector(cross,k===0?-1:k===1?1:0)
    // Comb only protruding tips under the inner rims, allowing for their
    // travel up the nose. Leave the roots and the rest of the cheek alone.
    if(lensNormal&&k===2&&tmp.z>1.42){
      const x=Math.abs(tmp.x),y=tmp.y,n=lensNormal
      const overlap=(x-glasses.x)*n.x+(y-glasses.y)*n.y+(tmp.z-glasses.z)*n.z+.073
      const bridge=Math.max(curve(.06,.17,x),curve(-.24,-.14,y))
      const contact=curve(-.51,-.39,y)*(1-curve(.38,.51,x))*(1-curve(-.07,.045,y))*bridge
      tmp.z-=Math.max(0,overlap)*contact/n.z
    }
    pos.push(tmp.x,tmp.y,tmp.z);normals.push(normal.x,normal.y,normal.z)
    shades.push(inkval)
   }
   tris.push(b,b+1,b+2)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geo.setAttribute('aInk',new T.Float32BufferAttribute(shades,1));geo.setIndex(tris)
 obj(mesh,geo,mat)
}
// The lens planes clear the high part of the muzzle. The temples and the
// bridge are built from their hinge and nasal points in the same frame.
const glasses={x:.537,y:-.112,z:1.545,yaw:.304,pitch:-.124,r:.337}
function fitRim(side){
 const e=new T.Euler(glasses.pitch,side*glasses.yaw,0,'YXZ')
 const position=v(side*glasses.x,glasses.y,glasses.z)
 const local=(x,y,z)=>v(side*x,y,z).applyEuler(e).add(position)
 return {e,position,hinge:local(.349,0,0),inside:local(-.336,.022,0),touch:local(.396,-.028,.046)}
}
export async function character(scene,kit,checkpoint){
 const suitBody=group(scene),head=group(scene),specs=group(head),eyes=[],ears=[]
 const right=fitRim(-1),left=fitRim(1)
 const coat=asset(kit,'Wool',suitBody,textiles.wool)
 // Cut the old solid neckline below the raised collar at the neck opening.
 coat.geometry=coat.geometry.clone()
 const jacket=coat.geometry.attributes.position
 for(let j=0;j<jacket.count;j++){
   const y=jacket.getY(j),x=Math.abs(jacket.getX(j))
   const nape=.243*curve(1.75,2.27,y)*(1-curve(.55,1.39,x))
   const slope=.352*curve(.587,1.708,x)*curve(1.327,2.111,y)
   jacket.setY(j,y-nape-slope)
 }
 coat.geometry.computeVertexNormals()
 const settleCollar=await tailoring(suitBody,checkpoint)
 await checkpoint()

 // The short guard hairs of the throat continue behind the open collar.
 const throat=egg(suitBody,paw,0,2.133,neck.centre,neck.x,.594,neck.z)
 throat.geometry=throat.geometry.clone()
 await groom(throat,4300,checkpoint,0,true)
 const skull=asset(kit,'BrowToMuzzle',head,ink)
 head.scale.set(.948,.964,.97)
 await groom(skull,33000,checkpoint)
 const nose=egg(head,ebony,0,-.443,1.825,.217,.143,.164)
 egg(head,pale,-.042,-.377,1.964,.062,.019,.009).rotation.z=.14
 egg(head,glint,-.104,-.384,1.951,.016,.014,.007)
 stroke(head,ink,[[0,-.521,1.88],[0,-.588,1.797],[0,-.65,1.691]],.016)
 for(const s of [-1,1]){
   egg(head,ink,s*.122,-.485,1.94,.048,.031,.027).rotation.z=s*.32
   stroke(head,ink,[[0,-.641,1.708],[s*.121,-.672,1.615],[s*.261,-.636,1.434]],.017)
   const ear=group(head,s*.97,.645,-.037)
   const outer=asset(kit,s===-1?'EarR':'EarL',ear,ink);outer.position.y=.248;outer.rotation.y=s*.26
   await groom(outer,3500,checkpoint,s);ears.push([s,ear])
   const orbit=group(head,s*.532,.048,1.075);orbit.rotation.y=s*.265
   const eye=group(orbit)
   egg(eye,ink,0,0,-.003,.247,.177,.14)
   egg(eye,pale,0,0,.028,.219,.146,.131)
   const pupil=group(eye,0,0,.089)
   egg(pupil,brown,0,0,0,.155,.147,.098)
   egg(pupil,ink,0,0,.032,.139,.139,.1)
   egg(pupil,glint,-.049,.055,.122,.044,.036,.016)
   egg(pupil,pale,.045,-.042,.134,.014,.014,.006)
   const brow=group(orbit,0,.208,.08)
   stroke(brow,dark,[[-s*.227,-.034,.023],[0,.026,.042],[s*.19,.016,.001],[s*.267,-.027,-.027]],.047)
   stroke(brow,pale,[[-s*.208,.024,.021],[0,.087,.037],[s*.218,.049,.002]],.014)
   stroke(orbit,ink,[[-.211,-.042,.084],[0,-.143,.149],[.212,-.042,.07]],.016)
   eyes.push({s,eye,pupil,brow})
   const fit=s<0?right:left
   const rim=group(specs)
   rim.position.copy(fit.position);rim.rotation.copy(fit.e)
   rim.name=s<0?'Right rim':'Left rim'
   loop(rim,ink,0,0,0,glasses.r,.028)
   loop(rim,gold,0,0,.014,glasses.r,.0185)
   const glass=egg(rim,new T.MeshBasicMaterial({color:0xf9f8df,transparent:true,opacity:.072,depthWrite:false}),0,0,0,.326,.326,.016)
   stroke(rim,ivory,[[-.272,.107,.023],[-.212,.198,.023],[-.129,.254,.022]],.012)
   egg(rim,gold,s*.35,0,0,.05,.04,.026)
   const temple=[fit.hinge.toArray(),[s*1.037,-.052,1.334],[s*1.37,.106,.626],[s*1.4,.103,.15]]
   stroke(specs,ink,temple,.028)
   stroke(specs,gold,temple.map(([x,y,z])=>[x,y+.012,z+.017]),.016)
   for(let k=0;k<9;k++){
     const y=-.43-k*.025
     const a=[s*(.32+.025*(k%3)),y,1.49-k*.016],b=[s*.949,y+.135+.05*sin(k*4),1.41],d=[s*(1.72+.19*sin(k)),y+.33-k*.078,.927+k*.056]
     stroke(head,k%3===0?ink:pale,[a,b,d],k<6?.006:.004)
   }
 }
 gatherInk(head,pale);gatherInk(head,ink)
 const bridge=[right.inside,v(0,-.038,1.694),left.inside]
 stroke(specs,ink,bridge,.028)
 stroke(specs,gold,bridge.map(p=>p.clone().add(v(0,.005,.019))),.016)
 const forward=v(0,4.82-2.208,18).normalize()
 function update(p){
   let {t,lift,reading,anger,glance,nod,tilt,blink,breath,push,drink}=p
   suitBody.position.y=.021*breath
   settleCollar(nod,lift,p)
   head.position.set(.015+.052*glance,3.122+.023*breath+.107*lift-.119*nod,.003+.079*nod)
   head.rotation.order='YXZ'
   head.rotation.set(.126-.182*lift+.088*nod-.079*drink+.042*reading,.21-.186*lift+.148*glance,tilt)
   if(p.quietPose){
     const q=p.quietPose
     head.position.x+=q.x;head.position.y+=q.y
     head.rotateOnWorldAxis(forward,q.roll)
   }
   specs.position.set(0,.093*push-.038*lift,-.022*push)
   for(let {s,eye,pupil,brow}of eyes){
     eye.scale.y=(1-.935*blink)*(1-.22*anger)
     pupil.position.set(.071*(p.eyeScan??glance)-s*.017,-.051+.051*lift-.014*anger-.047*(p.eyeRow??reading),.091)
     brow.rotation.z=s*(.055+.624*anger)
     brow.position.y=.21+.011*breath+.034*lift-.113*anger
     brow.scale.y=1+.6*anger
   }
   for(let [s,ear] of ears)ear.rotation.z=-s*(.18+.56*anger+.19*nod+Math.pow(Math.max(0,cos(t*1.28+s)),38)*sin(34*t)*.152)
   return {mouth:head.localToWorld(v(-.055,-.651,1.697)),rim:specs.localToWorld(left.touch.clone())}
 }
 return {update,specs,head,body:suitBody,ears}
}
