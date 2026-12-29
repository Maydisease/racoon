import {cut, Plate, path} from '../citadel/plate';
import {collar, lancet, pane, pin, score, Stone} from '../citadel/masonry';
import {ellipse, fleur, gild} from './brass';

export const violet:Stone={ink:'#412537',side:'#603447',wall:'#7b4052',lit:'#ac5860',edge:'#e4916e'};
export const evening:Stone={ink:'#251522',side:'#351d30',wall:'#583045',lit:'#9e5149',edge:'#dfa065'};
export const basalt:Stone={ink:'#100d18',side:'#211421',wall:'#39212c',lit:'#774338',edge:'#d38755'};
export const rust:Stone={ink:'#110c14',side:'#241420',wall:'#52272b',lit:'#b1653c',edge:'#ffd183'};
export const slate:Stone={ink:'#130d18',side:'#211b2b',wall:'#383041',lit:'#69515a',edge:'#dea064'};

/** A squared-off column of broken masonry rooted in the cliff. */
export function shaft(p: Plate,x:number,y:number,w:number,h:number,s:Stone,depth=1):void {
  if(h<=0) return;
  const a=x-w*.5,b=x+w*.5;
  p.fill([a,y,b,y,b+w*.16,y+h,a-w*.17,y+h],s.side,s.ink,.81);
  p.fill([a+.5,y,x+w*.15,y,x+w*.22,y+h,a-w*.14,y+h],s.wall);
  p.line([a+.31,y,a-w*.15,y+h],s.lit,.98);
  p.line([x+w*.27,y,b+w*.083,y+h],s.ink,.83);
  p.line([x-w*.27,y,x-w*.32,y+h],s.side,Math.max(.65,.05*w));
  p.line([x+w*.19,y,x+w*.22,y+h],s.lit,.69);
  if(w>5) {
    collar(p,x,y+1,w*1.16,s,w*.068);
    if(h>2.2*w) collar(p,x,y+w*.51,w*1.1,s,w*.026);
    if(h>4*w) collar(p,x,y+h*.68,w*1.09,s,w*.063);
    score(p,a,y,w,h,s);
  }
  if(w>14) {
    const cuts=new Path2D(), lights=new Path2D();
    for(let v=y;v<y+h;v+=Math.max(6,w*.28)){
      cut(cuts,a,v,b,v-.33);
      cut(lights,a,v+.56,x+w*.18,v-.1);
      const z=p.rnd(a,b);
      cut(cuts,z,v,z+.47,v+w*.27);
    }
    p.line(cuts,s.ink+'cf',.72*depth);
    p.line(lights,s.lit+'9f',.55*depth);
    p.line([a-.09*w,y+w*.62,a-.09*w,y+h],s.side,w*.12);
    p.line([a-.13*w,y+w*.74,a-.16*w,y+h],s.edge,.69);
  }
}

export interface Viaduct {
  a:number; b:number; y:number; end:number; spans:number; taper:number;
  bed:number; piers:number; stone:Stone;
}

/** A bridge receding obliquely across the gorge. The deck is straight;
 * individual spans get shorter at the far end, as do parapets and keys. */
export function viaduct(p:Plate,v:Viaduct):void {
  const {a,b,y,end,spans,taper,bed,piers,stone:s}=v;
  const slope=(end-y)/(b-a), length=b-a;
  const point=(k:number)=>length*(k/spans)*(1+taper*(1-k/spans));
  const c=p.c;
  c.save();
  c.translate(a,y);
  c.transform(1,slope,0,1,0,0);
  const upper:number[]=[],lower:number[]=[];
  for(let k=0;k<spans;k++){
    const left=point(k),right=point(k+1),w=right-left,x=(left+right)/2;
    const beam=w*.142,rise=w*.57;
    const arch=lancet(x,beam,w*.81,beam+rise,rise);
    arch.lineTo(right,beam+rise+1);
    arch.lineTo(right+.22,-1);
    arch.lineTo(left-.22,-1);
    arch.lineTo(left,beam+rise);
    arch.closePath();
    p.fill(arch,s.wall,s.ink,.71);
    p.line(lancet(x,beam*1.29,w*.76,beam+rise+1,rise*.96),s.ink,w*.046);
    p.line(lancet(x,beam*1.11,w*.81,beam+rise,rise),s.lit,.83);
    p.line(lancet(x,beam*.68,w*.89,beam+rise,rise),s.side,1.56);
    for(const q of [-1,1]) {
      const pt=x+q*w*.33;
      pane(p,pt,beam*.96,w*.076,beam*1.84,s);
      if(w>48) {
        p.line([pt,beam*.84,pt,beam*1.91],s.side,.74);
        p.fill(ellipse(x+q*w*.215,beam*.99,w*.019),s.ink,s.lit,.48);
      }
      if(w>58) for(let i=1;i<16;i++) {
        const t=i/16;
        const xx=x+q*(2*t-t*t)*w*.405, yy=beam+rise*(.69*t+.31*t*t);
        p.line([xx,yy,xx+q*w*t*.044,yy-.069*w*(1-t)],s.ink,.54);
      }
    }
    if(w>92) {
      p.fill([x-.035*w,beam-.04*w,x+.035*w,beam-.04*w,x+.02*w,beam+.014*w,x,beam+.052*w,x-.021*w,beam+.02*w],s.side,s.ink,1.13);
      p.line([x-.026*w,beam-.025*w,x-.016*w,beam+.012*w,x,beam+.035*w],s.edge,1.18);
      fleur(p,x,beam-.012*w,w*.032);
    }
    upper.push(left,0,right,0);
    lower.unshift(right,beam*.58,left,beam*.58);
  }
  for(let k=0;k<=spans;k++){
    const x=point(k),w=length/spans*(1+taper*(1-2*k/spans));
    const h=Math.max(w*.82,bed-y-x*slope);
    const thickness=w*piers;
    shaft(p,x,w*.46,thickness,h,s);
    collar(p,x,w*.6,thickness*1.14,s,1.2);
    if(w>28) {
      pin(p,x,-w*p.rnd(.06,.21),w*.064,w*.57,s);
      p.line([x-w*.087,w*.11,x-w*.087,w*.52],s.lit,.92);
      if(w>111) {
        for(const side of [-1,1]) {
          shaft(p,x+side*w*.05,w*.5,w*.043,h*.64,s);
          pin(p,x+side*w*.066,w*.22,w*.049,w*.71,s);
        }
      }
    }
  }
  p.fill([...upper,...lower],s.side,s.ink,.96);
  p.line([0,-1,length,-1],s.lit,1.45);
  p.line([0,.42,length,.42],s.edge,.71);
  for(let x=0;x<length;x+=p.rnd(1.46,4.3)){
    const span=length/spans*(1+taper*(1-2*x/length));
    const h=span*.062;
    p.line([x,-1,x-.36,h],p.rnd()<.46?s.ink:s.wall,p.rnd(.42,1.34));
    if(p.rnd()<.33) p.line([x,-p.rnd(.22,1.08)*h,x,.22],s.ink,.88);
  }
  c.restore();
}

function trace(crest:number[],x:number):number {
  for(let i=2;i<crest.length;i+=2){
    if(crest[i]>=x) {
      const u=(x-crest[i-2])/(crest[i]-crest[i-2]);
      return crest[i-1]+(crest[i+1]-crest[i-1])*u;
    }
  }
  return crest[crest.length-1];
}

/** Split basalt. The rock is painted and scratched before the aged upper
 * lip is placed over it. Long faults consistently lean out over the void. */
export function cliff(p:Plate,crest:number[],bed:number,s:Stone,lean:number,scale=1):void {
  const start=crest[0],end=crest[crest.length-2];
  const top=p.chip(p.chip(crest,14*scale,3.2*scale),4.8*scale,1.7*scale);
  const low=Math.min(...crest.filter((_,i)=>i%2));
  const sides=p.chip([end,crest[crest.length-1],end+lean*(bed-crest[crest.length-1]),bed,
    start+lean*(bed-crest[1]),bed,start,crest[1]],12*scale,4.1*scale);
  const rock=path([...top,...sides]);
  p.fill(rock,p.wash(low,bed,s.side,s.ink,s.side,s.wall),s.ink,1.3);
  const c=p.c;
  c.save();
  c.clip(rock);
  const cuts=new Path2D(), crumbling=new Path2D(),shine=new Path2D(), planes=new Path2D();
  const localLean=lean+.14;
  for(let x=start-12;x<end+14;x+=p.rnd(2.8,9.1)*scale) {
    const y=trace(crest,x)-4;
    const width=p.rnd(3.8,22.6)*scale;
    const d=(bed-y)*p.rnd(.26,1.28);
    if(d<1)continue;
    const dx=(localLean+p.rnd(-.23,.07))*d;
    const spine=p.chip([x,y,x+dx*.17-width*.11,y+d*.21,
      x+dx*.21+width*.26,y+d*.26,x+dx*.43,y+d*.45,x+dx*.54+width*.22,y+d*.51,
      x+dx*.87-width*.27,y+d*.78,x+dx,y+d],7.3*scale,2.31*scale);
    p.fill([...spine,x+dx*.45+width,y+d*.55,x+dx*.13+width*.86,y+d*.2,x+width,y],s.ink+'d2');
    p.fill([...spine,x+dx*.51-width*.57,y+d*.64,x+dx*.16-width*.7,y+d*.16,x-width,y],
      p.rnd()>.26?s.wall+'b7':s.lit+'94');
    if(p.rnd()<.48) p.line(spine.slice(0,Math.floor(spine.length*.26)*2),s.lit,.72);
    for(let i=0;i<d*.15/scale;i++) {
      const f=p.rnd(.08,.97), a=x+dx*f+p.rnd(-.5,.52)*width,b=y+f*d;
      const h=p.rnd(2,34)*scale;
      const o=lean*h+p.rnd(-2,2)*scale;
      const g=p.rnd()<.23?shine:cuts;
      cut(g,a,b,a+o,b+h);
      cut(crumbling,a-width*.14,b+.11,a+width*.13,b+.3);
      if(p.rnd()<.29) {
        planes.moveTo(a,b);
        planes.lineTo(a+o*.18+width*.17,b+h*.2);
        planes.lineTo(a+o,b+h);
        planes.lineTo(a+o*.43-width*.23,b+h*.37);
      }
    }
  }
  p.fill(planes,s.ink+'82');
  p.line(cuts,s.ink+'d4',1.1*scale);
  p.line(crumbling,s.ink+'b5',.96*scale);
  p.line(shine,s.edge+'61',.64*scale);
  p.fill(rock,p.wash(low,bed,s.wall+'08',s.ink+'21',s.wall+'7e',s.lit+'91'));
  c.restore();
  for(let i=2;i<top.length;i+=2){
    const x=top[i],y=top[i+1],d=p.rnd(2.4,14)*scale;
    p.fill([top[i-2],top[i-1],x,y,x-1.4,y+d,x-d*.49,y+d*.3],s.ink);
    if(p.rnd()<.68) p.line([top[i-2],top[i-1],x,y,x-.31,y+d*.45],s.edge,p.rnd(.36,1.3)*scale);
  }
  p.line(top,s.ink,1.07*scale);
}

/** A tapered fan of alternating ribs. The centre line is the lit edge. */
export function buttress(p:Plate,x:number,y:number,h:number,w:number,s:Stone):void {
  const a=x-w*.5,b=x+w*.5;
  p.fill([a-w*.27,y+h,a,y+w,x,y,b,y+w,b+w*.27,y+h],s.side,s.ink,1.5);
  p.fill([a-w*.27,y+h,a,y+w,x,y,x+.17*w,y+h],s.wall);
  p.line([a-w*.23,y+h,a,y+w,x,y],s.lit,1.78);
  p.line([x-.03*w,y+.78*w,x+.12*w,y+h],s.edge,.87);
  p.line([a+w*.21,y+w,a-w*.06,y+h],s.side,w*.093);
  p.line([x+.34*w,y+w,x+.46*w,y+h],s.ink,w*.104);
  for(const f of [.27,.67,.89]) collar(p,x,y+h*f,w*(1+.45*f),s,w*.076);
  pin(p,x,y-w*2.54,w*.72,y+h*.43,s);
  if(w>23){
    gild(p,[x-2,y+2*w,x-1,y+h*.34],.68,s.edge,s.lit);
    score(p,a,y,w,h,s);
  }
}
