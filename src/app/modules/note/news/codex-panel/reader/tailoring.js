import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {textiles as fabric,fastener} from './weave.js'
import {v,cl,mix,curve,sin,cos,pi,flat,group} from './atelier.js'
import {necktie} from './necktie.js'
import {drape} from './drape.js'
import {panel,seam,cubic,ruled} from './panels.js'
// The nape, linen stand and fold are concentric. At the front the
// stand is covered by the knot. At the sides it sits above the jacket.
export const neck={x:.551,z:.631,centre:.022}
function stand(a,t){
 const turn=curve(.02,1.29,a)
 const height=1.995+.082*turn-.042*curve(.86,1.51,a)-.013*curve(1.64,2.73,a)
 const base=1.819+.082*turn
 return v((neck.x+.029+.049*t)*sin(a),mix(height,base,t),
          (neck.z+.024+.054*t)*cos(a)+neck.centre)
}
const front=(u,t)=>{
 const k=2*u-1,x=k*(mix(.778,.316,t)-.203*(1-curve(0,.227,t))),a=Math.abs(x)
 const y=mix(1.898+.007*k*k,.318,t)
 const z=.841-.18*x*x-.158*Math.max(y-1.31,0)-.072*curve(1.76,1.918,y)-.286*curve(.352,.663,a)*curve(1.41,1.94,y)
    +.0075*curve(.17,.153,a)+.012*sin(20*a+4*y)*curve(.168,.38,a)
 return v(x,y,z)
}
const collar=(u,t)=>{
 // Roll the stand over the tie band before the points turn down.
 const a=mix(.115,pi,u)
 const root=stand(a,0)
 const c=cos(a),s=sin(a)
 const end=stand(a,1)
 const u0=cl((a-.115)/1.515)
 const onNeck=curve(.49,1.56,a)
 const roll=ruled([.073,1.982,.939],[.277,2.079,.956],[.53,2.14,.607],[.629,2.117,-.034])(u0)
 const fall=ruled([.266,1.821,1.018],[.486,1.838,1.039],[.572,1.975,.793],[.663,1.972,-.054])(u0)
 const edge=ruled([.36,1.548,.988],[.586,1.688,1.066],[.666,1.776,.644],[.669,1.823,-.093])(u0)
 roll.lerp(root.clone().add(v(.064*s,.012,.064*c)),onNeck)
 fall.lerp(end.clone().add(v(.068*s,.102,.068*c)),onNeck)
 edge.lerp(end.clone().add(v(.054*s,-.018,.054*c)),onNeck)
 return cubic(root,roll,fall,edge,t)
}
const dark=flat(0x1a1511),shadow=flat(0x30251b),edge=flat(0x726659),hem=flat(0x8a7b62)
function waistcoat(body,s,id){
 // The overlap is left over right. The bottom of the knitted blade disappears
 // under the V, with the check kept on grain along the button line.
 const back=(x,y)=>.959-.199*x*x-.147*Math.max(0,y-1.264)
 const bib=(u,t)=>{
   const y=mix(2.003-.313*u,-.476+.152*u,t)
   const cut=curve(.78,1.832,y)
   const x0=.636*Math.max(0,(y-.78)/1.194)+.044*Math.sin(cut*pi)
   const x=mix(x0+(s<0?-.029:-.058)*(1-curve(.682,.941,y)),1.234,u)
   const z=back(x,y)+.022*sin(pi*u)-.355*curve(1.484,2.007,y)+.017*s*(1-curve(.02,.225,u))+.025*curve(.096,.47,y)
   return v(x,y,z)
 }
 panel(body,'Waistcoat'+id,fabric.check,s,bib,42,38)
 seam(body,dark,s,t=>bib(0,t),.006,.001)
 seam(body,hem,s,t=>bib(.021,t),.003,.001)
 if(s===1)for(let i=0;i<4;i++){
   const y=.601-.343*i
   fastener(body,.046,y,back(0,y)+.058,.054)
 }
 const line=ruled([.66,1.997,.569],[.607,1.486,1.1],[.723,.703,1.054],[.769,-.48,1.007])
 const outside=ruled([.735,1.996,.426],[1.408,1.426,.935],[1.122,.756,.818],[.992,-.488,.901])
 const roll=(u,t)=>{
   let p=line(t).lerp(outside(t),u)
   const gather=Math.exp(-(((p.y-.453)/.28)**2))
   p.x-=.072*gather*curve(.3,1,u)
   p.z+=.039*Math.cos(9.8*(p.y-.501))*gather*(1-u)
   p.z-=.05*gather*u
   p.z+=.064*sin(pi*u)+.08*sin(pi*t)-.051*curve(.43,.67,t);return p
 }
 panel(body,'CheckFacing'+id,fabric.roll,s,roll)
 seam(body,shadow,s,t=>roll(0,t),.013,.004)
 seam(body,hem,s,t=>roll(.049,t),.004,.003)
 seam(body,dark,s,t=>roll(1,t),.009)
}
function overcoat(body,s,id){
 // Double-breasted wool shell with a deep opening, button stands and the
 // break in the lapel. An actual turned edge gives the wool its thickness.
 const shoulder=(u)=>cubic(v(.755,2.047,.281),v(1.032,2.086,.181),v(1.711,1.709,.122),v(2.27,1.545,.011),u)
 const coat=(u,t)=>{
   const y=mix(shoulder(u).y,.029,t)
   const a=mix(.705,1.194,curve(0,.893,t))
   const x=mix(a,1.873-.303*t,u)
   const z=.875-.167*x*x-.26*Math.max(y-1.12,0)+.095*sin(pi*u)-.126*u**5
   return v(x,y,z)
 }
 panel(body,'Overcoat'+id,fabric.front,s,coat,36,37)
 const lining=(u,t)=>{
   const p=coat(0,t).lerp(coat(.44,t),u)
   p.z+=.03;return p
 }
 panel(body,'Lining'+id,fabric.inside,s,lining)
 const join=ruled([.731,1.865,.725],[1.021,1.552,.842],[1.407,1.574,.733],[1.817,1.51,.377])
 const inside=ruled([.731,1.865,.725],[.954,1.258,.787],[1.127,.334,.862],[1.24,.034,.661])
 const outside=ruled([1.817,1.51,.377],[1.537,.966,.572],[1.23,.271,.611],[1.24,.034,.661])
 const outer=(u,t)=>{
   const p=inside(t).lerp(outside(t),u)
   const ridge=join(u),linear=join(0).lerp(join(1),u)
   p.addScaledVector(ridge.sub(linear),(1-t)**3)
   p.z+=.103*sin(pi*u)*(1-.816*t)+.018*sin(pi*t)
   p.z-=.114*curve(1.14,1.647,p.x)
   return p
 }
 panel(body,'GreatcoatLapel'+id,fabric.lapel,s,outer,40,38)
 seam(body,dark,s,t=>outer(0,t),.016,.003)
 seam(body,dark,s,t=>outer(1,t),.022,-.008)
 seam(body,edge,s,t=>outer(.982,t),.008,.006)
 seam(body,dark,s,u=>outer(u,0),.023,-.003)
 seam(body,edge,s,u=>outer(u,.022),.006,.006)
 seam(body,shadow,s,t=>outer(.658+.186*t,.139-.046*t),.012,.008)
 for(let k=0;k<3;k++){
    const u=.709+.022*k,t=.441+.212*k
    const point=coat(u,t),dir=coat(u+.001,t).sub(coat(u-.001,t))
    const normal=dir.cross(coat(u,t-.001).sub(coat(u,t+.001))).normalize()
    point.addScaledVector(normal,.019)
    const b=fastener(body,s*point.x,point.y,point.z,.093,'coat')
    normal.x*=s
    b.quaternion.setFromUnitVectors(v(0,0,1),normal)
 }
}
// The leading edge forms a sharp gorge point over the lower lapel.
function topCollar(body,s,id){
 const crown=ruled([.647,2.067,.067],[1.113,2.254,.433],[1.484,2.056,.725],[1.886,1.753,.891])
 const bottom=ruled([.637,1.985,.667],[.944,1.397,.938],[1.28,1.883,1.037],[1.886,1.753,.891])
 const spine=ruled([.647,2.067,.067],[.604,2.052,.469],[.605,2.024,.713],[.637,1.985,.667])
 const face=(u,t)=>{
   const top=crown(u),end=bottom(u)
   const p=top.lerp(end,t)
   p.addScaledVector(spine(t).sub(spine(0).lerp(spine(1),t)),(1-u)**3)
   p.z+=sin(pi*t)*(.274*(1-u)+.077*sin(pi*u))
   p.y+=.037*sin(pi*t)*(1-u)
   return p
 }
 panel(body,'WoolCollar'+id,fabric.collar,s,face,39,39)
 const underside=(u,t)=>{
   const p=bottom(u)
   p.z-=.321*t
   p.y-=.028*sin(pi*t)+.093*t
   p.x-=.184*t*u
   return p
 }
 const support=(u,t)=>{
   const p=crown(u)
   const target=v(.571+1.148*u,1.872-.191*u,.025-.297*u)
   const edge=bottom(u).lerp(target.clone().add(v(0,-.06,0)),.783)
   return cubic(p,p.clone().add(v(-.005,-.025,-.114)),target,edge,t)
 }
 panel(body,'CollarRoll'+id,fabric.wool,s,support,38,16)
 const bridge=(u,t)=>{
   const a=face(0,u)
   return a.lerp(v(.552,1.849,.329+.076*u),t)
 }
 panel(body,'CollarLining'+id,fabric.inside,s,bridge,25,10)
 panel(body,'Undercollar'+id,fabric.inside,s,underside,40,12)
 seam(body,dark,s,u=>bottom(u),.017,-.008)
 seam(body,edge,s,u=>face(u,.958),.005,.005)
 seam(body,dark,s,u=>crown(u),.013)
 seam(body,edge,s,u=>face(u,.032),.005,.002)
 seam(body,dark,s,t=>face(0,t),.01)
}
function backCollar(body,s,id){
 const shell=(u,t)=>{
   const a=mix(.969,pi,u),r=.811+.228*t+.097*sin(t*pi)
   return v(r*sin(a),2.065-.263*t+.011*sin(a*2),r*cos(a)-.033)
 }
 panel(body,'BackCollar'+id,fabric.collar,s,shell,32,16)
 seam(body,dark,s,u=>shell(u,0),.014)
 seam(body,dark,s,u=>shell(u,1),.014)
}
// Within each tailored section the seams are already in the same local
// space. Join identical fabrics only within a common movement and hem.
function bundlePanels(body,items){
 const byMaterial=new Map()
 for(const o of items){
   if(!o.isMesh||o.position.lengthSq()||o.quaternion.w!==1||o.scale.x!==1||o.scale.y!==1||o.scale.z!==1)continue
   if(!byMaterial.has(o.material))byMaterial.set(o.material,[])
   byMaterial.get(o.material).push(o)
 }
 for(const panels of byMaterial.values()){
   if(panels.length===1)continue
   const [first,...rest]=panels
   first.geometry=mergeGeometries(panels.map(o=>o.geometry))
   body.remove(...rest)
 }
 return items.filter(o=>o.parent===body)
}
export async function tailoring(body,checkpoint){
 let folds=[],dressed=[],neckline=[]
 // The standing portrait uses a second coat. Build it only if requested.
 let mantle
 let waist=[]
 panel(body,'Shirt',fabric.shirt,1,front,72,32)
 for(let s of [-1,1]){
   const id=s<0?'R':'L',first=body.children.length
   panel(body,'Stand'+id,fabric.shirt,s,(u,t)=>stand(u*pi,t),55,10)
   panel(body,'Collar'+id,fabric.point,s,collar,64,27)
   seam(body,dark,s,t=>collar(0,.143+.857*t),.0039,-.003)
   seam(body,dark,s,u=>collar(.312*u,1),.004,-.003)
   seam(body,hem,s,u=>collar(.148*u,.928),.0014,.003)
   const stud=collar(.047,.829)
   fastener(body,stud.x*s,stud.y,stud.z+.018,.037,'pearl',.113*s)
   folds.push(...body.children.slice(first))
   await checkpoint()
   const nape=body.children.length
   backCollar(body,s,id)
   topCollar(body,s,id)
   neckline.push(...body.children.slice(nape))
   await checkpoint()
   const start=body.children.length
   waistcoat(body,s,id)
   waist.push(...body.children.slice(start))
   await checkpoint()
   const firstCoat=body.children.length
   overcoat(body,s,id)
   dressed.push(...body.children.slice(firstCoat))
   await checkpoint()
 }
 folds=bundlePanels(body,folds)
 dressed=bundlePanels(body,dressed)
 neckline=bundlePanels(body,neckline)
 waist=bundlePanels(body,waist)
 const settleTie=necktie(body)
 const bind=folds.map(o=>[o,o.position.y])
 // Fold the lower panels back into the seated torso behind the tabletop.
 const hemline=waist.filter(o=>o.isMesh).map(o=>[o,o.geometry.attributes.position,o.geometry.attributes.position.clone()])
 let before
 return (nod,lift,p)=>{
   const posing=!!p.outfit
   if(before!==posing){
     before=posing
     if(posing&&!mantle){
       mantle=drape(body)
       bundlePanels(mantle,mantle.children)
     }
     if(mantle)mantle.visible=posing
     for(const item of dressed)item.visible=!posing
     for(const item of waist)if(item.isGroup&&item.position.y<.03)item.visible=posing
     for(const [item,pos,src]of hemline){
       for(let k=0;k<pos.count;k++){
         const y=src.getY(k)
         if(y>=.062)continue
         pos.setY(k,posing?y:.062+.053*(y-.062))
         pos.setZ(k,src.getZ(k)+(posing?0:.894*(y-.062)))
       }
       pos.needsUpdate=true;item.geometry.computeVertexNormals()
       item.geometry.computeBoundingSphere()
     }
   }
   const adjustment=(posing?.186:.072)*lift-.163*nod
   for(const piece of neckline){
     piece.scale.y=1+adjustment
     piece.position.y=-adjustment*1.468
   }
   const extension=.179*lift-.306*nod
   settleTie(.091+.441*extension)
   for(const [piece,y] of bind){
     piece.scale.y=1+extension
     piece.position.y=y+(y-1.55)*extension
   }
 }
}
