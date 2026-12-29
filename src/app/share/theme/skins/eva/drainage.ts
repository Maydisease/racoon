import {Brush, randomStream} from '../../scenery/paint';
import {project, reach} from '../../scenery/direction';
import {flight, SeaShot} from './direction';

// Ruptured sluices along the lower end of the ship. Water already in the
// air keeps its old velocity when the hull changes altitude or rolls.
const outlets = [
  [1099,601, 9,-23, 8.41,11.9], [1143,558,19,-32, 8.21,11.33],
  [1167,555, 5,-11, 8.96,12.63], [1236,707,12,-12, 7.82,13.07],
  [1256,688,27,3, 8.12,12.14], [1294,656,18,19, 8.57,12.62],
  [1319,661,6,13, 8.23,11.56], [1386,589,8,32, 9.12,12.08],
  [1424,578,14,36, 9.33,11.54],
];

const rand = randomStream(731144);
const cascades = outlets.map(([x,y,width,splay,start,stop]) => ({
  x,y,width,splay,start,stop,
  streams: Array.from({length:Math.ceil(8+width*1.46)}, (_,i) => ({
    position:rand()-.5, spread:(rand()-.53)*.91, phase:rand()*128,
    flow:rand()*.83+.59, shade:i%5, skew:rand()-.5,
    depth:i%3===0 ? .27+rand()*.45 : .58+rand()*1.58,
    dissolve:.43+rand()*.49, skip:rand(),
  })),
}));

const waterInk = ['#755e885b','#e795906e','#fff6d0a3','#ffe9bfce','#fffdeb'];

// A small table of past poses is shared by every strand. The age of a
// stream segment is also its texture coordinate, so the white gaps travel
// down with the flow. No per-frame state is needed when time is scrubbed.
export function shedWater(ctx: Brush, shot: SeaShot) {
  const {seconds,beat,extra} = shot;
  if (beat<7.82 || beat>15.06) return;
  const hz = 25;
  const poses = Array.from({length:44},(_,n)=>flight(seconds-(n-1)/hz,extra).distant);
  ctx.save();
  ctx.lineCap = 'round';
  for(const {x,y,splay,width,start,stop,streams} of cascades) {
    if(beat<start || beat>stop+1.72) continue;
    const lip = poses.map(p=>project(p,x+extra,y));
    const drops = lip.map(([px,py],n)=>{
      const age = (n-1)/hz;
      const u = .5*hz*age;
      const vx = n===0 ? 0 : (lip[n-1][0]-px)*u;
      const vy = n===0 ? 0 : (lip[n-1][1]-py)*u;
      return {age,x:px+vx+age*splay-16.3*age*age,
        y:py+vy+age*(116+age*158),
        volume:reach(beat-age,start,start+.39,stop-.77,stop+.16)};
    });
    // The liquid leaves in broad sheets. Falling water accelerates and
    // narrows, then filaments and separate drops take over from the sheets.
    for(let k=0;k<4;k++) {
      const half = width*(.41-.073*k);
      const alpha = [.57,.37,.68,.77][k];
      const tint = ['#eda19a','#795986','#ffe0b4','#fffded'][k];
      const centre = (k%2===0?.19:-.28)*width;
      const right: number[] = [];
      ctx.beginPath();
      for(let n=1;n<26;n++) {
        const {age,x,y,volume}=drops[n];
        const v = 1-age;
        if(y>761) break;
        const current = (beat-age)*16.2+k*1.59;
        const w = half*volume*v*v*(1.1+.26*Math.cos(current)+.18*Math.sin(current*2.13));
        const mid = x+centre*(1+1.58*age)+2.1*Math.sin(current)*age;
        ctx.lineTo(mid-w,y);
        right.push(mid+w,y);
      }
      for(let n=right.length-2;n>=0;n-=2) ctx.lineTo(right[n],right[n+1]);
      ctx.closePath();
      ctx.globalAlpha=reach(beat,start,start+.31,stop,stop+1.13)*alpha;
      ctx.fillStyle=tint;
      ctx.fill();
    }
    for(const {position,spread,phase,flow,shade,depth,skew,dissolve,skip} of streams) {
      ctx.beginPath();
      let pen = false;
      // Individual flecks farther down advance along their own ballistic
      // curves instead of being dragged side to side by the moving ship.
      for(let i=1;i<drops.length;i++) {
        const d = drops[i];
        const age=d.age;
        const y = d.y+skew*age*72;
        if(y>761 || age>dissolve) break;
        if(d.volume<=.01) {pen=false;continue;}
        const wave = (beat-age)*flow;
        const spray = Math.sin(phase+wave*15.74)+.48*Math.cos(wave*20.1-phase);
        const tears = Math.cos(phase+wave*11.2)+.63*spray+1.51*(1-d.volume);
        if(tears>1.56-1.72*age) {pen=false;continue;}
        const x = d.x+width*position+age*(spread*29.3+2.3*spray*age);
        if (pen) ctx.lineTo(x,y);
        else ctx.moveTo(x,y);
        pen=true;
      }
      for(let j=0;j<7;j++) {
        const age = .23+((skip+j*.2134+beat*.77)%1)*1.2987;
        const n = age*hz+1;
        const m = Math.floor(n);
        const a = drops[m], b = drops[m+1];
        if(a.volume<.13) continue;
        const x = a.x+(b.x-a.x)*(n-m)+width*position+age*(spread*46+skew*13+Math.sin(j*27+phase)*12);
        const y = a.y+(b.y-a.y)*(n-m)+skew*age*73;
        if(y>756) continue;
        const streak = (1.34+5.77*skip)*(1.31-age*.71)*a.volume;
        ctx.moveTo(x,y);
        ctx.lineTo(x+(spread*.36-.121)*streak,y+streak);
      }
      ctx.strokeStyle=waterInk[shade];
      ctx.lineWidth=depth;
      ctx.globalAlpha=reach(beat,start,start+.31,stop,stop+1.18)*.779;
      ctx.stroke();
    }
  }
  ctx.restore();
}
