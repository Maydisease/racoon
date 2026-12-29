import {Cel,crop} from '../../../scenery/paint';
import {Brush,Kit,kit} from '../tram/art';

const plum='#341e30',iron='#383147',brick='#831831',rubber='#211729';
const brass='#fbb04c',gold='#ffecaf';
export const roof='M-104-245V-318Q-104-374-54-382L41-394C88-398 113-371 113-333V-254L36-239Z';
export const mouth='M-101-246L-101-319C-100-388 16-403 21-328V-246Z';
export const lid='M-58 0V-71Q-58-124-4-131C36-133 58-113 58-78V-1Z';

function screw(b:Kit,x:number,y:number,r:number,tilt:number){
  const {ctx,oval,line,wash}=b;
  ctx.save();ctx.translate(x,y);
  oval(0,.52*r,r*1.08,r*.98,'#42162583');
  oval(0,0,r,r*.97,wash(-r,-r,.41*r,r,gold,brass,'#a14e2d','#63323a'),plum,.39*r);
  ctx.rotate(tilt);
  line([-.62*r,0,.64*r,0],plum,.32*r);
  line([-.48*r,.19*r,.42*r,.19*r],gold,.16*r);
  ctx.restore();
}

/** The post is ash, with a knot and a crack following its grain. Rust
 * streaks start at the bracket and its fixings, not in the middle of a plank. */
function bracket(b:Kit) {
  const {line,fill,rect,rounded,oval,rand,stipple,wash,mask}=b;
  oval(-51,0,124,9,'#2e183268');
  oval(-18,-1,48,5,'#24122975');
  const post='M-18-6L-19-239 24-238 21-3 12 4-17 3Z';
  fill(post,wash(-20,0,24,0,'#452335','#a05037','#e89a51','#ab5938','#432339'),plum,2.91);
  mask(post,()=>{
    fill('M-17-223L-9-170-11-76-14-87-13-7-19-5ZM12-191L16-109 10-86 16-114 20-50 21-218Z','#743437');
    for(let j=0;j<81;j++){
      const u=-16+rand()*34,v=-211+rand()*205;
      const h=6+rand()**2*84;
      const dx=u>4?1:-1;
      const knot=(y:number)=>1.48*Math.sin(y*.069+j*.17)+dx*5.4/(1+((v+y+97)/14)**2);
      const p:number[]=[];
      for(let i=0;i<=7;i++){
        const y=h*i/7;
        p.push(u+knot(y),v+y);
      }
      line(p,j%3===0?'#ffc3748a':'#70293671',.21+rand()*.87);
    }
    fill('M3-117Q-3-96 4-86Q9-89 9-98L6-127ZM1-177L-1-138-6-122-3-132Z','#682d34af');
    line('M-1-105Q-4-93 4-85M5-103L6-97M10-109Q12-91 7-87','#ffd08e',.93);
    rect(-20,-222,46,106,wash(0,-222,0,-133,'#251732de','#3e11286e','#53232900'));
    stipple(-22,-214,48,221,1473,'#fdb67544',2.28,2.39);
  });
  const ironwork='M-92-232L-89-219Q-31-211-20-136H-9V-170L-42-224ZM19-225V-156L29-152Q30-195 92-212L80-229Z';
  fill(ironwork,wash(0,-222,0,-143,iron,'#475762','#58444e',plum),plum,2.64);
  mask(ironwork,()=>{
    line('M-79-219C-40-213-25-191-18-148M23-165Q39-205 80-215','#171d32',2.3);
    line('M-80-217C-40-207-24-185-20-145M25-165Q44-198 82-211','#ffbb72',1.59);
    fill('M-58-210L-14-204-18-189-32-202ZM23-201L52-211 29-186Z','#261832');
    stipple(-86,-225,174,85,713,'#ffc38d5c',2.37);
    rect(-90,-221,183,32,wash(0,-218,0,-201,'#200f23fa','#29153300'));
  });
  screw(b,-16.93,-163,3.7,.32);screw(b,24.2,-177,3.42,-.58);
  rounded(-108,-244,216,22,5,wash(0,-244,0,-222,'#e19150','#3f3144','#251932'),plum,2.82);
  rect(-95,-222,191,5,iron,plum,1.91);
  line('M-103-239H-84M-94-220H-49M33-220H78M92-219H93','#d69567',1.35);
  for(const u of [-92,-30,39,85])screw(b,u,-229.3,3.42,.57+u);
  stipple(-99,-231,199,9,349,'#120d2191',2.14,.07);
}

/** Salt wears through the paint at the rolled edge, leaving the blue-green
 * undercoat and a few flecks of bright metal on the sun-facing side. */
function hull(b:Kit) {
  const {line,fill,rect,rand,stipple,wash,mask,dab}=b;
  fill(roof,wash(-39,-385,44,-238,'#ffca6c','#ff7629','#e13d1b','#a11e25','#592339'),plum,2.72);
  mask(roof,()=>{
    fill('M-107-369L121-403V-373L7-355-118-339ZM-15-329L118-351V-341L-37-311Z','#ffbf5564');
    fill('M-93-359L26-384 111-402 63-384 101-386 107-378-39-356Z','#ffe3907a');
    line('M-96-348L62-380Q99-380 108-351M-12-339L85-361 97-358',gold,1.94);
    line('M48-392C81-394 103-369 103-332V-252','#983631',2.11);
    line('M49-393C79-393 99-372 100-337V-254','#ffad52',1.54);
    line('M24-255L113-271M18-247L113-264','#6e1b2e',1.44);
    line('M24-253L76-263M88-264L105-267','#ff9053',.9);
    for(let j=0;j<121;j++){
      const x=15+rand()*98;
      const y=-257-(x-20)*.162+rand()*8-3;
      const w=.73+rand()**2*5;
      dab(x,y,w,.52+w*.22,j%3?'#2e1a34':'#466563',-1.03);
      if(j%4===0)line([x,y+1,x+w*.9,y+.8],gold,.63);
    }
    for(let j=0;j<47;j++){
      const x=rand()*102+8,y=rand()*128-394;
      fill([x,y,x+.95+rand()*1.73,y-1,x+rand()*1.77,y+rand()**3*53],
        j%3?'#ffba632b':'#6812243a');
    }
    // A winged envelope like the cap badge, painted across the curve.
    fill([42,-308,79,-315,79,-290,42,-281],gold,brick,1.65);
    line('M43-306L61-298 77-313 60-295 43-306',brick,2.19);
    line('M43-283L54-297M68-302L79-291','#b45b37',.83);
    for(const d of [-1,1])for(let i=0;i<3;i++){
      const u=61+23*d,v=-306-4*d+7*i;
      line([u,v,u+d*(13-i*4),v-4],gold,2.67);
    }
    stipple(-4,-396,118,160,1756,'#fff1c247',2.29,-.16);
    stipple(-2,-302,119,68,1071,'#3a11276a',2.37,-.19);
    for(const y of [-344,-302,-272])screw(b,106.6,y,2.13,.7+y);
    rect(-22,-393,99,153,wash(20,-307,51,-307,'#281331a9','#8b272900'));
  });
  line('M43-393Q98-395 110-353L111-263',gold,2.47);
  const lip='M-110-242V-317C-110-393 24-419 31-330L32-242L26-234H-103Z';
  fill(lip,wash(-108,-330,11,-247,'#ffdf7b','#fd7731','#a22627'),plum,2.89);
  line('M-107-319Q-105-373-50-380M29-320V-257','#ffdd81',1.51);
  line('M-105-240H-87M-82-240H-58M-9-240H22L27-245','#722233',1.74);
  for(const x of [-105,26])for(const y of [-318,-252])screw(b,x,y,2.19,y);
}

/** Looking into an empty metal shell. The ribs, floor channels and rivets
 * run to the same depth. Leave the centre in shadow for a readable pause. */
function interior(b:Kit){
  const {fill,line,oval,stipple,wash,mask}=b;
  fill(mouth,wash(-41,-373,-73,-245,rubber,'#28152b','#542439'),plum,2.53);
  mask(mouth,()=>{
    fill('M-106-333L-24-351 55-366V-248L-104-246Z',wash(-93,-322,14,-272,'#37152c','#231730','#171529'));
    for(const x of [17,58,82]){
      b.ctx.save();b.ctx.translate(x,-.23*x);
      line(mouth,'#161329',4.38);
      b.ctx.translate(-1.46,1.35);
      line(mouth,'#553047',1.17);
      for(const y of [-276,-316,-335])oval(-99,y,1.18,.94,'#8e5458');
      b.ctx.restore();
    }
    line('M-103-297L19-320M-104-294L19-317','#5e3043',.85);
    line('M-99-327Q-83-379-31-374M-97-323V-253','#94424b',1.49);
    fill('M-103-246L-18-269H46V-242H-104Z',wash(-99,-239,-101,-272,'#c7754f','#753939','#391b31','#21162b'));
    for(let i=0;i<7;i++){
      const x=i*19-95;
      line([x,-243,x+91,-267],'#31192b',1.62);
      line([x+2,-243,x+93,-267],'#cb6d4579',.89);
    }
    line('M-101-245L-18-269H23','#b56a52',1.41);
    stipple(-100,-266,124,20,231,'#ffc58b65',1.8,-.27);
    line('M-103-248H24','#dd8152',1.57);
  });
}

function exterior(b:Kit) {
  const {line,fill,rect,rounded,oval,stipple,wash,mask}=b;
  fill(lid,wash(-33,-129,-36,2,'#ff8c40','#f34e20','#ba2320','#852031'),plum,2.58);
  mask(lid,()=>{
    line('M-54-11V-75Q-56-127-2-127Q51-128 54-84V-44',gold,2.02);
    line('M52-76V-9H-41M-44-15Q-8-13 44-17','#752135',1.43);
    stipple(-58,-132,116,131,1472,'#fff2b848',2.09,-.11);
    // The postman's child drew the tower at low tide on a little card.
    rounded(-42,-73,85,45,4,'#6116318c');
    rounded(-42,-76,84,43,3,wash(-39,-72,39,-34,gold,'#b55b2f','#f89c4b',gold),plum,1.61);
    rounded(-39,-73,78,37,1.91,wash(0,-72,0,-34,'#ead693','#fff6c8','#fed797'),iron,1.47);
    fill('M-31-43L-26-45-13-45-8-42 12-43 23-42 31-44 31-41-31-40Z','#7ba5af');
    fill('M-31-44Q-19-49-7-45L-11-42H-31Z','#374660');
    fill([-23,-45,-21,-59,-15,-59,-13,-45],'#fff8e7',iron,1.11);
    line([-22,-52,-14,-52],brick,3.21);
    rect(-21,-62,6,4,brass,plum,1.03);
    fill([-25,-62,-18,-68,-11,-62],'#e64d21',plum,1.21);
    line('M-26-58H-10M-23-61V-58M-13-61V-58M-18-48V-45',iron,1.19);
    line('M-2-60L6-60 9-57 16-59 23-61M1-53Q9-51 17-54L26-56M-2-47Q12-49 23-48','#33445b',1.61);
    fill('M20-67L29-65 24-64 22-62Z','#e46429');
    oval(-24,-66,.86,.77,gold);
    screw(b,-34,-54,2.33,.51);screw(b,34,-54,2.32,-.24);
    // The slot is centred on the two fingertips throughout the hinge arc.
    rounded(-26,-108,45,17,4,'#5a142e96');
    rounded(-27,-113,46,16,4.91,wash(-4,-114,-4,-97,gold,brass,'#b5522a'),plum,1.79);
    rounded(-21,-110,34,7,2,'#49202b',gold,1.18);
    line('M-20-106H11M-42-17L-19-15 17-16M37-21L38-33','#571a2d',1.37);
    line('M-21-98H9M-43-18H-25M-48-63L-46-83',gold,1.14);
    screw(b,-23.91,-103.21,1.62,1.41);screw(b,15.62,-103.61,1.64,.39);
    stipple(-40,-76,81,42,391,'#87362c37',1.64,.12);
  });
}

function lining(b:Kit) {
  const {line,fill,rect,stipple,wash,mask}=b;
  fill(lid,wash(-36,-129,34,-19,'#8d4d45','#705056','#503747','#493042','#361b2e'),plum,2.48);
  mask(lid,()=>{
    line('M-52-10V-71C-54-135 52-144 52-78V-12Z','#251d31',3.17);
    line('M-51-14V-73C-53-134 51-141 51-77V-14Z','#e28953',1.48);
    for(const x of [-35,35]){
      line([x,-24,x,-91],'#39263b',2.49);
      line([x+1,-23,x+1,-94],'#b67158',1.56);
      for(const y of [-28,-95])screw(b,x,y,2.49,x+y);
    }
    rect(-23,-108,38,6,'#34162e','#c47a58',1.23);
    for(const x of [-25,17])screw(b,x,-105,2.31,x);
    stipple(-58,-132,116,131,1199,'#ffc68e38',1.9,-.1);
    stipple(-49,-39,105,38,387,'#19133363',2.46,.14);
  });
}

function vane(b:Kit){
  const {line,fill,stipple,wash,mask}=b;
  const flag='M0 0V-121L55-118 43-103 55-89 8-90V3Z';
  fill(flag,wash(7,-120,23,-27,'#f35729','#ac2226','#822136','#55192d'),plum,2.81);
  mask(flag,()=>{
    line('M2-8V-120L52-117',gold,2.11);
    line('M9-111L41-109M13-104H31','#ffbd62',2.21);
    line('M7-8V-112M13-93L48-92','#631a2f',1.15);
    line('M11-119H32M47-114L43-109M32-94H41',gold,1.36);
    stipple(4,-121,52,36,228,'#ffcf8458',1.63);
  });
  screw(b,9,-97,2.21,.51);
}

const pieces={
  body:{x:0,y:0,w:304,h:432,u:-181,v:-409,paint:(b:Kit)=>{bracket(b);hull(b);interior(b);}},
  front:{x:306,y:0,w:142,h:147,u:-71,v:-139,paint:exterior},
  back:{x:306,y:147,w:142,h:147,u:-71,v:-139,paint:lining},
  flag:{x:306,y:294,w:142,h:138,u:-10,v:-127,paint:vane},
};
const width=448,height=432;
type Part=keyof typeof pieces;

/** Reserve enough texels for the closest push in the empty-mailbox shot.
 * The hinge, moving shadow and latch are drawn over these separate pieces. */
export const letterboxCel=crop(c=>{
  for(const p of Object.values(pieces)){
    c.save();c.translate(p.x-p.u,p.y-p.v);
    p.paint(kit(c,4197));
    c.restore();
  }
},[0,0,width,height],2.29);

export function enamel(c:Brush,key:Part,image?:Cel){
  const p=pieces[key];
  if(!image){p.paint(kit(c,4197));return;}
  const sx=image.width/width,sy=image.height/height;
  c.drawImage(image,p.x*sx,p.y*sy,p.w*sx,p.h*sy,p.u,p.v,p.w,p.h);
}
