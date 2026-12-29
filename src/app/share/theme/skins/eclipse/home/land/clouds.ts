import {Brush,crop} from '../../../../scenery/paint';
import {unit} from '../../../../scenery/direction';
import {turbulence} from '../../storm';

import {Billow,billows,Colour} from '../../billows';

const warm:Colour[]=[[65,42,75],[101,62,98],[158,91,119],[211,128,132],
  [249,163,135],[255,198,141],[255,236,179],[255,251,215]];
const cool:Colour[]=[[46,36,66],[76,51,88],[121,72,109],[182,106,134],
  [230,143,140],[255,185,146],[255,215,164],[255,235,186]];

// High west-facing towers behind a lower parapet of cumuli. Within a row,
// the larger masses are painted first and the younger cauliflower tops last.
const tops:Billow[]=[
  [62,412,194,170],[181,344,129,123],[326,403,140,95],[555,456,135,106],
  [691,479,124,69],[821,512,141,68],[1038,480,242,82],[1190,442,86,94],
  [1310,403,106,143],[1502,366,179,152],[1598,270,124,161],[1770,340,212,182],
  [95,422,253,112,-.18],[308,463,135,124,-.15],[462,455,111,89,-.09],
  [637,528,209,91,-.04],[934,554,244,81,-.19],[1223,512,243,119,-.22],
  [1420,478,138,142,-.17],[1610,398,99,101,-.11],[1740,425,186,149,-.18],
  [109,507,220,101,-.26],[376,564,242,72,-.2],[630,535,106,56,-.23],
  [1111,570,202,55,-.24],[1375,543,180,91,-.29],[1539,491,97,71,-.24],
  [1690,510,134,78,-.19],
];
const sea:Billow[]=[
  [103,254,106,57],[227,233,116,87],[378,178,106,93],[489,193,91,78],
  [588,224,113,57],[772,249,215,62],[1020,203,136,66],[1122,165,121,74],
  [1278,248,137,82],[1430,308,101,64],
  [305,289,186,104,-.15],[501,281,154,101,-.24],[722,267,179,93,-.21],
  [867,307,139,86,-.32],[979,279,94,73,-.18],[1124,299,196,119,-.23],
  [1245,316,147,74,-.22],[1432,325,87,61,-.35],
  [468,357,191,77,-.34],[706,360,269,58,-.41],[1108,373,194,68,-.24],
];

/** Thin, detached ice clouds are stretched along a diagonal shear. Their
 * transparency lets the peach sky cool to blue through the same drawing. */
function ice(c:Brush):void{
  const w=c.canvas.width,h=c.canvas.height;
  const image=c.createImageData(w,h),data=image.data;
  const noise=turbulence();
  let p=0;
  for(let j=0;j<h;j++){
    const y=j*730/h;
    for(let i=0;i<w;i++,p+=4){
      const x=i*2070/w;
      const line=y+(x-931)*(x-931)*.000154;
      const u=.0052*x+38,v=line*.012+26;
      const wind=noise(u*.56,v*.59)*.82+noise(u,v)*.29;
      const wisps=noise(u+3.1,v*2.37+wind)+.35*noise(u*2.13+6,v*3.9);
      const curl=noise(u*2.21,v*6.28+wind+wisps*.55);
      const broad=noise(u*.32,wind*.64+v*.57);
      const roll=noise(u+wind,v*.42+curl*.21+wisps*.22);
      const hatched=noise(u*5.3,v*14.7+curl*.82+wisps);
      const grain=noise(x*.64,y*.63);
      const thin=noise(u*2.32,v*25.23+1.54*wind);
      const density=.37*broad+.41*roll+.23*wisps+.111*curl+.117*hatched
        +.04*grain+.06*thin;
      const fade=unit((730-y)*.0074)*unit(Math.min(x,2070-x)*.0052);
      const opacity=unit(.159+1.37*density);
      // Clouds blown across the zenith. The trailing strata catch light
      // from below while the crown is still in the shadow of the moon.
      const west=169-.29*x+21*Math.sin(x*.018);
      const east=53+.258*(x-1040)-27*Math.sin(.009*x)+29*Math.sin(.016*x+1.8);
      const envelope=Math.max(west,east);
      const overhead=unit((envelope+81-y)/118);
      const swatch=noise(u*.84+2,v*.79+wind*.47);
      const shade=.63*swatch+.34*wind+.25*roll+.19*wisps+.13*hatched+.11*curl;
      const deep=(envelope-y)*.015+shade+.078*grain;
      const cloud=overhead*unit(.48+deep*3.2);
      const light=unit(.59+.24*curl+.19*wisps+.17*hatched+.078*grain+.26*thin);
      const rim=unit(1-Math.abs(deep)*3.78);
      const warm=unit(.265+.36*light+.16*wisps-.13*swatch+.08*grain+.11*curl-.31*deep+.313*rim);
      const body=opacity*(1-cloud);
      const falloff=Math.max(.001,cloud+body);
      data[p]=(body*(99+162*light)+cloud*(84+185*warm+41*rim))/falloff;
      data[p+1]=(body*(68+137*light)+cloud*(46+96*warm+71*rim))/falloff;
      data[p+2]=(body*(106+71*light)+cloud*(81+54*warm+41*rim))/falloff;
      data[p+3]=fade*(207*body+249*cloud);
    }
  }
  c.putImageData(image,0,0);
}

export const cirrus=crop(ice,[0,0,2070,730],.79);
export const towers=crop(c=>billows(c,1900,640,warm,tops,23102,168,136),[0,0,1900,640],1);
export const fog=crop(c=>billows(c,1600,490,cool,sea,752348,208,142),[0,0,1600,490],.94);

