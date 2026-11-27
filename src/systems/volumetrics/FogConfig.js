// All distances use the scene's world units. Change these without rebuilding
// geometry. URL ?fog=high|medium|low selects a fixed preset for comparisons.
export const FOG_QUALITY = Object.freeze({
  high: { scale: .5, maxEdge: 900, steps: 56, lightSteps: 3 },
  medium: { scale: .4, maxEdge: 640, steps: 40, lightSteps: 2 },
  low: { scale: .25, maxEdge: 400, steps: 40, lightSteps: 0 },
});

export const FOG_DEFAULTS = Object.freeze({
  density: .72, groundDensity: .55, scattering: 1,
  anisotropy: .34, windSpeed: 1, warp: .85, groundHeight: .42,
  maxDistance: 38,
  boundsMin: [-10, -.7, -13], boundsMax: [10, 7, 5],
  // Spatial dither + bilateral reconstruction is the stable default. Optional
  // temporal jitter has no history buffer, so camera motion cannot leave trails.
  temporalDither: false,
});
