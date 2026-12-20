import * as T from 'three'
import {v,pi,sin,cos,curve,cl,mix,group,flat,stroke} from './atelier.js'
import {textiles as cloth,fastener} from './weave.js'
import {panel,seam,ruled,cubic} from './panels.js'
const ink=flat(0x1c1814),rim=flat(0x706253),brown=flat(0x4c4034)

// The coat rests across the yoke. Its quarters roll away from the wrists,
// then travel behind the forearms to meet along the centre-back seam.
export function drape(parent){
 const wrap=group(parent);wrap.name='Draped coat'
 for(const s of [-1,1]){
   const id=s>0?'L':'R'
   const lines=[
     [[.674,2.008,.643],[1.498,1.777,.972],[2.237,.889,1.226],[2.319,-.738,1.39]],
     [[.865,1.99,.562],[1.979,1.704,.942],[2.435,.895,1.343],[2.531,-.738,1.364]],
     [[1.352,1.864,.408],[2.374,1.564,.728],[2.524,.946,1.116],[2.852,-.738,1.202]],
     [[1.921,1.739,.244],[2.445,1.576,.736],[2.769,.713,1.11],[3.072,-.738,1.047]],
     [[2.084,1.715,.162],[2.426,1.563,.466],[2.818,.628,.9],[3.251,-.738,.853]],
     [[2.194,1.683,.021],[2.475,1.597,.312],[2.996,.551,.617],[3.349,-.738,.518]],
     [[2.202,1.684,-.208],[2.496,1.532,-.517],[2.961,.519,-.415],[3.333,-.738,-.341]],
     [[2.048,1.72,-.379],[2.398,1.616,-.767],[2.779,.546,-.91],[3.162,-.738,-.966]],
     [[1.786,1.791,-.566],[2.166,1.454,-.944],[2.415,.81,-1.055],[2.754,-.738,-1.182]],
     [[1.143,1.956,-.712],[1.498,1.433,-1.127],[1.891,.514,-1.217],[2.102,-.738,-1.252]],
     [[.503,2.031,-.784],[.633,1.729,-1.106],[.788,.663,-1.302],[.831,-.738,-1.27]],
     [[0,2.062,-.795],[0,1.732,-1.143],[0,.69,-1.326],[0,-.738,-1.288]]
   ].map(row=>ruled(...row))
   const n=lines.length-1
   const surface=(u,t)=>{
     const i=Math.min(n-1,Math.floor(u*n)),a=u*n-i
     const left=lines[i](t),right=lines[i+1](t)
     const ltan=right.clone().sub(lines[Math.max(0,i-1)](t))
     const rtan=lines[Math.min(n,i+2)](t).sub(left)
     if(i===n-1)rtan.z=rtan.y=0
     const pos=left.lerp(right,a*a*(3-2*a)).addScaledVector(ltan,.5*a*(1-a)**2).addScaledVector(rtan,-.5*a*a*(1-a))
     pos.z+=.034*sin(pi*u)*sin((u-.63)*85+1.05*t)*curve(.09,.84,t)
     pos.x+=.031*sin(pi*u)*sin(68*u-1.4*t)*curve(.09,.9,t)
     return pos
   }
   panel(wrap,'Mantle'+id,cloth.front,s,surface,99,54)
   // Rounded shoulder cap. Both edges use the very same vertices as the
   // mantle, so the upper arm cannot peek out past the shoulder seam.
   const cap=(u,t)=>{
     const front=surface((1-t)*5.5/n,0),back=surface((n-(n-5.5)*(1-t))/n,0)
     const p=front.lerp(back,u)
     p.y+=.032*sin(u*pi)*curve(0,.62,t)
     return p
   }
   panel(wrap,'Yoke'+id,cloth.wool,s,cap,32,36)
   const beneath=(u,t)=>{
     const border=surface(0,t)
     return border.add(v(-.048*sin(pi*u)+.075*u,-.038*u,-.166*u))
   }
   panel(wrap,'ReturnedEdge'+id,cloth.inside,s,beneath)
   seam(wrap,ink,s,t=>surface(0,t),.018)
   seam(wrap,rim,s,t=>surface(.012,t),.006,.005)
   for(let cut of [3.55,7.32]){
     seam(wrap,ink,s,t=>surface(cut/n,t),.009)
     seam(wrap,rim,s,t=>surface((cut-.07)/n,t),.003)
   }
   const gorge=ruled([.711,1.865,.773],[1.171,1.618,1.046],[1.784,1.71,.91],[2.307,1.566,.742])
   const fold=ruled([.711,1.865,.773],[1.273,1.378,1.042],[2.029,1.071,1.227],[2.274,-.421,1.424])
   const outside=ruled([2.307,1.566,.742],[2.204,1.151,1.257],[1.811,.823,1.528],[2.274,-.421,1.424])
   const lapel=(u,t)=>{
     const p=fold(t).lerp(outside(t),u)
     const roll=gorge(u).sub(gorge(0).lerp(gorge(1),u))
     p.addScaledVector(roll,(1-t)**3)
     p.z+=.135*sin(pi*u)*(1-.713*t)+.111*sin(pi*t)
     return p
   }
   panel(wrap,'PortraitLapel'+id,cloth.lapel,s,lapel,42,40)
   const thickness=(u,t)=>{
     let p=lapel(1,t)
     return p.add(v(.021*sin(pi*u)-.031*u,.012*u,-.102*u))
   }
   panel(wrap,'Turnback'+id,cloth.inside,s,thickness,8,36)
   seam(wrap,ink,s,t=>lapel(0,t),.012,.002)
   seam(wrap,ink,s,t=>lapel(1,t),.015,.003)
   seam(wrap,rim,s,t=>lapel(.976,t),.005,.008)
   seam(wrap,ink,s,u=>lapel(u,0),.014,.003)
   seam(wrap,rim,s,u=>lapel(u,.024),.005,.01)
   seam(wrap,ink,s,t=>lapel(.657+.19*t,.176-.024*t),.012,.003)
   seam(wrap,brown,s,t=>lapel(.657+.19*t,.186-.024*t),.006,.004)
   // Twin button stands, sewn tangent to the front quarter.
   for(let k=0;k<3;k++){
     const u=(2.28-.053*k)/n,t=.521+.198*k
     const p=surface(u,t),w=surface(u+.001,t).sub(surface(u-.001,t))
     const h=surface(u,t-.001).sub(surface(u,t+.001))
     const normal=w.cross(h).normalize();p.addScaledVector(normal,.029)
     const b=fastener(wrap,s*p.x,p.y,p.z,.106,'coat')
     normal.x*=s
     b.quaternion.setFromUnitVectors(v(0,0,1),normal)
   }
   const strap=(u,t)=>{
     const p=surface(1-.198*u,.721+.061*t+.012*(1-u*u))
     p.z-=.061+.027*sin(pi*t)
     return p
   }
   panel(wrap,'Back belt'+id,cloth.wool,s,strap,46,10)
   for(let t of [0,1]){
     seam(wrap,ink,s,u=>strap(u,t),.012,-.004)
     seam(wrap,rim,s,u=>strap(u,.09+.82*t),.004,-.004)
   }
   seam(wrap,ink,s,t=>strap(1,t),.01)
   const end=strap(.891,.5)
   fastener(wrap,s*end.x,end.y,end.z-.019,.083,'coat',pi-.24*s)
   if(s===1)seam(wrap,ink,s,t=>surface(1,t),.009,-.004)
 }
 return wrap
}
