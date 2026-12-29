import {Reel,ReelFrame} from '../../../scenery/reel';
import {crop} from '../../../scenery/paint';
import {ease,reach,unit} from '../../../scenery/direction';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {ink,lerp,offset,Pen,mix,V} from '../hearth/brush';
import {ChildPose,drawChild} from '../hearth/child';
import {drawBody,localGesture,locate,Person} from '../hearth/figure';
import {arm} from '../hearth/hands';
import {lantern} from '../hearth/lamp';
import {borough,blackSun,dusk,smoke,solar,glimmers,embers} from './borough';
import {precipice,stair,terrace} from './stair';
import {ankle,Corvid,flight,raven} from './raven';
import {ribbon} from './ribbon';
import {opening,shop,wheatSign} from './bakery';
import {bloom} from '../fire';

function chasm(p: Pen,f: ReelFrame) {
  const t=f.time;
  const c=p.ctx;
  const pan=15*ease(.14,9.8,t);
  f.blit(0,-171+2.9*t,-96);
  blackSun(p,f.blit,1,984+pan*.36,133+4*Math.sin(t*.18),70,t);
  p.begin(pan-15,2*Math.cos(.37*t));
  f.blit(2);
  glimmers(p,t);
  p.end();
  c.save();
  c.globalAlpha=.83;
  f.blit(3,-39-t*8,572+22*Math.cos(t*.14));
  c.globalAlpha=.29;
  f.blit(3,-459+t*5,324-16*Math.cos(t*.36),2056,388);
  c.restore();
  flight(p,t);
}

function descend(p: Pen,f: ReelFrame) {
  const t=f.time,c=p.ctx;
  chasm(p,f);
  const walk=travel(t,-.91,9.39,.116);
  const i=-1+20*walk;
  const {y,tilt,x}=stair(i);
  const height=97+9.77*i;
  const u=174+185*walk+6*Math.sin(walk*5.7);
  const v=y+(u-x)*tilt+4.6*Math.sin(6.2832*walk*20);
  const px=sight(f,272+94*walk,'left',108);
  const zoom=1.115-.115*ease(0,6.45,t)+.173*ease(7.52,10.55,t);
  c.save();
  aim(c,u,v,px,v-(zoom-1)*157,zoom);
  f.blit(4);
  p.pool(u-12,v+3,height*.39,height*.089,'#130816e5','#1c0a1686','#160b1800');
  const look=-.67+.89*reach(t,2.81,3.66,5.04,6.85)+.22*Math.sin(t*2.1)-.21*ease(8,8.85,t);
  const pose: ChildPose={
    x:u,y:v,height,t,pace:.62*(1-ease(8.52,9.46,t)),step:i+2,
    carry:'handle',wind:.77+.14*Math.cos(2.67*t),look,torn:0,stride:.51,
    raise:.21*reach(t,3,4.11,4.6,6.47)+.36*ease(8.3,9.14,t),
    worry:ease(7.5,9.47,t),blink:blink(t,1.58,3.16,6.07,8.22,9.71),
  };
  p.pool(u+height*.32,v+1,.51*height,.17*height,'#ffc04b79','#ff7e203c','#ff902200');
  const marks=drawChild(c,pose);
  bloom(c,...marks.wick,height*.46,.13);
  c.restore();
  // One descending shadow traverses the sunlit stairs against the flock.
  if(t>2.38&&t<7.81) {
    const k=unit((t-2.38)/5.43);
    raven(p,{x:1901-k*2288,y:309-87*Math.sin(k*Math.PI)+328*k*k,t,scale:.28+k*.99,
      lift:1,angle:-.062-.23*k,look:.16,beat:.53+.42*Math.sin(k*5),face:-1});
  }
  embers(p,t,46);
}

function bird(t: number):Corvid {
  const struggle=reach(t,9.94,10.61,11.76,12.31)+reach(t,12.35,12.82,13.12,13.86)+
    .57*reach(t,15.27,15.6,16.15,16.83)+.21*reach(t,20.48,20.71,20.92,21.36);
  const flap=ease(33.64,34.25,t);
  const hop=reach(t,31.5,31.73,31.79,32.1);
  const lift=unit(struggle*.82+flap+.24*hop);
  const [x,y]=track(t,[[0,1114,843],[31.52,1114,843],[31.74,1085,807],[32.1,1043,841],
    [34.16,1043,841],[34.79,1089,686],[35.41,1052,403],[35.99,945,232],
    [36.89,550,179],[38.2,173,177],[40.18,-490,254]]);
  const power=1-ease(11.48,12.53,t)+reach(t,12.61,12.75,13.18,13.51)+
    .72*reach(t,16.18,16.22,16.59,16.74)+.68*reach(t,32.93,33.27,33.36,33.6);
  // The bill first follows the fingers, then lifts as the child's sleeve
  // brushes the breast. This pause in struggling is their first exchange.
  const answer=reach(t,24.25,24.68,25.13,25.87);
  const listen=reach(t,19.98,20.89,22.69,23.48)+.46*answer+reach(t,27.37,28.69,30.2,30.9);
  return {
    x:x-33*struggle-7*struggle*Math.cos(t*13.21),
    y:y-struggle*(17+13*Math.sin(14.9*t))+14*flap*Math.sin(9.46*t),
    t,scale:1.55+.93*ease(35.42,39.12,t),face:-1,
    look:.25+.54*Math.sin(3.03*t)*struggle+.33*reach(t,14.31,15.3,17.7,18.7)-
      .93*reach(t,17.7,19.15,22.92,24.34)-.81*reach(t,26,28,30.03,31.38)+
      .43*reach(t,31.87,32.72,33.9,34.16)+.16*Math.sin(t*1.63)+.96*listen,
    stretch:listen,watchFoot:reach(t,17.46,18.33,21.86,22.26)+reach(t,26.1,27.07,29.34,30.11),
    angle:.084*struggle*Math.sin(13.43*t)+.24*flap-.35*ease(36,38.39,t),
    lift,beat:1-.36*ease(35.31,37.87,t),phase:mix(14.9*t,9.46*t,ease(22,30,t)),
    call:power*(.73+.24*Math.sin(t*25))+.24*reach(t,24.73,24.89,24.93,25.12),tag:t>=30.12?1:0,
    blink:blink(t,11.29,12.01,14.34,15.4,17,20.3,22.11,26.82,28.74,30.05,32.47,33.83),
  };
}

function snare(p: Pen,b: Corvid,child: Person) {
  const a=ankle(b),t=b.t;
  const lift=ease(20.88,21.25,t);
  const free=ease(22.34,22.8,t);
  const fingers=child.near?.at??a;
  const [x,v]=lerp(lerp(a,offset(fingers,5.4,-1.4),lift),[1221,822],free);
  const y=v-13*Math.sin(Math.PI*free)+5.5*reach(t,22.76,22.83,22.84,22.91);
  const sag=28-23*(b.lift??0)-27*lift+12*free;
  const path=new Path2D();
  path.moveTo(1278,770);
  path.quadraticCurveTo(1247,821,1234,812);
  path.bezierCurveTo(1213+38*free,811+sag,1163+128*free,816+sag,x,y);
  const open=ease(21.29,22.2,t);
  const slack=(1-open)*9.6;
  path.bezierCurveTo(x+16,y-3-slack,x-9,y-slack,x-12+8*open,y-1);
  path.bezierCurveTo(x-11,y+slack*.81,x+21,y+slack,x+7,y+4);
  path.quadraticCurveTo(x+6-23*free,y+13*free,x-14-23*open,y+4+12*open);
  if(free>.01) {
    p.begin(1,3);p.ctx.globalAlpha*=.39*free;p.line(path,ink,6.31);p.end();
  }
  p.line(path,ink,5.37);p.line(path,'#aa603d',3.63);p.line(path,'#edaa5b',2.11);
  p.ctx.save();p.ctx.setLineDash([1.52,2.88,1.47,3.33]);
  p.line(path,'#ffdc8a',1.19);p.end();
  p.ctx.save();p.ctx.setLineDash([.62,3.78,.56,4.24]);p.ctx.lineDashOffset=-2.39;
  p.line(path,'#783724a3',2.32);p.end();
  const knot=1-.46*open;
  p.begin(x,y,knot,-.35+.49*open);
  p.shape('M-8-3Q-3-10 2-5Q8-5 9 1Q5 8 0 5Q-6 7-8-3Z',p.wash(-4,6,'#ffd88c','#ba6b3e','#54252b'),ink,1.56);
  p.stroke('M-6-3L-3-5Q-1 0 3 2M1-5L8 0M-3 1L1 4',ink,1.06);
  p.stroke('M-6-2L-4-3M-1-4L4 0M4-4L7-1','#ffd984',1.23);
  p.end();
  for(let i=-2;i<=2;i++) {
    const u=x-14-23*open,w=y+4+12*open;
    p.line([u+4,w-2,u-2,w+.27*i,u-5-2*Math.sin(3*i),w+1.54*i],i%2?'#8b5135':'#f0aa63',.72);
  }
}

function hero(t: number,b: Corvid): Person {
  const enter=travel(t,13.49,17.88,.19);
  const speed=reach(t,13.52,14.21,17.16,17.89);
  const bend=reach(t,17.14,18.94,34.72,36.82);
  const touch=reach(t,19.38,20.88,22.47,23.44);
  const tie=reach(t,26.52,28.97,30.18,31.35);
  const brace=touch+tie;
  const decide=reach(t,23.73,24.49,25.08,25.53);
  // A glance at the hem, then an answer from the bird. The eyes go
  // first. Only after holding its gaze does the child tear the cloth.
  const glance=reach(t,24.19,24.46,25.08,25.44);
  const meet=reach(t,24.27,24.65,25.09,25.6);
  const effort=reach(t,25.04,25.21,25.33,25.66);
  const soften=reach(t,31.48,32.51,33.41,34.04);
  const at=ankle(b);
  const [cx,cy]=track(t,[[14.6,480,834],[17.4,765,837],[18.9,808,841],[21,875,848],
    [23.52,855,843],[25.6,835,846],[28.88,867,847],[31.1,819,842],
    [33.66,782,842],[35.9,750,842],[38.7,720,842]]);
  const x=t<17.4 ? -68+833*travel(t,13.4,17.4,.1):cx+8*brace;
  const a:Person={
    role:'child',x,y:cy,height:639,t,carry:'none',pace:speed*.85,step:enter*4.38,
    glow:1,wind:.5+.36*Math.cos(t*.85),crouch:bend,
    look:-.68+.18*Math.cos(.76*t)-.28*decide-.51*meet+.37*effort+.31*soften
      +1.57*ease(31.87,35.62,t)-1.33*ease(36.17,37.7,t),
    gaze:.52-.53*brace-1.48*reach(t,23.56,24.13,25.22,25.78)+1.78*glance+.36*soften,
    front:.73*decide-.41*meet+.3*effort,warmth:.78-.11*brace+.09*soften,
    bend:.235*brace-.105*decide+.067*effort,
    worry:.91-.79*ease(22.1,23.6,t)+.48*decide+.29*effort,
    mouth:.18*reach(t,22.21,22.79,23.03,23.94)+.21*glance+.37*effort+.18*soften,
    smile:.18*ease(25.32,26.31,t)+.67*ease(29.55,32.11,t),
    blink:Math.max(blink(t,14.84,17.41,19.43,20.99,22.32,23.79,25.81,27.72,31.18,33.77,34.81,36.7),.93*effort),
    torn:ease(25.01,25.48,t),
  };
  const ledge:V=[739,817];
  if(t<=19.06 || t>36.18) {
    a.carry='handle';
    const k=t<20?ease(17.21,18.81,t):1-ease(36.17,37.65,t);
    const r=locate(a);
    a.wick=lerp(r.world(r.wick),ledge,k);
  } else {
    // Approach below the bill. The child drops the elbow first and lets
    // the wrist skim the stair, keeping the bird's eyes in the clear.
    const loop=offset(at,-5.4,1.4);
    const anchor=scarftip(a);
    const gather=reach(t,24.27,24.81,25.11,25.39);
    const hem=offset(anchor,15.86*gather,7.65*gather);
    const [hx,hy]=track(t,[[19.06,739,689],[19.5,838,711],[20.18,952,806],
      [20.85,loop[0],loop[1]],[21.24,loop[0],loop[1]],
      [21.81,at[0]+12,at[1]-13],[22.35,at[0]+31,at[1]-17],
      [22.67,1089,812],[23.13,974,779],[23.74,898,660],
      [24.42,...hem],[25.07,...hem],[25.38,954,661],[25.56,977,676],[25.77,985,665],
      [26.43,930,696],[27.37,917,761],[28.16,983,813],
      [29.07,at[0]-6,at[1]],[29.37,at[0]+2,at[1]+3],[29.92,at[0]+9,at[1]-9],
      [30.16,at[0]-4,at[1]-4],[30.6,1010,814],[31.03,940,768],
      [31.85,894,724],[33.55,887,705],[34.1,878,694],[34.58,857,705],
      [35.03,885,655],[35.56,920,553],[35.86,851,593],[36.18,739,689]]);
    // The forearm crosses the depth axis twice. A projected hinge, not
    // a sign swap on the elbow solver, gives a continuous silhouette.
    const elbow=track(t,[[19.12,711,548],[19.61,737,670],[20.18,820,738],
      [20.93,917,773],[21.66,926,776],[22.35,934,779],[22.74,920,780],
      [23.65,768,703],[24.72,749,694],[25.12,754,698],[25.36,804,716],[25.59,835,712],
      [26.5,791,708],[27.48,791,723],[28.14,862,752],[29.26,918,778],
      [30.16,924,778],[30.58,870,768],[31.14,787,705],[31.69,776,704]]);
    const pressure=1-reach(t,19.21,19.93,20.61,21.23)-reach(t,22.32,22.65,24.34,24.78)
      -ease(30.13,30.67,t);
    const localTurn=reach(t,23.27,24.35,25.31,25.74);
    const low=reach(t,19.19,20.05,22.81,23.77)+reach(t,26.07,27.79,30.55,31.12);
    const angle=.74-.71*low-1.63*localTurn-.77*reach(t,25.34,25.73,25.87,26.68)
      -.17*soften-1.77*ease(31.74,35.3,t)+1.77*ease(35.55,36.16,t);
    // Change the point of registration from palm to fingertip without
    // teleporting the wrist as it lets go of either object.
    const pinch=t>19.36&&t<31.05;
    const extend=reach(t,19.36,19.72,30.63,31.05);
    const registered=offset([hx,hy],pinch?32*(1-extend):0,0,angle);
    a.near={at:registered,elbow,guide:reach(t,19.06,19.39,31.06,31.77),pressure,
      kind:pinch?'pinch':t>=31.05&&t<35.96?'open':'loop',angle};
    a.far={at:track(t,[[19.06,920,672],[20.84,1031,784],[22.01,1056,766],
      [23.57,923,632],[24.7,891,581],[25.5,871,586],[26.55,944,648],[28.74,1063,788],
      [30.41,1072,795],[31.05,942,764],[33.79,914,763],[36.18,804,685]]),kind:'support',angle:.18};
  }
  return a;
}

function scarftip(a:Person):V {
  const r=locate(a);
  return r.world(offset(r.neck,13,20,r.bend));
}

function thread(p: Pen,a: Person,b:Corvid) {
  const t=a.t;
  if(t<23.6 || t>=30.12 || !a.near) return;
  const [x,y]=a.near.at;
  const k=ease(24.15,24.46,t);
  const cut=ease(25.32,25.51,t);
  const bound=ease(29.16,30.08,t);
  const corner=scarftip(a);
  if(k>.01&&cut<1) {
    // The gather is broad where it comes out of the turned edge, narrow
    // at the fingertip. On the snap it withdraws towards the throat.
    const [u,v]=lerp(corner,[x,y],k);
    const base=offset(corner,-21,-5);
    const end=lerp([u,v],corner,cut);
    const length=p.bone(base,end);
    p.ctx.globalAlpha*=k*(1-ease(.67,1,cut));
    p.ctx.scale(length/88,1);
    p.shape('M-8-12Q13-23 34-15L47-12Q66-14 88-6L91 6Q68 6 54 9Q35 13 12 12L-3 7Z',
      p.wash(-18,12,'#b6171d','#fc4520','#bc1519','#650f1c'),ink,1.39);
    p.shape('M11-12Q29-11 47-6Q65-2 80-4Q52-.6 48-1L27-3 34-4Q15-6 11-12ZM55 4L66 2 77 3Q72 5 55 4Z','#8d101d');
    p.stroke('M-3-12Q10-18 21-16M24-15L42-11M45-10Q62-12 81-6M30-8Q46-5 52-5M68-6L78-4','#ffab51',1.26);
    p.stroke('M9 8Q19 12 41 9M48 7L62 5M61-7L69-6M37 1L53 3','#671023',1.28);
    p.stroke('M3-13L7-14M10-14L14-14M35-11L38-10M48-8L52-8M56-9L62-8M71-7L75-6','#ffd278',.62);
    p.comb([8,8],[23,9],[7,-5],9,'#4c0b199d',.81);
    p.end();
    if(cut>.01) {
      const snap=1-cut;
      p.line([end[0]-1,end[1]-1,u-5,v-4],'#fc713a',1.66*snap);
      p.line([end[0]-6,end[1]+4,u-7,v+1],'#b61f1c',1.25*snap);
    }
  }
  if(cut>.01) {
    const at=lerp([x,y],ankle(b),bound);
    const fall=1-ease(25.4,25.74,t);
    const settle=reach(t,25.56,25.78,25.84,26.26);
    ribbon(p,...at,t,1.55*ease(0,.51,cut),.32,.3+1.12*fall-.37*settle,-1,1-bound,ease(26.25,28.87,t));
  }
  if(t>25.2&&t<26.32) {
    const u=(t-25.2)/1.12;
    p.ctx.save();p.ctx.globalAlpha*=1-ease(.47,1,u);
    for(let i=0;i<13;i++) {
      const x=corner[0]+16-58*u+(4+88*u)*Math.cos(i*2.36);
      const y=corner[1]+3+(4+86*u)*Math.sin(i)+173*u*u;
      const a=i+(i%3-1)*u*7.2;
      p.line([x,y,x+4*Math.cos(a),y+3*Math.sin(a)],i%3?'#cb2419':'#ff8a3b',.85);
    }
    p.end();
  }
}

function closeUp(p: Pen,f: ReelFrame,b: Corvid,a: Person) {
  // A match cut down to the loop. The thumb, the twine and the bird's
  // tarsus are registered to the same world coordinate in both lenses.
  const c=p.ctx;
  const t=f.time;
  const focus=ankle(b);
  if(f.panel) {
    const left=sight(f,309,'left',178),right=sight(f,1242,'right',196);
    if(t<14.19) {
      const k=ease(10.24,14.19,t);
      aim(c,1086,743,right+48-11*k,546,1.66+.31*k);
    } else if(t<19.68) {
      const k=ease(14.19,19.68,t);
      const x=mix(605,896,k);
      aim(c,x,590,mix(598,left,k),505,1.26+.23*k);
    } else if(t<23.74) {
      const k=ease(19.68,23.74,t);
      // Keep the child's eye, the crow and the knot in the same wing.
      // A wider display shortens the sheet vertically.
      const height=f.view[3];
      aim(c,1099,767,right+56-27*k,f.view[1]+height*(.676+.038*ease(22.14,23.9,t)),
        Math.min(height/369,2.13+.51*k));
    } else if(t<27.21) {
      const k=ease(23.74,27.21,t);
      aim(c,876,566,left-8*k,545-47*k,1.55+.13*k);
    } else if(t<30.91) {
      const k=ease(27.21,30.91,t);
      aim(c,focus[0]-37,focus[1],right,711-65*k,2.56-.42*k);
    } else if(t<34.14) {
      const k=ease(30.91,34.14,t);
      aim(c,a.x+117,655,left-69,479,1.51+.1*k);
    } else {
      const k=ease(34.14,38.98,t);
      aim(c,817,504,left+49*k,504,1.46-.07*k);
    }
    return;
  }
  if(t<14.19) {
    const k=ease(10.24,14.19,t);
    aim(c,1114,722,980-312*k,481,2.25+1.07*k,-.043+.043*k);
  } else if(t<19.68) {
    const k=ease(14.19,19.68,t);
    aim(c,822,590,892-292*k,572-79*k,1.12+k*.54);
  } else if(t<23.74) {
    const k=ease(19.68,23.74,t);
    aim(c,1106,768,1116-98*k,613-85*k,3.05+1.29*k);
  } else if(t<27.21) {
    const k=ease(23.74,27.21,t);
    const height=Math.min(1,f.view[3]/992);
    // Keep the bird's upturned face under the tearing hand, including
    // the beak and nape through the narrowest point of the push-in.
    aim(c,892,582,661-79*k,485-3*k,(2.36+.19*k)*height);
  } else if(t<30.91) {
    const k=ease(27.21,30.91,t);
    aim(c,...focus,1027-32*k,708-65*k,3.7-.54*k);
  } else if(t<34.14) {
    const k=ease(30.91,34.14,t);
    aim(c,a.x+135,661,733,476,2.08+.21*k);
  } else {
    const k=ease(34.14,38.98,t);
    aim(c,807,493,814-17*k,508,1.176-.161*k);
  }
}
function meeting(p: Pen,f: ReelFrame) {
  const t=f.time;
  const b=bird(t),a=hero(t,b);
  const c=p.ctx;
  c.save();
  if(t<14.19) {
    aim(c,1034,509,776,394,1.48);
  } else if(t<34.14) {
    aim(c,948,576,791,485,1.294+.123*Math.sin(t*.3));
  }
  chasm(p,f);
  c.restore();
  c.save();
  closeUp(p,f,b,a);
  f.blit(5);
  p.pool(823,841,421,97,'#ec762546','#f2841e00');
  if(t>=14.19) {
    p.pool(a.x-31,a.y,224,38,'#1b0b17fa','#160c156d','#1e0e1200');
    if(a.carry==='none') {
      p.pool(739,872,179,38,'#ffc55dbf','#ffad5035','#fc5e1000');
      a.hiddenArm='near';
    }
    drawBody(p,locate(a));
    if(a.carry==='none') {
      p.begin(739,817,639/440);
      lantern(p,t,1);p.end();
    }
  }
  if(t<35.4) {
    p.pool(b.x,841,162,27,'#190a17d9','#170f17a6','#1a0d1600');
  }
  // After the loop drops it lies on the step behind the bird's tail.
  if(t>=23)snare(p,b,a);
  if(t<34.14)raven(p,b);
  if(t<23)snare(p,b,a);
  thread(p,a,b);
  if(a.near && t>=14.19) {
    const r=locate(a);
    p.begin(a.x,a.y,r.s);
    arm(p,r,true,localGesture(r,a.near));
    p.end();
    // A sliver of selvage escapes between the pads. Its fold follows
    // the fingertip through the snap and into the knot at the ankle.
    const tip=reach(t,24.42,24.75,29.3,29.86);
    if(tip>.008) {
      p.begin(...a.near.at,r.s*tip,a.near.angle);
      p.shape('M-.63-.51Q1.18-3 .1-6.24L-1-9.76 2.8-8.21 4.5-11.05 6-8.03 10-10.31 9-4.73Q8.42-1.4 2.22.57Z',
        p.grad(0,-8,6,-.32,'#82121e','#ee351d','#bb141d'),'#410d17',.89);
      p.stroke('M2.11-7.1L3.28-4.09 3.17-1.76M5.32-6.76L6.11-5.72M7.2-7.13L8.21-8.29','#ff9842',.8);
      p.end();
    }
  }
  if(t>=34.14)raven(p,b);
  c.restore();
  if(t>34.1) {
    const wind=reach(t,34.15,35.01,36.6,39);
    for(let i=0;i<7;i++) {
      const k=unit((t-34.37-i*.09)/3.74);
      const x=1034+184*Math.cos(i+2.2*k)-k*840;
      const y=744-415*Math.sin(Math.PI*k)+k*k*360;
      p.begin(x,y,wind*(1+i%3)*.69,6.21*k+i);
      p.shape('M0 0Q-8-23 1-43Q10-20 0 0','#1e1222',ink,1);
      p.stroke('M0 5L0-32','#72617b',1.13);p.end();
    }
  }
  embers(p,t,31);
}

function doorstep(p: Pen,f: ReelFrame) {
  const c=p.ctx,t=f.time;
  chasm(p,f);
  const walk=travel(t,38.92,44.72,.148),near=ease(39.05,47.92,t);
  const x=18+762*walk,y=846-58*ease(43.08,44.54,t);
  const height=480;
  c.save();
  if(f.panel) aim(c,807,618,mix(930,sight(f,1186,'right',196),ease(40,44.33,t)),609-near*64,1.26+.31*near);
  else aim(c,807,618,822-near*113,609-near*64,1.045+near*.42);
  f.blit(6);wheatSign(p,t);
  const light=ease(46.55,47.94,t);
  p.pool(x,y,166,31,'#180816df','#18061100');
  const knock=reach(t,44.28,44.9,46.28,46.91);
  const tap=knock*Math.sin((t-44.61)*9.23);
  const a:Person={
    role:'child',x,y,height,t,wind:.59,pace:.76*reach(t,38.91,39.5,43.96,44.74),
    step:5*walk,carry:'handle',glow:1,raise:.26+.36*light,look:.65*reach(t,40.56,42,42.45,43.63)+.39*light,
    worry:.33-.26*light,smile:light*.56,blink:blink(t,41.51,43.6,45.23,46.9),
    bend:knock*(.109+.04*tap),
  };
  if(knock>0) a.far={at:lerp([x+46,y-181],[948+24*tap,530+5*tap],knock),kind:'grasp',angle:-.67};
  opening(p,light,t);
  drawBody(p,locate(a));
  if(light>.01) {
    p.pool(1014,520,426*light,420,'#ffbb4448','#f5730b00');
    bloom(c,1003,622,183*light,.3);
  }
  c.restore();
  embers(p,t,27);
}

export const steps: Reel={
  layers:[dusk,solar,crop(borough,[0,-64,1680,1124],1.02),smoke,precipice,terrace,shop],
  draw(c,f) {
    const p=new Pen(c);
    if(f.time<10.24) descend(p,f);
    else if(f.time<39.04) meeting(p,f);
    else doorstep(p,f);
  }
};
