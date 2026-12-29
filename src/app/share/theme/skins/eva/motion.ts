import {shards, shoreSpray} from './breakers';
import {ocean} from './ocean';
import {atmosphere} from './atmosphere';
import {paintedMotion} from '../../scenery/stage';
import {randomStream} from '../../scenery/paint';
import {shedWater} from './drainage';
import {unfurl} from './sails';
import {wakeHull} from './hangar';
import {scatter} from './letters';
import {letter} from './letter';
import {planes} from './planes';
import {mount} from '../../scenery/direction';
import {seaShot} from './direction';
import {animateRing} from './ring';
import {animateSeawall} from './seawall';

const fragment = atmosphere + ocean + shoreSpray + `
vec3 scene(vec2 p, vec2 position) {
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec3 col = p.y >= 740. ? sea(p,position,dx,dy) : sky(p,position,dx,dy);
  col = sprayFans(col,p);
  col = over(col,iron(position,p));
  col = seaWall(col,position);
  return over(col,coast(position,p));
}
`;

const spray=randomStream(1703);
const glints=Array.from({length:436},()=>({
  depth:spray(), offset:spray()+spray()-1, phase:spray()*6.28, size:.27+.74*spray(),
}));

export const motion = paintedMotion({
  painters: planes,
  worker: () => new Worker(new URL('./scene.worker', import.meta.url), {type: 'module'}),
  fragment,
  sample: seaShot,
  illuminate(ctx, {seconds,light,extra}, layer) {
    if(layer!==3) return;
    const {sunset,charge,raised,surge,blaze}=light;
    if(sunset+charge<=0) return;
    const x=1225-102*raised-18*surge+extra, y=697-99*raised;
    ctx.save();
    // Light the backdrop before drawing the hull and the pier. Neither
    // the disc nor its shaft of light can bleed through the steel.
    const dusk=ctx.createLinearGradient(0,0,0,992);
    dusk.addColorStop(0,'#2c2378');
    dusk.addColorStop(.56,'#a9295b');
    dusk.addColorStop(.74,'#f87d4e');
    dusk.addColorStop(.76,'#78227c');
    dusk.addColorStop(1,'#4e2672');
    ctx.globalAlpha=.68*sunset;
    ctx.fillStyle=dusk;
    ctx.fillRect(0,0,1586+extra,992);
    ctx.globalAlpha=.33*charge;
    ctx.fillStyle='#111337';
    ctx.fillRect(0,0,1586+extra,992);
    ctx.globalCompositeOperation='lighter';
    const halo=ctx.createRadialGradient(x,y,20,x,y,616);
    halo.addColorStop(0,'#ffca80');
    halo.addColorStop(.13,'#ff9049bf');
    halo.addColorStop(.58,'#ff662b31');
    halo.addColorStop(1,'#ff481800');
    ctx.globalAlpha=Math.min(1,sunset+.48*blaze);
    ctx.fillStyle=halo;
    ctx.fillRect(x-620,y-620,1240,1240);
    ctx.globalAlpha=sunset;
    ctx.fillStyle='#fff6c7';
    ctx.beginPath();
    ctx.arc(x,y,46,0,Math.PI*2);
    ctx.fill();
    // Sun glitter breaks into wider, less regular streaks near the pier.
    for(const {depth:f,offset,phase,size} of glints) {
      const t=seconds*(2+f)+phase;
      const shift=offset*(49+110*f)+11*Math.sin(t);
      const length=(12+65*f)*size*(.71+.41*Math.sin(t));
      ctx.globalAlpha=sunset*(.42+.35*Math.cos(t));
      ctx.fillRect(x+shift-length/2,741+f*253+.9*Math.sin(t),length,.73+f*.94);
    }
    ctx.restore();
  },
  animate(ctx, shot) {
    shedWater(ctx,shot);
    unfurl(ctx,shot);
    ctx.save();
    mount(ctx, shot.distant);
    ctx.translate(shot.extra, 0);
    animateRing(ctx, shot);
    wakeHull(ctx, shot);
    ctx.restore();
    scatter(ctx,shot);
    ctx.save();
    mount(ctx, shot.near);
    shards(ctx,shot);
    animateSeawall(ctx, shot);
    ctx.restore();
    letter(ctx,shot);
  },
});
