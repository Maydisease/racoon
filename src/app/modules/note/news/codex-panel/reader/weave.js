import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as T from 'three'
import {swatches} from './swatches.js'
import {plate} from './cloth-ink.js'
import {group,egg,flat,obj,loop,stroke,v,pi,cos,sin,ink} from './atelier.js'

// Raw fabric samples from the supplied portrait and garment plates, baked
// into the file. Keep the samples in ink space, like the engraved fur.
const samples={},ready=[]
for(const [name,url] of Object.entries(swatches)){
 const tex=new T.Texture()
 tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping
 tex.anisotropy=4
 if(typeof Image!=='undefined'){
   const img=new Image()
   img.src=url
   ready.push(img.decode().then(()=>{tex.image=img;tex.needsUpdate=true}))
 }
 samples[name]=tex
}
export const fabricReady=Promise.all(ready)

const vert=`
  varying vec3 p,n;
  varying vec2 st;
  #ifdef SLEEVE
    attribute vec3 grain;
  #endif
  void main(){
    st=uv;
    #ifdef SLEEVE
      p=grain;
    #else
      p=position;
    #endif
    n=normalMatrix*normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`
const frag=`
  varying vec3 p,n;varying vec2 st;
  uniform sampler2D cloth,detail,work;
  float bell(float d){return exp(-d*d);}
  float weave(float x) {
    return cos(6.283185*x)*(1.-smoothstep(.23,.63,fwidth(x)));
  }
  float thread(float x,float width){
    float aa=max(.0005,fwidth(x)*.48);
    return 1.-smoothstep(width-aa,width+aa,abs(x));
  }
  float band(float x,float period,float thickness){
    float w=(fract(x/period+.5)-.5)*period;
    return thread(w,thickness);
  }
  void main(){
    vec3 N=normalize(n);
    if(N.z<0.)N=-N;
    float side=abs(p.x);
    float light=clamp(dot(N,normalize(vec3(-.47,.82,.55)))*.55+.496,0.,1.);
    float edge=1.-smoothstep(.015,.34,N.z);
    float gloss=pow(max(0.,dot(N,normalize(vec3(-.33,.37,.89)))),9.);
    vec2 uv=vec2(p.x+.38*p.z,p.y-.22*p.z);
    vec3 rgb=vec3(0.);
    #ifdef SLEEVE
      uv=vec2(p.x,atan(p.z,p.y)*.46);
    #endif
    #ifdef WOOL
      #ifdef FRONT
        // Follow the arc of the shoulder. This keeps the cross-grain from
        // blurring where the coat curves away from the observer.
        uv=vec2(st.x*(2.52+3.87*st.y)+.31*st.y,p.y-.073*p.z);
      #endif
      vec2 dir=mat2(.81,.59,-.59,.81)*uv;
      vec3 sampleA=texture2D(cloth,dir*vec2(2.67,4.32)).rgb;
      vec3 sampleB=texture2D(detail,uv*vec2(1.85,2.23)+.043*sin(uv.yx*8.)).rgb;
      vec3 cut=texture2D(work,uv*1.118).rgb;
      float speck=(sampleA.g-.19)*.399+(sampleB.g-.266)*.613;
      float hair=smoothstep(.18,.77,cut.r+.55*cut.g+.4*cut.b);
      float grey=.049+.136*light+.058*gloss+.081*hair;
      grey+=speck*(.773+.592*light)+.028*weave(38.*dir.x);
      #ifdef FRONT
        grey*=.57+.43*smoothstep(.005,.172,st.x);
        grey-=.059*bell((st.x-.22)*32.);
        grey+=.051*bell((st.x-.27)*33.);
        grey*=.86+.14*smoothstep(.06,.33,st.y);
      #endif
      #ifdef LAPEL
        grey+=.003;
        grey+=.04*bell((st.x-.726)*6.)-.063*bell((st.x-.298)*7.)*st.y;
        grey+=.074*bell((st.x-.91)*11.)*st.y;
        grey-=.098*bell(st.x*4.)*(1.-smoothstep(.05,.23,st.y));
        grey-=.083*bell((st.x-.007)/.089);
        grey+=.051*bell((st.x-.952)/.053);
        grey+=.047*bell((st.x-.318)/.166)*(.7+.3*light);
        grey-=.069*bell(st.y*16.);
        float dist=min(1.-st.x,st.y);
        grey+=.096*bell((dist-.019)*74.)-.068*bell((dist-.04)*140.);
      #endif
      #ifdef COLLAR
        grey+=.135*bell((st.y-.955)*27.)+.071*bell((st.y-.05)*37.);
        grey*=.36+.64*smoothstep(.035,.55,st.x);
        grey+=.092*bell((st.y-.777)*6.)*smoothstep(.23,.88,st.x);
      #endif
      #ifdef SLEEVE
        float course=p.x*17.61658;
        grey*=.75+.25*smoothstep(.16,.92,p.x);
        grey*=1.-.43*bell((course-13.)*1.6);
        grey+=.074*bell((course-13.79)*2.54)-.043*bell((course-11.94)*3.71);
        grey*=1.-.12*bell((course-42.)*.107);
      #endif
      #ifdef LINING
        grey*=.43;
      #endif
      rgb=vec3(1.055,1.,.923)*grey;
    #endif
    #ifdef PLAID
      // Prince of Wales check. Warp lines track the sewn form. The fine
      // yarn is sampled separately from the dark and light overcheck.
      vec2 q=vec2(p.x+.155*(p.z-.934),p.y-.108*(p.z-.834));
      #ifdef BIAS
        q=vec2(side+.15*p.y,p.y-.19*side);
      #endif
      #ifdef SLEEVE
        q=uv;
      #endif
      q+=vec2(.026,.034);
      vec3 yarn=texture2D(cloth,q*vec2(1.92,1.88)).rgb;
      vec3 sampleB=texture2D(detail,q*vec2(2.68,2.19)+.17).rgb;
      float twin=0.,fine=0.,chalk=0.;
      for(int i=0;i<2;i++){
        float coord=i==0?q.x:q.y;
        twin+=band(coord,.537,.009)+band(coord-.033,.537,.006)+band(coord+.034,.537,.005);
        fine+=band(coord-.264,.537,.004)+band(coord-.231,.537,.003);
        chalk+=band(coord-.017,.537,.006)+band(coord+.017,.537,.004);
      }
      float grey=.366+.196*light+.042*gloss;
      grey+=(yarn.g-.312)*.35+(sampleB.g-.412)*.59;
      grey+=.03*weave(31.*q.x)*weave(37.*q.y);
      grey+=.189*chalk-.193*twin-.089*fine;
      #ifndef SLEEVE
         grey*=1.-.34*bell((p.y-.434)*4.2)*smoothstep(.357,.67,side);
         grey*=1.-.29*bell((p.y-1.963+.71*(side-.735))*5.9)*smoothstep(.602,.851,side);
      #endif
      #ifdef BIAS
        grey+=.082*bell((st.x-.107)*11.)-.22*bell((st.x-.969)*16.);
        grey-=.094*bell(st.x*18.)+.034*bell((st.x-.405)*7.);
        grey-=.031;
      #else
        grey*=.696+.304*smoothstep(.026,.327,st.x);
        grey*=.99-.42*smoothstep(.444,.702,side);
        #ifdef SLEEVE
          grey*=1.28;
        #endif
      #endif
      rgb=vec3(1.056,.992,.911)*grey;
    #endif
    #ifdef KNIT
      vec2 q=vec2(p.x+.089*p.z,p.y-.197*p.z);
      #ifdef KNOT
        q=mat2(.768,.641,-.641,.768)*q;
      #endif
      vec3 stitch=texture2D(cloth,q*vec2(5.41,2.89)).rgb;
      vec3 twill=texture2D(detail,vec2(.79*q.x+q.y,q.y-.79*q.x)*.976).rgb;
      float grey=.553+.341*light+.149*gloss;
      grey*=.86+.27*smoothstep(.14,.933,N.z);
      #ifdef KNOT
       grey*=.79+.21*bell((p.y-1.804)*12.);
       grey*=.78+.39*bell((p.x+.034)*10.);
      #else
       grey*=1.-.421*bell((p.x+.014)*33.)*smoothstep(1.27,1.534,p.y);
       grey*=1.-.234*bell((p.y-.811)*5.);
      #endif
      rgb=(stitch*.793+twill*.261)*vec3(1.036,1.005,.972)*grey;
      rgb+=.051*weave(q.x*53.)+.02*weave(q.y*56.);
      #ifndef KNOT
        rgb*=1.-.42*smoothstep(1.534,1.703,p.y);
      #endif
    #endif
    #ifdef OXFORD
      float micro=texture2D(cloth,uv*3.7).r;
      float shade=.077+.313*(1.-light);
      #ifdef SHIRT
        float knotShadow=.139-.16*(p.y-1.62);
        shade+=.224*bell((side-knotShadow)*21.)+.282*smoothstep(1.515,1.91,p.y);
        shade+=.22*smoothstep(.097,.232,side)*smoothstep(1.484,1.69,p.y+.614*(side-.289));
        shade+=.11*bell((side-.382)*16.);
        shade+=.058*bell((side-.305+.154*(p.y-1.36))*43.);
      #endif
      #ifdef POINT
        shade-=.033;
        shade+=.207*bell(st.y*7.)+.211*smoothstep(.123,.45,st.x);
        shade+=.144*bell((st.y-.566)*6.)*smoothstep(.0,.18,st.x);
        shade+=.017*weave(12.*uv.y+7.*uv.x);
        shade+=.119*bell((st.y-.55-.43*st.x)*6.)*smoothstep(.023,.22,st.x);
        shade+=.068*bell((st.y-.604-.82*st.x)*18.)*smoothstep(.064,.26,st.x);
        shade+=.21*bell(st.x*10.)*(1.-smoothstep(.12,.5,st.y));
        float hem=min(st.x,1.-st.y);
        shade+=.121*bell((hem-.047)*122.);
      #endif
      float grain=.019*weave(uv.x*87.+uv.y*43.)+.023*weave(uv.y*78.-uv.x*39.);
      grain+=.044*weave((p.y-.43*p.x+.095*sin(5.*p.x))*64.)*smoothstep(.17,.56,shade);
      float grey=1.043-shade+.234*(micro-.822)+grain;
      rgb=vec3(1.019,.998,.956)*grey;
    #endif
    vec3 tinted=mix(rgb,vec3(.058,.048,.039),.77*edge);
    gl_FragColor=vec4(clamp(tinted,vec3(.038),vec3(1.)),1.);
  }
`
function fabric(type,first,second,part=''){
 const defs={[type]:1}
 if(part)defs[part]=1
 return new T.ShaderMaterial({side:T.DoubleSide,defines:defs,vertexShader:vert,fragmentShader:frag,
 uniforms:{cloth:{value:samples[first]},detail:{value:samples[second]},work:{value:plate()}}})
}
const coat=part=>fabric('WOOL','wool','fleck',part)
const vest=part=>fabric('PLAID','plaid','check',part)
const cotton=part=>fabric('OXFORD','linen','linen',part)
export const textiles={
 wool:coat(),sleeve:coat('SLEEVE'),front:coat('FRONT'),collar:coat('COLLAR'),lapel:coat('LAPEL'),inside:coat('LINING'),
 check:vest(),roll:vest('BIAS'),tweedSleeve:vest('SLEEVE'),
 cotton:cotton(),point:cotton('POINT'),shirt:cotton('SHIRT'),
 tie:fabric('KNIT','rust','knit'),knot:fabric('KNIT','rust','knit','KNOT')
}

// Each fastener is a rigid unit. Its threads, drilled holes, highlight and
// rim use a single indexed draw, retaining the local grain of each part.
const fittings=new T.ShaderMaterial({
 side:T.DoubleSide,
 vertexShader:`
   attribute vec4 finish;attribute vec2 grain;
   varying vec3 n;varying vec2 p;varying vec4 dye;
   void main(){
     n=normalMatrix*normal;p=grain;dye=finish;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
 fragmentShader:`
   varying vec3 n;varying vec2 p;varying vec4 dye;
   void main(){
     if(dye.a<0.){gl_FragColor=vec4(dye.rgb,1.);return;}
     if(!gl_FrontFacing)discard;
     vec3 N=normalize(n),L=normalize(vec3(-.46,.75,.53));
     float a=clamp(.46+.57*dot(L,N),0.,1.);
     float r=.104+.806*pow(max(0.,dot(N,normalize(vec3(-.31,.463,.82)))),21.);
     float stria=.041*cos(28.*p.y+24.*p.x+3.*sin(11.*p.x));
     vec3 rgb=dye.rgb*(.37+.8*a+stria)+vec3(1.,.976,.87)*r*dye.a;
     gl_FragColor=vec4(rgb,1.);
   }`
})
const horn=[.197,.176,.155,.19],rim=[.594,.548,.475,.71],pearl=[.888,.843,.771,.522]
const seam=flat(0x73634e),hole=flat(0x110f0c)
const cache=new Map()
function metal(g){
 const parts=g.children.map(o=>{
   const geom=o.geometry.clone(),mat=o.material
   const colour=mat.isMeshBasicMaterial?[...mat.color.clone().convertLinearToSRGB().toArray(),-1]:mat
   const {position:P,normal:N}=geom.attributes,grain=new Float32Array(P.count*2),finish=new Float32Array(P.count*4)
   o.updateMatrix()
   const normal=new T.Matrix3().getNormalMatrix(o.matrix)
   const axis=v()
   for(let i=0;i<P.count;i++){
     grain[2*i]=P.getX(i);grain[2*i+1]=P.getY(i)
     finish.set(colour,4*i)
     axis.fromBufferAttribute(N,i).applyMatrix3(normal).toArray(N.array,3*i)
   }
   P.applyMatrix4(o.matrix)
   geom.deleteAttribute('uv')
   geom.setAttribute('grain',new T.BufferAttribute(grain,2))
   geom.setAttribute('finish',new T.BufferAttribute(finish,4))
   return geom
 })
 return mergeGeometries(parts)
}
export function fastener(parent,x,y,z,r,type='horn',yaw=0){
 const g=group(parent,x,y,z),white=type==='pearl',big=type==='coat'
 g.name=type+' button'
 g.rotation.y=yaw
 const key=type+':'+r
 if(cache.has(key)){obj(g,cache.get(key),fittings);return g}
 egg(g,ink,0,-.08*r,-.045*r,1.086*r,1.085*r,.33*r)
 egg(g,white?pearl:horn,0,0,0,r,r,.324*r)
 loop(g,hole,0,0,.186*r,.82*r,(big?.107:.07)*r)
 loop(g,white?pearl:big?rim:horn,0,0,.229*r,.813*r,(big?.082:.079)*r)
 if(big)loop(g,rim,0,0,.143*r,.944*r,.024*r)
 const count=4
 for(let j=0;j<count;j++){
   let a=(j+.5)*2*pi/count+.27
   egg(g,hole,sin(a)*.299*r,cos(a)*.296*r,.302*r,.129*r,.122*r,.042*r)
 }
 for(let s of [-1,1]){
   const o=egg(g,white?rim:seam,0,0,r*.329,r*.254,r*.033,.024*r)
   o.rotation.z=.26+s*.77
 }
 const mesh=metal(g)
 cache.set(key,mesh);g.clear()
 obj(g,mesh,fittings)
 return g
}
