import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { PublicPlayer } from '../../shared/types';
import { avatarDef, isAvatar } from '../../shared/avatars';
import { useTv } from '../tv/on';
import { painting, portrait } from './portraits';

export const AVATAR_COLORS = ['#e8b64a', '#4fb3e8', '#5ccf8f', '#e86f6f', '#b48cff', '#ff9f5a', '#4fd1c5', '#f06fb4', '#9fb34f', '#8a9bff'];

/** Who sits behind each seat colour (colours are unique at a table). */
const Faces = createContext<ReadonlyMap<number, string>>(new Map());
export function FacesProvider({ players, children }: { players: PublicPlayer[]; children: ReactNode }) {
  // former players first: a seat taken since then wins
  const key = players.map((p) => `${p.color}:${p.avatar ?? ''}`).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const map = useMemo(() => new Map(players.filter((p) => isAvatar(p.avatar)).map((p) => [p.color, p.avatar!])), [key]);
  return <Faces.Provider value={map}>{children}</Faces.Provider>;
}

/** The painted person behind a seat colour, if any. */
export const useFace = (color: number) => useContext(Faces).get(color);

export function Avatar({ name, color, size = 36 }: { name: string; color: number; size?: number }) {
  const c = AVATAR_COLORS[color % AVATAR_COLORS.length];
  const face = useContext(Faces).get(color);
  const tv = useTv();
  if (face)
    return (
      <span className="avatar avatar-face" style={{ width: size, height: size, ['--c' as any]: c }} data-face={avatarDef(face)!.id} aria-hidden>
        <img src={tv ? painting(face) : portrait(face)} alt="" draggable={false} />
      </span>
    );
  if (name.startsWith('🤖')) {
    // Robots: a steel face with glowing eyes, a grille mouth and an antenna, in the seat colour.
    return (
      <span className="avatar avatar-bot" style={{ width: size, height: size, ['--c' as any]: c }} aria-hidden>
        <span className="bot-eyes" />
        <span className="bot-mouth" />
      </span>
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42, ['--c' as any]: c }} aria-hidden>
      {initials || '?'}
    </span>
  );
}
