import type {Brush} from '../../../scenery/paint';
import {reach} from '../../../scenery/direction';
import {spanOffset} from '../../../scenery/stage';
import type {EclipseShot} from '../direction';

// The hoisted colours repeat the swallowtail carried on the broken bridge.
// Arc length is fixed. The cloth gathers towards the pole in the lull.
function banner(ctx: Brush, shot: EclipseShot, anchor: number, top: number, length: number,
                depth: number, cue: number, pattern: number) {
  const {seconds,extra,beat,wind,light} = shot;
  const x = anchor+spanOffset(anchor,extra);
  const up = reach(beat,cue,cue+1.43,22.3,29.9);
  const height = 6.5 + up * depth * .75;
  const spread = .16 + (.55 + .091*Math.cos(pattern*4))*up + .144*wind;
  const drop = .84 + .093*pattern - spread*spread;
  const phase = seconds*(3.31+pattern*.123) + pattern;
  const tip = Math.sin(phase)*3.18 + 2*Math.sin(phase*1.61);
  ctx.save();
  ctx.translate(x,top);
  ctx.lineWidth = 1.18 + depth*.032;
  ctx.strokeStyle = '#140b10';
  ctx.beginPath();
  ctx.moveTo(0,3);
  ctx.lineTo(0,-height-5);
  ctx.stroke();
  ctx.fillStyle = '#d2824d';
  ctx.fillRect(-1.1,-height-4,.85,height+7);
  ctx.fillRect(-.76,-height-5,1.46,3.43);
  ctx.translate(0,-height);
  const point = (u: number, v: number, start = false) => {
    const wave = phase - u*7.1 + v*.52;
    const space = Math.sin(wave)*.16 + Math.sin(wave*1.9+u)*.051;
    const shift = .08*Math.cos(wave)+.044*Math.cos(wave*2.3);
    const dist = u * length;
    const sag = (drop*.55-.19*wind) * dist + tip*u;
    const lateral = depth * v * (.34+.66*up);
    const fray = u*.79*Math.sin(u*251 + pattern)*Math.cos(u*114);
    const a = -dist*(spread+shift*.39) - lateral*.08*u;
    const b = sag+lateral + u*space*length*.54+fray;
    if (start) ctx.moveTo(a,b);
    else ctx.lineTo(a,b);
  };
  ctx.beginPath();
  for (let i=0;i<=69;i++) point(i/69,0);
  point(.83,.116); point(.89,.21); point(.777,.18); point(.816,.267);
  point(.66,.321); point(.74,.332); point(.57,.469); point(.68,.535);
  point(.74,.479); point(.70,.588); point(.87,.624); point(.79,.67);
  point(.85,.69); point(.8,.74); point(.941,.816); point(.86,.86);
  point(.984,.977);
  for(let i=66;i>=0;i--) point(i/69,1);
  ctx.closePath();
  for (const u of [.43,.572,.683,.748]) {
    const rag = .29 + .141*Math.cos(u*431);
    point(u,rag,true); point(u+.052,rag-.09); point(u+.107,rag-.08);
    point(u+.055,rag-.04); point(u+.035,rag+.053);
    ctx.closePath();
  }
  ctx.closePath();
  ctx.fillStyle='#681116';
  ctx.fill('evenodd');
  ctx.strokeStyle='#250910';
  ctx.stroke();
  ctx.clip('evenodd');
  // Woven satin highlights are clipped into the hem and the long folds.
  const stripe = (v:number, width:number, ink:string) => {
    ctx.beginPath();
    for (let i=0;i<=29;i++) point(i/29,v);
    ctx.strokeStyle=ink;
    ctx.lineWidth=width;
    ctx.stroke();
  };
  ctx.globalAlpha = .33+.67*up;
  stripe(.25,depth*.36,'#af2413');
  stripe(.66,depth*.32,'#450d10');
  stripe(.79,depth*.051,'#fd7830');
  stripe(.046,1.2,'#ee7034');
  stripe(.367,.79,'#ff9b52');
  // The same travelling fold alternates between the lit and unlit side.
  for (let k=0;k<5;k++) {
    const v = .167*k+.064*Math.sin(pattern+k*3+phase);
    ctx.beginPath();
    point(v-.12,0); point(v+.019,.07); point(v+.061,.23);
    point(v+.143,.72); point(v+.237,.86); point(v+.085,.85);
    point(v+.027,.53); point(v,.3);
    ctx.closePath();
    ctx.fillStyle='rgba(23,5,11,.32)';
    ctx.fill();
  }
  if (depth<21) { ctx.restore(); return; }
  ctx.globalAlpha *= .5+.23*light.morning;
  ctx.beginPath();
  point(.17,.47); point(.245,.18); point(.33,.52); point(.245,.79);
  ctx.closePath();
  ctx.strokeStyle='#d99651';
  ctx.lineWidth=1.04;
  ctx.stroke();
  ctx.restore();
}

export function standards(ctx: Brush, shot: EclipseShot, upper: boolean) {
  if(!upper) return banner(ctx,shot,740,399,97,14,13.22,7);
  banner(ctx,shot,1308,46,108,17,11.71,1);
  banner(ctx,shot,1193,111,195,39,11.3,3);
  banner(ctx,shot,1156,196,86,14,11.96,2);
  banner(ctx,shot,1017,191,142,24,12.16,4);
  banner(ctx,shot,944,293,88,17,12.48,5);
  banner(ctx,shot,832,308,116,22,12.98,6);
}
