/** What a friend who knows the city would say right now. Pure function of the journey frame, so it also works while scrubbing. */
import { MODE_VEHICLE, Walk, type Leg, type Mode, type PlaceCat } from '../contracts';
import { driveLeft } from '../core/region';
import type { Playback } from './api';
import { MODE_KEY, legEnd, localName, type Ctx } from './ctx';
import type { Params, TextKey } from './i18n';
import type { IconName } from './icons';

export interface Tip { key: TextKey; icon: IconName; params?: Params; /** text in the local language of the place, to be shown to somebody */ }
/** Where people stand on the left on escalators. */
const STAND_LEFT = new Set(['JP', 'AU', 'NZ', 'SG']);
const GATED: Mode[] = ['metro', 'rail', 'funicular', 'monorail', 'ferry'];

/** kind of pavement at metre s of a walking leg */
function kindAt(l: Leg, s: number): Walk | -1 {
  const p = l.path, k = l.kinds; if (!p || !k) return -1; let d = 0;
  for (let i = 0; i < k.length; i++) { d += Math.hypot(p[i * 3 + 3] - p[i * 3], p[i * 3 + 4] - p[i * 3 + 1], p[i * 3 + 5] - p[i * 3 + 2]); if (d >= s) return k[i]; }
  return k[k.length - 1] ?? -1;
}

export function tipFor(c: Ctx, p: Playback): Tip | null {
  const f = p.frame, legs = p.route.legs, l = legs[f.leg], next = legs[f.leg + 1], country = c.s.area?.country ?? '', left = driveLeft(country), mode = l?.mode; if (!l) return null;
  const m = (x: Mode) => { const t = c.i.t(MODE_KEY[x]); return c.i.lang === 'de' ? t : t[0].toLocaleLowerCase(c.i.locale) + t.slice(1); }; /* inside a sentence */
  switch (f.phase) {
    case 'crossing': return kindAt(l, (f.legS ?? 0) + 1.5) === Walk.Signal ? { key: 'tipSignal', icon: 'eye' } : { key: left ? 'tipLookRight' : 'tipLookLeft', icon: 'eye' };
    case 'walk': case 'stairs':
      if (next?.kind === 'ride' && next.mode !== 'taxi' && f.remain < 130 && f.remain > 4) return GATED.includes(next.mode!) ? { key: 'tipPayRail', icon: 'card' } : { key: 'tipPayRide', icon: 'card' };
      return null;
    case 'gate': return { key: 'tipGateKeep', icon: 'card' };
    case 'descend': return { key: STAND_LEFT.has(country) ? 'tipEscLeft' : 'tipEscRight', icon: 'stairsDown' };
    case 'ascend': return { key: 'tipExitSigns', icon: 'alight' };
    case 'wait': {
      if (mode === 'taxi') { const to = c.s.to, n = to?.kind === 'place' ? localName(c, to.place) || to.place.name : l.to.name; return n ? { key: 'tipTaxiShow', icon: 'taxi', params: { n } } : null; }
      const eta = p.eta ?? l.t0 + (l.wait ?? 60) - p.t;
      if (mode === 'bus' || mode === 'trolleybus') return eta < 35 ? { key: 'tipWave', icon: 'hand' } : { key: left ? 'tipSideLeft' : 'tipSideRight', icon: mode, params: { m: m(mode) } };
      return { key: 'tipLetOut', icon: 'alight' };
    }
    case 'board': return mode === 'bus' || mode === 'trolleybus' ? { key: 'tipFrontDoor', icon: 'card' } : mode === 'taxi' ? { key: 'tipTaxiMeter', icon: 'taxi' } : { key: 'tipLetOut', icon: 'alight' };
    case 'ride': case 'dwell': {
      if (mode === 'taxi') return p.t - l.t0 - (l.wait ?? 0) < 60 ? { key: 'tipTaxiMeter', icon: 'taxi' } : null;
      if (f.remain <= 1) return MODE_VEHICLE[mode!] === 'bus' ? (f.vehicle?.braking ? { key: 'tipRearDoor', icon: 'alight' } : { key: 'tipPress', icon: 'button' }) : { key: 'tipDoorSide', icon: 'alight' };
      if (mode === 'ferry') return { key: 'tipFerry', icon: 'viewpoint' }; if (mode === 'funicular') return { key: 'tipFunicular', icon: 'viewpoint' };
      const total = (l.toIdx ?? 0) - (l.fromIdx ?? 0); if (total && f.remain >= total) return { key: 'tipHold', icon: 'rail_hold' };
      return p.route.tags.includes('scenic') && !f.underground ? { key: 'tipWindow', icon: 'viewpoint' } : null;
    }
    case 'alight': return MODE_VEHICLE[mode ?? 'bus'] === 'bus' ? { key: 'tipRearDoor', icon: 'alight' } : null;
    case 'arrive': { const cat: PlaceCat | undefined = c.s.to?.kind === 'place' ? c.s.to.place.cat : undefined; return cat === 'mosque' ? { key: 'tipMosque', icon: 'mosque' } : cat === 'church' || cat === 'temple' ? { key: 'tipWorship', icon: cat } : null; }
    default: return null;
  }
}
export { legEnd };
