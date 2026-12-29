import {crop} from '../../../scenery/paint';
import {Kit,kit,mix,tau} from '../tram/art';

export type XY=[number,number];
export const admiralty='#181528';
const brass='#ffb459',copper='#b64938',iron='#674674',amber='#fff2b2';
const sine=.751,cosine=Math.sqrt(1-sine*sine),focal=1880;
const lean=.279;
const sn=Math.sin(lean),cs=Math.cos(lean);

/** The full arc, seen from a fishing cutter. Axial thickness is independent
 * of the radius. The damaged port at the lower end breaks the symmetry.
 * Moving lights and rails use the exact projection of their support. */
export function bearing(a:number,r:number,h:number):XY {
  const u=r*Math.cos(a);
  const z=focal/(focal-sine*u-cosine*h);
  const x=(u*cosine-sine*h)*z,y=r*Math.sin(a)*z;
  return [x*cs-y*sn,x*sn+y*cs];
}
export const hatch=bearing(1.032,371,72);
export function ribbon(a:number,b:number,r:number,h:number,n=16) {
  const out:number[]=[];
  for(let i=0;i<=n;i++)out.push(...bearing(mix(a,b,i/n),r,h));
  return out;
}

interface Section {
  a:number;
  b:number;
  id:number;
  depth:number;
  span:number;
}
const toe=1.246,back=1.47;
const lengths=[.65,.84,.38,.85,1.3,.62,1.14,1.17,.82,.53,1,.74,.84,1.53,.52,1];
const rows=Array.from({length:48},(_,i)=>lengths[i%16]);
const pitch=(tau+toe-back)/rows.reduce((sum,v)=>v+sum);
let start=back;
const sections:Section[]=rows.map((len,id)=>{
  const a=start,b=start+=pitch*len;
  const d=Math.cos((a+b)*.5);
  return {a,b,id,depth:d,span:31+(d+1)**2*8+(id>=43?14:0)};
}).sort((v,w)=>v.depth-w.depth);

type Point=(u:number,v:number)=>XY;
function quad(at:Point,u:number,v:number,g:number,h:number,taper=0) {
  return [...at(u,v),...at(g,v),...at(g-taper,h),...at(u+taper,h)];
}

/** Paint on the angular surface rather than stamping a flat texture.
 * Tiny channels and rivets follow the foreshortening of each face. */
function enamel(b:Kit,at:Point,s:Section,face:boolean) {
  const {line,fill,rand,oval,wash}=b;
  const id=s.id,near=s.depth>0;
  const hot=id===42||id===43||id===31||id===5;
  const rail=id%9===0||id===44;
  const sun=id<7||id>44||id>=24&&id<34;
  const paint=hot?['#ffefa5','#cbcc60','#aba336','#554319']
    :rail?['#ffb343','#e35c28','#b33433','#4d243a']
    :face?sun?['#ab7a83','#855879','#493250','#281c35']:['#775373','#583d65','#332843','#19172e']
    :near?['#5c3953','#36233d','#1e1629','#130f20']:['#b57772','#88516c','#513850','#39263d'];
  const shape=[...at(.012,.04),...at(.063,-.02),...at(.77,-.02),...at(.98,.064),
    ...at(.975,.73),...at(.854,.77),...at(.846,.97),...at(.11,.97),...at(.01,.86)];
  const value=wash(...at(.1,.01),...at(.31,.98),...paint);
  fill(shape,value,admiralty,1.59);
  line([...at(.017,.07),...at(.147,.002),...at(.78,.002),...at(.957,.051)],sun?'#ffdb87':'#d4a098',1.48);
  line([...at(.21,.88),...at(.66,.88),...at(.76,.81),...at(.78,.61),...at(.93,.57)],'#121222cb',1.48);
  const trim=rail||hot?'#6e302d':'#24182c';
  for(let k=0;k<2;k++){
    const u=.06+.83*k;
    line([...at(u,.18),...at(u,.36),...at(u-.023,.64)],trim,1.07);
  }
  fill(quad(at,.22,.19,.79,.56,.044),face?'#4628455a':'#e898763a');
  if(id%4===2||hot){
    fill(quad(at,.32,.24,.68,.47),admiralty);
    for(let i=0;i<4;i++) {
      const u=.35+.078*i;
      line([...at(u,.27),...at(u+.025,.451)],i%2?brass:'#ef6532',1.82);
    }
    line([...at(.32,.47),...at(.68,.47)],'#ffe4a9',1.21);
  }else if(id%3){
    fill(quad(at,.13,.073,.43,.165),id%2?'#f7c898':'#e64323');
    line([...at(.14,.26),...at(.32,.26),...at(.44,.61),...at(.69,.61)],'#c48173',.83);
    for(let j=0;j<7;j++){
      const u=.214+j*.076;
      line([...at(u,.69),...at(u+.04,.81)],j%3?'#281b37':'#f0a449',1.42);
    }
  }
  for(let j=0;j<(face?115:69);j++) {
    const u=.07+rand()*.8,v=.04+rand()**1.51*.79;
    const w=rand()**2*.097,h=rand()**2*.124;
    fill([...at(u,v),...at(u+w,v+h*.21),...at(u+.01,v+h)],
      j%2?'#2817317b':'#fdb99272');
  }
  for(let j=0;j<5;j++) {
    const u=.19+j*.15;
    oval(...at(u,.064),.73,.76,admiralty);
    oval(...at(u,.065),.43,.39,'#ffa161');
  }
}
function panel(b:Kit,s:Section) {
  const {line,fill,rand}=b;
  const {a,b:end,depth,span:r}=s;
  const top=371+r*.59,bottom=371-r*.71,front=r*.92,rear=-r*.91;
  const at=(u:number,v:number,z=front)=>bearing(mix(a,end,u),mix(bottom,top,v),z);
  const inside=depth<.21;
  const radius=inside?bottom:top;
  const side=(u:number,v:number)=>bearing(mix(a,end,u),radius,mix(rear,front,v));
  const rim=(u:number,v:number)=>at(u,v,front+3);
  const shade=depth<-.36?'#50334d':'#141225';
  // A continuous boiler below the individually enamelled covers.
  fill([...ribbon(a,end,bottom,rear,4),...ribbon(end,a,top,rear,4)],shade,admiralty,1.39);
  fill([...at(0,0,rear),...at(0,1,rear),...at(0,1),...at(0,0)],shade,admiralty,1.13);
  fill([...at(1,0,rear),...at(1,1,rear),...at(1,1),...at(1,0)],shade,admiralty,1.13);
  fill([...ribbon(a,end,radius,rear,4),...ribbon(end,a,radius,front,4)],shade,admiralty,1.97);
  enamel(b,side,s,false);
  const face=(u:number,v:number)=>at(u,v,front);
  fill([...ribbon(a,end,bottom,front,4),...ribbon(end,a,top,front,4)],shade,admiralty,1.43);
  enamel(b,face,s,true);
  line([...rim(0,.34),...rim(0,.72),...rim(.055,.81)],copper,2.54);
  line([...rim(.012,.41),...rim(.012,.69)],brass,.86);
  for(const v of [-.062,1.044]) {
    const rail=(u:number,w:number)=>at(u,v+(v<0?-1:1)*w,front+1.8);
    for(let j=0;j<4;j++) {
      line([...rail(j*.25,-.055),...rail(j*.25+.25,.096)],admiralty,1.83);
      line([...rail(j*.25,.096),...rail(j*.25+.25,-.055)],'#713a4c',1.36);
      line([...rail(j*.25,.08),...rail(j*.25+.25,.08)],'#f0a467',.74);
    }
    for(const r0 of [0,.097])line([...rail(0,r0),...rail(.5,r0),...rail(1,r0)],admiralty,1.52);
    if(s.id%4===0){
      const stations=[.21,.62,.83];
      for(const u of stations){
        const high=rand()*.77+.21;
        line([...rail(u,.115),...rail(u,high)],admiralty,1.46);
        line([...rail(u,.23),...rail(u,high)],'#ffc36d',.65);
        b.oval(...rail(u,high),1.41,1.3,'#ff9f35',admiralty,.38);
      }
    }
  }
  // Service platforms and their hanging tendons are part of the silhouette.
  if(s.id%3===0){
    const tower=(u:number,v:number)=>bearing(mix(a,end,u),top+v*26,front*.5);
    fill(quad(tower,.12,.06,.72,.89,.093),iron,admiralty,1.63);
    line([...tower(.14,.79),...tower(.68,.79)],'#ffdc7c',1.78);
    fill(quad(tower,.29,.21,.49,1.174),admiralty);
    for(let k=0;k<4;k++){
      const v=.18+k*.13;
      const [x,y]=tower(.16,v);
      line([x,y,x+2.6,y+2.8],'#ff883b',1.56);
    }
  }
  if(s.id===0||s.id===47){
    const u=s.id===0?0:1,v=s.id===0?-1:1;
    for(let i=0;i<48;i++){
      const p=rand(),q=rand();
      const a=at(u,p,mix(rear,front,q));
      const h=at(u+v*(.13+.55*rand()),p-.13,mix(rear,front,q));
      const w=.61+rand()*4.3;
      const [x1,y1]=a,[x2,y2]=h;
      const bend=5+rand()*27;
      const path=new Path2D();
      path.moveTo(x1,y1);
      path.quadraticCurveTo((x1+x2)*.5,(y1+y2)*.5+bend,x2,y2);
      line(path,admiralty,w);
      if(i%3===0)line(path,'#ec734b',w*.31);
    }
  }
}

export const leviathan=crop(c=>{
  const b=kit(c,342040);
  for(const part of sections)panel(b,part);
  const {oval,line,fill}=b;
  for(const [d,r,w] of [[21,286,4],[32,292,3],[16,282,1],[17,279,1.3]]) {
    line(ribbon(back+.24,tau+toe-.25,r,d,202),admiralty,w+1.7);
    line(ribbon(back+.24,tau+toe-.25,r,d,202),d===21?'#ce563c':'#faa94a',w);
  }
  for(let i=0;i<53;i++){
    const v=i/52;
    const a=mix(back+.24,tau+toe-.25,v);
    if(i%3)line([...bearing(a,275,19),...bearing(a,301,26)],admiralty,1.26);
    else {
      const support=[...bearing(a-.054,328,26),...bearing(a-.012,278,20),
        ...bearing(a+.017,278,20),...bearing(a+.039,334,29)];
      fill(support,'#594363',admiralty,1.24);
      line([...bearing(a-.01,286,20),...bearing(a-.042,322,30)],'#ffcb73',1.3);
    }
    if(i%8===0){
      const pa=bearing(a,291,22),pb=bearing(a+.37,291,22);
      const arc=new Path2D();
      arc.moveTo(...pa);arc.quadraticCurveTo((pa[0]+pb[0])*.5,(pa[1]+pb[1])*.5+42,...pb);
      line(arc,admiralty,1.07);
    }
    oval(...bearing(a,285,20),1.82,1.71,'#ffe77d',admiralty,.82);
  }
  c.save();c.translate(...hatch);c.rotate(-.23);
  fill([-34,-10,-25,-19,25,-19,36,-7,36,10,29,16,-26,16,-34,8],iron,admiralty,3.2);
  b.rect(-29,-10,58,20,'#a33627',admiralty,2.1);
  for(let j=0;j<21;j++)line([-26+j*2.62,-8,-26+j*2.62,7],j%3?brass:amber,1.76);
  line([-28,1,28,1],amber,2.26);
  c.restore();
},[-491,-553,1086,1132],1.44);
