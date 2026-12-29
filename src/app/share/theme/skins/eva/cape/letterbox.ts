import {Cel} from '../../../scenery/paint';
import {Brush,Kit,ease,glow,kit,mix,reach} from '../tram/art';
import {enamel,lid,mouth,roof} from './enamel';

const plum='#341e30',iron='#393043',rubber='#211729';
const brass='#fbb04c',gold='#ffecaf';

/** Project the door outline before applying the perspective transform.
 * Even when the face tips completely edge-on the rolled rim is visible. */
function rim(shear:number,depth:number) {
  const project=(x:number,y:number):[number,number]=>[x+shear*y,depth*y];
  const path=new Path2D();
  path.moveTo(-58,0);path.lineTo(...project(-58,-71));
  path.quadraticCurveTo(...project(-58,-124),...project(-4,-131));
  path.bezierCurveTo(...project(36,-133),...project(58,-113),...project(58,-78));
  path.lineTo(...project(58,-1));
  return path;
}

function flap(b:Kit,open:number,image?:Cel){
  const {ctx:c,fill,mask,line,rect,wash,rounded}=b;
  const a=open*1.803,k=Math.cos(a),d=Math.sin(a);
  const shear=.59*d,depth=k-.294*d;
  if(open>.001){
    // A narrowing shadow falls onto the folded steel floor, revealing
    // only its drain channels. The empty space is the subject of this shot.
    mask(mouth,()=>{
      const beam=ease(.17,.83,open);
      const alpha=c.globalAlpha;
      c.globalAlpha=alpha*.71*(1-beam);
      rect(-106,-375,134,133,'#140e20');
      if(beam>.001){
        c.globalAlpha=alpha*beam;
        fill([-116,-263,-71+27*beam,-258-23*beam,27,-268,27,-241,-111,-241],
          wash(-44,-275,-49,-245,'#f7793600','#df683328','#ffae6171'));
      }
    });
  }
  c.save();c.translate(-41,-244);
  const outline=rim(shear,depth);
  line(outline,plum,3.26+3.13*d);
  line(outline,wash(-143,-59,49,17,'#df733c',gold,'#9c3b34'),1.62+1.57*d);
  if(Math.abs(depth)>.001){
    c.save();c.transform(1,0,shear,depth,0,0);
    enamel(c,depth>0?'front':'back',image);
    const sheen=depth>0?reach(open,.08,.24,.26,.41):.64*ease(.77,1,open);
    if(sheen>.01){
      c.globalAlpha*=sheen;
      mask(lid,()=>{
        const v=depth>0?-197+393*open:-178+424*(open-.74);
        fill([-67,v+1,61,v-61,61,v-17,-67,v+49],'#ffe6a32b');
        line([-67,v+1,61,v-61],'#ffebb640',2.67);
      });
    }
    c.restore();
  }
  // The pin does not turn in the frame. Brass glints move on alternate
  // knuckles fastened to the door and return as it clicks shut.
  rounded(-48,-5,94,11,3.7,wash(0,-5,0,6,brass,'#8b3d26',iron),plum,2.22);
  for(let i=0;i<5;i++){
    const x=-44+i*18;
    const y=-3+(i%2?0:3.4*d);
    line([x,-3.1,x,4.1],plum,1.96);
    line([x+2,y,x+12.3,y],i%2?'#de9248':gold,1.39);
  }
  c.restore();
}

/** Body and door faces are painted once in the beacon worker. The
 * distant closed mailbox in the coda uses these same painters directly. */
export function box(c:Brush,x:number,y:number,height:number,open:number,wind:number,image?:Cel) {
  const b=kit(c);
  const {mask,line,oval,wash}=b;
  const s=height/394;
  c.save();c.translate(x,y);c.scale(s,s);
  enamel(c,'body',image);
  flap(b,open,image);
  const turn=.22-.857*open+.012*wind;
  mask(roof,()=>{
    c.translate(92,-295);c.rotate(turn);
    line([3,-1,8,-85,10,-114],'#42102e82',10.17);
  });
  c.save();c.translate(92,-295);c.rotate(turn);
  enamel(c,'flag',image);
  c.restore();
  oval(93,-296,10,10,wash(87,-305,96,-285,gold,brass,'#913527'),plum,2.22);
  oval(93,-296,6.2,6,'#a94132',plum,1.61);
  line([90,-297,96,-294],'#ffcf78',1.91);
  c.restore();
}

export function mailbox(c:Brush,x:number,y:number,h:number,open:number,t:number,image?:Cel) {
  c.save();c.translate(x,y);c.scale(-1,1);
  box(c,0,0,h,open,Math.sin(t*5.7),image);
  c.restore();
}

type Point=[number,number];

/** Both shoulders work together. A primary feather lags the wrist on
 * each stroke and folds against its neighbour on the return. */
function wing(b:Kit,beat:number,spread:number,clearance:number,near:boolean) {
  const {line,fill,wash}=b;
  const side=near?-1:1;
  const ink=near?'#17132e':'#201331';
  const fold=.5-.5*Math.sin(beat);
  const bank=6.7*side*Math.sin(.69*beat);
  const feather=(u:number,v:number):Point=>{
    const arch=Math.sin(Math.PI*u);
    const lead=beat-.61*u+.036*side;
    const x=4+side*24*u-42*u*u-19*fold*arch-v;
    const sweep=-Math.cos(lead);
    // The first power stroke reaches sideways until both wings clear
    // the crown of the mailbox, then opens into a full downstroke.
    const depth=1-(1-clearance)*ease(-.09,.25,sweep)*.81;
    const y=-4+82*u*sweep*depth+bank*u+v*(.23+.18*Math.sin(lead));
    return [mix(3-45*u-.62*v,x,spread),mix(-5+11*u*u-arch*4+v*.58,y,spread)];
  };
  const leading=new Path2D();
  leading.moveTo(...feather(0,0));
  for(let j=1;j<=15;j++)leading.lineTo(...feather(j/15,0));
  const outer=new Path2D(leading);
  for(const [u,w] of [[.91,5.2],[.847,9.3],[.77,13.4],[.68,17.8],[.57,21],[.454,24]]){
    outer.quadraticCurveTo(...feather(u+.04,w-.51),...feather(u,w));
    outer.lineTo(...feather(u-.043,w-2.3));
  }
  outer.quadraticCurveTo(...feather(.22,26.1),...feather(.11,21));
  outer.lineTo(...feather(0,17));
  const paint=near?wash(...feather(0,15),...feather(1,0),'#41537b','#233455','#191a39'):'#22223f';
  fill(outer,paint,ink,1.29);
  for(let j=1;j<6;j++){
    const u=1-j*.094;
    const edge=feather(u-.057,4+3.38*j);
    const root=feather(.32,1.64+2.47*j);
    fill([...root,...feather(u-.12,3+3.22*j),...edge],j%2?'#111732b4':'#8c9aba6b');
    if(near&&j%2===1)line([...root,...feather(u-.18,3+3.16*j)],'#8390b1',.56);
  }
  const shoulders=[...feather(.02,1),...feather(.33,2),...feather(.51,4),
    ...feather(.39,7),...feather(.45,9),...feather(.32,11),...feather(.35,15),
    ...feather(.17,17),...feather(.09,14)];
  fill(shoulders,near?'#354266':'#222341');
  line(leading,near?'#ffbe79':'#895569',.93);
  line([...feather(.09,5),...feather(.26,6),...feather(.31,7)],near?'#b5c3d8':'#758cb6',.94);
}

/** The swallow studies the open door, chirps twice and leans off both feet.
 * Its silhouette and the fork of the tail recur on the last hill. */
export function swallow(c:Brush,t:number,x:number,y:number,z:number,leap:number,facing:1|-1) {
  const b=kit(c);
  const {fill,line,oval,wash}=b;
  const push=ease(-.04,.14,leap),spread=ease(-.213,.033,leap);
  const glance=reach(leap,-3.84,-3.71,-3.44,-3.25)+reach(leap,-1.62,-1.52,-.69,-.56);
  const chirp=reach(leap,-2.03,-1.95,-1.91,-1.79)+reach(leap,-1.77,-1.69,-1.65,-1.51);
  const blink=reach(leap,-3.59,-3.54,-3.51,-3.45)+reach(leap,-.51,-.46,-.45,-.4);
  const pitch=.094*Math.sin(t*2.51)+.59*glance-.071*chirp;
  const beat=19.8*leap-.74*Math.sin(leap*3.1);
  const clearance=ease(.148,.31,leap);
  const drawBack=reach(leap,-.38,-.17,-.086,.04);
  const launch=reach(leap,-.18,.093,.42,.94);
  c.save();c.translate(x,y);c.scale(z*facing,z);
  if(leap<.014){
    c.save();c.globalAlpha*=1-ease(-.074,.014,leap);
    c.rotate(-.12*facing);
    oval(-4,2.7,17.5,2.41,'#4b182d9d');
    c.restore();
  }
  c.translate(0,-16+3.41*drawBack-1.96*push*Math.cos(beat-.6));
  c.rotate(-.073-.31*launch+.042*push*Math.sin(beat));
  if(spread>.012)wing(b,beat,spread,clearance,false);
  // The toes pull up under the white bib rather than hanging below
  // the bird in flight. They stay on the enamel during the crouch.
  for(const a of [-5,5]){
    const u=a-9*push;
    const v=17.49-3.41*drawBack-10.77*push;
    line([a,6,u-3.28,v-4.51,u,v,u+5.6,v-.5],plum,1.95);
    line([u,v,u-3,v-.42],plum,1.27);
    line([u-2.56,v-4.23,u,v-.47,u+3.62,v-.72],'#dda274',.78);
  }
  c.save();c.translate(-21,2);
  c.rotate(.108*Math.cos(t*4.37)+.26*push-.043*spread*Math.sin(beat-.39));
  const fan=4+spread*(5.67+2.38*Math.sin(beat*.68));
  const tail=new Path2D();
  tail.moveTo(-3,-4);
  tail.quadraticCurveTo(-29,3,-46,6-fan);
  tail.quadraticCurveTo(-34,7,-19,7);
  tail.quadraticCurveTo(-37,9+fan*.5,-48,13+fan);
  tail.quadraticCurveTo(-21,13+fan*.19,1,6);
  fill(tail,'#1d203c',rubber,1.18);
  line([-10,3,-26,4,-39,6-fan*.67],'#707596',.96);
  line([-9,8,-18,10,-31,13+fan*.4],'#626786',1.1);
  fill([-12,6,-17,8,-22,11,-15,10],'#f5d6be');
  c.restore();
  fill('M-36 6Q-21-6-13-8Q2-13 14-6C17 9-1 20-19 8Z',
    wash(-4,-8,0,15,'#354c70','#202041','#947374'),rubber,1.58);
  fill('M-22 7Q-2 2 11-5Q11 15-11 11L-15 9-11 9Z','#fff0c8');
  line('M-18 8L-9 10-4 9M-4 11H1','#daa17b',.92);
  c.save();c.translate(9.73,-9-.52*chirp);c.rotate(pitch);
  fill('M-13-1C-13-17 10-18 13-4Q15 4 7 9L1 11-8 10-11 4Z',
    wash(0,-13,0,9,'#3a3b63','#211e3d','#1a1734'),rubber,1.61);
  fill('M1-10Q8-15 12-4L8-3 5-5 3-4Z','#d84628');
  fill('M-4 5Q7 7 11 1L9 9 4 15-2 13-2 10-5 11Z','#e14a27');
  line('M-11-5Q-5-14 5-11M-12-2L-8-7','#ffaf68',1.47);
  line('M-4 6L2 8 4 8M2 12L6 11','#ffad60',1.12);
  const eye=1-.91*blink;
  oval(4.83,-.81,3.36,3.38*eye,'#0e1021','#c87d51',.95);
  oval(5.48,-.81-.94*eye,1.04,1.13*eye,'#fff7d8');
  fill([10,.2,20.9,-.88,13,2.31,19.6,1.56+4.3*chirp,10,4.24],'#e89747',plum,1.16);
  line([11,.56,17.91,-.24],gold,.62);
  c.restore();
  wing(b,beat,spread,clearance,true);
  glow(c,9,-19,16,'#f38c4a',.13);
  c.restore();
}
