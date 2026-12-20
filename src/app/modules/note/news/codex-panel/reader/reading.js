import {v,pi,sin,cos,cl,curve,win} from './atelier.js'

// Only the straight-on resting pose can be separated without changing
// occlusion. Crop the actual meshes in drawing-buffer pixels. Keep the
// paper, grips, watch and coat in one depth-tested pass.
const W=9.572,H=5.56,down=18/Math.hypot(18,2.612)
const pct=n=>100*n+'%'
const create=(parent,name='div',cls='')=>{
 const node=document.createElement(name)
 if(cls)node.className=cls
 parent.append(node)
 return node
}
function place(el,x,y,w,h){
 Object.assign(el.style,{left:pct(x),top:pct(y),width:pct(w),height:pct(h)})
}
function rectangle(w,h,x,y,r,b){
 const i=Math.floor(w*x),j=Math.floor(h*y)
 return {x:i,y:j,w:Math.ceil(w*r)-i,h:Math.ceil(h*b)-j}
}
export function quietPose(t){
 const u=t-.068
 const b=.83*sin(t*1.78)+.17*sin(t*3.56)
 const s=((u%2.03)+2.03)%2.03,k=((u%6.09)+6.09)%6.09
 const g=.38*(curve(0,1.76,s)-curve(1.76,2.03,s)-.5)
 const r=.56*(curve(0,5.7,k)-curve(5.7,6.09,k))-.21
 return {x:.219*g,y:.023*b-.048*r,roll:.014*b,body:.023*b,g,r}
}

// Analytic ink filaments with independently drifting phases. The fade
// stays attached to the lip of the cup or the glowing tip of the cigarette.
function plume(root,at,w,h,tea){
 const box=create(root,'div','haze')
 const length=tea?1.275:1.056,wide=tea?.61:.48
 place(box,at.x-wide/(2*W),at.y-length/H,wide/W,length/H)
 const strips=[]
 for(let n=0;n<2;n++){
   const paper=create(box,'canvas')
   paper.width=Math.ceil(w*wide/W);paper.height=2*Math.ceil(h*length/H)
   const c=paper.getContext('2d')
   const scale=w/W,span=paper.height/2,count=(tea?4:3)-n
   c.lineWidth=Math.max(.55,scale*.0044)
   c.strokeStyle=tea?'rgba(24,20,16,.146)':'rgba(24,20,16,.181)'
   for(let j=0;j<count;j++){
     const s=j/(count-1)-.5
     c.beginPath()
     for(let y=0;y<=paper.height;y++){
       const a=2*pi*y/span+.1*j+n*.44
       const x=(tea?.084:.06)*sin(a+s*.864)+.026*sin(2*a+.48*n+s*2.3)+.012*cos(3*a+1.7*s)
       c.lineTo(paper.width/2+scale*(x+(tea?.089:.025)*s-.015),y)
     }
     c.stroke()
   }
   strips.push({paper,period:tea?2.52+.76*n:2.11+.57*n})
 }
 return strips
}
function build({canvas,renderer,cam,scene,uncle,hands,table,pose},edition,clock){
 const w=canvas.width,h=canvas.height
 const root=document.createElement('div')
 root.className='reading-plates';root.setAttribute('aria-hidden','true')
 root.hidden=true
 const parent={x:0,y:0,w,h}
 function plane(el,crop,box=parent){
    const div=create(el,'div','plane')
    place(div,(crop.x-box.x)/box.w,(crop.y-box.y)/box.h,crop.w/box.w,crop.h/box.h)
    return div
 }
 const head=uncle.head
 const idle=scene.children.map(o=>[o,o.visible])
 const tea=new Set(hands.tableware)
 const trails=[table.getObjectByName('teacup-vapour'),table.getObjectByName('ember-wisp')]
 const earObjects=uncle.ears.map(e=>e[1])
 const project=p=>{const q=p.clone().project(cam);return {x:(1+q.x)/2,y:(1-q.y)/2}}
 function separate(name,camera=cam){
   for(const [o,on] of idle){
     const part=o===head?'head':o===table?'desk':tea.has(o)?'tea':'body'
     o.visible=on&&(part===name||o.layers.isEnabled(2))
   }
   for(const o of trails)o.visible=false
   renderer.render(scene,camera)
 }
 // Native-size linework shimmers when a layer turns by a fraction of
 // a degree. Render a tighter camera crop at twice the sampling density,
 // then keep those extra samples through composition, including the lids.
 function portrait(el,rect,box){
   if(w<4||h<4){
     separate('head')
     return plates(el,rect,box)
   }
   const n=2
   const large=create(el,'canvas')
   place(large,(rect.x-box.x)/box.w,(rect.y-box.y)/box.h,n*rect.w/box.w,n*rect.h/box.h)
   large.style.transformOrigin='0 0'
   large.style.transform='scale(.5)'
   large.style.willChange='transform'
   large.width=n*rect.w;large.height=n*rect.h
   const ctx=large.getContext('2d')
   const tile=document.createElement('canvas')
   tile.width=Math.min(w,large.width+2)
   tile.height=Math.min(h,large.height+2)
   const source=tile.getContext('2d')
   // Filter once at cache creation. The separable 1:2:1 kernel removes
   // frequencies which would beat against the display pixel grid. Leave
   // one texel on each side, including at crop boundaries.
   const lens=cam.clone()
   ctx.globalCompositeOperation='lighter'
   const kernel=[.25,.5,.25]
   for(let y=0;y<large.height;y+=h-2){
     for(let x=0;x<large.width;x+=w-2){
       const width=Math.min(w-2,large.width-x),height=Math.min(h-2,large.height-y)
       lens.setViewOffset(n*w,n*h,n*rect.x+x-1,n*rect.y+y-1,w,h)
       separate('head',lens)
       // Take only one snapshot of the WebGL back buffer per crop.
       source.clearRect(0,0,tile.width,tile.height)
       source.drawImage(canvas,0,0,width+2,height+2,0,0,width+2,height+2)
       for(let i=0;i<3;i++)for(let j=0;j<3;j++){
         ctx.globalAlpha=kernel[i]*kernel[j]
         ctx.drawImage(tile,i,j,width,height,x,y,width,height)
       }
     }
   }
   tile.width=tile.height=0
   return large
 }
 function plates(el,src,box=parent){
   const layer=create(el,'canvas')
   place(layer,(src.x-box.x)/box.w,(src.y-box.y)/box.h,src.w/box.w,src.h/box.h)
   layer.width=src.w;layer.height=src.h
   const ctx=layer.getContext('2d',{alpha:true})
   ctx.drawImage(canvas,src.x,src.y,src.w,src.h,0,0,src.w,src.h)
   return layer
 }
 const bodyRect=rectangle(w,h,.157,.426,.903,.943)
 const faceRect=rectangle(w,h,.302,.017,.76,.574)
 const irisRect=rectangle(w,h,.454,.309,.631,.422)
 const body=plane(root,bodyRect)
 const face=plane(root,faceRect)
 const ears=[],strips=[]
 let cap,left,right,half,full,version,stamp
 const restore=()=>{
   idle.forEach(([o,on])=>o.visible=on)
   for(const o of trails)o.visible=true
   for(const o of earObjects)o.visible=true
 }
 function bodyPass(ver,time){
   const pts=pose(ver,time)
   separate('body')
   const sheet=plates(body,bodyRect,bodyRect)
   if(cap)cap.replaceWith(sheet)
   cap=sheet;version=ver;stamp=time
   restore()
   return pts
 }
 try{
   const pts=bodyPass(edition,clock)
   separate('desk')
   const desk=plates(root,rectangle(w,h,0,.669,1,1))
   root.prepend(desk)
   separate('tea')
   plates(root,rectangle(w,h,.05,.712,.453,1))
   const centre=project(head.position)
   const origin=(pos,rect)=>pct((pos.x*w-rect.x)/rect.w)+' '+pct((pos.y*h-rect.y)/rect.h)
   face.style.transformOrigin=origin(centre,faceRect)
   // Ears pivot independently at their original attachment points.
   const children=head.children.map(o=>[o,o.visible])
   for(const [s,ear]of uncle.ears){
     head.children.forEach(o=>o.visible=o===ear)
     const rect=s<0?rectangle(w,h,.32,.041,.491,.324):rectangle(w,h,.549,.007,.724,.308)
     const node=plane(face,rect,faceRect)
     node.style.transformOrigin=origin(project(ear.getWorldPosition(v())),rect)
     portrait(node,rect,rect)
     ears.push([s,node])
   }
   children.forEach(([o,visible])=>o.visible=visible)
   for(const o of earObjects)o.visible=false
   portrait(face,rectangle(w,h,.302,.072,.76,.565),faceRect)
   const eyes=plane(face,irisRect,faceRect)
   // Real depth-tested eye, brow, fur and lens patches at the two ends
   // of a scan, and at two intermediate positions of the lids.
   function glance(blink,x){
     pose(edition,clock,blink,x)
     const patch=portrait(eyes,irisRect,irisRect)
     patch.style.opacity='0'
     return patch
   }
   left=glance(0,-.19);right=glance(0,.19)
   half=glance(.48,0);full=glance(1,0)
   pose(edition,clock)
   restore()
   strips.push(...plume(root,project(pts.water),w,h,true))
   const smoke=plane(root,parent)
   strips.push(...plume(smoke,project(pts.tip),w,h,false))
   canvas.after(root)
   return {root,body,face,left,right,half,full,smoke,ears,strips,w,h,bodyRect,faceRect,refresh(ver,time){
     if(version!==ver||Math.abs(stamp-time)>60)bodyPass(ver,time)
   }}
 }finally{restore()}
}

// The same small rigid displacements are used in the live renderer at
// hand-off. Only transform and opacity animations run on the compositor.
export function readingPlates(options){
 const {canvas}=options
 let cache=null,disabled=typeof Element.prototype.animate!=='function',session=null,pending=null
 function reveal(){
   if(!pending)return
   for(const a of pending.anims)a.cancel()
   pending=null
   cache.root.hidden=true
   canvas.classList.remove('resting')
 }
 // Keep the last visible frame during a panel resize or closing transition.
 function freeze(){
   if(pending)for(const a of pending.anims)a.pause()
 }
 function invalidate(){
   if(session)stop()
   reveal()
   cache?.root.remove()
   cache=null
 }
 function stop(){
   if(!session)return
   const s=session
   session=null
   clearTimeout(s.timer)
   // Leave the plates in place until the first complete WebGL frame:
   // a timer or a pointer event can arrive between two display refreshes.
   pending=s
   return s
 }
 function start(m,clock,finish){
   if(disabled||!canvas.width||!canvas.height||session)return false
   const t=m.t,span=m.next-t
   if(!(span>.23&&span<10))return false
   try{
     reveal()
     if(!cache||cache.w!==canvas.width||cache.h!==canvas.height){
       invalidate()
       cache=build(options,m.version,clock)
     }else cache.refresh(m.version,clock)
     const {root,body,face,left,right,half,full,ears,smoke,strips,bodyRect,faceRect}=cache
     const blink=[m.blink]
     while(blink.at(-1)<t+span+.1)blink.push(blink.at(-1)+2.06+Math.random()*3.45)
     const head=[],lift=[],lower=[],shut=[],scanL=[],scanR=[],bodyFrames=[],earFrames=[[],[]]
     const count=Math.ceil(span*30)
     for(let i=0;i<=count;i++){
       const time=t+span*i/count
       const q=quietPose(time)
       const y=-q.body*down/H
       lift.push({transform:'translate3d(0,'+pct(y)+',0)'})
       bodyFrames.push({transform:'translate3d(0,'+pct(y*cache.h/bodyRect.h)+',0)'})
       head.push({transform:'translate3d('+pct(q.x/W*cache.w/faceRect.w)+','+pct(-q.y*down/H*cache.h/faceRect.h)+',0) rotate('+(-q.roll)+'rad)'})
       scanL.push({opacity:cl(-q.g/.19)})
       scanR.push({opacity:cl(q.g/.19)})
       const lid=Math.max(0,...blink.map(k=>win(time-k,-.065,.022,.056,.17)))
       lower.push({opacity:cl(lid/.48)})
       shut.push({opacity:cl((lid-.48)/.52)})
       for(let k=0;k<2;k++){
         const sign=ears[k][0]
         const amount=sign*Math.pow(Math.max(0,cos(time*1.28+sign)),38)*sin(34*time)*.152
         earFrames[k].push({transform:'rotate('+amount+'rad)'})
       }
     }
     root.hidden=false
     const anims=[]
     session={time:t,span,anims,blink,startTime:performance.now()}
     const motion=(el,frames,params={})=>anims.push(el.animate(frames,{duration:span*1000,fill:'both',...params}))
     motion(body,bodyFrames);motion(face,head)
     motion(smoke,lift)
     ears.forEach((e,i)=>motion(e[1],earFrames[i]))
     motion(left,scanL);motion(right,scanR)
     motion(half,lower);motion(full,shut)
     for(const {paper,period}of strips)motion(paper,[{transform:'translate3d(0,0,0)'},{transform:'translate3d(0,-50%,0)'}],{duration:period*1000,iterations:Infinity,delay:-(t%period)*1000})
     canvas.classList.add('resting')
     session.timer=setTimeout(finish,span*1000)
     return true
   }catch{
     stop();invalidate();disabled=true
     return false
   }
 }
 function sync(m,due=false){
   if(!session)return false
   const dt=due?session.span:cl((performance.now()-session.startTime)/1000,0,session.span)
   const s=stop()
   const end=s.time+dt
   const next=m.next
   m.next=Infinity
   let j=0
   while(m.t<end-1e-7){
     const step=Math.min(end-m.t,1/30)
     if(m.t+step>s.blink[j]+.2)j++
     m.blink=s.blink[j]
     m.step(step)
   }
   m.next=next
   return true
 }
 return {start,sync,reveal,freeze,invalidate,get enabled(){return !disabled},get active(){return !!session}}
}
