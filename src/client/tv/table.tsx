/** The table as the TV shows it: big faces seated all around, in the order of play, and the middle left to the game. */
import { useEffect, useRef, type ReactNode } from 'react';
import { AVATAR_COLORS, Avatar, useFace } from '../ui/Avatar';
import { OnTv, useTv } from './on';
import { painting } from '../ui/portraits';
import './table.css';
import './games.css';

export { OnTv, useTv };

/** Nobody can press a button on the TV: the result of a round leaves by itself, sooner when the players have gone on (`rev`: the table's number). */
export function useTvClose(open: unknown, close: () => void, rev: number) {
  const tv = useTv();
  const since = useRef({ at: 0, rev: 0 });
  useEffect(() => {
    if (tv && open) since.current = { at: Date.now(), rev };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tv, open]);
  const on = rev !== since.current.rev;
  useEffect(() => {
    if (!tv || !open) return;
    const id = setTimeout(close, Math.max(0, since.current.at + (on ? 4500 : 9000) - Date.now()));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tv, open, on]);
}

/** How many sit on the left, at the top, on the right. The sides first: what is played in the middle needs the height. */
const PLACES: Record<number, [number, number, number]> = { 1: [1, 0, 0], 2: [1, 0, 1], 3: [1, 1, 1], 4: [2, 0, 2], 5: [2, 1, 2], 6: [3, 0, 3], 7: [3, 1, 3], 8: [3, 2, 3], 9: [3, 3, 3], 10: [3, 4, 3] };

export interface TvPlayer {
  id: string;
  name: string;
  /** small, after the name: heats won */
  mark?: ReactNode;
  color: number;
  /** whose turn it is */
  active?: boolean;
  /** about to win, in danger: a red plate */
  hot?: boolean;
  away?: boolean;
  /** the large number on the plate, and what stands before it */
  big?: ReactNode;
  /** the number jumps when this changes */
  beat?: number;
  small?: ReactNode;
  flag?: ReactNode;
  /** next to the face: a shield, a pile of cards */
  beside?: ReactNode;
  /** last line of the plate */
  under?: ReactNode;
  className?: string;
}

export function TvTable({ players, children }: { players: TvPlayer[]; children: ReactNode }) {
  const n = players.length;
  const [left, top, right] = PLACES[n] ?? PLACES[10]!;
  // clockwise from the bottom of the left side: up, along the top, down the right side
  const sides = [
    ['left', players.slice(0, left).reverse()],
    ['top', players.slice(left, left + top)],
    ['right', players.slice(left + top, left + top + right)],
  ] as const;
  return (
    <div className="tvt" data-n={n} data-side={left} data-top={top}>
      {sides.map(([side, who]) => who.length > 0 && (
        <div key={side} className={'tvt-side is-' + side}>
          {who.map((p) => (
            <Seat key={p.id} p={p} />
          ))}
        </div>
      ))}
      <div className="tvt-middle">{children}</div>
    </div>
  );
}

function Seat({ p }: { p: TvPlayer }) {
  const face = useFace(p.color);
  return (
    <div className={'tvt-seat' + (p.active ? ' is-active' : '') + (p.hot ? ' is-hot' : '') + (p.away ? ' is-away' : '') + (p.beside ? ' has-beside' : '') + (p.className ? ' ' + p.className : '')} data-seat={p.id} style={{ ['--c' as any]: AVATAR_COLORS[p.color % AVATAR_COLORS.length] }}>
      <span className="tvt-head">
        <span className="tvt-face">
          <i />
          {face ? <img src={painting(face)} alt="" draggable={false} /> : <Avatar name={p.name} color={p.color} size={96} />}
        </span>
        {p.beside && <span className="tvt-beside">{p.beside}</span>}
      </span>
      <span className="tvt-plate">
        <b className="tvt-name">
          {p.name}
          {p.mark}
        </b>
        {(p.big !== undefined || p.small) && (
          <span className="tvt-line">
            {p.big !== undefined && <strong key={p.beat}>{p.big}</strong>}
            {p.small && <small>{p.small}</small>}
          </span>
        )}
        {p.under && <span className="tvt-under">{p.under}</span>}
      </span>
      {p.flag && <span className="tvt-flag">{p.flag}</span>}
    </div>
  );
}

/** A small card to count by. */
export const MiniCard = () => <i className="tvt-mini" aria-hidden />;
