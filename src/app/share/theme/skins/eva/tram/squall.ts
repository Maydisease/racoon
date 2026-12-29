import {Brush,Kit,ReelFrame,fract,glow,kit,randomStream,tau,unit} from './art';
import {crop} from '../../../scenery/paint';

function foam(b:Kit,x:number,y:number,radius:number,scale:number) {
  const {fill,line,rand,oval,stipple}=b;
  for(let k=0;k<13;k++){
    const a=rand()*tau,r=Math.sqrt(rand())*radius;
    const cx=x+Math.cos(a)*r,cy=y+Math.sin(a)*r*scale;
    const p=radius*(.16+rand()*.41);
    const colors=['#7996ad','#abc3cd','#ccd9d3','#f1eed7'];
    const edge:number[]=[];
    for(let q=0;q<14;q++){
      const u=q*tau/14,d=(.69+rand()*.36)*p;
      edge.push(cx+Math.cos(u)*d,cy+Math.sin(u)*d*scale);
    }
    fill(edge,colors[Math.min(3,k%4)]);
    fill([cx-p*.71,cy,cx-p*.24,cy-p*scale,cx+p*.24,cy-p*.71*scale,
      cx+p*.71,cy-p*.5*scale,cx+p*.24,cy-.18*p*scale],'#fcfff0a3');
    stipple(cx-p,cy-p*scale,p*2,p*scale*1.2,23,'#ecf9efba',p*.23,-.4);
  }
  for(let j=0;j<44;j++){
    const a=rand()*tau,r=(.91+rand()*.88)*radius;
    const xx=x+Math.cos(a)*r,yy=y-rand()*17+Math.sin(a)*r*scale;
    const p=rand()*2.2+.8;
    oval(xx,yy,p,p*.78,j%2?'#f2f1e5':'#bfdce4');
    if(j%4===0)line([xx,yy,xx+rand()*14,yy-rand()*31],'#dbe9e4',.58+rand());
  }
}

/** A left-breaking roller, its dark cylindrical throat partly occluded by
 * sheets of aerated water. Origin at the toe of the wave. */
function wavePaint(ctx:Brush) {
  const b=kit(ctx,15817);
  const {mask,line,fill,rand,stipple,wash}=b;
  const body='M0 26C249-62 544-191 536-374C531-495 372-557 202-433C96-392 28-298-79-225Q11-395 166-483C388-661 633-706 840-503Q1023-407 1094-291C1223-215 1251-147 1412-82L1412 219H-126Z';
  fill(body,wash(389,-629,644,48,'#cb6470','#9c293e','#650f32','#32132d','#571334','#b5273c'),'#241329',2.86);
  mask(body,()=>{
    fill('M149-461Q491-648 620-487C689-401 609-147 371-93C496-175 573-316 529-412Q435-549 149-412Z','#2b122dcc');
    for(let j=0;j<1600;j++){
      const t=rand(),x=185+t*1227;
      const y=-598+(t-.23)**2*881+rand()*198;
      const len=71+rand()*236;
      const p=new Path2D();
      p.moveTo(x,y);
      p.bezierCurveTo(x+len*.16,y+len*.17,x+len*.16,y+len*.45,x+len*(t-.22)*.93,y+len);
      line(p,['#320f2d6b','#f3948380','#c55d6a69','#67153791','#33446959'][j%5],.8+rand()*5.61);
    }
    for(let j=0;j<141;j++){
      const t=j/141;
      const x=261+t*932,y=-607+(t-.28)**2*572;
      const path=new Path2D();
      const len=68+rand()*369;
      path.moveTo(x,y);
      path.bezierCurveTo(x+len*.46,y+44,x+len*.31,y+len*.65,x+len*(t-.43)*.92,y+len);
      line(path,j%3?'#f6b6a58c':'#bae3ee8d',rand()*3.6+1.2);
      if(j%3===0)stipple(x,y,19,37,63,'#f4ededa3',3.9);
    }
    for(let j=0;j<846;j++){
      const x=rand()*1412,y=-421+rand()*615;
      const p=new Path2D();
      p.moveTo(x,y);
      p.quadraticCurveTo(x+19,y-18,x+40,y-17-rand()*14);
      line(p,j%3?'#ba45577e':'#30234691',1.44+4*rand());
    }
    fill('M-53 21C184-67 526-67 731-203Q584-92 764-179C858-203 922-271 1072-270Q792-113 1241-148L1418-37 1418 251H-111Z',
      wash(317,-201,355,184,'#b2344375','#6e1a37a8','#311536','#2d112f'));
    for(let j=0;j<2613;j++){
      const x=rand()*1509,y=-161+rand()*347;
      const w=19+rand()*76;
      fill([x,y,x+w*.31,y-1-rand()*8,x+w,y-8,x+w*.44,y+1],
        j%3===0?'#d1777c9f':j%3===1?'#7c233eab':'#ba365799');
    }
    stipple(-73,-691,1487,911,39348,'#160d2949',3.1,-1);
    stipple(-73,-691,1487,911,27831,'#ffb5a554',2.8,-.3);
  });
  for(let j=0;j<112;j++){
    const u=j/111;
    const x=-40+1419*u;
    const y=-278-308*Math.sin(Math.PI*1.14*u)-28*Math.sin(tau*u)+42*u*u;
    foam(b,x,y+rand()*54-44,11+rand()*33,1.34);
    if(j%2===0)foam(b,x+5,y+26+rand()*75,10+rand()*16,1.09);
  }
  for(let j=0;j<43;j++){
    const u=j/43;
    const x=381-439*u;
    const y=-499+257*u*u;
    foam(b,x,y+rand()*31,12+rand()*37,1.08+u);
  }
  for(let j=0;j<72;j++) {
    const x=-43+rand()*1401;
    foam(b,x,-42+rand()*57-81*Math.sin(x*.008),9+rand()*18,.46);
  }
}

export const surgeCel=crop(wavePaint,[-192,-760,1620,995],1);

export function roller(ctx:Brush,f:ReelFrame,x:number,y:number,scale:number,rise:number,layer=5) {
  const u=unit(rise),t=f.time;
  const h=scale*(.52+.48*u);
  ctx.save();ctx.translate(x,y);ctx.scale(scale,h);
  f.blit(layer);
  const {fill,rand,line}=kit(ctx,3265);
  for(let j=0;j<151;j++) {
    const s=fract(j*.7888+t*(.6+rand()*.5));
    const a=rand(),u=-35+853*a,v=-281-319*Math.sin(2.11*a);
    const dx=-179-rand()*94,dy=-148-rand()*136;
    const p=u+s*dx, q=v+s*dy+342*s*s;
    const len=1+rand()*11;
    fill([p,q,p+len,q-3,p+len*1.8,q-5,p+len*.77,q+len*.36],j%3?'#c7e6eed6':'#fff7db');
    if(j%5===0)line([p,q,p+26,q-dy*.087-56*s],'#f7fff1ae',1.5);
  }
  ctx.restore();
}

/** Fan of droplets with independent drag and gravity. The foam clumps fall
 * before the finer drops, so the rail becomes visible again at the tail. */
export function spray(ctx:Brush,time:number,x:number,y:number,extent:number,amount:number,seed:number) {
  if(amount<.005)return;
  const {rand,fill,line}=kit(ctx,seed);
  ctx.save();ctx.translate(x,y);ctx.globalAlpha*=unit(amount*1.24);
  for(let j=0;j<213;j++) {
    const p=fract(time*(.37+.75*rand())+rand());
    const a=(rand()-.5)*2.6;
    const distance=extent*(.24+rand()*.88);
    const speed=distance*2.59;
    const vx=speed*(Math.sin(a)*.43-.15),vy=-speed*Math.cos(a);
    const u=vx*p,v=vy*p+extent*2.34*p*p;
    const size=.61+extent*.012*rand()*(1-p);
    const rx=size*(1.61+rand()*2.18),ry=size*(.78+rand()*1.51);
    if(v>extent*.25||v>999-y)continue;
    const pigment=j%2===0?'#ecfbf5e5':j%3===0?'#a9c6d5c9':'#d1dbdace';
    if(j%4===0) {
      const k=.039+.017*rand();
      line([u-k*vx,v-k*(vy+4.68*extent*p),u,v],pigment,.64+size*.46);
    } else {
      fill([u-rx,v,u-rx*.41,v-ry,u+rx*.21,v-.86*ry,u+rx,v,u+.31*rx,v+ry,u-rx*.72,v+.21*ry],pigment);
    }
  }
  ctx.restore();
}

export function rain(ctx:Brush,t:number,intensity=1,gust=0,sill?:number) {
  if(intensity<.005)return;
  const rand=randomStream(7836);
  const lean=.29+.14*gust+.043*Math.sin(1.64*t);
  ctx.save();ctx.globalAlpha*=unit(intensity);
  for(let k=0;k<5;k++) {
    const count=180-k*22;
    ctx.beginPath();
    for(let j=0;j<count;j++) {
      const a=rand(),b=rand();
      const speed=.68+k*.26+.12*rand();
      const y=fract(b+t*speed)*1134-93;
      const x=fract(a-t*speed*(.143+gust*.051))*1792-94;
      const h=(7+rand()*29)*(1+k*.41);
      if(a>intensity+.14)continue;
      ctx.moveTo(x,y);ctx.lineTo(x-h*lean,y+h);
    }
    ctx.strokeStyle=['#cfe6ea54','#efefed73','#bdd7e45c','#efdcd956','#b3dbee4a'][k];
    ctx.lineWidth=.74+.32*k;
    ctx.stroke();
  }
  if(sill!=null) {
    for(let j=0;j<2;j++) {
      ctx.beginPath();
      for(let i=0;i<107;i++){
        const a=fract(t*(2.6+rand()*2.13)+i*.736);
        const x=rand()*1586,y=sill+rand()*14;
        const h=(4+rand()*14)*(1-a*a);
        ctx.moveTo(x-a*6,y+1);ctx.lineTo(x+5+a*6,y);
        ctx.moveTo(x,y);ctx.lineTo(x-8*a,y-h);
        ctx.moveTo(x+1,y);ctx.lineTo(x+3*a,y-h*.5);
      }
      ctx.strokeStyle=j?'#dcf4f5a0':'#f8efd992';ctx.lineWidth=j?1.15:1.83;ctx.stroke();
    }
  }
  ctx.restore();
}

/** Single cloud-to-water discharge. A longer afterglow subsides smoothly
 * instead of strobing white across the whole login window. */
export function lightning(ctx:Brush,x:number,horizon:number,power:number,seed:number) {
  if(power<.015)return;
  const {line,rand}=kit(ctx,seed);
  ctx.save();ctx.globalAlpha*=unit(power);
  glow(ctx,x,horizon*.23,642,'#b5dafd',.61);
  glow(ctx,x,horizon*.65,364,'#c2e1ff',.48,.87);
  function arc(x:number,y:number,dx:number,length:number,depth:number){
    const points=[x,y];
    for(let j=1;j<=16;j++){
      const r=j/16;
      const xx=x+dx*r+Math.sin(9*r)*length*.043+(rand()-.5)*length*.081;
      const yy=y+r*length;
      points.push(xx,yy);
      if(depth<2&&j<11&&rand()<.28)arc(xx,yy,(rand()<.5?-1:1)*length*.25,length*.42,depth+1);
    }
    if(depth<2)line(points,'#b4d8ff8e',8.9/(depth+1));
    line(points,'#f5fff9',3.89/(1+depth*1.54));
  }
  arc(x+76,-32,-76,horizon+35,0);
  glow(ctx,x,horizon,189,'#daedff',.84,.13);
  glow(ctx,x,horizon,76,'#f8fffd',1);
  ctx.restore();
}
