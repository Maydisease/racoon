import {Brush,crop} from '../../../scenery/paint';
import {cut,Plate} from '../citadel/plate';
import {collar,lancet,pane,pin} from '../citadel/masonry';
import {Pen} from '../hearth/brush';
import {bloom} from '../fire';
import {basalt,buttress,rust,shaft,slate,viaduct} from './basalt';
import {bead,ellipse,fleur,gild,metal,radial,wear} from './brass';
import {beacon} from './ferry';
import {links} from './tower';

const ink='#1c101a',trim='#e79a3c',hot='#ffea9a';
const lapis='#28243a',red='#901f22';

/** The neighbours make different hulls from the same sheet of amber paper.
 * Each fold has two faces, an inner light and a strip of unpainted gold. */
export function votive(c:Brush,t:number,type:number,small=true):void {
  const p=new Pen(c,8626);
  p.begin(0,0);
  const shell=metal(p,-66,66,'#652d1a','#ffaa23','#81412d','#361827','#dc8b31','#713819');
  const span=type===0?47:type===1?51:54;
  const v=type===2?8:0;
  if(type===1) {
    p.shape('M-64-26L-40-18 2-20 18-14 49-19 62-28 50-11 18 5 -31-1Z',lapis,ink,2.2);
    gild(p,'M-50-16L-49-63 M-49-61Q-26-53-15-36 M-49-55Q-63-49-56-43 Q-48-37-53-48',1.62);
    p.shape('M-47-58Q-17-51-9-20L-49-31Q-34-45-47-58Z',p.wash(-60,-23,hot,'#ef8626',red),ink,1.56);
    p.stroke('M-46-55Q-33-45-41-35L-17-27 M-40-53Q-32-48-25-39',hot,1.22);
    fleur(p,-31,-39,5);
    p.shape('M-51-61L-66-58 -61-55 -71-51 -61-51 -51-50Z',red,ink,1.13);
    p.stroke('M-51-61L-66-58',trim,.84);
    bead(p,-49,-62,2.11);
  }else{
    for(const d of [-1,1]){
      p.begin(0,0,1,0,d===1?1:-1);
      if(type===0) {
        p.shape('M18-5L36-42 64-47 46-16 17 3Z',
          p.wash(-48,2,hot,'#d94215','#8b2323'),ink,1.74);
        p.stroke('M23-3L40-38 61-45 46-22',trim,1.03);
        p.shape('M16 0L43-30 57-29 39-10Z',red,ink,1.36);
        p.stroke('M23-4L44-27 55-28',hot,.91);
        p.shape('M24-8L37-49 65-58 61-52 54-52 62-50 51-45 44-45 53-43 40-32Z',
          p.grad(31,-23,62,-54,'#6b3421','#f28c23','#ffea73'),ink,1.32);
        p.stroke('M31-25L39-45 62-56M38-38L46-42',hot,.97);
      }else{
        gild(p,'M13-8Q58-17 50-45Q48-52 45-47Q41-43 52-41M42-5L60-44',1.85);
        p.shape('M35-18L45-37 64-50 56-37 32-5Z',red,ink,1.27);
        p.stroke('M38-14L46-35 61-47',hot,1.05);
      }
      p.end();
    }
  }
  bloom(c,v,-22,60,.72);
  if(type===2){
    beacon(p,t-.25,0,-28,.82,1,small);
    beacon(p,t+.47,-24,-17,.54,.89,small);
    beacon(p,t-.67,24,-17,.54,.97,small);
  }else beacon(p,t,type===1?13:0,-21,type===0?.97:.92,1,small);
  p.shape('M-66-21Q-43-7 0-8Q43-9 67-24L49 2 18 18 -2 22 -29 15 -53 3Z',shell,ink,1.94);
  for(const d of [-1,1]){
    p.begin(0,0,1,0,d===1?1:-1);
    p.fill([1,-7,span,-13,61,-19,46,1,18,15,0,19],
      p.wash(-20,22,'#993a23',type===1?lapis:'#661e22','#230f1b'),ink,1.55);
    p.fill([1,17,23,-6,52,-11,34,3,19,13],
      p.grad(4,15,46,-9,'#ffd260','#e18123','#8c411f'),ink,1.05);
    p.line([3,16,23,-3,49,-10,33,2],hot,.92);
    p.stroke('M16 9Q26-1 38-6M40 3L55-7 61-17',trim,1.42);
    p.shape('M3 8L14 1 30-1 17 11 0 17Z',shell,ink,1.26);
    p.stroke('M6 10L16 4 25 2',hot,1.21);
    bead(p,34,-9,1.94);
    p.end();
  }
  gild(p,'M-65-22C-34-3 27-3 65-23',2.21);
  gild(p,'M-53 3Q-27 19 0 22Q32 16 48 2',1.65);
  p.shape('M-9 0L0-9 9 1 6 14 0 21 -7 12Z',radial(p,-2,0,18,hot,trim,red),ink,1.45);
  fleur(p,0,5,5.21);
  bead(p,0,22,2.07);
  p.end();
}

const width=1082;
// A continuous sequence of tall traceried arches. The first and last shafts
// overlap the next tile at the centre of the pier.
export const arcadePitch=width;
export const arcade=crop((c:Brush)=>{
  const p=new Plate(c,782614);
  c.save();
  c.lineJoin='round';
  viaduct(p,{a:0,b:width,spans:1,y:-139,end:-139,taper:0,bed:1358,piers:.211,stone:basalt});
  const arc=lancet(width/2,4,width*.79,501,488);
  p.line(arc,'#110a14',43);
  p.line(arc,basalt.wall,34);
  p.line(arc,basalt.side,18);
  p.line(arc,rust.lit,4.67);
  const notches=new Path2D();
  for(const d of [-1,1]){
    c.save();
    if(d===1){c.translate(width,0);c.scale(-1,1);}
    for(let k=0;k<6;k++){
      const x=-114+k*44,y=99+3*k;
      shaft(p,x,y,36,1318,slate);
      pin(p,x,y-278+k*9,26,1074,basalt);
      collar(p,x,426+k*8,46,rust,6.4);
    }
    buttress(p,12,56,1193,87,basalt);
    buttress(p,91,458,833,65,rust);
    for(let k=0;k<6;k++){
      const x=135+k*39;
      const u=(x-127)/329;
      const h=286*(1-u)**2+26;
      pane(p,x,-46,33,h,slate);
      p.line([x,-21,x,h-8],basalt.side,5.61);
      p.line([x+.53,-22,x+.53,h-11],'#bc7854',1.42);
    }
    for(let k=0;k<4;k++)collar(p,14,121+k*271,248,basalt,9.1);
    gild(p,[134,-67,375,-67,381,-47],2.14);
    c.restore();
    for(let j=0;j<=49;j++){
      const u=j/49,xx=width/2+d*(2*u-u*u)*width*.395;
      const y=4+488*(.68*u+.32*u*u);
      cut(notches,xx-17*d*u,y+(1-u)*14,xx+29*d*u,y-(1-u)*34);
    }
  }
  p.line(notches,'#110c19',3.22);
  p.fill([488,-76,581,-77,579,-12,540,59,501,-8],metal(p,491,578,basalt.side,rust.wall,basalt.side),ink,5.12);
  gild(p,[497,-62,569,-65,568,-14,540,44,512,-8,497,-62],3.1,trim,'#4d2420');
  fleur(p,540,-25,29,'#231414');
  links(p,108,251,296,70,86,22,5.56);
  links(p,978,261,804,63,89,24,5.56);
  c.restore();
},[-145,-183,1372,1463],.96);

function pillar(p:Plate,x:number,y:number,w:number,h:number):void {
  const s=x-w*.5,r=x+w*.5;
  const frame=[s,y,r,y,r-6,y+h,s+4,y+h];
  const face=metal(p,s,r,basalt.side,rust.lit,rust.wall,'#38212a','#130d17',basalt.wall);
  p.fill(frame,face,ink,3.72);
  const stone=new Path2D();
  for(let j=0;j<h;j+=31) {
    const v=y+j;
    cut(stone,s,v,r,v+1);
    cut(stone,x+11,v,x+10,v+24);
  }
  p.line(stone,basalt.ink,1.4);
  for(const d of [-.31,-.16,.23,.39]){
    const a=x+d*w;
    p.line([a,y,a-1,y+h],ink,w*.041);
    p.line([a+.71,y,a-.33,y+h],rust.lit,w*.021);
  }
  wear(p,frame,s,y,w,h,Math.min(8900,w*h*.082));
  for(let a=0;a<4;a++)collar(p,x,y+6+14*a,w*(1.28-.07*a),slate,11.3);
}

export const loggia=crop((c:Brush)=>{
  const p=new Plate(c,92168);
  c.save();
  c.lineJoin='round';
  const dark=basalt.side;
  pillar(p,406,-810,137,936);
  p.fill([418,-913,703,-913,704,149,427,142],metal(p,416,699,dark,'#753623','#37212a'),ink,4);
  for(let k=0;k<6;k++){
    const a=439+k*41;
    pane(p,a,-739,36,76,rust);
    gild(p,[a,-749,a-7,-759,a,-772,a+7,-759,a,-749],1.6,trim);
  }
  const canopy='M-164-696L-103-813 714-838 713-592 393-587 357-561 307-553 263-614 75-657Z';
  p.fill(canopy,p.wash(-839,-554,dark,basalt.wall,rust.wall,basalt.side),ink,4.61);
  for(let k=0;k<5;k++){
    const y=-778+k*24;
    p.line([-101,y,352,y+54,382,y+73,727,y+79],ink,11.13);
    p.line([-101,y-2,352,y+52,382,y+71,727,y+77],k%2?rust.lit:slate.lit,2.76);
  }
  wear(p,canopy,-124,-829,859,233,6218);
  gild(p,'M-157-692Q118-649 266-615 L306-554 359-565 394-589 H714',5.13,'#e59e54');
  gild(p,'M309-548Q299-468 366-473 L361-383 Q297-412 317-436 C327-450 338-431 329-427',4.81);
  pillar(p,419,-542,173,702);
  links(p,5,-662,253,-605,143,34,4.64);
  links(p,-81,-683,-81,-552,1.27,16,5.43);
  links(p,263,-616,264,-448,1.27,17,5.42);
  const face=[-273,22,-216,-31,723,-31,726,370,-157,372,-173,208,-253,91];
  p.fill(face,p.wash(-33,309,rust.lit,basalt.side,slate.wall,basalt.ink),ink,3.4);
  for(let k=0;k<13;k++) {
    const x=-224+k*78;
    pane(p,x,42,72,190,basalt);
    fleur(p,x,56,9);
    gild(p,[x-6,118,x,74,x+6,117],2.53,'#ba7544');
  }
  wear(p,face,-272,-26,1005,314,7409);
  p.fill([-279,12,-245,-26,718,-25,720,19,-270,29],metal(p,-223,695,slate.wall,rust.lit,rust.wall,dark),ink,3.66);
  for(let x=-267;x<701;x+=41){
    p.line([x,21,x+24,-25],ink,1.73);
    p.line([x+3,22,x+27,-25],rust.edge,1.14);
  }
  p.line([-272,16,710,15],ink,6.26);
  p.line([-277,14,710,13],rust.edge,2.59);
  for(const [x,y] of [[-238,12],[396,10]]){
    const h=112;
    pillar(p,x,y-h,37,h+33);
    p.fill(ellipse(x,y-h-3,28,5),rust.wall,ink,2.11);
    p.line([x-25,y-h-5,x+23,y-h-5],trim,2.1);
  }
  c.restore();
},[-302,-891,1015,1243],1.06);
