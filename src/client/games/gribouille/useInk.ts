/** Every drawing of the game on this device: lines arrive one by one, and whatever is missing is asked for. */
import { useCallback, useEffect, useRef } from 'react';
import type { ClientMsg } from '../../../shared/types';
import type { GView, Ink } from '../../../games/gribouille/logic';
import { OPS_MAX, parts, type Op } from '../../../games/gribouille/ink';

type Listen = (turn: number, ops: Op[], fresh: boolean) => void;

export function useInk(v: GView, mine: boolean, send: (m: ClientMsg) => void, live: ((fn: (data: unknown) => void) => () => void) | undefined) {
  const all = useRef(new Map<number, Op[]>());
  const asked = useRef(new Map<string, number>());
  const listeners = useRef(new Set<Listen>());
  const sent = useRef({ turn: 0, n: 0, at: 0 });
  const of = useCallback((turn: number) => {
    let ops = all.current.get(turn);
    if (!ops) all.current.set(turn, (ops = []));
    return ops;
  }, []);
  const tell = (turn: number, ops: Op[], fresh: boolean) => listeners.current.forEach((f) => f(turn, ops, fresh));

  const ask = useCallback(
    (turn: number) => {
      const from = of(turn).length;
      const key = turn + '.' + from;
      if (performance.now() - (asked.current.get(key) ?? -1e4) < 1500) return;
      asked.current.set(key, performance.now());
      send({ t: 'sync', what: { turn, from } });
    },
    [of, send],
  );

  useEffect(
    () =>
      live?.((data) => {
        const { turn, at, ops } = data as Ink;
        const have = of(turn);
        if (at > have.length) return ask(turn);
        const more = ops.slice(have.length - at);
        if (!more.length) return;
        have.push(...more);
        tell(turn, more, at > 0 || ops.length < 6);
      }),
    [live, of, ask],
  );

  /** The artist's own orders: painted here at once, sent a few times a second. */
  const draw = useCallback(
    (turn: number, ops: Op[]) => {
      of(turn).push(...ops);
      tell(turn, ops, false);
    },
    [of],
  );
  const flush = useCallback(
    (turn: number) => {
      const s = sent.current;
      if (s.turn !== turn) sent.current = { turn, n: v.turn === turn ? v.ink : 0, at: 0 };
      const mine = of(turn);
      for (const p of parts(mine, sent.current.n))
        for (let i = 0; i < p.ops.length; i += OPS_MAX) send({ t: 'action', action: { t: 'ink', turn, at: p.at + i, ops: p.ops.slice(i, i + OPS_MAX) } });
      if (mine.length > sent.current.n) sent.current = { turn, n: mine.length, at: performance.now() };
    },
    [of, send, v.turn, v.ink],
  );

  // each new picture of the table says how long the drawing is: ask for what is missing, send again what was lost
  useEffect(() => {
    if (v.phase === 'pick') return;
    const n = of(v.turn).length;
    if (v.ink > n) ask(v.turn);
    else if (mine && v.phase === 'draw' && n > v.ink && sent.current.turn === v.turn && performance.now() - sent.current.at > 1500) sent.current.n = v.ink;
  });

  const listen = useCallback((f: Listen) => {
    listeners.current.add(f);
    return () => void listeners.current.delete(f);
  }, []);
  return { of, ask, draw, flush, listen };
}
export type InkBook = ReturnType<typeof useInk>;
