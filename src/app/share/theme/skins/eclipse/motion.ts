import {paintedMotion} from '../../scenery/stage';
import {planes} from './planes';
import {mount, project} from '../../scenery/direction';
import {bloom} from './fire';
import {eclipseShot} from './direction';
import {animateCitadel} from './citadel';
import {animateFlock} from './flight';
import {animateBridge} from './bridge';
import {arches} from './bridge/arches';
import {standards} from './citadel/standards';
import {beacons} from './citadel/beacons';
import {answer} from './citadel/vigil';
import {startle} from './ravens';
import {kindling, updraft, valleyLights} from './updraft';
import {eruption, rockfall} from './eruption';
import {sun} from './sun';

const fragment = `${sun}
${eruption}
vec4 fortress(vec4 rock,vec2 stonePoint,float shade,vec2 roll) {
  float warm = 1.-smoothstep(200.,615.,stonePoint.y);
  vec2 chisel = noise4(stonePoint * vec2(.7,.39)).xy;
  vec3 base = rock.rgb;
  rock.rgb *= vec3(1.198,1.196,1.24) + warm*.115;
  rock.rgb += rock.a * (vec3(.022,.012,.011) + (chisel.x+chisel.y) * .047);
  float silver = smoothstep(.19,.75,base.g);
  rock.rgb = inShadow(rock.rgb,shade);
  rock.rgb += vec3(.31,.204,.135)*silver*shade;
  // Buried seams and not the surrounding granite carry a slow pulse.
  float seam = smoothstep(.28,.56, base.r - 1.68*base.g);
  float burn = .5+.5*cos(stonePoint.y*.044 - t*2.5 + 4.*roll.y + stonePoint.x*.014);
  float phase = stonePoint.y-725.+(beat-7.17)*81.;
  float pressure = rupture*(1.6*bell(phase/122.)+.63*bell((phase-149.)/104.));
  rock.rgb += vec3(.71,.138,.02)*seam*(.3+burn*.52+chorus*.65+pressure*.75);
  rock.rgb += vec3(.57,.272,.024)*pressure*seam*(.73+.31*burn);
  rock.rgb += vec3(.21,.028,.027)*strain*(burn+.53)*seam;
  rock.rgb += (vec3(.17,.12,.036) + vec3(.07,.026,.024)*crown)*silver*morning;
  rock.rgb += base*chorus*vec3(.45,.095,.026);
  return rock;
}

vec3 scene(vec2 p, vec2 position) {
  vec2 stonePoint = local(position,farPose);
  vec2 spirePoint = local(position,rearPose);
  vec2 stepPoint = local(position,nearPose);
  // The umbra travels from the west. The city's high relief goes dark
  // before the red floor of the valley and the last steps by the guard.
  float track = clamp((p.x + .54*p.y - 340.)/1840.,0.,1.);
  float shade = smoothstep(.53*track,.45+.55*track,sunless);
  vec3 sky = blackSun(p,heavens(p,shade));
  vec2 valleyAt = (p - vec2(840.,735.))/(1. + .031*closeIn + .036*morning) + vec2(840.,735.);
  vec4 valley = middleAt(valleyAt);
  valley.rgb *= vec3(1.045,1.025,1.075);
  vec3 mistTint = mix(vec3(.994,.379,.24),vec3(.42,.079,.092),shade);
  float floorMist = smoothstep(556.,906.,p.y);
  vec2 current = vec2(p.x*.006+t*.17,p.y*.026-t*.119);
  vec2 roll = noise4(current).xy;
  float vapour = roll.x*.64 + noise4(current*2.1+roll*.58).y*.37;
  vec3 floorColour = inShadow(valley.rgb,shade);
  // Ember seams still cast light through banks of volcanic mist at totality.
  floorColour += vec3(.228,.035,.016)*pow(max(0.,valley.r),3.)*shade;
  floorColour += vec3(.067,.236,.043) * valley.r*valley.r*morning;
  valley.rgb = mix(floorColour,mistTint*valley.a,floorMist*(.127+.29*vapour));
  vec3 col = over(sky,valley);

  vec4 spire = frontAt(spirePoint);
  vec4 base = subjectAt(stonePoint);
  col = over(col,fortress(spire,spirePoint,shade,roll));
  col = ashFall(col,p,stonePoint,spirePoint);
  col = over(col,fortress(base,stonePoint,shade,roll));

  vec4 stair = foregroundAt(stepPoint);
  float illumination = (.45+1.76*fire) * exp(-length(stepPoint-vec2(wickX,wickY))*.012);
  vec3 lit = stair.rgb * (vec3(1.06,1.046,1.07) - shade*vec3(.6,.6,.43)
           + illumination*vec3(1.84,1.24,.66) + morning*vec3(.49,.49,.14));
  stair.rgb = lit + vec3(.115,.069,.012) * illumination*stair.a;
  if(lantern>.002) {
    vec2 r = stepPoint-vec2(lanternX,lanternY);
    float size = lampScale*47.;
    float pool = exp(-length(r*vec2(.67,.84))/size);
    float gleam = exp(-dot(r,r)/(size*size*.64));
    float edge = smoothstep(.051,.39,stair.r);
    stair.rgb += stair.a*vec3(1.,.437,.127)*(pool*.69*edge+.31*gleam)*lantern;
  }
  return over(col,stair);
}
`;

export const motion = paintedMotion({
  painters: planes,
  rearLayer: 3,
  worker: () => new Worker(new URL('./scene.worker', import.meta.url), {type: 'module'}),
  fragment,
  sample: eclipseShot,
  illuminate(ctx, {light,near,extra}, layer) {
    const {sunless, morning, crown, lantern, lampScale, lanternX, lanternY} = light;
    const width = 1586+extra;
    if (layer===2 && morning+crown>0) {
      ctx.save();
      ctx.translate(366.8,208.5);
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha=.59*morning+.34*crown;
      const g=ctx.createRadialGradient(0,0,0,0,0,848);
      g.addColorStop(0,'#ffc96900');
      g.addColorStop(.132,'#ffc96900');
      g.addColorStop(.149,'#ffc969');
      g.addColorStop(.18,'#ffa73681');
      g.addColorStop(1,'#ff692000');
      ctx.fillStyle=g;
      ctx.fillRect(-368,-214,1220,1016);
      for(let i=0;i<63;i++) {
        const angle=.51+.032*i+.089*Math.sin(i*7.6+.19*light.beat);
        ctx.save();
        ctx.globalAlpha*=.21+.19*Math.sin(12.1*i);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(116,0);
        ctx.lineTo(848,47*Math.sin(7.1*i));
        ctx.lineTo(848,64*Math.sin(5.61*i));
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    if(layer===4 && sunless>0) {
      ctx.save();
      ctx.fillStyle='#130d26';
      ctx.globalAlpha=.63*sunless;
      ctx.fillRect(0,0,width,992);
      ctx.restore();
    }
    if(layer===5 && lantern>0) {
      const [x,y]=project(near,lanternX,lanternY);
      bloom(ctx,x,y,59*lampScale*near[0],.52*lantern);
    }
  },
  animate(ctx, shot) {
    const {seconds, extra} = shot;
    valleyLights(ctx, shot);
    arches(ctx, shot);
    animateFlock(ctx, shot);
    for (const upper of [true,false]) {
      ctx.save();
      mount(ctx, upper ? shot.rear : shot.distant);
      beacons(ctx, shot, upper);
      standards(ctx, shot, upper);
      if(!upper) answer(ctx, shot);
      ctx.translate(extra, 0);
      animateCitadel(ctx, seconds, extra, upper);
      ctx.restore();
    }
    rockfall(ctx,shot);
    startle(ctx, shot);
    kindling(ctx, shot);
    ctx.save();
    mount(ctx, shot.near);
    animateBridge(ctx, shot);
    ctx.restore();
    updraft(ctx, shot);
  },
});
