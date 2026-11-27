import * as THREE from 'three';
import { random } from '../utils.js';

// The broad top faces meet at a fine ridge. Lower faces are flatter, leaving
// a small but legible thickness when the flake rolls edge-on.
const section = [
  [0, .79, 1.03], [.69, .52, .96], [1, .11, .89], [.80, -.37, .92],
  [0, -.55, .98], [-.80, -.37, .90], [-1, .11, .88], [-.64, .49, .95],
];
const armLengths = [1, .961, .981, .947, .987, .969];
const tiers = [
  [.246, .195, .015],
  [.403, .276, .019],
  [.565, .239, .015],
  [.728, .161, .010],
  [.859, .091, .006],
];

export function createIntroCrystalGeometry() {
  const rng = random(4921);
  const positions = [], ice = [], indices = [];
  const jitter = radius => (rng() * 2 - 1) * radius;

  function prism(points, widths, clarity, thickness = .67) {
    const first = positions.length / 3;
    const sides = section.length;
    for (let row = 0; row < points.length; row++) {
      const [x, y, z] = points[row];
      const previous = points[Math.max(0, row - 1)];
      const next = points[Math.min(points.length - 1, row + 1)];
      const dx = next[0] - previous[0], dy = next[1] - previous[1];
      const width = widths[row], scale = width / Math.hypot(dx, dy);
      const shade = clarity + jitter(.036);
      for (const [u, v, tint] of section) {
        positions.push(x + dy * u * scale, y - dx * u * scale, z + v * width * thickness);
        ice.push(shade * tint);
      }
    }
    for (let row = 0; row < points.length - 1; row++) {
      for (let col = 0; col < sides; col++) {
        const a = first + row * sides + col;
        const b = first + row * sides + (col + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    const last = first + (points.length - 1) * sides;
    for (let col = 1; col < sides - 1; col++) {
      indices.push(first, first + col + 1, first + col, last, last + col, last + col + 1);
    }
  }

  for (let arm = 0; arm < 6; arm++) {
    const angle = Math.PI * (.5 + arm / 3);
    const c = Math.cos(angle), s = Math.sin(angle), extent = armLengths[arm];
    const curve = jitter(.018), bow = jitter(.017);
    const place = (r, side = 0, z = 0) => {
      const u = Math.sin(Math.PI * r);
      const offset = side + curve * u;
      return [extent * r * c - offset * s, extent * r * s + offset * c, z + bow * u];
    };
    const stem = [.074, .154, .228, .361, .466, .586, .716, .838, .925, 1.0];
    prism(stem.map(r => place(r)),
      [.029, .035, .028, .033, .026, .023, .017, .0125, .0068, .0012],
      .99 + jitter(.022));

    for (const side of [-1, 1]) {
      for (const [tier, [root, length, width]] of tiers.entries()) {
        const attachment = root + jitter(.012);
        const reach = extent * length * (1 + jitter(.10));
        const rake = .51 + jitter(.06);
        const lift = jitter(.013);
        const twig = (t, forward = 0, outside = 0, localZ = 0) => place(
          attachment + reach * t * (rake + .085 * t) + forward,
          side * (reach * t * (.93 - .105 * t) + outside),
          lift * t + localZ,
        );
        prism([0, .20, .46, .70, .88, 1].map(t => twig(t)),
          [width * .60, width, width * .90, width * .67, width * .40, .0015],
          .94 + jitter(.025));
        if (tier === 4) continue;

        // The pairs at the shoulder carry longer forked fingers, while the
        // thinner outer branchlets leave a quiet interval between the arms.
        const fingers = tier < 3 ? [[.28, .31], [.53, .38], [.76, .27]] : [[.35, .32], [.67, .27]];
        for (const [t, lengthFactor] of fingers) {
          const base = t + jitter(.042);
          const finger = reach * lengthFactor * (1 + jitter(.14));
          const tipLift = jitter(.008);
          prism([
            twig(base),
            twig(base, finger * .53, finger * .16, tipLift * .42),
            twig(base, finger, finger * .38, tipLift),
          ], [width * .43, width * .39, .0009], .86 + jitter(.035), .57);
        }
        if (tier < 2 && rng() > .35) {
          prism([twig(.45), twig(.55, -.021, reach * .20, lift * .28)],
            [width * .33, .0011], .82, .55);
        }
      }
    }
  }

  // The center is a tiny hollow hexagonal plate. Inverse bevels put a narrow
  // ridge between the opening and the six branch roots on either face.
  const hub = positions.length / 3;
  const ring = [
    [.043, -.010, .78], [.056, -.021, .88], [.103, -.021, .93], [.128, -.008, .87],
    [.123, .008, .90], [.093, .026, 1.01], [.057, .021, .95], [.043, .010, .82],
  ];
  for (const [radius, z, tint] of ring) {
    for (let j = 0; j < 6; j++) {
      const angle = Math.PI * (.5 + j / 3);
      const r = radius * (1 + .017 * Math.cos(j * 2.4));
      positions.push(r * Math.cos(angle), r * Math.sin(angle), z);
      ice.push(tint);
    }
  }
  for (let i = 0; i < ring.length; i++) {
    const next = (i + 1) % ring.length;
    for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6;
      const a = hub + i * 6 + j, b = hub + i * 6 + k;
      const c = hub + next * 6 + j, d = hub + next * 6 + k;
      indices.push(a, b, c, b, d, c);
    }
  }

  let radius = 0;
  for (let i = 0; i < positions.length; i += 3) {
    radius = Math.max(radius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));
  }
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(positions.map(p => p / radius), 3));
  indexed.setAttribute('aIce', new THREE.Float32BufferAttribute(ice, 1));
  indexed.setIndex(indices);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  geometry.computeVertexNormals();
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  return geometry;
}
