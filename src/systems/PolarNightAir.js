export const polarNightAirGLSL = /* glsl */ `
  float nightHash(vec3 p) {
    p = fract(p * .1031);
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float nightNoise(vec3 p) {
    vec3 cell = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(mix(nightHash(cell), nightHash(cell + vec3(1,0,0)), f.x),
                   mix(nightHash(cell + vec3(0,1,0)), nightHash(cell + vec3(1,1,0)), f.x), f.y),
               mix(mix(nightHash(cell + vec3(0,0,1)), nightHash(cell + vec3(1,0,1)), f.x),
                   mix(nightHash(cell + vec3(0,1,1)), nightHash(cell + vec3(1,1,1)), f.x), f.y), f.z);
  }

  // Natural variations in the column of air between the viewer and the sky.
  // Stars and aurora share the same extinction rather than floating above it.
  float polarCloudDepth(vec3 ray, float time, float cover) {
    vec3 p = ray * vec3(13., 21., 13.) + vec3(5.8 - time * .011, 3.4, 7.2);
    float folds = .68 * nightNoise(p) + .32 * nightNoise(p * 2.18 + 3.7);
    float cloud = smoothstep(.34, .73, folds + cover * .13);
    float slant = 1. - smoothstep(.035, .35, ray.y);
    return .05 + .23 * slant + cloud * (.18 + .83 * slant) + cover * (1.4 + slant);
  }

  // Shared by the sky and distant forest so the trees dissolve into the same
  // twilight, even as the camera moves and the weather shifts.
  vec3 polarTwilight(vec3 ray, float time, float cover, float transmission) {
    vec3 p=ray*6.+vec3(-time*.006,3.7,7.2);
    float air=.60*nightNoise(p)+.28*nightNoise(p*2.07+4.2)+.12*nightNoise(p*4.27-9.3);
    float low=1.-smoothstep(-.21,.37,ray.y);
    vec3 night=mix(vec3(.0016,.0049,.0176),vec3(.012,.031,.064),low*low);
    float horizon=exp(-pow((ray.y+.005)/.155,2.));
    float dusk=.42+.58*smoothstep(-.7,.7,dot(ray.xz,vec2(-.49,-.87)));
    night+=vec3(.008,.024,.052)*horizon*dusk*(.72+air*.48);
    vec3 delta=(ray-normalize(vec3(-.065,-.15,-1.)))/vec3(.27,.25,.6);
    float backlight=exp(-1.14*dot(delta,delta));
    float lowerAir=exp(-pow((ray.y+.24)/.19,2.));
    night+=backlight*mix(vec3(.008,.019,.033),vec3(.044,.077,.118),lowerAir)*(.66+air*.70);
    vec3 silverAir=(ray-normalize(vec3(-.22,.017,-1.)))/vec3(.12,.19,.55);
    night+=vec3(.030,.046,.076)*exp(-dot(silverAir,silverAir))*(.5+air);
    // Diffuse dusk shows through the gaps in the lower treeline. Its broken,
    // asymmetric spread brings out the groves without outlining each tree.
    vec3 west=(ray-normalize(vec3(-.43,-.055,-1.)))/vec3(.24,.16,.60);
    vec3 east=(ray-normalize(vec3(.40,-.078,-1.)))/vec3(.30,.14,.66);
    float treelineLight=.66*exp(-dot(west,west))+.82*exp(-dot(east,east));
    night+=vec3(.009,.019,.036)*treelineLight*(.58+.61*air);
    night+=vec3(.004,.008,.015)*lowerAir*(.5+air);
    vec3 stormSky=mix(vec3(.010,.019,.033),vec3(.031,.053,.085),low*(.55+.45*air));
    night=mix(night,stormSky,cover*.78);
    vec3 veil=vec3(.006,.015,.029)*(low*(.54+.46*dusk));
    return night+veil*(1.-transmission);
  }
`;
