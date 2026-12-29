export const ocean = `
// A long pressure wave followed by shorter, less coherent breakers. Each
// front has a dark lip, an outward falling face and a patchy wake trailing
// behind it. d is the signed distance to a crest measured on the sea plane.
vec3 breaker(vec3 water, float d, float strength, float grain, float spray, float swell,
             float f, float sunPath) {
  float r = (d + spray*11. + grain*4.) / (9.+14.*f);
  float trough = exp(-sq((r-1.16)*.84));
  float backwash = exp(-sq((r+1.97)*.46));
  float wall = smoothstep(-2.9,-.53,r)* (1.-smoothstep(.11,1.52,r));
  float ridge = exp(-sq(r*1.21))*(.48+.47*swell+.26*spray);
  float broken = .48*grain+.23*spray+.46*swell;
  float spindrift = smoothstep(.192,.443,broken+ridge+.13*wall+.098*backwash);
  vec3 curl = mix(vec3(.259,.027,.146),vec3(.948,.156,.09),.48+.36*swell-.36*r);
  vec3 foam = mix(vec3(.765,.534,.647),vec3(1.,.967,.835),.37+.58*ridge+.32*sunPath);
  water *= 1.-.43*trough*strength;
  water = mix(water,curl,wall*strength*.8);
  water += vec3(.586,.207,.047)*strength*(exp(-sq(r+1.04))*(.42+spray)+.21*backwash);
  water = mix(water,foam,strength*(.58*wall+.593*backwash+.14*trough)*spindrift);
  return water+strength*vec3(.49,.34,.216)*smoothstep(.03,.78,ridge+broken)*exp(-sq(r));
}

vec3 wash(vec3 water, vec2 p, float f, float slope, vec4 current, vec4 ripple,
          vec4 chop, vec4 facets, float sunPath) {
  // Perspective foreshortens depth but a crest expands rapidly in x as it
  // approaches the shore. The first crest hits the sea wall at ~10.4s.
  float h = p.y-762.;
  vec2 q = vec2(p.x-1259.,h*5.36)/(1.+.00158*h);
  float r = length(q);
  float age = beat>23. ? beat-27.78 : beat-6.93;
  float lift = smoothstep(0.,.45,age)*(1.-smoothstep(5.81,8.39,age));
  float force = (beat>23. ? .42*landing : 1.)*lift;
  float pressure = exp(-sq(r/209.))*(.72*charge+.54*surge+.35*landing);
  water *= 1.-pressure*vec3(.542,.728,.518);
  float glint = exp(-sq((r-129.-53.*charge)/54.));
  water += vec3(.77,.332,.173)*glint*(.6+ripple.x+current.x)*(.83*charge+.57*landing);
  if (force<=.001) return water;
  vec4 spray = noise4(vec2(q.x*.016,q.y*.03-t*1.66));
  vec4 foam = noise4(vec2(q.x*.066,(q.y-202.*age)*.077)+spray.xy*.54);
  float scallop = current.g*16.+ripple.r*8.+spray.r*23.+chop.y*2.5;
  float grain = foam.y+spray.x*.76+facets.y*.72+chop.b*.72;
  float fall = foam.x + .72*current.z+.36*chop.w+.59*ripple.x;
  vec2 direction = q / max(r,1.);
  vec4 uneven = noise4(direction*7.+.058*t);
  float ebb = noise4(q*.008+vec2(.076*t,-.43*age)).r;
  float distance = r*(1.+.026*uneven.x-.049*direction.x)+scallop+ebb*41.
                 +sin(.034*q.x+1.87*t)*6.6;
  float broken = clamp(.733+.54*uneven.y+.42*ebb+.54*foam.g,.05,1.);
  float deep = smoothstep(740.,749.,p.y);
  float steep = .76+.24*smoothstep(48.,211.,r);
  float crest = distance-(age*259.+39.);
  float second = distance-((age-.853)*251.+22.);
  float third = distance-((age-1.82)*219.+38.);
  water = breaker(water,crest,deep*force*steep*broken,grain,fall,spray.z,f,sunPath);
  if(age>.67) water = breaker(water,second,deep*force*.887*broken*smoothstep(.67,1.06,age),grain,fall,spray.w,f,sunPath);
  if(age>1.51) water = breaker(water,third,deep*force*.749*broken*smoothstep(1.51,2.08,age),grain,fall,spray.x,f,sunPath);
  // As the ship clears the water, fresh whitecaps form inside the expanding
  // wake. Their wavelengths shorten towards the source of the disturbance.
  float hub = smoothstep(-5.,98.,-crest)*(1.-smoothstep(87.,556.+121.*surge,r));
  float phase = distance*.074-age*12.36 + slope*2.17;
  float spume = smoothstep(.265,.62,.42*grain+.6*fall+.35*sin(phase)+.22*spray.y);
  float energy = hub*(.73+.26*surge)*deep*force;
  water = mix(water,vec3(1.02,.789,.647),spume*energy);
  water += vec3(.171,.157,.165)*energy*(.61+spray.w);
  return water;
}

// Drive spray climbs in two uneven fans behind the hull. Moving up the fan
// widens its span. Three frequencies of turbulence leave torn white edges
// and warm deep folds, instead of a soft particle cloud.
vec3 sprayFans(vec3 col, vec2 p) {
  float splash = smoothstep(6.86,8.86,beat)*(1.-smoothstep(10.,14.77,beat));
  float energy = splash+.35*landing;
  if(energy<=.001 || p.x<616. || p.y<472. || p.y>802.) return col;
  float tx = p.x-1254.-(tipX-1257.)*.38;
  float side = smoothstep(-42.,37.,tx)*2.-1.;
  float distance = abs(tx);
  float h = 771.-p.y;
  float age = beat<24. ? beat-6.84 : beat-26.;
  float drift = age*21. + 45.*energy;
  float z = distance-drift;
  float column = exp(-sq((distance-50.-drift)/91.));
  float shear = exp(-sq((distance-155.-drift)/156.));
  // Sheets peel away from the centre, then break into drops at the apex.
  vec2 uv = vec2(tx-side*h*(.34+.18*side),h);
  vec4 big = noise4(uv*vec2(.022,.024)+vec2(-side*age*.85,-age*1.42));
  vec4 roll = noise4(uv*vec2(.065,.059)+vec2(-side*age*2.,-age*2.7)+big.zw*1.34);
  vec4 dry = noise4(uv*vec2(.24,.33)+vec2(side*age*2.26,-age*5.)+roll.zw*.6);
  float comb = noise4(vec2((uv.x-4.*big.y)*.47,(uv.y-t*97.)*.06)).x;
  float turbulence = big.x*.48+big.z*.24+roll.x*.32+roll.w*.22+dry.x*.28+comb*.1;
  float fan = column*(1.-smoothstep(0.,105.,-z)) + shear*.49;
  float peaks = .76+.28*sin(.033*tx+age*1.84)+.12*cos(.073*tx-age*2.13)+.15*big.x;
  float head = (112.*fan*peaks+39.*exp(-sq(tx/307.)))*energy;
  float depth = (head-h)/max(14.,head) + turbulence;
  float foot = smoothstep(-19.,2.,h+3.5*roll.z+7.*big.z+6.*dry.y);
  float silhouette = smoothstep(-.18,.02,depth)*foot;
  float flakes = smoothstep(.38,.52,turbulence+.17*comb)*smoothstep(-.84,-.14,depth);
  float paint = clamp(silhouette + flakes,0.,1.)*smoothstep(2.,21.,head);
  float catches = smoothstep(.18,.56,.49-depth*.37+roll.y*.37+big.y*.48+dry.y*.21);
  float sun = exp(-sq((p.x-opening().x)/134.));
  vec3 shadow = mix(vec3(.375,.243,.485),vec3(1.,.519,.254),sun);
  vec3 pink = mix(vec3(.97,.589,.547),vec3(1.14,.956,.627),sun);
  vec3 white = mix(pink,vec3(1.096,1.028,.949),catches);
  vec3 spray = mix(shadow,white,.37+.58*catches+.134*dry.x);
  float mist = energy*exp(-sq((h-.35*head)/max(1.,head)))*clamp(.67+big.z+.31*roll.y,0.,1.);
  col = mix(col,pink,mist*foot*.37);
  return mix(col,spray,paint*clamp(.88+energy*.28,0.,1.));
}

vec3 sea(vec2 p, vec2 position, vec2 dx, vec2 dy) {
  // Perspective compresses both amplitude and wavelength at the horizon.
  float depth = clamp((p.y - 740.) / 252., 0., 1.);
  float f = sqrt(depth);
  vec2 water = vec2(p.x, 440. * f);
  vec4 current = noise4(vec2(water.x*.009+t*.13,water.y*.06-t*.33));
  vec4 ripple = noise4(vec2(water.x*.037+t*.26,water.y*.43-t*.65));
  float slope = dot(current.xy,vec2(.67,.34)) + dot(ripple.xy,vec2(.28,.15));
  vec2 flow = vec2(slope*(6.+16.*f), (current.z + ripple.w * .37) * 1.95) * f;
  // Neighbouring pixels on either side of the waterline take different
  // shader branches. Implicit LOD there can sample black transparent sky.
  vec3 col = frontAt(p+flow,dx,dy).rgb;
  // Cold troughs cut into the red layer below the small specular faces.
  // A fine capillary wave crosses the longer swell at a slight angle.
  vec4 chop = noise4(vec2((p.x + 2.*slope)*.42, water.y*1.16-t*.45));
  float stroke = dot(chop.xy,vec2(.62,.38)) + .4*ripple.w;
  col += vec3(.23,.085,.077)*stroke;
  col -= vec3(.065,.037,.029) * smoothstep(.02,.36,depth);

  // Each wave facet reflects a different part of the actual moving hull.
  // Lift and roll shift the reflection as well as the thin red sun-path.
  vec2 mirror = vec2(position.x + (31.+46.*f)*slope + 37.*ripple.x,
      733. - 375.*depth + 35.*current.y + 68.*ripple.w);
  vec2 hull = local(mirror,farPose);
  vec4 steel = subjectAt(hull,dx*3.,dy*5.);
  float cover = smoothstep(.005,.108,depth)*(.68+.19*current.z+.36*ripple.y);
  col *= 1.-steel.a*cover*.91;
  col += steel.rgb*vec3(.32,.14,.39)*cover + vec3(.023,.013,.084)*steel.a*cover;

  // The reflected beam is broken by bright transverse wave faces.
  float path = (p.x - 996. - 28.*current.g) / (235. - 86.*depth);
  float glare = exp(-path*path);
  float secondary = .35*exp(-.000024*pow(abs(p.x-627.),2.));
  float horizon = exp(-depth * 28.);
  float light = (glare + secondary) * (.86 + horizon*.24);
  float beam = steel.a*cover;
  col += vec3(.13,.036,.034) * beam * (.65 + ripple.z) * smoothstep(.01,.1,depth);
  col += vec3(.075,.054,.037) * light * (.38 + current.y + .47*ripple.y);
  col += horizon * vec3(.075,.055,.04);

  // Small facets in the solar path turn towards and away from the viewer.
  // Their normals are advected by the same two wave bands as the reflection.
  vec2 q = p+flow+vec2(t*.66, .53*sin(t*.68));
  vec4 facets = noise4(vec2(q.x*.24,q.y*.68));
  float flicker = noise4(vec2(q.x*.09 + t*.13, q.y*.87+t*.18)).r;
  float lines = noise4(vec2(q.x*.0038,water.y*.56 - t*.102)).z;
  float sparkle = facets.x*.65 + flicker*.41 + lines*.64 + ripple.z*.12 + current.w*.22 + .14*chop.w;
  float limit = .564 - .25*light - .126*horizon;
  float glint = smoothstep(limit-.058,limit+.089,sparkle);
  float afterglow = smoothstep(limit-.23,limit+.04,sparkle);
  col += vec3(.23,.135,.073)*afterglow;
  col = mix(col,vec3(1.,.96,.838),glint);

  // Short flat brush marks on the crests of a second, shallower swell.
  // Near the horizon several narrow rows catch the sun at once. The
  // reflected structure interrupts them further to the east.
  vec2 bank = vec2(q.x*.039,water.y*.51-t*.25);
  vec2 breaks = noise4(bank + current.zw*.31).xy;
  float crest = breaks.x*.73 + breaks.y*.34 + facets.z*.39 + chop.y*.25;
  float distant = 1. - smoothstep(.19,.38,depth);
  float exposure = smoothstep(.01,.055,depth) * distant * light;
  float gleam = smoothstep(.38-.245*exposure,.53-.31*exposure,crest);
  float trough = smoothstep(.15,.48,-crest);
  col *= 1. - (.08 + .21*distant)*trough;
  col = mix(col,vec3(1.,.907,.81),gleam * min(1.,.24+.54*light+.37*exposure));
  // Sunlit facets gather in nearly horizontal strings. Their gaps travel
  // with the ripples. Perspective makes the rows open up nearer the shore.
  float wave = water.y*.173 - t*.22;
  vec2 swell = noise4(vec2(p.x*.006-t*.043, wave*.114)).xy;
  float edge = fract((wave + .18*sin(p.x*.018 - t*.37) + 2.2*swell.x
                       + .54*current.x + 1.43*sin(wave*.37))/6.2831853 + .28);
  float row = 1.-smoothstep(.014,.064,abs(edge-.5));
  float fleck = smoothstep(-.082,.14,facets.y + .43*chop.w + .36*ripple.w + .72*swell.y);
  float striae = row * fleck * min(1.,.14 + 1.12*light) * smoothstep(.11,.31,depth);
  col = mix(col,vec3(1.,.95,.886),striae);
  col += vec3(.07,.022,.018)*distant*(1.-horizon)*smoothstep(.02,.17,depth);
  // The bright column under the opening breaks into increasingly large
  // facets towards the foot of the frame. White crests cut across the gold.
  float offset = p.x-opening().x+(.32*slope+.47*ripple.g)*(59.+173.*f);
  float sunPath = exp(-sq(offset/(156.-49.*f)));
  float halo = exp(-sq(offset/(384.+17.*f)));
  float width = smoothstep(-.36+.34*f,.38,stroke+.37*lines+.68*current.z+.54*ripple.x);
  float hit = smoothstep(.04,.37,sparkle+.28*sunPath-.108*f);
  vec3 shadow = mix(col*vec3(.684,.357,.736)+vec3(.024,.015,.092),col,.21*light);
  col = mix(col,shadow,sunset);
  col += vec3(.46,.082,.019)*sunset*halo*(.33+.45*width+.18*horizon);
  col += vec3(.721,.331,.021)*sunset*sunPath*(.26+.66*width+.35*hit);
  col = mix(col,vec3(1.04,.934,.642),min(1.,sunset*hit*(1.07*sunPath+.19*halo)));
  col += vec3(.652,.338,.126)*sunset*halo*horizon;
  col += vec3(.37,.137,.068)*(blaze+.27*surge)*halo*(.74+facets.y);
  col = wash(col,p,f,slope,current,ripple,chop,facets,sunPath);
  col = mix(vec3(1.,.833,.758),col,smoothstep(.0,1.36,p.y-740.));
  return col;
}

`;
