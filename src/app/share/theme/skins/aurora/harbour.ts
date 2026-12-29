// All positions use the 1600 × 1000 coast artwork. The clock, noise and water
// normals belong to the fjord pass, so the shore never drifts from the scene.
export const harbour = `
const vec2 plate = vec2(1600.,1000.);
const vec2 tower = vec2(1287.,654.);
const vec3 gold = vec3(1.,.66,.28);
const vec3 ivory = vec3(1.,.825,.54);

float spot(vec2 p, vec2 size) {
  vec2 q=p/size;
  return exp(-dot(q,q));
}
float box(vec2 p, vec2 halfSize) {
  vec2 d=abs(p)-halfSize;
  return 1.-smoothstep(-.54,.54,max(d.x,d.y));
}

// One turn of the lens. Only the near pass sends a flash towards the viewer.
vec2 lens() {
  float a=time*.52-1.96;
  return vec2(sin(a),cos(a));
}
float flash(vec2 axis) {
  return pow(max(axis.y,0.),40.);
}
vec3 lighthouse(vec3 rgb, vec2 q, vec2 axis) {
  float front=flash(axis);
  // Replace the fixed horizontal glint on the plate with the moving Fresnel glint.
  if(abs(q.y)<1.6 && abs(q.x)<66. && abs(q.x)>12.) {
    vec3 behind=textureLod(coast,(tower+vec2(q.x,-2.))/plate,0.).rgb;
    rgb=mix(rgb,behind*vec3(.62,.68,.79),1.-smoothstep(.55,1.6,abs(q.y)));
  }
  // The beam foreshortens and dissolves in the mist as it turns end-on.
  vec2 dir=vec2(axis.x,.035+.175*axis.y);
  float range=dot(q,dir)/max(dot(dir,dir),.01);
  if(range>0. && range<480.) {
    float across=length(q-dir*range);
    float spread=2.4+.055*range;
    float cone=.48*bell(across/spread)+.35*bell(across/(spread*2.1))+.36*bell(across/(spread*.63));
    float mist=textureLod(grains,q*vec2(.000018,.000052)-vec2(time*.00018,0.),0.).b;
    float air=(1.-smoothstep(16.,470.,range))*smoothstep(0.,10.,range);
    air*=smoothstep(.09,.63,abs(axis.x))*(.72+.27*axis.y);
    rgb+=ivory*cone*air*(.27+.08*mist);
  }
  float r=length(q);
  float glint=bell(q.y/1.05)*bell(q.x/67.);
  rgb+=ivory*((.09+.66*front)*glint+(.12+.68*front)*exp(-r/20.));
  return rgb;
}

// The centres of the pairs of windows, in three runs along the two banks.
const vec2 homes[20]=vec2[](
  vec2(142.5,701.5),vec2(167.5,706.5),vec2(193.5,706.5),vec2(222.5,711.5),
  vec2(248.5,715.5),vec2(271.5,716.5),vec2(297.5,721.5),vec2(322.5,723.5),
  vec2(351.5,728.5),vec2(378.5,730.5),vec2(401.5,733.5),vec2(430.5,735.5),
  vec2(454.5,739.5),vec2(1103.5,736.5),vec2(1130.5,731.5),vec2(1156.5,730.5),
  vec2(1182.5,726.5),vec2(1338.5,701.5),vec2(1362.5,697.5),vec2(1391.5,693.5)
);
int house(float x) {
  if(x<800.) return int(clamp(round((x-142.)/26.1),0.,12.));
  if(x<1287.) return 13+int(clamp(round((x-1104.)/26.3),0.,3.));
  return 17+int(clamp(round((x-1337.)/26.4),0.,2.));
}

// Each room stays in one state for a while. A short shadow crosses the two
// panes in succession; the rest of the time the lamps burn steadily.
float room(float id, float pane, float x) {
  float seed=fract(id*.618034+.23);
  float cycle=31.+17.*seed;
  float t=mod(time+cycle*fract(id*.381966+.19),cycle);
  float off=smoothstep(1.,1.42,t)*(1.-smoothstep(6.+5.*seed,6.55+5.*seed,t));
  float lit=1.-off*mix(.27,.94,step(.4,fract(seed*4.7+pane*.53)));
  float shadow=bell((x-(t-17.)*6.8)/1.57);
  return lit*(.86+.26*fract(3.1*seed+.43*pane))*(1.-.81*shadow);
}
vec3 cottage(vec3 rgb, vec2 p) {
  int i=house(p.x);
  vec2 q=p-homes[i];
  if(abs(q.x)>12. || abs(q.y)>13.) return rgb;
  float light=mix(room(float(i),0.,q.x),room(float(i),1.,q.x),smoothstep(-2.,2.,q.x));
  float windowX=abs(q.x)-4.;
  float glass=box(vec2(windowX,q.y),vec2(1.6));
  float haze=spot(q,vec2(7.8,6.));
  float amber=smoothstep(-.09,.015,rgb.r-rgb.b);
  float shutter=1.-smoothstep(5.8,11.,length(q));
  rgb=mix(rgb,vec3(.055,.075,.145),amber*shutter*(1.-min(light,1.)));
  rgb+=gold*(.11*haze+.15*glass)*light;
  // A sliver of warm light falls past the sill onto the snow.
  rgb+=gold*.18*light*spot(vec2(windowX-.32*q.y,q.y-5.),vec2(3.6,1.75));
  return rgb;
}

// Warm streaks are broken up by the very same wave facets as the sky, and
// occluded by the premultiplied coast and foreground rocks in the final mix.
vec3 harbourReflection(vec2 p, vec3 n, vec2 axis) {
  float depth=max(0.,p.y-777.);
  float ripple=p.x+n.x*(7.+depth*.16);
  float facets=.065+smoothstep(.01,.59,.72*n.y+.45*n.z);
  float gleam=bell((ripple-tower.x)/(4.+depth*.13));
  float lamp=(.30+.98*flash(axis))*gleam*bell(depth/125.);
  float lamps=0.;
  if(depth<105. && (ripple<485. || ripple>1075.)) {
    int i=house(ripple);
    float x=ripple-homes[i].x;
    float light=.5*(room(float(i),0.,-4.)+room(float(i),1.,4.));
    lamps=.37*light*bell(x/(3.6+depth*.054))*bell(depth/47.);
  }
  return gold*facets*(lamp+lamps);
}

// A shared crosswind carries successive curls up and to the right. Noise
// travels with the heat, widening and thinning as the plume cools.
vec3 chimney(vec3 rgb, vec2 q, float seed) {
  if(q.x< -12. || q.x>54. || q.y>7. || q.y< -52.) return rgb;
  rgb=mix(rgb,vec3(.052,.084,.146),box(q-vec2(0.,2.5),vec2(1.52,3.)));
  rgb=mix(rgb,vec3(.30,.40,.52),box(q,vec2(2.1,.66)));
  float h=max(0.,-q.y);
  float age=h/(7.6+seed);
  float born=time-age;
  float drift=h*(.12+.007*h+.105*sin(.63*born)+.08*cos(1.51*born+seed*4.));
  float x=q.x-drift;
  vec2 flow=textureLod(grains,vec2(x*.13,age-time)*vec2(.004,.0028)+seed,0.).rg-.5;
  float w=1.22+h*.185;
  float curl=bell(x/w+flow.x*.84);
  float heat=.78+.22*sin(1.13*born+seed*5.);
  float smoke=curl*smoothstep(.2,2.4,h)*(1.-smoothstep(5.,32.+6.*seed,h))*heat*(.26+.19*flow.y);
  return mix(rgb,vec3(.66,.765,.85),smoke);
}

float stroke(vec2 p, vec2 a, vec2 b, float width) {
  vec2 v=b-a;
  float t=clamp(dot(p-a,v)/dot(v,v),0.,1.);
  return 1.-smoothstep(width-.43,width+.43,length(p-a-v*t));
}

vec3 doorway(vec3 rgb, vec2 q, float open, float height) {
  // One jamb stays fixed as the door swings. A wedge of light reaches
  // down the step, widening on the snow as the door opens.
  vec2 panel=q+vec2(0.,height*.5);
  float frame=box(panel,vec2(2.55,height*.5));
  float slit=box(panel-vec2(2.5*(1.-open),0.),vec2(2.5*open,height*.5));
  rgb=mix(rgb,mix(vec3(.064,.078,.14),ivory,slit*smoothstep(0.,.12,open)),frame);
  float spill=spot(q+vec2(q.y*.93,0.),vec2(3.5+.4*max(q.y,0.),6.));
  return rgb+gold*open*(.22*spot(q,vec2(10.))+.48*spill*smoothstep(-1.,.5,q.y));
}

// An occasional door opens on the opposite shore during the keeper's rounds.
vec3 porch(vec3 rgb, vec2 q, float t) {
  if(abs(q.x)>23. || abs(q.y)>19.) return rgb;
  float open=smoothstep(0.,.72,t)*(1.-smoothstep(2.8,3.7,t));
  rgb=doorway(rgb,q,open,7.9);
  float x=q.x-4.5*(t-1.68);
  float figure=stroke(vec2(x,q.y),vec2(0.,-1.),vec2(0.,-4.5),1.24);
  figure=max(figure,spot(vec2(x,q.y+6.22),vec2(1.,1.12)));
  return rgb*(1.-.79*figure*open*box(q+vec2(0.,4.),vec2(2.45,4.)));
}

// A short walk between the last cottage and the keeper's house. The lamp
// disappears behind the door, then comes back out after a stay indoors.
vec3 keeper(vec3 rgb, vec2 p) {
  float t=mod(time+1.75,46.);
  float back=step(25.,t);
  float walk=t-25.*back;
  float dir=1.-2.*back;
  float u=clamp((walk-.8)/10.6,0.,1.);
  float along=mix(u,1.-u,back);
  vec2 start=vec2(1194.,732.),end=vec2(1261.,725.);
  vec2 foot=mix(start,end,along);
  foot.y+=3.6*sin(3.14159*along);

  float enter=smoothstep(10.6,11.2,walk)*(1.-smoothstep(11.9,12.45,walk));
  float exitDoor=smoothstep(.03,.55,walk)*(1.-smoothstep(1.,1.54,walk));
  rgb=doorway(rgb,p-start,mix(exitDoor,enter,back),8.4);
  rgb=doorway(rgb,p-end,mix(enter,exitDoor,back),10.5);
  float visible=smoothstep(.53,.95,walk)*(1.-smoothstep(11.35,11.85,walk));
  if(visible<=0.) return rgb;

  // About ten strides in the snow. Feet alternate contact as the coat
  // bobs and the hand-held lantern follows with a smaller, delayed swing.
  float phase=u*62.832;
  float stride=sin(phase);
  float bob=.36*stride*stride;
  vec2 d=(p-foot)*vec2(dir,1.);
  vec2 lamp=vec2(3.55+.64*sin(phase-.7),-4.45+bob);
  vec3 scene=rgb+gold*(.22*spot(d-lamp,vec2(8.))+.4*spot(d-vec2(4.,.15),vec2(6.8,1.65)));
  scene*=1.-.51*spot(d+vec2(3.,0.),vec2(5.,.97));
  vec2 hip=vec2(0.,-3.7+bob);
  float leg1=stroke(d,hip,vec2(1.55*stride,-.44-.74*max(0.,cos(phase))),.59);
  float leg2=stroke(d,hip,vec2(-1.55*stride,-.44-.74*max(0.,-cos(phase))),.59);
  float coat=stroke(d,hip,hip+vec2(.36,-3.4),1.46);
  float hood=stroke(d,hip+vec2(.53,-5.15),hip+vec2(.53,-5.8),1.2);
  float arm=stroke(d,hip+vec2(.7,-3.),lamp-vec2(0.,1.38),.61);
  scene=mix(scene,vec3(.048,.068,.128),max(max(leg1,leg2),max(coat,max(hood,arm))));
  scene+=gold*.17*spot(d-vec2(1.6,-6.6),vec2(1.05,2.));
  scene+=gold*(.39*spot(d-lamp,vec2(2.6))+1.28*spot(d-lamp,vec2(1.,1.28)));
  return mix(rgb,scene,visible);
}

vec3 shore(vec3 rgb, vec2 p) {
  if(p.y<530. || p.y>790.) return rgb;
  if(p.x>790.) rgb=lighthouse(rgb,p-tower,lens());
  if(p.y<624. || p.y>764. || (p.x>490. && p.x<1080.)) return rgb;
  if(p.y>679.) rgb=cottage(rgb,p);
  rgb=chimney(rgb,p-vec2(201.,695.),1.4);
  rgb=chimney(rgb,p-vec2(305.,709.),.3);
  rgb=chimney(rgb,p-vec2(437.,724.),2.1);
  rgb=chimney(rgb,p-vec2(1164.,719.),1.);
  rgb=chimney(rgb,p-vec2(1403.,682.),2.6);
  rgb=porch(rgb,p-vec2(205.,712.),mod(time+26.,37.));
  rgb=porch(rgb,p-vec2(466.,744.),mod(time+29.,31.));
  if(p.x>1168. && p.x<1288. && p.y>695. && p.y<751.) rgb=keeper(rgb,p);
  return rgb;
}
`;
