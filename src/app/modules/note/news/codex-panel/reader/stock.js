import {shadowGLSL} from './page-shadow.js'
import * as T from 'three'

// Paper lit in scene space. The same UVs carry the type and the cross-fold.
// Both sides of the moving page are printed; the local normal selects a side.
export function stock(side){
  return new T.ShaderMaterial({
    side:T.DoubleSide,
    uniforms:{layer:{value:0},leafDepth:{value:null},recto:{value:null},verso:{value:null},hand:{value:0},curl:{value:0},edge:{value:side},grasp:{value:0},tip:{value:0}},
    vertexShader:`
     varying vec2 st;varying vec3 physical;
     varying vec3 n;
     void main(){
       st=uv;physical=position;
       n=normal;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
    fragmentShader:`
     varying vec2 st;varying vec3 physical;varying vec3 n;
     ${shadowGLSL}
     uniform sampler2D recto,verso;
     uniform float edge,hand,curl,grasp,tip,layer;
     float fall(float x){return exp(-x*x);}
     void main(){
       float a=edge<0.?1.-st.x:st.x, b=1.-st.y;
       vec3 front=texture2D(recto,st).rgb,back=texture2D(verso,vec2(1.-st.x,st.y)).rgb;
       vec3 print=gl_FrontFacing?front:back;
       vec3 through=gl_FrontFacing?back:front;
       vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
       float key=dot(N,vec3(-.481,.707,.518));
       float tone=.891+.191*key+.014*abs(key)+.049*max(0.,-N.z);
       float hinge=exp(-a*26.);
       tone-=.158*hinge+.035*exp(-a*7.);
       tone+=.027*fall((a-.039)*56.);
       float crease=b-.555-.014*(a-.5)-.0018*sin(12.*a);
       tone+=(.021*fall((crease+.009)*132.)-.028*fall(crease*125.))*(1.-.55*a);
       // Shadows immediately beneath the fingers and beneath the turning leaf.
       float d=length(vec2((1.-a)*7.7,(b-grasp)*4.42));
       tone-=hand*(.236*fall(d)+.118*fall(d*1.92));
       tone-=tip*.224*fall(length(vec2((a-.936)*12.,(b-.442)*9.)));
       if(edge!=0.){
         if(!gl_FrontFacing)tone-=.31*castShadow(physical,curl);
       }else{
         tone-=.064*abs(sin(3.14159*curl))*(1.-a);
       }
       float border=min((1.-a)*2.36,min(b,1.-b)*1.83);
       if(layer>0.){
         // Fine ochre edge, penumbra under each overhanging sheet.
         if(!gl_FrontFacing || layer>1.5){
           print=mix(vec3(.941,.903,.813),print,smoothstep(.047,.063,border));
           through=mix(vec3(.913,.897,.816),through,smoothstep(.041,.062,border));
           tone-=.108*smoothstep(.004,.021,border);
           tone-=.062*fall((border-.017)*108.);
           tone+=.141*fall((border-.005)*206.);
         }
       }
       vec3 base=print*(.949+.051*through);
       base*=mix(vec3(1.025,1.,.947),vec3(1.),smoothstep(.55,1.,tone));
       gl_FragColor=vec4(base*clamp(tone,.57,1.045),1.);
     }`
  })
}
