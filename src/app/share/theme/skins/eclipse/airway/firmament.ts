import {Brush,crop,HEIGHT,WIDTH} from '../../../scenery/paint';
import {unit} from '../../../scenery/direction';
import {paintCorona} from '../corona';
import {turbulence} from '../storm';
import {cut,Plate} from '../citadel/plate';
import {radial} from './brass';

/** The open sky is a long diagonal channel. A warm shelf below the point
 * of the west cloud leads the eye from the launch windows to the eclipse.
 * The cross-valley reverse angle sees the same weather from the other side. */
function vault(c:Brush,morning:boolean) {
  const p=new Plate(c,5542);
  const base=morning
    ? ['#241936','#66304c','#b53e46','#f16949','#ffb277','#ffa970','#ef765f','#b54c55','#74334c']
    : ['#190c25','#48132a','#891c31','#cd262d','#f2412c','#f95635','#d94134','#912d36','#511931'];
  c.fillStyle=p.wash(-32,HEIGHT,...base);
  c.fillRect(0,0,WIDTH,HEIGHT);
  c.save();
  if(!morning){c.translate(WIDTH,0);c.scale(-1,1);}
  c.fillStyle=radial(p,1090,232,689,...(morning?
    ['#fff8cd','#ffcd86','#ff935fbc','#fd725147','#ec3a4300']:
    ['#ff9051','#ff5b33','#ee3826ae','#ec202319','#9d142300']));
  c.fillRect(0,0,WIDTH,HEIGHT);
  // Solid shapes carry the composition even after reduction to a thumbnail.
  const shade=morning?'#28162e':'#180a19',ember=morning?'#813749':'#671128';
  const rich=morning?'#54233d':'#381123',heat=morning?'#de5550':'#c72a2e';
  const copper=morning?'#ffc17c':'#ff7037',flash=morning?'#fff5b6':'#ff9452';
  const low=morning?'#ad4554':'#882130';
  const gap=morning?'#ff955b':'#ff4e2e';
  // High ice streaks, then the overhanging lip of the front. Shadows and
  // reflected colour are on different curves: the cloud is thick at left.
  const vapour=(s:string,color:string,width:number)=>p.line(s,color,width);
  for(let i=0;i<147;i++) {
    const a=p.rnd(-85,1660),b=p.rnd(-61,543);
    const dx=p.rnd(39,230),dy=(a-970)*dx*.00052-p.rnd(0,16);
    const bend=p.rnd(2,19);
    p.fill([a,b,a+dx*.36,b+.29*dy+bend,a+dx,b+dy,
      a+.49*dx,b+dy*.42+bend+p.rnd(-3,5)],i%5?copper+'47':ember+'3e');
  }
  const arch='M-60 -51H1215Q1081 3 1009 18Q974 21 955 69Q950 82 882 96Q857 145 792 139Q754 185 698 203Q671 198 656 225Q614 289 532 286Q428 379 368 374C342 428 184 402 134 440L-58 452Z';
  p.fill(arch,p.wash(0,440,shade,rich,ember,low),heat,11);
  p.fill('M-42 -34H972C796 3 913 64 729 89Q703 141 644 139Q621 188 554 199C526 248 463 191 403 291Q354 272 321 312Q231 339 187 328Q173 370 120 378L-48 387Z',
    p.wash(0,345,shade,shade,rich),rich,5);
  p.fill('M-65 0H706Q676 93 589 93Q488 182 344 117Q320 161 174 143Q126 203 69 180L-69 188Z',shade,rich,15);
  p.fill('M-12 -31L360 -41Q295 14 316 50Q250 45 212 88Q122 42 98 110Q53 122 -41 146Z',
    p.wash(0,153,ember,rich,shade));
  p.fill('M-29 208Q31 174 96 174Q172 227 219 224Q185 258 105 243Q57 261 -28 257Z',ember+'83');
  p.fill('M-45 451Q42 383 100 385Q164 369 216 378Q314 354 399 320Q328 385 235 399Q191 435 108 423Q61 466 -42 466Z',rich);
  p.fill('M139 437Q278 384 365 367Q460 357 499 292Q557 274 592 275Q544 307 504 317Q460 363 408 373Q382 413 280 407L187 444Z',heat+'b8');
  p.fill('M494 218C602 218 601 179 674 161Q703 155 712 116Q825 79 839 88Q774 108 732 174Q665 184 626 226Q574 247 494 218Z',shade+'ca');
  p.fill('M695 9Q647 87 559 44Q475 22 445 90C324 130 264 58 169 129Q215 80 282 96Q322 66 394 84Q465 2 540 19Q650 57 695 9Z',ember+'ab');
  vapour('M208 148Q387 127 423 103Q498 133 573 67',low+'59',9);
  vapour('M381 256Q512 220 540 205Q590 213 662 146',low+'87',5);
  vapour('M729 181Q758 143 813 134Q868 149 894 83Q934 86 963 50',copper+'b0',6);
  // Opposite bank. Leave clear sky immediately behind the lunar silhouette.
  const east='M1278 -24C1368 31 1372 91 1436 109Q1463 212 1503 207Q1497 268 1643 350V-61Z';
  p.fill(east,p.wash(0,312,shade,rich,ember,low),copper,4.4);
  p.fill('M1353 -33Q1360 71 1472 82Q1434 114 1503 134Q1497 195 1627 232L1655 -39Z',shade);
  vapour('M1416 131Q1431 209 1469 219Q1510 284 1635 316',heat,8);
  p.fill('M1375 309Q1308 265 1296 221Q1325 265 1380 283Q1492 336 1561 329Q1601 383 1703 379L1645 472Q1506 449 1451 377Q1364 351 1375 309Z',
    p.wash(221,425,copper,heat,ember),gap,3.8);
  // A detached layer, wind-flattened but rim-lit from above.
  const shelf='M-44 481Q35 458 136 484Q191 439 305 462Q348 436 406 441Q441 398 511 427Q555 392 635 419Q678 382 730 384Q759 351 824 351Q811 374 780 380Q702 429 687 465Q629 489 514 492Q453 562 355 524Q260 583 167 544Q107 595 -48 574Z';
  p.fill(shelf,p.wash(350,563,ember,rich,rich,low),copper,6.7);
  p.fill('M-31 527Q55 481 126 528Q180 446 267 499Q326 463 366 480Q428 425 477 461Q523 420 617 443Q642 402 738 407Q694 458 554 456Q486 505 408 492Q346 562 246 520Q184 557 7 572Z',shade+'aa');
  vapour('M72 480Q151 499 197 464Q259 441 298 468Q364 445 415 437',flash,3.2);
  vapour('M531 498Q629 490 646 464Q697 469 731 421',heat,4);
  vapour('M665 393Q755 373 764 343Q827 351 868 306',copper,4.1);
  p.fill('M966 404Q1021 368 1079 384Q1111 368 1151 398Q1260 407 1329 463Q1259 447 1199 451Q1161 455 1154 437Q1098 435 1054 406Z',heat+'a8',copper+'87',2.1);
  p.fill('M-10 590Q242 595 337 570Q451 599 523 556Q583 567 680 545Q753 514 862 534Q909 491 975 525Q1111 516 1167 549Q1309 551 1466 491L1690 494V798H-60Z',
    p.wash(491,737,heat+'aa',low+'83',heat+'00'),copper+'97',3);
  // Short highlights group into lenticular wisps rather than uniform static.
  for(let i=0;i<73;i++){
    const x=p.rnd(-95,1620),y=p.rnd(313,676);
    const slope=.00018*(x-1068);
    const length=p.rnd(47,282);
    const color=i%3===1?copper:gap;
    for(let n=0;n<23;n++){
      const a=x+p.rnd(-.65,.51)*length,b=y+(a-x)*slope+p.rnd(-7,6);
      const dx=length*p.rnd(.08,.45);
      p.line([a,b,a+dx*.42,b+dx*slope*.39+p.rnd(-1,2),a+dx,b+dx*slope],
        color+(n===0?'98':'31'),n%4?.85:2.3);
    }
  }
  c.restore();
}

/** Pull the pigment into the eddies under the canopy. Displacement fades
 * rapidly towards the valley so the long horizontal strokes stay readable. */
function shear(c:Brush,morning:boolean) {
  const {width:w,height:h}=c.canvas;
  const sx=w/WIDTH,sy=h/HEIGHT;
  const noise=turbulence();
  const image=c.getImageData(0,0,w,h),d=image.data,src=d.slice();
  const seed=morning?131:91;
  let k=0;
  for(let j=0;j<h;j++) {
    const y=j/sy,alt=unit((699-y)/294);
    for(let i=0;i<w;i++,k+=4) {
      const x=i/sx,ax=morning?x:WIDTH-x;
      const a=ax*.0082+seed,b=(y+.21*ax)*.0123+3;
      const roll=noise(a*.67,b*.71);
      const knot=noise(a,b+roll*.66);
      const u=a+.36*knot+.23*roll,v=b+.61*roll-.17*knot;
      const nick=noise(u*2.44-1,v*2.02+67);
      const curl=noise(u*3.47+.67*nick,v*3.05-.58*knot);
      const leaf=noise(u*7.3+.77*curl,v*6.23+.24*nick);
      const barb=noise(u*12.86+.91*leaf,v*15.27+.62*curl);
      const tuft=noise(u*29.14+1.07*barb,v*35.52+.89*leaf);
      const tooth=noise(ax*.6-y*.42+leaf,y*.87+tuft);
      const grain=tooth*6+tuft*5+barb*5;
      const h1=(19*roll+13*knot+8*nick+4*leaf+1.69*barb+tuft)*(.39+.61*alt);
      const h2=(21*knot-17*roll+7.2*nick+6*curl+4*leaf+1.5*barb+1.2*tuft)*(.145+.855*alt);
      const ix=Math.max(0,Math.min(w-1.001,i+sx*h1));
      const iy=Math.max(0,Math.min(h-1.001,j+sy*(h2-.21*h1)));
      const n=4*((iy|0)*w+(ix|0)),fu=ix-(ix|0),fv=iy-(iy|0);
      const lit=unit((src[n]-26)*.0044);
      const f=.64*roll+.43*knot+.47*nick+.31*curl+.26*leaf;
      const stroke=((11+9*lit)*f+grain)*(.54+.46*alt);
      const pressure=unit((src[n]-src[Math.min(src.length-4,n+4*w)]-12)*.011);
      for(let channel=0;channel<3;channel++){
        const from=n+channel,to=from+4*w;
        const a1=src[from]+fu*(src[from+4]-src[from]);
        const a2=src[to]+fu*(src[to+4]-src[to]);
        d[k+channel]=a1+fv*(a2-a1)+stroke*(channel===0?1.24:.81)+pressure*(channel===2?11:29);
      }
    }
  }
  c.putImageData(image,0,0);
}

/** Nested peninsulas behind the four roads. Tiny unlit lancets and a few
 * reflected roofs establish a scale for the boats without tracing every house. */
function farShore(c:Brush,morning:boolean) {
  const p=new Plate(c,389312);
  const colours=morning?['#bd5256','#97374d','#61213e']:['#991f2c','#73122a','#421023'];
  const lit=morning?'#ffe0a0':'#ff8a44';
  for(let tier=0;tier<3;tier++){
    const shade=colours[tier],step=4+tier*2;
    const a=519+104*tier;
    const ochre=new Path2D(),sides=new Path2D(),towers=new Path2D(),windows=new Path2D();
    const base=(x:number)=>a+27*Math.sin(x*.0052+tier*5)
      +13*Math.cos(x*.014+tier*1.8)+32*Math.sin(x*.0028+1.8*tier);
    c.save();
    c.globalAlpha=.39+.14*tier;
    c.fillStyle=p.wash(a-63,a+112,shade,shade,shade+'65',shade+'00');
    for(let x=-7;x<WIDTH+5;){
      const y=base(x);
      const r=p.rnd(.54,1.6)*step;
      const high=(.5+.5*Math.cos(x*.023+tier*2))**3;
      const h=(.38+p.rnd()**2*2.1)*(1+high)*r;
      const spire=p.rnd()>.948,rise=spire?p.rnd(2,12)*r:0;
      const crown=y-h-rise;
      towers.moveTo(x-.6,a+114);
      towers.lineTo(x-.6,crown);
      towers.lineTo(x+.4*r,crown-(spire?2.9:1.13)*r);
      towers.lineTo(x+r,crown+r*.15);
      towers.lineTo(x+r,a+114);
      if(spire){
        towers.rect(x-r*.24,crown+1,r*1.44,3.2);
        cut(ochre,x+.4*r,crown-3.62*r,x+.4*r,crown-2.03*r);
        cut(ochre,x,crown,x+.4*r,crown-2.95*r);
        cut(sides,x+r*.66,crown+2,x+r*.66,y);
        for(let q=0;q<3;q++)cut(windows,x+(q+.3)*r/3,crown+6,x+(q+.3)*r/3,crown+12);
      }else if(p.rnd()>.74)cut(ochre,x,crown,x+.4*r,crown-r);
      if(p.rnd()>.72)cut(windows,x+2,crown+1,x+2,crown+3.7);
      x+=r*.97;
    }
    c.fill(towers);
    p.line(sides,'#3812318f',1.67);
    p.line(ochre,lit+'ba',.76);
    p.line(windows,lit,.84);
    for(let n=0;n<139;n++){
      const x=p.rnd(-150,WIDTH),y=p.rnd(a+7,a+121);
      const u=p.rnd(42,290);
      p.fill([x,y,x+u*.24,y-1,x+u,y-p.rnd(0,3),x+u*.45,y+p.rnd(1,9)],n%3?lit+'46':shade+'39');
    }
    c.restore();
  }
}

function panorama(c:Brush,morning:boolean) {
  vault(c,morning);
  shear(c,morning);
  farShore(c,morning);
  if(!morning) {
    // The red disk sits in the clear part of the western sky. A broken veil
    // will progressively cover it as the thunderhead crosses the valley.
    c.save();
    c.translate(720,220);
    c.scale(.639,.639);
    c.translate(-366.8,-208.5);
    paintCorona(c);
    c.restore();
  }
}

export const vespers=crop(c=>panorama(c,false),[0,0,WIDTH,HEIGHT]);
export const dawn=crop(c=>panorama(c,true),[0,0,WIDTH,HEIGHT]);
// The chromosphere catches the first honey-coloured light of the east.
// Keep the cool umbra opaque. Outside it only the hot knots remain visible.
export const crown=crop(c=>{
  paintCorona(c);
  const {width:w,height:h}=c.canvas;
  const plate=c.getImageData(0,0,w,h),a=plate.data;
  const k=620/w;
  for(let j=0;j<h;j++) {
    const y=(j+.5)*k-310;
    for(let i=0;i<w;i++) {
      const x=(i+.5)*k-310,index=4*(j*w+i);
      if(!a[index+3])continue;
      const r=Math.sqrt(x*x+y*y);
      if(r<114) {
        a[index]+=7;
        a[index+1]+=3;
        a[index+2]+=18;
        continue;
      }
      const fall=unit((r-117)*.036),glint=unit((a[index]-129)/126);
      const white=unit((a[index+1]-57)*.006);
      a[index]=254;
      a[index+1]=Math.max(a[index+1],81+86*glint+79*white);
      a[index+2]=Math.max(a[index+2],28+21*glint+101*white);
      a[index+3]*=1-fall*(.9-.72*glint);
    }
  }
  c.putImageData(plate,0,0);
},[56.8,-101.5,620,620],1.37);
