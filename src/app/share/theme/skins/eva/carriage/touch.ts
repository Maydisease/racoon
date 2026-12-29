import {Brush,kit,Kit,glow,ease,mix,reach,unit} from '../tram/art';
import {Point,track} from '../../../scenery/lens';
import {watchFace} from '../post/watch';

type Hand='inside'|'reflection'|'fog';

/** Finger positions refer to the middle of the knuckle, not the end of a
 * rigid cylinder. The two sides of each finger belong to the same closed
 * contour as the palm, the narrow web and the turned wrist. */
interface Digit {
  x:number;
  y:number;
  width:number;
  length:number;
  angle:number;
  bend:number;
  pressure:number;
  straight:number;
}

function fingers(spread:number,pulse:number,adult:boolean):Digit[] {
  const shape=ease(.16,.95,spread);
  const press=ease(.77,1,spread);
  // First the thumb clears the index. The middle and ring come down
  // next, the little finger trails by another fraction of a beat.
  return [
    [-39,-38,12,57,-1.11,-.865,3.26],
    [-27,-85,10.21,73,-.057,-.22,-1.49],
    [-6,-90,10.34,80,-.012,-.035,-1.38],
    [14,-86,9.47,74,.045,.143,.83],
    [31,-76,8.08,58,.081,.332,1.87],
  ].map(([x,y,r,d,curled,flat,bend],i)=>{
    const u=ease(.18+i*.049,.743+i*.064,spread);
    const pressure=i===2?press*(.58+.42*pulse):press;
    const straight=i===2?u*(.934+.066*pulse):u;
    const length=d*(1-(i===0?.19:.34)*(1-straight))+(adult?1.27:0)+(i===2?2.71*pulse:0);
    return {
      x:x+((i-2)*.91)*(shape-1),y:y+2.6*(1-shape),
      width:r*(adult?1.069:1)*(1+pressure*.034),
      angle:mix(curled,flat,u)+(adult?.018:0)+(i===2?.025*pulse:0),
      bend:bend+(1-u)*(i===0?-.7:3.12),length,pressure,straight,
    };
  });
}

function contour(path:Path2D,d:Digit,n:number) {
  const {x,y,width:r,length:l,angle,bend,pressure}=d;
  const c=Math.cos(angle),s=Math.sin(angle);
  const cap=pressure*.63;
  const pt=(u:number,v:number):Point=>[x+c*u-s*v,y+s*u+c*v];
  const at=(u:number,side:number):Point=>pt(r*side+bend*Math.sin(Math.PI*u),-l*u);
  const arc=.56*r;
  path.lineTo(...at(.07,-1));
  path.quadraticCurveTo(...at(.18,-.99),...at(.32,-.944));
  path.bezierCurveTo(...at(.36,-1.02),...at(.4,-1.01),...at(.46,-.95));
  path.quadraticCurveTo(...at(.55,-.83),...at(.633,-.895));
  path.quadraticCurveTo(...at(.682,-.929),...pt(-.788*r-cap,-l+.92*r));
  path.bezierCurveTo(...pt(-r*.786-cap,-l+.34*r),...pt(-.47*r,-l),...pt(.06*r,-l));
  path.bezierCurveTo(...pt(arc,-l),...pt(r*.79+cap,-l+.31*r),...pt(.798*r+cap,-l+.97*r));
  path.quadraticCurveTo(...at(.72,.85),...at(.654,.921));
  path.quadraticCurveTo(...at(.61,.899),...at(.57,.844));
  path.bezierCurveTo(...at(.51,.838),...at(.44,.968),...at(.4,.984));
  path.quadraticCurveTo(...at(.351,1.047),...at(.32,.977));
  path.quadraticCurveTo(...at(.2,1),...at(.076,n===0?.97:1));
}

function silhouette(f:Digit[],adult:boolean) {
  const p=new Path2D();
  if(adult) {
    p.moveTo(112,261);
    p.bezierCurveTo(39,175,-16,70,-24,5);
  } else {
    p.moveTo(-246,228);
    p.bezierCurveTo(-139,142,-49,45,-24,4);
  }
  p.quadraticCurveTo(-23,-12,-42,-26);
  contour(p,f[0],0);
  p.bezierCurveTo(-25,-36,-43,-68,-37.82,-83);
  for(let i=1;i<=4;i++) {
    contour(p,f[i],i);
    if(i<4) {
      const d=f[i],next=f[i+1];
      const x=d.x+d.width;
      p.bezierCurveTo(x+.44,d.y+1.62,next.x-next.width-1.44,next.y+1.01,next.x-next.width,next.y-2.41);
    }
  }
  p.bezierCurveTo(41,-51,35,-31,30,-19);
  p.quadraticCurveTo(21,-3,24,6);
  if(adult) {
    p.bezierCurveTo(74,84,169,116,254,179);
  } else {
    p.bezierCurveTo(-1,90,-49,204,-142,304);
  }
  p.closePath();
  return p;
}

function tip(b:Kit,d:Digit,n:number,layer:Hand) {
  const {ctx,fill,line,oval,wash,rand}=b;
  const {x,y,width:r,length:l,angle,bend,pressure,straight}=d;
  const adult=layer==='reflection';
  const thumb=n===0;
  const crease=adult?'#703a46':'#993d3c';
  const key=adult?'#ffd593':'#ffe9af';
  const shadow=adult?'#844044':'#b75447';
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  if(layer==='fog') {
    for(const [sy,cx,k] of [[-l+r*1.39,0,1],[-l*.49,bend,.68],[-l*.19,bend*.58,.52]]) {
      const v=ctx.createRadialGradient(cx,sy,.1,cx,sy,r*1.31);
      v.addColorStop(0,'#edfffea3');v.addColorStop(.63,'#dbfafa81');v.addColorStop(1,'#a9ddec00');
      ctx.save();ctx.translate(cx,sy);ctx.scale(.82*k,1.3*k);ctx.translate(-cx,-sy);
      oval(cx,sy,r*1.42,r*1.42,v);
      ctx.restore();
    }
    for(let i=0;i<11;i++) {
      const ry=-l+3.36+i*r*.141;
      const span=r*(.27+.45*Math.sin(.16+i*.267));
      const ridges=new Path2D();
      ridges.moveTo(-span,ry+rand()*.44);
      ridges.quadraticCurveTo(.72,ry-2.34,span*.8,ry+.72);
      line(ridges,i%2?'#334d6264':'#e1fffc99',.42);
    }
    ctx.restore();
    return;
  }
  // The bright plane faces the sky. A warm underside turns into a red
  // knuckle and a cool occlusion shadow in the space between fingers.
  const shade=new Path2D();
  shade.moveTo(-r,.13);
  shade.quadraticCurveTo(-r*.84+bend,-l*.44,-r*.74,-l+2);
  shade.quadraticCurveTo(.21*r,-l-3,r*.9,-l+2);
  shade.quadraticCurveTo(r*.94+bend,-l*.53,r*.99,0);
  shade.quadraticCurveTo(0,9,-r,.13);
  fill(shade,wash(-r,0,r,-.81,key+'a5',key+'23','#ac484537',shadow+'bb'));
  fill([r*.18,-l+r,r*.87,-l+4,r+bend*.65,-l*.59,r+bend,-l*.38,r+.25,1,r*.55,-4,bend+r*.56,-l*.43],shadow+'67');
  const creaseCount=thumb?1:2;
  for(let j=0;j<creaseCount;j++) {
    const u=thumb?.57:j===0?.365:.649;
    const sx=bend*Math.sin(Math.PI*u),sy=-l*u;
    const v=j===0?1.21:.76;
    const arc=new Path2D();
    arc.moveTo(sx-r*.68,sy);
    arc.quadraticCurveTo(sx-.13*r,sy+1.38*v,sx+.27*r,sy+.39);
    line(arc,crease+'be',adult?.91:.77);
    line([sx+r*.43,sy+1.13,sx+r*.68,sy+.61],crease+'b0',.69);
    line([sx-r*.41,sy+2.94,sx+.49,sy+2.67],crease+'b7',.61);
    line([sx-r*.78,sy-1.81,sx-r*.39,sy-2.77,sx+.06,sy-2.42],key,.89);
  }
  line([-r*.62,-l+4,-r*.71,-l+9,-r*.67+bend*.72,-l*.73],key,1.13);
  line([-r*.68+bend,-l*.45,-r*.71+bend*.82,-l*.32,-r*.76+bend*.53,-l*.22],key,1.19);
  if(adult) {
    oval(0,-l+1.16*r,r*.57,r*.94,wash(-r*.58,-l+3,r*.52,-l+r*1.8,'#fff2ce97','#ffd0952d'));
    line([-.38*r,-l+4,-.1*r,-l+3.1,.28*r,-l+3.7],key,1.11);
    const ridge=new Path2D();
    ridge.moveTo(-r*.72,1.76);ridge.quadraticCurveTo(0,4.02,r*.64,1.73);
    line(ridge,crease,.78);
    line([-r*.62,4.37,-1,5.18,r*.43,4.1],crease,.54);
  } else {
    // Rounded square nail beds sit on the distal joints. During the last
    // few frames of contact pressure briefly blanches their tips.
    const top=-l+3.15;
    const base=top+r*(thumb?1.14:1.35)*(.69+straight*.31);
    ctx.save();ctx.translate(0,top);
    ctx.rotate((n-2)*.048+(.04*(1-straight)));
    const nail=new Path2D();
    const h=base-top;
    nail.moveTo(-r*.51,3.9);
    nail.quadraticCurveTo(-r*.41,-.35,r*.11,0);
    nail.quadraticCurveTo(r*.56,.56,r*.55,3.91);
    nail.lineTo(r*.48,h-2.52);
    nail.quadraticCurveTo(.52*r,h,-.44,h);
    nail.quadraticCurveTo(-r*.59,h-.5,-r*.53,h-2.28);
    nail.closePath();
    fill(nail,wash(-1,0,1,h,'#ffe1ad','#ffb284','#ee946e'),crease+'cf',.59);
    line([-r*.39,3.56,-r*.24,1.83,0,1.31,r*.31,1.83],key,.79+.67*pressure);
    line([-r*.37,h-2.43,-.71,h-3.3,r*.34,h-2.47],'#ffdaa6ad',.92);
    line([r*.49,h-1.72,r*.47,h-4.23],shadow,.54);
    ctx.restore();
    if(pressure>.28) {
      ctx.save();ctx.globalAlpha*=.31*pressure;
      oval(0,-l+r*.74,.7*r,.66*r,'#ffe1ac');
      ctx.restore();
    }
    if(!thumb){
      line([-r*.47,-.55,-r*.15,-1.99,.23*r,-2.46],key+'95',.84);
      line([r*.34,1.19,r*.54,2.21],crease,.75);
    }
  }
  ctx.restore();
}

function palm(b:Kit,adult:boolean,f:Digit[]) {
  const {line,fill,oval,wash,ctx}=b;
  const crease=adult?'#703a43':'#983f36';
  const side=adult?'#803b43':'#ab4a3d';
  const edge=adult?'#ffd89a':'#ffda99';
  const under=adult?'#773541':'#cb6749';
  if(adult) {
    fill('M-30-68Q-22-63-9-68L23-63L29-53L12-39Q-4-48-27-43Z',side+'66');
    fill('M-37-42Q-14-60-7-48Q10-39 7-13Q-12-4-19-12Z',wash(-35,-36,6,-16,under,'#f39168','#ffcb8a'));
    fill('M38-65Q17-53 4-56L7-50Q20-49 8-28L20 8L37 3L36-32Z',side+'85');
    fill('M-16 9L-4 1L8-8L14-4L20-11L48 38L128 121L203 190L118 196L-14 26Z',under+'a4');
    line('M-31-63Q-12-64 14-51L26-48M-31-56Q-5-59 2-26L1-19M-5-48Q14-59 29-61M-17-6Q-8-3 5-8M-13 4Q-4 7 14 2M9-9L24-20',crease,1.03);
    line('M-10-49L-4-46M-18-54L-9-50M-27-50L-21-42M16-32L19-40M12-28L17-35M-17-12L-19-18M5-21L9-33M10-44L13-38',crease,.84);
    line('M-22-44Q-12-40-10-32M8-11Q16-14 22-21M27-20L34-40M-29-74L-16-70M-19-5L-6-3',edge,1.15);
    line('M-19 16Q-6 58 21 92M27 102L78 168M38 16L68 53',edge,2.2);
    return;
  }
  fill('M-49-20Q-31-46-35-59Q-14-58-10-40L-23-15L-28 12Z',under+'91');
  fill('M30-76Q18-45 20-31L9-14L15-8L6 8L9 21L-12 65L-105 204L-84 238L3 170L54 34L51-85Z',side+'73');
  fill('M-32-40Q-28-82-12-89L-16-69Q-5-43 5-42L0-16L-9-23L-9-34Q-27-35-32-40Z',wash(-18,-73,-15,-20,edge+'95',edge+'25'));
  fill('M-17 6Q-41 64-101 115L-186 196L-152 213L-93 131Q-41 57-13 33Z','#fff8ce73');
  // The ridges meet at the carpus rather than travelling in parallel.
  for(let i=1;i<5;i++){
    const d=f[i],u=i-2.5;
    const x=d.x,y=d.y;
    const ridge=new Path2D();
    ridge.moveTo(x-3.1,y+1.22);
    ridge.quadraticCurveTo(x*.77,y+21,u*7-2,-21-3*i);
    ridge.quadraticCurveTo(x*.74+1.72,y+13,x+2.31,y+4.21);
    fill(ridge,wash(x,y,u*7,-18,edge+'cf',edge+'33'));
    const tendon=new Path2D();
    tendon.moveTo(x+2.13,y+5.41);
    tendon.quadraticCurveTo(x*.81+2.1,y+14,u*8+2,-22-5*i);
    line(tendon,crease+'71',.69);
    oval(x-1.79,y+.1,3.22,1.62,edge+'84');
  }
  line('M-43-38Q-28-35-21-21M-38-40L-32-39M34-52Q27-34 28-29M-18-5Q-5-2 13-10M-10-9L-4-8M-19 3L-6 3M11 12L16 3',crease,.87);
  line('M-48-32L-41-29L-35-23M-35-70L-35-61M-13-4L-1-5M-19 4L-14 5M-22 10L-34 31M-53 52L-77 80M-90 94L-126 127',edge,1.67);
  line('M4 17L-4 35M-16 51L-27 71M-27 80L-39 92M-73 177L-91 212',side,1.12);
  ctx.save();ctx.translate(-24.4,57.45);ctx.rotate(.49);
  fill('M-58-9Q-21-15 48-12L53 13Q-12 7-53 17Z',wash(-27,-11,11,16,'#2e1c28','#72452f','#472630'),ink,1.85);
  line('M-50-7Q-19-11 45-9M-35 12Q-7 7 43 10','#df9b52',.93);
  for(let j=-4;j<6;j++) {
    const x=j*8.71;
    line([x,-7,x+2.79,-7],'#ffc068',.63);
    line([x,6.61,x+2.79,6.7],'#ffc068',.63);
  }
  watchFace(b,6.3,-1.38,17.88,.26);
  ctx.restore();
}

const ink='#391c2a';

function palmPrint(b:Kit) {
  const {fill,oval,line,rand}=b;
  fill('M-20-10Q-27-21-39-32Q-45-54-30-51Q-12-46-9-30L-2-14Q-8-7-20-10Z','#d1f5fe61');
  fill('M-33-71Q-32-80-14-77Q-6-80 19-77Q34-75 32-60L24-57L9-64L-11-63L-31-61Z M5-19Q14-35 22-45Q32-53 31-39L17-16Z','#ddfaff61');
  for(let i=0;i<107;i++){
    const x=rand()*56-29,y=rand()*64-74;
    if(x<15&&x>-12&&y>-55)continue;
    line([x,y,x+rand()*3.82,y-.91],i%2?'#2148573d':'#edfffc74',.5);
  }
  oval(16,-43,1.27,.82,'#f0ffff87');
  line('M-23-42Q-9-39-7-26M-16-76Q-10-72 9-74L26-69M24-39L19-25','#edffff85',.91);
}

/** A slightly larger, mature hand is seen through the glass. The young
 * man's hand shows the nails and the brass watch. When they part only
 * the patches of the palm and fingers that touched glass retain moisture. */
export function hand(c:Brush,x:number,y:number,size:number,angle:number,spread:number,layer:Hand,pulse=0) {
  const b=kit(c,6311);
  const adult=layer==='reflection';
  c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size);
  const digits=fingers(spread,pulse,adult);
  if(layer!=='fog') {
    const pressure=ease(.74,1,spread);
    // The palm yields after the fingertips. A little of the last impact
    // travels into the heel and wrist, leaving the nails on the glass.
    c.scale(1+.022*pressure,1-.009*pressure);
    c.translate(0,-1.11*pressure);
    const contact=ease(.61,.84,spread)*(1-ease(.85,1,spread));
    if(contact>.003) {
      c.save();c.globalAlpha*=contact*(adult?.43:.65);
      for(const d of digits){
        const x=d.x+Math.sin(d.angle)*d.length,y=d.y-Math.cos(d.angle)*d.length;
        b.oval(x,y+6.5,d.width*1.32,d.width*1.54,'#ffe8af43','#fff5bb7a',.66);
      }
      c.restore();
    }
  }
  if(layer==='fog') {
    palmPrint(b);
    digits.forEach((d,n)=>tip(b,d,n,layer));
  }else{
    const shape=silhouette(digits,adult);
    const shade=adult?'#813947':'#b25242';
    const high=adult?'#f7bf8a':'#ffcd8d';
    const warm=adult?'#d98965':'#f49767';
    b.fill(shape,b.wash(-36,-73,35,-10,high,warm,warm,shade));
    b.mask(shape,()=>{
      palm(b,adult,digits);
      digits.forEach((d,n)=>tip(b,d,n,layer));
    });
    b.line(shape,adult?'#322132':ink,1.94);
  }
  c.restore();
}
const contact:Point=[1184,674];
export function handBeat(c:Brush,t:number,layer:Hand) {
  const [px,py]=contact;
  if(layer==='reflection') {
    const u=ease(30.95,33.06,t),release=ease(35.27,37.36,t);
    const [x,y]=track(t,[[30.33,1492,1430],[31.89,1281,802],[32.72,px,py],[35.33,px,py],[37.51,1318,971]]);
    c.save();
    hand(c,x,y,2.91,.12-.53*(1-u)+.26*release,u-.74*ease(35.23,36.72,t),layer);
    c.restore();
  } else if(layer==='inside') {
    const u=ease(31.99,34.22,t),release=ease(37.35,39.92,t);
    const [x,y]=track(t,[[31.12,466,1613],[32.46,900,861],[33.19,1106,697],[33.88,px,py],
      [37.35,px,py],[38.26,1127,714],[39.19,944,1024],[40.04,768,1524]]);
    const light=reach(t,33.54,33.91,34.39,35.08);
    if(light>.001)glow(c,x+21,y-234,385,'#ffe196',light*.42);
    hand(c,x,y,2.65+.36*(1-u)+.26*release,.12+.51*(1-u)+.45*release,u*(1-.73*ease(37.37,39.1,t)),layer,light);
  } else {
    const life=unit(reach(t,34.1,35.33,39.29,41.13));
    if(!life)return;
    c.save();c.globalAlpha*=life*.73;
    hand(c,px,py,2.65,.12,1,layer);
    c.restore();
  }
}

