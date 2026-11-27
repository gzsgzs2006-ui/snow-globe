import * as THREE from 'three';
import { snowMaterial } from '../utils.js';
import { createTreeKeepsakes } from './TreeKeepsakes.js';

/** Radial spruce with curved wooden boughs, needle-covered twigs and draped snow.
 * Every view is modelled. Repeated details are instanced, without alpha cards.
 */
export function createChristmasTree({ height = 2.65, radius = 0.90, decorated = true, seed = 417 } = {}) {
  const group = new THREE.Group();
  group.name = decorated ? 'Christmas tree' : 'Snow-covered spruce';
  if (decorated) group.userData.interactive = 'tree';
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const rand = (a, b) => a + random() * (b - a);
  const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const up = v(0, 1, 0);
  const identity = new THREE.Quaternion();
  // Tiny foreground firs occupy only a few dozen pixels. Keep their branches
  // genuinely three-dimensional while matching needle density to that scale.
  const tiny = !decorated && height < 0.8;
  const detail = decorated
    ? { levels: 11, branches: 10, sprays: 8, nodes: 5, around: 4, leader: 22, branchSegments: 5, woodSides: 4, twigRows: 5, twigSides: 4, snowRows: 17, snowColumns: 9, coreRows: 45, coreSides: 53 }
    : tiny
      ? { levels: 5, branches: 5, sprays: 3, nodes: 2, around: 3, leader: 8, branchSegments: 3, woodSides: 3, twigRows: 4, twigSides: 3, snowRows: 7, snowColumns: 5, coreRows: 13, coreSides: 17 }
      : { levels: 7, branches: 7, sprays: 4, nodes: 3, around: 3, leader: 12, branchSegments: 4, woodSides: 4, twigRows: 5, twigSides: 3, snowRows: 9, snowColumns: 5, coreRows: 23, coreSides: 25 };
  const treeTop = height * (decorated ? 0.887 : 0.994);
  const foliageMat = new THREE.MeshStandardMaterial({ color: decorated ? '#3a5134' : '#31462c', roughness: 0.86 });
  const coreMat = new THREE.MeshStandardMaterial({ color: decorated ? '#30432b' : '#293c35', roughness: 0.95 });
  const needleMat = new THREE.MeshStandardMaterial({ color: decorated ? '#58724d' : '#496047', roughness: decorated ? 0.64 : 0.77, metalness: 0, envMapIntensity: 0.7 });
  const snowMat = snowMaterial();
  const barkMat = new THREE.MeshStandardMaterial({ color: '#493323', roughness: 0.95 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#c39844', metalness: 0.82, roughness: 0.26 });
  const branches = [], twigFoliage = [], needles = [], snowCaps = [], reds = [], golds = [], caps = [], hooks = [];
  const lowerTips = [];

  // The inner foliage only fills the shaded branch roots. A recessed whorl
  // profile leaves depth between the individually modelled needle sprays.
  const core = new THREE.Mesh(makeCoreGeometry(height, radius * (decorated ? .86 : 1), treeTop, detail.coreRows, detail.coreSides, detail.levels), coreMat);
  core.castShadow = core.receiveShadow = true;
  group.add(core);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.026, radius * 0.063, treeTop * 0.93, 10), barkMat);
  trunk.position.y = treeTop * 0.465;
  trunk.castShadow = true;
  group.add(trunk);

  const segment = (a, b, r, list = branches) => {
    const dir = b.clone().sub(a);
    list.push({ p: a.clone().add(b).multiplyScalar(0.5), q: new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()), s: v(r, dir.length(), r) });
  };
  const alongZ = (a, b, sx, sy, list) => {
    const m = new THREE.Matrix4().lookAt(b, a, up);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    list.push({ p: a.clone(), q, s: v(sx, sy, a.distanceTo(b)), c: rand(0.72, 1.03) });
    return q;
  };
  const addNeedle = (root, direction, length, width) => {
    needles.push({ p: root, q: new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()), s: v(width, length, width), c: new THREE.Color().setRGB(rand(0.65, 0.94), rand(0.70, 1.03), rand(0.57, 0.85)) });
  };
  const needleTwig = (a, b, thickness, shade = 1) => {
    const dir = b.clone().sub(a).normalize();
    const side = v(-dir.z, 0, dir.x).normalize();
    const normal = new THREE.Vector3().crossVectors(dir, side).normalize();
    const length = a.distanceTo(b);
    segment(a, b, thickness);
    const sprigWidth = decorated ? .0074 : .011;
    alongZ(a, b, height * sprigWidth * shade, height * .0055 * shade, twigFoliage);
    const { nodes, around } = detail;
    for (let n = 0; n < nodes; n++) {
      const t = (n + rand(0.12, 0.78)) / nodes;
      const p = a.clone().lerp(b, t);
      for (let j = 0; j < around; j++) {
        const angle = j / around * Math.PI * 2 + n * 2.12;
        const outward = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(normal, Math.sin(angle));
        outward.addScaledVector(dir, rand(0.4, 1.1));
        const needleLength = height * rand(0.009, 0.016) * (0.85 + 0.25 * Math.sin(t * Math.PI));
        addNeedle(p.clone(), outward, Math.min(needleLength, length * 0.32), height * rand(0.0007, 0.00125));
      }
    }
    addNeedle(b.clone().addScaledVector(dir, -height * 0.008), dir, height * 0.023, height * 0.001);
  };
  const snowPatch = (a, b, width, thickness) => {
    const m = new THREE.Matrix4().lookAt(b, a, up);
    snowCaps.push({ p: a, q: new THREE.Quaternion().setFromRotationMatrix(m), s: v(width, thickness, a.distanceTo(b)), c: rand(0.91, 1) });
  };

  // Uneven branch heights and curved, upturned tips avoid the horizontal shelf pattern.
  const { levels } = detail;
  for (let tier = 0; tier < levels; tier++) {
    const p = tier / (levels - 1);
    const nominalY = treeTop * (0.15 + p * 0.77);
    const reach = radius * Math.pow(1 - p * 0.92, 0.83);
    const count = Math.round(detail.branches - p * (tiny ? 2 : 3));
    const startAngle = tier * 2.39996;
    for (let j = 0; j < count; j++) {
      const angle = startAngle + j / count * Math.PI * 2 + rand(-0.18, 0.18);
      const d = v(Math.cos(angle), 0, Math.sin(angle));
      const side = v(-d.z, 0, d.x);
      const y = nominalY + height * rand(-0.034, 0.034);
      const l = reach * rand(0.81, 1.03);
      const droop = height * (0.021 + (1 - p) * rand(0.023, 0.055));
      const curl = height * rand(0.012, 0.027);
      const bend = height * rand(-0.015, 0.015);
      const point = (t) => {
        const q = d.clone().multiplyScalar(l * t).addScaledVector(side, Math.sin(t * Math.PI) * bend);
        q.y = y - droop * Math.sin(t * Math.PI * 0.56) + curl * Math.pow(t, 4);
        return q;
      };
      for (let k = 0; k < detail.branchSegments; k++) segment(point(k / detail.branchSegments), point((k + 1) / detail.branchSegments), height * (0.0045 - k / detail.branchSegments * 0.00325) * (1 - p * 0.5));

      // Fern-like lateral twigs grow in staggered pairs, each with radial real needles.
      const { sprays } = detail;
      for (let k = 0; k < sprays; k++) {
        const t = 0.13 + k / sprays * 0.82;
        for (const sign of [-1, 1]) {
          const start = point(t + rand(-0.022, 0.022));
          const length = l * (0.35 - t * 0.20) * rand(0.86, 1.19);
          const end = start.clone().addScaledVector(d, length * rand(0.38, 0.62)).addScaledVector(side, sign * length * 0.82);
          end.y += height * rand(-0.025, 0.023) + (k / sprays) * height * 0.01;
          if (decorated) {
            const mid = start.clone().lerp(end, 0.55);
            mid.y -= height * 0.005;
            needleTwig(start, mid, height * 0.0016);
            needleTwig(mid, end, height * 0.0010, 0.78);
          } else needleTwig(start, end, height * 0.0013, 0.9);
          // A few fine forks give the outer silhouette tiny jagged green fingers.
          if (k > 2 && (j + k) % 2 === 0) {
            const fork = start.clone().lerp(end, 0.64);
            const forkEnd = fork.clone().addScaledVector(side, sign * length * 0.20).addScaledVector(d, length * 0.30);
            forkEnd.y += height * 0.007;
            needleTwig(fork, forkEnd, height * 0.0008, 0.66);
          }
          // Narrow snow only on selected upper-facing twigs; no detached white beads.
          if (k > 1 && k < sprays - 1 && random() < (decorated ? 0.15 : 0.075)) {
            const a = start.clone().lerp(end, 0.16).add(v(0, height * 0.006, 0));
            const b = start.clone().lerp(end, 0.91).add(v(0, height * 0.006, 0));
            snowPatch(a, b, height * rand(0.009, 0.015), height * rand(0.0035, 0.006));
          }
        }
      }
      needleTwig(point(0.76), point(1.03), height * 0.0017, 0.85);

      // Thin, continuous, irregular snow ribbons sit on the boughs and hang at the tips.
      if (random() < (decorated ? 0.75 : 0.94)) {
        const from = rand(0.15, 0.36), to = rand(0.85, 1.02);
        const a = point(from).add(v(0, height * 0.009, 0));
        const b = point(to).add(v(0, height * 0.007, 0));
        const width = l * (decorated ? rand(0.078, 0.125) : rand(0.105, 0.165));
        const thickness = height * (decorated ? rand(0.013, 0.020) : rand(0.015, 0.025));
        snowPatch(a, b, width, thickness);
        // The snow follows the lateral sprays as they fork off the central bough.
        // Their tips droop separately, breaking up the smooth oval silhouette.
        for (const sign of [-1, 1]) {
          const offset = ((tier + j) % 3) * .032;
          const start = point(.43 + sign * offset);
          start.y += height * .008;
          const end = point(.67 + sign * offset).addScaledVector(side, sign * l * .20);
          end.y -= thickness * .24;
          snowPatch(start, end, width * (decorated ? .58 : .72), thickness * .68);
        }
      }
      const hasBauble = decorated && tier > 0 && tier < levels - 2 && random() < 0.46;
      if (hasBauble) {
        const at = rand(0.68, 0.91);
        const b = point(at);
        const r = height * rand(0.018, 0.025) * (1 - p * 0.23);
        b.y -= r * 0.92 + height * 0.009;
        const ball = { p: b, q: identity, s: v(r, r, r), c: new THREE.Color().setRGB(rand(.82, 1), rand(.83, .98), rand(.83, .98)) };
        (random() < 0.83 ? reds : golds).push(ball);
        caps.push({ p: b.clone().add(v(0, r * 0.98, 0)), q: identity, s: v(r * 0.25, r * 0.22, r * 0.25) });
        segment(b.clone().add(v(0, r * 1.08, 0)), point(at), height * 0.00075, hooks);
      }
      if (decorated && tier >= 2 && tier <= 5 && d.z > 0) {
        lowerTips.push({ tip: point(.76).lerp(point(1.03), .96), hasBauble });
      }
    }
  }
  // The narrow leader closes the crown without leaving a bare cylinder under the star.
  for (let i = 0; i < detail.leader; i++) {
    const angle = i * 2.39996;
    const y = treeTop * (0.87 + i / detail.leader * 0.095);
    const r = radius * (0.105 - i / detail.leader * 0.084);
    const a = v(0, y, 0), b = v(Math.cos(angle) * r, y + height * 0.03, Math.sin(angle) * r);
    needleTwig(a, b, height * 0.0013, 0.8);
  }

  addInstances(group, new THREE.CylinderGeometry(0.55, 1, 1, detail.woodSides), barkMat, branches, true);
  addInstances(group, makeTwigGeometry(detail.twigRows, detail.twigSides), foliageMat, twigFoliage, false);
  addInstances(group, makeNeedleGeometry(), needleMat, needles, false);
  const branchSnow = makeSnowCapGeometry(detail.snowRows, detail.snowColumns);
  addInstances(group, branchSnow, snowMat, snowCaps, true);

  let glowMat, starLightMat, starMat, light;
  const snowLamplight = { value: 1 };
  let brightness = 0.68, target = 0.68;
  if (decorated) {
    const redMat = new THREE.MeshPhysicalMaterial({ color: '#bd1527', metalness: 0.32, roughness: 0.19, clearcoat: 1, clearcoatRoughness: 0.055, envMapIntensity: 1.18 });
    const goldBallMat = new THREE.MeshStandardMaterial({ color: '#bd9956', metalness: 0.87, roughness: 0.26 });
    addInstances(group, new THREE.SphereGeometry(1, 24, 16), redMat, reds, true);
    addInstances(group, new THREE.SphereGeometry(1, 14, 10), goldBallMat, golds, true);
    addInstances(group, makeBaubleCap(), goldMat, caps, false);
    addInstances(group, new THREE.CylinderGeometry(1, 1, 1, 4), goldMat, hooks, false);

    const points = [], bulbs = [];
    const turns = 5.35;
    for (let i = 0; i <= 330; i++) {
      const t = i / 330;
      const angle = t * Math.PI * 2 * turns + 0.6;
      // The wire rests on branch tips and bows slightly between them.
      const span = t * turns * 3.3 + .18 * Math.sin(angle * .53);
      const sag = -height * (.021 - .012 * t) * Math.sin(Math.PI * span) ** 2;
      const radial = radius * Math.pow(1 - t * .95, .83)
        * (1.025 + Math.sin(angle * 1.7) * .034);
      points.push(v(Math.cos(angle) * radial, treeTop * (0.11 + t * 0.835) + sag, Math.sin(angle) * radial));
    }
    const garland = new THREE.CatmullRomCurve3(points);
    garland.arcLengthDivisions = points.length * 2;
    const wireMaterial = new THREE.MeshStandardMaterial({
      color: '#cb9b47', metalness: .64, roughness: .31,
      emissive: '#a36519', emissiveIntensity: .30,
    });
    const wire = new THREE.Mesh(new THREE.TubeGeometry(garland, 330, height * .00135, 5, false), wireMaterial);
    wire.name = 'Draped gilt garland';
    group.add(wire);
    // Equal distance along the wire keeps bulbs from crowding at the crown.
    for (const p of garland.getSpacedPoints(106)) {
      const r = height * rand(.0026, .00365);
      bulbs.push({ p, q: identity, s: v(r, r * 1.35, r),
        c: new THREE.Color().setRGB(1, rand(.70, 1), rand(.37, .83)) });
    }
    lightBranchSnow(branchSnow, snowMat, snowCaps, bulbs, height, snowLamplight);
    group.add(createTreeKeepsakes(lowerTips, height, radius, [...reds, ...golds], points));
    glowMat = new THREE.MeshStandardMaterial({
      color: '#87551f', emissive: '#ffac53', emissiveIntensity: 3, roughness: .24,
    });
    glowMat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
    };
    addInstances(group, new THREE.SphereGeometry(1, 7, 5), glowMat, bulbs, false);
    const starRadius = height * 0.057;
    group.add(makeLampGlints(bulbs, height, starRadius, snowLamplight));
    const starGroup = new THREE.Group();
    starGroup.position.y = height - starRadius;
    starGroup.rotation.y = 0.10;
    group.add(starGroup);
    starMat = new THREE.MeshStandardMaterial({ color: '#d9b86b', emissive: '#ad782e', emissiveIntensity: 0.42, metalness: 0.86, roughness: 0.23 });
    const starFrame = new THREE.Mesh(makeOpenStarGeometry(starRadius), starMat);
    starGroup.add(starFrame);
    starLightMat = new THREE.MeshStandardMaterial({ color: '#ffe7ae', emissive: '#ffc779',
      emissiveIntensity: 1.6, roughness: .23, metalness: .34, vertexColors: true });
    // Amber differs in depth from ridge to rim. Modulating the emission as
    // well as the reflected light preserves the ten cuts of each convex face.
    starLightMat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
    };
    const jewel = new THREE.Mesh(makeStarJewel(starRadius * .87), starLightMat);
    jewel.name = 'Faceted amber star';
    starGroup.add(jewel);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(height * 0.0025, height * 0.0025, height * 0.073, 6), goldMat);
    stem.position.y = height * 0.901;
    group.add(stem);
    light = new THREE.PointLight('#ffc16b', 1.4, height * 1.6, 2);
    light.position.set(-radius * 0.35, treeTop * 0.52, radius * 1.5);
    group.add(light);
  }
  return {
    group, light,
    activate() { if (decorated) target = target > 0.8 ? 0.68 : 1; },
    update(time, dt = 1 / 60) {
      if (!decorated) return;
      brightness += (target - brightness) * (1 - Math.exp(-dt * 2.2));
      const twinkle = 1 + 0.026 * Math.sin(time * 2.1) * Math.sin(time * 5.7 + 1.8);
      snowLamplight.value = (0.75 + brightness * 0.75) * twinkle;
      glowMat.emissiveIntensity = (2.25 + brightness * 1.55) * twinkle;
      starMat.emissiveIntensity = 0.30 + brightness * 0.25;
      starLightMat.emissiveIntensity = (.94 + brightness * .82) * (1 + Math.sin(time * 1.3) * .012);
      light.intensity = (0.55 + brightness * .8) * twinkle;
    },
  };
}

// Each tuft of snow only catches the string light nearest its own branch.
// Resolve that neighbour once; distance within the tuft varies per fragment.
function lightBranchSnow(geometry, material, tufts, bulbs, height, strength) {
  const bulbsOnBranches = new Float32Array(tufts.length * 3);
  const centre = new THREE.Vector3();
  tufts.forEach(({ p, q, s }, i) => {
    centre.set(0, 0, s.z * .55).applyQuaternion(q).add(p);
    let nearest = bulbs[0].p, best = Infinity;
    for (const bulb of bulbs) {
      const distance = bulb.p.distanceToSquared(centre);
      if (distance < best) { best = distance; nearest = bulb.p; }
    }
    nearest.toArray(bulbsOnBranches, i * 3);
  });
  geometry.setAttribute('nearBulb', new THREE.InstancedBufferAttribute(bulbsOnBranches, 3));
  const preparePowder = material.onBeforeCompile;
  material.onBeforeCompile = shader => {
    preparePowder(shader);
    shader.uniforms.uLampStrength = strength;
    shader.uniforms.uLampReach = { value: height * .066 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 nearBulb;\nvarying vec3 vLampOffset;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLampOffset = (instanceMatrix * vec4(transformed, 1.)).xyz - nearBulb;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLampOffset;\nuniform float uLampStrength;\nuniform float uLampReach;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float lampFalloff = dot(vLampOffset, vLampOffset) / (uLampReach * uLampReach);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.58, .65, .16)
          * uLampStrength / ((1. + lampFalloff) * (1. + lampFalloff));
      `);
  };
  material.customProgramCacheKey = () => 'branch-powder-near-bulb';
}

function addInstances(group, geometry, material, items, shadows) {
  if (!items.length) { geometry.dispose(); return; }
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    const { p, q, s, c } = items[i];
    matrix.compose(p, q, s);
    mesh.setMatrixAt(i, matrix);
    if (c !== undefined) mesh.setColorAt(i, c instanceof THREE.Color ? c : color.setRGB(c, c, c));
  }
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
}

// Shallow stamped folds in the small metal ferrule catch narrow highlights.
// The closed cylinder keeps each ornament complete when the globe is rotated.
function makeBaubleCap() {
  const geometry = new THREE.CylinderGeometry(.86, 1, 1, 32, 2);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x);
    const flute = 1 + .075 * Math.cos(a * 16);
    p.setXYZ(i, x * flute, p.getY(i), z * flute);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function makeCoreGeometry(height, radius, top, rows, sides, levels) {
  const positions = [], indices = [];
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    const y = height * 0.09 + t * (top * 0.98 - height * 0.09);
    const envelope = radius * Math.pow(1 - t, 0.89) * (0.58 + Math.sin(Math.min(1, t * 5) * Math.PI / 2) * 0.15);
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * Math.PI * 2;
      const rough = 0.86 + Math.sin(a * 7 + j * 1.7) * 0.11 + Math.sin(a * 13 - j * 2.9) * 0.06;
      // Recess the trunk-side foliage between branch whorls. Individual
      // needle sprays supply the lit, porous silhouette outside this core.
      const whorl = levels ? .64 + .22 * Math.cos(t * levels * Math.PI * 2 + .48 * Math.sin(a * 3)) : 1;
      const r = Math.max(height * 0.0003, envelope * rough * (j % 3 === 0 ? 1.06 : 0.93) * whorl);
      const drift = Math.sin(a * 11 + j * 6.1) * height * 0.008 * (1 - t);
      positions.push(Math.cos(a) * r, y + drift, Math.sin(a) * r);
      if (j < rows - 1 && i < sides) {
        const k = j * (sides + 1) + i;
        indices.push(k, k + sides + 2, k + 1, k, k + sides + 1, k + sides + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeTwigGeometry(rows, sides) {
  const positions = [], indices = [];
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    const r = (j % 2 ? 0.72 : 1) * Math.pow(1 - t, 0.65) + 0.012;
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * Math.PI * 2;
      positions.push(Math.cos(a) * r, Math.sin(a) * r, t);
      if (j < rows - 1 && i < sides) {
        const k = j * (sides + 1) + i;
        indices.push(k, k + 1, k + sides + 2, k, k + sides + 2, k + sides + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Tapered three-sided needles have real volume and remain visible from every side.
function makeNeedleGeometry() {
  const positions = [], base = [];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    base.push([Math.cos(a), 0, Math.sin(a)]);
  }
  for (let i = 0; i < 3; i++) positions.push(...base[i], 0, 1, 0, ...base[(i + 1) % 3]);
  positions.push(...base[0], ...base[1], ...base[2]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

// A continuous, closed snow sheet: irregular edges, a soft crown and hanging lips.
// Local +Z follows the bough; these are never spheres placed on top of foliage.
function makeSnowCapGeometry(rows, columns) {
  const positions = [], indices = [];
  const layerSize = rows * columns;
  for (let layer = 0; layer < 2; layer++) {
    for (let j = 0; j < rows; j++) {
      const t = j / (rows - 1);
      const envelope = Math.pow(Math.max(0.003, Math.sin(t * Math.PI)), 0.42);
      const waviness = 0.86 + Math.sin(t * 21) * 0.09 + Math.sin(t * 43 + 1) * 0.05;
      for (let i = 0; i < columns; i++) {
        const u = i / (columns - 1) * 2 - 1;
        const asymmetry = 1 + u * Math.sin(t * 12 + 0.7) * 0.19;
        const x = u * envelope * waviness * asymmetry;
        const z = t + Math.sin(u * 4 + t * 19) * 0.008;
        const centre = -Math.sin(t * Math.PI) * 0.46 - Math.pow(t, 4) * 0.32;
        const crown = Math.pow(Math.max(0, 1 - u * u), 0.72);
        const lip = Math.pow(Math.abs(u), 4) * (0.24 + 0.18 * Math.sin(t * 18 + u));
        // Two overlapping soft shoulders make a settled pillow, with thinner
        // irregular margins where the needles show through beneath the snow.
        const pillow = .73 + Math.sin(t * 11) * .13 + Math.sin(t * 25 + u * 2) * .035;
        const y = layer === 0 ? centre + crown * pillow - lip : centre - 0.22 - lip;
        positions.push(x, y * envelope, z);
      }
    }
  }
  for (let layer = 0; layer < 2; layer++) {
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < columns - 1; i++) {
      const k = layer * layerSize + j * columns + i;
      if (layer === 0) indices.push(k, k + columns, k + columns + 1, k, k + columns + 1, k + 1);
      else indices.push(k, k + columns + 1, k + columns, k, k + 1, k + columns + 1);
    }
  }
  const edge = [];
  for (let i = 0; i < columns; i++) edge.push(i);
  for (let j = 1; j < rows; j++) edge.push(j * columns + columns - 1);
  for (let i = columns - 2; i >= 0; i--) edge.push((rows - 1) * columns + i);
  for (let j = rows - 2; j > 0; j--) edge.push(j * columns);
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i], b = edge[(i + 1) % edge.length];
    indices.push(a, b + layerSize, a + layerSize, a, b, b + layerSize);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Tiny warm coronas sit at their physical emitters; solid branches and
// ornaments occlude the glow. Only selected bulbs get resolvable lens rays.
function makeLampGlints(bulbs, height, starRadius, intensity) {
  const positions = [], diameters = [], rays = [];
  bulbs.forEach((bulb, i) => {
    const accent = (i % 13 === 3 || i % 13 === 9);
    positions.push(...bulb.p.toArray());
    diameters.push(height * (accent ? .068 : .031));
    rays.push(accent ? .42 : .035);
  });
  positions.push(0, height - starRadius, 0);
  diameters.push(starRadius * 3.3); rays.push(.54);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aDiameter', new THREE.Float32BufferAttribute(diameters, 1));
  geometry.setAttribute('aRays', new THREE.Float32BufferAttribute(rays, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uHeight: {value: 810}, uLamp: intensity },
    vertexShader: `
      attribute float aDiameter, aRays;
      uniform float uHeight;
      varying float vRays;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * p;
        gl_PointSize = clamp(aDiameter * uHeight * projectionMatrix[1][1] * .5 / -p.z, 3., 115.);
        vRays = aRays;
      }`,
    fragmentShader: `
      uniform float uLamp;
      varying float vRays;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float d2 = dot(p,p);
        if (d2 >= 1.) discard;
        vec2 axis = abs(mat2(.951,-.309,.309,.951)*p);
        float crossLight = exp(-axis.x*68.-axis.y*4.8) + exp(-axis.y*82.-axis.x*5.7);
        float core = exp(-d2*107.);
          float halo = exp(-d2*8.5)*.16;
        float alpha = (halo + core*.38 + crossLight*vRays)*(1.-smoothstep(.68,1.,d2));
          gl_FragColor = vec4(mix(vec3(1.35,.48,.095),vec3(1.75,1.08,.40),core), alpha*uLamp);
      }`,
  });
  const glints = new THREE.Points(geometry, material);
  glints.name = 'Warm garland glints';
  glints.renderOrder = 7;
  const viewport = new THREE.Vector2();
  glints.onBeforeRender = renderer => {
    renderer.getDrawingBufferSize(viewport);
    material.uniforms.uHeight.value = viewport.y;
  };
  return glints;
}

function starPoints(radius) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + i / 10 * Math.PI * 2;
    const r = radius * (i % 2 ? 0.405 : 1);
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
}

function makeStarJewel(radius) {
  const outline = starPoints(radius);
  const positions = [], colours = [];
  const pale = new THREE.Color('#ffdb87'), amber = new THREE.Color('#dc7b24');
  const centre = new THREE.Color('#ffefb0'), side = new THREE.Color('#bc6422');
  const corner = (p, z, colour) => {
    positions.push(p.x, p.y, z);
    colours.push(colour.r, colour.g, colour.b);
  };
  const origin = new THREE.Vector2(), edge = radius * .115;
  for (let i = 0; i < 10; i++) {
    const a = outline[i], b = outline[(i + 1) % 10];
    const tint = i % 2 ? amber : pale;
    corner(origin, radius*.47, centre); corner(a, edge, tint); corner(b, edge, tint);
    corner(origin, -radius*.47, centre); corner(b, -edge, tint); corner(a, -edge, tint);
    corner(a, edge, side); corner(a, -edge, side); corner(b, -edge, side);
    corner(a, edge, side); corner(b, -edge, side); corner(b, edge, side);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function makeOpenStarGeometry(radius) {
  const outer = starPoints(radius);
  const shape = new THREE.Shape(outer);
  shape.closePath();
  const hole = new THREE.Path(starPoints(radius * 0.71).reverse());
  hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: radius * 0.17, bevelEnabled: true, bevelThickness: radius * 0.018, bevelSize: radius * 0.022, bevelSegments: 2, steps: 1, curveSegments: 1 });
  geo.translate(0, 0, -radius * 0.085);
  return geo;
}
