import * as THREE from 'three';
import { createSnowfall } from './Snowfall.js';
import { createLargeSnowflakes } from './LargeSnowflakes.js';
import { createWinterBackdrop } from './WinterBackdrop.js';
import { createWinterGround } from '../components/WinterGround.js';
import { createGiftRibbon } from '../components/GiftRibbon.js';
import { createFestiveSprig } from '../components/FestiveSprig.js';
import { createPolarForest } from '../components/PolarForest.js';
import { createSnowAir } from './SnowAir.js';
import { disposeScene } from '../utils.js';

export function createEnvironment(renderer){
  const scene = new THREE.Scene();
  scene.add(createWinterBackdrop({reflection:true}).mesh);
  scene.add(createSnowAir({mobile:true}).mesh);
  // Feathered diffusion panels give polished glass and lacquer a continuous
  // highlight rolloff. The small window panes retain their distinct divisions.
  const size=64, data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4;
    const edge=Math.max(Math.abs((x+.5)/size*2-1),Math.abs((y+.5)/size*2-1));
    data[i]=data[i+1]=data[i+2]=255;
    data[i+3]=255*(1-THREE.MathUtils.smoothstep(edge,.42,1));
  }
  const diffuser=new THREE.DataTexture(data,size,size);
  diffuser.magFilter=diffuser.minFilter=THREE.LinearFilter;diffuser.needsUpdate=true;
  function reflector(position, size, tint, intensity, soft=true) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size),
      new THREE.MeshBasicMaterial({color:new THREE.Color(tint).multiplyScalar(intensity),side:THREE.DoubleSide,
        map:soft?diffuser:null,transparent:soft,depthWrite:!soft}));
    panel.position.set(...position); panel.lookAt(0,0,0); scene.add(panel);
  }
  reflector([-3.7,4.8,-4.3],[1.35,4.8],0xe4efff,4.8);
  reflector([4,2,-3],[.65,3.9],0xd2e6ff,3.1);
  reflector([-4,.25,-.7],[.38,2.2],0xffc08b,2.1);
  reflector([1,-2.5,2.3],[5.6,1.3],0xb6cce5,1.7);
  for(let x=0;x<3;x++) for(let y=0;y<2;y++)
    reflector([3.4+x*.84,4.5+y*.79,4.8],[.78,.73],0xb0d3f6,2.3,false);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene,.018,.1,80);
  generator.dispose();
  disposeScene(scene);
  return target;
}

export function createAtmosphere(scene,{mobile=false}={}){
  const group=new THREE.Group();group.name='Still winter night';scene.add(group);
  const environment=new THREE.Group();environment.name='Environment prepass';group.add(environment);
  const backdrop=createWinterBackdrop({mobile});
  const steadySky=matchMedia('(prefers-reduced-motion: reduce)');
  const contacts=[];
  const ribbon=createGiftRibbon(contacts), sprig=createFestiveSprig(contacts);
  const forest=createPolarForest({mobile});
  environment.add(backdrop.mesh,forest.group,createWinterGround({mobile,contacts,forest}),ribbon,sprig);
  const snowfall=createSnowfall({mobile,height:innerHeight});
  group.add(snowfall.points);
  const crystals=createLargeSnowflakes({mobile,aspect:innerWidth/innerHeight});
  group.add(crystals.group);
  let viewingCamera;
  return {
    environment,
    ribbonLanding: ribbon.userData.landingPoint,
    bindAtmosphere(options){snowfall.bindAtmosphere(options);viewingCamera=options.camera;},
    update(t,dt,weather) {
      const airTime=steadySky.matches ? 0 : t;
      backdrop.update(t,weather?.cloudCover,airTime);
      forest.update(weather?.cloudCover,t,airTime);
      snowfall.update(t,dt,weather);
      crystals.update(t,dt,viewingCamera,weather);
    },
    get snowCount() { return snowfall.points.geometry.drawRange.count; },
    resize(h,aspect){backdrop.resize(h);forest.resize(h);snowfall.resize(h);crystals.resize(aspect??innerWidth/innerHeight);}
  };
}



