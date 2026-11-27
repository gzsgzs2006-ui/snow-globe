import * as THREE from 'three';
import { random } from '../utils.js';

// The sky meets the ground on the far side of the subject, from every camera
// heading. Looking down through less air reveals more of the distant snow.
const snowHorizon = /* glsl */ `
  varying vec3 vSnowWorld;
  vec2 snowViewPlane(vec2 point) {
    vec2 towardsEye=cameraPosition.xz/max(length(cameraPosition.xz),.0001);
    return vec2(dot(point,vec2(towardsEye.y,-towardsEye.x)),dot(point,towardsEye));
  }
  float overheadView() {
    return smoothstep(.20,.80,normalize(cameraPosition-vec3(0.,2.1,0.)).y);
  }
  float snowCoverage(float radius,float apron,float overhead) {
    float shoulder=smoothstep(3.7+overhead*5.,8.8+overhead*10.,radius);
    float treeline=1.-smoothstep(7.4+overhead*4.,17.0+overhead*5.,radius);
    return mix(mix(1.,.39*treeline,shoulder),1.,apron);
  }
`;

function addSnowPosition(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSnowWorld;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSnowWorld=(modelMatrix*vec4(transformed,1.)).xyz;`);
}

// Independent of the globe: continuous, low wind-shaped snow rather than
// separate intersecting mounds. Distant geometry gradually disappears in navy.
export function createWinterGround({ mobile = false, contacts = [], forest } = {}) {
  const group = new THREE.Group();
  group.name = 'Soft continuous winter snowfield';

  const segments = mobile ? 160 : 256;
  const geometry = new THREE.PlaneGeometry(2, 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < positions.count; i++) {
    // More vertices around the snow globe, fewer where the ground is in fog.
    const x = spread(positions.getX(i));
    const z = spread(positions.getZ(i));
    positions.setXYZ(i, x, winterGroundHeight(x, z), z);
    // World-sized UVs keep snow grains equally fine on the adaptive grid.
    uv.setXY(i, x / 3.2, z / 3.2);
  }
  geometry.computeVertexNormals();
  bakeSnowOcclusion(geometry, segments, contacts);
  splitHorizon(geometry);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const powder = makePowderTexture();
  const material = new THREE.MeshStandardMaterial({
    color: 0xe2e9ee,
    vertexColors: true,
    roughness: 0.96,
    roughnessMap: powder,
    metalness: 0,
    envMapIntensity: 0.19,
    bumpMap: powder,
    bumpScale: 0.0065,
    transparent: false,
    depthWrite: true,
    alphaTest: 0.01,
  });
  const lightCount = forest?.warmPools.length ?? 0;
  if (lightCount) material.defines = { ...material.defines, FOREST_LIGHTS: lightCount };
  material.onBeforeCompile = function (shader) {
    // Match the distant navy air so the snow does not form a black horizon band.
    shader.uniforms.uDistantSnow = { value: new THREE.Color().setRGB(.033,.054,.081) };
    if (lightCount) {
      shader.uniforms.uForestPools = { value: forest.warmPools };
      shader.uniforms.uForestCover = forest.cloudCover;
    }
    addSnowPosition(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${snowHorizon}
        uniform vec3 uDistantSnow;
        #ifdef FOREST_LIGHTS
          uniform vec2 uForestPools[FOREST_LIGHTS];
          uniform float uForestCover;
        #endif
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float snowRadius=length(vSnowWorld.xz);
        vec2 plane=snowViewPlane(vSnowWorld.xz);
        float apron=smoothstep(.7,3.8,plane.y);
        float overhead=overheadView();
        float coverage=snowCoverage(snowRadius,apron,overhead);
        ${this.transparent ? 'if(coverage>=.999) discard;' : 'if(coverage<.999) discard;'}
        float airDepth=max(0.,-plane.y-.25)+max(0.,abs(plane.x)-2.1)*.36;
        float airVisibility=exp(-airDepth*.38);
        float foreground=max(1.-smoothstep(3.2,5.25,snowRadius),apron*.38)*airVisibility;
        diffuseColor.a*=coverage;
        // R stores relief, G is grain roughness, B is filtered frost coverage.
        vec3 crust=texture2D(bumpMap,vBumpMapUv).rgb;
        diffuseColor.rgb*=mix(vec3(.99),mix(vec3(.94,.963,.987),vec3(1.045,1.037,1.025),crust.b),foreground);
        float powderFootprint=max(length(dFdx(vSnowWorld.xz)),length(dFdy(vSnowWorld.xz)));
        float resolvedPowder=1.-smoothstep(.008,.035,powderFootprint);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // Fine frost is dry even where a few resolved crystal faces glint.
        roughnessFactor=clamp(roughnessFactor,.83,.98);
      `)
      .replace('#include <normal_fragment_maps>', `
        vec3 smoothSnowNormal=normal;
        vec3 snowSlopeNormal=inverseTransformDirection(normal,viewMatrix);
        #include <normal_fragment_maps>
        normal=normalize(mix(smoothSnowNormal,normal,foreground*resolvedPowder*.72));
      `)
      .replace('#include <opaque_fragment>', `
        // The snowbank has no finite visible edge or harsh horizon line.
        float distanceFade=smoothstep(3.8+overhead*2.,mix(7.1,12.,apron)+overhead*6.,snowRadius);
        vec2 poolPosition=(vSnowWorld.xz-vec2(-.35,-.26))/vec2(3.65,3.15);
        float lightPool=exp(-dot(poolPosition,poolPosition));
        // Reveal the wind-carved folds under cold, grazing light. Use the
        // smooth geometric normal, so the powder bump never turns into grit.
        vec3 sideLight=normalize(vec3(-.55,.50,-.67));
        float exposure=dot(normalize(snowSlopeNormal),sideLight)-sideLight.y;
        float litSlope=smoothstep(-.43,.46,exposure);
        vec3 slopeTint=mix(vec3(.69,.79,.93),vec3(1.14,1.15,1.16),litSlope);
        outgoingLight*=mix(vec3(1.),slopeTint,airVisibility);
        vec3 frostNormal=inverseTransformDirection(normal,viewMatrix);
        float facets=smoothstep(.19,.77,dot(frostNormal,sideLight))*crust.b;
        outgoingLight+=vec3(.035,.043,.050)*facets*litSlope*foreground;
        // Sparse, filtered crystal faces glint in the same cold key as the
        // bank. They have no time-driven twinkle and disappear below a pixel.
        vec3 halfRay=normalize(inverseTransformDirection(normalize(vViewPosition),viewMatrix)+sideLight);
        float crystalLight=pow(max(dot(frostNormal,halfRay),0.),12.);
        float crystalCoverage=smoothstep(.73,.91,crust.b);
        float crystalResolved=1.-smoothstep(.007,.022,max(length(dFdx(vSnowWorld)),length(dFdy(vSnowWorld))));
        outgoingLight+=vec3(.16,.19,.22)*crystalCoverage*crystalLight*crystalResolved*foreground;
        // A tall viewport sees much farther into the snow in front of the
        // camera. Carry the shaded surface to the bottom of that composition.
        // Carry a little sky fill through the entire foreground. Previously
        // the key fell to black before the outer apron caught the sky again.
        vec3 snowFill=mix(vec3(.018),vec3(.14,.17,.22),apron);
        vec3 litSnow=outgoingLight*(snowFill+lightPool*1.25);
        // Leave faint wind-shaped relief below the trees to connect their
        // feet to the clearing as the snow disappears into the blue distance.
        vec3 distantSnow=uDistantSnow*(.90+.24*litSlope);
        outgoingLight=mix(litSnow,distantSnow,distanceFade*(1.-apron));
        #ifdef FOREST_LIGHTS
          float warmBounce=0.;
          for(int i=0;i<FOREST_LIGHTS;i++) {
            vec2 d=(vSnowWorld.xz-uForestPools[i])/vec2(1.54,1.27);
            warmBounce+=exp(-dot(d,d));
          }
          outgoingLight+=vec3(.060,.024,.007)*warmBounce*(1.-.66*uForestCover);
        #endif
        // Ice crystals suspended over the distant field reduce both shadow
        // contrast and bright ridges before the surface meets the night air.
        // Air extinction is integrated by VolumetricSnowPass from scene depth.
        // Keep distance-dependent texture contrast here, not a second fog veil.
        #include <opaque_fragment>
      `);
  };
  material.customProgramCacheKey = function () { return 'winter-snow-360-'+this.transparent; };

  // The near surface writes solid depth for transmission, snow and mist. Only
  // the flattened perimeter blends into the sky, without stamping a translucent
  // polygon's depth over a more distant part of the field.
  const horizon = material.clone();
  horizon.transparent = true;
  horizon.depthWrite = false;
  horizon.onBeforeCompile = material.onBeforeCompile;
  horizon.customProgramCacheKey = material.customProgramCacheKey;
  const field = new THREE.Mesh(geometry, [material, horizon]);
  field.name = 'Flowing wind-sculpted snow';
  field.receiveShadow = true;
  // Draw the depth-writing field before airborne snow, haze and loose granules.
  field.renderOrder = -10;
  field.castShadow = false;
  group.add(field);

  // Small fallen granules cluster against the snowbank, rather than outlining
  // it with an even dotted ring. Their bottoms intersect the shared surface.
  const count = mobile ? 380 : 1000;
  // A surface-scale bump map is much larger than these tiny grains. Keeping
  // their material independent avoids inverted-looking, almost black slivers.
  const crystalMaterial = new THREE.MeshStandardMaterial({
    color: 0xe2e9ee, roughness: 0.95, metalness: 0, envMapIntensity: 0.16,
    transparent: true, depthWrite: false, alphaTest: 0.01,
  });
  crystalMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPowder;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 granulePosition=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          granulePosition=instanceMatrix*granulePosition;
        #endif
        vGroundPowder=(modelMatrix*granulePosition).xyz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPowder;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float granuleRadius=length(vGroundPowder.xz);
        diffuseColor.a*=1.-smoothstep(3.6,6.3,granuleRadius);
        diffuseColor.rgb*=.58+.42*exp(-dot(vGroundPowder.xz,vGroundPowder.xz)/16.);
      `);
  };
  crystalMaterial.customProgramCacheKey = () => 'soft-ground-powder-without-bump-v1';
  const crystals = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 6, 4),
    crystalMaterial,
    count,
  );
  crystals.name = 'Fine frost granules resting on the snow';
  const rng = random(5619), dummy = new THREE.Object3D();
  const grainTint = new THREE.Color();
  const surfaceNormal = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = i < count * 0.68
      ? 1.68 + Math.pow(rng(), 1.8) * 1.35
      : 2.2 + Math.pow(rng(), 1.6) * 3.5;
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    const size = 0.004 + Math.pow(rng(), 2.8) * 0.014;
    // Interpolate the rendered triangles. The analytic noise surface differs
    // slightly between vertices and otherwise cuts dark slivers into grains.
    const surfaceHeight = sampleRenderedSnow(geometry, segments, x, z, surfaceNormal);
    dummy.position.set(x, surfaceHeight, z).addScaledVector(surfaceNormal, size * .12);
    dummy.quaternion.setFromUnitVectors(up, surfaceNormal);
    dummy.rotateY(rng() * Math.PI * 2);
    dummy.scale.set(size * (0.8 + rng() * 0.7), size * 0.45, size);
    dummy.updateMatrix();
    crystals.setMatrixAt(i, dummy.matrix);
    crystals.setColorAt(i,grainTint.setScalar(.88 + rng() * .12));
  }
  crystals.instanceMatrix.needsUpdate = true;
  crystals.computeBoundingBox();
  crystals.computeBoundingSphere();
  group.add(crystals);
  return group;
}

function sampleRenderedSnow(geometry, segments, x, z, normal) {
  const position = geometry.attributes.position, normals = geometry.attributes.normal;
  const stride = segments + 1;
  // Both grid axes are ordered, including the less-dense outer apron.
  function cell(value, axis) {
    let low = 0, high = segments;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      const coordinate = axis === 0 ? position.getX(mid) : position.getZ(mid * stride);
      if (coordinate > value) high = mid; else low = mid;
    }
    return low;
  }
  const col = cell(x,0), row = cell(z,1);
  const a = row * stride + col, b = a + 1, c = a + stride, d = c + 1;
  const u = (x - position.getX(a)) / (position.getX(b) - position.getX(a));
  const v = (z - position.getZ(a)) / (position.getZ(c) - position.getZ(a));
  const corners = u + v <= 1 ? [a,b,c] : [d,c,b];
  const weights = u + v <= 1 ? [1-u-v,u,v] : [u+v-1,1-u,1-v];
  let height = 0;
  normal.set(0,0,0);
  for (let i = 0; i < 3; i++) {
    const index = corners[i], weight = weights[i];
    height += position.getY(index) * weight;
    normal.x += normals.getX(index) * weight;
    normal.y += normals.getY(index) * weight;
    normal.z += normals.getZ(index) * weight;
  }
  normal.normalize();
  return height;
}

function splitHorizon(geometry) {
  const p = geometry.attributes.position, indices = geometry.index.array;
  const near = [], far = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2];
    const x = (p.getX(a)+p.getX(b)+p.getX(c))/3, z = (p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
    (x*x+z*z < 3.45*3.45 ? near : far).push(a,b,c);
  }
  geometry.setIndex(near.concat(far));
  // Weight-one samples write depth at any heading. The outer ring also has a
  // translucent draw for the complementary pixels in the fading horizon.
  geometry.addGroup(0,near.length+far.length,0);
  geometry.addGroup(near.length,far.length,1);
}

function spread(value) {
  // Concentrate about 77% of each axis' samples in the visible snow around the
  // base. The outer, almost flat part needs few vertices as it fades to navy.
  const t = Math.abs(value), focus = 0.77, slope = 3.6 / focus;
  const x = t <= focus ? t * slope
    : 3.6 + (t - focus) * slope + (18.4 - slope * (1 - focus)) * Math.pow((t - focus) / (1 - focus), 3);
  return Math.sign(value) * x;
}

// Average the elevation angle of nearby banks in four opposite pairs. This
// approximates diffuse sky occlusion inside the folds on a fixed height field.
function bakeSnowOcclusion(geometry, segments, contacts) {
  const p = geometry.attributes.position, stride = segments + 1;
  const colors = new Float32Array(p.count * 3);
  const directions = [[-1,-1], [0,-1], [1,-1], [1,0], [1,1], [0,1], [-1,1], [-1,0]];
  // Their footprint in the sky hemisphere widens and softens with the
  // clearance of each fold or shoot. These props are fixed in world space.
  const footprints=contacts.map(({point,radius})=>{
    const gap=Math.max(0,point.y-winterGroundHeight(point.x,point.z));
    return {x:point.x,z:point.z,invRadius2:1/(radius*1.75+gap*.8)**2,
      strength:.52*radius/(radius+gap)};
  });
  for (let row = 0; row <= segments; row++) for (let col = 0; col <= segments; col++) {
    const i = row * stride + col, x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let cavity = 0;
    for (const [dx, dz] of directions) {
      let skyline = 0;
      for (const steps of [2, 7]) {
        const ix = THREE.MathUtils.clamp(col + dx * steps, 0, segments);
        const iz = THREE.MathUtils.clamp(row + dz * steps, 0, segments);
        const j = iz * stride + ix;
        const rise = p.getY(j) - y;
        if (rise > 0) skyline = Math.max(skyline, rise / Math.hypot(p.getX(j)-x, p.getZ(j)-z, rise));
      }
      cavity += skyline / directions.length;
    }
    // The lower moulding blocks fill light across a short, continuous falloff.
    const separation = Math.max(0, Math.hypot(x,z)-1.73);
    const contact = 1 - separation / Math.hypot(separation, .23);
    let setShadow=0;
    for(const f of footprints){
      const dx=x-f.x,dz=z-f.z;
      const weight=1-(dx*dx+dz*dz)*f.invRadius2;
      if(weight>0)setShadow=Math.max(setShadow,weight*weight*f.strength);
    }
    const occlusion = Math.min(.78, cavity * .66 + contact * .51 + setShadow);
    colors.set([1 - occlusion * .74, 1 - occlusion * .61, 1 - occlusion * .42], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// Small overlapping wind drifts are added into one surface, so their slopes
// blend continuously and never have the silhouettes of stacked snow spheres.
const drifts = [
  // Uneven piles touch the lower moulding, with one fuller spill at front left.
  [-1.28, 1.53, 0.65, 0.48, 0.300, -0.34],
  [0.35, 1.94, 0.76, 0.48, 0.280, 0.15],
  [1.65, 0.95, 0.64, 0.43, 0.230, -0.48],
  [-1.88, -0.62, 0.66, 0.48, 0.195, 0.21],
  [0.87, -1.89, 0.77, 0.46, 0.195, -0.18],
  // Ridges stay visible outside the base silhouette in the default wide shot.
  [-2.69, 0.62, 0.99, 0.56, 0.175, -0.27],
  [2.62, -0.04, 1.03, 0.59, 0.170, 0.32],
  [-2.06, -2.14, 1.17, 0.63, 0.155, -0.20],
  [1.97, -2.04, 1.19, 0.66, 0.150, 0.24],
  [-1.49, 2.35, 0.88, 0.49, 0.170, -0.24],
  [0.96, 2.67, 1.10, 0.54, 0.165, 0.12],
  [-3.74, 1.25, 1.18, 0.58, 0.135, -0.10],
  [3.76, 1.34, 1.39, 0.62, 0.140, 0.26],
].map(([cx, cz, sx, sz, amplitude, angle]) => ({
  cx, cz, inverseX: 1 / sx, inverseZ: 1 / sz, amplitude,
  cosine: Math.cos(angle), sine: Math.sin(angle),
}));

export function winterGroundHeight(x, z) {
  const radiusSquared = x * x + z * z;
  // Broad folds carry through the out-of-focus apron. Sample them on the
  // coarser outer grid, reserving the fine crust for the lit snowbank.
  const apron = THREE.MathUtils.smoothstep(radiusSquared, 2.7*2.7, 5.3*5.3);
  const frontDrift = apron > 0 ? apron * (
    (noise(x*.65 + z*.21, z*.71 - .32*x) - .5)*.48
    + (noise(x*1.36 + .13*z, z*1.67 + 7) - .5)*.095
  ) : 0;
  // Most falling snow is far from the bank; keep its collision samples cheap.
  if (radiusSquared >= 100) return -.105 + frontDrift;
  const radius = Math.sqrt(radiusSquared);
  const angle = Math.atan2(z, x);
  const outside = THREE.MathUtils.smoothstep(radius, 1.30, 1.66);
  const near = 1 - THREE.MathUtils.smoothstep(radius, 3.45, 5.40);
  let snow = 0;
  for (const drift of drifts) {
    const dx = x - drift.cx, dz = z - drift.cz;
    const u = (dx * drift.cosine + dz * drift.sine) * drift.inverseX;
    const v = (-dx * drift.sine + dz * drift.cosine) * drift.inverseZ;
    snow += Math.exp(-u * u - v * v) * drift.amplitude;
  }
  const edge = 1.85 + Math.sin(angle * 3 + 0.2) * 0.047 + Math.cos(angle * 5 - 0.7) * 0.024;
  const width = 0.345 + Math.sin(angle * 2 + 0.4) * 0.032;
  const packedHeight = 0.165 + Math.sin(angle * 3 + 0.5) * 0.024 + Math.cos(angle * 5 - 0.3) * 0.014;
  const contactBank = Math.exp(-Math.pow((radius - edge) / width, 2)) * packedHeight;
  // Wind curls round the pedestal: broad low ridges split into piles of
  // fresh powder. The same shapes feed collision and surface lighting.
  const curl = noise(x * .94 + 8.6,z * 1.51 - 2.1);
  const u = x * 1.52 + z * .57 + curl * 1.70;
  const v = z * 2.33 - x * .70 - curl * 2.4;
  const ridge = noise(u,v);
  const shoulder = noise(x * 4.3 + ridge * 2.1,z * 5.6 - 6.2);
  const rolling = (ridge - .47) * .146 + (shoulder - .48) * .047;
  const crust = (noise(x * 10.4 + shoulder, z * 11.8 - 7) - .47) * .019;
  const powder = (noise(x * 23.1 + 9, z * 22.7 - 4) - .5) * .003;
  // A compacted foundation fills the underside. The irregular shoulder above
  // it rises across parts of the front lip, showing the base pressed into snow.
  const foundation = (1 - THREE.MathUtils.smoothstep(radius, 1.35, 1.91)) * 0.160;
  return -.105 + frontDrift + foundation + (contactBank + snow + rolling + crust + powder) * outside * near;
}

function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const hash = (a,b) => {
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), ux),
    THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), ux), uy,
  );
}

function makePowderTexture() {
  const size = 512, rng = random(921);
  const data = new Uint8Array(size * size * 4);
  // Accumulate overlapping, irregular crystal clusters into a toroidal tile.
  // Wrap each splat across tile seams so filtering cannot reveal the repeat.
  const frost = new Float32Array(size * size);
  for (let i = 0; i < 27000; i++) {
    const cx = Math.floor(rng()*size), cy = Math.floor(rng()*size);
    const radius = 1.1 + rng() ** 3 * 5.2, extent = Math.ceil(radius);
    const amplitude = .19 + .72 * rng();
    for (let dy = -extent; dy <= extent; dy++) for (let dx = -extent; dx <= extent; dx++) {
      const profile = 1 - (dx*dx+dy*dy)/(radius*radius);
      if (profile <= 0) continue;
      const index = ((cy + dy + size) % size) * size + (cx + dx + size) % size;
      frost[index] = Math.max(frost[index], amplitude * profile);
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = (y * size + x) * 4;
      const clump = frost[p / 4], ice = rng();
      data[p] = 255 * (.16 + clump * .74 + ice * .035);
      data[p + 1] = 255 * (.98 - clump * .15 - ice * .02);
      data[p + 2] = 255 * (.28 + clump * .60 + ice * .09);
      data[p + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

