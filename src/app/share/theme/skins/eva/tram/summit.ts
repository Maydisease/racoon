import {Brush,Kit,ReelFrame,kit,tau} from './art';
import {crop} from '../../../scenery/paint';

const atlasW=1872,atlasH=1300;
function cotton(b:Kit,x:number,y:number,rx:number,ry:number,depth:number) {
  const {rand,fill,dab}=b;
  const shadow=['#764369','#945373','#bb5b65','#d96d5f','#ed8f65'];
  const mid=['#ae5061','#da6254','#ed7958','#ff9964','#ffbd72'];
  const bright=['#e87c5a','#f8945c','#ffac5c','#ffc36e','#ffe699'];
  function flake(a:number,c:number,w:number,h:number,d:number) {
    const p:number[]=[],q:number[]=[],r:number[]=[];
    for(let j=0;j<27;j++) {
      const t=(j+.13*rand())*tau/27+Math.PI,radius=.88+.18*rand();
      const u=a+w*radius*Math.cos(t),v=c+h*radius*Math.sin(t);
      p.push(u,v);
      if(j<14)q.push(u,v);
      if(j>=4&&j<14)r.push(u,v);
    }
    for(let j=8;j>=0;j--) {
      const m=j/4-1;
      q.push(a+w*m,c+h*(.07-.27*m-.42*rand()));
      if(j>=3)r.push(a+w*m,c-h*(.8-.74*m*m+.16*rand()));
    }
    fill(p,shadow[d]);fill(q,mid[d]);fill(r,bright[d]);
    for(let j=0;j<59;j++) {
      const theta=rand()*tau,distance=Math.sqrt(rand());
      const u=w*distance*Math.cos(theta),v=h*distance*Math.sin(theta);
      const n=.7+rand()*Math.min(13,w*.24);
      dab(a+u,c+v,n,n*(.24+.74*rand()),j%3===1?bright[d]+'77':j%3===2?mid[d]+'b1':shadow[d]+'77',-.66*n);
    }
  }
  flake(x,y,rx,ry,depth);
  for(let j=0;j<17;j++){
    const u=-1+2*rand();
    const v=-(.39+.56*rand())*Math.sqrt(1-u*u);
    const a=x+u*rx,c=y+ry*v;
    const w=rx*(.15+.26*rand()),h=ry*(.17+.34*rand());
    flake(a,c,w,h,depth);
    for(let k=0;k<6;k++) {
      const dx=(rand()*2-1)*w,dy=-h*(.1+rand()*.84);
      flake(a+dx,c+dy,w*(.12+.3*rand()),h*(.16+.29*rand()),
        Math.min(4,depth+(dx+dy>-h?0:1)));
    }
  }
}

/** Layered cloud tops. They are open at the top, with a cool shadow at the
 * bottom; several parallax planes can pass the lens at different speeds. */
function highSea(b:Kit) {
  const {wash,rect,rand,fill}=b;
  const front=[-12,187];
  for(let j=0;j<26;j++){
    front.push(j*78,249+33*Math.sin(4.2*j)+rand()*46);
  }
  front.push(1910,621,-14,621);
  fill(front,wash(0,291,0,594,'#de815d','#843960','#572c56','#523662'));
  for(let tier=0;tier<3;tier++) {
    for (let i=-1;i<12;i++){
      const x=i*(187+11*tier)+rand()*93;
      const y=242+tier*124+Math.sin(x*.0068+tier)*66+rand()*39;
      const k=tier===0?3:tier===1?1:0;
      cotton(b,x,y,93+rand()*196,47+rand()*92,k);
    }
  }
  rect(0,386,atlasW,229,wash(0,386,0,617,'#55234200','#52284f40','#3a244ba6'));
}

function bloom(b:Kit,x:number,y:number,size:number,gold:boolean) {
  const {fill,oval,line}=b;
  const r=size;
  line([x,y,x+6*r,y+43*r],'#4a432c',r*2);
  for(let j=0;j<8;j++) {
    const a=j*tau/8,c=Math.cos(a)*r,d=Math.sin(a)*r;
    fill([x,y,x+5*c-3*d,y+5*d+3*c,x+9*c-2*d,y+9*d+2*c,
      x+10*c+2*d,y+10*d-2*c,x+4*c+3*d,y+4*d-3*c],
      gold?'#ffbf38':j%2?'#fff6c9':'#e2c8af');
  }
  oval(x,y,3.28*r,2.97*r,gold?'#da4c28':'#e89223');
}

function furtherShore(b:Kit) {
  const {fill,rand,dab,line,rect,stipple,wash}=b;
  const edge='#362538';
  const path='M-1 226Q171 194 446 206C736 208 1043 145 1230 169Q1471 176 1878 119V642H-1Z';
  fill(path,wash(0,123,0,622,'#9e7843','#605130','#583635','#211d31'),edge,2.35);
  b.mask(path,()=>{
    for(let j=0;j<17642;j++){
      const x=rand()*1880,y=113+rand()*460;
      const n=rand()*6+2;
      dab(x,y,n,n*(.41+rand()*.36),
        ['#826136','#dab457','#72623e','#352634','#dba74f','#353836'][j%6],.5*n);
    }
    // A worn ochre path turns toward the cottage door.
    const track='M-42 263Q514 254 767 212L1268 142L1327 157C857 263 674 268 582 351L-4 423Z';
    fill(track,wash(0,176,0,421,'#ffca71','#daa365','#9d6552'));
    b.mask(track,()=>{
      for(let j=0;j<11083;j++){
        const x=rand()*1238,y=142+rand()*292;
        dab(x,y,rand()*18+2,rand()*3+1,j%2?'#6734406d':'#ffe2a483',2);
      }
    });
    for(let j=0;j<37;j++) {
      const x=-38+j*56,y=373-113*Math.sin(.0014*x)+rand()*48;
      const w=26+rand()*92,h=30+rand()*84;
      fill([x,y,x+w*.5,y-h*.22,x+w,y+8,x+w*.84,y+h,x+5,y+h],j%2?'#573640':'#693d41',edge,1.44);
      fill([x,y,x+w*.5,y-h*.22,x+w,y+8,x+w*.4,y+h*.13],j%3?'#b57151':'#ce9260');
      line([x+8,y,x+w*.48,y-h*.2,x+w*.81,y],'#ffbd76',1.81);
      stipple(x,y,w*.8,h*.84,77,'#17162784',2.44);
    }
  });
  for(let j=0;j<5103;j++){
    const x=rand()*1878;
    const y=296+Math.cos(x*.004)*76+rand()*212;
    const d=5+rand()*25+(y-249)*.044;
    const i=j%7;
    const pigment=['#333429','#383223','#615526','#947030','#696229','#bb8830','#c7a337'][i];
    fill([x-4,y+15,x+4,y-7,x-12,y-d,x-1,y-d*.58,x+6,y+4,x+12,y-11,x+9,y+15],pigment);
    if(j%8===0)line([x+6,y+2,x-10,y-d],'#f9c353',1.49);
  }
  // Weathered stop fence, its upper edge catches the last reflected sun.
  for(let j=0;j<11;j++){
    const x=737+117*j,y=453-63*Math.sin(j*.69);
    const next=453-63*Math.sin((j+1)*.69);
    fill([x-12,y-133,x+4,y-143,x+14,y-132,x+15,y+26,x-7,y+27],
      wash(x-9,y,x+13,y,'#e59753','#784139','#372536'),edge,2.49);
    line([x-11,y-130,x+6,y-142,x+12,y-133],'#ffd38e',2.79);
    fill([x+4,y-108,x+124,next-108,x+124,next-90,x+5,y-86],'#683937',edge,2);
    line([x+4,y-107,x+123,next-108],'#f2a760',3.79);
    stipple(x-7,y-128,16,99,86,'#331a28c9',1.98,.9);
    b.oval(x+4,y-95,3.21,3.29,'#f0b464',edge,1.21);
  }
  for(let j=0;j<322;j++){
    const x=rand()*1859,y=286+Math.cos(x*.004)*72+rand()*211;
    bloom(b,x,y,.21+rand()*.91,j%4===0);
  }
  rect(0,468,atlasW,160,wash(0,466,0,624,'#27162a00','#241831','#181628'));
}

function summit(ctx:Brush) {
  const b=kit(ctx,56474);
  b.mask([0,0,1871,0,1871,618,0,618],()=>highSea(b));
  ctx.save();ctx.translate(0,651);furtherShore(b);ctx.restore();
}
export const highlands=crop(summit,[0,0,atlasW,atlasH],1);
export function clouds(ctx:Brush,f:ReelFrame,left:number,y:number,size:number,layer=5) {
  const img=f.layers[layer],dx=img.width/atlasW,dy=img.height/atlasH;
  const period=atlasW*size;
  for(let x=left-Math.ceil(left/period)*period;x<1586;x+=period){
    ctx.drawImage(img,0,0,1871*dx,616*dy,x,y,period+.56,616*size);
  }
}

export function meadow(ctx:Brush,f:ReelFrame,x:number,y:number,size:number,layer=5) {
  const img=f.layers[layer],dx=img.width/atlasW,dy=img.height/atlasH;
  ctx.drawImage(img,0,651*dy,1871*dx,644*dy,x,y,1871*size,644*size);
}
