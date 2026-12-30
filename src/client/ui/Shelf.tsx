/** The shelf: every family game side by side, on the phones and on the TV. The host chooses, the others say what they would like. */
import { useEffect, useRef } from 'react';
import type { ClientMsg, RoomSnapshot } from '../../shared/types';
import { CLIENT_GAMES, clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { sfx } from '../sound/sound';
import { Avatar } from './Avatar';
import { GAMES } from '../../games/registry';
import { REMOTE } from '../../shared/site';
import { Pad, PadButton } from '../pad/Pad';
import { usePadFits, usePadOn } from '../pad/point';
import { myOptions } from './mine';
import './shelf.css';

const FAMILY = CLIENT_GAMES.filter((g) => !g.solo), SOLO = CLIENT_GAMES.filter((g) => g.solo);
const bare = (s: string) => s.replace(/^🤖\s*/, '');

export const ShelfIcon = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
    <path fill="currentColor" d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z" />
  </svg>
);

/** The games as pictures. Without `onPick` (TV) they are only looked at. */
export function ShelfGrid({ snap, onPick }: { snap: RoomSnapshot; onPick?(gameId: string): void }) {
  const { t } = useI18n();
  const people = snap.players.filter((p) => !p.bot).length;
  const host = !!snap.players.find((p) => p.id === snap.you)?.isHost;
  const row = (games: typeof CLIENT_GAMES, cols: number) => (
    <ul className={'shelf' + (games === SOLO ? ' is-solo' : '')} data-pad-cols={cols}>
      {games.map((g) => {
        const fans = snap.players.filter((p) => snap.wishes?.[p.id] === g.id);
        const full = !g.solo && people > g.maxPlayers;
        const on = snap.gameId === g.id;
        const mine = snap.wishes?.[snap.you] === g.id;
        const inside = (
          <>
            <span className="shelf-pic">
              <span className="shelf-cover">
                <g.Cover />
              </span>
            </span>
            <b className="shelf-name">{t(`${g.id}.name`)}</b>
            {full && <small className="shelf-full">{t('shelf.max', { n: g.maxPlayers })}</small>}
            {fans.length > 0 && (
              <span className="shelf-fans" data-testid={`fans-${g.id}`}>
                {fans.map((p) => (
                  <Avatar key={p.id} name={p.name} color={p.color} size={30} />
                ))}
              </span>
            )}
          </>
        );
        const cls = 'shelf-game' + (on ? ' is-on' : '') + (full ? ' is-full' : '') + (mine ? ' is-mine' : '');
        return (
          <li key={g.id} style={{ ['--accent' as any]: g.accent }}>
            {onPick ? (
              <button type="button" className={cls} disabled={full} aria-pressed={host ? on : mine} onClick={() => onPick(g.id)} data-testid={`pick-${g.id}`}>
                {inside}
              </button>
            ) : (
              <div className={cls} data-pick={`pick-${g.id}`}>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      {row(FAMILY, 4)}
      <p className="shelf-alone">
        <b>{t('home.soloTitle')}</b> {t('shelf.solo')}
      </p>
      {row(SOLO, 5)}
    </>
  );
}

/** On a phone: the shelf in a window. The host's tap lights the game up everywhere at once. */
export function Shelf({ snap, send, onClose, onLeave }: { snap: RoomSnapshot; send(m: ClientMsg): void; onClose(): void; onLeave?(): void }) {
  const { t } = useI18n();
  const host = snap.players.find((p) => p.isHost);
  const isHost = host?.id === snap.you;
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onClose]);
  const body = useRef<HTMLDivElement>(null);
  const tv = usePadFits(snap);
  const pad = usePadOn() && tv;
  const n = snap.players.length;
  // with a gamepad the eyes are on the TV: the game starts at once
  const take = () => (pad && isHost && n >= GAMES[snap.gameId]!.minPlayers ? send({ t: 'start' }) : onClose());
  const pick = (gameId: string) => {
    sfx('pick');
    if (!isHost) send({ t: 'wish', gameId: snap.wishes?.[snap.you] === gameId ? null : gameId });
    else if (gameId !== snap.gameId) send({ t: 'setGame', gameId, options: myOptions(gameId) });
    // the lit game chosen once more on the controller: that one, let's play (Martin, 2026-12-29: "It says choosing a game but you can't choose")
    else if (pad) take();
  };
  return (
    <div className="modal-back shelf-back" onClick={onClose}>
      <div className="modal shelf-modal" role="dialog" aria-modal aria-label={t('shelf.title')} onClick={(e) => e.stopPropagation()} data-testid="shelf">
        <h2 className="modal-title">{t('shelf.title')}</h2>
        {tv && !pad && <PadButton />}
        {pad && <Pad root={body} send={send} active beat={snap.rev} waiting="" open tall head={t('shelf.title')} title={t(`${snap.gameId}.name`)} fixed={REMOTE} menu={
          <>
            <button className="btn btn-ghost" data-shut onClick={onClose} data-testid="shelf-back">
              {t('shelf.back')}
            </button>
            {onLeave && (
              <button className="btn btn-ghost" data-shut onClick={onLeave} data-testid="shelf-leave">
                {t('pad.leave')}
              </button>
            )}
          </>
        } />}
        <div className="shelf-body" ref={body}>
        <p className="muted shelf-sub">{isHost ? t('shelf.host') : t('shelf.guest', { name: host?.name ?? '' })}</p>
        <div className="shelf-scroll">
          <ShelfGrid snap={snap} onPick={pick} />
        </div>
        <button className="btn btn-gold btn-big shelf-ok" onClick={take} data-testid="shelf-ok">
          {isHost ? t('shelf.take', { game: t(`${snap.gameId}.name`) }) : t('shelf.done')}
        </button>
        </div>
      </div>
    </div>
  );
}

/** In the lobby: what the others would like. The host takes one with a tap. */
export function Wishes({ snap, send }: { snap: RoomSnapshot; send(m: ClientMsg): void }) {
  const { t } = useI18n();
  const isHost = !!snap.players.find((p) => p.id === snap.you)?.isHost;
  const list = snap.players.filter((p) => snap.wishes?.[p.id] && snap.wishes[p.id] !== snap.gameId && clientGame(snap.wishes[p.id]!));
  if (!list.length) return null;
  const people = snap.players.filter((p) => !p.bot).length;
  return (
    <div className="wishes" data-testid="wishes">
      {list.map((p) => {
        const g = snap.wishes![p.id]!;
        return (
          <button key={p.id} type="button" className="wish" disabled={!isHost || !clientGame(g)!.solo && people > clientGame(g)!.maxPlayers} onClick={() => send({ t: 'setGame', gameId: g, options: myOptions(g) })}>
            <Avatar name={p.name} color={p.color} size={30} />
            {t('shelf.wishes', { name: bare(p.name), game: t(`${g}.name`) })}
          </button>
        );
      })}
    </div>
  );
}
