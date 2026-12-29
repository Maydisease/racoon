import {crop} from '../../../scenery/paint';
import {Brush,Kit,ReelFrame,fract,glow,kit,unit} from '../tram/art';

const dark='#08213a',ash='#164259',rim='#6fc5c1';
type P=[number,number];

function rib(b:Kit,x:number,y:number,w:number,depth:number,lit:boolean,span:number) {
  const {ctx,line,fill,rect,oval,rand,wash}=b;
  const edge=lit?'#91d2c9':'#368b98';
  const hue=lit?'#1c5061':'#073850';
  const blue=lit?'#296a74':'#134360';
  const rust=lit?'#874a47':'#2f485a';
  ctx.save();ctx.translate(x,y);ctx.scale(w/260,w/260);
  // Three sandstone courses, with an iron truss in the spandrel.
  const face='M0-17H261V404H232V153C232 9 28 8 28 154V404H0Z';
  fill(face,wash(-5,6,257,73,dark,blue,hue,ash),dark,1.42);
  b.mask(face,()=>{
    for(let i=0;i<18;i++) {
      const v=i*13-4;
      line([0,v,260,v+1],dark+'92',1.11);
      for(let u=(i%2)*9;u<259;u+=21+rand()*27)line([u,v,u,v-12],dark+'7b',.93);
    }
    for(let i=0;i<210;i++){
      const dx=rand()*260,dy=rand()*167;
      b.dab(dx,dy,1+rand()*7,2+rand()*9,i%3?dark+'87':rust+'85',-1);
    }
    for(let i=0;i<13;i++) {
      const x=i*21.67;
      line([x,4,x,11+rand()*29],edge+'71',.81);
    }
  });
  if(lit) {
    const foot=Math.max(402,depth*260/w);
    fill('M31 '+foot+'H57V163C57 42 211 48 232 154C233 24 28 17 28 151V'+foot+'Z',dark);
    fill('M29 168C39 67 159 9 223 116C166 8 29 53 29 148Z','#101c36');
    for(let i=0;i<22;i++) {
      const a=Math.PI*i/22+.016;
      line([130+102*Math.cos(a),152-104*Math.sin(a),160+97*Math.cos(a),168-94*Math.sin(a)],ash,1.1);
    }
  }
  for(let j=0;j<17;j++) {
    const point=(i:number,r:number):P=>[130+r*Math.cos(i*Math.PI/17),151-r*Math.sin(i*Math.PI/17)];
    fill([...point(j,103),...point(j,124),...point(j+1,124),...point(j+1,103)],j%4?blue:hue,dark,1.23);
    line([...point(j,121),...point(j+1,121)],edge,.96);
    if(lit&&j%3===1)oval(...point(j+.48,112),2.39,2.53,rust,dark,.86);
  }
  for(const u of [0,260]) {
    const high=Math.max(258,depth*260/w);
    fill([u-28,149,u+28,149,u+33,high,u-36,high],wash(u-23,0,u+28,3,hue,dark,blue,hue),dark,2);
    fill([u-31,147,u-26,147,u-25,high,u-34,high],dark);
    line([u+26,148,u+31,high],edge,1.28);
    for(let v=148;v<high;v+=86) {
      rect(u-34,v,69,9,rust,dark,1.17);
      line([u-36,v,u+37,v],edge,1.39);
      for(let k=0;k<5;k++) {
        const dx=u-27+13*k;
        oval(dx,v+5,1.24,1.34,edge);
        const len=23+rand()*54;
        line([dx,v+9,dx+2,v+len],dark+'84',1+rand()*2.5);
      }
    }
    rect(u-26,-12,53,36,hue,dark,1.8);
    rect(u-34,-3,68,9,blue,dark,1.4);
    line([u-31,1,u+29,1],rim,1.32);
    for(let j=0;j<11;j++) {
      const dx=u-26+rand()*57;
      const h=rand()*29;
      line([dx,-8,dx-3,-9-h*.48,dx+2,-6-h,dx+5,-9-h*1.14],dark,1.71);
    }
  }
  for(const [v,h] of [[-18,10],[-2,3],[11,7]]) {
    rect(-1,v,262,h,hue,dark,1.44);
    line([0,v,260,v],edge,.86);
  }
  for(let j=0;j<19;j++) {
    const dx=j*14.35;
    line([dx,-18,dx,-39],dark,2.7);
    line([dx-.76,-17,dx-.76,-39],edge,.77);
    line([dx,-34,dx+14,-18],dark,1.6);
  }
  line([0,-39,260,-39],dark,3.61);
  line([0,-41,260,-41],edge,1.04);
  if(lit&&span%2===1) {
    line([12,-18,12,-133],dark,4);
    line([0,-118,41,-118,14,-88],dark,2.4);
    line([14,-133,14,-62],rim,1.2);

  }
  if(span%3===1) {
    for(let j=0;j<4;j++) {
      const x=45+j*5;
      const y=22+j*4;
      const trail=new Path2D();
      trail.moveTo(x,y);trail.bezierCurveTo(71,y+11,82,118,78+rand()*23,166+rand()*181);
      line(trail,ash,1.46);
    }
  }
  ctx.restore();
}

/** The aqueducts step towards one another in perspective. Each bay is
 * projected separately, keeping the columns vertical even on a raked deck. */
export function viaduct(b:Kit,x:number,y:number,width:number,depth:number,n:number,
                        turn:number,lit=false) {
  const {ctx}=b;
  const pylons:P[]=[];
  for(let j=n-1;j>=0;j--) {
    const u=j/n,v=(j+1)/n;
    const q=(s:number)=>s*(1.52-.52*s);
    const h=width*(q(v)-q(u)),dy=turn*(q(v)-q(u));
    ctx.save();
    ctx.transform(1,dy/h,0,1,x+width*q(u),y+turn*q(u));
    rib(b,0,0,h*1.003,depth,lit,j);
    if(lit&&j%2===1)pylons.push([x+width*q(u)+12*h/260,y+turn*q(u)+(12*dy-126*h)/260]);
    ctx.restore();
  }
  for(let j=1;j<pylons.length;j++) {
    const [u,v]=pylons[j-1],[a,bottom]=pylons[j];
    for(const d of [0,13]) {
      const p=new Path2D();
      p.moveTo(u,v+d);
      p.quadraticCurveTo((a+u)*.5,(v+bottom)*.5+(u-a)*(.23+d*.002),a,bottom+d);
      b.line(p,dark,1.73);
    }
  }
}

function roofs(b:Kit,x:number,y:number,w:number,h:number,level:number) {
  const {ctx,rect,fill,line,rand,wash}=b;
  ctx.save();
  ctx.translate(x,y);
  const a=level===0?'#13536e':'#07334f',edge=level===0?'#418294':'#275e76';
  rect(0,0,w,h,wash(0,51,w,21,a,dark,a));
  fill([w,0,w+w*.44,-w*.23,w+w*.44,h,w,h],dark);
  fill([-4,0,w*.31,-w*.69,w*.47,-w*.71,w+3,0],a,dark,1.14);
  fill([w*.47,-w*.71,w,-w*.9,w*1.46,-w*.23,w,2],dark);
  line([-3,0,w*.36,-w*.71,w*.47,-w*.71,w,0],edge,1.81);
  for(let i=0;i<3;i++){
    const l=.18*w,x=w*.11+w*i*.29;
    for(let j=14;j<h;j+=24) {
      rect(x,j,l,12,dark,edge,.6);
      if(rand()<.16) rect(x+1,j+7,l*.63,1.4,'#7fbdb0');
    }
  }
  rect(-3,-4,w+6,6,edge,dark,.73);
  if(level===0||w<30){ctx.restore();return;}
  for(let i=0;i<6;i++) {
    const v=rand()*w;
    line([v,1,v,h*rand()],dark,rand()*5);
  }
  ctx.restore();
}

export const faded=crop(c=>{
  const b=kit(c,169332);
  for(let i=0;i<72;i++) {
    const x=b.rand()*2174,y=655+163*b.rand()+117*Math.sin(x*.007);
    const w=b.rand()*86+14;
    roofs(b,x,y,w,1692-y,i%2);
  }
  viaduct(b,-166,728,2682,1138,15,-586);
  b.rect(-71,-289,2411,2210,b.wash(0,92,21,1339,'#428eab00','#1e85997f','#165170ab','#05213efe'));
},[0,-242,2172,1734],.89);

export const aqueduct=crop(c=>{
  const b=kit(c,16904);
  viaduct(b,-113,44,2523,1841,7,732,true);
  b.rect(-188,-406,2671,2823,b.wash(0,-112,14,1656,'#25657a37','#12476935','#0d284dbf','#071938f0'));
},[0,-357,2172,2002],1.01);

function grass(b:Kit,x:number,y:number,scale:number,turn:number) {
  const {ctx,rand,fill,line}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.rotate(turn);
  for(let i=0;i<17;i++) {
    const dx=rand()*43-21,h=rand()*136+29;
    const drift=rand()*54-22;
    const k=rand()*11-3;
    const p=new Path2D();
    p.moveTo(0,2);
    p.bezierCurveTo(dx,-h*.21,dx+drift,-h*.44,k+drift,-h*.71);
    p.quadraticCurveTo(k-drift,-h*.87,k+drift,-h);
    p.bezierCurveTo(k-drift+14,-h*.86,dx+drift+13,-h*.42,5,4);
    fill(p,i%3?'#0a5058':'#12756c','#092d49',1.1);
    line([1,0,dx*.51,-h*.21,k+drift*.61,-h*.51],i%4?'#57af8a':'#23777a',1.32);
  }
  ctx.restore();
}

export function rivets(b:Kit,x:number,y:number,length:number,h:number,num:number) {
  const {line,oval,rand}=b;
  for(let j=0;j<num;j++) {
    const u=x+(j+.5)*length/num;
    oval(u,y,h,h,'#122436','#092034',1.73);
    oval(u-h*.12,y-h*.15,h*.77,h*.73,j%3?'#58605c':'#843c32');
    line([u-h*.66,y-h*.13,u-h*.37,y-h*.61,u+h*.36,y-h*.63],'#a0dedd',h*.27);
    line([u,y+h,u+2,y+h*rand()*6.73],'#a5543475',h*.69);
  }
}
export function crust(b:Kit,x:number,y:number,s:number,vivid=false) {
  const {ctx,rand,fill,oval,line}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  for(let j=0;j<41;j++) {
    const r=1+rand()**2*11,a=j*2.35;
    const px=Math.sqrt(j)*7*Math.cos(a),py=Math.sqrt(j)*4*Math.sin(a);
    const dark=vivid?'#603648':'#182f3f';
    const coral=vivid?'#c2575e':'#4b7580';
    const light=vivid?'#ffbc84':'#86d6ca';
    fill([px-r,py,px-r*.53,py-r*.71,px+r*.38,py-r*.89,px+r,py,px+r*.16,py+r*.51],coral,dark,1.1);
    oval(px,py-r*.81,r*.58,r*.28,dark,light,1.11);
    line([px-r*.46,py-r*.51,px-r*.67,py+.09*r],light,.93);
  }
  ctx.restore();
}
export const column=crop(c=>{
  const b=kit(c,4919);
  const {line,rect,wash,fill,rand}=b;
  rect(-103,-671,251,2748,wash(-115,-332,152,-323,'#050f29','#192a44','#19435a','#15304a','#207180','#122740'));
  for(let j=0;j<24;j++){
    const x=rand()*233-87;
    line([x,-651,x+rand()*16,1819],j%2?'#142646':'#133049',rand()*7);
  }
  for(let i=0;i<18;i++){
    const y=i*126-520;
    for(let j=0;j<43;j++) {
      const x=rand()*238-102,d=rand()*66;
      b.dab(x,y+rand()*51,rand()*7,d,j%3?'#392239ab':'#98534481',2);
    }
    rect(-87,y,212,2,'#050f29');
    rivets(b,-76,y+8,195,3.1,10);
    if(i%3!==2)continue;
    rect(-119,y-12,267,38,wash(-104,0,146,14,'#10253a','#153f52','#8d5b51','#1b394f','#387379'),dark,3.14);
    rect(-123,y-14,277,6,'#4d6e76',dark,1.48);
    line([-108,y-15,146,y-15],rim,1.24);
    rivets(b,-112,y+3,252,5.6,11);
    grass(b,126,y-13,.63,.28);
    grass(b,-68,y-16,.79,-.52);
    crust(b,144,y-3,.83,i%2===1);
    crust(b,-74,y-8,.57);
    fill([146,y+12,247,y+113,237,y+139,146,y+79],'#13263d',dark,2.68);
    line([144,y+12,238,y+113],'#658799',4.8);
  }
  for(const x of [-103,-87,81,127,137]) {
    line([x,-642,x,1821],dark,6.55);
    line([x+2,-642,x+2,1821],x<0?'#184555':rim,2.72);
  }
  line('M84-278Q71 86 242 281L223 374Q142 514 233 601Q93 1087 256 1769',dark,12.91);
  line('M86-278Q73 86 244 281L225 374Q144 514 235 601Q95 1087 258 1769','#286572',3.34);
  b.stipple(-114,-646,259,2462,1983,'#a6987797',2.96,1.2);
},[-159,-576,450,2346],1.13);

export function bank(c:Brush,f:ReelFrame,layer:number,x:number,y:number,z=1,side:1|-1=1) {
  c.save();c.translate(x,y);c.scale(z*side,z);
  f.blit(layer);
  c.restore();
}

/** Incandescent plankton gather on the ruined piers. Fixed points of
 * contact pulse outwards from the first one brushed by the diver. */
export function lights(c:Brush,t:number,x:number,y:number,z:number,phase:number) {
  c.save();c.translate(x,y);c.scale(z,z);
  const b=kit(c,331240);
  for(let i=0;i<78;i++) {
    const dx=b.rand()*163-83,r=1+4.36*b.rand();
    const a=fract(.78*b.rand()+t*.048);
    const dy=-a*1146;
    const v=unit(phase-a*1.27);
    if(v<=0)continue;
    const u=dx+46*Math.cos(6*a+i*.78);
    const pulse=v*(.64+.33*Math.cos(i+t*2.67));
    glow(c,u,dy,11*r,'#48fff1',pulse*.71);
    b.oval(u,dy,r,r*.79,'#cffff0');
    if(i%3===0) b.line([u-2*r,dy,u+2*r,dy],'#b1ffef',1.26);
  }
  c.restore();
}

