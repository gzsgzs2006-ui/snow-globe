import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Work in linear HDR before OutputPass: highlights keep their colour and the
// existing ACES curve is applied once, at the very end of the chain.
export function createFilmFinish() {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D tDiffuse;varying vec2 vUv;
      void main(){
        vec4 source=texture2D(tDiffuse,vUv);
        float luminance=dot(source.rgb,vec3(.2126,.7152,.0722));
        vec3 colour=mix(vec3(luminance),source.rgb,.985);
        vec2 lens=(vUv-.5)*vec2(1.14,1.);
        float falloff=smoothstep(.27,.73,length(lens));
        colour*=1.-.10*falloff;
        gl_FragColor=vec4(colour,source.a);
      }`,
  });
}
