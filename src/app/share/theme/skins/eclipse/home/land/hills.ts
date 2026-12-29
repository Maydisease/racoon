import {Brush,crop} from '../../../../scenery/paint';
import {cut,path,Plate} from '../../citadel/plate';
import {Stone} from '../../citadel/masonry';
import {viaduct} from '../../airway/basalt';
import {haze} from '../../valley/air';

function divide(p:Plate,points:number[],rough:number):number[]{
  const out=points.slice(0,2);
  for(let i=2;i<points.length;i+=2){
    const x=points[i-2],y=points[i-1],u=points[i],v=points[i+1];
    const f=p.rnd(.3,.7);
    out.push(x+(u-x)*f,y+(v-y)*f+(u-x)*p.rnd(-rough,rough),u,v);
  }
  return out;
}

function massif(p:Plate,line:number[],s:Stone,depth:number):void{
  let crest=line;
  for(let i=0;i<5;i++)crest=divide(p,crest,.129+.04*i);
  const w=crest[crest.length-2]-crest[0];
  const bottom=912+depth*94;
  const top=Math.min(...crest.filter((_,i)=>i%2));
  const mountain=path([...crest,crest[crest.length-2],bottom,crest[0],bottom]);
  p.fill(mountain,p.wash(top,bottom,s.wall,s.side,s.lit+'69',s.edge+'00'));
  const c=p.c;
  c.save();
  c.clip(mountain);
  const snow=new Path2D(),veins=new Path2D(),light=new Path2D(),rock=new Path2D();
  for(let i=2;i<crest.length;i+=2){
    const x=crest[i-2],y=crest[i-1],u=crest[i],v=crest[i+1],wide=u-x;
    const d=p.rnd(8,139)*depth;
    const k=p.rnd(-.86,.15);
    const a=p.rnd(.12,.59);
    const face=(v<y&&p.rnd()<.85)?snow:rock;
    face.moveTo(x,y);
    face.lineTo(u,v);
    face.lineTo(u+k*d*a,v+a*d);
    face.lineTo(x+d*k+(wide+6)*p.rnd(-.5,.5),v+d);
    face.lineTo(x+(d*k-1)*a-5,y+d*a);
    if(v<y&&p.rnd()>.27){
      cut(light,x,y,u,v);
      cut(light,u,v,u-3+d*k*.19,v+d*.19);
    }
    for(let j=0;j<wide*.96;j++){
      const t=p.rnd(.02,.87);
      const px=x+p.rnd(0,wide)+d*k*t,py=y+d*t;
      const h=p.rnd(2,23);
      cut(p.rnd()>.73?light:veins,px,py,px+h*k,py+h);
    }
  }
  p.fill(snow,s.lit+'9c');
  p.fill(rock,s.side+'82');
  p.line(veins,s.ink+'67',.71);
  p.line(light,s.edge+'a6',.67);
  p.fill(mountain,p.wash(top,bottom,s.lit+'00',s.lit+'3b',s.lit+'ad',s.side+'90'));
  for(let i=0;i<40;i++){
    const a=p.rnd(crest[0],crest[0]+w),b=p.rnd(top,bottom);
    haze(p,a,b,p.rnd(35,194),p.rnd(1,11),s.edge+'30',p.rnd(-5,5));
  }
  c.restore();
  p.line(crest,s.lit,.68);
}

/** The towns behind the main bridge are tiny enough that an individual
 * roof line, its chimney and two adjacent lit windows describe a building. */
function farWard(p:Plate,profile:number[],s:Stone,d:number):void{
  const edge=divide(p,divide(p,divide(p,profile,.11),.19),.21);
  const left=edge[0],right=edge[edge.length-2];
  const bottom=1027;
  const top=Math.min(...edge.filter((_,i)=>i%2));
  const wall=path([...edge,right+14,bottom,left-7,bottom]);
  p.fill(wall,p.wash(top,bottom,s.side,s.wall,s.lit+'92',s.edge+'16'));
  const walls=new Path2D(),windows=new Path2D(),illumination=new Path2D();
  const roofs=new Path2D(),ribs=new Path2D(),ridge=new Path2D();
  for(let i=2;i<edge.length;i+=2){
    const x=edge[i-2],y=edge[i-1],u=edge[i],v=edge[i+1];
    for(let a=x;a<u;a+=p.rnd(1.1,3.3)*d){
      const b=y+(a-x)*(v-y)/(u-x),w=p.rnd(1.6,5.6)*d;
      const size=p.rnd()<.09?2.79:1;
      const h=p.rnd(2.1,12.6)*size*d,t=b-h;
      walls.rect(a-w*.5,t,w,h+1.77);
      cut(ridge,a-.1,t,a+w*.45,t+.31);
      roofs.moveTo(a-w*.6,t+.1);
      roofs.lineTo(a,t-h*p.rnd(.24,.91));
      roofs.lineTo(a+w*.61,t+.1);
      cut(ribs,a+w*.43,b,a+w*.33,b+p.rnd(8,63)*d);
      if(size>2)cut(illumination,a-w*.4,t,a-w*.4,b+3);
      for(let n=0;n<5;n++){
        const z=p.rnd(t,b+h*2.2);
        const f=p.rnd()<.4?windows:illumination;
        cut(f,a,z,a+w*p.rnd(.13,.61),z-.23);
      }
    }
  }
  p.fill(walls,s.wall);
  p.fill(roofs,s.side);
  p.line(ribs,s.ink+'85',.93*d);
  p.line(ridge,s.lit,.79);
  p.line(windows,s.ink,.94);
  p.line(illumination,s.edge+'b7',.63);
  haze(p,(right+left)*.5,top+116,(right-left)*.83,94,s.lit+'72',-9);
}

const ridge:Stone={ink:'#a65d74',side:'#c07982',wall:'#df8f83',lit:'#f3a78d',edge:'#ffdfa0'};
const mid:Stone={ink:'#704866',side:'#875875',wall:'#af7285',lit:'#dc8c83',edge:'#ffc590'};
const deep:Stone={ink:'#5e3c5a',side:'#6f445f',wall:'#8f5873',lit:'#c17d85',edge:'#ffc582'};
const village:Stone={ink:'#4a3250',side:'#613f5b',wall:'#764764',lit:'#af6a70',edge:'#ffca8e'};

function driftLine(p:Plate,x:number,y:number,w:number,h:number,tilt:number):void{
  const cloud=new Path2D(),broken=new Path2D();
  for(let i=0;i<1398;i++){
    const d=p.rnd(-.5,.5)+p.rnd(-.5,.5);
    const u=x+d*w;
    const v=y+(p.rnd(-.5,.5)+p.rnd(-.5,.5)+.19*Math.sin(d*12.6))*h+tilt*d;
    const n=p.rnd(2.6,43)*(1-.69*Math.abs(d));
    const stroke=i%9?cloud:broken;
    const b=h*.24*p.rnd(.1,.68);
    stroke.moveTo(u-n,v);
    stroke.bezierCurveTo(u-n*.29,v+b,u+n*.18,v-b,u+n,v+.11);
    stroke.quadraticCurveTo(u,v+b*.69,u-n,v);
  }
  p.fill(cloud,'#ffcd9024');
  p.fill(broken,'#ffdc9833');
}

function highlands(c:Brush):void{
  const p=new Plate(c,896122);
  c.lineJoin='round';
  massif(p,[-594,462,-393,482,-221,519,-34,529,158,549,209,562,314,565,406,601,
    524,585,591,598,662,564,715,571,763,547,845,571,943,518,976,540,1084,498,
    1196,507,1307,483,1478,497,1553,431,1611,449,1701,419,1782,475,1943,341,2184,369],ridge,.64);
  haze(p,607,647,853,37,'#ffd08b6a',-24);
  massif(p,[-568,513,-432,522,-212,549,-16,507,78,508,229,571,387,604,
    514,617,631,628,733,599,783,605,849,565,917,587,1036,531,1153,552,
    1222,507,1267,513,1352,500,1506,520,1666,485,1762,410,1799,501,1968,462,2188,441],mid,.84);
  haze(p,1404,563,401,31,'#f2987ea5',-54);
  haze(p,437,611,439,16,'#ffd59d49',28);
  driftLine(p,417,606,418,19,24);
  viaduct(p,{a:603,b:1167,y:631,end:577,spans:21,taper:-.31,bed:876,piers:.2,stone:mid});
  viaduct(p,{a:976,b:1837,y:609,end:529,spans:23,taper:.39,bed:836,piers:.22,stone:mid});
  farWard(p,[584,687,671,657,737,652,791,681,834,704,873,682,895,629,929,621,
    969,577,1043,590,1105,568,1200,607,1291,536,1363,534,1471,580,1541,569,1632,599],deep,.87);
  haze(p,1357,595,753,32,'#ffad829c',-23);
  viaduct(p,{a:-398,b:725,y:570,end:684,spans:25,taper:.49,bed:944,piers:.16,stone:deep});
  farWard(p,[-562,618,-356,557,-89,587,41,596,145,573,193,599,220,648,243,666,326,627,
    369,611,415,646,442,653,485,713,551,731],deep,.91);
  haze(p,386,674,741,31,'#ffab7f8d',44);
  driftLine(p,485,651,441,15,4);
  farWard(p,[252,801,324,771,359,712,421,695,493,721,555,705,624,687,694,668,742,718,
    791,738,874,712,943,726,1028,693,1163,671,1291,657,1549,678],village,.82);
  haze(p,686,722,588,26,'#e49e8f79',27);
  driftLine(p,625,715,345,22,-51);
  viaduct(p,{a:364,b:1222,y:746,end:873,spans:15,taper:-.42,bed:1120,piers:.18,stone:village});
  farWard(p,[-568,787,-224,718,-76,664,55,727,132,769,213,791,276,758,362,721,415,737,479,797],village,1.24);
  farWard(p,[432,903,580,836,606,812,642,789,689,815,749,843,830,852,948,911,1038,891,
    1273,849,1401,776,1492,759,1687,709,1883,739,2180,639],village,1.14);
  haze(p,527,816,844,67,'#ea999951',7);
  driftLine(p,578,822,374,28,-17);
  // Close the silhouette at the edges, so a large pan reveals more cloud.
  c.globalCompositeOperation='destination-in';
  const g=c.createLinearGradient(-562,0,2180,0);
  for(const [a,col] of [[0,'#fff0'],[.064,'#fff'],[.907,'#fff'],[1,'#fff0']] as const)g.addColorStop(a,col);
  c.fillStyle=g;
  c.fillRect(-620,293,2903,896);
  c.fillStyle=p.wash(775,1097,'#fff','#fffd','#fff8','#fff0');
  c.fillRect(-620,293,2903,896);
}

export const ranges=crop(highlands,[-615,310,2851,823],.89);

