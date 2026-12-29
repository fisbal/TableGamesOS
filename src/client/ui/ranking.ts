import type { RoomSnapshot } from '../../shared/types';

export interface Ranked {
  id: string;
  /** 1 = winner; equal scores share a place */
  place: number;
  score?: number;
}

/**
 * Final order of the players, best first, whatever the game:
 * - the winners named by the game always come first;
 * - then points when the game counts them, or the cards left in Cascade (fewest first);
 * - games without either (chess, checkers) put everyone else together after the winner.
 * A draw has no winner, so nobody is ranked.
 */
export function ranking(snap: Pick<RoomSnapshot, 'view' | 'winners' | 'players'>): Ranked[] {
  const winners = snap.winners ?? [];
  if (!winners.length) return [];
  if ((snap.view as { solo?: unknown } | null)?.solo) return winners.map((id) => ({ id, place: 1 })); // the others only looked on
  const v = (snap.view ?? {}) as {
    /** `sort` orders players the points cannot tell apart (e.g. who was knocked out first) */
    standings?: { id: string; score: number; sort?: number }[] | null;
    players?: { id: string; score?: number; stockCount?: number }[];
  };
  const value = new Map<string, number>();
  const shown = new Map<string, number>();
  for (const p of v.players ?? []) {
    if (typeof p.score === 'number') value.set(p.id, p.score), shown.set(p.id, p.score);
    else if (typeof p.stockCount === 'number') value.set(p.id, -p.stockCount);
  }
  for (const s of v.standings ?? []) value.set(s.id, s.sort ?? s.score), shown.set(s.id, s.score);

  // whoever left during the game is not on the podium, unless the game still names them as winner
  const listed = v.standings?.length ? v.standings.map((s) => s.id) : snap.players.map((p) => p.id);
  const rest = listed.filter((id) => !winners.includes(id)).sort((a, b) => (value.get(b) ?? 0) - (value.get(a) ?? 0));
  const out: Ranked[] = winners.map((id) => ({ id, place: 1, score: shown.get(id) }));
  rest.forEach((id, i) => {
    const prev = out[out.length - 1]!;
    const tied = i > 0 && (value.get(id) ?? 0) === (value.get(prev.id) ?? 0);
    out.push({ id, place: tied ? prev.place : out.length + 1, score: shown.get(id) });
  });
  return out;
}

export const placeEmoji = (place: number) => ['🏆', '🥈', '🥉'][place - 1] ?? '';
