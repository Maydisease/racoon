import {Cel} from '../../../../scenery/paint';
import {Kit,glow,tau} from '../../tram/art';
import {place} from './atlas';
import {bolt,brass,copper,enamel,glint,gold,iron,jade,midnight} from './cabinet';
import {oblique,section,step} from './glass';

function slider(b:Kit,a:number){
  const {ctx:c,line,rounded,oval,wash}=b;
  // The wrist pin is constrained to the guide. Compute its height from
  // the fixed rod length, so the pin never slides off the moving spoke.
  const ux=-71,dx=67*Math.cos(a),x=ux+dx,y=491+67*Math.sin(a);
  const bottom=y+Math.sqrt(157*157-dx*dx);
  rounded(ux-18,563,36,195,17,iron,midnight,3.3);
  rounded(ux-11,572,22,175,11,midnight,enamel,1.8);
  line([ux,bottom,ux,749],jade,10.88);
  line([ux+1.9,bottom,ux+1.9,748],iron,5.72);
  rounded(ux-27,729,54,36,6,wash(ux-27,730,ux+27,730,copper,brass,gold,brass,copper),midnight,3.24);
  for(const h of [735,747,755])line([ux-25,h,ux+25,h],copper,2.83);
  c.save();
  c.translate(x,y);
  c.rotate(Math.atan2(dx,bottom-y));
  const arm=[-16,1,-9,37,-7,121,-11,157,11,157,7,121,9,37,16,1];
  b.fill(arm,wash(-12,0,11,0,iron,enamel,jade,iron,midnight,jade),midnight,3.48);
  line([-11,13,-6.4,39,-5.2,121,-8,147],glint,1.72);
  for(const d of [0,157]){
    oval(0,d,d?13:19,d?13:19,iron,midnight,2.66);
    bolt(b,0,d,d?9.63:14.51,true);
  }
  c.restore();
}

export function mechanism(b:Kit,sheet:Cel,theta:number,power:number):void{
  const {ctx:c,rect,line,wash}=b;
  rect(-183,781,367,510,midnight);
  place(c,sheet,'pedestal');
  // All teeth pass the point of contact at the same linear speed.
  const a=theta*4+.37,d=-a*42/20+Math.PI/20;
  const tangent=Math.atan2(85.3,56);
  const last=((14+20)*tangent-20*d+Math.PI)/14;
  function turn(part:'wheel'|'pinion'|'idler',x:number,y:number,r:number){
    c.save();
    c.translate(x,y);
    c.rotate(r);
    place(c,sheet,part);
    c.restore();
  }
  turn('idler',171,576.3,last);
  turn('pinion',115,491,d);
  turn('wheel',-71,491,a);
  slider(b,a);
  const q=-.83+.13*Math.cos(a*4)+.02*Math.sin(a*15)+.49*power;
  line([121-4*Math.cos(q),389-4*Math.sin(q),121+19*Math.cos(q),389+19*Math.sin(q)],'#bd2c1e',2.66);
  bolt(b,121,389,4.16);
  const angle=theta+.23;
  for(let i=0;i<44;i++){
    const phi=angle+i*tau/44;
    const u=Math.cos(phi);
    if(u<=0)continue;
    const x=250*Math.sin(phi),y=286+250*u*oblique;
    rect(x-10*u,y,21*u,20,wash(x-10*u,y,x+11*u,y,iron,jade,enamel,midnight),midnight,1.76);
    line([x-7*u,y+2,x+6*u,y+2],gold,1.51);
  }
  glow(c,96,294,243,'#f9812e',.1+.42*power,.79);
  glow(c,-122,405,95,'#ff9740',.08+.21*power);
}

/** Side ribs follow each moving seam all the way into the cap. */
export function ribs(b:Kit,angle:number,power:number):void{
  const {line}=b;
  for(let j=0;j<5;j++){
    const a=angle+(j+.5)*step,ca=Math.cos(a);
    if(ca<=.006)continue;
    const sa=Math.sin(a);
    for(const sign of [-1,1]){
      const rib:number[]=[];
      for(let k=0;k<=9;k++){
        const [r,u]=section(k);
        rib.push(r*sa,sign*u+oblique*r*ca);
      }
      line(rib,midnight,14.2*ca+1.4);
      line(rib,ca>.68?brass:copper,10.04*ca+.6);
      line(rib,ca>.78?gold:brass,4.47*ca);
      for(const k of [0,5,8])bolt(b,rib[k*2],rib[k*2+1],ca*(k===5?5.64:7.53),true);
    }
    const x=268*sa,y=268*oblique*ca;
    line([x,y-139,x,y+139],midnight,18.68*ca);
    line([x,y-139,x,y+139],copper,12.51*ca);
    line([x-2*ca,y-140,x-2*ca,y+140],power>.7?glint:gold,3.27*ca);
    for(const h of [-128,-98,97,127])bolt(b,x,y+h,ca*5.44,true);
  }
}
