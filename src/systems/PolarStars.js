import * as THREE from 'three';
import { random } from '../utils.js';
import { polarNightAirGLSL } from './PolarNightAir.js';

const STAR_DISTANCE = 60;
const STAR_COUNT = 1840;

// [Horizontal slope, altitude slope, halo diameter, flux, tint, ray strength, azimuth].
const brightStars = [
  [-.386, .119, 52, 2.08, .16, .94],
  [-.305, .161, 23, 1.07, .25, .35],
  [-.260, .080, 26,  .96, .68, .44],
  [-.106, .177, 32, 1.42, .22, .58],
  [-.059, .231, 22,  .92, .68, .31],
  [ .028, .238, 40, 1.61, .12, .76],
  [ .113, .164, 22,  .92, .43, .34],
  [ .308, .130, 48, 1.94, .79, .84],
  [ .370, .069, 25,  .92, .25, .32],
  [ .436, .142, 31, 1.28, .34, .53],
  [ .478, .101, 18,  .83, .47, .29],
  [-.26, .107, 24, 1.02, .71, .36, 1.52],
  [ .03, .180, 42, 1.72, .19, .79, 1.52],
  [ .27, .128, 21,  .94, .38, .32, 1.52],
  [-.28, .149, 25, 1.01, .24, .43, 3.12],
  [ .09, .173, 39, 1.65, .73, .74, 3.12],
  [ .36, .098, 20,  .87, .18, .26, 3.12],
  [-.27, .111, 35, 1.58, .28, .65, -1.53],
  [-.07, .185, 27, 1.18, .67, .49, -1.53],
  [ .29, .155, 23,  .93, .42, .37, -1.53],
];

export function createPolarStars() {
  const rng = random(84017);
  const count = STAR_COUNT + brightStars.length;
  const positions = new Float32Array(3 * count);
  const profiles = new Float32Array(4 * count);
  for (let i = 0; i < STAR_COUNT; i++) {
    // Uniform in azimuth and sine of altitude keeps the pole seam-free.
    const azimuth = rng() * 2 * Math.PI;
    const altitude = rng();
    const horizontal = Math.sqrt(1 - altitude * altitude);
    positions.set([
      STAR_DISTANCE * horizontal * Math.cos(azimuth),
      STAR_DISTANCE * altitude,
      STAR_DISTANCE * horizontal * Math.sin(azimuth),
    ], i * 3);
    const magnitude = rng() ** 3.6;
    profiles.set([3.1 + 2.25 * magnitude, .22 + .58 * magnitude, rng(), 0], i * 4);
  }
  for (const [index, [x, y, size, flux, tint, rayStrength, azimuth = 0]] of brightStars.entries()) {
    const stretch = STAR_DISTANCE / Math.hypot(x, y, 1);
    const c = Math.cos(azimuth), s = Math.sin(azimuth);
    const i = STAR_COUNT + index;
    positions.set([stretch * (x * c - s), stretch * y, -stretch * (x * s + c)], i * 3);
    profiles.set([size, flux, tint, rayStrength], i * 4);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aProfile', new THREE.BufferAttribute(profiles, 4));
  const uniforms = {
    uPixelHeight: { value: 810 }, uRadius: { value: STAR_DISTANCE },
    uCloudCover: { value: 0 }, uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 aProfile;
      uniform float uPixelHeight, uRadius, uCloudCover, uTime;
      varying float vFlux, vTint, vRays, vHaze;
      ${polarNightAirGLSL}
      void main() {
        // Strip translation so a dolly or orbit changes only where we look.
        vec3 view = mat3(viewMatrix) * position;
        gl_Position = projectionMatrix * vec4(view, 1.);
        gl_PointSize = clamp(aProfile.x * uPixelHeight / 810., 2.4, 112.);
        vec3 ray = position / uRadius;
        float cloudDepth = polarCloudDepth(ray, uTime, uCloudCover);
        vFlux = aProfile.y * smoothstep(.012, .119, ray.y) * exp(-cloudDepth - .75 * uCloudCover);
        vHaze = max(1. - smoothstep(.03, .23, ray.y), .50 * (1. - exp(-cloudDepth)));
        vTint = aProfile.z;
        vRays = aProfile.w;
      }`,
    fragmentShader: /* glsl */`
      varying float vFlux, vTint, vRays, vHaze;

      float rayLight(float along, float across, float reach) {
        float t = abs(along) / reach;
        float width = mix(.148, .043, smoothstep(0., .72, t)) * (1. + .40 * vHaze);
        float crossRay = across / width;
        return exp2(-2.2 * crossRay * crossRay - 4.2 * t * t);
      }

      void main() {
        vec2 p = (vec2(gl_PointCoord.x, 1. - gl_PointCoord.y) - .5) * 2.;
        float rr = dot(p, p);
        float edge = 1. - smoothstep(.57, 1., rr);
        if (vRays < .001) {
          vec3 light = mix(vec3(.50, .69, 1.), vec3(.91, .94, 1.), vTint);
          gl_FragColor = vec4(light * vFlux, exp2(-5.8 * rr) * edge);
          return;
        }

        // A continuous light profile gives the expressive four-point shape
        // without an opaque silhouette. The lower atmosphere broadens the
        // glow and attenuates the rays as they approach the horizon.
        float tilt = .42 * (vTint - .41);
        float c = cos(tilt), s = sin(tilt);
        vec2 q = mat2(c, s, -s, c) * p;
        float spread = 1. + .70 * vHaze;
        float core = exp2(-105. * rr / spread) + .19 * exp2(-24. * rr / spread);
        float longerRay = rayLight(q.y, q.x - .04 * q.y * q.y, q.y > 0. ? .90 : .73);
        float shorterRay = rayLight(q.x, q.y + .035 * q.x * q.x, q.x > 0. ? .61 : .69);
        float rays = (.35 * longerRay + .23 * shorterRay) * vRays * (1. - .66 * vHaze);
        vec3 glowTint = mix(vec3(.29, .57, 1.), vec3(.91, .66, .41), smoothstep(.35, .92, vTint));
        vec3 coreTint = mix(glowTint, vec3(1.), .59);
        float halo = (.028 + .037 * vHaze) * exp2(-3.9 * rr / spread);
        gl_FragColor = vec4((coreTint * (core + rays) + glowTint * halo) * vFlux, edge);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'Distant stars in the polar blue hour';
  points.frustumCulled = false;
  points.renderOrder = -990;
  return {
    points,
    resize(pixelHeight) { uniforms.uPixelHeight.value = pixelHeight; },
    setSkyConditions(cover, time) {
      uniforms.uCloudCover.value = cover;
      uniforms.uTime.value = time;
    },
  };
}
