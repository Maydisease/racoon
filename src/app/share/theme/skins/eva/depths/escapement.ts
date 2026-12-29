import {crop} from '../../../scenery/paint';
import {Brush,ReelFrame,ease,fract,glow,kit,reach,tau} from '../tram/art';
import {brass,coal,ink,jade,light,lime,pitch,rust,risers} from './register';
import {breath} from './light';

/** Keep the teeth in contact: every small pinion turns in opposition to
 * a wheel of twice its diameter. Each of the six spokes is pierced. */
export const pinion=crop(c=>{
  const b=kit(c,71701);
  const {line,fill,oval,wash}=b;
  const ox=wash(-61,-71,71,69,coal,brass,light,rust,brass,jade);
  const wheel=new Path2D();
  for(let j=0;j<32;j++) {
    const v=tau*j/32,d=tau/32;
    for(const [m,r] of [[0,76],[.16,84],[.53,84],[.64,76],[1,76]]){
      wheel.lineTo(r*Math.cos(v+m*d),r*Math.sin(v+m*d));
    }
  }
  wheel.closePath();
  wheel.moveTo(61,0);wheel.arc(0,0,61,0,-tau,true);
  fill(wheel,ox,pitch,2.26);
  for(let k=0;k<6;k++){
    c.save();c.rotate(k*tau/6);
    fill('M-17 21L-12 61Q0 68 12 61L17 21Z',ox,ink,2.73);
    fill('M-5 29L-4 56Q0 59 4 56L5 29Z',jade,pitch,1.84);
    oval(0,69,3.9,3.9,'#553f3d',ink,1.41);
    line([-2,67,2,71],light,1.2);
    c.restore();
  }
  for(const [r,col] of [[27,ox],[19,coal],[12,brass],[7,pitch]] as const)oval(0,0,r,r,col,ink,2.68);
  line([-6,2,7,-1],jade,2.38);
},[-87,-87,174,174],2.01);

export const start=21.17;
export function telegram(t:number) {
  const u=t-start;
  return reach(u,-.054,.028,.301,.447)+reach(u,.653,.736,1.017,1.153)+
    reach(u,1.41,1.51,2.82,3.01);
}

function ticks(t:number) {
  if(t<=0){
    const u=fract(t);
    return 59.16+.51*Math.sin(8.3*u)*Math.exp(-u*3.7);
  }
  const dt=fract(t);
  return 59.16+Math.floor(t)+ease(0,.19,dt)+.084*Math.sin(24*dt)*Math.exp(-dt*6);
}

function pointer(c:Brush,angle:number,length:number,w:number) {
  const b=kit(c);
  c.save();c.rotate(angle);
  const p=[-w*.71,32,-w*.64,-length*.38,-w,-length*.53,-w*.41,-length*.79,
    -w*.68,-length*.86,0,-length,w*.68,-length*.86,w*.41,-length*.79,w,-length*.53,w*.61,27,0,31];
  c.save();c.translate(2,3);b.fill(p,'#4f242557');c.restore();
  b.fill(p,ink,pitch,1.48);
  b.line([-w*.37,-length*.32,-w*.58,-length*.53,-w*.12,-length*.86],brass,1.57);
  b.oval(0,-length*.53,w*.43,w*.43,light,ink,1.28);
  c.restore();
}

export const releaseAt=24.33;

function hands(c:Brush,t:number) {
  const u=t-releaseAt;
  const {oval,fill,mask,line,wash}=kit(c);
  const sec=ticks(u);
  const time=608.99+Math.max(0,sec-59.16)/60;
  pointer(c,tau*time/720,83,8.37);
  pointer(c,tau*time/60,122,5.43);
  c.save();c.rotate(tau*sec/60);
  line([0,-134,0,42],rust,3.38);line([0,-131,0,42],'#b83529',2.3);
  oval(0,33,6.25,6.25,'#c23d22',rust,1.25);
  line([-2,29,3,31],light,1.03);
  c.restore();
  oval(0,0,14.71,14.71,ink,pitch,2.71);
  oval(0,0,9.78,9.78,brass,rust,1.91);
  oval(-2,-2,4.68,4.68,light);
  const p=new Path2D();p.arc(0,0,148,0,tau);
  mask(p,()=>{
    const w=21*Math.sin(t*1.39);
    fill([-130+w,-181,23+w,-181,-137+w,207,-328+w,183],'#acffff43');
    fill([47+w,-182,61+w,-182,-99+w,177,-124+w,184],'#c0ebee45');
    fill([147+w,-171,184+w,-171,57+w,168,-94+w,163],
      wash(152,-152,97,123,'#e4ffd850','#e2ffcf14','#66b6aa31'));
    line('M-126-66Q-82-154 4-140M23-138L44-135','#fffdf097',3.14);
  });
  glow(c,0,0,265,'#ffd775',.53*ease(.04,1.13,u));
  glow(c,0,-128,64,'#fff3ac',.88*reach(u,-.01,.19,.39,.99));
}

/** The circular brass contacts are sunk into thick glass. A key press
 * pushes the enamel back, leaving the outer bronze rim stationary. */
function pad(c:Brush,t:number) {
  const {rounded,line,oval,wash}=kit(c);
  const key=telegram(t),ready=ease(19,20,t);
  const down=3.61*key;
  const linePower=.33*ready+key*.32+.35*ease(24.1,24.82,t);
  oval(0,354,17.8,17.6,'#724638',pitch,2.13);
  oval(0,352,16.63,16.01,brass,pitch,1.22);
  oval(0,352,14.23,14.23,ink,rust,1.31);
  oval(0,353,12.8,12.4,'#531f22');
  oval(0,349+down,12.2,11.91,wash(-6,338,4,362,'#f38842','#c52e26','#7e2731'),ink,1.06);
  oval(-2,347+down,7.93,7.97,'#b32425','#80232b',1.36);
  line([-7,343+down,-4,341+down,0,340+down],'#ffce91',2.29);
  glow(c,0,351,74,'#ffa33f',linePower);
  const marks=[[0,-37,15],[.72,-13,15],[1.46,20,42]];
  for(const [delay,x,w] of marks) {
    const u=t-start-delay;
    const n=ease(-.031,.08,u);
    if(n>0) {
      c.save();c.globalAlpha*=n;
      rounded(x-w/2,406,w,11,5,'#fa9e36','#cf5f1c',.86);
      line([x-w*.31,410,x+w*.29,410],'#fffac1',3.04);
      glow(c,x,412,w+34,'#ffb23c',.78,.68);
      c.restore();
    }
  }
}

export function clockwork(c:Brush,f:ReelFrame,wheels=true) {
  const t=f.time;
  const d=t-releaseAt;
  const a=ease(-.31,1.19,d);
  const shake=reach(t,24.29,24.34,24.46,25.08);
  const twist=-.38+.014*ticks(d)+1.5*(Math.max(0,d)-(1-Math.exp(-1.6*Math.max(0,d)))/1.6);
  c.save();c.translate(shake*.91*Math.cos(57*d),shake*1.63*Math.sin(43*d));
  if(wheels){
    risers(c);
    for(const s of [-1,1]){
      for(const [x,y,z,angle] of [[288,256,.884,s*twist],[294,153,.425,-2*s*twist+.21],[250,473,.7,-s*twist*.49]]){
        c.save();c.translate(x*s,y);c.rotate(angle);c.scale(z,z);f.blit(2);c.restore();
      }
    }
  }
  f.blit(1);
  hands(c,t);
  pad(c,t);
  if(wheels) {
    const {line,oval}=kit(c);
    for(const side of [-1,1]) {
      // Changing pressure pushes air through the upright tubes.
      for(let j=0;j<9;j++){
        const u=fract(j*.117+.084*t+twist*.127);
        const x=247*side+Math.sin(t*3.26+j)*3.32,y=21-344*u;
        oval(x,y,2.94,4.27,'#cfecbd85',lime,.94);
        line([x-1,y-2,x+1,y-3],light,.91);
      }
      if(a>0) {
        glow(c,side*216,-138,137,'#ffbf53',.7*a);
        breath(c,t,side*169+12,91,a*.67,32,side*87,.69);
      }
    }
  }
  const lamp=ease(18.88,19.71,t);
  glow(c,0,259,126,'#ffbd57',lamp*.42,.22);
  for(let i=0;i<4;i++){
    const y=235+i*58;
    const u=ease(-.08,.48,d+i*.24);
    glow(c,159,y,52,'#ffd76b',u*.77,.46);
  }
  c.restore();
}
