import {unit} from '../../../scenery/direction';
import {Pen} from './brush';

/** A sheltered oil flame bends from the wick. The base stays pinned while
 * pressure changes travel up the blue collar, mantle and translucent tip. */
export function oilFlame(p:Pen,t:number,heat:number,size=1) {
  if(heat<.003)return;
  const h=Math.min(1.12,heat);
  const air=Math.sin(5.27*t+.45*Math.sin(t*2.33));
  const length=30.3+2.8*air+1.74*Math.cos(9.73*t)+.92*Math.sin(16.4*t);
  const tip=4.2*Math.sin(4.74*t)+2.1*Math.cos(8.78*t-.4)+1.1*Math.sin(15.46*t);
  const neck=2.6*Math.sin(4.74*t+.8)+1.73*Math.cos(8.78*t+.69);
  const belly=1.13*Math.sin(4.74*t+1.59)+.62*Math.cos(8.78*t+1.31);
  p.begin(0,-.71,size);
  p.ctx.scale(Math.sqrt(h),h**.69);
  p.ctx.globalAlpha*=unit(h*3.3);
  p.pool(.4,-9,23,30,'#fff5a1ec','#ff99107c','#ff731200');
  const mantle=(width:number,height:number,bend:number,drift:number)=>{
    const path=new Path2D();
    const x=tip*bend+drift,y=-height*length;
    const l=neck*bend+drift*.75,r=belly*bend+drift*.33;
    path.moveTo(0,.68);
    path.bezierCurveTo(-.76*width,.58,-1.14*width+r,y*.19,-.81*width+r,y*.34);
    path.bezierCurveTo(-.6*width+l,y*.53,x+1.98*bend,y*.73,x,y);
    path.bezierCurveTo(x+.47*width,y*.84,.91*width+l,y*.55,.85*width+r,y*.32);
    path.bezierCurveTo(1.08*width+r,y*.14,.68*width,1.01,0,.68);
    path.closePath();
    return path;
  };
  const w=7.1-.44*air+.35*Math.sin(12.92*t);
  p.fill(mantle(w*1.18,1.07,1.16,-1.3),p.wash(-36,1,'#ff6d1408','#ff6b127a','#fa4210c9','#ff9a169a'));
  p.fill(mantle(w,1,1,0),p.wash(-34,.7,'#f55408','#ff8a14','#ffbc33','#ffd46f'));
  p.fill(mantle(w*.82,.81,.77,1.38),p.wash(-26,0,'#ffb71a','#ffda45','#fff4a5'));
  p.fill(mantle(w*.63,.61+.043*air,.6,-1.14),'#fff8cb');
  p.fill(mantle(w*.49,.42,.37,.79),'#fffef0');
  p.shape('M-4-1.33Q-1.7.52.16-4Q1.42.34 4-1.3Q1.75 2.26 0 1.2Q-2.1 2-4-1.33Z','#ffc765');
  p.stroke('M-2.17.18Q0 1.31 2.37.16','#fff3bb',.71);
  p.stroke('M-.24 1.91L-.6-.91','#58211e',.76);
  p.oval(-.57,-.88,.49,.63,'#ff6223');
  p.end();
}
