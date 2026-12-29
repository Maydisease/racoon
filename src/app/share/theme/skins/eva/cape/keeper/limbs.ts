import {Kit,tau} from '../../tram/art';
import {Arm, Leg, Model, XY, angle, dist, rot, vec} from './motion';
import {button,keeperCuff} from './oilskin';

const {base,sun,rim,shade,dark,ink}=keeperCuff;
const skin='#ffb67d',warm='#e28a5e',shadeSkin='#a75142';

function along(b:Kit,a:XY,c:XY,length:number,body:()=>void) {
  const {ctx}=b;
  ctx.save();ctx.translate(a.x,a.y);ctx.rotate(angle(a,c)-Math.PI/2);
  ctx.scale(1,dist(a,c)/length);body();ctx.restore();
}

function boot(b:Kit,k:Leg,near:boolean,turn:number,fromBack:boolean) {
  const {ctx,fill,line,wash,oval}=b;
  ctx.save();ctx.translate(k.ankle.x,k.ankle.y);ctx.rotate(k.heel);
  // Pull ring behind the turned cuff, gusset, then the toe and rubber welt.
  const dir=fromBack?.28*(1.19-turn):near?1-turn*.91:1-turn*.52;
  const tip=36+45*dir;
  const shaft=angle(k.knee,k.ankle)-Math.PI/2-k.heel;
  const flex=Math.atan2(Math.sin(shaft),Math.cos(shaft));
  const shin=(x:number,y:number):[number,number]=>{
    const p=rot(vec(x,y),flex);return [p.x,p.y];
  };
  ctx.save();ctx.rotate(flex);
  fill('M-34-79L-48-92-45-113Q-30-124-21-105L-24-89-28-97Q-32-112-40-103L-40-99-27-82Z',
    '#6c3a30',ink,3.11);
  ctx.restore();
  const shoe=new Path2D();
  shoe.moveTo(...shin(-32,-86));
  shoe.quadraticCurveTo(...shin(-38,-51),...shin(-30,-21));
  shoe.lineTo(-36,2);shoe.lineTo(-35,22);
  shoe.quadraticCurveTo(-31,36,-24,36);
  shoe.lineTo(tip-18,34);
  shoe.quadraticCurveTo(tip+3,33,tip,20);
  shoe.quadraticCurveTo(tip-2,-2,tip-20,-3);
  shoe.quadraticCurveTo(32,-7,...shin(31,-26));
  shoe.lineTo(...shin(35,-82));
  fill(shoe,wash(-34,-46,37,-21,near?'#412436':'#241d2b',near?'#7e4939':'#54303a',
    near?'#784032':'#472738',near?'#9b593d':'#673b37'),ink,4.04);
  ctx.save();ctx.rotate(flex);
  fill('M-28-76H26L23-36 14-49 12-32Q-1-52-12-40L-16-19-21-10-27-8-25-1-32-3-28-26Z','#462535');
  ctx.restore();
  fill([-28,4,-7,-3,13,-6,tip-5,12,tip-3,24,tip-37,24,-7,18,-33,20],'#492639');
  const toe=new Path2D();
  toe.moveTo(1,11);toe.quadraticCurveTo(29,-6,tip-17,-1);
  toe.quadraticCurveTo(tip,1,tip-2,23);
  toe.quadraticCurveTo(27,22,11,17);
  fill(toe,near?'#8a4d35':'#623235');
  line([tip-36,4,tip-23,2,tip-10,6,tip-7,10],near?'#e68e51':'#a65a3e',2.89);
  const sole=new Path2D();
  sole.moveTo(-36,21);sole.lineTo(-3,24);
  sole.quadraticCurveTo(tip-18,28,tip+1,20);
  sole.lineTo(tip+1,32);sole.quadraticCurveTo(tip-4,41,tip-22,41);
  sole.lineTo(8,41);sole.lineTo(4,36);sole.lineTo(-4,36);
  sole.lineTo(-9,41);sole.lineTo(-35,41);
  fill(sole,'#211b2a',ink,2.92);
  line([-33,26,-2,29,tip-17,29,tip-1,25],near?'#b77949':'#684045',2.63);
  for(let x=-28;x<tip-8;x+=14)line([x,37,x,41],ink,2.48);
  line('M-17 2L-20 17M2-11L19-7',ink,2.26);
  if(fromBack) {
    fill('M-33-3Q-13-8 26-2L28 19Q6 24-35 17Z',near?'#542532':'#382233',ink,2.41);
    line('M-30 1Q-12-5 25 3M-20 12L6 15','#b57046',1.97);
  }
  ctx.rotate(flex);
  fill('M-37-101Q0-95 37-101L36-78Q-5-72-38-78Z',
    near?'#763234':'#532638',ink,3.61);
  line('M-34-98Q0-92 34-98M-34-79L-11-77',near?'#f29a59':'#bf7255',2.39);
  fill('M-28-98H-8L-10-65-19-59-28-67Z','#853f31',ink,2);
  oval(-18,-77,4.84,4.82,'#efb366',ink,1.89);
  line('M-15-55Q-6-37 17-49M-21-29Q-4-40 18-29M2-20L19-16',ink,2.26);
  if(fromBack){
    fill('M-8-111Q2-119 12-110L11-2-4-3Z',near?'#7c4235':'#412635',ink,2.14);
    line('M-4-106L2-108 9-105M-3-83L-2-15','#c77d47',2.07);
    oval(3,-80,4.4,4.23,'#f3bc67',ink,1.78);
  }
  if(near)line('M28-69L26-47M29-32L25-24 30-16M-33-97L-32-83','#d18a57',2.25);
  ctx.restore();
}

/** One contour across the bend avoids an articulated-doll seam at the
 * knee. The inner crease shortens as the back of the leg folds together. */
export function leg(b:Kit,k:Leg,near:boolean,m:Model) {
  const {fill,line,wash,mask}=b;
  const color=near?skin:warm;
  const upper=angle(k.hip,k.knee)-Math.PI/2;
  const lower=angle(k.knee,k.ankle)-Math.PI/2;
  const bend=(lower-upper+tau)%tau;
  const fromKnee=(s:number)=>(x:number,y:number):[number,number]=>{
    const p=rot(vec(x,y),s);
    return [k.knee.x+p.x,k.knee.y+p.y];
  };
  const thigh=fromKnee(upper),calf=fromKnee(lower),front=fromKnee(upper+.5*bend);
  const d=dist(k.hip,k.knee),fold=Math.min(88,21*Math.tan(.5*bend));
  const outline=new Path2D();
  outline.moveTo(...thigh(-34,-d));
  outline.quadraticCurveTo(...thigh(-1,-d-26),...thigh(34,-d));
  outline.bezierCurveTo(...thigh(47,-d*.74),...thigh(21,-77),...thigh(25,-27));
  outline.quadraticCurveTo(...thigh(26,-9),...thigh(24,0));
  outline.arc(k.knee.x,k.knee.y,24,upper,upper+bend);
  outline.quadraticCurveTo(...calf(25,28),...calf(22,45));
  outline.lineTo(...calf(16,147));outline.lineTo(...calf(-17,147));
  outline.quadraticCurveTo(...calf(-28,87+.37*fold),...calf(-27,16+fold));
  outline.quadraticCurveTo(...calf(-20,fold),...thigh(-23,-15-fold));
  outline.bezierCurveTo(...thigh(-28,-94),...thigh(-49,-d*.72),...thigh(-34,-d));
  fill(outline,wash(...front(-34,-3),...front(26,1),shadeSkin,color,color,
    near?'#ffcd94':'#f39c6c'),ink,3.51);
  mask(outline,()=>{
    const under=new Path2D();
    under.moveTo(...thigh(-55,-d-5));under.lineTo(...thigh(54,-d));
    under.lineTo(...thigh(39,-d*.45));
    under.quadraticCurveTo(...thigh(11,-61),...thigh(-2,-36));
    under.lineTo(...thigh(1,-50));under.lineTo(...thigh(-23,-28));
    under.lineTo(...thigh(-58,-7));
    fill(under,near?'#a649408e':'#72243993');
    fill([...thigh(-23,-34),...thigh(-7,-13),...front(6,-6),...front(-9,1),
      ...calf(-4,31),...calf(-33,57),...calf(-34,24)],near?'#d97352':'#ae5443');
    line([...front(7,-6),...front(14,-8),...front(17,-7)],near?'#c4604b':'#a0443c',2.14);
    line([...calf(-17,9),...calf(-16,17),...calf(-9,22)],shadeSkin,1.99);
    line([...front(20,-11),...front(22,-3),...front(21,4)],near?'#fff3b3':'#e39565',2.58);
  });
  along(b,k.knee,k.ankle,199,()=>{
    fill('M-28 40Q-11 46 25 37L22 54 24 61 21 74 18 106 20 121 18 138 21 151-19 151-23 127-20 118-26 93-27 71-31 60Z',
      near?'#fff0d7':'#b69a99',ink,3);
    fill('M-27 43L-12 47-17 57-9 96 11 92 17 116-15 126-24 89-25 63-29 59Z',
      near?'#c39a94':'#8b7384');
    line('M-27 54Q1 60 23 50M-17 70L-9 72M-17 81L-13 82M13 64L11 81',
      '#846873',1.73);
    line('M-22 43Q-1 47 22 41M16 54L15 69',near?'#fffadd':'#ffd6b1',2.36);
  });
  boot(b,k,near,m.bodyTurn,m.back);
}

export function skirt(b:Kit,m:Model) {
  const {ctx,fill,line}=b;
  const w=m.wind+.58*m.motion;
  const d=Math.sin(m.phase*tau)*m.motion;
  const back=-124-37*w;
  ctx.save();ctx.translate(m.hip.x,m.hip.y);
  fill([-83,-21,91,-18,108,48,119,131+d*9,81,139,59,137,29,152,-16,144,-61,148,
    -78,136,back,134-26*w,-102,51], '#252438',ink,3.77);
  for(let j=0;j<5;j++){
    const x=-78+j*37,v=114+(j%3)*9-4*d;
    fill([x-10,17,x+11,v,x-9,v+6,x-14,38],j%2?'#403754':'#151729');
    line([x-9,v+1,x+11,v-2],'#755855',1.81);
  }
  ctx.restore();
}

const shoulderPiece='M-47-3Q-29-46 14-39Q51-33 52 7L46 48 53 75 48 80 47 103 53 144 43 167Q22 193-15 187Q-47 178-46 153L-43 131-47 122-41 112-45 79-40 57-49 43Z';
const lowerPiece='M-39-14Q-21-38 9-33L27-29 43-13 44 14 37 29 44 49 37 63 34 89 36 112 31 130 22 143-27 142-36 119-31 108-42 94-36 77-43 50-38 39-45 23Z';

function upper(b:Kit,a:Arm,near:boolean) {
  const {fill,line,wash}=b;
  along(b,a.shoulder,a.elbow,161,()=>{
    fill(shoulderPiece,near?wash(-48,11,41,67,shade,base,sun,base):wash(-47,7,46,88,dark,shade,'#e28822'));
    fill('M-43 7Q-16-19 21-9L11-2-7 2-17 18-12 4-36 26-34 58-14 43-31 71-23 91-15 72-9 101-26 110-31 124-12 114 14 91 5 106-13 122-15 139-36 163-45 154-38 126-44 112-41 77-43 63-41 57Z',
      near?'#cc661c':'#873230');
    fill('M-20 156L7 129 11 141 29 113 24 137 42 121 47 144 34 166Z',
      near?'#da791a':'#95371f');
    line('M-37 57L-42 78-37 91M-34 118L-9 101-14 113M39 55L46 74 42 83M-22 142L-11 136',dark,2.29);
    line('M-19 15Q-3-18 23-15M28 23L37 48 33 68M23 82L36 76',near?rim:'#ffbb65',2.55);
    line('M-40-12Q-24-35 4-35M32-24Q50-8 46 8',near?'#fff2ad':'#ec9e36',3.78);
  });
}

/** The oilcloth gathers at the two ends of the fastening tab. The tab
 * wraps in opposite directions on the two wrists. */
function cuff(b:Kit,near:boolean) {
  const {ctx,fill,line,wash,oval}=b;
  const glint=near?'#fff1ad':'#ffc05c',gold=near?'#f3a02a':'#c8561d';
  const ochre=near?'#c5631d':'#8c3426',fold=near?'#984127':'#632631';
  fill('M-36 99Q-9 91 35 104L38 114Q29 109-4 107L-35 120Z',fold+'99');
  const rimCut='M-36 102C-17 94 18 100 34 104Q38 105 37 112L34 122Q35 135 30 139Q21 146-4 146Q-29 144-32 138L-36 129-35 121-38 111Z';
  fill(rimCut,wash(-37,114,34,122,ochre,near?sun:base,near?base:shade,fold),ink,1.92);
  b.mask(rimCut,()=>{
    fill('M-37 105L-18 98 14 101-5 104-25 105-37 113Z',glint);
    fill('M-39 120Q-5 130 26 126L37 119 37 144-32 144Z',fold);
    fill('M-34 125Q-8 120 13 126L30 122 30 138Q14 139-8 135L-32 138Z',gold);
    fill('M-32 123L-31 112-19 110-26 115-20 122-25 126-29 130Z',ochre);
    fill('M19 104L29 110 22 115 35 114 28 123 32 129 38 126 37 106Z',ochre);
    line('M-35 106Q-15 98 16 104M24 105L33 107M-31 129Q-2 124 21 130',dark,1.2);
    for(let i=-31;i<27;i+=4.26){
      const y=104.36+.044*i+.0033*i*i;
      line([i,y,i+1.83,y+.12+.012*i],fold,.71);
    }
    line('M-32 106Q-23 102-12 103M12 104L23 106 29 109M-23 130L-11 129',glint,1.04);
    // Shadows curl into the socket, while the stiffened tip stays proud.
    ctx.save();if(!near)ctx.scale(-1,1);
    fill('M-37 108Q-14 105 1 108L11 109 20 120 9 130 1 129-12 127-29 129-33 127Z',fold+'bb');
    fill('M-37 108Q-26 104-12 105L-3 107Q6 108 9 107L17 116Q18 118 15 120L10 126Q2 125-6 124Q-19 122-34 126Z',
      wash(-34,121,12,110,ochre,gold,near?sun:gold,gold),fold,1.25);
    fill('M-32 109L-19 107-10 112-21 110-26 114-22 116-29 115-33 112ZM-14 119L-3 117 7 121 12 121 9 125-6 123-18 123-28 124Z',
      ochre+'cf');
    fill('M-26 108L-15 106-3 110-9 111-14 109ZM1 110L7 109 14 116 7 113 2 114Z',glint+'c5');
    line('M-32 109Q-22 105-15 107M1 110L8 110 13 116M-25 123L-11 122',glint,1.06);
    line('M-30 118L-26 114M-31 121L-25 116M2 122L9 123 14 117',fold,.76);
    line('M-19 110L-13 113M-16 119L-10 117M2 115L7 115',ochre,.81);
    ctx.restore();
    line('M-34 127L-31 135-26 138M28 137L31 128',glint,1.36);
  });
  const x=near?-5.34:4.84;
  oval(x+.64,117.33,9.31,8.07,fold+'8a');
  button(b,x,115.66,7.06);
  oval(.73,138.86,27.46,7.74,near?'#7b2b36':'#4b2536',ink,1.47);
  line('M-24 141Q-19 145-4 145.6M16 144.4Q21 144 25 141',near?'#ffe08a':'#d46b31',1.11);
  line('M-20 136Q-10 132 11 134L21 136',ink,1.98);
}

function lower(b:Kit,a:Arm,near:boolean) {
  const {ctx,fill,line,wash}=b;
  along(b,a.elbow,a.wrist,144,()=>{
    fill(lowerPiece,near?wash(-41,22,36,71,shade,base,sun,base):wash(-34,23,29,83,dark,shade,'#e28623'));
    fill('M-35-1L-12-9 12-19-8 6-22 3-9 18-28 11-22 49 0 29-26 66-13 65-26 84 4 89 29 80 2 102-18 108-28 120-34 106-38 94-30 81-39 57-33 36-41 23Z',
      near?'#c46016':'#8f3329');
    fill('M24 8L36 1 39 15 28 31 37 46 21 65 25 51 13 67 15 41Z',
      near?'#ffd552':'#e88629');
    line('M-36 22L-22 31-27 18-15 29M-34 56L-21 72-1 64M-24 91L-14 86 6 84M35 16L26 28M18 63L32 56',dark,2.21);
    line('M28-15L36-9 38 5M36 37L39 49 31 56M-11 14L-1 17 14 5',near?rim:'#ed9743',3.37);
    line('M-35-17Q-28-26-11-29L-16-22 5-26M30-23L41-11 42 3',dark,2.43);
  });
  // The cuff keeps its thickness even when the thrown arm points towards
  // the camera and the projected distance from elbow to wrist contracts.
  ctx.save();ctx.translate(a.wrist.x,a.wrist.y);
  ctx.rotate(angle(a.elbow,a.wrist)-Math.PI/2);
  ctx.scale(1,Math.max(.78,dist(a.elbow,a.wrist)/144));
  ctx.translate(0,-144);
  cuff(b,near);
  ctx.restore();
}

export function sleeve(b:Kit,a:Arm,near:boolean) {
  // A common ink silhouette leaves the elbow folds free of a black hinge.
  along(b,a.shoulder,a.elbow,161,()=>b.line(shoulderPiece,ink,4.19));
  along(b,a.elbow,a.wrist,144,()=>b.line(lowerPiece,ink,3.95));
  upper(b,a,near);
  lower(b,a,near);
}

export {hand} from './grip';
