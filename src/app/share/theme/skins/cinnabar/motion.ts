import type {LockMotion} from '../../lock-motion';

type Pen = CanvasRenderingContext2D;
const {sin, cos, PI} = Math;
const lanterns = [[146,169,2.48], [390,116,1.5], [1510,192,3.48], [1280,109,1.48]];
const windows = [[54,509], [535,509], [442,402], [618,622], [1110,673], [1236,643], [1309,670]];
const flock = [.76,.48,.31];
const reflections = Array.from({length: 86}, (_,i) => ({
  x: 1160 + i*107 % 165, y: 711 + i*89 % 159, length: 5 + i*67 % 86, phase: i*2.392,
}));

function lantern(c: Pen, t: number, x: number, y: number, s: number, silk: HTMLImageElement, halo: HTMLImageElement) {
  // Wind reaches the near eaves first. The spindle, flame and silk fringe
  // have different inertia; the top of the cord must never leave its hook.
  const wind = t - x*.0014;
  const phase = wind * (1.29 + .19/s) + .55*sin(t*.48+x);
  const angle = .051*sin(phase) + .021*sin(wind*.77);
  const fire = .81 + .09*sin(3.1*t+x) + .06*cos(6.1*t+x) + .04*cos(10.1*t+s);
  c.save();
  c.translate(x, -14);
  c.rotate(angle);
  c.scale(s,s);
  c.translate(0,(y+14)/s);
  c.lineWidth = 1.38;
  c.strokeStyle = '#d16e39';
  c.beginPath();
  c.moveTo(0, -(y+14)/s);
  c.lineTo(0,-17);
  c.stroke();
  c.rotate(-.55*angle + .03*sin(phase-.58));
  c.globalAlpha = fire;
  c.drawImage(halo,-60,-60,120,120);
  c.globalAlpha = 1;
  c.drawImage(silk,-17,-21,34,42);
  c.globalAlpha = .54*fire;
  c.fillStyle = '#fff7b5';
  c.beginPath();
  c.ellipse(.56*sin(5*t+x),.4*sin(phase),1.5+fire,10+fire*2,0,0,2*PI);
  c.fill();
  c.globalAlpha = 1;
  c.translate(0,17);
  c.rotate(.17*sin(phase-.76)+.05*cos(2.8*t+x));
  c.fillStyle = '#e6823a';
  c.fillRect(-.63,0,1.26,5);
  c.fillStyle = '#b92d15';
  c.fillRect(-3,2,6,2.6);
  for (let i=-3; i<=3; i++) {
    c.strokeStyle = i%2 ? '#e7461d' : '#bf3513';
    const tip = 2.5*sin(phase-1.49)+1.3*cos(2.3*t+i*.35+x);
    c.lineWidth = .94;
    c.beginPath();
    c.moveTo(i*.4,4.5);
    c.quadraticCurveTo(i*.62,12, i+tip,20+1.35*cos(i*4+x));
    c.stroke();
  }
  c.restore();
}

function crane(c: Pen, x: number, y: number, s: number, phase: number) {
  // Wing tips flex behind the wrist on each downstroke, with a long glide
  // between the flapping bouts. Screen left is the direction of flight.
  const beating = .5+.5*sin(phase*.14);
  const lift = .63 + beating*(.79*sin(phase)-.46);
  const tip = .72 + beating*(1.04*sin(phase-.75)-.59);
  c.save();
  c.translate(x,y+lift*2);
  c.scale(s,s);
  c.rotate(-.06+.055*sin(phase*.15));
  for (const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    c.fillStyle = side<0 ? '#411d22' : '#24141c';
    c.beginPath();
    c.moveTo(-6,0);
    c.quadraticCurveTo(8,-19*lift-5,23,-20*lift-4);
    c.quadraticCurveTo(39,-19*tip-5,49,-25*tip);
    c.lineTo(43,-19*tip);
    c.lineTo(46,-18*tip);
    c.quadraticCurveTo(30,-8*tip,20,-10*lift);
    c.lineTo(6,3);
    c.fill();
    c.restore();
  }
  c.fillStyle = '#27121c';
  c.beginPath();
  c.moveTo(-43,0);
  c.lineTo(-29,-3);
  c.quadraticCurveTo(-21,-4,-15,-2);
  c.bezierCurveTo(-10,-2,0,-10,15,-1);
  c.lineTo(34,4);
  c.lineTo(15,3);
  c.quadraticCurveTo(1,7,-16,0);
  c.fill();
  c.restore();
}

function lake(c: Pen, t: number) {
  c.save();
  // The lower shoreline clips the moon path, even as the ripples expand.
  c.beginPath();
  c.moveTo(673,707);
  c.lineTo(1410,707);
  c.lineTo(1350,778);
  c.lineTo(1212,850);
  c.lineTo(910,882);
  c.lineTo(673,776);
  c.clip();
  for (const r of reflections) {
    const wave = r.phase + t*1.74 + sin(t*.71+r.x);
    const x = r.x + 11*cos(wave*.55);
    const y = r.y + 3*sin(wave);
    const length = r.length*(.72+.28*cos(wave));
    c.globalAlpha = .25+.17*sin(wave+.22*r.y);
    c.fillStyle = '#ffbf61';
    c.beginPath();
    c.moveTo(x-length*.46,y);
    c.lineTo(x+length*.53,y-1);
    c.lineTo(x+length*.26,y+1.8);
    c.fill();
  }
  for (let i=0; i<28; i++) {
    c.globalAlpha = .09+.08*sin(t*1.51+i*5);
    c.fillStyle = '#ffc995';
    c.fillRect(761 + i*103%342 + 17*sin(t*.77+i*2),720+i*29%128,36+i%55,1.2);
  }
  c.restore();
}

export const motion: LockMotion = {
  width: 1600, height: 1000, background: 'base.webp',
  layers: ['silk.webp','warmth.webp','cloud.webp','pines.webp'],
  draw(c,t,[silk,halo,cloud,pines]) {
    c.save();
    c.globalAlpha = .44;
    c.drawImage(cloud,1061-67*sin(.154*t),305+5*sin(.25*t),623,111.7);
    c.globalAlpha = .3;
    c.drawImage(cloud,118-41*sin(.13*t),277+2*sin(.25*t),402.8,72.2);
    c.restore();
    // The birds emerge from behind the nearer pines, bank across the moon
    // and climb away over the left-hand ridge before the next flock arrives.
    const x = 1910-((660+54*t)%2050);
    const height = 428-.178*(1250-x)-82*sin((1250-x)*.004);
    for (let i=0; i<3; i++) {
      crane(c,x-i*101,height+23*i+5*sin(t*.83+i),flock[i],6.4*t+i*2.6);
    }
    lake(c,t);
    for (const [x,y] of windows) {
      c.globalAlpha = .27+.12*sin(t*2.45+x)+.08*sin(4.2*t+y);
      c.drawImage(halo,x-40,y-40,80,80);
    }
    c.globalAlpha = 1;
    c.drawImage(pines,1290,306,310,540);
    for (const [x,y,scale] of lanterns) lantern(c,t,x,y,scale,silk,halo);
  },
};
