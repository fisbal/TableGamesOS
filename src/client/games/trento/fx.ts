/** Attack effects: fireballs from the dice to a shield. Built on the shared table effects. */
import { sfx } from '../../sound/sound';
import { boxOf, burst, jolt, wave } from '../finalo/fx';

export const FIRE = ['#fff1b8', '#ffb340', '#ff6a2a', '#e0311d'];
export const ICE = ['#ffffff', '#cfe6ff', '#8fc4ff'];
export const HEAL = ['#ffffff', '#b8ffd6', '#6fe0a0', '#ffd75a'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A die's worth of fire flies in an arc from `from` and explodes on `to`. */
export function fireball(from: Element | null | undefined, to: Element | null | undefined, text: string, wait = 0, ms = 520) {
  const a = boxOf(from);
  if (!a || !boxOf(to)) return;
  setTimeout(() => {
    const b = boxOf(to);
    if (!b || document.hidden) return;
    sfx('fire', { vol: 0.8, gap: 90 });
    if (!calm()) {
      const el = document.createElement('div');
      el.className = 'tr-fire';
      el.textContent = text;
      document.body.appendChild(el);
      const lift = 60 + Math.random() * 70;
      const side = (Math.random() - 0.5) * 160;
      const at = (k: number) => {
        const x = a.x + (b.x - a.x) * k + Math.sin(k * Math.PI) * side;
        const y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * lift;
        return { x, y };
      };
      const steps = Array.from({ length: 13 }, (_, i) => i / 12);
      const fly = el.animate(
        steps.map((k) => ({ transform: `translate(${at(k).x}px, ${at(k).y}px) translate(-50%,-50%) scale(${0.5 + k * 0.8}) rotate(${k * 300}deg)` })),
        { duration: ms, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'both' },
      );
      // embers left along the way
      steps.slice(1, -1).forEach((k) => burst({ ...at(k), w: 8, h: 8 }, FIRE, 3, 0.25, ms * Math.pow(k, 0.62)));
      fly.onfinish = () => el.remove();
      setTimeout(() => el.remove(), ms + 400);
    }
    setTimeout(() => {
      const hit = boxOf(to);
      sfx('hit', { gap: 90 });
      burst(hit, FIRE, 34, 1.15);
      wave(hit, '#ff7a35', 0.8);
      jolt(to as Element);
    }, ms);
  }, wait);
}

/** The edges of the screen flash when you are the one hit. */
export function flash(kind: 'hurt' | 'war', wait = 0) {
  if (calm()) return;
  const el = document.createElement('div');
  el.className = 'tr-flash is-' + kind;
  document.body.appendChild(el);
  const go = el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 750, delay: wait, fill: 'both' });
  go.onfinish = () => el.remove();
  setTimeout(() => el.remove(), wait + 1200);
}
