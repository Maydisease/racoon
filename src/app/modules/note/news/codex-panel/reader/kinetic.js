import * as T from 'three'
import payload from './kernel.js'

// No fetch or worker is needed, even under file://. Keep the exact JS
// solver available in WebViews whose content policy disallows Wasm.
let compiled
function load(){
 try {
  compiled ??= new WebAssembly.Module(Uint8Array.from(atob(payload),x=>x.charCodeAt(0)))
  return new WebAssembly.Instance(compiled,{env:Math}).exports
 }catch{return null}
}
class Range extends T.InterleavedBufferAttribute{
 constructor(stream,view){
   super(stream,3,(view.byteOffset-stream.array.byteOffset)/4)
   this.view=view
 }
 get count(){return this.view.length/3}
 get array(){return this.view}
 get version(){return this.data.version}
}

// Only the compiled module is shared. Each mounted reader owns its heap,
// typed array views and GPU update ranges, including across chat resets.
export function createBuffers(){
  const cloth=load()
  let cursor=cloth?cloth.__heap_base.value:0
  // This fixed memory never grows. Every attribute remains a stable view
  // for the lifetime of this one scene, including after GL context restore.
  let constants=cloth?.memory.buffer.byteLength ?? 0
  function mapped(data,immutable=false){
   if(!cloth)return data
   const buffer=cloth.memory.buffer
   if(data.buffer===buffer)return data
   const bytes=Math.ceil(data.byteLength/16)*16
   if(immutable)constants-=bytes
   const offset=immutable?constants:cursor
   if(!immutable)cursor+=bytes
   if(cursor+16>=constants)throw Error("Deformation buffer exhausted")
   const view=new data.constructor(buffer,offset,data.length)
   view.set(data)
   return view
  }

  // Coalesce each of the two dynamic regions into one update per pose.
  const streams=[]
  function startStream(){
   if(!cloth)return
   streams.push({offset:cursor,attrs:[]})
  }
  function addSpan(g,name,attribute){
   if(cloth&&streams.length)streams.at(-1).attrs.push([g,name,attribute.array])
  }
  function endStream(){
   if(!cloth)return
   const s=streams.at(-1)
   const size=Math.ceil((cursor-s.offset)/12)*3
   s.data=new T.InterleavedBuffer(new Float32Array(cloth.memory.buffer,s.offset,size),3).setUsage(T.DynamicDrawUsage)
   for(const [g,name,a]of s.attrs)g.setAttribute(name,new Range(s.data,a))
   s.attrs.length=0
  }
  function upload(){
   for(const stream of streams)stream.data.needsUpdate=true
  }
  return {cloth,mapped,startStream,addSpan,endStream,upload}
}
