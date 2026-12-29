import {Brush, crop, randomStream} from './paint';
import {unit} from './direction';

/** A tilted field of wet gouache. Each bank is illustrated once in its own
 * worker canvas, at the resolution of its final projection. Four channels:
 * the outline, pigment winding around the outline, edge light and dry bristles.
 * All four are functions of position, never noise regenerated per frame. */
export interface Weather {
  seed: number;
  /** From deep shade through body colour to the rim in sRGB. */
  colors: readonly string[];
  /** Vertical taper. A bank is transparent at the top and bottom. */
  bank?: number;
  /** Optical density of the central mass. */
  opacity?: number;
  size?: number;
  slant?: number;
  flatten?: number;
  silver?: number;
}

function palette(colors: readonly string[]) {
  const hues=colors.map(hex=>parseInt(hex.slice(1),16));
  const map=new Uint8ClampedArray(3*256);
  for(let i=0;i<256;i++) {
    const x=i/255*(hues.length-1), u=Math.min(hues.length-2,Math.floor(x));
    const a=hues[u], b=hues[u+1], t=x-u;
    for(let j=0;j<3;j++) {
      const s=16-j*8;
      map[3*i+j]=((a>>s)&255)*(1-t)+((b>>s)&255)*t;
    }
  }
  return map;
}

function field(seed: number) {
  const random=randomStream(seed);
  const grid=Float32Array.from({length:65536},()=>2*random()-1);
  return (x: number,y: number)=>{
    const i=Math.floor(x), j=Math.floor(y);
    let a=x-i,b=y-j;
    a*=a*(3-2*a);
    b*=b*(3-2*b);
    const l=i&255,r=(i+1)&255,up=(j&255)*256,dn=((j+1)&255)*256;
    const u=grid[up+l]*(1-a)+grid[up+r]*a;
    return u+b*(grid[dn+l]*(1-a)+grid[dn+r]*a-u);
  };
}

export function weather(width: number,height: number,options: Weather,density=1) {
  const {colors,seed,bank=0,opacity=1,size=180,slant=0,flatten=1.21,silver=.75}=options;
  return crop((ctx: Brush)=>{
    const w=ctx.canvas.width,h=ctx.canvas.height;
    const n=field(seed), lut=palette(colors), dice=randomStream(seed*4139);
    const sheet=ctx.createImageData(w,h);
    const pixel=sheet.data;
    const dx=width/w/size,dy=height/h/size;
    // Two fractional octaves create the billows. Shear the smaller
    // structures around the first, with a local wind tangent to the curl.
    const row=new Float32Array(w), above=new Float32Array(w);
    for(let j=0,k=0;j<h;j++) {
      const v=j*dy, y=j/h;
      const taper=bank ? Math.abs(2*y-1)**2 : 0;
      let last=0, edge=0;
      for(let i=0;i<w;i++,k+=4) {
        const u=i*dx, b=(v+u*slant)*flatten;
        const a=n(u*1.23+13,b*1.37);
        const curl=n(u*2.03-a*.63,b*2.34+19+a*.9);
        const du=n(17+u*3.51+.75*curl,b*4.5-.6*a);
        const x=u-.19*curl+.24*a+.085*du;
        const z=b+.27*curl+.12*a-.11*du;
        const body=n(x,z)+.57*n(x*2.12+19,z*2.27)+.28*n(4.1*x+47,4.73*z);
        const q=x*9+curl, r=z*9.5+.7*du;
        const detail=n(q,r)+.57*n(q*2.17,r*2.25)+.35*n(q*4.4+3,r*5.3);
        const dry=n(q*7.9,r*13.4)+.6*n(14*x,248*z);
        const cloud=body+.195*detail+.26*du+.028*dry;
        const relief=i>0&&j>0 ? ((row[i]-cloud)*.88+(last-cloud)*.47)/(dx*62) : 0;
        const gloss=.23*(above[i]-cloud);
        above[i]=above[i]*.92+cloud*.08;
        row[i]=last=cloud;
        edge=edge*.55+relief*.45;
        const d=bank ? unit((1-taper)*2.5)*unit(.85+cloud*.65-taper*bank) : 1;
        const s=unit(.46+.243*cloud+.08*a+.055*detail+
          (edge*.32+gloss)*silver+.024*dry+.033*(dice()-.5)-.08*taper);
        const idx=Math.round(s*255)*3;
        pixel[k]=lut[idx];pixel[k+1]=lut[idx+1];pixel[k+2]=lut[idx+2];
        pixel[k+3]=255*opacity*d;
      }
    }
    ctx.putImageData(sheet,0,0);
  },[0,0,width,height],density);
}
