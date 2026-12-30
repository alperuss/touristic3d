/** What kind of device this is, as far as a page may know. Works in workers and tests as well (everything is optional there). */
import { strikes } from './gpu';

const nav = (globalThis.navigator ?? {}) as { hardwareConcurrency?: number; deviceMemory?: number; maxTouchPoints?: number };
const coarse = (() => { try { return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
const side = typeof screen === 'undefined' ? 1080 : Math.min(screen.width, screen.height);
export interface Device { touch: boolean; phone: boolean; cores: number; /** GB; browsers without a number (all of Apple's) count as 4 on touch screens */ memory: number; /** few workers, small caches: the page of a phone is killed at about a gigabyte */ lean: boolean; /** the graphics card gave up in this visit (app/gpu.ts): 1 = small, 2 = as small as it gets */ shaky: number }
export function judge(touch: boolean, side: number, cores?: number, memory?: number): Device {
  const m = memory ?? (touch ? 4 : 8), c = cores || 4, phone = touch && side < 600; return { touch, phone, cores: c, memory: m, lean: phone || m <= 4, shaky: 0 };
}
export const device = judge(coarse, side, nav.hardwareConcurrency, nav.deviceMemory); device.shaky = strikes();
