import {unit} from '../../../scenery/direction';
import {cut} from '../citadel/plate';
import {cord, slab} from '../descent/stone';
import {ink, Pen, Pigment, pigment, tau, V} from './brush';

/** Old chestnut. Long growth rings split around each knot, with dark pegs
 * driven through the outer board. Width includes the exposed bevel. */
export function timber(p: Pen, a: V, b: V, width: number, heat=.27, peg = true): void {
  const length=p.bone(a,b);
  const h=width*.5;
  const edge=pigment('#572d2a','#ffd087',heat);
  const mid=pigment('#351722','#a45532',heat);
  const low=pigment('#180e17','#53242a',heat);
  p.fill([0,-h,length,-h,length,h,0,h],
    p.wash(-h,h,edge,mid,low,mid,low),ink,Math.min(3,width*.06));
  const lines=new Path2D(), lights=new Path2D();
  const knots = [];
  for (let k=0;k<length/(140+width);k++) {
    const x=p.rnd(.06,.94)*length,y=p.rnd(-.44,.44)*h;
    const d=Math.min(h*p.rnd(.12,.23),8);
    knots.push([x,y,d]);
    p.oval(x,y,2.2*d,d,ink,edge,.87);
    p.oval(x-2,y,1.3*d,.44*d,mid,ink,.74);
  }
  for(let i=0;i<width*.53;i++) {
    const y=p.rnd(-h*.94,h*.9), t=p.rnd(0,tau);
    const start=p.rnd(0,.62)*length;
    const l=p.rnd(.09,.47)*length;
    const end=Math.min(length,start+l);
    const strokes=i%4?lines:lights;
    for(let x=start;x<=end;x+=5.6) {
      let u=y+.74*Math.sin(t+x*.03)+p.rnd(-.62,.69);
      for(const [a,b,d] of knots) {
        const dy=y-b,k=1+((a-x)/(3*d))**2+(dy/(1.6*d))**2;
        u+=Math.sign(dy)*d*1.86/k;
      }
      if(x===start) strokes.moveTo(x,u);
      else strokes.lineTo(x,u);
    }
  }
  p.line(lines,'#140b13bf',.94);
  p.line(lights,'#ffb27765',.72);
  p.line(p.chip([0,-h+1.6,length,-h+1.6],6,.67),edge,1.64);
  p.line(p.chip([0,h-3.2,length,h-3.2],5.8,.76),ink,1.65);
  p.line([0,h-1.5,length,h-1.5],mid,1.03);
  p.hatch(0,-h*.9,length,h*1.8,Math.min(295,width*length/102),'#ec975e69');
  if (peg) for(const x of [Math.min(21,h*.95),length-Math.min(21,h*.95)]) {
    const d=Math.min(h*.26,6);
    p.oval(x,-.1*h,d*1.2,d,low,ink,1.89);
    p.oval(x,-.1*h,d*.72,d*.7,'#2c1921',edge,.93);
    p.oval(x-d*.28,-.1*h-d*.42,d*.43,d*.26,edge);
  }
  p.end();
}

/** One wheat spike consists of alternating kernels and fine awns. The
 * same design is carved in the arch, depicted on the shop sign and baked
 * into every loaf. Its root lies at (x,y). */
export function wheat(p: Pen, x: number, y: number, height: number, angle=0, light=.78,
                      fine=false): void {
  p.begin(x,y,height/142,angle);
  const rim=pigment('#885441','#ffe3a0',light);
  const body=pigment('#472529','#eeab44',light);
  const dark=pigment('#251320','#8d411d',light);
  p.stroke('M0 0Q-4-61 0-119',ink,4.7);
  p.stroke('M0 0Q-4-61 0-119',body,2.7);
  p.stroke('M-1 0Q-4-47-2-88',rim,.91);
  for (let i=0;i<7;i++) {
    for (const side of [-1,1] as const) {
      const y=-53-i*9.97+(side===1?0:3.1);
      p.begin(-1.3,y,1-.053*i,.011*i,side);
      p.shape('M-1 1Q-1-12 12-18Q14-6 0 1Z',body,ink,1.14);
      p.stroke('M0 0Q5-11 10-15M10-17Q13-22 14-31',rim,fine?1.3:1.08);
      if(!fine) p.stroke('M5-5Q10-9 11-15L9-10M7-17L10-24',dark,.92);
      p.end();
    }
  }
  p.shape('M-2-112Q-10-118 0-134Q8-119-2-112Z',body,ink,1.21);
  p.stroke('M-3-116L-1-128 0-142M-4-127L-6-136M4-128L6-137',rim,1.06);
  if (!fine) {
    p.shape('M-1-18Q-6-37-31-57Q-18-37-16-29L-3-12Z',dark,ink,1.7);
    p.shape('M0-16C2-29 15-46 23-47Q17-42 13-28Q6-16-1-13Z',body,ink,1.42);
    p.stroke('M-4-20Q-15-39-25-50M4-22L18-41M0-9L-13-26',rim,1.12);
  }
  p.end();
}

export function threeEars(p: Pen,x: number,y: number,size: number,heat: number): void {
  p.begin(x,y,size);
  const gold=pigment('#83503b','#ffd37c',heat);
  const relief=pigment('#432228','#934b2a',heat);
  for (const side of [-1,1] as const) {
    p.begin(0,0,1,0,side);
    p.stroke('M10-8Q38-10 51-27Q63-42 82-38Q108-29 89-10Q71 6 62-10Q54-23 70-27Q79-29 77-20',ink,9.75);
    p.stroke('M10-8Q38-10 51-27Q63-42 82-38Q108-29 89-10Q71 6 62-10Q54-23 70-27Q79-29 77-20',relief,5.57);
    p.stroke('M12-9Q38-11 50-28Q63-43 82-39Q107-30 88-11Q71 5 62-11Q55-22 70-26Q76-27 76-21',gold,1.42);
    p.shape('M56-33Q78-66 122-44Q92-45 89-38L87-44Q76-43 56-33Z',relief,ink,2);
    p.stroke('M62-37Q76-56 110-47',gold,1.41);
    p.oval(77,-19,3.4,3.4,gold,ink,1.6);
    p.end();
  }
  wheat(p,-3,-1,101,-.69,heat);
  wheat(p,3,-1,101,.69,heat);
  wheat(p,0,0,129,0,heat);
  p.shape('M-16-17L-11-23 13-22 15-15 10-7-12-7Z',relief,ink,1.8);
  p.stroke('M-13-16L11-16M-10-10L12-11M-9-20L8-19',gold,1.22);
  p.oval(0,-14,6,6,'#821923',gold,1.77);
  p.oval(1,-16,2.6,2,gold);
  p.end();
}

export function sheaf(p: Pen,x: number,y: number,size: number,angle: number,heat: number): void {
  p.begin(x,y,size,angle);
  p.shape('M-53-302L47-294 39-144 69-8-63 2-36-138Z','#673822',ink,3.11);
  const dark=pigment('#3b2020','#954f27',heat);
  const cut=pigment('#854530','#fed37c',heat);
  for(let i=0;i<74;i++) {
    const x=p.rnd(-39,38),top=p.rnd(-118,116);
    const y=p.rnd(-216,-298),f=p.rnd(0,1);
    const line=[x*1.6,p.rnd(-12,6),x,-137,top,y];
    p.line(line,ink,p.rnd(2.5,6));
    p.line(line,f>.79?cut:dark,p.rnd(.95,2.78));
    if(i%2) wheat(p,top,y,p.rnd(67,134),top*.00358+p.rnd(-.21,.21),heat*p.rnd(.61,1),true);
  }
  for(let i=0;i<5;i++) {
    const a=-152+i*9;
    cord(p,[-41,a],[45,a-2],10,cut,dark);
  }
  p.stroke('M-23-120Q-10-73-12-26M-21-118Q-5-92 5-63L5-20',ink,4.57);
  p.stroke('M-23-120Q-10-73-12-26M-21-118Q-5-92 5-63L5-20',dark,2.32);
  p.end();
}

export const lancet = 'M-96 387V132Q-96 54 0 0Q96 54 96 132V387Z';

/** Flamboyant glazing. Separating panes from leadwork lets light travel
 * between rooms without washing out the mullions or the carved frame. */
export function paneFill(p: Pen,fill: Pigment): void {
  p.shape(lancet,fill,ink,3.2);
}

export function mullions(p: Pen,heat: number): void {
  const bright=pigment('#805752','#ffcd84',heat);
  const middle=pigment('#351c26','#96542f',heat);
  p.clip(lancet);
  const diamonds=new Path2D();
  for(let j=-190;j<512;j+=72) {
    cut(diamonds,-98,j-103,98,j+224);
    cut(diamonds,98,j-103,-98,j+224);
  }
  p.line(diamonds,'#411d27bb',2.51);
  p.line(diamonds,'#fff1be7a',.88);
  const bars = 'M0 395V127M-93 397V188Q-93 153-47 122Q0 149 0 181Q0 149 47 122Q93 153 93 188V397M-98 220H99M-98 314H98';
  p.stroke(bars,ink,11.41);
  p.stroke(bars,middle,6.08);
  p.stroke(bars,bright,1.51);
  for (const side of [-1,1] as const) {
    p.begin(0,0,1,0,side);
    const ogee='M0 161Q3 136 36 119Q61 110 78 78M-1 156Q0 141 31 122Q61 98 36 61Q25 42 0 31M42 209V174Q35 157 27 147';
    p.stroke(ogee,ink,11.75);
    p.stroke(ogee,middle,6.45);
    p.stroke(ogee,bright,1.3);
    p.end();
  }
  const foil='M-12 70C-31 43 29 43 12 70C42 53 42 105 13 91C26 122-27 122-12 91C-44 105-42 53-12 70Z';
  p.stroke(foil,ink,8.68); p.stroke(foil,middle,4.41); p.stroke(foil,bright,1.21);
  p.end();
  p.stroke(lancet,ink,19);
  p.stroke(lancet,middle,12);
  p.stroke(lancet,bright,2.27);
  p.begin(0,-14,1.08);
  p.stroke(lancet,ink,7);
  p.stroke(lancet,bright,1.74);
  p.end();
  slab(p,[-116,385,116,385,127,397,-125,397],heat,.68);
  slab(p,[-125,397,127,397,117,414,-114,414],heat-.1,.68);
}

export function windowGlass(p: Pen,x: number,y: number,w: number,h: number,
                            heat=.48,lit=false): void {
  p.begin(x,y);
  p.ctx.scale(w/192,h/387);
  paneFill(p,p.wash(0,387,...(lit?
    ['#d75321','#fc973e','#ffffaf','#f78b24']:
    ['#702832','#ab4545','#ff9c70','#b64136','#52202a'])));
  p.clip(lancet);
  // Distant crooked roofs cut through the twilight reflected in the glass.
  for(let j=0;j<9;j++) {
    const x=-96+24*j, y=p.rnd(207,320);
    p.fill([x-9,399,x-8,y+36,x+9,y,x+29,y+32,x+32,398],'#4420289a',ink,1.46);
    p.line([x-7,y+33,x+9,y,x+22,y+27],'#f6ad6973',1.41);
    for(let i=0;i<5;i++) p.line([x+5,y+44+i*18,x+5,y+56+i*18],p.rnd()<.2?'#f49437':'#251520',4.58);
  }
  p.hatch(-100,0,197,388,298,'#ffeeab89');
  p.end();
  mullions(p,heat);
  p.end();
}

/** The row edges and individual joints all converge on the same horizon. */
export function pavement(p: Pen,horizon: V,y: number,depth: number,heat=.23): void {
  const [vx,vy]=horizon;
  const project=(x: number,a: number)=>vx+(x-vx)*(a-vy)/(y-vy);
  let j=0;
  const baseH=Math.min(20,(y-vy)/4);
  while(y<depth) {
    const h=baseH*(1+.42*j);
    for(let x= -480-(j%2)*47;x<2040;) {
      const w=p.rnd(74,162)*(1+.08*j);
      const a=project(x,y+h),b=project(x+w,y+h);
      slab(p,[x,y,x+w,y,b,y+h,a,y+h],unit(heat+p.rnd(-.09,.06)),.82);
      x+=w;
    }
    y+=h;j++;
  }
}

export function copperPan(p: Pen,x: number,y: number,s: number,tilt=0,heat=.65): void {
  p.begin(x,y,s,tilt);
  const rim=pigment('#734337','#fdc06c',heat);
  const body=p.grad(-62,-43,59,-19,'#34131c','#873823',rim,'#853722','#3f1621');
  p.stroke('M0-41V-174Q-9-192 0-201Q10-194 0-175',ink,14.72);
  p.stroke('M0-41V-174Q-9-192 0-201Q10-194 0-175',body,9.22);
  p.stroke('M-3-52V-176L-6-190',rim,1.06);
  p.oval(1,-191,4.3,6.1,ink);
  p.oval(0,4,62,60,body,ink,3.1);
  p.oval(-5,0,57,59,p.grad(-65,0,50,-39,'#290f16','#4b1e18','#230f16'),rim,2.62);
  p.oval(-1,-2,46,50,ink,'#64241c',2.6);
  p.hatch(-38,-40,72,75,76,'#e17b4c4d');
  p.stroke('M-49 40Q-3 83 42 38M-36-44Q-22-58-1-57M58 9Q56 24 43 38',rim,1.44);
  p.end();
}
