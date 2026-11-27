import * as THREE from 'three';
import { random } from '../utils.js';
import { winterGroundHeight } from '../components/WinterGround.js';

// A moving volume of snow, with softly clustered depth layers. Medium flakes
// carry the visible snowfall; distant grains and near defocus give it depth.
export function createSnowfall({ mobile = false, height = 810 } = {}) {
  const rng = random(9517);
  const reserveRng = random(18337);
  const baseCount = mobile ? 2600 : 5200;
  const reserveCount = Math.round(baseCount * (mobile ? 2.25 : 2.90));
  const count = baseCount + reserveCount;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const fall = new Float32Array(count);
  const depth = new Float32Array(count);
  const scatter = new Float32Array(count);
  const ground = new Float32Array(count);
  const reserveThreshold = new Float32Array(count);
  const driftLimit = new Float32Array(count);
  // Interleave the extra depth layers so even a partially activated reserve
  // adds both fine grains and foreground flakes.
  const isFar = i => i < baseCount ? i / baseCount < .65 : (i - baseCount) % 19 < 8;
  const density = (x, y, z) => .48 + .27 * Math.sin(x * .47 + y * .29 + z * .37)
    + .19 * Math.sin(x * .23 - y * .41 + z * .63 + 1.7);
  const spawn = (i, throughout = false) => {
    const k = i * 3;
    const randomForFlake = i < baseCount ? rng : reserveRng;
    // Fine grains fill the wide exterior. Larger aggregates are more
    // concentrated around the set. Each layer extends around its full azimuth.
    const outerRadius = isFar(i) ? 18 : i < baseCount ? 11.5 : 10.2;
    const radius = outerRadius * Math.sqrt(randomForFlake());
    let x, y, z;
    // Low-frequency rejection creates loose moving pockets of flakes rather
    // than rows, emitters, opacity pulses or a uniform screen of star points.
    for (let attempt = 0; attempt < 6; attempt++) {
      const angle = randomForFlake() * Math.PI * 2;
      x = radius * Math.cos(angle);
      z = radius * Math.sin(angle);
      y = throughout ? .10 + randomForFlake() * 13.9 : 13.6 + randomForFlake() * .5;
      if (randomForFlake() < density(x, y, z)) break;
    }
    positions[k] = x;
    positions[k + 1] = y;
    positions[k + 2] = depth[i] = z;
    ground[i] = winterGroundHeight(x, z);
  };
  for (let i = 0; i < count; i++) {
    const original = i < baseCount;
    const randomForFlake = original ? rng : reserveRng;
    const far = isFar(i), near = original ? i / baseCount >= .98 : (i - baseCount) % 37 === 30;
    sizes[i] = far ? .018 + Math.pow(randomForFlake(), 1.7) * .032
      : near ? .020 + Math.pow(randomForFlake(), 1.8) * .051
        : .028 + Math.pow(randomForFlake(), 1.65) * .080;
    phases[i] = randomForFlake() * Math.PI * 2;
    const weight = randomForFlake();
    fall[i] = far ? .11 + weight * .19 : .21 + weight * .33 + sizes[i] * .80;
    scatter[i] = .35 + randomForFlake() * .65;
    reserveThreshold[i] = original ? -1 : (i - baseCount + .5) / reserveCount;
    // Keep the extra mid-distance particles near the set through a sustained
    // gust. Fade them before wrapping so the denser layer has no visible seam.
    driftLimit[i] = original || far ? 19 : 12;
    spawn(i, true);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 1));
  geometry.setAttribute('aFall', new THREE.BufferAttribute(fall, 1));
  geometry.setAttribute('aReserve', new THREE.BufferAttribute(reserveThreshold, 1));
  geometry.setAttribute('aDriftLimit', new THREE.BufferAttribute(driftLimit, 1));
  geometry.setAttribute('aGround', new THREE.BufferAttribute(ground, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0, baseCount);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uHeight: { value: height }, uTime: { value: 0 }, uPixelRatio: { value: 1 },
      uWeatherMotion: { value: new THREE.Vector3(0, 1, 0) },
      uSnowReserve: { value: 0 },
      uSceneDepth: { value: null }, uFog: { value: null },
      uViewport: { value: new THREE.Vector2(1, 1) },
      uCameraClip: { value: new THREE.Vector2(.1, 90) },
      uHasAtmosphere: { value: false },
      uFogMin:{value:new THREE.Vector3(-10,-.7,-13)},uFogMax:{value:new THREE.Vector3(10,7,5)},
      uFogMaxDistance:{value:38},
    },
    vertexShader: `
      attribute float aSize, aPhase, aScatter, aGround, aFall, aReserve, aDriftLimit;
      uniform float uHeight, uTime, uPixelRatio, uSnowReserve;
      uniform vec3 uFogMin,uFogMax,uWeatherMotion;
      varying float vAlpha, vFocus, vAngle, vStretch, vLight;
      varying float vStreak;
      varying vec4 vFogSegment;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        float distanceToLens = -p.z;
        vec3 worldPosition=(modelMatrix*vec4(position,1.)).xyz;
        vec3 cameraDelta=worldPosition-cameraPosition;
        float rayDistance=length(cameraDelta);
        vec3 ray=cameraDelta/max(rayDistance,.0001);
        // These bounds match the integrated air volume. Entry/exit distances
        // keep flakes in front of it clear, even when the camera zooms out.
        vec3 raySign=step(vec3(0.),ray)*2.-1.;
        vec3 inverseRay=raySign/max(abs(ray),vec3(.00001));
        vec3 ta=(uFogMin-cameraPosition)*inverseRay;
        vec3 tb=(uFogMax-cameraPosition)*inverseRay;
        vec3 nearT=min(ta,tb), farT=max(ta,tb);
        float entry=max(0.,max(nearT.x,max(nearT.y,nearT.z)));
        float exitT=min(farT.x,min(farT.y,farT.z));
        vFogSegment=vec4(rayDistance,distanceToLens,entry,exitT);
        float focusDepth = -(viewMatrix*vec4(0.,2.1,0.,1.)).z;
        float close = smoothstep(.18,1.4,focusDepth/max(1., distanceToLens)-1.);
        float far = smoothstep(3., 18., distanceToLens-focusDepth);
        vFocus = clamp(.16+close*.84+far*.22,0.,1.);
        float diameter = aSize * uHeight * 1.55 / max(1.5, distanceToLens);
        // Defocused grains remain small soft flecks, rather than bright bokeh
        // discs. The cap is in CSS pixels so retina displays keep this scale.
        vStreak = smoothstep(.37, 2.5, abs(uWeatherMotion.x)) * (1. - .78 * close);
        gl_PointSize = clamp(diameter * (1. + close * 1.80) * (1. + .94 * vStreak),
                            1.6, (26. + 8. * vStreak) * uPixelRatio);
        gl_Position = projectionMatrix * p;
        float floorFade = smoothstep(.16, .62, position.y-aGround);
        // Exterior snow never visibly crosses the glass. The extra margin
        // covers a grain's physical radius and the globe's small pitch range.
        float glassFade = smoothstep(2.28, 2.56, length(position - vec3(0.,2.62,0.)));
        vec3 lightOffset = (position - vec3(-2.,2.2,-2.8))/vec3(5.8,5.1,7.7);
        vLight = .34 + .72*exp(-dot(lightOffset, lightOffset));
        vAlpha = mix(.85,.16,close)*mix(1.,.55,far)*aScatter*floorFade*glassFade;
        vAlpha *= .72 + .34*vLight;
        // Distant grains lose contrast in the same cold air behind the globe.
        vAlpha *= exp(-max(0.,distanceToLens-focusDepth-3.)*.025);
        float upperSky = smoothstep(.045, .21, ray.y);
        vAlpha *= 1. - .46 * far * upperSky;
        vAlpha *= (1.-smoothstep(13.4,14.,position.y))*(1.-smoothstep(16.,19.,length(position.xz)));
        if (aDriftLimit < 19.) {
          float outerEdge = max(abs(position.x), abs(position.z));
          vAlpha *= 1. - smoothstep(aDriftLimit - 1.1, aDriftLimit - .21, outerEdge);
        }
        // Subpixel flakes approach their pixel-area average, avoiding hard
        // one-pixel blinking when camera scale or display density changes.
        vAlpha *= min(1., diameter * diameter / 2.56);
        vAlpha *= smoothstep(.8, 2., distanceToLens);
        vAlpha *= 1. - smoothstep(uSnowReserve - .055, uSnowReserve, aReserve);
        vAngle = aPhase + .38 * sin(uTime * .55 + aPhase);
        if (vStreak > .0001) {
          // Project physical wind onto the image plane. The motion remains
          // coherent when the scene is viewed from either side or from behind.
          vec3 airflow = mat3(viewMatrix) * vec3(uWeatherMotion.x, -aFall * uWeatherMotion.y, uWeatherMotion.z);
          vec2 apparent = airflow.xy + p.xy * airflow.z / max(.5, distanceToLens);
          if (dot(apparent, apparent) > .0001) {
            float difference = atan(-apparent.y, apparent.x) - vAngle;
            vAngle += atan(sin(difference), cos(difference)) * vStreak;
          }
        }
        vStretch = mix(1.1 + .68*abs(sin(aPhase*.73+uTime*.39)),1.08, close);
      }`,
    fragmentShader: `
      #include <packing>
      uniform sampler2D uSceneDepth, uFog;
      uniform vec2 uViewport, uCameraClip;
      uniform bool uHasAtmosphere;
      uniform float uFogMaxDistance;
      varying float vAlpha, vFocus, vAngle, vStretch, vLight;
      varying float vStreak;
      varying vec4 vFogSegment;
      void main() {
        vec2 p = (gl_PointCoord - .5) * 2.;
        float c = cos(vAngle), s = sin(vAngle);
        p = mat2(c, -s, s, c) * p;
        p *= vec2(mix(vStretch, .92, vStreak), 1. + 1.58 * vStreak);
        float r2 = dot(p, p);
        // Pairs of small soft lobes read as tumbling snow aggregates at
        // middle distances. Defocus integrates them into one softer flake.
        vec2 lobe = p - vec2(.22,-.19), tip = p + vec2(.12,.28);
        float grains = .63*exp(-r2*4.8) + .29*exp(-dot(lobe,lobe)*11.)
          + .32*exp(-dot(tip,tip)*14.);
        float feather = mix(grains,exp(-r2*3.6),vFocus);
        float alpha = feather * (1. - smoothstep(.55, 1., r2)) * vAlpha;
        vec3 airColour = mix(vec3(.43,.57,.75), vec3(.82,.91,1.), vLight);
        if(uHasAtmosphere){
          vec2 screenUv=gl_FragCoord.xy/uViewport;
          float rawDepth=texture2D(uSceneDepth,screenUv).x;
          float sceneZ=-perspectiveDepthToViewZ(rawDepth,uCameraClip.x,uCameraClip.y);
          // Hardware depth already hides snow behind the miniature. This
          // soft transition avoids a cut-out edge as a blurred grain touches
          // the independently rendered environment snow surface.
          float separation=sceneZ-vFogSegment.y;
          alpha*=smoothstep(0.,mix(.055,.16,vFocus),separation);
          float sceneRay=sceneZ*vFogSegment.x/max(.001,vFogSegment.y);
          float fogEnd=min(min(sceneRay,vFogSegment.w),uFogMaxDistance);
          float fogLength=max(0.,fogEnd-vFogSegment.z);
          if(fogLength>.001){
            // Fog alpha stores full-ray transmittance, not opacity. Taking a
            // power approximates the optical depth to this individual flake;
            // it avoids a second ray march for every transparent snow pixel.
            float fraction=clamp((vFogSegment.x-vFogSegment.z)/fogLength,0.,1.);
            float transmittance=pow(clamp(texture2D(uFog,screenUv).a,.001,1.),fraction);
            alpha*=transmittance;
            airColour=mix(airColour,vec3(.56,.69,.85),(1.-transmittance)*.25);
          }
        }
        if (alpha < .003) discard;
        gl_FragColor = vec4(airColour,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'Windborne snow — fine, focal and defocused layers';
  points.frustumCulled = false;
  let atmosphereCamera = null;
  points.onBeforeRender = renderer => {
    material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    renderer.getDrawingBufferSize(material.uniforms.uViewport.value);
    // EffectComposer normally matches the drawing buffer. Respect an explicit
    // offscreen size as well, so the depth UVs stay aligned in every pass.
    const target=renderer.getRenderTarget();
    if(target) material.uniforms.uViewport.value.set(target.width,target.height);
    if(atmosphereCamera) material.uniforms.uCameraClip.value.set(atmosphereCamera.near,atmosphereCamera.far);
  };
  function upload(attribute, activeCount) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, activeCount * attribute.itemSize);
    attribute.needsUpdate = true;
  }

  return {
    points,
    get activeCount() { return geometry.drawRange.count; },
    bindAtmosphere({depthTexture=null,fogTexture=null,camera=null,fogUniforms=null}={}) {
      material.uniforms.uSceneDepth.value=depthTexture;
      material.uniforms.uFog.value=fogTexture;
      material.uniforms.uHasAtmosphere.value=Boolean(depthTexture && fogTexture && camera);
      atmosphereCamera=camera;
      if(fogUniforms){
        material.uniforms.uFogMin=fogUniforms.uBoundsMin;material.uniforms.uFogMax=fogUniforms.uBoundsMax;
        material.uniforms.uFogMaxDistance=fogUniforms.uMaxDistance;
      }
    },
    update(time, dt, weather) {
      const uniforms = material.uniforms;
      uniforms.uTime.value = time;
      const snow = THREE.MathUtils.clamp(weather?.snow ?? 0, 0, 1);
      // Leave room for the last few flakes to finish their fade at full snow.
      const reserve = snow * 1.055;
      uniforms.uSnowReserve.value = reserve;
      const activeCount = baseCount + Math.min(reserveCount, Math.ceil(reserve * reserveCount));
      geometry.setDrawRange(0, activeCount);
      const weatherGust = weather?.gust ?? 0;
      const weatherWave = Math.sin(time * .86) * .64 + Math.sin(time * 1.87 + .7) * .36;
      const wind = (weather?.wind ?? 0) + weatherGust * weatherWave;
      const crosswind = weatherGust * .22 * Math.sin(time * .59 + .6);
      const fallSpeed = weather?.fallSpeed ?? 1;
      uniforms.uWeatherMotion.value.set(wind, fallSpeed, crosswind);
      const gust = .096 + .10 * Math.sin(time * .19) + .035 * Math.sin(time * .57);
      for (let i = 0; i < activeCount; i++) {
        const k = i * 3, phase = phases[i], edge = driftLimit[i];
        const curl = Math.sin(time * .47 + positions[k + 1] * .52 + depth[i] * .19);
        positions[k] += (gust + curl * .16 + Math.sin(time*.79+phase)*.044
          + wind + weatherGust * .39 * curl) * dt;
        positions[k + 1] -= fall[i] * (1. + .14 * curl + .075 * Math.sin(time * .65 + phase)) * dt * fallSpeed;
        if (weatherGust > 0) {
          depth[i] += (crosswind + weatherGust * .14 * Math.sin(time * .93 + phase)) * dt;
          if (depth[i] > edge) depth[i] -= edge * 2;
          if (depth[i] < -edge) depth[i] += edge * 2;
        }
        positions[k + 2] = depth[i] + Math.sin(time * .23 + phase) * .20;
        if (positions[k+1]<.85) ground[i]=winterGroundHeight(positions[k],positions[k+2]);
        if (positions[k + 1] < ground[i] + .12) {
          spawn(i);
        }
        if (positions[k] > edge) positions[k] -= edge * 2;
        if (positions[k] < -edge) positions[k] += edge * 2;
      }
      upload(geometry.attributes.position, activeCount);
      upload(geometry.attributes.aGround, activeCount);
    },
    resize(h) { material.uniforms.uHeight.value = h; },
  };
}
