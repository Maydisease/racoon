import {Brush, randomStream} from '../../scenery/paint';
import {ease, project, reach} from '../../scenery/direction';
import {spanOffset} from '../../scenery/stage';
import type {EclipseShot} from './direction';

// Dust pours down the retreating rock face. Coarser flow travels out of
// the rift while a separate, hotter updraught lifts the finer ash. The
// bridge and the lower rock spurs stand in front of the entire cloud.
export const eruption = `
float bell(float x) { return exp(-x*x); }
vec3 ashFall(vec3 col, vec2 p, vec2 stone, vec2 ledge) {
  if (rupture<=.001 || p.x<468. || p.y<164.) return col;
  float h = ledge.y-.25*(ledge.x-1010.);
  float y = 709.-h;
  float slope = ledge.x-.38*(h-500.);
  float s = bell((slope-874.)/116.)+.76*bell((slope-1063.)/96.)
                    +.9*bell((slope-1277.)/87.);
  // The same currents drag the texture at all scales. Motes break away
  // from the illuminated edge and fade before crossing the lower deck.
  vec2 uv = vec2(ledge.x*.008+t*.21,h*.013+t*.73);
  vec4 roll = noise4(uv);
  vec4 curl = noise4(uv*2.69+1.84*roll.yz);
  vec4 grit = noise4(uv*7.57+2.2*curl.zw+roll.xy);
  vec2 dry = noise4(uv*21.3+curl.xy).xz;
  float n = .52*roll.x+.385*curl.y+.297*grit.x+.158*dry.x;
  float level = (1.-smoothstep(725.,789.,stone.y))*smoothstep(172.,371.,p.y);
  float turbulent = .63*n+.19*roll.g+.163*curl.w;
  float height = smoothstep(-.2,.68,(1.-y/268.)+.94*turbulent);
  float residue = level*rupture*s;
  float veil = smoothstep(-.19,.64,.36*height+turbulent)*residue;
  float ember = smoothstep(.024,.48,.21-turbulent+.21*curl.x+.13*dry.y);
  vec3 red = mix(vec3(.208,.032,.091),vec3(.838,.171,.062),ember);
  red += vec3(.341,.208,.029)*smoothstep(.12,.47,.081+curl.z*.36+.136*grit.y);
  red += vec3(.187,.104,.041)*morning;
  col = mix(col,red,.86*veil*height);
  float glare = .669*residue*height*height*bell((h-614.)/125.);
  col += vec3(.4,.083,.028)*glare;
  // Bright discrete sparks, carried in thin streams rather than drifting
  // in screen space. Narrow marks lengthen with the fall.
  float fall = sqrt(max(0.,h-362.))*.93-beat*2.31;
  vec2 streak = vec2(slope*.225,fall);
  vec2 pellets = noise4(streak+vec2(.7*roll.y,.36*roll.z)).xy;
  float shards = noise4(vec2(streak.x*.69,fall*2.75)).b;
  float sparks = smoothstep(.429,.537,pellets.r+.57*pellets.y+.24*shards)
      *height*residue*smoothstep(362.,391.,h);
  return col+vec3(1.,.44,.037)*sparks;
}
`;

const rand = randomStream(39925);
const veins = [
  [789,437,11.28], [866,507,10.9], [931,571,10.34], [1026,432,11.84],
  [1061,515,11.21], [1091,567,10.33], [1252,481,10.53], [1294,524,10.26],
];
const chips = veins.flatMap(([x,y,onset])=>Array.from({length:29},(_,i)=>{
  const h = 1.6+rand()**3*13.3;
  return {
    x:x+rand()*37-18,y:y+rand()*38-19, delay:onset+rand()*3.1,
    vx:-24-rand()*73, vy:-23-rand()*59,
    age:1.51+rand()*.89, spin:(rand()-.56)*6.2,
    radius:h, size:.31+.61*rand(), face:rand(), hot:i%6===0,
  };
}));

export function rockfall(ctx:Brush, shot:EclipseShot) {
  const {beat,rear,extra} = shot;
  if(beat<10.26 || beat>17.35) return;
  ctx.save();
  ctx.lineJoin='round';
  for (const rock of chips) {
    const dt = beat-rock.delay;
    if(dt<0 || dt>rock.age) continue;
    const [x,y] = project(rear,rock.x+spanOffset(rock.x,extra),rock.y);
    const px = x+rock.vx*dt;
    const py = y+dt*(rock.vy+dt*134);
    const fade = 1-ease(640.,746.,py);
    if(fade<=0) continue;
    ctx.save();
    ctx.globalAlpha = reach(dt,0,.16,rock.age*.46,rock.age)*fade;
    ctx.translate(px,py);
    ctx.rotate(rock.face+rock.spin*dt);
    ctx.scale(rock.radius,rock.radius*rock.size);
    ctx.fillStyle=rock.hot ? '#ff9c3e':'#1d0c11';
    ctx.beginPath();
    ctx.moveTo(-.69,.17);
    ctx.lineTo(-.17,-.55);
    ctx.lineTo(.39,-.37);
    ctx.lineTo(.58,.32);
    ctx.lineTo(-.34,.59);
    ctx.fill();
    ctx.fillStyle=rock.hot ? '#fffecb':rock.face>.43?'#99361c':'#5d1b18';
    ctx.beginPath();
    ctx.moveTo(-.69,.17);
    ctx.lineTo(-.17,-.55);
    ctx.lineTo(.39,-.37);
    ctx.lineTo(-.18,-.08);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
