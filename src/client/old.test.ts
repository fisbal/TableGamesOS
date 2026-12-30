import { describe, expect, it } from 'vitest';
import { channels, hases, mixes, older, rgbOf, type Mark, type Needs } from './old';

const ALL: Needs = { mix: true, dvh: true, cq: true, has: true, move: true };
const old = (css: string, need = ALL, found = new Map<string, Mark>(), boxes = new Set<string>()) => older(css, need, found, boxes);

describe('styles in older words', () => {
  it('reads plain colours', () => {
    expect(rgbOf('#fff')).toEqual([255, 255, 255]);
    expect(rgbOf(' #0b0A08 ')).toEqual([11, 10, 8]);
    expect(rgbOf('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(rgbOf('10px')).toBeNull();
    expect(channels('--tone', 'var(--b1)')[0]).toEqual(['--tone-r', 'var(--b1-r)']);
  });
  it('mixes colours, with the share on either side, and with nothing', () => {
    expect(mixes('a{color:color-mix(in srgb, #000 25%, #fff)}')).toBe('a{color:rgb(calc(0*0.25 + 255*0.75),calc(0*0.25 + 255*0.75),calc(0*0.25 + 255*0.75))}');
    expect(mixes('color-mix(in srgb, var(--c), #17120a 26%)')).toContain('calc(var(--c-r)*0.74 + 23*0.26)');
    expect(mixes('color-mix(in srgb, var(--c) 45%, transparent)')).toBe('rgba(var(--c-r),var(--c-g),var(--c-b),0.45)');
    expect(mixes('color-mix(in srgb, var(--c, #010203) 50%, transparent)')).toBe('rgba(var(--c-r,1),var(--c-g,2),var(--c-b,3),0.5)');
  });
  it('puts red, green and blue beside each colour that a variable holds', () => {
    expect(old('.a{--tone:#010203;top:0}')).toBe('.a{--tone-r:1;--tone-g:2;--tone-b:3;--tone:#010203;top:0}');
    expect(old('.a{--w:92px}')).toBe('.a{--w:92px}');
  });
  it('knows who has what', () => {
    const found = new Map<string, Mark>();
    expect(hases('.tv .list:has(li:nth-child(6)) .x,.tvt-under:not(:has(*:not(.sp))){}', found)).toBe('.tv .list[has-1] .x,.tvt-under:not([has-2]){}');
    expect([...found.values()]).toEqual([
      { mark: 'has-1', who: '.list', what: ':scope li:nth-child(6)' },
      { mark: 'has-2', who: '.tvt-under', what: ':scope *:not(.sp)' },
    ]);
    expect(hases('.is-lcd:has(> :is(.tr, .greedy)){}', found)).toBe('.is-lcd[has-3]{}');
    expect(hases('.felt > *:has(> .tvt){}', found)).toBe('.felt > *[has-4]{}');
  });
  it('sizes and moves', () => {
    const boxes = new Set<string>();
    expect(old('.tvt{container-type:size;--f:36cqh;height:100dvh}', ALL, undefined, boxes)).toBe('.tvt{container-type:size;--f:calc(36*var(--cqh));height:100vh}');
    expect([...boxes]).toEqual(['.tvt']);
    expect(old('.a{translate:-50% 0}')).toBe('.a{--old-translate:translate(-50%,0);transform:var(--old-translate) var(--old-rotate) var(--old-scale)}');
    expect(old('.a{rotate:var(--spin)}')).toContain('--old-rotate:rotate(var(--spin));');
  });
  it('leaves a recent engine alone', () => {
    const css = '.a:has(b){color:color-mix(in srgb, var(--c), red);height:1dvh}';
    expect(old(css, { mix: false, dvh: false, cq: false, has: false, move: false })).toBe(css);
  });
});
