import {crop,Brush} from '../../../scenery/paint';
import {ReelFrame} from '../../../scenery/reel';
import {ease,reach} from '../../../scenery/direction';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {kit,glow,mix} from '../tram/art';
import {plank} from './interior';
import {memoryCel} from '../post/crayon';
import {twoHands} from '../post/hands';
import {pinch,portrait,readerArm,Portrait} from '../post/portrait';
import {paperPlane} from '../letter';

export {memoryCel};

function room(c:Brush) {
  const b=kit(c,1115);
  const {rect,line,fill,rand,wash,oval}=b;
  rect(-194,-169,2108,1343,wash(0,0,0,808,'#472430','#bf6731','#51222a'));
  // The old sorting room. Unclaimed letters still stick out between the
  // upper two rows. In the sunken office this pattern appears under water.
  for(let i=0;i<9;i++) {
    const x=-155+219*i;
    for(let j=0;j<6;j++) {
      const y=j*133-88;
      rect(x,y,201,113,wash(x,y,x+63,y+104,'#17131b','#281723','#6e3024'),'#23131b',3.11);
      if(rand()<.66) {
        const n=Math.floor(rand()*5)+1;
        c.save();c.translate(x+12+rand()*34,y+100);c.rotate(-.08*rand());
        for(let k=0;k<n;k++) {
          const px=rand()*27,h=rand()*47;
          fill([px,6,px-3,-50-h,px+121,-58-h,px+138,4],wash(px,9,px,-80,'#6c3427','#f5b858','#bb7744'),'#381e1e',1.77);
          line([px,-50-h,px+58,-24-h,px+121,-58-h],'#663228',1.48);
          oval(px+59,-24-h,8,7,'#a92e1b','#541c19',1.12);
        }
        c.restore();
      }
      rect(x+4,y+112,198,20,'#804020','#2a131c',3.2);
      rect(x+74,y+113,53,17,'#aa6c32','#251524',2);
      rect(x+83,y+118,36,8,'#ffe7a2');
      line([x+91,y+122,x+119,y+122],'#503038',2.81);
      b.stipple(x+2,y+111,203,19,164,'#260f1883',2.76);
    }
    plank(b,x-9,-141,x-9,779,24,.51);
  }
  // Sunlight across the sea and the painted wooden sash.
  rect(389,-140,852,840,wash(0,-90,0,641,'#243054','#7c5262','#ff8a38','#ffc654'));
  for(let i=0;i<171;i++) {
    const x=414+721*rand(),y=331+139*rand();
    fill([x,y,x+58,y-10,x+81*rand(),y-21,x+121,y-8,x+88,y],i%3?'#9944413a':'#ffd98392');
  }
  oval(913,389,58,58,'#fffdb5');
  glow(c,913,389,410,'#ffbd3c',.94);
  rect(392,483,851,217,wash(0,483,0,682,'#e66623','#891531'));
  for(let i=0;i<310;i++) {
    const x=405+780*rand(),y=486+174*rand();
    line([x,y,x+rand()*68,y-3],Math.abs(x-903)<99?'#ffef8d':'#f294476f',.71+rand()*2.14);
  }
  for(const x of [391,627,1015,1230]) plank(b,x,-124,x,682,44);
  for(const y of [178,652,692]) plank(b,365,y,1257,y,y===178?42:61);
  for(let j=0;j<7;j++) {
    const x=504+j*31;
    rect(x,522+9*rand(),33,100,'#783524','#3f2027',1.96);
    rect(x+5,554,23,30,'#c37938');
  }
  // Top of the jointed writing desk.
  for(let j=0;j<9;j++) plank(b,-183,734+76*j,1809,732+76*j,78,.71);
  for(let j=0;j<12;j++) {
    const x=(j%2?1178:117)+237*rand(),y=808+139*rand();
    c.save();c.translate(x,y);c.rotate((rand()-.5)*.33);
    rect(-82,-46,176,94,wash(0,-38,0,41,'#b86b35','#f1b262','#e7994e'),'#461a1f',3);
    line([-80,-41,4,13,88,-42],'#773422',2.2);
    oval(6,12,13,12,'#b5291b','#551624',2);
    c.restore();
  }
  fill([360,-90,1731,950,391,1107,-47,485],wash(500,0,509,1003,'#ffdb763a','#ffa73216','#a3251a03'));
  glow(c,887,761,632,'#ff9737',.54,.45);
}
export const desk=crop(room,[-158,-139,1930,1512],1.05);

export function memory(c:Brush,f:ReelFrame) {
  const t=f.time,fade=reach(t,18.08,18.82,29.52,30.33);
  const near=travel(t,18.08,30.33);
  if(t<25.15) {
    const k=travel(t,18.3,25.16,.09);
    c.save();
    aim(c,793,805,793,446,1.48-.12*k);
    f.blit(5);c.restore();
    const x=f.panel?sight(f,313,'left',163)+29*Math.sin(3.14*k):793;
    twoHands(c,f.layers[6],{x,y:494+133*k,size:(2.12-.48*k)*(f.panel?.75:1),
      fold:k*4,yaw:.081+.07*k,pitch:-.15-.91*k,roll:.07-.26*k},1-k);
    glow(c,1235,76,482,'#ffe88e',.27);
  } else {
    c.save();
    aim(c,793,483,793,498,1.01+.09*near);
    f.blit(5);
    const narrow=f.panel!==undefined;
    // Frame the two actors inside the visible wings of the window.
    // Scale their common stage, including the grips and flight endpoints,
    // so the plane still lands in the fingers on the exact catch frame.
    const room=f.panel?f.panel.left-f.view[0]:0;
    const fit=narrow?Math.max(.57,Math.min(1,room/488)):1;
    const unproject=(x:number)=>793+(x-793)/((1.01+.09*near)*fit);
    const sonX=narrow?unproject(f.view[0]+room*.336):350;
    const fatherX=narrow?unproject(f.view[0]+f.view[2]-room*.298):1179;
    if(narrow)aim(c,793,560,793,560,fit);
    const release=26.63,catchAt=28.16;
    const toss=reach(t,25.67,release,release+.17,28.43);
    const receive=reach(t,27.22,28.11,28.28,29.63);
    const fly=travel(t,release,catchAt,.055);
    const arc=Math.sin(Math.PI*fly);
    const son:Portrait={x:sonX,y:514,size:1.19,atmosphere:'memory',pupilY:-.86+.95*fly,who:'son',t,smile:1,speak:.54+.36*Math.sin(t*6),
      wind:.01,gaze:.12-.56*ease(26.1,27.04,t)+.7*ease(27.45,28.57,t)-.47*ease(28.68,29.49,t),
      iris:1.1-1.74*fly,blink:blink(t,25.65,28.29),strap:false};
    const dad:Portrait={x:fatherX,y:342,size:1.48,atmosphere:'memory',pupilY:.78-.94*toss,who:'father',face:-1,t,smile:.87,
      speak:.21+.17*Math.cos(t*6.11),wind:.04,gaze:.43-.05*Math.cos(2*t)-.41*toss+.11*receive,
      blink:blink(t,25.75,28.71),strap:false};
    portrait(c,dad);portrait(c,son);
    const giving=(at:number)=>{
      const [x,y]=track(at,[[25.15,-91,535],[25.76,-60,492],[26.45,-186,431],[26.87,-288,398],
        [27.39,-244,476],[28.43,-159,683],[30.33,-122,725]]);
      const lift=reach(at,25.73,26.6,26.87,27.68);
      return narrow?[x+35*lift,y-27*lift]:[x,y];
    };
    const [dx,dy]=giving(t);
    const extent=narrow?104-62*(1-ease(360,555,room)):104;
    const left:[number,number]=[sonX+117+extent*receive,727-177*receive+5*Math.sin(t*4)];
    const right:[number,number]=[fatherX+dx,dy];
    const fatherWrist=readerArm(c,dad,right),sonWrist=readerArm(c,son,left);
    const [ox,oy]=giving(release);
    const start=fatherX+ox-46,end=sonX+164+extent;
    const drift=narrow?fly+.64*fly*(1-fly):fly;
    const px=t<release?right[0]-46:t<catchAt?mix(start,end,drift):left[0]+47;
    // In a short window move the crest down with the visible sky. Both
    // ends of the parabola still vanish exactly at release and catch.
    const crest=f.panel?f.view[1]+.48*(f.panel.top-f.view[1]):0;
    const top=560+(483+(crest-498)/(1.01+.09*near)-560)/fit;
    const loft=f.panel?(.5*(oy-47+503)-top)*4*fly*(1-fly):169*arc;
    const py=t<release?right[1]-47:t<catchAt?
      mix(oy-47,503+5*Math.sin(catchAt*4),fly)-loft:left[1]-47;
    const yaw=-.17*toss+.33*fly-.61*ease(28.28,29.47,t);
    c.save();c.translate(px,py);c.scale(-1,1);
    paperPlane(c,0,0,193,yaw,.59+.2*Math.cos(t*1.43)+arc*.56,arc*.3,true,1);
    c.restore();
    pinch(c,right,1.49,.18-.57*toss,-1,fatherWrist,reach(t,26.58,26.87,27.95,29.11));
    pinch(c,left,1.19,-.45-.07*receive,1,sonWrist,reach(t,27.13,27.76,28.11,28.22));
    glow(c,825,343,603,'#ffdf85',.28);
    c.restore();
  }
  const {oval,rand}=kit(c,11651);
  for(let i=0;i<73;i++) {
    const x=380+789*rand()+31*Math.sin(t+i);
    const y=(1197+1035*rand()-t*(9+21*rand()))%1104;
    oval(x,y,.66+rand()*2.84,.91+rand()*2.07,i%3?'#ffebae74':'#ffeba8cc');
  }
  if(fade<1) {
    c.save();c.globalAlpha*=1-fade;
    const {rect,wash}=kit(c);
    rect(0,0,1586,992,wash(0,480,1576,109,'#feb970a4','#fff4ce','#ffdaa0'));
    c.restore();
  }
}
