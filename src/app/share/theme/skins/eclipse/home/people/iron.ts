import {bloom} from '../../fire';
import {oilFlame} from '../../hearth/oil';
import {ink,Pen,pigment} from '../../hearth/brush';
import type {Action} from './contact';

// A second, faint image appears only in the narrow bevels. Keep the
// reflector behind the dark chimney and the splint in front of the flame.
function reflector(p:Pen,t:number,heat:number) {
  if(heat<.004)return;
  p.clip('M-44-51L-22-55 26-55 44-50 45 25 23 33H-23L-44 26Z');
  p.ctx.globalAlpha*=Math.min(1,1.34*heat);
  p.pool(2,-10,66,68,'#fffbd4','#ffe176da','#ffae2c78','#ff7b1400');
  for(const side of [-1,1] as const){
    p.begin(side*33,-1,.83,.054*Math.sin(t*6.13+side),side);
    p.ctx.globalAlpha*=.46+.04*Math.cos(8.7*t+1.31*side);
    p.ctx.scale(.65,.94+.1*Math.sin(5.27*t));
    p.shape('M0 7C-7 4-9-4-6-12Q2-20 2-31Q4-26 5-23Q11-8 7 .26Q3 7 0 7Z',
      p.wash(-33,8,'#ff7b15','#fff0a4','#fffde2'));
    p.shape('M-6 14L-4 11 4 11 6 14Z','#ffe683');
    p.end();
  }
  p.end();
}

function scoring(p:Pen,heat:number,brass:string,rim:string) {
  p.stroke('M-41-47V-31M-41-25V15M-28-43V-36M-21-32V9M19-41V-24M20-12V13M27-40V-21M41-41V0M41 6V16',
    '#f5cf9b75',.58);
  p.shape('M-43-45L-37-45-27-29-27-19ZM-43-22L-41-23-36-13-37-12ZM35-44L42-44 31-20 27-17Z','#fff6dc24');
  p.stroke('M-37 9L-32 17M-37 12L-35 16M-19-12L-16-8M-17-13L-15-10M-14-36L-9-30M12-26L16-20M13-28L16-23M36 5L39 9','#45202d72',.53);
  p.stroke('M-37 10L-34 16M-18-11L-16-8M-14-35L-11-31M12-25L15-21M36 6L38 9','#fff2b089',.54);
  for(const side of [-1,1] as const){
    p.begin(0,0,1,0,side);
    p.stroke('M29-43L35-42 43-45M29-41L35-40 41-42M28 26L40 22M30 27L38 24','#160d17a8',.81);
    p.shape('M32-26L35-37 38-26 35-28Z',pigment('#643832','#d6802b',heat),ink,.71);
    p.stroke('M33-28L35-35 35-30M31 16L35 19 40 16',brass,.62);
    p.stroke('M27-30L29-33M28-28L31-32M32-23L34-24M30 7L33 11M33 8L35 11','#fff4ce85',.53);
    p.oval(35,20,1.17,1.72,ink,brass,.59);
    p.oval(34.69,19.31,.57,.61,rim);
    p.end();
  }
}

// The guard wears a sun clasp. Echo its rays in the brass foot and leave
// a dark groove between the polished flutes.
function rays(p:Pen,bronze:string,brass:string,rim:string) {
  for(const side of [-1,1] as const) {
    p.begin(0,0,1,0,side);
    p.shape('M9 36Q13 33 26 34L34 32 26 36 19 36 14 39Z',bronze);
    p.stroke('M11 35L18 34 25 34 37 31M12 37L15 38M25 38L37 35M23 43L34 42M32 45L38 46',brass,.6);
    p.stroke('M14 35L17 35M31 35L38 33M16 41L21 41M41 32L46 29',rim,.63);
    p.comb([14,45],[30,44],[-1.2,-2.28],10,'#271523ae',.49);
    for(let i=0;i<5;i++){
      p.begin(0,36,1,(i-2)*.34);
      p.shape('M8.4-1L12.3-.17 9.16 1.33Z',brass,ink,.56);
      p.end();
    }
    p.end();
  }
}

/** A hinged, soot-dark watch lamp with the same copper sun as the breast
 * clasp. Coordinates are relative to the charred end of the wick. */
export function ironLamp(p:Pen,a:Action,inside?:()=>void):void {
  const {m,g}=a;
  const {t,light,spark,flame:lit}=g;
  const heat=lit*(.94+.04*Math.sin(t*14.61)+.025*Math.cos(t*19.42))+.12*m.shine;
  const warm=light*.61+.29*lit+.24*spark;
  const bronze=pigment('#89503d','#ca7131',warm);
  const brass=pigment('#b67d57','#ffc864',warm);
  const rim=pigment('#af8d76','#ffe7a9',warm);
  const shadow=pigment('#20131c','#5f231d',warm);
  p.begin(...m.wick);
  if(heat>.001) bloom(p.ctx,1,-12,219,heat*.89);
  const iron=p.grad(-48,3,46,-13,'#171019','#68312a','#291a24','#593029',bronze,'#150e19');
  // There is a shadowed back pane, three facets facing the camera, and
  // a curved copper mirror immediately behind the wick.
  p.shape('M-47-53L-24-60H23L46-52 48 25 29 39-24 38-48 25Z',iron,ink,3.23);
  p.shape('M-43-50L-24-44-23 33-45 25Z',p.wash(-52,31,'#241828',pigment('#594050','#ffa83d',heat),'#39202a'));
  p.shape('M-23-47H23L25 32H-24Z',p.wash(-49,29,'#221727',pigment('#49394a','#ffbd43',heat),'#311622'));
  p.shape('M24-46L44-50 45 24 24 33Z',p.wash(-51,25,'#302034',pigment('#674c54','#f99024',heat),'#371d28'));
  p.stroke('M-34-44V25M-25-46V25M25-45V26M36-45V19','#170e1a94',2.18);
  reflector(p,t,heat);
  p.pool(1,27,26,3.31,'#120c15d3','#25162230','#150d1900');
  p.shape('M-23 27L-17 19-10 17-6 12 6 12 10 18 17 20 23 27Z',iron,ink,1.84);
  p.shape('M-9 12L-8 0-5-2 1 2 6-3 8 1 8 12Z','#2f1817',ink,1.61);
  p.stroke('M-6 8L-8-2-4-6 2-3 5-5 7-1 5 7',ink,2.76);
  p.stroke('M-5-6L0-4 5-5M-4-2L-5 0M1-1L4-2','#8b7865',1.23);
  p.stroke('M-9 7L6 5M-8 11L8 9M-7 15L7 13',bronze,2.56);
  p.stroke('M-7 6L2 5M-8 10L-2 10M-17 21L-9 18 10 19',brass,.98);
  p.stroke('M-18 22Q0 26 18 22M-16 23Q0 28 16 23','#210e16',.84);
  p.stroke('M-18 21Q-9 23-5 22M3 24L10 23M-11 17L-4 16M-6 4L-3 2M2-4L4-3',rim,.66);
  p.stroke('M-5 1L-3-4M-4 1L-2 0M1 1L2-3M4 1L5-2','#471921',.79);
  p.begin(0,-4);
  oilFlame(p,t+130,heat,1.19);
  p.end();
  // Draw the splint behind the glazing bars, not pasted on their surface.
  if(inside) {
    p.begin(-m.wick[0],-m.wick[1]);
    inside();
    p.end();
  }
  p.stroke('M-40-38L-30-19M-41-32L-32-16M-17-25L2-8M-16-18L-7-9M2-39L15-29M12 8L19 14M29 7L41 21','#ffe3b958',1.6);
  p.stroke('M-40-13L-33-6M-12-37L-2-28M36-31L38-29M34-31L40-23','#ffe6c984',.91);
  p.stroke('M-46-21Q-36-31-24-19Q-17-32 0-40Q17-32 24-19Q36-31 46-21M-44 8Q-33 19-24 12L-11 26M44 8Q33 19 24 12L11 26',
    shadow,2.14);
  p.stroke('M-22-20Q-12-34 0-38Q14-30 22-20M-42-21L-35-25 -28-22',bronze,.81);
  scoring(p,heat,brass,rim);
  for(const x of [-46,-23,23,46]) {
    const h=Math.abs(x)>25;
    const top=h?-54:-47,bottom=h?27:33;
    p.line([x,top,x,bottom],ink,h?7.72:5.12);
    p.line([x,top,x,bottom],bronze,h?3.7:2.13);
    p.line([x-.72,top+4,x-.72,bottom-13],brass,.92);
    for(const y of [top+4,bottom-5]) {
      p.oval(x,y,h?4.84:3.68,h?4.26:3.22,bronze,ink,1.44);
      p.oval(x+.28,y-1.12,1.26,1,brass);
    }
  }
  p.shape('M-50 23L-27 29H27L50 23 50 31 43 35 38 43 45 47 43 51H-43L-45 47-38 43-43 35-50 31Z',iron,ink,2.71);
  p.stroke('M-48 26L-27 32H27L47 26M-39 36L-22 40H22L39 36M-40 47H39',brass,1.43);
  p.stroke('M-43 34L-26 37H26L43 34M-39 42H34',ink,1.66);
  p.stroke('M-48 27L-34 30M-26 33L-14 33M12 33H24M37 29L48 26M0 48H34',rim,1.12);
  rays(p,bronze,brass,rim);
  p.oval(0,36,9.82,9.2,bronze,ink,1.88);
  p.oval(0,36,6.68,6.79,ink,brass,1.21);
  p.oval(-1.02,35.28,4.13,4.52,lit>.01?pigment('#752a20','#ffaf3c',lit):'#72271f');
  p.shape('M-5 36L-1 31.4 2.6 34.1 1.2 38-2.41 39.2Z',pigment('#991c17','#ff6e16',lit));
  p.stroke('M-4.67 35L-1 31.74 1.32 33.18M.93 37.75L2.35 36.15',brass,.69);
  p.oval(-2,33.91,1.5,1.1,rim);
  p.shape('M-53-56L-24-51H24L53-56V-49L25-44H-24L-53-49Z',iron,ink,2.43);
  p.stroke('M-50-54L-23-49H23L50-54',brass,1.76);
  p.stroke('M-43-54L-24-50M3-50H15M32-51L48-54',rim,1.19);
  // Projecting steel striker, on the near lip of the iron housing.
  p.shape('M-8-53L-7-59H17L20-51 16-49H-8Z','#473038',ink,1.54);
  p.stroke('M-5-58L14-58 17-54M-2-55H8',rim,1.11);
  p.begin(-49,-56,1,-m.guardCap*1.69);
  p.begin(49,56);
  p.stroke('M-10-80C-27-126 27-126 10-80',ink,9.1);
  p.stroke('M-10-80C-27-126 27-126 10-80',bronze,4.98);
  p.stroke('M-11-84C-23-123 23-123 10-84',brass,1.42);
  p.stroke('M-14-99Q-12-109-3-111M6-110Q13-106 13-99',rim,1.11);
  p.shape('M-50-56L-41-65-39-70-28-71-17-80-10-81-10-87H10V-81L19-79 31-70H39L41-66 50-56 25-51H-25Z',iron,ink,2.59);
  p.stroke('M-47-57L-37-67 0-70 37-67 47-57M-28-69L-17-78H16L29-69M-8-84H8M-44-55L-25-54H25L44-55',brass,1.32);
  for(let i=-3;i<=3;i++) {
    const x=i*11;
    p.begin(x,-60-.68*Math.abs(i),1,.14*i);
    p.shape('M-2.54 3L-2.42-1 0-5 2.52-1 2.38 3Z',ink,bronze,.81);
    p.stroke('M-1.91 2.68L2.32 2.68 2.26-.3',brass,.51);
    p.stroke('M-1.46-3L-.29-4.02M-.68 3.4L1.64 3.4',rim,.47);
    p.end();
  }
  p.stroke('M-33-65L-30-69M-12-79L-3-79M5-79H10M22-68L33-68M17-55L23-55',rim,1.09);
  p.end();p.end();
  p.oval(-49,-54,5.41,5.13,bronze,ink,1.8);
  p.oval(-49,-54,2.31,2.4,brass,ink,.83);
  if(heat>.005) bloom(p.ctx,0,-13,52,.22*heat);
  p.end();
}
