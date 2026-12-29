import {crop} from '../../../scenery/paint';
import {Brush,Kit,ReelFrame,ease,fract,glow,kit,mix,tau} from '../tram/art';
import {headland} from '../tram/flight';
import {signal} from '../tram/cape';
import {seascape,turbine} from '../tram/water';

/** The landing is across the grass from the tower. The path crosses the
 * foreground at y=270. Its dry grass is held still underfoot. The taller
 * stems over the near bank each bend from a separate point on the soil. */
function oxeye(b:Kit,x:number,y:number,s:number,angle:number,red:boolean) {
  const {ctx,fill,line,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(s,.74*s);
  for(let i=0;i<10;i++) {
    ctx.rotate(.628318);
    const v=13+Math.cos(i*23.3)*2.26;
    fill([0,1,-2.8,-4,-3.38,-v+3,-2.5,-v+1,-.64,-v-1,.19,-v+1,2.91,-v,3.67,-v+3,2,-4],
      red?i%4?'#fd7635':'#ffa440':i%4?'#fff4ce':'#ffdeb2');
    if(i%2)line([0,-4,-.58,-v+4],red?'#c74521':'#db9772',1.4);
  }
  oval(.21,.1,4.91,4.63,'#bc471f');
  oval(.36,-1.39,4.55,3.44,red?'#ffd15c':'#ffa61e');
  line([-2.7,-2.44,-.69,-3.77,1.7,-3.44],'#fff299',1.92);
  ctx.restore();
}

function common(c:Brush) {
  const b=kit(c,410925);
  const {rand,dab,fill,line,rect,mask,stipple,wash}=b;
  const sky='M-5 171Q140 109 320 121Q586 134 774 153Q968 137 1176 159Q1339 136 1498 128Q1784 117 2130 159V571H-5Z';
  fill(sky,wash(0,124,0,567,'#dfaa4b','#6a622d','#80592b','#46422a','#2d2335','#161429'),'#4b3336',2.43);
  mask(sky,()=>{
    for(let i=0;i<31200;i++) {
      const x=rand()*2120,y=112+rand()*429;
      const k=(y+56)/377;
      const h=rand()*12*k+1.4;
      const color=['#503130','#dfb450','#e99c36','#6a642c','#473335','#352738','#9e672c','#f2c765','#6d4d30'][i%9];
      dab(x,y,2+rand()*6.82*k,h,color+'b2',-h*.73);
    }
    const path='M-4 157Q188 188 370 193Q614 202 844 216C1262 230 1460 178 1661 175Q1899 165 2128 196V298Q1870 292 1685 311Q1356 330 1066 314C749 319 516 364 322 345Q197 339-4 328Z';
    fill(path,wash(0,179,0,371,'#ffd483','#ecaf65','#d59155','#a65640'));
    mask(path,()=>{
      for(let j=0;j<5;j++) {
        const x=326*j-40;
        fill([x,158,x+481,181,x+172,237,x-351,257],j%2?'#da7b3942':'#a85c3b3b');
      }
      for(let i=0;i<2400;i++) {
        const x=rand()*2120,y=rand()*168+178,s=.8+rand()**3*6.6;
        dab(x,y,s*2.6,s*.74,i%2?'#87403088':'#ffeda586',-2*s);
        if(s>4.6) dab(x-s*.77,y-.54*s,s*1.33,s*.48,'#fee6acbc',-.76*s);
      }
      for(let i=0;i<52;i++){
        const x=rand()*2120,y=189+rand()*168,w=8+rand()*43;
        fill([x,y,x+w*.27,y-4,x+w,y-2,x+w*.88,y+1,x+w*.23,y+3],'#b46c4350');
        line([x,y,x+w*.32,y-3,x+w*.72,y-2],'#ffdf8d91',1.5);
      }
      stipple(0,178,2120,179,17983,'#67294457',2.21,-.21);
    });
    rect(-1,330,2122,244,wash(0,332,0,568,'#31172a00','#2a19339a','#1d1029'));
  });
  // A shallow stone drainage ditch behind the path. A break in the
  // drystone wall at right leads back to the light keeper's cottage.
  for(let i=0;i<3;i++) {
    for(let x=-1;x<2120;) {
      const y=163+18*Math.cos(x*.006)+14*Math.sin(x*.0016)+i*13;
      const w=21+rand()*46;
      if(x<1190 || x>1641) {
        const h=6+rand()*10;
        fill([x-5,y,x+9,y-h,x+w-9,y-h-2,x+w+4,y-8,x+w,y+2,x+3,y+6],
          ['#5e3840','#71444a','#955449','#583344'][Math.floor(4*rand())],'#422739',1.61);
        fill([x-5,y,x+9,y-h,x+w-9,y-h-2,x+w,y-8,x+8,y-h+5],'#eca269');
        line([x+9,y-h,x+w-13,y-h-2],'#ffdc97',1.85);
        stipple(x+6,y-8,w-9,9,15,'#f9b68366',2.2);
      }
      x+=w-1.68;
    }
  }
  for(let tier=0;tier<2;tier++) {
    const p=['#3b3432','#b67d2d','#74612f','#5d592e','#5c452d','#654436','#7a632b','#414429','#c38931'];
    for(let i=0;i<5200;i++) {
      const x=rand()*2120,y=tier?331+rand()*216+14*Math.cos(x*.012):165+rand()*44+25*Math.sin(x*.0023);
      if(!tier&&x>1210&&x<1646) continue;
      const h=rand()*(tier?46:26)+4,d=h*(.11+.57*rand());
      fill([x-5,y+6,x-d-6,y-h,x,y-8,x+5,y-h*.51,x+5,y+1],p[i%p.length]);
      if(i%11===0) line([x-4,y-5,x-d-6,y-h],'#ffd670',1.5);
    }
    for(let i=0;i<238;i++) {
      const x=rand()*2120;
      if(!tier&&x>1196&&x<1661)continue;
      const y=tier?355+rand()*176:141+rand()*67;
      const h=tier?15+rand()*72:6+rand()*28;
      line([x,y,x+.16*h,y+h*.72,x+.47*h,y+h],'#33362b',1+h*.023);
      if(i%4)oxeye(b,x,y,h*.0111+.13,rand()-.5,i%5===0);
      else line([x,y,x+.08*h,y+.27*h],'#f6c256',h*.071);
    }
  }
}
export const garden=crop(common,[0,0,2120,564],1.12);

export function landing(f:ReelFrame,feet:number,dx=0,z=1,layer=2) {
  f.blit(layer,793-1060*z+dx,feet-270*z,2120*z,564*z);
}

/** The same wind reaches the shorter stems a fraction of a beat later.
 * Background travellers are small enough to be tiny glints in long shots. */
export function asters(c:Brush,t:number,left:number,y:number,width:number,z:number,seed=4215) {
  const b=kit(c,seed);
  const {rand,line,fill}=b;
  for(let j=0;j<38;j++){
    const r=rand(),x=left+width*r;
    const dy=y+Math.sin(r*16)*23*z+rand()*36*z;
    const h=z*(36+rand()**1.44*140);
    const a=t*(2.1+rand()*.37)+r*6.3,beat=Math.sin(t*2.41-r*5.96);
    const d=h*(.26+.154*Math.sin(a)+.154*beat+.117*Math.sin(a*1.52));
    const x1=x-d,y1=dy-h+Math.abs(d)*.22;
    const x2=x-d*.24,y2=dy-h*.64;
    const p=new Path2D();p.moveTo(x,dy+12*z);p.quadraticCurveTo(x2,y2,x1,y1);
    line(p,'#2a2825',3.58*z);
    line(p,j%3?'#786327':'#e19b32',1.64*z);
    const n=j%3===0?1:-1;
    fill([x-.22*d,dy-h*.42,x-.23*d+n*11*z,dy-h*.57,x-.2*d+n*29*z,dy-h*.69,x-.34*d+n*17*z,dy-h*.5,x-.24*d,dy-h*.39],
      j%2?'#37372a':'#726826','#27252a',1.2*z);
    if(j%3)oxeye(b,x1,y1,.96*z*(.55+rand()),.41*Math.sin(a)-d/h,j%7===0);
    else {
      for(let k=0;k<6;k++) {
        const n=k%2?1:-1;
        const u=x1+k*d*.057,v=y1+k*h*.045;
        fill([u+z,v+z,u+(n*5-1)*z,v-4*z,u+(n*7-3)*z,v-13*z,u-3*z,v-6*z],
          k%2?'#fcbb44':'#ee9537','#663331',.97*z);
      }
    }
  }
}

export function seeds(c:Brush,t:number,amount=18,wind=-1) {
  const {rand,fill,line}=kit(c,17149);
  for(let i=0;i<amount;i++){
    const z=.36+rand()*.92,q=t*(.5+rand())+11.37*i;
    const x=1836*fract(rand()+wind*(96+117*z)*t/1836)-166+23*Math.sin(q);
    const y=758+rand()*319+84*Math.sin(q*.73)+61*Math.cos(q*1.14+i);
    const w=z*13,h=z*5.9*Math.sin(q*5.31);
    fill([x-w,y+1.1*h,x-5*z,y+h*1.33,x+w,y-h,x+2*z,y-h*1.41],
      i%4?'#ffe0a2bd':'#ff9a4cda');
    if(i%4===0)line([x-w,y+h,x+w,y-h],'#ffedc3a9',1.47*z);
  }
}

/** Dusk continues on the same sea and horizon as the last tram shot.
 * Small fishing skiffs move against the wind. Their reflections rise and
 * break from the same phase as the hull, never from an unrelated timer. */
export function coast(c:Brush,f:ReelFrame,horizon=538,pan=-142,wide=2180,craft=true) {
  const t=f.seconds;
  const sun=seascape(c,f,{weather:'dusk',horizon,pan,wide,tall:1.02,depth:1.21});
  if(!craft)return sun;
  const {line,fill,oval}=kit(c);
  for(const [i,x0,z] of [[0,91,.35],[1,591,.59],[2,1691,.26],[3,1533,.19]]){
    const x=x0-7.7*z*(t-420)+pan*1.67+41*Math.cos(i*23.2);
    const v=t*1.61+7.33*i;
    const y=horizon+107*z+z*2.81*Math.sin(v);
    if(x<-90||x>1690||y>1035)continue;
    c.save();c.translate(x,y);c.scale(z,z);c.rotate(Math.sin(v*1.41)*.062);
    fill([-42,-15,41,-15,29,1,-27,1],'#382338','#321b2f',2);
    line([-42,-14,38,-14],'#ffd798',2.17);
    line([6,-12,5,-98],'#32253d',2.98);
    fill([2,-93,1,-23,-37,-19,-17,-43],'#ffd399','#674048',2.39);
    fill([10,-72,12,-21,37,-22],'#ffa06a','#533342',2.16);
    oval(-26,-18,3,3,'#fff495');
    for(let j=1;j<=8;j++){
      const a=Math.sin(5.1*j+t*4.2);
      line([-28+6*a+j*1.6,j*5,3+a*17,j*5],j%2?'#582542ba':'#ffba70ba',2.55);
    }
    c.restore();
  }
  return sun;
}

export function windfarm(c:Brush,f:ReelFrame,h:number,x:number,z=1) {
  for(const [p,s] of [[0,.66],[328,.42],[543,.215],[692,.129],[761,.091]]) {
    turbine(c,f.seconds,x+p*z,h+57*s*z,s*z,p+4.21,'dusk');
  }
}

export function lightStation(c:Brush,f:ReelFrame,x:number,y:number,z:number,layer=1,lamps=1) {
  const b=kit(c,97242);
  const {fill,rect,line,wash}=b;
  const t=f.seconds;
  c.save();c.translate(x,y);c.scale(z,z);
  // Ash-grey, torn wisps from the stove. No smoke texture or blur pass.
  for(let i=0;i<17;i++){
    const a=fract(i/17+t*.216);
    const px=-106-91*a*a+4.2*a*Math.sin(6*a+t*2.43);
    const py=-119-119*a+5*a*Math.sin(t*2.29+i);
    const r=3.94+17*a,w=1.37*r;
    c.save();c.globalAlpha*=.16*(1-ease(.29,1,a))*ease(0,.06,a);
    fill([px-w,py,px-r,py-r,px-.22*r,py-1.12*r,px+.21*r,py-r,px+r,py-r*.81,px+.74*w,py+.4*r,px+.4*r,py+r,px-.33*r,py+.7*r],
      '#ffe5bb');
    c.restore();
  }
  c.restore();
  headland(c,f,x,y,z,t,layer,'dusk');
  c.save();c.translate(x,y);c.scale(z,z);
  // Successive windows of the cottage light up from the stove outwards.
  for(const [j,v,u,w,h] of [[0,-147,-37,9,18],[1,-186,-39,12,19],[2,-105,-37,9,18],[3,-84,-37,9,18],[4,-270,-18,9,11]]) {
    const energy=lamps*ease(411.32+1.54*j,412.08+1.54*j,t);
    if(energy<.005)continue;
    c.save();c.globalAlpha*=energy;
    rect(v,u,w,h,wash(v,u,v,u+h,'#ffa64d','#ffe999','#efa448'));
    line([v+w*.5,u,v+w*.5,u+h],'#9c462e',1.12);
    line([v,u+h*.38,v+w,u+h*.38],'#a75638',.89);
    const sway=Math.sin(1.72*t+j)*1.42;
    fill([v,u,v+3,u,v+1.19,u+h*.6,v+2.55+sway*.56,u+h,v,u+h],'#cb592cbd');
    glow(c,v+w*.5,u+h*.4,22,'#ffb33d',.53);
    c.restore();
  }
  if(t>454){
    for(const [a,h] of [[-6,-147],[-11,-96],[-15,-54],[19,-222]]){
      const k=ease(454,466,t)*lamps;
      c.save();c.globalAlpha*=k;
      rect(a-3,h+1,6,11,'#ffde82');
      line([a-3,h+5,a+4,h+5],'#784244',1);
      glow(c,a,h+5,17,'#ffbd51',.53);
      c.restore();
    }
  }
  // Short flashes are narrow. The return beam climbs gently seaward.
  const fire=signal(t);
  if(fire>.01) {
    const theta=t*.82;
    const n=-1200*(.76+.19*Math.cos(theta)),v=-239+124*Math.sin(theta);
    c.save();c.globalAlpha*=.26*fire;
    fill([0,-306,n,v-67,n,v+39,0,-288],wash(0,-297,n,v,'#fffbab','#ffca5e52','#ffe48900'));
    c.restore();
  }
  c.restore();
}
