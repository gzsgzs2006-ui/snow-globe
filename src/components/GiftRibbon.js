import * as THREE from 'three';
import { winterGroundHeight } from './WinterGround.js';
import { random } from '../utils.js';

// The middle coordinate is the lift of the fabric above the snow. The
// negative ends disappear under the bank, including from the reverse view.
const folds = [
  [-4.91,-.09,2.80], [-4.12,.014,2.57], [-3.61,.045,2.24],
  [-3.16,.036,1.80], [-2.89,.115,1.57], [-2.50,.265,1.49],
  [-2.14,.345,1.69], [-2.08,.235,1.94], [-2.26,.110,2.05],
  [-2.44,.057,1.96], [-2.24,.052,1.68], [-1.91,.060,1.37], [-1.49,-.080,1.18],
];

export function createGiftRibbon(contacts = []) {
  const group = new THREE.Group();
  group.name = 'Wine velvet ribbon in the snow';
  const rng = random(842);
  const path = new THREE.CatmullRomCurve3(folds.map(p => new THREE.Vector3(...p)));
  const widths = [-1,-.965,-.915,-.72,-.4,0,.4,.72,.915,.965,1];
  const rows = 180, positions = [], colors = [], uv = [], indices = [];
  const hems = [[],[]];
  const tint = new THREE.Color(0x761831);
  const sewnEdge = new THREE.Color(0x9c4252);
  const nap = new THREE.Color();
  function surface(t, across) {
    const p = path.getPointAt(t), tangent = path.getTangentAt(t);
    const flat = Math.hypot(tangent.x,tangent.z);
    const roll = .20 + 2.23 * Math.exp(-((t-.64)**2)/.021) + .21*Math.sin(t*9);
    const halfWidth = .153 + .015*Math.sin(t*11);
    const offset = across * halfWidth;
    const lift = offset*Math.sin(roll);
    const x = p.x - (tangent.z*offset*Math.cos(roll)+tangent.x*tangent.y*lift)/flat;
    const z = p.z + (tangent.x*offset*Math.cos(roll)-tangent.z*tangent.y*lift)/flat;
    const held = THREE.MathUtils.smoothstep(p.y,.045,.22);
    const seat = THREE.MathUtils.lerp(winterGroundHeight(x,z),winterGroundHeight(p.x,p.z),held);
    const bow = (1-across*across)*(.012 + .009*Math.sin(17*t));
    return new THREE.Vector3(x,seat+p.y+flat*lift+bow,z);
  }
  // The opening crystal arrives at a visible stitched hem on both wide and
  // narrow framings. Sample the actual fabric instead of estimating its height.
  group.userData.landingPoint = surface(.65, -1);
  for(let row=0;row<=rows;row++){
    const t=row/rows;
    for(let j=0;j<widths.length;j++){
      const a=widths[j], p=surface(t,a);
      if(j===0 || j===widths.length-1)hems[j===0?0:1].push(p);
      if(row%4===0 && j===5)contacts.push({point:p,radius:.17});
      positions.push(p.x,p.y,p.z);
      uv.push(t*20, (a+1)*.5);
      nap.copy(tint).lerp(sewnEdge,THREE.MathUtils.smoothstep(Math.abs(a),.91,.99))
        .multiplyScalar(.96+.04*Math.cos(t*19+a*.9));
      colors.push(nap.r,nap.g,nap.b);
      if(row<rows && j<widths.length-1) {
        const i=row*widths.length+j;
        indices.push(i,i+1,i+widths.length,i+1,i+widths.length+1,i+widths.length);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // A small, mip-filtered woven relief stays attached to both sides as the
  // strip twists and vanishes below pixel size in the wide shot.
  const side=64, pile=new Uint8Array(side*side);
  for(let j=0;j<side;j++) for(let i=0;i<side;i++) {
    const thread=Math.sin(i*Math.PI*.5+.4*Math.sin(j*Math.PI*.25));
    pile[j*side+i]=125+36*thread+24*(rng()-.5);
  }
  const texture=new THREE.DataTexture(pile,side,side,THREE.RedFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  const fabric=new THREE.MeshPhysicalMaterial({
    vertexColors:true, side:THREE.DoubleSide, roughness:.77, sheen:.63,
    sheenColor:0xad6979, sheenRoughness:.66, specularIntensity:.27,
    bumpMap:texture, bumpScale:.00075,
  });
  const ribbon=new THREE.Mesh(geometry,fabric);
  ribbon.castShadow=ribbon.receiveShadow=true;
  group.add(ribbon);
  const binding=new THREE.MeshStandardMaterial({color:0x924655,roughness:.58,metalness:.10});
  for(const edge of hems){
    const hem=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge),rows,.0031,6,false),binding);
    hem.receiveShadow=true;group.add(hem);
  }

  const dust=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshStandardMaterial({color:0xd4dfe7,roughness:.91}),95);
  const grain=new THREE.Object3D();
  for(let i=0;i<dust.count;i++){
    const t=(i%3===0?.29:i%3===1?.85:.12)+(rng()-.5)*.106;
    grain.position.copy(surface(t,(i%3===1?-1:1)*(.74+rng()*.26)));
    const size=.003+rng()**2*.014;
    grain.position.y+=size*.24;
    grain.scale.set(size*1.25,size*.55,size);
    grain.rotation.y=rng()*Math.PI;
    grain.updateMatrix();dust.setMatrixAt(i,grain.matrix);
  }
  dust.receiveShadow=true; group.add(dust);
  return group;
}
