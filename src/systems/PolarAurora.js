export const polarAuroraGLSL = /* glsl */ `
  float auroraHash(float cell) {
    cell = fract(cell * .1031);
    cell *= cell + 33.33;
    return fract((cell + cell) * cell);
  }

  float auroraNoise(float x) {
    float cell = floor(x), f = fract(x);
    return mix(auroraHash(cell), auroraHash(cell + 1.), f * f * (3. - 2. * f));
  }

  float auroraBell(float x) { return exp(-x * x); }

  // Light follows the folds of a thin vertical sheet, extending along the
  // field lines. A ray grazing a pleat sees more emitting gas than one
  // striking it head-on, so the brighter folds emerge from the geometry.
  vec3 auroraCurtain(vec3 ray, float time, int steps, float secondary) {
    if (ray.z > -.48 || ray.y < .023 || ray.y > .69) return vec3(0.);
    float flow = time * .12 + secondary * 37.;
    float bearing = ray.x / -ray.z;
    // A short active sector of the northern arc, with its inner folds in view
    // on narrow screens. The other sector is visible from the rear of the set.
    float east = (.83 * auroraBell((bearing - .296) / .227)
                + .41 * auroraBell((bearing - .120) / .106))
               * smoothstep(-.019, .102, bearing);
    float arc = mix(east, .32 * auroraBell((bearing - .17) / .29), secondary);
    if (arc < .006) return vec3(0.);
    float baseAltitude = .108
                       + .044 * auroraBell((bearing - .107) / .104)
                       - .017 * auroraBell((bearing - .355) / .135)
                       + .026 * auroraBell((bearing - .58) / .15);
    baseAltitude = mix(baseAltitude,
                       .103 + .021 * sin(bearing * 6.), secondary);
    float nearT = 31. / -ray.z, farT = 69. / -ray.z;
    float delta = (farT - nearT) / float(steps);
    float sampleFootprint = delta * (abs(ray.z) + .53 * abs(ray.x));
    vec3 radiance = vec3(0.);
    for (int i = 0; i < 32; ++i) {
      if (i >= steps) break;
      vec3 p = ray * (nearT + (float(i) + .5) * delta);
      float x = p.x + flow;
      // Shear and bow the vertical field lines differently along the sheet.
      float lift = p.y - 6.;
      float lean = lift * (.20 + .14 * sin(x * .151 + .8))
                 + .014 * lift * lift;
      float foldedX = x + lean;
      float fold = 8. * sin(foldedX * .103 + .61)
                 + 5.5 * sin(foldedX * .222 - .53 + time * .054)
                 + 2.2 * sin(foldedX * .364 + 1.9);
      float distanceToSheet = abs(p.z + 52. + fold);
      if (distanceToSheet > 4.5) continue;

      float scallop = auroraNoise(x * .21 + 8.);
      float lowerEdge = -p.z * baseAltitude
                      + .38 * sin(x * .155 + .72) + 1.65 * (scallop - .5)
                      + .19 * sin(x * .46 + time * .06);
      float height = p.y - lowerEdge;
      if (height < -2.1) continue;
      float pleat = auroraNoise(x * .235 + 27.);
      float gaps = smoothstep(.21, .73, auroraNoise(x * .34 + 31.));
      float fibre = auroraNoise(foldedX * 1.48 + 14.);
      float shaft = mix(.20, 1., gaps) * mix(.36, 1.13, fibre * fibre);
      float span = 2.7 + 4.2 * pleat + 1.7 * auroraNoise(x * .41 + 3.);
      float vertical = height / span;
      float lowerFeather = smoothstep(-2.0, .78 + .70 * scallop, height);
      float upperFeather = 1. - smoothstep(.15, 1.16, vertical);
      float skirt = lowerFeather * upperFeather;
      // Preserve the sheet's integrated energy as lower-quality rays increase
      // the distance between samples. This avoids bands as a fold drifts.
      float sheetWidth = 1.00 + .25 * pleat;
      float filteredWidth = sqrt(sheetWidth * sheetWidth
                                 + .22 * sampleFootprint * sampleFootprint);
      float sheet = auroraBell(distanceToSheet / filteredWidth) * sheetWidth / filteredWidth;
      float crest = auroraBell((height - .65) / (1.05 + .62 * pleat));
      vec3 silverGreen = vec3(.095, .253, .197);
      vec3 iceBlue = vec3(.072, .157, .225);
      vec3 lavender = vec3(.140, .112, .211);
      vec3 colour = mix(silverGreen, iceBlue, smoothstep(.10, .73, vertical));
      colour = mix(colour, lavender, .43 * pleat * smoothstep(.47, .91, vertical));
      vec3 emission = colour * (skirt * shaft + crest * mix(.10, .38, gaps))
                    + iceBlue * (.11 * skirt);
      radiance += emission * (sheet * arc * delta * .68);
    }
    return radiance;
  }

  vec3 polarAurora(vec3 ray, float time, int steps) {
    float horizon = smoothstep(.022, .062, ray.y);
    if (horizon <= .001) return vec3(0.);
    steps = clamp(steps, 1, 32);
    vec3 light = auroraCurtain(ray, time, steps, 0.);
    // A quieter high-latitude arc on the far side of the set.
    vec3 side = vec3(-.64 * ray.x - .768375 * ray.z, ray.y,
                     .768375 * ray.x - .64 * ray.z);
    light += auroraCurtain(side, time * .83, steps, 1.);
    return light * horizon / (1. + 1.30 * max(light.g, light.b));
  }
`;
