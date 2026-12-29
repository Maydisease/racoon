import {Brush, randomStream} from '../../scenery/paint';
import {ease, project, reach, unit} from '../../scenery/direction';
import {spanOffset} from '../../scenery/stage';
import type {EclipseShot} from './direction';
import {bloom} from './fire';

const random = randomStream(47125);
const cinders = Array.from({length: 250},(_,i) => ({
  x: 245 + random()*1665, y: 759 + random()*380,
  near: i%11===2, index: random(), heat: random(),
  drag: .64 + .78*random(), phase: random()*6.28,
  speed: .084 + .083*random(), size: .72+random()**2.17*3.44,
}));

// A chain of isolated hill towns takes up the call after the gate. The
// coordinates follow the ledges in valley.ts rather than screen space.
const ridges = [
  [1007,896,942,918,10.07],[945,923,873,932,10.54],
  [936,801,907,811,10.35],[906,818,881,845,10.72],
  [860,741,770,751,11.18],[776,748,707,803,11.43],
  [815,722,688,717,11.62],[787,678,704,676,12.05],
  [679,584,628,605,12.22],[577,681,460,686,12.7],
  [608,832,530,828,11.77],[527,829,473,822,12.31],[472,822,434,829,12.65],
];
const hearths = ridges.flatMap(([x,y,x1,y1,start]) => {
  const count = Math.floor(Math.hypot(x1-x,y1-y)/3.14);
  return Array.from({length:count},(_,i) => {
    const f = (i+random())/count;
    return {
      x: x+(x1-x)*f, y:y+(y1-y)*f - random()**2*6.52,
      width:random()*1.7+.74, height:.74+random()**2.1*3.24,
      start: start + f*.66 + random()*.31, phase:random()*7,
    };
  });
});

export function valleyLights(ctx: Brush, shot: EclipseShot) {
  const {beat,seconds,extra,light} = shot;
  if(beat<10 || beat>=28) return;
  const zoom = 1 + .031*light.closeIn + .036*light.morning;
  const fade = 1 - ease(21,28,beat);
  ctx.save();
  for (const point of hearths) {
    const f = ease(point.start,point.start+.4,beat)*fade*(1-.36*light.morning);
    if(!f) continue;
    const x0 = 840+(point.x-840)*zoom;
    const x = x0+spanOffset(x0,extra), y=735+(point.y-735)*zoom;
    ctx.globalAlpha = f*(.75+.22*Math.sin(seconds*3.5+point.phase));
    if (point.width>1.81) bloom(ctx,x,y,5+point.height*3.35,.72);
    ctx.fillStyle='#602219';
    ctx.fillRect(x-.19,y+.4,point.width*1.13,point.height+1.06);
    ctx.fillStyle='#ffc66c';
    ctx.fillRect(x,y,point.width,point.height);
    ctx.fillStyle='#fff4d5';
    ctx.fillRect(x-.21,y,point.width*.5,point.height*.58);
  }
  ctx.restore();
}

/** One falling coal against the darkening valley links the dying sun
 * to the hand protecting the torch. Its flight ends on the moving wick. */
export function kindling(ctx: Brush, shot: EclipseShot) {
  const {beat,near,light} = shot;
  if (beat<.34 || beat>=2.95) return;
  const [wx,wy] = project(near,light.wickX,light.wickY);
  const f = unit((beat-.34)/2.26);
  const point = (v: number) => [
    471+(wx-471)*v+Math.sin(v*Math.PI*1.78)*75*(1-v)**.58,
    273+(wy-273)*(v*.64+.36*v*v)+Math.sin(v*Math.PI*3.3)*9*(1-v),
  ];
  ctx.save();
  ctx.globalAlpha=reach(beat,.34,.65,2.56,2.95);
  const [x,y] = point(f);
  const twinkle = 1 + Math.sin(beat*23)*.17;
  bloom(ctx,x,y,41*twinkle,.91);
  ctx.lineCap='round';
  for (let i=14;i>=0;i--) {
    const a = Math.max(0,f-i*.008);
    const [u,v] = point(a);
    ctx.strokeStyle= i>6 ? '#f04b14' : '#ffbd5a';
    ctx.lineWidth=(1-i/16)*3.54;
    ctx.beginPath();
    ctx.moveTo(u,v);
    const [tx,ty] = point(Math.max(0,a-.009));
    ctx.lineTo(tx,ty);
    ctx.stroke();
  }
  ctx.translate(x,y);
  ctx.rotate(-.83+Math.cos(beat*9)*.73);
  ctx.fillStyle='#ffffd5';
  ctx.beginPath();
  ctx.ellipse(0,0,2.4*twinkle,5.48,0,0,7);
  ctx.fill();
  ctx.restore();
}

export function updraft(ctx: Brush, shot: EclipseShot) {
  const {seconds,beat,light,extra,wind} = shot;
  const roar = reach(beat,9.27,14.3,16.29,22.92);
  const flow = .19 + .22*shot.hit + .59*roar;
  ctx.save();
  ctx.lineCap='round';
  for (const b of cinders) {
    if (b.index > flow) continue;
    const alpha = unit((flow-b.index)*11);
    const life = (b.phase + seconds*b.speed + .27*ease(.64,3.8,beat)
        + .73*ease(12.25,19.95,beat))%1;
    const z = b.near ? 2.4 : 1;
    const swing = Math.sin(life*7+b.phase);
    const x = b.x + spanOffset(b.x,extra) - life*b.drag*(290 + 229*life)*z + 32*swing;
    const y = b.y - life*(299+409*b.drag)*z + 14*Math.cos(life*10+b.phase);
    if (x<0 || x>1586+extra || y<0 || y>992) continue;
    const a = alpha*Math.sin(life*Math.PI)**.55;
    ctx.globalAlpha = a * (b.near ? .88 : .72);
    const size = b.size*z;
    const dx = size*(.51 + .72*wind + .35*swing);
    const hot = b.heat > .31 || light.morning>.63;
    ctx.lineWidth = Math.max(.53, size*(.42+.23*Math.sin(6*seconds+b.phase)));
    ctx.strokeStyle = !hot ? '#160c12' : b.heat>.79 ? '#ffedaa' : '#ff7126';
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x + .96*dx, y+size*.39,x+dx, y+size*1.4);
    ctx.stroke();
    if (hot && size>3.4) bloom(ctx,x,y,size*3.3,.53);
  }
  ctx.restore();
}
