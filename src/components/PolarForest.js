import * as THREE from 'three';
import { random } from '../utils.js';
import { createForestFirGeometry } from './ForestFir.js';
import { winterGroundHeight } from './WinterGround.js';
import { polarNightAirGLSL } from '../systems/PolarNightAir.js';

// Low outer groups overlap taller, more distant crowns. Keep the silhouettes
// irregular in three dimensions, with a clear line of sight into the clearing.
const frontStands = [
  [-9.6,-8.4,4.2], [-8.1,-6.9,4.3], [-7.1,-7.4,3.5], [-6.1,-8.2,3.8],
  [-5.15,-9.0,2.75,1], [-3.95,-11.4,3.55], [-3.88,-13.4,2.55], [-10.7,-11.1,4.1],
  [-7.2,-12.4,4.7], [-5.9,-14.8,3.9], [-4.9,-16.4,3.0], [-3.6,-18.7,2.3],
  [-8.3,-7.5,1.9], [-6.65,-8.1,1.8], [-5.7,-8.75,1.35],
  [ 4.02,-12.2,3.32], [ 5.6,-10.8,2.9], [ 6.15,-8.9,2.8,1], [ 7.0,-8.1,3.9],
  [ 8.1,-8.7,3.15], [ 9.15,-8.4,3.7], [10.7,-8.2,3.9], [12.4,-8.2,4.1],
  [ 8.6,-12.8,4.5], [ 6.7,-14.8,3.65], [ 5.45,-16.6,3.1], [ 3.9,-20.6,2.1],
  [ 7.0,-8.3,1.6], [ 8.5,-8.2,1.75], [ 9.7,-8.6,2.0],
  [-12.7,-7.1,4.6], [12.8,-4.6,4.4],
];

const sideStands = [
  // x, z, length, width, height, count
  [-13.2,  1.7, 6.3, 7.0, 5.4, 7],
  [-10.2, 12.8, 5.7, 5.5, 4.7, 8],
  [ -3.8, 16.0, 7.5, 5.0, 4.7, 6],
  [  6.2, 14.9, 6.8, 6.6, 5.5, 7],
  [ 13.1,  6.0, 6.5, 7.4, 5.6, 8],
  [ 17.0, -3.9, 8.1, 9.0, 5.0, 6],
  [-15.2, -4.7, 6.1, 5.7, 4.4, 8],
];

function makeForestMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    name: 'Silhouettes in the twilight haze', uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vPosition;
      varying vec2 vAcrossCrown;
      varying float vHeight, vCoverage;
      void main() {
        mat4 trunk=modelMatrix*instanceMatrix;
        vPosition=(trunk*vec4(position,1.)).xyz;
        vAcrossCrown=(trunk*vec4(position.x,0.,position.z,0.)).xz;
        vHeight=position.y;
        // The clearing stays readable even at maximum orbit distance.
        vec2 eye=cameraPosition.xz/max(.001,length(cameraPosition.xz));
        float ahead=dot(trunk[3].xz,eye);
        float offset=abs(dot(trunk[3].xz,vec2(eye.y,-eye.x)));
        float crossing=smoothstep(3.,7.,ahead)*(1.-smoothstep(1.25,3.9,offset));
        vCoverage=smoothstep(1.4,4.8,distance(cameraPosition,trunk[3].xyz))*(1.-crossing);
        gl_Position=projectionMatrix*viewMatrix*vec4(vPosition,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vPosition;
      varying vec2 vAcrossCrown;
      varying float vHeight, vCoverage;
      uniform float uForestCover, uTime, uAirTime;
      ${polarNightAirGLSL}
      void main() {
        float dither=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(vCoverage<dither) discard;
        vec3 sight=vPosition-cameraPosition;
        float depth=length(sight);
        vec3 ray=sight/depth;
        float transmittance=exp(-polarCloudDepth(ray,uAirTime,uForestCover));
        vec3 twilight=polarTwilight(ray,uTime,uForestCover,transmittance);
        // Low boughs collect haze so adjacent crowns join in the same air.
        // Higher and nearer branches retain the soft silhouette of a spruce.
        float groundAir=smoothstep(-.08,1.20,vPosition.y);
        float cloud=nightNoise(vec3(vPosition.xz*.18,vPosition.y*.48)+vec3(3.2,9.4,-uAirTime*.014));
        // Portrait framing backs the lens away. Weight the distance behind
        // the clearing so its fringe remains readable in the taller format.
        float focusDistance=length(cameraPosition-vec3(0.,2.1,0.));
        float airDistance=max(0.,depth-10.-.64*max(0.,focusDistance-10.));
        float depthFade=exp(-airDistance*.063);
        // Approximate the optical path through a crown. Grazing rays take
        // on less colour and feather its outline without a translucent halo.
        float across=max(length(vAcrossCrown),.001);
        float chord=abs(dot(ray.xz,vAcrossCrown))/across;
        float tip=1.-.15*smoothstep(.88,1.,vHeight);
        float outline=(.47+.53*smoothstep(.025,.62,chord))*tip;
        float shadow=(.73+.16*cloud)*groundAir*depthFade*outline*(1.-.68*uForestCover);
        vec3 colour=twilight*mix(vec3(1.),vec3(.21,.31,.46),shadow);
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function makeForestLights(sources, weather) {
  const group = new THREE.Group();
  group.name = 'Sparsely lit Christmas boughs along the forest edge';
  const rng = random(41403), lights = [];
  for (const { x, z, ground, height, angle } of sources) {
    const radius = height * .166;
    const count = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i++) {
      const u = (i + rng() * .38) / (count - 1);
      const a = angle + (u - .5) * 2.7;
      const y = ground + height * (.378 - .074 * Math.sin(u * Math.PI) + (rng() - .5) * .036);
      const r = radius * (.93 + rng() * .32);
      lights.push({ x: x + Math.sin(a) * r, y, z: z + Math.cos(a) * r,
        radius: .019 + rng() * .016, flux: .47 + rng() * .53 });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(lights.flatMap(({ x, y, z }) => [x, y, z]), 3));
  geometry.setAttribute('aLamp', new THREE.Float32BufferAttribute(lights.flatMap(lamp => [lamp.radius, lamp.flux]), 2));
  const pixelHeight = { value: 810 };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uForestCover: weather, uPixelHeight: pixelHeight },
    vertexShader: /* glsl */ `
      attribute vec2 aLamp;
      varying float vLamp;
      uniform float uForestCover, uPixelHeight;
      void main() {
        vec4 view=modelViewMatrix*vec4(position,1.);
        float depth=max(1.,-view.z);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(.05*uPixelHeight/depth+aLamp.x*uPixelHeight*6./depth,3.,22.);
        vLamp=aLamp.y*exp(-1.75*uForestCover)*smoothstep(4.,9.,depth)*exp(-max(0.,depth-15.)*.044);
      }`,
    fragmentShader: /* glsl */ `
      varying float vLamp;
      void main() {
        vec2 p=2.*gl_PointCoord-1.;
        float r=dot(p,p);
        float core=exp(-r*16.), glow=.10*exp(-r*5.2)*(1.-smoothstep(.60,1.,r));
        gl_FragColor=vec4(vec3(1.30,.70,.32),vLamp*(core+glow));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'Warm light between the branches';
  points.renderOrder = 3;
  group.add(points);
  return { group, resize(height) { pixelHeight.value = height; } };
}

export function createPolarForest({ mobile = false } = {}) {
  const rng = random(80873);
  const group = new THREE.Group();
  group.name = 'Boreal spruce forest around the clearing';
  const plants = [...frontStands];
  for (const [x, z, width, depth, height, count] of sideStands) {
    for (let i = 0; i < count; i++) {
      const px = x + (rng() - .5) * width, pz = z + (rng() - .5) * depth;
      plants.push([px, pz, height * (.57 + .58 * rng()), i === 2 && (z > 5 || x < -12)]);
    }
  }
  const variants = Array.from({ length: 4 }, () => []);
  const sources = [];
  for (const [x, z, height, lit] of plants) {
    const ground = winterGroundHeight(x, z) - .10;
    const width = height * (.97 + .36 * rng());
    const tree = { x, z, ground, height, width, angle: rng() * Math.PI * 2 };
    const detail = Math.hypot(x, z) < (mobile ? 11.1 : 15.2);
    variants[Math.floor(rng() * 2) + (detail ? 0 : 2)].push(tree);
    if (lit) sources.push({ x, z, ground, height, angle: Math.atan2(-x, -z) * .69 });
  }

  const weather = { value: 0 }, time = { value: 0 }, airTime = { value: 0 };
  const material = makeForestMaterial({ uForestCover: weather, uTime: time, uAirTime: airTime });
  const dummy = new THREE.Object3D();
  for (const [index, trees] of variants.entries()) {
    if (!trees.length) continue;
    const fir = createForestFirGeometry([33, 74, 103, 914][index], index < 2);
    const mesh = new THREE.InstancedMesh(fir, material, trees.length);
    mesh.name = `Spruce silhouettes, stand ${index + 1}`;
    for (const [i, { x, z, ground, height, width, angle }] of trees.entries()) {
      dummy.position.set(x, ground, z);
      dummy.rotation.set(.035 * Math.sin(angle), angle, .040 * Math.cos(angle));
      dummy.scale.set(width, height, width);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  const lights = makeForestLights(sources, weather);
  group.add(lights.group);
  const warmPools = sources.map(({ x, z }) => new THREE.Vector2(x * .92, z * .92));
  return {
    group, warmPools, cloudCover: weather,
    update(cloudCover = 0, elapsed = 0, movingAir = elapsed) {
      weather.value = cloudCover;
      time.value = elapsed;
      airTime.value = movingAir;
    },
    resize: lights.resize,
  };
}
