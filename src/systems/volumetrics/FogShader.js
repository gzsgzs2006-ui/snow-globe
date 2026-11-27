import { groundMistDensityGLSL } from '../GroundMist.js';

// Linear-HDR single-scattering fog. RGB is accumulated in-scattered radiance;
// alpha stores remaining transmittance, so the compositor uses RGB + scene*A.
// The pass deliberately has no colour-space or tone-mapping shader chunks.
export const fullscreenVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const fogFragmentShader = /* glsl */ `
  precision highp sampler3D;
  uniform sampler2D uDepth, uHeight;
  uniform sampler3D uNoise;
  uniform mat4 uInvProjection, uCameraWorld;
  uniform vec3 uCameraPosition, uGlobeCenter, uBoundsMin, uBoundsMax;
  uniform float uGlobeRadius, uTime, uFrame, uDensity, uGroundDensity;
  uniform float uScattering, uAnisotropy, uWindSpeed, uMaxDistance;
  uniform float uGroundHeight, uWarp, uWeatherDisplacement;
  uniform vec2 uResolution, uIntroAir, uWeatherDensity;
  uniform int uSteps, uLightSteps;
  varying vec2 vUv;

  ${groundMistDensityGLSL}

  float n3(vec3 p) {
    // Quintic interpolation removes the lattice's derivative creases without
    // smoothing the entire cloud. One hardware fetch interpolates eight cells.
    vec3 f=fract(p);
    f=f*f*f*(f*(f*6.-15.)+10.);
    return texture(uNoise, (floor(p)+f+.5)/64.).r;
  }
  const mat3 octaveRotation=mat3(.00,.80,.60, -.80,.36,-.48, -.60,-.48,.64);
  float fbm(vec3 p) {
    vec3 q=octaveRotation*p*2.07+vec3(11.7,7.1,21.4);
    return .50*n3(p)+.33*n3(q)
      +.17*n3(octaveRotation*q*2.03+vec3(29.3,3.8,13.1));
  }
  float gaussian(vec3 p, vec3 centre, vec3 scale) {
    vec3 d=(p-centre)/scale;
    return exp(-dot(d,d));
  }
  float snowHeight(vec3 p) {
    vec2 uv=(p.xz+vec2(8.5,8.))/vec2(17.,13.4);
    // The height atlas covers the visible banks; outside it the field is
    // already nearly flat. Do not repeat the last edge into the far volume.
    vec2 inside=step(vec2(0.),uv)*step(uv,vec2(1.));
    return mix(-.105,texture2D(uHeight,clamp(uv,0.,1.)).r*1.4-.7,
      inside.x*inside.y);
  }
  float domainEdge(vec3 p) {
    vec3 d=min(p-uBoundsMin,uBoundsMax-p);
    return smoothstep(0.,1.35,d.x)*smoothstep(0.,.48,d.y)
      *smoothstep(0.,1.6,d.z);
  }
  // Broad shape and ground layers have independent envelopes and density
  // controls. They share wind/noise and merge in 3D, without planar fog cards.
  vec2 envelopes(vec3 p, float altitude) {
    // Unequal, overlapping world-space lobes, not a full-width height slab.
    // Shorter depth support preserves round billows instead of averaging a
    // long, stretched noise field into horizontal light/dark ribbons.
    float left=gaussian(p,vec3(-2.65,.32,.05),vec3(1.45,.54,1.20));
    float leftRear=gaussian(p,vec3(-3.46,.72,-1.85),vec3(1.36,.80,1.23));
    float right=gaussian(p,vec3(2.62,.40,-.12),vec3(1.40,.59,1.30));
    float rightRear=gaussian(p,vec3(3.85,.55,-2.03),vec3(1.62,.73,1.44));
    float rear=gaussian(p,vec3(-.40,.65,-5.60),vec3(3.30,1.02,1.75));
    // A broken lower veil threads between the front boughs and the far stand.
    // It stays low enough to leave visible gaps in the upper treeline.
    float groveLeft=gaussian(p,vec3(-6.0,.72,-7.05),vec3(2.38,.71,2.38));
    float groveRight=gaussian(p,vec3(6.2,.61,-7.72),vec3(2.62,.61,2.94));
    // Lower pockets on the far side of the reverse view pick up indirect
    // light. Leave the central foreground apron clear in the front portrait.
    float nearLeft=gaussian(p,vec3(-3.82,.24,2.58),vec3(1.65,.37,1.18));
    float nearRight=gaussian(p,vec3(3.25,.29,2.97),vec3(1.40,.45,1.22));
    float banks=(left+leftRear*.72+right*.88+rightRear*.65+rear*.19
                +groveLeft*.29+groveRight*.36
                +nearLeft*.40+nearRight*.34)*uWeatherDensity.x;
    float blowingSnow=smoothstep(1.12,2.42,uWeatherDensity.x);
    if(blowingSnow>.001){
      // Low, wide pockets of airborne powder build on the existing banks.
      // Leave a clear lane through the centre so the glass keeps its shape.
      float driftLeft=gaussian(p,vec3(-3.3,.78,-1.15),vec3(2.75,.79,1.8));
      float driftRight=gaussian(p,vec3(3.7,.90,-1.85),vec3(2.86,.91,2.04));
      banks+=blowingSnow*(.84*driftLeft+.74*driftRight);
    }
    if(uIntroAir.x>.001){
      float sweep=uIntroAir.y;
      float driftLeft=gaussian(p,vec3(-1.65-1.8*sweep,1.55-.67*sweep,-2.1),
        vec3(1.85,1.14,1.48));
      float driftRight=gaussian(p,vec3(1.45+2.0*sweep,1.24-.53*sweep,-2.60),
        vec3(1.54,.94,1.63));
      banks+=uIntroAir.x*(driftLeft+.83*driftRight);
    }
    float clearGlobe=smoothstep(uGlobeRadius+.015,uGlobeRadius+.30,
      length(p-uGlobeCenter));
    float clearBase=smoothstep(1.76,2.24,length(p.xz));
    float baseHeight=smoothstep(.94,1.32,p.y);
    float clearSolid=mix(clearBase,1.,baseHeight)*clearGlobe;
    float horizon=exp(-pow(max(altitude-.65,0.)*.62,2.));
    vec2 lowLeft=(p.xz-vec2(-3.15,-1.8))/vec2(3.5,3.8);
    vec2 lowRight=(p.xz-vec2(3.55,-1.1))/vec2(3.3,3.6);
    float ground=max(exp(-dot(lowLeft,lowLeft)),exp(-dot(lowRight,lowRight))*.83);
    float apron=1.-smoothstep(.8,4.7,p.z)*.82;
    float edge=domainEdge(p)*clearSolid;
    return vec2(banks*horizon,ground*apron*uWeatherDensity.y)*edge;
  }
  vec3 windDomain(vec3 p) {
    float t=uTime*uWindSpeed;
    // Horizontal advection plus a weak curled shear; no rising smoke motion.
    // Equal world-unit frequency in all axes; depth coherence comes from the
    // localized envelopes, never by stretching noise into horizontal sheets.
    return p*1.25+vec3(-t*.022-uWeatherDisplacement,0.,t*.014);
  }
  // Main and shadow rays use exactly the same warped field. Independent warp
  // channels and rotated octaves prevent axis-aligned or diagonal repetition.
  vec3 cloudDomain(vec3 p,out float pocket) {
    vec3 q=windDomain(p);
    vec3 w=vec3(n3(q*.49+vec3(13.8,6.1,24.4)),
      n3(octaveRotation*q*.49+vec3(31.2,17.7,8.1)),
      n3(q.zxy*.49+vec3(4.3,37.1,19.6)));
    pocket=w.z;
    vec3 warped=q+(w-.5)*uWarp*2.9;
    // Fold the mist around local eddies. The angle follows the slow wind
    // field so neighbouring curls have different axes and strengths.
    float angle=(w.x-w.y)*uWarp*1.65;
    vec2 curl=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(w.yz-.5);
    warped.xy+=curl*1.45;
    return warped+vec3(7.3,14.9,20.2);
  }
  float densityAt(vec3 p, float footprint) {
    float surface=snowHeight(p), altitude=p.y-surface;
    float surfaceMask=smoothstep(-footprint,.055+footprint,altitude);
    if(surfaceMask<.001) return 0.;
    vec2 shape=envelopes(p,altitude);
    if(max(shape.x*uDensity,shape.y*uGroundDensity)<.001) return 0.;
    float pocket;
    vec3 q=cloudDomain(p,pocket);
    float cloud=fbm(q);
    // Broad connected billows retain dark openings; erosion frays only the
    // lower-density edges, not the bright centres into grainy white smoke.
    float body=pow(smoothstep(.40,.71,cloud),1.48);
    float erosion=n3(octaveRotation*q*4.13+vec3(9.1,28.4,2.7));
    body=max(0.,body-(1.-erosion)*.21*(1.-body));
    float air=shape.x*uDensity*body*.95;
    float mist=shape.y*uGroundDensity*groundMistDensity(altitude,cloud,body,pocket,surface);
    return (air+mist)*surfaceMask;
  }
  // Evaluate the same density, including terrain clearance. Previously the
  // light march sampled unwarped noise and cast unrelated diagonal shadows.
  float shadowDensity(vec3 p) {
    return densityAt(p,.025);
  }
  float phaseHG(float mu) {
    float g=clamp(uAnisotropy,-.25,.70);
    // Relative to isotropic scattering (the constant 1/4pi is absorbed into
    // the calibrated wide-source radiance), with bounded forward anisotropy.
    return (1.-g*g)/pow(max(.04,1.+g*g-2.*g*mu),1.5);
  }
  vec3 scatteredLight(vec3 p, vec3 ray, float localDensity) {
    vec3 lightDelta=vec3(-1.20,1.55,-2.8)-p;
    vec3 toLight=normalize(lightDelta);
    float opticalDepth=0.;
    float lightStep=min(3.6,length(lightDelta))/float(max(uLightSteps,1));
    for(int j=0;j<3;j++) {
      if(j>=uLightSteps) break;
      float distance=(float(j)+.5)*lightStep;
      opticalDepth+=shadowDensity(p+toLight*distance)*lightStep;
    }
    // Low uses a local mean-path estimate instead of extra shadow samples;
    // turning self-extinction off entirely makes a quality drop flash white.
    if(uLightSteps==0)opticalDepth=localDensity*1.35;
    float lightTransmission=exp(-opticalDepth*1.15);
    float sourceFalloff=1./(1.+dot(lightDelta,lightDelta)*.034);
    // A broad source integrates an isotropic and a forward lobe, preventing
    // a sharp shaft or point-light hotspot. Both lobes retain self-shadowing.
    float phase=.62+.38*phaseHG(dot(ray,toLight));
    float snowBounce=exp(-max(p.y,0.)*.95);
    vec3 ambient=vec3(.014,.026,.047)+vec3(.040,.054,.071)*snowBounce;
    vec3 beam=vec3(.63,.83,1.13)*sourceFalloff*phase*lightTransmission;
    return (ambient+beam)*max(uScattering,0.);
  }
  vec3 worldPoint(vec2 uv,float depth) {
    vec4 view=uInvProjection*vec4(uv*2.-1.,depth*2.-1.,1.);
    view/=view.w;
    return (uCameraWorld*view).xyz;
  }
  void main() {
    vec3 ray=normalize(worldPoint(vUv,.5)-uCameraPosition);
    vec3 safeRay=sign(ray)*max(abs(ray),vec3(.000001));
    // sign(0) must not produce a division by zero for a central camera ray.
    safeRay+=vec3(equal(safeRay,vec3(0.)))*.000001;
    vec3 a=(uBoundsMin-uCameraPosition)/safeRay;
    vec3 b=(uBoundsMax-uCameraPosition)/safeRay;
    vec3 lo=min(a,b), hi=max(a,b);
    float entry=max(0.,max(lo.x,max(lo.y,lo.z)));
    float exitDistance=min(hi.x,min(hi.y,hi.z));
    float rawDepth=texture2D(uDepth,vUv).r;
    float surfaceDistance=length(worldPoint(vUv,rawDepth)-uCameraPosition);
    float end=min(min(exitDistance,uMaxDistance),surfaceDistance);
    if(end<=entry){gl_FragColor=vec4(0.,0.,0.,1.);return;}
    float stepSize=(end-entry)/float(max(uSteps,1));
    float pattern=fract(52.9829189*fract(dot(floor(vUv*uResolution),vec2(.06711056,.00583715))));
    // Frame zero is stable. Optional low-amplitude temporal movement is
    // intentionally not a history accumulation, so camera motion cannot trail.
    float temporal=uFrame>0. ? (fract(uFrame*.61803398875)-.5)*.14 : 0.;
    float amplitude=mix(.30,.84,smoothstep(32.,56.,float(uSteps)));
    float jitter=clamp(.5+(pattern-.5)*amplitude+temporal,.04,.96);
    float distance=entry+stepSize*jitter;
    float footprint=max(.012,abs(ray.y)*stepSize*.45);
    vec3 radiance=vec3(0.);
    float transmission=1.;
    for(int i=0;i<64;i++) {
      if(i>=uSteps || transmission<.012) break;
      // Coarse rays need independent stratification along the ray too;
      // one shared offset leaves coherent bands at grazing terrain angles.
      if(uSteps<56){
        float stratified=clamp(.08+.84*fract(pattern+float(i)*.61803398875)+temporal,.04,.96);
        distance=entry+stepSize*(float(i)+stratified);
      }
      vec3 p=uCameraPosition+ray*distance;
      float density=densityAt(p,footprint);
      // Fractional coverage where opaque depth cuts the final interval
      // prevents a hard fog/snow contact line on grazing camera rays.
      float covered=clamp((surfaceDistance-distance)/max(stepSize,.0001),0.,1.);
      density*=smoothstep(0.,.72,covered);
      if(density>.0001) {
        float segmentDepth=density*stepSize;
        float segmentTransmission=exp(-segmentDepth);
        radiance+=transmission*(1.-segmentTransmission)*scatteredLight(p,ray,density);
        transmission*=segmentTransmission;
      }
      distance+=stepSize;
    }
    gl_FragColor=vec4(radiance,transmission);
  }
`;
