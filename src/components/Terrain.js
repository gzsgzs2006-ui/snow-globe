import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { random, snowMaterial } from '../utils.js';
import { createFenceGarland } from './FenceGarland.js';

const drifts = [
  // Long, overlapping lee drifts rather than separate round piles.
  [-.33, -.23, .52, .43, .073, -.35], [-1.01, -.49, .31, .43, .052, -.48],
  [.22, -1.02, .73, .22, .078, .10], [1.10, -.47, .28, .48, .060, -.32],
  [-.88, .70, .26, .48, .057, .25], [-.65, 1.17, .77, .13, .079, -.10],
  [.04, 1.37, .60, .12, .052, -.14], [1.05, .84, .19, .36, .060, .26],
];
const smooth = t => { t = THREE.MathUtils.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const bell = value => Math.exp(-value * value);
const softBox = value => { const squared = value * value; return Math.exp(-squared * squared * squared); };
const fenceDepth = i => .74 + Math.sin(i * .6) * .12;

// Two scales of wind-packed snow. Warping the larger scale breaks up the
// ridges into soft tongues; the finer scale roughens their sunlit edges.
function iceNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  function hash(a, b) {
    let h = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(ix, iz), hash(ix + 1, iz), fx),
    THREE.MathUtils.lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), fx), fz);
}

function windCrust(x, z) {
  const u = 4.2 * x + 1.5 * z, v = 8.7 * z - 2.2 * x;
  const broad = iceNoise(u + Math.sin(v * .51) * .56, v + Math.sin(u * .85) * .42);
  const fine = iceNoise(2.2 * u + 17.4, 2.1 * v - 5.2);
  return (broad - .48) * .078 + (fine - .48) * .023;
}

function pathAt(z) {
  const t = THREE.MathUtils.clamp((z - .84) / .61, 0, 1);
  return .66 - .19 * t + Math.sin(t * Math.PI) * .026;
}

function pathWeight(z) {
  return smooth((z - .77) / .16) * (1 - smooth((z - 1.42) / .13));
}

/** Shared by scenery placement and snow particles; all hills belong to one smooth surface. */
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z), angle = Math.atan2(z, x);
  let height = .90 + .045 * Math.sin(x * 3.7 + z * 2.2)
    + .029 * Math.cos(z * 4.4 - x * 1.8)
    + .0022 * Math.sin(x * 17 + z * 8) * Math.cos(z * 14 - x * 5);
  for (const [cx, cz, sx, sz, amplitude, angle] of drifts) {
    const dx = x - cx, dz = z - cz, c = Math.cos(angle), s = Math.sin(angle);
    const u = (dx * c + dz * s) / sx, v = (-dx * s + dz * c) / sz;
    height += amplitude * Math.exp(-u * u - v * v);
  }
  // Snow banks up against the cottage sides; leave the door and steps clear.
  // These coordinates follow main.js's .91-scale, -.30-radian cottage placement.
  const dx = x - .83, dz = z - .30;
  const hx = (dx * .955336 + dz * .295520) / .91;
  const hz = (-dx * .295520 + dz * .955336) / .91;
  height += .064 * bell((Math.abs(hx) - .57) / .13) * softBox((hz + .02) / .63);
  height += .047 * bell((hz + .49) / .15) * softBox(hx / .63);
  height += .038 * bell((hz - .53) / .13) * softBox(hx / .60) * (1 - bell(hx / .19));
  // The sheltered side of the fence holds a continuous low drift at its feet.
  const fenceMask = smooth((x + 1.28) / .18) * (1 - smooth((x - .09) / .18));
  const fenceZ = fenceDepth((x + 1.16) / .31);
  height += .043 * bell((z - fenceZ) / .115) * fenceMask;
  // A lightly compressed approach curves from the doorstep toward the viewer.
  const path = x - pathAt(z), weight = pathWeight(z);
  height += weight * (.034 * bell((Math.abs(path) - .148) / .062) - .024 * bell(path / .105));
  for (let i = 0; i < 5; i++) {
    const footZ = .94 + i * .099, footX = pathAt(footZ) + (i % 2 ? -.037 : .033);
    height -= .0075 * bell((x - footX) / .029) * bell((z - footZ) / .047);
  }
  const rim = .865 + .024 * Math.sin(angle * 3 + .7) + .012 * Math.cos(angle * 7 - .5)
    + .006 * Math.sin(angle * 13 + .8);
  height = THREE.MathUtils.lerp(height, rim, smooth((r - 1.27) / .30));
  height += windCrust(x, z) * (1 - .58 * weight * bell(path / .103));
  // An airborne particle outside the meadow cannot settle on an imaginary extension.
  return height - Math.max(0, r - 1.60) ** 2 * 1.5;
}

function outline(angle) {
  return 1.530 + .016 * Math.sin(angle * 3 + .3)
    + .010 * Math.cos(angle * 7 - .8) + .005 * Math.sin(angle * 11 + .6)
    + .003 * Math.sin(angle * 17 - 1.1)
    + .017 * (iceNoise(Math.cos(angle)*15,Math.sin(angle)*15) - .5);
}

// Low-frequency contact occlusion belongs to this snow bed, so it rotates
// with the village. Fine relief is lit by the normal field in the renderer.
function shelteredSnow(x, z, y, normalY) {
  const nearPost = THREE.MathUtils.clamp(Math.round((x + 1.16) / .31), 0, 4);
  const postX = -1.16 + nearPost * .31, postZ = fenceDepth(nearPost);
  const fence = bell((x - postX) / .103) * bell((z - postZ) / .115);
  const dx = x - .83, dz = z - .30;
  const hx = Math.abs(dx * .955336 + dz * .295520);
  const hz = Math.abs(-dx * .295520 + dz * .955336);
  const cottage = bell(Math.max(0, hx - .49) / .15) * bell(Math.max(0, hz - .42) / .135);
  const samples = .086;
  const neighbours = (terrainHeight(x - samples, z) + terrainHeight(x + samples, z)
    + terrainHeight(x, z - samples) + terrainHeight(x, z + samples)) * .25;
  const hollow = THREE.MathUtils.clamp((neighbours - y) * 16, 0, 1);
  const edge = 1 - smooth((normalY + .08) / .83);
  return Math.min(.90, .54 * fence + .42 * cottage + .76 * hollow + .33 * edge);
}

function makeMeadowGeometry() {
  const segments = 160, rings = 64;
  const positions = [0, terrainHeight(0, 0), 0], uvs = [.5, .5], indices = [];
  const vertex = (x, y, z) => { positions.push(x, y, z); uvs.push(x / 3.2 + .5, z / 3.2 + .5); };
  for (let ring = 1; ring <= rings; ring++) for (let j = 0; j < segments; j++) {
    const angle = j / segments * Math.PI * 2, radius = ring / rings * outline(angle);
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    vertex(x, terrainHeight(x, z), z);
  }
  for (let j = 0; j < segments; j++) indices.push(0, 1 + (j + 1) % segments, 1 + j);
  const connect = (inner, outer) => {
    for (let j = 0; j < segments; j++) {
      const a = inner + j, b = inner + (j + 1) % segments;
      const c = outer + j, d = outer + (j + 1) % segments;
      indices.push(a, b, c, b, d, c);
    }
  };
  for (let ring = 1; ring < rings; ring++) connect(1 + (ring - 1) * segments, 1 + ring * segments);

  // A continuous curved edge tucks under the snow and into the wooden moulding.
  const edgeProfile = [[.014, .02], [.028, .10], [.029, .25], [.018, .48],
    [-.004, .72], [-.037, .92], [-.064, 1]];
  let previous = 1 + (rings - 1) * segments;
  for (const [offset, fold] of edgeProfile) {
    const start = positions.length / 3;
    for (let j = 0; j < segments; j++) {
      const angle = j / segments * Math.PI * 2, topRadius = outline(angle);
      const x = Math.cos(angle) * topRadius, z = Math.sin(angle) * topRadius;
      const y = THREE.MathUtils.lerp(terrainHeight(x, z), .674, fold);
      const spaceInsideGlass = Math.sqrt(2.112 ** 2 - (y - 2.15) ** 2);
      const radius = Math.min(topRadius + offset, spaceInsideGlass);
      vertex(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    }
    connect(previous, start); previous = start;
  }
  const bottom = positions.length / 3;
  vertex(0, .674, 0);
  for (let j = 0; j < segments; j++) indices.push(bottom, previous + j, previous + (j + 1) % segments);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const colours = [], normals = geometry.attributes.normal;
  for (let i = 0; i < normals.count; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const shade = shelteredSnow(x, z, y, normals.getY(i));
    colours.push(1 - .59 * shade, 1 - .44 * shade, 1 - .23 * shade);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

function makePostSnow() {
  const geometry = new THREE.SphereGeometry(1, 20, 12), p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const grain = Math.sin(x * 5 + z * 7) * .045 + Math.cos(z * 5 - x * 4) * .025;
    p.setXYZ(i, x * (1 + grain), Math.max(-.16, y * (.91 + grain) + x * .09), z * (1 - grain));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A low, closed snow pillow along a rail, with rounded, irregular edges. */
function makeRailSnow(a, b, phase) {
  const positions = [], uvs = [], indices = [], steps = 24, sides = 14;
  const direction = b.clone().sub(a).normalize();
  const across = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 1, 0)).normalize();
  const vertical = new THREE.Vector3().crossVectors(across, direction).normalize();
  const center = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, tip = Math.pow(Math.max(0, Math.sin(t * Math.PI)), .24);
    center.lerpVectors(a, b, t); center.y += .027;
    const width = (.031 + Math.sin(t * 17 + phase) * .002) * tip;
    for (let j = 0; j < sides; j++) {
      const angle = j / sides * Math.PI * 2;
      const h = Math.max(-.002, Math.sin(angle) * .015 + .006) * tip;
      p.copy(center).addScaledVector(across, Math.cos(angle) * width).addScaledVector(vertical, h);
      positions.push(p.x, p.y, p.z); uvs.push(t, j / sides);
    }
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function meadowMaterial() {
  const material = snowMaterial(), compilePowder = material.onBeforeCompile;
  material.vertexColors = true;
  material.onBeforeCompile = shader => {
    compilePowder(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float meadowT = clamp((vPowderPosition.z - .84) / .61, 0., 1.);
      float meadowPathX = .66 - .19 * meadowT + sin(meadowT * PI) * .026;
      float meadowPathDistance = (vPowderPosition.x - meadowPathX) / .107;
      float meadowPathMask = exp(-meadowPathDistance * meadowPathDistance)
        * smoothstep(.77,.93,vPowderPosition.z)
        * (1.-smoothstep(1.42,1.55,vPowderPosition.z));
      // Foot traffic compresses powder into a slightly cooler, smoother path.
      // Actual relief comes from the height field, not a painted trail texture.
      diffuseColor.rgb *= mix(vec3(1.),vec3(.931,.951,.968),meadowPathMask*.70);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor,.865,meadowPathMask*.55);
    `);
  };
  material.customProgramCacheKey = () => 'meadow-wind-drifts-and-compressed-path-v3';
  return material;
}

export function createTerrain() {
  const group = new THREE.Group(); group.name = 'Snow meadow';
  const snow = meadowMaterial(), rng = random(472);
  const meadow = new THREE.Mesh(makeMeadowGeometry(), snow);
  meadow.name = 'Continuous rolling snow with rounded lip';
  meadow.receiveShadow = true; group.add(meadow);

  // Resting powder is much finer and quieter than the moving snowflakes.
  const powderGeo = new THREE.BufferGeometry(), powder = [];
  for (let i = 0; i < 1050; i++) {
    const angle = rng() * Math.PI * 2, radius = Math.sqrt(rng()) * 1.48;
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    powder.push(x, terrainHeight(x, z) + .0025, z);
  }
  powderGeo.setAttribute('position', new THREE.Float32BufferAttribute(powder, 3));
  const powderPoints = new THREE.Points(powderGeo,
    new THREE.PointsMaterial({ color: 0xe5edf1, size: .0028, transparent: true, opacity: .16, depthWrite: false }));
  powderPoints.name = 'Fine powder resting on snow'; group.add(powderPoints);

  // The log fence is batched into wood and snow, rather than many tiny meshes.
  const wood = new THREE.MeshStandardMaterial({ color: 0x624b39, roughness: .92 });
  const railGeo = new THREE.CylinderGeometry(.024, .029, 1, 12);
  const postGeo = new THREE.CylinderGeometry(.041, .048, .46, 14);
  const capGeo = makePostSnow(), woodPieces = [], snowPieces = [], posts = [];
  const dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), identity = new THREE.Quaternion();
  function transformed(geometry, position, scale = [1, 1, 1], quaternion = identity) {
    dummy.position.copy(position); dummy.scale.set(...scale);
    dummy.quaternion.copy(quaternion); dummy.updateMatrix();
    return geometry.clone().applyMatrix4(dummy.matrix);
  }
  for (let i = 0; i < 5; i++) {
    const x = -1.16 + i * .31, z = fenceDepth(i), y = terrainHeight(x, z);
    const position = new THREE.Vector3(x, y + .17, z); posts.push(position);
    woodPieces.push(transformed(postGeo, position));
    const capPosition = new THREE.Vector3(x + (rng() - .5) * .007, y + .401, z + (rng() - .5) * .008);
    snowPieces.push(transformed(capGeo, capPosition, [.063, .028, .059],
      new THREE.Quaternion().setFromAxisAngle(up, rng() * Math.PI * 2)));
  }
  for (let i = 0; i < 4; i++) for (const offset of [-.08, .10]) {
    const a = posts[i].clone(), b = posts[i + 1].clone(); a.y += offset; b.y += offset;
    const direction = b.clone().sub(a), position = a.clone().add(b).multiplyScalar(.5);
    woodPieces.push(transformed(railGeo, position, [1, direction.length(), 1],
      new THREE.Quaternion().setFromUnitVectors(up, direction.normalize())));
    snowPieces.push(makeRailSnow(a, b, rng() * Math.PI * 2));
  }
  function addBatch(pieces, material, name, castShadow) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces, false), material);
    mesh.name = name; mesh.castShadow = castShadow; mesh.receiveShadow = true; group.add(mesh);
    pieces.forEach(geometry => geometry.dispose());
  }
  addBatch(woodPieces, wood, 'Weathered log fence', true);
  addBatch(snowPieces, snowMaterial(), 'Soft snow draped over fence', true);
  group.add(createFenceGarland(posts[3],posts[4]));
  postGeo.dispose(); railGeo.dispose(); capGeo.dispose();

  // The worn crowns of these stepping stones barely emerge from the snow.
  const stone = new THREE.MeshStandardMaterial({ color: 0x8c918f, roughness: 1 });
  const stones = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 9), stone, 6);
  for (let i = 0; i < 6; i++) {
    const z = .92 + i * .087 + rng() * .013, x = pathAt(z) + (rng() - .5) * .033;
    dummy.position.set(x, terrainHeight(x, z) - .010, z);
    dummy.rotation.set(0, rng() * .9 - .45, 0); dummy.scale.set(.052 + rng() * .014, .014, .034 + rng() * .009);
    dummy.updateMatrix(); stones.setMatrixAt(i, dummy.matrix);
  }
  stones.name = 'Partly buried stepping stones'; stones.receiveShadow = true; group.add(stones);
  return group;
}
