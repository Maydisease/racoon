import {dynamicSurface} from './surface.js'
import {sheaf} from './leaves.js'
import * as T from 'three'
import {v,group,obj,pi,cos,sin,mix,cl,curve} from './atelier.js'
import {news,editionSize} from './print.js'
import {paperShadow} from './page-shadow.js'
import {stock} from './stock.js'

const W=40,H=26,S=W+1
const bell=x=>Math.exp(-x*x)
const material=(side,i,j)=>3*(i*S+(side<0?W-j:j))

// Each half has its own curl and cross-crease. The centre fold is shared;
// a short flat patch under each thumb has to stay tangent to the fingertips.
function shape(leaf,p,firm,form=null){
 const {lower:L,pageX:dx,pageY:dy,breath,turn,pageHand:lift,park,freeHand,lagX,lagY,lagTilt,lagHold,lagSide,lagTurn}=p
 const s=leaf.side,P=leaf.P
 const left=s<0,drop=left?park:0,loose=left?Math.max(.09*freeHand,park,p.draw):Math.max(.38*lift,p.reach)
 const hand=left?.436:.46
 const tug=Math.min(1,Math.sqrt(dx*dx+dy*dy)*1.55)
 const swing=sin(pi*turn)
 const opening=curve(.005,.331,turn)*(1-curve(.677,.99,turn))
 const tension=(1-.39*tug)*(1-.82*firm)
 const flutter=left?lagSide:lagHold
 const reach=left?p.draw:p.reach
 const tilt=L*(1.09-.09*L)
 const pulling=!!(tug||lagX||lagY)
 const relax=curve(0,.47,reach),dropSwing=.273*sin(pi*drop)
 const droop=tension*(1-.85*L)
 const bendLag=.97*lagTilt+.23*lagHold+.22*lagSide
 const hold=1-.49*loose
 for(let j=0;j<=W;j++){
   const a=j/W,U=s*a,centre=sin(pi*a),bend=curve(.065,.894,a)
   const shoulder=curve(.56,.99,a),corner=curve(.755,1,a)
   const gather=bell((a-.765)*7)
   const rib=sin((5.56+.45*s)*a+s*.79)*centre
   const wing=sin(2*pi*a)*(.884+.116*s)
   // When both hands hold the fold open, each page has a broad, shallow bow.
   // The height along the fold is shared, including as either hand lets go.
   const cross=mix(.12*bend-.016*wing+.007*U,.069+.007*a+.012*U-.008*centre,firm)
   const rise=mix(.224*(.56*a+.44*bend),.077+.069*a,firm)
   const aim=U-p.grabU,finger=Math.max(0,1-.5*Math.abs(aim))
   const soften=p.settle*(left?1:-.19)*a
   for(let i=0;i<=H;i++){
     const b=i/H,h=1-b,upper=h*h*h,foot=b*b*b
     const flap=upper+foot
     const release=curve(.12,.4,Math.abs(b-hand))
     const active=1-shoulder*(1-release)
     const lip=corner*flap
     const flex=bendLag*active
     const fold=bell((b-.556-.019*(a-.5))*20)
     let pull=0,trail=0,ridge=0,spot=0
     if(pulling){
       const land=curve(.52,.87,a)*(1-curve(.215,.47,Math.abs(b-hand)))
       const shift=mix(b,hand,land)-p.grabV
       spot=bell(aim*1.98)*bell(shift*2.12)
       // The hands follow a fraction of the drag. Its remainder opens the
       // fold and raises a local ridge running away from the picked position.
       pull=(.268+.211*finger+.47*spot)*(1-.68*curve(.06,1,-U))
       trail=(.29+.33*flap)*(1-spot)*active
       const pinch=(tug+.25*Math.abs(lagX))*active*(1-.89*shoulder)
       ridge=(.21*spot+.045*bell((aim+.57*shift)*7)*bell(shift*2.2))*pinch
     }
     let x=(.078-.034*firm)*h+(.034-.026*firm)*sin(pi*b)+s*a*(2.286+.037*firm+(.176-.073*firm)*h)
     let y=.109+.026*breath+cross*(1-.53*L)+h*(1.703+rise-.835*L)
     let z=2.39-.868*a-.118*h+.032*sin(pi*b)
     // Cold set down the fold and a hollow where the thumb has compressed the stock.
     x+=s*((.021*rib-.067*lip)*(1-.83*firm)-.041*lift*a)
     y+=droop*(-(.027+.01*s)*wing*h+.033*rib*(.42+h)+.024*U*h-(.083-.051*s)*corner*upper-.027*corner*foot+.056*s*centre*upper)
     z+=droop*(.16*centre+.064*rib*(h+.2)-(.13-.04*s)*corner*upper+.077*lip*b)
     z+=active*(.019*fold+.025*gather*sin(9.8*b+.5*s)+.022*centre*sin(13*a+3*b+s))
     // The free side sags over the desk. Rotation gives the sheet depth as
     // the top edge is lowered, while the bottom edge remains on the table.
     z+=.18*L*(1-.3*a)-tilt*h*(.99-.701*bend)+.056*L*sin(pi*b)
     // The reader opens the spread a little to let the inner leaf pass the
     // muzzle. The outer pair remains under tension along the centre fold.
     y-=.052*lift*a*h+.08*loose*bend+.072*opening*(.2+.8*h)
     z+=opening*(.257+.31*h+.045*centre)
     x-=s*.061*opening*a
     y+=.018*swing*centre*(.4+h)+.047*loose*flap*a
     z+=.08*lift*a*h-.052*loose*shoulder
     x+=.415*drop*a
     y-=.545*drop*a*h
     y-=.331*relax*curve(.17,.9,a)*h
     z+=(.146+.373*corner)*relax*bend*h
     z-=.17*drop*a
     y-=dropSwing*a*h
     // Breathing and hand motion excite the free edges, not the print itself.
     const breathBend=breath*active*(.013*centre+.028*lip)*(1-.87*firm)
     const delayed=(.45*lagHold+.16*lagSide+.42*lagTurn)*centre*flap
     x+=dx*pull+.32*lagX*trail+.03*flex*U
     y+=dy*pull*(.47+.53*h)+.21*dx*U+.47*lagY*trail+breathBend-.24*flex*h
     y+=.26*delayed-.33*flutter*lip+(.025-.019*firm)*breath*U*hold
     z+=ridge+.12*lagX*U*trail+.23*lagY*trail-.27*flex*h+.56*flutter*lip+.62*delayed
     z+=(.066-.056*firm)*breath*flap*centre-.055*tug*(1-spot)-.146*tug*b*(1-corner)
     y+=soften*(.033*upper-.013*foot)
     z+=soften*(.062*upper-.026*foot)
     // With both hands at rest only breathing and the residual bend move
     // these vertices. Record the exact weights before the nonlinear contact.
     if(form){
       const at=material(s,i,j)*2
       form[at]=x;form[at+1]=y;form[at+2]=z
       form[at+3]=.026+active*(.013*centre+.028*lip)*(1-.87*firm)+(.025-.019*firm)*U
       form[at+4]=(.066-.056*firm)*flap*centre
       form[at+5]=curve(.51,.98,-x)*(1-curve(2.1,2.45,-x))
     }
     // Contact with the desk slides at the foot, never through it.
     const rim=curve(1.89,2.188,z)*curve(.51,.98,-x)*(1-curve(2.1,2.45,-x))
     const height=.082+.129*rim
     if(y<height){const d=height-y;y=height-.049+.049*Math.exp(-d/.049);z+=.125*d}
     const k=material(s,i,j)
     P[k]=x;P[k+1]=y;P[k+2]=z
   }
 }
}

// The same flexible surface under the weight of two steady grips. Only
// evaluate the active modes. Dragging and releasing use the full solve.
function restForm(side){
 const form=new Float64Array(S*(H+1)*6)
 const neutral={lower:0,pageX:0,pageY:0,breath:0,turn:0,pageHand:0,park:0,freeHand:0,lagX:0,lagY:0,lagTilt:0,lagHold:0,lagSide:0,lagTurn:0,reach:0,draw:0,grabU:0,settle:0}
 shape({side,P:new Float32Array(form.length/2)},neutral,1,form)
 return form
}
function breathe({P,form},amount){
 for(let k=0,n=0;k<P.length;k+=3,n+=6){
   P[k]=form[n]
   let y=form[n+1]+amount*form[n+3],z=form[n+2]+amount*form[n+4]
   if(y<.211){
     const d=.082+.129*curve(1.89,2.188,z)*form[n+5]-y
     if(d>0){y+=d-.049+.049*Math.exp(-d/.049);z+=.125*d}
   }
   P[k+1]=y;P[k+2]=z
 }
}

// A travelling bend turns the leaf towards the reader (-Z). Integrating
// its tangent preserves the length of every paper strip. The integral of the
// logistic over a strip is the turned fraction, so the edge never snaps shut.
function carry(leaf,p,R,L){
 const T=p.turn,P=leaf.P
 const curl=13.4-2.1*curve(.67,.99,T)
 const ramp=Math.exp(curl)
 const roll=sin(pi*T)
 for(let i=0;i<=H;i++){
   const b=i/H,mid=bell((b-.445)*3.62)
   let k=3*i*S,l=k+3*W
   let x=R[k],y=R[k+1],z=R[k+2]
   P[k]=x;P[k+1]=y;P[k+2]=z
   // The thumb lifts the centre of the margin before the top and foot.
   const lead=.85*(mid-1)*(1-curve(.025,.26,T))+.098*(.39-b)
   const phase=T+lead*T*(1-T)
   const offset=(ramp-Math.exp(curl*phase))/Math.expm1(curl*phase)
   for(let j=1;j<=W;j++){
     k+=3;l-=3
     const a=j/W,u=(j-.5)/W
     const rx=R[k]-R[k-3],ry=R[k+1]-R[k-2],rz=R[k+2]-R[k-1]
     const lx=L[l]-L[l+3],ly=L[l+1]-L[l+4],lz=L[l+2]-L[l+5]
     const ar=Math.atan2(rz,rx),al=-pi-Math.atan2(lz,-lx)
     const arc=1/(1+offset*Math.exp(-curl*u))
     const angle=mix(ar,al,arc)
     const rise=roll*a*(.248+.047*(1-b)+.035*sin(pi*a))+
       .076*curve(.002,.086,T)*(1-curve(.106,.32,T))*a*a*(.74+.26*mid)
     const lift=mix(R[k+1],L[l+1],phase)+rise
     const len2=mix(rx*rx+ry*ry+rz*rz,lx*lx+ly*ly+lz*lz,phase)
     const dl=Math.sqrt(Math.max(.22*len2,len2-(lift-y)*(lift-y)))
     x+=dl*cos(angle);z+=dl*sin(angle);y=lift
     P[k]=x;P[k+1]=y;P[k+2]=z-.003*curve(0,.06,a)-.002*a-.015*curve(.006,.086,T)*(1-curve(.29,.49,T))*sin(pi*a)
   }
 }
}

function point(leaf,a,b){
 const x=cl(a)*W,y=cl(b)*H,u=Math.min(W-1,Math.floor(x)),r=Math.min(H-1,Math.floor(y)),P=leaf.P
 const m=material(leaf.side,r,u),n=m+(leaf.side<0?-3:3),stride=3*S
 return v().fromArray(P,m).lerp(v().fromArray(P,n),x-u).lerp(v().fromArray(P,m+stride).lerp(v().fromArray(P,n+stride),x-u),y-r)
}
function foldFrame(leaf){
 const u=.936,b=.442
 const pointAt=point(leaf,u,b)
 const X=point(leaf,u+.02,b).sub(point(leaf,u-.02,b)).normalize()
 const Y=point(leaf,u,b-.03).sub(point(leaf,u,b+.03)).normalize()
 const Z=v().crossVectors(X,Y).normalize()
 Y.crossVectors(Z,X).normalize()
 return {point:pointAt,X,Y,Z}
}
function grip(leaf,b,p){
 const s=leaf.side,edge=point(leaf,1,b)
 const X=edge.clone().sub(point(leaf,.934,b)).multiplyScalar(s).normalize()
 const Y=point(leaf,1,b-.043).sub(point(leaf,1,b+.043)).normalize()
 const Z=v().crossVectors(X,Y).normalize()
 X.crossVectors(Y,Z).normalize()
 const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X,Y,Z))
 return {center:edge.addScaledVector(Z,.228+.021*Math.min(1,Math.hypot(p.pageX,p.pageY)*2)).addScaledVector(X,.054*s),q}
}

export async function paper(scene,buffers,checkpoint){
 const {cloth,mapped,addSpan}=buffers
 const root=group(scene),print=[]
 for(let i=0;i<editionSize;i++){
   await checkpoint()
   print.push(news(i))
 }
 await checkpoint()
 let firm=1
 function leaf(side){
   const g=new T.PlaneGeometry(1,1,W,H)
   const mesh=obj(root,g,stock(side))
   const A=g.attributes.position,refresh=dynamicSurface(g,buffers),P=A.array
   A.setUsage(T.DynamicDrawUsage)
   // The sheets move within the same spread. Raycasting still intersects
   // the current triangles, including the lifted inside leaf.
   g.boundingSphere=new T.Sphere(v(0,1,1.6),5)
   mesh.frustumCulled=false
   const edge=new T.BufferGeometry()
   const line=new T.Line(edge,new T.LineBasicMaterial({color:0x695e4e}))
   const B=new T.BufferAttribute(new Float32Array((2*W+H+1)*3),3)
   B.array=mapped(B.array)
   edge.setAttribute('position',B);addSpan(edge,'position',B)
   line.frustumCulled=false
   mesh.add(line)
   if(side&&cloth)cloth.cut(side)
   const nest=side?sheaf(mesh,side,W,H,print,buffers):null
   return {mesh,P,side,form:side&&!cloth?restForm(side):null,set(p,face,reverse,hand=0,tip=0){
      if(cloth)cloth.outline(P.byteOffset,B.array.byteOffset,side<0)
      else{
        let r=0
        const put=(i,j)=>{let k=material(side,i,j);B.setXYZ(r++,P[k],P[k+1],P[k+2])}
        for(let j=0;j<=W;j++)put(0,j)
        for(let i=1;i<=H;i++)put(i,W)
        for(let j=W-1;j>=0;j--)put(H,j)
     }
      B.needsUpdate=true
      refresh()
      const U=mesh.material.uniforms
      U.recto.value=print[(face+editionSize)%editionSize];U.verso.value=print[(reverse+editionSize)%editionSize]
      U.hand.value=hand;U.grasp.value=side<0?.472:.511;U.tip.value=tip;U.curl.value=p.turn
      if(nest)nest(p,firm,face,reverse,hand)
   }}
 }
 const L=leaf(-1),R=leaf(1),F=leaf(0)
 function update(p){
   const {turn:u,version:v,pageHand}=p
   const release=Math.max(.254*pageHand,.132*p.freeHand,p.park,p.draw,p.reach,.228*sin(pi*u))
   const drag=Math.hypot(p.pageX,p.pageY)
   firm=(1-curve(0,.72,release))*(1-curve(.025,.61,drag))
   const steady=!release&&!drag&&!u&&!p.lower&&!p.settle&&
     Math.max(Math.abs(p.lagX),Math.abs(p.lagY),Math.abs(p.lagTilt),Math.abs(p.lagHold),Math.abs(p.lagSide),Math.abs(p.lagTurn))<1e-8
   if(cloth){
     const bend=(leaf,drop,loose,reach,settle)=>cloth.bend(leaf.P.byteOffset,leaf.side,firm,p.lower,p.pageX,p.pageY,
       p.breath,p.turn,p.pageHand,drop,loose,reach,settle,p.lagX,p.lagY,p.lagTilt,p.lagHold,p.lagSide,p.lagTurn,p.grabU,p.grabV)
     bend(L,p.park,Math.max(.09*p.freeHand,p.park,p.draw),p.draw,p.settle)
     bend(R,0,Math.max(.38*p.pageHand,p.reach),p.reach,-.19*p.settle)
   }else if(steady){breathe(L,p.breath);breathe(R,p.breath)}
   else{shape(L,p,firm);shape(R,p,firm)}
   // The outer two faces never turn. A leaf carries the departing inside
   // left and the arriving inside right, then merges into the other stack.
   const open=u>.0007&&u<.9993
   const spread=n=>2+2*(n%((editionSize-2)/2))
   const from=spread(v),to=spread(v+1)
   L.set(p,0,(u>=.9993?to:from)+1,1-Math.max(p.park,p.draw))
   R.set(p,1,u>.0007?to:from,1-Math.max(pageHand,p.reach))
   F.mesh.visible=open
   if(open){
     if(cloth)cloth.carry(F.P.byteOffset,R.P.byteOffset,L.P.byteOffset,u)
     else carry(F,p,R.P,L.P)
     F.set(p,to+1,from,0,1-curve(.097,.22,u))
   }
   return {fold:pageHand>0?foldFrame(open&&u<.5?F:R):null,cig:grip(L,.436,p),pinch:grip(R,.46,p)}
 }
 // All layers use the same material coordinates. Project hits on a free
 // edge to the corresponding half without changing the grabbed location.
 const planes=[]
 root.traverse(child=>{if(child.isMesh)planes.push(child)})
 const hits=[]
 function pick(ray,hover=false){
   if(hover&&cloth){
     const {origin:o,direction:d}=ray.ray
     for(const page of planes){
       if(page.visible&&cloth.overPaper(page.geometry.attributes.position.array.byteOffset,
          o.x,o.y,o.z,d.x,d.y,d.z))return true
     }
     return null
   }
   hits.length=0
   for(const page of planes){
     if(!page.visible)continue
     const g=page.geometry
     // Only refresh precise picking bounds on demand. A cursor query
     // needs any visible layer, a grab needs the nearest material UV.
     if(g.userData.boundsVersion!==g.attributes.position.version){
       g.computeBoundingBox()
       g.userData.boundsVersion=g.attributes.position.version
     }
     ray.intersectObject(page,false,hits)
     if(hover&&hits.length)break
   }
   const hit=hits[0]
   if(!hit)return null
   const half=hit.object.userData.paperLayer?hit.object.parent:hit.object
   return {half:half===L.mesh?-1:half===R.mesh?1:0,uv:hit.uv}
 }
 const shadow=paperShadow(F.mesh,L.mesh,R.mesh)
 return {mesh:root,update,pick,textures:print,cast:shadow.cast,dispose:shadow.dispose}
}
