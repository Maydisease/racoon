import {Brush} from '../../../scenery/paint';
import {ease, reach} from '../../../scenery/direction';
import {Plate} from '../citadel/plate';
import type {EclipseShot} from '../direction';
import {bloom, flame} from '../fire';
import type {Passenger} from './passenger';

const ink = '#100915';
const umber = '#41202b';
const trim = '#ee9961';

function shoes(p: Plate, child: Passenger) {
  const {bob,face,left,right} = child;
  p.fill([-17,.58,-7,-1.34,7,-1.48,11,.96,1,1.64,-12,1.83],'#1c0d11a8');
  for (const [x,y] of [left,right]) {
    const dx = x*.39+face*2.43, dy = Math.min(-5.8,(y-16+bob)*.51);
    p.line([x*.12,-15.7+bob,dx,dy,x,y-1.6,x+2.94*face,y-.88], ink,3.86);
    p.line([dx+.99,dy+.24,x+1.24,y-3.11], '#944332',.72);
    p.line([x-1.67,y-.15,x+2.79*face,y-.06], '#2b110f',1.48);
    p.line([x+.38,y-2.21,x+3.4*face,y-1.1], '#d47a46',.54);
  }
}

// The lamp has no top pane. Its reflector and six bevelled facets turn
// orange in sequence when the guard lowers the burning end over the wick.
function lantern(p: Plate, child: Passenger, t:number, time:number) {
  const ctx = p.c as Brush;
  const {lampX:x,lampY:y,glow,tilt,raise} = child;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(tilt);
  const pulse = reach(time,22.69,23.26,23.39,24.18);
  if(glow>0) bloom(ctx,0,3,21+7*pulse,.49*glow);
  p.fill([-5,-1,5,-1,6.3,3.2,5.27,10.32,3.53,12.3,-3.28,12.36,-5.82,9.38,-6.2,3.2],
    p.wash(0,12,'#2e1720','#140e1c','#3a1721'), ink,1.02);
  p.fill([-4.86,1.1,-2,1.7,-2.2,10.7,-4.61,9.46], '#a753327f');
  p.line([-5.6,3,-4.98,7.9,-3.9,10], trim,.69);
  p.fill([-.87,6.61,.17,.6,.91,6.28], '#af6b37');
  p.line([-2.3,10,0,5,2,10], '#f0ae53',.68);
  if(glow>0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1,glow);
    p.fill([-4.9,0,4.5,0,5.2,3,4.2,9.8,2,11.4,-3,11.49,-4.6,9,-5.2,3],
      p.wash(.1,11,'#ffd568','#fffee1','#ffce42','#ec4c10'));
    flame(ctx,.09,6.77,.36,t,.035,glow+.15*pulse,false);
    ctx.restore();
  }
  p.line([-2,1.4,-2.8,3,-2.04,10.76],umber,.78);
  p.line([1.96,1.33,2.72,3.1,2.4,10.79], '#652c1b',.82);
  p.line([-5.67,1.4,-1.63,2.01,2.63,1.87,5.4,.81], '#602515',1);
  p.fill([-5.8,10.4,5.6,10.17,4.6,12.24,2.4,13.4,-3.14,13.4,-5.58,11.7], '#421621',ink,.76);
  p.line([-4.31,10.62,1.3,11.1,5.1,10.6], '#ffb557',.86);
  p.line([-5.61,-.13,5.4,-.13], ink,1.62);
  p.line([-5.42,-.75,2.67,-.61], '#ffcb81',.72);
  // Small bronze bales rotate down, leaving the mouth clear.
  p.line([-5.71,3.14,-8.28,2.2+3*raise,-7.49,8.53,1.5,13.62,7.75,9.44,8.52,4.21,5,3], '#401d18',.94);
  p.line([-7.58,4.2,-7,7.72,-3,10.96], '#efa04e',.68);
  if(glow>0) bloom(ctx,0,4.53,12.19,glow*.65);
  ctx.restore();
}

function mantle(p: Plate, child: Passenger, t: number, wind: number) {
  const c = p.c;
  const {face,bob,lean,look,haste,glow,raise,sway} = child;
  const flutter = Math.sin(8.1*t)+.58*Math.cos(t*12.5);
  c.save();
  c.translate(0,bob-14.74);
  c.rotate(lean);
  // A heavy, short fur mantle and two tails of a vermilion scarf.
  const tail = -(5+4.14*wind+12*haste)*face - 4*wind;
  p.fill([-5,-16,-5,-9,-10+tail*.36,-.6,-11+tail*.3,3.38,-5,2,1,3.2,4,1.8,
    10.1+tail*.16,2.7,7.88,-5.2,5.5,-16], '#191121',ink,1.12);
  p.fill([-5,-13,-1.1,-10,-.03,-3.36,-6.8+tail*.31,.81,-5.18,-6], '#392335');
  p.line([5.96,-11,6.8,-6,8.5+tail*.16,1.32,3.88,1.1], '#c26335',.95);
  p.line([-5.46,-12,-6.23,-7.28,-9.7+tail*.33,2.08,-6.9+tail*.27,1.86], '#844029',.81);
  p.fill([-6.1,-16.91,-3,-18.8,2.2,-19.4,6.33,-16.7,6.31,-12.5,3.04,-9.67,
    .21,-10.4,-2.66,-9.4,-6.2,-11.13,-7.73,-13.62],
    p.wash(-19,-9,'#da4a24','#8a171f','#531322'),ink,.96);
  p.line([-6.3,-15.7,-4.1,-12.8,-.4,-11.58,4.91,-12.86], '#ed7332',.94);
  c.save();
  c.translate(.78*face,-18);
  c.rotate(-.18*look*face+.048*haste*sway);
  // Silhouette stays full width while the face turns inside the hood.
  p.fill([-6,-1.5,-7.3,-5.2,-5.8,-11.51,-3.48,-13.7,.04,-14.48,4.1,-13.14,
    6.53,-9.64,6.21,-6.8,7.06,-3.32,5.32,.01,.42,2.24,-3.6,1.83],
    p.wash(-14,2,'#632327','#481126','#231122'), ink,1.03);
  p.line([-6.41,-8.68,-5.6,-11,-3.17,-13.37,.24,-14.16,4.27,-12.58], '#f08348',.92);
  const x = 3.64*face;
  p.fill([x-3.1,-.5,x-3.54,-5.13,x-2.47,-8.02,x-.58,-9.01,
    x+2.69,-8.41,x+3.42,-4.45,x+2.8,-.84,x+.18,1.6],ink);
  p.fill([x+1.8*face,-7.2,x+3.28*face,-6.33,x+3.26*face,-4.73,x+3.96*face,-4.2,
    x+3.22*face,-3.28,x+2.87*face,-1.46,x+1.31*face,-1.04,x+.04*face,-2.78],
    child.glow>.3?'#ffbe77':'#b86242');
  p.line([x+1.18*face,-4.97,x+2.24*face,-4.96], ink,.82);
  p.line([x-.04,-2.1,x+1.1*face,-.91,x+2.9*face,-1.4], '#e8a174',.7);
  if (glow>0) {
    c.save();
    c.globalAlpha = Math.min(1,glow);
    p.line([5.61*face,-9.11,6.47*face,-7.27,6.49*face,-5.36,7.12*face,-4.31,
      6.37*face,-1.73,4.24*face,-.32],'#ffdf93',1.09);
    p.line([5.68*face,-.83,.66*face,1.42,-1.44*face,1.18],'#f87524',.83);
    c.restore();
  }
  c.restore();
  const wave = flutter*(.46+1.42*haste)+1.2*wind;
  p.fill([-2.3*face,-16.56,tail*.36,-16.48,tail*.77,-15.96-wave,tail,-17.73-wave,
    tail+face,-15.91-wave,tail*1.32,-11.87-wave*1.29,tail*.91,-12.26-wave,
    tail*.51,-13.69,-3.4*face,-13.7],'#ae2020',ink,.73);
  p.line([tail*1.25,-12.2-wave*1.25,tail*.74,-14.84-wave,tail*.43,-15.57], '#ed6529',.71);
  p.fill([-5.7,-18.34,1.6,-16.43,5.77,-17.88,6.22,-15.74,1.62,-14.46,-5.4,-15.27],
    '#cf3017', '#451321',.69);
  p.line([-4.67,-17.04,1.4,-15.26,4.9,-16.29], '#ffa545',.63);
  c.restore();
  // Hands cradle the base, staying clear of the hot wick.
  for (const side of [-1,1]) {
    const x = child.lampX+3.8*side;
    const shoulder = [4.37*side+lean*11, bob-27.21];
    const hand = [x,child.lampY+11.6+side*child.tilt*3];
    const arm = [...shoulder,x*.74+side*2.36,bob-17.64-raise*2.5,...hand];
    p.line(arm,ink,4.59);
    p.line(arm, '#432034',2.85);
    p.line([arm[2],arm[3]+.93,hand[0],hand[1]+.24],glow>.25?'#ffba62':trim,.95);
    p.line([x-1,hand[1],x+1.18,hand[1]-.62], '#f79954',1.86);
  }
}

export function carry(ctx: Brush, shot: EclipseShot) {
  const child=shot.child;
  if(!child) return;
  ctx.save();
  ctx.globalAlpha=ease(10.08,10.68,shot.beat);
  ctx.translate(child.x,child.y);
  ctx.scale(child.scale,child.scale);
  const p = new Plate(ctx,73512);
  if(child.glow>0) {
    const pulse = reach(shot.beat,22.69,23.26,23.39,24.18);
    bloom(ctx,child.lampX,child.lampY+3,55+19*pulse,.87*child.glow);
  }
  shoes(p,child);
  mantle(p,child,shot.seconds,shot.wind);
  lantern(p,child,shot.seconds,shot.beat);
  // Pick up the light of the braziers when the little hood passes them.
  // The outline separates the running child from the stationary guard.
  if(shot.beat<17.7) {
    ctx.globalAlpha*=1-ease(15.2,17.7,shot.beat);
    const top=-47+child.bob;
    p.line([-7.5,top+6.6,-5.7,top+2.3,-3.7,top+.5,.8,top,4.2,top+1.5,6.1,top+5.1],
      '#ffcb83',1.43);
    p.line([-6.2,top+16,-10.8,top+21.3,-16.6,top+22.3],'#ffae61',1.32);
  }
  ctx.restore();
}
