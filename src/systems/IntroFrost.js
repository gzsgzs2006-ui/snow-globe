import {
  CanvasTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
  ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { random } from '../utils.js';

// Seeded, non-moving detail on the optical surface. The fern-like primary
// crystals taper into short side branches and pinpoints of ice at their tips.
function iceCrystalTexture(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = random(61776);
  const range = (a, b) => a + (b - a) * rng();
  ctx.scale(size / 1024, size / 1024);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineCap = 'round';

  function grow(x, y, angle, length, weight, remaining, pattern) {
    const jitter = (a, b) => a + (b - a) * pattern();
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const bend = jitter(-.08, .08) * length;
    const px = t => x + t * length * dx - dy * bend * t * t;
    const py = t => y + t * length * dy + dx * bend * t * t;
    ctx.globalAlpha = weight;
    ctx.lineWidth = Math.max(.51, length * .016);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + dx * length * .5, y + dy * length * .5, px(1), py(1));
    ctx.stroke();
    if (!remaining) {
      if (pattern() < .28) {
        ctx.fillRect(px(1) - .5, py(1) - .5, jitter(.8, 1.7), jitter(.8, 1.7));
      }
      return;
    }
    const spacing = jitter(.085, .175);
    for (let t = jitter(.13, .30); t < .95; t += spacing * jitter(.67, 1.25)) {
      for (const side of [-1, 1]) {
        if (pattern() < .10) continue;
        const branchLength = length * (1.13 - t) * jitter(.29, .49);
        const offset = jitter(.79, 1.24) * side;
        grow(px(t), py(t), angle + offset, branchLength, weight * jitter(.69, .97), remaining - 1, pattern);
      }
    }
  }

  for (let patch = 0; patch < 224; patch++) {
    const x = range(0, 1024), y = range(0, 1024);
    const length = patch < 82 ? range(29, 71) : range(7, 32);
    const primary = range(0, Math.PI * 2);
    const branches = patch < 82 ? Math.floor(range(2, 5)) : Math.floor(range(1, 4));
    const seed = Math.floor(range(0, 0x10000000));
    // Replicate the parts that grow over a tile boundary without a seam.
    const offsetsX = [0], offsetsY = [0];
    if (x < length * 1.24) offsetsX.push(1024);
    if (x > 1024 - length * 1.24) offsetsX.push(-1024);
    if (y < length * 1.24) offsetsY.push(1024);
    if (y > 1024 - length * 1.24) offsetsY.push(-1024);
    for (const offsetX of offsetsX) for (const offsetY of offsetsY) {
      const pattern = random(seed);
      ctx.save();
      ctx.translate(offsetX, offsetY);
      for (let i = 0; i < branches; i++) {
        const angle = primary + i * Math.PI / 3 + (pattern() - .5) * .4;
        grow(x, y, angle, length * (.44 + .56 * pattern()), .20 + .26 * pattern(), length > 40 ? 2 : 1, pattern);
      }
      ctx.restore();
    }
  }

  for (let i = 0; i < 4100; i++) {
    ctx.globalAlpha = range(.018, .27);
    const x = rng() * 1024, y = rng() * 1024;
    ctx.fillRect(x, y, range(.35, 1.5), range(.42, 1.45));
  }
  const texture = new CanvasTexture(canvas);
  texture.name = 'Dendritic frost on the opening glass';
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

// A compact separable low-pass on two 1/6-size HDR buffers. A weighted
// kernel spreads warm lights continuously, so the sharp rim never reappears
// as several displaced copies through the frost.
const blurFragment = /* glsl */ `
  uniform sampler2D uImage;
  uniform vec2 uStep;
  varying vec2 vUv;
  void main() {
    vec3 total = vec3(0.);
    float weight = 0.;
    for (int i = -12; i <= 12; i++) {
      float x = float(i);
      float w = exp(-x * x * .017);
      total += texture2D(uImage, vUv + x * uStep).rgb * w;
      weight += w;
    }
    gl_FragColor = vec4(total / weight, 1.);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D uSoftImage;
  uniform sampler2D uCrystals;
  uniform float uTime;
  uniform float uReveal;
  uniform float uAspect;
  uniform float uFocus;
  uniform float uSimple;
  uniform vec2 uOrigin;
  uniform vec2 uStar;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x),
      mix(hash(cell + vec2(0., 1.)), hash(cell + 1.), f.x), f.y);
  }

  void main() {
    vec2 proportion = vec2(uAspect, 1.);
    vec2 p = (vUv - .5) * proportion;
    vec2 d = (vUv - uOrigin) * proportion;
    vec2 grain = mat2(.982, .189, -.189, .982) * p;
    float crystal = texture2D(uCrystals, grain * 1.08 + vec2(.38, .58)).r;
    float shape = noise(p * 7. + vec2(12., 8.));
    float breaks = noise(mat2(.8, .6, -.6, .8) * p * 25. + 4.);
    float edgeDistance = max(abs(vUv.x - .51) * 2.04, abs(vUv.y - .52) * 2.08);
    float bank = smoothstep(.45, 1.10, edgeDistance + .28 * shape + .08 * breaks);
    float shards = smoothstep(.015, .44, crystal);

    // A narrow, crooked opening climbs toward the tree light first. It later
    // widens asymmetrically as separate pockets of frost melt into one.
    float spreading = smoothstep(.32, .71, uReveal);
    float towardStar = clamp(d.y / max(.12, uStar.y - uOrigin.y), 0., 1.);
    float driftToStar = (uStar.x - uOrigin.x) * uAspect * towardStar;
    d.x -= (driftToStar + .024 * sin(d.y * 9.) * (1. - towardStar)) * (1. - spreading);
    d.x *= mix(2.68, 1., spreading);
    d.y *= mix(mix(3.2, .66, step(0., d.y)), 1., spreading);
    float farCorner = length(max(uOrigin, 1. - uOrigin) * proportion);
    float radius = uReveal * max(1.03, farCorner + .18);
    float irregularity = (shape - .5) * .22 + (breaks - .52) * .092 + shards * .037;
    float contour = length(d) + irregularity - radius;
    float melt = (1. - smoothstep(-.052, .045, contour)) * smoothstep(.018, .12, uReveal);
    melt = mix(melt, 1., smoothstep(.90, 1., uReveal));
    float rim = exp(-abs(contour) * 49.) * smoothstep(.05, .23, uReveal)
      * (1. - smoothstep(.65, .98, uReveal));
    if (uSimple > .5) {
      melt = uReveal;
      rim = 0.;
    }

    vec2 starDistance = (vUv - uStar) * proportion;
    float starFocus = exp(-dot(starDistance, starDistance) * 655.) * melt;
    float focus = max(uFocus, starFocus * .92);
    vec2 drift = vec2(breaks - .5, shape - .5) * .025 / proportion * (1. - melt);
    vec3 diffuse = texture2D(uSoftImage, vUv + drift).rgb;
    vec3 sharp = texture2D(tDiffuse, vUv).rgb;
    vec3 dark = vec3(.0026, .0062, .015);
    vec3 blue = vec3(.009, .023, .048);
    vec2 glowPosition = (p - vec2(.015, -.028)) * vec2(.86, 1.9);
    float light = exp(-dot(glowPosition, glowPosition) * 2.1);
    float driftVeil = noise(p * vec2(4.6, 6.3) + vec2(uTime * -.013, uTime * .005));
    vec3 cloud = mix(dark, blue, light * (.33 + .67 * driftVeil));
    vec3 frosted = cloud + min(diffuse, vec3(.43)) * mix(.035, .009, bank);
    frosted += vec3(.004, .012, .026) * (.40 + .60 * shape) * bank;
    frosted += vec3(.087, .150, .221) * shards * mix(.043, .75, bank) * (.52 + .48 * shape);
    float leakingGold = clamp(diffuse.r - 1.12 * diffuse.b - .048, 0., .58);
    frosted += vec3(.26, .151, .050) * leakingGold * light * (1. - bank);
    vec3 world = mix(diffuse, sharp, smoothstep(.22, .98, focus));
    vec3 colour = mix(frosted, world, melt);
    colour += vec3(.102, .186, .306) * rim * (.018 + shards * .40) * (.4 + .6 * breaks);
    gl_FragColor = vec4(colour, 1.);
  }
`;

class IntroFrostPass extends ShaderPass {
  constructor(mobile) {
    const crystals = iceCrystalTexture(mobile ? 512 : 1024);
    super(new ShaderMaterial({
      name: 'Winter opening frost and soft focus',
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tDiffuse: { value: null },
        uCrystals: { value: crystals },
        uSoftImage: { value: null },
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uAspect: { value: 1 },
        uFocus: { value: 0 },
        uSimple: { value: 0 },
        uOrigin: { value: new Vector2(.50, .37) },
        uStar: { value: new Vector2(.46, .81) },
      },
      vertexShader,
      fragmentShader,
    }));
    this.crystals = crystals;
    this.scratch = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    this.soft = this.scratch.clone();
    this.blurMaterial = new ShaderMaterial({
      name: 'Winter opening soft light diffusion',
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { uImage: { value: null }, uStep: { value: new Vector2() } },
      vertexShader,
      fragmentShader: blurFragment,
    });
    this.blurQuad = new FullScreenQuad(this.blurMaterial);
    this.uniforms.uSoftImage.value = this.soft.texture;
  }

  setSize(width, height) {
    const w = Math.max(1, Math.ceil(width / 6)), h = Math.max(1, Math.ceil(height / 6));
    this.scratch.setSize(w, h);
    this.soft.setSize(w, h);
  }

  render(renderer, writeBuffer, readBuffer) {
    const blur = this.blurMaterial.uniforms;
    const { uAspect, uReveal } = this.uniforms;
    const opening = Math.min(1, uReveal.value / .30);
    const easing = opening * opening * (3 - 2 * opening);
    const spread = .0072 - .0048 * easing;
    blur.uImage.value = readBuffer.texture;
    blur.uStep.value.set(spread / uAspect.value, 0);
    renderer.setRenderTarget(this.scratch);
    this.blurQuad.render(renderer);
    blur.uImage.value = this.scratch.texture;
    blur.uStep.value.set(0, spread);
    renderer.setRenderTarget(this.soft);
    this.blurQuad.render(renderer);
    super.render(renderer, writeBuffer, readBuffer);
  }

  dispose() {
    this.crystals.dispose();
    this.crystals.image.width = this.crystals.image.height = 0;
    this.scratch.dispose();
    this.soft.dispose();
    this.blurMaterial.dispose();
    this.blurQuad.dispose();
    super.dispose();
  }
}

export function createIntroFrost({ mobile = false } = {}) {
  return new IntroFrostPass(mobile);
}
