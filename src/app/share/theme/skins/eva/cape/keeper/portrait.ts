import {Kit, ease, mix, unit} from '../../tram/art';
import {Model, vec} from './motion';
import {fringe} from './tresses';

const ink='#29192c', hair='#21192a', brown='#8a4141', heat='#d77b55';
const light='#ffeeb6',gold='#ffce83';

function ear(b:Kit,m:Model,side:1|-1) {
  const {ctx,fill,line,wash}=b;
  const near=side===1;
  const turn=m.turn;
  ctx.save();
  ctx.translate(near?mix(-24,-80,turn):mix(58,80,ease(.63,.956,turn)),mix(16,14,turn));
  ctx.scale(side*(near?1-.17*turn:mix(.48,1,ease(.63,.956,turn))),1);
  fill('M8-9Q-11-27-17-10C-19 1-12 12-5 14Q4 20 8 6Z',
    wash(-14,-11,8,9,'#9c4645','#da7d56','#ffb375'),ink,1.71);
  fill('M4-6Q-6-20-13-8L-9-8Q-6-8-7-4L-7 0-4 5Q-7 1-3-2L1 2Z','#b55748');
  line('M-13-4Q-11-14-5-10M-4-4Q-9-1-4 3L-2 7M-11 5L-7 9',brown,1.31);
  fill('M-11-7Q-2-13 2-4L-1-4Q-6-10-10-3Z M-12 1L-8 6L-4 9L-8 9Z','#ffac69');
  line('M-16-6Q-16 7-7 10M-4 13L1 13M.5 9L3 6M-13-10Q-10-14-5-13',gold,1.09);
  line('M-12-13L-9-15M-11 7L-9 9M-5 13L-3 14',light,.71);
  ctx.restore();
}

function nose(b:Kit,m:Model) {
  const {ctx,fill,line,oval,wash}=b;
  const q=m.turn;
  const edgeTip=mix(74,81,q)+10.68*(1-ease(.054,.238,q));
  const tip=vec(edgeTip*(1-unit((q-.184)/.816)),mix(20,22.7,q));
  const soft=ease(.187,.284,q)*(1-ease(.39,.96,q));
  const edge=1-ease(.08,.56,q);
  ctx.save();ctx.translate(tip.x,tip.y);
  fill([-6-4*edge,-14,-1.1,-3,1.4,-.2,-1.6,4.1,-9.2,3.9,-12.4,2.9,-5.4,2.15],
    wash(-4,-12,-3,4,'#c4594508','#d5755066','#c56149a4'));
  fill('M-9 3.06Q-4.3 3.96-.38 1.33L-1.77 4.15L-6.72 5.2Z','#b356443f');
  if(soft>.004) {
    ctx.save();ctx.globalAlpha*=soft;
    fill('M-8-18Q-3-5 .6-2L-1.15 .22-4.61-1.31-7.11-9Z',light);
    const spine=new Path2D();
    spine.moveTo(-9.23,-17.8);
    spine.bezierCurveTo(-8.28,-11.51,-5,-6.47,-.16,-3.1);
    spine.quadraticCurveTo(3,.31,-1.7,2.29);
    line(spine,wash(-6,-17,-1,2,'#a84e4111','#a84e41bb','#883638'),1.01);
    line('M-1.11-3L.07-2.1M-6.1-9.89L-4.86-7.74',light,.97);
    ctx.restore();
  }
  if(q>.2){
    ctx.save();ctx.globalAlpha*=ease(.2,.66,q);
    oval(-.18,-1.94,2.62,1.38,'#ffecb2');
    line([3.21,2.64,6.46,2.03,7.1,.95],'#ad5345',1);
    ctx.restore();
  }
  line([-8.9,2.53,-6.07,3.14,-4.77,3.09],brown,1.2);
  ctx.restore();
}

function lips(b:Kit,m:Model) {
  const {ctx,fill,line,mask}=b;
  const {sad,smile,speak,surprise,hold}=m.expression;
  const q=m.turn;
  ctx.save();ctx.translate(m.lip.x,m.lip.y);
  const open=unit(.82*surprise+speak+.58*smile*smile)*(1-hold);
  const tremor=hold*(.33*Math.sin(19.4*m.t)+.21*Math.sin(13.8*m.t));
  const rise=-6.1*smile+4.36*sad-2.57*hold+tremor;
  const left=-12.74-4.1*q-4.2*smile+4.54*surprise;
  const right=7.17+9.21*q+4.12*q*smile-2.33*surprise;
  const top=-open*5.12+.9*smile+.96*hold;
  const bottom=top+15.18*open+1.3*surprise;
  const mid=.24*(right+left);
  const shape=new Path2D();
  shape.moveTo(left,rise);
  shape.bezierCurveTo(left*.46,top+.81+hold,mid-4,top-.9+tremor,mid,top);
  shape.quadraticCurveTo(right*.61,top-.47,right,rise*q+.68*hold);
  const upper=new Path2D(shape);
  if(open>.03) {
    shape.bezierCurveTo(right*.66,bottom,mid+6.27,bottom+1.25,mid,bottom);
    shape.quadraticCurveTo(left*.61,bottom,left,rise);
    fill(shape,'#742339',ink,1.25);
    mask(shape,()=>{
      if(smile>.08||speak>.06) {
        const teeth=new Path2D();
        teeth.moveTo(left-2,-10);teeth.lineTo(right+2,-10);
        teeth.lineTo(right+3,top+.58);
        teeth.quadraticCurveTo(mid,top+4.1,left-2,top+.74);
        fill(teeth,'#fff0c3');
      }
      if(open>.21) {
        const tongue=new Path2D();
        tongue.moveTo(left,bottom+1);
        tongue.quadraticCurveTo(mid+.04,bottom-8.24,right,bottom-1);
        tongue.lineTo(right,bottom+5);tongue.lineTo(left,bottom+5);
        fill(tongue,'#f27662');
      }
    });
  }
  if(hold>.01){
    ctx.save();ctx.globalAlpha*=hold;
    line(upper,'#ad41453d',3.06);
    line([left+1.22,rise+1.11,left+4.05,rise+2.46,left+6.35,rise+2.73],'#ffe5b2',.96);
    line([mid-4,top+1.17,mid-.9,top+1,mid+4.34,top+.41],'#ae443c',.96);
    ctx.restore();
  }
  line(upper,ink,1.56);
  line([left+.29,rise+.66,left+2.49,rise+1.07],'#e18a5c',1.07);
  if(open>.15)line([mid-2.94,bottom-.61,mid+.71,bottom-.44],'#ffbe85',.71);
  line([left-.66,rise,left+2.13,rise+.39],brown,1.17);
  line([mid-4,bottom+4.7,mid-.24,bottom+5.37,mid+3.31,bottom+4.78],'#bb5f51',1.16);
  line([mid-2,bottom+6.7,mid+2.52,bottom+6.8],'#ffe0a4',1.18);
  if(smile>.16) {
    ctx.globalAlpha*=smile;
    line([left-3.56,rise-.52,left-4.07,rise+1.25,left-3.34,rise+2.31],heat,1.04);
  }
  ctx.restore();
}

interface Lid {left:number; right:number; upper:number; lower:number; corner:number; inner:number}
function lids(m:Model):Lid {
  const {blink,sad,surprise,smile,hold}=m.expression;
  const close=4.11-7.01*smile+1.28*sad;
  const upper=mix(-11.83-3.98*surprise+2.07*smile+1.41*sad,close,blink);
  const lower=mix(8.96+2.32*surprise-3.72*smile-1.12*hold,close,blink);
  const corner=mix(.42+2.3*sad-1.41*smile,2.41-1.89*smile,blink);
  const inner=mix(1.83-2.63*sad,.97-.71*smile,blink);
  return {left:-19.83,right:17.88,upper,lower,corner,inner};
}

function iris(b:Kit,m:Model,near:boolean) {
  const {ctx,fill,oval,line,wash}=b;
  const {gaze,surprise,sad,smile,tears}=m.expression;
  const rx=10.21+.58*smile-1.03*surprise;
  const ry=11.88-.42*smile-.68*surprise;
  const sign=near?1:-1;
  // With the gaze held, the reflection of the sea moves over the
  // cornea. The pupil itself only makes a much smaller correction.
  const focus=.19*Math.sin(2.13*m.t)+.14*Math.cos(1.79*m.t);
  const dx=sign*(6.57*gaze.x+1.01*(1-m.turn)+focus);
  const dy=-.24+3.24*gaze.y+1.19*sad+.13*Math.cos(2.07*m.t);
  ctx.save();ctx.translate(dx,dy);
  oval(0,0,rx,ry,wash(0,-11,1,11,'#141222','#34202b','#653034','#a74b2e','#d98935'),ink,1.44);
  fill('M-8 2L-5.2 4.4-4.66 2.5Q-1 7 3 3L4.8 5Q6 4 8 2Q6.5 10 1.33 10Q-6 10-8 2Z',
    '#b25d32');
  line('M-6 5Q-.5 12 6.3 5.16','#f49b46',1.13);
  line('M-6.21 2.41L-6.94 4.61M-.76 6.1L-.92 8.93M5.11 4.61L6.39 6.53','#fab457',.68);
  for(let j=0;j<11;j++) {
    const theta=.32+j*.245;
    const ax=Math.cos(theta),ay=Math.sin(theta);
    line([ax*6.48,ay*7,ax*8.31,ay*9.1],j%3?'#fa994b9b':'#ffe695b6',.49);
  }
  oval(.24,-1.28,6.48,8.29,'#180f22');
  oval(.13,-3.07,5.13,6.96,'#11101e');
  // Two reflected lights, the sun above and the moving sea below.
  const glint=Math.cos(m.t*2.37)*.31;
  const x=(4.41-.81*gaze.x+glint)*sign;
  fill('M-8.54-3.77Q-1.47-9.06 8.14-5.57L6.31-3.17L3.25-3.49L2.17-2.97Q-2.94-3.99-7.61-1.78Z','#97a6dc33');
  line([-6.79,4.96+glint,-3.66,6.2+glint,-2.51,5.64+glint],'#eb9c61',.64);
  oval(x,-5.41+.44*glint,2.49,2.16,'#fffcdf');
  oval(-x*.57,-1.29,.71,.62,'#fffada');
  oval(-x*1.27,3.41+.92*glint,.71,.67,'#fff9cb');
  oval(x*.32,-7.64,.98,.87,'#ffdebf');
  oval(-x*.86,5.33,1.38,1.2,'#ffcd71');
  if(tears>.01){
    ctx.globalAlpha*=unit(tears*4);
    const u=-5.41*sign;
    line([u,-5.26,u*.98,-2.96,u*.81,-1.74],'#afd7db',1.09);
    oval(x,5.12,1.96,1.13,'#fffad9');
  }
  ctx.restore();
}

function eyebrow(b:Kit,m:Model) {
  const {fill,line}=b;
  const {sad,surprise,smile}=m.expression;
  const arch=-28.12-6.78*surprise-1.19*smile;
  const inner=-22.62-9.14*sad-7.81*surprise-.56*smile;
  const outer=-18.14+3.01*sad-4.11*surprise-.69*smile;
  const p=new Path2D();
  p.moveTo(-21,outer);
  p.bezierCurveTo(-13.7,arch+1.9,-6.02,arch-.8,5.4,inner-1.61);
  p.quadraticCurveTo(11.7,inner-.73,15.17,inner-.82);
  p.quadraticCurveTo(16.91,inner+1.47,12.1,inner+1.59);
  p.bezierCurveTo(3.1,inner+1.24,-8.7,arch-.1,-21,outer);
  fill(p,'#532731',ink,.76);
  line([-19.97,outer+1,-16.68,outer-.58],'#7e3b36',.91);
  line([-19.2,outer+.43,-14.66,outer-2.42,-9.21,arch+3.31],'#6f3538',.47);
  line([10.02,inner-.72,14.99,inner-1.03],'#a25849',.52);
}

function eye(b:Kit,m:Model,near:boolean) {
  const {ctx,line,fill,mask,wash,oval}=b;
  const {blink,smile,sad}=m.expression;
  const site=near?m.eye:m.farEye;
  const yaw=m.turn;
  const reveal=near?1:ease(.199,.656,yaw);
  if(reveal<.005)return;
  const sx=near ? .86+.14*yaw:-(.63+.37*yaw)*Math.sqrt(reveal);
  const {left,right,upper,lower,corner,inner}=lids(m);
  ctx.save();ctx.translate(site.x,site.y);ctx.scale(sx,mix(.74,1,reveal));
  eyebrow(b,m);
  const a=new Path2D();
  a.moveTo(left,corner);
  a.bezierCurveTo(left+2.77,mix(corner,upper,.79),-7.62,upper-1.06,-1.2,upper);
  a.bezierCurveTo(8.26,upper+.17,14.92,mix(upper,inner,.31),right,inner);
  if(blink<.976){
    const cut=new Path2D(a);
    cut.bezierCurveTo(right-1.22,mix(inner,lower,.67),8,lower,-.51,lower);
    cut.bezierCurveTo(-10,lower+.06,left+.92,mix(corner,lower,.65),left,corner);
    fill(cut,wash(3,upper,-2,lower,'#b79ba3','#fff0dc','#fff7de'));
    mask(cut,()=>{
      iris(b,m,near);
      const shade=new Path2D(a);
      shade.lineTo(right+2,upper+7.2);
      shade.quadraticCurveTo(-8,upper+3.14,left-3.4,upper+6);
      fill(shade,'#3319333d');
    });
  }
  // Inked upper lash with the two spare tips on the outside corner.
  const edge=new Path2D(a);
  edge.quadraticCurveTo(10.4,upper-3,-2.32,upper-2.17);
  edge.bezierCurveTo(-13.31,upper-1.71,left-.1,corner-2.72,left-5.31,corner-4.66);
  edge.quadraticCurveTo(left-2.95,corner+.01,left,corner);
  fill(edge,hair);
  line(a,hair,1.61);
  line([left-1.94,corner-1.82,left+.28,corner-1.88,left+2.82,corner-3.47],hair,.61);
  line([left-2.1,corner-2.08,left-4.56,corner-3.97,left-5.89,corner-6.21],ink,.63);
  line([left+.62,corner-1.03,left-3.32,corner-.91,left-4.44,corner-1.47],hair,.74);
  line([left+.16,corner-.42,left-3.77,corner-1.87,left-5.51,corner-4.59],ink,1.02);
  line([left+1,corner-.41,left-3.7,corner+.03],hair,1.07);
  if(blink<.94){
    ctx.save();ctx.globalAlpha*=unit((1-blink)*3.8);
    const edge=new Path2D();
    edge.moveTo(-12.76,lower-1.86);
    edge.quadraticCurveTo(-2.18,lower+3.01,9.03,lower-.51);
    line(edge,'#954738',.96);
    line([-10.61,lower+.12,-9.56,lower+1.47,-7.73,lower+1.74],brown,.58);
    line([-12.88,lower-1.51,-14.33,lower-1.27],brown,.61);
    line([-5.14,lower+1.66,-1.17,lower+2.29,1.53,lower+2.03],light,.81);
    oval(7.11,lower+.33,1.08,.53,'#fffad1');
    line([11.09,lower-1.68,13.61,lower-3.52],'#b15b48',1.1);
    const crease=new Path2D();
    crease.moveTo(-11,upper-3.71);
    crease.quadraticCurveTo(-3,upper-6.91,9.8,upper-4.2);
    line(crease,'#a44e4387',.92);
    ctx.restore();
  }
  // A translucent blush, finished with pencil hatching rather than a white gloss.
  const warmth=ctx.createRadialGradient(-7,18,0,-7,18,19);
  warmth.addColorStop(0,'#ff695275');warmth.addColorStop(1,'#ed524100');
  b.oval(-7,18,19,9,warmth);
  ctx.save();ctx.globalAlpha*=.46+smile*.23+sad*.14;
  for(let i=0;i<9;i++) {
    const x=-18+i*3.17+.43*Math.sin(4.88*i),y=14.21+Math.abs(i-4)*.62+.39*Math.sin(i);
    line([x,y,x-2.94,y+4.17-Math.abs(i-3)*.41],'#b84c42',.77);
  }
  ctx.restore();
  ctx.restore();
}

function moisture(b:Kit,m:Model,near:boolean) {
  const {ctx,fill,line,oval,wash}=b;
  const {tears,blink}=m.expression;
  const site=near?m.eye:m.farEye;
  const visibility=near?1:ease(.34,.66,m.turn);
  if(tears<.005||visibility<.01)return;
  const wet=(near?ease(.02,.29,tears):.86*ease(.12,.46,tears))*visibility;
  const sign=near?.86+.14*m.turn:-(.63+.37*m.turn)*Math.sqrt(ease(.199,.656,m.turn));
  const {lower,corner}=lids(m);
  const level=lower*(near?1:mix(.74,1,ease(.199,.656,m.turn)))+1.13;
  ctx.save();ctx.translate(site.x,site.y);
  ctx.globalAlpha*=wet;
  const meniscus=new Path2D();
  meniscus.moveTo(-17*sign,corner+2.5);
  meniscus.quadraticCurveTo(-8*sign,level+1.46,10*sign,level-2);
  meniscus.bezierCurveTo(7*sign,level+2,-7*sign,level+5,-11*sign,level+.8);
  meniscus.lineTo(-15*sign,level-.77);
  fill(meniscus,'#b9e5ec8f');
  line([-16*sign,corner+4,-11*sign,level,-7*sign,level+.18],'#fffbea',1.49);
  line([2*sign,level-.24,7*sign,level-1.18],'#fff5bd',1.47);
  oval(-8.74*sign,level+.22,1.64,1.27,'#fff9df');
  const release=near?ease(.35,.911,tears):ease(.65,1,tears);
  const detached=near?ease(.884,1,tears):0;
  const fall=release*release*(near?62:19);
  // Water follows the outward arc of the cheekbone, then the inward
  // slope towards the chin. Gravity stays in world space as she nods.
  const drift=(near?-4.7:1.1)*sign*Math.sin(release*Math.PI)+Math.sin(m.pitch)*fall*.73;
  const head=vec(-11.06*sign,level-.62);
  const tail=vec(head.x+drift,Math.max(level+.36,level+fall-.85*blink));
  const turn=release*(near?-4.76:.81);
  const ax=head.x+turn,ay=level+fall*.34;
  const bx=tail.x+turn*.72,by=level+fall*.64;
  const p=new Path2D();
  p.moveTo(head.x-1.76,head.y);
  p.bezierCurveTo(ax-1.7,ay,bx-.21,by,tail.x-1.88,tail.y);
  p.lineTo(tail.x+1.46,tail.y);
  p.bezierCurveTo(bx+.76,by,ax+1.29,ay,head.x+1.83,head.y);
  ctx.save();ctx.globalAlpha*=1-.73*detached;
  fill(p,wash(head.x,head.y,tail.x,tail.y,'#a2e4f47f','#dbf6da2e','#fee7ac79'));
  const shine=new Path2D();
  shine.moveTo(head.x-1.07,head.y);shine.bezierCurveTo(ax-1.21,ay,bx-.18,by,tail.x-1.17,tail.y);
  line(shine,wash(head.x,head.y,tail.x,tail.y,'#fffcecbd','#feffd636','#fff8d0ab'),.96);
  if(fall>1){
    ctx.globalAlpha*=ease(1,18,fall);
    oval(.125*(head.x+3*ax+3*bx+tail.x)-.66,.125*(head.y+3*ay+3*by+tail.y),
      .41,.67+.54*Math.cos(m.t*6.18),'#fffbdc');
  }
  ctx.restore();
  // The bead parts from the chin in gravity's direction, leaving a finer
  // wet trace. Holding the expression at one keeps the glint at the lid.
  const drop=detached*detached*52;
  ctx.translate(Math.sin(m.pitch)*drop,Math.cos(m.pitch)*drop);
  ctx.globalAlpha*=1-ease(.44,.97,detached);
  const r=(1.57+wet*1.24)*(1-.23*ease(.78,1,tears));
  oval(tail.x,tail.y,r,r*1.31,'#bae5ec99','#fff4d0',.78);
  oval(tail.x+.34*r,tail.y+.59*r,r*.51,r*.43,'#fffdec');
  oval(tail.x-.27*r,tail.y-.27*r,r*.28,r*.36,'#fff5c4');
  ctx.restore();
}

function cheeks(b:Kit,m:Model) {
  const {fill,line,wash,mask}=b;
  const q=m.turn;
  const cheek=mix(74,81,q);
  const jaw=mix(40,0,q);
  const left=mix(-29,-81,q);
  const bulge=10.68*(1-ease(.054,.238,q));
  const skin=new Path2D();
  skin.moveTo(left-6,-43);
  skin.bezierCurveTo(-55,-123,54,-123,cheek-4,-61);
  skin.quadraticCurveTo(cheek+4,-31,cheek,-8);
  skin.bezierCurveTo(cheek-1,-1,cheek+1.6*q,8,cheek+bulge,17);
  skin.quadraticCurveTo(cheek+bulge+.89,21,cheek+.61,24);
  skin.quadraticCurveTo(cheek+.13,30,cheek-1.66,35);
  const lip=mix(1,.06,ease(.03,.34,q));
  skin.bezierCurveTo(cheek-1.44+.83*lip,36,cheek-2.17+.93*lip,39,cheek-2.36-1.8*q,42);
  skin.quadraticCurveTo(cheek-2.86-2*q,45,cheek-4.16-2.8*q,48);
  skin.bezierCurveTo(cheek-11-11*q,66,jaw+23,79,jaw+1.09,79);
  skin.bezierCurveTo(mix(21,-31,q),79,left+13,mix(61,65,q),left+3,41);
  skin.quadraticCurveTo(left-5,11,left-6,-43);
  fill(skin,wash(left,38,cheek,-14,'#ba5850','#eb9168','#ffbd83','#ffda9a'),ink,1.87);
  mask(skin,()=>{
    // The head turns through a narrow patch of skylight. A moving
    // shadow from the bangs leaves the nose and front cheek in the sun.
    fill([left-5,-2,left+31,-49,cheek+12,-44,cheek+11,22,cheek-5,12,cheek-9,31,
      cheek-25,39,cheek-23,35,cheek-47,32,left+28,27,left+20,33,left+12,15],
      wash(left,13,cheek,7,'#9932340a','#ffc9850f','#fff2bf60'));
    fill([left-11,24,left+14,34,left+38,53,jaw-10,71,jaw+17,75,jaw+31,82,left-18,85],
      wash(0,30,0,84,'#ec626408','#c74a4847','#9f3d4247'));
    const hairShadow=new Path2D();
    hairShadow.moveTo(left-5,17);hairShadow.lineTo(left-3,-99);
    hairShadow.lineTo(cheek+7,-86);hairShadow.lineTo(cheek+5,-26);
    hairShadow.quadraticCurveTo(68,-28,62,-46);
    for(let i=0;i<5;i++) {
      const u=49-i*(18+q*8);
      hairShadow.lineTo(u+4,-30+i%2*5);hairShadow.lineTo(u,-43);
      hairShadow.lineTo(u-7,-25-i%3);hairShadow.lineTo(u-5,-46);
    }
    hairShadow.quadraticCurveTo(left+11,-12,left+20,16);
    hairShadow.quadraticCurveTo(left+17,31,left+5,38);
    fill(hairShadow,wash(11,-47,24,-16,'#94343bba','#c85643aa','#79203346'));
    const shade=new Path2D();
    shade.moveTo(left+13,21);
    shade.quadraticCurveTo(left+8,51,jaw-24,69);
    shade.quadraticCurveTo(jaw-3,75,jaw+23,71);
    shade.lineTo(jaw+8,93);
    shade.lineTo(left-8,69);shade.lineTo(left-9,3);
    fill(shade,'#a7414157');
    const softJaw=new Path2D();
    softJaw.moveTo(left+9,45);softJaw.quadraticCurveTo(left+29,68,jaw-2,76);
    line(softJaw,'#ff956e',1.48);
    line([left+24,54,left+29,59,left+34,61],heat,.83);
    fill([cheek-9,-11,cheek-6,-4,cheek+bulge,18,cheek-4,26,cheek-7,27,cheek-3.3,21],
      wash(cheek-8,10,cheek+2,11,'#fed39800','#fff5b8be'));
    fill([cheek-1.54,18,cheek+bulge+2,19,cheek+3,27,cheek-5,28,cheek-4,24],
      '#ffca85');
    const kiss=new Path2D();
    kiss.moveTo(jaw+1,77.89);
    kiss.quadraticCurveTo(jaw+12,77.54,jaw+18,73.77);
    line(kiss,light,1.8);
    line([cheek-1,2,cheek+bulge-1,18,cheek+bulge-.77,20],light,1.84);
    if(q<.37)line([cheek-.97,27,cheek-1.68,35,cheek-.94,38],light,1.43);
    eye(b,m,false);eye(b,m,true);nose(b,m);lips(b,m);
  });
  moisture(b,m,false);moisture(b,m,true);
}

/** The same key drawing is used in a 70px establishing shot and an
 * eye-anchored portrait. The crop never substitutes a different face. */
export function portrait(b:Kit,m:Model) {
  const {ctx}=b;
  ctx.save();ctx.translate(m.skull.x,m.skull.y);ctx.rotate(m.pitch);
  if(m.turn>.63)ear(b,m,-1);
  cheeks(b,m);
  ear(b,m,1);
  fringe(b,m);
  ctx.restore();
}
