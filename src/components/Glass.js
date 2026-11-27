import * as THREE from 'three';

export function createGlass() {
  const group=new THREE.Group(); group.name='Handblown glass';
  // Transmission already samples the scene behind the glass. Use full pixel
  // coverage so the refracted image replaces the direct view instead of
  // blending two displaced copies of the miniature. Keep the optical wall
  // thin and leave depth available for the snow particles drawn afterwards.
  const material=new THREE.MeshPhysicalMaterial({
    color:0xffffff,metalness:0,roughness:.014,transmission:1,
    thickness:.022,ior:1.51,specularIntensity:.32,
    clearcoat:0,envMapIntensity:1.08,
    attenuationColor:0xffffff,attenuationDistance:Infinity,
    side:THREE.FrontSide,depthWrite:false,
  });
  // The transmission capture is already antialiased. The default bicubic
  // filter softens thin window frames and fence slats even at the base mip.
  const clearTransmission = THREE.ShaderChunk.transmission_pars_fragment.replace(
    'return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );',
    'return textureLod( transmissionSamplerMap, fragCoord, lod );',
  );
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <transmission_pars_fragment>', clearTransmission,
    );
  };
  const geometry=new THREE.SphereGeometry(2.12,112,80,0,Math.PI*2,0,Math.acos((.69-2.15)/2.12));
  const sphere=new THREE.Mesh(geometry,material);
  sphere.position.y=2.15;sphere.renderOrder=4;group.add(sphere);

  // Broken grazing reflections on the actual spherical surface, rather than
  // a uniform luminous outline. The middle of the glass remains fully clear.
  const glintMaterial=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.FrontSide,
    blending:THREE.AdditiveBlending,premultipliedAlpha:true,
    vertexShader:`
      varying vec3 vGlassNormal;
      varying vec3 vGlassPosition;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vGlassPosition=world.xyz;
        vGlassNormal=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader:`
      varying vec3 vGlassNormal;
      varying vec3 vGlassPosition;
      // The narrow second reflection from a thin glass wall is most visible
      // when it crosses the side lights. Its position follows the view ray.
      float reflectedPanel(vec3 ray,vec3 centre,vec2 extent){
        vec3 axis=normalize(centre);
        vec3 across=normalize(cross(axis,vec3(0.,1.,0.)));
        vec3 along=cross(across,axis);
        float forward=dot(ray,axis);
        vec2 q=abs(vec2(dot(ray,across),dot(ray,along)))/max(.01,forward);
        vec2 mask=1.-smoothstep(extent*.59,extent*1.24,q);
        return mask.x*mask.y*step(.01,forward);
      }
      float arc(vec2 normal, vec2 direction, float exponent){
        return pow(max(dot(normal,normalize(direction)),0.),exponent);
      }
      float band(float incidence,float centre,float width){
        float d=(incidence-centre)/width;
        return exp(-d*d);
      }
      // Sample the leaded window by reflected direction. Its reflection moves
      // with the eye and curves on the sphere; the dividers follow that curve.
      float windowReflection(vec3 ray){
        vec3 axis=normalize(vec3(.76,.91,-.13));
        vec3 across=normalize(cross(vec3(0.,1.,0.),axis));
        vec3 up=cross(axis,across);
        float forward=dot(ray,axis);
        vec2 uv=vec2(dot(ray,across),dot(ray,up))
          /(max(forward,.001)*vec2(.53,.33))+.5;
        vec2 border=min(uv,1.-uv);
        vec2 aperture=smoothstep(vec2(-.02),vec2(.16,.19),border);
        vec2 panes=fract(uv*vec2(3.,2.));
        vec2 bars=smoothstep(vec2(.012),vec2(.072),min(panes,1.-panes));
        return aperture.x*aperture.y*mix(.42,1.,bars.x*bars.y)
          *mix(.77,1.2,clamp(uv.y,0.,1.))*step(.001,forward);
      }
      void main(){
        vec3 n=normalize(vGlassNormal);
        vec3 view=normalize(cameraPosition-vGlassPosition);
        float facing=clamp(dot(n,view),0.,1.);
        // The studio lights occupy the XY meridian. Their grazing arcs
        // taper away at its poles, including in a side or overhead view.
        vec2 azimuth=n.xy/max(length(n.xy),.5);
        float crown=arc(azimuth,vec2(-.26,1.),13.);
        float key=arc(azimuth,vec2(-.86,.54),11.);
        float edgeLight=arc(azimuth,vec2(.86,.50),14.);
        float snow=arc(azimuth,vec2(.88,-.50),12.)
          +.73*arc(azimuth,vec2(-.86,-.52),17.);
        float bronze=arc(azimuth,vec2(-.92,-.37),27.)
          +.38*arc(azimuth,vec2(.71,-.70),32.);
        // At grazing incidence the front and inner wall resolve separately.
        // The snow reflection fans out as the cut foot approaches the base.
        float fresnel=pow(1.-facing,5.);
        float outer=band(facing,.068,.082);
        float inside=band(facing,.20+.028*n.y,.046);
        float slope=band(facing,.305+.045*n.x,.077);
        float silver=(.042+.97*crown+1.26*key+.72*edgeLight+1.0*snow)*outer
          +(.25*crown+.13*edgeLight+.41*snow)*inside
          +(.066*crown+.12*snow)*slope;
        float amber=bronze*(.36*inside+.43*band(facing,.29,.055)+.11*slope);
        vec3 ray=reflect(-view,n);
        float keyPanel=reflectedPanel(ray,vec3(-3.7,4.8,-4.3),vec2(.092,.34));
        float rightPanel=reflectedPanel(ray,vec3(4.,2.,-3.),vec2(.050,.38));
        float pane=windowReflection(ray)*.13;
        vec3 radiance=vec3(.75,1.03,1.48)*silver
          +vec3(1.10,.57,.24)*amber
          +vec3(.82,1.04,1.35)*(.30*keyPanel+.18*rightPanel)*pow(1.-facing,1.15)
          +vec3(.55,.82,1.2)*pane + vec3(.022,.032,.048)*fresnel;
        // The overlay adds reflected radiance but contributes no coverage.
        gl_FragColor=vec4(radiance,0.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const glints=new THREE.Mesh(geometry,glintMaterial);
  glints.name='Narrow grazing glass reflections';
  glints.position.y=2.15;glints.scale.setScalar(1.0006);glints.renderOrder=6;
  group.add(glints);
  // The cut glass foot has real thickness, visible at grazing angles.
  const lip=new THREE.Mesh(new THREE.TorusGeometry(1.537,.023,12,112),material);lip.rotation.x=Math.PI/2;lip.position.y=.70;group.add(lip);
  return group;
}
