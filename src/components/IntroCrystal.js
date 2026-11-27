import * as THREE from 'three';
import { createIntroCrystalGeometry } from './IntroCrystalGeometry.js';

export function createIntroCrystal() {
  const group = new THREE.Group();
  group.name = 'Opening journey snow crystal';
  const geometry = createIntroCrystalGeometry();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uWarmth: { value: 0 },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
      uBackdrop: { value: null },
      uRenderSize: { value: new THREE.Vector2(1, 1) },
    },
    transparent: true,
    depthWrite: true,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute float aIce;
      varying vec3 vNormalView, vPositionView, vCrystal;
      varying float vIce;
      void main() {
        vec4 point = modelViewMatrix * vec4(position, 1.);
        vNormalView = normalize(normalMatrix * normal);
        vPositionView = point.xyz;
        vCrystal = position;
        vIce = aIce;
        gl_Position = projectionMatrix * point;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uBackdrop;
      uniform vec2 uRenderSize;
      uniform float uWarmth, uOpacity, uTime;
      varying vec3 vNormalView, vPositionView, vCrystal;
      varying float vIce;
      void main() {
        vec3 normal = normalize(vNormalView);
        vec3 eye = normalize(-vPositionView);
        vec3 coolKey = normalize(vec3(-.29, .57, .77));
        vec3 coolRim = normalize(vec3(.73, -.29, .45));
        vec3 warmWindow = normalize(vec3(.66, .21, .62));
        float facing = clamp(dot(normal, eye), 0., 1.);
        float fresnel = pow(1. - facing, 3.2);
        float sky = max(0., dot(normal, coolKey));
        float keyReflection = max(0., dot(normal, normalize(coolKey + eye)));
        float rimReflection = max(0., dot(normal, normalize(coolRim + eye)));
        float etched = smoothstep(.61, .99, vIce);
        float silver = .27 * pow(keyReflection, 16.) + .64 * pow(keyReflection, 53.);
        silver += .26 * pow(rimReflection, 32.);

        // A few soft inclusions catch the light on the broader facets. Filter
        // them away once their projected pattern is smaller than a pixel.
        vec2 grain = vCrystal.xy * vec2(43., 51.);
        float fine = sin(grain.x * 4.4 + sin(grain.y * 2.1))
          * sin(grain.y * 4.9 - sin(grain.x * 2.6));
        float footprint = max(fwidth(grain.x), fwidth(grain.y));
        float frost = smoothstep(.52, .96, fine) * (1. - smoothstep(.32, .82, footprint));

        vec2 screenUv = gl_FragCoord.xy / uRenderSize;
        vec3 behind = texture2D(uBackdrop, screenUv + normal.xy * (.0010 + fresnel * .0014)).rgb;
        vec3 ice = behind * vec3(.77, .94, 1.04);
        ice += vec3(.10, .22, .39) * (.54 + sky * .64 + fresnel * .82);
        ice += vec3(.59, .79, 1.) * silver * (.71 + .27 * etched);
        ice += vec3(.37, .54, .67) * (.10 * etched + .18 * frost);

        float band = (vCrystal.x - .34 * vCrystal.y - .19 - .18 * sin(uTime * 1.22)) * 2.35;
        float paneReflection = max(0., dot(normal, normalize(warmWindow + eye)));
        float warmSpecular = .34 * pow(paneReflection, 8.) + .66 * pow(paneReflection, 29.);
        float warm = uWarmth * exp2(-band * band);
        ice = mix(ice, ice * vec3(1.18, .95, .72), warm * .29);
        ice += vec3(.95, .62, .32) * warm * (.12 + .19 * fresnel + .76 * warmSpecular);
        float alpha = uOpacity * clamp(.63 + .22 * fresnel + .15 * silver + .04 * warm, 0., .97);
        gl_FragColor = vec4(ice, alpha);
      }`,
  });
  group.add(new THREE.Mesh(geometry, material));

  return {
    group,
    bindBackdrop(texture, width, height) {
      material.uniforms.uBackdrop.value = texture;
      material.uniforms.uRenderSize.value.set(width, height);
    },
    update({ warmth, opacity, time }) {
      material.uniforms.uWarmth.value = warmth;
      material.uniforms.uOpacity.value = opacity;
      material.uniforms.uTime.value = time;
      group.visible = opacity > .001;
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
