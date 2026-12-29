import {blink,sight,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,fract,glow,kit,mix,reach,tau,unit} from '../tram/art';
import {courier} from '../tram/boy';
import {swimmer} from '../tram/swimmer';
import {headland,shadow} from '../tram/flight';
import {seascape,turbine} from '../tram/water';
import {damaged,slip} from '../tram/washout';
import {lightning,rain,spray} from '../tram/squall';
import {tide,sheet} from './tide';
import {portrait} from '../post/portrait';

function resolve(c:Brush,f:ReelFrame) {
  const t=f.time,press=travel(t,2.88,6.17,.31);
  const set=ease(4.41,5.46,t);
  const flash=reach(t,4.17,4.27,4.32,4.84);
  seascape(c,f,{weather:'rain',horizon:646-45*press,tall:1.37,pan:157-233*press});
  tide(c,f,5,646-45*press,157-233*press);
  const x=sight(f,1217+37*press,'right',119),y=494-41*press;
  headland(c,f,x,y,.74+.086*press,t-3.23,3,'rain');
  lightning(c,x-215,y+81,flash*.86,801164);
  const z=2.37+.66*press;
  const left=sight(f,373+13*press,'left',145)-101*z;
  const jaw=667+41*press-28*set;
  const tilt=.12+.14*ease(3.08,3.93,t)-.19*set;
  portrait(c,{x:left,y:jaw,t:f.seconds,wind:1.07,wet:1,atmosphere:'rain',pupilY:.71-.83*set,lean:.141,gaze:tilt,iris:.81,
    resolve:.93*set,size:z,blink:Math.max(blink(t,3.64,5.83),reach(t,4.08,4.23,4.39,4.67)),
    sad:.79-.73*set,speak:.56-.53*set,light:.12+.67*flash,strap:true});
  const b=kit(c,12841);
  c.save();
  c.translate(left,jaw);c.rotate(.141+tilt);
  c.scale(z,z);
  for(const [i,j] of [[56,-130],[73,-87],[112,-53],[5,-51],[-7,-185],[-17,-244],[24,-228]]) {
    const q=fract(t*.71+b.rand());
    const vy=q*q;
    const ax=i+28*vy,ay=j+168*vy;
    c.save();c.translate(ax,ay);c.rotate(-.24);
    c.globalAlpha*=1-ease(.41,.83,q);
    b.fill('M0-12Q-.4-4-1.9-.2Q-2 2 0 2Q3 1 1.6-3Z','#c7eafa81','#d2ebfd84',.51);
    b.line([.51,-1.81,1.34,.12,.31,1.02],'#ffffff',.74);
    c.restore();
  }
  c.restore();
  glow(c,left+306,jaw-151,561,'#bacbff',.32*flash);
  rain(c,t+4,.79,.87);
}

function takeoff(c:Brush,f:ReelFrame) {
  const t=f.time;
  const back=travel(t,6.33,7.38,.31);
  const drive=travel(t,7.53,8.94,.22);
  const hard=reach(t,7.34,7.89,8.83,9.04);
  const rise=reach(t,8.51,8.76,8.91,9.21);
  const h=466-122*drive;
  const pitch=1.37+.54*(1-drive);
  const x=sight(f,398-188*back+241*drive,'left',164);
  const stop=x+211+238*back-385*drive;
  const y=731-56*drive;
  seascape(c,f,{weather:'rain',horizon:421-74*drive,pan:-174+112*back-131*drive});
  tide(c,f,5,421-74*drive,-174+112*back-131*drive);
  headland(c,f,1244+121*back-175*drive,341-53*drive,.38,2.98+t,3,'rain');
  turbine(c,t,928+101*back-81*drive,438-74*drive,.57,23,'rain');
  damaged(c,f,{x:stop-1757,y,size:pitch,travel:741,doors:1},stop);
  shadow(c,x,y,h);
  courier(c,t,x,y,h,{running:hard>.35,pace:-.63*back+1.15*drive,
    motion:.48*reach(t,6.31,6.59,7.12,7.49)+hard,reach:.31*(1-hard)+.39*rise,
    lean:.09+.15*drive+.32*rise-.11*back,shield:0,wind:1.2,
    step:.43*rise,wet:1,gaze:.28-.37*hard});
  spray(c,t,x-36,y,71,hard,1358);
  spray(c,t,stop+86,y+245,472,.34+.37*(1-drive),7375);
  rain(c,t,.81+.18*drive,.96,y);
}

/** A long, ballistic arc in world coordinates. The dolly picks up the
 * diver halfway across. The horizon moves with the sea and the bridge. */
function soaring(c:Brush,f:ReelFrame) {
  const t=f.time;
  const u=unit((t-8.92)/3.44);
  const down=travel(t,9.71,12.43,.35);
  const pan=travel(t,9.27,12.46,.33);
  const z=1.067-.19*pan,gravity=843*u*u;
  const edge=f.panel?sight(f,283+89*u,'left',179)+27-799*u:518-471*pan;
  const deck=591-587*down;
  const x=edge-27+799*u;
  const y=deck-123-287*u+gravity;
  const h=249+24*u;
  const body=-.93+1.71*ease(8.93,12.27,t);
  const sea=431-318*down;
  seascape(c,f,{weather:'rain',horizon:sea,pan:103-183*pan});
  tide(c,f,5,sea,103-183*pan);
  headland(c,f,1449-231*pan,sea-49,.397,t-3.13,3,'rain');
  turbine(c,t,1034-261*pan,sea+23,.44,12,'rain');
  lightning(c,1087-194*pan,sea+44,.69*reach(t,10.11,10.19,10.31,10.95),942);
  damaged(c,f,{x:edge-1331*z,y:deck,size:z,travel:741,doors:1},edge);
  spray(c,t,edge-24,deck,69,1-ease(8.97,9.77,t),7711);
  swimmer(c,t,x,y,h,{mode:'crawl',reach:.53+.47*ease(8.98,9.66,t),angle:body,
    phase:t*.49,strength:1-.92*ease(8.94,10.32,t),streamline:ease(9.04,10.52,t),
    look:.17-.21*pan,turn:.32});
  const splash=reach(t,10.63,11.84,12.03,12.4);
  spray(c,t,edge+116,deck+501,231,.57*splash,577);
  rain(c,t,.9,.92);
}

function sprayRing(c:Brush,t:number,x:number,y:number,r:number,power:number) {
  if(power<.001)return;
  const {line,fill,rand}=kit(c,6493);
  c.save();c.translate(x,y);c.scale(1,.237);
  c.globalAlpha*=power;
  for(let k=0;k<76;k++) {
    const a=rand()*tau+.027*t;
    const width=rand()*.36;
    const n=r*(.61+.55*rand());
    const p:number[]=[];
    for(let i=0;i<7;i++) {
      const v=a+width*i/6;
      const m=n+rand()*11;
      p.push(m*Math.cos(v),m*Math.sin(v));
    }
    line(p,'#23183091',9+rand()*16);
    line(p,k%4?'#ffd7c2':'#e8f9fa',1.59+rand()*6.92);
    if(k%4===1)fill(p,'#ffe5d696');
  }
  c.restore();
}

/** Lobes lift with the displaced volume. The streaks have independent
 * ballistic trajectories that separate from the sheet and fall back. */
function crown(c:Brush,t:number,x:number,y:number,front:boolean) {
  if(t<0||t>2.43)return;
  const b=kit(c,front?3627:4948);
  const {rand,fill,line}=b;
  const plume=reach(t,-.04,.45,.67,1.75);
  const radius=47+186*(1-Math.exp(-t*2.69));
  c.save();c.translate(x,y);
  if(plume>0) {
    c.save();c.globalAlpha*=unit(plume*3.3);
    sheet(c,t,front,plume,radius);
    c.restore();
  }
  c.globalAlpha*=unit(2.5-t);
  for(let j=0;j<386;j++) {
    const s=t-rand()*.17;
    const dx=rand()-.5,speed=133+rand()*537;
    const vx=dx*speed*.93+136,vy=-speed*(1.51-Math.abs(dx)*.71);
    const u=dx*79+vx*s,v=(front?1:-1)*15+s*(vy+603*s);
    const r=(1.6+rand()**2*10)*unit(1-s*.58);
    if(s<0||v>49||r<.5) continue;
    const fall=vy+1206*s;
    const xa=u-.023*vx,ya=v-.024*fall;
    line([u,v,xa,ya],j%3?'#fffdf1cd':'#a8cae1be',r*.81);
    fill([u-r,v,u-.36*r,v-.67*r,u+.72*r,v-.95*r,u+r,v,u,v+r],j%4?'#d0e2edef':'#f5f9f7da');
  }
  c.restore();
}

function impact(c:Brush,f:ReelFrame) {
  const t=f.time,q=t-13.62;
  const plunge=travel(t,12.34,15.22,.29);
  const x=f.panel?sight(f,1368-92*plunge,'right',192):1074-106*plunge;
  const y=827-148*plunge;
  const sea=403-207*plunge;
  seascape(c,f,{weather:'rain',horizon:sea,depth:1.82,pan:126-151*plunge});
  tide(c,f,5,sea,126-151*plunge);
  turbine(c,t,324-71*plunge,sea+84,.76,4.13,'rain');
  headland(c,f,1412-74*plunge,sea-59,.421,t-3.13,3,'rain');
  sprayRing(c,t,x,y,34+unit(q/1.84)*439,reach(q,-.02,.27,1.01,2.31));
  crown(c,q,x,y,false);
  const bx=x-103+q*(268+93*q),by=y-219+q*(539+178*q);
  if(q<.87) {
    c.save();
    const clip=new Path2D();clip.rect(-7,-10,1600,y+18);
    c.clip(clip);
    swimmer(c,t,bx,by,476,{mode:'crawl',angle:.81+.41*ease(12.28,13.77,t),
      streamline:1,reach:1,look:.08,phase:.3*t,strength:.14,turn:.12});
    c.restore();
  }
  crown(c,q,x,y,true);
  if(q>0) spray(c,t*.79,x+59,y,346,reach(q,.02,.34,.82,1.71),1962);
  rain(c,t,.72,.71);
}

export function dive(c:Brush,f:ReelFrame) {
  const t=f.time;
  if(t<2.88)slip(c,f,t+4.6,(sea,shift,amount)=>tide(c,f,5,sea,shift,amount));
  else if(t<6.19)resolve(c,f);
  else if(t<8.92)takeoff(c,f);
  else if(t<12.36)soaring(c,f);
  else impact(c,f);
}

