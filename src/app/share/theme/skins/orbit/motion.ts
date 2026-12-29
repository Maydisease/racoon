import type {LockMotion} from '../../lock-motion';

type Pen = CanvasRenderingContext2D;
const {sin, cos, PI} = Math;
const turn = 2 * PI;
const stars = [[212, 219], [745, 151], [1684, 689], [551, 390], [102, 191], [498, 70]];
// The atlas contains the bus, dish, solar array, a crescent, a diffraction star and a soft halo at 3×.
function glint(c: Pen, img: HTMLImageElement, x: number, y: number, size: number, alpha: number, glow = false) {
  c.globalAlpha = alpha;
  if (glow) c.drawImage(img, 834, 546, 210, 210, x-size/2, y-size/2, size, size);
  else c.drawImage(img, 1305, 294, 318, 318, x-size/2, y-size/2, size, size);
  c.globalAlpha = 1;
}

function probe(c: Pen, img: HTMLImageElement, t: number) {
  // A close flyby. The bus holds its attitude while the array tracks the sun.
  const phase = t * .145;
  const depth = .77 + .065 * sin(phase);
  c.save();
  c.translate(322 + 111*sin(phase) + 25*sin(2*phase), 456 - 69*sin(phase) + 44*(1-cos(phase)));
  c.rotate(-24*PI/180 + .12*sin(phase) + .04*sin(.63*t));
  c.scale(depth, depth);
  const tilt = .91 + .09*cos(t*.46);
  const sweep = (t+1.8) % 10.5;
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, tilt);
    c.drawImage(img, 636, 336, 489, 198, 43, -33, 163, 66);
    // Each cell passes through a narrow band of reflected sunlight.
    for (let j=0; j<12; j++) {
      const x = 66 + 47*Math.floor(j/4) + 11*(j%4);
      const d = (x+5)*side - (sweep*196-237);
      if (Math.abs(d)>40) continue;
      c.fillStyle = '#ffdfab';
      c.globalAlpha = .49*(1+cos(d*PI/40))*.5;
      c.fillRect(x+.5, -30, 10, 60);
    }
    c.restore();
  }
  c.fillStyle = '#eaa867';
  c.fillRect(-50, -3, 100, 6);
  c.fillRect(-51, 17, 102, 3);
  c.fillRect(38, -24, 7, 10);
  c.drawImage(img, 72, 42, 552, 636, -64, -101, 184, 212);
  c.save();
  c.translate(3,-37);
  c.rotate(.314 + .26*sin(.5*t) + .04*sin(.92*t));
  c.drawImage(img, 675, 36, 300, 207, -50, -64, 100, 69);
  c.restore();
  glint(c,img,73,-98,66,.24+.73*Math.pow(.5+.5*cos(2.6*t),12));
  glint(c,img,-205,-31*tilt,106,.3+.6*Math.pow(.5+.5*cos(.6*t),6));
  glint(c,img,-2,-2,22,.22+.25*Math.sin(1.4*t)**2,true);
  c.restore();
}

// Project a set of latitude bands and particles into the same inclined equator
// as the print. At the limb the strokes foreshorten, then slip behind the disc.
const bands = Array.from({length: 64}, (_,i) => {
  const y = -369 + (i*107 % 722);
  return {y, radius: Math.sqrt(400**2-y**2), rate: .059 + .013*sin(y*.06), width: 1+i%4};
});
const ice = Array.from({length: 88}, (_,i) => {
  const r = 581 + (i*181 % 381);
  return {r: r>798 && r<823 ? 831 : r, rate: .119*(600/r)**1.5, phase: i*2.39996};
});

function saturn(c: Pen, img: HTMLImageElement, t: number) {
  c.save();
  c.translate(1430,211);
  c.rotate(-23*PI/180);
  c.scale(1.05,1.05);
  c.save();
  c.beginPath();
  c.arc(0,0,399,0,turn);
  c.clip();
  for (const b of bands) {
    const a = b.rate*t + b.y*.43;
    if (cos(a) < .15) continue;
    const x = sin(a)*b.radius;
    const y = b.y+.17*b.radius*cos(a);
    // Leave the near half of the rings uninterrupted.
    if (y>0 && Math.hypot(x, y/.178) < 1040) continue;
    c.save();
    c.translate(x,y);
    c.rotate(Math.atan(-.17*Math.tan(a)));
    c.scale(cos(a)*.15*b.radius,b.width*.72);
    const light = Math.max(0,Math.min(1, (y*.6-x-135)/190));
    c.globalAlpha = (.012+.12*light) * cos(a);
    c.fillStyle = b.width>2 ? '#fead6c' : '#fff2c0';
    c.beginPath();
    c.arc(0,0,1,0,turn);
    c.fill();
    c.restore();
  }
  c.restore();

  for (const grain of ice) {
    const a = grain.phase + grain.rate*t;
    const x = grain.r*cos(a), y = grain.r*.178*sin(a);
    const visibility = y < 0 ? Math.min(1,(Math.hypot(x,y)-405)/42) : 1;
    if (x>420 || visibility<=0) continue;
    const flash = (.5+.5*sin(1.35*t+grain.phase*5))**5;
    c.strokeStyle = '#fff8c4';
    c.lineWidth = 1.6;
    c.globalAlpha = visibility*(.16+.62*flash);
    c.beginPath();
    c.ellipse(0,0,grain.r,.178*grain.r,0,a-.048,a);
    c.stroke();
    if (flash>.1) glint(c,img,x,y,36,(flash-.1)*.71*visibility);
  }
  // Lens glimmer anchored to the exact point where the ring crosses the sunlit limb.
  glint(c,img,-379,136,113,.34+.3*sin(t*1.3));
  glint(c,img,-379,136,214,.17+.12*sin(.73*t),true);
  c.restore();
}

function meteor(c: Pen, img: HTMLImageElement, t: number) {
  if (t>1) return;
  const x=810-510*t, y=27+224*t;
  c.save();
  c.translate(x,y);
  c.rotate(-.414);
  const trail=c.createLinearGradient(0,0,194,0);
  trail.addColorStop(0,'#fffee3');
  trail.addColorStop(.25,'#ffd997a0');
  trail.addColorStop(1,'#ffc9ae00');
  c.fillStyle=trail;
  c.globalAlpha = sin(PI*t)**2;
  c.beginPath();
  c.moveTo(0,-1.5);
  c.lineTo(194,0);
  c.lineTo(0,1.5);
  c.fill();
  glint(c,img,0,0,52,c.globalAlpha);
  c.restore();
}

export const motion: LockMotion = {
  width: 1800, height: 1000, background: 'base.webp', layers: ['satellite.webp'],
  draw(c,t,[img]) {
    for (const [x,y] of stars) glint(c,img,x,y,64,.52*(.5+.5*sin(x+t*(.72+y*.001)))**3);
    saturn(c,img,t);
    meteor(c,img,(t+11.1)%15.8);
    const moon = (x: number,y: number,r: number) => c.drawImage(img,1038,15,294,294,x-r,y-r,2*r,2*r);
    moon(419+60*sin(.062*t),152-22*sin(.062*t),43);
    moon(1169+97*sin(.11*t),639-37*sin(.11*t),23.5);
    moon(189-53*sin(.083*t),628+17*sin(.083*t),9.2);
    probe(c,img,t);
  },
};
