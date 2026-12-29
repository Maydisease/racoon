// The sunset is a light source behind the rising vessel. Cloud colour is
// reconstructed from the sunlit and shaded brushwork of the cumulus cel.
// Keeping the occluders separate lets the edge of a cloud cut through it.
export const atmosphere = `
float sq(float x) { return x*x; }
vec2 opening() { return vec2(1225.-102.*raised-18.*surge,697.-99.*raised); }

vec3 sky(vec2 p, vec2 position, vec2 dx, vec2 dy) {
  vec3 blue = skyPlateAt(p,dx,dy).rgb;
  float altitude = 1.-smoothstep(390.,733.,p.y);
  vec2 sun = opening();
  vec2 r = p - sun;
  float radius = length(r);
  vec2 dir = r/max(1.,radius);
  // Sunbeams fan out from gaps between the approaching cloud banks.
  // Samples follow an arc on the unit circle, avoiding an angular seam.
  vec3 mist = noise4(dir*12.+vec2(.077*t,.0)).xyz;
  vec2 lace = noise4(dir*52.-vec2(0.,.115*t)).zw;
  float shafts = smoothstep(-.25,.34,mist.y+.54*mist.x+.37*lace.x)
    * (.7+.48*lace.y+.37*mist.z) * smoothstep(45.,380.,radius);
  float spread = exp(-sq(r.x/815.)-sq(r.y/396.));
  float hot = exp(-radius*.0061);
  float low = exp(-sq((p.y-699.)/141.));
  float high = smoothstep(90.,723.,p.y);
  float edge = smoothstep(-.9,.8,dir.x+.55*dir.y);
  float dusk = sunset * (1.-.34*edge);
  // The sky goes indigo first, then the horizon opens up from the right.
  vec3 highSky = mix(vec3(.048,.097,.304),vec3(.22,.281,.634),high);
  vec3 horizon = mix(highSky, vec3(.928,.301,.251),.82*low);
  horizon += vec3(.37,.104,.104)*spread + (.23+.77*high)*(blue-blue.bgr*.33)*.23;
  horizon += vec3(.694,.253,.032)*(hot+.39*spread*shafts);
  horizon += vec3(.391,.253,-.132)*exp(-sq(radius/204.));
  vec3 col = mix(blue,horizon,dusk);
  col *= 1.-charge*vec3(.27,.32,.194);
  vec2 outer = local(position,rearPose);
  vec4 arc = backAt(outer,dx,dy);
  arc.rgb *= mix(vec3(1.),vec3(.932,.668,.865),dusk);
  col = over(col,arc);

  // The high head of the cloud is sheared by the wind before the underside.
  // Low stratus, just above the city, drags behind the higher cumulus.
  float gale = smoothstep(7.74,13.2,beat)*(1.-smoothstep(17.7,33.,beat));
  vec2 shift = vec2(22.*sin(t*.102)+53.*gale, 3.1*sin(t*.154)+6.*gale)
    * (.12 + altitude*.88);
  vec2 curl = noise4(p*.007+vec2(.084*t,.0)).xz;
  vec2 folds = noise4(p*.021+vec2(.163*t,.0)+curl*.48).xz;
  shift += (1.65*curl + folds*.74)*(.44+altitude+surge*1.5);
  shift.x *= smoothstep(0.,126.,min(p.x,size.x-p.x));
  shift.y *= smoothstep(0.,67.,min(p.y,740.-p.y));
  vec2 here = p+shift;
  vec4 cloud = middleAt(here,dx,dy);
  if(cloud.a>.002 && dusk>0.) {
    float l = dot(cloud.rgb,vec3(.56,.35,.09))/cloud.a;
    float facing = smoothstep(.57,.947,l);
    vec3 b = mix(vec3(.082,.059,.213),vec3(.464,.265,.507),smoothstep(.34,.729,l));
    b = mix(b,vec3(.995,.488,.304),facing);
    b += (l-.57)*vec3(.2,.24,.41);
    b += (cloud.rgb/cloud.a-vec3(l))*vec3(.14,.12,.21);
    // Light penetrates further into the edge pointed at the opening. Sample
    // both a pen-width and a broad brush-width along the incident ray.
    float close = middleAt(here-dir*2.7,dx,dy).a;
    float far = middleAt(here-dir*(13.+7.*curl.x),dx*2.,dy*2.).a;
    float silver = (1.-close)*.67 + (1.-far)*.34;
    b += vec3(.656,.377,.112)*silver*(.47+spread);
    b += vec3(.234,.074,.027)*spread*(.2+.8*facing+.48*shafts);
    b += vec3(.27,.124,.042)*low;
    cloud.rgb = mix(cloud.rgb,b*cloud.a,dusk);
  }
  cloud.rgb *= 1.-charge*vec3(.27,.315,.225);
  col = over(col,cloud);
  // Low, intensely bright disc, crossed by opaque strata of the painted
  // cloud. Scattered light projects over the cloud, unlike the disc itself.
  float rim = 1.-smoothstep(46.,47.4,radius);
  col = mix(col,vec3(1.2,1.06,.886),rim*sunset*(1.-cloud.a));
  col += vec3(.801,.237,.032)*hot*(.61+.57*shafts)*sunset;
  col += vec3(.574,.367,.286)*exp(-radius*.022)*sunset;
  col += vec3(.56,.2,.103)*blaze*(exp(-abs(r.y)*.021)+hot*.7);
  col += vec3(.407,.119,.038)*surge*spread*(.3+shafts);
  vec4 city = frontAt(p,dx,dy);
  city.rgb *= mix(vec3(1.),vec3(.8,.424,.623),sunset);
  city.rgb += vec3(.707,.222,.055)*(hot+.16*low)*city.a*sunset;
  col = over(col,city);
  vec2 jet = (p - vec2(1106.,42.))*vec2(.45,1.);
  return col+vec3(.22,.19,.14)*exp(-dot(jet,jet))*(.46+.46*cos(t*1.73));
}

vec4 iron(vec2 position, vec2 p) {
  vec2 hull = local(position,farPose);
  vec4 steel = subjectAt(hull);
  vec2 r = p-opening();
  // Dark silhouette against the open sky, with a hot contact rim along
  // the plates facing the water and a little secondary light from below.
  float glow = exp(-length(r)*.0036);
  vec2 neighbour = hull+vec2(-2.3,3.8);
  float lip = 1.-subjectAt(neighbour).a;
  steel.rgb *= 1.-sunset*vec3(.132,.377,.245)-charge*vec3(.17,.14,.092);
  steel.rgb += vec3(.677,.24,.048)*glow*sunset*steel.a*(.589+lip*1.72);
  steel.rgb += vec3(.863,.332,.111)*blaze*steel.a*(lip+.29)*smoothstep(400.,727.,p.y);
  return steel;
}

vec4 coast(vec2 position,vec2 p) {
  vec2 shore = local(position,nearPose);
  vec4 stone = foregroundAt(shore);
  // A low sun picks out the right edge of the breakwater and the wires.
  float rim = 1.-foregroundAt(shore+vec2(2.28,-1.19)).a;
  float value = max(0.,stone.r-stone.b*.4);
  stone.rgb *= 1.-sunset*vec3(.26,.53,.372)-charge*.18;
  stone.rgb += vec3(.78,.284,.068)*sunset*(.59*value + rim*.726*stone.a);
  return stone;
}
`;
