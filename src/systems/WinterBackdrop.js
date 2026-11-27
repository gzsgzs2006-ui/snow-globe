import * as THREE from 'three';
import { polarAuroraGLSL } from './PolarAurora.js';
import { polarNightAirGLSL } from './PolarNightAir.js';
import { createPolarStars } from './PolarStars.js';

// The camera and the PMREM capture look into the same distant light field.
// Direction is measured in world space, independent of the rotating miniature.
export function createWinterBackdrop({ reflection = false, mobile = false } = {}) {
  const uniforms = {
    uTime: { value: 0 },
    uAuroraTime: { value: 0 },
    uReflection: { value: reflection ? 1 : 0 },
    uCloudCover: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false,
    defines: { AURORA_STEPS: reflection ? 14 : mobile ? 15 : 24 },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
      }`,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float uTime, uAuroraTime, uReflection, uCloudCover;

      ${polarAuroraGLSL}
      ${polarNightAirGLSL}

      void main() {
        vec3 d = normalize(vWorld-cameraPosition);
        float transmission = exp(-polarCloudDepth(d, uAuroraTime, uCloudCover));
        vec3 night = polarTwilight(d, uTime, uCloudCover, transmission);
        vec3 aurora = polarAurora(d, uAuroraTime, AURORA_STEPS);
        night += aurora * transmission * exp(-.85 * uCloudCover) * mix(1., .14, uReflection);
        // The shaded sky hemisphere and lit snow beneath it also light metals
        // and the glass. Only the environment capture needs its ground hemisphere.
        float ground = smoothstep(.03,.49,-d.y)*uReflection;
        vec3 reflectedSnow = vec3(.32,.40,.51)*(.70+.30*max(-d.x,0.));
        vec3 colour = mix(night,reflectedSnow,ground);
        colour += (nightHash(vec3(gl_FragCoord.xy,1.))-.5)*.00030;
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(52,36,20), material);
  mesh.name='Distant blue-hour sky'; mesh.renderOrder=-1000;
  const stars = reflection ? null : createPolarStars();
  if (stars) mesh.add(stars.points);
  return {
    mesh,
    update(time, cloudCover = 0, auroraTime = time) {
      uniforms.uTime.value = time;
      uniforms.uAuroraTime.value = auroraTime;
      uniforms.uCloudCover.value = cloudCover;
      stars?.setSkyConditions(cloudCover, auroraTime);
    },
    resize(pixelHeight) { stars?.resize(pixelHeight); },
  };
}
