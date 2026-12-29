// Each sheet is parameterised along the auroral oval and along the local
// magnetic field. Its projection may have many values of altitude at one x.
export const curtainVertex = `#version 300 es
precision highp float;
uniform float time;
uniform float aspect;
out vec4 ray;
out float layer;

float bell(float x) { return exp(-x*x); }


// A local turn in the oval can open up, fold back on itself, or unwind.
// The turn propagates much more slowly than an excitation travelling along it.
vec2 turn(float p, float angle, vec2 size) {
  return vec2(-sin(p*2.58+angle),cos(p*2.58+angle))*size*bell(p);
}
void main(){
  float t = time;
  float u = float(gl_VertexID/2)/1280.0*1.50-.25;
  float h = (gl_VertexID%2 == 0) ? -.15 : 1.48;
  float a = float(gl_InstanceID);

  float l = .347+.142*sin(.253*t-.54)+.026*sin(.59*t);
  float r = .782+.092*sin(.217*t+1.59);
  float twist = .5+.30*cos(.61*t+.24)+.20*sin(.95*t+.29);
  float surge = .5+.29*sin(.49*t-.7)+.21*sin(.87*t-1.25);
  float centre = .532+.112*sin(.21*t+.25);
  float y = .453-.212*bell((u-centre)/.324)+.124*sin(5.1*u-.226*t-.86)
          +.035*sin(12.*u+.3*t+.4)+.029*cos(7.*u-.31*t+1.4);
  vec2 p = vec2(u,y);
  float phase = .46*sin(.41*t-.4);
  p += turn((u-l)/.124,phase,vec2(.042+.067*twist,.072+.071*twist));
  p += turn((u-r)/.118,1.15*sin(.36*t+.6),vec2(.009+.077*surge,.029+.079*surge));
  // Smaller, short-lived kinks riding on the leading edge.
  p.y += .012*sin(31.*u+.56*t)+.008*sin(52.*u-.84*t)+.003*sin(103.*u+.67*t);
  p += turn((u-.085-.055*sin(.52*t))/.057,.81*sin(t),vec2(.011,.027));
  p += turn((u-.43-.05*cos(.32*t))/.046,.6*sin(.7*t),vec2(.005,.018));

  // Fine irregularities travel with the fold rather than undulating in lockstep.
  p.y+= .004*cos(94.*u+1.06*t+2.9*sin(13.*u+.72*t))+.0019*sin(191.*u-.63*t);
  float power = 1.;
  if (gl_InstanceID == 1) {
    // A filament peels away from the main arc, leaving a temporary dark lane.
    float split = .5+.5*sin(.55*t+2.1*sin(.23*t));
    p.y = mix(p.y,y,.44)+.014+(.106+.051*sin(12.*u-t*.38))*split;
    p.x = mix(p.x,u,.42)+.032*sin(11.*u+.42*t);
    power = (.09+.40*split)*(.11+.89*bell((u-l-.095)/.166));
  }
  if (gl_InstanceID == 2) {
    p = vec2(u,.556-.119*sin(u*5.65+.26*t+.24)-.055*cos(11.*u-.13*t));
    p += turn((u-r+.067)/.118,.77*cos(t*.53),vec2(.078,.066));
    power = (.13+.54*surge)*(.15+.85*bell((u-.83)/.24));
  }
  if (gl_InstanceID == 3) {
    p = vec2(u,.12+.108*cos(u*6.1+.253*t)+.046*sin(15.*u-.53*t));
    p += turn((u-.67-.12*sin(.36*t))/.165,1.2,vec2(.13,.096));
    power = .11+.081*sin(.42*t+.5);
  }
  // Two asymmetric activation fronts and a slower, lingering afterglow.
  float f = sin(.483*t-.81+.32*sin(.81*t));
  float front = .323+.207*f;
  float fire = bell((u-front)/(.062+.022*cos(.64*t))) * (.63+.37*sin(.68*t+.31));
  fire += .79*bell((u-.748-.19*cos(.54*t+.95))/.096)*surge;
  fire += .42*bell((u-l)/.11)*(.5+.5*sin(1.77*t-.88));
  float swell = .75+.24*sin(13.*u-.91*t)+.19*cos(24.*u+.47*t+1.7*a);
  float gap = 1.-.74*bell((u-.6-.11*sin(.49*t))/.103);
  float handover = .5+.5*sin(.46*t-.72+.38*sin(.69*t));
  float weight = mix(1.16-handover*.70,.30+handover*.99,smoothstep(.41,.75,u));
  power *= (.56+.54*swell+1.12*fire)*gap*weight;
  // Perspective projection: the apparent height of an emitting layer varies
  // with distance and all its rays point to the same off-frame magnetic zenith.
  float height = max(.145,.72-p.y);
  float dy = h*height;
  float focal = clamp(aspect/1.6,.78,1.50);
  vec2 pos = p+vec2((.55-p.x)*dy/(1.38*focal+p.y),-dy);
  gl_Position = vec4(pos*vec2(2.,2./.75)-1.,0.,1.);
  ray = vec4(u,h,power,fire);
  layer = a;
}`;

export const curtainFragment = `#version 300 es
precision highp float;
uniform sampler2D grains;
uniform float time;
in vec4 ray;
in float layer;
out vec4 light;

float bell(float x) { return exp(-x*x); }
void main() {
  float t = time;
  float u = ray.x+layer*.391;
  float z = ray.y;
  float fire = ray.w;
  // Advect the *coordinates*, not the entire sky. Sampling a wrapping mipmapped
  // stochastic field keeps the same thin rays coherent as a fold turns edge-on.
  float q = u+.011*sin(18.*u-.92*t)+.006*sin(38.*u+.68*t);
  float packet = texture(grains,vec2(q*.036-.00074*t,t*.0011)).r;
  float ribbon = texture(grains,vec2(q*.105+.002*t,t*.0022)).g;
  float lane = q+.007*packet+.0015*ribbon+.0018*z*sin(t+32.*u)+.002*z*z*ribbon;
  float vein = texture(grains,vec2(lane*.34-.0046*t,t*.0035)).b;
  float silk = texture(grains,vec2(lane*1.37-.015*t,t*.0053)).a;
  float hair = texture(grains,vec2(lane*3.48-.038*t,t*.0071)).g;
  float fine = .54*vein+.28*silk+.18*hair;
  float cloud = .58*packet+.42*ribbon;
  float flicker = .74+.26*cos(37.*u-1.4*t+5.*packet);
  float holes = smoothstep(.14,.64,cloud);
  float activity = (.15+1.18*holes)*(.51+.49*flicker);
  float grain = .17+2.4*fine*fine+.47*silk+.42*hair*hair;
  float threads = smoothstep(.64,.94,.67*silk+.33*hair);
  grain += threads*(.48+.62*fire);
  float extent = .13+.17*cloud+.12*vein+.12*fire+.085*threads;
  // Abrupt, uneven lower limit, with a much longer soft upper envelope.
  float h = z+.026*(packet-.5)+.010*(ribbon-.5)+.003*(vein-.5);
  float rise = smoothstep(-.031,.039,h);
  float altitude = max(h,0.)/extent;
  // Part of the excitation runs up the field, then subsides independently.
  float flash = bell((h-.19-.13*sin(44.*u-3.5*t+packet))/ .18);
  grain *= 1.+.45*flash*fire;
  float plume = exp(-altitude*1.57)*rise;
  float core = bell((h-.032)/.054);
  float glow = (.57*plume+.36*core)*mix(1.,grain,smoothstep(-.025,.17,h));
  float cold = .5+.5*sin(9.*u+.34*t+2.*cloud);
  vec3 green = mix(vec3(.136,1.,.295),vec3(.049,1.,.605),cold);
  vec3 teal = vec3(.026,.43,.52);
  vec3 emission = mix(green,teal,smoothstep(.07,.48,h))*glow;
  // Slow, higher-altitude oxygen red and the occasional pink lower fringe.
  float high = .24+.76*bell((ray.x-.80-.10*sin(.23*t))/.22);
  emission += vec3(.42,.066,.49)*high*bell((h-.42)/.34)*(.18+.29*fine);
  emission += vec3(1.,.083,.32)*bell((h+.016)/.026)*(.026+.47*fire)*(.3+.7*ribbon);
  emission *= ray.z*activity*(1.-smoothstep(.98,1.46,z));
  // When the sightline grazes a fold the two extra projections taper out
  // over its apparent thickness, instead of appearing as a hard vertical cut.
  float stretch = abs(dFdx(ray.x))*1920.;
  emission *= mix(1.,.065,smoothstep(1.42,3.64,stretch));
  emission *= smoothstep(-.147,-.059,z);
  light = vec4(emission*.20,0.);
}`;
