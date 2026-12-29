import type {Person} from './figure';
import {ease,reach} from '../../../scenery/direction';
import {Brush,crop} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {cord,slab,spray,wall} from '../descent/stone';
import {bloom} from '../fire';
import {ink,mix,Pen} from './brush';
import {lancet,mullions,pavement,sheaf,threeEars,timber} from './materials';
import {actor,aim,blink,blocking,lens} from './stage';
import {redTown} from './vista';

function shop(p:Pen):void {
  const c=p.ctx;
  c.save();c.beginPath();c.rect(-96,-59,760,884);c.clip();
  wall(p,-116,-81,823,956,74,.113);
  p.end();
  timber(p,[391,375],[672,375],57,.21);
  timber(p,[441,391],[441,790],43,.22);
  timber(p,[648,14],[648,829],49,.44);
  for(let i=0;i<7;i++) {
    const x=475+23*i;
    timber(p,[x,405],[x,774],23,.27,false);
  }
  timber(p,[464,436],[624,436],27,.41);
  timber(p,[463,745],[624,745],28,.41);
  timber(p,[614,447],[477,731],27,.31);
  p.oval(604,604,17,20,'#342023',ink,3);
  p.oval(604,607,12,12,'#2f1822','#edab5c',3);
  p.oval(604,599,5,6,'#fbcc74',ink,1.5);
  slab(p,[406,767,672,767,696,796,381,796],.33,.99);
  slab(p,[382,796,696,796,715,826,367,826],.22,.97);
  // The window is cut out of the masonry. The people in the shop are
  // animated behind the same shell as the gilded, stationary leadwork.
  p.begin(250,172); c.scale(1.63,1.22);
  c.save();c.globalCompositeOperation='destination-out';p.shape(lancet,'#000');c.restore();
  mullions(p,.64);
  p.end();
  p.stroke('M50 623V337Q49 198 241 130M447 616V340Q446 220 257 131',ink,12.23);
  p.stroke('M50 623V337Q49 198 241 130M447 616V340Q446 220 257 131','#a15d3d',2.78);
  timber(p,[-105,64],[692,64],71,.38);
  timber(p,[654,54],[521,354],40,.34);
  timber(p,[29,55],[29,807],55,.21);
  timber(p,[391,82],[455,374],26,.34);
  p.fill([-108,-79,631,-80,700,17,-98,25],'#1e1018',ink,8);
  for(let i=-1;i<10;i++) {
    const x=i*72;
    p.fill([x,-48,x+76,-48,x+65,21,x+4,28,x-21,11],'#3d1f23',ink,3.11);
    p.line([x+4,21,x+58,17,x+67,-29],'#d98046',1.75);
    p.hatch(x,-29,63,46,37);
  }
  p.stroke('M659 128H866L888 104Q910 79 891 71Q871 62 874 83Q879 94 890 86M666 280Q728 105 853 128',ink,15);
  p.stroke('M659 128H866L888 104Q910 79 891 71Q871 62 874 83Q879 94 890 86M666 280Q728 105 853 128','#bc7944',3);
  p.stroke('M667 130Q736 120 705 193Q745 144 721 128M667 208Q677 170 708 165',ink,8);
  p.stroke('M667 130Q736 120 705 193Q745 144 721 128M667 208Q677 170 708 165','#d68c51',1.76);
  sheaf(p,61,850,.94,.04,.63);
  sheaf(p,440,817,.61,-.4,.67);
  for (const [x,y,s,a] of [[86,0,1.17,.3],[571,8,1.44,.91],[636,16,.91,-.23],[400,35,.87,1.13]]) {
    spray(p,x,y,s,a,true);
  }
}

function market(ctx:Brush):void {
  const p=new Pen(ctx,72212);
  // Opaque mortar behind the independently chipped outlines. The broad
  // sky gap remains transparent for the camera's second depth plane.
  ctx.fillStyle='#180e17';
  ctx.fillRect(-96,-59,756,924);
  ctx.fillRect(-96,662,1821,423);
  pavement(p,[1291,514],661,1082,.28);
  for(let j=0;j<3;j++) {
    const y=601+j*39;
    for(let x=498;x<1768;) {
      const w=p.rnd(39,107);
      slab(p,[x,y,x+w,y,x+w,y+39,x,y+39],.23-j*.07,.79);
      x+=w;
    }
  }
  for(let x=525;x<1767;x+=87) {
    slab(p,[x,584,x+87,584,x+93,603,x-7,603],.51,.75);
    slab(p,[x-4,602,x+90,602,x+85,615,x+1,615],.26,.68);
    if(x%2) {
      slab(p,[x+6,555,x+33,555,x+39,587,x,587],.36,.54);
      p.fill([x-2,557,x+18,531,x+37,556],
        p.grad(x,540,x+34,540,'#96523b','#3e1f26'),ink,1.84);
      p.line([x,555,x+18,532],'#ffbe6a',1.61);
    }
  }
  p.fill([1100,729,1207,575,1269,550,1392,569,1454,740],
    p.grad(1140,628,1365,660,'#391e23','#9a5437','#512729'),ink,3.2);
  for(let i=0;i<6;i++) {
    const y=574+6*i+3.1*i*i;
    slab(p,[1206-14*i,y,1389+9*i,y,1402+8*i,y+10+6*i,1192-14*i,y+9+6*i],.39,.69);
  }
  for(const [x,h] of [[1165,109],[1410,137]]) {
    for(let i=0;i<4;i++) {
      const y=695-i*h*.36;
      slab(p,[x-27,y-h*.36,x+27,y-h*.36,x+28,y,x-29,y],.26,.81);
    }
    const y=695-1.44*h;
    slab(p,[x-35,y-18,x+36,y-18,x+30,y,x-30,y],.49,.62);
    p.fill([x-31,y-19,x,y-67,x+31,y-19],p.grad(x-23,y,x+27,y,'#9a5034','#471c22'),ink,2.12);
    p.line([x-31,y-19,x,y-66,x+6,y-17],'#ef9652',1.58);
  }
  // The street climbs up the right-hand bank. The curb and the bed joints
  // share the vanishing point beneath the bell.
  for(let i=0;i<9;i++) {
    const x=583+68*i, y=914-26*i, z=1-.034*i;
    slab(p,[x,y,x+116*z,y-35*z,x+398*z,y+42*z,x+270*z,y+101*z],.21+i*.023,1.18);
    slab(p,[x,y,x+270*z,y+101*z,x+270*z,y+124*z,x,y+19*z],.09+i*.014,.81);
    p.line([x+2,y+2,x+268*z,y+102*z],'#eda767',1.96);
    p.line([x+93*z,y+31*z,x+192*z,y-12*z],'#1a0e17',2.22);
    p.line([x+183*z,y+69*z,x+279*z,y+11*z],ink,1.66);
    if(i%2) {
      slab(p,[x-7,y-66*z,x+30*z,y-63*z,x+41*z,y+4*z,x-9,y+3*z],.26,.79);
      slab(p,[x-11,y-69*z,x+9*z,y-80*z,x+50*z,y-75*z,x+33*z,y-60*z],.43,.72);
    }
  }
  shop(p);
  for(const [a,b] of [[763,264],[856,264]]) {
    cord(p,[a,127],[a,b],6.7);
    p.oval(a,132,6.7,6,ink,'#d9874b',1.26);
  }
  p.begin(802,348,.78);
  p.shape('M-117-155L-61-148Q0-184 64-148L113-154 128-94V-23L110 8Q48 4 0 31Q-47 6-115 7L-132-20V-103Z',
    p.grad(-123,-135,116,21,'#432328','#1c1119','#4f1921'),ink,7);
  p.stroke('M-110-146L-57-139Q-1-172 59-139L108-146 121-92V-28L105-1Q34-1 0 23Q-36 1-110 0L-124-24V-87Z','#dc873b',3.31);
  threeEars(p,0,-1,.92,.97);
  p.hatch(-108,-124,211,116,181,'#ffbd549e');
  p.end();
  p.fill([1512,637,1545,551,1638,409,1731,458,1756,1039,1594,1022,1514,807],'#1c111b',ink,5);
  for(let j=0;j<9;j++) {
    const y=510+64*j, x=1566-122*Math.sin(j*.41);
    for(let i=0;i<3;i++) {
      const a=x+97*i;
      slab(p,[a,y,a+103,y-18,a+137,y+69,a+23,y+85],.2,.95);
    }
  }
  for(const [x,y,s] of [[1563,550,1.08],[1487,661,.88],[1541,741,1.08]]) spray(p,x,y,s,-.13,true);
}

export const laneLayers=[
  crop(redTown,[350,-45,1348,878],1.04),
  crop(market,[-86,-38,1758,1107],1.11),
];

function window(p:Pen,t:number):void {
  const lighting=ease(47.56,48.95,t);
  const right=ease(48.07,49.48,t);
  p.begin(250,172); p.ctx.scale(1.63,1.22);
  p.shape(lancet,p.wash(0,384,'#6a2026','#4c2024','#2c1921'));
  p.clip(lancet);
  for (const [x,light] of [[-48,lighting],[48,right]]) {
    p.ctx.save();p.ctx.globalAlpha*=light;
    p.fill([x-49,0,x+49,0,x+49,389,x-49,389],
      p.wash(4,384,'#da602a','#feb942','#fff197','#ff9a34'));
    p.pool(x,262,116,167,'#fffdda','#ffce5a82','#ff992300');
    p.end();
  }
  p.end();p.end();
  p.begin(250,172);p.ctx.scale(1.63,1.22);p.clip(lancet);
  p.ctx.scale(1/1.63,1/1.22);p.ctx.translate(-250,-172);
  const wave=.5+.5*Math.sin(t*6.57);
  const greet=ease(48.36,49.71,t);
  actor(p,{role:'mother',t,x:131,y:666,height:326,bend:.087,look:-.15,smile:.88,
    warmth:.24+.63*lighting,blink:blink(t,48.68,51.4),near:aim([196+8*wave,511-40*greet],'open',-.68-.38*wave)});
  actor(p,{role:'girl',t,x:296,y:689,height:246,bend:.039,look:-.12,smile:.94,wind:.03,
    warmth:.2+.71*right,blink:blink(t,48.67,50.66,52.92),mouth:.34+.22*wave,
    near:aim([369+12*wave,556-75*greet],'open',-.66-greet*(.38+.67*wave))});
  p.ctx.fillStyle='rgba(244,115,28,'+.16*lighting+')';p.ctx.fillRect(61,154,390,540);
  p.end();p.end();
}

export function farewell(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const near=t<49.54;
  const travel=ease(49.45,54.58,t);
  const walk=reach(t,49.55,50.07,53.87,54.77);
  const pan=near?ease(47.57,49.52,t):travel;
  let x=near?mix(507,570,pan):mix(685,810,pan);
  x-=left*.35;
  const z=near?1.47-.09*pan:1.128-.103*pan;
  lens(p,x,near?506:487,z);
  p.begin(69*(1-travel),0);
  f.blit(4);p.end();
  window(p,t);
  f.blit(5);
  const warmth=ease(47.71,49.47,t);
  p.pool(253,530,315,341,'#ffcd5c12','#ff73261c','#fc521100');
  bloom(p.ctx,271,655,148,.24*warmth);
  if(near) {
    const hi=ease(47.65,48.4,t)*(1-ease(49.08,49.51,t));
    const wave=Math.sin(t*6.32);
    const child:Person={t,x:819-right*.13,y:1013,height:596,face:-1,carry:'handle',
      role:'child',wind:.67,look:.33,smile:.83,blink:blink(t,48.43),raise:.22,
      far:aim([665+37*wave*hi-right*.13,702-207*hi],'open',-.41-hi*(.9+wave*.53))};
    actor(p,child,true);
  } else {
    const x=mix(694,1227-right*.7,travel);
    const y=mix(923,722,travel);
    const height=mix(406,238,travel);
    const {wick}=actor(p,{role:'child',t,x,y,height,back:true,carry:'handle',look:.21,
      step:7.34*travel,pace:.67*walk,wind:.78,raise:.18,stride:.79},true);
    bloom(p.ctx,wick[0],wick[1]+3,69,.42);
  }
  p.end();
}

