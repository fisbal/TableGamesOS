/**
 * Phones with little memory (Martin's Tecno Spark 20, 4 GB, 2026-12-29): the browser gives a page only a few screens' worth of picture memory
 * there. A page that asks for more gets holes while it scrolls, and that phone left the old picture in them. On such a phone the lights that
 * never stop and the blurred glass are left out (light.css); everything else looks the same.
 * Browsers without `deviceMemory` (iPhone, Firefox) keep everything. Test switch: localStorage `tgos.light` = "1" or "0".
 */
import './light.css';

export function isLight(memory: number | undefined, choice: string | null): boolean {
  return choice === '1' || (choice !== '0' && memory !== undefined && memory <= 4);
}

export const onLight = () => document.documentElement.classList.contains('is-light');
/** how finely a 3D scene is drawn: a light phone gets fewer points, the edges stay smooth */
export const sharp = (most: number) => Math.min(window.devicePixelRatio || 1, onLight() ? 1.5 : most);

/** The TV has rules of its own (tv.css). */
export function markLight(tv: boolean) {
  let choice: string | null = null;
  try {
    choice = localStorage.getItem('tgos.light');
  } catch {
    /* storage refused: the memory decides */
  }
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  document.documentElement.classList.toggle('is-light', !tv && isLight(memory, choice));
}
