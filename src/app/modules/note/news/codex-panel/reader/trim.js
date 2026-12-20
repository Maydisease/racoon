import * as T from 'three'
import {gold,nail} from './atelier.js'

// Group rigid ink marks by shader. The original objects stay attached to
// their joints for the animation and the glasses' pointer hit test.
// Garment seams can change shape as the reader stands, so keep them out.
export function trim(scene,reader){
 const groups=[[],[],[]]
 const collect=o=>{
   if(!o.isMesh)return
   const m=o.material,g=o.geometry
   if(m.transparent||m.map||m.side!==T.DoubleSide||g.attributes.position.usage!==T.StaticDrawUsage)return
   if(m.isMeshBasicMaterial)groups[0].push(o)
   else if(m===gold)groups[1].push(o)
   else if(m===nail)groups[2].push(o)
 }
 // The body holds all of the flexible tailoring and is omitted.
 for(const node of scene.children)if(node!==reader.body)node.traverse(collect)
 for(let j=0;j<groups.length;j++){
   const list=groups[j]
   for(let i=0;i<list.length;i+=32)drawGroup(scene,list.slice(i,i+32),j===0)
 }
}

// At macro magnification the individual objects can be frustum culled.
// In the wider views draw the same pieces in a handful of groups.
export function focusTrim(camera){
 const close=camera.zoom>1.65
 camera.layers.disable(close?2:1)
 camera.layers.enable(close?1:2)
}
function drawGroup(scene,items,solid){
 const n=items.length
 if(n<2)return
 let vertices=0,indices=0
 for(const {geometry:g} of items){
   vertices+=g.attributes.position.count
   indices+=g.index?g.index.count:g.attributes.position.count
 }
 const geometry=new T.BufferGeometry()
 const index=vertices>65535?new Uint32Array(indices):new Uint16Array(indices)
 const xyz=new Float32Array(vertices*3),slot=new Uint8Array(vertices)
 const normals=solid?null:new Float32Array(vertices*3)
 let v=0,t=0
 for(let i=0;i<n;i++){
   const mesh=items[i],g=mesh.geometry,p=g.attributes.position
   xyz.set(p.array,3*v)
   if(normals)normals.set(g.attributes.normal.array,3*v)
   slot.fill(i,v,v+p.count)
   if(g.index)for(const k of g.index.array)index[t++]=v+k
   else for(let k=0;k<p.count;k++)index[t++]=v+k
   v+=p.count
   mesh.layers.set(1)
 }
 geometry.setIndex(new T.BufferAttribute(index,1))
 geometry.setAttribute('position',new T.BufferAttribute(xyz,3))
 geometry.setAttribute('mark',new T.BufferAttribute(slot,1))
 if(normals)geometry.setAttribute('normal',new T.BufferAttribute(normals,3))
 const source=items[0].material
 const frames=new Float32Array(16*n),data=new Float32Array((solid?3:9)*n)
 const vertexShader=`
   attribute float mark;
   uniform mat4 frame[${n}];
   ${solid?'varying vec3 tone;uniform vec3 inks['+n+'];':
     'varying vec3 n,p,dye; varying vec2 tex;uniform mat3 axes['+n+'];'}
   void main(){
     int i=int(mark);
     ${solid?'tone=inks[i];':'p=position;n=axes[i]*normal;tex=vec2(0.);dye=vec3(0.);'}
     gl_Position=projectionMatrix*frame[i]*vec4(position,1.);
   }`
 const fragmentShader=solid?`
   varying vec3 tone;
   void main(){
     gl_FragColor=vec4(tone,1.);
     #include <colorspace_fragment>
   }`:source.fragmentShader
 const uniforms=solid?{inks:{value:data}}:{...source.uniforms,axes:{value:data}}
 uniforms.frame={value:frames}
 const draw=new T.Mesh(geometry,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:T.DoubleSide}))
 const mv=new T.Matrix4(),basis=new T.Matrix3()
 draw.layers.set(2)
 draw.frustumCulled=false
 draw.onBeforeRender=(_,s,camera)=>{
   for(let i=0;i<n;i++){
     const obj=items[i]
     let node=obj
     while(node&&node.visible)node=node.parent
     if(node){
       // Completely clip this primitive even at the widest field of view.
       frames.fill(0,i*16,i*16+16)
       frames[i*16+14]=1
       frames[i*16+15]=1
       continue
     }
     mv.multiplyMatrices(camera.matrixWorldInverse,obj.matrixWorld).toArray(frames,16*i)
     if(solid)obj.material.color.toArray(data,3*i)
     else basis.getNormalMatrix(mv).toArray(data,9*i)
   }
 }
 scene.add(draw)
}
