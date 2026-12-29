import {Kit,kit,mix,unit} from './art';

// Permanent landmarks on the headland. A long outcrop under the house
// breaks towards two sea caves. The low talus runs beneath both of them.
const shore=[-462,239,-448,211,-444,194,-428,182,-425,160,-395,150,-385,119,
  -374,113,-368,111,-361,75,-344,71,-338,55,-322,49,-323,38,-289,21,-264,11,
  -229,5,-204,-1,-123,-7,-68,-4,-41,-10,52,-11,87,-22,133,-30,165,-26,
  188,-17,215,4,256,22,267,49,281,53,291,76,306,83,315,117,312,132,
  338,148,352,171,355,188,372,193,378,199,386,208,393,242,274,250,-333,253];
const ink='#211e38';
const top=(x:number)=>25+8*Math.sin(x*.021)+4*Math.sin(x*.054)
  +Math.max(0,-x-201)*.36+Math.max(0,x-161)*.38;
const middle=(x:number)=>.12*Math.cos(.026*x)+.17*Math.sin(.008*x-1.3)+.035;
const deep=['#24233c','#22223d','#282841','#252038','#31263c','#31283e'];
const cool=['#3c3950','#535067','#46445c','#343262','#625169','#3d3d57'];
const warm=['#915c55','#996853','#936453','#66516a','#9b7063','#6f5966'];

/** Once broken, a joint runs for a considerable distance. Both sides of
 * each fault see the same bend, down to a thin seam of reflected water. */
function stones(b:Kit,left:number,right:number,lo:(x:number)=>number,
                hi:(x:number)=>number,advance:number,lit:number) {
  const {fill,line,rand,wash,mask,dab,stipple}=b;
  for(let x=left;x<right;){
    const w=advance*(.38+rand()**1.24*1.05);
    const a=lo(x),d=hi(x)-a;
    const tip=rand(),i=Math.floor(6*rand());
    const bend=middle(x)*d+(rand()-.52)*w*.47;
    const cut=(.48+.23*rand())*w;
    const p:number[]=[],q:number[]=[],r:number[]=[];
    let last=0;
    const n=6+Math.floor(d*.069);
    for(let j=0;j<=n;j++){
      const v=j/n;
      const y=a+d*v;
      const z=x+bend*v+Math.sin(v*4.1+tip*5)*w*.101+(rand()-.5)*w*.08;
      const k=z+cut+rand()*w*.14;
      const pull=j===0?7+rand()*9:0;
      p.push(z,y+pull+(rand()-.5)*5);
      q.push(k,y-pull*.54+(rand()-.5)*6.1);
      r.push(z+w*1.23+last,y+pull*.1+(rand()-.5)*8);
      last=(rand()-.5)*w*.13;
    }
    const reverse=(values:number[])=>{
      const out:number[]=[];
      for(let k=values.length-2;k>=0;k-=2)out.push(values[k],values[k+1]);
      return out;
    };
    const flank=[...p,...reverse(r)];
    fill(flank,wash(x,a,x+bend,a+d,cool[i],deep[i],ink),ink,1.23);
    mask(flank,()=>{
      fill([...p,...reverse(q)],wash(x,a,x+bend,a+d,warm[i],cool[i],deep[i]));
      const bright=lit*(.23+tip*.76);
      // Fractures, not rows of tiles. These follow the cleft with a
      // change of direction when they reach the next bedding plane.
      for(let j=0;j<n-1;j++){
        const u=2*j;
        if(j%4===1||rand()>.6){
          const v=Math.min(2*n,u+2+2*Math.floor(rand()*3));
          fill([p[u],p[u+1],q[u]-.13*w,q[u+1]-1.3,q[u+2],q[u+3],
            p[v]+w*.24,p[v+1]-2,p[v],p[v+1]],rand()>.48?'#edaf7772':'#25213d76');
        }
        if(rand()>.74){
          const y=q[u+1]-rand()*3;
          line([p[u],p[u+1],q[u]-w*.2,y-.7,q[u],y+3.4,r[u],r[u+1]+6],ink,1.3);
          line([p[u],p[u+1]+1.41,q[u]-w*.24,y+1.17],tip>.3?'#ffcd8bad':'#b5746fcf',1.18);
        }
        if(rand()>.54){
          line([q[u],q[u+1],q[u+2],q[u+3]],'#ecaa7279',.79);
          line([p[u]+2.2,p[u+1],p[u+2]+1.1,p[u+3]],'#fbd9bb8f',.84);
        }
      }
      for(let j=0;j<d*.63;j++){
        const k=rand(),sx=x+k*bend+w*rand(),sy=a+d*k;
        const h=1+rand()**2*d*.26;
        dab(sx,sy,.27+rand()**1.7*3.9,h,j%3?'#171e36a8':'#ecac7668',bend*h/d+rand()-.41);
      }
      stipple(x+Math.min(0,bend)-4,a,w*1.13+Math.abs(bend)+8,d,Math.ceil(d*w*.081),'#18132988',2.5,-.12);
      b.ctx.save();b.ctx.globalAlpha*=bright;
      const lip=[p[0]-7,p[1],q[0],q[1]-3,r[0],r[1],q[0]+w*.03,q[1]+6.3,p[0],p[1]+8.1];
      fill(lip,'#f1b171',ink,.77);
      line([p[0],p[1]+2,q[0],q[1]-2,r[0],r[1]+2],'#ffe2a8',1.36);
      stipple(x-7,a-8,w*1.3,Math.min(68,d),Math.floor(w*2.35),'#ffdb9ca6',2.9,.47);
      b.ctx.restore();
    });
    x+=w;
  }
}

/** A salt-crusted lip with the broken echo of the cave below it.
 * Light touches the outer edge but never fills the whole opening. */
function grotto(b:Kit,x:number,y:number,z:number){
  const {ctx,fill,line,rand,mask,stipple,wash}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(z,z);
  const cut='M-57 36L-42-27-37-28-33-61-19-74-2-76 3-88 24-83 21-72 38-67 44-29 51-23 56 29Z';
  fill(cut,wash(0,-88,6,18,'#0d1125','#191931','#361e36'),'#1a152c',2);
  mask(cut,()=>{
    fill('M-51-3L-37-61-6-89-11-57-22-54-25-38-30-18-37-12-41 12Z','#302741');
    fill('M60-64L27-79 22-52 34-39 33-25 41-21 47 8 59 13Z','#423348');
    line('M-27-66L-13-65 4-78 32-78M-47-46L-31-43-29-63M31-52L34-33 41-29 45-22','#0a1020',2.21);
    for(let i=0;i<43;i++){
      const x=rand()*110-55;
      const y=6-rand()**2*29;
      line([x,y,x+rand()*8.7,y-1],i%4?'#f35e533b':'#ffd59464',1.21);
    }
  });
  line('M-52-9L-44-26-39-29-35-59-20-74-8-76M16-85L22-83M26-71L39-67 42-51','#7a5a63',1.47);
  line('M-42-39L-38-61-32-67M-24-76L-12-78M29-71L36-69','#cd8060',.96);
  stipple(-25,-87,53,12,94,'#19192b8c',3.1,.19);
  ctx.restore();
}

function ledge(b:Kit) {
  const {ctx,line,fill,rand,wash,dab}=b;
  const ridge:number[]=[];
  for(let x=-355;x<=300;x+=4)ridge.push(x,top(x)+rand()*6);
  const grass=[-355,-48,...ridge,307,-51];
  fill(grass,wash(-263,-1,223,75,'#e4b457','#936743','#63603b','#353242'),ink,1.48);
  b.mask(grass,()=>{
    // Tower and roof cast different shadows across the same slope.
    fill('M-245-7L-72-6 15 21-161 15-185 10-214 7Z','#41233782');
    fill('M-44-9L42-21 252 28 203 63 22 15-28 7Z','#2422388e');
    for(let i=0;i<4600;i++){
      const x=rand()*668-367,y=top(x)*rand()-(rand()*41-6);
      const k=rand();
      const l=rand()*6.7+.34;
      dab(x,y,l,.62+rand()*1.63,
        k<.35?'#fad377a2':k<.56?'#7a682eb0':k<.84?'#3f342db6':'#ffc5698f',-2);
    }
  });
  for(let n=0;n<107;n++){
    const x=-348+rand()*641,y=top(x);
    const count=4+rand()**2*46;
    for(let j=0;j<count;j++){
      const v=rand(),d=j/count;
      const side=x+12*Math.sin(v*6.28)*(1-d);
      const h=6+d*(count*.66);
      const py=y+h*(.53+rand()*.51)-3;
      const light=unit((y-py+13)*.086);
      const color=light>.66?'#fcc96e':light>.31?'#a78c43':j%4?'#414537':'#69543a';
      dab(side,py,.71+rand()*3.23,1.25+rand()*3.19,color,-rand()*2);
      if(j%5===0)line([side,py,side-1.7,py-4.2],color,1.03);
    }
  }
}

export function bluff(b:Kit) {
  const {fill,line,mask,wash}=b;
  fill(shore,wash(-193,-10,147,241,'#655055','#423148','#20203c','#16192d'),ink,1.8);
  mask(shore,()=>{
    // Vary the dip across the two faults. Broken spurs are raised out
    // of the wall and have their own edge light and scree at the foot.
    const back=kit(b.ctx,51302);
    stones(back,-520,468,x=>-42+26*Math.cos(x*.015),()=>290,37,.8);
    fill('M-466 212L-314 116-256 121-228 89-165 89-106 61-96 100-189 187-456 242Z','#211d3691');
    stones(back,-466,-195,x=>213-.58*(x+466)+14*Math.sin(x*.06),()=>278,51,.73);
    stones(back,-222,-83,x=>70+(x+201)*.24,()=>262,32,.62);
    stones(back,32,310,x=>62+Math.abs(122-x)*.28+15*Math.sin(x*.057),()=>282,42,.66);
    grotto(back,-42,221,.87);
    grotto(back,233,223,.59);
    fill([-480,158,391,159,401,260,-464,260],wash(0,158,0,241,'#22274000','#1519356c','#903846a1'));
    stones(back,-480,419,x=>mix(158,222,.54+.32*Math.sin(.025*x)+.14*Math.sin(.151*x)),()=>265,27,.72);
    line('M-323 78L-268 75-224 44-180 53-132 28M29 77L62 71 123 75 151 69 180 71 197 78 223 77','#20172aaa',2.25);
    ledge(kit(b.ctx,44143));
  });
}
