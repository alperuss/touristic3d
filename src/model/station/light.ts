/** Light below ground: even and bright like under long ceiling lamps, a little from above so that people and trains stand on their shadows. The same at every hour. */
import { G, type Env } from '../../core/env';

/** darkness in the street above, for the daylight at the top of the stairs */
export const street = { night: 0 };
let on = false;
/** call before `env.update`; the light of the street comes back with the first call with `now` = false. Night factor 0.3: lamps of the trains are on, the cabins are not brighter than the hall */
export function lightUnderground(env: Env, now: boolean) {
  if (!now) { if (on) { on = false; env.setHour(env.hour); } return; }
  on = true; street.night = env.night; const l = Math.hypot(0.14, 1, 0.2); G.gSunDir.set([0.14 / l, 1 / l, 0.2 / l]); G.gEnv[1] = 0.3; env.exposure = 1;
  env.sun.color.setRGB(1, 0.97, 0.92); env.sun.intensity = 0.85; env.hemi.color.setRGB(1, 0.985, 0.96); env.hemi.groundColor.setRGB(1, 0.99, 0.98); env.hemi.intensity = 2.25;
}
