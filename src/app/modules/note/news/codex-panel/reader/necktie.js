import {textiles} from './weave.js'
import * as T from 'three'
import {obj,pi,cos,sin,curve,egg,gold} from './atelier.js'

// Measured from the shirt front. Each ring specifies height, half width,
// back and front. The blade rises behind the knot and pinches into a dimple.
function silkGeometry(rows,knot){
 const mesh=new T.BufferGeometry(),pts=[],index=[],N=64
 for(let r=0;r<rows.length;r++){
   const [y,w,back,front]=rows[r]
   for(let j=0;j<N;j++){
     const a=2*pi*j/N,u=sin(a),cosine=cos(a),face=Math.max(0,cosine)
     let x=w*u,h=y,z
     if(knot){
       const centre=back+.22*(front-back)
       z=centre+(front-centre)*face**1.23+(centre-back)*Math.min(0,cosine)
       h+=.006*face*face-(.023+.005*u)*curve(1.71,1.902,y)
       x=.977*x+.003*(1-curve(1.665,1.92,y))
       h=1.905+1.117*(h-1.905)
     }else{
       const tuck=curve(1.39,1.658,y),flute=u+.071*tuck
       z=back+.026+.026*Math.min(0,cosine)+(front-back-.026)*face
       z-=.037*tuck*face*Math.exp(-18*flute*flute)
       x*=1.06+.172*Math.sin(3*tuck);x+=.003*tuck
     }
     pts.push(x,h,z)
     const i=N*r+j,k=r*N+(j+1)%N
     if(r)index.push(i,k,i-N,k,k-N,i-N)
   }
 }
 for(let j=1;j<N-1;j++){
   const base=(rows.length-1)*N
   index.push(0,j,j+1,base,base+j+1,base+j)
 }
 mesh.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 mesh.setIndex(index);mesh.computeVertexNormals()
 return mesh
}

export function necktie(body){
 const blade=silkGeometry([
   [1.69,.079,.793,.929],[1.638,.083,.799,.954],[1.564,.086,.806,.968],
   [1.484,.116,.808,.991],[1.356,.161,.812,1.006],[1.24,.196,.822,1.001],
   [1.087,.204,.818,.986],[.926,.187,.82,.949],[.789,.147,.817,.919],
   [.716,.114,.812,.899],[.56,.041,.806,.887]
 ],false)
 const knot=silkGeometry([
   [1.922,.112,.765,.831],[1.918,.142,.741,.876],[1.908,.159,.739,.919],
   [1.889,.164,.74,.952],[1.862,.158,.745,.967],[1.817,.146,.751,.975],
   [1.747,.12,.766,.974],[1.687,.102,.775,.966],[1.661,.091,.788,.955],
   [1.655,.082,.803,.941],[1.657,.072,.829,.919]
 ],true)
 const bladePart=obj(body,blade,textiles.tie);bladePart.name='Silk'
 const knotPart=obj(body,knot,textiles.knot);knotPart.name='Windsor'

 return distance=>{
   knotPart.position.y=distance
   bladePart.scale.y=1+distance/.843
   bladePart.position.y=(1-bladePart.scale.y)*.797
 }
}
