import {reach} from '../../../scenery/direction';
import {track} from '../../../scenery/lens';
import type {ReelFrame} from '../../../scenery/reel';
import {Pen,ink} from '../hearth/brush';
import {cord} from '../descent/stone';
import {raven} from '../descent/raven';
import {bead,metal,gild} from '../airway/brass';
import {pennant} from '../airway/fabric';
import {bloom} from '../fire';

/** The small ward bells turn before the heavy ropes. The warning on the
 * landing and the broken stay outside follow the same gust. */
export function chimes(p:Pen,t:number,gust:number) {
  const c=p.ctx;
  for(const [x,y,s] of [[109,311,.81],[198,229,.66],[1412,251,.85],[1485,179,.56],[1524,309,.68]]) {
    const angle=.041*Math.sin(t*3.71+x)+.039*Math.cos(t*2.43)+gust*(-.73+.49*Math.cos(t*7.3+s));
    p.begin(x,0,s,angle*.66);
    const h=y/s;
    cord(p,[0,-168],[0,h],6.78);
    p.begin(0,h,1,angle*.67);
    p.oval(0,-8,6,12,'#2b1420','#d49850',3.5);
    p.shape('M-37 63L-26 49-21 28Q-20 5-8 2L-8-5 8-5 10 1Q20 8 22 24L25 45 37 63Z',
      metal(p,-35,33,'#2f1b20','#965628','#ffd47d','#c28140','#633323','#21131c'),ink,2.52);
    p.oval(0,64,39,8,'#1e1119','#b97639',3);
    gild(p,'M-34 57Q0 43 34 57M-22 21Q0 11 21 21',2.7);
    bead(p,-5,31,8);
    p.begin(0,62,1,-angle*1.2+.32*Math.sin(t*5.61)*gust);
    p.line([0,-5,0,57],ink,4);
    p.line([-1,1,-1,57],'#f5b75d',1.5);
    p.oval(0,15,7.99,10.22,'#7c4225',ink,2.1);
    bead(p,-2,14,3.41);
    p.begin(0,49,1,1.54-.43*gust);
    pennant(p,t+x,0,-9,96,18,.27+gust);
    p.end();p.end();p.end();p.end();
    bloom(c,x-9-angle*y*.7,y+32,62,.17);
  }
}

export function warning(p:Pen,f:ReelFrame) {
  const t=f.time;
  if(t<35.81)return;
  const [x,y]=track(t,[[35.81,2112,103],[36.81,1423,341],[37.2,1022,231],[37.73,731,319],
    [38.24,420,263],[38.87,276,446],[39.42,252,472],[39.98,-52,323],[41.25,-671,116]]);
  const turn=reach(t,38.71,39.11,39.41,39.79);
  const angle=.16-.51*Math.sin((t-36.09)*3.31);
  raven(p,{x,y,face:-1,t:f.seconds,scale:.68,tag:1,phase:t*12.51,lift:1,angle,look:.11+.57*turn,
    call:reach(t,38.64,38.78,38.97,39.09)+reach(t,39.11,39.18,39.3,39.39)});
  // The red seam lifts in the moving air. A handful of dry leaves leads
  // the child off the gallery, then falls behind the other cut.
  const leaves=new Pen(p.ctx,31323);
  for(let i=0;i<63;i++) {
    const u=t-36.86-leaves.rnd(0,3.21);
    if(u<0)continue;
    const speed=leaves.rnd(389,1027);
    const x=leaves.rnd(1412,2066)-speed*u;
    const y=leaves.rnd(271,823)+Math.sin(4.92*u+i)*69-u*73;
    leaves.begin(x,y,leaves.rnd(.32,1.05),u*5.81+i);
    leaves.ctx.scale(.17+.89*Math.abs(Math.sin(u*7.3+i)),1);
    leaves.shape('M-9-11Q14-6 6 15L1 9-4 8Q-11 3-9-11Z',i%3?'#9a4b1e':'#f49b44',ink,1.42);
    leaves.line([-7,-8,4,16],'#ffcb68',.97);
    leaves.end();
  }
}

