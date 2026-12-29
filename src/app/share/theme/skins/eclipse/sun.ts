/** The angular coordinate follows the solar limb. Clouds move behind the
 * moon, and the gas above the photosphere shears much faster than its roots. */
export const sun = `
vec3 inShadow(vec3 c, float shadow) {
  vec3 ash = c * vec3(.24,.285,.49) + vec3(.009,.007,.026);
  ash += vec3(.138,.009,.014)*c.r*c.r*c.r;
  return mix(c, ash, shadow);
}

vec3 heavens(vec2 p, float shade) {
  float bank = 1.-smoothstep(326.,640.,p.y);
  float edge = smoothstep(0.,96.,min(min(p.x,size.x-p.x),p.y));
  vec2 updraft = noise4(p*.006 + vec2(t*.083,t*.036)).xy;
  vec2 curl = noise4(p*.022 + updraft*.72 + vec2(t*.135,-t*.087)).xy;
  float drift = 29.*sin(t*.124) + 27.*sunless + 35.*morning;
  vec2 gust = vec2(drift + 3.6*wind, 9.*sin(t*.238) - 13.*closeIn);
  vec2 shift = (gust + 13.1*updraft + 4.2*curl) * edge * bank;
  vec3 sky = skyPlateAt(p+shift).rgb;
  sky *= vec3(1.09,1.11,1.12) + (.127*updraft.x + .06*curl.x)*bank;
  sky = inShadow(sky,shade);
  sky += vec3(.09,.254,.057) * morning * (sky.r*sky.r + .12);
  float glimmer = smoothstep(.32,1.,sky.r);
  sky += vec3(1.,.26,.08)*glimmer*glimmer*crown*.23;
  return sky;
}

vec3 blackSun(vec2 p, vec3 sky) {
  vec2 origin = vec2(366.8 + 10.*closeIn,208.5 + 17.*sunless - 5.*morning);
  float zoom = 1. + sunless*.15 + .038*crown - .038*morning;
  vec2 q = (p-origin) / zoom;
  float r = length(q);
  vec2 normal = q / max(1.,r);
  vec2 tangent = vec2(-normal.y, normal.x);
  // Only one limb is visible as the last crescent closes. On re-emergence
  // the opposite limb breaks first. The two phases meet inside totality.
  vec2 axis = normalize(vec2(.91 - morning*1.49, .28 + morning*.56));
  float lift = 1. - sunless;
  float exposure = lift*(.135 + .865*morning);
  vec2 light = 117.8*axis;
  vec2 beacon = q-light;
  float lateral = dot(normal,axis);
  float outward = smoothstep(117.,143.,r);
  if (r < 440.) {
    float latitude = dot(normal,vec2(.572,.82));
    float roll = sin(10.*latitude - r*.046 + t*1.34);
    float twist = cos(dot(normal,vec2(18.,-13.)) + .027*r - t*.76);
    vec2 flame = noise4(q*.11 - normal*t*.86).zw;
    float flux = noise4(normal*8.3 + vec2(t*.102,-.07*t)).r;
    float rip = noise4(normal*26. + vec2(t*.143,t*.27) - normal*r*.009).x;
    float run = (r-118.)*(.14*sunless-.36*crown-.19*morning - .124*roll - .077*flux);
    vec2 field = tangent*(roll*4.7 + twist*2.87 + flame.x*1.35 + run*.17)
               + normal*(flame.y*1.1 + sin(t*1.15 - r*.04)*4.7 + run);
    vec2 source = q + field * outward;
    vec4 corona = backAt(source+vec2(366.8,208.5),0.);
    corona *= 1.-smoothstep(318.,433.,r);
    float shell = smoothstep(117.,130.,r) * (1.-smoothstep(162.,309.,r));
    float strand = smoothstep(.06,.35,corona.g);
    float wave = .5 + .5*cos(.135*r - t*3.42 + 7.*flux);
    corona.rgb *= 1. + (.28*roll + .18*twist + .13*flame.y + .38*flux)*shell;
    corona.rgb += vec3(.54,.205,.085)*strand*wave*wave*shell;
    corona.rgb *= mix(vec3(1.),vec3(.65,.49,.62),sunless);
    corona.rgb += vec3(.09,.3,.18)*morning*corona.r*corona.r;
    corona.rgb *= 1. + crown * (.35 + shell*.82);
    sky = over(sky,corona);

    // Gas heated by the emerging edge runs out along the curved filaments,
    // with darker knots between them and a thin white layer at the base.
    float h = max(0.,r - 117.8);
    float lengthScale = (17.+crown*52.+morning*27.) * (1.28+flux+1.08*rip);
    float jet = exp(-h/max(2.,lengthScale)) * smoothstep(-.03,.48,rip + flame.y*.26);
    vec3 gold = mix(vec3(1.,.163,.035),vec3(1.,.558,.142),morning);
    sky += gold * jet * smoothstep(117.,125.,r) * (.28+.84*crown) * (1.-smoothstep(305.,431.,r));

    // The dark face occludes both the turbulent edge and the true sun.
    float occ = length(q + axis*(18.*exposure));
    float crescent = (1.-smoothstep(117.6,119.2,r)) * smoothstep(116.2,118.4,occ);
    sky = mix(sky,vec3(1.14,1.03,.827),crescent);
    float rim = exp(-abs(occ-117.)*.26) * (1.-smoothstep(117.,121.,r));
    sky += gold*rim*exposure*1.37;
    sky += vec3(.32,.045,.014)*exp(-abs(r-117.8)*.73)*sunless;
  }

  // Thin veil of dust diffracting the uncovered limb. The rays are fixed
  // in angular space and are occluded by actual masonry further downstage.
  float glint = exposure + .72*crown;
  float d = length(beacon);
  sky += vec3(1.,.715,.298)*exp(-d*.067)*glint*1.63;
  float beam = exp(-d*.009)*smoothstep(-.33,.95,lateral)*smoothstep(76.,124.,r);
  sky += vec3(1.,.394,.078) * (.56*beam*glint);
  vec2 ridgeline = normal*33. + .021*t;
  float ridges = noise4(ridgeline).x*.68 + noise4(ridgeline*5.91).z*.28;
  float fan = clamp(.35+ridges,0.,1.) * smoothstep(.5,.98,lateral);
  float air = exp(-max(0., r-152.)*.0028) * outward;
  sky += vec3(.8,.48,.144)*fan*air*glint;
  return sky;
}
`;
