import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { terrainHeight } from './Terrain.js';

const up = new THREE.Vector3(0, 1, 0);

function mesh(parent, geometry, material, position, scale = [1, 1, 1], rotation = [0, 0, 0]) {
  const item = new THREE.Mesh(geometry, material);
  item.position.set(...position);
  item.scale.set(...scale);
  item.rotation.set(...rotation);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function limb(parent, from, to, radius, material) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const direction = b.clone().sub(a);
  const item = new THREE.Mesh(new THREE.CylinderGeometry(radius * .82, radius, direction.length(), 12), material);
  item.position.copy(a).add(b).multiplyScalar(.5);
  item.quaternion.setFromUnitVectors(up, direction.normalize());
  item.castShadow = item.receiveShadow = true;
  parent.add(item);
  mesh(parent, new THREE.SphereGeometry(radius, 12, 10), material, from);
  mesh(parent, new THREE.SphereGeometry(radius, 12, 10), material, to);
}

function tube(parent, points, material, radius) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  const item = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 7, false), material);
  item.castShadow = true;
  parent.add(item);
  return item;
}

function createFigure({ coatColor, scarfColor, hairColor, hatColor, style, innerSide }) {
  const figure = new THREE.Group();
  figure.name = style === 'beanie' ? 'Shuoshuo winter figurine' : 'Ziyun winter figurine';

  const coat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: .78 });
  const scarf = new THREE.MeshStandardMaterial({ color: scarfColor, roughness: .72 });
  const skin = new THREE.MeshStandardMaterial({ color: '#f2c9ad', roughness: .86 });
  const hair = new THREE.MeshStandardMaterial({ color: hairColor, roughness: .91 });
  const hat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: .82 });
  const trim = new THREE.MeshStandardMaterial({ color: '#f2e9d9', roughness: .83 });
  const boots = new THREE.MeshStandardMaterial({ color: '#594438', roughness: .72 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d8b46c', metalness: .68, roughness: .31 });
  const eyes = new THREE.MeshStandardMaterial({ color: '#30252a', roughness: .55 });
  const blush = new THREE.MeshStandardMaterial({ color: '#e99b9d', roughness: .85 });
  const mouth = new THREE.MeshStandardMaterial({ color: '#9a5d5b', roughness: .7 });

  // Rounded winter coat, with a soft collar and a narrow hand-finished hem.
  mesh(figure, new RoundedBoxGeometry(.205, .255, .15, 5, .047), coat, [0, .275, 0]);
  mesh(figure, new THREE.TorusGeometry(.087, .014, 8, 28), trim, [0, .155, 0], [1, 1, .86], [Math.PI / 2, 0, 0]);
  mesh(figure, new THREE.TorusGeometry(.082, .018, 8, 28), scarf, [0, .414, .012], [1, 1, .86], [Math.PI / 2, 0, 0]);
  mesh(figure, new RoundedBoxGeometry(.047, .135, .027, 3, .012), scarf, [.035, .344, .086], [1, 1, 1], [0, 0, -.16]);
  mesh(figure, new RoundedBoxGeometry(.035, .022, .018, 2, .006), trim, [.035, .275, .103]);
  for (const y of [.315, .255, .195]) {
    mesh(figure, new THREE.SphereGeometry(.009, 10, 8), gold, [0, y, .079]);
  }

  // Small boots and legs peek out naturally below the coat.
  for (const x of [-.052, .052]) {
    mesh(figure, new THREE.CapsuleGeometry(.027, .075, 4, 9), trim, [x, .105, 0]);
    mesh(figure, new RoundedBoxGeometry(.078, .057, .12, 3, .018), boots, [x, .045, .025], [1, 1, 1], [-.06, 0, 0]);
    mesh(figure, new THREE.SphereGeometry(.008, 8, 6), gold, [x, .035, .087]);
  }

  // Head and ears are deliberately larger than the body for a gentle chibi silhouette.
  mesh(figure, new THREE.SphereGeometry(.139, 28, 20), skin, [0, .525, .006], [1, 1.04, .96]);
  for (const side of [-1, 1]) {
    mesh(figure, new THREE.SphereGeometry(.027, 12, 10), skin, [side * .132, .505, .005], [1, 1.12, .72]);
    mesh(figure, new THREE.SphereGeometry(.014, 12, 10), eyes, [side * .048, .535, .133], [1, 1.12, .55]);
    mesh(figure, new THREE.SphereGeometry(.018, 12, 10), blush, [side * .083, .477, .119], [1.18, .72, .55]);
  }
  mesh(figure, new THREE.SphereGeometry(.010, 10, 8), skin, [0, .495, .139], [.9, .8, .7]);
  tube(figure, [[-.018, .466, .135], [0, .458, .139], [.018, .466, .135]], mouth, .0032);

  // Hair is modelled as separate soft masses, not a flat texture card.
  mesh(figure, new THREE.SphereGeometry(.143, 24, 18), hair, [0, .592, -.014], [1.04, .68, 1.02]);
  if (style === 'long') {
    mesh(figure, new THREE.SphereGeometry(.137, 20, 16), hair, [0, .49, -.078], [1.02, 1.20, .60]);
    for (const side of [-1, 1]) {
      mesh(figure, new THREE.CapsuleGeometry(.026, .125, 4, 9), hair, [side * .119, .405, -.008], [1, 1, .86], [0, 0, side * -.09]);
    }
    // A fine padded headband and pearl-coloured earmuffs.
    tube(figure, [[-.119, .568, .008], [-.091, .655, .006], [0, .681, .002], [.091, .655, .006], [.119, .568, .008]], hat, .012);
    for (const side of [-1, 1]) {
      mesh(figure, new THREE.SphereGeometry(.038, 16, 12), hat, [side * .132, .557, .008]);
      mesh(figure, new THREE.SphereGeometry(.019, 12, 10), trim, [side * .132, .557, .038]);
    }
    // A tiny side fringe catches the warm tree lights.
    for (const side of [-1, 1]) {
      mesh(figure, new THREE.SphereGeometry(.043, 14, 10), hair, [side * .072, .594, .091], [1.0, .58, .60], [0, 0, side * .18]);
    }
  } else {
    for (const side of [-1, 1]) {
      mesh(figure, new THREE.SphereGeometry(.047, 14, 10), hair, [side * .073, .579, .094], [1.0, .62, .65], [0, 0, side * .18]);
    }
    mesh(figure, new THREE.CylinderGeometry(.118, .128, .066, 24), hat, [0, .647, 0]);
    mesh(figure, new THREE.SphereGeometry(.119, 22, 16), hat, [0, .691, -.005], [1, .75, 1]);
    mesh(figure, new THREE.SphereGeometry(.027, 14, 10), trim, [0, .783, -.005]);
    mesh(figure, new THREE.TorusGeometry(.119, .008, 7, 28), trim, [0, .616, 0], [1, 1, .92], [Math.PI / 2, 0, 0]);
  }

  // One arm from each figure reaches toward the other; the outside arm rests by the coat.
  const innerShoulder = [innerSide * .092, .355, .004];
  const innerHand = [innerSide * .178, .305, .083];
  const outerShoulder = [-innerSide * .092, .355, .004];
  const outerHand = [-innerSide * .148, .238, .052];
  limb(figure, innerShoulder, innerHand, .026, coat);
  limb(figure, outerShoulder, outerHand, .026, coat);
  mesh(figure, new THREE.SphereGeometry(.031, 14, 10), trim, innerHand, [1, .95, .9]);
  mesh(figure, new THREE.SphereGeometry(.030, 14, 10), trim, outerHand, [1, .95, .9]);
  mesh(figure, new THREE.SphereGeometry(.012, 10, 8), gold, [innerHand[0], innerHand[1], innerHand[2] + .022]);

  // A few snow crystals sit on the shoulders and hat brim.
  for (const side of [-1, 1]) {
    mesh(figure, new THREE.SphereGeometry(.008, 8, 6), trim, [side * .071, .397, .052]);
  }
  return figure;
}

function createHeartLantern() {
  const shape = new THREE.Shape();
  shape.moveTo(0, .045);
  shape.bezierCurveTo(-.045, .095, -.125, .050, 0, -.075);
  shape.bezierCurveTo(.125, .050, .045, .095, 0, .045);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: .018, bevelEnabled: true, bevelSegments: 2, steps: 1,
    bevelSize: .008, bevelThickness: .006, curveSegments: 12,
  });
  const material = new THREE.MeshPhysicalMaterial({
    color: '#df6677', emissive: '#ff604e', emissiveIntensity: .85,
    roughness: .27, clearcoat: 1, clearcoatRoughness: .15,
  });
  const lantern = new THREE.Group();
  lantern.name = 'Shared heart lantern';
  const brass = new THREE.MeshStandardMaterial({
    color: '#e6be83', metalness: .74, roughness: .28,
  });
  // The brass rim gives the glowing glass a readable silhouette at a distance.
  mesh(lantern, geometry, brass, [0, 0, -.005], [1, 1, .64]);
  mesh(lantern, geometry, material, [0, 0, .005], [.86, .86, .69]);
  mesh(lantern, new THREE.CylinderGeometry(.021, .027, .016, 12), brass, [0, .052, .007]);
  tube(lantern, [[-.021, .048, .007], [-.03, .093, .007], [0, .115, .007],
    [.03, .093, .007], [.021, .048, .007]], brass, .005);
  return lantern;
}

/** Two original miniature winter companions, posed together in the foreground. */
export function createCoupleFigurines(centreX, z) {
  const group = new THREE.Group();
  group.name = '硕硕和梓芸 · miniature winter companions';
  group.position.set(centreX, 0, z);
  const leftX = centreX - .16, rightX = centreX + .16;
  const shuoshuo = createFigure({
    coatColor: '#315e82', scarfColor: '#c7eafa', hairColor: '#4b3028',
    hatColor: '#8b3d4a', style: 'beanie', innerSide: 1,
  });
  const ziyun = createFigure({
    coatColor: '#995e83', scarfColor: '#d4edf0', hairColor: '#382a2b',
    hatColor: '#e8e1d7', style: 'long', innerSide: -1,
  });
  shuoshuo.position.set(-.16, terrainHeight(leftX, z), 0);
  ziyun.position.set(.16, terrainHeight(rightX, z), 0);
  shuoshuo.scale.setScalar(.91);
  ziyun.scale.setScalar(.91);
  shuoshuo.rotation.y = .09;
  ziyun.rotation.y = -.09;
  const lantern = createHeartLantern();
  const handHeight = (shuoshuo.position.y + ziyun.position.y) / 2 + .305 * shuoshuo.scale.y;
  lantern.position.set(0, handHeight - .115, .067);
  group.add(shuoshuo, ziyun, lantern);
  return group;
}
