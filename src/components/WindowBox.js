import * as THREE from 'three';
import { random } from '../utils.js';

// Both botanical meshes have the same attributes so the cottage can batch
// the green needle fans and the two cones in a single draw.
function colouredGeometry(vertices, colours, faces) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

function makePinecone() {
  const vertices = [], colours = [], faces = [];
  const bark = new THREE.Color(0x4e3228), outer = new THREE.Color(0xad8056);
  const inner = new THREE.Color(0x694631), bevel = new THREE.Color(0xc19770);
  const point = (height, radius, angle, colour) => {
    vertices.push(radius * Math.cos(angle), height, radius * Math.sin(angle));
    colours.push(colour.r, colour.g, colour.b);
    return colours.length / 3 - 1;
  };
  const radiusAt = y => .48 * Math.pow(Math.sin(Math.PI * y), .68) * (1.12 - .36 * y);

  // A dark spindle stays visible only between the overlapping woody scales.
  const sides = 10;
  for (let row = 0; row <= 7; row++) {
    const y = .01 + row / 7 * .98;
    for (let j = 0; j < sides; j++) point(y, radiusAt(y) * .64, j * 2 * Math.PI / sides, bark);
  }
  for (let row = 0; row < 7; row++) for (let j = 0; j < sides; j++) {
    const a = row * sides + j, b = row * sides + (j + 1) % sides;
    faces.push(a, a + sides, b, b, a + sides, b + sides);
  }
  for (let tier = 0; tier < 6; tier++) {
    const rootY = .018 + tier * .13, tipY = rootY + .245 - tier * .006;
    const ring = radiusAt(tipY);
    const count = tier > 3 ? 6 : 8;
    for (let j = 0; j < count; j++) {
      const angle = tier * 2.4 + j * Math.PI * 2 / count;
      const width = Math.PI / count * .91;
      const root = point(rootY, radiusAt(rootY) * .55, angle, inner);
      const left = point(tipY - .040, ring * .96, angle - width, outer);
      const tip = point(tipY, ring, angle, bevel);
      const right = point(tipY - .040, ring * .96, angle + width, outer);
      const ridge = point(tipY - .075, ring * 1.075, angle, outer);
      const inside = point(tipY - .017, ring * .83, angle, inner);
      faces.push(root,left,ridge, left,tip,ridge, tip,right,ridge, right,root,ridge,
        left,inside,tip, tip,inside,right);
    }
  }
  return colouredGeometry(vertices, colours, faces);
}

function makePineShoot() {
  const rng = random(811), vertices = [], colours = [], faces = [];
  const rootGreen = new THREE.Color(0x20392d), tipGreen = new THREE.Color(0x54725a);
  const point = (x, y, z, colour) => {
    vertices.push(x,y,z); colours.push(colour.r,colour.g,colour.b);
    return vertices.length / 3 - 1;
  };
  // The shoot grows along +X. The needles fan around the twig so they
  // keep their silhouette from the roof and side views as well.
  for (let row = 0; row < 16; row++) {
    const t = row / 16, y = t * (.14 - .12 * t);
    for (let j = 0; j < 5; j++) {
      const a = (j / 5 * 2 * Math.PI) + row * 2.4;
      const ny = Math.sin(a), nz = Math.cos(a);
      const reach = (.18 + rng() * .15) * (1 - t * .67);
      const root = point(t, y, 0, rootGreen);
      const midX = t + reach * .38;
      const midY = y + ny * reach * .53, midZ = nz * reach * .53;
      const l = point(midX, midY + nz * .022, midZ - ny * .022, rootGreen);
      const r = point(midX, midY - nz * .022, midZ + ny * .022, rootGreen);
      const peak = point(midX - .009, midY + ny * .013, midZ + nz * .013, tipGreen);
      const tip = point(t + reach * .98, y + ny * reach, nz * reach, tipGreen);
      faces.push(root,l,peak, root,peak,r, l,tip,peak, peak,tip,r);
    }
  }
  return colouredGeometry(vertices,colours,faces);
}

export function addWindowBox({ add, roundBox, sphere, timber, trim, shadow, snow, red, brass }) {
  const cx = -.355, z = .573;
  // Sides, two face boards and a small retaining lip. The back and brackets
  // sit into the masonry below the projecting sill.
  add(roundBox,timber,[cx,.129,z],[.329,.089,.129]);
  for (const y of [.108,.147]) add(roundBox,trim,[cx,y,z+.064],[.327,.036,.012]);
  add(roundBox,trim,[cx,.173,z+.067],[.337,.013,.023]);
  add(roundBox,shadow,[cx,.174,z],[.301,.008,.103]);
  for (const side of [-1,1]) {
    add(roundBox,trim,[cx+side*.158,.137,z],[.016,.080,.135]);
    add(roundBox,timber,[cx+side*.095,.084,.525],[.02,.024,.115]);
    for (const y of [.11,.15]) add(sphere,brass,[cx+side*.146,y,z+.071],[.003,.003,.0015]);
  }

  const botanical = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .83, envMapIntensity: .34,
  });
  const shoot = makePineShoot();
  // Start inside the lip; a few tips extend over the sides. Snow sits in
  // irregular clearings, leaving the red berries and the cone scales legible.
  for (const [x,y,d,l,ay,az] of [
    [-.050,.188,-.011,.14,2.94,.07], [.046,.189,-.016,.13,-.20,.16],
    [-.018,.180,.017,.12,2.50,.05], [.005,.185,.016,.096,-.45,.21],
    [-.070,.180,.028,.093,2.81,-.05], [.071,.183,.020,.095,-.35,.09],
  ]) add(shoot,botanical,[cx+x,y,z+d],[l,l,l],[0,ay,az]);
  shoot.dispose();
  for (const [x,y,d,w] of [
    [-.139,.199,.002,.037],[-.117,.201,.010,.033],[-.012,.201,-.006,.025],
    [.107,.207,-.005,.042],[.137,.212,-.001,.024],
  ]) add(sphere,snow,[cx+x,y,z+d],[w,.009,w*.47],[.06,.24,-.09]);

  const cone = makePinecone();
  add(cone,botanical,[cx-.072,.174,z+.041],[.090,.099,.090],[.17,.28,.34]);
  add(cone,botanical,[cx+.049,.174,z+.039],[.075,.082,.075],[.25,-.64,-.48]);
  cone.dispose();
  for (const [x,y,d] of [[.014,.207,.048],[-.006,.213,.040],[.008,.223,.035]]) {
    add(sphere,red,[cx+x,y,z+d],[.009,.010,.009]);
  }
}
