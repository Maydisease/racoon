import {crop} from '../../../scenery/paint';
import {Brush,Kit,glow,kit,mix,tau} from '../tram/art';
import {XY} from './masonry';
import {badge} from './station';

const vanishingX=877,vanishingY=694;
const bronze='#977350',gold='#c8ab72',aqua='#709f9d',verdigris='#24515e';
const black='#0b2033',indigo='#091623',deep='#14384c';
const bay=tau/32;
const r=851,ceiling=-421,storey=227;

/** Inside the cylindrical sorting room. The radial roof, curving gallery,
 * glazing bars and drawer fronts all share the same eye and focal length. */
function polar(a:number,h:number,radius=r):XY {
  const d=1239/(737+radius*Math.cos(a));
  return [vanishingX+d*radius*Math.sin(a),vanishingY+h*d];
}

function panel(a:number,h:number,width:number,height:number,radius=r) {
  return [...polar(a,h,radius),...polar(a+width,h,radius),
    ...polar(a+width,h+height,radius),...polar(a,h+height,radius)];
}

function band(b:Kit,h:number,radius:number,start:number,end:number,
              color:string,w:number,sub=69) {
  const q=[];
  for(let i=0;i<=sub;i++)q.push(...polar(mix(start,end,i/sub),h,radius));
  b.line(q,color,w);
}

function roof(b:Kit) {
  const {fill,line,rand,wash,oval}=b;
  const lens=(a:number,u:number)=>polar(a,ceiling-227*Math.sin(u*1.32),r-u*535);
  const colours=['#0c4259','#1b676e','#216075','#327786','#296f7a','#24647a'];
  for(let j=-12;j<13;j++) {
    const a=bay*j;
    for(let i=0;i<5;i++) {
      const u=i*.137;
      const x=lens(a,u),y=lens(a+bay,u+.14);
      const p=[...x,...lens(a+bay,u),...y,...lens(a,u+.14)];
      fill(p,wash(...x,...y,deep,colours[(i+j+18)%6],aqua),black,3.1);
      b.mask(p,()=>{
        for(let k=0;k<43;k++) {
          const v=rand(),o=u+rand()*.139;
          const n=rand()*.076;
          const e=a+bay*v;
          fill([...lens(e,o),...lens(e+bay*n,o+.034),...lens(e+.013,o+.024)],
            k%2?'#7bdbd943':'#11345145');
        }
      });
      for(let m=0;m<4;m++) {
        const s=a+bay*m/4;
        const d=s+bay*.25;
        line([...lens(s,u),...lens(s,u+.14)],black,i?1.39:2.61);
        line([...lens(s,u+.14),...lens(d,u)],'#164356',1.37);
        line([...lens(s,u),...lens(d,u+.14)],'#215462',.88);
        const [x,y]=lens((s+d)*.5,u+.07);
        oval(x,y,3.2,2.1,i%3?'#f8d896':'#559c9b',black,.91);
      }
    }
    const q=[];
    for(let j=0;j<=32;j++)q.push(...lens(a,j/32));
    line(q,black,16.8);line(q,verdigris,11.8);line(q,'#509091',4.37);line(q,gold,1.28);
    for(let j=1;j<9;j++) {
      const [x,y]=lens(a,j*.1);
      oval(x,y,6,4.63,bronze,black,1.41);oval(x,y-.83,3.75,1.92,gold);
    }
  }
  for(let j=0;j<=5;j++){
    const u=j*.137;
    const h=ceiling-227*Math.sin(u*1.32),radius=r-u*535;
    band(b,h,radius,-2.33,2.33,black,7.58);
    band(b,h-1.4,radius,-2.33,2.33,aqua,2.17);
  }
  // The uppermost panes are missing. The daylight moves on the edge
  // of the broken glass when the shaft is unlatched.
  glow(b.ctx,908,-37,641,'#64e4e5',.65,.69);
  glow(b.ctx,871,-69,326,'#faffd5',.83,.74);
}

function rows(b:Kit,j:number,a:number,h:number) {
  const {line,fill,oval,rand}=b;
  const stone=['#8a5749','#885245','#664243','#633c38','#4b4140','#794e3e'];
  fill(panel(a,h,bay,storey),'#63453e',black,3.71);
  for(let k=0;k<9;k++){
    for(let i=0;i<7;i++){
      const s=a+bay*(i-k%2*.5)/6;
      const right=Math.min(s+bay/6,a+bay);
      const x=Math.max(a,s);
      if(right-x<.0001)continue;
      const y=h+k*13;
      fill(panel(x,y,right-x,12.88),stone[Math.floor(rand()*6)],'#142738',1.08);
    }
  }
  // Each arch follows the curvature of the drum, including the
  // key stone, oxide stain, brass reveal and cable anchors.
  const centre=a+bay*.5;
  const arc=(t:number,size=58)=>polar(centre+Math.cos(t)*size/r,h+81-Math.sin(t)*size);
  const hole=[...polar(centre-58/r,h+206)];
  for(let k=0;k<=31;k++)hole.push(...arc(Math.PI*(1-k/31)));
  hole.push(...polar(centre+58/r,h+206));
  fill(hole,b.wash(...polar(a,h+29),...polar(a,h+207),black,'#264c55',indigo),indigo,4.21);
  for(let i=0;i<15;i++) {
    const x=i*Math.PI/15,y=(i+1)*Math.PI/15;
    const size=i===7?82:74;
    fill([...arc(x),...arc(y),...arc(y,size),...arc(x,size)],i%3?verdigris:bronze,black,2.23);
    line([...arc(x,61),...arc(x,size-2),...arc(y,size-2)],aqua,1.26);
  }
  const window=j%4===0;
  for(let i=-4;i<=4;i++){
    const e=arc(i*Math.PI/9+Math.PI*.5,54);
    line([...polar(centre,h+83),...e],black,1.94);
    const [x,y]=arc(i*Math.PI/9+Math.PI*.5,47);
    oval(x,y,2.5,2.3,window?gold:aqua);
  }
  if(window) {
    b.mask(hole,()=>{
      const x=centre-53/r,y=h+43;
      fill(panel(x,y,107/r,151),b.wash(...polar(x,y),...polar(x,y+151),
        '#24526d','#64b8bb','#bcd2ab','#41818c'),'#15405a',2);
      for(let i=1;i<6;i++)line([...polar(x+18*i/r,y),...polar(x+18*i/r,y+151)],black,3);
      for(let i=0;i<5;i++)line([...polar(x,y+i*31),...polar(x+107/r,y+i*31)],black,3);
      for(let i=0;i<84;i++) {
        const [x,y]=polar(centre+(rand()-.5)*.12,h+49+rand()*150);
        line([x,y,x+1,y+rand()*8],i%2?'#fffbb84a':'#10213875',1.3);
      }
      const [u,v]=polar(centre,h+27);
      glow(b.ctx,u,v,142,'#61d6e0',.41);
    });
  } else {
    const step=bay*.64/5;
    const offset=centre-step*2.5;
    for(let k=0;k<6;k++){
      for(let l=0;l<5;l++){
        const x=offset+l*step,y=h+82+k*18.21;
        fill(panel(x,y,step,18),k%2?black:indigo,'#79604d',2.33);
        if(rand()<.17)continue;
        const n=1+Math.floor(rand()*4);
        for(let i=0;i<n;i++) {
          const v=y+13-2.34*i;
          const d=rand()*.012;
          fill([...polar(x+.002,v),...polar(x+step-.002,v-d*231),
            ...polar(x+step-.001,v+3-d*213),...polar(x+.003,v+3)],
            i%3?'#b5a67e':'#97b2a1',indigo,.72);
        }
      }
    }
    const [x,y]=polar(centre,h+62);
    badge(b.ctx,x,y,.267+.21*Math.abs(centre),-Math.sin(centre)*.24);
  }
  for(const s of [a+.008,a+bay-.008]){
    const u=polar(s,h),v=polar(s,h+214);
    line([...u,...v],indigo,12);line([...u,...v],bronze,6.73);
    line([u[0]-1,u[1],v[0]-1,v[1]],aqua,1.95);
    for(const y of [28,62,124,186]){
      const p=polar(s,h+y);
      oval(...p,5.74,3.1,gold,black,1.81);
    }
  }
  const col=a+bay;
  for(const [width,hue] of [[26,black],[21,verdigris],[13,'#406d70'],[8,'#104153'],[5,'#2d6770']] as const) {
    line([...polar(col,h,r-19),...polar(col,h+223,r-19)],hue,width);
  }
  const [u,v]=polar(col,h+14,r-19);
  const end=polar(col,h+223,r-19);
  line([u-5,v,end[0]-5,end[1]],aqua,2.05);
  for(const dy of [9,16,107,207]) {
    const x=col-.017,w=.034;
    fill(panel(x,h+dy,w,7,r-19),bronze,black,1.87);
    line([...polar(x,h+dy,r-19),...polar(x+w,h+dy,r-19)],gold,1.27);
  }
}

function railings(b:Kit,h:number) {
  // Open grilles project over the dispatch bays. Water stains are combed
  // downward from the rivets instead of scattered through the room.
  const {line,oval,rand}=b;
  for(let i=-10;i<10;i++){
    const a=i*bay;
    const q=[...polar(a,h-13,r),...polar(a+bay,h-13,r),...polar(a+bay,h-9,r-91),...polar(a,h-9,r-91)];
    b.fill(q,black,indigo,1);
    for(let j=0;j<10;j++) {
      const u=a+bay*j/10;
      const p=polar(u,h-15,r-91),k=polar(u,h-48,r-91);
      line([...p,...k],black,j%5?1.58:4.3);
      line([p[0]+1,p[1],k[0]+1,k[1]],aqua,.81);
      oval(...k,j%5?1.7:3.4,2.4,j%5?aqua:gold,black,.78);
      if(j%2===0){
        line([...p,...polar(u+bay*.2,h-48,r-91)],verdigris,1.4);
        line([...k,...polar(u+bay*.2,h-15,r-91)],verdigris,1.4);
      }
      if(j%5===0) {
        const [x,y]=p;
        for(let d=0;d<5;d++)line([x+d,y+2,x+d-1,y+19+rand()*35],'#1321327d',1+rand()*2);
      }
    }
  }
  for(const [y,w,hue] of [[-46,4,black],[-47,1.45,gold],[-39,1.37,verdigris],[-6,18,indigo],
    [-13,4,aqua],[-7,2.68,bronze],[.7,2.45,verdigris]] as const) {
    band(b,h+y,r-91,-1.96,1.96,hue,w);
  }
}

export const rotunda=crop(c=>{
  const b=kit(c,139265);
  const {rect,rand,wash}=b;
  rect(-342,-201,2286,1702,wash(744,-132,913,1156,'#82dbde','#117997','#054765','#071728'));
  roof(b);
  for(let k=0;k<5;k++) {
    const h=ceiling+k*storey;
    for(let i=-9;i<9;i++)rows(b,i,i*bay,h);
  }
  for(let k=0;k<6;k++)railings(b,ceiling+k*storey);
  const sky=wash(0,-211,0,1353,'#2a95a724','#10789a54','#095e8092','#083348d2','#041334fa');
  rect(-331,-213,2311,1731,sky);
  for(let i=0;i<86;i++) {
    const x=rand()*2441-432,y=rand()*991,w=rand()*39+1,h=46+rand()*582;
    b.fill([x,y,x+w,y-31,x+w*2-236,y+h,x-271,y+h],wash(x,y,x-311,y+h,'#70f6ea1c','#308e9501'));
  }
  for(let i=0;i<4;i++)b.stipple(-317,-210,2297,1553,11887,i%2?'#77aca634':'#0a283c49',2.63,.58);
  glow(c,794,81,1191,'#6cf0f2',.19,.64);
},[-293,-177,2189,1502],1.04);

export function awaken(c:Brush,t:number,amount:number) {
  if(amount<=0)return;
  const {oval,line}=kit(c);
  for(let j=0;j<4;j++)for(let i=-9;i<9;i++) {
    const u=(i+.5)*bay;
    const h=ceiling+j*storey+102;
    const [x,y]=polar(u,h-41);
    const on=Math.max(0,Math.min(1,amount*3.82-j*.44-1.41*Math.abs(u-.27)));
    if(on<.004 || i%4===0)continue;
    const a=on*(.77+.18*Math.sin(t*2.7+i)+.05*Math.sin(7*t-j));
    const z=.84+.57*Math.abs(u);
    glow(c,x,y+36,148*z,'#ffc075',.57*a,1.17);
    glow(c,x,y,57*z,'#ffb24f',.95*a);
    c.save();c.globalAlpha*=a;
    oval(x,y,4.33*z,3.86*z,'#ffeabe');
    line([x-16*z,y-2,x+16*z,y-2],'#ffe49f',1.37);
    for(let m=0;m<4;m++) {
      const k=polar(u,h+24*m);
      line([k[0]-24*z,k[1],k[0]+17*z,k[1]-1],'#ffdca7bf',2.15);
    }
    c.restore();
  }
}

/** A drawer generates a packet at its actual projected address. */
export function drawer(row:number,col:number,slot:number) {
  return polar((col+.5)*bay+(slot%5-2)*.025,ceiling+row*storey+85+18*Math.floor(slot/5));
}
