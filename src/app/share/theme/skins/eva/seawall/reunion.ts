import {ease, reach} from '../../../scenery/direction';
import {randomStream} from '../../../scenery/paint';
import type {SeaShot} from '../direction';
import {Brushes, brushes} from './ink';

const outline = '#211c38';
const rim = '#ffe295';
const salt = '#fff4c9';
const skin = '#d38965';
const ink = '#27213d';

// The sea and sky show through the entire silhouette evenly, including
// the shirt seams and the places where the arms cross the body.
const cels = new WeakMap<CanvasRenderingContext2D, Brushes>();
function cel(ctx: CanvasRenderingContext2D) {
  let b = cels.get(ctx);
  if (!b) {
    const sheet = document.createElement('canvas');
    sheet.width = 500;
    sheet.height = 700;
    b = brushes(sheet.getContext('2d')!, 185);
    cels.set(ctx,b);
  }
  b.ctx.setTransform(4,0,0,4,-4*210,-4*620);
  b.ctx.clearRect(210,620,125,175);
  return b;
}

function trousers({fill,line,wash}: Brushes) {
  fill('M271.7 715.6L298.6 713L298.9 732.4L298 748.4L298.9 751.5L297.5 771.9L298.1 775.1L289.9 775.3L288.3 772.4L288.2 761.2L285.7 737.8L283 745.3L282.6 753.6L279.9 772.7L278.4 775.1L269.2 774.3L271 770.9L270.6 767.7L272.4 747.8L271.7 744.1L272.8 736.3Z',
    wash(270,735,300,741,'#3d3554','#201f38','#2f2946','#4d3f62'),outline,1.09);
  fill([273,721,286,723,281,735,278,737,278,744,274,747,275.6,738.5],ink);
  fill([287,729,298,723,295,731,292,743,297,741,291,749,293,763,295,753,296,766,294,770,290,766,289,748],'#554560');
  fill([274,749,279,744,275,754,273,764,277,759,272.6,770,271.8,766],'#5d4c65');
  line([272.4,750,270.7,763.6,271.2,770],'#9c707e',.87);
  line([298.2,725,297.6,745,298.2,751.4,296.7,771],rim,.93);
  line([284.2,737.4,283.4,741.8,281.8,751.4,279.3,770],'#c98b76',.8);
  line([270.2,773.2,277.8,773.5,279.4,771.7],'#b17570',.79);
  fill('M270.9 774L278 774.3L278.3 780.9L262.6 781.2L262.5 779L268.5 777.1Z',ink,outline,.81);
  fill('M289.7 774.1L297.5 774.6L300.1 777.2L304.4 778.3L305 780.5L289.6 780.8Z',ink,outline,.81);
  line([297.8,775.4,300,777.5,303.7,778.7],rim,.81);
  line([265,778.7,268.9,777.4,270.7,775.6],'#d49672',.72);
}

function wave(b: Brushes, shot: SeaShot) {
  const {ctx,line,fill} = b;
  const {seconds,beat} = shot;
  const lift = reach(beat,23.37,25.19,27.17,29.14);
  const raise = reach(beat,22.31,24.2,28.7,30.1);
  const upper = .15+lift*2.19;
  const lower = .18+raise*(2.931+.215*Math.sin(seconds*5.75));
  const ex = 270-24.2*Math.sin(upper), ey = 681+24.2*Math.cos(upper);
  const x = ex-23.8*Math.sin(lower), y = ey+23.8*Math.cos(lower);
  const arm=[270,681,ex,ey,x,y];
  line(arm,outline,8.34);
  line(arm,skin,6.43);
  line([ex+2,ey+1.1,x+1.89,y+.35],rim,2.23);
  ctx.save();
  ctx.translate(270,681);
  ctx.rotate(upper);
  fill('M-4.1 -1.5L-6.9 10.2L-7.7 17.7L6.2 18L5.7 .5L3.2 -3Z', '#386398',outline,.89);
  fill([-4.7,.1,-1.2,4,-2,8.4,5.7,15.4,-6.4,13.4],'#285080');
  fill([-7.7,15.3,6.2,15.4,6.9,19.8,-7.2,19.5],'#84a4ae',outline,.85);
  line([5.8,5.4,6.2,15.4,6.5,19.5],salt,1.04);
  ctx.restore();
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(lower);
  fill('M-3.1 -1.1L-3.6 4.3L-1 6.1L3.3 4.2L3.1 -2.1', '#e9a778',outline,.84);
  for(let i=0;i<4;i++) {
    const u=1.65*i-2.38;
    const tip = [6.56,8.34,8.67,7.84][i];
    line([u,3.4,u*(1+.43*lift),tip],outline,1.94);
    line([u,3.2,u*(1+.43*lift),tip-.27],i===0?rim:'#f4af78',1.12);
  }
  line([2.4,.2,5.67,3.07],outline,2.46);
  line([2.4,.2,5.57,2.9],rim,1.65);
  ctx.restore();
}

function shirt(b: Brushes, shot: SeaShot) {
  const {fill,line,wash} = b;
  const drift = Math.sin(shot.seconds*3.43)*1.36 + shot.wind*6.7;
  fill('M279.3 660.3L290.7 661.4L290 674.3L279.7 674.7Z',skin,outline,.9);
  line([290,664,289.3,673],rim,1.02);
  // Indigo work shirt. The open tails lift a beat after the boy's coat.
  fill([279,670,290,670,294,673,300,675,303,679,300,690,297,701,
    299,709,297,710,301,718,297,717,293,720,281,721,277,720,
    268-drift,722,260-drift,721,267,712,270,700,270,690,265,684,265,679,269,675],
    wash(270,686,301,691,'#3a689f','#497bae','#4471a2','#82aac4'),outline,1.19);
  fill([271,686,274,694,280,708,291,716,278,714,288,718,271,717,264-drift,721,271,710,268,704,273,706],'#313966');
  fill([278,674,275,680,273,677,266,681,272,675,278,672], '#96b3c5');
  fill([278,677,291,677,294,674,297,682,294,680,278,679],'#2a3c69');
  fill([291,681,289,696,294,688,292,703,297,697,295,708,285,709,296,712,295,719,301,717,299,709,299,698,302,686],'#334976');
  fill([275,672,279,668,287,669,291,668,294,673,286,675,281,674],'#5585ad',outline,.91);
  line([276,671.3,279.1,669,285,669.9,290,669.2,292,672],salt,.79);
  line([270,682,278,682.8,287,681.8,298,683],'#273252',.69);
  line([272,683.3,279,684,289,682.8], '#89b1cc',.67);
  line([287,686,285,701,288,707],'#aac4c7',.54);
  line([266-drift,719,274,717,291,718,295,717],'#e6c797',.68);
  line([296,701,298,709,297,710,300,717],salt,1.19);
}

function head(b: Brushes, shot: SeaShot) {
  const {ctx,line,fill} = b;
  ctx.save();
  ctx.translate(284,669);
  ctx.rotate(.29 * reach(shot.beat,22.43,23.84,24.12,25.65)+.029*Math.sin(shot.seconds*2.9));
  ctx.translate(-284,-669);
  fill('M276 651L294 649L295.1 653.7L295 656.1L297.1 659.1L295.4 659.9L294.7 664.1L293.8 665.2L288.9 665L288.7 668.2L279.8 666.4Z', '#e3a170',outline,.9);
  line([294.9,653,294.4,656.2,296.6,659,295,659.9,294.3,663.8],salt,1.07);
  line([291.4,654.33,293.54,654.12], '#632f40',.68);
  line([292.13,655.29,293.26,655.81,293.82,655.48],outline,.62);
  line([293.03,661.66,294.34,661.94],'#974946',.59);
  fill([287.3,660.42,290.4,663.06,293.29,664.4,289.4,664.12,288.13,666.81,283.2,666.67], '#994344a2');
  fill('M273.3 654.6L270.7 652.2L272.9 651.8L271.4 649.3L274 649.8L272.8 645.1L275.1 646.4L276.7 643.9L281.3 642L278 640.9L284 641.8L288 640.4L287.6 641.9L291.2 641.6L293.8 643.9L297.7 644.6L296.2 645.9L298.3 648.8L295.9 648.8L294.7 651.9L291.9 650.7L291.4 654.6L290.2 654L289.6 658.4L285 661.5L285.2 664.4L281 662.9L279.2 665L277.5 662.6L275 663.4L275.1 660.1L271.8 657.9L273.1 657.1L270.4 654.7Z',ink,outline,.81);
  fill('M274.4 649L279.7 645L284.4 643.2L286.4 644.4L290.7 643.6L294.1 646L290.5 645.5L286.9 647.7L286.1 646.8L280.7 649.3L282.9 646.1L277.3 649.8Z', '#62506b');
  line([288.6,642.4,291.1,642.3,293.7,644.6,296.4,645.1,295.3,645.9,297.3,648.3],rim,.81);
  fill('M289.3 657L288.9 654.8L287.4 654.5L286.6 656.3L287.8 659L289.5 659.3', '#b9725e',outline,.72);
  line([287.3,655.6,287.9,655.4,288.3,656.9],rim,.53);
  ctx.restore();
}

function rightArm(b: Brushes, shot: SeaShot) {
  const {ctx,line,fill} = b;
  const {clasp,link} = shot;
  // The hand approaches from the other side, clasps, then lingers until
  // the two hands separate. The cuff and watch follow the forearm.
  const take = ease(.62,.98,link)*(1-ease(27.33,28.81,shot.beat));
  const x=304+(clasp[0]-304)*take;
  const y=731+(clasp[1]-731)*take;
  const dx=x-299,dy=y-681;
  const a=Math.atan2(dy,dx)+Math.acos(Math.min(1,Math.hypot(dx,dy)/54));
  const ex=299+27*Math.cos(a),ey=681+27*Math.sin(a);
  const hand=[299,681,ex,ey,x,y];
  line(hand,outline,8.9);
  line(hand,skin,6.84);
  line([ex+2.36,ey-1,x+1.85,y-.97],rim,2.02);
  line([ex-2,ey+1,x-1.5,y+.71],'#a8615d',1.17);
  ctx.save();
  ctx.translate(299,681);
  ctx.rotate(a-Math.PI*.5);
  fill('M-6.1 .1Q-2.2 -8.2 2 -5.8Q6 -4.5 6.5 4.8L7.5 19.9L-6.7 20.8L-6.3 14L-7.1 13.3L-6 7.3', '#5985b4',outline,1.13);
  fill([-5,.1,1,10,-2,8,3,13,-1,13,6.6,17,-5,19.8,-6,13,-4,6], '#2d4371');
  fill([-7,17,6.3,16.7,8,17.9,7.8,22,-6,22.9,-7.3,21.9], '#aabdc6',outline,.87);
  line([.4,-5.5,3,-4,5.4,.9,6.4,12.7,7.4,17.4,7.5,21.2,2,21.7],salt,1.24);
  line([-5.8,18.4,-.5,17.9,5.8,17.9],'#ffde9c',.79);
  ctx.restore();
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(Math.atan2(y-ey,x-ex)-Math.PI*.5);
  fill([-3.24,-1.16,-3.76,2.43,-1.63,4.51,1.39,4.06,3.26,1.23,2.93,-2.65],'#db996d',outline,.86);
  line([-2.37,1.33,-1,3.25,.69,3.16],'#ffdd9c',1.43);
  line([-3.56,-6.42,3.58,-6.79],ink,2.13);
  line([-1,-6.64,2.4,-6.76],rim,1.26);
  ctx.restore();
}

const rand = randomStream(87621);
const flecks = Array.from({length:130},()=>({
  x:273+rand()*27,y:642+rand()*137,t:rand()*.44,s:rand()**1.67*3.5+.66,
  dx:27+rand()*131,dy:25+rand()*129,spin:rand()*12-6,
}));

/** The drawing on the wing returns at human scale. Evening light fills
 * the silhouette and wind carries the last scraps of paper inland. */
export function reunion(b: Brushes, shot: SeaShot) {
  if(shot.beat<21.77 || shot.beat>30.44) return;
  const {ctx,line,fill} = b;
  const {beat,memory,seconds} = shot;
  ctx.save();
  if(memory>.0001) {
    const shade=cel(ctx);
    const c=shade.ctx;
    trousers(shade);
    wave(shade,shot);
    shirt(shade,shot);
    head(shade,shot);
    rightArm(shade,shot);
    // Fade in as a single cel, and let the upper edges catch light as
    // the image recedes. No compositing operation touches the login UI.
    c.save();
    c.globalCompositeOperation='source-atop';
    const over=1-memory;
    const glaze=c.createLinearGradient(328,656,249,749);
    glaze.addColorStop(0,'#fffacc');
    glaze.addColorStop(.53,'#ffdb9d');
    glaze.addColorStop(1,'#ffc596d0');
    c.globalAlpha=.023+.97*Math.sin(over*1.57);
    c.fillStyle=glaze;
    c.fillRect(210,620,125,175);
    c.restore();
    ctx.globalAlpha=.78*memory;
    fill([217,783,254,779.6,299,779.5,304,780.9,275,781.2,267,782.7],'#221738c9');
    line([256,780.8,270,780.7,288,780.1,300,780.5],ink,1.07);
    ctx.globalAlpha=.92*Math.sqrt(memory);
    ctx.drawImage(c.canvas,210,620,125,175);
  }
  for (const f of flecks) {
    const leaving=beat>25;
    const dt=leaving?beat-(26.32+1.7*(f.y-642)/137+f.t):23.6-beat-f.t;
    if(dt<0 || dt>1.87) continue;
    const a=dt/1.87, s=f.s*(1-.46*a);
    const x=f.x+(leaving?-1:.63)*(f.dx*a*a+18*a)+4*Math.sin(a*10+f.y)*a;
    const y=f.y-a*f.dy-18*a*Math.sin(5*a+f.x);
    const twist=seconds*f.spin;
    ctx.globalAlpha=reach(dt,0,.22,.79,1.87);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(twist);
    fill([-s*.64,-.31*s,s*.76,.07*s,-s*.21,s*.62*Math.cos(twist)],f.s>3?salt:rim);
    ctx.restore();
  }
  ctx.restore();
}
