/** Small DOM layer: element builder, one delegated listener per event type, focus helpers. Data only ever enters through text nodes and attributes. */
export type Kid = Node | string | number | null | undefined | false | Kid[];
export type Attrs = Record<string, unknown> & {
  /** action name, handled by Actions.on */ a?: string; /** payload handed to the action */ p?: unknown;
};

const payload = new WeakMap<Element, unknown>();
/** what the control under `e` would hand over, if its action is `a` */
export function payloadAt<T>(e: EventTarget | null, a: string): T | undefined { const b = (e as Element | null)?.closest?.(`[data-a="${a}"]`); return b ? (payload.get(b) as T) : undefined; }

function put(e: Element, kids: Kid[]) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) put(e, k); else e.append(k instanceof Node ? k : String(k));
  }
}
/** h('button', { class: 'x', a: 'play', p: data, 'aria-label': 'Play' }, icon('play'), 'Play'). A string as second argument is the class. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | string | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (tag === 'button') (e as HTMLButtonElement).type = 'button';
  if (typeof attrs === 'string') e.className = attrs;
  else if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || (v === false && !k.startsWith('aria-'))) continue;
    if (k === 'a') e.dataset.a = String(v);
    else if (k === 'p') payload.set(e, v);
    else if (k === 'style') e.style.cssText = String(v);
    else e.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : String(v));
  }
  put(e, kids); return e;
}
export function fillEl(e: Element, ...kids: Kid[]) { e.replaceChildren(); put(e, kids); }
/** writes only when the text changed: no layout work for the 10 Hz updates */
export function setText(e: Element, s: string) { if (e.textContent !== s) e.textContent = s; }
export function setAttr(e: Element, k: string, v: string | null) { if (v === null) e.removeAttribute(k); else if (e.getAttribute(k) !== v) e.setAttribute(k, v); }

/** Parses CONSTANT markup written in this repository (icons, illustration). Never call it with data. */
export function constantSvg(markup: string): SVGSVGElement { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild as SVGSVGElement; }

export type ActionFn = (p: never, el: HTMLElement, ev: Event) => void;
/** Click delegation: every control carries data-a="name"; the payload object travels in a WeakMap. */
export class Actions {
  private readonly m = new Map<string, ActionFn>(); private readonly off = new AbortController();
  constructor(root: HTMLElement) {
    root.addEventListener('click', (ev) => {
      const el = (ev.target as Element).closest<HTMLElement>('[data-a]'); if (!el || !root.contains(el) || el.getAttribute('aria-disabled') === 'true') return;
      this.m.get(el.dataset.a!)?.(payload.get(el) as never, el, ev);
    }, { signal: this.off.signal });
  }
  on<T = undefined>(name: string, f: (p: T, el: HTMLElement, ev: Event) => void) { this.m.set(name, f as unknown as ActionFn); return this; }
  dispose() { this.off.abort(); this.m.clear(); }
}

const FOCUSABLE = 'button:not([disabled]),a[href],input,select,summary,[tabindex="0"]';
export const focusables = (e: Element) => [...e.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x.getClientRects().length > 0);
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function debounce<A extends unknown[]>(ms: number, f: (...a: A) => void) { let t = 0; const g = (...a: A) => { clearTimeout(t); t = window.setTimeout(() => f(...a), ms); }; g.cancel = () => clearTimeout(t); return g; }
export const store = {
  get(k: string): string | null { try { return localStorage.getItem(`t3d.${k}`); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(`t3d.${k}`, v); } catch { /* private mode: the choice lasts for this visit only */ } },
};
