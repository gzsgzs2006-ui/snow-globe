import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { random } from '../utils.js';

// The attachment points come from the actual two posts, whose heights
// differ on the rolling snow. The spray hangs just in front of the top rail.
export function createFenceGarland(leftPost, rightPost) {
  const group = new THREE.Group();
  group.name = 'Spruce swag on the last fence bay';
  const rng = random(2983);
  const sprigPoint = t => {
    const point = leftPost.clone().lerp(rightPost,t);
    const sag = 4*t*(1-t);
    point.y += .181-.111*sag;
    point.z += .045+.022*sag;
    return point;
  };
  const positions=[], colours=[], stems=[];
  const shaded=new THREE.Color(0x1e4936), silver=new THREE.Color(0x638461);
  const cork=new THREE.MeshStandardMaterial({color:0x715139,roughness:.9});
  const core=new THREE.CatmullRomCurve3(Array.from({length:12},(_,j)=>sprigPoint(j/11)));
  stems.push(new THREE.TubeGeometry(core,20,.006,6,false));
  for(let i=0;i<25;i++){
    const t=.035+i/26, start=sprigPoint(t);
    const angle=i*2.4+.3*Math.sin(t*11), spread=(.031+rng()*.022)*(.65+.35*Math.sin(t*Math.PI));
    const direction=new THREE.Vector3(-.028-.010*rng(),Math.sin(angle)*spread-.008,Math.cos(angle)*spread);
    const end=start.clone().add(direction);
    stems.push(new THREE.TubeGeometry(new THREE.LineCurve3(start,end),1,.0017,4,false));
    const axis=direction.clone().normalize();
    const side=axis.clone().cross(new THREE.Vector3(0,1,0)).normalize(), up=side.clone().cross(axis);
    for(let j=0;j<19;j++){
      const u=(j+.4)/20, phi=j*2.40+angle;
      const root=start.clone().lerp(end,u);
      const out=side.clone().multiplyScalar(Math.cos(phi)).addScaledVector(up,Math.sin(phi));
      const length=(.016+.013*rng())*(1-.48*u);
      const mid=root.clone().addScaledVector(axis,length*.3).addScaledVector(out,length*.45);
      const tip=root.clone().addScaledVector(axis,length*.8).addScaledVector(out,length);
      const width=out.clone().cross(axis).normalize().multiplyScalar(.0039);
      const l=mid.clone().sub(width), r=mid.clone().add(width);
      const tint=shaded.clone().lerp(silver,.24+.43*rng());
      for(const [p,c] of [[root,shaded],[l,tint],[tip,silver],[root,shaded],[tip,silver],[r,tint]]){
        positions.push(p.x,p.y,p.z);colours.push(c.r,c.g,c.b);
      }
    }
  }
  const leaves=new THREE.BufferGeometry();
  leaves.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  leaves.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  leaves.computeVertexNormals();
  const foliage=new THREE.Mesh(leaves,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,roughness:.74,
  }));
  const wood=new THREE.Mesh(mergeGeometries(stems),cork);
  stems.forEach(g=>g.dispose());group.add(foliage,wood);

  const berries=new THREE.InstancedMesh(new THREE.SphereGeometry(1,12,9),
    new THREE.MeshStandardMaterial({color:0x9b2634,roughness:.42}),5);
  const berryPose=new THREE.Object3D();
  [[.25,.014,.010],[.31,-.001,.013],[.60,.005,.011],[.69,.014,.013],[.73,-.006,.010]].forEach(([t,dy,r],i)=>{
    berryPose.position.copy(sprigPoint(t));berryPose.position.y+=dy;
    berryPose.position.z+=.023+(i%2)*.009;berryPose.scale.set(r,r*1.06,r);
    berryPose.updateMatrix();berries.setMatrixAt(i,berryPose.matrix);
  });
  group.add(berries);
  const silk=new THREE.MeshPhysicalMaterial({color:0x832138,roughness:.67,sheen:.64,
    sheenColor:0xa95561,sheenRoughness:.71,side:THREE.DoubleSide});
  const knot=sprigPoint(.025);
  const wrap=new THREE.Mesh(new THREE.TorusGeometry(.043,.0045,6,28),silk);
  wrap.rotation.x=Math.PI/2-.12;wrap.position.copy(leftPost);wrap.position.y+=.18;group.add(wrap);
  for(const [reach,drop,twist] of [[-.027,.124,.88],[.032,.081,-.78]]){
    const pos=[],idx=[];
    for(let i=0;i<=14;i++){
      const u=i/14;
      const x=knot.x+reach*Math.sin(u*2.24), y=knot.y-drop*u;
      const z=knot.z+.012+.014*Math.sin(u*2.8), angle=.12+twist*u;
      const halfWidth=.0084+.002*u;
      pos.push(x-halfWidth*Math.cos(angle),y,z-halfWidth*Math.sin(angle),
        x+halfWidth*Math.cos(angle),y-(i===14?.009:0),z+halfWidth*Math.sin(angle));
      if(i<14){const a=i*2;idx.push(a,a+2,a+1,a+1,a+2,a+3);}
    }
    const tail=new THREE.BufferGeometry();tail.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    tail.setIndex(idx);tail.computeVertexNormals();group.add(new THREE.Mesh(tail,silk));
  }
  group.children.forEach(mesh=>{mesh.castShadow=mesh.receiveShadow=true;});
  return group;
}
