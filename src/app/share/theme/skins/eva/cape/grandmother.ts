import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {Brush,Kit,ReelFrame,ease,fract,glow,kit,mix,reach} from '../tram/art';
import {pinch} from '../post/portrait';
import {paperPlane} from '../letter';
import {coast,windfarm} from './coast';
import {flock} from './flock';
import {cat,curtains} from './sill';

const edge='#291930',shade='#74303a',cream='#fff1b3',skin='#ffbf7e',hair='#59445c';
const cloth='#17394b',silk='#38625f';

function silver(b:Kit,t:number,wind:number) {
  const {line,fill,oval,wash,mask,rand}=b;
  const bun='M-61-144C-88-221-177-198-169-133Q-197-64-118-56L-89-65Z';
  fill(bun,wash(-136,-203,-156,-60,'#ffdf98','#af8180','#4a3450','#271f36'),edge,3.13);
  mask(bun,()=>{
    for(let i=0;i<29;i++){
      const u=rand(),p=new Path2D();
      p.moveTo(-121-u*66,-168);p.bezierCurveTo(-141-u*27,-112,-124-u*12,-68,-88,-79);
      line(p,i%3?'#30223c':'#e39869',.58+2*rand());
    }
  });
  line('M-161-107C-196-128-144-206-124-186M-153-94Q-124-56-101-91','#f7a066',2.46);
  line([-149,-196,-85,-64],edge,7.84);
  line([-146,-194,-86,-69],cream,2.54);
  oval(-150,-195,7.25,7.63,'#e45924',edge,2.16);
  oval(-147,-198,2.76,2.85,cream);
  const cap='M-87-12Q-93-53-111-79C-121-142-100-199-56-227C3-262 91-236 117-194Q123-172 107-153Q76-145 42-163L12-111Q-11-98-12-52L-44-81-52-27Z';
  fill(cap,wash(-11,-234,-53,-46,'#ffe898','#b78a8d','#67526d','#44324e','#241c37'),edge,3.56);
  mask(cap,()=>{
    for(let i=0;i<48;i++){
      const p=new Path2D();
      const v=rand();
      p.moveTo(-117,-73-v*62);
      p.bezierCurveTo(-51+41*v,-166-v*89,39+49*v,-112-v*127,124,-161-v*50);
      line(p,i%3===0?'#55425fd4':i%2?'#ffbd807f':'#fff5c46c',.62+rand()*2.04);
    }
  });
  fill('M-105-83Q-91-118-91-157Q-87-128-79-112L-61-162-67-109-48-124-59-93-40-108-54-70-83-13Z','#322539');
  line('M-108-152Q-91-201-58-216C9-256 87-225 111-195Q119-186 116-176',cream,4.69);
  line('M-111-139Q-41-176 1-215M-49-135Q-27-188 47-216M-100-111Q-17-138 60-204M-21-159Q6-188 77-221','#ffcf97',1.46);
  for(let i=0;i<7;i++){
    const p=new Path2D(),x=i*8;
    const a=wind*18*Math.sin(2.63*t+i*1.12);
    p.moveTo(23+x,-193+i*3);
    p.bezierCurveTo(69+x,-164,137-x,-201,127+a,-145+a*.41);
    line(p,i%2?hair:'#ffd895',1.51+(i%3)*.53);
  }
}
/** A pair of old wire spectacles. The glint stays on the outer lens,
 * passing over the eye only when she lowers her head. */
function face(b:Kit,t:number,s:number,tilt:number,wind:number) {
  const {ctx,line,fill,oval,wash}=b;
  const smile=ease(3.26,4.31,s);
  const closed=Math.max(blink(s,.38,1.48,2.58),reach(s,4.09,4.37,4.97,5.43));
  ctx.save();ctx.rotate(tilt);
  const outline='M-79-22Q-54-110-48-169L-4-208 83-203Q117-184 116-135L111-112Q118-88 129-81L149-67Q155-60 130-56L129-39 133-30 126-26 129-17 123-8Q130 14 113 20L73 18 52 26 29 52-17 65-72 19Z';
  fill(outline,wash(28,-150,33,34,'#ffc88d','#f7a367','#ea965e','#c65744'),edge,3.19);
  fill('M-66-37L-29-170 84-184 114-141 65-130 31-86 13-27 60 3 32-1 81 17 43 41-21 67Z','#b75d51');
  fill('M117-101L128-78 147-66Q121-67 116-53L106-65Z','#ffd188');
  line('M119-57L124-59M91-61Q110-54 113-33M79-49Q101-43 103-27M87-6Q101 4 116 0M64-28L69-24',shade,1.43);
  line('M115-138L114-110Q119-86 129-82L145-68M130-54L130-39M126-10Q131 14 115 16',cream,2.82);
  silver(b,t,wind);
  fill('M-10-94C-27-120-52-95-41-70Q-36-62-30-51Q-25-33-15-34L1-49',
    '#de8159',edge,2.47);
  line('M-13-73Q-16-97-34-90L-34-74-28-79-21-61-26-55-17-51',shade,2.79);
  oval(-20,-38,5.71,6.77,'#ffc347',shade,1.93);
  line('M43-123Q61-139 92-121L99-116Q72-123 46-117',edge,3.26);
  line('M49-125Q64-132 88-122M66-140L95-136','#dbc29b',2.49);
  const u=ease(.28,1.88,s)-ease(2.22,3.63,s);
  ctx.save();ctx.translate(82,-98);ctx.scale(1,.05+.95*(1-closed));
  fill('M-17-3Q-8-11 12-7L14 2Q7 12-16 2','#fff3c9');
  oval(3+5*u,0,6.9,9.23,'#5c3437',edge,2.27);
  oval(4+5*u,0,3.21,6.03,edge);oval(5+5*u,-4,1.99,2.12,'#fffcc7');
  ctx.restore();
  const lid=new Path2D();
  lid.moveTo(58,-98);lid.quadraticCurveTo(78,-116+24*closed,97,-104+8*closed);
  line(lid,edge,3.61);
  line('M60-93Q68-80 90-85M67-80L84-76M60-100L48-106M56-96L47-92M93-45Q109-39 109-28',shade,1.43);
  const mouth=new Path2D();
  mouth.moveTo(99,-27-6*smile);mouth.quadraticCurveTo(113,-23+3*smile,128,-27);
  line(mouth,'#672439',2.43);
  line('M116-18L123-19M126-38L130-37','#ffd88d',1.76);
  line([-32,-102,-19,-104,67,-86],edge,3.7);
  line([-32,-103,67,-87],cream,1.36);
  ctx.save();ctx.translate(98,-78);ctx.rotate(.18);
  oval(0,0,29,24,'#fad6ad2b',edge,3.51);
  oval(.4,.8,27.7,23.3,'#ffd1710c','#ffcc74',1.83);
  line([26,-10,30,-15,33,-14],edge,2.21);
  const glowX=8-28*tilt;
  line([glowX+6,-21,glowX-8,19],'#fffed181',3.84);
  line([glowX+11,-17,glowX+3,6],'#fffadc76',1.43);
  ctx.restore();
  ctx.restore();
}

function brocade(b:Kit,path:string) {
  const {line,fill,oval,rand,mask,wash}=b;
  fill(path,wash(-55,34,59,434,'#557068',silk,cloth,'#15283d'),edge,3.62);
  mask(path,()=>{
    for(let i=0;i<57;i++) {
      const x=rand()*344-173,y=rand()*407+42,r=3+rand()*5;
      const a=.63*rand();
      for(let j=0;j<5;j++){
        const u=a+j*1.25664;
        oval(x+.83*r*Math.cos(u),y+.83*r*Math.sin(u),r*.49,r*.61,
          i%4?'#a8ad8289':'#feb464b9');
      }
      line([x,y,x+7,y+7,x+8,y+21],'#7c987acc',1.25);
    }
  });
}
function robe(b:Kit) {
  const {line,fill,wash}=b;
  fill('M-71-39L-18-35 71 5 42 72 109 119 32 173-146 93Z',
    wash(-8,1,63,112,'#a54943','#f38c59','#ffcd8a'),edge,3.61);
  line('M-13-11Q-4 29 19 36M0 12Q11 25 34 26M49 30L37 56',shade,1.87);
  brocade(b,'M-427 758L-303 296Q-291 149-235 89L-116 23-58 57 63 72 163 196 199 581Z');
  fill('M-103 9L-39 36 74 69 144 176 109 188Q65 123-74 102L-163 67Z','#e39972',edge,3.03);
  fill('M-98 14Q-12 67 65 65L82 86Q19 91-91 45Z','#fff3c5',edge,1.67);
  line('M-158 70Q-73 81 34 149L65 162M106 165L132 228 126 311M-161 88Q-63 123-64 208M-185 107L-159 166',edge,2.83);
  line('M76 79L129 156 152 193 174 233',cream,3.17);
}

function embrace(b:Kit,x:number,y:number,tilt:number) {
  const {ctx,fill,line,oval,wash}=b;
  const ex=66+(x-188)*.54,ey=Math.max(y+64,293);
  const d=Math.hypot(x-ex,y-ey);
  ctx.save();ctx.translate(ex,ey);ctx.rotate(Math.atan2(y-ey,x-ex));
  fill([-37,-29,.33*d,-41,d-47,-22,d+7,-16,d+13,15,d-42,24,.33*d,46,-38,34],
    wash(0,-33,0,37,skin,'#e5865c','#a84943'),edge,3.02);
  line([2,-29,d*.51,-31,d-27,-18],cream,2.71);
  line([d-46,7,d-19,11,d-5,7],shade,1.47);
  brocade(b,'M-77-54L-11-56 37-69 96-57 114-48 119 51 69 59 46 74-36 68-87 29Z');
  line([97,-51,104,49],'#e59c6b',6.41);
  line([83,-55,92,51],'#ffdb97',1.77);
  ctx.restore();
  const x0=-82,y0=147;
  const l=Math.hypot(ex-x0,ey-y0);
  ctx.save();ctx.translate(x0,y0);ctx.rotate(Math.atan2(ey-y0,ex-x0));
  fill([-49,-7,1,-57,l*.74,-51,l+33,-31,l+49,17,l+22,69,l-47,78,-1,88,-61,39],
    wash(-24,-54,-3,87,'#3b6b67','#28535b','#17283f'),edge,3.53);
  line([-47,-9,0,-52,l*.61,-49,l+5,-35],'#bf9a5e',2.27);
  line([l-55,69,l-17,36,l-3,-13],edge,2.79);
  for(let i=0;i<7;i++) {
    const x=21+i*18,y=22*Math.sin(i*1.36);
    for(let j=0;j<5;j++){
      const a=j*1.256;
      oval(x+6*Math.sin(a),y+6*Math.cos(a),3.24,3.43,i%2?'#babe9296':'#d0996899');
    }
    line([x,y+6,x+8,y+11,x+14,y+23],'#89a786aa',1.57);
  }
  ctx.restore();
  ctx.save();ctx.translate(x,y);ctx.rotate(tilt);
  oval(6,-9,26,27,'#eb995f',edge,2.38);
  ctx.restore();
}

export function windowLight(c:Brush,f:ReelFrame,s:number,layer:number) {
  const t=f.seconds,p=travel(s,0,5.74,.29);
  const air=reach(s,1.4,2.24,2.37,3.52);
  const {path,sun}=coast(c,f,606-38*p,-94-89*p,2363);
  windfarm(c,f,606-38*p,1133-66*p,.33);
  flock(c,f.time,1250,423,.98,'behind');
  glow(c,path,sun,227,'#ffda5b',.31);
  c.save();aim(c,740,531,730+108*p,528+14*p,1.06+.124*p);
  f.blit(layer);
  curtains(c,t,air);
  cat(c,t,s,1182-31*p);
  const z=f.panel?1.02:1.374;
  const target=sight(f,358,'left',f.panel?163:271);
  const ax=(target-730-108*p)/(1.06+.124*p)+740-(f.panel?102:27);
  const ay=491+7*Math.sin(t*1.87)-12*air;
  c.save();c.translate(ax,ay);c.scale(z,z);
  const angle=.17-.345*ease(.33,1.19,s)+.394*ease(2.31,3.51,s)+.078*ease(4.02,4.83,s);
  const b=kit(c,37294);
  robe(b);
  face(b,t,s,angle,air+.16);
  const [hx,hy]=track(s,[[0,144,243],[.92,186,193],[1.84,244,139],[2.43,278,56],
    [2.77,242,93],[3.7,188,146],[4.61,164,148],[5.74,157,152]]);
  const r=-.2+.21*Math.sin(2.41*s)-.088*ease(2.51,4.12,s);
  embrace(b,hx,hy,r);
  const open=reach(s,.43,1.91,2.27,2.53);
  if(open>0){
    c.save();c.translate(hx+13,hy-21);c.rotate(r);
    for(let j=0;j<4;j++){
      const reach=(44-j*6)*open;
      c.save();c.translate(-12+8*j,-1+2*j);
      c.rotate(-.21+j*.33-.42*(1-open));
      const v=-reach-7;
      b.rounded(-5,v,11,15-v,5,j%2?'#e99568':'#f7ad73',edge,1.85);
      b.line([-4,v+8,1,v+7],shade,1.4);
      b.line([-4,v+6,-3,v+3,1,v+2],cream,1.83);
      c.restore();
    }
    c.restore();
  }
  const dz=f.panel?1.41:1;
  const [offX,offY]=track(s,[[-.19,1009,-273],[.82,637,-269],[1.69,349,-177],[2.06,187,-100],[2.43,0,0]]);
  const bank=-.71+.34*Math.sin(s*3.3)+.13*ease(2.43,4.64,s);
  const yaw=.34*Math.sin(2.41*s);
  const dx=hx+37+dz*offX,dy=hy-26+offY;
  const w=63+125*ease(.13,2.52,s);
  c.save();c.translate(dx,dy);c.scale(-1,1);
  paperPlane(c,0,0,w,-.33+.23*ease(2.11,3.54,s)+.14*Math.sin(s*3.19),bank,yaw,true,0);
  c.restore();
  pinch(c,[hx,hy],1.02,r);
  if(s>2.88){
    const k=ease(2.88,4.71,s);
    const x=54-13*k,y=-48+51*k;
    glow(c,x,y,11,'#ffda95',.25*k);
  }
  c.restore();
  c.restore();
}
