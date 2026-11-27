import * as THREE from 'three';
import { random } from '../utils.js';

export function createAirNoise(size = 32) {
  const data = new Uint8Array(size ** 3), rng = random(4901);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rng() * 256);
  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

// A continuous volume behind the miniature. Integrating along each view ray
// gives the backlit air depth and parallax as the camera moves through a zoom.
export function createSnowAir({ mobile = false } = {}) {
  const material = new THREE.ShaderMaterial({
    // Blend the distant volume in the opaque background queue so it is
    // available to Three's subsequent physical-glass transmission capture.
    transparent: false, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    blendEquation: THREE.AddEquation,
    defines: { AIR_STEPS: mobile ? 10 : 16 },
    uniforms: { uTime: { value: 0 }, uNoise: { value: createAirNoise() } },
    vertexShader: `
      varying vec3 vEntry;
      void main() {
        vEntry=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vEntry,1.);
      }`,
    fragmentShader: `
      precision highp sampler3D;
      uniform sampler3D uNoise;
      uniform float uTime;
      varying vec3 vEntry;

      float airNoise(vec3 p) {
        vec3 uv=p/32.;
        return .59*texture(uNoise,uv).r
          + .28*texture(uNoise,uv*2.03+vec3(.19,.43,.11)).r
          + .13*texture(uNoise,uv*4.11+vec3(.57,.13,.37)).r;
      }
      void main() {
        vec3 ray=normalize(vEntry-cameraPosition);
        vec3 centre=vec3(0.,3.975,-9.7), radius=vec3(13.,4.525,7.3);
        vec3 exits=(radius-sign(ray)*(vEntry-centre))/max(abs(ray),vec3(.00001));
        float lengthToExit=min(exits.x,min(exits.y,exits.z));
        float stepSize=lengthToExit/float(AIR_STEPS);
        float jitter=.20+.60*fract(dot(floor(gl_FragCoord.xy),vec2(.754877666,.569840296)));
        vec3 p=vEntry+ray*stepSize*jitter;
        vec3 radiance=vec3(0.);
        float transmission=1.;
        for(int i=0;i<AIR_STEPS;i++) {
          // Below this elevation the solid snow takes over. The shallow,
          // terrain-following component is integrated separately.
          if(p.y<-.08) break;
          vec3 boundary=abs((p-centre)/radius);
          float edge=(1.-smoothstep(.66,1.,boundary.x))
            *(1.-smoothstep(.74,1.,boundary.y))
            *(1.-smoothstep(.77,1.,boundary.z));
          // Veils stay coherent through the depth of the volume. Stretching
          // them along the wind keeps the integration from becoming uniform.
          vec3 q=p*vec3(.54,.94,.17)+vec3(-uTime*.018,0.,uTime*.005);
          float broad=airNoise(q+vec3(11.7,7.3,21.));
          q.x+=broad*.9+.43*sin(p.y*.72+p.z*.23);
          q.y+=.46*sin(p.x*.39+p.z*.11)+broad*.9;
          float veils=airNoise(q*1.9+vec3(8.2,19.1,3.7));
          vec3 lightDelta=(p-vec3(-.65,1.10,-6.4))/vec3(7.1,3.45,9.5);
          float pool=exp(-dot(lightDelta,lightDelta));
          float textureDensity=smoothstep(.23,.77,broad*.52+veils*.48);
          float air=.108*pool*edge*(.14+2.65*textureDensity*textureDensity);
          float extinction=1.-exp(-air*stepSize);
          // A slightly greyer, brighter lower layer catches snow-bounced
          // light. The slow-moving density is visible in that illumination.
          float low=exp(-max(p.y-.35,0.)*.37);
          vec3 scatter=mix(vec3(.062,.106,.170),vec3(.145,.213,.300),low);
          scatter*=.62+.51*pool;
          radiance+=transmission*extinction*scatter;
          transmission*=1.-extinction;
          p+=ray*stepSize;
        }
        float alpha=1.-transmission;
        if(alpha<.001) discard;
        gl_FragColor=vec4(radiance/max(alpha,.001),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(26, 9.05, 14.6), material);
  mesh.position.set(0, 3.975, -9.7);
  mesh.name = 'Backlit winter air';
  mesh.renderOrder = -900;
  return { mesh, update(time) { material.uniforms.uTime.value = time; } };
}
