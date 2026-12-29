import type {Kit} from './art';

const iron='#35243a',gold='#ffda8e';

/** The annex sits on a stone terrace, which runs up the shipyard side
 * of the lighthouse. Its seaward end is pinned to the road below. */
export function terrace(b:Kit){
  const {fill,mask,line,wash,stipple,rand,oval}=b;
  const wall='M-309 24L-286-9-276-13-226-10-168-14-43-12 16-17 82-13 121-5 123 11 64 16-96 11-259 17Z';
  fill(wall,wash(-239,-4,-194,13,'#a66551','#7c4648','#533841','#5c3d42'),iron,1.6);
  mask(wall,()=>{
    for(let j=0;j<5;j++){
      const y=-8+j*7.5;
      for(let x=-322;x<127;){
        const w=10+rand()*15,k=.45*rand();
        fill([x,y+1,x+1.5,y,x+w-1,y+k,x+w,y+5.5,x+w-1.1,y+7.6,x+2,y+7.2,x,y+6],
          ['#915a49','#664048','#764745','#64414b','#794848'][Math.floor(rand()*5)],'#38273a',.86);
        if(rand()>.33)line([x+.4,y+4,x+1.9,y+1.41,x+w*.77,y+1.3],rand()<.3?'#ffc48d':'#b06f54',1.24);
        x+=w;
      }
    }
    stipple(-319,-9,449,37,886,'#fcc0808a',2,.28);
    fill('M-321 27L-247 6-197 7-29 5 11 12 69 4 126 9 144-25-329-28Z',
      wash(-226,1,58,-11,'#dfaf57','#9a7445','#4e4336','#705d3c'));
  });
  fill('M-291 2L-267-7-53-13 74-6 121 5 32 9-80 4-216 6Z','#41263b8c');
  oval(13,1,69,8,'#18182c9a');
  fill('M-57-5L-55-11 52-11 58-3 56 4Q4 11-56 5Z',wash(-54,4,53,1,'#8c5549','#5e3e42','#272337'),iron,1.11);
  line('M-56 1Q-29 5-9 4M-54-6L-54 1','#ffcf87',1.49);
  for(let i=0;i<12;i++){
    const x=-55+9.8*i;
    line([x,1,x+1,5-(x/31)**2],'#2b2435',1.04);
  }
}

function cycle(b:Kit,x:number,y:number){
  const {ctx,oval,line,fill}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(-.051);
  oval(8,7.9,22.3,1.32,'#2a2133a8');
  for(const px of [0,20.4]){
    oval(px,0,6.38,6.78,'#3a334c6e',iron,1.72);
    oval(px,0,5.9,6.1,'#48353e30','#a58376',.61);
    line([px-4,-4.71,px,0,px+4.16,4.39],'#ddbd88',.61);
    line([px+3.86,-4.38,px-3.8,4.38],iron,.61);
    oval(px,0,.79,.71,gold);
  }
  const triangle='M0 0L6-9 16-11 11 1 0 0M11 1L5-12M20 0L15-15 18-15';
  line(triangle,iron,1.86);
  line(triangle,'#58b5b1',.89);
  line('M3-12H8M-5-8H3M16-15L13-15',iron,1.76);
  line('M-4-9H2M4-13H7M12-16L15-16',gold,.84);
  fill([17,-13,24,-13,23,-8,18,-8],'#b8793c',iron,.94);
  line('M17-12H24M18-10H23',gold,.91);
  oval(11,1,1.5,1.41,'#5b5a61',iron,.86);
  ctx.restore();
}

function planter(b:Kit,x:number,y:number,z:number){
  const {ctx,line,fill,dab,rand,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(z,z);
  fill([-7,0,8,0,6,4,-6,4],'#b94f32',iron,1);
  line([-7,0,4,0],gold,1.3);
  for(let i=0;i<26;i++){
    const px=rand()*16-8,py=-5*rand();
    dab(px,py,1+rand()*2,1.3+rand()*4,i%3?'#23393e':'#547041',1.33);
    if(i%3===1)oval(px,py-1.2,1.4,1.23,i%4?'#d72d31':'#ffd06c','#69283a',.54);
  }
  ctx.restore();
}

export function doorstep(b:Kit){
  const {fill,line,oval,stipple,rand,mask}=b;
  // The side door once floated above the cliff edge in the long lens.
  fill('M-283-5L-276-3-211-2-183 0-54-6-54 2-143 5-215 4-278 6Z','#472837b9');
  line('M-279-2H-243M-235 1L-216 .82M-187 .1L-116-1M-156-13V-45M-150-47L-77-49','#fdcd8d',1.1);
  for(let i=0;i<8;i++){
    const x=-239+i*22;
    line([x,-4,x+14.6,-4],'#995351',.83);
    if(i>2)line([x,-46,x+1.8,-42],'#642c39',1.48);
  }
  const path='M-342 56L-319 36-284 20-245 7-217 1-185 1-173 4Q-216 13-252 24L-306 42Z';
  fill(path,'#d19856');
  mask(path,()=>{
    stipple(-341,1,172,55,811,'#743637aa',2.7,.17);
    stipple(-341,1,172,55,451,'#fff1a7cb',3,-.27);
    line('M-332 46Q-277 17-213 5','#ffcf83c4',2.2);
  });
  for(let j=0;j<4;j++){
    const x=-213-j*1.8,y=-2+2.31*j;
    fill([x,y,x+22+3*j,y,x+21+3*j,y+2,x-1,y+2],'#976051',iron,.76);
    line([x,y,x+18+2*j,y],gold,.91);
  }
  cycle(b,-139,-3);
  planter(b,-224,-17,1);
  planter(b,-182,-17,1.1);
  planter(b,-263,-3,1.25);
  planter(b,-83,-2,1.4);
  // Sun on individual clay pantiles, their row ends and the old rainwater pipe.
  for(let j=0;j<9;j++){
    for(let i=0;i<20;i++){
      const x=-195+4.91*i+4.71*j,y=-103+5.01*j+.078*i;
      if(rand()<.36)line([x,y,x+2.81,y+3.24],rand()>.27?'#ffbc71bd':'#501431d9',1.23);
    }
  }
  line('M-252-55L-205-110-101-107M-153-54L-68-56M-163-48L-164-4',iron,1.33);
  line('M-246-59L-205-108-110-106M-158-55L-71-57M-164-47L-165-13','#ffcd73',.82);
  line('M-215-63Q-204-84-185-60M-241-17H-236M-158-35L-158-12','#945247',.68);
  // Storm lantern on the little bracket by the front door.
  line('M-216-29L-220-33-219-37M-222-30H-218',iron,1.14);
  oval(-220,-28,2,2.8,'#ffc452',iron,.96);
  oval(-220.6,-28.3,.87,1.62,'#fff7c5');
  for(let i=0;i<16;i++){
    const x=-318+i*19;
    if(x> -212 && x< -179)continue;
    const y=18+Math.max(0,-x-243)*.35;
    const v=18+Math.max(0,-x-262)*.35;
    line([x,y,x+.48,y-10.7],iron,1.49);
    line([x-.38,y-11.1,x-.38,y-5.2],gold,.81);
    if(x> -211||x+19< -211)line([x,y-9,x+10,(y+v)*.5-8.1,x+19,v-9],iron,1.08);
  }
}
