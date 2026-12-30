/**
 * Older web engines (Martin, 2026-12-29: "For this tv it giving issue": a TV stick with Chrome 108). The styles are written for Chrome 111 and later.
 * On an engine that lacks something, this file reads each style file again and writes it in older words, with the same look. A recent engine never runs
 * any of it. Tested down to Chrome 94 (`scripts/check-old.mjs`); index.html says "too old" below that.
 *
 * - color-mix (111): the red, green and blue of every colour kept in a variable stand beside it (`--c` gives `--c-r --c-g --c-b`), and the mix is a sum.
 * - dvh, svh (108): vh.
 * - cqw, cqh (105): `--cqw`, `--cqh`, measured on the containers.
 * - :has() (105): an attribute put on the elements that have it, looked at again after each change of the page.
 * - translate:, scale:, rotate: (104): transform.
 */
const can = (name: string, value: string) => !!globalThis.CSS?.supports?.(name, value);
export interface Needs {
  mix: boolean;
  dvh: boolean;
  cq: boolean;
  has: boolean;
  move: boolean;
}
const missing = (): Needs => ({
  mix: !can('color', 'color-mix(in srgb, red, blue)'),
  dvh: !can('height', '1dvh'),
  cq: !can('height', '1cqh'),
  has: !globalThis.CSS?.supports?.('selector(:has(a))'),
  move: !can('translate', '1px'),
});

/* ---- colours ---- */
const NAMES: Record<string, number[]> = { white: [255, 255, 255], black: [0, 0, 0] };
/** a plain colour as red, green, blue; null for anything else */
export function rgbOf(value: string): number[] | null {
  const v = value.trim().toLowerCase();
  if (NAMES[v]) return NAMES[v];
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v)?.[1];
  if (hex) return (hex.length === 3 ? [...hex].map((x) => x + x) : hex.match(/../g)!).map((x) => parseInt(x, 16));
  const n = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/.exec(v);
  return n ? n.slice(1, 4).map(Number) : null;
}
const RGB = ['r', 'g', 'b'];
/** what stands beside a variable that holds a colour (or another variable) */
export function channels(name: string, value: string): [string, string][] {
  const other = /^\s*var\((--[\w-]+)\)\s*$/.exec(value)?.[1];
  if (other) return RGB.map((k) => [`${name}-${k}`, `var(${other}-${k})`]);
  return rgbOf(value)?.map((n, i) => [`${name}-${RGB[i]}`, String(n)]) ?? [];
}
/** the end of the bracket that opens at `from` */
function close(s: string, from: number) {
  let deep = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '(') deep++;
    else if (s[i] === ')' && !--deep) return i;
  }
  return -1;
}
function commas(s: string) {
  const out = [''];
  let deep = 0;
  for (const c of s) {
    if (c === '(') deep++;
    if (c === ')') deep--;
    if (c === ',' && !deep) out.push('');
    else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim());
}
function part(text: string): { of: string[] | null; share?: number } {
  const p = /\s+([\d.]+)%$|^([\d.]+)%\s+/.exec(text);
  const colour = p ? text.replace(p[0], '').trim() : text;
  const share = p ? Number(p[1] ?? p[2]) / 100 : undefined;
  if (colour === 'transparent') return { of: null, share };
  const v = /^var\((--[\w-]+)(?:\s*,\s*(.+))?\)$/.exec(colour);
  if (!v) return { of: rgbOf(colour)?.map(String) ?? ['0', '0', '0'], share };
  const or = v[2] ? rgbOf(v[2]) : null;
  return { of: RGB.map((k, i) => `var(${v[1]}-${k}${or ? ',' + or[i] : ''})`), share };
}
const short = (n: number) => String(+n.toFixed(4));
/** color-mix(in srgb, a 30%, b) as rgb(…): a sum for each of red, green and blue */
export function mixes(css: string): string {
  for (let at = css.indexOf('color-mix('); at >= 0; at = css.indexOf('color-mix(', at + 1)) {
    const end = close(css, at + 9);
    const [, one, two] = commas(css.slice(at + 10, end));
    const a = part(one!), b = part(two!);
    const s = a.share ?? (b.share === undefined ? 0.5 : 1 - b.share);
    const mix = !b.of ? `rgba(${a.of!.join(',')},${short(s)})` : !a.of ? `rgba(${b.of.join(',')},${short(1 - s)})` : `rgb(${a.of.map((x, i) => `calc(${x}*${short(s)} + ${b.of![i]}*${short(1 - s)})`).join(',')})`;
    css = css.slice(0, at) + mix + css.slice(end + 1);
  }
  return css;
}

/* ---- :has() ---- */
/** elements that match `who` and have `what` inside get the attribute `mark` */
export interface Mark {
  mark: string;
  who: string;
  what: string;
}
const marks = new Map<string, Mark>();
export function hases(css: string, found = marks): string {
  for (let at = css.indexOf(':has('); at >= 0; at = css.indexOf(':has(', at + 1)) {
    const end = close(css, at + 4);
    const what = css.slice(at + 5, end).trim();
    // the element that has it: what stands before, back to the last space, comma, > or rule
    const before = css.slice(0, at).replace(/:not\($/, '');
    let from = before.length, deep = 0;
    for (; from > 0; from--) {
      const c = before[from - 1]!;
      if (c === ')') deep++;
      else if (c === '(' && !deep) break;
      else if (c === '(') deep--;
      else if (!deep && /[\s,>+~{}/;]/.test(c)) break;
    }
    const who = before.slice(from) || '*';
    const key = who + '|' + what;
    if (!found.has(key)) found.set(key, { mark: 'has-' + (found.size + 1), who, what: ':scope ' + what });
    css = css.slice(0, at) + `[${found.get(key)!.mark}]` + css.slice(end + 1);
  }
  return css;
}

/* ---- everything ---- */
const boxes = new Set<string>();
/** a style file in older words */
export function older(css: string, need: Needs, found = marks, containers = boxes): string {
  css = css.replace(/\/\*[^]*?\*\//g, '');
  if (need.mix) {
    css = css.replace(/([{;]\s*)(--[\w-]+)\s*:\s*([^;{}]+)/g, (all, lead: string, name: string, value: string) => {
      const more = channels(name, value).map(([k, v]) => `${k}:${v};`).join('');
      return more ? lead + more + all.slice(lead.length) : all;
    });
    css = mixes(css);
  }
  if (need.dvh) css = css.replace(/(\d)[dsl]vh\b/g, '$1vh');
  if (need.cq) {
    for (const m of css.matchAll(/([^{}]+)\{[^{}]*container-type/g)) containers.add(m[1]!.trim());
    css = css.replace(/(-?[\d.]+)cq([wh])\b/g, 'calc($1*var(--cq$2))');
  }
  if (need.has) css = hases(css, found);
  // the three can come from different rules and add up, so each has a variable of its own (`inherits: false`, below)
  if (need.move)
    css = css.replace(/([{;]\s*)(translate|scale|rotate)\s*:\s*([^;}]+)/g, (_, lead: string, how: string, v: string) => `${lead}--old-${how}:${v.trim() === 'none' ? 'translate(0)' : `${how}(${/\(/.test(v) ? v.trim() : v.trim().split(/\s+/).join(',')})`};transform:var(--old-translate) var(--old-rotate) var(--old-scale)`);
  return css;
}

/* ---- in the page ---- */
function mark() {
  for (const { mark, who, what } of marks.values())
    for (const el of document.querySelectorAll(who)) {
      const has = !!el.querySelector(what);
      if (has !== el.hasAttribute(mark)) el.toggleAttribute(mark, has);
    }
}
let sizes: ResizeObserver | undefined;
const watched = new WeakSet<Element>();
function measure(el: HTMLElement, w: number, h: number) {
  el.style.setProperty('--cqw', w / 100 + 'px');
  el.style.setProperty('--cqh', h / 100 + 'px');
}
function containers() {
  for (const who of boxes)
    for (const el of document.querySelectorAll<HTMLElement>(who)) {
      if (watched.has(el)) continue;
      watched.add(el);
      const s = getComputedStyle(el);
      measure(el, el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom));
      (sizes ??= new ResizeObserver((all) => all.forEach((e) => measure(e.target as HTMLElement, e.contentRect.width, e.contentRect.height)))).observe(el);
    }
}

const done = new WeakMap<HTMLLinkElement, Promise<void>>();
/** a style file of ours: written again right behind the original, which is then put to sleep */
function rewrite(link: HTMLLinkElement, need: Needs): Promise<void> {
  let job = done.get(link);
  if (!job)
    done.set(
      link,
      (job = fetch(link.href)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((css) => {
          const style = document.createElement('style');
          style.dataset.old = link.href;
          style.textContent = older(css.replace(/url\((["']?)(?!data:|https?:|#|\/)([^"')]+)\1\)/g, (_, q: string, u: string) => `url(${q}${new URL(u, link.href)}${q})`), need);
          link.after(style);
          link.disabled = true;
          if (need.has) mark();
          if (need.cq) containers();
        })
        .catch(() => {})), // the original stays: colours are missing, the game goes on
    );
  return job;
}

/** To call before anything is drawn. Gives nothing to wait for on a recent engine. */
export function forOldEngines(): Promise<unknown> | null {
  const need = missing();
  if (!Object.values(need).includes(true)) return null;
  shims();
  if (need.move) for (const how of ['translate', 'rotate', 'scale']) CSS.registerProperty({ name: '--old-' + how, syntax: '*', inherits: false, initialValue: 'translate(0)' });
  if (need.mix) {
    const plain = CSSStyleDeclaration.prototype.setProperty;
    CSSStyleDeclaration.prototype.setProperty = function (name: string, value: string | null, how?: string) {
      if (name.startsWith('--') && typeof value === 'string') for (const [k, v] of channels(name, value)) plain.call(this, k, v);
      plain.call(this, name, value, how);
    };
  }
  if (need.cq) document.documentElement.style.cssText += '--cqw:1vw;--cqh:1vh;';
  const ours = (el: EventTarget | null): el is HTMLLinkElement => el instanceof HTMLLinkElement && el.rel === 'stylesheet';
  // the styles of a game come when it opens; the game waits for the "load" of its file: hold that until the older words are there
  const told = new WeakSet<Event>();
  document.addEventListener(
    'load',
    (e) => {
      const link = e.target;
      if (!ours(link) || told.has(e)) return;
      e.stopImmediatePropagation();
      void rewrite(link, need).then(() => {
        const again = new Event('load');
        told.add(again);
        link.dispatchEvent(again);
      });
    },
    true,
  );
  if (need.has || need.cq)
    new MutationObserver(() => {
      if (need.has) mark();
      if (need.cq) containers();
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled'] });
  return Promise.all([...document.querySelectorAll('link')].filter(ours).map((l) => rewrite(l, need)));
}

/** words of JavaScript that came after Chrome 94 and that we, or a library, use */
function shims() {
  const add = (to: object, name: string, value: unknown) => name in to || Object.defineProperty(to, name, { value, writable: true, configurable: true });
  for (const kind of [Array, Uint8Array, Float32Array]) {
    const own = kind.prototype as unknown as any[];
    add(own, 'findLast', function (this: any[], f: (x: any, i: number, all: any[]) => unknown) {
      for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return this[i];
    });
    add(own, 'findLastIndex', function (this: any[], f: (x: any, i: number, all: any[]) => unknown) {
      for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return i;
      return -1;
    });
  }
  add(Array.prototype, 'toSorted', function (this: any[], f?: (a: any, b: any) => number) { return [...this].sort(f); });
  add(Array.prototype, 'toReversed', function (this: any[]) { return [...this].reverse(); });
  add(Array.prototype, 'with', function (this: any[], i: number, x: any) { const c = [...this]; c[i < 0 ? c.length + i : i] = x; return c; });
}
