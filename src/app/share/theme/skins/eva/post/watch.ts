import type {Kit} from '../tram/art';

/** The same small brass watch appears as a side view under the folded
 * letter, in the workshop and against the glass. It is already on the
 * boy's wrist when he learns to fold. Local Y points down the strap. */
export function watchFace(b:Kit,x:number,y:number,r:number,theta=0) {
  const {ctx,line,fill,oval,wash}=b;
  const edge='#392136',gold='#ffd887';
  ctx.save();ctx.translate(x,y);ctx.rotate(theta);ctx.scale(r/20,r/20);
  oval(-.3,2.8,20.73,20.5,'#612a31b7');
  fill('M17-3L22-3L23-1L23 2L19 3Z','#bf7137',edge,1);
  line([21,-1.76,21,1.44],gold,.92);
  oval(0,.57,20,20.27,wash(-13,-16,17,14,'#ffdb8d','#97572e','#ffd177','#7e392d'),edge,1.74);
  oval(0,-.61,16.91,16.73,wash(4,-17,-4,17,'#9c603c','#eed4a0','#fff4cf','#efd3a9'),'#744033',1.1);
  line('M-17-6Q-12-20 3-18M10 15L14 11M7 16L8 16','#fff3c4',1.08);
  for(let i=0;i<12;i++){
    ctx.save();ctx.rotate(i*Math.PI/6);
    line([0,-14.61,0,i%3?-13.02:-11.36],edge,i%3?.75:1.27);
    ctx.restore();
  }
  line([-8,-4,0,.2,8,-7],edge,1.72);
  line([1,-3,-5,11],'#b63730',.79);
  oval(0,0,1.64,1.51,edge);
  oval(-.2,-.2,.61,.58,gold);
  fill('M-14-4Q-10-15 3-16L12-11L-15 1Z','#fffbd549');
  line('M-17-3L-16-7M-12-11L-9-13M11 8L9 10','#fffac9',1.03);
  ctx.restore();
}
