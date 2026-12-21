import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { lettra, measure, playMove, findMoves, makeState, BONUS, TILES, CENTER, SIZE, type LState } from './logic';
import { useWords, dictionary, setLoader, loadDictionary, forgetDictionary, Trie, decodeList } from './dict';
import { seeded } from '../../shared/rng';

const sq = (r: number, c: number) => r * SIZE + c;
const row = (r: number, c: number, word: string, blanks: number[] = []) =>
  [...word].map((l, i) => ({ sq: sq(r, c + i), l, blank: blanks.includes(i) || undefined }));
const withRack = (s: LState, rack: string[]) => ({ ...s, players: s.players.map((p, i) => (i === s.turn ? { ...p, rack } : p)) });

describe('lettra board and tiles', () => {
  it('has 100 tiles per language and a symmetric bonus layout of its own', () => {
    for (const lang of ['fr', 'en'] as const) expect(TILES[lang].reduce((a, t) => a + t[1], 0)).toBe(100);
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        expect(BONUS[sq(r, c)]).toBe(BONUS[sq(c, r)]);
        expect(BONUS[sq(r, c)]).toBe(BONUS[sq(SIZE - 1 - r, c)]);
      }
    expect(BONUS[CENTER]).toBe('start');
    expect(BONUS.filter((b) => b === 'tw').length).toBe(8);
  });
});

describe('lettra rules', () => {
  useWords('en', ['CAT', 'CATS', 'AT', 'TA', 'ACT', 'SCAT', 'TO', 'OAT', 'COAT', 'COATS']);
  const trie = dictionary('en')!;
  const fresh = () => makeState(['a', 'b'], 'en', seeded(1));

  it('first word must cross the centre; scores double there', () => {
    const s = withRack(fresh(), ['C', 'A', 'T', 'S', 'E', 'E', 'E']);
    expect(measure('en', s.board, row(0, 0, 'CAT'))).toEqual({ error: 'lettra.err.center' });
    const m = measure('en', s.board, row(7, 5, 'CAT'));
    // C3 A1 T1 on (7,5) (7,6) (7,7=start): no letter bonus on row 7 there, x2 word
    expect('score' in m && m.score).toBe((3 + 1 + 1) * 2);
  });

  it('plays, draws back to seven, and rejects unknown words', () => {
    let s = withRack(fresh(), ['C', 'A', 'T', 'S', 'E', 'E', 'E']);
    const bad = playMove(s, 'a', { t: 'play', tiles: row(7, 6, 'TEC') }, seeded(2), trie);
    expect(bad).toEqual({ error: 'lettra.err.word:TEC' });
    const ok = playMove(s, 'a', { t: 'play', tiles: row(7, 6, 'CAT') }, seeded(2), trie) as LState;
    expect(ok.players[0]!.rack.length).toBe(7);
    expect(ok.players[0]!.score).toBe(10);
    expect(ok.turn).toBe(1);
    s = withRack(ok, ['S', 'O', 'X', 'X', 'X', 'X', 'X']);
    // hooking an S makes CATS
    const hook = playMove(s, 'b', { t: 'play', tiles: [{ sq: sq(7, 9), l: 'S' }] }, seeded(3), trie) as LState;
    expect(hook.history.at(-1)!.words).toEqual([{ word: 'CATS', score: 6 }]);
  });

  it('needs tiles in one line, without gaps, touching the words already there', () => {
    let s = withRack(fresh(), ['C', 'A', 'T', 'O', 'S', 'S', 'S']);
    s = playMove(s, 'a', { t: 'play', tiles: row(7, 6, 'CAT') }, seeded(2), trie) as LState;
    expect(measure('en', s.board, [{ sq: sq(1, 1), l: 'A' }, { sq: sq(2, 2), l: 'T' }])).toEqual({ error: 'lettra.err.line' });
    expect(measure('en', s.board, [{ sq: sq(9, 1), l: 'A' }, { sq: sq(9, 3), l: 'T' }])).toEqual({ error: 'lettra.err.gap' });
    expect(measure('en', s.board, row(11, 1, 'AT'))).toEqual({ error: 'lettra.err.touch' });
  });

  it('blanks score zero and only come from a blank tile', () => {
    const s = withRack(fresh(), ['?', 'A', 'T', 'E', 'E', 'E', 'E']);
    const r = playMove(s, 'a', { t: 'play', tiles: row(7, 6, 'CAT', [0]) }, seeded(2), trie) as LState;
    expect(r.players[0]!.score).toBe(4);
    expect(r.board[sq(7, 6)]).toMatchObject({ l: 'C', blank: true });
    expect(playMove(s, 'a', { t: 'play', tiles: row(7, 6, 'CAT') }, seeded(2), trie)).toEqual({ error: 'lettra.err.notInRack' });
  });

  it('the robot search finds hooks and crossings, all valid', () => {
    let s = withRack(fresh(), ['C', 'A', 'T', 'E', 'E', 'E', 'E']);
    s = playMove(s, 'a', { t: 'play', tiles: row(7, 6, 'CAT') }, seeded(2), trie) as LState;
    const moves = findMoves('en', s.board, ['S', 'O', 'A', 'T', 'X', 'X', 'X'], trie);
    const words = new Set(moves.flatMap((m) => (measure('en', s.board, m.tiles) as any).words.map((w: any) => w.word)));
    expect(words.has('CATS')).toBe(true);
    expect(words.has('SCAT')).toBe(true);
    expect(words.has('COAT') || words.has('OAT') || words.has('TO')).toBe(true);
    for (const m of moves) {
      const r = measure('en', s.board, m.tiles);
      expect('score' in r && r.score).toBe(m.score);
    }
  });
});

describe('lettra word lists', () => {
  it('front coding round-trips and the trie answers', () => {
    const list = decodeList('0ABAISSA\n7BLE\n2S\n');
    expect(list).toEqual(['ABAISSA', 'ABAISSABLE', 'ABS']);
    const t = new Trie(list);
    expect(t.has('ABS')).toBe(true);
    expect(t.has('AB')).toBe(false);
  });

  it('robots finish full games with the real French and English lists', async () => {
    setLoader(async (lang) => fs.readFileSync(`public/dict/${lang}.txt`, 'utf8'));
    for (const lang of ['fr', 'en'] as const) {
      forgetDictionary(lang);
      await loadDictionary(lang);
      expect(dictionary(lang)!.has(lang === 'fr' ? 'MANGEONS' : 'RUNNING')).toBe(true);
      const rng = seeded(lang.length * 7);
      let s = lettra.setup([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], { lang, level: 3 }, rng);
      let plays = 0;
      for (let i = 0; i < 200 && !lettra.result(s); i++) {
        const who = lettra.activePlayers(s)[0]!;
        const a = lettra.bot!(s, who, rng)!;
        const r = lettra.apply(s, who, a, rng);
        expect(r.ok, JSON.stringify(a) + (r.ok ? '' : r.error)).toBe(true);
        if (r.ok) s = r.state;
        if (a.t === 'play') plays++;
      }
      expect(lettra.result(s)).not.toBeNull();
      expect(plays).toBeGreaterThan(10);
      expect(Math.max(...s.players.map((p) => p.score))).toBeGreaterThan(150);
    }
  }, 120000);
});
