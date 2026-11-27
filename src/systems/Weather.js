const presets = {
  light: { snow: .15, wind: 0, gust: 0, fallSpeed: 1, fogDensity: 1, groundDensity: 1, cloudCover: 0 },
  heavy: { snow: .54, wind: .24, gust: .16, fallSpeed: 1.38, fogDensity: 1.54, groundDensity: 1.38, cloudCover: .25 },
  blizzard: { snow: 1, wind: 2.55, gust: .92, fallSpeed: 2.6, fogDensity: 2.55, groundDensity: 2.15, cloudCover: .80 },
};
const fields = Object.keys(presets.light);
const motionFields = new Set(['wind', 'gust', 'fallSpeed']);

export function createWeather(motion) {
  const current = { ...presets.light };
  let mode = 'light';
  return {
    get mode() { return mode; },
    select(next) {
      if (Object.hasOwn(presets, next)) mode = next;
    },
    update(dt) {
      const blend = 1 - Math.exp(-dt * 2.25);
      const target = presets[mode];
      for (const key of fields) {
        const base = presets.light[key];
        const scale = motion.matches && motionFields.has(key) ? .45 : 1;
        const value = base + (target[key] - base) * scale;
        const difference = value - current[key];
        current[key] = Math.abs(difference) < .0001 ? value : current[key] + difference * blend;
      }
      return current;
    },
  };
}
