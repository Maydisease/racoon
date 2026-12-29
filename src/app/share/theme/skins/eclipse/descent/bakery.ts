import {crop,Brush} from '../../../scenery/paint';
import {Pen,ink} from '../hearth/brush';
import {flagstones} from './stair';
import {spray,vault,wall,slab} from './stone';

function facade(ctx: Brush) {
  const p=new Pen(ctx,778092);
  // A parapet marks the end of the mountain stair.
  for(let i=0;i<11;i++) {
    const x=i*93-70;
    slab(p,[x,623,x+95,625,x+96,782,x-4,782],.23);
    slab(p,[x-6,623,x+97,623,x+99,652,x-3,651],.52);
  }
  flagstones(p,742);
  p.shape('M731-130H1870V814H729Z','#1a1019');
  wall(p,778,-92,918,805,66,.28);
  p.fill([724,-25,1588,-85,1585,123,616,155,597,126],'#210e14',ink,4);
  for(let y=128;y<186;y+=19) {
    p.line([703,y,1621,y-43],'#733726',16);
    p.line([703,y+5,1621,y-38],'#b66434',2.5);
    p.hatch(714,y-44,870,36,301);
  }
  p.fill([725,118,776,128,776,814,714,829],p.grad(729,0,784,0,'#6e3925','#452020','#24151c'),ink,4);
  for(let i=0;i<13;i++) p.line(p.chip([p.rnd(729,768),146,p.rnd(721,764),798],14,1.55),'#120a115f',1.55);
  p.hatch(719,185,62,569,543);
  p.shape('M849 742V401A166 192 0 0 1 1181 401V750Z','#16101a',ink,4);
  p.begin(1017,408,1.41);
  for(const sign of [1,-1] as const) {
    p.begin(0,0,1,0,sign);
    for(let i=0;i<6;i++) {
      const x=i*19;
      const y=-Math.sqrt(Math.max(1,110**2-x*x));
      p.fill([x,y,x+19,y,x+19,240,x,240],p.grad(x,0,x+19,0,'#895038','#542927','#371c20'),ink,1.8);
      for(let j=0;j<11;j++) {
        const a=x+p.rnd(.5,17);
        p.line(p.chip([a,y+3,a,240],9,1.5),j%6?'#2a151c75':'#ed863460',.91);
      }
    }
    for(const y of [19,148,219]) {
      p.fill([0,y,102,y,102,y+9,0,y+9],p.wash(y,y+9,'#8b5437','#301b20','#1b1018'),ink,1.5);
      for(let i=8;i<=97;i+=15) p.oval(i,y+4.5,1.8,1.8,'#c78949',ink,.75);
    }
    p.end();
  }
  p.end();
  vault(p,1017,409,175,789,.44);
  for(let i=0;i<2;i++) {
    const y=741+36*i;
    slab(p,[819-37*i,y,1235+23*i,y,1287+23*i,y+19,779-37*i,y+19],.64);
    slab(p,[779-37*i,y+19,1287+23*i,y+19,1287+27*i,y+46,778-37*i,y+46],.32);
  }
  for(let i=0;i<9;i++) spray(p,653+p.rnd(27,184),141+p.rnd(-52,22),p.rnd(.54,1.35),.19,i%3===1);
  p.shape('M1424 750H1566V288H1424Z','#160e15',ink,5);
  for(let y=301;y<744;y+=114) {
    for(let x=1430;x<1564;x+=43) p.fill([x,y,x+38,y,x+38,y+108,x,y+108],
      p.grad(x,y,x+39,y+78,'#361723','#a6592f','#672e1b'),ink,3.1);
  }
  for(let i=0;i<11;i++) spray(p,1400+p.rnd(-92,259),p.rnd(647,775),p.rnd(.71,1.88),p.rnd(-1.4,.45),i%3===1);
  p.pool(1478,261,541,449,'#170c16b8','#190d1677','#170b1100');
  p.pool(657,830,480,115,'#0c0a14b8','#1f0b1800');
  p.shape('M824 113Q771 209 648 190V183Q765 188 768 116Z','#321b22',ink,4);
  p.stroke('M841 128H509Q472 132 489 146Q502 155 511 139Q507 128 500 138M709 128Q666 172 648 151C640 132 667 134 660 146',ink,8.6);
  p.stroke('M836 125H507Q474 132 487 143M706 130Q671 166 650 152','#bd7840',2.1);
}
export const shop=crop(facade,[-35,-80,1750,1260],1.14);

export function wheatSign(p: Pen,t: number) {
  p.begin(597,130,1,.096*Math.cos(1.96*t)+.039*Math.sin(4*t));
  for(const x of [-62,62]) for(let i=0;i<5;i++) {
    p.oval(x,6+i*11,4.2,8.4,'#110e1900',ink,4.2);
    p.oval(x-.7,6+i*11,4.2,8.4,'#110e1900','#bf7644',.91);
  }
  p.shape('M-93 80Q-92 25-24 46Q0 27 24 46Q92 24 92 79L88 183Q45 169 0 200Q-43 171-92 183Z',
    p.wash(32,199,'#592118','#35101c','#652c1d'),ink,6);
  p.stroke('M-84 77Q-82 37-23 57Q0 40 23 56Q80 39 82 78L79 171Q41 161 0 190Q-45 164-82 172Z','#e59e52',2.5);
  p.stroke('M-52 143Q-28 125 0 148Q35 128 53 145Q29 171 0 158Q-31 175-52 143Z','#e8a956',5);
  for(let j=-1;j<=1;j++) {
    p.begin(0,147,j?.84:1,j*.59);
    p.stroke('M0 4V-76','#e8a956',2.33);
    for(let i=0;i<6;i++) {
      p.begin(0,-16-i*9,1,0,i%2?-1:1);
      p.shape('M0-1Q-19-5-12-24Q1-16 0-1Z','#ffc064','#36101a',1.2);
      p.stroke('M-11-20L-14-28','#f7ae45',1);
      p.end();
    }
    p.end();
  }
  p.hatch(-84,59,165,109,146);
  p.end();
}

export function opening(p: Pen,k: number,t: number) {
  p.oval(981,542,18,25,'#4c261d',ink,4);
  p.oval(981,554,19,18,'#200b13aa',ink,5.5);
  p.oval(981,552,19,18,'#1b0e1500','#de8e41',2.7);
  if(k<=0) return;
  const c=p.ctx;
  const x=1017-k*149;
  // Backlit dust inside a narrow slit precedes the full shaft on the step.
  p.fill([x,268+89*k,1019,266,1018,744,x,744],
    p.grad(x,300,1021,717,'#70231c','#d75c1c','#ffe39b'));
  c.save();
  c.globalCompositeOperation='lighter';
  c.globalAlpha=k*.8;
  p.fill([x,737,1018,737,815,1010,1017-1247*k,1010],p.wash(734,1014,'#ff952dcb','#ff973100'));
  p.pool(1011-k*63,617,266,518,'#ffbd55','#ff8e2566','#ff741300');
  for(let i=0;i<58;i++) {
    const u=1011-k*((i*27.39)%140);
    const v=736-(i*79.27+57*t)%351;
    p.oval(u,v,.63+(i%4)*.5,1.8,'#ffdf69');
  }
  c.restore();
}
