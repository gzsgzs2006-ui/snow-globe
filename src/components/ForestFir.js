import * as THREE from 'three';
import { random } from '../utils.js';

/** One closed crown. The small tips interrupt the outline from every angle. */
export function createForestFirGeometry(seed, detail = true) {
  const rng = random(seed);
  const { smoothstep, lerp } = THREE.MathUtils;
  const radial = detail ? 22 : 14;
  const rows = detail ? 44 : 24;
  const windShaped = seed % 2 === 0;
  const whorls = detail ? (windShaped ? 12 : 15) : 10;
  const phase = rng() * Math.PI * 2;
  const width = (windShaped ? .91 : 1.06) + .13 * rng();
  const lean = windShaped ? .093 : .044;
  const leanX = (rng() - .5) * lean;
  const leanZ = (rng() - .5) * lean;
  const boughs = [];

  for (let i = 0; i < whorls; ++i) {
    const t = i / (whorls - 1);
    const height = lerp(.116, .97, t ** (windShaped ? .92 : 1.21))
      + (rng() - .5) * (.018 + .071 * (1 - t));
    const count = Math.round(6 - 2.5 * t + rng());
    const turn = phase + i * 2.4 + (rng() - .5) * .88;
    const reach = .75 + rng() * .46;
    for (let j = 0; j < count; ++j) {
      if (j > 1 && rng() < (windShaped ? .28 : .13)) continue;
      const angle = turn + j * Math.PI * 2 / count + (rng() - .5) * .88;
      const exposure = windShaped ? .86 + .21 * Math.cos(angle - phase - .6) : 1;
      const span = (1 - height) ** (windShaped ? .92 : .82);
      boughs.push({
        angle,
        height: height + (rng() - .5) * .102 * span,
        reach: (.094 + .091 * rng()) * span * reach * exposure,
        droop: (.006 + .055 * rng()) * span,
        below: (.024 + .046 * rng()) * (.53 + .47 * span),
        above: (.040 + .052 * rng()) * (.46 + .54 * span),
        spread: .13 + rng() * .62,
      });
    }
  }

  function crownRadius(y, angle) {
    // Keep the dark centre of the crown continuous between boughs. Pointed
    // ends are staggered both vertically and around the axis so the sides of
    // the grove have a hand-shaped outline from any camera heading.
    const taper = (1 - y) ** .87;
    let extension = 0;
    for (const bough of boughs) {
      if (y < bough.height - bough.droop - bough.below || y > bough.height + bough.above) continue;
      const across = smoothstep(Math.cos(angle - bough.angle), bough.spread, .99);
      const feather = detail ? .006 * across * Math.sin(13 * (angle - bough.angle) + bough.height * 27) : 0;
      const offset = y - bough.height + bough.droop * across + feather;
      const vertical = 1 - smoothstep(Math.abs(offset), 0, offset < 0 ? bough.below : bough.above);
      extension = Math.max(extension, bough.reach * across * vertical);
    }
    const tuft = .011 * Math.sin(5 * angle + y * 26 + phase)
      + (detail ? .010 : .005) * Math.sin(9 * angle - y * 67);
    const skirt = windShaped ? .010 : .031 * Math.sin(Math.PI * smoothstep(y, .03, .52));
    const base = (.086 + skirt + tuft) * taper + extension;
    return width * lerp(.013 * (1 - y), base, smoothstep(y, .013, .143));
  }

  const positions = [0, 0, 0];
  const indices = [];
  for (let row = 0; row < rows; ++row) {
    const y = ((row + 1) / (rows + 1)) ** .91;
    const sweep = y * y + (windShaped ? Math.sin(y * Math.PI * 2) * .23 : 0);
    const x = leanX * sweep, z = leanZ * sweep;
    const first = 1 + row * radial;
    for (let side = 0; side < radial; ++side) {
      const angle = phase + side * Math.PI * 2 / radial + y * .39;
      const r = crownRadius(y, angle);
      positions.push(x + Math.cos(angle) * r, y, z + Math.sin(angle) * r);
      const current = first + side;
      const next = first + (side + 1) % radial;
      if (row === 0) indices.push(0, current, next);
      else indices.push(current - radial, current, next - radial, next - radial, current, next);
    }
  }
  const tip = positions.length / 3;
  const last = tip - radial;
  positions.push(leanX, 1, leanZ);
  for (let side = 0; side < radial; ++side) {
    indices.push(last + side, tip, last + (side + 1) % radial);
  }

  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  crown.setIndex(indices);
  crown.computeVertexNormals();
  crown.computeBoundingSphere();
  return crown;
}
