import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { createIntroCrystal } from '../components/IntroCrystal.js';
import { createIntroFrost } from './IntroFrost.js';

const DURATION = 6.65;
const SIMPLIFIED_DURATION = .95;
const REPLAY_COVER_DURATION = .65;
const REPLAY_WAIT_DURATION = 2.40;
const { lerp, smoothstep } = THREE.MathUtils;
const curve = (value, start, end) => smoothstep(value, start, end);

// Composite the crystal in front of the frost in linear HDR. Its separate
// scene cannot leak into the glass transmission, fog depth or shadow passes.
class ForegroundCrystalPass extends Pass {
  constructor(camera, crystal, mobile) {
    super();
    this.needsSwap = false;
    this.camera = camera;
    this.crystal = crystal;
    this.scene = new THREE.Scene();
    this.scene.add(crystal.group);
    this.resolutionScale = mobile ? .84 : 1;
    this.layer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: mobile ? 0 : 2 });
    this.viewPosition = new THREE.Vector3();
    this.clearColor = new THREE.Color();
    this.defocus = 0;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        uIce: { value: this.layer.texture },
        uOffset: { value: new THREE.Vector2() },
        uIceBounds: { value: new THREE.Vector4() },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0., 1.);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uIce;
        uniform vec2 uOffset;
        uniform vec4 uIceBounds;
        varying vec2 vUv;
        void main() {
          if (any(greaterThan(abs(vUv - uIceBounds.xy), uIceBounds.zw))) discard;
          // The ice target stores premultiplied radiance. Filter colour and
          // coverage together so softening never makes dark fringing.
          vec4 ice = texture2D(uIce, vUv) * .44;
          ice += .14 * texture2D(uIce, vUv + uOffset * vec2(1., .43));
          ice += .14 * texture2D(uIce, vUv + uOffset * vec2(-1., -.43));
          ice += .14 * texture2D(uIce, vUv + uOffset * vec2(-.43, 1.));
          ice += .14 * texture2D(uIce, vUv + uOffset * vec2(.43, -1.));
          gl_FragColor = ice;
        }`,
    }));
  }

  setSize(width, height) {
    this.layer.setSize(Math.max(1, Math.round(width * this.resolutionScale)),
      Math.max(1, Math.round(height * this.resolutionScale)));
  }

  render(renderer, _writeBuffer, readBuffer) {
    const { group } = this.crystal;
    if (!group.visible) return;
    const camera = this.camera;
    const point = this.viewPosition.copy(group.position).applyMatrix4(camera.matrixWorldInverse);
    const radius = group.scale.x;
    const depth = -point.z;
    const projection = camera.projectionMatrix.elements;
    const nearest = Math.max(camera.near, depth - radius);
    const u = this.quad.material.uniforms;
    const blur = (.18 + 1.63 * this.defocus) * Math.max(.75, this.layer.height / 810);
    u.uOffset.value.set(blur / this.layer.width, blur / this.layer.height);
    u.uIceBounds.value.set(.5 + point.x * projection[0] / (2 * depth),
      .5 + point.y * projection[5] / (2 * depth),
      .68 * projection[0] * radius / nearest + u.uOffset.value.x * 3,
      .68 * projection[5] * radius / nearest + u.uOffset.value.y * 3);

    const previous = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(this.layer);
      renderer.setClearColor(0, 0);
      renderer.clear(true, true, false);
      // Sample the existing frozen view across each ice facet. Read and
      // draw targets stay separate, even when opening is replayed.
      this.crystal.bindBackdrop(readBuffer.texture, this.layer.width, this.layer.height);
      renderer.render(this.scene, camera);
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
      this.quad.render(renderer);
    } finally {
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.clearColor, clearAlpha);
      renderer.setRenderTarget(previous);
    }
  }

  dispose() {
    this.layer.dispose();
    this.quad.material.dispose();
    this.quad.dispose();
  }
}

export function createWinterIntro({ camera, canvas, button, replayButton, interaction, composer, volume, star, ribbonLanding, mobile }) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const crystal = createIntroCrystal();
  const frost = createIntroFrost({ mobile });
  const foreground = new ForegroundCrystalPass(camera, crystal, mobile);
  composer.addPass(frost);
  composer.addPass(foreground);

  const front = new THREE.Vector3();
  const viewTarget = new THREE.Vector3(0, 2.10, 0);
  const uv = new THREE.Vector2();
  const launchUV = new THREE.Vector2(.5, .37);
  const worldPoint = new THREE.Vector3(), projected = new THREE.Vector3();
  const setupCamera = new THREE.PerspectiveCamera();
  let phase = 'waiting', seconds = 0, waiting = 0, reduced = motion.matches;
  let launchDepth = 1.52, launchTurn = 0, path, keyboardStart = false;
  let replaying = false, coverElapsed = 0;

  function setPhase(next) {
    phase = next;
    canvas.parentElement.dataset.intro = next;
    button.dataset.stage = next;
    replayButton.hidden = next !== 'complete';
  }

  function placeCamera(view, time) {
    const descent = curve(time, .92, 4.02);
    const settle = curve(time, 4.72, DURATION);
    const move = 1 - settle;
    view.position.copy(front);
    viewTarget.set(0, 2.10, 0);
    if (!reduced) {
      view.position.x += (.065 - descent * .26) * move;
      view.position.y += (.19 - descent * .53) * move;
      view.position.z += (.12 - descent * .72) * move;
      viewTarget.x -= descent * .23 * move;
      viewTarget.y += (.13 - descent * .30) * move;
    }
    view.lookAt(viewTarget);
    view.updateMatrixWorld();
  }

  function fromLens(view, coord, depth, result) {
    const halfHeight = depth * Math.tan(THREE.MathUtils.degToRad(view.fov * .5));
    return result.set((coord.x * 2 - 1) * halfHeight * view.aspect, (coord.y * 2 - 1) * halfHeight, -depth)
      .applyMatrix4(view.matrixWorld);
  }

  function buildPath() {
    // The first two controls are anchored to lens rays. The rest live in
    // world space, approach +Z of the globe and end on the stitched ribbon.
    setupCamera.aspect = camera.aspect;
    setupCamera.fov = camera.fov;
    placeCamera(setupCamera, 1);
    const departure = fromLens(setupCamera, launchUV, launchDepth, new THREE.Vector3());
    const middleUV = uv.set(.507, .33);
    const middleDepth = lerp(launchDepth, front.z - 2.50, .47);
    const middle = fromLens(setupCamera, middleUV, middleDepth, new THREE.Vector3());
    const graze = new THREE.Vector3(-.96, 2.00, 2.29);
    middle.y = lerp(departure.y, graze.y, .53);
    path = new THREE.CatmullRomCurve3([
      departure, middle, graze,
      new THREE.Vector3(-1.39, 1.10, 2.27),
      ribbonLanding.clone().add(new THREE.Vector3(0, .018, .018)),
    ]);
  }

  function waitingPose() {
    const arrive = reduced ? 1 : curve(waiting, 0, 2.8);
    uv.set(lerp(.567, .487, arrive), lerp(.327, .374, arrive));
    if (!reduced) {
      uv.x += .0045 * Math.sin(waiting * 1.03);
      uv.y += .006 * Math.sin(waiting * 1.56);
    }
    launchUV.copy(uv);
    launchDepth = lerp(1.13, 1.52, arrive);
    launchTurn = reduced ? .06 : .22 * Math.sin(waiting * 1.09);
  }

  function beginReveal() {
    reduced = motion.matches;
    buildPath();
    setPhase('revealing');
  }

  function begin(event) {
    if (phase !== 'waiting') return;
    event.preventDefault();
    keyboardStart ||= event.detail === 0;
    beginReveal();
  }

  function replay(event) {
    if (phase !== 'complete') return;
    keyboardStart = event.detail === 0;
    reduced = motion.matches;
    replaying = true;
    seconds = waiting = coverElapsed = 0;
    canvas.inert = true;
    button.hidden = false;
    button.style.setProperty('--greeting-opacity', '0');
    frost.enabled = true;
    frost.uniforms.uAspect.value = camera.aspect;
    frost.uniforms.uReveal.value = 1;
    setPhase('covering');
  }

  function finish() {
    setPhase('complete');
    // Keep the frost atlas for a replay, with both passes out of the frame.
    frost.enabled = foreground.enabled = false;
    volume.setIntroAir(0, 0);
    button.hidden = true;
    canvas.inert = false;
    if (keyboardStart) canvas.focus({ preventScroll: true });
  }

  setPhase('waiting');
  canvas.inert = true;
  button.hidden = false;
  button.addEventListener('click', begin);
  replayButton.addEventListener('click', replay);

  return {
    get active() { return phase !== 'complete'; },
    resize() {
      front.copy(camera.position);
      frost.uniforms.uAspect.value = camera.aspect;
      if (phase === 'revealing') buildPath();
    },
    update(delta) {
      if (phase === 'complete') return;
      const frostUniforms = frost.uniforms;
      if (phase === 'covering') {
        if (frostUniforms.uReveal.value > 0) {
          // Draw a fully frosted frame over the current view before resetting.
          coverElapsed += delta;
          frostUniforms.uTime.value = 0;
          frostUniforms.uSimple.value = 1;
          frostUniforms.uFocus.value = 1;
          frostUniforms.uReveal.value = 1 - curve(coverElapsed, 0, reduced ? .30 : REPLAY_COVER_DURATION);
          return;
        }
        interaction.resetView();
        front.copy(camera.position);
        foreground.enabled = true;
        setPhase('waiting');
        if (keyboardStart) button.focus({ preventScroll: true });
      }
      if (phase === 'waiting') {
        waiting += delta;
        reduced = motion.matches;
        waitingPose();
        if (replaying && waiting >= (reduced ? 1.45 : REPLAY_WAIT_DURATION)) beginReveal();
      } else {
        seconds += delta;
      }
      const duration = reduced ? SIMPLIFIED_DURATION : DURATION;
      if (seconds >= duration) {
        finish();
        return;
      }

      placeCamera(camera, seconds);
      frostUniforms.uTime.value = reduced ? 0 : waiting + seconds;
      frostUniforms.uSimple.value = reduced ? 1 : 0;
      frostUniforms.uReveal.value = reduced ? curve(seconds, .05, duration)
        : .33 * curve(seconds, .28, 2.02) + .67 * curve(seconds, 2.20, 6.45);
      frostUniforms.uFocus.value = reduced ? curve(seconds, .08, duration)
        : .33 * curve(seconds, 1.30, 3.12) + .67 * curve(seconds, 2.76, 5.27);
      if (phase === 'waiting') frostUniforms.uOrigin.value.copy(launchUV);
      else frostUniforms.uOrigin.value.copy(launchUV).lerp(uv.set(.5, .50), curve(seconds, 2.0, 4.6) * .62);
      star.getWorldPosition(projected).project(camera);
      frostUniforms.uStar.value.set(projected.x * .5 + .5, projected.y * .5 + .5);
      volume.setIntroAir((1 - curve(seconds, reduced ? .06 : 2.42, duration)) * .85,
        reduced ? 0 : curve(seconds, 1.85, 6.32));

      // The first opening can wait for a tap indefinitely. Fade the greeting
      // with the reveal; replay gets the same fade after its short idle beat.
      const greetingArrival = reduced ? 1 : lerp(replaying ? 0 : .76, 1, curve(waiting, 0, .84));
      const textOpacity = greetingArrival * (1 - curve(seconds, .08, reduced ? .32 : .76));
      button.style.setProperty('--greeting-opacity', textOpacity.toFixed(3));

      const flight = curve(seconds, 1.0, 6.38);
      const fall = reduced ? 0 : flight;
      if (fall > 0) path.getPoint(fall, worldPoint);
      else fromLens(camera, launchUV, launchDepth, worldPoint);
      const turn = curve(seconds, .04, .85);
      const warmth = reduced ? .10 : .06 + .12 * Math.pow(.5 + .5 * Math.sin(waiting * 1.09), 5)
        + .64 * (turn - curve(seconds, .91, 1.8)) + .87 * (curve(seconds, 2.85, 3.65) - curve(seconds, 4.18, 5.04));
      crystal.group.position.copy(worldPoint);
      crystal.group.scale.setScalar(.096 + .135 * curve(fall, .11, .46) - .195 * curve(fall, .63, 1));
      const idleTilt = reduced ? 0 : .075 * Math.sin(waiting * .81) * (1 - turn);
      crystal.group.rotation.set(.14 + idleTilt + .32 * Math.sin(fall * 6.5), launchTurn + .78 * turn - .86 * fall,
        -.15 + .57 * turn + 1.48 * fall);
      foreground.defocus = reduced ? .27 : .32 - .23 * curve(seconds, 1.05, 3.44) + .44 * curve(seconds, 4.54, 6.27);
      crystal.update({
        time: frostUniforms.uTime.value,
        warmth,
        opacity: reduced ? 1 - curve(seconds, .04, .67) : curve(waiting + seconds, 0, .83) * (1 - curve(seconds, 6.15, 6.56)),
      });
    },
    dispose() {
      button.removeEventListener('click', begin);
      replayButton.removeEventListener('click', replay);
      composer.removePass(frost);
      composer.removePass(foreground);
      frost.dispose();
      foreground.dispose();
      crystal.dispose();
      volume.setIntroAir(0, 0);
      button.hidden = replayButton.hidden = true;
      canvas.inert = false;
    },
  };
}
