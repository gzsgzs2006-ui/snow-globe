import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { random } from '../utils.js';
import { winterGroundHeight } from './WinterGround.js';
import { createKeepsakeBell } from './KeepsakeBell.js';

export function createFestiveSprig(contacts = []) {
  const group=new THREE.Group();group.name='Snow-dusted spruce cutting';
  const rng=random(25017), up=new THREE.Vector3(0,1,0);
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  const woody=[], needles=[], colours=[], snowPatches=[];
  const rootGreen=new THREE.Color(0x17352c), tipGreen=new THREE.Color(0x4c7057);
  const needleTint=new THREE.Color();
  // A single cut stem rests against a drift. Its fine end and several side
  // shoots spring above the snow, leaving room for the hanging casting.
  const spine=new THREE.CatmullRomCurve3([
    [3.58,.003,.30],[3.30,.084,.15],[3.00,.28,-.10],[2.58,.46,-.43],
    [2.10,.56,-.66],[1.78,.60,-.91],[1.56,.50,-1.24],
  ].map(([x,lift,z])=>v(x,winterGroundHeight(x,z)+lift,z)));

  function grow(curve,baseRadius,tipRadius,needleLength,rows,rank) {
    const steps=rank===0?14:5;
    for(let j=0;j<steps;j++){
      const a=curve.getPoint(j/steps), b=curve.getPoint((j+1)/steps);
      const axis=b.clone().sub(a);
      const geometry=new THREE.CylinderGeometry(
        THREE.MathUtils.lerp(baseRadius,tipRadius,(j+1)/steps),
        THREE.MathUtils.lerp(baseRadius,tipRadius,j/steps),axis.length()*1.04,rank===0?8:5);
      const orientation=new THREE.Quaternion().setFromUnitVectors(up,axis.normalize());
      geometry.applyQuaternion(orientation);
      const centre=a.clone().lerp(b,.5);
      geometry.translate(centre.x,centre.y,centre.z);woody.push(geometry);
    }
    const phase=rng()*6.28, tuft=1.5+rng()*.8;
    for(let j=0;j<rows;j++){
      const t=(j+.4)/rows;
      if(rank===0 && t<.11)continue;
      const point=curve.getPoint(t), tangent=curve.getTangent(t);
      const cross=tangent.clone().cross(up).normalize(), normal=cross.clone().cross(tangent);
      const twist=phase+j*2.4;
      for(let n=0;n<5;n++){
        const phi=twist+n*1.257+rng()*.32;
        const out=cross.clone().multiplyScalar(Math.cos(phi)).addScaledVector(normal,Math.sin(phi));
        const width=(.0055+rng()*.0031)*(rank===0?1.18:1.);
        const widthAxis=out.clone().cross(tangent).normalize().multiplyScalar(width);
        const length=needleLength*(.70+rng()*.56)*(1.-.49*t**4);
        const root=point.clone().addScaledVector(out,THREE.MathUtils.lerp(baseRadius,tipRadius,t));
        const mid=root.clone().addScaledVector(out,length*.56).addScaledVector(tangent,length*.16);
        const tip=root.clone().addScaledVector(out,length*.90).addScaledVector(tangent,length*(.43+.55*t));
        const left=mid.clone().sub(widthAxis),right=mid.clone().add(widthAxis);
        const ridge=mid.clone().addScaledVector(out,width*.8).addScaledVector(tangent,-width*.55);
        const shade=.70+rng()*.47;
        for(const [p,c,b] of [[root,0,.75],[left,.55,1],[ridge,.48,1.05],
          [root,0,.75],[ridge,.48,1.05],[right,.50,.92],[left,.55,1],[tip,1,.96],[ridge,.48,1.05],
          [ridge,.48,1.05],[tip,1,.96],[right,.5,.92]]){
          needles.push(p.x,p.y,p.z);
          needleTint.copy(rootGreen).lerp(tipGreen,c*.72).multiplyScalar(b*shade);
          colours.push(needleTint.r,needleTint.g,needleTint.b);
        }
      }
      // Interrupted seams of deposited snow sit on the upper needles.
      const pocket=Math.sin(t*7.3+phase)+.48*Math.cos(t*15+tuft);
      if(pocket>.28 && j%2===0 && rank!==0){
        const cap=point.clone().addScaledVector(normal,needleLength*.64);
        cap.addScaledVector(cross,(rng()-.5)*needleLength*.46);
        snowPatches.push({cap,tangent,size:needleLength*(.35+rng()*.44)});
      }
    }
  }
  grow(spine,.042,.005,.13,54,0);
  let bellAnchor;
  for(let i=0;i<17;i++){
    const t=.14+i*.048, root=spine.getPoint(t),axis=spine.getTangent(t);
    const sign=i%2===0?1:-1;
    const across=axis.clone().cross(up).normalize().multiplyScalar(sign);
    const length=(.54+.23*Math.sin(t*Math.PI))*(1.-.55*t*t)*(.89+.18*rng());
    const end=root.clone().addScaledVector(across,length).addScaledVector(axis,.18+.16*t);
    end.y=Math.max(winterGroundHeight(end.x,end.z)+.055,root.y-.19+rng()*.16);
    const middle=root.clone().lerp(end,.49);middle.y+=.07;
    const limb=new THREE.CatmullRomCurve3([root,middle,end]);
    grow(limb,.018*(1.-.45*t),.003,.135,18,1);
    for(let k=0;k<4;k++){
      const u=.29+k*.156, start=limb.getPoint(u), dir=limb.getTangent(u);
      const off=dir.clone().cross(up).normalize().multiplyScalar(k%2?1:-1);
      const spread=(.10+.11*(1.-u))*(.8+.38*rng());
      const bud=start.clone().addScaledVector(dir,.11+.07*rng()).addScaledVector(off,spread);
      bud.y+=.03+.035*rng();
      const mid=start.clone().lerp(bud,.55);mid.y+=.026;
      grow(new THREE.CatmullRomCurve3([start,mid,bud]),.007,.002,.09,8,2);
    }
    // The bell hangs behind the nearest fan of needles in the front view.
    if(i===12)bellAnchor=limb.getPoint(.91);
    contacts.push({point:limb.getPoint(.42),radius:.20},{point:end,radius:.11});
  }

  const wood=new THREE.Mesh(mergeGeometries(woody),new THREE.MeshStandardMaterial({
    color:0x664936,roughness:.92,
  }));
  for(const g of woody)g.dispose();
  const foliage=new THREE.BufferGeometry();
  foliage.setAttribute('position',new THREE.Float32BufferAttribute(needles,3));
  foliage.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  foliage.computeVertexNormals();
  const leaves=new THREE.Mesh(foliage,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,roughness:.67,envMapIntensity:.42,
  }));
  const snow=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),
    new THREE.MeshStandardMaterial({color:0xe2e9ec,roughness:.94}),snowPatches.length);
  const transform=new THREE.Object3D();
  snowPatches.forEach(({cap,tangent,size},index)=>{
    transform.position.copy(cap);
    transform.rotation.y=Math.atan2(tangent.x,tangent.z);
    transform.scale.set(size*(.50+rng()*.26),size*.21,size*(1.00+rng()*.46));
    transform.updateMatrix(); snow.setMatrixAt(index,transform.matrix);
  });
  for(const part of [wood,leaves,snow]){
    part.castShadow=part.receiveShadow=true;group.add(part);
  }
  const bell=createKeepsakeBell();bell.position.copy(bellAnchor);bell.scale.setScalar(1.11);group.add(bell);
  return group;
}
