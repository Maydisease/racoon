import {Brush, randomStream} from '../../scenery/paint';
import {reach} from '../../scenery/direction';
import type {SeaShot} from './direction';

// Three reefs interrupt successive crests at different angles. The wall of
// water must pass behind the concrete. Only the wind-blown tips clear it.
const rocks = [
  {x:417, y:856, width:74, height:160, delay:.06, bend:.29},
  {x:533, y:923, width:118, height:279, delay:.21, bend:-.31},
  {x:722, y:1011, width:151, height:282, delay:.59, bend:-.57},
];
const crests = [
  {time:9.906, force:1, fall:1.78},
  {time:10.932, force:.684, fall:1.48},
  {time:12.178, force:.427, fall:1.21},
];

function impacts() {
  // A fixed set of parameters keeps contact points identical in the paint
  // and particle passes. Emit literals, rather than indexing uniform arrays
  // in every fragment of the foreground.
  return rocks.map(({x,y,width,height,delay,bend},i) => {
    const steps = crests.map(({time,force,fall}) =>
      `      wave(time-${(time+delay).toFixed(3)},${fall},${force.toFixed(3)})`);
    return `
    {
      vec2 kick = ${steps.join('+\n')};
      color = crest(color,shore-vec2(${x}.,${y}.),vec2(${width}.,${height}.),kick,${bend},${i*7.43+1.2});
    }`;
  }).join('');
}

export const shoreSpray = `
vec2 wave(float dt, float lifetime, float force) {
  float u = clamp(dt/lifetime,0.,1.);
  float rise = 4.*u*(1.-u);
  return vec2(rise*force*(1.36-.79*u),u*rise*force);
}
vec3 crest(vec3 base, vec2 p, vec2 scale, vec2 kick, float bend, float seed) {
  if (kick.x<=.002) return base;
  float h = -p.y/scale.y;
  float air = clamp(h,0.,1.);
  float tx = p.x/scale.x;
  float x = tx-bend*air+air*air*.37;
  if(abs(x)>2.05 || h>1.59 || h<-.23) return base;
  vec2 u = vec2(x/(.74+.97*air),h);
  float age = beat-9.906;
  vec2 flow = vec2(u.x*5.+seed+.28*age, (u.y-kick.x)*7.-1.64*age);
  vec4 curl = noise4(flow);
  vec4 splash = noise4(flow*2.88+curl.zw*1.51);
  vec4 foam = noise4(flow*6.7+splash.yw*1.36);
  vec4 mist = noise4(flow*21.-splash.zw*.65);
  float tongue = noise4(vec2(u.x*31.+seed,flow.y*.811)).g;
  float bars = noise4(vec2(u.x*71.+curl.z*5.,flow.y*1.67)).w;
  float index = curl.x*.61+splash.x*.44+foam.x*.26+mist.g*.23+tongue*.34+bars*.17;
  float outline = exp(-sq(.866*x))*(.67+.17*sin(u.x*13.+seed)+.25*index+.26*tongue);
  float mouth = max(.03,kick.x*outline);
  float surface = (mouth-h)/(.23+mouth);
  float lip = surface+.23*index+.072*bars;
  float mass = smoothstep(-.057,.019,lip);
  float fluff = smoothstep(.28,.41,index)*smoothstep(-.39,.01,lip);
  float rip = smoothstep(.41,.66,-index+air*kick.y);
  float shadow = smoothstep(.089,.41,lip+.148*splash.w-.21*curl.y-.26*tongue);
  float foot = smoothstep(-.125,.08,h+.051*foam.y)*smoothstep(.03,.2,mouth);
  float cover = foot*clamp(.98*mass+.84*fluff-rip*.61,0.,1.);
  // Two opaque shades in the rolling face with a thinner rose transition.
  float glitter = smoothstep(.042,.359,.81*curl.w+.59*splash.z+.32*mist.y+foam.r*.57);
  vec3 violet = mix(vec3(.386,.144,.287),vec3(.861,.424,.455),glitter);
  vec3 white = mix(vec3(1.02,.778,.677),vec3(1.15,1.08,.962),.45+.48*glitter+.23*bars);
  vec3 water = mix(white,violet,shadow*(.38+.45*glitter));
  water += vec3(.182,.117,.049)*smoothstep(.28,.51,bars+.56*foam.b);
  float gauze = .34*foot*smoothstep(-.58,.28,lip)*clamp(.77+splash.w,0.,1.);
  return mix(mix(base,white,gauze),water,cover);
}
vec3 seaWall(vec3 color, vec2 position) {
  if(beat<9.9 || beat>14.) return color;
  vec2 shore = local(position,nearPose);
  if(shore.x<231. || shore.x>1070. || shore.y<450.) return color;
  float time = beat;
  ${impacts()}
  return color;
}
`;

const random = randomStream(62433);
const beads = rocks.map(rock=>Array.from({length:142},()=>{
  const outward = random()*2-1;
  return {
    delay: random()*.354,
    speed: .45+random()*.91,
    vx: (outward*1.7+rock.bend)*rock.width,
    vy: rock.height*(1.32+random()*1.44)*(1-.45*Math.abs(outward)),
    size: .44+random()**3*2.34,
    origin: (random()-.56)*rock.width*.91,
    white: random()>.29,
  };
}));

export function shards(ctx: Brush, {beat}: SeaShot) {
  if(beat<9.9 || beat>15) return;
  ctx.save();
  ctx.lineCap='round';
  for(const {time,force,fall} of crests) {
    for(let i=0;i<rocks.length;i++) {
      const rock = rocks[i];
      const elapsed = beat-time-rock.delay;
      if (elapsed<0 || elapsed>fall+.36) continue;
      ctx.globalAlpha = reach(elapsed,0,.23,fall*.86,fall+.35)*(.62+.32*force);
      for(const drop of beads[i]) {
        const age = elapsed-drop.delay;
        if(age<0 || age>fall) continue;
        const gravity = 451;
        const ux = drop.vx*force - age*114;
        const uy = -drop.vy*Math.sqrt(force)+age*gravity;
        const x = rock.x+drop.origin+age*(drop.vx*force-age*57);
        const y = rock.y+age*uy;
        if (y>rock.y-29 || x<213) continue;
        const len = .0069*drop.speed;
        const dy = (uy+age*gravity)*len;
        const dx = (ux-age*114)*len;
        const w = drop.size*(.98-.48*age/fall);
        ctx.strokeStyle = drop.white?'#fffbe1':'#fed3ac';
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x-dx,y-dy);
        ctx.lineTo(x+dx,y+dy);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
