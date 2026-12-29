import type {Brush} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {unit} from '../../../scenery/direction';
import {cut,Plate} from '../citadel/plate';
import {bloom} from '../fire';
import {Pen,mix,V} from '../hearth/brush';
import {drawBody,locate,Person} from '../hearth/figure';
import {bead,ellipse,fleur,gild,metal,pi,tau} from './brass';
import {gates} from './cabin';
import {pennant} from './fabric';
import {part} from './parts';
import {axle,bearing,spool} from './quay';
import {cabinBerth,hinge,landing,length,links} from './tower';

const brass='#c7753e';
const black='#180e19';
const light='#ffce72';
export const summit=2280;
export const arrival=4050;
export const hanger=223;

// Coordinates are shared by the rail, bogie and suspended car. The summit
// has a curved saddle between the two catenary approximations.
function climb(x:number):number {return -.23*x-.000109*x*x;}
function descend(x:number):number {
  const k=x-summit;
  return climb(summit)+.501*k-.000087*k*k;
}
export function elevation(x:number):number {
  const a=summit-84,b=summit+84;
  if(x<a)return climb(x);
  if(x>b)return descend(x);
  const t=unit((x-a)/(b-a)), r=1-t;
  const m=-.23-.000218*a,n=.501-.000174*(b-summit);
  return mix(climb(a),descend(b),t*t*(3-2*t))+(b-a)*t*r*(r*m-t*n);
}
export function pitch(x:number):number {
  return Math.atan2(elevation(x+13)-elevation(x-13),26);
}
export const socketX=cabinBerth+110;
export const socketY=landing-hanger+elevation(arrival+110)-elevation(arrival);
export const propX=hinge-length+6;

/** The twists alternate over and under a solid core. First and last marks
 * are pinned to the same endpoints even after the strands have broken. */
export function cable(p:Plate,points:number[],w:number,shine=true):void {
  p.line(points,black,w*1.39);
  p.line(points,'#713a28',w*.97);
  p.line(points,'#b57347',w*.56);
  p.line(points,'#382027',w*.31);
  if(!shine)return;
  const nick=new Path2D(),ridge=new Path2D(),lay=new Path2D(),shineLine=new Path2D();
  const matrix=p.c.getTransform();
  const close=unit((w*Math.hypot(matrix.a,matrix.b)-8)/9);
  const pitch=w*.83;
  let span=0;
  for(let i=2;i<points.length;i+=2){
    const x0=points[i-2],y0=points[i-1],dx=points[i]-x0,dy=points[i+1]-y0;
    const d=Math.hypot(dx,dy);
    if(d<.005) continue;
    const u=dx/d,v=dy/d;
    for(;span<d;span+=pitch){
      const a=x0+u*span,b=y0+v*span;
      const x=a+v*w*.48,y=b-u*w*.48;
      nick.moveTo(x,y);
      nick.bezierCurveTo(x+.29*w*u,y+.29*w*v,a+(.33*u-.23*v)*w,b+(.33*v+.23*u)*w,
        a+(.71*u-.45*v)*w,b+(.71*v+.45*u)*w);
      cut(ridge,x+u*w*.19,y+v*w*.19,a+(.57*u+.08*v)*w,b+(.57*v-.08*u)*w);
      if(close){
        for(let j=1;j<=3;j++){
          const r=j*.193;
          const a1=x+u*w*r,b1=y+v*w*r;
          const path=j===2?shineLine:lay;
          path.moveTo(a1,b1);
          path.bezierCurveTo(a1+u*w*.26,b1+v*w*.26,a+((r+.33)*u-.23*v)*w,b+((r+.33)*v+.23*u)*w,
            a+((r+.74)*u-.44*v)*w,b+((r+.74)*v+.44*u)*w);
        }
      }
    }
    span-=d;
  }
  p.line(nick,'#210f1d',w*.17);
  if(close){
    p.c.save();p.c.globalAlpha*=close;
    p.line(lay,'#401b20',w*.053);
    p.line(shineLine,'#ee9654',w*.049);
    p.c.restore();
  }
  p.line(ridge,'#ffcb72',w*.099);
}

// Anchor the helix at the station, not the edge of the moving crop.
const rail:number[]=[],guide:number[]=[];
for(let x=-109;;x=Math.min(arrival+110,x+11)){
  const y=elevation(x)-hanger;
  rail.push(x,y);
  guide.push(x,y-11-19*Math.sin(x*pi/arrival)**2);
  if(x>=arrival+110)break;
}

function saddle(p:Plate,v:number):void {
  const c=p.c;
  c.save();c.translate(summit,v);
  for(const d of [-1,1]){
    c.save();c.scale(d,1);
    p.fill([12,-141,48,-151,19,-75,55,23,47,32,5,-53],
      metal(p,6,48,'#3d1d20','#6e3924',black),black,3.1);
    gild(p,[17,-119,43,-136,14,-76,48,24],1.96);
    for(let k=0;k<3;k++){
      const y=-71+21*k;
      p.line([22,y,0,y+23],black,6.12);
      p.line([22,y,0,y+23],brass,2.1);
    }
    bead(p,12,-86,4.01);
    c.restore();
  }
  p.fill([-24,-134,24,-134,19,-77,15,-31,22,71,-22,71,-14,-33,-18,-81],
    metal(p,-23,24,black,'#864123',black,'#ad7132','#381d25'),black,3);
  for(const y of [-85,-64,-32,4]){
    p.fill([-26,y,24,y,28,y+7,-28,y+7],metal(p,-28,28,'#442120','#955429','#35202a'),black,2);
    p.line([-23,y+1,23,y+1],light,1.1);
    bead(p,0,y+4,2.7);
  }
  c.restore();
}

export function rails(c:Brush,f:ReelFrame,start:number,end:number):void {
  const p=new Plate(c,1658);
  const a=Math.max(-109,Math.floor(start/64)*64),b=Math.min(arrival+110,Math.ceil(end/64)*64);
  if(a>=b)return;
  if(a<=summit+134&&b>=summit-134){
    const v=elevation(summit);
    saddle(p,v);
    part(c,f,'pier',summit,v-85,1.38);
    p.fill([summit-85,v-165,summit+83,v-165,summit+58,v-143,summit+42,v-108,
      summit-34,v-103,summit-56,v-139],metal(p,summit-83,summit+83,black,brass,'#4b2420',black),black,4);
    gild(p,[summit-78,v-159,summit+75,v-159],2.21);
    gild(p,[summit-42,v-121,summit+48,v-126],2.1);
    for(let i=-2;i<=2;i++){
      const u=summit+i*34;
      p.line([u,v-117,u,elevation(u)-hanger+14],black,6.2);
      p.line([u+.7,v-131,u+.7,elevation(u)-hanger+12],brass,2.37);
      part(c,f,'pulley',u,elevation(u)-hanger+17,.68,pitch(u));
    }
    pennant(p,f.seconds,summit,v-79,-168,34,1.41);
    bloom(c,summit,v+25,48,.63);
  }
  p.line(guide,black,3.94);
  p.line(guide,'#a16a4a',1.34);
  cable(p,rail,7.62);
  if(a<0)gild(p,[-109,elevation(-109)-hanger,-135,-217,-145,-223],6.11);
}

/** A stay suspends the swinging end of the landing. The collar and its
 * sprocket remain on the tower when the cable pulls loose. */
export function headstock(c:Brush,f:ReelFrame,reel:number,stay=true):void {
  const p=new Plate(c,5961);
  c.save();
  c.translate(socketX,socketY);
  const run=-271-socketX;
  const mount=[run-12,-112,run+14,-119,run+14,108,run+4,126,run-12,112];
  p.fill(mount,metal(p,run-12,run+14,black,'#7d3e21','#3d1c28'),black,2.65);
  p.line([run-8,-104,run-8,111],brass,1.49);
  for(const h of [-88,-58,-23,19,66,97])bead(p,run,h,3.13);
  for(let k=0;k<7;k++){
    const a=(k+1)/8, b=(k+2)/8;
    gild(p,[run*a,-107*a,run*b,9*b,run*a,104*a],1.63,'#9b5c37');
  }
  for(const [x,y] of [[run,9],[run,107],[run,-106]]){
    p.line([0,0,x,y],black,9.81);
    p.line([0,0,x,y],'#854632',5.25);
    p.line([0,-1,x,y-1],'#e8a560',1.24);
    bead(p,x,y,4.86);
  }
  if(stay){
    cable(p,[-9,12,propX-socketX,landing-socketY],5.37);
    gild(p,[-17,34,propX-socketX-5,landing-socketY-11],1.31);
  }
  p.fill([-23,-1,-14,-22,10,-29,39,-32,45,-20,22,16,9,34,-19,36],
    metal(p,-26,48,'#351a20','#813c21','#563023','#301c24'),black,3.21);
  gild(p,[-14,24,9,26,34,-17,10,-22],2.63);
  part(c,f,'pulley',0,0,1.31,reel);
  bead(p,0,0,4.76);
  c.restore();
}

const contact=(a:Readonly<V>,b:Readonly<V>)=>Math.atan2(b[1]-a[1],b[0]-a[0])+pi*.5;
export function clockwork(c:Brush,f:ReelFrame,turn:number):void{
  // Phase each tooth against the trough in the mating pitch circle.
  const alpha=contact(axle,bearing);
  const beta=contact(bearing,spool);
  const pinion=alpha+pi+(alpha-turn)*2-tau*.5/24;
  const pawl=beta+pi+(beta-pinion)*1.5-tau*.5/16;
  part(c,f,'wheel',...axle,1,turn);
  part(c,f,'pinion',...bearing,1,pinion);
  part(c,f,'pawl',...spool,1,pawl);
}

function bogie(c:Brush,f:ReelFrame,angle:number,dist:number):void {
  const p=new Plate(c,3762);
  c.save();
  c.rotate(angle);
  const metalwork=metal(p,-45,45,'#683021','#bf743e','#4a2520','#995332','#522b25');
  p.fill([-47,-22,-39,-48,-27,-54,25,-54,42,-42,47,-19,21,-7,-22,-6],metalwork,black,2.42);
  for(const dir of [-1,1])part(c,f,'pulley',dir*24,-24,1,dist/21);
  p.fill([-36,-24,-28,-30,-16,-26,-2,-14,15,-26,26,-30,35,-25,10,11,2,19,-11,12],
    metalwork,black,2.46);
  gild(p,[-32,-22,-4,-1,3,6,25,-18],2.2);
  bead(p,24,-24,4.61);
  bead(p,-24,-24,4.68);
  p.fill(ellipse(0,7,11),metalwork,black,2.26);
  fleur(p,0,7,7.4);
  c.restore();
}

/** Coordinates of the rider are relative to the floor, so the foot stays
 * on its boards during the suspension's follow-through. */
export function carriage(c:Brush,f:ReelFrame,x:number,lean:number,closed:number,
                         child?:Person,wind=1):void {
  const t=f.seconds;
  const p=new Plate(c,4577);
  const y=elevation(x)-hanger;
  c.save();
  c.translate(x,y);
  bogie(c,f,pitch(x),x*1.064);
  c.rotate(lean);
  for(const d of [-1,1]){
    links(p,d*6,13,d*54,110,1.2,13,3.4);
    p.line([d*7,14,d*53,109],'#f9b25284',.82);
  }
  p.fill([-3,14,3,14,3,74,10,82,-10,82,-3,74],
    metal(p,-4,5,'#58291f','#db8b43','#53271d'),black,1.94);
  gild(p,'M0 20Q-21 28-9 55L-2 65M1 20Q21 29 9 56L1 65',2.98);
  gild(p,'M-3 41Q-24 67-5 75Q4 82 13 66Q19 56 6 42',2.4);
  bead(p,0,43,6.1);
  c.translate(0,hanger);
  pennant(p,t*1.12,-48,-119,-117,19,wind);
  pennant(p,t+.71,-48,-113,-99,9,wind);
  bloom(c,0,-49,157,.56+.064*Math.cos(t*3.59));
  part(c,f,'rear');
  if(child) {
    const pen=new Pen(c);
    pen.pool(child.x,child.y-1,27,5.4,'#1d0c10d1','#12091700');
    drawBody(pen,locate(child));
  }
  // Fold both side grilles into their lintels while the rider passes.
  c.save();
  if(closed<.999){
    const opening=88*(1-closed);
    c.beginPath();c.rect(-86,-151,172,214);
    for(const x of [-81,44])c.rect(x,-88,37,opening);
    c.clip('evenodd');
  }
  part(c,f,'front');
  c.restore();
  gates(p,closed);
  bloom(c,-66,-37,38,.21+.07*Math.cos(t*3.4));
  c.restore();
}
