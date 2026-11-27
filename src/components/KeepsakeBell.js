import * as THREE from 'three';

// Origin is where the cord wraps the twig. The hollow casting, clapper and
// bead at the lip remain visible when the camera drops to snow level.
export function createKeepsakeBell() {
  const group=new THREE.Group();group.name='Antique brass bell on silk cord';
  const brass=new THREE.MeshStandardMaterial({
    color:0xbb8941,metalness:.73,roughness:.34,envMapIntensity:1.16,
  });
  const polished=new THREE.MeshStandardMaterial({color:0xd4ac64,metalness:.84,roughness:.25});
  const dark=new THREE.MeshStandardMaterial({color:0x685032,metalness:.68,roughness:.5});
  const cord=new THREE.MeshStandardMaterial({color:0x703334,roughness:.89});
  function part(geometry,material,parent=group) {
    const mesh=new THREE.Mesh(geometry,material);
    mesh.castShadow=mesh.receiveShadow=true; parent.add(mesh);return mesh;
  }
  const knot=part(new THREE.TorusGeometry(.033,.008,8,32),cord);
  knot.rotation.y=.48;
  const tie=new THREE.CatmullRomCurve3([[0,.01,.028],[.018,-.044,.019],
    [0,-.094,0],[-.018,-.042,-.013],[0,.015,-.018]].map(p=>new THREE.Vector3(...p)));
  part(new THREE.TubeGeometry(tie,24,.006,7,false),cord);
  const casting=new THREE.Group();
  casting.position.y=-.10;casting.rotation.set(-.23,.12,.16);group.add(casting);
  part(new THREE.TorusGeometry(.029,.009,8,32),polished,casting);
  const profile=[[.006,-.048],[.044,-.071],[.065,-.097],[.084,-.157],
    [.096,-.216],[.116,-.27],[.145,-.307],[.154,-.31],[.161,-.302],
    [.160,-.294],[.153,-.286],[.132,-.257],[.111,-.204],[.099,-.15],
    [.089,-.102],[.072,-.071],[.049,-.052],[.025,-.043],[.023,-.032],[.004,-.028]];
  part(new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),72),brass,casting);
  for(const [r,y,thickness] of [[.151,-.286,.0028],[.143,-.276,.0018],[.101,-.158,.002]]){
    const bead=part(new THREE.TorusGeometry(r,thickness,7,64),polished,casting);
    bead.rotation.x=Math.PI/2;bead.position.y=y;
  }
  const stem=part(new THREE.CylinderGeometry(.006,.009,.245,8),dark,casting);
  stem.position.y=-.185;
  const clapper=part(new THREE.SphereGeometry(.033,16,10),dark,casting);
  clapper.position.set(0,-.316,.006);
  return group;
}
