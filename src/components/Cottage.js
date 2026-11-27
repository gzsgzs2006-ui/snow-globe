import * as THREE from 'three';
import { snowMaterial } from '../utils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addWindowBox } from './WindowBox.js';

/** A complete miniature: its back and sides receive the same masonry as its front.
 * Geometry is batched by material so the tiny details do not cost a draw call each.
 */
export function createCottage({ seed = 73 } = {}) {
  const group = new THREE.Group();
  group.name = 'Snow-covered stone cottage';
  group.userData.interactive = 'house';
  let state = seed >>> 0;
  const random = () => ((state = (1664525 * state + 1013904223) >>> 0) / 4294967296);
  const stone = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94 });
  const mortar = new THREE.MeshStandardMaterial({ color: '#524f49', roughness: 1 });
  const timber = new THREE.MeshStandardMaterial({ color: '#3e2c22', roughness: 0.73 });
  const trim = new THREE.MeshStandardMaterial({ color: '#78583f', roughness: 0.66 });
  const shadow = new THREE.MeshStandardMaterial({ color: '#211b19', roughness: 0.95 });
  const snow = snowMaterial();
  const ice = new THREE.MeshStandardMaterial({ color: '#d4e3e8', roughness: 0.38, metalness: 0.04 });
  const brass = new THREE.MeshStandardMaterial({ color: '#b8904c', roughness: 0.39, metalness: 0.72 });
  const pine = new THREE.MeshStandardMaterial({ color: '#223b26', roughness: 0.94 });
  const red = new THREE.MeshPhysicalMaterial({ color: '#9b1c28', roughness: 0.43,
    sheen: 0.35, sheenColor: '#b84b40', sheenRoughness: 0.66 });
  const warmGlass = new THREE.MeshStandardMaterial({
    color: '#865525', emissive: '#ffae53', emissiveIntensity: 2.05, roughness: .35,
  });
  const dimGlass = new THREE.MeshStandardMaterial({
    color: '#75451c', emissive: '#ff963e', emissiveIntensity: 1.60, roughness: .37,
  });
  // All panes in a sash share window coordinates. The lamp is brightest just
  // above sill level and casts softer amber light into the top corners.
  for (const pane of [warmGlass, dimGlass]) {
    pane.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWindow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWindow = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWindow;')
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          vec2 lampDelta = (vWindow - vec2(.42, .39)) * vec2(1.0, 1.35);
          float lampCore = exp(-dot(lampDelta, lampDelta) * 11.0);
          totalEmissiveRadiance *= mix(vec3(.81,.63,.38),vec3(1.30,1.20,.90),lampCore);
        `);
    };
    pane.customProgramCacheKey = () => 'cottage-amber-panes';
  }
  const restingWindowEmission = warmGlass.emissiveIntensity;
  const restingDimEmission = dimGlass.emissiveIntensity;
  // Fine spatial grain complements the actual rubble geometry. This is generated
  // in object space, with no texture download or front-only stone photograph.
  stone.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      varying vec3 vRubblePosition;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vRubblePosition = (instanceMatrix * vec4(position, 1.0)).xyz;
      #else
        vRubblePosition = position;
      #endif
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 vRubblePosition;
      float rubbleHash(vec3 p) {
        p = fract(p * .3183099 + vec3(.1, .2, .3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float rubbleNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(rubbleHash(i), rubbleHash(i+vec3(1,0,0)), f.x),
          mix(rubbleHash(i+vec3(0,1,0)), rubbleHash(i+vec3(1,1,0)), f.x), f.y),
          mix(mix(rubbleHash(i+vec3(0,0,1)), rubbleHash(i+vec3(1,0,1)), f.x),
          mix(rubbleHash(i+vec3(0,1,1)), rubbleHash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      float rubbleFootprint = max(length(dFdx(vRubblePosition)), length(dFdy(vRubblePosition)));
      float rubbleGrain = mix(rubbleNoise(vRubblePosition * 116.0), .5,
        smoothstep(.003, .014, rubbleFootprint));
      float rubbleLayer = rubbleNoise(vRubblePosition * vec3(19., 58., 19.));
      float rubbleWeather = rubbleNoise(vRubblePosition * 17.0);
      diffuseColor.rgb *= .87 + rubbleGrain * .14 + rubbleLayer * .10;
      diffuseColor.rgb *= mix(vec3(.91, .96, 1.01), vec3(1.045, 1.015, .965), rubbleWeather);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor *= .89 + .11 * rubbleGrain;
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec3 rubbleQ0 = dFdx(-vViewPosition);
      vec3 rubbleQ1 = dFdy(-vViewPosition);
      vec3 rubbleR1 = cross(rubbleQ1, normal);
      vec3 rubbleR2 = cross(normal, rubbleQ0);
      float rubbleDet = dot(rubbleQ0, rubbleR1);
      float rubbleHeight = rubbleGrain + rubbleLayer * .27;
      vec3 rubbleGradient = sign(rubbleDet) / max(abs(rubbleDet), .000001)
        * (dFdx(rubbleHeight) * rubbleR1 + dFdy(rubbleHeight) * rubbleR2);
      normal = normalize(normal - rubbleGradient * .0011);
    `);
  };
  stone.customProgramCacheKey = () => 'cottage-rubble-v3';
  // Faint open pores and a satin surface remain visible in the warm grazed light.
  // The coordinates follow the miniature when the complete globe rotates.
  for (const material of [timber, trim]) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `
        #include <common>
        varying vec3 vJoineryPosition;
      `).replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vJoineryPosition = position;
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
        #include <common>
        varying vec3 vJoineryPosition;
      `).replace('#include <color_fragment>', `
        #include <color_fragment>
        float joineryCoord = vJoineryPosition.x * 690. + vJoineryPosition.z * 357.
          + sin(vJoineryPosition.y * 13.) * 3.;
        float joineryFilter = 1. - smoothstep(.7, 3., fwidth(joineryCoord));
        float joineryGrain = sin(joineryCoord) * joineryFilter;
        diffuseColor.rgb *= .96 + .045 * joineryGrain;
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor += .035 * joineryGrain;
      `);
    };
    material.customProgramCacheKey = () => 'cottage-satin-joinery-v1';
  }
  const batches = new Map();
  const temporary = new THREE.Object3D();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const roundBox = new RoundedBoxGeometry(1, 1, 1, 1, 0.11);
  const sphere = new THREE.SphereGeometry(1, 10, 7);
  const cone = new THREE.ConeGeometry(1, 1, 7);

  function add(geometry, material, position, scale = [1, 1, 1], rotation = [0, 0, 0]) {
    temporary.position.set(...position);
    temporary.scale.set(...scale);
    temporary.rotation.set(...rotation);
    temporary.updateMatrix();
    let copy = geometry.clone();
    if (copy.index) {
      const previous = copy;
      copy = copy.toNonIndexed();
      previous.dispose();
    }
    copy.applyMatrix4(temporary.matrix);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(copy);
    return copy;
  }

  // Body and two solid gable ends. The individual stones sit proud of the mortar.
  add(box, mortar, [0, 0.382, 0], [1.06, 0.67, 0.86]);
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-0.53, 0.70);
  gableShape.lineTo(0, 1.16);
  gableShape.lineTo(0.53, 0.70);
  gableShape.closePath();
  const gableGeometry = new THREE.ExtrudeGeometry(gableShape, { depth: 0.86, bevelEnabled: false });
  add(gableGeometry, mortar, [0, 0, -0.43]);
  gableGeometry.dispose();

  const blocks = [];
  function block(x, y, z, w, h, d, side = false) {
    blocks.push({ x, y, z, w, h, d, side, angle: (random() - 0.5) * 0.18,
      tint: random(), variant: Math.floor(random() * 5) });
  }
  function inOpening(x, y, front) {
    if (front && Math.abs(x) < 0.153 && y < 0.59) return true;
    if (y > 0.235 && y < 0.565 && Math.abs(Math.abs(x) - (front ? 0.355 : 0.28)) < 0.12) return true;
    return y > 0.81 && y < 1.05 && Math.abs(x) < 0.105;
  }
  for (const front of [true, false]) {
    const z = front ? 0.443 : -0.443;
    let y = 0.073;
    while (y < 1.12) {
      const rowHeight = 0.065 + random() * 0.045;
      const extent = y <= 0.69 ? 0.55 : Math.max(0, (1.16 - y) / 0.87);
      let cursor = -extent - random() * 0.025;
      while (cursor < extent - 0.025) {
        const width = Math.min(0.10 + random() * 0.115, extent - cursor);
        const x = cursor + width / 2;
        if (width > 0.027 && !inOpening(x, y, front)) {
          block(x, y + (random() - 0.5) * 0.012, z + (random() - 0.5) * 0.013,
            width - 0.004, rowHeight * (0.89 + random() * 0.18), 0.068 + random() * 0.034);
        }
        cursor += width + 0.002;
      }
      y += rowHeight * 0.96;
    }
  }
  for (const side of [-1, 1]) {
    let y = 0.07;
    while (y < 0.70) {
      const rowHeight = 0.073 + random() * 0.035;
      let cursor = -0.45;
      while (cursor < 0.425) {
        const length = Math.min(0.10 + random() * 0.10, 0.46 - cursor);
        const z = cursor + length / 2;
        if (!(Math.abs(z) < 0.16 && y > 0.235 && y < 0.565)) {
          block(side * (0.541 + random() * 0.008), y + (random() - .5) * .008, z,
            0.07 + random() * 0.021, rowHeight * (0.92 + random() * 0.15), length - 0.003, true);
        }
        cursor += length + 0.002;
      }
      y += rowHeight * 0.96;
    }
  }
  // Chimney runs down into the roof, with brickwork on all four faces.
  add(box, mortar, [0.305, 1.172, -0.21], [0.19, 0.365, 0.20]);
  for (let row = 0; row < 6; row++) {
    const y = 1.009 + row * 0.062;
    for (const side of [-1, 1]) {
      for (let col = 0; col < 2; col++) {
        const shift = (col - 0.5) * 0.093 + (random() - .5) * .008;
        block(0.305 + shift, y, -0.21 + side * 0.105, 0.094, 0.058, 0.043);
        block(0.305 + side * 0.101, y, -0.21 + shift, 0.043, 0.058, 0.091, true);
      }
    }
  }
  const tint = new THREE.Color();
  const shadedStone = new THREE.Color('#807c75'), paleStone = new THREE.Color('#baac97');
  const slate = new THREE.Color('#777d80');
  for (let variant = 0; variant < 5; variant++) {
    const rubble = new RoundedBoxGeometry(1, 1, 1, 2, 0.14 + variant * .012);
    const p = rubble.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = Math.sin(x * 9 + y * 7 + variant * 3.1) * Math.cos(z * 8 - y * 6 + variant);
      const face = Math.sin(x * 5.7 + y * 8.1 + variant * 1.7);
      p.setXYZ(i, x * (1 + n * .10) + Math.sin(y * 7 + variant) * .029,
        y * (1 + n * .11) + Math.cos(x * 8 + variant * 2) * .026,
        z * (1 + n * .14) + face * .026);
    }
    rubble.computeVertexNormals();
    const selected = blocks.filter(b => b.variant === variant);
    const masonry = new THREE.InstancedMesh(rubble, stone, selected.length);
    masonry.name = 'Irregular weathered rubble stones';
    selected.forEach((b, i) => {
      temporary.position.set(b.x, b.y, b.z);
      temporary.scale.set(b.w, b.h, b.d);
      temporary.rotation.set(b.side ? b.angle : b.angle * .3, b.angle * .25, b.side ? b.angle * .2 : b.angle);
      temporary.updateMatrix();
      masonry.setMatrixAt(i, temporary.matrix);
      tint.lerpColors(shadedStone, paleStone, b.tint)
        .lerp(slate, variant === 1 ? .34 : .04);
      masonry.setColorAt(i, tint);
    });
    masonry.castShadow = true;
    masonry.receiveShadow = true;
    group.add(masonry);
  }

  // Local window coordinates: +Z faces out. Frames physically project around glass.
  function windowAt(x, y, z, angle = 0, width = 0.186, height = 0.257) {
    const place = (lx, ly, lz) => [x + lx * Math.cos(angle) + lz * Math.sin(angle), y + ly,
      z - lx * Math.sin(angle) + lz * Math.cos(angle)];
    const piece = (mat, p, size) => add(mat === trim ? roundBox : box, mat, place(...p), size, [0, angle, 0]);
    piece(shadow, [0, 0, 0], [width + 0.058, height + 0.056, 0.034]);
    for (let row = 0; row < 3; row++) for (const side of [-1, 1]) {
      const pane = piece((row === 2 && side < 0) || row === 0 ? dimGlass : warmGlass,
        [side * width * .232, (row - 1) * height * .30, .022],
        [width * .43, height * .28, .015]);
      const paneUv = pane.getAttribute('uv');
      for (let i = 0; i < paneUv.count; i++) {
        paneUv.setXY(i, .5 + side * .232 + (paneUv.getX(i) - .5) * .43,
          .5 + (row - 1) * .30 + (paneUv.getY(i) - .5) * .28);
      }
    }
    for (const s of [-1, 1]) {
      piece(trim, [s * width / 2, 0, 0.038], [0.019, height + 0.025, 0.038]);
      piece(trim, [0, s * height / 2, 0.038], [width + 0.026, 0.020, 0.038]);
      // A shallow rebate gives each tiny frame a shadow line and a rounded lip.
      piece(timber, [s * (width / 2 + .013), 0, .023], [.010, height + .044, .024]);
      piece(trim, [s * (width / 2 + .019), 0, .034], [.006, height + .043, .017]);
    }
    piece(trim, [0, 0, 0.043], [0.009, height - 0.012, 0.018]);
    for (const sy of [-1, 1]) piece(trim, [0, sy * height * .15, .043], [width - .01, .009, .018]);
    piece(trim, [0, -height / 2 - 0.021, 0.053], [width + 0.071, 0.027, 0.10]);
    add(sphere, snow, place(0, -height / 2 + 0.002, 0.068), [width * 0.67, 0.021, 0.055], [0, angle, 0]);
    // A single weathered lintel and a projecting sill make the recess legible.
    piece(trim, [0, height / 2 + .017, .014], [width + .065, .025, .033]);
    for (const s of [-1, 1]) add(sphere, brass, place(s * width * .5, height * .42, .059),
      [.0028, .0028, .0018], [0, angle, 0]);
  }
  windowAt(-0.355, 0.397, 0.472);
  windowAt(0.355, 0.397, 0.472);
  windowAt(0, 0.918, 0.472, 0, 0.135, 0.192);
  windowAt(0.28, 0.397, -0.472, Math.PI);
  windowAt(-0.28, 0.397, -0.472, Math.PI);
  windowAt(0, 0.918, -0.472, Math.PI, 0.135, 0.192);
  windowAt(0.572, 0.397, 0, Math.PI / 2, 0.235, 0.257);
  windowAt(-0.572, 0.397, 0, -Math.PI / 2, 0.235, 0.257);
  addWindowBox({ add, roundBox, sphere, timber, trim, shadow, snow, red, brass });

  // Arched plank door, its recess, joints, hinges and a small brass handle.
  add(box, shadow, [0, 0.305, 0.473], [0.284, 0.52, 0.034]);
  const doorShape = new THREE.Shape();
  doorShape.moveTo(-0.118, 0);
  doorShape.lineTo(-0.118, 0.375);
  doorShape.quadraticCurveTo(-0.118, 0.49, 0, 0.49);
  doorShape.quadraticCurveTo(0.118, 0.49, 0.118, 0.375);
  doorShape.lineTo(0.118, 0);
  doorShape.closePath();
  const doorGeometry = new THREE.ExtrudeGeometry(doorShape, { depth: 0.026, bevelEnabled: true,
    bevelSegments: 1, steps: 1, bevelSize: 0.006, bevelThickness: 0.004 });
  add(doorGeometry, timber, [0, 0.065, 0.498]);
  doorGeometry.dispose();
  for (let i = -2; i <= 2; i++) {
    add(box, shadow, [i * 0.041, 0.258, 0.529], [0.003, 0.37, 0.004]);
  }
  for (const y of [0.16, 0.40]) add(box, brass, [-0.083, y, 0.536], [0.054, 0.012, 0.007]);
  add(sphere, brass, [0.078, 0.29, 0.548], [0.012, 0.012, 0.015]);
  add(roundBox, mortar, [0, 0.055, 0.58], [0.36, 0.10, 0.23]);
  add(roundBox, mortar, [0, 0.014, 0.69], [0.44, 0.048, 0.24]);
  add(sphere, snow, [-0.132, 0.107, 0.62], [0.10, 0.018, 0.1]);
  add(sphere, snow, [0.135, 0.062, 0.73], [0.12, 0.025, 0.11]);

  // Solid roof timbers under a continuous, uneven snow shell.
  const slope = Math.atan2(0.51, 0.66);
  for (const side of [-1, 1]) {
    add(box, timber, [side * 0.33, 0.925, 0], [0.845, 0.061, 1.12], [0, 0, -side * slope]);
  }
  function snowRoof(side) {
    const nx = 22, nz = 34, positions = [], indices = [];
    for (let layer = 0; layer < 2; layer++) {
      for (let ix = 0; ix <= nx; ix++) {
        const t = ix / nx;
        for (let iz = 0; iz <= nz; iz++) {
          const rawZ = (iz / nz - .5) * 1.155;
          const edge = .701 + Math.sin(rawZ * 19.2 + .7) * .010 + Math.sin(rawZ * 37.7 - 1.3) * .006;
          const x = t * edge;
          const z = rawZ + Math.sign(rawZ) * Math.pow(Math.abs(rawZ) / .578, 9)
            * (.011 + Math.sin(x * 26.3) * .011 + Math.sin(x * 48.1 + 1) * .006);
          const billow = Math.sin(z * 12.1 + x * 11.3) * .011
            + Math.sin(z * 23.7 - x * 19.1) * .006 + Math.cos(z * 6.1 + x * 27.2) * .007;
          const roundedEdge = Math.pow(t, 16) * (.027 + Math.sin(z * 24.6 + 1.2) * .011);
          const frontRounding = Math.pow(Math.abs(rawZ) / .578, 16) * .013;
          const depth = layer ? .021 : .101 + billow - roundedEdge - frontRounding;
          const y = 1.184 - x * .774 + depth;
          positions.push(side * x, y, z);
        }
      }
    }
    const row = nz + 1, offset = (nx + 1) * row;
    const quad = (a, b, c, d, flip = false) => indices.push(...(flip ? [a,c,b,a,d,c] : [a,b,c,a,c,d]));
    for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
      const a = ix * row + iz;
      quad(a, a + 1, a + row + 1, a + row, side < 0);
      quad(a + offset, a + row + offset, a + row + 1 + offset, a + 1 + offset, side < 0);
    }
    for (let ix = 0; ix < nx; ix++) {
      const a = ix * row;
      quad(a, a + row, a + row + offset, a + offset, side < 0);
      const b = a + nz;
      quad(b, b + offset, b + row + offset, b + row, side < 0);
    }
    for (let iz = 0; iz < nz; iz++) {
      quad(iz, iz + offset, iz + offset + 1, iz + 1, side < 0);
      const a = nx * row + iz;
      quad(a, a + 1, a + 1 + offset, a + offset, side < 0);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    add(geometry, snow, [0, 0, 0]);
    geometry.dispose();
  }
  snowRoof(-1);
  snowRoof(1);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const z = -.54 + random() * 1.08;
      const length = .023 + Math.pow(random(), 1.4) * .066;
      add(cone, ice, [side * (.696 + random() * .008), .664 - length / 2, z],
        [.004 + random() * .004, length, .004 + random() * .003], [0, 0, Math.PI]);
    }
    // Exposed rafter ends beneath the continuous snow overhang.
    for (let i = 0; i < 5; i++) {
      const z = -.45 + i * .225;
      add(box, timber, [side * .59, .698, z], [.16, .044, .033], [0, 0, -side * slope]);
    }
  }
  for (const z of [-0.577, 0.577]) {
    // A carved fascia under each sloping edge of the roof.
    for (const side of [-1, 1]) {
      add(box, trim, [side * 0.333, 0.93, z - Math.sign(z) * 0.027], [0.86, 0.032, 0.025], [0, 0, -side * slope]);
      add(box, timber, [side * .333, .912, z - Math.sign(z) * .016], [.85, .012, .023], [0, 0, -side * slope]);
    }
  }

  add(box, shadow, [0.305, 1.365, -0.21], [0.17, 0.018, 0.16]);
  add(roundBox, mortar, [0.305, 1.35, -0.21], [0.245, 0.055, 0.249]);
  add(sphere, snow, [0.299, 1.399, -0.215], [0.145, 0.051, 0.143]);
  for (let i = 0; i < 5; i++) {
    const a = random() * Math.PI * 2;
    add(sphere, snow, [0.305 + Math.cos(a) * .103, 1.383 + random() * .013, -.21 + Math.sin(a) * .105],
      [.032 + random() * .015, .022 + random() * .017, .031 + random() * .015]);
  }

  // Dense dimensional wreath, red berries and a silk bow above the door.
  const wreath = new THREE.TorusGeometry(0.086, 0.020, 5, 22);
  add(wreath, pine, [0, 0.611, 0.542]);
  wreath.dispose();
  for (let i = 0; i < 23; i++) {
    const a = i / 23 * Math.PI * 2;
    add(sphere, pine, [Math.cos(a) * 0.086, 0.611 + Math.sin(a) * 0.086, 0.548],
      [0.020, 0.027, 0.019], [0, 0, -a]);
    if (i % 4 === 0) add(sphere, red, [Math.cos(a) * 0.085, 0.611 + Math.sin(a) * 0.085, 0.57], [0.008, 0.008, 0.008]);
  }
  for (const side of [-1, 1]) {
    const bowLoop = new THREE.TorusGeometry(0.022, 0.008, 5, 12);
    add(bowLoop, red, [side * 0.024, 0.687, 0.58], [1.18, 0.69, 0.55], [0, 0, side * 0.4]);
    bowLoop.dispose();
    add(box, red, [side * 0.016, 0.652, 0.58], [0.014, 0.048, 0.008], [0, 0, side * 0.35]);
  }
  add(sphere, red, [0, 0.683, 0.584], [0.013, 0.012, 0.009]);

  // A tiny brass wall lantern, with a warm pane and cage rather than a halo sprite.
  add(box, brass, [-0.178, 0.542, 0.525], [0.014, 0.079, 0.019]);
  add(box, brass, [-0.178, 0.577, 0.562], [0.014, 0.012, 0.085]);
  add(box, warmGlass, [-0.178, 0.52, 0.589], [0.040, 0.060, 0.037]);
  add(cone, brass, [-0.178, 0.566, 0.589], [0.037, 0.026, 0.032], [0, Math.PI / 4, 0]);
  for (const x of [-0.202, -0.154]) for (const z of [0.567, 0.611]) {
    add(box, brass, [x, 0.521, z], [0.005, 0.072, 0.005]);
  }
  add(box, brass, [-0.178, 0.484, 0.589], [0.057, 0.011, 0.054]);

  // Low drifts hide the foundation and integrate the cottage with the terrain.
  for (let i = 0; i < 23; i++) {
    const a = i / 23 * Math.PI * 2;
    const x = Math.cos(a) * 0.565;
    const z = Math.sin(a) * 0.48;
    if (z > 0.25 && Math.abs(x) < 0.26) continue;
    add(sphere, snow, [x, 0.055, z], [0.065 + random() * 0.045, 0.05 + random() * 0.032, 0.07 + random() * 0.025]);
  }

  for (const [material, geometries] of batches) {
    const geometry = mergeGeometries(geometries, false);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = material !== warmGlass;
    mesh.receiveShadow = true;
    mesh.name = material === warmGlass ? 'Cottage warm windows' : 'Cottage details';
    group.add(mesh);
    geometries.forEach(g => g.dispose());
  }
  roundBox.dispose();
  box.dispose();
  sphere.dispose();
  cone.dispose();

  const light = new THREE.PointLight('#ffae5a', .65, 1.58, 2);
  light.name = 'Cottage window glow';
  light.position.set(-.255, .425, .85);
  group.add(light);
  let warmth = 0, targetWarmth = 0;

  return {
    group, light,
    activate() { targetWarmth = targetWarmth > 0.5 ? 0 : 1; },
    update(time, dt = 1 / 60) {
      warmth = THREE.MathUtils.damp(warmth, targetWarmth, 2.4, dt);
      warmGlass.emissiveIntensity = restingWindowEmission + warmth * 1.15 + Math.sin(time * 2.1) * 0.025;
      dimGlass.emissiveIntensity = restingDimEmission + warmth * 0.95;
      light.intensity = .65 + warmth * .60;
    },
  };
}
