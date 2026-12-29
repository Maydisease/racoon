import {ease, reach} from '../../../scenery/direction';
import {Brush, randomStream} from '../../../scenery/paint';
import type {EclipseShot} from '../direction';
import {bloom} from '../fire';
import {Plate, path} from '../citadel/plate';

const shade = '#160b13';
const deep = '#241018';
const edge = '#a4512f';
const light = '#ffc276';
const crowns = [0,170,328,467,590];
const length = crowns[4];
const height = 304;
const random = randomStream(5502);

function tower(p: Plate, mid: number, scale: number) {
  const ctx=p.c;
  ctx.save();
  ctx.translate(mid,0);
  ctx.scale(scale,scale);
  p.fill([-13,28,17,28,14,82,17,94,14,125,17,308,-18,308,-14,141,-17,131,-13,94,-15,87],
    p.wash(45,298,deep,'#38151a','#672024'),shade,1.47);
  for (const [x,w] of [[-12,5],[-6,7.8],[4,2],[10,6]]) {
    p.fill([x-w*.5,52,x+w*.5,47,x+w*.65,276,x-w*.8,276], '#401a1a',shade,1.29);
    p.line([x+w*.33,56,x+w*.48,159,x+w*.7,281],edge,.94);
    for(let y=p.rnd(65,76);y<270;y+=p.rnd(7.5,11.2)) {
      p.line([x-w*.67,y,x+w*.46,y+.22],shade,1.17);
      p.line([x-w*.37,y+1.12,x+w*.31,y+1.04],'#b36640',.61);
    }
  }
  for(const y of [68,73.9,95,143,209]) {
    const w=y<78?21:17;
    p.fill([-w,y,w,y-.62,w-1,y+4.2,14,y+4.6,14,y+7,-14,y+7,-14,y+5.2,-w,y+3.6], '#703324',shade,1.24);
    p.line([-w+.4,y+.5,w-1,y],light,1.21);
    p.line([-w+1.7,y+2.3,w-2.7,y+2.26],shade,1.21);
    p.hatch(-w*.86,y,w*1.74,4,19,edge);
  }
  p.fill([-8,68,-5,45,0,37,5,43,7,69,-6,69],shade,edge,1.04);
  p.line([-4,65,-3,50,0,44,3,50,4,66], '#b66440',1.5);
  p.hatch(-14,76,28,186,161,'#ce684286');
  ctx.restore();
}

function vault(p: Plate, x0: number, x1: number) {
  const w=x1-x0;
  const y = (u:number) => {
    const d=Math.abs(u*2-1);
    return 21+w*(d*.124+.287*(1-Math.sqrt(Math.max(0,1-d*d))));
  };
  const parts=24;
  const arcade: number[]=[x0,3,x1,3];
  for(let i=parts;i>=0;i--) arcade.push(x0+w*i/parts,y(i/parts));
  const mask=path(arcade);
  p.fill(mask,p.wash(0,105,'#28121b','#45181a','#130c11'),shade,1.92);
  p.c.save();
  p.c.clip(mask);
  for(let j=1;j<17;j++) {
    const v=5*j+p.rnd(4.7,5.03);
    p.line([x0,v,x1,v],shade,1.29);
    for(let x=x0+p.rnd(1,9);x<x1;x+=p.rnd(7,12.4)) {
      p.line([x,v+.5,x+.02,v+5.3],shade,1.21);
      p.line([x+.55,v+1,x+3.4,v+1],edge,.67);
    }
  }
  for(let k=0;k<parts;k++) {
    const a=x0+w*k/parts, b=x0+w*(k+1)/parts;
    const u=y(k/parts), v=y((k+1)/parts);
    const n=Math.atan2(v-u,b-a);
    const dx=10*Math.sin(n), dy=-10*Math.cos(n);
    const stone=[a,u,b,v,b+dx,v+dy,a+dx,u+dy];
    p.fill(stone,k%3===0?'#633022':'#431d1a',shade,.8);
    p.line([a+dx*.43,u+dy*.43,b+dx*.43,v+dy*.43],edge,1.45);
    p.line([a+dx*.89,u+dy*.89,b+dx*.89,v+dy*.89],light,.64);
    p.line([a,u-1.5,b,v-1.5],shade,1.9);
  }
  p.hatch(x0,5,w,48,307,'#d5753c99');
  p.c.restore();
  // Three courses of chipped granite cap the arch, in diminishing scale.
  p.fill([x0,0,x1,0,x1,10,x0,10],deep,shade,1);
  for(let x=x0;x<x1;) {
    const b=Math.min(x1,x+p.rnd(5.3,14));
    p.fill([x,.3,b,.3,b-.4,4.3,x,4.8],p.rnd()>.5?'#b75934':'#7f3c29',shade,.81);
    p.line([x,5.9,b,6.4],edge,1.36);
    p.line([x,.04,b,.24],light,1.15);
    x=b;
  }
  p.line([x0,8.5,x1,8.5], '#9e472a',.82);
  p.hatch(x0,0,w,8,63,light);
  for(let i=1;i<9;i++) {
    const x=x0+w*i/9;
    p.fill([x-2,12,x-1.3,8,x+1.5,8,x+1.1,12,x,14],shade);
    p.line([x-.7,9.1,x+.9,9], '#d57e4d',.64);
  }
  for (const x of [x0+w*.5,x0+w*.091,x1-w*.091]) {
    p.fill([x-3,9,x+3,9,x+1,14,x+1.2,16,x,19,x-2,16],shade,edge,.71);
    p.line([x+.51,11,x+.41,14.81],light,.8);
  }
}

// A single procedural engraving. In flight each section has its own pose
// and mass. Once the last keystone is seated this is a single draw call.
const stones=new WeakMap<Brush,HTMLCanvasElement>();
function carving(ctx: Brush) {
  let page=stones.get(ctx);
  if(page) return page;
  page=document.createElement('canvas');
  page.width=length*2; page.height=height*2;
  const c=page.getContext('2d')!;
  const p=new Plate(c,72563);
  c.scale(2,2);
  c.lineJoin='round';
  tower(p,7,.97);
  tower(p,length-7,.88);
  for(let i=1;i<crowns.length-1;i++) tower(p,crowns[i],1.09-.095*i);
  for(let i=0;i<4;i++) vault(p,crowns[i],crowns[i+1]);
  for(let i=1;i<4;i++) {
    const x=crowns[i];
    p.fill([x-6,3,x-5,21,x-7,26,x-4,34,x,39,x+5,31,x+7,24,x+5,20,x+6,3],
      '#432124',shade,1.46);
    p.line([x-5,6,x+5.3,6,x+4.1,19.6,x+5,23.8,x+3,27,x,34],light,.9);
    p.line([x-4.4,7.4,x-4,21.2,x-5,24,x,35],edge,1.07);
    p.line([x-2,24,x,13,x+2,24,x,29,x-2,24], '#a7582b',1.02);
    p.line([x,18,x,25],'#ffbc5b',1.16);
    p.hatch(x-6,3,12,29,24,edge);
  }
  c.globalCompositeOperation='destination-in';
  c.fillStyle=p.wash(119,height,'#fff','#ffffffec','#ffffff7d','#fff0');
  c.fillRect(0,0,length,height);
  stones.set(ctx,page);
  return page;
}

const joints = crowns.slice(1).flatMap((end,i)=>{
  const start=crowns[i], width=end-start;
  // Put the pier in a single piece and close the gap from either side.
  const count=10, a=start+18, b=end-18;
  const edges=Array.from({length:count+1},(_,j)=>Math.round(a+(b-a)*j/count));
  if(i===0) edges.unshift(0);
  edges.push(Math.min(end+18,length));
  return edges.slice(1).map((x1,j)=>{
    const x0=edges[j], x=(x0+x1)*.5;
    const pier=x0===0 || j===edges.length-2;
    const u=Math.min(Math.abs(x-start),Math.abs(x-end))/width;
    const meet=1-Math.abs(x/length-.5)*2;
    const lock=pier ? 11.04-1.03*x/length : 11.37+1.1*meet+4.99*u+random()*.38;
    return {
      x0,x1,x,pier,lock,
      arc:(random()-.5)*.79,dx:random()*119-59,depth:214+random()*161,
      duration:pier?2.24:1.25+.59*random(),release:22.58+2.1*(1-meet)+random()*.52,
    };
  });
});

// Chips shaken loose by the first impact and a separate, downward shower
// when the borrowed wall loses its heat. All velocities are local to the
// joint, so a failed joint at the far end cannot overtake the child.
const fragments=joints.flatMap(j=>Array.from({length:j.pier?16:7},()=>({
  x:j.x0+random()*(j.x1-j.x0),impact:j.lock+.085*random(),leave:j.release+random()*.33,
  vx:random()*82-41,vy:-random()*64,weight:.49+random()**2*3.43,
  spin:17*random()-9,lit:random()>.67,
})));

function debris(ctx:Brush,beat:number) {
  const out=beat>21;
  if(!out && beat>16.4) return;
  for(const rock of fragments) {
    const age=beat-(out?rock.leave:rock.impact);
    if(age<0 || age>1.38) continue;
    const x=rock.x+rock.vx*age*(out?1.16:1);
    const y=age*(rock.vy+age*149+(out ? 19 : 0));
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(rock.spin*age);
    ctx.globalAlpha=reach(age,0,.052,.55,1.38);
    ctx.fillStyle=rock.lit?(age<.32?'#ffe29e':'#ff8a3b'):deep;
    const r=rock.weight;
    ctx.beginPath();
    ctx.moveTo(-r*.81,-r*.27);
    ctx.lineTo(.32*r,-.61*r);
    ctx.lineTo(.97*r,.26*r);
    ctx.lineTo(-.36*r,.65*r);
    ctx.fill();
    ctx.restore();
  }
}

export function arches(ctx:Brush, shot:EclipseShot) {
  const {beat,span} = shot;
  if(beat<7.88 || beat>=27.43) return;
  const page=carving(ctx);
  ctx.save();
  ctx.transform(span.width/length,span.drop/length,0,1,span.x,span.y);
  if(beat>15.49 && beat<22.57) {
    ctx.drawImage(page,0,0,length,height);
  } else {
    for(const j of joints) {
      const dt=beat-j.lock;
      const build=ease(-j.duration,0,dt);
      const leaving=ease(j.release,j.release+2.04,beat);
      const opacity=ease(.02,.57,build)*(1-ease(0,.78,leaving));
      if(opacity<=.001) continue;
      const drop=1-build+leaving;
      const bounce=reach(dt,0,.09,.105,.23)*1.46;
      const dy=drop*j.depth-bounce;
      const slide=j.pier?0:drop*j.dx;
      const w=j.x1-j.x0;
      ctx.save();
      ctx.globalAlpha=opacity;
      ctx.translate(j.x+slide,dy);
      ctx.rotate(j.pier?0:drop*j.arc);
      const h=j.pier?height:86;
      ctx.drawImage(page,j.x0*2,0,w*2,h*2,-w*.5-.18,0,w+.36,h);
      const flare=reach(dt,-.46,0,.12,.68)+reach(beat-j.release,-.13,.18,.31,.98);
      if(flare>.001) {
        bloom(ctx,0,2,37,flare*.61);
        ctx.globalAlpha*=flare;
        ctx.fillStyle='#fff4ba';
        ctx.fillRect(-w*.5,-.42,w,1.92);
        ctx.fillStyle='#ff8231';
        ctx.fillRect(-w*.5,1.52,.96,j.pier?81:19);
      }
      ctx.restore();
    }
  }
  debris(ctx,beat);
  // The last capstone carries the light along the road in both directions.
  const glint=reach(beat,14.08,14.95,15.63,17.16);
  if(glint>.001) {
    const spread=(beat-14.08)*192;
    for(const side of [-1,1]){
      const x=length/2+side*spread;
      const power=glint*ease(-23,44,Math.min(x,length-x));
      if(power<=0) continue;
      bloom(ctx,x,0,61,power*.77);
      const grad=ctx.createLinearGradient(x-side*132,0,x,0);
      grad.addColorStop(0,'#ff721000');
      grad.addColorStop(.79,'#ffb549dc');
      grad.addColorStop(.96,'#fff7bf');
      grad.addColorStop(1,'#fff7bf00');
      ctx.fillStyle=grad;
      ctx.globalAlpha=power;
      ctx.fillRect(x-side*132,-1,side*132,2.6);
      ctx.globalAlpha=1;
    }
  }
  ctx.restore();
}
