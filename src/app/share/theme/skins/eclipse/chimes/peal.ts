import {ease,reach} from '../../../scenery/direction';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import type {Reel,ReelFrame} from '../../../scenery/reel';
import {landing} from '../airway/tower';
import {bank,cinders,landingStage,neighbourhood,sky,spire,swarf} from '../airway/support';
import {headstock} from '../airway/haul';
import {raven,rook} from '../descent/raven';
import {bloom} from '../fire';
import {mix,Pen} from '../hearth/brush';
import {costumes,witnesses} from '../hearth/crowd';
import {actor} from '../hearth/stage';
import {chamber,roomSky,bronze} from './clock';
import {rays} from './gallery';
import {pawl,rust} from './pawl';
import {chimes} from './wind';
import {chorus,stroke} from './haul';

// The step, gear and bird shots look through different lenses at the same
// performance. In the lock view pick the clear side of the actual form.
function lens(f:ReelFrame) {
  const t=f.time;
  const left=(x:number,d=149)=>sight(f,x,'left',d);
  const right=(x:number,d=153)=>sight(f,x,'right',d);
  if(t<6.77) {
    const q=travel(t,3.38,6.91);
    return [834-37*q,399+19*q,right(1181-116*q,209),474+81*q,2.56+.54*q,-.025+.034*q];
  }
  if(t<10.41) {
    const q=travel(t,6.48,10.57);
    return [164+281*q,502,f.panel?left(234-121*q,119):472+106*q,449+22*q,1.44+.26*q,.013-.021*q];
  }
  if(t<13.21) {
    const [x,y]=track(t,[[10.17,561,556],[11.77,609,694],[12.33,621,718],[13.54,593,600]]);
    return [x,y,left(420-73*ease(10.42,13.4,t)),588,2.37+.4*ease(10.39,13.72,t),-.027];
  }
  if(t<16.55) {
    const q=travel(t,13.11,16.73,.23);
    return [608,524-62*q,f.panel?left(366,157):693+77*q,561-139*q,(f.panel?3.02:4.09)-1.47*q,-.037+.065*q];
  }
  if(t<20.51) {
    const q=travel(t,16.43,20.63);
    if(f.panel) {
      const centre=right(1311,235);
      const room=Math.min(f.view[0]+f.view[2]-centre,centre-f.panel.right);
      return [1140+19*q,457+39*q,centre,435+51*q,Math.max(.99,Math.min(1.58,room/176))+.18*q,.021-.04*q];
    }
    return [1150-26*q,457+39*q,828+115*q,435+51*q,2.03+.47*q,.021-.04*q];
  }
  if(t<24.03) {
    const q=travel(t,20.27,24.51);
    return [633,435+96*q,f.panel?left(423-43*q,195):712-119*q,412+71*q,1.51+.41*q,-.031+.062*q];
  }
  if(t<26.15) {
    const q=travel(t,23.91,26.49);
    return [794,226+7*q,f.panel?right(1301+36*q,189):762+133*q,481+44*q,4.45+1.3*q,.081-.167*q];
  }
  if(t<29.37) {
    const q=travel(t,26.02,29.57);
    return [695-134*q,393+132*q,f.panel?left(316+42*q):761-120*q,437+64*q,2.06+.59*q,-.046+.071*q];
  }
  if(t<33.62) {
    const q=travel(t,29.18,33.79);
    const z=f.panel?Math.min(1.71,(right(1278)-left(308))/521):1.33-.272*q;
    return [854,445,793,438+40*q,z,.034-.04*q];
  }
  if(t<37.98) {
    const q=travel(t,33.44,38.16);
    if(f.panel) {
      const room=f.panel.left-f.view[0];
      // The child's gaze leads into the linked hands on the bell rope.
      const z=Math.max(.85,Math.min(2.71+.79*q,(room-24)/(282-18*q)));
      return [567+7*q,506+68*q,f.view[0]+room*.5,504+47*q,z,.021-.063*q];
    }
    return [517+23*q,506+68*q,494+144*q,504+47*q,3.12+1.83*q,.021-.063*q];
  }
  if(t<40.69) {
    const q=travel(t,37.73,40.92,.23);
    return [772+10*q,231-16*q,f.panel?left(302+14*q,198):596+114*q,486+55*q,5.71-2.64*q,-.113+.169*q];
  }
  if(t<44.82) {
    const q=travel(t,40.51,45.01);
    const meet=ease(42.02,43.98,t);
    if(f.panel) {
      const room=f.view[0]+f.view[2]-f.panel.right;
      const z=Math.max(1.01,Math.min(2.64,(room-25)/(291+30*meet)));
      return [1219-152*meet,373+13*q,f.panel.right+room*.5,456+21*q,z*(1+.069*q),.026-.044*q];
    }
    return [1193-124*meet,373+10*q,903-123*meet,459+40*q,2.76+.29*q,.032-.049*q];
  }
  const q=travel(t,44.66,47.39);
  return [568+84*q,498-53*q,f.panel?left(319-107*q,134):539-62*q,551-81*q,2.42-1.21*q,.026-.045*q];
}

function villagers(p:Pen,f:ReelFrame) {
  const t=f.time;
  const pass=travel(t,6.74,14.31,.24);
  const atlas={...f,layers:[...f.layers.slice(0,3),f.layers[9]]};
  // An aisle stays clear between the two groups. A front row would hide
  // the smallest hands in the shot where they find the second rope.
  p.begin(-610+92*pass,262,.612);
  witnesses(p,atlas,t,pass,1);
  p.end();
  p.begin(2302-123*pass,219,.673,0,-1);
  witnesses(p,atlas,t,pass,-1);
  p.end();
}

function chamberShot(p:Pen,f:ReelFrame) {
  const t=f.time,c=p.ctx;
  const [fx,fy,x,y,z,roll]=lens(f);
  const s=stroke(t);
  const hit=reach(t,39.31,39.52,39.63,40.29);
  roomSky(p,f,.28+s.glare*.81);
  c.save();
  aim(c,fx,fy,x+hit*8*Math.cos(t*34),y+hit*7*Math.sin(t*43),z,roll+.012*hit*Math.sin(t*33));
  chamber(p,f,s.turn,s.glare,s.lift,s.chirp,s.eye);
  pawl(p,s.power,s.unlock,s.shake*.43);
  chimes(p,t,.11+s.power*.23+s.beam*.77);
  if(t>=6.77 && (t<10.41||t>=20.51&&t<24.03||t>=29.37&&t<33.62||t>=44.82))villagers(p,f);
  // Avoid drawing the five off-camera faces during the very close inserts.
  if(t<24.03||(t>=26.15&&t<37.98)||t>=44.82)chorus(p,f,s);
  for(const [strike,force] of [[23.61,.38],[30.57,.68],[39.5,1.84]]) {
    const time=t-strike;
    rust(p,time,force);
    swarf(c,time,778,245,-96,49,force,Math.round(47*force));
    bloom(c,782,244,175,reach(time,-.051,.07,.178,.77)*.73*force);
  }
  if(t>39.42) {
    for(let i=0;i<7;i++) {
      const a=t-39.47-i*.27;
      const x=781+65*i,y=247-55*Math.sin(i*.65);
      swarf(c,a,x,y,-47,122,1.16,33);
      bloom(c,x,y,169,reach(a,.02,.15,.29,.89)*.39);
    }
    const call=s.chirp;
    bloom(c,1138,376,237,.41*call);
    if(t>41.46){
      // Let the living bird arrive on the second chirp and answer the
      // third. Hold the two beaks apart while it brakes with the wings.
      const [x,y]=track(t,[[41.46,141,736],[42.41,563,529],[43.06,860,405],[43.58,938,391],
        [44.17,967,411],[44.53,978,408],[44.81,984,379],[45.39,1061,253],[47,1688,-252]]);
      const brake=reach(t,42.93,43.82,44.59,45.12);
      const phase=t*10.41+2.91*ease(42.7,44.8,t);
      const answer=reach(t,43.17,43.31,43.41,43.59)+reach(t,44.38,44.55,44.68,44.81);
      raven(p,{t:f.seconds,x,y:y+3.1*Math.sin(phase-.42)*brake,face:1,tag:1,phase,beat:.66+.21*brake,lift:1,
        scale:.88,angle:-.11+.17*brake+.058*Math.sin(t*4.2),look:-.32+.43*brake+.21*answer,
        call:answer,blink:blink(t,43.82)});
    }
  }
  rays(p,t,s.glare,t*.19);
  c.restore();
  cinders(c,t,-29*t,-36*t,111,.31+.61*s.glare);
}

function terrace(p:Pen,f:ReelFrame,after:boolean) {
  const c=p.ctx,t=f.time;
  const u=after?travel(t,46.71,50.11,.12):travel(t,-.4,4.19);
  sky(f,-23-35*u);
  c.save();c.globalAlpha=after?.9:.86;f.blit(8);c.restore();
  neighbourhood(c,f,-214+183*u,76-73*u,1.17,.29);
  bank(c,f,724-346*u,732,2581,664,.77,-.091);
  const z=after?1.15+.92*u:1.41-.55*u;
  const focus=sight(f,after?1197+96*u:1160-38*u,'right',178);
  const y=after?558+109*u-356*z:707+136*u-landing*z;
  const x=after?focus:focus-157*u;
  const turn=(t-50.36)*Math.PI/1.896;
  const strength=after?ease(46.87,50.04,t):0;
  p.begin(x,y,z);
  spire(c,f,1.08,.92,.172*Math.sin(turn-.48)*strength,.575*Math.cos(turn)*strength);
  landingStage(c,f,-.86);
  headstock(c,f,-.24,false);
  if(!after){
    const locals={...f,layers:[...f.layers.slice(0,3),f.layers[9]]};
    p.begin(-91,landing-170,.21);
    witnesses(p,locals,t,1);
    p.end();
    const px=244-171*u;
    actor(p,{role:'child',x:px,y:landing,t:f.seconds,height:85,face:-1,torn:1,
      step:u*6.37,pace:.71,wind:.84,look:.96,raise:.82,carry:'both'},true);
  }
  p.end();
  if(after){
    for(let j=0;j<36;j++){
      const k=(t-46.99-j*.016)*(.27+.069*Math.cos(j*4.22));
      if(k<=0) continue;
      rook(p,1134-k*(1037+421*Math.sin(j)),617-469*k+149*Math.sin(j*64+k*2)-89*k*k,
        (5.7+19.3*k)*(.68+.38*Math.cos(j*33)),t*(8.4+.81*Math.cos(j))+j*.724,.17*Math.cos(j));
    }
  } else {
    const [bx,by]=track(t,[[-.38,-182,615],[1.47,388,354],[2.81,917,477],[4.17,1455,184]]);
    raven(p,{t:f.seconds,x:bx,y:by,face:1,tag:1,phase:8.66*t,lift:1,beat:.93,angle:.26*Math.cos(t*2.33),
      scale:mix(1.84,.59,u),look:.06,call:reach(t,2.36,2.45,2.62,2.92)});

  }
  bank(c,f,391-431*u,967+41*u,2004,564,.52);
  cinders(c,t,-79*t,-63*t,153,.89);
}

export const peal:Reel={
  layers:[...bronze,costumes],
  draw(c,f) {
    const p=new Pen(c);
    if(f.time<3.68||f.time>=46.95)terrace(p,f,f.time>=46.95);
    else chamberShot(p,f);
  },
};
