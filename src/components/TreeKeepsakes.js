import * as THREE from 'three';

const TAU = 2 * Math.PI;

// Choose real branch tips after placing the baubles and wire. In projection a
// light behind a keepsake is fine, while one crossing its face reads as a blemish.
function chooseTip(candidates, target, drop, radius, balls, wire) {
  let best, lowestScore = Infinity;
  for (const candidate of candidates) {
    const { tip, hasBauble } = candidate;
    const center = tip.clone();
    center.y -= drop;
    let overlap = 0;
    const clearance = (point, extra) => {
      if (point.z < center.z - radius * .35) return;
      const distance = Math.hypot(point.x - center.x, point.y - center.y);
      overlap = Math.max(overlap, Math.max(0, radius + extra - distance) / radius);
    };
    for (const ball of balls) clearance(ball.p, ball.s.x);
    for (const point of wire) clearance(point, radius * .12);
    const score = tip.distanceToSquared(target) / (radius * radius) + 12 * overlap + (hasBauble ? 16 : 0);
    if (score < lowestScore) { best = candidate; lowestScore = score; }
  }
  return best;
}

function citrusTexture() {
  const size = 128, bytes = new Uint8Array(size * size * 4);
  const boundaries = [0, .61, 1.32, 1.94, 2.70, 3.31, 4.04, 4.70, 5.55, TAU];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = 2 * (x + .5) / size - 1, v = 2 * (y + .5) / size - 1;
      const r = Math.hypot(u, v);
      const a = (Math.atan2(v, u) + TAU + .035 * Math.sin(6 * r)) % TAU;
      const sector = boundaries.findIndex((end, index) => index > 0 && a <= end) - 1;
      const gap = r * Math.min(a - boundaries[sector], boundaries[sector + 1] - a);
      const pith = Math.max(1 - THREE.MathUtils.smoothstep(gap, .015, .045),
        1 - THREE.MathUtils.smoothstep(r, .07, .125), THREE.MathUtils.smoothstep(r, .80, .86));
      const peel = THREE.MathUtils.smoothstep(r, .89, .92);
      const fibre = .5 + .5 * Math.sin(a * 93 + 4 * r + Math.sin(r * 22 + a * 7));
      const grain = .5 + .5 * Math.sin(87 * u + 119 * v + 5 * Math.sin(37 * v));
      const shade = .84 + .055 * Math.sin(sector * 4.3) + .12 * fibre + .055 * grain;
      const pigment = (pulp, white, rind) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(pulp * shade, white, pith), rind * (.91 + .09 * grain), peel);
      const i = 4 * (y * size + x);
      bytes[i] = pigment(224, 241, 166);
      bytes[i + 1] = pigment(111, 211, 81);
      bytes[i + 2] = pigment(39, 153, 34);
      bytes[i + 3] = 255 * THREE.MathUtils.lerp(.80 + .13 * fibre, 1, pith);
    }
  }
  const map = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function driedOrange() {
  // The thin flesh, raised rind and its return on the back form one closed skin.
  const rings = [[0, -.055], [.83, -.065], [.94, -.11], [1, -.071],
    [1, .067], [.94, .11], [.83, .065], [0, .055]];
  const sides = 64, pos = [], uv = [], indices = [];
  for (const [r, z] of rings) {
    for (let j = 0; j < sides; j++) {
      const a = TAU * j / sides, x = r * Math.cos(a), y = r * Math.sin(a);
      const edge = 1 + r * (.024 * Math.sin(a * 3 + .6) + .014 * Math.sin(a * 7));
      pos.push(x * edge, y * edge * .98, z + r * r * .068 * Math.sin(3 * a + .4));
      uv.push(.5 + .5 * x, .5 + .5 * y);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      if (i > 0) indices.push(a, b, a + sides);
      if (i < rings.length - 2) indices.push(b, b + sides, a + sides);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  const map = citrusTexture();
  // Alpha hashing lets light pass through the vesicles in the opaque/depth
  // pass, including the glass transmission capture. The rind is opaque.
  const material = new THREE.MeshStandardMaterial({ map, alphaHash: true, roughness: .67,
    emissive: '#78451e', emissiveIntensity: .27, emissiveMap: map });
  const mesh = new THREE.Mesh(shape, material);
  mesh.name = 'Dried orange slice';
  return mesh;
}

function mapleSnowflake() {
  const shape = new THREE.Shape();
  const left = [[-.11,.20],[-.095,.39],[-.262,.55],[-.224,.624],[-.081,.517],
    [-.07,.675],[-.20,.794],[-.156,.853],[-.061,.78],[-.059,.938]];
  const arm = [...left, [0,1], ...left.slice().reverse().map(([x,y]) => [-x,y])];
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6;
    for (const [j, [x,y]] of arm.entries()) {
      const px = x * Math.cos(a) + y * Math.sin(a), py = y * Math.cos(a) - x * Math.sin(a);
      if (i === 0 && j === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
  }
  shape.closePath();
  const cut = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6, x = .102 * Math.cos(a), y = .102 * Math.sin(a);
    if (i === 0) cut.moveTo(x, y); else cut.lineTo(x, y);
  }
  cut.closePath();
  shape.holes.push(cut);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .13, steps: 1, bevelSize: .012,
    bevelThickness: .017, bevelSegments: 2 });
  geometry.translate(0, 0, -.065);
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  const colours = [], maple = new THREE.Color('#d7b082'), edge = new THREE.Color('#9d6e44');
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const grain = Math.sin(position.getY(i) * 29 + Math.sin(position.getX(i) * 3.7));
    colour.copy(edge).lerp(maple, Math.abs(normal.getZ(i))).multiplyScalar(.97 + .036 * grain);
    colours.push(colour.r, colour.g, colour.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .76 }));
  mesh.name = 'Pierced maple snowflake';
  return mesh;
}

export function createTreeKeepsakes(tips, height, crownRadius, balls, wire) {
  const group = new THREE.Group();
  group.name = 'Handmade tree keepsakes';
  const thread = new THREE.MeshStandardMaterial({ color: '#b9a078', roughness: .91 });
  const available = tips.slice();
  const hang = (body, target, radius, yaw, tilt) => {
    const drop = 1.50 * radius;
    const selected = chooseTip(available, target, drop, radius, balls, wire);
    available.splice(available.indexOf(selected), 1);
    const ornament = new THREE.Group();
    ornament.position.copy(selected.tip);
    ornament.rotation.y = yaw;
    body.scale.setScalar(radius);
    body.position.y = -drop;
    body.rotation.z = tilt;
    body.castShadow = body.receiveShadow = true;
    ornament.add(body);
    // A loop returns behind the top of the ornament and wraps over the twig.
    const eyeX = -Math.sin(tilt) * .90, eyeY = -1.50 + Math.cos(tilt) * .90;
    const path = [[-.043,.038,0],[.018,0,.044],[eyeX,eyeY,.113],
      [eyeX,eyeY,-.11],[-.066,-.034,-.043]].map(([x,y,z]) => new THREE.Vector3(x,y,z).multiplyScalar(radius));
    const loop = new THREE.CatmullRomCurve3(path, true);
    ornament.add(new THREE.Mesh(new THREE.TubeGeometry(loop, 25, radius * .022, 5, true), thread));
    group.add(ornament);
  };
  hang(driedOrange(), new THREE.Vector3(-.39 * crownRadius, height * .34, .65 * crownRadius),
    height * .039, -.15, -.12);
  hang(mapleSnowflake(), new THREE.Vector3(.31 * crownRadius, height * .40, .61 * crownRadius),
    height * .037, .23, .09);
  return group;
}
