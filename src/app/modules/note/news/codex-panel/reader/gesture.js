import {pawShader} from './glove.js'
import * as T from 'three'
import {gatherInk,v,group,egg,flat,pigment,loop,ink,ivory,glint,brown,suit,lapel,shirt,china,gold,ebony,paw,nail,button,asset,obj,stroke,cl,pi,cos,sin,mix,rnd,curve,sweep,widths,contact} from './atelier.js'
const up=v(0,1,0),front=v(0,0,1),blue=flat(0x342e24)
import {limb} from './sleeve.js'
// Four phalange landmarks per digit. Index and middle finger have a shared
// pinch axis at local (0,0,0), with opposing surfaces tangent to the barrel.
const read=[
 [[-.382,.014,-.17],[-.203,.111,-.362],[.018,.138,-.351],[.15,.115,-.368]],
 [[-.345,.088,.005],[-.157,.133,.018],[.006,.127,.01],[.183,.131,-.043],[.268,.11,-.141]],
 [[-.364,-.059,.018],[-.184,-.127,.034],[.012,-.127,.006],[.214,-.103,-.064],[.274,-.105,-.165]],
 [[-.384,-.164,-.018],[-.193,-.236,.011],[-.014,-.274,.003],[.153,-.259,-.064],[.213,-.253,-.165]],
 [[-.381,-.267,-.067],[-.201,-.342,-.039],[-.061,-.386,-.069],[.068,-.377,-.103],[.131,-.366,-.172]]]
// The hand approaches the little loop from its open side. The three outer
// fingers curl into the palm; only thumb and index oppose across the handle.
const palmAngle=new T.Quaternion().setFromEuler(new T.Euler(0,.827,.051,'YXZ'))
const toHand=palmAngle.clone().invert()
const teahold=[
 [[-.34,.036,.104],[-.211,.093,.091],[-.063,.119,.029],[.042,.124,.007]],
 [[-.269,.046,.258],[-.161,.033,.214],[-.023,-.046,.163],[.039,-.125,.042],[.037,-.131,-.062]],
 [[-.291,-.071,.245],[-.248,-.138,.227],[-.203,-.21,.164],[-.201,-.245,.059],[-.216,-.226,-.016]],
 [[-.311,-.16,.196],[-.265,-.243,.179],[-.232,-.299,.113],[-.224,-.341,.03],[-.25,-.328,-.046]],
 [[-.344,-.23,.125],[-.296,-.325,.106],[-.263,-.374,.063],[-.257,-.394,-.009],[-.285,-.363,-.065]]
].map(finger=>finger.map(xyz=>v(...xyz).applyQuaternion(toHand).toArray()))
const liftFinger=[[-.344,.105,0],[-.175,.141,.067],[.064,.184,.039],[.195,.26,-.007],[.262,.364,-.043]]
// The outside fingers fold in just far enough to pass the edge. The
// thumb stays on the reader's side while it rubs a single sheet free.
const drawnIn=[
 [[-.37,.041,-.15],[-.196,.125,-.29],[-.091,.118,-.321],[.014,.088,-.314]],
 [[-.345,.082,.009],[-.176,.061,.043],[-.034,.046,.012],[.012,.036,-.102],[-.046,.033,-.196]],
 [[-.36,-.052,.02],[-.177,-.09,.04],[-.048,-.1,-.004],[-.017,-.115,-.113],[-.083,-.109,-.204]],
 [[-.38,-.161,-.02],[-.213,-.215,.009],[-.088,-.244,-.04],[-.071,-.239,-.151],[-.132,-.224,-.231]],
 [[-.381,-.267,-.067],[-.228,-.332,-.04],[-.131,-.368,-.092],[-.124,-.357,-.182],[-.181,-.341,-.24]]
].map(row=>row.map(point=>v(...point)))
const brush=[
 [[-.35,.021,-.141],[-.174,.057,-.268],[.014,.071,-.243],[.159,.075,-.176]],
 [[-.345,.082,.004],[-.164,.081,.031],[.015,.088,.03],[.173,.115,.004],[.281,.121,-.038]],
 [[-.36,-.06,.02],[-.181,-.105,.042],[-.047,-.104,.014],[.032,-.113,-.064],[.038,-.093,-.168]],
 [[-.38,-.162,-.018],[-.206,-.22,.012],[-.102,-.242,-.046],[-.04,-.233,-.149],[-.075,-.202,-.222]],
 [[-.381,-.267,-.067],[-.228,-.332,-.04],[-.131,-.368,-.092],[-.124,-.357,-.182],[-.181,-.341,-.24]]
].map(row=>row.map(point=>v(...point)))
// Cubic interpolation in the frame of the held edge. Inward, up, front,
// then wrist rotation. All movement is relative to the breathing reader.
const strokeKeys=[
 [0,0,0,0,0],
 [.22,-.022,.014,-.008,-.042],
 [.39,-.042,.035,-.058,-.091],
 [.49,-.027,.053,-.184,-.16],
 [.59,.05,.074,-.361,-.143],
 [.69,.168,.097,-.514,-.028],
 [.8,.288,.105,-.699,.146],
 [.91,.453,.096,-.882,.27],
 [1.045,.687,.1,-1.018,.336],
 [1.155,.762,.075,-1.052,.313],
 [1.31,.546,.028,-.892,.193],
 [1.466,.19,-.016,-.621,-.026],
 [1.593,-.018,-.022,-.344,-.176],
 [1.689,-.054,-.021,-.103,-.12],
 [1.859,0,0,0,0]
]
function strokePose(t){
 const keys=strokeKeys,i=keys.findIndex(k=>k[0]>t)
 if(i<=0)return [0,0,0,0]
 const a=keys[Math.max(i-2,0)],b=keys[i-1],c=keys[i],d=keys[Math.min(i+1,keys.length-1)]
 const span=c[0]-b[0],f=(t-b[0])/span
 return [1,2,3,4].map(k=>{
    const v=i===1?0:(c[k]-a[k])/(c[0]-a[0])
    const u=i===keys.length-1?0:(d[k]-b[k])/(d[0]-b[0])
    return mix(b[k],c[k],f*f*(3-2*f))+span*f*(1-f)*(v*(1-f)-u*f)
 })
}
const atLapel=[
 [[-.37,.041,-.141],[-.239,.152,-.228],[-.084,.179,-.217],[.038,.186,-.197]],
 [[-.345,.075,.008],[-.162,.123,.055],[.026,.154,.039],[.183,.132,.003],[.243,.074,-.135]],
 [[-.361,-.048,.022],[-.155,-.022,.071],[.076,-.014,.074],[.243,-.036,.017],[.272,-.072,-.16]],
 [[-.375,-.178,-.032],[-.143,-.162,.049],[.056,-.158,.055],[.215,-.188,-.017],[.239,-.203,-.168]],
 [[-.393,-.267,-.071],[-.224,-.296,.006],[-.046,-.303,.024],[.115,-.302,-.017],[.175,-.338,-.161]]
].map(row=>row.map(pt=>v(...pt)))
function hand(scene,side,buffers){
  const hand=group(scene)
  const arm=limb(scene,side,buffers)
  const fleece=pawShader(false),hairs=pawShader(true)
  const palm=egg(hand,fleece,-.34,-.102,-.084,.254,.256,.185)
  palm.rotation.z=.2
  const heel=egg(hand,fleece,-.434,-.123,-.153,.216,.206,.172)
  if(side>0)hand.scale.x=-1
  const fingers=read.map((src,i)=>{
    let r=[.095,.077,.077,.069,.057][i],finger=sweep(hand,hairs,buffers,19,12)
    const shape=widths(.85,1.13,1.048,1,1.03,.985,.945,.925,.845,.47,.042)
    const claw=egg(hand,nail,0,0,0,.63*r,.44*r,.91*r)
    let nodes=src.map(a=>v(...a)),goal=(side===1?(i===1?liftFinger:src):teahold[i]).map(a=>v(...a))
    const points=nodes.map(()=>v()),aimed=v(),direction=v()
    return (amount,roll,page)=>{
      for(let j=0;j<nodes.length;j++){
        aimed.copy(goal[j])
        if(side<0&&i<3&&roll)aimed.applyAxisAngle(front,-roll*curve(0,2,j))
        points[j].copy(nodes[j]).lerp(aimed,amount)
      }
      if(side===1)for(const pt of points){
        if(i===1)pt.z+=.064*amount
        if(i===1)pt.y-=.09*(1-amount)
        if(i>=2)pt.y+=.019
      }
      if(page?.lapel){
        for(let k=0;k<points.length;k++)points[k].copy(atLapel[i][k])
      }else if(page&&side===1){
        for(let k=0;k<points.length;k++){
          points[k].lerp(drawnIn[i][k],page.close).lerp(brush[i][k],page.sweep)
          if(i>0)points[k].z+=page.clear*curve(0,3,k)
          if(i===2){
            const extend=page.relax*curve(1,4,k)
            points[k].x+=.167*extend
            points[k].z+=.082*extend
          }
          if(i<2&&k)points[k].lerp(page.targets[i][k-1],page.weight[i])
        }
      }
      if(page&&!page.lapel&&side<0&&i===0){
        for(let k=1;k<points.length;k++){
          points[k].x-=.23*curve(0,2,k)*page.slip
          points[k].z-=.048*page.slip
        }
      }
      finger.bend(points,f=>r*shape(f)*(page?.lapel?1.079:1))
      let end=points.at(-1),last=points.at(-2)
      claw.position.copy(end).lerp(last,.21)
      claw.quaternion.setFromUnitVectors(front,direction.subVectors(end,last).normalize())
    }
  })
  let prev=-1,oldRoll=0,turning=false,posed=false
  return {hand,pose(pos,quat,amount,p,page){
    hand.position.copy(pos);hand.quaternion.copy(quat)
    palm.scale.set(page?.lapel?.292:.254,page?.lapel?.274:.256,.185)
    const roll=side<0?.35*p.drink:0
    if(page?.lapel?!posed:page||turning||Math.abs(amount-prev)>.0001||Math.abs(roll-oldRoll)>.0001){
      posed=!!page?.lapel
      turning=!!page;for(const finger of fingers)finger(amount,roll,page)
      if(side<0){palm.position.x=-.34-.067*amount-.119*roll;heel.position.x=-.434-.04*amount}
      prev=amount;oldRoll=roll
    }
    arm(hand.localToWorld(v(-.487-(side<0?.04*amount:0),-.146,-.203)),p,hand.quaternion)
  }}
}
function smoking(scene){
 const roll=group(scene)
 const cylinder=(a,b,r,mat)=>{
   let m=obj(roll,new T.CylinderGeometry(r,r,b-a,24),mat,0,0,(a+b)/2)
   m.rotation.x=pi*.5
 }
 cylinder(-.314,-.072,.053,flat(0xb88554))
 cylinder(-.071,.696,.053,pigment(.96,6,1))
 cylinder(-.085,-.064,.054,gold)
 cylinder(.696,.774,.055,pigment(.48,1))
 const red=flat(0xba3925),spark=flat(0xffb243)
 cylinder(.774,.823,.055,red)
 for(let i=0;i<18;i++)egg(roll,i%3?red:spark,rnd()*.066-.033,rnd()*.051-.025,.811+rnd()*.015,.023,.02,.016)
 gatherInk(roll,red);gatherInk(roll,spark)
 return {roll,red}
}
function teaSet(scene,kit){
 const table=group(scene,-3.245,0,2.657)
 asset(kit,'Dish',table,china)
 const cup=group(scene)
 asset(kit,'China',cup,china)
 // Seat the foot of the loop into the narrowing lower wall of the bowl.
 const loopMesh=asset(kit,'Handle',cup,china)
 loopMesh.geometry=loopMesh.geometry.clone()
 const loopPos=loopMesh.geometry.attributes.position
 for(let i=0;i<loopPos.count;i++){
   const x=loopPos.getX(i),y=loopPos.getY(i)
   const socket=curve(-.579,-.384,x)
   loopPos.setX(i,x+socket*(y<.31?.106:-.032))
 }
 loopMesh.geometry.computeVertexNormals()
 const liquid=group(cup,0,.568,0)
 egg(liquid,flat(0x483225),0,0,0,.41,.012,.41)
 egg(liquid,flat(0xa39070),.11,.011,.053,.153,.004,.015)
 function ring(g,r,h,mat,size=.008){
    loop(g,mat,0,h,0,r,size).rotation.x=pi/2
 }
 ring(cup,.442,.641,blue,.011);ring(cup,.434,.565,gold)
 ring(cup,.208,.066,blue);ring(cup,.416,.477,blue,.013)
 ring(table,.65,.127,blue,.011)
 ring(table,.551,.102,brown)
 for(let k=0;k<20;k++){
  const a=k*pi/10
  const o=egg(cup,blue,.431*sin(a),.522,.431*cos(a),.017,.02,.017)
  o.rotation.z=.6
 }
 gatherInk(cup,blue)
 const tray=group(scene,-1.591,.007,2.693)
 const dish=asset(kit,'Dish',tray,china);dish.scale.set(.81,1.07,.81)
 ring(tray,.513,.139,ink,.012)
 // The two ridges support either end, leaving the centre clear to pinch from above.
 for(let k of [-.242,.44]){
   const top=.32-.093*k,x=.028-.783*k,z=.019+.613*k
   obj(tray,new T.CylinderGeometry(.055,.082,top-.075,18),china,x,(top+.075)/2,z)
   egg(tray,blue,x,top-.005,z,.064,.017,.064)
 }
 egg(tray,button,0,.078,0,.367,.012,.364)
 contact(scene,table.position.x,0,table.position.z,.86,.88)
 contact(scene,-1.591,0,2.62,.78,.71)
 return {cup,table,liquid}
}
export async function gesture(scene,kit,buffers,checkpoint){
 const right=hand(scene,-1,buffers)
 await checkpoint()
 const left=hand(scene,1,buffers),{roll,red}=smoking(scene)
 await checkpoint()
 const startTea=scene.children.length
 const {cup,table,liquid}=teaSet(scene,kit)
 const tableware=scene.children.slice(startTea)
 const orientation=(a,b,c=0)=>new T.Quaternion().setFromEuler(new T.Euler(a,b,c,'YXZ'))
 const rest=orientation(-.451,-.548,-.08)
 const atLips=orientation(.142,-.738,-.18)
 const onTray=orientation(.093,-.906,-1.575)
 const tray=v(-1.563,.383,2.712)
 const cupHome=table.position.clone().add(v(0,.048,0))
 const rim=v(0,.642,-.439),axisX=v(1,0,0),axisY=v(0,1,0)
 function update(p,head,paper){
   for(const prop of tableware)prop.visible=!p.outfit
   roll.visible=!p.outfit
   if(p.outfit){
     for(let s of [-1,1]){
       const hand=s>0?left:right
       hand.pose(v(.82*s,.548+.021*p.breath+.012*s,1.288),orientation(.087,.156*s,-.201*s),0,p,{lapel:true})
     }
     return {}
   }
   const {park,grip,drink,tiltCup,draw,coal,push,reach}=p
   const pos=paper.cig.center.clone(),q=paper.cig.q.clone()
   // Only the supporting thumb yields to receive the arriving inner leaf.
   // Cigarette and fingers rotate about the same pivot. The filter is the local -Z end.
   q.slerp(atLips,draw)
   const lip=head.mouth.clone().add(v(0,0,.314).applyQuaternion(q))
   pos.lerp(lip,draw)
   pos.x-=.646*sin(pi*draw)
   pos.y+=.636*sin(pi*draw)
   pos.z+=.563*sin(pi*draw)
   pos.lerp(tray,park)
   pos.z+=.72*sin(pi*park)
   pos.y+=.81*sin(pi*park)
   const off=Math.max(draw,park)
   pos.addScaledVector(v(1,0,0).applyQuaternion(paper.cig.q),-.533*curve(0,.057,off)*(1-curve(.14,.59,off)))
   q.slerp(onTray,park)
   // The thumb folds around the rear; the cigarette points out between the two fingers.
   const contact=Math.max(draw,park)
   const orient=rest.clone().slerp(q,contact)
   roll.position.copy(pos).add(v(0,0,.149*(1-contact)).applyQuaternion(orient))
   roll.quaternion.copy(orient)
   red.color.setRGB(.46+.54*coal,.029+.165*coal,.013)
   // The resting handle points in towards the reader on the right-hand side. While the cup
   // clears the saucer its handle follows the wrist, then the rim pivots at the lip.
   const base=cupHome.clone().add(v(p.teaX,p.teaY,p.teaZ))
   const homeYaw=Math.atan2(-base.z,base.x+.07+1.49*curve(.02,.755,p.teaZ))
   const yaw=mix(homeYaw,-.572,.64*drink+.36*curve(.028,.92,drink))
   const tilt=new T.Quaternion().setFromAxisAngle(axisX,-.338*tiltCup)
   cup.quaternion.copy(tilt).multiply(new T.Quaternion().setFromAxisAngle(axisY,yaw))
   const target=head.mouth.clone().sub(rim.clone().applyQuaternion(tilt))
   const inwards=.47*drink+.53*curve(.115,1,drink)
   cup.position.copy(base).lerp(target,inwards)
   cup.position.y=mix(base.y,target.y,drink+.117*sin(pi*drink))
   // Give the handle room to pivot without pulling the wrist back to the chest.
   cup.position.z+=.253*sin(pi*inwards)
   liquid.quaternion.copy(cup.quaternion).invert()
   liquid.position.y=.56-.078*tiltCup
   const handle=cup.localToWorld(v(-.586,.522,0))
   const seat=curve(.645,1,grip)
   const travel=curve(.038,.71,grip)
   const above=v(-.046,.092,.335).applyQuaternion(cup.quaternion)
   pos.lerp(handle.clone().addScaledVector(above,1-seat),travel)
   pos.y+=(.426+.244*curve(.06,.6,p.teaZ))*sin(pi*travel)+.14*curve(0,.126,grip)*(1-curve(.13,.65,grip))
   pos.z-=(0.09+.193*curve(.035,.325,p.teaZ))*sin(pi*travel)
   const held=cup.quaternion.clone().multiply(palmAngle).multiply(new T.Quaternion().setFromAxisAngle(front,.35*drink))
   q.slerp(held,curve(.012,.611,grip))
   right.pose(pos,q,curve(.06,.631,grip),p,p.freeHand?{slip:p.freeHand}:null)
   const {pageHand:lift}=p
   const qa=paper.pinch.q.clone()
   const a=paper.pinch.center.clone()
   let page=null
   if(lift>0){
     const t=p.pageTime
     const [inward,upwards,outward,yaw]=strokePose(t)
     a.add(v(-inward,upwards,outward).applyQuaternion(qa))
     qa.multiply(orientation(.018*lift,yaw,-.061*p.elbow-.133*curve(.937,1.2,t)*(1-curve(1.28,1.5,t))))
     const lag=curve(.447,.674,t)*(1-curve(1.001,1.227,t))
     a.add(v((.108+.139*curve(.759,1.034,t))*lag,0,.021*lag).applyQuaternion(qa))
     const {point:C,X,Y,Z}=paper.fold
     const inv=qa.clone().invert()
     const node=(x,y,z)=>{
       const world=C.clone().addScaledVector(X,x).addScaledVector(Y,y).addScaledVector(Z,z)
       const local=world.sub(a).applyQuaternion(inv);local.x*=-1
       return local
     }
     const roll=curve(.36,.76,t),exit=curve(.697,.862,t)
     const edge=.117*exit
     const separate=curve(.14,.344,t)*(1-curve(.494,.668,t))
     const thumbTip=node(.037+edge,.054+.081*separate,-.077-.04*exit)
     const thumbMid=node(.177+edge,.057+.104*separate,-.11-.023*roll)
     const bridge=v(-.37,.06,-.183).lerp(thumbMid,.56)
     bridge.y+=.068*separate
     bridge.z-=.058+.022*roll
     const index=node(.063,.004,.044)
     const guide=index.clone().add(v(-.124,.023,.039))
     const base=v(-.346,.078,.01)
     const joint=base.clone().lerp(guide,.61);joint.z+=.073
     page={
       relax:curve(.916,1.154,t)*(1-curve(1.27,1.52,t)),
       clear:.069*(curve(.081,.192,t)*(1-curve(.232,.336,t))+curve(1.68,1.76,t)*(1-curve(1.805,1.847,t))),
       close:curve(.083,.347,t)*(1-curve(1.686,1.848,t)),
       sweep:curve(.608,.801,t)*(1-curve(1.26,1.528,t)),
       weight:[curve(.045,.254,t)*(1-curve(.758,.904,t)),curve(.523,.629,t)*(1-curve(.976,1.092,t))],
       targets:[[bridge,thumbMid,thumbTip],[base.lerp(joint,.55),joint,guide,index]]
     }
   }
   qa.slerp(orientation(.034,.04,-.09),reach)
   const finger=v(-.262,.364,.021).applyQuaternion(qa)
   const tip=head.rim.clone().sub(finger).add(v(.002,0,.006))
   a.lerp(tip,reach)
   // The fingers clear the front face before the wrist rotates to the spectacles.
   a.addScaledVector(v(0,0,1).applyQuaternion(paper.pinch.q),.041*curve(0,.023,reach)*(1-curve(.085,.24,reach)))
   a.addScaledVector(v(1,0,0).applyQuaternion(paper.pinch.q),.444*curve(0,.073,reach)*(1-curve(.29,.83,reach)))
   a.x+=.652*sin(pi*reach);a.y+=.38*sin(pi*reach);a.z+=.263*sin(pi*reach)
   left.pose(a,qa,reach,p,page)
   return {tip:roll.localToWorld(v(0,0,.826)),water:liquid.localToWorld(v(0,.031,0)),lip,handle,mouth:head.mouth}
 }
 return {right,left,roll,cup,update,tableware}
}
