import {Brush,glow,tau} from '../tram/art';
import {arch,edge,Face,ink,project} from './masonry';

const sill=788,lintel=485,middle=36;
const rust='#90623e',brass='#ddbd78',teal='#1e5a67';

/** The counterweights run behind the brick casing. The leaves part
 * asynchronously and the floors inside share the doorway's sight line. */
export function door(c:Brush,t:number,port:number,starboard:number,light:number) {
  const b=new Face(c);
  const opening=(port+starboard)*.5;
  const left=middle-78*port,right=middle+78*starboard;
  const depth=-5;
  const recess=b.shape([middle-77,lintel,middle+77,lintel,middle+77,sill,middle-77,sill],depth);
  const lip='#729c8a';
  b.b.mask(recess,()=>{
    if(opening>0) {
      // A stack of sorting galleries glimpsed down the nave.
      const inner=arch(58,566,104,822);
      b.tile(inner,b.wash(12,474,52,804,'#081e31','#0d2d42','#30504a','#153747'),ink,2,depth);
      for(let j=0;j<4;j++){
        const y=532+j*58;
        for(let i=0;i<8;i++){
          const x=i*21-36;
          b.tile(arch(x,y,7.3,y+37),b.wash(x,y,x,y+39,'#0b2737','#65573b','#e1a255'),ink,1.46,depth);
          b.line([x,y-5,x,y+36],ink,1.36,depth);
          b.line([x-7,y+18,x+7,y+18],brass,.55,depth);
        }
        b.rect(-42,y+32,169,7,ink,teal,1.33,depth);
        b.line([-41,y+34,121,y+34],brass,.63,depth);
      }
      for(let j=0;j<3;j++) {
        const n=6-1.72*j;
        for(const sg of [-1,1]) {
          const x=middle+3*j+(66-20*j)*sg;
          b.rect(x-n,467,2*n,330,teal,ink,1.4,depth);
          b.line([x-sg*n*.83,469,x-sg*n*.83,786],lip,.83,depth);
          for(let i=0;i<5;i++)b.rect(x-n-2,503+i*61,2*n+4,5,brass,ink,.92,depth);
        }
      }
      const [x,y]=project(59,615,depth);
      glow(c,x,y,152,'#ffc668',.57+.21*light,1.73);
      glow(c,x,y-46,71,'#fff1ac',.31*light,2.19);
      for(let i=0;i<48;i++) {
        const rate=t*(.18+b.b.rand()*.57);
        const a=b.b.rand()*tau+rate;
        const r=b.b.rand()*85;
        const v=442+(b.b.rand()*431+430-rate*12%430)%430;
        const size=b.b.rand()*2+.31;
        b.rect(38+r*Math.sin(a),v,size,size*.43,i%6?'#ffd79cba':'#fffbd5',undefined,0,depth);
      }
    }
    for(const s of [-1,1]){
      const lipX=s===-1?left:right;
      if(Math.abs(lipX-middle)>76.8)continue;
      const x=lipX+(s===-1?-79:0);
      const low=lintel+198;
      b.rect(x,lintel-2,79,318,b.wash(x,lintel,x+79,589,'#0c263d',teal,'#123247'),ink,2.31,depth);
      b.rect(x+6,lintel+8,67,177,b.wash(x+12,lintel,x+46,low,'#132338','#20677b','#17405f'),ink,2.77,depth);
      b.tile([x+9,lintel+62,x+71,lintel+12,x+72,lintel+47,x+9,lintel+94],
        '#8be5e32e',undefined,1,depth);
      for(const dx of [27,52]){
        b.rect(x+dx-1,lintel+8,2.74,176,ink,lip,.67,depth);
      }
      for(const y of [lintel+51,lintel+108,lintel+131,lintel+181]){
        b.line([x+6,y,x+74,y],ink,3.01,depth);b.line([x+7,y-1,x+73,y-1],edge,.81,depth);
      }
      for(const dx of [4,74]){
        b.rect(x+dx-2,lintel+3,4,289,teal,ink,.91,depth);
        b.line([x+dx-1,lintel+4,x+dx-1,777],lip,.68,depth);
        for(let j=0;j<13;j++)b.disc(x+dx,lintel+13+j*23,1,brass,ink,.57,depth);
      }
      b.rect(x+9,low,61,91,ink,rust,2.16,depth);
      b.rect(x+14,low+5,51,81,teal,lip,1.67,depth);
      const a=x+39;
      b.tile([a-19,low+46,a,low+13,a+19,low+46,a,low+77],ink,rust,2.34,depth);
      b.disc(a,low+46,9,brass,ink,1.93,depth);
      b.disc(a,low+46,6.4,'#934936',ink,1.39,depth);
      const handle=lipX+s*12;
      b.rect(handle-4,631,8,51,rust,ink,1.6,depth);
      b.rect(handle-1.7,633,3.51,47,brass,ink,1,depth);
      const [hx,hy]=project(handle,635,depth);
      glow(c,hx,hy,31,'#ffb952',light*.56);
      b.line([lipX-s,lintel,lipX-s,sill],ink,3.7,depth);
      b.line([lipX-s,lintel,lipX-s,sill-3],opening>.05?brass:edge,1.12,depth);
    }
  });
  b.rect(middle-87,lintel-5,173,8,ink,teal,1.4,1);
  b.line([middle-82,lintel-4,middle+82,lintel-4],edge,1,2);
  const [x,y]=project(middle,551,2);
  glow(c,x,y,143,'#ffdc86',opening*(.23+.21*light),1.65);
}
