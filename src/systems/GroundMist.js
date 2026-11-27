import * as THREE from 'three';
import { winterGroundHeight } from '../components/WinterGround.js';

// Independent terrain-following density shares one extinction integral with
// the upper fog banks, so overlapping layers never double-blend.
export const groundMistDensityGLSL = /* glsl */ `
  float groundMistDensity(float altitude,float cloud,float body,
    float localPocket,float surface){
    // No displaced height sheet: these are 3D density pockets whose vertical
    // support follows the actual snow. Lower hollows hold slightly more mist.
    float hollow=1.-smoothstep(-.06,.27,surface);
    float thickness=max(.08,uGroundHeight)*(.65+.80*localPocket+.24*hollow);
    float h=max(altitude,0.)/thickness;
    float contact=exp(-h*h)*(.055+.69*body);
    float shoulder=exp(-h*h*.46)*body*localPocket*.31;
    return (contact+shoulder)*(.74+.26*hollow);
  }
`;

export function createSnowHeightTexture() {
  const width=170,height=134,bytes=new Uint8Array(width*height);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=(i+.5)/width*17-8.5,z=(j+.5)/height*13.4-8;
    bytes[j*width+i]=Math.round(255*THREE.MathUtils.clamp((winterGroundHeight(x,z)+.7)/1.4,0,1));
  }
  const texture=new THREE.DataTexture(bytes,width,height,THREE.RedFormat);
  texture.magFilter=texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;return texture;
}
