import {Kit, ease, glow, randomStream, tau, unit} from './art';
import {paintClouds} from '../clouds';

// Both the lighthouse glass and the camera sample this paper. Keep the
// waterline in paper space, even when it falls between physical texels.
export const width=1920, horizon=738, swell=594, height=horizon+swell;
export const west=1320;
export type Weather='day'|'rain'|'dusk';

export function pigment(seed:number) {
  const rnd=randomStream(seed);
  const cell=Float32Array.from({length:256*256},()=>rnd()*2-1);
  return (x:number,y:number)=>{
    const ix=Math.floor(x), iy=Math.floor(y);
    let u=x-ix, v=y-iy;
    u=u*u*(3-2*u);v=v*v*(3-2*v);
    const a=(iy&255)*256, b=((iy+1)&255)*256;
    const i=ix&255, j=(ix+1)&255;
    const c=cell[a+i]+u*(cell[a+j]-cell[a+i]);
    return c+v*(cell[b+i]+u*(cell[b+j]-cell[b+i])-c);
  };
}

// Roll, width, depth and bank order are deliberate. In the reverse shot
// the gap above the sea leaves the rail and the folded letters in clear air.
type Billow=readonly [number,number,number,number,number];
const afterglow:Billow[]=[
  // Over the fishing village, the anvil climbs to the upper left.
  [-44,216,244,239,130],[167,174,162,122,112],[289,209,103,111,126],
  [314,270,162,129,75],[432,281,65,69,91],[479,318,95,62,74],
  [477,361,164,74,65],[596,382,68,67,67],[686,431,118,50,47],
  [614,463,169,59,73],[716,489,79,50,53],[832,522,109,32,34],
  [911,542,106,26,28],[981,567,68,19,10],
  // A cooler, lower roll in front of the previous sunlit face.
  [6,377,248,153,185],[175,401,116,98,182],[282,374,105,81,196],
  [323,425,142,101,168],[434,473,111,86,162],[509,506,130,56,142],
  [182,492,251,71,157],[-45,544,268,71,134],[363,543,155,47,142],
  [583,551,79,26,110],[712,577,108,16,68],
  // The opening at sea. A second head enters from behind the tower.
  [1930,226,183,170,146],[1819,306,151,127,121],[1665,350,87,76,102],
  [1590,392,63,49,94],[1664,418,155,47,105],[1552,451,114,30,76],
  [1779,404,130,102,182],[1922,425,196,120,206],[1733,481,108,65,154],
  [1831,510,204,49,171],[1625,522,114,25,122],[1566,552,95,17,82],
  // Compressed banks almost level with the offshore ridges.
  [80,647,216,37,65],[362,645,160,43,48],[454,617,85,47,52],
  [574,648,151,36,51],[713,650,90,26,23],[849,669,141,24,28],
  [943,663,74,32,15],[1028,682,139,14,15],[1544,671,97,18,23],
  [1773,663,171,29,46],[1890,638,94,42,47],[1961,658,179,39,54],
];
const rainWall:Billow[]=[
  // Cold ceiling, with a further squall visible beneath its trailing lip.
  [-33,127,484,251,93],[425,128,456,205,88],[1017,47,527,178,61],
  [1592,71,512,193,91],[1899,199,237,151,104],
  [21,371,301,171,114],[291,376,222,119,83],[560,360,193,76,71],
  [732,339,113,62,59],[958,304,203,65,40],[1199,273,174,75,34],
  [1424,293,126,46,43],[1619,278,121,65,39],[1787,274,254,121,58],
  [58,530,194,102,78],[255,524,162,86,70],[383,528,133,54,56],
  [575,489,159,47,38],[777,475,160,38,30],[895,437,78,29,23],
  [1013,451,104,33,28],[1223,477,119,38,38],[1468,432,121,44,29],
  [1629,456,177,59,45],[1820,493,186,95,55],[1942,566,288,57,69],
  // Underside of the advancing gust front.
  [36,207,293,216,352],[333,214,251,147,338],[564,189,135,158,366],
  [690,207,244,108,345],[852,183,186,106,319],[1041,176,199,129,311],
  [1233,147,140,129,329],[1382,189,198,137,348],[1561,163,255,181,352],
  [1731,242,235,148,359],[1889,312,223,140,392],
  [6,364,186,128,323],[228,347,192,95,298],[465,338,192,67,288],
  [622,309,133,71,266],[972,255,219,49,241],[1294,282,191,51,241],
  [1575,321,141,69,264],[1701,358,189,75,293],
  [688,566,111,26,22],[825,598,49,15,13],[1180,539,129,21,27],
  [1529,563,86,24,20],[411,622,122,18,27],[1702,615,139,21,32],
];

// A small relief map is enough for broad self-shadow. New lobes occlude
// their neighbours at different heights. The light samples this once when
// the worker lays in the clouds, never during animation.
function relief(rain:boolean) {
  const h=new Float32Array(width*horizon);
  const dice=randomStream(rain?4148:2382);
  function volume(cx:number,cy:number,rx:number,ry:number,z:number,order:number) {
    const l=Math.max(0,Math.floor(cx-rx)), r=Math.min(width-1,Math.ceil(cx+rx));
    const top=Math.max(0,Math.floor(cy-ry)), bot=Math.min(horizon-1,Math.ceil(cy+ry));
    const amp=Math.min(rx,ry)*.87+Math.max(rx,ry)*.11;
    for(let y=top;y<=bot;y++) {
      const a=1-((y-cy)/ry)**2;
      for(let x=l,k=y*width+l;x<=r;x++,k++) {
        const d=a-((x-cx)/rx)**2;
        if(d>0)h[k]=Math.max(h[k],z+amp*Math.sqrt(d));
      }
    }
    if(order===0 || ry<7) return;
    const n=order===2?19:7;
    for(let j=0;j<n;j++){
      const a=tau*(j+dice())/n;
      const p=.53+.59*dice();
      const w=.09+.29*dice();
      const size=Math.min(ry*w,rx*w);
      const x=rx*p*Math.cos(a);
      const y=ry*p*Math.sin(a);
      volume(cx+x,cy+y,rx*w,Math.min(ry*.54,size*(.76+dice()*.53)),
        z+amp*(Math.sqrt(Math.max(0,1-p*p))-.12+dice()*.19),order-1);
    }
  }
  for(const [x,y,w,v,z] of rain?rainWall:afterglow)volume(x,y,w,v,z,2);
  return (x:number,y:number)=>h[Math.min(horizon-1,Math.max(0,y|0))*width+Math.min(width-1,Math.max(0,x|0))];
}

const ember=[
  [36,27,73],[51,39,90],[90,55,109],[140,61,103],[194,74,88],
  [238,96,79],[255,139,76],[255,197,101],[255,239,160],
];
const thunder=[
  [8,14,32],[17,24,46],[26,37,61],[36,49,77],[55,70,93],
  [72,89,108],[99,118,139],[142,164,177],[186,202,209],
];

function billows(b:Kit,rain:boolean) {
  const {ctx}=b;
  const w=ctx.canvas.width,h=Math.ceil(ctx.canvas.height*horizon/height);
  const reliefAt=relief(rain),noise=pigment(200121);
  const scaleX=width/w,scaleY=horizon/h;
  const image=ctx.getImageData(0,0,w,h);
  const color=image.data;
  const palette=rain?thunder:ember;
  for(let j=0,k=0;j<h;j++) {
    const y=j*scaleY;
    const low=ease(482,704,y);
    const depth=1-.62*low;
    for(let i=0;i<w;i++,k+=4) {
      const x=i*scaleX;
      const u=x*.0093;
      const v=(y+(x-west)*(rain ? .083 : -.21))*.017;
      const flow=noise(u*.48,v*.54);
      const rise=noise(u+21+flow*.39,v*.93);
      const curl=noise(u*1.7+.69*rise,v*1.44+flow*.61);
      const up=noise(u*2.6+flow+.51*curl,v*2.53-.61*rise);
      const wisp=noise(u*4.61+rise*1.7,v*5.27+.85*up);
      const fine=noise(u*11.18+up*1.63,v*11.3+wisp*1.16);
      const hairs=noise(.23*x+2.1*fine,.59*y+.25*x+1.11*wisp);
      const px=x+depth*(12*flow+14*curl+5.6*up+3*wisp+1.6*fine+1.1*hairs);
      const py=y+depth*(23*rise+9*up+4.6*wisp+2.3*fine+1.2*hairs);
      const z=reliefAt(px,py);
      if(z<1){
        if(rain){
          // A narrow, ragged hole just behind the lip of the squall.
          const air=(.54*rise+.28*curl+.19*up+.13*wisp);
          const glow=1/(1+((x-1228)/384)**2+((y+air*61-333)/81)**2);
          color[k]+=glow*(33+19*air);color[k+1]+=glow*(49+14*air);
          color[k+2]+=glow*(61+13*air);
        }else if(y<590){
          // Shafts disappear into the clear air before reaching the disc.
          // Their edges are softened by the width of the light source.
          const u=(x-west)/(655-y);
          const gaps=.51*noise(2.1*u,69)+.38*noise(u*7.45,33)+.17*noise(u*24,43);
          const fog=(1-ease(1,2.18,Math.abs(u)))*(1-ease(297,590,y));
          const beam=fog*(6+21*gaps+1.24*hairs);
          color[k]+=beam;color[k+1]+=beam*.86;color[k+2]+=beam*.59;
        }
        continue;
      }
      const lightX=west-px,lightY=(rain?776:655)-py;
      const dist=Math.hypot(lightX,lightY)+.1;
      const a=lightX/dist,d=lightY/dist;
      const sun=1/(1+dist*.0028);
      const lip=reliefAt(px+4*a,py+4*d);
      const side=reliefAt(px-4*a,py-4*d);
      const turn=unit(.45+.042*(side-lip));
      const open=1-unit((reliefAt(px+43*a,py+43*d)-z+12)/52);
      const outer=1-unit(reliefAt(px+16*a,py+16*d)*.06);
      const knot=(.081*up+.097*curl+.11*wisp+.063*fine+.039*hairs);
      const face=unit(.85*turn+.39*open-.28+knot);
      const reliefLight=.34*face+.13*ease(.51,.58,face)+.21*outer+.047*open;
      const reflected=.051*(1-turn)+.054*flow+.015*rise+.023*knot;
      let light=rain ? .25+reliefLight*.61+reflected-.17*unit(z/428)+.13*low :
        .09+.26*sun+reliefLight+reflected+.24*low-.061*unit(z/250);
      if(!lip)light+=rain ? .115 : .144;
      const vL=Math.min(7.999,unit(light)*8), index=vL|0, t=vL-index;
      const c=palette[index],e=palette[index+1];
      const chalk=4*up+6*wisp+8*fine+5*hairs;
      const air=(rain ? .34 : .28)*(1-unit((z-14)/124))+.22*low;
      for(let m=0;m<3;m++) {
        const ink=c[m]+(e[m]-c[m])*t+chalk;
        color[k+m]=ink+(color[k+m]-ink)*air;
      }
    }
  }
  ctx.putImageData(image,0,0);
}

function veils(b:Kit) {
  const {ctx,rand,wash,fill}=b;
  for(const [x,y,w,d] of [[-145,401,674,.69],[381,491,361,.47],[690,426,224,.12],
    [1034,411,307,.15],[1289,399,198,.04],[1605,352,666,.66]]) {
    ctx.save();ctx.globalAlpha=d;
    const band=wash(x,y,x-105,752,'#101b3400','#36476576','#7e93a57a','#adbfcc72');
    const shadow=wash(x,y,x-105,752,'#1c284400','#1e2c4991','#36426295','#525f7d40');
    for(let j=0;j<286;j++) {
      const u=rand(),px=x+u*w,py=y+rand()*130;
      const span=1+rand()**2*61;
      const dx=-(748-py)*(.32+.16*rand());
      ctx.globalAlpha=d*(.16+rand()*.5)*Math.sin(Math.PI*u);
      fill([px,py,px+span,py-18,px+span+dx,750,px+dx,752],
        j%3?band:shadow);
    }
    ctx.restore();
  }
}

function streaks(b:Kit) {
  const {rand,fill,line}=b;
  for(const [x,y,size,tilt] of [
    [269,554,492,.086],[423,528,714,.116],[815,487,196,.176],
    [647,624,370,.023],[919,645,291,.022],[1394,601,327,-.036],[1513,648,435,.011],
    [1570,573,202,-.161],[1360,512,383,-.26],[765,347,239,-.46],
    [344,271,891,-.385],[619,275,857,-.321],[1425,309,705,-.26],
  ]) {
    for(let j=0;j<28;j++) {
      const u=rand();
      const length=size*(.018+.25*rand());
      const z=j<3?1.45:.24+rand()**2*.87;
      const px=x+u*(size-length),py=y+u*(size-length)*tilt+rand()*16-8;
      const dy=length*tilt;
      const edge=[px,py,px+.38*length,py+.38*dy-z,px+.73*length,py+.73*dy+z,px+length,py+dy];
      const ink=y>420?'#ffd9977c':'#fab6844f';
      if(j%5)fill([...edge,px+length*.47,py+dy*.45-3*z,px+length*.21,py+.21*dy+z],ink);
      else line(edge,ink,.74+z);
    }
  }
}

export function heavens(b:Kit,weather:Weather) {
  const {ctx,rect,wash,rand,dab}=b;
  const rain=weather==='rain',dusk=weather==='dusk';
  if(!dusk&&!rain) {
    rect(0,0,width,horizon,wash(0,0,125,horizon,'#0647a4','#095abb','#2b84ca','#84b8dd'));
    ctx.save();ctx.scale(width/1586,1.014);paintClouds(ctx);ctx.restore();
    for(let k=0;k<1800;k++) {
      const x=rand()*width,y=rand()*horizon;
      dab(x,y,2+rand()*6,1+rand()*3,k%2?'#deebff1c':'#131f7c0f',-2);
    }
    glow(ctx,1210,691,758,'#ffedc2',.22,.21);
    return;
  }
  rect(0,0,width,horizon+2,rain?
    wash(0,0,0,horizon,'#11182c','#25344f','#43566f','#62718a','#8795ad','#a7a1a8'):
    wash(0,0,0,horizon,'#282461','#573875','#99446f','#dd5565','#ff885c','#ffc977'));
  if(dusk) {
    glow(ctx,west,642,882,'#ff8549',.78,.91);
    glow(ctx,west,672,426,'#ffe487',.93,.59);
  }else {
    glow(ctx,1159,683,548,'#efd2b7',.55,.41);
  }
  billows(b,rain);
  if(rain)veils(b);
  else streaks(b);
  glow(ctx,west,685,dusk?551:643,dusk?'#ffc475':'#acc7da',dusk ? .42 : .19,.32);
}
