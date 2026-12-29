import {veil} from '../../../scenery/acetate';
import {aim,blink,Point,sight,track,travel} from '../../../scenery/lens';
import {Brush,ease,fract,glow,kit,reach,Reel,ReelFrame} from '../tram/art';
import {day,storm,seascape,turbine} from '../tram/water';
import {signal} from '../tram/cape';
import {capeCel,flock,headland} from '../tram/flight';
import {rain} from '../tram/squall';
import {Portrait,portrait,pinch,readerArm} from '../post/portrait';
import {paperPlane} from '../letter';
import {car,cabinLight,straps} from './interior';
import {beads,water,trackside} from './rain';
import {desk,memory,memoryCel} from './studio';
import {handBeat} from './touch';

function coast(c:Brush,f:ReelFrame,dark:number,wet:number,roll:number) {
  const t=f.time;
  const {fill,rect,wash,line}=kit(c,1841);
  if(dark<1) {
    const y=507+roll-17*ease(3,9,t);
    const offset=t<23?t:t-32;
    const pan=231-36*offset;
    const sky={horizon:y,pan,wide:2420,shimmer:1.31};
    // The rotating camera puts the two source rectangles on subpixels.
    // Pigment under the horizon keeps the seam opaque at thumbnail scale.
    rect(-8,y-5,1602,10,'#803449');
    seascape(c,f,{...sky,weather:'rain'});
    if(wet<1) {
      c.save();c.globalAlpha*=1-wet;
      seascape(c,f,{...sky,layer:1});
      c.restore();
    }
    for(let j=0;j<6;j++) {
      const x=1140+297*j-offset*287;
      turbine(c,t,x,y+19+22*Math.sin(j),.16+.046*j,j,t<6?'day':'rain');
    }
    headland(c,f,1491-offset*12,y-53,.274,t+132,2,'rain');
    if(t<6||t>36) flock(c,t,1551-offset*206,239+47*Math.cos(t*.62),1.86,9,-1);
    trackside(c,t,y,0,dark);
    rain(c,t,wet*.87,.57);
  }
  if(dark>.001) {
    c.save();c.globalAlpha*=dark;
    rect(-3,-3,1592,999,wash(0,30,0,980,'#101420','#283955','#101320'));
    for(let i=0;i<5;i++) {
      const x=i*564-564*fract(t*2.91);
      line([x,1001,x+13,-16],'#0e122058',19.43);
      line([x+13,1001,x+26,-16],'#35344e',2.51);
    }
    for(let j=0;j<3;j++) {
      const x=j*1204-1204*fract(t*1.36);
      glow(c,x+34,191,268,'#4ccaff',.23,.71);
      rect(x,183,96,10,'#7cd9eda9');
      rect(x+16,186,68,3,'#c9ffff');
    }
    fill([0,810,1586,913,1586,1012,-10,1003],'#0e1422');
    c.restore();
  }
}

function gazeAt(t:number) {
  const [gaze,iris]=track(t,[
    [0,.41,-.4],[2.21,.29,-.6],[4.39,-.162,.77],[6.22,-.14,.14],[8.2,.1,-.23],
    [9.11,.23,-.68],[10.52,-.042,.72],[11.84,-.082,.82],[13.24,-.21,.68],
    [14.91,-.31,1],[16.28,-.04,.94],[17.37,.06,-.38],[18.17,.05,-.5],
    [30.32,-.06,.8],[36,-.16,.88],[41,-.19,.91],[42.82,.12,-.31],[44.62,.036,.45],[45.61,-.23,1],
  ]);
  return {gaze,iris};
}

function reflection(c:Brush,f:ReelFrame,dark:number) {
  const t=f.time;
  const k=reach(t,7.71,12.57,35.56,38.64);
  const shiver=1.74*Math.cos(t*12)+2.12*Math.sin(t*6);
  const {rect,fill,wash}=kit(c);
  const right=f.panel?Math.max(0,Math.min(f.view[0]+f.view[2]-1338,f.panel.right-914))*reach(t,2.5,6,17.62,18.06):0;
  const father:Portrait={who:'father',atmosphere:'glass',pupilY:-.34+.85*ease(14.48,15.72,t),t,x:1165+22*k+right,y:383+shiver,size:1.07+.063*k,
    gaze:-.16+.46*reach(t,14.63,16.27,17.37,18.84),
    squint:.91*ease(15.68,16.26,t),smile:.81*ease(16.04,16.87,t),iris:1-1.72*ease(14.76,15.82,t),
    blink:blink(t,14.04,15.91,17.36,31.78,34.91),wind:0};
  const boy:Portrait={who:'son',atmosphere:'glass',pupilY:-.41,t,x:951+13*dark+1.2*right,y:494+shiver,size:1.04,
    ...gazeAt(t),wind:.1,blink:blink(t,6.5,9.91,11.57,13.03,14.07,15.86,17.94),
    sad:.84*dark,smile:.33*ease(16.25,17.21,t)};
  // Keep the edges of both reflections under the mullion. The short warm
  // reflection in the dark precedes the return of the remembered room.
  c.save();
  c.beginPath();c.rect(779,-7,840,960);c.clip();
  const reflected=(amount:number,draw:(plate:Brush)=>void)=>
    veil(c,f,775,-2,819,968,amount,draw,1.6);
  reflected(k*(.42+.43*dark),plate=>portrait(plate,father));
  const bright=.079+.64*dark+.35*reach(t,6.57,10.37,12.1,13.41);
  reflected(bright*(1-ease(35.55,37.31,t)),plate=>portrait(plate,boy));
  if(t>=30.33) reflected(.83*(1-ease(35.27,37.36,t)),plate=>handBeat(plate,t,'reflection'));
  rect(749,-8,918,1022,wash(1172,1,1304,852,'#12243936','#21375d26','#426a8c83'));
  fill([1282,-7,1437,-7,1136,937,934,932],'#b3dcff0a');
  const entry=reach(t,16.74,18.33,30.39,31.11);
  if(entry>0) glow(c,1171,318,852,'#ffc878',entry*.74);
  c.restore();
}

function window(c:Brush,f:ReelFrame,shake:number) {
  const t=f.time;
  const dark=reach(t,12.12,13.68,35.53,37.86);
  const wet=ease(.86,6.9,t)-ease(36.83,45.39,t);
  coast(c,f,dark,wet,shake);
  reflection(c,f,dark);
  c.save();c.globalAlpha*=.06+wet*.94;
  f.blit(4);
  c.restore();
  water(c,t,wet,.11*shake);
  if(t>33)handBeat(c,t,'fog');
  f.blit(3);
  straps(c,t,reach(t,.81,2.31,2.53,3.44)-reach(t,41.57,42.45,43.74,45.65));
  cabinLight(c,t,dark);
  const {rect,wash}=kit(c);
  rect(-6,-6,1597,1004,wash(0,260,758,380,'#100f1a5b','#27102221','#271f2a02'));
}

function passenger(c:Brush,f:ReelFrame) {
  const t=f.time;
  const lean=reach(t,7.14,11.66,16.51,19.21);
  const pan=travel(t,0,6.18);
  const up=ease(42.49,44.22,t);
  // In a tall window the tracking shot eats into both sides of the
  // carriage. Leave enough room for the eye and the reflected face.
  const room=f.panel?f.panel.left-f.view[0]:0;
  const x=(f.panel?Math.max(sight(f,331,'left',128),f.view[0]+room*.59):541)-27*pan+17*lean+44*up;
  const y=544+22*pan+12*Math.sin(t*1.42)-43*lean-155*up;
  const size=(1.43+.24*pan+.063*lean+.14*up)*(f.panel?Math.min(1,room/478):1);
  const a:Portrait={x,y,t,size,atmosphere:'glass',light:signal(f.seconds),
    pupilY:.7*reach(t,-2,-1,3,4.8)-.66*reach(t,10.17,11.81,16.58,17.71),...gazeAt(t),lean:.033*pan+.052*lean+.081*up,
    blink:blink(t,1.24,3.36,5.14,6.5,9.91,11.57,13.03,14.07,15.86,17.94,41.12,42.56,44.69,45.41),
    sad:.81*reach(t,10.99,13.63,42.01,43.7),resolve:.88*up,
    tear:ease(40.54,43.47,t),wind:.066+.1*up,
    squint:.54*reach(t,15.92,16.58,41.66,43.9),smile:.34*reach(t,16.28,17.96,42.44,44.12),
    speak:.41*reach(t,14.06,14.41,15.67,16.26)};
  const [dx,dy]=track(t,[[0,98,228],[2.24,96,182],[4.51,124,173],[6.83,112,174],
    [9.01,143,112],[11,121,134],[12.37,134,121],[14.58,91,171],[16.9,106,154],
    [18.41,101,156],[40.61,85,169],[42.25,109,158],[43.91,43,156],[45.98,48,129]]);
  const hand:Point=[a.x+dx*size,a.y+(dy+6.1*Math.cos(t*1.51))*size];
  portrait(c,a);
  const wrist=readerArm(c,a,hand);
  paperPlane(c,hand[0]+42*size,hand[1]-36*size,164*size,-.31+.12*Math.cos(t*1.2),
    -1.12+.39*Math.sin(t*1.79),.09*Math.cos(.76*t),true,1);
  pinch(c,hand,size,.048*Math.cos(t*2.35)+.26,1,wrist);
  const flash=signal(f.seconds);
  glow(c,a.x+72*size,a.y-115*size,271,'#ffbd72',flash*.11);
}

function passage(c:Brush,f:ReelFrame) {
  const t=f.time;
  const touch=t>=30.33&&t<40.58;
  const vignette=reach(t,7.71,13.53,37.47,42.66);
  const slide=.57*Math.cos(t*19.27)+1.1*Math.cos(t*17.18);
  const rattle=1.94*Math.sin(t*12.32)+.83*Math.sin(t*24.64);
  const k=travel(t,0,6.21,.24);
  c.save();
  if(touch) {
    const near=travel(t,30.33,40.57,.18);
    const end=f.view[0]+f.view[2];
    const room=f.panel?end-f.panel.right:0;
    const x=f.panel?f.panel.right+room*.343:854;
    const scale=(1.653-.209*near)*(f.panel?Math.min(.754,Math.max(.7,room/587)):1);
    const mark=Math.max(x+28-22*near+slide,(f.panel?end+8:1594)-(1586-1115)*scale);
    const centre=f.panel?Math.min(482,f.view[1]+436*scale-7):482;
    aim(c,1115,436,mark,centre+rattle,scale,.008*Math.sin(t*2.44));
  } else if(t<6.21)aim(c,793,496,771+22*k+slide,487+rattle,1.25-.19*k,-.021+.016*k);
  else if(t<18.08)aim(c,793,496,793+slide-64*vignette,496+rattle,1.044+.127*vignette,.006*Math.cos(t*1.93));
  else aim(c,793,496,757+34*ease(40.61,45.98,t)+slide,489+rattle,1.196-.14*ease(40.59,45.97,t));
  window(c,f,rattle);
  if(touch) handBeat(c,t,'inside');
  else passenger(c,f);
  const b=kit(c);
  const dark=reach(t,12.12,13.68,35.53,37.86);
  c.save();c.globalAlpha*=.38+.49*dark;
  b.rect(-10,-10,1610,1012,b.wash(781,40,477,944,'#1a264415','#1516394e','#160f285d'));
  c.restore();
  const light=reach(t,17.46,18.08,30.33,30.9);
  if(light) {
    c.save();c.globalAlpha*=light;
    b.rect(-32,-20,1640,1032,b.wash(0,480,1576,109,'#feb970a4','#fff4ce','#ffdaa0'));
    c.restore();
  }
  glow(c,1436,443,919,'#ffeba1',reach(t,35.91,37.71,37.96,40.43)*.76);
  c.restore();
}

export const carriage:Reel={
  layers:[storm,day,capeCel,car,beads,desk,memoryCel],
  draw(c,f) {
    if(f.time>=18.08&&f.time<30.33) memory(c,f);
    else passage(c,f);
  },
};

