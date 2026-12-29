import {Brushes, ink, rim} from './ink';

const bronze = '#ac7758';

// Set every longitudinal mark in the pole's own coordinates. The taper
// and lean carry its highlights and grain all the way down to the grass.
function post(
  b: Brushes, x: number, y: number, bottomX: number, bottomY: number,
  head: number, foot: number, bands: number[],
) {
  const {ctx, rand, fill, line, mask, dab, wash} = b;
  const height = bottomY - y;
  const w = (v: number) => (head + (foot - head) * v / height) * .5;
  const scale = head / 22;
  const body = [-head / 2,2, -head * .35,0, head * .31,.2, head / 2,1.9, foot / 2,height, -foot / 2,height];
  ctx.save();
  ctx.transform(1, 0, (bottomX - x) / height, 1, x, y);
  fill(body, wash(-head * .48,0, head * .54,0, '#101322','#14121c','#33262a','#67483e','#88604d'), ink, 1.4 * scale);
  mask(body, () => {
    fill([-foot,0, -.18 * head,0, -.12 * foot,height, -foot,height], '#0c0f1b');
    line([head * .41,3, foot * .43,height], '#f8b57872', 1.1 * scale);
    line([head * .22,0, foot * .27,height], '#352329', 1.2 * scale);
    const marks = ['#140f1eda','#201322a2','#d795696e','#17111ebd','#f8c28757','#7c4b35d6'];
    for (let i = 0; i < height * head * .105; i++) {
      const v = rand() * height;
      const u = rand() * 2 - 1;
      const h = (.8 + 31 * rand() ** 3) * scale;
      const color = u < -.2 ? (rand() < .8 ? '#36324061' : '#ac735436') : marks[Math.floor(rand() * marks.length)];
      dab(u * w(v),v, (.26 + rand() * 2.7) * scale,h, color, (rand() - .56) * 1.4 * scale);
    }
    for (let v = 8; v < height; v += 20 + rand() * 95) {
      const u = w(v) * (.08 + .52 * rand());
      const gap = 16 * scale;
      line([u,v, u + scale,v + 3, u - scale,v + gap * .55, u,v + gap], '#100f19b9', 1.6 * scale);
      line([u + 2 * scale,v + 2, u + .52 * scale,v + gap], '#eba57584', .7 * scale);
    }
  });
  line([-head * .51,1.7, -head * .28,.35, head * .29,.48, head * .51,2.4], '#b8936f', .86 * scale);
  line([-head * .49,2.1, -foot * .49,height], '#252437', 1.46 * scale);
  line([head * .495,2,foot * .49,height], '#17121b', 1.8 * scale);
  for (const level of bands) {
    const dy = level - y;
    const r = w(dy);
    const a = Math.min(1, scale * 1.48);
    ctx.save();
    ctx.translate(0, dy);
    ctx.rotate(.067);
    ctx.scale(a, a);
    const length = r / a;
    fill([-length - 1,-1, -length * .75,-3, 0,-3.5, length - 1,-2, length + 1,0, length + 1,3,
      length - 1,4, 0,2.4, -length + 1,2, -length - 1,4], '#211720', ink, .96);
    line([-length - 1,-1.8, -4,-2.8, 4,-2.8, length -.5,-1.6], bronze, 1.33);
    line([1,-1.8, 6,-2.1, length,-.42], '#f3bd87', .68);
    line([-length,-.8, -length - 3,-.3, -length - 3,4, -length,4.6], ink, 1.7);
    line([-length - 2.7,.4, -length - 2.7,1.2], '#bd9d7c', .86);
    line([length - 2,1.3, length + 3,1.4], '#261820', 2.2);
    dab(length,0, 2,1.3, '#e7ac78');
    dab(4,-.6, 1.6,1.7, '#f8cd94');
    ctx.restore();
  }
  ctx.restore();
}

// Ceramic caps are brightest on the ocean side. The far ones diminish
// to two pen marks so the wires can still be read at horizon scale.
function ceramic(b: Brushes, x: number, size: number) {
  const {ctx, fill, line} = b;
  ctx.save();
  ctx.translate(x, -5);
  ctx.scale(size, size);
  line([0,5, 0,-19], ink, 2.9);
  fill('M-5.8 -2.5L-5.7 -13Q-5 -17 -1.5 -17.1L.4 -19L2 -17Q6 -16 6 -13L6 -2Z', '#443739', ink, 1.2);
  fill('M-.6 -16.7Q4 -17 5.3 -13.6L5.1 -11L4.1 -11.9L5 -4L-1 -4L-2 -12Z', '#dfbea0');
  fill('M1 -16.6Q5 -15.7 5.4 -12.3L2 -12.7L-.6 -13ZM1 -10.5L4.4 -9.9L4.9 -6.1L.8 -7.1Z', '#fff7db');
  line('M-6 -12.4Q-1 -14.4 6 -11.4M-6 -3.9Q1 -4.1 5 -3.1', ink, 1.5);
  line('M-5 -6.8Q1 -8.1 5 -6.2', '#74564e', .85);
  line([-5,-2.1, 5,-1.4], ink, 2.8);
  ctx.restore();
}

function arm(b: Brushes, x: number, y: number, s: number, angle: number, lower: boolean) {
  const {ctx, rand, line, fill, wash, dab} = b;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(s, s);
  line([-48,3, -9,41, 9,41, 48,3], ink, 4.2);
  line([-48,1, -10,39, 9,39, 48,2], '#85624c', 1.38);
  line([10,42, 42,10], '#c59565', .75);
  line([-14,41, 13,41.1], '#1d161f', 5);
  line([-15,39, 11,39], '#8a614a', 1.15);
  line([9,40, 9,42], '#f4c487', 1.3);
  const feet = lower ? [-61,23,65] : [-52,37,68];
  for (const anchor of feet) ceramic(b, anchor, lower ? 1.17 : 1);
  fill([-75,-5,-72,-6,75,-5,76,4,74,6,-75,6],
    wash(-75,0,75,0,'#44383b','#251c20','#573a2c','#453034'), ink, 1.38);
  line([-74,4.3, 75,4.7], '#0a0c17', 3.45);
  line([-73,-5.4, -20,-5.55, 17,-5.23, 73,-5.2, 74,1.23], bronze, 1.1);
  line([28,-5.4, 70,-5.64], '#e6b984', .71);
  for (let j = 0; j < 70; j++) {
    dab(rand() * 147 - 74, rand() * 6 - 4.9, rand() * 4 + .5, rand() * 5 + .65, rand() > .76 ? '#c9936878' : '#0e0e18a3');
  }
  for (const u of feet) {
    line([u - 2,7, u,-4.5, u,-8.4], ink, 2);
    line([u,2, u + 1.7,-2], '#815945', 1.1);
  }
  fill([-15,-4,-11,-7,11,-7,16,-3,16,5,-16,6], '#201820', ink, 1);
  line([-15,-5,-6,-6.5,9,-6,15,-4.4,15,2], '#b27e51', 1.23);
  line([3,-5.7,13,-4.8], '#ffe9ba', .95);
  line([-12,1.1,13,1.4], '#392728', 4);
  for (const p of [-7,7,13]) {
    line([p,-2.5,p,2.9], ink, 2.68);
    dab(p,-2.85,1.78,2.1, '#f1b67a');
  }
  if (lower) line('M-71 6Q-73 14 -70 14Q-66 15 -66 6', ink, 1.5);
  ctx.restore();
}

function transformer(b: Brushes) {
  const {ctx, fill, wash, line, dab, rand} = b;
  line('M82 361L109 364M80 395L105 396', ink, 5);
  line('M84 360L108 362M79 393L102 395', '#75523d', 1);
  line('M90 423C106 439 114 424 111 403M90 428C101 450 121 439 115 401M123 403Q124 430 116 423', ink, 1.45);
  line('M91 430C107 449 119 432 116 414M91 423Q117 437 109 405', '#67504a', .68);
  ctx.save();
  ctx.translate(113,358);
  ctx.rotate(.106);
  line([-7,0, 7,-.2], ink, 4.9);
  fill([-3,-1,-3,-8,-4,-9,-2,-13,1,-14,4,-11,3,-8,3,0], '#302528', ink, 1.32);
  line([1.5,-12, 2.5,-11, 1.9,-3.5], '#c18b57', 1.96);
  fill('M-15 4Q-13 -3 4 -1.8Q14 -.6 15 3L15 48Q12 55 -7 53Q-15 52 -15 47Z',
    wash(-14,0,15,0,'#171622','#302d36','#4e4042','#bf9272','#ebc7a0'), ink, 1.5);
  fill('M-15 5L-12 3L-12 42L-15 44ZM-7 1L2 -1L.8 48L-6 46Z', '#15152374');
  fill('M-14.8 48C-14 43 12 43 15 49C12 55 -9 56 -14.8 48', '#100f1b', ink, 1);
  line('M-15 10Q-1 6 15 10M-14 42Q1 39 15 42', '#211a20', 1.2);
  line('M1 -1Q12 -1 14 3L14 38M3 7L13 8.5M4 41L13 41.6', rim, 1.04);
  line('M1 0L.1 40M10 11L10.5 15M9 42L9 46M-9 11L-9 15M-10 39L-10 41', '#241d25', 1.4);
  line('M3 10L3 14M11.5 18L11.8 32', '#ffe3ac', .68);
  for (let i = 0; i < 56; i++) {
    const x = rand() * 25 - 13;
    dab(x,rand() * 42 + 1.6,rand() * 2,rand() * 6, rand() > .33 ? '#17142169' : '#ffce923e');
  }
  dab(8,48,1.4,2.6, '#b68969');
  ctx.restore();
}

function cables(b: Brushes) {
  const {line} = b;
  // Weight and sag change at each set of insulators. Loose service loops
  // hang from the grounded transformer below the main three conductors.
  line('M42 111Q23 67 -16 29M73 115Q43 91 63 48M-3 194Q8 258 49 262', '#181522', .93);
  line('M49 245Q22 230 -12 167M71 353Q58 310 53 243M66 263Q47 236 34 165Q25 121 -5 12', ink, 1.84);
  line('M36 171Q22 124 0 93L-9 73M47 165C70 211 105 234 141 216L148 181', ink, 1.35);
  line('M48 168Q70 214 95 222M117 217Q126 212 141 192', bronze, .66);
  line('M46 169Q23 122 -5 10M6 -12C38 58 74 127 99 161L119 172', '#0a0c16', 3.24);
  line('M11 -7Q38 63 59 87Q66 95 90 146M21 22L17 13M4 46L20 98', '#ad7d55', .65);
  line('M37 -15C52 42 95 129 134 175M143 273Q145 216 147 185', ink, 1.48);
  line('M41 -4Q54 44 96 116', '#151422', 2.65);
  line('M43 -4Q58 45 74 77M80 86L94 112', '#96684e', .73);
  line('M135 191Q136 244 147 310Q161 421 189 479Q202 495 207 489', '#110f1c', 1.66);
  line('M130 187Q135 271 148 314M134 217C147 229 143 213 147 186M115 172Q105 178 104 189', ink, .84);
  line('M113 267Q134 381 163 435Q187 478 207 489M99 293Q114 382 127 419Q144 464 169 487', '#13111d', 1.49);
  line('M121 255Q132 378 151 419Q161 447 176 458M128 367C139 402 162 439 192 478', '#1c1721', .79);
  line('M118 408C125 456 145 546 171 549M122 397C121 435 113 427 95 413', ink, 1.24);
  line('M55 268Q61 368 90 418C87 483 95 495 86 545Q86 629 74 692L65 812', ink, 2.16);
  line('M89 413C98 461 82 526 83 567Q86 627 75 679L70 773M76 532Q83 558 85 531M62 673Q70 681 75 689', ink, 1.12);
  line('M92 468L91 481M86 548Q83 584 83 625M67 793L75 686', '#bd8762', .73);
  for (const [x,y] of [[90,417],[91,453],[89,480],[85,537],[75,688],[73,723],[68,770]]) {
    line([x - 3,y - 1,x + 3,y], ink, 2.4);
    line([x,y - 1,x + 1,y], '#c49c7c', .88);
  }
}

// Smaller poles run down the same line to the vanishing point. The wire
// arrives at the next post almost level, leaving small loops underneath.
function distantPoles(b: Brushes) {
  const row = [
    [190,476,176,789,.42], [221,605,214,783,.244], [240,654,234,778,.16],
    [252,684,247,777,.113], [262,710,260,776,.077], [268,722,266,775,.057],
    [273,735,271,775,.042],
  ];
  const {ctx,line} = b;
  for (let i = row.length - 1; i >= 0; --i) {
    const [x,y,xx,yy,s] = row[i];
    ctx.save();
    ctx.globalAlpha = 1 - i * .098;
    post(b, x,y,xx,yy, s * 16,s * 29,[y + 116*s, y + 381*s, y + 526*s]);
    arm(b, x + 1,y + 43*s,s,.021, false);
    arm(b, x - 3*s,y + 184*s,s*.73,.021,true);
    line([x - 32*s,y + 110*s,x + 26*s,y + 116*s], ink, 3*s);
    line([x - 24*s,y + 108*s,x + 22*s,y + 111*s], '#c5986f', 1.52*s);
    line([x - 17*s,y + 100*s,x - 15*s,y + 123*s,x + 5*s,y + 123*s], ink, 2.35*s);
    if (i) {
      const [px,py,,,ps] = row[i - 1];
      for (const [offset,h] of [[-51,29],[33,38],[65,31],[-46,174],[41,174]]) {
        const a = px + offset * ps, c = x + offset * s;
        const start = py + h * ps, end = y + h * s;
        line('M' + a + ' ' + start + ' Q' + (a + (c-a) * .42 + 2) + ' ' +
          (end - (end-start) * .14) + ' ' + c + ' ' + end, '#191523', .32 + ps * 1.35);
      }
    }
    ctx.restore();
  }
}

function fence(b: Brushes) {
  const {ctx, line, fill} = b;
  ctx.save();
  ctx.globalAlpha = .88;
  post(b,23,643,12,766,3.7,5.6,[665,700,739]);
  arm(b,23,653,.118,.02,true);
  arm(b,18,677,.104,-.02,false);
  fill([0,715,28,718,29,723,0,720], '#6a4d44', ink, .77);
  line('M1 715L27 718M8 716L17 717', '#b99370', .9);
  line('M4 716L4 713M21 720L21 718M8 719L0 745',ink,1.2);
  line('M14 652Q33 725 53 733M10 678Q1 721 -14 733M19 652Q32 666 54 666M-5 729Q29 731 71 745', ink, 1);
  line([95,782,101,725,122,735,170,744,222,750,262,755], '#2f2026', 1.78);
  line([70,731,101,734,112,731,153,742,222,749], '#a47253', 1.28);
  fill([102,737,158,741,177,748,215,751,226,776,106,773], '#35233359');
  fill([138,743,151,744,150,757,136,755], '#3c2d393f');
  line('M137 744L151 746L149 759M139 752L156 754M140 759L174 763M187 746L187 752M204 747L205 755', '#ac7c60',.9);
  line('M114 767L123 735L126 744L226 753M130 759L147 745L154 777M159 765L170 747L206 770L224 755M223 747L226 773M229 770L253 754', '#2d2534', 1);
  for (const x of [115,126,151,159,192,204,222,250]) {
    const y = 734 + (x - 115) * .14;
    line([x,y-2, x+1,y+7, x-4,y+(x>210 ? 16 : 29)], '#271d29', 1.4);
    line([x,y-1, x,y+2], rim, .65);
  }
  ctx.restore();
  post(b,126,678,113,794,8.2,11,[700,728,757]);
  line([100,728,124,732,121,734,78,735], '#33212c', 1.96);
  line([99,728,113,730,122,730], '#e0af7e', 1.32);
}

export function poles(b: Brushes) {
  const {fill, line, dab} = b;
  fence(b);
  distantPoles(b);
  cables(b);
  post(b,106,137,31,822,22,36.5,[162,227,265,302,341,374,418,447,477,548,654,728,780]);
  arm(b, 102.4,182,1.01,.061,false);
  arm(b, 102,266,.872,.051,true);
  transformer(b);
  fill('M-4 103L100 111L101 121L-4 114Z', '#3a2b2d', ink, 1.42);
  line([-3,103, 97,111, 100,112], bronze, .91);
  line([-3,113,100,120], ink, 2.34);
  line('M-7 11Q20 104 34 166M-1 181Q21 222 52 237M11 -5Q47 77 93 155L115 175M82 93Q91 110 107 138L134 175', ink, 1.87);
  line('M-4 185Q16 209 26 216M50 81L66 109M16 87L23 107M96 110L98 117', bronze, .64);
  line('M46 86L62 85L56 79L49 80M58 45L64 98M3 111Q14 115 29 146M90 117L97 106', ink, 1);
  for (const [x,y] of [[13,8],[47,82],[61,103],[97,111],[55,43],[45,150],[104,161],[109,173],[41,230],[72,473]]) {
    dab(x,y,4,3.5, ink);
    dab(x+1,y,1.54,1.6, '#d9aa72');
  }
}
