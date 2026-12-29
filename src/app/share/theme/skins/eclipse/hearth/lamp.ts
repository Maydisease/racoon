import {bloom} from '../fire';
import {oilFlame} from './oil';
import {ink, Pen, pigment} from './brush';

const bronze = '#b9682e';

/** Reflections are behind the wick on the two bevelled side panes. The
 * flame stays single and legible through the flatter centre window. */
function reflectors(p:Pen,t:number,alive:number) {
  if(alive<.005)return;
  p.begin(0,0);p.ctx.globalAlpha*=Math.min(.95,alive);
  p.pool(-2,-10,66,72,'#fff6bd','#ffca53dd','#ff992d76','#ff762100');
  for(const side of [-1,1] as const) {
    p.begin(31*side,-3,1,.04*Math.cos(t*4+side),side);
    p.ctx.globalAlpha*=.41+.04*Math.cos(t*13.8+side);
    p.ctx.scale(.75,.82+.06*Math.sin(t*9.51+side));
    p.shape('M2 9Q-5 4-4-6C-6-17 3-16-.5-28Q7-22 3-13Q7-8 7 0Q6 6 2 9Z',
      p.wash(-22,8,'#ff7c1a','#fff7ca','#ffde6b'));
    p.shape('M-5 12Q1 16 6 11Q6 19 0 20Z','#ffe8ab');
    p.end();
  }
  p.end();
}

/** Oil cup, braided wick and its charred collar sit in front of the
 * reflector. Keeping the sill beneath them stops a lit flame floating. */
function burner(p:Pen,heat:number,gilt:string) {
  const metal=p.grad(-16,0,16,0,'#4c2925','#a85a2b',gilt,'#79341e','#c58039','#4b2724');
  p.oval(0,24,20,3.02,pigment('#27131d','#7b3320',heat));
  p.shape('M-17 26L-16 21-12 19-11 16-8 14H8L11 16 12 19 16 21 17 26Z',metal,ink,1.23);
  p.oval(0,17,11.22,1.81,'#6d321d','#38131a',.88);
  p.shape('M-6 16L-5 7-2 4-1-1H1L2 4 5 7 6 16Z',metal,ink,1.01);
  p.stroke('M-6 11H6M-5 14H5M-8 16L-4 17 8 16M-11 20H11M-15 23H14',ink,1.08);
  p.stroke('M-9 16L-3 15 7 16M-5 9L1 8M-10 19L-3 20H6M7 20L10 19M-13 22L-8 22M-6 22H-3M2 22H8',gilt,.85);
  p.stroke('M-1.36 4L-2.8-.47M-.27 3L.13-1.88M1.14 3.03L1.82-.66','#35202a',.96);
  p.stroke('M-.02-1L.08-2M-1 2L-1.6-.3M1.08 1L1.71.4',pigment('#898078','#fff5c5',heat),.82);
}

/** Window mullions, hairline breaks in the old glass and the narrow
 * reflection of the open sky. All marks move with the plate. */
function glass(p:Pen,t:number,heat:number) {
  p.clip('M-41-40L-21-37H21L41-40V24L21 29H-21L-41 24Z');
  p.shape('M-41-40L-25-37V28L-41 23Z',p.grad(-41,0,-25,0,'#36132959','#ffc09022','#ffdbac03','#51182245'));
  p.shape('M23-37L41-40V24L23 28Z',p.grad(23,0,41,0,'#6f1b1e5d','#ffc05e18','#ffffff11','#43172977'));
  p.shape('M-22-37H22V26H-22Z',p.wash(-37,26,'#33212b48','#fff1c406','#fff6d902','#9241222e','#200f243b'));
  p.shape('M-41-40L-37-41-24-19-24-12ZM-40-22L-35-13-25-4-26 1ZM-17-38L-10-38 14-8 1-16Z','#fff9d52c');
  p.shape('M38-33L26-8 26 1 38-22ZM38 5L29 23 35 22 39 14Z','#ffebcd30');
  p.stroke('M-38-37L-28-19M-38-31L-34-25M-17-32L-8-21M-13-32L-11-29M-16-19L-12-14M28 7L37 19M32 8L37 15','#fff9d58f',.74);
  p.stroke('M-39-37L-39-25M-38-19V-4M-39 7L-39 17M-18-24V-13M-18-3V9M18-35L18-25M18 9V21M40-36V-8','#ffefb479',.48);
  p.stroke('M-34 12L-37 14M-32 13L-30 10M-31 9L-29 8M-16 17L-13 14M-9 16L-7 15M7 18L11 15M14-28L12-25M32-27L29-24M31-23L30-21','#40132557',.43);
  p.stroke('M-29 8L-30 10M-16 18L-14 16M10 17L12 15M13-24L16-28M31-20L33-23','#ffdca996',.39);
  p.begin(0,0);p.ctx.globalAlpha*=heat*(.64+.27*Math.cos(t*6.7));
  p.stroke('M-33 4L-32 8M-31 11L-30 13M-18 6L-18 12M32-15L33-8M34-4V-1','#fffad4',.59);
  p.end();
  p.end();
}

/** Patina collects in the cast recesses. Polished edges are intentionally
 * interrupted where fingers have chipped the tinning away. */
function filigree(p:Pen,gilt:string,cap:boolean) {
  if(cap) {
    p.shape('M-42-51Q-36-59-11-67L-16-63-29-56-23-57-35-52Z','#ec8d4a7a');
    p.shape('M-17-46L-13-55-10-57-13-51-6-54-7-47ZM12-62Q20-56 21-47L25-48 22-53 28-52Z','#33132575');
    p.stroke('M-40-49L-28-48M-27-47L-22-46M-17-46H-6M3-46H9M15-46L22-47M26-48L41-50','#4a201f',.83);
    p.stroke('M-35-53L-32-55M-33-53L-30-55M-29-54L-27-56M-8-64L-5-65M-2-63V-61M3-64L5-62M7-61L8-60M27-54L30-53M34-52L38-51',gilt,.56);
    p.stroke('M-26-60L-22-61M-20-61L-18-62M-15-54L-14-56M-10-49L-8-48M4-56L5-54M14-62L15-61M27-52L29-52','#441821',.62);
    p.comb([22,-52],[29,-51],[2,2],6,'#2c141986',.55);
  } else {
    p.stroke('M-44 26L-23 31H-7M7 31H21L42 26M-28 36L-18 38H-7M9 38L19 37 28 35','#411c20',.75);
    p.stroke('M-41 28L-35 29M-26 32L-21 33M-15 31L-12 31M12 31L15 31M24 32L28 31M31 30L33 29M36 28L41 27',gilt,.62);
    p.stroke('M-31 35L-30 36M-26 35L-25 36M-9 37L-8 38M23 36L25 35M35 33L37 31','#2c151f',.64);
    for(const side of [-1,1] as const) {
      p.begin(0,0,1,0,side);
      p.shape('M6 34Q9 29 15 33L11 33Q13 35 9 36Q10 34 6 34Z',gilt);
      p.oval(30,34,1.55,1.48,bronze,ink,.64);
      p.oval(29.62,33.42,.67,.54,gilt);
      p.end();
    }
  }
}

/** The wick is the origin. The three visible panes, cast base and hinged
 * pierced reflector are attached to the same point at every scale. */
export function lantern(p: Pen, t: number, heat: number, lid = 0, small = false,
                        throughGlass?: () => void): void {
  const c = p.ctx;
  const alive = heat*(.956+.036*Math.cos(t*13.5)+.026*Math.cos(t*18.27));
  if (alive > .005) bloom(c,1,-7,176,.82*alive);
  const gilt = pigment('#916239','#ffcf77',heat);
  const edge = pigment('#402328','#cb6a25',heat);
  const shade = p.grad(-49,0,49,0,'#321925','#a25a2f','#441e1c',edge,'#26121d');
  p.shape('M-44-45L-20-50H21L44-45V25L22 33H-21L-44 24Z',shade,ink,3);
  p.shape('M-41-44L-23-40V28L-41 23Z',p.wash(-45,25,'#281f32',pigment('#655060','#ffbf48',heat),'#52281c'));
  p.shape('M-20-40H19V29H-20Z',p.wash(-43,31,'#382335',pigment('#484454','#ffc544',heat),'#361527'));
  p.shape('M23-40L41-44V22L23 28Z',p.wash(-44,29,'#402539',pigment('#5a5056','#fdaa2b',heat),'#50251b'));
  p.stroke('M-35-43V21M-12-42V25M14-42V25M36-44V22','#110b1370',1.8);
  p.clip('M-41-45L0-49 41-45 41 23 20 29H-19L-41 23Z');
  reflectors(p,t,alive);
  burner(p,heat,gilt);
  oilFlame(p,t,alive);
  p.end();
  throughGlass?.();
  glass(p,t,heat);
  // Leaded panes are thin enough to leave the flame visible.
  p.stroke('M-42-21L-32-30-22-19-1-39 21-19 33-31 42-23M-42 8L-31 17-22 8-1 28 21 8 31 18 42 7',edge,.96);
  p.stroke('M-39-25L-32-31-28-26M-17-25L-8-33M17-24L13-28M28-27L33-32M-18 10L-14 14M12 16L18 10',gilt,.51);
  for (const x of [-43,-21,21,43]) {
    const y = Math.abs(x)>30 ? -45 : -41;
    p.line([x,y,x,-y-15],ink,4.46);
    p.line([x-.26,y,x-.26,-y-15],bronze,2.28);
    p.line([x-.96,y+3,x-1.02,-y-23],gilt,.71);
    for(const at of [-33,19]) {
      p.begin(x,at);
      p.shape('M-2-2L2-2 2 2-2 2Z',bronze,ink,.81);
      p.stroke('M-1.6-1H.8M-1.6.74H-.2',gilt,.63);
      p.end();
    }
  }
  p.shape('M-46 20L-21 26H21L46 20V26L36 38 18 42H-17L-36 38-46 26Z',shade,ink,2.85);
  p.stroke('M-44 23L-20 29H19L43 23M-37 35L-19 39H16L37 34',gilt,1.24);
  p.stroke('M-40 29L-29 33-25 31-18 36-10 33-5 36 4 33 10 36 17 33 23 35 28 31 33 32 40 28',ink,1.23);
  filigree(p,gilt,false);
  p.oval(0,34,3.7,3.7,small?'#844226':'#94291e',gilt,1.1);
  p.shape('M-2 33L.4 31.4 2.3 33 1.14 34.61-.93 34.13Z','#ff6c29');
  p.oval(-.99,32.66,.91,.58,'#ffedac');
  p.shape('M-50-48L-21-43H21L50-48V-42L22-36H-21L-50-42Z',shade,ink,2.5);
  p.stroke('M-48-46L-20-41H20L47-46',gilt,1.36);
  p.stroke('M-44-44L-21-39H-2M2-39H21L43-43','#852b1b',.79);
  p.stroke('M-39-44L-34-43M-17-41L-8-41M12-41L15-41M27-42L34-43','#fff0bb',.58);
  // Signed opening shows the hinge on the other side in a reverse view.
  if(lid<0) p.begin(0,0,1,0,-1);
  p.begin(-44,-47,1,-1.78*Math.abs(lid));
  p.begin(44,47);
  p.stroke('M-6-69C-19-100 20-100 6-69',ink,6.17);
  p.stroke('M-6-69C-19-100 20-100 6-69',bronze,3.26);
  p.stroke('M-8-76Q-11-86-3-91M-1-91.5Q5-92.38 8-86M9-84L9-79',gilt,1.17);
  p.shape('M-46-48Q-40-62-10-69L-9-75H9L11-69Q38-64 46-48L21-43H-22Z',shade,ink,2.6);
  filigree(p,gilt,true);
  p.stroke('M-44-49Q-39-60-9-68M-21-45Q-19-58-5-67M21-45Q19-58 6-67M-8-71L8-71M-42-48L-19-44H20L43-48',gilt,1.11);
  p.stroke('M-7-73H7M-9-69H9M-20-50Q-19-57-9-64M18-50Q16-56 9-62','#4a1b1d',.73);
  for(let i=-2;i<=2;i++) {
    const x = i*12;
    p.begin(x,-53-2*Math.abs(i),1,.3*i);
    p.oval(0,0,2.1,3.4,ink,bronze,.78);
    p.stroke('M-2 1Q-.41 4.83 1.68 2.09',gilt,.62);p.end();
  }
  p.end(); p.end();
  p.begin(-44,-47);
  p.oval(0,0,3.6,3.59,bronze,ink,1.14);
  p.oval(0,0,1.41,1.41,'#57211b',gilt,.61);
  p.stroke('M-2-1.71L-.5-2.69',gilt,.61);p.end();
  if(lid<0) p.end();
  if (alive>0) bloom(c,0,-9,48,.26*alive);
}
