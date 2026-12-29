/**
 * Word lists for Lettra, held as a compact trie (typed arrays, a few MB even for 300,000 words).
 * The same trie checks words and lets robots find their moves.
 */
import { siteUrl } from '../../shared/site';

export type Lang = 'fr' | 'en';

export class Trie {
  first: Int32Array; // node -> index of its first edge
  count: Uint8Array; // node -> number of edges
  end: Uint8Array; // node -> 1 if a word ends here
  letter: Uint8Array; // edge -> letter 0..25
  child: Int32Array; // edge -> node
  size = 0;

  constructor(words: string[]) {
    // words must be sorted, upper case A-Z
    const chars = words.reduce((s, w) => s + w.length, 0) + 1;
    this.first = new Int32Array(chars);
    this.count = new Uint8Array(chars);
    this.end = new Uint8Array(chars);
    this.letter = new Uint8Array(chars);
    this.child = new Int32Array(chars);
    let nodes = 0;
    let edges = 0;
    const build = (lo: number, hi: number, depth: number): number => {
      const id = nodes++;
      if (lo < hi && words[lo]!.length === depth) {
        this.end[id] = 1;
        lo++;
      }
      // group the remaining words by their letter at `depth`
      const groups: [number, number, number][] = [];
      let i = lo;
      while (i < hi) {
        const ch = words[i]!.charCodeAt(depth);
        let j = i + 1;
        while (j < hi && words[j]!.charCodeAt(depth) === ch) j++;
        groups.push([ch - 65, i, j]);
        i = j;
      }
      this.first[id] = edges;
      this.count[id] = groups.length;
      const base = edges;
      edges += groups.length;
      groups.forEach(([l, a, b], k) => {
        this.letter[base + k] = l;
        this.child[base + k] = build(a, b, depth + 1);
      });
      return id;
    };
    build(0, words.length, 0);
    this.size = nodes;
  }

  /** Child of `node` by letter (0..25), or -1. */
  next(node: number, l: number): number {
    const f = this.first[node]!, n = this.count[node]!;
    for (let e = f; e < f + n; e++) if (this.letter[e] === l) return this.child[e]!;
    return -1;
  }

  walk(word: string, node = 0): number {
    for (let i = 0; i < word.length && node >= 0; i++) node = this.next(node, word.charCodeAt(i) - 65);
    return node;
  }

  has(word: string): boolean {
    const n = this.walk(word);
    return n >= 0 && this.end[n] === 1;
  }
}

/** Decodes a front-coded list (see scripts/build-dicts.mjs). */
export function decodeList(text: string): string[] {
  const out: string[] = [];
  let prev = '';
  for (const line of text.split('\n')) {
    if (!line) continue;
    const k = parseInt(line[0]!, 36);
    prev = prev.slice(0, k) + line.slice(1);
    out.push(prev);
  }
  return out;
}

const tries: Partial<Record<Lang, Trie>> = {};
const loading: Partial<Record<Lang, Promise<void>>> = {};

/** How word lists are fetched: the app fetches public/dict, tests read files or pass small lists. */
let loader: (lang: Lang) => Promise<string> = async (lang) => {
  const res = await fetch(siteUrl(`dict/${lang}.txt`));
  if (!res.ok) throw new Error('dictionary ' + res.status);
  return res.text();
};
export function setLoader(fn: (lang: Lang) => Promise<string>) {
  loader = fn;
}

export function useWords(lang: Lang, words: string[]) {
  tries[lang] = new Trie([...new Set(words.map((w) => w.toUpperCase()))].sort());
}

export const dictionary = (lang: Lang): Trie | undefined => tries[lang];

export function loadDictionary(lang: Lang): Promise<void> {
  if (tries[lang]) return Promise.resolve();
  return (loading[lang] ??= loader(lang)
    .then((text) => {
      tries[lang] = new Trie(decodeList(text));
    })
    .catch((e) => {
      delete loading[lang];
      throw e;
    }));
}

/** Drops a loaded list (tests swap small lists for the real ones). */
export function forgetDictionary(lang: Lang) {
  delete tries[lang];
  delete loading[lang];
}
