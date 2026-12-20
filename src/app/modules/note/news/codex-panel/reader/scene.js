import {readingPlates,quietPose} from './reading.js'
import {trim,focusTrim} from './trim.js'
import {createBuffers} from './kinetic.js'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {v,resetGrain,group,cl,mix,curve,sin,cos} from './atelier.js'
import {character} from './character.js'
import {gesture} from './gesture.js'
import {paper} from './paper.js'
import {desk,vapour,backdrop} from './set.js'
import {fabricReady} from './weave.js'
import {Motion} from './motion.js'

export function prepareLandscape(root){
 resetGrain()
 backdrop(root)
}

// Leave room for the composer and close button while preparing the illustration.
// A microtask alone would not allow a paint or a pointer event between batches.
function loadingSteps(signal){
 let start=performance.now()
 return async function checkpoint(){
   signal.throwIfAborted()
   if(performance.now()-start<7)return
   await new Promise(resolve=>setTimeout(resolve,0))
   signal.throwIfAborted()
   start=performance.now()
 }
}

export async function createReader(canvas,signal){
 const checkpoint=loadingSteps(signal)
 const response=await fetch('assets/news-reader/reader.glb',{signal})
 if(!response.ok)throw Error('Cannot load the reader model ('+response.status+')')
 const data=await response.arrayBuffer()
 signal.throwIfAborted()
 const [{scene:kit}]=await Promise.all([new GLTFLoader().parseAsync(data,''),fabricReady])
 signal.throwIfAborted()
 let renderer
 const scene=new T.Scene()
 const events=new AbortController()
 let pages
 function sceneResources(){
   const resources=new Set(pages?.textures)
   scene.traverse(o=>{
     if(o.geometry)resources.add(o.geometry)
     if(!o.material)return
     resources.add(o.material)
     if(o.material.map)resources.add(o.material.map)
     for(const u of Object.values(o.material.uniforms||{})){
       if(u.value?.isTexture&&!u.value.isRenderTargetTexture)resources.add(u.value)
     }
   })
   return resources
 }
 function dispose(){
   events.abort()
   pages?.dispose()
   for(const resource of sceneResources())resource.dispose()
   renderer?.dispose()
   // A cancelled load can restart on this same canvas before context restoration.
   if(!signal.aborted||!canvas.isConnected)renderer?.forceContextLoss()
 }
 try{
   const buffers=createBuffers()
   await checkpoint()
   const table=group(scene)
   desk(table)
   const air=vapour(table),uncle=await character(scene,kit,checkpoint)
   await checkpoint()
   buffers.startStream()
   const hands=await gesture(scene,kit,buffers,checkpoint)
   buffers.endStream()
   buffers.startStream()
   pages=await paper(scene,buffers,checkpoint)
   buffers.endStream()
   trim(scene,uncle)
   await checkpoint()
   renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
   const cam=new T.OrthographicCamera(-4.786,4.786,2.78,-2.78,.1,75)
   focusTrim(cam)
   await renderer.compileAsync(scene,cam)
   await checkpoint()
   // Stage newspaper pages and cloth swatches in small batches. Otherwise the
   // first visible draw synchronously uploads all canvases and their mipmaps.
   for(const item of sceneResources()){
     if(!item.isTexture)continue
     renderer.initTexture(item)
     await checkpoint()
   }
   const setActive=animate({scene,renderer,cam,canvas,buffers,table,air,uncle,hands,pages,signal:events.signal})
   return {setActive,dispose}
 }catch(error){
   dispose()
   throw error
 }
}

function animate({scene,renderer,cam,canvas,buffers,table,air,uncle,hands,pages,signal}){
 function resize(){
   // Supersample thin engravings on a standard display, capped at Retina.
   const w=canvas.clientWidth*2,h=canvas.clientHeight*2
   if(!w||!h||canvas.width===w&&canvas.height===h)return false
   renderer.setSize(w,h,false)
   return true
 }
 resize()
 const m=new Motion(),p=m.p
 let points,weight=0
 const timeOfDay=()=>{const d=new Date();return d.getHours()*3600+d.getMinutes()*60+d.getSeconds()+d.getMilliseconds()/1000}
 let watchTime=timeOfDay()
 const rest={...p}
 // All passes share the actual meshes, surface solver, materials, depth
 // and clock. No second WebGL context or alternate character model.
 function install(q){
   const anchors=uncle.update(q)
   points=hands.update(q,anchors,pages.update(q))
   buffers.upload()
   return points
 }
 const layers=readingPlates({canvas,renderer,cam,scene,uncle,hands,table,
   pose:(version,watchTime,blink=0,eyeScan=0)=>install({...rest,version,watchTime,blink,eyeScan})})
 const floating=scene.children.filter(o=>o!==uncle.head&&o!==table&&!o.layers.isEnabled(2)&&!hands.tableware.includes(o))
 function align(dy){for(const o of floating)o.position.y+=dy}
 function livePose(){
   if(!weight)return p
   const q=quietPose(p.t),a=1-weight
   return {...p,eyeScan:p.glance*a+q.g*weight,glance:p.glance*a,tilt:p.tilt*a,reading:p.reading*a,breath:p.breath*a,
     quietPose:{x:q.x*weight,y:q.y*weight,roll:q.roll*weight,body:q.body*weight}}
 }
 function draw(angle=0,pose=true){
   // Past the profile, look down the forearm into the inside spread.
   const shoulder=curve(1.094,2.13,Math.abs(angle))
   const focus=2.208-.11*shoulder
   cam.position.set(-18*sin(angle)-.193,4.82+4.57*shoulder,18*cos(angle)+.72)
   cam.lookAt(-.193,focus,.72)
   const dy=weight?quietPose(p.t).body*weight:0
   if(pose){
     p.watchTime=watchTime
     install(livePose())
     if(dy)points.tip.y+=dy
     air(p,points)
     pages.cast(renderer,cam)
   }
   if(dy)align(dy)
   renderer.render(scene,cam)
   if(dy)align(-dy)
   layers.reveal()
 }
 draw()

 let active=true,blocked=false,dirty=false
 let target=0,angle=0,last=0,raf=0,pressed=null
 let holdUntil=0
 function interrupt(due=false){
   if(!layers.sync(m,due))return false
   weight=1
   last=0;dirty=true
   if(!due)holdUntil=m.t+.32
   return true
 }
 function resumeAction(){
   if(interrupt(true))wake()
 }

 function wake(){
   if(!raf&&active&&!blocked&&!layers.active)raf=requestAnimationFrame(tick)
 }
 function tick(now){
   raf=0
   const dt=last?Math.min(.067,(now-last)/1000):.016
   const rotate=Math.abs(target-angle)>.0001
   const moving=!m.reduce||m.action!=='idle'
   if(!dirty&&!rotate&&!moving){last=0;return}
   const quiet=!rotate&&!pressed&&m.action==='idle'&&m.until<m.t-.5&&Math.abs(m.t-m.blink)>.192
   if(last&&quiet&&!dirty&&now-last<31){wake();return}
   const needsPose=dirty
   last=now;dirty=false
   if(moving){
     watchTime=timeOfDay()
     m.step(dt)
   }
   angle=m.reduce?target:mix(angle,target,1-Math.exp(-dt*15))
   const relaxed=layers.enabled&&!pressed&&!rotate&&!m.reduce&&Math.abs(angle)<.00011&&
     !m.down&&!m.unwind&&m.action==='idle'&&m.t>=holdUntil&&m.until<m.t-.4&&
     (!m.previous||m.t-m.at>.28)&&m.next-m.t>.24
   if(relaxed){
     weight=m.t<.08?1:Math.min(1,weight+dt/.22)
     if(weight===1){
       if(layers.start(m,watchTime,resumeAction)){last=0;return}
       weight=0
     }
   }else if(moving)weight=m.reduce?0:Math.max(0,weight-dt/.185)
   draw(angle,moving||needsPose)
   wake()
 }

 function view(value){
   interrupt()
   target=cl(value,-2.156,2.156)
   wake()
 }
 // The same camera projects all hit areas including the handle, even while orbiting.
 const ray=new T.Raycaster()
 ray.layers.enable(1)
 const project=pt=>{let b=pt.clone().project(cam);return {x:b.x*4.786,y:b.y*2.78}}
 const pointer=e=>{const b=canvas.getBoundingClientRect();return {x:((e.clientX-b.x)/b.width-.5)*9.572,y:(.5-(e.clientY-b.top)/b.height)*5.56}}
 function hit(x,y,grab){
    const over=(world,rx,ry)=>{const pt=project(world);return ((pt.x-x)/rx)**2+((pt.y-y)/ry)**2<1}
    if(over(points.water.clone().add(v(0,-.254,0)),.501,.393)||over(points.handle,.219,.298))return 'cup'
    if(over(hands.roll.localToWorld(v(0,0,.59)),.27,.219))return 'cig'
    ray.setFromCamera({x:x/4.786,y:y/2.78},cam)
    const sheet=pages.pick(ray,!grab)
    if(sheet){if(grab)grab.sheet=sheet;return 'paper'}
    // A click on the visible lower rim should also adjust the glasses.
    const glasses=uncle.specs.localToWorld(v(0,-.112,1.545))
    if(over(glasses,.853,.235)||(Math.abs(angle)<1.45&&
       ray.ray.distanceSqToPoint(glasses)<4.41&&ray.intersectObject(uncle.specs,true).length))return 'specs'
    if(over(uncle.head.position,1.751,1.321))return 'head'
    for(let s of [-1,1])if(over(uncle.head.localToWorld(v(s*1.148,.944,0)),.43,.54))return 'head'
    if(Math.abs(angle)<.68&&x>-2.07&&x<2.48&&y<-.93&&y>-2.36)return 'paper'
    return x< -2.94||x>3.01||y>2.39?'view':'body'
 }
 const cursor=prop=>{
   const value=prop==='body'?'default':prop==='view'?'ew-resize':prop==='cup'||prop==='paper'?'grab':'pointer'
   if(canvas.style.cursor!==value)canvas.style.cursor=value
 }

 const listen=(node,name,fn)=>node.addEventListener(name,fn,{signal})
 const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)')
 listen(reduceMotion,'change',e=>{
   interrupt()
   m.reduce=e.matches
   dirty=true
   wake()
 })
 listen(canvas,'keydown',e=>{
   if(!active||blocked||pressed||e.altKey||e.ctrlKey||e.metaKey)return
   if(e.key!=='Enter'&&e.key!==' '&&e.key!=='Home')return
   e.preventDefault()
   e.stopPropagation()
   if(e.repeat)return
   if(e.key==='Home'){view(0);return}
   interrupt()
   m.play('page')
   wake()
 })
 let rub,lastRub=-9
 listen(canvas,'pointerdown',e=>{
   if(!active||blocked||pressed||!e.isPrimary||e.button!==0)return
   e.preventDefault()
   if(interrupt()){draw(angle,true);wake()}
   const at=pointer(e),grab={},kind=hit(at.x,at.y,grab)
   pressed={id:e.pointerId,at,kind,angle:target}
   canvas.setPointerCapture(e.pointerId)
   if(kind!=='view'){
     let pick
     if(kind==='paper'){
       const hit=grab.sheet
       if(hit)pick={u:hit.half<0?hit.uv.x-1:hit.half>0?hit.uv.x:Math.cos(Math.PI*p.turn)*hit.uv.x,v:1-hit.uv.y}
     }
     m.press(kind,pick);wake()
   }
   if(kind==='head')lastRub=m.t
   canvas.style.cursor='grabbing'
 })
 function drag(at){
   const dx=at.x-pressed.at.x,dy=at.y-pressed.at.y
   if(pressed.kind==='view'){
     if(Math.abs(dx)>.06)pressed.moved=true
     if(pressed.moved)view(pressed.angle+dx*.483)
   }
   else {
     const cx=cos(angle)
     m.move(dx*(cx<0?-1:1)/Math.max(.58,Math.abs(cx)),dy)
     if(m.down?.moved)wake()
   }
 }
 listen(canvas,'pointermove',e=>{
    if(!active||blocked||!e.isPrimary||pressed&&pressed.id!==e.pointerId)return
    const at=pointer(e)
    if(pressed){drag(at);return}
    const kind=hit(at.x,at.y)
    cursor(kind)
    if(m.reduce)return
    if(interrupt())wake()
    m.look(at.x*.266)
    if(kind==='head'&&at.y>1.08){
       rub??=at.x
       if(Math.abs(rub-at.x)>.78&&m.t-lastRub>2.4){m.play('pat');lastRub=m.t;rub=at.x}
    }else rub=null
 })
 listen(canvas,'pointerleave',()=>rub=null)
 function release(e){
   if(!pressed||(e.pointerId!=null&&e.pointerId!==pressed.id))return
   if(e.type==='pointerup')drag(pointer(e))
   const {kind,id,moved}=pressed;pressed=null
   if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)
   if(kind!=='view'){m.release(e.type!=='pointerup');wake()}
   else if(!moved&&e.type==='pointerup')view(0)
   cursor(kind)
 }
 for(const key of ['pointerup','pointercancel','lostpointercapture'])listen(canvas,key,release)
 listen(window,'blur',release)

 function suspend(){
   release({})
   rub=null
   if(raf)cancelAnimationFrame(raf)
   last=raf=0
   interrupt()
   layers.freeze()
 }
 function resume(){
   if(!active||blocked)return
   resize()
   last=0
   dirty=true
   wake()
 }
 listen(canvas,'webglcontextlost',e=>{
   e.preventDefault()
   blocked=true
   suspend()
   layers.invalidate()
 })
 listen(canvas,'webglcontextrestored',()=>{
   blocked=false
   resume()
 })
 const sizes=new ResizeObserver(()=>{
   if(!active||blocked||!resize())return
   interrupt()
   dirty=true
   wake()
 })
 sizes.observe(canvas)
 signal.addEventListener('abort',()=>{
   active=false
   sizes.disconnect()
   suspend()
   layers.invalidate()
 },{once:true})
 wake()
 return value=>{
   if(active===value||signal.aborted)return
   active=value
   if(active)resume()
   else suspend()
 }
}
