import {ease,unit} from '../../../scenery/direction';
import {bead,fleur,gild,radial} from '../airway/brass';
import {ink,mix,offset,Pen,pigment,tau,V} from '../hearth/brush';
import {bloom} from '../fire';

/** An amber lens with a brass eyelid. Rotate the collar as it opens, but
 * hold the two highlights still against the window opposite the bird. */
export function lens(p:Pen,t:number,eye:number,call:number) {
  const awake=ease(.04,.89,eye);
  const k=unit(.95*awake+.05*call);
  p.begin(-18,-17);
  p.oval(0,0,17.7,17.7,radial(p,-7,-9,25,'#f0bb61','#82552c','#221620'),ink,1.42);
  p.oval(0,0,14.5,14.5,'#23101a','#ffdb81',1.13);
  p.begin(0,0,1,-.77*k);
  for(let i=0;i<12;i++) {
    const a=i*tau/12,rx=Math.cos(a),ry=Math.sin(a);
    p.line([14.93*rx,14.93*ry,16.96*rx,16.96*ry],i%3?'#4e271b':'#ffd575',i%3?.79:1.6);
  }
  p.end();
  p.oval(0,0,11.6,11.6,radial(p,-3,-4,18,pigment('#83624a','#fff6a3',eye),
    pigment('#4a171b','#f99425',eye),'#2e1220'),pigment('#8a5033','#ffde73',k),1.08);
  for(let i=0;i<13;i++){
    const a=i*tau/13+.41*k;
    const u=Math.sin(a),v=Math.cos(a);
    p.line([6.89*u,6.89*v,10.82*u,10.82*v],i%2?'#6d241783':'#ffc451cd',.98);
  }
  p.oval(-1.8*k,1.36*k,5.91-.41*k,6.03,ink,'#50201d',.62);
  p.oval(-5,-5,2.52,2.06,'#fff9d9');
  p.oval(-1,-7,1.03,1.03,'#ffe7af');
  p.stroke('M1 10Q8 8 10 2','#ffe99e',1.18);
  p.ctx.save();
  p.ctx.beginPath();p.ctx.arc(0,0,13.6,0,tau);
  p.ctx.clip();
  p.begin(0,-19.72*k+call*.46*Math.cos(t*19));
  p.shape('M-17-20H16V-1Q0 17-17 3Z',p.wash(-15,9,'#24131d','#643624','#34191a','#b47336'),ink,2);
  p.stroke('M-16 1Q-3 14 15-.66','#edb262',1.43);
  p.stroke('M-11-8Q-1-3 12-9M-6-4Q-2-2 4-4','#aa7143',.74);
  p.end();
  p.begin(0,10.3*k);
  p.shape('M-17 2Q-3 16 17-2V19H-17Z','#44201c',ink,1.15);
  p.stroke('M-15 4Q-3 16 16 1','#995327',.84);
  p.end();p.end();
  if(eye>.01)bloom(p.ctx,0,0,54,.53*eye);
  p.end();
}

type Blit=(u:number,v:number,w:number,h:number,x:number,y:number)=>void;
const length=[1.02,.978,1.046,.957,.96,.901,.857,.773,.723,.61];
const spacing=[0,.12,.194,.31,.413,.527,.64,.778,.882,1];

/** The stopped release can only raise a few overlapping feathers. Once
 * the pawl clears, the longest primaries open first, then the short plates
 * nearest the hub. Their roots share the axle with the connecting rod. */
export function flightPlates(p:Pen,draw:Blit,t:number,amount:number,call:number,eye:number) {
  const lift=unit(amount);
  const stuck=1-ease(.385,.571,amount);
  const fan=ease(.04,.98,lift);
  const shake=stuck*lift*.056*Math.sin(42*t)+.018*call*Math.cos(21*t);
  const leading=-.61-.951*lift+shake;
  let pin:V=[0,0];
  for(let k=0;k<length.length;k++){
    const q=spacing[k];
    const lag=fan*q*(1-q);
    const theta=leading+(.479+1.27*fan)*q+.154*lag+.075*lift*stuck*q;
    const size=length[k]+.018*fan*Math.cos(2.1*k);
    const root=offset([0,0],3,7*q-5,theta);
    p.begin(...root,size,theta);
    p.ctx.scale(1,.79+.25*q);
    if(k%3===0||k===1)draw(8,201,258,63,-22,-31);
    else draw(8,308,254,70,-22,-34);
    // A travelling reflection sweeps along the bevel as its angle changes.
    const catchLight=ease(.12,.83,eye)*Math.max(0,Math.cos(theta*4.7+3.4-t*.34))**7;
    if(catchLight>.01){
      p.ctx.globalAlpha*=catchLight;
      p.stroke('M61-3L100-3 143-5 179-4','#fff0b5',1.78);
      p.stroke('M136-9L160-10 183-6','#ffcd6b',.96);
    }
    if(k===3)pin=offset(root,97*size,0,theta);
    p.end();
  }
  for(let k=0;k<5;k++){
    const turn=leading+.12+k*(.134+.163*fan);
    p.begin(0,0,.91-.101*k,turn);
    draw(271,307,184,76,-19,-38);
    p.end();
  }
  // A small crank and a slotted guide visibly transmit force to the wing.
  const root=offset([0,0],29,0,-.2-1.67*lift+shake);
  const reach=p.bone(root,pin);
  p.fill([0,-5,reach-8,-4,reach,-6,reach+3,4,reach-9,3,0,6],
    p.wash(-5,5,'#fee297','#9e5224','#482221','#e6a352'),ink,1.57);
  p.line([8,.42,reach-8,.04],'#4c221b',2.45);
  p.line([8,1.67,reach-9,1.37],'#f7be68',.89);
  bead(p,mix(10,reach-12,lift),.2,3.41);
  p.end();
  bead(p,...pin,5.36);
  gild(p,[0,0,...root],6.83);
  bead(p,...root,5.01);
  p.begin(0,0,1,-lift*.99);
  p.oval(0,0,25.47,25.47,p.grad(-19,-24,17,29,'#452025','#f5b963','#835521','#41211f'),ink,2.3);
  p.oval(0,0,21,21,'#361a1c','#e4a052',1.86);
  for(let i=0;i<12;i++){
    const a=tau*i/12,rx=Math.cos(a),ry=Math.sin(a);
    p.line([16.78*rx,16.78*ry,20.7*rx,20.7*ry],i%3?'#ae672c':'#ffe596',1.41);
  }
  p.end();
  p.oval(0,0,14.68,14.68,radial(p,-4,-6,19,'#477a62','#1e3733','#152028'),'#f5c571',1.32);
  fleur(p,0,0,11.48);
}
