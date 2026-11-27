import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Kept independent of the globe so a GLB pedestal can replace this component.
export function createPedestal() {
  const group = new THREE.Group();
  group.name = 'Carved walnut pedestal';

  const grain = makeWalnutTextures();
  const walnut = new THREE.MeshPhysicalMaterial({
    color: 0x62412d, map: grain.colour, bumpMap: grain.finish, bumpScale: 0.006,
    roughness: 0.62, roughnessMap: grain.finish, metalness: 0,
    clearcoat: 0.28, clearcoatRoughness: 0.26, envMapIntensity: 0.78,
  });
  const carving = new THREE.MeshStandardMaterial({
    color: 0x785238, roughness: 0.56, metalness: 0.32,
    envMapIntensity: 0.67, vertexColors: true,
  });
  const bronze = new THREE.MeshStandardMaterial({
    color: 0x826448, roughness: 0.46, metalness: 0.69,
    envMapIntensity: 0.65,
  });
  const wornBronze = new THREE.MeshStandardMaterial({
    color: 0xc19a6b, roughness: 0.38, metalness: 0.69,
    envMapIntensity: 0.91, vertexColors: true,
  });
  // The dark patina stays in the hollows, while fingers have gently polished
  // only the folds. This changes the reflection as the real relief turns.
  for (const material of [carving, wornBronze]) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `
        #include <common>
        attribute float reliefWear;
        varying float vReliefWear;
      `).replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vReliefWear = reliefWear;
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
        #include <common>
        varying float vReliefWear;
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(.69, .25, vReliefWear);
      `);
    };
    material.customProgramCacheKey = () => 'rubbed-antique-relief-v1';
  }
  const dark = new THREE.MeshStandardMaterial({ color: 0x26180f, roughness: 0.7 });
  const snow = new THREE.MeshStandardMaterial({ color: 0xe2edfa, roughness: 0.91 });

  const profile = [
    [0, 0.042], [1.47, 0.042], [1.61, 0.05], [1.70, 0.073],
    [1.765, 0.11], [1.78, 0.14], [1.773, 0.168], [1.742, 0.19],
    [1.69, 0.205], [1.67, 0.224], [1.64, 0.235], [1.615, 0.253],
    [1.575, 0.30], [1.555, 0.355], [1.555, 0.405], [1.57, 0.456],
    [1.60, 0.494], [1.64, 0.514], [1.67, 0.535], [1.68, 0.558],
    [1.677, 0.58], [1.657, 0.60], [1.625, 0.616], [1.602, 0.627],
    [1.604, 0.642], [1.59, 0.66], [1.54, 0.672], [0, 0.672],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 144), walnut);
  body.name = 'Turned solid walnut';
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Very narrow antique metal inlays; the walnut remains the dominant surface.
  for (const [radius, y, tube] of [
    [1.77, 0.145, 0.009], [1.686, 0.218, 0.009],
    [1.61, 0.276, 0.008], [1.625, 0.50, 0.008],
    [1.676, 0.559, 0.011], [1.602, 0.645, 0.008],
  ]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 144), bronze);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  // Shadow grooves above and below the carved frieze.
  for (const [radius, y] of [[1.635, 0.247], [1.612, 0.506]]) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 8, 128), dark);
    groove.rotation.x = Math.PI / 2;
    groove.position.y = y;
    group.add(groove);
  }

  const raised = [];
  const ridges = [];
  const repeats = 13;
  for (let i = 0; i < repeats; i++) {
    const variation = Math.sin(i * 2.17 + 0.7);
    const angle = (i / repeats) * Math.PI * 2 + variation * 0.003;
    const prototype = makeScroll(variation);
    const width = 1.53 + Math.cos(i * 1.87) * 0.035;
    const height = 0.97 + Math.sin(i * 1.61) * 0.025;
    for (const geometry of prototype.raised) {
      raised.push(wrapRelief(geometry, angle, width, height, variation, false));
    }
    for (const geometry of prototype.ridges) {
      ridges.push(wrapRelief(geometry, angle, width, height, variation, true));
    }
  }
  const leaves = new THREE.Mesh(mergeGeometries(raised, false), carving);
  const ribs = new THREE.Mesh(mergeGeometries(ridges, false), wornBronze);
  leaves.name = 'Thirteen curved acanthus and volute relief panels';
  ribs.name = 'Softly worn edges of the carved scrollwork';
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  group.add(leaves, ribs);
  [...raised, ...ridges].forEach(g => g.dispose());

  // Four felt feet also make the underside complete when examined from below.
  const footGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.035, 20);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    const foot = new THREE.Mesh(footGeo, dark);
    foot.position.set(Math.cos(a) * 1.12, 0.026, Math.sin(a) * 1.12);
    group.add(foot);
  }

  let randomState = 781;
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  const frost = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), snow, 240);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < frost.count; i++) {
    const a = random() * Math.PI * 2;
    const radius = 1.57 + random() * 0.058;
    const size = 0.004 + Math.pow(random(), 1.8) * 0.017;
    dummy.position.set(Math.sin(a) * radius, 0.658 + random() * 0.016, Math.cos(a) * radius);
    dummy.scale.set(size * (1 + random()), size * 0.38, size);
    dummy.updateMatrix();
    frost.setMatrixAt(i, dummy.matrix);
  }
  frost.instanceMatrix.needsUpdate = true;
  frost.name = 'Snow caught in upper moulding';
  group.add(frost);
  return group;
}

function makeScroll(variation = 0) {
  const raised = [];
  const ridges = [];
  const curve = (points, radius, collection) => {
    const path = new THREE.CatmullRomCurve3(points.map(([x, y, z = 0.022]) =>
      new THREE.Vector3(x, y, z)));
    collection.push(new THREE.TubeGeometry(path, 20, radius, 5, false));
  };
  const leaf = (start, end, width, bend) => {
    raised.push(makeLeaf(start, end, width, bend));
    const mx = (start[0] + end[0]) / 2 + bend;
    const my = (start[1] + end[1]) / 2;
    // Highlight only the elevated centre of the fold, not an outline of every
    // leaf; the dark valleys give the frieze its hand-carved depth.
    curve([
      [start[0] * 0.78 + end[0] * 0.22, start[1] * 0.78 + end[1] * 0.22, 0.045],
      [mx, my, 0.065],
      [start[0] * 0.19 + end[0] * 0.81, start[1] * 0.19 + end[1] * 0.81, 0.047],
    ], 0.0017, ridges);
  };

  // Broad C-scrolls curl over in depth, with acanthus sprigs growing from their
  // undersides. The two sides differ gently rather than forming a stamped lily.
  for (const s of [-1, 1]) {
    const asymmetry = 1 + s * (0.035 + variation * 0.025);
    const points = [
      [0, -0.091, 0.022], [s * 0.065, -0.089, 0.028],
      [s * 0.153, -0.061, 0.035], [s * 0.211, -0.003, 0.043],
      [s * 0.210, 0.065, 0.047], [s * 0.167, 0.099, 0.052],
      [s * 0.125, 0.080, 0.057], [s * 0.120, 0.037, 0.063],
      [s * 0.149, 0.017, 0.069], [s * 0.176, 0.035, 0.073],
      [s * 0.165, 0.059, 0.073], [s * 0.150, 0.050, 0.069],
    ].map(([x, y, z]) => [x * asymmetry, y, z]);
    raised.push(makeVolute(points));
    curve([
      [s * 0.07 * asymmetry, -0.09, 0.039],
      [s * 0.18 * asymmetry, -0.038, 0.051],
      [s * 0.218 * asymmetry, 0.03, 0.064],
      [s * 0.187 * asymmetry, 0.087, 0.068],
      [s * 0.142 * asymmetry, 0.085, 0.072],
    ], 0.0022, ridges);
    leaf([s * 0.012, -0.082], [s * (0.077 + variation * 0.006), 0.102], 0.036, s * 0.026);
    leaf([s * 0.058, -0.076], [s * 0.120, 0.031], 0.031, -s * 0.014);
    leaf([s * 0.157, -0.049], [s * 0.235, 0.038], 0.030, s * 0.018);
    leaf([s * 0.070, -0.075], [s * 0.204, -0.098], 0.024, s * 0.012);
    leaf([s * 0.197, 0.025], [s * 0.233, 0.104], 0.022, -s * 0.014);
  }
  leaf([0, -0.092], [0.008 + variation * 0.006, 0.116], 0.031, -0.012);
  return { raised, ridges };
}

function makeVolute(points) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const positions = [], uvs = [], indices = [];
  const rows = 48, sides = 12;
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const centre = path.getPoint(t);
    const tangent = path.getTangent(t);
    const perpendicular = new THREE.Vector2(-tangent.y, tangent.x).normalize();
    const width = (0.009 + Math.sin(t * Math.PI * 0.94) * 0.007) * (1 - Math.pow(t, 6) * 0.72);
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * Math.PI * 2;
      // A small raised arris follows the scroll's top. Its two soft flutes
      // catch separate reflections instead of looking like an extruded wire.
      const flute = 1 + .10 * Math.cos(angle * 3) * Math.sin(t * Math.PI);
      positions.push(
        centre.x + perpendicular.x * Math.cos(angle) * width,
        centre.y + perpendicular.y * Math.cos(angle) * width,
        centre.z + Math.sin(angle) * width * 0.83 * flute,
      );
      uvs.push(side / sides, t);
      if (row < rows && side < sides) {
        const a = row * (sides + 1) + side, b = a + sides + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function wrapRelief(geometry, originAngle, width, height, variation, ridge) {
  const positions = geometry.attributes.position;
  const colours = new Float32Array(positions.count * 3);
  const wear = new Float32Array(positions.count);
  for (let i = 0; i < positions.count; i++) {
    const localX = positions.getX(i), depth = positions.getZ(i);
    const y = 0.375 + positions.getY(i) * height;
    const angle = originAngle + localX * width / 1.565;
    // Account for the concave turned profile: the entire widened relief hugs
    // the pedestal, rather than its outer corners floating off a flat panel.
    const radius = friezeRadius(y) + depth * 1.14 + 0.002;
    positions.setXYZ(i, Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    const rubbed = THREE.MathUtils.smoothstep(depth, .018, .073);
    const patina = .74 + variation * .032 + Math.sin(localX * 58 + y * 71) * .025;
    const brightness = ridge ? .86 + variation * .04 : patina + rubbed * .33;
    colours.set([brightness, brightness * (.955 + .035 * rubbed), brightness * (.91 + .055 * rubbed)], i * 3);
    wear[i] = THREE.MathUtils.clamp(.10 + rubbed * .80 + variation * .035, 0, 1);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('reliefWear', new THREE.BufferAttribute(wear, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function friezeRadius(y) {
  const samples = [[0.235, 1.64], [0.253, 1.615], [0.30, 1.575], [0.355, 1.555], [0.405, 1.555], [0.456, 1.57], [0.494, 1.60], [0.514, 1.64]];
  if (y <= samples[0][0]) return samples[0][1];
  for (let i = 1; i < samples.length; i++) {
    if (y <= samples[i][0]) {
      const a = samples[i - 1], b = samples[i];
      return THREE.MathUtils.lerp(a[1], b[1], (y - a[0]) / (b[0] - a[0]));
    }
  }
  return samples.at(-1)[1];
}

function makeLeaf(start, end, width, bend) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const rows = 18;
  const columns = 10;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  const px = -dy / length;
  const py = dx / length;
  for (let side = 0; side < 2; side++) {
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const envelope = Math.pow(Math.sin(Math.PI * t), 0.72);
      for (let column = 0; column <= columns; column++) {
        const v = column / columns * 2 - 1;
        const cut = 1 + 0.16 * Math.sin(t * Math.PI * 9) - 0.045 * Math.cos(t * Math.PI * 15);
        const x = start[0] + dx * t + Math.sin(Math.PI * t) * bend + px * v * width * envelope * cut;
        const y = start[1] + dy * t + py * v * width * envelope * cut;
        const folded = .032 * Math.pow(1 - Math.abs(v), .78);
        // Fine veins are cut into the leaf's curved surface, so their shading
        // and silhouettes remain coherent from oblique and rear views.
        const vein = .0032 * Math.sin(t * Math.PI * 10 - Math.abs(v) * 2.7)
          * Math.sin(Math.abs(v) * Math.PI) * envelope;
        const z = .014 + (side === 0 ? envelope * (.022 + folded) + vein
          + Math.pow(t, 6) * .013 : 0);
        positions.push(x, y, z);
        uvs.push(column / columns, t);
      }
    }
  }
  const stride = columns + 1;
  const offset = (rows + 1) * stride;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * stride + column;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
      indices.push(a + offset, a + 1 + offset, b + offset, b + offset, a + 1 + offset, b + 1 + offset);
    }
    for (const column of [0, columns]) {
      const a = row * stride + column;
      const b = a + stride;
      indices.push(a, a + offset, b, b, a + offset, b + offset);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeWalnutTextures() {
  const width = 1024;
  const height = 256;
  const pixels = new Uint8Array(width * height * 4);
  const finish = new Uint8Array(pixels.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width * Math.PI * 2;
      const v = y / height;
      const bend = Math.sin(u * 3 + v * 5) * 1.7 + Math.sin(u * 7 - v * 3) * .4;
      const figure = Math.sin(u * 2 + Math.sin(v * 7)) * .035;
      const longGrain = Math.sin(v * 132 + bend) * .045;
      const fine = Math.sin(v * 510 + bend * 5 + Math.sin(u * 2) * 3) * .020;
      const pore = Math.pow(Math.max(0, Math.sin(v * 710 + bend * 6)), 16)
        * Math.pow(Math.max(0, Math.sin(u * 37 + Math.sin(v * 16))), 5);
      const noise = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      const speckle = noise - Math.floor(noise);
      const value = .81 + figure + longGrain + fine - pore * .08 + speckle * .024;
      const index = (y * width + x) * 4;
      pixels[index] = Math.min(255, 225 * value);
      pixels[index + 1] = Math.min(255, 191 * value);
      pixels[index + 2] = Math.min(255, 156 * value);
      pixels[index + 3] = 255;
      // Independent, linear channels. The red channel describes actual pores;
      // the green channel leaves irregular satin and polished areas in the wax.
      finish[index] = 255 * (.53 + fine * 1.2 - pore * .20 + speckle * .025);
      finish[index + 1] = 255 * (.80 + figure + longGrain * 1.3 + pore * .11);
      finish[index + 2] = 255;
      finish[index + 3] = 255;
    }
  }
  const texture = data => {
    const result = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    result.needsUpdate = true;
    result.minFilter = THREE.LinearMipmapLinearFilter;
    result.magFilter = THREE.LinearFilter;
    result.generateMipmaps = true;
    result.anisotropy = 4;
    return result;
  };
  const colour = texture(pixels);
  colour.colorSpace = THREE.SRGBColorSpace;
  return { colour, finish: texture(finish) };
}
