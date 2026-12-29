import {Brush,Kit,glow,kit,mix} from '../tram/art';

const back='#093653',blue='#105071',rim='#a0e5df';
const belly='#619da8';
const ink='#092c49';
interface Ray {
  x:number;
  y:number;
  z:number;
  /** Delay of the muscle wave travelling from shoulder to wing tip. */
  phase:number;
  roll?:number;
  turn?:number;
  passenger?:(b:Brush)=>void;
}

function wing(b:Kit,a:Ray,near:boolean) {
  const {fill,wash,line,mask,rand}=b;
  const {phase,turn=0}=a;
  const beat=(s:number)=>Math.sin(phase-s);
  const u=beat(.24),curl=beat(1.14),tip=beat(1.78);
  // The wing is wide and flat. The root is part of the chest and only
  // the thin outside margin curls back, one beat later than the root.
  const dx=near?96-15*curl+29*turn:-144+23*curl-12*turn;
  const dy=near?92+28*tip+22*turn:-44+29*tip-41*turn;
  const v=near?1:-1;
  const lead=new Path2D(),trailing=new Path2D();
  if(near) {
    lead.moveTo(88,-6);
    lead.bezierCurveTo(93+22*turn,25+11*u,124-18*curl+27*turn,46+35*curl,dx,dy);
    trailing.moveTo(dx,dy);
    trailing.bezierCurveTo(dx-5-8*curl,dy-19,26-10*curl,26+21*curl,-27,32+5*u);
    trailing.quadraticCurveTo(-49,35,-54,27);
  } else {
    lead.moveTo(71,-24);
    lead.bezierCurveTo(28,-41+16*u,-75,-97+51*curl-39*turn,dx,dy);
    trailing.moveTo(dx,dy);
    trailing.bezierCurveTo(dx+22,dy-14,-72,-33+23*u,-54,25);
    trailing.quadraticCurveTo(-53,29,-41,32);
  }
  const fin=new Path2D(lead);
  if(near){
    fin.bezierCurveTo(dx-5-8*curl,dy-19,26-10*curl,26+21*curl,-27,32+5*u);
    fin.quadraticCurveTo(-49,35,-54,27);
  } else {
    fin.bezierCurveTo(dx+22,dy-14,-72,-33+23*u,-54,25);
    fin.quadraticCurveTo(-53,29,-41,32);
  }
  const edge='#32748b';
  fill(fin,wash(-12,7,dx,dy,near?edge:blue,'#174f70',back,tip*v<0?'#0e526f':'#176682'));
  mask(fin,()=>{
    // Cartilaginous rays fan out from the base of the pectoral fin.
    for(let j=0;j<18;j++){
      const f=j/18;
      const r=new Path2D();
      const w=near?mix(-44,83,f):mix(-43,67,f);
      const x=near?dx-42+63*f:dx+42*f;
      const y=dy+(near?6:-5)-Math.sin(4*f)*16;
      r.moveTo(w,19-39*f);
      r.quadraticCurveTo(.72*w+.31*dx,dy*.41+31*curl,x,y);
      line(r,j%3?'#0d38534a':'#7cd6d524',.21+rand()*.51);
    }
    for(let j=0;j<61;j++) {
      const f=rand(),k=rand()-.5;
      const x=dx*f+62*k,y=dy*f*.87-21*k+21*curl*f;
      b.dab(x,y,.71+rand()*4.6,.41+rand()*2.73,j%3?'#327a9041':'#71c6bd36',v*2);
    }
    const glowEdge=new Path2D();
    glowEdge.addPath(lead);
    line(glowEdge,'#85d1cd50',4.36);
  });
  line(lead,ink,1.47);
  line(lead,rim,near?.44:.99);
  line(trailing,'#143e59',.97);
  const a0=near?-.56:.7;
  const fold=new Path2D();
  fold.moveTo(dx,dy);
  fold.quadraticCurveTo(dx+v*17-v*5*curl,dy-17*v,dx+v*(a0*26+8*curl),dy+v*(-27+8*curl));
  line(fold,'#40809352',.59);
}

function whip(b:Kit,a:Ray) {
  const {line,fill}=b;
  const p=a.phase;
  const xy=(i:number)=>{
    const d=i/22;
    return [-39-172*d+26*d*Math.cos(p-2*d),
      24+d*(37+17*Math.cos(1.31*p-3.57*d))-8*Math.sin(4*d)] as const;
  };
  for(let i=0;i<22;i++){
    const r=3.47*(1-i/24)**1.13;
    const [x,y]=xy(i),[u,v]=xy(i+1);
    line([x,y,u,v],ink,r+.63);
    line([x,y-.51,u,v-.51],i>3?'#9fcac4':'#27617a',r*.61);
  }
  fill('M-38 22Q-49 18-57 19Q-54 24-62 31Q-52 30-42 27ZM-33 30Q-51 38-62 32Q-48 30-45 22Z',
    blue,ink,.71);
}

function head(b:Kit,a:Ray) {
  const {fill,oval,line,mask,wash,rand,ctx}=b;
  const t=a.phase;
  const horn=Math.cos(t*.73);
  fill('M-51 21Q-27 15-6-12Q34-36 63-31Q73-31 89-27L97-15Q99-6 90 2C57 10 47 21 28 23Q-7 37-51 29Z',
    wash(59,28,31,-27,blue,belly,'#63abb2','#196682'));
  const field='M-51 27Q-37 23-30 18L-27 20-19 17-13 18-14 13-8 8-5 10Q4 11 4 3L9 0 13 2Q19 4 20-5L28-3Q30-3 32-10L45-13Q43-20 50-20L57-19Q63-30 75-29L89-26 94-9 89 1C64 9 47 19 33 19Q23 22 17 19L14 24 1 24 4 26-7 27-9 25-18 31Z';
  fill(field,wash(-7,36,77,-34,'#327586',belly,'#83c4c4','#5ca6b3'));
  mask(field,()=>{
    for(let j=0;j<34;j++) {
      const x=rand()*88-41,y=16-.41*x+rand()*14-14;
      const w=rand()**2*4.1+.47;
      b.dab(x,y,w*1.31,w,j%4?blue:'#317487',-1.42);
      if(j%3===1)oval(x-2,y+3,w*.31,w*.76,blue);
    }
    for(let i=0;i<5;i++){
      const g=new Path2D();
      const x=43+7.3*i,y=-11-.88*i;
      const pulse=1+.61*Math.sin(2.37*t-i*.44);
      g.moveTo(x,y);
      g.quadraticCurveTo(x+3-pulse,y+7.3,x+1,y+13);
      g.quadraticCurveTo(x+2+pulse,y+10,x,y);
      fill(g,'#285f74');
    }
    for(let j=0;j<4;j++) {
      const x=9+16*j,y=9-.27*x;
      line([x+1,y,x+7,y-1,x+13,y-5],'#a0d7cf73',1.1);
    }
  });
  // The mouth opens between two independently unrolling cephalic fins.
  fill('M79-22Q85-22 95-23L100-13 96-6 89-6Q92-12 79-22',back,ink,.63);
  fill('M89-19Q94-16 96-9L98-15Z','#5f9dab');
  const near=new Path2D();
  near.moveTo(77,3);near.quadraticCurveTo(91,-13,102,-10);
  near.quadraticCurveTo(108,-6+horn*3,119,-4+horn*5);
  near.quadraticCurveTo(115,2+horn*3,91,4);
  fill(near,wash(86,-7,102,4,blue,'#307990','#9dd5d0'),ink,.75);
  line([96,-5,108,-3+horn*3,117,-4+horn*5],rim,.91);
  const far=new Path2D();
  far.moveTo(76,-29);
  far.bezierCurveTo(91,-27,118,-55+horn*6,142,-61+7*horn);
  far.quadraticCurveTo(132,-54+horn*6,109,-36);
  far.quadraticCurveTo(102,-31,93,-15);
  far.lineTo(81,-20);
  fill(far,wash(100,-51,112,-24,'#8bd1d0',blue,ink),ink,.84);
  line([79,-27,101,-37,129,-56+7*horn,140,-61+7*horn],'#d2f5df',.83);
  fill('M45-29Q53-38 69-34L85-28Q90-24 85-17Q80-9 65-13L56-21Z',
    wash(69,-34,65,-9,'#d8f2db','#5fa6ac',blue));
  line('M35-33Q52-34 63-35L81-29',rim,.98);
  oval(72,-21,6.91,4.41,'#2c6b84',blue,.77);
  oval(74,-22,3.47,3.54,ink,'#0d314d',.98);
  oval(74.76,-22.6,1.17,1.04,'#f5e9b1');
  line('M65-25Q72-29 79-24M77-17Q72-15 68-18','#a4ddd9',.74);
  line('M54-30L61-31 66-28 57-27Z','#367983',1.24);
  glow(ctx,74,-24,8,'#7fe2e2',.16,.76);
}

export function manta(c:Brush,a:Ray) {
  const {x,y,z,phase,turn=0,roll=0}=a;
  const b=kit(c,118697);
  c.save();c.translate(x,y);c.rotate(roll);
  c.transform(1-.082*turn,.046*turn,-.26*turn,1+.14*turn,0,0);
  c.scale(z,z);
  whip(b,a);
  wing(b,a,false);
  // The rider is on the spine. Only the fin nearer the lens can
  // occlude his trailing foot when it curls past the shoulder.
  a.passenger?.(c);
  wing(b,a,true);
  head(b,a);
  c.restore();
}

