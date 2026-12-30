/** The one panel of the app: a column on the left on wide screens, a bottom sheet with three heights on phones. */
import { h, reducedMotion } from './dom';
import type { Ctx } from './ctx';

export type Snap = 'low' | 'half' | 'full';
const PHONE = '(max-width: 719px)';
export const isPhone = () => matchMedia(PHONE).matches;

export class Panel {
  readonly el: HTMLElement; readonly head = h('div', 'p-head'); readonly body = h('div', { class: 'p-body', tabindex: -1 }); readonly foot = h('div', 'p-foot');
  private readonly grip: HTMLElement; private snap: Snap = 'half'; private drag: { y: number; h: number; id: number; moved: boolean } | null = null; private lowH = 0;
  constructor(private readonly c: Ctx) {
    this.grip = h('button', { class: 'grip', a: 'grip', 'aria-label': c.i.t('panelMore') }, h('i'));
    this.el = h('aside', 'panel', this.grip, this.head, this.body, this.foot);
    c.on.on('grip', () => { if (!this.drag?.moved) this.to(this.snap === 'full' ? 'half' : this.snap === 'half' ? 'full' : 'half'); });
    const start = (e: PointerEvent) => { if (!isPhone() || (e.target as Element).closest('input,.swap,.chips,.picks,.reel')) return; this.drag = { y: e.clientY, h: this.el.offsetHeight, id: e.pointerId, moved: false }; };
    for (const x of [this.grip, this.head]) x.addEventListener('pointerdown', start);
    const move = (e: PointerEvent) => { const d = this.drag; if (!d || e.pointerId !== d.id) return; const dy = e.clientY - d.y; if (!d.moved && Math.abs(dy) < 6) return; if (!d.moved) { d.moved = true; this.el.classList.add('dragging'); } e.preventDefault(); this.el.style.height = `${Math.max(90, Math.min(this.max(), d.h - dy))}px`; };
    const end = (e: PointerEvent) => {
      const d = this.drag; if (!d || e.pointerId !== d.id) return; this.el.classList.remove('dragging'); if (d.moved) { const now = this.el.offsetHeight, v = d.h - now, near = (['low', 'half', 'full'] as Snap[]).map((s) => [s, Math.abs(this.height(s) - now + v * 0.35)] as const).sort((a, b) => a[1] - b[1])[0][0]; this.to(near); }
      setTimeout(() => { this.drag = null; }, 0);
    };
    window.addEventListener('pointermove', move, { passive: false, signal: this.off.signal }); window.addEventListener('pointerup', end, { signal: this.off.signal }); window.addEventListener('pointercancel', end, { signal: this.off.signal });
  }
  private readonly off = new AbortController();
  dispose() { this.off.abort(); }
  private room() { return this.c.root.clientHeight; }
  private max() { return this.room() - 72; }
  private height(s: Snap) { return s === 'full' ? this.max() : s === 'half' ? Math.min(this.max(), Math.max(340, Math.round(this.room() * 0.5))) : Math.max(96, this.lowH); }
  /** height of the lowest position: normally the grip and the head, so the essential controls stay in reach */
  setLow(px: number) { this.lowH = px; if (this.snap === 'low') this.apply(); }
  get at() { return this.snap; }
  to(s: Snap) { this.snap = s; this.el.dataset.snap = s; this.apply(); }
  apply() {
    if (!isPhone()) { this.el.style.height = ''; return; }
    if (reducedMotion()) this.el.classList.add('still'); this.el.style.height = `${this.height(this.snap)}px`; this.c.layout();
  }
  relabel() { this.grip.setAttribute('aria-label', this.c.i.t('panelMore')); }
}
