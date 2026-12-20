import {dynamicSurface} from './surface.js'
import * as T from 'three'
import {sin,mix,cl,curve,obj} from './atelier.js'
import {stock} from './stock.js'

// The readable spread lies towards the reader (-Z). Additional sheets
// nest behind it, towards the person looking at the front of the paper.
// All use the same coordinates on the centre crease and share the grip.
export function sheaf(base,s,W,H,print,buffers){
 const {cloth,mapped,addSpan}=buffers
 const layers=[],stride=W+1,columns=4
 const source=base.geometry.attributes.position.array
 const template=base.geometry
 for(let k=0;k<columns;k++){
   const g=new T.BufferGeometry()
   g.setIndex(template.index)
   g.setAttribute('uv',template.attributes.uv)
   const P=new T.BufferAttribute(new Float32Array(source.length),3).setUsage(T.DynamicDrawUsage)
   g.setAttribute('position',P)
   const m=stock(s),mesh=obj(base,g,m)
   mesh.name=(s<0?'Left':'Right')+' sheet '+(k+1)
   mesh.frustumCulled=false;mesh.userData.paperLayer=true
   const A=new T.BufferAttribute(new Float32Array((W*2+H+1)*3),3).setUsage(T.DynamicDrawUsage)
   const edge=new T.BufferGeometry()
   A.array=mapped(A.array)
   edge.setAttribute('position',A);addSpan(edge,'position',A)
   const line=new T.Line(edge,new T.LineBasicMaterial({color:k===0?0x695b49:0x877861}))
   line.frustumCulled=false;mesh.add(line)
   g.boundingSphere=template.boundingSphere
   layers.push({mesh,P,A,m,refresh:dynamicSurface(g,buffers)})
 }
 // The paper cut, creases and grip are fixed in sheet coordinates. Bake
 // these weights once, then apply the live bend, slip and breathing to them.
 const count=(W+1)*(H+1),toe=mapped(new Float64Array(count),true),edges=new Uint16Array(W*2+H+1)
 const fields=9
 for(let k=0;k<columns;k++){
   const phase=k*.82+s*.321,shift=.0057*sin(phase*2.21)
   const terms=layers[k].terms=mapped(new Float64Array(fields*count),true)
   for(let i=0;i<=H;i++)for(let j=0;j<=W;j++){
     const a=j/W,b=i/H,index=i*stride+(s<0?W-j:j)
     const outer=curve(.618,1,a),foot=curve(.632,1,b),top=curve(.391,1,1-b)
     const hem=foot+top,roll=curve(.02,.27,a),grip=s<0?.448:.471
     const crush=curve(.647,.92,a)*(1-curve(.156,b>grip?.453:.386,Math.abs(b-grip)))
     const lip=outer*(1-crush),free=roll*(1-crush),upper=top+.78*foot
     const wave=sin(a*7.6+b*3.4+phase)
     const thickness=.0027+.0094*free*(.21+.43*upper+.36*outer)
     const air=free*(upper*.009+lip*.008+upper*lip*.004)
     const xb=lip*(.0057+.006*hem+shift*.37+.0022*wave)
     const fan=roll*(.785+.215*a)*(.01+.002*wave+.004*outer)
     const at=index*fields
     terms[at]=s*(xb+.0015*free*a)
     terms[at+1]=top*fan
     terms[at+2]=foot*fan
     terms[at+3]=roll
     terms[at+4]=thickness*(1-.49*crush)+air*(.8+.21*wave)
     terms[at+5]=air
     terms[at+6]=free*(.002*wave+.0025*sin(phase+9*b))*outer*hem
     terms[at+7]=free*(.41+.55*lip)*upper
     terms[at+8]=1-roll
     const edge=i===0?j:j===W?W+i:i===H?2*W+H-j:-1
     if(edge>=0)edges[edge]=index*3
   }
 }
 return (p,firm,front,back,hand)=>{
   const from=p.version%3,to=(from+1)%3
   // During the lift one leaf moves out of the right stack. Its weight
   // settles on the left at the end of the sweep. The last spread cycles.
   const phase=from===2?curve(.192,.787,p.turn):s<0?curve(.745,.996,p.turn):curve(.002,.205,p.turn)
   const transfer=mix(from,to,phase)
   const count=s<0?2+transfer:4-transfer
   const turn=sin(p.turn*Math.PI),loose=1-firm
   const slip=(s<0?p.lagSide:p.lagHold)+.51*p.lagTilt
   const tug=Math.min(.85,Math.hypot(p.pageX,p.pageY))
   const bow=.083*p.breath+.32*loose
   const gravity=(.91+.13*firm)*(1-.55*p.lower)
   const motion=.078*slip+.065*p.lagTurn+.023*turn+.028*tug
   // Only the foot of the sheaf can bear against the desk. The support
   // surface is shared by every sheet and follows the current base mesh.
   if(cloth)cloth.support(source.byteOffset,toe.byteOffset)
   else for(let i=0,n=0;n<source.length;i++,n+=3){
     const x=source[n],y=source[n+1],z=source[n+2]
     toe[i]=y>=.192&&(z<=1.894||x>=-.443)?1:curve(.084,.192,y)*(1-curve(1.894,2.19,z)*curve(.443,.94,-x))
   }
   for(let k=0;k<columns;k++){
     const {mesh,P,A,m,refresh}=layers[k],depth=count-k
     mesh.visible=depth>.048
     if(!mesh.visible){
       if(!P.version){P.array.set(source);P.needsUpdate=true}
       continue
     }
     const U=m.uniforms,ink=base.material.uniforms
     U.recto.value=k===0?print[front]:print[2+((back-2+2*k)%(print.length-2))]
     U.verso.value=print[2+((back-2+2*(k+1))%(print.length-2))]
     U.hand.value=hand;U.grasp.value=ink.grasp.value
     U.leafDepth.value=ink.leafDepth.value
     U.curl.value=p.turn;U.tip.value=0
     U.layer.value=k===0?1:2
     const f=cl(depth),rate=depth/(count+.01),dy=depth*gravity,slipRate=motion*rate
     const t=layers[k].terms,xyz=P.array
     if(cloth){
       cloth.stack(source.byteOffset,xyz.byteOffset,toe.byteOffset,t.byteOffset,depth,rate,dy,slipRate,bow)
       cloth.outline(xyz.byteOffset,A.array.byteOffset,s<0)
     }else{
       for(let n=0,i=0,q=0;n<source.length;n+=3,i++,q+=fields){
         const folded=3*rate*t[q+8]+depth*t[q+3]
         const dz=folded*(t[q+4]+bow*t[q+5])+f*t[q+6]
         const wobble=slipRate*t[q+7]
         xyz[n]=source[n]+depth*t[q]
         xyz[n+1]=source[n+1]+(t[q+1]-toe[i]*t[q+2])*dy+.24*wobble
         xyz[n+2]=source[n+2]+dz+Math.max(-.381*dz,wobble)
       }
       for(let i=0;i<edges.length;i++){
         const n=edges[i]
         A.setXYZ(i,xyz[n],xyz[n+1],xyz[n+2])
       }
     }
     A.needsUpdate=true
     refresh()
   }
 }
}
