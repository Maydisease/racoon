import {harbour} from './harbour';

export const screenVertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 v = vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  uv=vec2(v.x,1.-v.y);
  gl_Position=vec4(2.*v-1.,0.,1.);
}`;

export const fjordFragment = `#version 300 es
precision highp float;
uniform sampler2D grains;
uniform sampler2D coast;
uniform sampler2D night;
uniform sampler2D sky;
uniform float time;
in vec2 uv;
out vec4 color;

float bell(float x) {return exp(-x*x);}
${harbour}
vec3 lights(vec2 p, float level) {
  return textureLod(sky,vec2(p.x,p.y/.75),level).rgb;
}
vec3 expose(vec3 energy) {
  return 1.-exp(-energy*vec3(1.68,1.62,1.58));
}

// Stretch the spatial spectrum along the wind. The reflecting normal and
// roughness vary together, so the same highlights break into moving facets.
vec3 sound(vec2 p) {
  float d=max(0.,(p.y-.735)/.265);
  float v=sqrt(d+.06);
  float t=time;
  vec3 a=texture(grains,vec2(p.x*.037+t*.0007,v*.32-.005*t)).rgb-.5;
  vec3 b=texture(grains,vec2(p.x*.122-.003*t,v*1.20+.011*t+.004*a.x)).rgb-.5;
  vec3 c=texture(grains,vec2(p.x*.26+.002*t,v*2.82-.021*t)).rgb-.5;
  vec3 n=.64*a+.70*b+.44*c;
  vec2 bend=vec2(.028,.15)*n.xy*(.09+.91*d);
  vec2 reflected=vec2(p.x,.735-.69*d)+bend;
  vec3 distant=lights(reflected,3.1+1.4*n.z);
  vec3 wash=lights(reflected,5.9);
  vec3 shimmer=expose(4.*distant+2.8*wash);
  float tilt=clamp(.67+.74*n.z+.36*n.x,.16,1.);
  float opening=1.-smoothstep(.17,.47,abs(p.x-.505));
  vec3 mirror=textureLod(coast,vec2(p.x,.735-.31*d)+bend*.65,2.8).rgb;
  vec3 bed=mix(vec3(.015,.05,.115),vec3(.14,.275,.365),exp(-d*3.7));
  vec3 water=bed+mirror*.18+vec3(.034,.056,.075)*n.z;
  water+=shimmer*vec3(.51,.63,.71)*tilt*opening;
  water+=harbourReflection(p*plate,n,lens());
  return water;
}
void main(){
  vec2 p=uv;
  vec4 land=texture(coast,p);
  vec3 base=vec3(0.);
  vec3 skyLight=vec3(0.);
  if(land.a<.999 && p.y<.735){
    base=textureLod(night,p,0.).rgb;
    vec3 emission=lights(p,0.)*.32+lights(p,1.)*.27+lights(p,2.)*.41;
    vec3 scatter=.31*lights(p,3.)+.33*lights(p,5.)+.48*lights(p,6.)+.16*lights(p,7.);
    skyLight=expose(5.1*(emission+scatter));
    base+=skyLight*(1.-base);
  } else if(land.a<.999) {
    base=sound(p);
  }
  // Only snow catches the moving indirect light. Keep warm windows and the
  // near shoreline dark against the reflected sky.
  vec3 rock=land.rgb;
  float snowy=smoothstep(.20,.79,rock.b)*smoothstep(.01,.14,rock.b-rock.r);
  vec3 bounce=snowy>0.?expose(8.*lights(vec2(p.x,.28),6.)):vec3(0.);
  rock*=mix(vec3(.62,.68,.79),vec3(1.,.96,.92),smoothstep(0.,.12,rock.r-rock.b));
  rock+=bounce*vec3(.18,.29,.22)*snowy;
  vec3 rgb=shore(base*(1.-land.a)+rock,p*plate);
  rgb*=1.-.16*smoothstep(.38,.73,length(p-.5));
  float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  color=vec4(rgb+(dither-.5)/255.,1.);
}`;
