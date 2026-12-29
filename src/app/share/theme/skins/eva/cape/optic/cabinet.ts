import {Brush,Kit,dark,kit,tau} from '../../tram/art';
import {crop} from '../../../../scenery/paint';

export const midnight='#141830';
export const iron='#24344a';
export const enamel='#39727b';
export const jade='#76b0a2';
export const brass='#c47d40';
export const copper='#814132';
export const flame='#ffa441';
export const gold='#ffdb87';
export const glint='#fff5c2';

export function bolt(b:Kit,x:number,y:number,r:number,hot=false):void{
  const {oval,line}=b;
  oval(x+.17*r,y+.28*r,r*1.24,r*1.29,midnight);
  oval(x,y,r,r,hot?copper:iron,dark,.21*r);
  oval(x-r*.12,y-r*.16,r*.77,r*.68,hot?brass:enamel);
  line([x-r*.46,y+r*.31,x+.31*r,y-.43*r],midnight,r*.37);
  line([x-r*.67,y-r*.31,x-r*.31,y-r*.64,x+.24*r,y-r*.61],hot?gold:jade,r*.23);
}

function rail(b:Kit):void{
  const {rect,line,fill,stipple,wash}=b;
  const y=(x:number)=>687+36*((x-771)/987)**2;
  for(let x=-498;x<2322;x+=128){
    const q=y(x);
    rect(x-4,q,8,233,iron,dark,2.6);
    rect(x-6,q-9,12,14,enamel,dark,1.77);
    line([x+2,q+4,x+2,q+222],'#d58263',1.38);
    rect(x-9,q+137,18,16,dark);
    bolt(b,x,q+121,3.27);
  }
  const curve=(h:number)=>{
    const points:number[]=[];
    for(let x=-526;x<2390;x+=92)points.push(x,h+y(x));
    return points;
  };
  for(const h of [0,48,111]){
    line(curve(h),dark,h===0?14:9);
    line(curve(h-2),iron,h===0?8:5);
    line(curve(h-4),'#cf7955',h===0?3:2);
    line(curve(h-5),'#ffdd9f',1.13);
  }
  const apron=curve(139);
  fill([...apron,2360,1208,-530,1205],wash(0,832,0,1190,iron,'#2e2d4c',midnight,dark),dark,5.1);
  line(apron,'#f1b987',2.32);
  for(let j=-13;j<18;j++){
    const x=594+j*109;
    const u=913+(x-913)*1.48;
    line([x,y(x)+148,u,1240],midnight,5.41);
    line([x+4,y(x)+149,u+5,1226],'#614650',2.21);
  }
  stipple(-257,871,2302,229,4648,'#fe8c612c',5.2,-.19);
}

/** Brass fastenings stand proud of the cast iron. A bevel and a separate
 * narrow contact shadow keep the stays readable against the backlight. */
function stanchion(b:Kit,x:number,z:number):void{
  const {ctx:c,rect,line,fill,wash,stipple}=b;
  c.save();
  c.translate(x,0);
  c.scale(z,1);
  rect(-18,-66,36,952,wash(-18,0,18,0,brass,iron,'#1d2741',dark,enamel),midnight,4.2);
  rect(-6,-97,8,962,iron,midnight,1.74);
  line([-11,7,-11,871],jade,1.47);
  line([-17,73,-17,885],'#ffb660',1.13);
  line([15,162,15,826],'#995336',2.21);
  for(const top of [18,721]){
    const h=top>100?134:122;
    fill([-29,top,-26,top+h*.44,-19,top+h,21,top+h,26,top+h*.6,29,top],
      wash(-28,0,28,0,'#536268',iron,midnight,'#151b37',enamel),midnight,2.12);
    for(const y of [top+2,top+h*.24,top+h*.89]){
      rect(-27,y,54,9,midnight,dark,2.1);
      line([-26,y+.86,26,y+.86],brass,1.76);
      line([-9,y+7,24,y+7],enamel,1.54);
    }
    for(const a of [-1,1])for(let j=0;j<2;j++)bolt(b,a*13.1,top+54+j*33,5.66,true);
    stipple(-19,top,42,h,186,'#ed9f6428',3.11);
  }
  for(const y of [237,488,656])bolt(b,-2,y,4.65);
  c.restore();
}

function panes(b:Kit):void{
  const {fill,mask,wash,line,rand,dab}=b;
  const mullions=[-429,-79,254,713,1107,1642,2025,2309];
  for(let j=1;j<mullions.length;j++){
    const x=mullions[j-1],u=mullions[j],w=u-x;
    const panel=[x,3,u,3,u,841,x,841];
    fill(panel,wash(x,120,u,598,'#fff2a611','#caf0da12','#8aabab0a','#24366714'));
    mask(panel,()=>{
      fill([x+8,33,x+w*.72,44,u-5,141,x+149,95,x-8,614],'#34436727');
      fill([x+27,0,x+82,0,x+191,755,x+122,652],'#c0ead211');
      fill([x+96,0,x+106,0,x+214,761,x+202,681],'#fff0b91a');
      fill([u-65,1,u-33,1,u+72,483,u-17,282],'#e3f4c11c');
      for(let i=0;i<429;i++){
        const a=x+rand()*w,v=rand()*777+71;
        dab(a,v,.28+rand()*2.31,.76+rand()*3.12,i%2?'#ffd48654':'#83274126',.31);
        if(i%12===1)line([a,v,a+1.88,v+7+rand()*28],'#ffedbc39',.69);
      }
    });
    line([x+9,65,x+9,816],gold,1.38);
    line([x+13,153,x+13,649],'#eee6a47f',.91);
  }
  for(const x of mullions)stanchion(b,x,x===1107?.73:x===713?.86:1.17);
}

function roof(b:Kit):void{
  const {wash,fill,line,rect,stipple}=b;
  const at=(x:number)=>36+68*((x-803)/1134)**2;
  const rib:number[]=[];
  for(let x=-556;x<=2456;x+=52)rib.push(x,at(x));
  const edge=(q:number)=>rib.map((u,i)=>i%2?u-q:u);
  fill([-580,-186, ...rib,2482,-185],wash(0,-132,0,94,midnight,'#202b42',iron,'#3d4e57'),dark,4.71);
  for(const y of [0,17,59,86]){
    line(edge(y),dark,13);
    line(edge(y+2),enamel,5.66);
    line(edge(y+4),brass,1.76);
    line(edge(y+7),gold,.79);
  }
  for(let x=-544;x<2411;x+=79)bolt(b,x,at(x)-37,6.11);
  stipple(-456,-67,2781,77,3092,'#809c932c',4.3);
  for(const [x,d] of [[-79,1],[713,1],[1642,-1],[2025,-1]]){
    const y=at(x);
    rect(x-27,y-49,54,63,iron,dark,2.6);
    for(const q of [-1,1]){
      bolt(b,x+q*14,y-36,4.9,true);
      bolt(b,x+q*14,y-11,4.9,true);
    }
    const stay=[x,y+158,x+d*161,y-4];
    line(stay,dark,16);
    line(stay,iron,11);
    line([x,y+154,x+d*159,y-7],brass,2.14);
    for(let j=1;j<9;j++)bolt(b,x+j*d*17,y+158-j*17,3.12);
  }
}

function casing(c:Brush):void{
  const b=kit(c,3579381);
  rail(b);
  panes(b);
  roof(b);
  // The return wire and its insulating beads hang from the ceiling.
  const wire='M676 43Q833 137 1057 44Q1202 107 1384 63';
  b.line(wire,midnight,4.7);
  b.line('M677 47Q832 140 1059 46Q1203 111 1384 65',brass,1.08);
  for(let j=0;j<15;j++){
    const v=j/15,x=676+314*v+67*v*v,y=43+188*v-187*v*v;
    b.oval(x,y,4.3+Math.cos(tau*v),4.1,iron,midnight,1.33);
    b.oval(x-1.1,y-1.2,1.1,1.3,gold);
  }
}

export const enclosure=crop(casing,[-417,-162,2656,1346],1.02);

