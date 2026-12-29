import {Brushes, ink, rim} from './ink';

// Concrete takes the same strokes in three directions. On its top planes
// salt lies in horizontal beds. On the sides rain has pulled it downhill.
const basalt = ['#06091467','#080b166b','#84706532','#8b77603b','#69657848','#3425366d'];
const grit = ['#251c2c6f','#46364490','#655357c6','#ffd8aa67','#e1a36c69','#21192756'];
const sand = ['#ffdfaabb','#f9ddb98d','#ffe4c499','#feb15b85','#593f4375','#3230408f'];

function weather(b: Brushes, face: number[], pitch: number, colors: string[], porous: boolean) {
  const {mask, rand, dab} = b;
  let left = face[0], top = face[1], right = left, bottom = top;
  for (let j = 2; j < face.length; j += 2) {
    left = Math.min(left, face[j]);
    top = Math.min(top, face[j + 1]);
    right = Math.max(right, face[j]);
    bottom = Math.max(bottom, face[j + 1]);
  }
  const width = right - left, height = bottom - top;
  mask(face, () => {
    const count = width * height * (porous ? .052 : .026);
    for (let i = 0; i < count; i++) {
      const x = left + rand() * width, y = top + rand() * height;
      const h = .75 + (pitch === 0 ? 11 : 7.3) * rand() ** 4;
      const w = .52 + rand() * 2.06;
      const color = colors[Math.floor(colors.length * rand())];
      if (pitch === 0) {
        dab(x,y,h * 1.5,w * .75,color, .3);
      } else {
        dab(x,y,w,h,color, pitch * h);
      }
      if (pitch && colors !== basalt && i % 6 === 0) {
        dab(x - .4,y,w * 1.4,h * 2.35,color,2.35 * pitch * h);
        dab(x+w,y+h*.75,.82,h*.48,'#ffdac1ae');
      }
      if (porous && rand() < .45) {
        dab(x + w,y - .2,1.3,2.3,'#201b2ea5');
        dab(x + w + .25,y + 1.8,1.6,.86,'#ffe5ca85');
      }
    }
  });
}

// A few coarse grains catch the sun just below each chipped edge. The
// paired shadow and rim stay in registration even on the steepest slopes.
function spall(b: Brushes, edge: number[], size: number) {
  const {line, dab, rand} = b;
  for (let j = 2; j < edge.length; j += 2) {
    const x = edge[j - 2], y = edge[j - 1];
    const dx = edge[j] - x, dy = edge[j + 1] - y;
    const length = Math.hypot(dx,dy);
    for (let q = 0; q < length; q += .6 + rand() * 3) {
      const u = x + dx * q / length, v = y + dy * q / length;
      const chip = size * (.83 + rand() * 2);
      const h = chip * (.32 + rand() * 1.75);
      dab(u - .62 * chip,v - .36 * chip,chip,h,rand() < .5 ? '#ffe0b8b5' : '#231d2ac7', .47 * chip);
      if (rand() < .5) {
        dab(u,v + h,chip * .95,h * .68,rand() < .34 ? '#ebb257' : '#4b3840c7');
        line([u+.3,v-.46,u+chip,v+.41], '#ffe8cbad', size * .64);
      }
      if (rand() < .18) dab(u,v + h * 2.3,chip * .64,h * .49,'#ffe3b289');
    }
  }
}

// Four corners along the shoulders and two at the foot define a wave
// breaker. The lip and the arris each vary with its rotation in the pile.
function block(b: Brushes, outline: number[], lip: number[], arris: number[], light: boolean) {
  const {fill, line, wash, mask} = b;
  const end = outline.length - 4;
  const edge = outline.slice(0, end);
  const top = edge.concat(lip);
  const side = arris.slice(0,2).concat(outline.slice(end - 2, end + 2),arris.slice(2));
  const x = edge[0], y = Math.min(...edge.filter((_,i) => i % 2 === 1));
  const w = edge[edge.length - 2] - x;
  const dry = light ? '#b69782' : '#877067';
  const valley = light ? '#242632' : '#1b1d2a';
  const pitch = (outline[outline.length - 2] - x) / (outline[outline.length - 1] - edge[1]);
  fill(outline, wash(x,y,x + w,y + w, valley,'#1a1d29','#302f39'), '#271b29', 1.45);
  weather(b, outline, pitch, basalt, false);
  mask(outline, () => {
    fill(side, wash(arris[0],y,arris[0] + w * .49,y + w * .45,
      '#62545a',dry,light ? '#ad8c77' : '#695861'));
    weather(b, side,(arris[2] - arris[0]) / (arris[3] - arris[1]), grit,true);
    fill(top, wash(x,y,x + w,y,'#a78673',light ? '#e1ba96' : '#bc987e','#ac8f78'));
    weather(b, top,0,sand,true);
    line([arris[0],arris[1],arris[2],arris[3]], '#291e2f6b', 1.64);
    spall(b,lip,light ? 1.32 : .92);
    if (w > 87) {
      const n = 3 + Math.floor(w / 28);
      for (let k = 0; k < n; ++k) {
        const u = arris[0] + (b.rand() - .67) * 19;
        const v = arris[1] + 1 + b.rand() * 12;
        b.dab(u,v,1+b.rand()*2,1+b.rand()*5,'#ffc57f93');
        b.dab(u-1,v-.7,2.2,3.1,'#27203090');
        b.dab(u+2,v,1.2,1.8,'#ffdbb696');
      }
    }
    line([outline[end - 2] - 1,outline[end - 1],outline[end] - 1,outline[end + 1]], '#f3c898c5', 1.38);
  });
  line(edge,light ? '#f6dbb6' : '#ccaf94',1.45);
  line(lip,'#fbd09969',.67);
  spall(b,edge,.59);
}

export function breakwater(b: Brushes): void {
  // Dark hollows under the rows. Successive silhouettes conceal the feet
  // of the blocks behind them, leaving just the reflected light at the rims.
  b.fill([280,880,366,821,412,835,485,860,542,924,638,927,696,960,747,972,800,1008,280,1008], ink);
  block(b, [365,819,384,808,390,807,394,809,400,824,408,871,335,870],
    [400,825,394,822,389,811,364,823], [388,810,391,870], false);
  block(b, [385,837,417,811,422,809,434,815,440,879,352,884],
    [435,818,428,816,422,813,381,842], [429,816,417,881], false);
  block(b, [420,851,452,834,457,833,469,846,487,894,397,890],
    [470,849,457,837,418,855], [452,838,471,893], false);
  block(b, [441,866,474,835,478,833,495,838,500,842,503,903,412,906],
    [500,844,490,843,477,837,438,873], [488,840,470,902], false);
  block(b, [553,907,582,898,587,897,593,900,601,911,618,981,520,980],
    [601,915,588,904,554,914], [585,904,599,984], false);
  block(b, [584,932,613,896,618,894,631,894,652,899,655,903,669,974,578,973],
    [655,906,632,898,612,897,583,937], [632,897,607,974], false);
  block(b, [642,955,685,934,690,935,716,960,726,1008,621,1007],
    [716,963,688,940,642,961], [681,941,703,1006], false);
  block(b, [684,974,742,936,748,938,758,944,770,1015,648,1015],
    [758,946,745,941,680,980], [750,945,715,1016], false);
  block(b, [822,1007,832,981,851,981,866,984,871,990,876,1009,816,1009],
    [869,993,852,986,827,985], [851,985,846,1010], false);

}

export function nearBlocks(b: Brushes): void {
  block(b, [398,877,454,853,461,853,469,860,491,884,483,931,382,938],
    [491,889,455,860,397,883], [448,861,475,931], false);
  block(b, [371,839,374,836,397,833,404,834,409,839,444,919,342,924],
    [409,841,397,838,370,843], [387,838,400,919], true);
  block(b, [353,876,362,865,368,863,378,865,459,888,456,939,309,949],
    [454,903,371,872,365,869,352,879], [370,872,338,949], true);
  block(b, [457,890,531,854,539,852,562,862,569,869,587,1006,397,1008],
    [569,875,558,871,543,863,536,861,453,902], [551,866,493,1012], false);
  block(b, [426,927,441,909,449,907,456,908,505,936,510,940,484,1013,363,1014],
    [508,945,503,943,446,917,440,915,424,932], [506,942,477,1014], false);
  block(b, [603,981,659,955,668,956,716,967,729,976,731,1011,573,1012],
    [729,982,710,973,664,966,598,986], [715,974,720,1013], true);
  block(b, [689,987,718,966,724,966,753,976,760,983,772,1014,673,1012],
    [760,987,720,970,688,991], [717,971,709,1014], false);
  block(b, [746,995,790,967,796,967,808,973,832,1011,731,1012],
    [811,978,795,971,746,1001], [800,974,782,1011], false);
  block(b, [539,952,545,945,562,938,569,937,651,953,663,959,675,970,688,1013,502,1013],
    [676,975,636,987,624,986,552,953,542,958,535,961], [628,986,617,1013], true);
  block(b, [298,929,391,900,401,899,415,906,422,916,469,1015,234,1014],
    [423,920,398,907,376,916,355,919,292,936], [378,914,394,1014], true);
  b.line('M299 931L342 921L349 918L378 913M529 858L541 855L550 859M368 867L413 882L424 888M610 965L643 975M543 951L561 946', '#f7ca8ba9', 1.67);
  b.line('M389 905L405 902L418 913L426 929M575 934L566 873L554 867M302 934L337 924L354 920M420 917L422 926L433 955L437 961', '#37273287', .91);
  b.line('M547 946L574 941L599 947M601 953L647 967L655 974M585 951L610 957M309 930L335 922L379 911', '#59454b99', 1.2);
}

export function causeway(b: Brushes): void {
  const {rand, line, fill, wash, dab, mask} = b;
  const edge = [
    -8,891, 9,885, 16,886, 34,879, 46,879, 72,869, 76,868, 83,861, 110,856, 127,851, 150,840,
    155,841, 166,835, 176,834, 184,838, 187,834, 195,833, 209,825, 218,825, 227,818,
    249,814, 274,807, 280,807, 290,802, 299,800, 302,802, 308,797, 327,793, 338,791, 343,788,
    353,787, 361,783, 371,783, 377,781,
  ];
  const front = edge.concat([379,785,404,1010,-8,1011]);
  fill(front,wash(195,803,219,988,'#5e5152','#786466','#6e5e62','#84716b'),ink,1.45);
  mask(front, () => {
    for (let i = 0; i < 720; i++) {
      const x = rand() * 419 - 18, y = 875 - x * .3 + (rand() - .5) * 77;
      const h = rand() * 197 + 18;
      const w = .69 + rand() ** 1.4 * 10;
      const colors = ['#251c312b','#2e24302a','#fabd8527','#d8ab882f','#26183222','#49414a36'];
      dab(x,y,w,h,colors[Math.floor(rand()*colors.length)], h * (.088 + .048 * rand()));
    }
    for (const [x,y,width] of [[74,866,8],[142,841,6],[163,838,9],[200,828,6],[237,815,12],[260,813,3],[304,799,6],[328,790,4],[355,784,4]]) {
      fill([x,y-7,x+width,y-9,x+width+19,995,x+22,998], '#ffce9552');
      line([x+width,y-3,x+width+20,1004],'#332b3c9c',1);
    }
    // Old formwork marks disappear into the violet cast shadow.
    fill(front, wash(260,800,294,976,'#352c3833','#8f747042','#68565753'));
    line('M341 787L343 795L342 801L346 807L352 854L349 863L356 876M310 792L317 836L316 842L319 849L324 900M40 865L50 922L49 929L53 940L54 961M150 839L156 843L157 858L161 897L163 922L175 984',
      '#372834',1.36);
    line('M72 858L77 876L76 886L78 899L79 924L82 946M199 825L206 899L205 910L208 933M240 807L245 854L244 864L248 875M329 791L334 826L336 828L337 843L341 847M367 780L374 812L372 815L380 854',
      '#251d2ab5',1.62);
    weather(b,front,.115,grit,false);
    for (let i = 0; i < 1900; i++) {
      const u = rand() * 382, v = 884 - .28 * u + rand() ** 2 * 148;
      const length = .63 + rand() ** 4 * 10;
      const paint = rand() < .44 ? '#271b2b8c' : rand() < .27 ? '#ffb3508c' : '#f5c49270';
      dab(u,v,rand() * 2.35 + .31,length,paint,length * .142);
    }
    for (let i = 0; i < 90; i++) {
      const x = 117 + rand() * 20;
      dab(x,848 + rand() ** 1.8 * 42,rand()*2.5,.43+rand()*6.4, rand()<.5?'#e3ab41a1':'#62542194');
    }
  });
  const deck = [-9,751, 64,761, 147,771, 210,773, 257,771, 297,775, 373,779, 377,781];
  for (let i = edge.length - 4; i >= 0; i -= 2) deck.push(edge[i],edge[i + 1]);
  fill(deck,wash(90,783,105,884,'#efd0ae','#e0b998','#ad9084','#caa590'), '#5c4140',1.36);
  mask(deck, () => {
    fill([-10,813,201,814,148,824,225,823,184,832,212,838,-5,848], '#58475375');
    fill([96,817,153,806,246,809,199,812,306,818,194,819], '#f8c89498');
    fill([125,807,174,788,253,789,147,805], '#74595799');
    for (let i = 0; i < 340; i++) {
      const x = rand() * 372, y = 776 + (116 - x * .27) * rand();
      const color = rand() > .5 ? '#f8d2ac4d' : '#785a5544';
      dab(x,y,rand() * 54,rand() ** 2 * 4 + .3,color,2);
    }
    weather(b,deck,0,sand,false);
    const joints = [
      [-5,850,15,851,22,850,51,852,56,851,67,852,78,857,82,861],
      [4,831,22,830,44,832,89,833,119,836,138,835,147,836,153,842],
      [54,823,101,822,120,821,153,821,175,824,187,824,200,827,205,830],
      [105,813,147,817,176,817,193,816,210,816,222,817,229,819],
      [133,802,176,802,199,800,225,801,247,802,267,803,275,808],
      [193,791,215,790,222,791,242,792,252,791,268,793,296,794,304,800],
      [240,785,267,786,298,785,320,787,333,786,346,789],
    ];
    for (const seam of joints) {
      line(seam,'#ffdfb1',2.24);
      line(seam,'#4c3841',1.28);
      spall(b,seam,.68);
    }
    fill(deck, wash(201,799,217,881,'#edc7a11c','#dab89b30','#cda8801c'));
    line('M107 818L177 818L184 820M8 850L37 849M194 801L237 801M23 833L83 834M149 835L163 836', '#242034',1.35);
    line('M74 854L83 856L94 855L120 853M234 799L298 797M208 817L231 816L244 814M281 786L358 783', '#ffe8bf',1.18);
    fill([302,777,375,779,378,782,327,784,296,784], '#f7dbad');
  });
  line(edge,'#ffe3b6',1.67);
  spall(b,edge,1.26);

  // The two stop blocks at the very end of the walkway.
  fill([274,774,275,771,282,771,283,774,292,774,293,775,273,775], '#62535a');
  line('M275 771L282 771L283 773L285 772L291 772L292 774M276 764L276 772', '#f5d9ad',.89);
  line([280,772,280,774], '#271b2f',1.54);

  // Rebar joints have cleaved in the direction of the casting seams.
  fill([169,831,178,831,181,834,188,834,186,842,191,850,196,855,197,866,194,860,195,874,
    190,862,183,852,181,841,175,837,179,836], ink);
  fill([213,816,221,816,225,819,229,818,231,824,231,842,228,828,224,822], '#221b27');
  fill([294,797,301,798,305,795,307,798,304,800,305,821,301,811,300,806,299,800], '#16151f');
  line('M-3 995L22 982L27 978L36 976L45 969L54 968L79 955L88 954L105 946L118 938L128 937L144 929L158 925L164 917L180 913L193 899L197 879L195 863L198 847L199 837L203 832L201 828',
    '#211926',1.55);
  fill([68,962,77,953,80,939,84,948,89,950,91,956,84,953,81,956,79,961,78,956], ink);
  line('M151 839L156 844L154 849L159 868L161 889L164 901L162 919L157 928L153 934M227 820L230 829L231 844L235 866L234 876L239 909M274 805L278 830L277 846L280 855L276 865L281 902M299 798L304 817L308 824L310 840L316 875',
    '#241c29',1.58);
  line('M278 848L283 845L289 837L289 828M276 854L272 867L270 869L270 881M187 863L191 878L195 879M118 938L125 937L130 925M245 848L257 839L268 839L276 833M44 971L42 965L48 955M354 801L358 809L359 827L364 839L363 850', '#33242f',.93);
  line('M85 953L89 954M217 818L220 820M187 838L189 847M307 801L312 837M301 817L303 824M378 786L381 810M285 848L289 842M231 820L234 838M18 985L27 979', rim,.84);
  for (const [cx,cy] of [[83,953],[185,845],[226,821],[304,810],[157,848],[40,974]]) {
    for (let j = 0; j < 18; j++) {
      const x = cx + rand()*11 - 5, y = cy + rand()*14 - 7;
      dab(x,y,rand()*2+.47,rand()*3.5,rand() < .64 ? '#241926bc' : '#ffc685d2',.35);
    }
  }
  for (let j = 0; j < 151; j++) {
    const x = rand() * 345;
    const y = 887 - .294 * x + rand() * 12 - 5;
    dab(x,y,rand()*3,.75+rand()*3,rand() < .58 ? '#362c387e' : '#ffe5b7b5');
  }
}
