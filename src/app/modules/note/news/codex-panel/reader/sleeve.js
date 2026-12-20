import {dynamicSurface} from './surface.js'
import {textiles,fastener} from './weave.js'
import {wristwatch} from './watch.js'
import * as T from 'three'
import {v,group,obj,egg,loop,ink,shirt,lapel,wool,button,brown,pi,curve,cl,mix,cos,sin} from './atelier.js'

const N=36, K=68, up=v(0,1,0)
// Continuous cloth from shoulder through the bent elbow. The sweep's tangent
// plane is parallel-transported from the yoke; grain is fixed to the fabric.
function tailorSleeve(scene,side,buffers){
 const {cloth,mapped}=buffers
 const g=new T.BufferGeometry(),P=new T.BufferAttribute(new Float32Array((K+1)*N*3),3)
 const indices=[],rest=[]
 for(let i=0;i<=K;i++)for(let j=0;j<N;j++){
   const a=i*N+j,b=i*N+(j+1)%N
   if(i<K)indices.push(a,b,a+N,b,b+N,a+N)
   rest.push(i/K*3.86,.454*cos(j*2*pi/N),.454*sin(j*2*pi/N))
 }
 g.setAttribute('position',P);g.setIndex(indices)
 g.setAttribute('grain',new T.Float32BufferAttribute(rest,3))
 const sleeve=obj(scene,g,textiles.sleeve),dress=dynamicSurface(g,buffers)
 // A crescent-shaped underarm panel takes up the slack between the
 // sleeve inseam and the side seam. Its two ends disappear inside the
 // coat, and the outside edge follows one ring of the moving sleeve.
 const U=18,V=16,bridge=new T.BufferGeometry(),edges=[]
 const skin=new T.BufferAttribute(new Float32Array((U+1)*(V+1)*3),3)
 const grain=[]
 for(let i=0;i<=V;i++)for(let j=0;j<=U;j++){
   const n=i*(U+1)+j,m=n+U+1
   if(i<V&&j<U)edges.push(n,m,n+1,m,m+1,n+1)
   grain.push(j/U,i/V)
 }
 bridge.setAttribute('position',skin);bridge.setIndex(edges)
 bridge.setAttribute('uv',new T.Float32BufferAttribute(grain,2))
 const gusset=obj(scene,bridge,textiles.inside),fit=dynamicSurface(bridge,buffers)
 gusset.name=side<0?'R-Underarm':'L-Underarm';gusset.frustumCulled=false
 const edge=v(),flank=v(),bottom=v()
 sleeve.name=side<0?'R-Sleeve':'L-Sleeve';sleeve.frustumCulled=false
 const nodes=Array.from({length:K+1},()=>v()),tan=v(),across=v(),axis=v(),p=v()

 const ct=Array.from({length:N},(_,i)=>cos(2*pi*i/N)),st=ct.map((_,i)=>sin(2*pi*i/N))
 // The seam allowance, taper and small creases belong to the cut of the
 // sleeve. Only the transported section axes and the yoke move each frame.
 const cut=[]
 for(let i=0;i<=K;i++){
     const arm=curve(13,36,i),fore=curve(44,68,i)
     const seam=Math.exp(-((i-13)**2)*.93)
     const cupola=curve(2,12,i)
     const r=.49-.061*cupola-.067*arm-.059*fore+.011*curve(36,49,i)
         -.022*seam
     const depth=.092*(1-arm)+.018*fore
     const foldStrength=curve(23,38,i)*(1-curve(48,63,i))
     for(let j=0;j<N;j++){
       const a=ct[j],b=st[j]
       const crease=(.009*sin(i*.81+2.4*b)+.003*cos(i*1.35+a*2.8))*foldStrength
       const dart=.008*sin(.51*i-4.6*b)*curve(14,21,i)*(1-curve(24,32,i))
       const radius=r+crease+dart+.027*curve(11,19,i)*(1-curve(24,35,i))
       const soft=curve(.015,.92,-a)*curve(2,13,i)*(1-curve(15,33,i))
       const narrow=radius-.06*(1-fore)
       cut.push({x:a*radius,z:b*(radius+depth),u:a*narrow,v:b*(narrow+depth),soft})
     }
 }
 const sections=Array.from({length:K+1},(_,i)=>({
   slope:v(side,-.137-.539*curve(1,17,i),.018).normalize(),
   amount:i<=28?curve(11,29,i):i<=48?curve(24.5,51.5,i):curve(60,68,i)
 }))
 const arch=Array.from({length:U+1},(_,j)=>sin(pi*(j/U)))
 const rings=cloth&&mapped(new Float64Array((K+1)*9),true)
 const pattern=cloth&&mapped(new Float64Array(cut.flatMap(t=>[t.x,t.z,t.u,t.v,t.soft])),true)
 return (A,B,W,rise,pose,cuffAxis)=>{
   sleeve.material=pose.outfit?textiles.tweedSleeve:textiles.sleeve
   // Construct the yoke in the coat's frame. It has a sewn shoulder point.
   // The sleeve rotates below the seam, while the elbow bends towards the cuff.
   const high=.021*pose.breath+.037*rise+.64*(A.y-1.469-.021*pose.breath-.081*rise)
   const yoke=v(side*.756,1.524+high,-.154)
   const reach=curve(.03,1.34,B.z-A.z)
   const spread=curve(.49,1.36,side*(B.x-A.x))
   const slide=pose.outfit?0:.084*reach+.315*(1.657-side*A.x)
   const apex=v(side*(1.666-.38*slide),1.327+high+.16*slide,-.092+.051*rise+.69*slide+.4*(A.z+.115))
   const lower=B.clone().lerp(A,.319)
   const after=B.clone().lerp(W,.37)
   const crown=new T.CubicBezierCurve3(yoke,v(1.115*side,1.489+high,-.144),
     v(1.483*side,1.418+high,-.116+.52*slide),apex)
   const slope=apex.clone().sub(v(1.297*side,1.5+high,-.14)).normalize()
   const humerus=B.clone().sub(A).normalize()
   const dir=slope.clone().lerp(humerus,.48).normalize()
   const roll=apex.clone().addScaledVector(dir,.303)
   roll.x+=side*.042
   const upper=new T.CubicBezierCurve3(apex,roll,lower.clone().addScaledVector(humerus,-.287),lower)
   const bend=new T.QuadraticBezierCurve3(lower,B,after)
   const forearm=new T.CubicBezierCurve3(after,after.clone().lerp(W,.353),W.clone().addScaledVector(cuffAxis,-.249),W)
   for(let i=0;i<=K;i++){
     if(i<=13)crown.getPoint(i/13,nodes[i])
     else if(i<=28)upper.getPoint((i-13)/15,nodes[i])
     else if(i<=48)bend.getPoint((i-28)/20,nodes[i])
     else forearm.getPoint((i-48)/20,nodes[i])
   }
   const joint=v().subVectors(W,B).normalize()
   axis.set(0,1,0)
   for(let i=0;i<=K;i++){
     // Blend section planes independently of the centre line. This prevents
     // the inside of a tight elbow from folding back through the sleeve.
     const section=sections[i]
     if(i<=28)tan.copy(section.slope).lerp(humerus,section.amount).normalize()
     else if(i<=48)tan.copy(humerus).lerp(joint,section.amount).normalize()
     else tan.subVectors(nodes[Math.min(K,i+1)],nodes[i-1]).normalize().lerp(cuffAxis,section.amount).normalize()
     across.crossVectors(tan,axis).normalize();axis.crossVectors(across,tan).normalize()
     const base=nodes[i],portrait=pose.outfit
     if(cloth){
       base.toArray(rings,i*9);axis.toArray(rings,i*9+3);across.toArray(rings,i*9+6)
       continue
     }
     for(let j=0;j<N;j++){
       const k=i*N+j,{x,z,u,v,soft}=cut[k]
       p.copy(base).addScaledVector(axis,portrait?u:x).addScaledVector(across,portrait?v:z)
       if(soft&&!portrait){
         p.x+=side*soft*(.16+.072*spread)
         p.y-=soft*(.179+.096*spread-.051*reach)
         p.z-=.055*soft
       }
       P.setXYZ(i*N+j,p.x,p.y,p.z)
     }
   }
   if(cloth)cloth.sleeve(P.array.byteOffset,rings.byteOffset,pattern.byteOffset,!!pose.outfit,side,spread,reach)
   dress()
   gusset.visible=!pose.outfit
   if(!gusset.visible)return
   const chest=1.699,rest=.021*pose.breath
   for(let i=0;i<=V;i++){
     const t=i/V,q=2*t-1,arc=Math.cos(q*1.468)
     // The sleeve seam hugs the cuff-facing side of the armhole.
     const sample=21*N+18+(i-8)
     edge.fromBufferAttribute(P,sample)
     edge.x+=.021*side;edge.y+=.048
     edge.lerp(nodes[21],.19+.57*q*q)
     flank.set(side*(chest-.226*q*q),rest+.436+.491*q*q,-.143-.224*side*q)
     bottom.set(side*(1.776-.121*q*q),mix(.7,.989,1-arc)+rest,
       .497*(flank.z+edge.z))
     for(let j=0;j<=U;j++){
       const u=j/U,z=1-u
       p.copy(flank).multiplyScalar(z*z).addScaledVector(bottom,2*z*u).addScaledVector(edge,u*u)
       p.y-=.029*arc*arch[j]
       skin.setXYZ(i*(U+1)+j,p.x,p.y,p.z)
     }
   }
   fit()
 }
}

export function limb(scene,s,buffers){
 const sleeve=tailorSleeve(scene,s,buffers)
 const cuffs=group(scene)
 cuffs.name=s<0?'R-Cuff':'L-Cuff'
 function band(r,h,y,mat){obj(cuffs,new T.CylinderGeometry(r,r*1.017,h,32),mat,0,y,0)}
 const watch=s>0?wristwatch(cuffs):null
 const shift=watch?.16:0
 band(.213,.296,-.074,button)
 band(.251,.196,-.086-shift,textiles.cotton)
 band(.253,.006,-.012-shift,ink)
 band(.253,.004,-.034-shift,brown)
 const cufflink=fastener(cuffs,0,-.106-shift,.255,.032,'pearl')
 cufflink.position.set(.178*s,-.111-shift,.183)
 cufflink.rotation.y=s*.774
 const finish=group(cuffs,0,-.184-shift,0)
 obj(finish,new T.CylinderGeometry(.313,.312,.032,40),textiles.wool)
 const belt=group(cuffs,0,-.382-shift,0)
 obj(belt,new T.CylinderGeometry(.337,.346,.112,40),textiles.wool)
 for(let a of [-.044,.044])loop(belt,brown,0,a,0,.342,.004).rotation.x=pi/2
 fastener(belt,.025,0,.344,.047,'coat',.06)
 return (wrist,p,palmOrientation)=>{
   const raise=s===1?.82*p.reach+.118*p.elbow:p.draw+(.232+.519*p.drink)*p.grip
   // The glenohumeral joint is under the shoulder seam, inside the
   // coat. The shoulder blade slides around the ribs on a forward reach.
   const toTray=s<0?curve(0,.75,p.park):0
   const toCup=s<0?curve(.025,.829,p.grip):0
   const forward=curve(1.182,2.465,wrist.z)*toTray
   const sip=toCup*p.drink
   const A=v(s*(1.657-.058*toTray-.124*toCup-.043*forward+.087*sip),
             1.469+.021*p.breath+.081*raise+.065*toTray+.028*toCup,
             -.115+.103*raise+.037*toTray+.12*forward+.038*toCup)
   const axis=wrist.clone().sub(A),len=axis.length()
   axis.normalize()
   // The elbow lies on the intersection of spheres centred on the shoulder
   // and wrist. Roll the arm around this axis to clear the newspaper.
   const upper=1.431,forearm=1.518
   const along=(len*len+upper*upper-forearm*forearm)/(2*len)
   const centre=A.clone().addScaledVector(axis,along)
   const radius=Math.sqrt(Math.max(0,upper*upper-along*along))
   const outside=v().crossVectors(axis,up).normalize()
   const vertical=v().crossVectors(outside,axis).normalize()
   let height=p.outfit?.411:.434
   if(s<0){
     const lift=curve(.095,.825,p.grip)*(.66*Math.min(1,p.teaY)+.177*curve(.21,.68,p.teaZ))
     // As the hand drops to the handle let the elbow settle beside the
     // ribcage. The forearm carries the cup most of the way to the mouth.
     height+=.838*curve(.014,.582,p.park)*(1-curve(.045,.686,p.grip))
     height+=.731*curve(.141,.907,p.drink)+lift+1.072*sin(2.11*p.draw)
     height-=.026*toCup*(1-p.drink)
   }else{
     height+=.122*p.elbow+.96*p.reach
   }
   const drop=cl((height-centre.y)/Math.max(.001,vertical.y),-.96*radius,.92*radius)
   const B=centre.addScaledVector(vertical,drop).addScaledVector(outside,-s*Math.sqrt(Math.max(0,radius**2-drop**2)))
   const u=wrist.clone().sub(B).normalize()
   // Orient the wrist from the back of the hand. Minimal rotation from
   // the metacarpals to the radius transports the watch and shirt cuff together.
   const digits=v(-s,.119,.283).normalize().applyQuaternion(palmOrientation)
   const tangent=u.clone().lerp(digits,s===1?.411:.096).normalize()
   const transport=new T.Quaternion().setFromUnitVectors(digits,tangent)
   const dorsal=v(.283*s,-.056,1).applyQuaternion(palmOrientation).applyQuaternion(transport)
   const across=v().crossVectors(tangent,dorsal).normalize()
   dorsal.crossVectors(across,tangent).normalize()
   const end=wrist.clone().addScaledVector(tangent,-.18-shift)
   sleeve(A,B,end,raise,p,tangent)
   cuffs.position.copy(wrist)
   cuffs.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(across,tangent,dorsal))
   if(watch)watch(p)
   belt.visible=!p.outfit
   finish.children[0].material=p.outfit?textiles.check:textiles.wool
 }
}
