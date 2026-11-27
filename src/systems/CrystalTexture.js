import * as THREE from 'three';

// Focus changes the optics, never the crystal's underlying growth pattern.
const crystalShapes = new Map();
const TAU = Math.PI * 2;
const SIZE = 512;

/** A softly focused photograph-like dendrite, generated without image assets. */
export function createCrystalTexture(variant = 0, blur = 0) {
  const habit = ((Math.round(Number(variant) || 0) % 4) + 4) % 4;
  const softness = Math.min(24, Math.max(0, Number(blur) || 0));
  if (!crystalShapes.has(habit)) crystalShapes.set(habit, growCrystal(habit));

  const source = document.createElement('canvas');
  source.width = source.height = SIZE;
  const ctx = source.getContext('2d');
  ctx.translate(SIZE / 2, SIZE / 2);
  const limbs = crystalShapes.get(habit);

  // Thin ice has a dim blue edge around a brighter transparent central vein.
  // These narrow tapered ribbons leave air between the forks, even out of focus.
  for (const limb of limbs) {
    ctx.fillStyle = `rgba(142,190,223,${0.17 * limb.light})`;
    ribbon(ctx, limb, 2.05);
  }
  for (const limb of limbs) {
    ctx.fillStyle = `rgba(214,237,252,${0.82 * limb.light})`;
    ribbon(ctx, limb, 1);
  }
  for (const limb of limbs) {
    ctx.fillStyle = `rgba(252,254,255,${0.87 * limb.light})`;
    ribbon(ctx, limb, 0.25, -0.22, -0.25);
  }

  let image = source;
  if (softness > 0) {
    image = document.createElement('canvas');
    image.width = image.height = SIZE;
    const optical = image.getContext('2d');
    // A broad soft shoulder plus a quiet finer core approximates the point-
    // spread of a lens. It retains branching instead of turning six thin arms
    // into an opaque white star. Both terms soften as the focus moves nearer.
    optical.filter = `blur(${softness}px)`;
    optical.globalAlpha = 0.76;
    optical.drawImage(source, 0, 0);
    optical.filter = `blur(${softness * 0.52}px)`;
    optical.globalAlpha = 0.52;
    optical.drawImage(source, 0, 0);
    optical.filter = 'none';
    optical.globalAlpha = 1;
  }
  // Snapshot the completed optical texture as immutable RGBA pixels, shared
  // by all specimens of this crystal habit.
  const pixels = image.getContext('2d').getImageData(0, 0, SIZE, SIZE).data;
  const texture = new THREE.DataTexture(
    new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType,
  );
  texture.name = `Dendritic ice ${habit + 1}, focus ${softness}`;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = true;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function growCrystal(variant) {
  const habits = [
    // Broad stellar dendrite: long open fern branches and fine secondary forks.
    { radius: 216, width: 8.4,
      rows: [.22, .43, .65, .86],
      lengths: [.16, .34, .30, .13], fork: .28 },
    // Slender fern with one long pair of barbs midway up each arm.
    { radius: 207, width: 7.2,
      rows: [.28, .52, .77],
      lengths: [.15, .36, .17], fork: .31 },
    // Open stellar crystal: fewer, longer primary forks, with generous gaps.
    { radius: 214, width: 8.8,
      rows: [.26, .52, .72, .91],
      lengths: [.18, .37, .25, .078], fork: .35 },
    { radius: 210, width: 7.0,
      rows: [.36, .65, .84],
      lengths: [.28, .32, .14], fork: .22 },
  ];
  const h = habits[variant];
  let seed = (0x6d2b79f5 ^ (variant + 1) * 9721) >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const range = (a, b) => a + (b - a) * random();
  const limbs = [];

  for (let arm = 0; arm < 6; arm++) {
    const angle = arm * TAU / 6 + range(-0.016, 0.016);
    const radius = h.radius * range(0.91, 1.035);
    const bow = range(-1.35, 1.35);
    const toCanvas = point => ({
      x: point.x * Math.cos(angle) + point.y * Math.sin(angle),
      y: point.x * Math.sin(angle) - point.y * Math.cos(angle),
    });
    const add = (a, b, width, tip, bend = 0, light = 1) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length < 1.8) return null;
      const control = { x: (a.x + b.x) / 2 - dy / length * bend,
        y: (a.y + b.y) / 2 + dx / length * bend };
      const limb = { a: toCanvas(a), b: toCanvas(b), c: toCanvas(control),
        width, tip, light };
      limbs.push(limb);
      return { a, b, c: control };
    };
    const stem = add({ x: 0, y: 0 }, { x: 0, y: radius },
      h.width * range(.90, 1.12), 1.25, bow, range(.80, 1));

    for (let row = 0; row < h.rows.length; row++) {
      const at = h.rows[row] + range(-.018, .018);
      const base = pointOn(stem, at);
      for (const side of [-1, 1]) {
        // Sixty-degree growth gives dendrites their crystalline habit. Slight
        // length differences preserve a natural specimen's imperfect symmetry.
        const direction = side * (Math.PI / 3 + range(-.018, .018));
        const length = radius * h.lengths[row] * range(.78, 1.13);
        const end = growEnd(base, direction, length);
        const branchWidth = h.width * (.66 - row / h.rows.length * .17);
        const branch = add(base, end, branchWidth, .30, range(-.6, .6), range(.83, 1));
        if (!branch) continue;

        // Separate inner and outer forks produce little needles of negative
        // space, rather than the solid chevrons of a snowflake icon.
        const forkAt = (row === 1 && variant === 0) ? [.40, .73] : [.53];
        for (let f = 0; f < forkAt.length; f++) {
          const root = pointOn(branch, forkAt[f] + range(-.035, .035));
          const remaining = 1 - forkAt[f];
          const forkLength = length * h.fork * (f ? .72 : 1) * range(.88, 1.12);
          for (const outside of [false, true]) {
            if (outside && (row + arm + variant) % 3 === 0) continue;
            const forkAngle = outside ? side * Math.PI * 2 / 3 : 0;
            const tip = growEnd(root, forkAngle, forkLength * (outside ? .89 : 1));
            const fork = add(root, tip, branchWidth * .49, .17, range(-.3, .3), range(.82, .97));
            if (fork && row > 0 && row < h.rows.length - 2 && f === 0 && outside) {
              const twigRoot = pointOn(fork, .59);
              const twigEnd = growEnd(twigRoot, side * Math.PI / 3,
                Math.min(forkLength * .38, length * remaining * .22));
              add(twigRoot, twigEnd, branchWidth * .25, .08, .12, .88);
            }
          }
        }
        if (variant === 1 && row > 0 && row < h.rows.length - 2) {
          const root = pointOn(branch, .76);
          add(root, growEnd(root, 0, length * .15), branchWidth * .37, .12, .1, .88);
        }
      }
    }
    // A few tiny basal needles make the centre feel grown, without a hexagon
    // outline, hub disc or a second six-point star inside the crystal.
    for (const side of [-1, 1]) {
      const root = pointOn(stem, .095);
      add(root, growEnd(root, side * Math.PI / 3, radius * .065),
        h.width * .35, .10, .1, .82);
    }
  }
  return limbs;
}

function pointOn(limb, t) {
  const s = 1 - t;
  return { x: s * s * limb.a.x + 2 * s * t * limb.c.x + t * t * limb.b.x,
    y: s * s * limb.a.y + 2 * s * t * limb.c.y + t * t * limb.b.y };
}

function growEnd(root, angle, requestedLength) {
  const dx = Math.sin(angle), dy = Math.cos(angle);
  let length = requestedLength;
  // Keep neighbouring arm fans apart. Overlapping barbs would blur into a
  // continuous six-point plate instead of a light, open branched silhouette.
  for (const side of [-1, 1]) {
    const growthAcrossEdge = side * dx - .555 * dy;
    if (growthAcrossEdge > 0) {
      length = Math.min(length, Math.max(0, (.555 * root.y - side * root.x - 1.3) / growthAcrossEdge));
    }
  }
  return { x: root.x + dx * length, y: root.y + dy * length };
}

function ribbon(ctx, limb, scale, offsetX = 0, offsetY = 0) {
  const left = [], right = [];
  const steps = 9;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, s = 1 - t;
    const p = pointOn(limb, t);
    const dx = 2 * (s * (limb.c.x - limb.a.x) + t * (limb.b.x - limb.c.x));
    const dy = 2 * (s * (limb.c.y - limb.a.y) + t * (limb.b.y - limb.c.y));
    const length = Math.max(.001, Math.hypot(dx, dy));
    const halfWidth = (limb.tip + (limb.width - limb.tip) * Math.pow(1 - t, .74)) * scale / 2;
    const nx = -dy / length * halfWidth, ny = dx / length * halfWidth;
    left.push([p.x + nx + offsetX, p.y + ny + offsetY]);
    right.push([p.x - nx + offsetX, p.y - ny + offsetY]);
  }
  ctx.beginPath();
  ctx.moveTo(...left[0]);
  for (let i = 1; i < left.length; i++) ctx.lineTo(...left[i]);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(...right[i]);
  ctx.closePath();
  ctx.fill();
}
