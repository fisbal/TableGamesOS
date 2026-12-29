import { sfx } from '../sound/sound';
import { writeDrawn } from './icons';

/**
 * Flies a copy of `target` from `from` to where `target` sits, along a soft arc,
 * then reveals the real element. Used for every card / token move so each
 * player sees where things come from, including other players' moves.
 */
export function flyTo(from: Element | null, target: Element | null, opts: { duration?: number; delay?: number; spin?: number } = {}) {
  if (from && target) sfx('card', { wait: (opts.delay ?? 0) + (opts.duration ?? 520) * 0.6 });
  if (!from || !target || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  if (!b.width || !a.width) return;
  const ghost = target.cloneNode(true) as HTMLElement;
  // on the TV the whole table is enlarged with `zoom`: the copy too, and its pixels count that much more
  const z = (target as { currentCSSZoom?: number }).currentCSSZoom ?? 1;
  ghost.removeAttribute('data-testid');
  // cards size their drawing from --w, which the copy no longer inherits out on the page
  // (and a size counted from the table on the TV means nothing out there: the real one instead)
  for (const k of ['--w', '--mw', '--s']) {
    const w = getComputedStyle(target).getPropertyValue(k);
    if (w) ghost.style.setProperty(k, /cq/.test(w) ? `${(target as HTMLElement).offsetWidth}px` : w);
  }
  Object.assign(ghost.style, {
    position: 'fixed',
    zoom: `${z}`,
    left: `${b.left / z}px`,
    top: `${b.top / z}px`,
    width: `${b.width / z}px`,
    height: `${b.height / z}px`,
    margin: '0',
    zIndex: '80',
    pointerEvents: 'none',
  });
  ghost.classList.remove('is-target', 'is-selected', 'is-playable', 'is-pop');
  document.body.appendChild(ghost);
  const el = target as HTMLElement;
  // opacity, not visibility: the real element stays tappable while its copy is in the air
  const prev = el.style.opacity;
  el.style.opacity = '0';
  const dx = (a.left + a.width / 2 - (b.left + b.width / 2)) / z;
  const dy = (a.top + a.height / 2 - (b.top + b.height / 2)) / z;
  const s0 = Math.max(0.35, Math.min(1.4, a.width / b.width));
  const lift = Math.min(120, Math.hypot(dx, dy) * 0.25);
  const spin = opts.spin ?? (dx > 0 ? -14 : 14);
  const anim = ghost.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${s0}) rotate(${spin}deg)`, opacity: 0.2, boxShadow: '0 4px 10px rgba(0,0,0,.3)' },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - lift}px) scale(1.18) rotate(${spin / 2}deg)`, opacity: 1, boxShadow: '0 30px 40px rgba(0,0,0,.45)', offset: 0.5 },
      { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1, boxShadow: '0 3px 8px rgba(0,0,0,.35)' },
    ],
    { duration: opts.duration ?? 520, delay: opts.delay ?? 0, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'both' },
  );
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    ghost.remove();
    el.style.opacity = prev;
    el.animate([{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
  };
  anim.onfinish = done;
  anim.oncancel = done;
  setTimeout(done, (opts.duration ?? 520) + (opts.delay ?? 0) + 400); // never leave a card invisible
}

/** Floats a small label (e.g. "+400") from one element to another. */
export function flyLabel(text: string, from: Element | null, to: Element | null, cls = 'fly-label') {
  // a card seen from its back, points lost, points won
  if (from && to) /-fly|-pass/.test(cls) ? sfx('flip', { wait: /-fly/.test(cls) ? 250 : 0 }) : / bad/.test(cls) ? sfx('bad', { vol: 0.75, gap: 300 }) : sfx('gain', { gap: 120 });
  if (!from || !to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const tag = document.createElement('div');
  tag.className = cls;
  writeDrawn(tag, text);
  Object.assign(tag.style, { position: 'fixed', left: `${a.left + a.width / 2}px`, top: `${a.top + a.height / 2}px`, zIndex: '80', pointerEvents: 'none' });
  document.body.appendChild(tag);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const anim = tag.animate(
    [
      { transform: 'translate(-50%, -50%) scale(.6)', opacity: 0 },
      { transform: 'translate(-50%, -80%) scale(1.25)', opacity: 1, offset: 0.25 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.8)`, opacity: 0.9 },
    ],
    { duration: 1000, easing: 'cubic-bezier(.4,.1,.2,1)', fill: 'both' },
  );
  anim.onfinish = () => tag.remove();
}

/** Animates a number from its previous value. */
export function countUp(el: HTMLElement | null, from: number, to: number, fmt: (n: number) => string, ms = 700) {
  if (!el || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (el) el.textContent = fmt(to);
    return;
  }
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
