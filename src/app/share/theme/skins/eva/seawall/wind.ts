import {Brushes} from './ink';

const straw = ['#be8c49','#e2ab5e','#f0c56e','#e6b260','#d99d49','#aa793b','#ffda85'];
const root = ['#181720','#1e1d22','#302922','#393128','#4e432c','#684b29','#986638'];

// Unequal control points on the two sides produce the edge-on taper of
// a blade of dune grass. The centre fold widens when the grass bows over.
function leaf(
  b: Brushes, x: number, y: number, cx: number, cy: number, ex: number, ey: number,
  width: number, color: string, outline = false,
) {
  const {ctx} = b;
  const normal = ex > x ? .45 : -.45;
  ctx.beginPath();
  ctx.moveTo(x,y);
  ctx.quadraticCurveTo(cx,cy,ex,ey);
  ctx.quadraticCurveTo(cx + width * 1.6,cy + width * normal,x + .49 * width,y);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = '#30212bc0';
    ctx.lineWidth = .46;
    ctx.stroke();
  }
}

function clump(b: Brushes, x: number, y: number, h: number, count: number) {
  const {rand, dab} = b;
  for (let i = 0; i < count; i++) {
    const base = x + (rand() - .5) * h * .68;
    const low = y - rand() * h * .12;
    const lit = i > .56 * count || (i > .23 * count && rand() < .15);
    const dir = rand() > .23 ? 1 : -.72;
    const spread = h * (.07 + rand() * .58) * dir;
    const length = h * (.34 + rand() * .74);
    const drop = (.12 + .38 * rand()) * length;
    const endX = base + spread;
    const endY = low - length + drop;
    const bend = base + (.58 * rand() - .13) * spread;
    const cy = low - length;
    const width = (.33 + rand() * .85 + h * .025) * (lit ? .68 : 1.49);
    const palette = lit ? straw : root;
    const color = palette[Math.floor(rand() * palette.length)];
    leaf(b,base,low,bend,cy,endX,endY,width,color);
    if (lit && rand() < .29) {
      leaf(b,base,low,bend+.4,cy,endX,endY,width * .37,'#fff2b2');
      dab(endX,endY,.9 + rand(),rand() * 2.4,'#edb053');
    }
  }
}

export function grass(b: Brushes): void {
  const {fill, line, rand, dab} = b;
  // Salt-tolerant scrub along the inside rail. The second row of blades
  // covers the feet of the posts, while the longest leaves bend independently.
  fill([-6,753,18,755,21,791,44,793,60,767,66,757,84,760,118,764,119,776,144,772,165,772,
    187,768,198,770,211,773,224,767,249,769,275,772,222,780,202,792,175,792,164,797,
    131,801,115,814,94,819,57,821,19,830,-6,831], '#312927');
  for (let i = 0; i < 8; i++) clump(b,rand()*19-4,762+rand()*37,17+rand()*17,24);
  clump(b,17,802,37,34);
  clump(b,66,777,30,22);
  clump(b,84,780,32,25);
  clump(b,101,781,26,30);
  for (let i = 0; i < 66; i++) {
    const x = rand()*225 + 45;
    const y = 803 - .113 * x - rand() * (275 - x) * .078;
    clump(b,x,y,6 + (289-x)*(.049 + rand()*.074),15);
  }
  for (const [x,y,h] of [
    [271,776,7],[257,777,10],[242,778,12],[227,780,16],[218,783,16],[206,785,16],
    [192,790,20],[181,792,15],[168,795,24],[151,796,19],[136,801,23],[124,804,31],
    [113,811,34],[101,817,30],[86,818,38],[69,820,35],[52,823,38],[28,826,33],[10,831,48],[-8,832,38],
  ]) clump(b,x,y,h,32);
  for (let i = 0; i < 135; i++) {
    const x = rand() * 271;
    const y = 830 - x * .21 - rand() * .066 * (289-x);
    const span = (8 + rand() * 35) * (1 - x/289);
    const dx = (rand() - .35) * span;
    leaf(b,x,y,x+dx*.4,y-span,x+dx,y-span*(.61+.38*rand()),rand()+.7,straw[Math.floor(rand()*straw.length)]);
  }
  for (let i = 0; i < 220; i++) {
    const x = rand()*259, y = 831 - x*.218 + (rand() - .5) * 3;
    const c = rand() < .58 ? '#473330aa' : '#e5ae6099';
    dab(x,y,rand()*4+.7,rand()*2,c);
  }
  line('M130 818L151 819L166 820M111 819L146 820M160 797L177 796M188 790L201 789', '#453031',1.35);
  for (let i = 0; i < 55; i++) {
    const x = 115+rand()*62;
    dab(x,815+rand()*4,rand()*4+1,rand()*2.6,rand()<.53?'#c58d45':'#493537');
  }

  // Grasses coming through the joints and between the concrete breakers.
  fill([164,1001,183,979,199,943,214,957,220,936,232,953,251,924,272,926,295,939,289,1006], '#201d20');
  fill([310,923,329,899,334,883,342,866,355,873,370,891,377,903,356,910], '#272222');
  for (const [x,y,h] of [
    [341,894,45],[351,901,26],[362,903,24],[328,916,28],[339,911,35],
    [255,994,69],[236,1000,85],[268,987,59],[288,986,61],[268,961,83],[205,1006,78],[186,1002,47],
  ]) clump(b,x,y,h,31);
  for (let i = 0; i < 80; i++) {
    const x = 175 + rand() * 118;
    const h = rand() * 100 + 12, dx = (rand() - .25) * 49;
    const colors = i < 49 ? root : straw;
    leaf(b,x,1004,x+dx*.23,1001-h,x+dx,1002-h*.77,rand()*1.5+.9,colors[Math.floor(rand()*colors.length)]);
  }
}

type Reed = [number,number,number,number,number,number,number];
const reeds: Reed[] = [
  [5,829,21,780,54,771,2.9], [12,827,42,750,41,817,1.8], [27,826,26,790,12,800,1.7],
  [39,826,43,793,66,782,2.3], [45,824,63,797,61,771,1.8], [60,819,74,799,87,801,1.4],
  [78,817,81,781,113,766,2.4], [91,813,104,787,128,779,1.7], [100,814,107,781,99,779,1.5],
  [115,809,123,776,141,781,2.1], [140,799,157,775,172,770,1.65], [167,794,174,769,191,765,1.1],
  [213,782,215,766,225,763,1.2], [324,919,330,870,349,857,1.8], [345,894,336,849,363,846,1.8],
  [169,1001,168,976,148,963,1.75], [182,1007,185,943,175,898,2.12],
  [196,996,186,896,209,867,3.84], [190,995,202,931,247,881,3.3], [199,995,219,877,239,849,2.44],
  [218,999,230,928,206,937,4.42], [214,1005,210,905,235,907,3.16],
  [233,995,244,892,299,854,5.2], [228,995,218,889,277,896,2.76], [238,1006,244,906,296,878,2.85],
  [245,996,261,904,287,888,3.82], [254,999,264,924,326,896,2.76], [258,998,293,889,311,916,2.74],
  [270,1001,267,914,226,918,2.85], [283,1003,274,936,304,904,3.7], [286,1002,217,935,220,991,3.9],
  [194,1007,193,888,131,941,3.1], [165,998,171,945,124,999,3.2], [302,1003,316,939,351,903,3.58],
  [297,1000,327,960,352,967,2.6], [456,997,475,967,507,957,2.35], [462,1004,493,961,519,979,1.6],
];

function bendingGrass(b: Brushes, t: number, gust: number) {
  for (let i = 0; i < reeds.length; ++i) {
    const [x,y,cx,cy,ex,ey,w] = reeds[i];
    const phase = t * 2.3 + x * .048;
    const push = (y - cy) * (.055 * Math.sin(phase) + .024 * Math.sin(t * 4.2 - i) + .04 * Math.sin(t * 1.47) - gust*.18);
    const tip = ey + push * (ex - x) / (y - cy) * .55;
    const width = w * (y > 990 ? .63 : .79);
    leaf(b,x,y,cx + .36 * push,cy,ex+push,tip,width + .52,'#47331e',true);
    leaf(b,x,y,cx + .36 * push,cy,ex+push,tip,width,straw[(i+2)%straw.length]);
    if (i % 3 !== 1) leaf(b,x,y,cx + .36 * push,cy,ex+push,tip,width*.28,'#ffdf89');
  }
}

// Wind runs out along a torn strip. Both sides of the cloth and all
// its creases use the same travelling wave, with the knot held fixed.
function strip(b: Brushes, time: number, start: number, length: number, phase: number, height: number, gust: number) {
  const {fill, line} = b;
  const strength = height * (.97 + gust*.83 + .18 * Math.cos(time * 1.67 + phase));
  return (points: number[], shade: string, width = 0) => {
    const path = new Path2D();
    for (let i = 0; i < points.length; i += 2) {
      const u = (points[i] - start) / length;
      const d = strength * u * (
        .51 * Math.sin(time * 3.71 - 7.86 * u + phase) +
        .26 * Math.sin(time * 5.3 - 11.4 * u - phase) +
        .63 * Math.sin(time * 1.66 - 2.4 * u + phase)
      );
      const x = points[i] - .32*d;
      const y = points[i+1] + d - u * gust * height * (length > 0 ? 3.47 : 2.16);
      if (i === 0) path.moveTo(x,y);
      else path.lineTo(x,y);
    }
    if (width) line(path,shade,width);
    else fill(path,shade,'#a5371bae',.42);
  };
}

export function wind(b: Brushes, t: number, gust: number) {
  const {line, fill} = b;
  const upper = strip(b,t,82,-92,.95,8.6,gust);
  upper([81,501,81,505,79,509,81,513,70,516,64,518,55,524,49,525,36,531,23,534,
    17,538,4,541,1,544,3,540,16,534,7,535,-10,538,-12,534,2,531,10,531,20,528,35,522,
    34,521,53,515,61,511,71,508], '#ed5f1c');
  upper([80,504,64,513,52,517,43,524,29,528,33,528,60,518,82,506], '#ff7921');
  upper([80,501.7,63,511,47,517], '#ffad58',.81);
  upper([76,509,57,520,48,523], '#c43e1a',.94);
  upper([35,525,21,533,10,534], '#ff8b37',1.5);

  const lower = strip(b,t,41,120,1.67,12.4,gust);
  lower([40,581,40,578,45,577,56,579,68,582,83,589,92,592,105,603,110,606,122,610,132,612,142,615,
    151,620,162,634,151,626,147,626,137,622,133,622,140,631,149,644,151,648,155,655,161,664,155,659,151,653,
    145,644,139,641,137,643,135,636,128,628,121,620,113,617,97,612,96,615,90,609,81,603,
    73,594,63,589,49,584,43,584,40,586], '#f56b20');
  lower([42,579,53,580,65,583,79,591,92,601,102,605,83,597,72,591,60,585,51,582,42,582], '#d74c18');
  lower([61,582,84,590,95,596,100,602,117,610,101,605,92,599,75,590], '#ff8a29');
  lower([43,578,54,579,69,584,81,589,91,593], '#ffa039',.84);
  lower([40,581,48,581,61,585,79,596], '#a03019',.84);
  lower([102,605,123,611,139,616,151,622], '#f98a31',1.13);
  lower([127,623,139,635,145,644], '#ec5318',.98);
  lower([87,596,96,601,113,609,101,604], '#c73b1d',.57);
  lower([82,600,95,610,96,613], '#d64e20',.8);
  lower([137,621,144,623,154,627], '#ff9e41',.5);

  const far = strip(b,t,185,-41,2.9,4.8,gust);
  far([185,698,185,703,177,709,168,712,170,710,159,713,149,717,156,712,153,710,145,710,
    148,707,156,706,161,708,168,706,181,700,176,698], '#fb7124');
  far([185,699,175,706,166,708], '#ffac4f',.75);
  fill([174,697,185,697,186,700,183,704,181,703,183,699,174,698], '#ea5716');
  const d = 1.59 * Math.sin(t * 3.2);
  line('M184 702Q189 ' + (711+d) + ' 195 714Q203 ' + (716-d) + ' 204 719Q212 ' + (713+d) + ' 218 714', '#ff7b21',1.44);
  line('M216 719Q221 ' + (717-d) + ' 225 724Q230 ' + (730+d) + ' 236 727L243 732L251 732', '#e97229',1.13);
  bendingGrass(b,t,gust);
}
