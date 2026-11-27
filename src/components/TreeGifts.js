import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight } from './Terrain.js';

const point = (x, y, z) => new THREE.Vector3(x, y, z);

function cord(parent, material, coordinates, radius, closed = false) {
  const path = new THREE.CatmullRomCurve3(coordinates.map(p => point(...p)), closed);
  parent.add(new THREE.Mesh(new THREE.TubeGeometry(path, coordinates.length * 5, radius, 7, closed), material));
}

function roundedBlock(parent, material, w, h, d, x, y, z, radius) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// A loop follows one vertical slice through the whole box. The paired points
// around each corner keep the silk close to the turned-over paper edges.
function wrapCord(box, silk, width, height, depth, radius, acrossX, offset) {
  const edge = (acrossX ? width : depth) / 2 + radius * .70;
  const corner = .012, top = height + radius*.55, bottom = -.0005;
  const perimeter = [
    [-edge+corner, top], [edge-corner, top], [edge, top-corner],
    [edge, bottom+corner], [edge-corner, bottom], [-edge+corner, bottom],
    [-edge, bottom+corner], [-edge, top-corner],
  ];
  cord(box, silk, perimeter.map(([s, y]) => acrossX ? [s,y,offset] : [offset,y,s]), radius, true);
}

function tie(box, silk, width, height, depth, radius) {
  const x = -width*.13, z = depth*.045;
  wrapCord(box,silk,width,height,depth,radius,true,z);
  wrapCord(box,silk,width,height,depth,radius,false,x);
  const bow = new THREE.Group();
  bow.position.set(x,height+radius*1.8,z);
  bow.rotation.y = -.25;
  box.add(bow);
  for (const side of [-1,1]) {
    const size = width * (side > 0 ? .25 : .19);
    cord(bow,silk,[
      [0,.001,0],[side*size*.46,size*.32,-size*.27],
      [side*size,size*.32,-size*.17],[side*size*.87,size*.12,size*.11],
      [side*size*.36,size*.08,size*.14],[0,.004,0],
    ],radius*.85);
  }
  cord(bow,silk,[[0,.005,0],[width*.10,.003,depth*.13],[width*.19,.002,depth*.27]], radius*.80);
  cord(bow,silk,[[0,.006,0],[-width*.05,.004,depth*.17],[-width*.14,.002,depth*.36]], radius*.80);
}

function parcel({w,h,d,x,z,yaw,paper,binding,flat = false}) {
  const box = new THREE.Group();
  box.position.set(x,terrainHeight(x,z)-.013,z);
  box.rotation.y = yaw;
  roundedBlock(box,paper,w-.007,h-.007,d-.007,0,h*.49,0,.009);
  const lidHeight = h*.19;
  roundedBlock(box,paper,w,lidHeight,d,0,h-lidHeight*.5,0,.0055);
  if (flat) {
    // A self-coloured satin sash leaves the long oxblood lid visible.
    roundedBlock(box,binding,w+.002,h+.004,.025,0,h*.5,d*.05,.003);
    roundedBlock(box,binding,.033,h+.007,d+.003,-w*.20,h*.5,0,.0035);
  } else {
    tie(box,binding,w,h,d,w>.2?.0055:.0036);
  }
  return box;
}

function toyWood() {
  const material = new THREE.MeshStandardMaterial({color:0xdfb582,roughness:.63,metalness:0});
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vToyWood;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvToyWood = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec3 vToyWood;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 p = vToyWood;
        float phase = p.y*390. + p.z*74. + 2.*sin(p.x*27.+p.y*11.);
        float grain = .5+.5*cos(phase) * (1.-smoothstep(.55,2.4,fwidth(phase)));
        diffuseColor.rgb *= mix(vec3(.93,.90,.86), vec3(1.04,1.035,1.02), grain);
      `);
  };
  return material;
}

function carving(parent, profile, depth, bevel, material, z = 0) {
  const geometry = new THREE.ExtrudeGeometry(profile,{
    depth, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel,
    bevelSegments:2, curveSegments:8,
  });
  geometry.translate(0,0,z-depth/2);
  parent.add(new THREE.Mesh(geometry,material));
}

function createHorse(birch, walnut, peg) {
  const horse = new THREE.Group();
  // The muzzle, jaw, ears and raised withers are all carved through a single
  // bevelled piece, so the silhouette and thickness survive a rear view.
  const body = new THREE.Shape();
  body.moveTo(-.099,.20);
  body.bezierCurveTo(-.107,.243,-.109,.278,-.130,.301);
  body.quadraticCurveTo(-.172,.282,-.192,.292);
  body.quadraticCurveTo(-.216,.302,-.204,.319);
  body.quadraticCurveTo(-.173,.341,-.152,.365);
  body.lineTo(-.158,.404);
  body.quadraticCurveTo(-.152,.419,-.137,.400);
  body.lineTo(-.123,.379); body.lineTo(-.111,.413);
  body.quadraticCurveTo(-.101,.418,-.101,.387);
  body.bezierCurveTo(-.066,.369,-.051,.329,-.038,.289);
  body.quadraticCurveTo(-.017,.256,.020,.266);
  body.bezierCurveTo(.067,.280,.117,.278,.127,.248);
  body.quadraticCurveTo(.143,.208,.109,.189);
  body.bezierCurveTo(.051,.175,-.046,.167,-.099,.20);
  carving(horse,body,.063,.009,birch);

  const tail = new THREE.Shape();
  tail.moveTo(.112,.266);
  tail.bezierCurveTo(.165,.288,.171,.233,.169,.199);
  tail.quadraticCurveTo(.167,.172,.189,.168);
  tail.bezierCurveTo(.154,.146,.136,.172,.141,.204);
  tail.quadraticCurveTo(.144,.239,.115,.243);
  carving(horse,tail,.030,.005,walnut);
  const mane = new THREE.Shape();
  mane.moveTo(-.111,.373);
  mane.bezierCurveTo(-.058,.369,-.049,.309,-.023,.281);
  mane.lineTo(-.036,.283); mane.lineTo(-.034,.272);
  mane.quadraticCurveTo(-.068,.281,-.072,.319);
  mane.quadraticCurveTo(-.085,.350,-.111,.373);
  carving(horse,mane,.055,.0035,walnut);

  for(const side of [-1,1]) {
    for(const front of [-1,1]){
      const hip=front*.075, hoof=front*.111;
      const leg=new THREE.Shape();
      leg.moveTo(hip-.015,.204);leg.lineTo(hip+.018,.204);
      leg.lineTo(hoof+.013,.044);leg.lineTo(hoof-.013,.044);leg.closePath();
      carving(horse,leg,.020,.004,birch,side*.038);
    }
    const rail = new THREE.Shape();
    rail.moveTo(-.222,.073);
    rail.quadraticCurveTo(0,-.005,.222,.073);
    rail.quadraticCurveTo(.231,.075,.225,.056);
    rail.quadraticCurveTo(.005,-.044,-.225,.055);
    rail.quadraticCurveTo(-.233,.065,-.222,.073);
    carving(horse,rail,.020,.0035,walnut,side*.049);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.006,9,6),peg);
    eye.scale.z=.50;eye.position.set(-.143,.343,side*.041); horse.add(eye);
  }
  for(const x of [-.108,.108]){
    const stretcher = new THREE.Mesh(new THREE.CylinderGeometry(.007,.007,.116,9),birch);
    stretcher.rotation.x=Math.PI*.5;stretcher.position.set(x,.040,0);horse.add(stretcher);
  }
  return horse;
}

/** Poses are in SnowGlobe meadow coordinates. Batching keeps the carved
 * joints, twin runners and wrapped cords inexpensive at this scale. */
export function createTreeGifts() {
  const scene = new THREE.Group();
  const paper = colour => new THREE.MeshStandardMaterial({color:colour,roughness:.77});
  const satin = new THREE.MeshPhysicalMaterial({color:0xa43a4c,roughness:.54,sheen:.70,sheenColor:0xb56971});
  const cotton = new THREE.MeshStandardMaterial({color:0x224633,roughness:.89});
  const gilt = new THREE.MeshStandardMaterial({color:0xc49b56,metalness:.68,roughness:.36});
  scene.add(parcel({w:.49,h:.166,d:.204,x:-.45,z:1.21,yaw:-.13,paper:paper(0x78263b),binding:satin,flat:true}));
  scene.add(parcel({w:.233,h:.247,d:.216,x:-.118,z:1.03,yaw:.21,paper:paper(0xeee1c8),binding:cotton}));
  scene.add(parcel({w:.159,h:.133,d:.158,x:-.091,z:1.277,yaw:-.27,paper:paper(0x335840),binding:gilt}));
  const horse=createHorse(toyWood(),paper(0xaf8056),paper(0x514338));
  horse.position.set(-.655,terrainHeight(-.655,.96)+.003,.96);
  horse.rotation.y=-.40; scene.add(horse);
  scene.updateMatrixWorld();

  const batches = new Map(), finished = new THREE.Group();
  finished.name = 'Christmas parcels and a carved rocking horse';
  scene.traverse(mesh => {
    if(!mesh.isMesh)return;
    let geometry=mesh.geometry;
    if(geometry.index){
      geometry=mesh.geometry.toNonIndexed();
      mesh.geometry.dispose();
    }
    geometry.applyMatrix4(mesh.matrixWorld);
    if(!batches.has(mesh.material))batches.set(mesh.material,[]);
    batches.get(mesh.material).push(geometry);
  });
  for(const [material,parts] of batches){
    const mesh=new THREE.Mesh(mergeGeometries(parts,false),material);
    mesh.castShadow=mesh.receiveShadow=true;
    parts.forEach(p=>p.dispose());
    finished.add(mesh);
  }
  return finished;
}
