import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomSnapshot } from '../shared/types';
import { hostRoom, joinRoom, lastSession, savedHostRoom, type LinkStatus, type RoomLink } from '../net/peer';
import { soloRoom } from '../net/solo';
import { clientGame } from './games/registry';
import { useI18n } from './i18n';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './screens/GameScreen';
import { Toasts, useToasts } from './ui/Toasts';
import { Chat, FloatingReactions } from './ui/Chat';

export function App() {
  const { t } = useI18n();
  const [link, setLink] = useState<RoomLink | null>(null);
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [status, setStatus] = useState<LinkStatus>('closed');
  const [notice, setNotice] = useState<string | null>(null);
  const toasts = useToasts();
  const push = toasts.push;
  const linkRef = useRef<RoomLink | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [floats, setFloats] = useState<{ id: number; from: string; emoji: string }[]>([]);
  const onReact = useCallback((from: string, emoji: string, id: number) => {
    setFloats((xs) => [...xs.slice(-11), { id, from, emoji }]);
    setTimeout(() => setFloats((xs) => xs.filter((x) => x.id !== id)), 2600);
  }, []);

  const events = useCallback(
    () => ({
      onSnapshot: (s: RoomSnapshot) => setSnap(s),
      onReact,
      onError: (key: string) => push(key),
      onStatus: (s: LinkStatus) => setStatus(s),
      onClosed: (reason: string) => {
        linkRef.current = null;
        setLink(null);
        setSnap(null);
        setNotice(reason);
        history.replaceState(null, '', location.pathname);
      },
      onWelcome: (_id: string, _tok: string, code: string) => {
        const url = `${location.pathname}?t=${code}`;
        if (location.search !== `?t=${code}`) history.replaceState(null, '', url);
      },
    }),
    [push, onReact],
  );

  const open = (l: RoomLink) => {
    linkRef.current = l;
    setLink(l);
    setNotice(null);
  };

  const create = (gameId: string, name: string) => open(hostRoom({ gameId, name }, events()));
  const solo = (gameId: string, name: string) => {
    history.replaceState(null, '', `${location.pathname}?solo=${gameId}`);
    open(soloRoom({ gameId, name: name || 'Solo' }, events()));
  };
  const join = (code: string, name: string) => open(joinRoom({ code, name }, events()));
  const resume = () => {
    const last = lastSession();
    if (!last) return;
    const name = localStorage.getItem('tgos.name') || '';
    if (last.role === 'host') {
      const saved = savedHostRoom(last.code);
      if (saved) open(hostRoom({ gameId: saved.gameId, name, restore: saved }, events()));
    } else join(last.code, name);
  };
  const leave = () => {
    linkRef.current?.close();
    linkRef.current = null;
    setLink(null);
    setSnap(null);
    history.replaceState(null, '', location.pathname);
  };

  // A reload while at a table takes you straight back to it.
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('t')?.toUpperCase();
    const last = lastSession();
    const alone = new URLSearchParams(location.search).get('solo');
    if (alone && clientGame(alone)?.solo) solo(alone, localStorage.getItem('tgos.name') || '');
    else if (code && last?.code === code) resume();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let screen;
  if (!link) {
    screen = <Home onCreate={create} onSolo={solo} onJoin={join} onResume={resume} notice={notice} clearNotice={() => setNotice(null)} />;
  } else if (!snap) {
    screen = (
      <div className="connecting">
        <div className="spinner" />
        <p>{t(status === 'reconnecting' ? 'status.reconnecting' : 'status.connecting')}</p>
        <button className="btn btn-ghost" onClick={leave}>
          {t('room.leave')}
        </button>
      </div>
    );
  } else if (snap.status === 'lobby') {
    screen = <Lobby snap={snap} link={link} onLeave={leave} />;
  } else {
    screen = <GameScreen snap={snap} link={link} onLeave={leave} />;
  }

  return (
    <>
      {link && status === 'reconnecting' && snap && <div className="netbar">{t('status.reconnecting')}</div>}
      {screen}
      {link && snap && !clientGame(snap.gameId)?.solo && (
        <>
          <Chat snap={snap} send={(m) => link.send(m)} open={chatOpen} setOpen={setChatOpen} />
          <FloatingReactions items={floats} name={(id) => snap.players.find((p) => p.id === id)?.name ?? ''} />
        </>
      )}
      <Toasts items={toasts.items} />
    </>
  );
}
