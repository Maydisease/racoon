import {Brush,crop} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {Pen,ink,tau} from '../hearth/brush';
import {bead,fleur,gild,radial,wear} from '../airway/brass';
import {flightPlates,lens} from './oriel';

const light='#ffda89', teal='#6aa08a';
const casing='#422a23';

function gold(p:Pen,x:number,y:number,w:number,h:number) {
  return p.grad(x,y,x+w,y+h,'#281824','#9d5c27','#f4c679','#6a3c20','#372020','#ca8936');
}

/** The narrow tongue of each primary is held to the spine with two pins.
 * Paint these on a separate strip for the fan to work in real depth order. */
function quill(p:Pen) {
  const body='M-4-7Q21-22 87-18L112-11 136-12Q173-16 192-5L222-4 198 5Q152 15 119 14L114 18 81 15 46 22 8 16Q-17 6-4-7Z';
  p.shape(body,p.grad(0,-21,2,21,'#1b151d','#366052','#74a484','#26504a','#151921'),ink,3.51);
  p.clip(body);
  for(let i=0;i<53;i++) {
    const x=2+4.11*i;
    const w=18*(1-i/67);
    p.line([x+18,-w*1.47,x,-2,x+19,w*1.71],i%2?'#221719ab':'#f8c98275',1.72);
  }
  p.end();
  p.stroke('M4-1Q79 5 203-4',casing,9.1);
  p.stroke('M4-2Q82 2 216-4',light,2.61);
  p.stroke('M9-16Q81-22 112-11L135-11Q173-15 192-5L216-4','#efbc60',2.53);
  p.stroke('M7 16L45 21 80 13 115 17 121 13Q176 12 212-2',teal,1.76);
  for(let j=0;j<4;j++) {
    const x=j*34+19;
    p.fill([x,-9,x+11,-3,x+18,0,x+3,7,x-6,0],gold(p,x-5,-4,16,8),ink,1.81);
    bead(p,x,0,3.26);
  }
  wear(p,body,-4,-21,227,47,271);
}

// A blue-green underfeather is visible between the long gold-edged
// primaries. The breaks in its vane expose the bevel of the next plate.
function vane(p:Pen) {
  const body='M-3-8Q50-24 116-19L102-13 128-19Q169-18 210-6L193-5 217-2Q192 11 145 13L134 8 138 15 89 17 82 13 79 18Q42 27 1 12Z';
  p.shape(body,p.wash(-20,20,'#1d2027','#377066','#295149','#102328','#0b111c'),ink,3.11);
  p.clip(body);
  for(let i=0;i<38;i++){
    const x=12+i*5.12,v=21-i*.28;
    p.line([x+21,-v,x,-1,x+18,v],i%3?'#132121':'#628473',1.36);
    p.line([x+20,-v+4,x+3,-2],'#92b791',.74);
  }
  wear(p,body,-3,-20,223,42,267);
  p.end();
  p.stroke('M7-9Q52-25 113-19L104-14 129-19Q169-18 206-6M188-5L215-2','#dd9e50',1.88);
  p.stroke('M13 15Q45 23 77 17L82 12 92 17 138 15 134 8M144 13Q188 10 215-2','#548875',1.72);
  p.stroke('M4-1Q103 3 209-3',ink,6.5);
  p.stroke('M4-2Q144 1 205-3','#ac723d',3.8);
  p.stroke('M16-3L68-2M81-2H98M132-3L193-4','#fed78c',1.25);
  for(let j=0;j<4;j++)bead(p,j*41+28,-.26,2.91);
}

function covert(p:Pen) {
  const body='M-4-11C23-34 68-34 111-21L138-8 126-8 155-1Q66 43 2 12Z';
  p.shape(body,p.wash(-30,29,'#151220','#69311f','#cf7e35','#874326','#2d1b20'),ink,3.18);
  p.clip(body);
  wear(p,body,7,-29,149,56,131);
  p.shape('M5-9Q56-37 117-14L103-13 135-4Q87 17 38 13Z',
    p.wash(-20,12,'#71a98d','#264f4a','#182324'),ink,1.38);
  for(let i=0;i<16;i++){
    const x=17+i*5.96;
    p.line([x+23,-24,x,-5,x+22,17],i%2?'#183432':'#739580',1.1);
  }
  p.end();
  p.stroke('M0-12Q57-48 135-8L124-8 154-2M33 20Q96 25 151-.12','#ffcd75',2.21);
  p.stroke('M4-1Q42 4 108-4L144-2',ink,8);
  p.stroke('M5-2Q74-1 109-4L146-2','#d79e51',3.31);
  p.stroke('M60-4L109-5M28-9Q72-35 110-14','#ffdd8c',1.11);
  p.shape('M18-2L33-10 56-4 40 7 31 6Z',gold(p,33,-10,7,19),ink,1.4);
  bead(p,36,-2,4.14);
  for(const x of [64,92,115])bead(p,x,-3,2.41);
}

function chest(p:Pen) {
  for(let k=0;k<4;k++) {
    p.begin(32,-44,1,-.42+.17*k);
    p.ctx.scale(.71-k*.059,.77);
    quill(p);p.end();
  }
  for(const x of [-22,31]) {
    p.line([x,-53,x+8,-21,x-4,1],ink,11);
    p.line([x,-53,x+8,-21,x-4,1],'#b47939',6.72);
    bead(p,x+7,-21,6.51);
    for(let i=0;i<3;i++)gild(p,[x-5,-5,x-15+11*i,-6,x-21+11*i,3],3.42);
  }
  const shell='M-97-130Q-93-133-68-125Q6-98 61-89L109-46Q79-34 60-42C11-5-76-17-93-66Q-104-91-97-130Z';
  p.shape(shell,p.grad(-96,-116,42,-24,'#142326','#366353','#5e8870','#183435','#242129'),ink,3.31);
  p.clip(shell);
  for(let row=0;row<7;row++) {
    for(let i=0;i<10;i++) {
      const x=-100+22*i+(row%2?11:0);
      const y=-17-14*row;
      p.begin(x,y,1,-.23);
      p.shape('M-14-11L-14 5 0 16Q10 10 12-2L13-14Z',p.wash(-16,13,'#223532','#326758','#203733'),casing,1.61);
      p.stroke('M-13 3L0 15Q10 10 12 1','#e9a853',1.58);
      p.stroke('M-8 0L0 7 7 1M-8-5L0 1 8-6','#7ca789',1.11);
      p.end();
    }
  }
  p.end();
  wear(p,shell,-107,-130,224,147,970);
  gild(p,'M-96-119Q-98-80-63-51Q-20-19 28-44',4.71);
  p.oval(2,-68,43,43,gold(p,-42,-104,89,84),ink,2.41);
  p.oval(2,-68,38,38,'#2c1922',light,1.4);
  for(let k=0;k<12;k++) {
    p.begin(2,-68,1,k*tau/12);
    p.line([-2,-21,-4,-31,1,-38,5,-29,2,-21],nickel,2.54);p.end();
  }
  p.oval(2,-68,22,22,radial(p,-3,-80,33,'#9addb7','#347978','#132724'),ink,2.24);
  fleur(p,2,-68,19);
  for(let i=0;i<13;i++) {
    const u=i*.27;
    bead(p,-23+Math.cos(u)*62,-79+Math.sin(u)*49,2.78);
  }
}
const nickel='#c98543';
function head(p:Pen) {
  const cap='M-42-19Q-42-44-17-52C14-61 40-47 46-26L47-11 57 6 34-2 30 10 21 7 18 18 11 13-4 31-19 21-32 26-41 17-52 17-48-5Z';
  p.shape(cap,p.grad(-12,-51,19,30,'#2a3636','#597f68','#283e38','#1c1f25'),ink,3);
  p.stroke('M-42-21Q-29-59 8-52L35-41 46-25M23-47L60-73Q62-54 38-35',light,3.51);
  p.shape('M-34-32Q-7-53 19-43L33-32 18-30 10-13 4-3-34 10Z',gold(p,-22,-49,22,57),ink,2);
  for(let k=0;k<3;k++)gild(p,[3,-36,26+k*7,-54,35+k*12,-72+k*5],4.81);
  p.oval(-18,-17,19,20,'#54301d',ink,2.31);
  p.oval(-18,-17,16,16,'#150f16','#ffce79',2.69);
  p.oval(-18,-17,11,11,'#402022',ink,1.24);
  p.stroke('M7-15L30-21 39-14M7-5L22-10 41-7M1 3L16 2 29-2',light,1.68);
  wear(p,cap,-52,-47,107,67,336);
  bead(p,22,-20,3.51);bead(p,14,1,3.07);
  p.shape('M-39-19L-62-17-88 5-57-1-39-4Z',gold(p,-74,-17,4,19),ink,2.67);
  p.stroke('M-39-18L-60-15-83 2',light,1.43);
  p.oval(-24,28,11,7,gold(p,-31,25,19,4),ink,2.57);
}

function paint(c:Brush) {
  const p=new Pen(c,44813);
  p.begin(148,178);chest(p);p.end();
  p.begin(470,100);head(p);p.end();
  p.begin(30,232);quill(p);p.end();
  // A cradle fixed to the stone wall. The stopped pinion rests on a
  // trefoil cut in the lower catch.
  p.begin(430,232);
  const shoe='M-151-24L133-22 120-12 94-11 92 0 51 4Q29 19 18 54L3 68-18 53Q-23 34-59 4L-113-1-121-11-145-11Z';
  p.shape(shoe,gold(p,-12,-25,12,94),ink,3.72);
  p.stroke('M-142-18L129-17M-103-6L91-5M-43 2Q-10 25 0 53L35 4',light,2.22);
  for(let k=0;k<9;k++)bead(p,-106+26*k,-10,k%2?3:5);
  fleur(p,1,16,19);
  wear(p,shoe,-139,-24,271,94,377);
  p.end();
  p.begin(30,342);vane(p);p.end();
  p.begin(290,345);covert(p);p.end();
}
export const aviary=crop(paint,[0,0,580,390],2.73);

export function bird(p:Pen,f:ReelFrame,x:number,y:number,s:number,lift:number,call:number,
                     eye:number,headPitch=0) {
  const c=p.ctx,a=f.layers[7],dx=a.width/580,dy=a.height/390;
  const draw=(u:number,v:number,w:number,h:number,x:number,y:number)=>
    c.drawImage(a,u*dx,v*dy,w*dx,h*dy,x,y,w,h);
  p.begin(x,y,s);
  draw(277,201,290,104,-153,-7);
  p.begin(0,0,1,-.013*call);
  draw(20,6,361,188,-128,-172);
  p.begin(-64,-105,1,-.46+.39*lift+headPitch+.042*call);
  p.shape('M-47-11L-71-1-41 5Z','#261324');
  p.begin(-42,-2,1,-.55*call);
  p.stroke('M-32 4L-11 4 0-1','#69271e',3.4);
  p.shape('M5-4L-39 6-12 9 3 6Z',p.wash(-7,8,'#39111e','#c8803a','#f5c675'),ink,2.07);
  p.stroke('M-35 6L-17 7-2 4','#ffe498',1.22);
  p.end();
  draw(379,12,187,137,-91,-88);
  p.stroke('M-81 3Q-65-7-48-10M-58-12L-44-15','#fff1c3',.94);
  p.stroke('M-55-6L-42-10M-49-4L-42-7M-35 6L-22 11-12 12M-25 16L-13 19','#ffbf68',.96);
  p.oval(-49,-12,4.7,1.7,ink,'#e4a852',.65,-.21);
  bead(p,-39,-6,2.46);
  lens(p,f.seconds,eye,call);
  p.end();
  p.begin(6,-71);
  flightPlates(p,draw,f.seconds,lift,call,eye);
  p.end();p.end();p.end();
}
