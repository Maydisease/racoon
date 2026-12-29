import {Brush,Kit,ReelFrame,kit,mix,unit} from './art';
import {TrainPose,railProject} from './train';
import {crop} from '../../../scenery/paint';
import {perspective} from './projection';

const ink='#272539',deep='#1d2337';
const span=768;
const atlasWidth=1120,atlasHeight=806;

// Rust grows from punched rivets, runs downhill and stains the lower flange.
function truss(b:Kit,rain:boolean) {
  const {ctx,rect,fill,line,oval,wash,mask,rand,stipple}=b;
  const light=rain?'#a4c3d7':'#ffdfb0',shade=rain?'#2a3755':'#35405b';
  const face=rain?'#46607c':'#98b9bd',rim=rain?'#759ab7':'#cdd8c8';
  const rust=rain?'#542e38':'#9f4a2a',oxide=rain?'#8a5246':'#e67d42';
  function stain(x:number,y:number,w:number,h:number,n:number) {
    for(let i=0;i<n;i++){
      const a=x+rand()*w,d=y+rand()*h*.63,u=1.1+rand()*8;
      const len=Math.min(y+h-d,(.3+rand()*.68)*h*.53);
      fill([a,d,a+u*.54,d-1,a+u,d+2,a+u*.74,d+len*.78,a+u*.48,d+len,
        a+u*.37,d+len*.33,a+u*.19,d+len*.7],i%3?rust+'a8':oxide+'b5');
      stipple(a-2,d-3,u+3,len*.61,14,rust+'db',1.73,.78);
      line([a,d+3,a+.41*u,d+len*.69],i%2?oxide+'9d':shade+'ae',.85);
    }
  }
  function girder(x:number,y:number,u:number,v:number,w:number,muted=false) {
    const length=Math.hypot(u-x,v-y);
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(v-y,u-x));
    rect(0,-w*.5,length,w,muted?shade:face,ink,2);
    rect(0,-w*.46,length,w*.23,muted?deep:shade);
    rect(0,w*.28,length,w*.16,muted?ink:rim);
    line([0,-w*.54,length,-w*.54],muted?face:light,1.72);
    line([0,w*.5,length,w*.5],deep,2.02);
    for(let i=7;i<length;i+=14) {
      oval(i,w*.17,1.58,1.82,ink);
      oval(i-.56,w*.17-.9,1.13,.87,muted?face:light);
    }
    stain(2,-w*.4,length-11,w*.7,length/11);
    stipple(0,-w*.44,length,w*.79,length*2,'#191f4066',1.8,.54);
    ctx.restore();
  }
  // The dark truss is across the track on the far side of the bridge.
  girder(91,45,63,646,33,true);
  girder(204,56,220,630,34,true);
  girder(76,175,216,416,23,true);
  girder(79,398,202,162,21,true);
  girder(79,403,220,609,20,true);
  girder(81,586,214,387,23,true);
  girder(88,164,212,162,25,true);
  girder(73,392,214,395,21,true);
  girder(114,128,513,463,23,true);
  girder(537,136,127,439,20,true);
  girder(519,126,568,674,32,true);
  girder(210,128,481,122,29,true);
  // Near legs splay to meet the concrete footing.
  girder(375,62,313,672,36);
  girder(414,54,474,667,38);
  girder(315,596,451,297,27);
  girder(456,609,351,324,27);
  girder(350,312,437,183,25);
  girder(375,171,453,324,21);
  girder(345,324,447,323,21);
  girder(317,599,469,598,30);
  for (const [x,y] of [[378,189],[346,322],[442,322],[320,591],[461,591]]){
    fill([x-16,y-19,x+14,y-21,x+18,y+9,x+9,y+23,x-14,y+18],shade,deep,1.4);
    for(let i=0;i<2;i++)for(let j=0;j<3;j++){
      oval(x-9+18*i,y-12+11*j,2.7,2.6,ink);
      oval(x-10+18*i,y-13+11*j,1.5,1.6,light);
    }
  }
  fill([260,634,307,618,481,618,530,644,547,706,244,706],
    wash(249,635,524,691,shade,face,rim,shade),ink,2.43);
  rect(249,649,286,12,shade,ink,1.76);
  line([247,647,535,647],light,3.22);
  stain(258,649,272,58,66);
  stipple(262,623,263,77,2082,deep+'63',2.21);
  const back='M-1 39H770V121H650L567 136Q478 167 432 283H358Q317 171 226 142L124 121H-1Z';
  fill(back,shade,deep,2.4);
  mask(back,()=>{
    for(let j=0;j<12;j++){
      const x=67*j;
      rect(x,95,56,192,face,ink,1.8);
      line([x,108,x,236],light,2.41);
      stain(x,119,55,112,13);
    }
  });
  line('M0 122H127L223 139Q323 174 358 287H433Q472 168 569 137L655 121H769',deep,13.47);
  line('M0 118H127L223 135Q323 170 358 283H433Q472 164 569 133L655 117H769',rim,5.81);
  rect(-1,23,771,88,wash(0,21,0,114,shade,face,rim,face),ink,2.41);
  stain(0,28,768,77,172);stain(2,67,769,42,104);
  stipple(0,22,768,89,7749,'#211d3a55',1.99,.14);
  stipple(0,31,768,72,5368,light+'87',1.61,.7);
  for(let i=0;i<7;i++){
    const x=i*128;
    rect(x-8,25,16,85,face,ink,1.86);
    rect(x-3,26,8,82,rim,shade,1.09);
    line([x-5,26,x-5,109],light,1.76);
    for(let k=0;k<6;k++){
      oval(x+1,34+k*13,2.21,2.54,ink);
      oval(x,33+k*13,1.67,1.57,light);
    }
  }
  for(let i=0;i<64;i++) {
    const x=i*12+6;
    for(const y of [34,102]){
      oval(x,y,1.96,2.13,deep);
      oval(x-.43,y-.64,1.35,1.76,light);
    }
  }
  rect(-1,17,770,11,shade,deep,1.7);
  rect(-1,109,770,10,shade,deep,1.71);
  line([0,17,768,17],light,3.2);
  line([0,111,768,111],rim,2.76);
  for(let j=0;j<12;j++){
    const x=64*j+6;
    rect(x,7,49,12,'#684237',ink,1.23);
    line([x,9,x+48,9],oxide,2.2);
    line([x+13,12,x+40,13],ink,1.13);
  }
  rect(-1,0,770,7,shade,deep,1.62);
  line([0,0,768,0],light,2.82);
}

function pole(b:Kit,rain:boolean) {
  const {fill,rect,line,oval,stipple,wash}=b;
  const light=rain?'#89a4bf':'#ebc792',rust=rain?'#533544':'#953926';
  fill('M-14 39L-8-569 8-569 16 40Z',wash(-12,0,16,0,light,rust,'#633a35',deep),ink,2.47);
  line('M-8-558L-13 36',light,2.21);
  for(let j=0;j<12;j++){
    const y=-499+j*44;
    line([-6,y,2,y+4,7,y+18],ink,1.51);
    stipple(-9,y,17,34,17,deep+'88',2.43,1.37);
    if(j%3===1)rect(-14,y,28,8,'#384152',ink,1.65);
  }
  rect(-22,-22,44,71,'#44353a',ink,2.12);
  for(let i=0;i<3;i++)rect(-25,-18+i*25,50,10,'#746261',deep,1.62);
  line([-76,-494,177,-494],deep,10.5);
  line([-73,-498,174,-498],light,1.93);
  line([-2,-544,162,-495],deep,2.43);
  line([0,-407,108,-493],deep,5.8);
  line([-2,-551,156,-500],light,1.21);
  line([134,-492,134,-478,146,-478],ink,4.9);
  for(const [x,y] of [[-51,-500],[-23,-500],[156,-500],[0,-565]]){
    rect(x-4,y-23,9,25,deep,ink,1.58);
    for(let i=0;i<3;i++){
      oval(x,y-9-i*5.8,10,3.7,'#536078',deep,1.61);
      line([x-7,y-10-i*5.8,x+4,y-11-i*5.8],light,1.33);
    }
  }
}

function bridgePaint(ctx:Brush,rain:boolean) {
  const b=kit(ctx,21656);
  ctx.save();ctx.translate(9,14);truss(b,rain);ctx.restore();
  ctx.save();ctx.translate(912,629);pole(b,rain);ctx.restore();
}
export const crossing=crop(ctx=>bridgePaint(ctx,false),[0,0,atlasWidth,atlasHeight],1.12);
export const downpour=crop(ctx=>bridgePaint(ctx,true),[0,0,atlasWidth,atlasHeight],1.1);

export interface Deck {
  layer?:number;
  rain?:boolean;
  /** Visible limits in projected track coordinates, including a collapsed span. */
  from?:number;
  to?:number;
  bars?:boolean;
  poles?:boolean;
  wire?:boolean;
  /** A rail can end at a snapped contact cable. */
  sag?:number;
}

/** Paint a single released span about either hinge. Local origin at left rail. */
export function fragment(ctx:Brush,f:ReelFrame,index:number,start=0,length=span) {
  const img=f.layers[index],dx=img.width/atlasWidth,dy=img.height/atlasHeight;
  ctx.drawImage(img,(9+start)*dx,11*dy,length*dx,712*dy,0,-3,length,712);
}

function visible(track:TrainPose,deck:Deck) {
  const s=Math.sin(track.yaw??0),c=Math.cos(track.yaw??0),focus=track.lens??1280;
  function along(x:number) {
    const delta=x-track.x;
    if(c+delta*s/focus<.0001)return -38550;
    return 1040+delta/(track.size*(c+delta*s/focus));
  }
  const from=Math.max(deck.from??-38550,along(-124));
  const to=Math.min(deck.to??1e9,along(1734));
  return {from,to};
}

type Projection=ReturnType<typeof railProject>;
function beam(ctx:Brush,at:Projection,from:number,to:number,drop:number,depth:number,
              thickness:number,pigment:string) {
  const a=at(from,drop,depth),b=at(to,drop,depth);
  const v0=.5*thickness*a.size,v1=.5*thickness*b.size;
  ctx.fillStyle=pigment;
  ctx.beginPath();ctx.moveTo(a.x,a.y-v0);ctx.lineTo(b.x,b.y-v1);
  ctx.lineTo(b.x,b.y+v1);ctx.lineTo(a.x,a.y+v0);ctx.fill();
}

export function railing(ctx:Brush,track:TrainPose,deck:Deck={}) {
  const {from,to}=visible(track,deck);
  if(to<=from||deck.bars===false)return;
  const {line}=kit(ctx);
  const at=railProject(track),start=-(track.travel??0);
  const pale=deck.rain?'#94b1c3':'#f5cd95';
  const spacing=112*Math.max(1,Math.ceil(.076/track.size));
  for(let x=start+spacing*Math.ceil((from-start)/spacing);x<=to;x+=spacing) {
    const a=at(x,-83,-21),b=at(x,24,-21);
    if(a.size<.034)continue;
    line([a.x,a.y,b.x,b.y],deep,a.size*6.38);
    line([a.x-a.size,a.y,b.x-a.size,b.y],pale,a.size*2.15);
  }
  for(const h of [-82,-46]){
    beam(ctx,at,from,to,h,-21,6.42,deep);
    beam(ctx,at,from,to,h-2.12,-21,2.82,pale);
  }
}

export function wire(ctx:Brush,track:TrainPose,deck:Deck={}) {
  if(deck.wire===false) return;
  const {from,to}=visible(track,deck);
  if(to<=from)return;
  const at=railProject(track);
  const pale=deck.rain?'#a6cadc':'#ffe4b4';
  const {line}=kit(ctx);
  if((deck.sag??0)>0) {
    const fixed=Math.max(from,to-863),extra=deck.sag!;
    beam(ctx,at,from,fixed,-478,0,4.16,ink);
    const a=at(fixed,-478),p=at(to,-478+extra);
    const path=new Path2D();
    path.moveTo(a.x,a.y);
    path.bezierCurveTo(mix(a.x,p.x,.6),a.y,mix(a.x,p.x,.91),p.y-extra*track.size*.7,p.x,p.y);
    line(path,ink,Math.max(.84,p.size*3.6));
  } else {
    beam(ctx,at,from,to,-478,0,4.16,ink);
    beam(ctx,at,from,to,-480,0,1.24,pale);
  }
  const spacing=span*2,start=-(track.travel??0);
  for(let x=start+spacing*Math.floor((from-start)/spacing);x<=to;x+=spacing){
    const end=Math.min(x+spacing,to);
    const a=at(x,-546),b=at(end,-546);
    if(a.size<.05||b.size<=0||b.size>9) continue;
    const path=new Path2D();path.moveTo(a.x,a.y);
    path.quadraticCurveTo((a.x+b.x)*.5,(a.y+b.y)*.5+(a.size+b.size)*46,b.x,b.y);
    line(path,ink,(a.size+b.size)*1.06);
    for(let i=1;i<6;i++) {
      const u=i/6,ss=mix(a.size,b.size,u),px=mix(a.x,b.x,u);
      const py=mix(a.y,b.y,u)+u*(1-u)*(a.size+b.size)*92;
      line([px,py,px,mix(a.y,b.y,u)+ss*68],ink,ss*1.37);
    }
  }
}

export function bridge(ctx:Brush,f:ReelFrame,track:TrainPose,deck:Deck={}) {
  const {layer=2,rain=false,poles=true}=deck;
  const img=f.layers[layer],dx=img.width/atlasWidth,dy=img.height/atlasHeight;
  const at=railProject(track),start=-(track.travel??0);
  const {from,to}=visible(track,deck);
  if(to<=from)return;
  const {fill,line}=kit(ctx);
  const near=at(from),far=at(to),left=at(from,0,266),right=at(to,0,266);
  const pale=rain?'#97b5cb':'#ffd99c';
  fill([near.x,near.y,far.x,far.y,right.x,right.y,left.x,left.y],rain?'#252037':'#6f4e42');
  beam(ctx,at,from,to,0,244,12,ink);
  beam(ctx,at,from,to,-6,244,2.23,pale);
  const first=start+span*Math.floor((from-start)/span);
  const projection=perspective(ctx,f,img,track.yaw);
  if(projection) {
    // One continuous deck behind all sleepers, footings and power lines.
    for(let x=first;x<to;x+=span) {
      const u=Math.max(x,from),v=Math.min(x+span,to),a=at(u),b=at(v);
      if(b.x-a.x<.5||b.size<.039) continue;
      projection.strip(a,b,-3,712,(9+u-x)/atlasWidth,11/atlasHeight,(v-u)/atlasWidth,712/atlasHeight);
    }
    projection.flush(ctx);
  }
  for(let x=first;x<to;x+=span) {
    const u=Math.max(x,from),v=Math.min(x+span,to);
    const a=at(u),b=at(v);
    if(b.x-a.x<.5) continue;
    if(b.size<.039) {
      line([a.x,a.y,b.x,b.y],ink,3.8);
      continue;
    }
    const segments=projection?0:Math.max(1,Math.min(104,Math.ceil(Math.abs(b.size-a.size)*290)));
    const step=(v-u)/Math.max(1,segments);
    for(let j=0;j<segments;j++) {
      const pos=u+j*step,z=at(pos),w=at(pos+step);
      const offset=pos-x;
      // A subpixel bleed prevents hairline gaps at sub-pixel scales.
      const over=Math.min(5,1.17/Math.max(.034,(w.x-z.x)/step));
      ctx.save();
      const focus=Math.min(264,Math.max(37,(993-z.y)*.5/z.size));
      const rise=(w.size-z.size)*focus;
      ctx.transform((w.x-z.x)/step,(w.y-z.y+rise)/step,0,(z.size+w.size)*.5,z.x,z.y-rise*.5);
      ctx.drawImage(img,(9+offset)*dx,11*dy,(step+over)*dx,712*dy,
        0,-3,step+over,712);
      ctx.restore();
    }
    for(let j=0;j<12;j++){
      const z=x+64*j+3;
      if(z<from||z+48>to)continue;
      const a=at(z,4),b=at(z+47,4),c=at(z+47,4,240),d=at(z,4,240);
      if(a.size<.115)continue;
      fill([a.x,a.y,b.x,b.y,c.x,c.y,d.x,d.y],
        j%2===0?(rain?'#443442':'#b68460'):(rain?'#352a3d':'#936346'),ink,Math.min(2,a.size*1.8));
      line([a.x,a.y,d.x,d.y],pale,Math.min(2,a.size*1.17));
    }
    if((b.size-a.size)>.01||a.size<.59) {
      const foot=at(x+391,703);
      if(foot.y<1003&&foot.x>-120&&foot.x<1706) {
        const n=Math.ceil(21*unit(foot.size*2)),t=f.time;
        for(let j=0;j<n;j++) {
          const xx=foot.x+Math.sin(j*15.367+.77*t)*169*foot.size;
          const yy=foot.y+(7*Math.sin(j*33.28+2.2*t)-3)*foot.size;
          line([xx,yy,xx+foot.size*37,yy-2*foot.size],j%3?'#fff2da':'#acc7d9',foot.size*3.65+.37);
        }
      }
    }
    if(poles&&x>=from&&Math.round((x-start)/span)%2===0) {
      ctx.save();ctx.translate(a.x,a.y);ctx.scale(a.size,a.size);
      ctx.drawImage(img,828*dx,25*dy,271*dx,664*dy,-84,-604,271,664);ctx.restore();
    }
  }
  beam(ctx,at,from,to,-1,29,7.1,ink);
  beam(ctx,at,from,to,-3,29,2.5,pale);
  beam(ctx,at,from,to,-2,209,7.1,ink);
  beam(ctx,at,from,to,-4,209,2.5,pale);
  beam(ctx,at,from,to,-.81,0,3.43,pale);
  wire(ctx,track,deck);
}
