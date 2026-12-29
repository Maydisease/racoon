import {Kit,ease,fract,randomStream,tau,unit} from './art';
import {Weather,height,horizon,pigment,swell,west,width} from './cloudbanks';

/** The far shore recedes behind the rain. The familiar pair of masts and
 * cluster of towers remain in their places across all three exposures. */
export function farShore(b:Kit,weather:Weather) {
  const {ctx,fill,rect,line,wash,rand}=b;
  const dusk=weather==='dusk',rain=weather==='rain';
  const colors=dusk?['#da7166','#ac5163','#6e3d5c','#452950']:
    rain?['#87949f','#657389','#49546f','#283550']:['#90abce','#668bc1','#4767a4','#293e7a'];
  const wall=dusk?'#f7b36e':rain?'#9ba9b9':'#b8cce1';
  const lamp=dusk?'#ffd678':rain?'#ced0bd':'#f1ddcb';
  const noise=pigment(37213);
  for(let tier=0;tier<3;tier++){
    const ridge=[-3,horizon+1];
    const facets:number[]=[];
    for(let x=-3;x<width+6;x+=1.26) {
      const u=.82+.56*Math.sin(x*.0046+tier*.39)+.24*Math.cos(x*.021+tier*11);
      const land=9*noise(.0067*x,57+tier)+3*noise(x*.044,42+3*tier)+1.3*noise(x*.19,tier);
      const gap=ease(71,378,Math.abs(x-west));
      const h=Math.max(0,(10+land+u*(27-9*tier))*(.16+.84*gap)-tier*2);
      const y=horizon-h;
      ridge.push(x,y);facets.push(x,y);
    }
    ridge.push(width+3,horizon+1);
    fill(ridge,colors[tier]);
    for(let j=0;j<290;j++) {
      const i=Math.floor(rand()*(facets.length/2-26))*2;
      const x=facets[i],y=facets[i+1]+.51;
      const w=3+rand()*18;
      fill([x,y,x+w*.27,y+2,x+w,y+2+rand()*16,x+w*.24,y+3],wall+'32');
    }
  }
  ctx.save();
  rect(0,horizon-65,width,65,wash(0,horizon-65,0,horizon,wall+'00',wall+'58',wall+'ce'));
  for(const [anchor,end,max] of [[0,446,11],[473,1139,17],[1530,1744,8],[1777,1922,23],
    [421,584,26],[752,1031,39],[689,749,24]]) {
    for(let x=anchor;x<end;) {
      const h=(.21+.79*Math.sin(Math.PI*(x-anchor)/(end-anchor)))*(.14+rand()**1.78*.86)*max+1.7;
      const w=1+rand()*(.71+max*.203),y=horizon-h;
      const face=colors[h>9&&rand()>.3?3:2];
      rect(x,y,w,h,face);
      rect(x+w*.71,y,w*.26,h,wall+'9e');
      if(h>10){
        rect(x+w*.46,y-.73,w*.37,.88,face);
        if(rand()>.4)rect(x+w*.35,y-5,.63,5,face);
        for(let row=y+1;row<horizon;row+=2.29){
          if(rand()>.45)rect(x+rand()*w*.56,row,.38*w,.7,rand()>.89?lamp:wall+'96');
        }
      }
      x+=w*(.12+rand()*1.65);
    }
  }
  for(const [x,w,h] of [[772,11,39],[834,15,48],[854,9,39],[933,8,31],[977,13,28],[507,7,21],[1743,6,22]]){
    const y=horizon-h;
    rect(x,y,w,h,colors[3]);
    rect(x+w*.64,y,w*.35,h,colors[2]);
    rect(x+1,y-2,w*.64,3,colors[3]);
    for(let u=2;u<w;u+=2.73)for(let v=1;v<h;v+=3){
      rect(x+u,y+v,1.3,1.62,rand()>.92?lamp:wall+'49');
    }
  }
  for(let i=0;i<2;i++) {
    const x=837+i*6;
    line([x,horizon-46,x,horizon-59+i*3],colors[3],1.03);
    rect(x-.9,horizon-59+i*3,1.8,1.42,lamp);
  }
  // Cargo cranes and an attenuated reflection along the waterfront.
  for(const x of [256,301,335,634,1593,1622]){
    const y=horizon-16-.013*(x%200);
    line([x-4,horizon,x,y,x+5,horizon],colors[3],1.59);
    line([x-12,y+4,x+26,y+1,x,y-5,x-11,y+4],colors[3],1.08);
    line([x+22,y+1,x+22,y+7],colors[3],.57);
    rect(x-3,y-.83,6,4,colors[3]);
  }
  const fog=rain?'#8796a8':dusk?'#ff9364':'#91b4df';
  rect(0,horizon-66,width,67,wash(0,horizon-66,0,horizon,fog+'00',fog+(rain?'61':'11'),fog+(rain?'df':'86')));
  line([0,horizon-1,width,horizon-1],dusk?'#ffd994':rain?'#c0bac3':'#efcfbf',1.3);
  ctx.restore();
}

/** A square-root projection compresses wave spacing at the horizon.
 * The low ridges deflect shorter cross waves, and the broken crests decide
 * which pieces of the sun are reflected in the carmine water. The close
 * breaking wave, the train and the boats are animated above this plate. */
export function waterPaper(b:Kit,weather:Weather) {
  const {ctx}=b;
  const rain=weather==='rain',dusk=weather==='dusk';
  const noise=pigment(49268);
  const w=ctx.canvas.width, y0=Math.floor(ctx.canvas.height*horizon/height);
  const h=ctx.canvas.height-y0;
  const sheet=ctx.createImageData(w,h), col=sheet.data;
  const source=dusk?west:dayPath;
  for(let j=0,k=0;j<h;j++) {
    const y=j*swell/h;
    const d=y/swell;
    const near=Math.sqrt(d);
    const v=near*(rain?534:761);
    const low=1-ease(0,.15,d);
    const far=1-ease(0,.031,d);
    const strength=ease(0,.009,d);
    for(let i=0;i<w;i++){
      const x=i*width/w;
      const swellX=x*.00418, swellY=v*.042;
      const rise=noise(swellX,swellY);
      const roll=noise(swellX*1.6,swellY*.51+32);
      const current=noise(swellX*2.69,swellY*1.83+roll*.42);
      const q=x+(31*rise+19*roll+6*current)*near;
      const p=v+(rain?6.7:1.92)*(rise+.41*roll+.38*current+.35*Math.sin(.013*q-v*.07));
      const wave=noise(.019*q,.164*p);
      const chop=noise(.042*q+wave*.23,.36*p);
      const cross=noise(.058*q,.706*p+.19*chop);
      const grain=noise(x*.294,y*1.22+.41*cross);
      const rows=noise(q*.0035,p*.68-2.31*roll-.34*current);
      const banks=noise(q*.064+.37*chop,p*.91+.26*cross);
      const fine=noise(x*.43,y*1.24+.32*grain);
      const brush=noise(x*.146+grain*.46,p*1.58+wave*.29);
      const facet=.39*current+.67*wave+.52*chop+.58*cross+.41*brush+.31*grain;
      const wrinkle=.15*Math.sin(.041*x+.11*v)+.25*wave+.37*chop+.14*brush;
      const pitch=rise*.49+roll*.17+current*.24+wrinkle;
      const ribbon=rain?rise*.47+current*.41+chop*.08+.04*grain:
        Math.sin(v*.324+1.79*rise+.59*roll+.33*wrinkle+.23*Math.sin(x*.014));
      const lip=rain?ease(.47,.65,ribbon+.098*facet):ease(.91,.995,ribbon);
      const trough=rain?ease(.36,.61,-ribbon):ease(.64,.92,-ribbon);
      const rough=facet*(rain?22:26)+pitch*23+brush*8+grain*13+rows*11+fine*9;
      const chisel=.42*grain+.28*fine+.21*brush+.42*rows+.22*chop+.16*wave+.3*banks;
      const flood=rain?24*low+42*far:27*low+18*far;
      const shade=trough*(rain?25:13);
      const lit=lip*(rain?48:12);
      const fog=rain?unit(.74*low+.5*far):far;
      let r=(rain?134:dusk?164:192)-near*(rain?70:dusk?45:55)+rough+flood-shade+lit;
      let g=(rain?40:dusk?28:44)-near*17+rough*.4+flood*.84-shade*.44+lit*.42;
      let b=(rain?67:dusk?73:61)-near*15+rough*.31+flood*.49-shade*.32+lit*.53;
      // Sky reflections follow the long waves. The light column is broken
      // at the waterline by the foreshortened silhouettes of distant hills.
      const dx=x-source+(38*wave+71*pitch+47*chop+29*cross)*(.5+near);
      const beam=1/(1+(dx/(dusk?148-34*near:169-51*near))**4);
      const aureole=1/(1+(dx/(dusk?286:227))**2);
      const window=ease(.03+.19*near,.41+.18*near,chisel+.23*roll+.17*wave);
      let foam=0;
      if(rain){
        const arc=.231*v+.5*Math.sin(q*.013+.64*rise)+1.83*rise+.91*roll+.39*chop;
        const crest=Math.sin(arc);
        const cap=ease(.903,.986,crest+.078*chisel+.061*wave);
        const lift=ease(.23,.58,.31*roll+.31*current+.62*wave+.27*cross);
        const fleck=ease(.12,.52,chisel+.23*wave+.22*rise);
        foam=.84*cap*lift*(.28+.93*fleck)+.47*ease(.45,.78,chisel)*lip;
        r+=cap*13-35*fog-12*crest;
        g+=cap*9+32*fog+4*wave;
        b+=cap*7+31*fog+12*current;
      }else{
        const level=ease(.47,.93,wrinkle+pitch+.13*brush);
        const broken=ease(.21,.69,facet-.25*near+.32*rise);
        const ridge=lip*ease(.01,.56,facet+.214*wave);
        const threshold=.74+.12*near-.33*aureole-.11*low;
        const fire=ease(threshold-.093,threshold+.073,chisel+.096*current);
        const rim=ease(.24,.6,chisel+.22*wave+.14*rise);
        foam=(dusk ? .025 : .065)*(broken+ridge)+aureole*(dusk ? .08 : .15)*level;
        foam+=.69*fire+rim*(.07+.11*low)+.29*ridge*rim;
        if(dusk) {
          r+=44*aureole+beam*(103+31*facet);
          g+=15*aureole+beam*(42+53*window);
          b+=aureole*11+beam*9;
          foam+=(.09+.97*window+.11*ridge)*beam+.21*rim*aureole;
        }else {
          r+=22*aureole;
          g+=8*aureole;
          b+=5*aureole;
          foam+=.65*beam*ease(.41,.75,chisel-.19*near+.22*current);
        }
      }
      const a=unit(foam*strength);
      const cream=rain?209:255;
      const gold=rain?216:dusk?241:239;
      const blue=rain?223:dusk?161:221;
      col[k++]=r+(cream-r)*a;
      col[k++]=g+(gold-g)*a;
      col[k++]=b+(blue-b)*a;
      col[k++]=255;
    }
  }
  ctx.putImageData(sheet,0,y0);
}

const dayPath=1047;

// The long swells keep their relative spacing through a camera pan. A
// crest doesn't simply light up. It stands up, sheds foam, then subsides
// into the lee of the next wave. Each path is stroked once per pigment.
const dice=randomStream(12584);
const wind=Array.from({length:243},()=>({
  x:dice(), slope:dice()-.52, z:dice(), phase:dice()*tau,
  speed:.7+.7*dice(), width:65+271*dice()**2,
  height:.31+.69*dice(), spray:dice(), gap:dice(),
}));

const mirrors=Array.from({length:784},()=>({
  phase:dice()*tau, drift:dice()-.5, x:dice()+dice()-1, z:dice(), speed:.7+.91*dice(),
  len:.22+dice()**1.69, group:dice(), stagger:dice(),
}));

/** Flecks group along the wind-facing edge of a wave. They travel down
 * the same path as the longer swells, turning on and off as the normal
 * crosses the reflected solar disc. */
function glitter(b:Kit,t:number,dusk:boolean,bottom:number) {
  const flecks=new Path2D(),hot=new Path2D();
  for(const m of mirrors){
    const s=t*m.speed;
    const u=fract(m.z+.023*s),z=.16+.84*u;
    const y=swell*u*u;
    if(y>bottom+8 || y<1)continue;
    const phase=.61*s+m.phase;
    const pulse=(.5+.5*Math.sin(phase*3.24))*(.68+.32*Math.sin(phase*1.3));
    const span=(dusk?261:397)+107*u;
    const x=(dusk?west:dayPath)+m.x*span+22*z*Math.cos(phase*.8)+m.drift*33*u;
    const k=ease(.031,.19,u)*(1-ease(.948,1,u));
    const w=(4+31*z)*m.len*(.23+1.11*pulse)*k*(1-m.x*m.x*.63);
    if(w<.61)continue;
    const v=y+Math.sin(phase*1.7)*2.29*z;
    const h=(.46+1.61*z)*(.37+1.26*pulse)*k;
    const p=m.group>.47?hot:flecks;
    p.moveTo(x-w,v);p.lineTo(x-.38*w,v-h*.29);
    p.lineTo(x+.32*w,v-h);p.lineTo(x+w,v-h*.26);
    p.lineTo(x-.13*w,v+h*.18);p.closePath();
    if(m.stagger>.54){
      p.moveTo(x+w*1.17,v-h);p.lineTo(x+w*1.48,v-h*1.32);
      p.lineTo(x+w*1.94,v-h*.88);p.lineTo(x+w*1.68,v-h*.51);p.closePath();
    }
  }
  b.fill(flecks,dusk?'#ffb45ca8':'#fda59c9e');
  b.fill(hot,dusk?'#fff5bfdb':'#fff4dfca');
}

export function whitecaps(b:Kit,t:number,weather:Weather,pan:number,sea:number,
  span:number,depth:number,shimmer:number):void {
  const {ctx}=b,rain=weather==='rain',dusk=weather==='dusk';
  const stroke=new Path2D(),runnels=new Path2D(),edge=new Path2D();
  const foam=new Path2D(),tails=new Path2D();
  const horizontal=span/width, vertical=depth/swell;
  const windSpeed=rain?2.74:1.09;
  for(const w of wind){
    const s=t*windSpeed*w.speed;
    const u=fract(w.z+.019*s);
    const z=.13+.87*u;
    const x=fract(w.x+.012*s)*(width+663)-354;
    const y=swell*(u*u);
    const size=w.width*z;
    if(pan+horizontal*(x+size)<-4 || pan+horizontal*x>1592 || sea+vertical*y>1104)continue;
    const pulse=(Math.sin(s+w.phase)*.5+.5)*ease(.02,.21,u)*(1-ease(.941,1,u));
    const rise=(rain?34:4.78)*w.height*z*pulse;
    const drift=w.slope*(rain?27:7)*z*pulse;
    const p=x+size*.27;
    const crest=x+size*(.54+.22*w.slope);
    const ridge=y+drift*.5-rise;
    const end=y+drift;
    const toe=crest+size*.19;
    const foot=rise*(rain?.81:.78);
    if(rise>.22){
      stroke.moveTo(x,y);
      stroke.bezierCurveTo(p,y+drift*.1,crest-size*.17,ridge-rise*.24,crest,ridge);
      stroke.quadraticCurveTo(toe,ridge+.47*rise,x+size,end);
      stroke.lineTo(toe,end-.37*rise);
      stroke.bezierCurveTo(crest+size*.1,ridge+foot,crest-11,ridge+.63*foot,p,y+.19*rise);
      stroke.closePath();
      runnels.moveTo(p,y+drift*.25-rise*.42);
      runnels.quadraticCurveTo(crest-18*z,ridge-rise*.37,crest+size*.12,ridge+rise*.24);
      runnels.lineTo(crest-11*z,ridge+rise*.23);
      runnels.closePath();
    }
    const windward=Math.cos(.66*s+w.phase*1.6);
    const offset=(windward*size*.29);
    const glint=(.5+.5*windward)*z;
    const gap=w.gap*17*z;
    const cols=rain?13:6;
    for(let i=0;i<cols;i++){
      const u=i/cols-.5;
      const a=crest+u*size*.51+offset*.36;
      const v=ridge+rise*(u*u*1.96+.07*Math.sin(31*u+s))+.41*drift*u;
      const len=(glint+.29*z)*pulse*(7+w.width*.046)*(1+Math.sin(w.phase+i*5.72));
      if(len<.49) continue;
      const path=rain&&w.spray>.45?foam:edge;
      path.moveTo(a,v);
      path.lineTo(a+len*.36,v-len*.077);
      path.lineTo(a+len,v-len*(.08-.19*u));
      path.lineTo(a+len*.43,v+len*.069*z);
      path.closePath();
      if(!rain||w.spray<.57)continue;
      const a1=a+.37*gap+Math.sin(i*5.19+s)*z*19;
      const v1=v-z*(3+Math.cos(w.phase+i+s)*6)*pulse;
      tails.moveTo(a1,v1);
      tails.lineTo(a1-len*.53,v1-z*2.12);
      tails.lineTo(a1-len*.31,v1+.47*z);
      tails.closePath();
    }
  }
  ctx.save();ctx.translate(pan,sea);ctx.scale(horizontal,vertical);
  ctx.globalAlpha*=unit(shimmer);
  b.fill(stroke,rain?'#0b0c2aa9':'#300d304f');
  b.fill(runnels,rain?'#c66073b2':dusk?'#e3696268':'#f9a39574');
  b.fill(edge,rain?'#e286988d':'#ffe7e495');
  if(rain){
    b.fill(foam,'#daeaf9c2');
    b.fill(tails,'#daeaf9a9');
  }else glitter(b,t*shimmer,dusk,(1004-sea)/vertical);
  ctx.restore();
}
