import {terrace,doorstep} from './yard';
import {bluff} from './basalt';
import {Brush, Kit, amber, dark, fract, glow, kit, reach, tau} from './art';

const slate = '#35344d';
const tile = '#702534';

function windows(b: Kit, x: number, y: number, w: number, h: number, open: boolean) {
  const {line, rect, wash, fill} = b;
  rect(x-2,y-1.5,w+5,h+4,'#bd865f');
  rect(x-1,y-2,w+2,h+3,'#ffedbe','#66505a',.8);
  rect(x,y,w,h,wash(x,y,x+w,y+h,'#111a36','#262342','#b57454'),dark,.94);
  if (open) {
    rect(x+1,y+1,w*.32,h*.64,'#f3b676');
    rect(x+w*.62,y+1,w*.29,h*.69,'#ffcd80');
  } else {
    fill([x+1,y+1,x+w-1,y+h*.33,x+w-1,y+h*.72,x+w*.36,y+h*.53], '#a8d5d696');
  }
  line([x+w*.5,y,x+w*.5,y+h],'#ffe2ac',1.12);
  line([x,y+h*.41,x+w,y+h*.41],'#ffc880',.96);
  rect(x-3,y+h+1,w+6,1.74,'#855952');
  rect(x-3,y+h+.34,w+6,1.32,'#ffefd1');
}

function cottage(b: Kit) {
  const {ctx, fill, rect, line, oval, wash, rand, mask, stipple} = b;
  // Back scullery, main gabled roof and seaward porch have independent pitches.
  fill([-275,-34,-229,-49,-180,-38,-180,1,-274,-1], '#ac7265',slate,1.3);
  rect(-280,-24,37,24,'#c29a81',slate,1.22);
  fill([-293,-24,-269,-45,-216,-45,-244,-24], '#862631',tile,1.1);
  for(let j=0;j<11;j++) line([-292+4.5*j,-24,-268+4.5*j,-45],'#e96740',1.15);
  windows(b,-271,-19,11,13,false);
  rect(-114,-116,15,54,'#f1ce9b',slate,1.3);
  rect(-104,-115,6,50,'#9f6654');
  rect(-117,-119,21,5,'#9f3f31',tile,1.1);
  rect(-118,-120,22,2,'#f07b4b',tile,.55);
  line('M-114-104h8m-5 5h9m-12-12h12','#b4826b',1.13);
  fill([-241,-57,-201,-103,-161,-59,-161,2,-242,4],
    wash(-220,-74,-180,1,'#c1886c','#fae3b4','#ebc593'),slate,1.2);
  fill([-161,-58,-64,-54,-64,0,-161,2],wash(-158,-63,-137,-1,'#644459','#ad786d','#d6997a'),slate,1.12);
  fill([-163,-56,-68,-56,-68,-45,-164,-39], '#5733458d');
  fill([-239,-50,-201,-91,-161,-46,-161,-55,-202,-95,-239,-57], '#74405389');
  fill([-252,-55,-204,-110,-94,-107,-52,-58,-158,-55,-201,-101,-244,-53],
    wash(-201,-105,-211,-53,'#ff7a48','#cf3524','#9c2632'),tile,1.8);
  const roof = [-201,-106,-97,-105,-56,-58,-156,-57];
  mask(roof, () => {
    for (let j=-8; j<27; j++) {
      const x = -197+j*4.9;
      line([x,-108,x+45,-56],'#832333',1.4);
      line([x-1,-105,x+43,-55],'#ff9860',.92);
    }
    for(let j=0;j<9;j++) line([-208,-104+6*j,-51,-101+5.6*j],'#6f263f8a',1.08);
    stipple(-204,-110,156,56,824,'#ffb66c66',2);
  });
  line('M-254-55L-204-111L-93-108M-245-54L-202-102L-160-54L-52-56','#ffd08a',2.4);
  line('M-253-51L-204-107L-158-57L-51-59',tile,1.85);
  line('M-241-52L-203-99L-161-54','#fff6ce',2.26);
  line('M-202-99V-87m-38 38h78M-238-13h77','#9d6f62',.86);
  line('M-162-54V0M-68-55V-1',tile,2.16);
  oval(-201,-70,7.1,7.1,'#994936','#fff5cc',1.8);
  oval(-201,-70,5,5,'#273350','#7d373b',1.3);
  line('M-201-75v10m-5-5h10','#edc495',1.24);
  windows(b,-230,-40,12,21,true);
  windows(b,-187,-40,14,21,false);
  for (let i=0;i<4;i++) windows(b,-148+i*21,-38-i*.15,11,20, i%3===1);
  rect(-214,-41,22,42,'#7b242b',dark,.88);
  rect(-211,-39,16,39,'#b63221','#ffeea5',1.15);
  rect(-209,-36,12,16,'#f8ac57',slate,1.1);
  line('M-203-36v16m-7-8h14m-13 8v18m11-17v17',slate,.99);
  oval(-197,-16,1.3,1.3,'#ffe0a9');
  fill([-221,-38,-216,-45,-193,-45,-185,-38], '#be3825',tile,1.02);
  line('M-221-38h37M-213-3h21m-25 3h29m-34 3h37','#ffefc4',1.63);
  // Gutters, chimney clips and an antenna catching the wind from the left.
  line('M-174-76v-63m-18 4h34m-28 5h22m-8-7-6 36m74 51h36v51','#3c2c41',1.3);
  line('M-175-126v33m106 41v49','#ffe4a3',.81);
  line('M-160-50Q-135-33-106-47Q-79-41-66-53','#5b3e4e',.75);
  for(let i=0;i<48;i++){
    const x=-239+rand()*173,y=-11+8*rand();
    rect(x,y,1+6*rand(),1+rand()*2,i%2?'#975e56ad':'#d9987edb');
  }
  ctx.save();
  ctx.translate(-36,-21);
  rect(0,0,26,21,'#eac5a4',slate,.82);
  rect(-1,-4,29,4,'#b54239',slate,1.2);
  windows(b,3,3,9,13,true);
  ctx.restore();
}

function tower(b: Kit) {
  const {fill, rect, line, oval, wash, mask, rand, stipple} = b;
  const shaft = 'M-28-257L-50-9L-53-2Q-9 8 54-2L50-13L28-257Z';
  fill(shaft,wash(-50,-100,48,-99,'#efd6be','#fffde2','#ffeaca','#c39487','#786781','#344168'),dark,2);
  mask(shaft, () => {
    fill('M5-240L9-173 4-158 13-139 8-132 13-95 10-86 15 14H55V-243','#8f66803f');
    fill([15,-251,38,-250,64,4,28,4], '#34365e49');
    for(let j=0;j<26;j++) {
      const y=-240+j*9.3;
      line([-51,y,2,y+1,50,y-.7],j%3===0?'#50335232':'#8f634831',.57);
      for (let i=0;i<6;i++) {
        const x=-44+17*i+rand()*9;
        line([x,y,x+.05,y+8.9],'#81494329',.58);
      }
    }
    for(let i=0;i<320;i++) {
      const x=rand()*102-52, y=-238+rand()*236;
      b.dab(x,y,.56+rand()*1.81,1+rand()*9,'#71483e2e',rand()-.4);
    }
    for(const [y,h] of [[-243,11],[-192,23],[-28,9]]) {
      fill([-47,y-5,4,y,51,y-5,51,y+h-3,0,y+h,-47,y+h-3],
        wash(-34,y,38,y,'#ff693a','#e34623','#96263a','#471b37'),tile,1.27);
      line([-46,y-4,0,y+1,46,y-4],'#ffa966',1.2);
      stipple(-41,y+1,86,h-2,146,'#ffcb8c42',2.6);
    }
    fill([-48,-232,14,-221,26,-207,40,-214,43,-261,-31,-260], '#2e244970');
    for(const [x,y] of [[-6,-147],[-11,-96],[-15,-54],[19,-222]]) {
      rect(x-5,y-2,12,18,'#f8d8ad',slate,1);
      rect(x-4,y,8,13,'#40405c',dark,.83);
      rect(x-3,y+1,4,10,'#9ac8cb');
      line([x-4,y+5,x+5,y+5],slate,1);
    }
    line('M-24-230L-37-30M-35-17L-35-9','#fff9d6',2.2);
    line('M22-228L36-64 33-57 35-52 38-49 41-16M25-161L27-137 34-72','#463648',1.1);
    stipple(-48,-247,96,242,1500,'#fff7d638',2);
  });
  rect(-9,-25,17,25,'#6d2436',dark,1.4);
  rect(-7,-22,12,22,'#b93422');
  line('M-2-20V-1M-7-13H6','#641d2f',1.04);
  oval(3,-9,1.21,1.27,'#ffd796');
  // Corbels support a two-tier, octagonal lantern gallery.
  for(let i=-3;i<=3;i++) {
    const x=i*10.4;
    fill([x*1.29-3,-253,x*1.23+2,-252,x*.91+2,-231,x*.91-3,-232],slate,dark,1);
    line([x*1.29-2,-251,x*.91-2,-233],'#ecb88c',1.47);
  }
  fill('M-51-266L-40-271H39L51-266V-255L31-249H-30L-51-255Z',
    wash(-52,-260,50,-257,'#3e4550','#394556','#13172e'),dark,1.94);
  fill([-51,-267,-33,-262,31,-262,51,-267,49,-260,30,-256,-32,-256,-51,-260], '#df5837',dark,1.2);
  line('M-52-267L-32-263H32L51-267M-50-260L-31-256H31','#ffcd83',1.35);
  rect(-29,-313,58,50,'#29203b',dark,1.53);
  rect(-25,-311,50,38,wash(-24,-310,16,-275,'#45647a','#ffd079','#f08743','#d6844b'),dark,.88);
  oval(0,-297,11,13,'#ffd97d');
  for(let j=-5;j<=5;j++) line([-20,-296+2*j,18,-296+2*j],'#fff3a9',.87);
  for(let i=-2;i<=2;i++) {
    rect(i*12-1.3,-312,2.8,40,dark);
    line([i*12-1.4,-312,i*12-1.4,-273],'#e9b281',.72);
  }
  rect(-31,-274,62,6,'#325565',dark,1.26);
  for(let j=0;j<3;j++) {
    const y=-286+j*10;
    line([-50,y,-34,y+4,31,y+4,50,y],'#29263b',2.2);
    line([-50,y-1,-34,y+3,31,y+3,50,y-1],'#ecb58b',.63);
  }
  for (let j=-5;j<=5;j++) {
    const x=j*10,y=-282-Math.max(0,Math.abs(j)-3)*2;
    line([x,y,x,y+20],dark,1.52);
  }
  fill('M-38-313Q-34-326-25-331L-7-341L-3-349H3L7-341L23-334Q31-331 37-313L30-311H-33Z',
    wash(-32,-322,35,-322,'#5c9591','#33706f','#234454','#152541'),dark,1.7);
  line('M-34-318Q-28-333-8-339M-19-316Q-17-332-5-340M-3-346L-4-317','#9ec2a0',1.28);
  line('M10-338Q17-330 19-317M25-331Q32-323 32-315M0-342V-371',dark,1.78);
  rect(-40,-316,79,5,'#284457',dark,1.32);
  line('M-39-315h63M-26-318h6M-1-354v-16',amber,.81);
  oval(0,-350,4.8,4.3,'#b66741',dark,1.1);
  // Rivets, catwalk braces, rain stains and seams in the copper hood.
  for(let i=-4;i<=4;i++){
    const x=i*10.2;
    const y=-257-Math.max(0,Math.abs(i)-3)*1.84;
    oval(x,y,1.07,1.04,amber,'#613237',.51);
    line([x-3.4,y-.8,x+3.2,y-9.11],dark,.76);
  }
  for(const x of [-21,-14,6,17]) {
    const y0=-308+rand()*6;
    line([x,y0,x-2.4,y0+12.7],'#fff9d27c',2.3);
  }
  line('M-22-304L-15-310M3-288L9-303M-16-280L-4-299M15-290L20-300','#fff7ca91',1.53);
  line('M-35-318Q-3-314 35-318M-19-334Q-2-331 21-334','#aacfa3',.87);
  line('M-35-321Q-23-324-10-337M7-340Q21-332 23-318M3-331L1-316','#173744',1.26);
  for(let i=0;i<87;i++) {
    const x=rand()*44-22,y=-317-rand()*(20-.62*Math.abs(x));
    b.dab(x,y,.4+rand()*1.3,rand()*2.51,i%3?'#16354491':'#a4c09cbd',-.43);
  }
  // The small iron service ladder disappears behind the rounded flank.
  for(let i=0;i<24;i++){
    const y=-229+7.66*i,x=22+1.01*(y+236)*.09;
    line([x,y,x+5,y-.3],'#432d45',.97);
    if(i%4===0)line([x-.71,y+.71,x+4,y+.33],'#c9957f',.79);
  }
  line('M22-229L38-49M27-229L43-49','#382940',1.12);
  line('M21-222L30-124M32-91L36-58','#d5b0a4',.75);
  fill('M-16 2L-10-1 9-1 16 2 17 4-16 4Z','#754649',slate,.86);
  line('M-12 1H10M-15 3H14',amber,.96);
}

function pine(b: Kit, x: number, base: number, h: number) {
  const {line, fill, rand, dab} = b;
  line([x,base,x-5,base-h*.56,x-19,base-h], '#332130',h*.058);
  for (let i=0;i<12;i++){
    const t=i/13, y=base-h*(.54+t*.44), u=x-15*t+(rand()-.65)*h*(.73-.46*t);
    line([x-9*t,y+9,u,y],'#2e2230',1.9);
    const w=5+h*(.08+.13*rand()),r=4+h*.064;
    fill([u-w,y,u-.6*w,y-r*.76,u-w*.12,y-r,u+w*.7,y-r*.66,u+w,y+1,u-w*.38,y+r*.38], i%3?'#213239':'#28293b');
    for(let j=0;j<39;j++){
      const a=tau*rand(), p=Math.pow(rand(),.47);
      dab(u+w*p*Math.cos(a)-2,y+r*p*Math.sin(a)-r*.4,2+rand()*5,1+rand()*3,
        j%2?'#36453b':j%3===0?'#697046':'#1a2435',1);
    }
  }
}

/** Local origin at tower footing. Bounds [-465,-390,860,650]. */
export function paintCape(ctx: Brush): void {
  ctx.save();
  const b=kit(ctx,87263);
  for (const [x,y,h] of [[-254,21,68],[-203,12,96],[-86,10,109],[67,11,75],[108,12,104],[161,4,91],[213,21,57]]) pine(b,x,y,h);
  bluff(b);
  terrace(kit(ctx,77263));
  tower(b);
  cottage(b);
  doorstep(kit(ctx,732));
  for(const [x,y,h] of [[-295,28,51],[-61,18,49],[89,17,45],[210,16,78],[256,36,40]]) pine(b,x,y,h);
  ctx.restore();
}

export function signal(t: number): number {
  const u=fract(t/5.25)*5.25;
  return reach(u,0,.1,.34,.54)+reach(u,.72,.82,1.06,1.26)+reach(u,1.46,1.6,2.75,3.16);
}

/** A small Fresnel flash, no backdrop tint. Origin as for paintCape. */
export function capeLight(ctx: Brush, seconds: number, power = 1): void {
  const {fill,line}=kit(ctx),t=seconds;
  const f1=Math.sin(t*5.12),f2=Math.sin(t*5.12-1.76);
  fill([0,-370,10,-369+f1*2.21,24,-367+f2*4.18,18,-363+f2*2.6,24,-359+f2*3.85,11,-360+f1*2.74,0,-361],
    '#ed4623','#702736',.88);
  line([.5,-369,10,-368+f1*2.21,23,-366+f2*4.18],'#ffca75',.95);
  const k=signal(seconds)*power;
  if (k<=.005) return;
  ctx.save();
  ctx.translate(0,-297);
  ctx.globalAlpha*=Math.min(1,k);
  glow(ctx,0,0,130,'#ffc772',.6);
  glow(ctx,0,0,41,'#fff7bc');
  glow(ctx,0,0,185,'#ffce83',.87,.033);
  glow(ctx,0,0,57,'#fff8dc',1,.23);
  kit(ctx).oval(0,0,9,8,'#fffde6');
  ctx.restore();
}
