import {path, Plate} from '../citadel/plate';
import {black, edge, etch, facet, stone, sun, umber} from './engraving';

function bollard(p: Plate): void {
  const body = path(p.chip([-10,866,-11,740,3,715,4,695,10,689,12,654,7,641,
    105,641,105,685,99,709,96,724,95,786,89,830],3.5,1.22));
  p.fill(body,black, black,2.12);
  p.c.save();
  p.c.clip(body);
  facet(p,[-5,730,13,708,17,650,33,648,24,748,10,773,-7,828],umber,-.54,1.35,'#824f3f68');
  facet(p,[7,826,17,769,27,752,38,688,43,644,66,644,54,831], '#2c1916',-.65,1.55,'#a0614278');
  facet(p,[56,824,66,695,71,640,103,644,103,712,95,772,92,828], '#824937',.25,1.93);
  p.fill(p.chip([53,829,58,756,62,727,65,695,71,644,80,642,75,685,74,737,69,795,68,819],3,1.1), '#44241b');
  p.fill(p.chip([81,746,82,710,88,687,94,655,99,656,94,690,97,709,89,730],3,1.22), '#321812');
  p.line('M0 718L10 705L13 681 M41 650L32 693L31 707L15 743L11 769 M38 750L42 721L53 637 M56 694L51 707L53 719L49 734L49 769',black,3.5);
  p.line(p.chip([63,650,65,659,61,683,57,690,56,716,48,742,46,797],3,1.51), black,2.4);
  edge(p,[73,643,69,667,65,680,65,704,60,740,57,768,56,800], '#8c513d',1.36);
  edge(p,[98,650,94,672,93,713,87,744,86,802], '#bf7350',1.74);
  for (let i = 0; i < 24; i++) {
    const x = p.rnd(11,96), y = p.rnd(637,800);
    const h = x < 60 ? p.rnd(6,18) : p.rnd(7,53);
    p.line(p.chip([x,y,x-p.rnd(.87,7.2),y+h],3.7,.64),p.rnd() < .73 ? black : '#995b42',p.rnd(.67,2.36));
  }
  etch(p,22,638,84,168,-.14,.72,'#ab684e82');
  for (const y of [652,731,768]) {
    const u = p.chip([-3,y, 15,y-1, 33,y+2, 60,y-1,93,y+5,104,y+2],4,1.7);
    p.line(u, black,y === 652 ? 4.1 : 1.95);
  }
  p.line('M93 711L89 728L90 735L84 743L81 764 M84 743L71 752L66 760L63 761L60 778',black,1.13);
  p.c.restore();

  // Broken cap with one strongly lit quadrant facing the edge of the sky.
  const cap = path(p.chip([5,645,6,621,14,616,15,610,21,606,40,606,47,601,62,601,
    66,604,85,602,96,607,102,609,103,617,111,620,110,647,105,651,68,645,
    60,648,47,646,26,649,7,649],3.1,.99));
  p.fill(cap,black, black,1.84);
  p.c.save();
  p.c.clip(cap);
  facet(p,[7,646,8,620,18,616,16,639], '#311813',-.65,2.25);
  facet(p,[12,643,19,607,41,602,34,646], '#231310',-.43,1.33,'#a46b4d70');
  facet(p,[36,643,45,605,63,601,68,640], '#21110e',-.56,1.8,'#98674e69');
  facet(p,[68,639,71,618,80,604,87,601,106,609,111,623,111,650], '#ac6545',.23,1.7);
  facet(p,[66,646,75,604,89,603,82,617,78,644], '#60311f',.1,1.95);
  p.line('M15 621L18 617L24 614L25 605 M38 617L44 605L57 604L53 616L45 623L42 638 M62 603L57 612L56 625L47 644 M74 610L73 620L66 632L64 643',black,2.14);
  p.line('M84 602L89 610L89 623L98 627L100 650 M78 621L84 623L83 641L88 646 M95 606L95 625L108 628 M104 619L110 623', black,2.35);
  p.line('M98 609L98 621L107 625 M93 625L93 639 M103 630L103 646 M108 632L108 644', '#351b14',1.61);
  edge(p,[85,602,85,607,89,610,89,622,96,624,100,625,102,619,109,622],sun,.92);
  p.c.restore();
  p.line(cap,black,1.52);
  edge(p,[15,614,17,609,24,607,39,606,46,602,58,602,66,604,83,603], '#8e5036',.96);
  edge(p,[85,603,89,605,97,608,102,611,102,617,108,621,109,629],sun,1.01);
  p.line(p.chip([6,646,23,646,57,644,72,642,104,649,110,645],3.1,1.14),black,2.9);
  edge(p,[69,643,91,647,101,648],'#94543c',1);
}

function anchor(p: Plate, x: number, y: number, w: number, h: number): void {
  facet(p,[x,y+h,x+1,y+12,x-1,y+10,x+2,y+2, x+w*.69,y, x+w,y+3, x+w-1,y+10,
    x+w+2,y+12,x+w+1,y+20,x+w,y+21,x+w,y+h], umber,.09,2.3);
  const a = x+w*.61;
  facet(p,[a,y+2,x+w-1,y+4,x+w,y+h,a,y+h], '#613627',.14,1.63);
  p.line([a,y,a,y+h],black,1.72);
  p.line([x+3,y+7,x+2,y+h],black,w*.15);
  p.line([x,y+14,a,y+11,x+w,y+14],black,2.29);
  edge(p,[x+3,y+2,a,y+1.5,x+w-1,y+4], '#ad613c',1.16);
  edge(p,[a+3,y+16,a+3,y+h-2], '#b26c48b2',.94);
  p.hatch(x+1,y+1,w-3,h-4,Math.floor(h*.89),'#e5986248');
}

function littleChain(p: Plate, a: number, b: number, h: number, k: number, sag: number, n: number): void {
  for (let i = 0; i <= n; i++) {
    const u = i/n, x = a+(b-a)*u;
    const y = h+(k-h)*u+sag*4*u*(1-u);
    const theta = Math.atan2(k-h+4*sag*(1-2*u),b-a);
    const loop = new Path2D();
    loop.ellipse(x,y,3.35,i%2 ? 1.24 : 2.33,theta,0,Math.PI*2);
    p.line(loop,black,2.55);
    const rim = new Path2D();
    rim.ellipse(x,y-.32,3.35,i%2 ? 1 : 2.38,theta,3.6,6.1);
    p.line(rim,'#a95531',.93);
  }
}

function eye(p: Plate): void {
  const ring = new Path2D();
  ring.ellipse(89,678,14,16,-.44,0,Math.PI*2);
  p.fill(ring,'#130909',black,6.73);
  p.line(ring,'#6d1f0b',5.1);
  p.line('M79 687C69 672 84 653 97 665 M101 674Q104 679 101 685', '#cb4816',2.43);
  p.line('M75.8 678Q73 662 88.4 660.9 M96 664L99 667 M96 692L100 689', '#ff6b21',.96);
  p.line('M82 688C88 693 93 691 97 689 M90 668C83 668 80 678 86 682', '#411207',3.21);
  p.line('M85 679Q84 668 92 671 M83 687Q88 691 93 690', '#d54b1a',1.1);
  for (let i = 0; i < 111; i++) {
    const a = p.rnd(-Math.PI, Math.PI), r = p.rnd(10.6,18.1);
    const x = 89 + (r-1.3)*Math.cos(a), y = 678 + (r+1)*Math.sin(a);
    p.line([x,y,x+p.rnd(-.97,1.1),y+p.rnd(.41,2.3)],i%4 ? '#140606c6' : '#f27227b4',.95);
  }
  p.line('M92 678Q95 674 99 677L108 682 M94 681L103 687', black,5.41);
  p.line('M93 680Q95 675 99 678L106 683', '#9c2b0c',1.86);
  p.line('M93 681Q93 677 97 677', '#f8631c',.88);
}

// Alternate the projection of each link. The edge-on links tuck into the
// open ones and appear to tighten where the chain drags over the step.
function links(p: Plate): void {
  const chain = [
    [107,694,15.8,7.9,67], [111,709,11.7,2.1,67], [118,726,15.4,7.76,60],
    [126,741,11.2,2.36,58], [136,756,14.36,7.63,56], [143,770,10.91,2.16,53],
    [154,782,13.63,6.82,44], [166,793,9.82,2.4,36], [181,801,12.4,5.81,24],
    [194,806,8.91,1.52,19],
  ];
  for (const i of [9,7,5,3,1,8,6,4,2,0]) {
    const [x,y,a,b,deg] = chain[i];
    const flat = i % 2;
    p.c.save();
    p.c.translate(x,y);
    p.c.rotate(deg*Math.PI/180);
    const link = new Path2D();
    link.ellipse(0,0,a,b,0,0,Math.PI*2);
    p.line(link,black,flat ? 5.31 : 7.07);
    p.line(link,flat ? '#260b07' : '#371109',flat ? 3.21 : 4.61);
    const outer = new Path2D();
    outer.ellipse(0,0,a+1,b+1.1,0,3.47,6.5);
    p.line(outer,flat ? '#6a1d0b' : '#8d260b',flat ? 1.38 : 2.44);
    const bevel = new Path2D();
    bevel.ellipse(0,0,a+1.2,b+1.91,0,3.87,5.91);
    p.line(bevel,flat ? '#a5330e' : '#e04b15',1.2);
    p.line([-a*.31,-b-2.37,a*.12,-b-2.34], '#ef6d29',.83);
    p.line([a*.3,b-2.3,a*.56,b-2.86], '#96300e',1.15);
    for (let j = 0; j < 36; j++) {
      const v = p.rnd(0,Math.PI*2), a1 = p.rnd(-2.4,2.9);
      const u = Math.cos(v)*(a+a1), h = Math.sin(v)*(b+a1);
      p.line([u,h,u+p.rnd(-.88,.92),h+p.rnd(.71,2.11)],j%6 ? '#0e0606ce' : '#f0631a8c',p.rnd(.57,1.51));
    }
    p.c.restore();
  }
  // Just the near edge of the thin links crosses back over the next loop.
  for (let i = 1; i < chain.length; i += 2) {
    const [x,y,a,b,deg] = chain[i];
    p.c.save();
    p.c.translate(x,y);
    p.c.rotate(deg*Math.PI/180);
    p.line([-a+1,-b, a-2,-b],black,4.61);
    p.line([-a+1,-b-.33, -3,-b-.26, a-3,-b],'#7b1d0a',2.15);
    p.line([-a+1,-b-.96,-3,-b-.94],'#d74611',1.11);
    p.c.restore();
  }
}

export function chains(p: Plate): void {
  littleChain(p,163,205,738,729,7.7,9);
  littleChain(p,215,259,727,744,3.2,9);
  anchor(p,146,713,20,62);
  anchor(p,201,718,18,45);
  p.line([198,729,204,727,208,727],black,3.5);
  p.line([200,728,203,727,206,727],stone,.86);
  bollard(p);
  eye(p);
  links(p);
}
