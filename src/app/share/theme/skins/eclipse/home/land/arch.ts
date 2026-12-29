import {Brush,crop} from '../../../../scenery/paint';
import {Plate} from '../../citadel/plate';
import {ellipse,fleur,gild,metal,pi,tau} from '../../airway/brass';
import {block,cutStone,drum,hue,ink,recess,ring,sienna,sunlit,umber,weather} from './stone';
import {creeper,grass,thicket} from './flora';

/** The intrados is a second arch further back. Its centre is displaced
 * towards the cliffs, exposing the deep, cold cuts on the left of the vault. */
const cx=261,sy=274,r=143;
function arch(x:number,y:number,d:number):Path2D{
  const shape=new Path2D();
  shape.arc(x,y,d,pi,tau);
  return shape;
}

function outline(x:number,y:number,d:number):Path2D{
  const q=arch(x,y,d);
  q.lineTo(x+d,917);
  q.lineTo(497,919);
  q.lineTo(497,49);
  q.lineTo(9,49);
  q.lineTo(15,203);
  q.lineTo(32,238);
  q.lineTo(36,912);
  q.lineTo(x-d,917);
  q.closePath();
  return q;
}

function underside(p:Plate):void{
  const q=outline(cx+28,sy+39,r-9);
  p.fill(q,p.wash(92,531,recess,ink,'#180e16','#241624',recess),'#100a10',2.23);
  const c=p.c;
  c.save();
  c.clip(q);
  for(let j=0;j<6;j++){
    const end=6-j,x=cx+end*5,y=sy+end*6.6,d=r-end*1.51;
    p.line(arch(x,y,d),'#100911',3.45);
    p.line(arch(x,y+1,d),j===0?'#b86237':'#8043318f',1.13);
    p.line([x-d,y,x-d,894],ink,3.4);
  }
  for(let j=1;j<26;j++){
    const a=pi*(1+j/26);
    const x=cx+r*Math.cos(a),y=sy+r*Math.sin(a);
    p.line([x,y,x+29-9*Math.cos(a),y+39-9*Math.sin(a)],'#0f0a10',2.21);
  }
  const a=cx+28-r+9;
  for(let y=sy+39;y<846;y+=44){
    p.line([a-47,y-33,a,y],ink,3.01);
    p.line([a-13,y-8,a,y],sienna,1.13);
  }
  p.hatch(64,117,372,476,1709,'#ae62394d');
  c.restore();
  p.line(arch(cx+28,sy+39,r-9),sienna,.91);
  p.line([a,sy+39,a,876],umber,1.52);
  ring(p,127,315,71,29,0);
}

/** Individual voussoirs, including the half-height blocks at each spring. */
export function vault(p:Plate,x:number,y:number,radius:number,width:number,n:number,level:number,
                      first=0,last=n):void{
  const at=(k:number,d:number)=>{
    const a=pi*(1+k/n);
    return [x+Math.cos(a)*d,y+Math.sin(a)*d];
  };
  for(let i=first;i<last;i++){
    const v=level+(i<(n*.36)?1:0)+(p.rnd()<.28?1:0);
    const inner=radius+p.rnd(-.72,.72);
    const outer=radius+width+p.rnd(-.83,1.37);
    const a=at(i,inner),b=at(i,outer),c=at(i+1,outer),d=at(i+1,inner);
    const fill=p.wash(Math.min(b[1],c[1]),Math.max(a[1],d[1]),hue(p,v),hue(p,v-.6));
    cutStone(p,[...a,...b,...at(i+.53,outer),...c,...d,...at(i+.51,inner),...a],fill,1.06,.91);
    p.line(p.chip([...a,...b,...at(i+.47,outer),...c],2.91,.48),ink,1.62);
    p.line([...at(i+.07,inner+1),...at(i+.052,outer-1),...at(i+.52,outer-1)],v>1?sunlit:sienna,.91);
    p.line([...at(i+.09,inner+.83),...at(i+.84,inner+1.2)],v>1?sienna:umber,1.37);
    if(i%3===1){
      const m=at(i+.5,inner+width*.36);
      p.fill(ellipse(m[0],m[1],1.62),ink,umber,.47);
    }
  }
}

function spring(p:Plate,x:number,u:number):void{
  const c=p.c;
  c.save();
  c.translate(x,0);
  if(u<0)c.scale(-1,1);
  cutStone(p,[0,66,108,69,109,123,97,151,92,216,85,239,67,257,10,258,4,226,0,167],
    metal(p,0,108,recess,'#6a3830','#40252b','#24151d',ink),1.42,.73);
  for(let j=0;j<5;j++){
    const a=7+j*19;
    const b=70+Math.floor(j*.78)*3;
    const h=115+Math.cos(j*1.34)*26;
    const shape=[a,b,a+16.7,b-2,a+14,b+h*.7,a+12,b+h*.79,a+12,b+h*.92,
      a+7,b+h,a+3.6,b+h*.87,a+2,b+h*.63,a,b];
    cutStone(p,shape,hue(p,j%3===1?2:1),1.11,1.31);
    p.line([a+2,b+4,a+4.18,b+h*.71,a+7,b+h*.93],j===0?sunlit:sienna,1.28);
    p.line([a+11,b+5,a+9.42,b+h*.74],ink,2.98);
    p.line([a+14,b+6,a+12,b+h*.69],umber,1.13);
  }
  c.restore();
}

function support(p:Plate,x:number,w:number,height:number,lit:boolean):void{
  const z=lit?1:0;
  for(const [off,scale,start] of [[-.39,.26,218],[.39,.26,218],[-.237,.23,237],[.22,.26,223],[0,.39,243]]){
    const u=x+w*off,b=w*scale;
    for(let y=start;y<height;){
      const h=p.rnd(31,64);
      drum(p,u,y,b*(1+.05*y/416),h,z+(off<.02?1:0));
      y+=h;
    }
    ring(p,u,229,b*1.37,24,z+1);
    ring(p,u,263,b*1.36,27,z+1);
    ring(p,u,337,b*1.14,15,z);
    ring(p,u,624,b*1.17,25,z);
  }
  ring(p,x,238,w*1.11,37,z+1);
  ring(p,x,267,w*1.12,18,z+1);
  ring(p,x,326,w*1.087,17,z);
  ring(p,x,548,w*1.077,18,z);
  for(const off of [-.32,0,.32])fleur(p,x+off*w,256,7.9,ink);
}

/** A sun in relief, almost lost under the facing stones. The missing
 * lower rays and the shadow in the eye predate the damage to the pier. */
function boss(p:Plate):void{
  const c=p.c;
  c.save();
  c.translate(cx,105);
  const top=[-19,-36,-26,-33,-21,-1,-16,21,-9,24,-3,34,2,38,11,23,17,18,26,-31,18,-36,-19,-36];
  cutStone(p,top,metal(p,-27,27,hue(p,3),hue(p,2),hue(p,1),recess),.93,1.52);
  p.line([-24,-30,-20,-3,-15,16,-8,21,-2,31],sunlit,1.42);
  p.line([-17,-29,-12,11,-2,22,7,13,17,-29],ink,1.57);
  const garden=ellipse(0,-6,16.7);
  p.fill(garden,recess,ink,2.77);
  p.line(ellipse(0,-6,16.1),sienna,1.38);
  p.line(ellipse(0,-6,14.4),umber,.89);
  c.translate(0,-6);
  for(let j=0;j<18;j++){
    c.rotate(tau/18);
    const r=j%3===1?14:11;
    if(j===6||j===8)continue;
    p.fill([-1.17,5.3,.39,r,1.71,5.3],j<9?sunlit:sienna,ink,.51);
  }
  p.fill(ellipse(0,0,6.13),umber,ink,1.41);
  p.line(ellipse(0,0,5.76),sunlit,.94);
  p.fill(ellipse(2,1,4.92),recess);
  p.line([-2,-1,-1,-3,2,-4],sienna,.69);
  weather(p,garden,-19,-21,38,37,.67);
  c.restore();
}

function stonework(c:Brush):void{
  c.lineJoin='round';
  c.lineCap='round';
  const p=new Plate(c,351149);
  underside(p);
  const shape=outline(cx,sy,r);
  p.fill(shape,p.wash(68,814,umber,recess,ink,umber),ink,2.14);
  c.save();
  c.clip(shape);
  for(let i=0;i<7;i++){
    const y=58+i*29;
    for(let x=i%2?-16:3;x<658;){
      const w=p.rnd(29,72);
      block(p,x,y,w,29,1,1.4,.58);
      x+=w;
    }
  }
  p.fill([0,59,573,61,513,91,402,77,388,84,141,84,91,162,0,151],ink+'99');
  c.restore();

  spring(p,9,1);
  spring(p,519,-1);
  vault(p,cx,sy,r,31,21,1);
  p.line(arch(cx,sy,r-1.6),ink,4.63);
  p.line(arch(cx,sy,r+.91),sienna,1.42);
  p.line(arch(cx,sy,r+30.84),ink,3.91);
  p.line(arch(cx,sy,r+32.76),sienna,1.48);
  p.line(arch(cx,sy,r+37.17),ink,2.21);
  for(let j=0;j<24;j++){
    const a=pi*(1+(j+.54)/24);
    const x=cx+(r+12.4)*Math.cos(a),y=sy+(r+12.4)*Math.sin(a);
    p.fill(ellipse(x,y,1.96),ink,umber,.88);
    p.fill(ellipse(x-.24,y-.74,.93),j<9?sunlit:sienna);
  }
  boss(p);
  support(p,70,94,897,true);
  support(p,465,105,923,false);
  for(const [x,y,z] of [[32,106,1.3],[63,183,.83],[366,83,1.1],[481,144,1.21],[498,137,1.18]]){
    creeper(p,x,y,p.rnd(-13,22),p.rnd(48,189),z);
    thicket(p,x,y,47*z,19*z,z,1.48);
  }
  grass(p,38,232,1.02,13);
  grass(p,97,236,.73,18);
  grass(p,414,230,.62,14);
  grass(p,452,234,.73,11);
  gild(p,[432,268,481,268],.84,sienna,umber);
  c.globalCompositeOperation='destination-in';
  c.fillStyle=p.wash(684,893,'#fff','#fffd','#fff8','#fff0');
  c.fillRect(-23,26,588,910);
}

export const arcade=crop(stonework,[-22,38,561,862],1.92);

