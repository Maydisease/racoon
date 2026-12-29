import {Brush,crop} from '../../../scenery/paint';
import {lancet} from '../citadel/masonry';
import {cut,Plate} from '../citadel/plate';
import {ellipse,metal,pi,radial} from './brass';
import {links,westChain} from './tower';

// The anchorage, west stair and bedrock are all on the same wall. At the
// closest cut one unit is nearly nine screen pixels. Only this strip needs
// a second, fine-grained impression; the rest of the tower stays shared.
const ink='#100f20',slate='#2a2336',ochre='#ae6a4d',cool='#918aa3';
const copper='#744640',black='#0b0917',rust='#422632';

type Pier=readonly [x:number,width:number,top:number,base:number];
type Ledge=readonly [x:number,width:number,y:number,dir:number];
// Centre, width, upper and lower courses. The last three descend into rock.
export const piers:readonly Pier[]=[
  [-622,31,324,726],[-589,13,384,716],[-510,17,332,684],[-484,36,252,676],[-428,22,298,655],
  [-351,48,149,1258],[-302,22,477,1258],[-268,32,509,1258],[-200,18,593,1258],
  [-623,21,768,1258],[-538,23,724,1258],[-435,29,695,1258],
];
export const ledges:readonly Ledge[]=[
  [-622,34,325,1],[-622,35,465,1],[-484,41,253,1],[-484,42,419,1],
  [-484,45,615,-1],[-428,24,560,-1],[-351,53,337,-1],[-351,56,466,-1],
  [-351,53,738,-1],[-302,27,703,1],[-268,38,659,1],[-623,27,826,1],
  [-538,27,927,1],[-435,32,805,-1],[-435,34,1108,-1],
];

/** Chisel marks collect against a seam; the rubbed leading edge gets only
 * a few sharp copper chips. Keeping clusters sparse avoids a noise wash. */
function tooth(p:Plate,x:number,y:number,w:number,h:number,density=1):void {
  const soot=new Path2D(),lit=new Path2D(),scuff=new Path2D();
  for(let i=0;i<w*h*density*.029;i++){
    const a=p.rnd(x,x+w),b=p.rnd(y,y+h);
    const d=p.rnd(.25,2.28),tilt=p.rnd(-.43,.02);
    const frost=p.rnd()>.76;
    for(let j=0;j<4;j++){
      const u=a+j*.42,v=b+p.rnd(-.83,.49),l=d*p.rnd(.23,1.65);
      cut(j&&frost?lit:soot,u,v,u+l*tilt,v+l);
    }
    if(p.rnd()>.72){
      cut(scuff,a-.71,b,a+d*.76,b-.33);
      cut(soot,a-.73,b-.31,a+d*.78,b-.64);
    }
  }
  p.line(soot,'#0c0a18a1',.34);
  p.line(lit,'#b8abb954',.21);
  p.line(scuff,'#e995696f',.26);
}

function recess(p:Plate,x:number,y:number,w:number,base:number):void {
  if(base<=y+w)return;
  const shade=lancet(x,y,w,base,w*1.34);
  p.fill(shade,p.wash(y,base,black,ink,'#21192a'),black,.98);
  p.line(lancet(x,y-1.55,w+2,base,w*1.34),copper,.48);
  p.line(lancet(x,y+1,w-1,base,w*1.34),'#4c3d4d',.62);
  p.line([x-w*.45,y+w,x-w*.45,base-.21],ochre,.27);
  p.line([x-w*.39,y+w*1.24,x-w*.39,base],black,.62);
  p.line([x+w*.27,y+w*.92,x+w*.27,base],'#2e263b',.57);
  if(w<6.2)return;
  p.fill(ellipse(x,y+w*.83,w*.2),ink,copper,.55);
  p.line(ellipse(x-.21,y+w*.79,w*.12),cool,.26);
  for(const d of [-1,1]){
    const a=x+d*w*.219;
    p.line(lancet(a,y+w*1.11,w*.39,base,w*.59),'#67515e',.52);
    p.line([a,y+w*1.66,a,base],rust,.39);
  }
  for(let yy=y+w*1.86;yy<base;yy+=w*.97){
    p.line([x-.45*w,yy,x+.43*w,yy-.41],black,.68);
    if(p.rnd()<.38)p.line([x-.42*w,yy+.39,x-.04*w,yy+.15],copper,.34);
  }
}

const grade=-197/513;
export function pierFoot(x:number,base:number):number {
  return base<740 ? 739+(x+697)*grade : base;
}

function pier(p:Plate,[x,w,y,base]:Pier):void {
  const a=x-w*.5,b=x+w*.5;
  const lower=y>692;
  const c=p.c;
  c.save();
  if(base<740){
    const floor=pierFoot(x,base);
    c.beginPath();
    c.moveTo(a-3,y-3);c.lineTo(b+3,y-3);
    c.lineTo(b+3,floor+(w*.5+3)*grade+5);
    c.lineTo(a-3,floor-(w*.5+3)*grade+5);c.closePath();c.clip();
  }
  p.fill([a,y,b,y,b+1.2,base,a-1.2,base],metal(p,a,b,
    '#5b363f','#403043','#272035','#362739','#201929','#121121','#241c2c'),black,.87);
  const joints=new Path2D(),edge=new Path2D(),dabs=new Path2D();
  for(let v=y;v<base;){
    const next=Math.min(base,v+p.rnd(6.32,12.7));
    const n=p.rnd(a+w*.21,b-w*.12),u=p.rnd(-.78,.48),s=p.rnd(-.41,1.24);
    const seam=p.chip([a,v,x,v-1.26+s,b,v+1.13],2.6,.21);
    p.line(seam,'#181122de',.59);
    cut(joints,n,v+u,n+.18,next-.58);
    cut(joints,n+.38,v+u,n+1.04,v+2.31);
    cut(edge,a,v+.55,x,v-.64+s);
    if(next-v>4&&p.rnd()<.61){
      p.fill([a+.5,v+.69,n,v-.2,n+.2,next-.58,a,next],'#bc9ba009');
      const k=p.rnd(a+1,n);
      cut(dabs,k,v+.46,k+p.rnd(.44,3.74),v+.28);
    }
    v=next;
  }
  p.line(joints,'#161021cd',.41);p.line(edge,'#9d716952',.47);
  p.line(dabs,'#afa3bb8a',.26);
  // Recesses terminate at the load-bearing courses. Deep down, the taper
  // and horizontal joints take over from the traceried lights above.
  const levels=[y,...ledges.filter(([u,,v])=>u===x&&v>y+4).map(l=>l[2]),base];
  for(let k=1;k<levels.length;k++){
    const top=levels[k-1],height=levels[k]-top;
    const u=x-w*.081,v=top+9.25;
    const h=Math.min(height-16,lower?68:p.rnd(85,184));
    if(height<40)continue;
    if((lower&&k%2)||x===-510||x===-589){
      p.line([u-1,v,u-1,v+height-16],ink,1.5);
      p.line([u-1.47,v,u-1.47,v+height-16],copper,.34);
    }else{
      recess(p,u,v,w*.442,v+h);
      if(w>30)recess(p,x+w*.278,v+7,w*.165,v+h-1.5);
      p.line([a+3,v+h+1,b-2,v+h+1.5],black,.86);
      p.line([a+1,v+h+1.45,u,v+h+1.28],copper,.35);
    }
    if(height>h+62){
      const foot=top+height-12;
      for(const d of [-1,1]){
        const center=u+d*w*.105;
        p.line([center,v+h+16,center,foot],ink,w*.087);
        p.line([center-.7,v+h+16,center-.7,foot],copper,.35);
      }
      p.fill([u,v+h+4,u+2,v+h+9,u,v+h+14,u-2,v+h+9],slate,ink,.64);
      p.line([u,v+h+5,u-1.5,v+h+9,u,v+h+12],ochre,.31);
    }
  }
  for(const [u,d] of [[a+.74,1],[a+w*.12,1],[x+w*.157,1],[b-.95,-1]]){
    const edge=metal(p,u-1.64,u+1.57,ink,'#6e4b49','#322536',black);
    p.fill([u-1.26,y,u+1.42,y,u+1.42,base,u-1.26,base],edge,ink,.44);
    p.line([u-.95,y,u-.95,base],'#ab8476a6',.26);
    const glints=new Path2D(),marks=new Path2D();
    for(let v=y+3;v<base;v+=p.rnd(8,27)){
      cut(marks,u-1.38,v,u+1.62,v+d*.27);
      cut(glints,u-.91,v+.44,u-.91,v+p.rnd(1.33,6.11));
    }
    p.line(marks,'#0f0b19c7',.58);
    p.line(glints,'#aea5bc9a',.33);
  }
  tooth(p,a+.74,y,w-1.41,base-y,1.02);
  p.fill([a,y,b,y,b+.2,base,a-.22,base],p.wash(y,base,'#0c0b1806','#0f0b1919','#0c0b183b'));
  if(!lower){
    p.fill([a-1,y,x,y-1.6,b+1,y+.21,b+1,y+3,x,y+1,a-1,y+3],slate,ink,.81);
    p.line([a-1,y+.3,x,y-1.3,b,y+.58],ochre,.37);
  }
  c.restore();
}

/** A gutter follows the projecting course and ends in a hammered bird's
 * beak. The tip at local (10, 3.22) is also the start of the falling water. */
function abacus(p:Plate,[x,w,y,side]:Ledge):void {
  const a=x-w*.5,b=x+w*.5;
  p.fill([a,y,x,y-2,b,y+1,b,y+4,x,y+2,a,y+3.7],p.wash(y-2,y+4,
    '#573c42','#2d2130','#11101f','#624144',ink),black,.79);
  p.line([a+.38,y+.44,x,y-1.62,b-.38,y+1.26],'#c48c6f',.52);
  p.line([a,y+1.21,x,y-.9,b,y+1.93],'#20182a',.79);
  p.line([a+1,y+3.1,x,y+1.42,b-1,y+3.49],copper,.38);
  for(let u=a+2;u<b-1;u+=3.21){
    const v=y+Math.abs(x-u)*4/w;
    p.line([u,v-.94,u-.34,v+.28],ink,.68);
    p.line([u+.42,v-.55,u+.31,v+.37],cool,.23);
  }
  const c=p.c;
  c.save();c.translate(x+w*side*.5,y);c.scale(side,1);
  p.fill('M-8 2L-6 11-4 12-3 8Q0 5 3 4L3 1Z',slate,black,.78);
  p.line('M-5 10L-4 6 0 2M-2 7L-4 8',copper,.58);
  p.fill('M-6 1Q-3-3-2-7L1-3 2-5 4-3Q6-2 7 .2L10 1Q12 2 10 4L8 3 5 3Q3 5-1 4Z',
    p.wash(-5,4,ink,'#68434a','#342734','#171224'),black,.74);
  p.line('M-5 1L-2-2.6-1-5 2-2 4-2.4 6-.2 9 1.4M0 2L3 1 6 2',ochre,.36);
  p.line('M-4 1L-2 2 1 0M-3 3L0 2M1-2L5-1',black,.57);
  p.fill(ellipse(3.9,-.31,.59),cool,black,.29);
  p.line([7.2,2.56,9.4,2.6],cool,.36);
  c.restore();
}

function rose(p:Plate):void{
  const x=-539,y=235.6,r=19.4,c=p.c;
  p.fill(ellipse(x,y,r+1.46),radial(p,x,y,r,'#934333','#532336',ink),black,1.11);
  for(const [d,colour,w] of [[1.17,copper,.79],[.52,ochre,.39],[-1.24,'#9a5c53',.86],[-2.32,black,.52]] as const){
    p.line(ellipse(x,y,r+d),colour,w);
  }
  const glass=p.wash(-18,0,'#352237','#a5493e','#653246');
  for(let j=0;j<14;j++){
    c.save();c.translate(x,y);c.rotate(j*pi/7);
    p.line([-.68,-18.74,-.59,-20.16],ink,.72);
    p.fill('M0-3C-1-7-5-9-3.2-13Q-2-15 0-16.65Q5-14 3.1-10Z',
      j%2?glass:'#763738',black,.85);
    p.line('M0-4L0-14M-2-13L0-11 3-13M-3-11L0-9 2-11',copper,.31);
    p.line('M-2.4-10.4Q-4-13-.4-16L.1-14','#d78b61',.45);
    p.fill(ellipse(0,-12.2,1.39),j%3?'#b65b43':'#763037',ink,.49);
    c.restore();
  }
  p.fill(ellipse(x,y,4.68),slate,ochre,.49);
  p.fill(ellipse(x,y,3.18),'#813e3a',black,.86);
  p.line([x-2,y,x,y-2,x+2,y,x,y+2,x-2,y],ochre,.56);
  for(let i=-1;i<=1;i++)recess(p,x+16.84*i,264+6.8*Math.abs(i),14,304);
  for(const a of [-568,-522]){
    const cuts=new Path2D();
    for(let v=217;v<318;v+=p.rnd(1.6,3.1))cut(cuts,a,v,a+4.4,v-.5);
    p.line(cuts,'#2013219d',.54);
    tooth(p,a,219,5,99,2);
  }
}

const viaduct=(n:number)=>513*(n/5)*(1-.34*(1-n/5));
function gallery(p:Plate):void {
  const c=p.c;
  c.save();
  c.transform(1,grade,0,1,-697,739);
  c.beginPath();c.rect(-8,-2,331,173);c.clip();
  for(let j=0;j<4;j++){
    const a=viaduct(j),b=viaduct(j+1),w=b-a,x=(a+b)*.5;
    const beam=w*.142,rise=w*.57;
    const arch=lancet(x,beam,w*.81,beam+rise,rise);
    arch.lineTo(b,beam+rise+.53);arch.lineTo(b,.32);
    arch.lineTo(a,.32);arch.lineTo(a,beam+rise);arch.closePath();
    p.fill(arch,p.wash(.3,beam+rise,'#251c2c','#503344','#302235','#1d1627'),ink,.87);
    const grout=new Path2D(),high=new Path2D();
    for(const d of [-1,1]){
      const at=(t:number,h:number):[number,number]=>[
        x+d*(w*.405+h)*(2*t-t*t),beam-h+(rise+h)*(.68*t+.32*t*t)];
      for(let i=1;i<=31;i++){
        cut(grout,...at(i/31,0),...at(i/31,5.9));
        cut(high,...at((i+.29)/31,.3),...at((i+.29)/31,p.rnd(1.72,5.4)));
      }
      const u=x+d*w*.323;
      recess(p,u,beam*.98,w*.07,beam*2.08);
      p.fill(ellipse(x+d*w*.21,beam*1.07,w*.024),black,'#935c4f',.52);
      p.line(ellipse(x+d*w*.21,beam*1.07,w*.013),rust,.37);
      tooth(p,x+d*w*.361-8,beam*1.49,15,beam*1.12,3);
    }
    p.line(grout,black,.65);p.line(high,'#a5878494',.28);
    for(const [d,tone,width] of [[0,black,1.02],[.62,copper,.35],[3.15,ink,.82],
      [5.13,'#86504d',.41],[5.8,black,.62]] as const){
      p.line(lancet(x,beam-d,w*.81+2*d,beam+rise,rise+d),tone,width);
    }
    p.fill([x-3.1,beam-6.7,x+3.1,beam-6.7,x+2.1,beam,x,beam+3,x-2.1,beam],slate,ink,.69);
    p.line([x-2.7,beam-6,x-1.6,beam,x,beam+2.1],ochre,.54);
    p.fill([a,.21,b,.21,b,beam*.54,a,beam*.54],
      p.wash(0,beam*.54,'#452b36','#21182b','#321d2b'),ink,.43);
    tooth(p,a,.21,w,beam*.49,2);
    p.line([a,.12,b,.12],'#bd8567',.56);
    p.line([a,.81,b,.81],'#190e1c',.64);
    p.line([a,beam*.55,b,beam*.55],copper,.49);
    for(let u=a+.5;u<b;u+=p.rnd(1.57,4.34)){
      p.line([u,1,u+.45,beam*.51],ink,.46);
      p.line([u+.32,1.34,u+.41,beam*.25],cool,.31);
    }
  }
  c.restore();
}

function faults(p:Plate):void {
  const left=-727,right=-364;
  const spine=p.chip([-725,881,-689,818,-641,778,-548,741,-495,720,
    -457,693,-428,672,-405,650,-364,624],5.41,1.75);
  const crag=new Path2D();
  crag.moveTo(spine[0],spine[1]);
  for(let j=2;j<spine.length;j+=2)crag.lineTo(spine[j],spine[j+1]);
  crag.lineTo(right,1255);crag.lineTo(left,1255);crag.closePath();
  const c=p.c;
  c.save();c.clip(crag);
  p.fill(crag,p.wash(670,1225,'#281f31','#221d33','#2d2941','#201e34','#302737'));
  // Follow the inclination of the natural rock under the long arches.
  // Shale splits across the warm seams; deep blue appears on the wet face.
  for(let k=0;k<5;k++){
    const veins=new Path2D(),rain=new Path2D(),nicks=new Path2D();
    for(let u=left-16;u<right+145;u+=p.rnd(6,18)){
      const v=660+k*103+p.rnd(-71,42);
      const h=p.rnd(123,281),slope=-p.rnd(.13,.47),w=p.rnd(5,31);
      const edge=p.chip([u,v,u+slope*h*.23-w*.07,v+h*.24,
        u+slope*h*.39+w*.14,v+h*.41,u+slope*h*.47-w*.15,v+h*.43,
        u+slope*h*.73+w*.17,v+h*.71,u+slope*h,v+h],5.8,1.52);
      const bottom=u+slope*h;
      p.fill([...edge,bottom+w*.45,v+h*.82,u+slope*h*.46+w*.64,v+h*.47,
        u+slope*h*.22+w,v+h*.28],p.rnd()<.78?'#100e1eac':'#22152897');
      p.fill([...edge,bottom-w*.12,v+h*.79,u+slope*h*.54-w*.54,v+h*.58,
        u+slope*h*.22-w*.42,v+h*.19],p.rnd()>.25?'#5249645a':'#804b4745');
      if(p.rnd()<.68)p.line(edge.slice(14,Math.floor(edge.length*.41)*2),'#9b839157',.46);
      for(let i=0;i<51;i++){
        const f=p.rnd(.04,.97);
        const x=u+h*slope*f+p.rnd(-.36,.52)*w,y=v+h*f,l=p.rnd(.54,12.57);
        const dx=slope*l+p.rnd(-1.53,1.03);
        cut(p.rnd()<.73?veins:rain,x,y,x+dx,y+l);
        if(i%3===1)cut(nicks,x,y,x+p.rnd(.42,1.62),y+p.rnd(-.21,.2));
      }
    }
    p.line(veins,'#0b0b1fb0',.36);
    p.line(rain,'#8d87a052',.29);
    p.line(nicks,'#b7876945',.38);
  }
  c.restore();
  p.line(spine,black,1.4);p.line(spine,'#a97667',.36);
}

/** The original lower bridge and rosette stay at their world coordinates;
 * the stone relief passes behind the chain, hand brake, deck and actor. */
export const rainwall=crop((c:Brush)=>{
  const p=new Plate(c,498175);
  c.save();c.lineJoin='round';c.lineCap='round';
  faults(p);
  for(const col of piers)pier(p,col);
  gallery(p);rose(p);
  for(const ledge of ledges)abacus(p,ledge);
  links(p,-241,-68,-622,188,138,48,3.6);
  westChain(p);
  c.globalCompositeOperation='destination-in';
  c.fillStyle=p.wash(1170,1248,'#fff','#ffffffbb','#ffffff00');
  c.fillRect(-728,151,568,1111);
  c.fillStyle=p.wash(159,215,'#ffffff00','#fff');
  c.fillRect(-728,151,568,1111);
  c.fillStyle=metal(p,-728,-668,'#ffffff00','#fff');
  c.fillRect(-728,151,568,1111);
  c.restore();
},[-728,157,550,1096],2.54);
