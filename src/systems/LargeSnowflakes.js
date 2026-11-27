import * as THREE from 'three';
import { random } from '../utils.js';
import { winterGroundHeight } from '../components/WinterGround.js';

import { createCrystalTexture } from './CrystalTexture.js';

function iceMaterial(sharp, soft, near, softness) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSharp: { value: sharp }, uSoft: { value: soft },
      uNear: { value: Number(near) }, uOpacity: { value: 1 },
      uSoftness: { value: softness },
    },
    vertexShader: `
      uniform float uNear, uSoftness;
      varying vec2 vUv;
      varying float vBlur, vLight, vFacing;
      void main() {
        vUv = uv;
        vec4 viewPoint = modelViewMatrix * vec4(position,1.);
        vec4 focusPoint = viewMatrix * vec4(0.,2.1,0.,1.);
        float lensOffset = -focusPoint.z / max(.01,-viewPoint.z) - 1.;
        // As the orbit passes a physical flake, fade before its out-of-focus
        // footprint can fill the lens or straddle the camera's near plane.
        float centreDepth = -modelViewMatrix[3].z;
        float span = length(modelMatrix[0].xyz) * projectionMatrix[1][1]
                   / max(.01, 2.*centreDepth);
        float lensCoverage = (1.-smoothstep(.36,.62,span))*smoothstep(.6,1.5,centreDepth);
        // Finite-aperture focus, relative to the miniature. The far grains
        // are already softened by their small projected footprint.
        // A different circle of confusion for each passing specimen. The old
        // near formula saturated to 1 for virtually every lens-edge crystal,
        // hiding them all in the same broad, very faint blur.
        float nearBlur = .59 + uSoftness*.28
          + .11*smoothstep(.24,.95,lensOffset);
        float defocus = max(uNear,smoothstep(.18,.86,lensOffset));
        vBlur = clamp(mix(.20 + uSoftness,nearBlur,defocus),0.,1.);
        vec3 face = normalize(mat3(modelMatrix)*normal);
        vec3 key = normalize(vec3(-.66,.58,-.49));
        vLight = .53 + .31 * abs(dot(face,key));
        vec3 toLens = normalize(cameraPosition-(modelMatrix*vec4(position,1.)).xyz);
        float behindFocus = smoothstep(.4,3.,centreDepth+focusPoint.z);
        vFacing = (.54 + .46*abs(dot(face,toLens))) * lensCoverage
                * (1.-.82*uNear*behindFocus);
        gl_Position = lensCoverage > .0001 ? projectionMatrix*viewPoint : vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      uniform sampler2D uSharp, uSoft;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vBlur, vLight, vFacing;
      void main() {
        vec4 sharp = texture2D(uSharp,vUv);
        vec4 soft = texture2D(uSoft,vUv);
        // Mix premultiplied radiance so transparent texels cannot darken
        // the branched silhouette when camera zoom changes the focus.
        float blur = smoothstep(0.,1.,vBlur);
        float coverage = mix(sharp.a,soft.a,blur);
        if (coverage*uOpacity < .002) discard;
        vec3 ice = mix(sharp.rgb*sharp.a,soft.rgb*soft.a,blur) / coverage;
        ice *= mix(vec3(.43,.56,.72),vec3(.81,.90,.98),vLight);
        // Defocus and the lens edge lose the outer barbs first. This keeps
        // passing crystals light and incomplete instead of outlined icons.
        float edge = 1.-smoothstep(.66,.99,length(vUv-.5)*2.);
        gl_FragColor = vec4(clamp(ice,vec3(0.),vec3(1.)),
          clamp(uOpacity*coverage*vLight*vFacing*edge,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  });
}

export function createLargeSnowflakes({ mobile = false, aspect = 16 / 9 } = {}) {
  const group = new THREE.Group(); group.name = 'Drifting large ice crystals';
  const rng = random(67281), flakes = [];
  const textures = [0, 1, 2, 3].map(v => ({
    sharp: createCrystalTexture(v, 2.2),
    // Near crystals have a softly focused core too: blending focus never
    // reveals a crisp graphic laid on top of the photograph-like environment.
    near: createCrystalTexture(v, 7 + v*.8),
    soft: createCrystalTexture(v, [17,24,20,14][v]),
  }));
  const geometry = new THREE.PlaneGeometry(1, 1);
  // A few cropped, out-of-focus crystals pass the edge of the lens. Their
  // unequal heights and distances leave room for the smaller airborne snow.
  const foreground = [
    [-.97, .36, .34, 3.85], [-.57, 1.04, .19, 4.65],
    [.99, .83, .27, 4.05], [.98, -.43, .22, 4.4],
  ];
  const add = (x, y, fraction, z, near, i, focal = false, azimuth = 0) => {
    const exposure = near ? [.82,.61,.76,.67][i % 4] : focal ? .68 : .40;
    const specimen = textures[i % textures.length];
    const softness = near ? [.26,.93,.68,.47][i % 4] + rng()*.06 : rng()*.22;
    const material = iceMaterial(near ? specimen.near : specimen.sharp, specimen.soft, near, softness);
    material.opacity = exposure * (.80 + rng() * .20);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = near ? 'Near softly focused snow crystal' : 'Mid-distance snow crystal';
    mesh.frustumCulled = false;
    // Near specimens lie in front of the glass and ground mist. Focal
    // specimens lie beyond both; the depth test still hides solid occluders.
    mesh.renderOrder = near ? 8 : 0;
    // Falling speed belongs to a fixed physical layer. Each new flight enters
    // at the current viewport's upper edge; a live resize never moves a flake
    // that is already in flight or changes its remembered top-fade height.
    const layerHalfHeight = (9.55 - z) * Math.tan(THREE.MathUtils.degToRad(18));
    const f = { mesh, x, y, fraction, z, near, azimuth,
      cos: Math.cos(azimuth), sin: Math.sin(azimuth), phase: rng() * Math.PI * 2,
      speed: .023 + rng() * .022, spin: (rng() - .5) * .095, angle: rng() * Math.PI * 2,
      halfWidth: 1, halfHeight: 1, layerHalfHeight, flightHalfHeight: 1,
      initialized: false, opacityInitialized: false, baseOpacity: material.opacity,
      fadeIn: 1, fadeOut: -1, floorOpacity: 1, clearance: 10, horizontalDrift: 0,
      windOffset: 0, windTurn: 0 };
    flakes.push(f); group.add(mesh);
  };
  foreground.forEach((p, i) => add(...p, true, i));
  // A few smaller in-focus crystals connect the soft lens edge to fine snow.
  const focal = [
    [-.69, .56, .055, -3.7], [.78, .29, .065, -3.6],
    [-.46, .84, .033, -2.8], [.90, -.23, .043, -2.45],
  ];
  focal.forEach((p, i) => add(...p, false, i, true));
  // Spend the remaining specimen budget on fixed flights around the sides
  // and rear, all in the same falling world as the four front crystals.
  add(-.78, .49, .20, 4.25, true, 5, false, 2.38);
  add(.76, .28, .23, 3.92, true, 6, false, -2.65);
  if (!mobile) add(-.66, .84, .18, 4.53, true, 7, false, 3.69);
  function resize(nextAspect) {
    aspect = nextAspect;
    const distance = Math.max(9.55, 8.2 / aspect);
    for (const f of flakes) {
      f.halfHeight = (distance - f.z) * Math.tan(THREE.MathUtils.degToRad(18));
      f.halfWidth = f.halfHeight * aspect;
      if (!f.initialized) {
        // Elevated starting flakes respond to a tall sky. The lower specimens
        // keep their safe physical height above the snow instead of being
        // pushed below it when a portrait frustum becomes taller.
        if (f.y > 0) f.y *= f.halfHeight / f.layerHalfHeight;
        f.flightHalfHeight = f.halfHeight;
        f.initialized = true;
      }
      // Keep large flakes at the edges in narrow portrait compositions too.
      const responsiveSize = Math.min(1, Math.max(.44, aspect));
      f.mesh.scale.setScalar(f.fraction * f.halfHeight * 2 * responsiveSize);
    }
  }
  const corner = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  const glassCenter = new THREE.Vector3(0, 2.62, 0);
  const corners = [-.5,0,.5].flatMap(x=>[-.5,0,.5].map(y=>[x,y]));
  function groundClearance(mesh) {
    mesh.updateMatrix();
    let clearance = Infinity;
    for (const [x,y] of corners) {
      corner.set(x,y,0).applyMatrix4(mesh.matrix);
      clearance = Math.min(clearance, corner.y - winterGroundHeight(corner.x,corner.z));
    }
    return clearance;
  }
  function glassClearance(mesh) {
    // Distance from the sphere centre to the actual oriented square, rather
    // than only its centre. This also guards unusually narrow live resizes.
    inverse.copy(mesh.matrix).invert();
    corner.copy(glassCenter).applyMatrix4(inverse);
    corner.set(THREE.MathUtils.clamp(corner.x, -.5, .5),
      THREE.MathUtils.clamp(corner.y, -.5, .5), 0).applyMatrix4(mesh.matrix);
    return corner.distanceTo(glassCenter) - 2.12;
  }
  const eyeDirection = new THREE.Vector3(), fromGlass = new THREE.Vector3();
  function update(time, dt, camera, weather) {
    if (camera) camera.getWorldDirection(eyeDirection);
    const wind = weather?.wind ?? 0;
    const gust = weather?.gust ?? 0;
    const fallSpeed = weather?.fallSpeed ?? 1;
    for (const f of flakes) {
      // Continue falling through the boundary layer instead of hovering. A
      // short, irreversible fade completes before a corner can touch the snow.
      f.y -= f.speed * fallSpeed * dt;
      f.horizontalDrift += Math.sin(time*.18+f.phase) * .0035 * dt;
      const air = Math.max(0, wind + gust * Math.sin(time * 1.08 + f.phase));
      f.windOffset += air * dt * (f.near ? .23 : .36);
      f.windTurn += air * dt * (.13 + .19 * Math.cos(f.phase));
      const sway = Math.sin(time * .16 + f.phase) * .027 + f.horizontalDrift;
      const centralFade = f.near ? 1 : .65 + .35 * Math.abs(f.x);
      const x = (f.x + sway) * f.halfWidth;
      const z = f.z + Math.sin(time * .13 + f.phase) * .22;
      f.mesh.position.set(x*f.cos+z*f.sin+f.windOffset, 2.1 + f.y * f.layerHalfHeight, z*f.cos-x*f.sin);
      f.mesh.rotation.set(.12 + Math.sin(time * .26 + f.phase) * .69,
        f.azimuth + .23 * Math.sin(f.angle) + Math.cos(time * .21 + f.phase) * .72,
        f.angle + time * f.spin + .09 * Math.sin(time*.30+f.phase) + f.windTurn);
      f.clearance = groundClearance(f.mesh);
      if (f.fadeOut < 0 && f.clearance < .44) f.fadeOut = 0;
      if (f.fadeOut >= 0) f.fadeOut = Math.min(1, f.fadeOut + dt / 2.6);
      const timedFade = f.fadeOut < 0 ? 1 : 1 - THREE.MathUtils.smoothstep(f.fadeOut, 0, 1);
      f.floorOpacity = Math.min(f.floorOpacity,
        THREE.MathUtils.smoothstep(f.clearance, .16, .44), timedFade);
      const windFade = 1 - THREE.MathUtils.smoothstep(f.windOffset, f.halfWidth * .53, f.halfWidth * .94);
      if (f.clearance <= .12 || f.y < -1.24 || f.floorOpacity < .001 || windFade === 0) {
        f.mesh.material.opacity = 0;
        f.mesh.visible = false;
        f.flightHalfHeight = f.halfHeight;
        f.y = (1.14 + rng() * .18) * f.flightHalfHeight / f.layerHalfHeight;
        f.x = Math.sign(f.x)*(f.near ? .86 + rng()*.23 : .57 + rng()*.38);
        f.angle = rng()*Math.PI*2;
        f.phase = rng()*Math.PI*2;
        f.speed = .023 + rng()*.022;
        f.fadeIn = 0; f.fadeOut = -1; f.floorOpacity = 1;
        f.clearance = 10; f.horizontalDrift = 0;
        f.windOffset = f.windTurn = 0;
        continue;
      }
      f.mesh.visible = true;
      if (camera) {
        // Only near-side crystals go over the glass glints. Rear-side ones
        // must sort below the transparent glass when the camera circles.
        f.mesh.renderOrder = fromGlass.subVectors(f.mesh.position,glassCenter).dot(eyeDirection) < 0 ? 8 : 0;
      }
      f.fadeIn = Math.min(1, f.fadeIn + dt * .55);
      const flightY = f.y * f.layerHalfHeight / f.flightHalfHeight;
      const topFade = 1 - THREE.MathUtils.smoothstep(flightY,1.02,1.35);
      const shellFade = THREE.MathUtils.smoothstep(glassClearance(f.mesh), .10, .34);
      const opacity = f.baseOpacity * f.floorOpacity * topFade * centralFade * f.fadeIn * shellFade * windFade;
      // A resize may change the corner footprint over a drift. Ease that small
      // clearance adjustment, while the hard contact guard above stays exact.
      f.mesh.material.opacity = f.opacityInitialized
        ? THREE.MathUtils.damp(f.mesh.material.opacity, opacity, 18, dt) : opacity;
      if (shellFade === 0) f.mesh.material.opacity = 0;
      f.mesh.material.uniforms.uOpacity.value = f.mesh.material.opacity;
      f.opacityInitialized = true;
    }
  }
  resize(aspect); update(0, 0);
  return { group, update, resize };
}
