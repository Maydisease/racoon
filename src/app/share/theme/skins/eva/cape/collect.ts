import {sight,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,reach} from '../tram/art';
import {canvasBag,courier} from '../tram/boy';
import {shadow} from '../tram/flight';
import {groundBag} from './delivery';
import {asters,coast,landing,lightStation,seeds} from './coast';

/** A reply to the earlier insert at the lane. The bail straightens before
 * the soles leave the earth. The wrist leads and the heavy bag lags. */
export function collect(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,.44,2.11,.28);
  const stoop=reach(s,-.15,.64,.96,1.82);
  const load=ease(.61,.87,s);
  const take=.96;
  const width=f.panel?f.panel.left-f.view[0]:f.view[2];
  const h=Math.min(1876-418*u,width*(f.panel?2.92:2.74));
  const mid=sight(f,778-81*u,'left',h*.126);
  const x=mid-.135*h+.079*h*u,y=866+29*u;
  const {path,sun}=coast(c,f,509+32*u,-162-91*u,2267,false);
  lightStation(c,f,1482-48*u,711,1.64,3);
  landing(f,y,-87+45*u,1.72-.24*u,4);
  // Contact, shadow and knuckles use the same point on the path.
  shadow(c,x,y,h);
  if(s>=take)shadow(c,x+h*.135,y,h*.68,.43+.57*stoop);
  courier(c,t,x,y,h,{evening:true,smile:.54,lean:.61*stoop,gaze:.33*stoop,wind:.59,stoop,settingDown:true,grasp:load,
    held:(ctx,p)=>{
      if(s<take){
        groundBag(ctx,x+.135*h,y,h,0,1-load);
        return;
      }
      const age=s-take;
      const angle=-.143*Math.sin(6.32*age)*Math.exp(-1.36*age);
      ctx.save();
      ctx.translate(p.x,p.y);
      ctx.scale(h/200,h/200);
      canvasBag(kit(ctx),angle);
      ctx.restore();
    }});
  glow(c,path,sun,183,'#ffd377',.18);
  asters(c,t,-164,1022,571,1.26,4131);
  asters(c,t,1204,1027,702,1.76,247);
  seeds(c,t,17,1);
}
