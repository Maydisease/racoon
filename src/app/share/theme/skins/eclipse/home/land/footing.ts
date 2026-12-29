import {Brush,crop} from '../../../../scenery/paint';
import {paving} from './flagstones';
import {Plate} from '../../citadel/plate';
import {ellipse,fleur,metal,pi} from '../../airway/brass';
import {block,hue,ink,recess,ring,sienna,sunlit,umber,wheat} from './stone';
import {creeper,grass,thicket} from './flora';

function hook(p:Plate,x:number,y:number,r:number):void{
  const socket=ellipse(x,y,r*1.16,r*1.22);
  p.fill(socket,recess,ink,r*.27);
  p.line(ellipse(x,y,r),umber,r*.31);
  p.line(ellipse(x-.23,y-.39,r),sienna,r*.11);
  p.fill(ellipse(x,y,r*.67),ink);
  p.fill(ellipse(x-r*.11,y+r*.19,r*.39,r*.54),metal(p,x-r*.52,x+r*.4,sunlit,umber,recess),ink,r*.14);
  const link=ellipse(x-.16,y+r*.61,r*.71,r*.98,.11);
  p.line(link,ink,r*.37);
  p.line(link,umber,r*.23);
  p.line(ellipse(x-r*.11,y+r*.54,r*.67,r*.93,.11),sienna,r*.12);
  for(const a of [-2.12,-1.82,-.27]){
    const b=x+Math.cos(a)*r,c=y+Math.sin(a)*r;
    p.line([b-.43,c+.24,b+.51,c-.41],wheat,.91);
  }
}

export function chain(p:Plate,x:number,y:number,u:number,v:number,sag:number,n:number):void{
  // Resample by arc length so the links around the lowest point do not
  // bunch up, and the ones under each socket cannot pull apart.
  const at=(t:number)=>[x+(u-x)*t,y+(v-y)*t+4*sag*t*(1-t)];
  const lengths=[0];
  for(let i=0;i<128;i++){
    const [a,b]=at(i/128),[d,e]=at((i+1)/128);
    lengths.push(lengths[i]+Math.hypot(d-a,e-b));
  }
  const stride=lengths[128]/n;
  let j=1;
  for(let i=0;i<=n;i++){
    const distance=i*stride;
    while(j<128&&lengths[j]<distance)++j;
    const t=(j-1+(distance-lengths[j-1])/(lengths[j]-lengths[j-1]))/128;
    const [a,b]=at(t);
    const angle=Math.atan2(v-y+4*sag*(1-2*t),u-x);
    const r=stride*.73,h=stride*(i%2?.234:.441);
    const shape=ellipse(a,b,r,h,angle);
    p.line(shape,ink,stride*.493);
    p.line(shape,umber,stride*.217);
    const glint=new Path2D();
    glint.ellipse(a-.34,b-.66,r,h,angle,pi+.29,2*pi-.69);
    p.line(glint,sienna,stride*.12);
    if(i%3===1)p.line([a-r*.16,b-h*.94,a+r*.1,b-h*1.12],sunlit,stride*.107);
  }
}

function debris(p:Plate,x:number,y:number,k:number):void{
  const d=k*p.rnd(.17,.56),q=d*p.rnd(.37,.76);
  p.fill(ellipse(x+d*.48,y+d*.09,d*1.07,d*.17),'#2a111588');
  const a=x-d*.55,b=x+d*.58;
  p.fill([a,y,a-.61,y-q*.29,x-d*.28,y-q*.76,x+d*.16,y-q,b,y-d*.26,b-.71,y],hue(p,2),ink,.96);
  p.fill([a,y,x-d*.18,y-q*.73,x,y-q*.31,b-.71,y,x+.36,y+.11],recess);
  p.fill([a+.12,y-q*.38,x-d*.18,y-q*.71,x+d*.16,y-q+.21,x,y-q*.43],sunlit);
  p.line([a,y-.51,x,y+.14,b,y-.48],ink,.72);
}

function footing(c:Brush):void{
  const p=new Plate(c,9017621);
  c.lineJoin='round';
  c.lineCap='round';
  // Low rubble lies behind the ankles, away from the point of arrival.
  for(const [x,h,w] of [[542,12,57],[586,23,37],[623,26,59],[681,32,61],[741,26,48],[789,16,39]]){
    block(p,x,-h-9,w,h+4,1);
  }
  for(const [x,w] of [[64,9],[115,21],[289,16],[302,7],[398,13],[515,31],[622,16],[713,51]]){
    debris(p,x,-9,w);
  }
  thicket(p,674,-34,97,35,.89);
  thicket(p,502,-12,44,18,.69);
  for(const [x,d] of [[33,.32],[61,.73],[71,.47],[119,.36],[302,.48],[417,.4],[512,.68],
    [553,.91],[571,.86],[613,.42],[669,.68],[732,.93],[743,1.37]]){
    grass(p,x,-10.3,d,11);
  }
  paving(new Plate(c,29137));

  // Facing stones and drain holes directly beneath the walk.
  p.fill([-2,11.62,969,12,961,78,8,79,4,48],recess,ink,.84);
  for(let i=0;i<17;i++){
    const x=3.4+i*56.3,u=x+56.3;
    block(p,x,38,56.25,27.5,1,.91,.7);
    if(i%2===0){
      p.fill([x+9,59,u-9,59,u-6,65,u-12,79,x+16,78,x+5,69],ink);
      ring(p,x+29,55,51,15,1);
    }
  }
  for(let x=-1.83;x<965;){
    const w=p.rnd(32,66);
    const level=p.rnd(.97,2.85);
    block(p,x,11.86,w,34.82,level,.59,.79);
    p.line(p.chip([x+1.11,13.14,x+w*.36,13.64,x+w-1.82,13.26],1.46,.37),
      level>1.89?wheat:sunlit,.32);
    if(w>43&&p.rnd()<.71){
      const a=x+w*.5;
      p.line([a-3.67,28.83,a,24.97,a+3.67,28.83,a,32.67,a-3.67,28.83],ink,.91);
      p.line([a-3.36,29.61,a,33.41,a+3.72,29.52],sienna,.68);
    }
    x+=w;
  }
  const pick=new Plate(c,27482);
  for(let i=0;i<1720;i++){
    const u=pick.rnd(2,939),v=pick.rnd(13.1,39),w=pick.rnd(.23,2.19);
    const h=w*pick.rnd(.12,.51);
    pick.fill([u-w,v+h,u-w*.21,v-h,u+.61*w,v,u+w*.33,v+.4*h,u+.04,v+.67*h],'#2f141e77');
    pick.line([u-w*.46,v+.92*h,u+w*.32,v+.88*h],'#ffcb7882',.14);
  }
  for(const [x,y,d] of [[31,29,8.8],[186,28,8.6],[353,30,8.9],[481,32,8.3],[628,29,8],[786,29,9]]){
    hook(p,x,y,d);
  }
  chain(p,33,41,187,38,57,23);
  chain(p,351,41,479,44,47,21);
  chain(p,629,42,783,41,54,24);
  for(const [x,y,d] of [[11,64,1],[59,66,.69],[182,62,.68],[339,63,.47],[479,61,1.29],[722,69,.95]]){
    creeper(p,x,y,9,43*d,d);
    thicket(p,x+3,y,41*d,17*d,d);
  }
  for(const [x,z] of [[7,.64],[17,.34],[96,.34],[378,.29],[457,.47],[486,.84],[637,.94]]){
    grass(p,x,13,z,14);
  }
  fleur(p,261,57,5.51);
}

export const walk=crop(footing,[-26,-103,1046,254],3.23);

// Sample only the stones underneath the raven and lanterns at close-up
// resolution. Feather the edges into the wide shot.
export const threshold=crop((c:Brush)=>{
  footing(c);
  const fade=c.createLinearGradient(64,0,385,0);
  fade.addColorStop(0,'#0000');
  fade.addColorStop(.09,'#000');
  fade.addColorStop(.94,'#000');
  fade.addColorStop(1,'#0000');
  c.globalCompositeOperation='destination-in';
  c.fillStyle=fade;c.fillRect(61,-27,327,89);
  const bottom=c.createLinearGradient(0,33,0,55);
  bottom.addColorStop(0,'#000');bottom.addColorStop(1,'#0000');
  c.fillStyle=bottom;c.fillRect(61,-27,327,89);
},[64,-24,321,80],12);
