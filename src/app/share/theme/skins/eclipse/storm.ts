import {Brush, HEIGHT, randomStream, WIDTH} from '../../scenery/paint';

type Stops = [number, string][];

function wash(ctx: Brush, stops: Stops) {
  const ramp = ctx.createLinearGradient(0, stops[0][0], 0, stops[stops.length - 1][0]);
  const a = stops[0][0], b = stops[stops.length - 1][0];
  for (const [y, c] of stops) ramp.addColorStop((y - a) / (b - a), c);
  return ramp;
}

function mist(ctx: Brush, x: number, y: number, w: number, h: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, color);
  light.addColorStop(1, color.slice(0, 7) + '00');
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// Brush in the large silhouettes before breaking up the contour. The entire
// bank tilts up towards the eastern pinnacles. Three overlapping strata of
// cloud have separate light sources: the opening, its rim, and the low fire.
function blocking(ctx: Brush) {
  const mass = (path: string, color: string | CanvasGradient, rim?: string, width = 1) => {
    const shape = new Path2D(path);
    ctx.fillStyle = color;
    ctx.fill(shape);
    if (rim) {
      ctx.strokeStyle = rim;
      ctx.lineWidth = width;
      ctx.stroke(shape);
    }
  };
  const streak = (path: string, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(path));
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = wash(ctx, [
    [0,'#461416'], [72,'#791811'], [168,'#b1241d'], [240,'#ad261e'],
    [335,'#f24229'], [383,'#be362a'], [461,'#932822'], [505,'#b13527'], [549,'#983022'],
    [585,'#d33b2b'], [603,'#f75031'], [628,'#c73b2e'], [674,'#f45539'],
    [742,'#f05a40'], [829,'#dc4736'], [HEIGHT,'#e35142'],
  ]);
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  mist(ctx, 1132, 110, 346, 184, '#ff4427');
  mist(ctx, 1053, 87, 137, 74, '#ffac60');
  mist(ctx, 778, 350, 213, 35, '#ff8350ea');
  mist(ctx, 260, 375, 410, 160, '#eb3c21fc');

  // Long bands behind the ridge.
  mass('M -40 393 Q 91 428 276 394 Q 337 402 417 384 Q 533 378 611 353 Q 687 341 719 368 Q 750 365 803 346 L 923 356 Q 841 361 799 414 Q 690 436 652 474 Q 530 456 441 482 Q 350 451 213 494 L -32 492Z',
    wash(ctx, [[350,'#8c2a26'],[392,'#772422'],[454,'#972b22'],[494,'#ce3625']]));
  mass('M 300 481 Q 368 423 450 434 Q 503 438 509 417 C 543 400 594 447 670 385 Q 706 376 725 384 Q 635 413 625 459 Q 569 441 517 471 Q 441 465 394 486 Z','#68201d95');
  mass('M 460 431 C 511 418 524 366 605 362 Q 655 344 700 351 Q 653 369 619 403 L 567 418 L 493 448Z','#e247302f');
  mass('M -21 447 C 52 409 122 445 151 476 Q 238 485 298 505 Q 395 486 449 508 C 507 510 550 561 649 529 Q 560 563 519 566 Q 416 556 372 577 Q 233 558 197 573 L -27 592Z',
    wash(ctx, [[440,'#421514'],[514,'#74201c'],[576,'#99281eb2']]));
  mass('M -20 478 Q 49 476 94 509 Q 172 487 224 521 Q 278 528 351 518 Q 406 518 449 503 Q 516 516 577 551 Q 476 521 460 562 Q 388 548 206 577 Q 110 548 -20 570Z','#36111352');
  mass('M 390 522 Q 459 485 503 492 Q 565 468 619 497 Q 661 500 729 476 L 837 545 L 624 531 Q 498 526 440 522Z','#98291fbd');
  streak('M 80 486 Q 243 513 287 494 Q 409 468 478 495 Q 571 462 643 484','#ff553225',10);
  streak('M 20 576 Q 161 568 211 575 Q 393 592 675 575','#ed40251d',9);
  mist(ctx, 507, 600, 320, 16, '#ff813e99');

  // Glowing rent above the main cloud, opening over the cathedral.
  mass('M 1010 -48 L 1660 -56 L 1640 130 L 1448 102 Q 1350 127 1269 72 Q 1191 69 1113 112 Q 1102 38 1010 45Z',
    wash(ctx, [[0,'#461516'],[35,'#711713'],[131,'#c52f2155']]));
  mass('M 1005 -20 L 1168 -40 Q 1054 -8 1041 28 Q 1019 64 986 77 L 948 42 Z','#a0160e');
  mass('M 1037 69 Q 1046 38 1104 33 Q 1156 38 1180 3 L 1293 -35 Q 1192 77 1094 82Z','#5915156a');
  streak('M 970 65 Q 1014 59 1051 80 Q 1108 55 1160 136','#ff5c2ac9',8);
  mass('M 439 352 Q 515 261 700 221 Q 883 136 953 70 Q 986 43 1023 77 Q 1059 66 1075 84 Q 1093 83 1125 119 Q 1177 120 1197 153 Q 1314 170 1433 91 L 1563 155 Q 1398 236 1250 225 Q 1110 279 1024 273 Q 893 326 793 321 Q 725 340 680 321 Q 647 302 603 333 L 541 340Z',
    wash(ctx, [[46,'#631613'],[111,'#521416'],[168,'#2d1011'],[215,'#290e0e'],[269,'#351112'],[341,'#641814']]), '#b5281b72', 3);
  mass('M 476 356 C 603 296 619 337 680 307 Q 706 257 809 244 C 885 206 981 180 1050 88 Q 1028 173 1126 137 Q 1057 183 977 192 Q 918 236 844 235 C 717 227 652 373 637 317 Q 593 340 564 334Z','#180b09a8');
  mass('M 635 327 Q 726 315 750 262 Q 787 244 830 274 Q 899 234 945 240 C 1011 227 1065 156 1174 171 C 1131 203 1105 174 1037 226 Q 998 268 905 299 Q 814 263 771 311 L 711 336Z','#190b0a8d');
  mass('M 657 343 Q 769 316 813 291 L 960 258 Q 1068 171 1200 176 L 1287 208 Q 1130 200 1055 268 Q 890 266 832 320 L 773 311Z','#8e252038');
  streak('M 525 351 Q 552 310 617 314 Q 678 303 760 235 Q 856 244 958 168','#ff48232b',5);
  streak('M 906 185 Q 998 180 1021 91','#c1271726',11);
  streak('M 723 343 Q 826 317 910 315 Q 913 298 1029 271','#f349284a',6);

  // Near cloud canopy, with openings in its lower lip.
  mass('M -30 -29 L 1039 -60 Q 1012 30 949 45 Q 928 65 878 157 Q 864 190 816 186 Q 771 205 730 178 Q 679 214 655 240 Q 587 245 537 305 Q 482 344 390 330 Q 302 350 204 322 C 131 291 103 244 111 198 Q 102 170 54 162 Q 40 106 -30 112Z',
    wash(ctx, [[-24,'#1b0c0c'],[50,'#170b0a'],[125,'#250e0d'],[237,'#3b1010'],[301,'#5e1510'],[350,'#831a11']]), '#ec2d1677', 8);
  mass('M 416 -45 L 1024 -42 Q 983 45 939 54 Q 912 124 863 171 Q 806 196 738 137 C 698 108 687 81 639 89 Q 569 74 499 28Z',
    wash(ctx, [[-10,'#120907'],[88,'#120908'],[179,'#220d0b']]));
  mass('M 401 -20 Q 519 -20 577 7 Q 594 33 653 39 Q 686 55 717 67 Q 688 79 712 103 Q 743 113 765 149 Q 701 119 687 85 Q 650 83 610 78 Q 576 69 514 44Z',
    wash(ctx, [[0,'#492122'],[62,'#5a2424'],[149,'#913123']]), '#ce452e40',3);
  mass('M 600 -31 Q 734 -13 752 22 Q 783 21 818 53 Q 861 36 872 91 Q 942 66 864 157 Q 847 114 830 113 Q 803 59 757 53 L 701 4Z','#46212492');
  mass('M -32 -15 L 413 -60 Q 397 8 325 22 Q 285 -5 217 30 Q 184 68 126 65 Q 88 111 6 96 L -10 142Z',
    wash(ctx, [[-35,'#4d1111'],[40,'#ad1d12'],[90,'#881811']]));
  mass('M -41 -10 L 284 -42 Q 209 19 121 21 Q 89 38 40 46 Q 37 80 -42 90Z','#2b0f0d');
  mass('M 49 90 Q 110 83 137 42 Q 211 29 276 -22 L 406 -20 Q 385 4 321 18 Q 267 -7 208 35 Q 201 56 119 60 Q 98 92 49 90Z','#eb2f1fb5');
  streak('M -15 93 Q 38 102 80 70 Q 109 50 185 57 Q 218 31 254 6 Q 299 -9 325 14 Q 387 22 422 0','#ff4a2377',4);
  mass('M 418 369 Q 510 304 580 266 Q 640 263 672 206 Q 672 184 733 161 L 753 184 Q 659 269 613 266 Q 541 290 496 341Z','#dc231281');
  streak('M 533 302 Q 560 271 618 254 Q 683 207 719 174 Q 764 194 823 196 Q 898 174 948 69','#ff321568',6);
  streak('M 588 262 Q 656 246 678 210 Q 707 184 736 199','#ff431650',9);

  // Windward bank, in front of the penumbra.
  mass('M -50 82 Q 58 69 72 161 C 98 161 122 211 93 249 Q 108 269 103 283 Q 140 245 163 277 Q 208 314 212 331 C 278 337 269 357 327 377 Q 373 406 445 408 Q 384 439 320 420 Q 225 405 209 430 Q 162 414 93 377 Q 42 396 -25 346 Z',
    wash(ctx, [[100,'#401010'],[177,'#180c0b'],[220,'#2c1213'],[290,'#2c1112'],[343,'#1a0b0a'],[408,'#411111'],[440,'#731814']]), '#eb341957',4);
  mass('M -40 150 Q 9 159 44 175 Q 25 197 89 228 Q 61 235 105 288 Q 52 267 33 245 Q -3 258 -40 252Z','#120906a8');
  mass('M -40 215 Q 24 255 39 285 Q 68 307 122 315 Q 134 337 176 344 Q 229 343 297 407 Q 238 376 194 396 Q 180 379 132 373 Q 68 342 29 342 L -20 294Z','#89302d52');
  streak('M -30 129 Q 12 165 58 166 Q 99 184 106 222 Q 86 251 94 278','#e12a1980',7);
  streak('M 95 268 Q 189 271 210 329 Q 277 342 331 375','#ff4e2680',3);
  mass('M -22 345 Q 38 341 88 395 Q 141 391 194 458 Q 260 499 321 486 Q 210 523 149 504 Q 48 481 -21 465Z',
    wash(ctx,[[336,'#2a0f10'], [417,'#451415'], [511,'#76201b']]),'#d6221354',4);
  mist(ctx, 151, 421, 182, 28, '#fa3a1b36');
}

// Follow the boundary with a nearly dry brush. Soot beneath each stroke
// lifts the brightest fragments away from the surrounding red vapour.
function brokenRims(ctx: Brush) {
  const random = randomStream(84063);
  const ribbon = (pts: number[], light: string, dark: string, density: number, size: number) => {
    for (let i = 0; i < pts.length - 2; i += 2) {
      const dx = pts[i + 2] - pts[i], dy = pts[i + 3] - pts[i + 1];
      const distance = Math.hypot(dx, dy);
      const rotation = Math.atan2(dy, dx);
      for (let j = 0; j < distance * density; j++) {
        const f = random(), side = (random() - .5) * (random() * 46 + 3);
        const len = size * (3 + random() ** 2 * 60);
        const r = .4 + random() ** 2 * size * 12;
        const rise = (random() - .5) * size * 19;
        ctx.save();
        ctx.translate(pts[i] + f * dx, pts[i + 1] + f * dy + side);
        ctx.rotate(rotation + (random() - .5) * .45);
        ctx.beginPath();
        ctx.moveTo(-len * .64, rise * .5);
        ctx.quadraticCurveTo(-len * .2, -r, len * .55, rise * -.5);
        ctx.quadraticCurveTo(len * .15, r * .56, -len * .64, rise * .5);
        ctx.globalAlpha = (.026 + .55 * random() ** 3) * (1 - Math.abs(side) * .027);
        ctx.fillStyle = random() > .42 ? light : dark;
        ctx.fill();
        ctx.restore();
      }
    }
  };
  ribbon([5,84, 64,57, 152,24, 226,3, 283,-7], '#fa3920','#160908',1.86,1.15);
  ribbon([3,150, 55,173, 96,214, 88,267, 151,281, 213,331, 290,363, 360,398, 428,408], '#f8371e','#150908',.87,1);
  ribbon([15,353, 78,395, 140,413, 189,461, 276,498, 414,478, 513,491, 588,525, 685,537], '#fa3820','#4f1312',.93,.96);
  ribbon([470,1, 595,46, 697,86, 741,118, 785,168, 850,162], '#98433c','#0e0807',1.1,1.18);
  ribbon([469,353, 540,298, 610,243, 660,222, 713,170, 801,198, 844,180, 919,117, 949,53, 1039,77, 1093,67, 1210,22], '#f52914','#3d0d0a',1.9,1.01);
  ribbon([501,362, 588,333, 673,310, 736,331, 822,315, 885,296, 972,261, 1082,242, 1190,198], '#e44122','#2b0d0c',1.15,1.14);
  ribbon([632,291, 736,235, 810,249, 909,203, 987,161, 1062,135, 1167,162], '#681915','#180a09',1.1,.72);
  ribbon([430,436, 529,398, 628,378, 716,363, 806,340], '#ac3027','#431312',1.02,1.35);
  ribbon([299,406, 360,416, 421,401, 472,377, 528,338], '#ff4427','#4f0f0e',.64,.76);
  ribbon([-7,491, 171,517, 256,544, 361,538, 491,553, 605,535], '#db3a27','#4e1512',.74,1.1);
  ribbon([-20,582, 101,590, 164,589, 270,600, 331,598, 509,590, 658,595], '#ff6134','#ad2d152e',.91,.58);
}

// A continuous field in *brush* space. The first distortion buckles banks
// of cloud; the next coils the pigment into spindrift; the last breaks the
// freshly exposed edge into a succession of dry, fine strokes.
export function turbulence() {
  const random = randomStream(348675);
  const field = Float32Array.from({length: 256 * 256}, () => random() * 2 - 1);
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    let u = x - ix, v = y - iy;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const a = (iy & 255) << 8, b = ((iy + 1) & 255) << 8;
    const i = ix & 255, j = (ix + 1) & 255;
    const m = field[a + i] + u * (field[a + j] - field[a + i]);
    return m + v * (field[b + i] + u * (field[b + j] - field[b + i]) - m);
  };
}

function scumble(ctx: Brush) {
  const noise = turbulence();
  const width = ctx.canvas.width;
  const scale = width / WIDTH;
  const height = Math.ceil(630 * scale);
  const image = ctx.getImageData(0, 0, width, height);
  const col = image.data;
  const src = col.slice();
  for (let j = 0; j < height; j++) {
    const y = j / scale;
    const pressure = Math.min(1, (630 - y) / 64);
    const squash = Math.max(.2, Math.min(1, (620 - y) * .006));
    for (let i = 0; i < width; i++) {
      const x = i / scale;
      // The broken line is mostly horizontal near the hot horizon. Higher
      // up the grain bends with the updraft on either side of the eclipse.
      const flow = .32 * Math.sqrt((x - 382) ** 2 + 26000) - .08 * x;
      const along = y + flow;
      const curl = noise(x * .0089, y * .0141);
      const u = x * .0113 - y * .004 + curl * .33;
      const v = (y + flow * .72) * .023 + curl * .53;
      const wind = noise(u + 36, v) + .49 * noise(u * 2.3, v * 2.1);
      const roll = noise(u, v + 55) + .49 * noise(u * 2.4 + 71, v * 2.1);
      const xx = x + 20 * wind + 7 * roll;
      const yy = along + 12.5 * roll + 2.7 * wind;
      const s = noise(xx * .062, yy * .077);
      const d = noise(xx * .063 + 44, yy * .084 + 34);
      const px = xx + 4.4 * s, py = yy + 4 * d;
      const grain = noise(px * .157, py * .215);
      const scratch = noise(px * .291, py * .48);
      const hair = noise((x + 1.3 * s) * .47, (along + 1.8 * d) * .87);
      const p = x + pressure * (14 * wind + 7 * s + 3.7 * grain + 1.6 * scratch + .92 * hair);
      const q = y + pressure * squash * (11.5 * roll + 5.6 * d + 2.9 * grain + 1.39 * scratch + .94 * hair);
      const sx = Math.max(0, Math.min(width - 1, Math.floor(p * scale)));
      const sy = Math.max(0, Math.min(height - 1, Math.floor(q * scale)));
      const f = (sy * width + sx) * 4, ix = (j * width + i) * 4;
      const ink = .41 * curl + .34 * roll + .32 * s + .21 * d + .21 * grain + .14 * scratch + .13 * hair;
      const r = src[f], g = src[f + 1], b = src[f + 2];
      const weight = Math.min(1, r * .012) * (1 - .4 * y / 620);
      const edge = Math.max(0, .34 - Math.abs(d - .15 * wind + grain * .2 + .1 * hair));
      const flake = pressure * weight * Math.max(0, s + .45 * curl - .1) * edge;
      const dry = noise((x + d * 1.72) * .221, (along + 1.17 * grain + d * 2.3) * .68);
      const lit = (ink * 46 + 10.2 * hair + dry * 16) * weight * pressure;
      col[ix]     = Math.max(16, r + lit + flake * 158);
      col[ix + 1] = Math.max(7, g + lit * .245 + flake * 32);
      col[ix + 2] = Math.max(5, b + lit * .18 + flake * 22);
    }
  }
  ctx.putImageData(image, 0, 0);
}

export function paintStorm(ctx: Brush) {
  blocking(ctx);
  brokenRims(ctx);
  scumble(ctx);
}
