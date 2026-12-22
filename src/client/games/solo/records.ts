import { useEffect, useState } from 'react';

/** What every one-player view carries for the clock, the records and the end screen. */
export interface SoloInfo {
  won: boolean;
  key: string;
  moves?: number;
  score?: number;
}
export interface Rec {
  wins: number;
  games: number;
  bestMs?: number;
  bestMoves?: number;
  bestScore?: number;
  lastDeal?: number;
}
const get = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null') ?? d;
  } catch {
    return d;
  }
};
const put = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode */
  }
};
const recKey = (game: string, key: string) => `tgos.solo.rec.${game}.${key}`;
export const record = (game: string, key: string) => get<Rec>(recKey(game, key), { wins: 0, games: 0 });

/** Counts a finished game once and tells which records fell. */
export function saveResult(game: string, deal: number, solo: SoloInfo, ms: number) {
  const r = record(game, solo.key);
  const prev = { ...r };
  const fell = { time: false, moves: false, score: false };
  if (r.lastDeal === deal) return { rec: r, fell };
  r.lastDeal = deal;
  r.games++;
  if (solo.won) {
    r.wins++;
    if (r.bestMs === undefined || ms < r.bestMs) r.bestMs = ms;
    if (solo.moves !== undefined && (r.bestMoves === undefined || solo.moves < r.bestMoves)) r.bestMoves = solo.moves;
    fell.time = prev.bestMs !== undefined && ms < prev.bestMs;
    fell.moves = prev.bestMoves !== undefined && solo.moves! < prev.bestMoves;
  }
  if (solo.score !== undefined && (r.bestScore === undefined || solo.score > r.bestScore)) {
    fell.score = prev.bestScore !== undefined;
    r.bestScore = solo.score;
  }
  put(recKey(game, solo.key), r);
  return { rec: r, fell };
}

const clockKey = (game: string) => 'tgos.solo.clock.' + game;
export const clockOf = (game: string, deal: number) => {
  const c = get<{ deal: number; ms: number } | null>(clockKey(game), null);
  return c?.deal === deal ? c.ms : 0;
};

/** Playing time of this deal. Stops while the page is hidden, and survives a reload. */
export function useClock(game: string, deal: number, running: boolean): number {
  const [ms, setMs] = useState(() => clockOf(game, deal));
  useEffect(() => {
    let v = clockOf(game, deal);
    setMs(v);
    if (!running) return;
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      // a long gap means the device slept: that time does not count
      if (!document.hidden && now - last < 3000) {
        v += now - last;
        put(clockKey(game), { deal, ms: v });
        setMs(v);
      }
      last = now;
    };
    const id = setInterval(tick, 1000);
    return () => {
      tick();
      clearInterval(id);
    };
  }, [game, deal, running]);
  return ms;
}

export const mmss = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0');
};
