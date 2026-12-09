import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { VolumetricSnowPass } from './systems/volumetrics/VolumetricSnowPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createFilmFinish } from './systems/FilmFinish.js';
import { createChristmasTree } from './components/ChristmasTree.js';
import { createCoupleFigurines } from './components/CoupleFigurines.js';
import { createCottage } from './components/Cottage.js';
import { createPedestal } from './components/Pedestal.js';
import { createTerrain, terrainHeight } from './components/Terrain.js';
import { createTreeGifts } from './components/TreeGifts.js';
import { createGlass } from './components/Glass.js';
import { createAtmosphere, createEnvironment } from './systems/Atmosphere.js';
import { createInteriorSnow } from './systems/InteriorSnow.js';
import { createInteraction } from './systems/Interaction.js';
import { createWinterIntro } from './systems/WinterIntro.js';
import { createWeather } from './systems/Weather.js';
import { createWeatherControl } from './systems/WeatherControl.js';
import { disposeScene } from './utils.js';

const canvas=document.querySelector('#scene');
const mobile=matchMedia('(pointer: coarse)').matches;
let renderer;
try { renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false}); }
catch { document.querySelector('#fallback').hidden=false; }

if(renderer) {
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x030911);
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.4:1.75));renderer.setSize(innerWidth,innerHeight);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  // The tiny window frames and fir needles need a full-size transmission
  // capture to stay crisp through the glass at the default product view.
  renderer.transmissionResolutionScale=mobile?.6:1;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.94;renderer.outputColorSpace=THREE.SRGBColorSpace;
  const environment=createEnvironment(renderer);scene.environment=environment.texture;scene.environmentIntensity=.56;
  const camera=new THREE.PerspectiveCamera(36,innerWidth/innerHeight,.1,90);
  scene.add(new THREE.HemisphereLight(0xb7cce2,0x66564b,.88));
  const key=new THREE.DirectionalLight(0xe2ebff,2.85);key.position.set(-3.7,4.8,-4.3);key.castShadow=true;key.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);key.shadow.camera.left=-4;key.shadow.camera.right=4;key.shadow.camera.top=5;key.shadow.camera.bottom=-4;key.shadow.camera.near=.5;key.shadow.camera.far=18;key.shadow.normalBias=.014;key.shadow.bias=-.00015;key.shadow.radius=4;key.shadow.intensity=.69;key.target.position.set(0,1.3,0);scene.add(key,key.target);
  const rim=new THREE.DirectionalLight(0x9cdcf4,1.28);rim.position.set(-3.8,4.6,4.2);scene.add(rim);
  const fill=new THREE.DirectionalLight(0xffdfc2,.79);fill.position.set(1,3,6);scene.add(fill);
  // Grazing bounce at the wood/snow contact reveals the carved ridges.
  const bronzeBounce = new THREE.SpotLight(0xffc79b, 16, 7, .59, .95, 2);
  bronzeBounce.position.set(-3.4, 1.75, 2.4);
  bronzeBounce.target.position.set(-.45, .54, .89);
  scene.add(bronzeBounce, bronzeBounce.target);
  const snowPool=new THREE.PointLight(0xb3d3eb,7.6,9,2);snowPool.position.set(-1.8,1.35,-2.5);scene.add(snowPool);
  const atmosphere=createAtmosphere(scene,{mobile});
  const pivot=new THREE.Group();pivot.name='SnowGlobe pivot';pivot.position.y=2.05;scene.add(pivot);
  const globe=new THREE.Group();globe.name='SnowGlobe';globe.position.y=-2.05;pivot.add(globe);
  const pedestal=createPedestal();pedestal.scale.y=1.7;globe.add(pedestal,createTerrain(),createTreeGifts());
  const tree=createChristmasTree({height:2.90,radius:.99,seed:73});tree.group.position.set(-.30,terrainHeight(-.30,-.19),-.19);globe.add(tree.group);
  const house=createCottage({seed:27});house.group.position.set(.83,terrainHeight(.83,.30),.30);house.group.rotation.y=-.30;house.group.scale.setScalar(.91);globe.add(house.group);
  // A small pair of winter companions stands together in the foreground meadow.
  const couple=createCoupleFigurines(.16,1.11);globe.add(couple);
  const evergreens=[];
  for(const [x,z,height,radius,seed] of [[-1.12,-.42,1.55,.4,13],[1.10,-.65,1.65,.41,18],[.1,-1.12,1.39,.36,24],[-1.12,.50,.67,.24,52],[.95,1.02,.54,.23,42],[-.66,1.19,.34,.16,93]]) {
    const pine=createChristmasTree({height,radius,decorated:false,seed});pine.group.position.set(x,terrainHeight(x,z),z);globe.add(pine.group);evergreens.push(pine);
  }
  const interiorSnow=createInteriorSnow({count:mobile?1100:2000});globe.add(interiorSnow.points,createGlass());
  const snowLighting = { tree: 1, house: 1 };
  tree.update(0, 0);
  const baseTreeLight = tree.light.intensity, baseHouseLight = house.light.intensity;
  for(const child of globe.children)if(child!==pedestal)child.position.y+=.47;
  const interaction=createInteraction({canvas,camera,pivot,targets:[tree,house],onShake:()=>interiorSnow.shake()});
  const composer=new EffectComposer(renderer,new THREE.WebGLRenderTarget(innerWidth,innerHeight,{type:THREE.HalfFloatType,samples:2}));
  const params=new URLSearchParams(location.search),fogConfig={};
  for(const key of ['density','groundDensity','scattering','anisotropy','windSpeed','warp','groundHeight','maxDistance']){
    const value=params.get(key);if(value!==null&&Number.isFinite(Number(value)))fogConfig[key]=Number(value);
  }
  const selectedQuality=['high','medium','low'].includes(params.get('fog'))?params.get('fog'):undefined;
  const volume=new VolumetricSnowPass(scene,camera,{atmosphere,globe,mobile,quality:selectedQuality,config:fogConfig});
  const fogDebug={scatter:1,density:2,transmittance:2,depth:3,ground:4}[params.get('fogDebug')]||0;
  volume.setDebug(fogDebug);
  composer.addPass(volume);
  if(!fogDebug){
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.145,.18,1.7));
    composer.addPass(createFilmFinish());
  }
  const intro = fogDebug || params.get('intro') === 'off' ? null : createWinterIntro({
    camera, canvas, composer, volume, mobile, interaction,
    button: document.querySelector('#winter-intro'),
    replayButton: document.querySelector('#winter-replay'),
    star: tree.group.getObjectByName('Faceted amber star'),
    ribbonLanding: atmosphere.ribbonLanding,
  });
  if (!intro) canvas.parentElement.dataset.intro = 'complete';
  const weather = createWeather(matchMedia('(prefers-reduced-motion: reduce)'));
  const weatherControl = fogDebug ? null : createWeatherControl({
    element: document.querySelector('#winter-weather'),
    onSelect: weather.select,
  });
  const shakeButton = document.querySelector('#winter-shake');
  shakeButton.addEventListener('click', interaction.shake);
  let controlsVisible;
  function updateControls() {
    const visible = !fogDebug && !intro?.active;
    if (controlsVisible === visible) return;
    controlsVisible = visible;
    shakeButton.hidden = !visible;
    weatherControl?.setVisible(visible);
  }
  updateControls();
  composer.addPass(new OutputPass());

  function resize(){const w=innerWidth,h=innerHeight;camera.aspect=w/h;camera.updateProjectionMatrix();
    // Keep the whole globe visible in tall screens as well as a 16:9 desktop view.
    const distance=Math.max(9.55,8.2/camera.aspect);interaction.resize(new THREE.Vector3(0,1.0,distance));if(intro?.active)intro.resize();renderer.setSize(w,h);composer.setSize(w,h);atmosphere.resize(h*renderer.getPixelRatio(),w/h);interiorSnow.resize(h*renderer.getPixelRatio());}
  resize();window.addEventListener('resize',resize);
  let frame=0,last=performance.now(),time=0,disposed=false,contextLost=false,slowFrames=0,frames=0,diagnosticStart=performance.now(),diagnosticFrames=0,shadowYaw=NaN,shadowPitch=NaN;
  renderer.info.autoReset=false;
  // The first RAF timestamp can precede the performance.now() captured during
  // setup in that frame. Negative time makes exponential damping diverge.
  function animate(now){frame=0;if(disposed||contextLost||document.hidden)return;frame=requestAnimationFrame(animate);const elapsed=Math.max(0,(now-last)/1000);const dt=Math.min(elapsed,.045);last=now;time+=dt;
    interaction.update(time,dt);if(intro?.active)intro.update(elapsed);
    updateControls();
    const conditions = weather.update(dt);
    tree.update(time,dt);house.update(time,dt);
    atmosphere.update(time,dt,conditions);
    volume.setWeather(conditions,dt,time);
    volume.update(time,dt);
    snowLighting.tree = tree.light.intensity / baseTreeLight;
    snowLighting.house = house.light.intensity / baseHouseLight;
    interiorSnow.update(time,dt,snowLighting);
    if(!Number.isFinite(shadowYaw)||Math.abs(pivot.rotation.y-shadowYaw)>.003||Math.abs(pivot.rotation.x-shadowPitch)>.003){renderer.shadowMap.needsUpdate=true;shadowYaw=pivot.rotation.y;shadowPitch=pivot.rotation.x;}
    renderer.info.reset();composer.render();frames++;diagnosticFrames++;if(dt>.036)slowFrames++;
    if(diagnosticFrames>=30){
      const view=interaction.state;
      canvas.dataset.renderStats=JSON.stringify({
        fps:Math.round(diagnosticFrames*1000/Math.max(1,now-diagnosticStart)),
        calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
        rotation:+view.yaw.toFixed(3),zoom:+view.zoom.toFixed(3),
        azimuthDeg:Math.round(THREE.MathUtils.radToDeg(view.azimuth))%360,
        elevationDeg:Math.round(THREE.MathUtils.radToDeg(view.elevation)),
        storm:+interiorSnow.storm.toFixed(3),treeLight:+tree.light.intensity.toFixed(2),houseLight:+house.light.intensity.toFixed(2),
        weather:weather.mode,weatherWind:+conditions.wind.toFixed(2),outdoorSnow:atmosphere.snowCount,
        fogQuality:volume.quality,fogSize:[volume.fogTarget.width,volume.fogTarget.height],fogSteps:volume.fogMaterial.uniforms.uSteps.value
      });
      diagnosticStart=now;diagnosticFrames=0;
    }
    if(frames===240&&slowFrames>130&&renderer.getPixelRatio()>1){renderer.setPixelRatio(1);composer.setPixelRatio(1);resize();}
  }
  function stop(){cancelAnimationFrame(frame);frame=0;}
  function start(){if(disposed||contextLost||document.hidden||frame)return;last=performance.now();diagnosticStart=last;diagnosticFrames=0;frame=requestAnimationFrame(animate);}
  function visibility(){document.hidden?stop():start();}
  function pagehide(e){e.persisted?stop():dispose();}
  function pageshow(){start();}
  function contextlost(e){e.preventDefault();contextLost=true;stop();}
  function contextrestored(){location.reload();}
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',pagehide);window.addEventListener('pageshow',pageshow);
  canvas.addEventListener('webglcontextlost',contextlost);canvas.addEventListener('webglcontextrestored',contextrestored);
  function dispose(){if(disposed)return;disposed=true;stop();window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pagehide);window.removeEventListener('pageshow',pageshow);canvas.removeEventListener('webglcontextlost',contextlost);canvas.removeEventListener('webglcontextrestored',contextrestored);shakeButton.removeEventListener('click',interaction.shake);weatherControl?.dispose();intro?.dispose();interaction.dispose();for(const pass of composer.passes)pass.dispose?.();disposeScene(scene);environment.dispose();composer.dispose();renderer.dispose();delete window.__snowGlobe;}
  start();
  if(import.meta.hot)import.meta.hot.dispose(dispose);
  // Developer controls and diagnostics, without additional on-screen UI.
  window.__snowGlobe={scene,camera,renderer,globe,tree,house,interiorSnow,interaction,volume,ready:true,get stats(){return {drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures};}};
}
