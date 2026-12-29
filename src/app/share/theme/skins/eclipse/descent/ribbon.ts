import {mix,Pen,Sign,V} from '../hearth/brush';

/** Each end has its own centreline and a split selvage. The same piece of
 * cloth is held at the throat, tied at the ankle and caught by the wind. */
function strip(p:Pen,end:V,w:number,swing:number,phase:number,front:boolean) {
  const len=p.bone([0,0],end);
  const line=(u:number,v:number):V=>{
    const mid=Math.sin(u*Math.PI);
    const bend=mid*(swing+Math.sin(phase-6.4*u)*4.1);
    const width=w*(.48+.52*u+.21*mid*Math.sin(phase*.6-4*u));
    return [len*u,bend+v*width];
  };
  const outline:number[]=[],light:number[]=[],thread:number[]=[],hem:number[]=[];
  for(let i=0;i<=20;i++) {
    const u=i*.05;
    outline.push(...line(u,-1));
    if(i>=1&&i<18) {
      light.push(...line(u,-.76));
      hem.push(...line(u,.74));
    }
    if(i>2&&i<12)thread.push(...line(u,.38-.14*u));
  }
  outline.push(...line(.93,-.4),...line(.965,-.46),...line(.85,.08),
    ...line(.94,.16),...line(.89,.31),...line(.96,.35));
  for(let i=20;i>=0;i--)outline.push(...line(i*.05,1));
  const fabric=front
    ? p.grad(0,0,len,0,'#7b0f1d','#dd2c18','#ff411b','#c11d20','#fc3620')
    : p.grad(0,0,len,0,'#54101f','#ac111d','#c4211c','#881020');
  p.fill(outline,fabric,'#3e0a16',1.32);
  p.line(hem,'#651023',.66);
  p.line(light,front?'#ff9950':'#f05531',.86);
  p.line(thread,'#6b0c1ea9',.54);
  p.stroke('M2-1L5 1M3-2L7 .3M5-2L9 .66','#47112286',.62);
  for(let i=0;i<4;i++) {
    const v=(i-1.6)*.43;
    p.line([...line(.92,v),...line(.99,v+.14),...line(1.04-(i%2)*.03,v+.19)],
      i%2?'#f7883c':'#a11221',.39);
  }
  p.end();
}

export function ribbon(p:Pen,x:number,y:number,t:number,scale:number,blow:number,
                       angle=0,face:Sign=1,loose=0,lift=0) {
  p.begin(x,y,scale,angle,face);
  for(let i=0;i<2;i++) {
    const phase=t*7.5+i*1.44;
    const wave=Math.sin(phase)*10;
    const length=(25+57*blow)*(i?.79:1);
    const x=mix(-length,(i?2:29)-(i?42:68)*lift+wave*.62,loose);
    const y=mix(8+27*(1-blow)+wave-15*i,(i?54:73)+(i?2:6)*Math.sin(t*4.15)-lift*(i?56:47),loose);
    strip(p,[x,y],(i?4.8:5.2)*(1+.13*loose),mix(i?-3:3,i?9:-9,loose),phase,i===1);
  }
  if(loose<.997) {
    p.begin(0,0,1-loose);
    p.shape('M-7-6Q-1-10 8-6L10 0Q5 7-5 5Z',p.wash(-7,6,'#ff5126','#c21218','#73101c'),'#410b16',1.29);
    p.shape('M-4-6L3-8Q.1-1 5 4L0 6Q-3 3-4-6Z','#df281c','#661124',.73);
    p.stroke('M-5-5L-4-6M-2-6L1-7M4-6L7-5M-2-3L-.9 2M4 3L7 1','#ff9940',.92);
    p.end();
  }
  p.end();
}
