import * as T from 'three'
import {v,obj,stroke} from './atelier.js'
// All panels are cut around the same chest. The two dimensions of a patch
// run across the cloth and from its upper to its lower edge.
function panel(body,name,mat,s,at,U=24,V=25){
 const points=[],uv=[],indices=[]
 for(let i=0;i<=V;i++)for(let j=0;j<=U;j++){
   const u=j/U,t=i/V,p=at(u,t)
   points.push(s*p.x,p.y,p.z);uv.push(u,t)
   if(i<V&&j<U){
     const a=i*(U+1)+j,b=a+U+1
     if(s>0)indices.push(a,b,a+1,b,b+1,a+1)
     else indices.push(a,a+1,b,b,a+1,b+1)
   }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(indices);geo.computeVertexNormals()
 const part=obj(body,geo,mat);part.name=name
 return part
}
const cubic=(a,b,c,d,t)=>{
 const f=1-t
 return a.clone().multiplyScalar(f*f*f).addScaledVector(b,3*f*f*t).addScaledVector(c,3*f*t*t).addScaledVector(d,t*t*t)
}
const ruled=(a,b,c,d)=>t=>cubic(v(...a),v(...b),v(...c),v(...d),t)
function seam(body,mat,s,edge,thickness,depth=0){
 const path=Array.from({length:29},(_,i)=>{
   const p=edge(i/28)
   p.x*=s;p.z+=depth
   return p
 })
 return stroke(body,mat,path,thickness,42)
}
export {panel,seam,cubic,ruled}
