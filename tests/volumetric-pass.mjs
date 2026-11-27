import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VolumetricSnowPass } from '../src/systems/volumetrics/VolumetricSnowPass.js';

// Test orchestration and resource ownership independently of visual GPU checks.
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,16/9,.1,90);
camera.position.set(0,3,10);camera.lookAt(0,2,0);camera.layers.enable(2);
const environment=new THREE.Group(),globe=new THREE.Group();scene.add(environment,globe);
const geometry=new THREE.PlaneGeometry(4,4),materials=[new THREE.MeshBasicMaterial(),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false})];
const ground=new THREE.Mesh(geometry,materials);ground.name='Flowing wind-sculpted snow';environment.add(ground);
let bound;
const pass=new VolumetricSnowPass(scene,camera,{atmosphere:{environment,bindAtmosphere(v){bound=v;}},globe});
assert.equal(bound.fogTexture,pass.fogTarget.texture);
assert.equal(materials[0].colorWrite,true);
assert.equal(pass.displayMaterial.uniforms.uEnvironmentDepth.value,pass.environmentTarget.depthTexture);
assert.equal(pass.displayMaterial.depthWrite,true);
assert.equal(pass.displayMaterial.depthFunc,THREE.AlwaysDepth);
assert.equal(ground.layers.mask,2);
const targets=[pass.environmentTarget,pass.fogTarget,pass.compositeTarget];
pass.setSize(3840,2160);assert.equal(pass.fogTarget.width,900);
pass.setQuality('medium');assert.equal(pass.fogTarget.width,640);
pass.setQuality('low');assert.equal(pass.fogTarget.width,400);
assert.deepEqual(targets,[pass.environmentTarget,pass.fogTarget,pass.compositeTarget]);
pass.setQuality('high');pass.configure({density:Infinity,groundDensity:-1});
assert.ok(Number.isFinite(pass.fogMaterial.uniforms.uDensity.value));
assert.equal(pass.fogMaterial.uniforms.uGroundDensity.value,0);
for(let i=0;i<800;i++)pass.update(i*.04,.04);
assert.equal(pass.quality,'low');
pass.fixedQuality=true;pass.setQuality('high');
for(let i=0;i<800;i++)pass.update(i*.04,.04);
assert.equal(pass.quality,'high');
const originalTarget={},readBuffer={},mask=camera.layers.mask,records=[];
let target=originalTarget;
const renderer={autoClear:false,shadowMap:{needsUpdate:true},
  getRenderTarget(){return target;},setRenderTarget(t){target=t;},
  render(s,c){records.push({s,c,target,mask:c.layers.mask,override:scene.overrideMaterial});if(s===scene)this.shadowMap.needsUpdate=false;}};
pass.render(renderer,{},readBuffer);
assert.equal(records[0].target,pass.shadowTarget);
assert.equal(records[0].override,pass.shadowMaterial);
assert.equal(records[1].mask,2);
assert.equal(records.at(-1).target,readBuffer);
assert.equal(camera.layers.mask,mask);assert.equal(renderer.autoClear,false);assert.equal(target,originalTarget);
assert.equal(scene.overrideMaterial,null);
// Diagnostics must contain only their requested layer, then return to the
// normal transmission pipeline without changing camera or render target state.
for(const mode of [1,2,3,4]){
  records.length=0;pass.setDebug(mode);pass.render(renderer,{},readBuffer);
  assert.equal(records.filter(r=>r.s===scene).length,1);
  assert.equal(records[0].mask,2);
  assert.equal(records.at(-1).target,readBuffer);
  assert.equal(pass.compositeMaterial.uniforms.uDebug.value,mode);
  assert.equal(camera.layers.mask,mask);assert.equal(target,originalTarget);
}
records.length=0;pass.setDebug(0);pass.render(renderer,{},readBuffer);
assert.equal(records.at(-1).s,scene);assert.equal(records.at(-1).mask,1);
renderer.render=()=>{throw new Error('simulated render failure');};
assert.throws(()=>pass.render(renderer,{},readBuffer),/simulated/);
assert.equal(camera.layers.mask,mask);assert.equal(renderer.autoClear,false);assert.equal(target,originalTarget);
let sharedDisposed=false;geometry.addEventListener('dispose',()=>{sharedDisposed=true;});
pass.dispose();assert.equal(sharedDisposed,false);assert.equal(pass.display.parent,null);
geometry.dispose();materials.forEach(m=>m.dispose());
console.log('PASS: quality caps/automatic downgrade, shared targets, environment depth, render order, exception restoration, cleanup');
