import {ease,Kit,mix,unit} from '../tram/art';
import type {Portrait} from './portrait';
import {locks} from './locks';

/** Skin in local key light, lit midtone, half-shadow and the light
 * reflected from below. The red sea is still visible under the chin even
 * when the sky has gone blue. Underwater the bounce becomes turquoise. */
const lights={
  coast:    ['#fff4c2','#ffd193','#ec966b','#ae4f48','#fe9975'],
  memory:   ['#fff2ac','#ffca81','#ed9160','#ac4642','#ff9664'],
  evening:  ['#fff3bd','#ffcc88','#ef8e65','#a0404c','#ff9871'],
  glass:    ['#ffdc91','#efb17d','#c87964','#753755','#ef8367'],
  rain:     ['#ffdd9c','#ecb285','#c27867','#773752','#f08064'],
  deep:     ['#e1ffff','#ffcd95','#cf8474','#673c58','#80cec7'],
};

export function tones(a:Portrait) {
  return lights[a.atmosphere??((a.wet??0)>.5?'rain':'coast')];
}

const umber='#762f36',ink='#2a1824',black='#180f20';

function ear(b:Kit,a:Portrait) {
  const {fill,line,wash}=b;
  const [key,bright,skin,rust,bounce]=tones(a);
  const adult=a.who==='father';
  const shape='M-8-79C-13-97-31-104-44-92C-52-84-49-68-41-60C-37-55-33-54-30-48Q-25-37-14-40Q-7-42-6-48L-10-54Z';
  fill(shape,wash(-35,-95,-12,-41,rust,skin,bounce),ink,1.96);
  fill('M-12-60C-17-64-16-73-24-76C-28-76-27-70-29-67Q-35-73-39-74Q-41-88-31-89C-22-93-10-81-12-60Z',rust);
  fill('M-19-71Q-16-69-16-63L-18-60Q-14-61-13-53Q-26-53-28-63L-22-62Z','#72303b');
  fill('M-6-49L-10-72Q-16-89-25-94L-34-99-17-99-4-88Z','#2a0a2866');
  line('M-43-79Q-43-89-35-91Q-20-96-15-74M-37-80Q-31-87-23-79M-30-69Q-21-71-23-64L-19-59M-16-53Q-15-49-11-49',umber,1.39);
  line('M-42-69Q-39-61-32-58M-27-50Q-24-44-18-44M-36-87Q-30-91-25-88',bright,1.69);
  line('M-26-48L-23-46M-40-74L-40-72M-21-67L-22-64',key,.93);
  if(adult)line('M-33-68L-28-66M-25-52Q-21-49-19-49M-43-75L-42-72',rust,.97);
}

/** Upper and lower lids do not scale with the pupil. The upper lid travels
 * over a round eye, then the cheek lifts the other one when he smiles.
 * The wet lower lash catches the train window before the tear detaches. */
function eye(b:Kit,a:Portrait) {
  const {ctx,line,fill,oval,wash,mask}=b;
  const adult=a.who==='father';
  const tension=a.resolve??0,sad=a.sad??0,smile=a.smile??0;
  const wet=a.wet??0,light=a.light??0,tear=a.tear??0;
  const close=unit(a.blink??0);
  const [key,bright,,rust,bounce]=tones(a);
  const reflected=a.atmosphere==='glass'||a.atmosphere==='deep';
  const focus=a.iris??0;
  const lifted=(a.squint??smile)*(.51+.49*(1-sad));
  const aperture=(1-close)*(1-.135*lifted-.056*sad-.075*tension);
  const dx=focus*(adult?3.5:4.3);
  const dy=(a.pupilY??0)*3.21;
  const drift=.26*Math.sin(a.t*2.1)+.21*Math.cos(a.t*1.41);
  ctx.save();
  ctx.translate(adult?79:77,adult?-101:-103);
  const arch=-25+(adult?2:0)+6*tension-1.6*sad+.6*close;
  ctx.save();ctx.translate(-1,arch);
  ctx.rotate(.25*tension-.31*sad-.073*lifted-(adult?.135:0));
  const brow=adult
    ? 'M-32 1Q-19-9-9-7C-2-7 8-3 18-4L19 0Q18 4 10 3L-9-1Q-20-3-32 1Z'
    : 'M-32-2Q-21-8-11-6Q6-2 18-3Q18 2 15 3Q9 5-7-1Q-19-5-32-2Z';
  fill('M-31 1Q-17-4 1 0L18-4L20 6L15 14Q10 8-10 8Z','#832e3d67');
  fill(brow,black);
  line('M-32-2Q-19-6-10-4M-14-6Q-9-6-5-4M9 2L16 2',black,adult?1.77:1.2);
  if(adult)line('M-27-3L-13-7M-29-1L-18-5M-19-2L-13-3M9 2L15 1','#402437',1.07);
  ctx.restore();
  const outer=-23,inner=19;
  const lift=adult?.32:-1.38;
  const low=7.48-lifted*3.22+.57*close-lift*.28;
  const lowLeft=-.8-.96*lifted, lowRight=2.2-lifted*.5;
  const topLeft=mix(lowLeft,-8.4+lift+2.51*lifted,aperture);
  const top=mix(low,-19+lift,aperture);
  const peak=mix(low,-14+lift,aperture);
  const topRight=mix(lowRight,-10.4+lift*.55-1.31*lifted,aperture);
  const lineOfSight=new Path2D();
  lineOfSight.moveTo(outer,topLeft);
  lineOfSight.bezierCurveTo(-14,top,1,peak-4.1*aperture,inner,topRight);
  const eyeWhite=new Path2D(lineOfSight);
  eyeWhite.quadraticCurveTo(20.5,-3,17,lowRight);
  eyeWhite.bezierCurveTo(6,low,-8,low+1,outer,lowLeft);
  eyeWhite.closePath();
  const crease=new Path2D();
  crease.moveTo(-24,topLeft-5.7);
  crease.quadraticCurveTo(-8,top-5.6,8,peak-4.3);
  line(crease,adult?'#652836':'#9a3c3a',adult?1.18:.94);
  if(aperture>.008) {
    fill(eyeWhite,wash(5,-13,-4,low,'#9e8492','#fdf0db','#fff5dc'));
    mask(eyeWhite,()=>{
      const x=(adult?5.35:6.21)+dx+drift;
      const y=-4.12+dy+sad*.92-lifted*.37;
      const r=adult?9.04:10.64;
      const ll=adult?11.35:13.76;
      const iris=new Path2D();
      iris.ellipse(x,y,r,ll,-.032,0,Math.PI*2);
      fill(iris,wash(x-1,y-9,x+2,y+11,black,adult?'#412334':'#562630',adult?'#9c4e2a':'#ca6731'),ink,1.01);
      mask(iris,()=>{
        const fire=reflected?'#68a7c0':'#e4904a';
        oval(x+.57,y-.32,r*.56,ll*.72,'#180f20');
        const lower=new Path2D();
        lower.arc(x,y-1,r*.85,.473,2.4);
        line(lower,fire,1.33);
        for(let i=0;i<10;i++) {
          const theta=.46+i*.216,vr=ll*.74-(i%3)*.9;
          const vx=Math.cos(theta),vy=Math.sin(theta);
          line([x+vx*r*.68,y+vy*vr,x+vx*r*.92,y+vy*(vr+1.54)],i%2?'#ffd77673':'#e17e4278',.55);
        }
        fill([x-r,y-4,x+3,y-8,x+8,y-6,x+6,y-3,x+2,y-4,x-5,y-1],reflected?'#76c3eda5':'#a1b2d460');
        oval(x-4.9,y+3.86,1.01,1.14,'#ffc268');
        oval(x-2.67,y+4.9,1.64,.82,'#ffe796');
      });
      line(lineOfSight,'#25172b62',7.91);
      const glint=2.03+.57*light+.28*wet;
      oval(x+1.5,y-3.39,glint,glint*.85,'#fffcef');
      oval(x-2.43,y-1.41,.87,.93,key);
      if(reflected)line([x-7,y-3,x-6.1,y-.67],'#91d4f9',.92);
      if(light>.03) {
        ctx.save();ctx.globalAlpha*=light;
        oval(x+.64,y+1.48,3.02,1.24,'#fff3a0');
        line([x-7,y+1.6,x+7,y+1.6],'#fff6b9',.93);
        ctx.restore();
      }
    });
    const lash=new Path2D();
    lash.moveTo(outer+5,lowLeft+1.28);
    lash.bezierCurveTo(-8,low+1,6,low+.4,inner-3,lowRight+.28);
    line(lash,umber,1.22);
  }
  const lid=new Path2D(lineOfSight);
  lid.quadraticCurveTo(7,peak+2.7,-2,peak+1.9);
  lid.quadraticCurveTo(-9,top+2.23,outer-4,topLeft+2.71);
  lid.quadraticCurveTo(-24,topLeft-.7,outer,topLeft);
  fill(lid,black);
  line(lineOfSight,black,adult?2.16:2.58);
  line([outer-3.1,topLeft+2,outer+.2,topLeft-1,outer+7.3,topLeft-3.02*aperture],black,.98);
  line([11,lowRight+4,16,lowRight+1.44,18,lowRight-1.34],rust,.96);
  if(adult) {
    line([-28,1,-22,4,-15,6,-11,6],umber,.98);
    line([-28,6,-24,8,-15,10],rust,.9);
    const hollow=new Path2D();
    hollow.moveTo(-16,10-1.9*lifted);
    hollow.quadraticCurveTo(-7,14-3.1*lifted,5,9-2.1*lifted);
    line(hollow,rust,.89);
    line([-25,-6,-30,-8,-37,-8],umber,1.02);
    line([-25,-2,-34,0,-39,2],rust,.92);
    if(smile>.1){
      ctx.save();ctx.globalAlpha*=smile;
      line([-33,-8,-40,-12,-48,-12],umber,.94);
      line([-38,6,-30,4],bright,1.12);
      ctx.restore();
    }
  }
  // A glistening meniscus gathers under the iris, then thins into
  // a trail with one bright bead. No moving effect is applied to the sky.
  const sheer=unit(sad*.78+wet*.41+ease(.01,.27,tear))*(1-ease(.62,.99,tear));
  if(sheer>.01) {
    ctx.save();ctx.globalAlpha*=sheer;
    const y=low-.28;
    fill([ -9,y-1,3,y-.4,12,y-3,15,y-.8,8,y+1.52,3,y+1.88,-6,y+1],reflected?'#89d1f78c':'#fad292ac');
    line([-11,y-1.9,-5,y-.32,3,y-.67,8,y-1.21],'#fff7cd',1.1);
    oval(9,y-.86,1.42,1.16,'#fffbe7');
    oval(3.76,y+1.19,.79,.75,'#fffbe7');
    ctx.restore();
  }
  if(tear>.003&&tear<1) {
    const y=low+1.97+80.3*tear**2;
    const x=3+3.89*Math.sin(tear*3.09)+6*tear;
    const r=3.98*ease(0,.18,tear)+.67;
    ctx.save();ctx.globalAlpha*=ease(0,.1,tear)*(1-ease(.78,1,tear));
    const pool=new Path2D();
    pool.moveTo(1,low);
    pool.bezierCurveTo(10,low+4,2,y*.48,x-r*.72,y-4);
    pool.bezierCurveTo(x-r*2,y+5.3,x+r,y+r*1.6,x+r*.86,y);
    pool.quadraticCurveTo(x+r*.91,y-2.26,x+1.33,y-7);
    pool.quadraticCurveTo(5,y*.55,9,low-1);
    fill(pool,wash(2,low,x,y,'#ffe8ac44','#d1eaf074','#fff7c7a0'),'#a7584a7f',.72);
    line([x-r*.84,y-5.3,x-r*.61,y-1.6,x-r*.42,y-.95],'#fff5bb',1.24);
    oval(x+.98,y-1.3,r*.56,r*.88,'#7cc5d250');
    oval(x+1.47,y-2.57,r*.28,r*.33,'#fffaf3');
    line([x-r*.55,y+2.18,x+.11,y+3.34,x+2.73,y+1.93],'#fffee2',1.45);
    line([5.5,low+1,4.81,low+3,6.7,y*.51],bounce,.84);
    ctx.restore();
  }
  ctx.restore();
}

function lips(b:Kit,a:Portrait,x:number,y:number,part:number) {
  const {line,fill}=b;
  const [key,,skin,rust]=tones(a);
  const smile=a.smile??0;
  const sorrow=(a.sad??0)*(1-smile);
  const corner=x-(a.who==='father'?30:25)-4*smile;
  const height=y+.42-(a.who==='father'?5.43:6.42)*smile+2.29*sorrow+.43*Math.sin(2.51*a.t);
  const curve=y+.81+2.98*smile-.84*sorrow;
  const mouth=new Path2D();
  mouth.moveTo(corner, height);
  mouth.bezierCurveTo(corner+7,height*.74+curve*.26+1.8*smile,x-13,curve,x+1,y);
  const thickness=part*9;
  if(part>.018){
    mouth.lineTo(x+.2,y+thickness*.8);
    mouth.bezierCurveTo(x-14,curve+thickness,corner+8,height+3.38*smile,corner,height);
    fill(mouth,'#61212c',ink,1.07);
    if(part>.2) {
      line([x-17,curve+thickness*.7,x-8,curve+thickness*.81,x-3,curve+thickness*.43],'#f48672',1.08);
      if(smile>.45)line([x-18,curve+.3,x-5,curve+.2,x-.31,y+1.11],'#fff4d4',1.47);
    }
  } else line(mouth,ink,1.59);
  line([corner-.44,height+.17,corner+2.69,height+.29+.8*smile],ink,1.18);
  line([x-13,y+9+thickness*.88,x-9,y+10+thickness*.88,x-5,y+9+thickness*.87],rust,.95);
  line([x-10,y+7+thickness*.9,x-5,y+6.18+thickness*.88],key,1.07);
  const dy=height+smile;
  if(smile>.03) {
    b.ctx.save();b.ctx.globalAlpha*=smile;
    line([corner+.2,dy-2.8,corner-2,dy-.44,corner-2,dy+1],rust,.75);
    line([corner-2,dy+1,corner-2,dy+3],skin,.94);
    b.ctx.restore();
  }
}

/** Profiles share a pivot for the two generations in the match cut, not
 * a tracing. The son has a round cheek and short bridge. His father has
 * a heavier brow, a hooked nose, a broad chin and a hollow below the cheek. */
export function face(b:Kit,a:Portrait) {
  const {fill,line,oval,wash,ctx,mask}=b;
  const adult=a.who==='father',wet=a.wet??0;
  const [key,bright,skin,rust,bounce]=tones(a);
  const cold=a.atmosphere==='deep'||a.atmosphere==='rain'||a.atmosphere==='glass';
  const smile=a.smile??0;
  const lit=a.light??0;
  const part=unit((a.speak??0)+.037*(a.sad??0)*(1-smile)*Math.sin(a.t*4.3)**2);
  const drop=6.7*part;
  const lip=adult?112:106;
  const y=adult?-50:-51;
  const contour=new Path2D(adult?
    'M-47-103Q-45-177 20-193Q74-193 94-151L101-136Q111-126 107-113L104-106Q107-95 115-88L124-79Q128-74 123-72L113-68Q111-61 114-56Q118-51 112-50':
    'M-50-105Q-44-185 20-195Q76-194 91-163L100-137Q107-120 101-109Q103-98 109-91L119-81Q123-77 118-75L108-70Q105-66 108-60Q111-55 106-51');
  if(adult) {
    contour.quadraticCurveTo(119,y+6+drop*.72,112,y+10+drop);
    contour.bezierCurveTo(109,-34+drop,118,-22+drop,113,-15+drop);
    contour.quadraticCurveTo(109,-8+drop,89,-6+drop);
    contour.lineTo(55,-6+drop*.74);
    contour.quadraticCurveTo(31,-9+drop*.58,9,-26+drop*.2);
    contour.lineTo(-19,-47);
  } else {
    contour.quadraticCurveTo(112,y+5+drop,106,y+11+drop);
    contour.bezierCurveTo(103,-31+drop,110,-24+drop,102,-17+drop);
    contour.quadraticCurveTo(96,-10+drop,80,-10+drop);
    contour.quadraticCurveTo(35,-11+drop,2,-40);
    contour.lineTo(-25,-49);
  }
  contour.closePath();
  fill(contour,wash(-20,-71,104,-95,rust,skin,bright,bright),ink,2.26);
  mask(contour,()=>{
    const fringe=wet>.5?'#6425429c':adult?'#8e40429b':'#b7514294';
    const fall=wet>.5?8:3;
    const cast=fall+1.5*(a.wind??.3)*Math.cos(4*a.t);
    ctx.save();ctx.translate(0,cast);
    fill(adult?
      'M-36-118L-19-158L67-177L89-167L105-141L110-104L95-133Q85-144 67-147L68-140Q51-154 37-142L16-117L6-84L-9-59L-29-54Z':
      'M-46-125L73-198L115-168L104-114L90-135Q87-122 72-114Q78-121 79-138Q65-121 54-114L56-126Q35-101 16-98L19-110L8-101L-4-77L-7-51L-16-46Z',fringe);
    ctx.restore();
    fill('M-20-61Q-3-71 12-103L6-80L17-87L10-61Q23-31 66-19Q80-14 108-26L113-4L31-1L-12-28Z',cold?'#7633584a':'#c759444d');
    fill('M-8-57L6-73L8-52Q12-44 21-39L43-26Q68-12 99-15L63-8L26-18L-5-30Z',cold?'#6624496f':'#9f3b3a60');
    fill('M21-90Q48-92 84-83L90-75L69-72L37-74Z',cold?'#fa9a7125':'#ff983931');
    const cheek=ctx.createRadialGradient(64,-73,0,64,-73,46);
    cheek.addColorStop(0,adult?'#bb463632':'#ff754565');
    cheek.addColorStop(1,'#f1524b00');
    ctx.save();ctx.translate(0,-31);ctx.scale(1,.58);fill('M12-136H120V-4H12Z',cheek);ctx.restore();
    for(let i=0;i<(adult?5:9);i++) {
      const x=37+i*(adult?4.2:3.42),y=-78-.66*Math.sin(i*1.7)-Math.sin(i*.38)*3;
      line([x,y,x-4.2,y+4.9+2*Math.sin(i*.51)],adult?'#943f4846':'#c3443f56',.72);
    }
    // Reflected light wraps the lower jaw, but the lip casts its own small shadow.
    fill('M9-40Q38-16 73-15Q84-14 111-25L113-8L60-4L-8-27Z',wash(19,-44,83,-10,bounce+'38',bounce+'b8'));
    fill(adult?'M103-114Q106-89 129-77L123-70Q112-69 99-76L102-82L99-90Z':
      'M100-106Q105-91 123-80L117-73Q106-73 96-79L101-80L97-84Z',rust+'b6');
    fill(adult?'M104-101Q113-89 124-78L118-77L113-79L108-89Z':'M100-105L123-79L115-78L108-83Z',key);
    fill([lip+1,y+5,lip-17,y+9,lip-8,y+12,lip+1,y+12],rust+'5d');
    fill('M98-131L104-128L103-116L96-120Z',key);
    if(adult) {
      fill('M-9-65Q5-55 15-45L24-44L22-41L44-34L55-32L59-34L63-30Q84-32 89-29L111-35L118-3L54 1L-13-38Z',wash(17,-51,42,-14,'#4c354095','#6137468b','#65323b69'));
      fill('M4-93Q14-76 39-72L20-70L48-60L25-56Q11-65 4-93Z','#a142394f');
      for(let i=0;i<59;i++) {
        const x=i*35.133%114;
        const y=-44+Math.min(29,x*.47)-(i*267.79%10)+drop*.55;
        line([x,y,x+1.3,y-2.5-(i%3)*.6],'#4425398b',.68+(i%3)*.13);
      }
      line('M92-80Q96-77 101-77M101-69Q96-66 95-61M22-57L29-55M17-63L20-62M44-65L49-63',umber,1.08);
      line('M31-68L44-65M99-62L102-65M67-28L76-29',bright,.97);
    }
    if(lit>.001){
      ctx.save();ctx.globalAlpha*=lit;
      fill('M13-184H139V-3H17Z',wash(37,-88,126,-98,key+'00',key+'64',key+'bb'));
      ctx.restore();
    }
  });
  eye(b,a);
  line(adult?'M103-72Q108-74 112-72M114-69L115-70':'M97-76Q100-77 104-74M106-74L108-74',umber,1.48);
  line(adult?'M102-73L99-73M113-68L115-68':'M106-70L104-70',rust,.94);
  lips(b,a,lip,y,part);
  line([70,adult?-9+drop:-13+drop,83,adult?-8.4+drop:-12.1+drop,96,adult?-10+drop:-14+drop,101,adult?-11+drop:-17+drop],key,1.22);
  line(adult?'M111-64L112-59M110-90L123-78M124-77L123-76':'M106-67L106-62M105-96L117-82',key,1.58);
  locks(b,a);
  ear(b,a);
  if(wet>0) {
    ctx.save();ctx.globalAlpha*=wet*.88;
    // Beads stick against the brow and the ear. Larger drops travel with
    // a lag, rather than vertical white streaks below every strand.
    for(const [x,y,r] of [[-41,-64,1.26],[-63,-111,1.63],[11,-98,1.58],[51,-86,1.15],[93,-66,1.2],[33,-132,1.7],[17,-175,1.18]]) {
      const pulse=Math.sin(x+a.t*2.26);
      const dy=y+r*pulse;
      oval(x,dy,r,r*1.71,'#93bfce30','#c7fbffa6',.61);
      line([x-r*.7,dy,x-.29*r,dy-r*1.17],'#f3ffff',.89);
    }
    ctx.restore();
  }
}
