import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { looks, Pace } from './pace';
import { thin } from '../body/thin';

/** Plays `n` pictures on a device where each look takes `cost(look)` ms; the screen shows one every `beat` ms at best. */
function play(cost: (look: number) => number, from = 0, n = 400, beat = 1000 / 60, last = looks(2).length - 1) {
  const p = new Pace(last);
  let look = from;
  for (let i = 0; i < n; i++) look = p.next(Math.ceil(cost(look) / beat - 1e-6) * beat, look);
  return look;
}

describe('how finely the show is drawn', () => {
  it('has fewer dots at every step and never more than the screen', () => {
    for (const most of [1, 1.25, 1.5, 2, 3]) {
      const l = looks(most);
      expect(l[0]).toEqual({ dots: most, shade: 1, varnish: true });
      l.forEach((x, i) => i && expect(x.dots).toBeLessThanOrEqual(l[i - 1]!.dots));
      expect(l.at(-1)!.dots).toBe(0.75);
    }
  });
  it('leaves a strong device alone', () => expect(play(() => 9)).toBe(0));
  it('gets softer until the pictures come in time', () => {
    const look = play((l) => [70, 50, 40, 31, 15, 10][l]!);
    expect(look).toBe(4);
  });
  it('gives the good picture back to a phone that only shows 30 a second', () => expect(play(() => 5, 0, 400, 1000 / 30)).toBe(0));
  it('goes down in the middle of the show too', () => {
    const p = new Pace(5);
    let look = 0;
    for (let i = 0; i < 300; i++) look = p.next(16, look);
    expect(look).toBe(0);
    for (let i = 0; i < 60; i++) look = p.next(look < 2 ? 45 : 17, look);
    expect(look).toBe(2);
  });
  it('one late picture changes nothing', () => {
    const p = new Pace(5);
    for (let i = 0; i < 100; i++) expect(p.next(i === 50 ? 180 : 16.7, 0)).toBe(0);
  });
});

describe('light shadows', () => {
  it('keeps the shape whole and adds a much lighter one behind it', () => {
    const g = new THREE.SphereGeometry(0.2, 48, 32), before = Array.from(g.index!.array), h = thin(g, 0.03);
    const [full, few] = h.userData.thin as [number, number];
    expect(full).toBe(before.length);
    expect(Array.from(h.index!.array).slice(0, full)).toEqual(before);
    expect(h.drawRange).toEqual({ start: 0, count: full });
    expect(few).toBeGreaterThan(300);
    expect(few).toBeLessThan(full / 2);
    expect(thin(h, 0.03).index!.count).toBe(full + few);
  });
});
