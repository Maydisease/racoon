import * as T from 'three'

// All deforming patches here have a fixed triangle list and unmodified xyz
// attributes. Accumulate the same area-weighted normals and in the same
// order as BufferGeometry, without converting every vertex to a Vector3.
export function dynamicSurface(g,{cloth,mapped,addSpan}) {
  const p=g.attributes.position.array, ix=g.index.array
  g.attributes.position.setUsage(T.DynamicDrawUsage)
  if(!g.attributes.normal)g.setAttribute('normal',new T.BufferAttribute(new Float32Array(p.length),3))
  const attr=g.attributes.normal.setUsage(T.DynamicDrawUsage),n=attr.array
  if(cloth&&ix instanceof Uint16Array){
    const points=g.attributes.position.array=mapped(p)
    const normals=attr.array=mapped(n)
    const triangles=mapped(ix,true)
    addSpan(g,'position',g.attributes.position)
    addSpan(g,'normal',attr)
    return ()=>{
      cloth.normals(points.byteOffset,normals.byteOffset,triangles.byteOffset,points.length/3,ix.length)
      g.attributes.position.needsUpdate=attr.needsUpdate=true
    }
  }
  return ()=>{
    n.fill(0)
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
      const x=p[b],y=p[b+1],z=p[b+2]
      const cx=p[c]-x,cy=p[c+1]-y,cz=p[c+2]-z
      const ax=p[a]-x,ay=p[a+1]-y,az=p[a+2]-z
      const nx=cy*az-cz*ay,ny=cz*ax-cx*az,nz=cx*ay-cy*ax
      n[a]+=nx;n[a+1]+=ny;n[a+2]+=nz
      n[b]+=nx;n[b+1]+=ny;n[b+2]+=nz
      n[c]+=nx;n[c+1]+=ny;n[c+2]+=nz
    }
    for(let i=0;i<n.length;i+=3){
      const x=n[i],y=n[i+1],z=n[i+2]
      const scale=1/(Math.sqrt(x*x+y*y+z*z)||1)
      n[i]=x*scale;n[i+1]=y*scale;n[i+2]=z*scale
    }
    g.attributes.position.needsUpdate=attr.needsUpdate=true
  }
}
