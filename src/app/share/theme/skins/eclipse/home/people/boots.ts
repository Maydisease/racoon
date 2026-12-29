import {ink,joint,lerp,offset,Pen,pigment,V} from '../../hearth/brush';
import type {Base} from './performance';

const brown='#4c2420',dark='#24151a';
function boot(p:Pen,g:Base,near:boolean):void {
  const edge=pigment('#945343','#ef9b50',g.light*(near?1:.63));
  const gold=pigment('#a2684b','#ffce7e',g.light*(near?1:.72));
  const upper=p.grad(-25,-22,19,31,'#743729','#371d1d','#1a1019');
  p.shape('M-23-25Q-30-8-27 3L-31 22-28 30-8 32-4 28Q11 27 25 32L62 32Q74 28 71 16L62 10Q39 7 31-11L19-16 17-26Z',
    upper,ink,2.91);
  p.shape('M-30 20L-9 20Q2 20 19 24Q64 27 72 19L71 30Q59 36 31 34L15 33Q3 29-7 31L-9 35-31 34Z',
    p.wash(18,35,'#55251c','#1c1017'),ink,2.68);
  p.shape('M24-2Q37 6 49 8L66 12Q74 17 71 22L28 24Z',p.grad(22,-2,54,17,'#8b4a31','#32191e'),ink,1.85);
  p.stroke('M27-4L44 6 62 10Q70 11 70 19M-26-18L-25-10M-28 19L-12 19M16 26L42 28 61 26',edge,1.72);
  p.stroke('M13-17L23-9M12-13L20-4M23-10L21 1M9-6L20-2M-22-7L-17-4M-21-3L-10 1M5 1L15-1M13 2L7 5M18 23L23 12M38 11L44 21M34 9L41 20',ink,1.57);
  p.stroke('M31 3L41 7M55 11L62 13M-27 22L-23 22M53 28L58 27',gold,1.03);
  p.comb([-18,15],[12,16],[6,-8],11,ink,.91);
  p.shape('M-26-14L24-9 27-2-27-6Z',brown,ink,2.16);
  p.shape('M-14-16L-1-15 0-3-14-5Z',dark,edge,2.54);
  p.stroke('M-8-13L-8-7M-13-15L-2-14',gold,.97);
  p.oval(43,16,2,2,gold,ink,.89);
}

function leg(p:Pen,g:Base,near:boolean):void {
  const {hip,stride,kneel}=g;
  const rise=Math.sin(Math.PI*stride);
  const toe=near?.46*kneel:.25*rise*(1-.75*stride);
  const ankle:V=near ? offset([-51-76*kneel,-34-24*kneel],0,-1)
    : [61+95*stride,-34-33*rise];
  const start=offset(hip,near?-15:20,-4);
  const solution=joint(start,ankle,164,156,-1);
  const knee=near?lerp(solution,[42,-36],kneel):solution;
  const rim=pigment('#914530','#f38e48',g.light*(near?1:.5));
  const trim=pigment('#8f614b','#fac679',g.light*(near?1:.63));
  const upper=p.bone(start,knee);
  p.ctx.scale(upper/160,1);
  p.shape('M-11-49L43-48Q88-43 111-31L120-35 131-30 164-30Q185-27 187-3L183 23 165 32Q125 28 120 31L78 36 57 45 10 51-22 46Z',
    p.wash(-41,43,'#58292a','#2f1721','#120d16'),ink,3.05);
  p.shape('M5-1Q87 25 125 7L99 18Q135 24 161 13L152 30 99 32 48 47 2 47Z','#100b15bc');
  p.stroke('M30-45Q80-41 111-30L120-33 130-28 163-27M66-38L94-29M154-23L167-22',rim,1.67);
  p.stroke('M48-31L88-22 99-16M91-24L77-14M108-29L119-20 96 4M121-22L139-13 120 4M110-9L101-4M82 12L116 22M93 30L105 27M53 24L86 18M28 21L44 23',ink,1.73);
  p.comb([63,26],[114,21],[13,-9],21,'#100912b9');
  p.end();
  const shin=p.bone(knee,ankle);
  p.ctx.scale(shin/154,1);
  p.shape('M-11-28Q65-34 98-23L150-20 162 21 64 33 28 34-7 27Z',
    p.wash(-31,32,'#43252a','#25131c','#160f16'),ink,2.96);
  p.shape('M28-35Q52-40 82-29L133-24 146-28 156-22 152 21 137 25 111 24 69 32 33 34Z',
    p.wash(-33,35,'#80422e','#3d1e21','#201219','#382020'),ink,2.61);
  p.shape('M22-37L43-37Q50-9 45 33L26 37Q32 18 22-37Z',p.wash(-35,35,trim,brown,dark),ink,2.39);
  p.stroke('M25-34L40-34 44-21M45-35L75-28 136-22 144-25M63-24L83-21M119-14L140-14M79 22L92 20',rim,1.7);
  p.stroke('M22-27L38-27M25 20L38 21M33-30L38-4M40 9L38 27M56 14Q53-9 49-15M66-21L101-19 124-8 117-14M86 24L121 16 144 17M56 28L70 23M139-24L143 5M151 13L147 20M70-16L108-11',ink,1.61);
  p.stroke('M27-33L34-32M43-30L45-19M71-29L91-24M111-18L126-17',trim,1.32);
  p.comb([57,21],[100,18],[13,-11],17,'#150e159a');
  p.shape('M93-31L104-30Q114-1 109 27L99 29Q103 3 93-31Z',brown,ink,2);
  p.shape('M94-12L111-14 114 2 96 4Z',dark,rim,2);
  p.stroke('M97-12L110-13M98-5L107-6',trim,1.42);
  p.end();

  p.begin(...knee,1,near?1.39*kneel:0);
  p.shape('M-27-25Q-2-38 29-29L39-6Q28 16 14 28L-17 26-31 7Z',
    p.grad(22,-31,3,27,'#8a4939','#412329','#21121a'),ink,2.48);
  p.stroke('M-23-24L-11-27 24-27 34-7M-17-18L18-18 25-6 15 11M-21-14L-18 3 2 14 10 14',rim,1.43);
  p.stroke('M-6-10L9-11 20-3 11 8-5 8M-24 11L-11 17 0 16',ink,1.39);
  p.oval(-12,-15,2.3,2.3,trim,ink,.89);
  p.oval(24,-20,2.3,2.3,trim,ink,.89);
  p.end();
  p.begin(...ankle,1,toe);
  boot(p,g,near);
  p.end();
}

export function boots(p:Pen,g:Base):void {
  const {kneel,stride}=g;
  p.pool(12,-2,217+76*kneel,23,'#0f0a11cc','#12091278','#12091300');
  p.pool(80+95*stride,-2,96,11,'#110910f0','#11091000');
  p.pool(-47-78*kneel,-1,81,12,'#100910ee','#10091000');
  leg(p,g,false);
  leg(p,g,true);
}
