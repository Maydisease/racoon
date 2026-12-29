import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach,unit} from '../tram/art';
import {train,TrainPose} from '../tram/train';
import {bridge} from '../tram/bridge';
import {meadow} from '../tram/summit';
import {flock,shadow} from '../tram/flight';
import {cottagePath} from '../tram/skyrail';
import {keeper,keeperPortrait,keeperPortraitPose,KeeperOptions} from './keeper';
import {son,SonOptions} from './son';
import {asters,coast,lightStation,seeds,windfarm} from './coast';

/** The uniform is still his white summer shirt. All that changes in the
 * match cut from the seat is the reach of the hand, still on the visor. */
export function putItOn(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,-.36,6.12,.22);
  const p=unit((s-.46)/4.43);
  const rise=ease(.46,2.71,s),press=reach(s,3.47,3.77,3.91,4.16);
  const gap=f.panel?f.panel.left-f.view[0]:1586;
  const narrow=1-ease(396,430,gap);
  const horizon=682+121*rise-92*u;
  const {path,sun}=coast(c,f,horizon,-139-93*u,2474);
  windfarm(c,f,horizon,1477+211*u,.62);
  const tower=mix(1377-73*u,f.view[0]+f.view[2]-gap*(.31+.12*u),narrow);
  lightStation(c,f,tower,horizon+102,1.68-.31*u,3);
  const size=4.64-1.11*u;
  const p0={x:91+81*u,y:1462-313*u,size,collector:0,doors:1,power:1};
  train(c,f,1,p0);
  flock(c,t,-116+232*s,261-79*rise,.87,6,1,'dusk');
  // Leave space on the boy's eye line for his wrist and the tip of
  // the brim, including the short arc in front of his face.
  const follow=ease(1.72,3.47,s);
  const h=mix((f.panel?1496:2413)-(f.panel?241:787)*u,gap*(2.127+.69*follow),narrow);
  const x=mix(sight(f,f.panel?193+37*u:486+165*u,'left',f.panel?164:394),
    f.view[0]+gap*(.223+.144*follow),narrow);
  const y=479+.822*h+98*rise-62*u;
  const wind=.31+.53*reach(s,.49,1.99,3.54,5.69);
  const model:SonOptions={
    action:'cap',facing:1,back:false,progress:p,wind,
    blink:Math.max(blink(s,.39,3.77,5.21),reach(p,.26,.37,.5,.65)),
    smile:.22+.57*ease(.56,.91,p),
    gaze:{x:mix(x+176,1399,rise),y:mix(771,344,rise)},
  };
  const pos=son(c,t,x,y,h,model);
  const a=pos.cap.angle;
  const px=pos.cap.x+pos.capWidth*(.204*Math.cos(a)+.06*Math.sin(a));
  const py=pos.cap.y+pos.capWidth*(.204*Math.sin(a)-.06*Math.cos(a));
  const shine=reach(s,2.48,2.91,3.14,3.54)+.61*press;
  glow(c,px,py,148,'#ffb83d',shine*.68);
  glow(c,px,py,54,'#fffdb6',shine*.87);
  glow(c,px,py,185,'#ffe2a2',shine*.69,.063);
  glow(c,path,sun,364,'#ffc35a',.34);
  seeds(c,t,17,-1);
}

/** She has no cap. After seeing the new postman touch his brim, she
 * touches the same place over her own eyebrow, then breaks into a wave. */
export function salute(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,0,3.67,.22);
  const horizon=618-43*u;
  coast(c,f,horizon,-295+148*u,2814);
  lightStation(c,f,331+52*u,711-63*u,1.51-.14*u,3);
  windfarm(c,f,horizon,1676-91*u,.74);
  const end=f.view[0]+f.view[2];
  const gap=f.panel?end-f.panel.right:1586;
  const tight=1-ease(346,440,gap);
  const span=mix((f.panel?361:486)-(f.panel?123:169)*u,gap*(.736-.18*u),tight);
  const x=mix(sight(f,1016-126*u,'right',f.panel?175:400),end-.68*gap,tight);
  const y=416+31*u;
  const salute=reach(s,.3,1.01,1.87,2.56);
  const wave=ease(1.81,2.32,s);
  const opts:KeeperOptions={
    action:'wave',facing:-1,back:false,progress:wave,smile:.39+.58*ease(.46,1.82,s),
    look:-.187+.12*reach(s,.83,1.18,1.29,1.51)-.04*wave,
    turn:.34+.32*u,wind:.49+.38*wave,tears:.21*reach(s,.21,.79,1.9,3.13),
    speak:.59*reach(s,1.73,2.39,2.61,3.18),blink:Math.max(blink(s,.25,1.31,2.86),reach(s,1.72,1.89,2.27,2.49)),
    gaze:{x:108,y:219},grip:0,
  };
  if(salute>.001||wave>0){
    const m=keeperPortraitPose(t,x,y,span,opts);
    const a=salute;
    const release=ease(1.81,2.56,s);
    opts.salute=a;
    const temple=x+.316*span,brow=y-.172*span;
    const beat=t*5.13+.14*Math.sin(2.1*t);
    const lift=release*span;
    // She opens the salute into a wave on the same side of her head.
    // The palm follows the loose wrist with a slight delay.
    opts.target=s<1.81
      ? {x:mix(m.hand.x,temple,a)+Math.sin(Math.PI*a)*.47*span,y:mix(m.hand.y,brow,a)}
      : {x:temple+lift*(.356-.13*Math.sin(beat-.36)),
        y:brow+lift*(.017+.078*Math.cos(beat))-.17*span*Math.sin(Math.PI*release)};
  }
  keeperPortrait(c,t,x,y,span,opts);
  seeds(c,t,23,-1);
}

/** The near side window is at u=632..720 in the car elevation. Clamp
 * the sleeve to the inside of the opening and run the clip on the same
 * pair of rails as the wheel contact, even while the camera pulls back. */
function passenger(c:Brush,f:ReelFrame,p:TrainPose,progress:number) {
  const {x,y,size}=p;
  const b=kit(c);
  c.save();c.translate(x-364*size,y-208*size);c.scale(size,size);
  b.mask([-39,-48,39,-48,39,47,-39,47],()=>{
    b.rect(-42,-58,86,113,b.wash(-23,-61,39,64,'#151420','#221d33','#b44b27'));
    b.line([-31,-49,-31,54],'#cf6736',3.08);
    b.line([26,-51,26,52],'#f7a246',2.42);
    const rise=ease(.04,.68,progress);
    const angle=Math.sin(4.37*f.seconds);
    son(c,f.seconds,-13,163,191,{
      action:'wave',back:false,cap:1,wind:.47,facing:1,look:.036,
      progress:progress*.57,smile:.86,blink:blink(f.time,31.18,32.57),
      target:{x:mix(-1,24+5.8*angle,rise)+12*Math.sin(Math.PI*rise),y:mix(69,-18+3*angle,rise)},
    });
    b.fill([-44,-31,39,-51,39,-29,-41,-6],'#ffc7862c');
    b.fill([-42,13,44,-11,44,10,-42,39],'#ffdaaa18');
    b.line([-38,-47,38,-47],'#ffdf84',1.46);
  });
  b.line([-42,46,43,46],'#211526',3.27);
  b.line([-42,47,43,47],'#ffd38e',1.47);
  c.restore();
}

export function departureWindow(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds;
  const pull=travel(s,-.27,4.84,.29);
  const retreat=s>1.17?Math.pow(s-1.17,2.02)*74:0;
  const z=6.61-5.31*pull;
  const h=507+34*pull;
  const seat=sight(f,518-113*pull,'left',f.panel?234:321)-retreat;
  const y=432-36*pull+159*pull*pull+z*208;
  const p={x:seat+364*z,y,size:z,travel:-retreat/z,doors:1-ease(.17,1.13,s),collector:.24};
  coast(c,f,h,-193-61*pull,2551);
  const tx=1915-607*pull,ty=668-33*pull;
  lightStation(c,f,tx,ty,1.33,3);
  cottagePath(c,tx,ty,1.33);
  bridge(c,f,p,{wire:false,bars:false,poles:false});
  train(c,f,1,p);
  if(retreat<974)passenger(c,f,p,ease(.01,1.54,s));
  const base=y-9;
  meadow(c,f,130-369*pull,base-264,1.296,5);
  const gx=sight(f,1476-261*pull,'right',f.panel?211:187);
  const ht=281+663*(1-pull);
  const gy=base+52+80*(1-pull);
  shadow(c,gx,gy,ht);
  keeper(c,t,gx,gy,ht,{action:'wave',back:true,progress:1,wind:.82,
    turn:.46,facing:-1,look:-.13-.28*pull});
  if(pull>.49)asters(c,t,513,gy+83,1181,1.49-.62*pull,37715);
  seeds(c,t,27,-1);
}
