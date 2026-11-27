import * as THREE from 'three';
import { random } from '../utils.js';
import { terrainHeight } from '../components/Terrain.js';

const CENTER_Y = 2.15;
const RADIUS = 2.055; // Includes the flake's tiny footprint inside the 2.12 glass.
const RADIUS_SQUARED = RADIUS * RADIUS;
const TAU = Math.PI * 2;

export function createInteriorSnow({ count = 1800 } = {}) {
  const rng = random(769);
  const positions = new Float32Array(count * 3), velocity = new Float32Array(count * 3);
  const sizes = new Float32Array(count), phases = new Float32Array(count), fall = new Float32Array(count);
  const opacity = new Float32Array(count), life = new Float32Array(count), ages = new Float32Array(count);
  const initialOpacity = new Float32Array(count);
  const restLife = new Float32Array(count), delays = new Float32Array(count);
  const states = new Uint8Array(count); // airborne, settling, quietly resting

  function spawn(i, throughout = false) {
    let x, y, z;
    do {
      x = (rng() - .5) * 3.92; z = (rng() - .5) * 3.92;
      y = throughout ? .94 + rng() * 3.14 : 3.14 + rng() * .94;
    } while (x * x + (y - CENTER_Y) ** 2 + z * z > 4.04
      || (y < 1.38 && y < terrainHeight(x, z) + .035));
    const k = i * 3;
    positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
    velocity[k] = (rng() - .5) * .025;
    velocity[k + 1] = -fall[i]; velocity[k + 2] = (rng() - .5) * .021;
    ages[i] = 0; life[i] = 0; initialOpacity[i] = 0; states[i] = 0;
  }
  for (let i = 0; i < count; i++) {
    // Mostly subpixel powder with a few larger drifting flakes, not equal-size
    // bright beads. Larger crystals fall a little faster and catch more light.
    sizes[i] = rng() < .17 ? .014 + rng() * .014 : .0065 + rng() ** 1.4 * .009;
    phases[i] = rng() * TAU;
    opacity[i] = .38 + rng() * .31;
    fall[i] = .042 + rng() * .038 + Math.max(0, sizes[i] - .006) * 1.9;
    spawn(i, true); ages[i] = 2; life[i] = 1;
    if (rng() < .16) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * 1.46;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      positions.set([x, terrainHeight(x,z) + .01, z], i * 3);
      states[i] = 2; life[i] = 0; delays[i] = 5 + rng() * 17;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(opacity, 1));
  geometry.setAttribute('aLife', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uHeight: { value: typeof innerHeight === 'number' ? innerHeight : 810 },
      uTree: { value: 1 }, uHouse: { value: 1 },
      // Model-local positions: these fields rotate with the complete miniature.
      uTreePosition: { value: new THREE.Vector3(-.30, 2.09, -.19) },
      uHousePosition: { value: new THREE.Vector3(.54, 1.28, .95) },
    },
    vertexShader: `
      uniform float uHeight, uTree, uHouse;
      uniform vec3 uTreePosition, uHousePosition;
      attribute float aSize, aPhase, aOpacity, aLife;
      varying float vAlpha, vShape;
      varying vec3 vSnowColor;
      void main() {
        vec4 p = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * p;
        float diameter = aSize * uHeight * projectionMatrix[1][1] * .5 / max(1.,-p.z);
        gl_PointSize = clamp(diameter,1.3,5.2);
        vAlpha = aOpacity * aLife * min(1.,diameter*diameter/1.69);
        vShape = .86 + .25 * fract(aPhase * .618);
        vec3 treeDistance = (position-uTreePosition)/vec3(.86,1.35,.95);
        vec3 houseDistance = (position-uHousePosition)/vec3(.72,.64,.72);
        float treeLight = exp(-dot(treeDistance,treeDistance)*.68)*uTree*.95;
        float houseLight = exp(-dot(houseDistance,houseDistance)*1.1)*uHouse*.78;
        float warmth = clamp(treeLight+houseLight,0.,1.);
        vSnowColor = mix(vec3(.78,.90,1.08),vec3(1.72,.80,.28),warmth);
        // A minority of angled grains briefly reflect the window or the
        // backlight as they turn. Most powder stays soft in the same current.
        float turning = .5 + .5*cos(aPhase*2.1 + position.y*3.7 + position.x*.8);
        float facet = smoothstep(.90,1.,turning)*smoothstep(.19,.68,aOpacity);
        float sidelight = smoothstep(-.9,1.4,-position.x*.74-position.z*.34+position.y*.3);
        float glint = facet*(warmth*.94+sidelight*.39);
        vSnowColor += mix(vec3(.37,.51,.71),vec3(1.05,.56,.16),warmth)*glint;
        vAlpha *= .91 + .33 * warmth + .48*glint;
        gl_PointSize *= 1.+glint*.35;
      }`,
    fragmentShader: `
      varying float vAlpha, vShape;
      varying vec3 vSnowColor;
      void main() {
        vec2 p=(gl_PointCoord-.5)*2.;
        p.x*=vShape;
        float radiusSquared=dot(p,p);
        float feather=exp(-radiusSquared*1.75)*(1.-smoothstep(.42,1.,radiusSquared));
        float alpha=feather*vAlpha;
        if(alpha<.003)discard;
        gl_FragColor=vec4(vSnowColor,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'Fine gently settling snow inside glass';
  points.renderOrder = 5; points.frustumCulled = false;
  let storm = 0;

  return {
    points,
    shake() {
      storm = 1;
      for (let i = 0; i < count; i++) {
        const k = i * 3, angle = rng() * TAU, speed = .20 + rng() * .43;
        // Lift resting powder from its actual landing spot and carry airborne
        // flakes into the same eddy without teleporting them on a second shake.
        const lifted = states[i] !== 0;
        initialOpacity[i] = life[i]; ages[i] = 0; states[i] = 0;
        velocity[k] = Math.cos(angle) * speed - positions[k + 2] * .44;
        velocity[k + 1] = (lifted ? .94 : .28) + rng() * .86;
        velocity[k + 2] = Math.sin(angle) * speed + positions[k] * .44;
      }
    },
    // Optional values are normalized to the tree/window's normal brightness.
    update(time, dt, lighting) {
      if (lighting) {
        if (Number.isFinite(lighting.tree)) material.uniforms.uTree.value = THREE.MathUtils.clamp(lighting.tree, 0, 2.5);
        if (Number.isFinite(lighting.house)) material.uniforms.uHouse.value = THREE.MathUtils.clamp(lighting.house, 0, 2.5);
      }
      if (!(dt > 0)) return;
      storm *= Math.exp(-dt * .31);
      const drag = 1 - Math.exp(-dt * (.92 + storm * .38));
      const verticalDrag = 1 - Math.exp(-dt * 1.14);
      for (let i = 0; i < count; i++) {
        if (states[i] === 2) {
          delays[i] -= dt;
          if (delays[i] <= 0) spawn(i);
          continue;
        }
        ages[i] += dt;
        if (states[i] === 1) {
          life[i] = restLife[i] * (1 - THREE.MathUtils.smoothstep(ages[i], .12, 1.55));
          if (ages[i] > 1.55) {
            states[i] = 2; life[i] = 0; delays[i] = 8 + rng() * 20;
          }
          continue;
        }
        const k = i * 3, phase = phases[i], x = positions[k], z = positions[k + 2];
        const breezeX = Math.sin(time * .63 + phase) * .019 + Math.cos(time * .21 + phase) * .008;
        const breezeZ = Math.cos(time * .54 + phase) * .016;
        const swirlX = storm * (-z * .20 + Math.sin(time * 1.31 + phase) * .09);
        const swirlZ = storm * (x * .20 + Math.cos(time * 1.17 + phase) * .08);
        velocity[k] += (breezeX + swirlX - velocity[k]) * drag;
        velocity[k + 2] += (breezeZ + swirlZ - velocity[k + 2]) * drag;
        const targetFall = -fall[i] * (1 + storm * .22) + Math.sin(time * .77 + phase) * .004;
        velocity[k + 1] += (targetFall - velocity[k + 1]) * verticalDrag;
        positions[k] += velocity[k] * dt;
        positions[k + 1] += velocity[k + 1] * dt;
        positions[k + 2] += velocity[k + 2] * dt;
        let nx = positions[k], ny = positions[k + 1] - CENTER_Y, nz = positions[k + 2];
        const squared = nx * nx + ny * ny + nz * nz;
        if (squared > RADIUS_SQUARED) {
          const distance = Math.sqrt(squared), scale = (RADIUS - .003) / distance;
          positions[k] *= scale; positions[k + 1] = CENTER_Y + ny * scale; positions[k + 2] *= scale;
          nx /= distance; ny /= distance; nz /= distance;
          const outward = velocity[k] * nx + velocity[k + 1] * ny + velocity[k + 2] * nz;
          if (outward > 0) {
            velocity[k] -= nx * outward * 1.12;
            velocity[k + 1] -= ny * outward * 1.12;
            velocity[k + 2] -= nz * outward * 1.12;
          }
        }
        life[i] = THREE.MathUtils.lerp(initialOpacity[i], 1, THREE.MathUtils.smoothstep(ages[i], 0, 1.1))
          * (1 - THREE.MathUtils.smoothstep(ages[i], 69, 74));
        // The expensive terrain query is confined to the lower part of the
        // volume; resting particles cache their landing position until a shake.
        if (positions[k + 1] < 1.40 && positions[k] ** 2 + positions[k + 2] ** 2 < 1.60 ** 2) {
          const floor = terrainHeight(positions[k], positions[k + 2]) + .006;
          if (positions[k + 1] <= floor) {
            positions[k + 1] = floor;
            velocity[k] = velocity[k + 1] = velocity[k + 2] = 0;
            states[i] = 1; ages[i] = 0; restLife[i] = life[i];
          }
        }
        if (ages[i] > 74 && states[i] === 0) spawn(i);
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.aLife.needsUpdate = true;
    },
    resize(height) { material.uniforms.uHeight.value = Math.max(1, height); },
    get storm() { return storm; },
    get stats() {
      let airborne = 0, settling = 0;
      for (const state of states) { if (state === 0) airborne++; else if (state === 1) settling++; }
      return { airborne, settling, resting: count - airborne - settling };
    },
  };
}
