import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import type { ClientMsg, HostMsg, RoomSnapshot } from '../../shared/types';
import { MAX_PLAYERS } from '../../shared/types';
import { GAMES } from '../../games/registry';
import { joinRoom, type RoomLink } from '../../net/peer';
import { clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { inviteUrl } from '../screens/Lobby';
import { silence, startSound } from '../sound/sound';
import { Avatar, AVATAR_COLORS, FacesProvider } from '../ui/Avatar';
import { BragShow, preloadBrag, type BragItem } from '../ui/Brag';
import { Brand } from '../ui/Brand';
import { FloatingReactions } from '../ui/Chat';
import { EndStage, preloadPodium } from '../ui/Podium';
import { placeEmoji, ranking } from '../ui/ranking';
import { OPEN_GAMES, PadBar, setPoint } from '../pad/point';
import { ShelfGrid } from '../ui/Shelf';
import { OnTv } from './table';
import './tv.css';

/** Tables of cards and dice are enlarged as far as they fit (the others already fill the screen). Needs the `zoom` of browsers since
 *  2024, which measures and draws in the same pixels; older ones keep the plain size. */
const ENLARGED = new Set(['surpass', 'jokero', 'trento', 'greedy', 'cascade']);
const MOST = 1.8;
const canZoom = 'currentCSSZoom' in Element.prototype;

const bare = (s: string) => s.replace(/^🤖\s*/, '');

/** Where the table comes from: the phone that holds this page (`app`), or the network. */
function plugIn(table: string, on: { msg(m: HostMsg): void; closed(reason: string): void }): Pick<RoomLink, 'send' | 'close'> {
  if (table !== 'app')
    return joinRoom(
      { code: table, name: '', watch: true },
      {
        onSnapshot: (snap) => on.msg({ t: 'snapshot', snap }),
        onReact: (from, emoji, id) => on.msg({ t: 'react', from, emoji, id }),
        onBrag: (from, id) => on.msg({ t: 'brag', from, id }),
        onPad: (from, pad) => on.msg({ t: 'pad', from, pad }),
        onLive: (data) => on.msg({ t: 'live', data }),
        onError: () => {},
        onStatus: () => {},
        onClosed: on.closed,
      },
    );
  const top = window.parent as Window & { __mbTvIn?: (json: string) => void; MBTvScreen?: { say(json: string): void } };
  const send = (m: ClientMsg) => top.MBTvScreen?.say(JSON.stringify(m));
  top.__mbTvIn = (json) => on.msg(JSON.parse(json));
  send({ t: 'watch' });
  return { send, close: () => void delete top.__mbTvIn };
}

/** What everybody sees on the TV: the same boards as on the phones, as somebody without a seat sees them. */
export function TvScreen({ table }: { table: string }) {
  const { t } = useI18n();
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [brag, setBrag] = useState<BragItem | null>(null);
  const [floats, setFloats] = useState<{ id: number; from: string; emoji: string }[]>([]);
  const link = useRef<Pick<RoomLink, 'send' | 'close'> | null>(null);
  const last = useRef<RoomSnapshot | null>(null);
  const ears = useRef(new Set<(data: unknown) => void>());
  const live = useCallback((fn: (data: unknown) => void) => {
    ears.current.add(fn);
    return () => void ears.current.delete(fn);
  }, []);
  // a board may ask for what it missed; everything else is a player's business
  const send = useCallback((m: ClientMsg) => void (m.t === 'sync' && link.current?.send(m)), []);

  useEffect(() => {
    if (table === 'app') silence();
    else startSound();
    const id = setTimeout(() => setSlow(true), 12000);
    const l = plugIn(table, {
      closed: (reason) => setClosed(reason),
      msg: (m) => {
        if (m.t === 'snapshot') setSnap((last.current = m.snap));
        else if (m.t === 'live') ears.current.forEach((f) => f(m.data));
        else if (m.t === 'pad') setPoint(m.from, m.pad);
        else if (m.t === 'closed') setClosed(m.reason);
        else if (m.t === 'react') {
          setFloats((xs) => [...xs.slice(-11), { id: m.id, from: m.from, emoji: m.emoji }]);
          setTimeout(() => setFloats((xs) => xs.filter((x) => x.id !== m.id)), 2600);
        } else if (m.t === 'brag') {
          const s = last.current, p = s?.players.find((x) => x.id === m.from);
          if (s?.status === 'playing' && p?.avatar) setBrag((b) => b ?? { key: `${s.code}.${m.id}`, avatar: p.avatar!, name: bare(p.name), from: -1 });
        }
      },
    });
    link.current = l;
    const moved = () => window.parent.dispatchEvent(new Event('tv-moved'));
    addEventListener('pointermove', moved);
    return () => {
      clearTimeout(id);
      removeEventListener('pointermove', moved);
      l.close();
    };
  }, [table]);

  useEffect(() => {
    if (closed) window.parent.postMessage({ tv: 'closed' }, location.origin);
  }, [closed]);

  /* ---------- as large as possible, but everything in sight ---------- */
  const main = useRef<HTMLElement>(null);
  const screen = !snap ? '' : snap.status === 'lobby' ? 'lobby' : 'game:' + snap.gameId + snap.players.length;
  useEffect(() => {
    if (!screen) return;
    window.parent.postMessage({ tv: 'fresh', min: screen.startsWith('game:loto') ? 1100 : 0 }, location.origin);
    let over = 0, zoom = 1, was = Infinity;
    const tooBig = (el: HTMLElement) => el.scrollHeight > el.clientHeight + 3 || el.scrollWidth > el.clientWidth + 3;
    /** the largest size, not above `from`, at which nothing is cut */
    const enlarge = (el: HTMLElement, from: number) => {
      for (zoom = from; ; zoom = Math.max(1, zoom - 0.05)) {
        el.style.setProperty('--tv-zoom', zoom.toFixed(2));
        if (zoom === 1 || !tooBig(el)) return;
      }
    };
    const grows = canZoom && ENLARGED.has(screen.slice(5).replace(/\d+$/, ''));
    main.current?.style.removeProperty('--tv-zoom');
    if (grows && main.current) enlarge(main.current, MOST);
    const id = setInterval(() => {
      const el = main.current;
      if (!el) return;
      // twice in a row: a card in the air is not a table that is too big
      over = tooBig(el) ? over + 1 : 0;
      if (over < 2) return;
      over = 0;
      if (zoom > 1) return enlarge(el, zoom);
      // a table that grows with the room it gets would become smaller and smaller on the screen, and never fit
      const by = Math.max(el.scrollHeight / el.clientHeight, el.scrollWidth / el.clientWidth);
      if (by > was - 0.005 && by < 1.12) return;
      was = by;
      window.parent.postMessage({ tv: 'grow', by: by ** 0.6 }, location.origin);
    }, 300);
    return () => clearInterval(id);
  }, [screen]);

  /* ---------- the winners' show and the players' shows ---------- */
  const [saw, setSaw] = useState(false);
  const playing = snap?.status === 'playing';
  const faces = snap?.players.map((p) => p.avatar ?? '').join(' ') ?? '';
  useEffect(() => {
    if (!playing) return setBrag(null);
    setSaw(true);
    const a = setTimeout(preloadPodium, 4000), b = setTimeout(() => faces.split(' ').forEach(preloadBrag), 3000);
    return () => (clearTimeout(a), clearTimeout(b));
  }, [playing, faces]);
  const ranks = useMemo(() => (snap?.status === 'ended' ? ranking(snap) : []), [snap]);

  if (closed || !snap)
    return (
      <div className="tv tv-plain" data-testid="tv-wait">
        <Brand />
        {closed ? <p>{t(closed === 'closed.hostLeft' ? 'tv.closed' : closed)}</p> : (
          <>
            <div className="spinner" />
            <p>{t('tv.connecting', { code: table === 'app' ? '' : table })}</p>
            {slow && <p className="muted">{t('tv.slow')}</p>}
          </>
        )}
      </div>
    );

  const everyone = [...snap.players, ...(snap.former ?? [])];
  const byId = new Map(everyone.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? '—';
  const color = (id: string) => byId.get(id)?.color ?? 0;
  const cg = clientGame(snap.gameId)!;
  const host = bare(snap.players.find((p) => p.isHost)?.name ?? '');
  const winners = snap.winners ?? [];
  const reason = (snap.view as { end?: { reason?: string } } | null)?.end?.reason;

  return (
    <FacesProvider players={everyone}>
      <div className={'tv is-' + snap.status} data-game={snap.gameId} data-over={snap.status === 'ended' || undefined}>
        <header className="tv-bar">
          <Brand small />
          <b className="tv-name">{t(snap.status === 'lobby' ? 'shelf.title' : `${snap.gameId}.name`)}</b>
          <span className="tv-code">{snap.status === 'lobby' ? '' : snap.code}</span>
        </header>
        <main className={snap.status === 'lobby' ? 'tv-main' : 'tv-main felt'} ref={main}>
          {snap.status === 'lobby' ? <TvLobby snap={snap} host={host} /> : <OnTv.Provider value={true}><cg.Board key={snap.gameId} snap={{ ...snap, players: everyone }} send={send} live={live} playerName={name} playerColor={color} /></OnTv.Provider>}
        </main>
        {snap.status !== 'ended' && <PadBar quiet={snap.status === 'lobby' || !OPEN_GAMES.has(snap.gameId)} root={main} name={(id) => bare(name(id))} color={color} />}
        {snap.status === 'ended' && (
          <EndStage live={saw} wait={(snap.view as { endWait?: number } | null)?.endWait} data={{ gameId: snap.gameId, you: '', entries: ranks.map((r) => ({ ...r, name: name(r.id), color: AVATAR_COLORS[color(r.id) % AVATAR_COLORS.length]!, avatar: byId.get(r.id)?.avatar })) }}>
            <div className="modal end" data-testid="tv-end">
              {winners[0] && <Avatar name={name(winners[0])} color={color(winners[0])} size={84} />}
              <h2 className="end-title">{winners.length ? t('end.wins', { name: winners.map((w) => bare(name(w))).join(', ') }) : t('end.draw')}</h2>
              {winners.length > 0 && <p className="pod-trophy">{t(`trophy.${snap.gameId}`)}</p>}
              {reason && <p className="end-reason">{t(`${snap.gameId}.end.${reason}`)}</p>}
              {ranks.length > 1 && (
                <ol className="end-standings">
                  {ranks.map((r) => (
                    <li key={r.id}>
                      <span className="end-place">{placeEmoji(r.place) || r.place}</span>
                      <span className="end-name">{bare(name(r.id))}</span>
                      <b>{r.score}</b>
                    </li>
                  ))}
                </ol>
              )}
              <p className="muted">{t('tv.again', { name: host })}</p>
            </div>
          </EndStage>
        )}
        <FloatingReactions items={floats} name={name} />
        {brag && playing && <BragShow key={brag.key} item={brag} onDone={() => setBrag(null)} />}
      </div>
    </FacesProvider>
  );
}

/** Between two games: who is here and how to join, and every game there is. The one chosen on the host's phone lights up. */
function TvLobby({ snap, host }: { snap: RoomSnapshot; host: string }) {
  const { t } = useI18n();
  const cg = clientGame(snap.gameId)!;
  const game = GAMES[snap.gameId]!;
  const max = Math.min(MAX_PLAYERS, game.maxPlayers);
  const url = inviteUrl(snap.code);
  const qr = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    return q.createDataURL(8, 16);
  }, [url]);
  const n = snap.players.length;
  const enough = n >= game.minPlayers;
  return (
    <div className="tv-lobby" data-testid="tv-lobby">
      <section className="tv-invite">
        <h1>{t('tv.join')}</h1>
        <img className="tv-qr" src={qr} alt="" />
        <div className="code" data-testid="tv-code">
          {snap.code.split('').map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </div>
        <h2>{t('tv.seats', { n: `${n} / ${max}` })}</h2>
        <ul className={'tv-seats' + (n > 6 ? ' is-many' : '')}>
          {snap.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'is-away'}>
              <Avatar name={p.name} color={p.color} size={n > 6 ? 38 : 52} />
              <b>{bare(p.name)}</b>
            </li>
          ))}
        </ul>
      </section>
      <section className="tv-shelf">
        <ShelfGrid snap={snap} />
        <div className="tv-chosen" key={snap.gameId} data-pick="shelf-ok">
          <h2 data-testid="tv-game">{t(`${snap.gameId}.name`)}</h2>
          <p>{t(`${snap.gameId}.pitch`)}</p>
          <p className="tv-next">
            <span className="pulse" /> {enough ? t('tv.ready', { name: host }) : t('tv.wait')} · {t('home.minutes', { n: cg.minutes })}
          </p>
        </div>
        <p className="tv-how">{t('shelf.tv', { name: host })}</p>
      </section>
    </div>
  );
}
