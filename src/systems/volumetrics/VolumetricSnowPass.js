import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createAirNoise } from '../SnowAir.js';
import { createSnowHeightTexture } from '../GroundMist.js';
import { FOG_DEFAULTS, FOG_QUALITY } from './FogConfig.js';
import { fogFragmentShader, fullscreenVertexShader } from './FogShader.js';

const compositeFragment = `
  varying vec2 vUv;
  uniform sampler2D uColour,uDepth,uFog;
  uniform vec2 uFogSize,uNearFar;
  uniform int uDebug;
  float linearDepth(float d){return uNearFar.x*uNearFar.y/
    (uNearFar.y-d*(uNearFar.y-uNearFar.x));}
  void main(){
    float centreDepth=linearDepth(texture2D(uDepth,vUv).r);
    vec2 pixel=vUv*uFogSize-.5;
    vec2 origin=floor(pixel);
    vec4 sum=vec4(0.);float weights=0.;
    // Joint bilateral upsampling rejects samples on the opposite side of a
    // depth edge. All nine taps remain within one low-res texel of the ray.
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 offset=vec2(float(x),float(y));
      vec2 uv=(origin+offset+.5)/uFogSize;
      float sampleDepth=linearDepth(texture2D(uDepth,uv).r);
      float relative=abs(sampleDepth-centreDepth)/max(1.,centreDepth);
      vec2 delta=origin+offset-pixel;
      float weight=exp(-dot(delta,delta)*.85-relative*90.);
      sum+=texture2D(uFog,uv)*weight;weights+=weight;
    }
    // No matching neighbour means an unresolved thin depth edge. Preserve the
    // original surface rather than dividing tiny weights into a black fringe.
    vec4 fog=weights>.00001?sum/weights:vec4(0.,0.,0.,1.);
    vec3 colour=texture2D(uColour,vUv).rgb*fog.a+fog.rgb;
    if(uDebug==1)colour=fog.rgb;
    if(uDebug==2)colour=vec3(1.-fog.a);
    if(uDebug==3)colour=vec3(exp(-centreDepth*.07));
    gl_FragColor=vec4(colour,1.);
  }`;

/** Environment-first volumetric rendering, before the globe's transmission.
 * No screen-space fog is painted over the finished glass or miniature.
 */
export class VolumetricSnowPass extends Pass {
  constructor(scene,camera,{atmosphere,globe,mobile=false,quality,config={}}) {
    super();this.needsSwap=false;this.isRenderPass=true;
    this.scene=scene;this.camera=camera;this.globe=globe;
    this.config={...FOG_DEFAULTS,...config};
    this.fixedQuality=!!quality;
    this.quality=quality in FOG_QUALITY?quality:(mobile?'low':'high');
    this.width=1;this.height=1;this.frame=0;this.elapsed=0;this.slowSeconds=0;this.warmup=0;
    // Fine needles and woven hems can be narrower than a pixel in the
    // opening shot. Resolve their coverage before compositing the mist.
    this.environmentTarget=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:mobile?0:2});
    this.environmentTarget.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
    this.fogTarget=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,
      minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
    this.compositeTarget=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false});
    this.shadowTarget=new THREE.WebGLRenderTarget(1,1);
    this.shadowMaterial=new THREE.MeshDepthMaterial();
    this.noise=createAirNoise(64);this.surface=createSnowHeightTexture();
    const uniforms={
      uDepth:{value:this.environmentTarget.depthTexture},uHeight:{value:this.surface},uNoise:{value:this.noise},
      uInvProjection:{value:new THREE.Matrix4()},uCameraWorld:{value:new THREE.Matrix4()},
      uCameraPosition:{value:new THREE.Vector3()},uGlobeCenter:{value:new THREE.Vector3()},uGlobeRadius:{value:2.15},
      uTime:{value:0},uFrame:{value:0},uResolution:{value:new THREE.Vector2()},
      uIntroAir:{value:new THREE.Vector2()},
      uWeatherDensity:{value:new THREE.Vector2(1,1)},uWeatherDisplacement:{value:0},
      uDensity:{value:0},uGroundDensity:{value:0},uScattering:{value:0},uAnisotropy:{value:0},
      uWindSpeed:{value:0},uMaxDistance:{value:0},uGroundHeight:{value:0},uWarp:{value:0},
      uBoundsMin:{value:new THREE.Vector3()},uBoundsMax:{value:new THREE.Vector3()},
      uSteps:{value:0},uLightSteps:{value:0},
    };
    this.fogMaterial=new THREE.ShaderMaterial({uniforms,vertexShader:fullscreenVertexShader,
      fragmentShader:fogFragmentShader,depthTest:false,depthWrite:false,toneMapped:false});
    this.compositeMaterial=new THREE.ShaderMaterial({vertexShader:fullscreenVertexShader,
      fragmentShader:compositeFragment,depthTest:false,depthWrite:false,toneMapped:false,
      uniforms:{uColour:{value:this.environmentTarget.texture},uDepth:{value:this.environmentTarget.depthTexture},
        uFog:{value:this.fogTarget.texture},uFogSize:{value:new THREE.Vector2()},
        uNearFar:{value:new THREE.Vector2(camera.near,camera.far)},uDebug:{value:0}}});
    this.quad=new FullScreenQuad(this.fogMaterial);
    this.displayMaterial=new THREE.ShaderMaterial({vertexShader:fullscreenVertexShader,
      // Reuse the actual environment depth for every view, including the glass
      // transmission capture. A foreground needle can cross the silhouette
      // of the pedestal without drawing all of the props a second time.
      fragmentShader:`varying vec2 vUv;
        uniform sampler2D uComposite, uEnvironmentDepth;
        void main(){
          gl_FragColor=texture2D(uComposite,vUv);
          gl_FragDepth=texture2D(uEnvironmentDepth,vUv).r;
        }`,
      uniforms:{uComposite:{value:this.compositeTarget.texture},uEnvironmentDepth:{value:this.environmentTarget.depthTexture}},
      depthWrite:true,depthTest:true,depthFunc:THREE.AlwaysDepth,toneMapped:false});
    this.display=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.displayMaterial);
    this.display.frustumCulled=false;this.display.renderOrder=-1000;this.display.name='Depth-composited winter environment';
    scene.add(this.display);
    atmosphere.environment.traverse(object=>object.layers.set(1));
    scene.traverse(o=>{if(o.isLight)o.layers.enable(1);});
    atmosphere.bindAtmosphere({depthTexture:this.environmentTarget.depthTexture,fogTexture:this.fogTarget.texture,camera,fogUniforms:uniforms});
    this.configure(this.config);this.setQuality(this.quality);
  }

  configure(values={}) {
    Object.assign(this.config,values);const c=this.config,u=this.fogMaterial.uniforms;
    for(const [name,key,min,max] of [
      ['uDensity','density',0,3],['uGroundDensity','groundDensity',0,3],['uScattering','scattering',0,3],
      ['uAnisotropy','anisotropy',-.2,.75],['uWindSpeed','windSpeed',0,4],['uWarp','warp',0,2],
      ['uGroundHeight','groundHeight',.08,1.5],['uMaxDistance','maxDistance',8,65],
    ]){const value=Number(c[key]);c[key]=Number.isFinite(value)?THREE.MathUtils.clamp(value,min,max):FOG_DEFAULTS[key];u[name].value=c[key];}
    u.uBoundsMin.value.fromArray(c.boundsMin);u.uBoundsMax.value.fromArray(c.boundsMax);
  }
  setQuality(name) {
    if(!FOG_QUALITY[name])return;this.quality=name;
    const preset=FOG_QUALITY[name],u=this.fogMaterial.uniforms;
    u.uSteps.value=preset.steps;u.uLightSteps.value=preset.lightSteps;
    this.setSize(this.width,this.height);
  }
  setDebug(mode=0){
    this.debugMode=[0,1,2,3,4].includes(mode)?mode:0;
    this.compositeMaterial.uniforms.uDebug.value=this.debugMode;
  }
  setIntroAir(density, outward) {
    this.fogMaterial.uniforms.uIntroAir.value.set(density, outward);
  }
  setWeather({fogDensity=1,groundDensity=1,wind=0,gust=0}={},dt=0,time=this.elapsed) {
    const uniforms=this.fogMaterial.uniforms;
    uniforms.uWeatherDensity.value.set(fogDensity,groundDensity);
    // Integrate gusts so switching modes never changes the current phase of
    // the mist. A return to light snow simply stops the faster advection.
    const gustWave=Math.sin(time*.86)*.64+Math.sin(time*1.87+.7)*.36;
    uniforms.uWeatherDisplacement.value+=dt*.32*(wind+gust*gustWave);
  }
  setSize(width,height){
    this.width=Math.max(1,width);this.height=Math.max(1,height);
    const preset=FOG_QUALITY[this.quality];
    const scale=Math.min(preset.scale,preset.maxEdge/Math.max(width,height));
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    this.environmentTarget.setSize(width,height);this.compositeTarget.setSize(width,height);this.fogTarget.setSize(w,h);
    this.fogMaterial.uniforms.uResolution.value.set(w,h);this.compositeMaterial.uniforms.uFogSize.value.set(w,h);
  }
  update(time,dt){
    this.elapsed=time;this.warmup+=dt;
    if(!this.fixedQuality&&this.quality!=='low'&&this.warmup>4){
      this.slowSeconds=Math.max(0,this.slowSeconds+(dt>1/43?dt:-dt*.5));
      if(this.slowSeconds>3){this.setQuality(this.quality==='high'?'medium':'low');this.slowSeconds=0;this.warmup=0;}
    }
  }
  render(renderer,writeBuffer,readBuffer){
    const camera=this.camera,scene=this.scene,mask=camera.layers.mask;
    const target=renderer.getRenderTarget(),autoClear=renderer.autoClear,override=scene.overrideMaterial;
    try{
      renderer.autoClear=true;camera.updateMatrixWorld();scene.updateMatrixWorld();
      // r183 shadows use the rendering camera's layers. Update them with both
      // layers before the environment-only render consumes needsUpdate.
      if(renderer.shadowMap.needsUpdate){
        camera.layers.enableAll();scene.overrideMaterial=this.shadowMaterial;
        renderer.setRenderTarget(this.shadowTarget);renderer.render(scene,camera);scene.overrideMaterial=override;
      }
      camera.layers.set(1);renderer.setRenderTarget(this.environmentTarget);renderer.render(scene,camera);
      const u=this.fogMaterial.uniforms;
      u.uInvProjection.value.copy(camera.projectionMatrixInverse);u.uCameraWorld.value.copy(camera.matrixWorld);
      camera.getWorldPosition(u.uCameraPosition.value);
      u.uGlobeCenter.value.set(0,2.62,0);this.globe.localToWorld(u.uGlobeCenter.value);
      u.uTime.value=this.elapsed;u.uFrame.value=this.config.temporalDither?this.frame++%64:0;
      renderer.setRenderTarget(this.fogTarget);this.quad.material=this.fogMaterial;this.quad.render(renderer);
      this.quad.material=this.compositeMaterial;
      // Standalone diagnostics must not be covered by the miniature, glass or
      // falling snow. Ground mode (4) preserves the same depth/volume pipeline.
      if(this.debugMode){
        renderer.setRenderTarget(this.renderToScreen?null:readBuffer);
        this.quad.render(renderer);return;
      }
      renderer.setRenderTarget(this.compositeTarget);this.quad.render(renderer);
      camera.layers.set(0);renderer.setRenderTarget(this.renderToScreen?null:readBuffer);renderer.render(scene,camera);
    }finally{camera.layers.mask=mask;scene.overrideMaterial=override;renderer.autoClear=autoClear;renderer.setRenderTarget(target);}
  }
  dispose(){
    this.scene.remove(this.display);
    this.display.geometry.dispose();this.displayMaterial.dispose();
    this.environmentTarget.dispose();this.fogTarget.dispose();this.compositeTarget.dispose();this.shadowTarget.dispose();
    this.fogMaterial.dispose();this.compositeMaterial.dispose();this.shadowMaterial.dispose();
    this.noise.dispose();this.surface.dispose();this.quad.dispose();
  }
}
