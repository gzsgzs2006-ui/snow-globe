import * as THREE from 'three';

export function random(seed = 42) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export function snowMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: 0xe9eef1, roughness: 0.89, metalness: 0, envMapIntensity: 0.32,
  });
  material.name = 'Soft settled powder snow';
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      varying vec3 vPowderPosition;
    `).replace('#include <project_vertex>', `
      #include <project_vertex>
      // Include the instance's actual size and position. Model scale sets the
      // grain size while omitting world rotation keeps it attached to the snow.
      vec4 powderPosition = vec4(transformed, 1.0);
      #ifdef USE_BATCHING
        powderPosition = batchingMatrix * powderPosition;
      #endif
      #ifdef USE_INSTANCING
        powderPosition = instanceMatrix * powderPosition;
      #endif
      vec3 powderScale = vec3(length(modelMatrix[0].xyz),
        length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
      vPowderPosition = powderPosition.xyz * powderScale;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 vPowderPosition;
      float powderHash(vec3 p) {
        p = fract(p * .1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float powderNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        // Quintic interpolation has no hard cell edges or derivative seams.
        f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        return mix(mix(mix(powderHash(i), powderHash(i + vec3(1,0,0)), f.x),
          mix(powderHash(i + vec3(0,1,0)), powderHash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(powderHash(i + vec3(0,0,1)), powderHash(i + vec3(1,0,1)), f.x),
          mix(powderHash(i + vec3(0,1,1)), powderHash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float filteredPowder(vec3 p, float frequency, float footprint) {
        float resolved = 1.0 - smoothstep(.22, .72, footprint * frequency);
        return mix(.5, powderNoise(p * frequency), resolved);
      }
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      float powderFootprint = max(length(dFdx(vPowderPosition)),
        length(dFdy(vPowderPosition)));
      float powderSoft = filteredPowder(vPowderPosition, 22.0, powderFootprint);
      float powderFine = filteredPowder(vPowderPosition + vec3(1.7,2.9,.4),
        95.0, powderFootprint);
      float powderHollow = 1.0 - smoothstep(.22, .64, powderSoft);
      float powderCrystal = smoothstep(.72,.91,powderFine)
        * (1.0-smoothstep(.004,.014,powderFootprint));
      // A near-white surface, with a trace of cool colour in small depressions.
      // Light and geometry provide the broad shading instead of painted flecks.
      diffuseColor.rgb *= .984 + powderSoft * .028 + (powderFine - .5) * .012;
      diffuseColor.rgb *= vec3(1.0) - vec3(.023,.012,.002) * powderHollow;
      float powderHeight = (powderSoft - .5) * .00075
        + (powderFine - .5) * .00020;
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + (powderSoft - .5) * .035
        + (powderFine - .5) * .018, .84, 1.0);
      roughnessFactor = mix(roughnessFactor,.35,powderCrystal*.72);
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      // A filtered submillimetre height field gives powder a soft physical
      // response under grazing light, without glitter or a wet clearcoat.
      vec3 powderQ0 = dFdx(-vViewPosition), powderQ1 = dFdy(-vViewPosition);
      vec3 powderR1 = cross(powderQ1, normal), powderR2 = cross(normal, powderQ0);
      float powderDet = dot(powderQ0, powderR1);
      vec3 powderGradient = sign(powderDet) / max(abs(powderDet), .00000001)
        * (dFdx(powderHeight) * powderR1 + dFdy(powderHeight) * powderR2);
      powderGradient *= min(1.0, .08 / max(length(powderGradient), .00001));
      normal = normalize(normal - powderGradient);
    `).replace('#include <opaque_fragment>', `
      // Tiny ice faces respond to the viewing angle and the scene's key light.
      // A broad powder substrate retains its diffuse, dry appearance.
      vec3 powderNormal=inverseTransformDirection(normal,viewMatrix);
      vec3 powderView=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
      vec3 powderHalf=normalize(powderView+normalize(vec3(-3.7,4.8,-4.3)));
      float crystalFlash=pow(max(dot(powderNormal,powderHalf),0.),16.);
      outgoingLight+=vec3(.12,.14,.16)*powderCrystal*crystalFlash;
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => 'soft-filtered-powder-snow-v3';
  return material;
}

export function softTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, '#ffffffd0'); g.addColorStop(0.48, '#ffffff40'); g.addColorStop(1, '#ffffff00');
  ctx.fillStyle = g; ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

export function disposeScene(scene) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  scene.traverse(o => {
    if(o.isInstancedMesh)o.dispose();
    if(o.isLight)o.shadow?.dispose();
    if (o.geometry) geometries.add(o.geometry);
    for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) {
      materials.add(m);
      for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
      for (const u of Object.values(m.uniforms || {})) if (u.value?.isTexture) textures.add(u.value);
    }
  });
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
}
