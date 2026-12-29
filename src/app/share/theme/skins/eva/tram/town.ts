import {Brush,Kit,ReelFrame,kit} from './art';
import {crop} from '../../../scenery/paint';

const w=2176,h=1750;
const outline='#352439',iron='#302e46';
const stucco=['#f5d79f','#ffd7bb','#edb080','#f6ce93','#c0c5af'];
const slate=['#7d5c65','#93645e','#77565c','#785a59','#6b727c'];
const edge='#fff6c7';
function hedge(b:Kit,x:number,y:number,a:number,d:number,near=false) {
  const {fill,line,dab,rand}=b;
  const n=near?140:50;
  for(let i=0;i<11;i++) {
    const u=(rand()-.5)*1.82;
    const v=(rand()-.5)*(1.3-u*u*.57);
    const cx=x+a*u,cy=y+d*v;
    const hw=a*(.17+.27*rand()),hh=d*(.3+.39*rand());
    line([x,y+d,cx,cy],outline,Math.max(.89,a*.037));
    fill([cx-hw,cy,cx-hw*.52,cy-hh*.77,cx-.21*hw,cy-hh,cx+.69*hw,cy-hh*.81,cx+hw,cy,
      cx+.52*hw,cy+hh*.43,cx-hw*.57,cy+hh*.52],i%2?'#1b3441':'#263543');
    const colors=near?['#37523c','#516b3c','#657b40','#93a04e','#c4ba55','#edd872']
                     :['#305054','#3f5952','#55754d','#72905e','#abb562','#c9c27d'];
    for(let j=0;j<n;j++) {
      const z=rand()*Math.PI*2,r=Math.sqrt(rand());
      const dx=r*Math.cos(z),dy=r*Math.sin(z);
      const q=(.036+rand()*.133)*(hw+hh);
      const color=colors[Math.min(5,Math.floor(rand()*2.02+Math.max(0,-dx-dy)*2.84))];
      dab(cx+hw*dx,cy+hh*dy-hh*.48,q,q*(.38+rand()*.64),color,q*(-.67+rand()*1.34));
    }
  }
}

function balcony(b:Kit,x:number,y:number,width:number,scale:number) {
  const {ctx,rect,line,oval,fill}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  const a=width/scale;
  fill([-1,-5,a,-6,a+8,6,a+4,13,-2,14,-10,6],'#b08565',outline,1.6);
  line([-7,6,a+7,5],edge,2.43);
  for(let j=0;j<2;j++)rect(j*(a-12),13,12,12,'#ac866b',outline,1.36);
  rect(-6,-33,a+12,40,'#2c213847');
  for(let u=-5;u<a+8;u+=11){
    line([u,-32,u,4],iron,3.06);
    line([u-1,-30,u-1,3],'#976e4c',1);
    oval(u,-29,2.3,2.3,'#c39a74',outline,1.25);
  }
  line([-6,-32,a+7,-32],iron,6);
  line([-6,-34,a+7,-34],'#fdd596',1.35);
  line([-7,-21,a+5,-21],iron,2.72);
  ctx.restore();
}

export function house(b:Kit,x:number,base:number,width:number,high:number,variant:number,facade=false) {
  const {ctx,fill,rect,line,oval,mask,stipple,rand,wash}=b;
  ctx.save();ctx.translate(x,base-high);
  const i=variant%5;
  const g=stucco[i],side=slate[i];
  const face=width*.71;
  const roof=width*.244;
  const wt=facade?1.94:1.13;
  // Narrow houses step downhill to the wharf. Roofs have a clay ridge
  // above two tiled pitches, little attic vents and a single aerial.
  const front=[0,0,face*.45,-roof,face,0,face,high,0,high];
  fill(front,wash(0,0,face*.66,high,g,g,'#c5997a'),outline,wt);
  fill([face,0,width,-width*.08,width,high,face,high+1],
    wash(face,0,width,high,side,'#bf8868','#735d61'),outline,wt);
  mask(front,()=>{
    fill([-4,7,face*.46,-roof+4,face+9,-2,face+14,19,face*.56,-roof+23,-4,31],'#81383254');
    for(let j=0;j<45;j++){
      const u=rand()*face,v=rand()*high;
      rect(u,v,1+rand()*18,1+rand()*4,j%3===0?side+'64':'#fff5c14d');
    }
    stipple(0,-roof,face,high+roof,Math.floor(width*high*.054),'#7129413e',1.86,-.48);
    stipple(0,-roof,face,high+roof,Math.floor(width*high*.056),'#fff7d461',1.62,.12);
  });
  rect(.56*width,-roof*1.22,width*.083,roof*.88,g,outline,wt);
  rect(.547*width,-roof*1.25,width*.108,roof*.14,'#953421',outline,wt);
  const top=[-8,-3,face*.45,-roof-6,width*.69,-roof-12,width+8,-width*.08,face-2,2,face*.45,-roof+4,0,4];
  fill(top,wash(0,-roof,0,0,'#f68543','#cd4325','#802333'),outline,wt);
  const tiles=facade?27:14;
  for(let j=0;j<tiles;j++) {
    const u=j/tiles;
    line([face*.45+(width*.69-face*.45)*u,-roof-5-6*u,face+(width-face)*u,-1-u*width*.08],
      j%3===1?'#ff975c':'#75292f',facade?2.94:1.24);
  }
  line([-6,-3,face*.45,-roof-6,width*.69,-roof-12],edge,wt*1.31);
  line([1,4,face*.45,-roof+2,face,2,width+4,-width*.08],outline,wt*1.64);
  line([face,1,width+5,-width*.08],edge,wt*.88);
  fill([face,1,width,-width*.08,width,12,face,20],'#34243e6a');
  if(i!==2) {
    line([.55*width,-roof,.55*width,-2.24*roof],outline,wt);
    line([.42*width,-2.12*roof,.73*width,-2.12*roof],outline,wt*.68);
    line([.49*width,-1.97*roof,.64*width,-1.97*roof],outline,wt*.76);
  }
  oval(face*.45,-roof*.31,width*.048,width*.049,'#364356',side,wt);
  line([face*.45,-roof*.5,face*.45,-roof*.11],g,wt);
  const rows=facade?3:2;
  for(let j=0;j<rows;j++)for(let k=0;k<3;k++) {
    const xx=k===2?width*.793:face*(.15+k*.43),yy=(j+.19)*high/rows+(k===2?-4:0);
    const mw=width*(k===2?.13:.19),mh=high/rows*.57;
    rect(xx-2,yy-2,mw+4,mh+5,'#eac298',side,wt);
    rect(xx,yy,mw,mh,wash(xx,yy,xx+mw,yy+mh,'#161f37','#314960','#567488'),outline,wt);
    fill([xx,yy+mh*.93,xx+mw,yy+mh*.4,xx+mw,yy+mh*.71,xx+mw*.57,yy+mh], '#bac0ac73');
    line([xx+mw*.48,yy,xx+mw*.48,yy+mh],g,wt*1.05);
    line([xx,yy+mh*.42,xx+mw,yy+mh*.42],g,wt);
    line([xx-4,yy+mh+2,xx+mw+4,yy+mh+2],side,wt*2.64);
    line([xx-4,yy+mh,xx+mw+4,yy+mh],edge,wt*1.3);
    if(facade&&k<2){
      for(const a of [xx-.44*mw,xx+1.04*mw]) {
        rect(a,yy,mw*.4,mh,'#366463',outline,wt);
        for(let m=0;m<13;m++) line([a+3,yy+3+mh*m/13,a+mw*.36,yy+4+mh*m/13],'#15293a',2.73);
        line([a,yy,a,yy+mh],'#91a785',1.81);
      }
    }
    if(j===0&&k===0&&variant%2===0)balcony(b,xx-width*.06,yy+mh,mw+width*.15,width/220);
  }
  line([width-2,-width*.06,width-3,high],outline,wt*1.4);
  line([width-5,0,width-7,high],edge,wt*.79);
  ctx.restore();
}

function petals(b:Kit,x:number,y:number,r:number) {
  const {ctx,rand,fill,line,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(rand()*1.3);ctx.scale(r/24,r/24);
  for(let j=0;j<5;j++) {
    ctx.rotate(Math.PI*.4);
    fill('M-3 1C-12-11-16-23-7-22L-1-26Q12-25 12-17Q10-8 3 0Z',
      j%2?'#ff7e67':'#ff9e92','#793745',1.18);
    fill('M-1 0L-6-17-1-8 2-19 5-19 4-7 2 1Z','#cf2545');
    line('M-9-17L-8-21-1-25 1-24','#ffe6ce',1.14);
  }
  oval(0,0,4.11,4.13,'#90283b');
  line([0,0,-5,-8,-16,-19],'#ffc85c',2.25);
  oval(-16,-19,2.65,3.48,'#fff7b9');
  ctx.restore();
}

/** One long, tileable run of stone stairs, 1280 across and 400 up.
 * The thin tread reveals a warm leading edge against the shaded riser. */
function stair(b:Kit) {
  const {fill,rect,line,stipple,rand}=b;
  for(let j=0;j<32;j++){
    const x=j*40,y=400-j*12.5;
    rect(x,y,41,382, j%3===0?'#785d61':'#634f60');
    fill([x,y+1,x+39,y-2,x+39,y+14,x+7,y+12,x,y+9],'#bd9873',outline,1.21);
    line([x+4,y,x+42,y],'#fff3bc',2.69);
    stipple(x+1,y+2,37,14,51,'#63435abb',2.23);
  }
  fill([0,441,1280,41,1280,402,0,801],'#7f6f76',outline,2);
  for(let row=0;row<10;row++){
    for(let x=-(row%2)*61;x<1281;){
      const length=77+rand()*66;
      const dx=Math.min(1280,x+length);
      const y=442+row*38-x*.3125,dy=y-.3125*(dx-x);
      const rock=[x+2,y+1,dx-4,dy+2,dx,dy+6,dx-1,dy+34,dx-7,dy+38,x+6,y+36,x,y+31];
      fill(rock,['#b39077','#ae8e78','#7a6565','#967469'][Math.floor(rand()*4)],'#443542',1.45);
      line([x+2,y+2,dx-5,dy+1.4],'#f7d9ac',1.29);
      b.mask(rock,()=>{
        stipple(x,dy,dx-x,y-dy+43,390,'#452a458a',2.28,-.26);
        stipple(x,dy,dx-x,y-dy+43,341,'#ffd79872',2.45,-.36);
        fill([x,y+2,x+17,y+5,dx-21,dy+19,dx,dy+9,dx,dy+42,x,y+45],'#38284238');
      });
      x=dx;if(x===1280)break;
    }
  }
  line([0,438,1280,38],outline,4.92);
  line([0,435,1280,35],edge,5.68);
  for(let j=0;j<24;j++){
    const x=rand()*1280,y=397-x*.3125;
    for(let i=0;i<8;i++){
      const u=(rand()-.5)*39;
      line([x,y,x+u,y-7-rand()*12],i%2?'#628041':'#c2b047',1.65);
    }
  }
}

function harbor(b:Kit) {
  const {rand,line,rect}=b;
  for(let tier=0;tier<3;tier++) {
    const k=tier===0?68:tier===1?109:192;
    const base=387+126*tier;
    for(let x=-76;x<2210;){
      const a=k*(.66+rand()*.67);
      const y=base-75*Math.sin(x*.0031+.7*tier)-39*Math.sin(x*.015+.8*tier);
      const d=(1+rand()*.86)*k;
      hedge(b,x+a*.6,y-d*.75,k*.57,k*.55);
      house(b,x,y,a,d,Math.floor(rand()*14),tier===2);
      if(tier<2)rect(x,y-1,a,597-y,'#765650');
      if(rand()<.67)hedge(b,x,y-14,k*.4,k*.32);
      x+=a*.86;
    }
  }
  for(let j=0;j<5;j++){
    const x=112+j*478,y=106+31*Math.sin(j*4);
    line([x,y,x+13,691],outline,12);
    line([x-3,y+2,x+10,680],'#bc7440',4);
    for(let i=0;i<2;i++){
      line([x-39,y+23+i*37,x+51,y+23+i*37],iron,7);
      for(let k=0;k<4;k++) rect(x-29+23*k,y+9+i*37,6,11,'#aa9c89',outline,1.2);
    }
    for(let n=0;n<5;n++){
      const path=new Path2D();
      const yy=y+n*9;
      path.moveTo(x-9+n*6,yy+12);path.quadraticCurveTo(x+239,yy+143,x+472+n*6,117+31*Math.sin((j+1)*4)+n*9);
      line(path,outline,n%2?2.12:1.09);
    }
  }
  rect(0,663,w,57,'#7e6d76',outline,3.2);
  line([0,663,w,663],edge,3.49);
  for(let j=0;j<27;j++)hedge(b,rand()*w,663,63+rand()*49,33+rand()*76);
}

function station(b:Kit) {
  const {fill,line,rect,rounded,stipple,oval,rand}=b;
  // A timber shelter with cool shadow under an old corrugated roof.
  for(const x of [60,704]) {
    rect(x-9,83,19,428,'#5b3833',outline,2.62);
    rect(x-6,86,5,409,'#a05d3a');
    rect(x-16,458,32,61,'#695c5a',outline,1.88);
    line([x-15,459,x+16,459],edge,2.32);
    line([x,207,x===60?153:611,96],outline,16.3);
    line([x,206,x===60?153:611,96],'#975530',9.8);
    for(const y of [116,204,334,448]){
      rect(x-12,y,24,9,'#433946',outline,1.56);
      oval(x,y+4.72,2.78,2.81,'#c8935e',outline,.88);
    }
  }
  fill([4,87,50,33,713,33,778,91,749,112,25,112],'#4d3a40',outline,2.33);
  for(let j=0;j<49;j++){
    const x=51+j*13.57;
    line([x,35,x+(j-23)*1.98,86],j%2?'#90644e':'#b58665',12.34);
    line([x-5,35,x+(j-23)*1.98-6,86],'#efd597',1.61);
  }
  rect(10,85,763,14,'#745048',outline,2.02);
  line([8,85,779,85],edge,3.46);
  line([22,111,752,111],'#bc7451',3.88);
  stipple(16,88,728,8,1245,'#ffd5978a',2.13);
  for(const x of [117,642]){
    line([x,106,x,147],outline,2.72);
    oval(x,156,18,14,'#fff0ac',outline,1.27);
    fill([x-27,153,x-6,140,x+6,140,x+27,153],'#39566a',outline,2.17);
  }
  line([392,113,392,139],iron,6);
  oval(392,184,56,57,'#59403c',iron,3);
  oval(392,184,49,49,'#ffedbe','#ad784a',3);
  for(let j=0;j<12;j++) {
    const a=j*Math.PI/6;
    line([392+37*Math.sin(a),184-37*Math.cos(a),392+44*Math.sin(a),184-44*Math.cos(a)],iron,3.62);
  }
  line([365,192,392,184,400,148],iron,4.28);
  oval(392,184,4,4,iron);
  for(const x of [141,338]){
    line([x,408,x,516],iron,11);
    line([x-7,456,x+18,456],iron,8.27);
  }
  for(let j=0;j<4;j++){
    const y=406+j*17;
    rounded(117,y,247,15,2,'#915132',outline,1.89);
    line([118,y+2,360,y+2],'#f6aa6b',1.76);
  }
  for(let i=0;i<5;i++){
    const x=460+i*23;
    line([x,48,x-28,66,x+8,73],i%2?'#abc46f':'#44593c',3.87);
  }
  hedge(b,604,72,105,34,true);
  hedge(b,689,116,46,34,true);
  hedge(b,714,457,46,65,true);
  for (let i=0;i<8;i++) petals(b,693+rand()*53,436+rand()*49,5+rand()*14);
  // A second, separate foreground strip with cracked concrete and a safety line.
  rect(0,548,800,198,'#806464',outline,2);
  for(let i=0;i<8;i++){
    const x=100*i;
    rect(x,548,100,43,'#dbaf85',outline,1.63);
    rect(x+1,587,99,11,'#a58466',outline,1.2);
    rect(x+3,604,96,131,i%3?'#68515a':'#896867',outline,1.36);
    line([x+1,552,x+98,552],edge,4);
    line([x+4,557,x+96,557],'#f6c530',5.83);
    stipple(x+6,562,87,28,186,'#75394e77',2.43);
    stipple(x+4,604,94,125,447,'#391f394d',2.43,1.35);
    stipple(x+5,606,91,121,391,'#f6c7946b',2.08);
  }
  for(let j=0;j<194;j++){
    const x=rand()*793,y=604+rand()*29;
    line([x,y,x+1,y+13+rand()*85],'#3020385b',rand()*5);
  }
}

function townPaint(ctx:Brush){
  const b=kit(ctx,1619);
  b.mask([0,0,w,0,w,725,0,725],()=>harbor(b));
  ctx.save();ctx.translate(0,738);
  b.mask([0,0,1280,0,1280,795,0,795],()=>stair(b));
  ctx.restore();ctx.save();ctx.translate(1350,753);station(b);ctx.restore();
  // A second course behind the stair tile. Its top edge is always hidden
  // by the first run, including the low corner when the camera dollies up.
  b.rect(0,1540,1280,201,'#735963');
  for(let row=0;row<5;row++)for(let j=0;j<12;j++) {
    const x=107*j,y=1540+row*40;
    b.rect(x+1,y+1,104,37,['#745964','#765960','#896462'][Math.floor(3*b.rand())],outline,1.31);
    b.line([x+3,y+2,x+101,y+2],'#bf9480',1.34);
    b.stipple(x+3,y+3,99,33,164,'#f9d29a50',2.32);
    b.stipple(x+3,y+3,99,33,133,'#281f35a0',2.16);
  }
}
export const quayside=crop(townPaint,[0,0,w,h],.94);

export function village(ctx:Brush,f:ReelFrame,left:number,base:number,size:number,layer=4) {
  const img=f.layers[layer],hx=img.height/h;
  const step=w*size;
  for(let x=left-Math.ceil(left/step)*step;x<1586;x+=step) {
    ctx.drawImage(img,0,0,img.width,724*hx,x,base-724*size,step+.71,724*size);
  }
}

export function stairs(ctx:Brush,f:ReelFrame,x:number,y:number,size:number,layer=4) {
  const img=f.layers[layer],dx=img.width/w,dy=img.height/h;
  const l=1280*size;
  const n=-Math.ceil(x/l);
  for(let j=n;j*l+x<1587;j++) {
    const p=x+j*l,v=y-400*j*size;
    ctx.save();
    ctx.translate(p,v);ctx.transform(size,-.3125*size,0,size,0,0);
    for(let top=162;v+(top-400)*size<997;top+=199) {
      ctx.drawImage(img,0,1540*dy,1280*dx,200*dy,0,top,1281,200);
    }
    ctx.restore();
    ctx.drawImage(img,0,738*dy,1280*dx,795*dy,p,v-400*size,l+.62,795*size);
  }
}

export function shelter(ctx:Brush,f:ReelFrame,x:number,base:number,size:number,layer=4) {
  const img=f.layers[layer],dx=img.width/w,dy=img.height/h;
  ctx.drawImage(img,1350*dx,753*dy,799*dx,534*dy,x,base-518*size,799*size,534*size);
}

export function pavement(ctx:Brush,f:ReelFrame,left:number,y:number,size:number,layer=4) {
  const img=f.layers[layer],dx=img.width/w,dy=img.height/h;
  ctx.fillStyle='#5b4450';ctx.fillRect(0,y+189*size,1586,Math.max(0,997-y-189*size));
  const step=800*size;
  for(let x=left-Math.ceil(left/step)*step;x<1586;x+=step) {
    ctx.drawImage(img,1350*dx,1301*dy,800*dx,196*dy,x,y,step+.61,196*size);
  }
}

/** A separate foreground cel with the high facade and bougainvillea. */
export const facade=crop(ctx=>{
  const b=kit(ctx,237);
  house(b,-71,1078,379,1002,2,true);
  hedge(b,69,288,143,91,true);
  hedge(b,209,338,83,63,true);
  hedge(b,273,401,51,94,true);
  hedge(b,214,493,44,105,true);
  hedge(b,172,852,151,137,true);
  hedge(b,326,981,181,96,true);
  for(let j=0;j<19;j++){
    petals(b,110+Math.pow(b.rand(),1.77)*264,748+245*b.rand(),9+22*b.rand());
  }
  for(let j=0;j<33;j++) {
    petals(b,127+b.rand()*147,283+b.rand()*148,2+b.rand()*6);
  }
},[0,0,625,1090],1.05);
