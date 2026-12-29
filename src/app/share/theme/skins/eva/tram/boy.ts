import {Brush, Kit, fract, kit, mix, tau, unit} from './art';
import {portrait} from '../post/portrait';
import {shoe,satchel} from '../post/leather';
import {wrist} from './wrist';
import {canvasBag} from './mailbag';
export {canvasBag} from './mailbag';

export interface CourierPose {
  /** Travel in body lengths, not a clock. A planted shoe remains on the pavement. */
  pace?: number;
  running?: boolean;
  /** Some reels use time relative to the shot. Set the light and the
   * expression at the shot, independently of the clock used by the walk. */
  evening?: boolean;
  smile?: number;
  facing?: 1 | -1;
  /** Positive torso pitch leans forwards, positive head pitch looks down. */
  lean?: number;
  gaze?: number;
  reach?: number;
  /** In addition to the small yellow satchel, carry the post-bag by its handles. */
  bag?: boolean;
  /** Bend the knees as the forearm reaches the handle on the platform. */
  stoop?:number;
  /** Set the full post bag on the road, tracking the handle until release. */
  settingDown?:boolean;
  /** Finger flexion at the grip. Independent of the knee bend. */
  grasp?:number;
  wind?: number;
  wet?: number;
  /** Amount of stride while transferring weight to the standing pose. */
  motion?: number;
  /** Reach for the upper step with the far foot. */
  step?: number;
  /** Lift the near wrist from chest level to eye level in a squall. */
  shield?: number;
  /** Rise under each planted shoe on a graded road. */
  slope?: number;
  /** Paint a prop behind the near fingers. Coordinates match the caller's canvas. */
  held?: (ctx:Brush,p:{x:number;y:number;angle:number})=>void;
}

const edge = '#342235';
const navyEdge = '#131321';

function stride(b: Kit, phase: number, dy: number, near: boolean, run: boolean,
                motion: number, step: number, rainy: boolean,slope:number) {
  const {ctx,fill,line} = b;
  const x=near ? -3 : 3;
  const contact=run ? .326 : .526, length=run?262:145, half=contact*length*.5;
  const u = Math.max(0,(phase-contact)/(1-contact));
  const cycle = Math.sin(u*Math.PI);
  const sx = u===0 ? half-length*phase : -half*Math.cos(Math.PI*u)-Math.sin(tau*u)*(run?14:4);
  const fx = mix(near?-12:13,sx,motion)+step*12;
  const fy = -8-dy+fx*slope-motion*cycle*(run ? 42+23*Math.cos(Math.PI*u) : 15+4*Math.cos(Math.PI*u))-step*31;
  const dx=fx-x, dist=Math.max(1,Math.hypot(dx,fy));
  const along=dist*.5+98/dist;
  const bend=Math.sqrt(Math.max(0,50*50-along*along));
  const kx=x+(dx*along+fy*bend)/dist, ky=(fy*along-dx*bend)/dist;
  const navy=near?(rainy?'#17233b':'#25263a'):'#0f1424';
  const lit=rainy?'#647a9a':'#a77764';
  function segment(px: number, py: number, ax: number, ay: number, lower: boolean) {
    const h=Math.hypot(ax-px,ay-py);
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(-Math.atan2(ax-px,ay-py));
    ctx.scale(1,h/50);
    if (!lower) {
      fill('M-10-6Q-5-10 9-6L10 12 8 33 9 42 7 52 0 55-7 54-10 49-7 39-10 20Z', navy,navyEdge,1.28);
      fill('M-9 2L4 5-2 8 5 9-7 12-5 31-8 23M-8 37L3 46-9 43-5 47-9 49Z','#121628');
      fill('M7 8L8 33 5 42 3 26 6 9Z','#55536b7d');
      if(near)line('M8 9L8 27 6 37',lit,1.2);
    } else {
      fill('M-6 38L5 37 5 51-6 51Z',near?'#fff3dd':'#afb7cd',navyEdge,1);
      fill('M-6 41L5 39 5 44-3 46-4 50-6 50Z',near?'#c9bdd2':'#636582');
      fill('M-7-2Q1-7 8-1L6 8 7 22 6 35 7 39 6 43-7 44-9 42-7 36-8 11Z',navy,navyEdge,1.14);
      fill('M-7 1L5 3-4 6 2 8-6 11-4 35-6 40-8 15Z','#0d1120');
      fill('M-5 38L4 31 3 37 6 39-5 43-2 39Z','#66607780');
      if (near) line('M6 8L5 18 4 37M-5 42L5 41',lit,.98);
    }
    ctx.restore();
  }
  segment(x,0,kx,ky,false);
  segment(kx,ky,fx,fy,true);
  ctx.save();
  ctx.translate(fx,fy);
  ctx.rotate(motion*(cycle*(run?1.06:.43)*(1-u)-.37*Math.sin(u*Math.PI*2-3.2)*cycle));
  ctx.scale(.2,.2);
  shoe(b,near,false);
  ctx.restore();
}

function arm(b: Kit, upper: number, lower: number, near: boolean, carry: boolean,
             cloth: string, rainy: boolean, tilt: number,
             hold?: (hx:number,hy:number)=>void,grasp=carry?1:.26) {
  const {ctx,line,fill} = b;
  const sx=near?-4:7,sy=near?-48:-50;
  const x=sx+29*Math.sin(upper), y=sy+29*Math.cos(upper);
  const hx=x+29*Math.sin(lower),hy=y+29*Math.cos(lower);
  const skin=near?(rainy?'#bf876d':'#ec9f6e'):'#bf6b50';
  line([sx,sy,x,y],edge,10.46);
  line([sx,sy,x,y],skin,8.81);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(-lower);
  fill('M-4.39-1.22Q-5.12 2.81-4.63 8.53L-3.34 24.94-3.16 29.26Q.31 30.73 3.25 29.51L3.11 24.2Q5.12 12.4 5.13 6.13L4.8-.65',
    b.wash(-4.73,8,4.6,8,near?'#cd7354':'#98524e',skin,near?(rainy?'#d4a787':'#ffcc87'):'#e98962'),edge,.9);
  fill('M-4.23-1.22L1.4 1.51-2.11 2.66-3.77 13.57-4.45 6.81Z',near?'#ac5340a2':'#803440ba');
  line('M4.21 1.4Q4.68 8.62 3.12 15.28L2.36 20.7M2.7 24L2.61 26.1',
    near?(rainy?'#eed3ae':'#fff1b2'):'#ec986b',.65);
  line('M-3.66 9.37L-2.96 17.26M-1.96 18.74L-1.53 21.09',near?'#b35f4e':'#854247',.41);
  ctx.restore();
  ctx.save();
  ctx.translate(sx,sy);
  ctx.rotate(-upper);
  fill('M-9 1Q-8-11 4-7L9-3 9 9 12 18 6 22-10 23-8 13Z',cloth,edge,1.48);
  fill('M-8 2L-5 13-1 10-5 20 4 20-9 22Z',rainy?'#615a72':'#c99171');
  line('M-8 19L4 18 11 16M-3-3L-8 6','#73606b',1.03);
  line('M9 2L10 14 12 17M1-6L6-5',rainy?'#d6e8ff':'#fff4cf',1.6);
  ctx.restore();
  ctx.save();
  ctx.translate(hx,hy);
  ctx.rotate(-lower);
  wrist(b,near,rainy,grasp,()=>{
    if(carry) {
      ctx.save();ctx.translate(0,4.5);ctx.rotate(tilt+lower);
      canvasBag(b,0);
      ctx.restore();
    }
    hold?.(hx+4.5*Math.sin(lower),hy+4.5*Math.cos(lower));
  });
  ctx.restore();
}

function tails(b: Kit,t: number,gas: number,cloth: string,rainy: boolean) {
  const {fill,line,ctx}=b;
  const a=Math.sin(5.54*t+.12), w=Math.sin(t*3.16-1.28), d=Math.sin(6.67*t+.29);
  const x=-28-27*gas-3*a;
  const y=5-16*gas+5*w+3*d;
  const c=new Path2D();
  c.moveTo(-8,-47);
  c.bezierCurveTo(-17,-32,-19,-6-15*gas,-25,-8-15*gas+4*a);
  c.bezierCurveTo(x+13,-8-16*gas+6*a,x+4,y-2,x,y+2);
  c.quadraticCurveTo(x+5,y+11,x+10,y+17);
  c.bezierCurveTo(x+20,y+10+4*d,-37,7-6*gas+2*w,-23,7+4*w);
  c.quadraticCurveTo(-18,8+w,-11,2);
  fill(c,cloth,edge,1.43);
  ctx.beginPath();
  ctx.moveTo(x+1,y+3);
  ctx.quadraticCurveTo(x+6,y-1,x+10,y+17);
  ctx.lineTo(x+8,y+16);
  ctx.fillStyle=rainy?'#807588':'#c09176';
  ctx.fill();
  const crease=new Path2D();
  crease.moveTo(-12,-34);
  crease.quadraticCurveTo(-21,-6-7*gas,-27,-3-13*gas+4*a);
  crease.bezierCurveTo(x+16,-5-15*gas,x+18,y+4,x+11,y+8);
  line(crease,rainy?'#797b9a':'#d69970',1.6);
  line([x+7,y,x+16,y+.28*d,x+29,y+3],rainy?'#d0d3e4':'#fffada',1.86);
}

/** A profile walk/run cycle with independently posed head, arm, coat and bags.
 * The anchor is on the road between the ankles, height in paper units. */
export function courier(ctx: Brush, seconds: number, x: number, y: number, height: number,
                        options: CourierPose = {}): void {
  const {running=false, pace=0, facing=1, wind=.34, reach=0, gaze=0, lean=0,
    bag=false, wet=0, step=0, shield=0,slope=0,stoop=0} = options;
  const moving=unit(options.motion??(pace===0?0:1));
  const rainy=wet>.48;
  const phase=fract(pace*200/(running?262:145));
  const t=seconds, p=tau*phase;
  const swing=Math.cos(p-.13)*moving;
  const hip=mix(-106.3,-98-(running?5.96:2.36)*Math.cos(2*p+.65),moving)-step*5+Math.min(.38,Math.abs(slope))*27+(options.settingDown?35.1:20.1)*stoop;
  const bodyTilt=lean+(running ? .25:.06)*moving+.04*wind+.022*Math.sin(t*3.02);
  const cloth=rainy?'#afb5ce':'#ffecc5';
  const base=options.held?ctx.getTransform():undefined;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(height*facing/200,height/200);
  const b=kit(ctx);
  const {fill,line}=b;
  ctx.translate(0,hip);
  stride(b,fract(phase+.5),hip,false,running,moving,step,rainy,slope);
  // Brace the other hand against the far knee. It recedes behind
  // the near trouser leg, rather than crossing the load-bearing wrist.
  const brace=options.settingDown?stoop:0;
  const upperBack=(running ? .81:.36)*swing+.11;
  ctx.save();
  ctx.rotate(bodyTilt);
  arm(b,mix(upperBack,.39,brace),mix(upperBack+(running?1.47:.34),1.08,brace),
    false,false,rainy?'#606a8e':'#c69480',true,0);
  ctx.restore();
  stride(b,phase,hip,true,running,moving,0,rainy,slope);
  ctx.rotate(bodyTilt);
  fill('M-13-12L16-12 14 8 1 11-9 8Z','#202338');
  fill('M-14 0L-14-20-16-35Q-21-51-8-56L-6-65 7-65 8-56 15-53 17-40 14-30 18-17 15-13 19-7 17 1 5-1-5 2Z',cloth,edge,1.65);
  fill('M-13-51L-3-55 4-49 8-36-2-17 12-24 4-15 16-16 11-12 16-7 11-4-13-7Z',rainy?'#797f9b':'#ddab7e');
  fill('M3-48L11-51 15-37 13-27 14-24 6-21 11-32Z',rainy?'#d5d8de':'#fff9dd');
  line('M-7-63L7-60 12-55 4-50-8-55M13-35L11-24 13-14M-1-6L13-10M-8-4L13-6','#a27261',1.11);
  line('M11-51L16-39 14-31M15-24L17-17M8-4L16-5',rainy?'#def3ff':'#fff8d7',1.51);
  fill('M6-58L12-51 14-45 13-34 11-21 17-13 17-3 10 0 2-4 6-17 5-37 3-46Z',
    rainy?'#663344':'#8c2824',edge,1.01);
  fill('M9-45L13-36 9-23 11-17 7-19 7-30 9-28Z',rainy?'#915261':'#c14a32');
  fill('M-6-69L6.1-71 7.4-57.4 11.2-53.2Q10.6-48.2 5.4-45.6L-2-54-6.4-56Z',
    b.wash(-6,-56,9,-57,'#aa5349',rainy?'#b9806a':'#df8257','#ffb574'),edge,.86);
  fill('M-5-68L6.7-69 7-62 2-59 3-53-4-59Z','#9a4745');
  line('M3-49L7-45 11-48M8-15L15-10M9-6L16-4',rainy?'#bc807c':'#e67253',.99);
  fill('M-8-57L-5-62 2-56 6-44 8-32 1-39-2-48-9-49Z',cloth,edge,1.18);
  fill('M11-56L15-54 18-42 15-37 15-28 12-32 12-45Z',cloth,edge,.96);
  line('M12-51L16-43M-4-59L1-55 5-43','#fff8d8',1.45);
  tails(b,t,wind+(running ? .46:0),cloth,rainy);
  // Use the same jaw hinge and hairline as the close-ups. The rain
  // tightens his eyes long before the first movement towards the sea.
  const blink=unit((Math.cos(t*1.73+.82)-.988)/.012);
  portrait(ctx,{x:1,y:-62.2,size:.1412,t,who:'son',collar:false,
    atmosphere:rainy?'rain':options.evening?'evening':'coast',wet,wind,blink,
    gaze:gaze-.68*bodyTilt,iris:.36+.082*Math.cos(t*1.96),pupilY:unit(gaze)*.68,
    smile:rainy?0:(options.smile??.19),sad:rainy?.28:0,
    squint:rainy?.13+.19*shield:0,resolve:rainy?.44+.36*reach:0,speak:.28*reach+.21*moving});
  ctx.save();
  ctx.scale(.2,.2);
  satchel(b,false,.043*Math.sin(t*2.81)-.28*swing-.76*bodyTilt-.15*wind,rainy);
  ctx.restore();
  const carry=bag||stoop>0;
  const upper=mix(carry?-.12*swing:mix(mix(-(running ? .86:.46)*swing-.12,1.65,reach),1.82,shield),
    bodyTilt-.32,stoop);
  const lower=mix(carry?.26:mix(mix(upper+(running?1.48:.34),2.28,reach),3.4,shield),
    bodyTilt+.71,stoop);
  const hold=base&&options.held?(hx:number,hy:number)=>{
    const c=Math.cos(bodyTilt),d=Math.sin(bodyTilt),z=height/200;
    const dx=facing*Math.sin(lower-bodyTilt),dy=Math.cos(lower-bodyTilt);
    ctx.save();
    ctx.setTransform(base.a,base.b,base.c,base.d,base.e,base.f);
    options.held!(ctx,{
      x:x+facing*z*(hx*c-hy*d),
      y:y+z*(hip+hx*d+hy*c),
      angle:Math.atan2(dy,dx),
    });
    ctx.restore();
  }:undefined;
  if(options.settingDown){
    // Solve in the torso plane. The hand anchor extends 4.5 units past
    // the wrist, to the top of the bag. At full crouch it is exactly 54
    // units above the road, the height of the canvas bag.
    const x0=mix(3,27,stoop), y0=mix(-95,-54,stoop)-hip;
    const c=Math.cos(bodyTilt),d=Math.sin(bodyTilt);
    const dx=x0*c+y0*d+4,dy=y0*c-x0*d+48;
    const distance=Math.min(62.5,Math.max(4.5,Math.hypot(dx,dy)));
    const elbow=Math.atan2(dx,dy)-Math.acos(Math.max(-1,Math.min(1,
      (distance*distance+29*29-33.5*33.5)/(2*29*distance))));
    const forearm=Math.atan2(dx-29*Math.sin(elbow),dy-29*Math.cos(elbow));
    arm(b,elbow,forearm,true,false,cloth,rainy,0,hold,options.grasp??1);
  } else arm(b,upper,lower,true,bag,cloth,rainy,-bodyTilt-.19*swing,hold);
  ctx.restore();
}
