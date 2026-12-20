import {cl,curve,win,mix,sin,cos,pi} from './atelier.js'
const lengths={idle:0,look:2.8,page:2.32,specs:2.8,tea:6.6,smoke:5.05,pat:2.94,tug:2.97,take:4.19}
// The thumb rubs up the inner leaf, the index sweeps, then the loose edge coasts.
const leafTrack=[[.278,0,0],[.468,.013,.144],[.642,.052,.251],[.834,.119,.505],
 [1.014,.245,.895],[1.283,.532,1.174],[1.54,.815,.881],[1.777,.965,.363],[1.988,1,0]]
function leafTime(t){
  for(let i=1;i<leafTrack.length;i++){
    const [b,y,v]=leafTrack[i]
    if(t>b)continue
    const [a,x,u]=leafTrack[i-1],f=cl((t-a)/(b-a))
    return mix(x,y,f*f*(3-2*f))+(b-a)*f*(1-f)*((1-f)*u-f*v)
  }
  return 1
}
export class Motion{
 constructor(){
  this.reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
  this.at=0;this.t=0;this.next=1.86;this.action='idle'
  this.until=-2;this.gaze=0;this.blink=.88;this.released=0
  this.bag=['look','page','specs','tea','page','smoke']
  this.flex=new Float64Array(12)
  this.x=0;this.y=0;this.version=0;this.irritated=1
  this.p={t:0,reading:0,settle:0,grabU:0,grabV:.4,lagX:0,lagY:0,lagTilt:0,lagHold:0,lagTurn:0,lagSide:0,elbow:0,freeHand:0,park:0,grip:0,drink:0,tiltCup:0,draw:0,coal:0,push:0,reach:0,lower:0,pageX:0,pageY:0,turn:0,version:0,pageHand:0,teaX:0,teaY:0,teaZ:0,lift:0,nod:0,tilt:0,glance:0,anger:0,blink:0,breath:0,breatheOut:0}
 }
 look(x){this.until=this.t+1.25;this.gaze=cl(x,-1,1)}
 play(act){
  // Keep the hands on the original path until the object has been put down.
  // Repeated taps replace the next request, without restarting the unwind.
  const current=this.action, phase=this.t-this.at
  if(this.unwind){
    this.unwind.next=act
    return
  }
  if(act!=='idle'&&phase>.013&&['page','tea','take','specs','smoke'].includes(current)){
    const end=lengths[current]
    const back=current==='page'?this.p.turn<.12:current!=='take'&&phase<end*.5
    const to=back?0:end
    const distance=Math.abs(to-phase)
    if(distance>.032){
      const span=Math.min(distance, current==='page'?.12+.338*distance:.093+.34*(1-Math.exp(-distance*.97)))
      this.unwind={next:act,from:phase,to,start:this.t,span,x:this.x,y:this.y}
      return
    }
  }
  this.begin(act)
 }
 begin(act){
  if(this.action==='page'&&this.p.turn>.5)this.version++
  this.action=act;this.at=this.t;this.until=-2
  if(act==='tug'&&!this.down)this.released=this.t
  this.previous={...this.p}
  if(act==='tug'||act==='pat')this.irritated*=-1
  if(act==='idle')this.next=this.t+2.24+3.9*Math.random()
 }
 press(prop,pick){
   this.down={prop,moved:false,start:this.t,pick}
   if(prop==='head')this.play('pat')
 }
 move(dx,dy){
  const h=this.down
  if(!h||!h.moved&&Math.hypot(dx,dy)<.072)return
  if(!h.moved){
    if(h.prop==='cup')this.play('take')
    if(h.prop==='paper'){
      this.p.grabU=h.pick?.u??0
      this.p.grabV=h.pick?.v??.4
      this.play('tug')
    }
    h.moved=true
  }
  if(h.prop==='paper'){
    this.x=.74*Math.tanh(dx/.86);this.y=.315*Math.tanh(dy/.42)
  }
  if(h.prop==='cup'){
    this.x=cl(dx,-.56,2.86);this.y=cl(dy,0,1.61)
  }
 }
 release(cancel=false){
  const h=this.down
   this.down=null
   if(h?.prop==='paper'&&h.moved){
     this.released=this.t
     // Begin the return at the displayed grip, even on a short flick.
     // If no frame has run yet, keep the pending input for the first frame.
     if(this.action==='tug'&&this.t>this.at){
       this.x=this.p.pageX;this.y=this.p.pageY
     }
   }
  if(!h||h.moved||cancel)return
  const act={cup:'tea',paper:'page',cig:'smoke',specs:'specs'}[h.prop]
  if(act)this.play(act)
 }
 step(dt){
   this.t+=dt
   const now=this.t
   const transition=this.unwind
   let done=false,poseTime=dt
   if(transition){
     const {start,from,to,span}=transition
     const u=cl((now-start)/span),phase=mix(from,to,.26*u+.74*curve(0,1,u))
     poseTime=Math.max(dt,Math.abs(phase-(now-dt-this.at)))
     this.at=now-phase
     done=u>=1
   }else if(this.action!=='idle'&&now-this.at>lengths[this.action])this.begin('idle')
   if(!this.down&&this.action==='idle'&&!this.reduce&&now>=this.next){
     if(!this.bag.length)this.bag=Math.random()>.5?['page','look','smoke','specs','page','tea']:['page','tea','look','page','specs','smoke']
     this.play(this.bag.shift())
   }
   let act=this.action,t=now-this.at,p=this.p,h=transition?null:this.down
   const {x,y}=transition||this
   if(h&&((act==='tug'&&h.prop==='paper')||(act==='pat'&&h.prop==='head'))&&t>.61){
    t=.61;this.at=now-t
   }
   if(h&&h.prop==='cup'&&act==='take'&&t>.94){
    if(now-h.start<1.32){t=.94;this.at=now-t}
    else this.release(true)
   }
   if(now>this.blink+.2)this.blink=now+Math.random()*3.45+1.85
   const w=(a,x,y,z,r)=>act===a?win(t,x,y,z,r):0
   const breath=this.reduce?0:.83*sin(now*1.78)+.17*sin(now*3.56)
   let scan=this.reduce?0:curve(0,1.76,now%2.03)-curve(1.76,2.03,now%2.03)-.5
   const look=w('look',0,.54,2.12,2.76),follow=act==='idle'&&!this.reduce?1-curve(-.48,0,now-this.until):0
   const anger=Math.max(w('pat',.07,.35,1.93,2.82),w('tug',.04,.3,1.84,2.86))
   const nod=w('pat',0,.135,.199,.57)+w('tug',.008,.12,.16,.49)*.43
   const glare=w('take',1.51,1.94,3.35,4.14)
   const headTurn=w('tea',0,.41,1.81,2.56)+w('tea',3.69,4.68,5.49,6.31)+w('take',0,.16,1.1,1.78)
   let lift=Math.max(look,follow,anger,glare,w('specs',.17,.8,1.75,2.67),.86*w('tea',1.64,2.65,3.68,4.84),w('smoke',.12,.97,3.68,4.86))
   const pageHand=w('page',.025,.616,1.11,1.852)
   const turn=act==='page'?leafTime(t):0
   // Critically damp the return of both grips. Only the free sheet oscillates
   // via the separate bending modes below.
   const holding=h?.prop==='paper'&&h.moved
   const elapsed=23*(now-this.released)
   const tension=act==='tug'?(holding?1:(1+elapsed)*Math.exp(-elapsed)):0
   const snatch=act==='take'?1-curve(1.01,1.91,t):0
   const choice=act==='take'?cl((x-2.95)*.53,-1,0):-1
   // The eyes run to the inside margin ahead of the fingers, follow the crossing
   // page and settle back onto the first line before the hands are still.
   const pick=w('page',0,.26,.765,1.338),land=w('page',.947,1.587,1.84,2.27)
   const reading=1-Math.max(lift,headTurn,anger,pageHand,land,pick)
   let pose={
    reading:reading*(.56*curve(0,5.7,now%6.09)-.56*curve(5.7,6.09,now%6.09)-.21)+.14*pick-.09*land,
    settle:act==='page'?win(t,1.58,1.87,1.89,2.318)*Math.sin((t-1.836)*21):0,
    elbow:w('page',.159,.916,1.121,1.782),

    freeHand:w('page',1.44,1.708,1.994,2.264),
    lift,nod,anger:anger+.58*glare,
    tilt:.014*breath+.045*look+.075*this.gaze*follow+.111*this.irritated*anger-.118*glare-.07*headTurn+
      (act==='pat'||act==='tug'?.166*sin(25*t)*Math.exp(-3.4*t):0),
    glance:scan*.38*reading+.89*follow*this.gaze+choice*headTurn+.13*anger*this.irritated+.51*pick-.78*land,
    park:Math.max(w('tea',.12,.88,5.53,6.42),w('take',.01,.37,2.76,3.64)),
    grip:Math.max(w('tea',.92,1.708,4.62,5.49),w('take',.38,.95,2.03,2.74)),
    drink:w('tea',1.81,2.79,3.59,4.54),tiltCup:w('tea',2.79,3.14,3.34,3.59),
    draw:w('smoke',.37,1.38,2.29,3.46),coal:w('smoke',1.4,1.82,2.12,2.47),
    breatheOut:act==='smoke'?curve(2.45,4.95,t):0,
    push:w('specs',1.114,1.39,1.64,2.32),reach:w('specs',.32,1.11,1.64,2.45),
    lower:Math.max(.235*lift,.48*anger,.264*headTurn,.57*glare,w('take',0,.215,3.57,4.16),w('smoke',.09,.87,3.44,4.84),w('specs',.04,.65,1.91,2.73),w('tea',.09,.69,5.9,6.59)),
    pageX:x*tension,pageY:y*tension,turn,pageHand,
    teaX:x*snatch,teaY:(.138+Math.max(y,.58*curve(.15,1.34,x)))*snatch+.227*sin(pi*snatch),teaZ:snatch*(.135+(.6+.942*(1-curve(.177,.691,p.grip)))*curve(-.466,.405,x)),
    blink:Math.max(.87*w('page',1.754,1.819,1.84,1.961),this.reduce?0:win(now-this.blink,-.065,.022,.056,.17),.9*nod,.96*w('specs',1.12,1.22,1.27,1.52),.963*w('tea',2.75,3.05,3.38,3.77),.76*w('smoke',1.62,1.96,2.2,2.57))
   }
   for(let k in pose){
    let goal=pose[k],speed=62
    if(k==='tilt'||k==='glance'||k==='reading'||k==='lift')speed=12
    if(k==='pageX'||k==='pageY'||k==='teaX'||k==='teaY'||k==='teaZ')speed=39
    if(this.previous&&t<.32&&act!=='page'&&act!=='take'&&k!=='turn'&&k!=='nod'&&!k.startsWith('tea')&&k!=='pageX'&&k!=='pageY'){
      goal=mix(this.previous[k],goal,curve(0,.32,t))
    }
    p[k]=Math.abs(p[k]-goal)<.0002?goal:mix(p[k],goal,1-Math.exp(-(speed===12?dt:poseTime)*speed))
   }
   p.pageTime=act==='page'?t:0;p.turn=turn;p.version=this.version;p.t=now;p.breath=breath
   // Damped bending modes. Keep the residual displacement in material space
   // so that an orbit, pause or a change of action cannot reset the sheet.
   const states=this.flex
   const spring=(i,goal,hz,damping)=>{
     let x=states[i],v=states[i+1]
     const steps=Math.max(1,Math.ceil(dt*180)),h=dt/steps
     for(let n=0;n<steps;n++){
       v+=((goal-x)*hz*hz-2*damping*hz*v)*h
       x+=h*v
     }
     states[i]=x;states[i+1]=v
     return cl(x-goal,-.45,.45)
   }
   p.lagX=spring(0,p.pageX,22,.54)
   p.lagY=spring(2,p.pageY,19,.56)
   p.lagTilt=spring(4,p.lower,17,.51)
   p.lagHold=spring(6,.25*p.pageHand,21,.63)
   p.lagTurn=spring(8,.42*sin(pi*turn),23,.54)
   p.lagSide=spring(10,.22*p.freeHand+p.park,17.5,.38)
   if(done){this.unwind=null;this.begin(transition.next)}
   return p
 }
}
