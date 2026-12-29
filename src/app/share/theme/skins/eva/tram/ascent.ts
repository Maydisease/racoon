import {Brush,ReelFrame,fract,glow,kit,mix,tau,unit,ease} from './art';
import {paperPlane} from '../letter';
import {train,TrainPose,railProject} from './train';
import {sparks} from './flight';

function envelope(ctx:Brush,x:number,y:number,w:number,rotation:number,bank:number) {
  const {line,fill,oval}=kit(ctx);
  ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(w/50,w*(.22+.78*Math.abs(Math.cos(bank)))/50);
  const shadow='#733844';
  fill([-25,-17,25,-17,25,17,-25,17],bank>.8?'#ffe3b7':'#fff6da',shadow,1.5);
  fill([-25,17,-7,-1,3,2,9,-1,25,17],'#e5b18a');
  fill([-25,-17,1,4,25,-17],'#fff3c9',shadow,1.2);
  line([-24,16,-8,-1],shadow,1);line([24,16,8,-1],shadow,1);
  oval(0,3,4.13,4.31,'#d43a24',shadow,1.1);oval(0,1,1.42,1.64,'#ffb85c');
  ctx.restore();
}

/** A tilted spiral, progressively unrolling into a flight path. Two passes
 * draw the descending part behind the train and the ascending part in front. */
export function airMail(ctx:Brush,time:number,front:boolean,
  opts:{x:number,y:number,end:number,top:number,radius:number,size:number,
    n?:number,advance?:number,openness?:number,letters?:boolean,turns?:number,seed?:number}) {
  const {x,y,end,top,radius,size,n=54,advance=.106,openness=1,letters=false,turns=1.37,seed=6738}=opts;
  const {rand}=kit(ctx,seed);
  for(let i=0;i<n;i++){
    const q=fract(rand()+advance*time),a=q*tau*turns+.86*time+rand()*.64;
    const depth=Math.sin(a),r=(.35+.64*rand())*radius;
    const z=(.61+.41*rand())*size*(.83+depth*.39);
    const along=r*Math.cos(a),lift=r*.42*Math.sin(a);
    const c=rand();
    if((depth>0)!==front ||q>openness+.13)continue;
    const v=mix(x,end,q)+along;
    const w=mix(y,top,q)+lift+74*Math.cos(2.8*q+time*.87+c);
    if(v<-z||v>1586+z||w<-z||w>992+z) continue;
    ctx.save();ctx.globalAlpha*=Math.min(1,q*14,(1-q)*16,unit((openness+.13-q)*8));
    const heading=Math.atan2(top-y+r*.54*Math.cos(a),end-x-r*.33*Math.sin(a));
    const bank=.64*Math.sin(a+time*2)+.53*c;
    if(letters && q<.52 && c<.82){
      envelope(ctx,v,w,z*1.17,a+time*.43,bank+a);
    } else {
      paperPlane(ctx,v,w,z,heading+.11*Math.sin(a*2.7),bank+.37,.42*Math.cos(a),c>.55,c>.68?1:0);
    }
    ctx.restore();
  }
}

export interface Rise {
  tilt?:number;
  /** Current railhead in tram coordinates. The nose of the car is at 1040. */
  tip?:number;
  /** The last surviving sleeper of the old bridge. */
  from?:number;
  /** Position of the first tie relative to the moving camera. */
  travel?:number;
  car?:boolean;
  sparks?:boolean;
  /** The treads bend after the contact patch, never under the wheels. */
  curve?:number;
}

export function skytrack(ctx:Brush,f:ReelFrame,p:TrainPose,opts:Rise={}) {
  const {tilt=0,tip=1e5,from=-1e5,travel=0,car=true,sparks:live=true,curve=0}=opts;
  const raw=railProject(p);
  function at(u:number,h:number,v=0){
    const a=raw(u,h,v);
    const beyond=Math.max(0,u-1072);
    a.y+=curve*beyond*beyond*a.size/3300;
    return a;
  }
  const {fill,line,oval}=kit(ctx,6571);
  const t=f.time;
  const hard=Math.max(.013,Math.sin(p.yaw??0));
  const end=Math.min(tip,1040+Math.min((p.lens??1280)*.89/hard,2345)/p.size);
  const start=Math.max(from,1040-3282/p.size);
  const period=68;
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(tilt);ctx.translate(-p.x,-p.y);
  const sparkle=Math.cos(10.3*t)*.26+.7;
  const grid=Math.floor((start+travel)/period);
  const last=Math.floor((end+travel)/period);
  const bright='#fff1a9';
  for(let i=grid;i<=last;i++){
    const u=i*period-travel;
    const r=at(u,0,0);
    if(r.x<-430||r.x>1970||r.size<.018||r.size>12)continue;
    const k=1-ease(0,496,tip-u);
    const a=at(u-21,12,-33),b=at(u+21,12,-33),c=at(u+21,12,304),d=at(u-21,12,304);
    const dx=r.size*(87*Math.sin(32.91*i)*k);
    const dy=r.size*k*k*(237+88*Math.sin(i*4.61));
    const h=r.size*23;
    if(k>.001) {
      const mx=(a.x+c.x)*.5,my=(a.y+c.y)*.5;
      ctx.save();ctx.translate(mx+dx,my+dy);
      ctx.rotate(k*(.7+1.61*Math.sin(11.57*i)));
      ctx.translate(-mx,-my);ctx.globalAlpha*=1-.59*k;
    }
    fill([a.x,a.y,b.x,b.y,c.x,c.y,d.x,d.y],i%2?'#a5623f':'#c18254','#542836',r.size*2.53);
    fill([a.x,a.y,b.x,b.y,b.x,b.y+h,a.x,a.y+h],'#623145','#362135',r.size*2.13);
    fill([b.x,b.y,c.x,c.y,c.x,c.y+h*.83,b.x,b.y+h],'#733e39','#392336',r.size*1.58);
    line([a.x,a.y,d.x,d.y],k>.4?bright:'#ffbb6c',r.size*3.47);
    line([d.x,d.y,c.x,c.y],bright,r.size*2.13);
    for(const v of [34,228]){
      const q=at(u,11,v);
      const z=q.size;
      fill([q.x-15*z,q.y-5*z,q.x+16*z,q.y-5*z,q.x+13*z,q.y+5*z,q.x-16*z,q.y+5*z],'#4c3b45');
      oval(q.x+7*z,q.y-1*z,3.14*z,2.68*z,'#ffc572');
      oval(q.x-7*z,q.y-1*z,3.14*z,2.68*z,bright);
    }
    if(k>.001){
      glow(ctx,a.x,a.y,61*r.size,'#ffc05e',k);
      ctx.restore();
      const sign=i%2?1:-1;
      if(k>.19)paperPlane(ctx,a.x+dx+sign*36*r.size,a.y+dy+22*r.size,
        r.size*(50+41*k),-.61*k,1.24*Math.sin(t*2.2+i),.18,true,i%3?0:1);
    }
  }
  // Build the double rail just behind the leading row of materialising ties.
  const head=Math.min(end,tip-326);
  for (const depth of [220,0]){
    let left=start;
    for(let j=grid+1;j<=last+1&&left<head;j++){
      const right=Math.min(head,j*period-travel);
      if(right<=left)continue;
      const a=at(left,0,depth),b=at(right,0,depth);
      if(b.x>-359&&a.x<1957 && a.size>0&&b.size>0) {
        const avg=(a.size+b.size)*.5;
        const pts=[a.x,a.y,b.x,b.y];
        line(pts,'#321d32',avg*16.8);
        line(pts,'#875044',avg*12.1);
        line([a.x,a.y-avg*3,b.x,b.y-avg*3],'#ffd375',avg*5.36);
        line([a.x,a.y-avg*4,b.x,b.y-avg*4],bright,avg*1.85);
        if(j%7===0){
          const fire=1-Math.abs(fract(t*.88+j*.137)-.5)*2;
          if(fire>.47)glow(ctx,b.x,b.y,79*avg,'#ffce74',fire*.61,.19);
        }
      }
      left=right;
    }
    if(live&&tip<9e4&&head>from) {
      const focus=at(head,0,depth);
      glow(ctx,focus.x,focus.y,203*focus.size,'#ffac46',.89);
      glow(ctx,focus.x,focus.y,158*focus.size,'#fffad7',1,.083);
      sparks(ctx,focus.x,focus.y,t+depth*.86,focus.size,sparkle);
    }
  }
  if(car)train(ctx,f,1,{...p,travel,collector:.28,passenger:true,power:1,bounce:.49});
  ctx.restore();
}
