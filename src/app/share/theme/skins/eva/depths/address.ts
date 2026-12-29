import {aim,blink,Point,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,reach} from '../tram/art';
import {portrait, readerArm} from '../post/portrait';
import {envelopeGrip} from '../post/grasp';
import {crop} from '../../../scenery/paint';
import {signal} from '../tram/cape';
import {swimmer} from '../tram/swimmer';
import {hand} from '../post/hands';
import {breath,shafts,silt,under} from './light';
import {bank} from './piers';
import {envelope} from './mail';
import {box,fronds} from './reef';
import {letter} from './dive';
import {lanterns} from './station';
import {stopped} from './dial';
import {door} from './doors';
import {project} from './masonry';
import {fish,stream} from './shoal';

const blue='#22476c',wax='#bc422f';

/** A message from the cape, hand-drawn on the back of the first
 * undelivered letter. One pair of hands is waving at an empty horizon. */
export const postcard=crop(c=>{
  const b=kit(c,1781);
  const {fill,oval,rect,line,wash,rand}=b;

  const contour='M-234-142L-166-149-142-146-29-152 38-149 228-152 235-67 232-14 237 64 233 145 158 149 117 147 52 153-54 149-229 152-236 87-230 53-235-5Z';
  fill(contour,wash(-99,-171,39,189,'#fff2cd','#fff4cc','#eddebc','#c29f81'),'#453c49',2.44);
  b.mask(contour,()=>{
    for(let i=0;i<281;i++){
      const px=rand()*468-231,py=rand()*311-161;
      b.dab(px,py,rand()*26+.1,rand()*1.94,i%3?'#ad7c571a':'#59645e15',-2);
    }
    const pen=(xy:number[],tint:string,w=2.33)=>{
      line(xy,tint,w);
      c.save();c.globalAlpha*=.61;
      for(let j=0;j<3;j++)line(xy.map(v=>v+(rand()-.5)*w*1.41),tint,w*.46);
      c.restore();
    };
    for(const y of [-134,132]) {
      for(let i=0;i<33;i++) {
        const x=-223+i*13.6;
        fill([x,y,x+8,y-7,x+16,y-7,x+7,y+1],i%2?wax:blue);
      }
    }
    for(const x of [-218,219]){
      for(let i=0;i<17;i++) {
        const y=-125+i*14.89;
        fill([x,y,x-6,y+8,x-6,y+16,x+1,y+6],i%2?wax:blue);
      }
    }
    // Wax-pencil waves and a row of windows. These relationships
    // reappear on the final headland.
    for(let j=0;j<6;j++) {
      const wave:number[]=[];
      const y=48+j*9;
      for(let i=0;i<26;i++)wave.push(-201+i*9.7,y+rand()*9);
      pen(wave,j%2?'#3689ab':'#5998ad',2.21);
    }
    pen([-205,99,-124,94,-81,84,-61,76,-31,77,46,47,92,47,128,24,202,41],blue,3.41);
    for(let i=0;i<33;i++){
      const x=rand()*199;
      pen([x,68+rand()*34,x-3,97,x+4,73],i%3?'#6f9761':'#477c62',3.21);
    }
    const lighthouse=[91,38,103,-72,146,-77,162,34];
    fill(lighthouse,'#fef4db');pen(lighthouse,blue,3.04);
    for(let i=0;i<6;i++){
      const y=-32+i*3.3;
      pen([101,y,149,y-2.8],wax,3.28);
    }
    pen([90,-74,160,-79],blue,5);
    const roof=[95,-91,121,-116,152,-97,96,-91];
    fill(roof,wax);pen(roof,blue,3.36);
    for(let j=0;j<5;j++) {
      pen([102+j*10,-91,103+j*10,-74],blue,2.88);
    }
    pen([120,-57,123,-51,121,-45,119,-54,123,-56],blue,3.24);
    pen([132,2,140,0,138,27,130,24,132,2],blue,3.03);
    const lodge=[30,51,30,17,59,-6,87,13,88,44];
    fill(lodge,'#f2bf73');pen(lodge,blue,2.62);
    pen([23,19,59,-11,97,14],wax,6);
    pen([52,43,55,25,63,25,65,43],blue,3.41);
    // The keeper drew herself in a yellow oilskin and a single braid.
    oval(-49,8,12,13,'#ffd384',blue,2.96);
    fill([-59,20,-48,17,-32,21,-27,41,-67,41],'#eda021',blue,2.24);
    pen([-55,42,-58,55,-65,61,-54,61],blue,3.76);
    pen([-38,40,-36,56,-42,61,-31,61],blue,3.77);
    pen([-60,21,-75,12,-79,-6,-76,-11],blue,3.71);
    pen([-38,22,-28,12,-22,-7,-19,-11],blue,3.46);
    pen([-62,8,-65,-1,-58,-7,-48,-8,-40,-5,-35,4,-28,0,-30,12,-21,9,-25,20,-14,15],blue,4.79);
    pen([-70,19,-51,13,-37,16],wax,3.57);
    pen([-55,8,-54,8,-54,9],blue,1.97);
    const plane=[-158,-81,-183,-51,-161,-58,-155,-34,-109,-71,-181,-51];
    fill(plane,'#fff4ce');pen(plane,blue,2.33);
    pen([-178,-52,-140,-65,-160,-58,-156,-43,-132,-55],wax,3.18);
    for(const [x,y] of [[-42,-76],[-11,-75],[21,-78]]){
      pen([x,y,x+11,y-2],wax,4.13);
    }
    pen([28,-81,67,-84],wax,4.18);
    rect(-231,-150,442,293,wash(-204,129,168,51,'#36647719','#ffecad07','#1e6a7a19'));
    b.stipple(-219,-134,447,263,761,'#a1694739',1.34,.51);
  });
},[-240,-155,480,310],2.89);

function reveal(c:Brush,f:ReelFrame,light:number) {
  f.blit(8);
  if(light>0) {
    c.save();c.globalAlpha*=light;
    const {fill,oval}=kit(c);
    fill([121,-83,-229,-113,-226,-36],'#ffcd597f');
    oval(122,-84,8,6,'#fff6ad');
    glow(c,122,-84,74,'#ffc33f',.81);
    glow(c,120,-84,14,'#fffed5',1);
    c.restore();
  }
}

/** In the wider shot the boy keeps his own plane in his left fist. The
 * card drifts against his other palm. Both are still his at the cut. */
function recognition(c:Brush,f:ReelFrame) {
  const t=f.time,q=travel(t,29.28,34.73,.22);
  const k=ease(30.17,32.64,t);
  under(c,f,{depth:.64,pan:116-199*q,bright:.92});
  bank(c,f,1,-107-146*q,-299-171*q);
  bank(c,f,2,-367-131*q,-414-137*q);
  box(c,f,6,1478-211*q,591-96*q,1.48,-.21);
  box(c,f,6,1031-174*q,834-174*q,.777,-.07);
  stream(c,f,4,t,{from:[-123,186],to:[1778,744],width:176,bend:76,n:52,size:27,style:2});
  const edge=f.view[0],gap=(f.panel?.left??1586)-edge;
  const px=f.panel?edge+.237*gap:sight(f,577,'left',193);
  const scale=f.panel?Math.min(1,gap/818):1;
  const h=(693+261*q)*scale;
  const x=px-131*(1-k)*scale,y=477+81*q+21*Math.sin(t*1.71);
  // The letter never passes through the orange plane. It is caught by
  // its lower corner in the hand farther from the camera.
  const [dx,dy]=track(t,[[29.28,563,257],[30.51,303,178],[31.62,147,-27],[32.76,0,0]]);
  const turn=ease(33.21,34.67,t);
  const w=(226+62*q),a=1.21-.95*turn;
  const spin=-.19+.21*Math.cos(1.72*t);
  const lift=ease(31.86,34.31,t);
  const at=swimmer(c,t,x,y,h,{mode:'float',angle:-1.08-.23*q,turn:.32+.45*k,
    phase:t*.42,strength:.81,reach:1,grip:1,look:.34-.27*lift,target:{x:x+83*scale,y:y+155*scale},
    farTarget:{x:x+h*(.259+.134*k-.096*lift),y:y+h*(.112-.202*k-.098*lift)},
    farGrip:ease(32.38,32.81,t),
    farHeld:(ctx,p)=>{
      ctx.translate(p.x+dx*scale,p.y+dy*scale);
      ctx.scale(scale,scale);
      ctx.rotate(spin);
      envelope(ctx,w*.397,-w*(.237*Math.cos(a)+.032),w,0,a,t,1,signal(t-30.27)*.82);
    },
    held:(ctx,p)=>letter(ctx,p,h*.239,-.63,1.49)});
  breath(c,t,at.mouth.x,at.mouth.y,h/764,21,-91);
  shafts(c,t,704,.61);
  fronds(c,t,-67,1043,1.67);
  silt(c,t,-247*q,391*q);
}

function inspect(c:Brush,f:ReelFrame) {
  const t=f.time;
  const u=travel(t,34.67,39.94,.27);
  const pulse=signal(t-35.61);
  under(c,f,{depth:.31,pan:27,bright:1.14});
  bank(c,f,1,-73-127*u,-122);
  bank(c,f,2,-161-101*u,297);
  stream(c,f,4,t,{from:[-137,667],to:[1771,171],size:43,n:61,bend:-111,width:133,style:2});
  const x=f.panel?(f.view[0]+f.panel.left)*.5:751+26*u;
  const z=f.panel?Math.min(1,(f.panel.left-f.view[0])/1064):1;
  const y=501-51*u+(1-z)*88;
  const a=-.19+.18*u;
  const s=(1.67+.35*u)*z;
  const open=ease(34.68,35.47,t);
  const foreshorten=.51+.49*open;
  const hold:Point=[x+(154*Math.cos(a)-113*foreshorten*Math.sin(a))*s,
    y+s*(113*foreshorten*Math.cos(a)+154*Math.sin(a))];
  const size=Math.max(1.16,s*.74);
  hand(c,hold,size,-.43,-1,false,false,true);
  c.save();c.translate(x,y);c.rotate(a);c.scale(1,foreshorten);
  c.scale(s,s);
  reveal(c,f,pulse);
  c.restore();
  hand(c,hold,size,-.43,-1,true,false,true);
  glow(c,x+126*s,y-100*s,396,'#ffb22c',.21*pulse);
  breath(c,t,x-161*s,y+97*s,.87,24,-133);
  shafts(c,t,764,.42);
  silt(c,t,-174*u,23*u,.68);
}

/** The glint on his wet iris answers the same two shorts and a long.
 * The turn starts at the pupil, then the head, finally the shoulders. */
function resolve(c:Brush,f:ReelFrame) {
  const t=f.time,q=travel(t,39.89,44.87,.26);
  const pulse=signal(t-35.61);
  under(c,f,{depth:.38,pan:-116+179*q});
  bank(c,f,1,-143+191*q,-176,1.46);
  bank(c,f,2,-573+201*q,-402,1.82);
  stream(c,f,4,t,{size:66,n:48,from:[-191,797],to:[1843,91],width:222,bend:124,style:2});
  const look=ease(42.65,44.09,t),eye=ease(42.21,42.68,t);
  const gap=(f.panel?.left??1586)-f.view[0];
  // In a tall window the seal crosses the glass before he lowers his
  // arm. Pull back just enough to keep the seal beside his gaze.
  const narrow=f.panel?1-ease(396,430,gap):0;
  const z=(2.79+.39*q)*(f.panel?Math.max(.38-.101*narrow,Math.min(1,gap/1302)):1);
  const ax=f.panel?f.view[0]+.07*gap:sight(f,406,'left',87)+51*q;
  const ay=637-34*q+14*Math.sin(2.39*t)+42*narrow;
  const a={x:ax,y:ay,t,size:z,lean:.061-.127*look,wet:1,atmosphere:'deep' as const,light:pulse,pupilY:.6-1.14*eye,
    gaze:.394-.557*look,iris:-.81+1.67*eye,
    sad:.41*(1-look),resolve:look*.82,smile:.29*look,speak:reach(t,40.48,41.39,42.23,42.91)*.43,
    blink:blink(t,40.65,42.52,42.79),wind:1.47};
  const p:Point=[ax+z*(224+18*Math.sin(t*1.6)-27*narrow),ay+z*(32+134*look)+47*narrow];
  const theta=.071+.109*look;
  envelope(c,p[0]+137*z,p[1]-43*z,z*275,theta,.49,t,1,pulse);
  const wrist=readerArm(c,a,p,true);
  portrait(c,a);
  envelopeGrip(c,p,wrist,look);
  const at=(x:number,y:number):Point=>{
    const r=a.gaze+a.lean+.009*Math.sin(t*2.23)+.012*Math.cos(t*2.87);
    return [a.x+z*(x*Math.cos(r)-y*Math.sin(r)),
      a.y+z*(x*Math.sin(r)+y*Math.cos(r)+Math.sin(t*2.41)*2.37)];
  };
  const mark=at(84+5*a.iris,-105);
  glow(c,...mark,41,'#ffe39f',pulse*(1-a.blink)*.81);
  glow(c,...at(113,-56),297,'#ffbf6b',.24*pulse);
  breath(c,t,...at(123,-51),.69+1.18*look,19,134,.62);
  shafts(c,t,626,.61);
  silt(c,t,173*q,152*q);
}

/** One amber fish leaves the school, leads him beneath the gable and
 * banks into the open arch. Its wake stirs the hanging kelp. */
function threshold(c:Brush,f:ReelFrame) {
  const t=f.time;
  const u=travel(t,44.71,52.11,.26);
  const v=travel(t,44.76,51.04,.24);
  const awake=signal(t-46.11);
  const close=1.28+1.93*u*u;
  const x=sight(f,1167-183*u,'right',196);
  const y=531-123*u;
  const [dx,dy]=project(37,552,-5);
  under(c,f,{depth:.69,pan:127-191*u});
  bank(c,f,1,-218-451*u,-213,1.23);
  bank(c,f,2,-357-681*u,-593,1.48);
  c.save();
  aim(c,dx,dy,x,y,close,-.01+.06*u);
  f.blit(5);
  stopped(c,t);
  door(c,t,travel(t,47.41,50.39,.28),travel(t,47.66,50.91,.35),awake);
  lanterns(c,t,.29+.38*awake+.27*v);
  glow(c,dx,dy,231,'#7effe6',.22+.24*v,1.37);
  glow(c,dx+26,dy+24,129,'#ffc87d',.44*awake+.24*v,1.74);
  c.restore();
  const [fx,fy]=track(t,[[44.77,-131,874],[46.74,599,379],[47.72,891,416],
    [49.34,1119,511],[50.74,1059,429],[52.03,1006,381]]);
  const q=ease(46.03,51.49,t);
  stream(c,f,4,t,{from:[-204,89],to:[1881,731],size:34,n:94,width:262,bend:92,
    pace:.132,style:2,alpha:.67-.47*u});
  fish(c,f,4,t,fx,fy,151-116*q,-.17+.57*Math.sin(t*1.41),1,0,.89);
  breath(c,t,fx-17,fy+5,.77-.41*q,14,-196,.69);
  const gap=(f.panel?.left??1586)-f.view[0];
  const px=f.panel?f.view[0]+(.13+.41*v)*gap:sight(f,143+759*v,'left',147);
  const py=593-98*v+32*Math.cos(2.18*t);
  const size=(788-462*v)*(f.panel?Math.min(1,gap/733):1);
  const pose=swimmer(c,t,px,py,size,{angle:-.043-.31*v+.081*Math.sin(1.79*t),
    mode:'crawl',phase:.71*t,turn:.14,grip:1,reach:1,look:-.53+.084*v,
    target:{x:px+size*.17,y:py+.17*size},held:(b,p)=>letter(b,p,size*.226,-.09-.28*u,1.36),
    farTarget:{x:px+size*.498,y:py+size*(.031-.21*u)},farGrip:1,
    farHeld:(b,p)=>envelope(b,p.x+.064*size,p.y-.046*size,.17*size,-.29+.21*Math.sin(t*3),.87,t)});
  breath(c,t,pose.mouth.x,pose.mouth.y,size/651,27,-156);
  if(u<.72)box(c,f,6,161-841*u,774+(f.panel?101:0)-198*u,1.79+u,.13,.57*awake);
  fronds(c,t,1433+525*u,1019,1.11+2.16*u);
  if(u<.89)fronds(c,t,144-591*u,1024,1.61);
  shafts(c,t,1061,.58);
  silt(c,t,-1172*u,601*u);
}

export function address(c:Brush,f:ReelFrame) {
  if(f.time<34.68)recognition(c,f);
  else if(f.time<39.91)inspect(c,f);
  else if(f.time<44.78)resolve(c,f);
  else threshold(c,f);
}
