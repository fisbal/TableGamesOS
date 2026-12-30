import { onAppLink } from './ui/applink';
import { cleanName, type SavedRoom } from '../net/host';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMsg, RoomSnapshot } from '../shared/types';
import { forgetTables, hostRoom, joinRoom, lastSession, savedHostRoom, type LinkStatus, type RoomLink, type VoiceMsg } from '../net/peer';
import { soloRoom } from '../net/solo';
import { CLIENT_GAMES, clientGame } from './games/registry';
import { useI18n } from './i18n';
import { keepFresh } from './fresh';
import { Home } from './screens/Home';
import { RemoteHome } from './remote/RemoteHome';
import { RemoteLobby } from './remote/RemoteLobby';
import { Console } from './remote/Console';
import { usePadOn } from './pad/point';
import { REMOTE } from '../shared/site';
import { topWindow } from './desk';
import { callBox } from '../net/tvbox';
import { markSent } from './tv/TvButton';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './screens/GameScreen';
import { Toasts, useToasts } from './ui/Toasts';
import { Chat, FloatingReactions } from './ui/Chat';
import { FacesProvider } from './ui/Avatar';
import { BragShow, preloadBrag, type BragItem } from './ui/Brag';
import { myAvatar, myOptions } from './ui/mine';
import { SpeakingNow, type VoiceKit } from './ui/Voice';
import { tv } from './tv/phone';
import { hush, preloadMusic, sfx, startSound, tableOnTv } from './sound/sound';
import { LiveVoice } from './voice/live';
import { ClipPlayer } from './voice/clips';

startSound();

/** the game's own icon or app: one window, so nobody else can be at that table with it */
const installed = () => location.hostname === 'appassets.androidplatform.net' || topWindow.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || !!(topWindow.navigator as { standalone?: boolean }).standalone;
const BACK_MS = 15 * 60_000;

type Aim = { n: string; playing: boolean };

export function App() {
  const { t, lang } = useI18n();
  const [link, setLink] = useState<RoomLink | null>(null);
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [status, setStatus] = useState<LinkStatus>('closed');
  const [notice, setNotice] = useState<string | null>(null);
  /** this controller waits for its owner's yes, given on their other device */
  const [hold, setHold] = useState(false);
  /** a controller asks to play for this person's seat */
  const [twin, setTwin] = useState('');
  /** a guest's view of the phone that runs the table: it shows another app */
  const [hostAway, setHostAway] = useState(false);
  const toasts = useToasts();
  const push = toasts.push;
  const linkRef = useRef<RoomLink | null>(null);
  // small, frequent news of a live game (a line being drawn) goes straight to its board
  const liveRef = useRef(new Set<(data: unknown) => void>());
  const live = useCallback((fn: (data: unknown) => void) => {
    liveRef.current.add(fn);
    return () => void liveRef.current.delete(fn);
  }, []);
  const [chatOpen, setChatOpen] = useState(false);
  const [floats, setFloats] = useState<{ id: number; from: string; emoji: string }[]>([]);
  const onReact = useCallback((from: string, emoji: string, id: number) => {
    setFloats((xs) => [...xs.slice(-11), { id, from, emoji }]);
    setTimeout(() => setFloats((xs) => xs.filter((x) => x.id !== id)), 2600);
  }, []);

  // The shelf of games, open on this phone: between two games, or as soon as the table is.
  const [shelf, setShelf] = useState(false);
  const shelfRef = useRef(false);
  shelfRef.current = shelf;

  // A very good move: that player's android walks in and shows off.
  const [brag, setBrag] = useState<BragItem | null>(null);
  const onBrag = useCallback((from: string, id: number) => {
    const s = snapRef.current;
    const p = s?.players.find((x) => x.id === from);
    if (!s || !p?.avatar || s.status !== 'playing' || document.hidden) return;
    const name = p.name.replace(/^🤖\s*/, '');
    setBrag((b) => b ?? { key: `${s.code}.${id}`, avatar: p.avatar!, name, from: from === s.you ? 1 : -1 });
  }, []);

  // Voice belongs to one table: a new one for each link.
  const [voice, setVoice] = useState<VoiceKit | null>(null);
  const [voiceErr, setVoiceErr] = useState<string | null>(null);
  const voiceRef = useRef<VoiceKit | null>(null);
  const endVoice = useCallback((tell: boolean) => {
    voiceRef.current?.live.leave(tell);
    voiceRef.current?.clips.close();
    voiceRef.current = null;
    setVoice(null);
    setVoiceErr(null);
  }, []);

  // people come first: music and effects are quieter while anybody talks
  useEffect(() => {
    if (!voice) return;
    const see = () => {
      hush('call', voice.live.get().mode !== 'off');
      const c = voice.clips.get();
      hush('clip', !!c.id && !c.loading);
    };
    const a = voice.live.subscribe(see), b = voice.clips.subscribe(see);
    return () => {
      a();
      b();
      hush('call', false);
      hush('clip', false);
    };
  }, [voice]);

  /** the TV whose table the controller is joining */
  const aim = useRef<Aim | null>(null);
  const freshRef = useRef((_: string) => {});
  const events = useCallback(
    () => ({
      onTwin: setTwin,
      onHold: () => setHold(true),
      onHostAway: setHostAway,
      onSnapshot: (s: RoomSnapshot) => {
        setSnap(s);
        voiceRef.current?.live.update(s);
      },
      onVoice: (m: VoiceMsg) => (m.t === 'rtc' ? voiceRef.current?.live.signal(m.from, m.data) : voiceRef.current?.clips.take(m)),
      onReact,
      onBrag,
      onLive: (data: unknown) => liveRef.current.forEach((f) => f(data)),
      onError: (key: string) => push(key),
      onStatus: (s: LinkStatus) => setStatus(s),
      onClosed: (reason: string) => {
        endVoice(false);
        // the table ran on this very device, and nobody else runs it now: it opens again as it was
        const mine = reason === 'err.noRoom' && linkRef.current ? savedHostRoom(linkRef.current.code) : null;
        if (mine) return againRef.current(mine);
        // a TV that answers can always be used: the table it still showed is gone, so it gets a new one. A game that was going on is left to the player
        const to = aim.current;
        aim.current = null;
        if (reason === 'err.noRoom' && to && !to.playing) {
          push('remote.fresh');
          return freshRef.current(to.n);
        }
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
    [push, onReact, onBrag, endVoice],
  );

  const open = (l: RoomLink) => {
    linkRef.current = l;
    setHold(false);
    setTwin('');
    setHostAway(false);
    endVoice(false);
    const send = (m: ClientMsg) => l.send(m);
    voiceRef.current = { live: new LiveVoice(send, setVoiceErr), clips: new ClipPlayer(send) };
    setVoice(voiceRef.current);
    setLink(l);
    setShelf(false);
    setNotice(null);
  };

  const create = (gameId: string, name: string) => open(hostRoom({ gameId, name, avatar: myAvatar(), options: myOptions(gameId) }, events()));
  const together = (name: string) => {
    create(CLIENT_GAMES[0]!.id, name);
    setShelf(true);
  };
  // the controller: a new table for that TV, which shows it as soon as the table is there
  const forTv = useRef('');
  const onTv = (n: string, name: string) => {
    forTv.current = n;
    together(name);
  };
  const tableUp = !!link?.isHost && status === 'open';
  useEffect(() => {
    const n = forTv.current;
    if (!link) forTv.current = '';
    if (!tableUp || !n || !link) return;
    forTv.current = '';
    const { code } = link;
    void callBox(n, { t: 'show', code, lang }).then(({ r }) => (r === 'ok' ? markSent(code, n) : linkRef.current?.code === code && push('tv.send.' + r)));
  }, [link, tableUp, lang, push]);
  const solo = (gameId: string, name: string) => {
    history.replaceState(null, '', `${location.pathname}?solo=${gameId}`);
    open(soloRoom({ gameId, name: name || 'Solo', avatar: myAvatar() }, events()));
  };
  const join = (code: string, name: string, tv?: Aim) => {
    aim.current = tv ?? null;
    open(joinRoom({ code, name, avatar: myAvatar() }, events()));
  };
  const resume = () => {
    const last = lastSession();
    if (!last) return;
    const name = cleanName(localStorage.getItem('tgos.name'));
    if (last.role === 'host') {
      const saved = savedHostRoom(last.code);
      if (saved) return open(hostRoom({ gameId: saved.gameId, name, avatar: myAvatar(), restore: saved }, events()));
      // nothing kept of that table: say so, and do not offer it again (the button did nothing, 2026-12-29)
      localStorage.removeItem('tgos.last');
      history.replaceState(null, '', location.pathname);
      setNotice('err.noRoom');
    } else join(last.code, name);
  };
  // the controller of the host: it may be put down, or close the table
  const boss = !!link && (link.isHost || (!!snap?.twin && !!snap.players.find((p) => p.id === snap.you)?.isHost));
  freshRef.current = (n) => onTv(n, cleanName(localStorage.getItem('tgos.name')));
  const againRef = useRef((_: SavedRoom) => {});
  againRef.current = (saved) => open(hostRoom({ gameId: saved.gameId, name: cleanName(localStorage.getItem('tgos.name')), avatar: myAvatar(), restore: saved }, events()));
  /** the way out that always works: no table, no question, the first page (Martin, 2026-12-29: "We need to have a reset we are locked") */
  const reset = () => {
    leave();
    forgetTables();
    // the goodbye needs a moment on its way, or the TV keeps the table for a while
    setTimeout(() => location.replace(location.pathname), 300);
  };
  const leave = () => {
    setAskLeave(false);
    endVoice(true);
    linkRef.current?.close();
    linkRef.current = null;
    setLink(null);
    setSnap(null);
    history.replaceState(null, '', location.pathname);
  };

  // Back: the ← button and the phone's back gesture ask before leaving a game.
  const [askLeave, setAskLeave] = useState(false);
  const snapRef = useRef<RoomSnapshot | null>(null);
  snapRef.current = snap;
  const chatRef = useRef(false);
  chatRef.current = chatOpen;
  const askRef = useRef(false);
  askRef.current = askLeave;
  const requestLeave = useCallback(() => {
    const s = snapRef.current;
    const me = s?.players.find((p) => p.id === s.you);
    if (!s || s.code === 'SOLO' || (s.status === 'lobby' && !me?.isHost)) leaveRef.current();
    else setAskLeave(true);
  }, []);
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    if (!link) return;
    history.pushState({ tgos: 'table' }, '', location.href);
    const onPop = () => {
      if (!linkRef.current) return;
      if (chatRef.current) setChatOpen(false);
      else if (askRef.current) setAskLeave(false);
      else if (shelfRef.current) setShelf(false);
      else requestLeave();
      // Stay on the table entry so the next back press is caught too.
      history.pushState({ tgos: 'table' }, '', location.href);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [link, requestLeave]);

  /** The players stay, the code stays: only the game changes. */
  const another = () => {
    setAskLeave(false);
    if (snapRef.current?.status !== 'lobby') link?.send({ t: 'rematch' });
    setShelf(true);
  };
  useEffect(() => {
    if (snap?.status === 'playing') setShelf(false);
  }, [snap?.status]);

  // Each new screen (home, lobby, game) starts at the top, not where the last one was scrolled.
  const screenKey = !link ? 'home' : !snap ? 'wait' : snap.status === 'lobby' ? 'lobby' : 'game:' + snap.gameId;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screenKey]);

  // The players' show belongs to the game it happened in; fetch it while the first cards are played.
  const playing = snap?.status === 'playing';
  const faces = snap?.players.map((p) => p.avatar ?? '').join(' ') ?? '';
  useEffect(() => {
    if (!playing) return setBrag(null);
    const id = setTimeout(() => faces.split(' ').forEach(preloadBrag), 3000);
    return () => clearTimeout(id);
  }, [playing, faces]);

  // a message while the chat is closed, and somebody new at the table
  const lastSaid = snap?.chat.filter((m) => m.from && m.from !== snap.you).at(-1)?.id ?? 0;
  const seated = snap?.status === 'lobby' ? snap.players.length : 0;
  const was = useRef({ code: '', said: 0, seated: 0 });
  useEffect(() => {
    const w = was.current, code = snap?.code ?? '';
    was.current = { code, said: lastSaid, seated };
    if (!code || w.code !== code) return;
    if (lastSaid > w.said && !chatRef.current) sfx('chat');
    if (w.seated && seated > w.seated) sfx('join');
  }, [snap?.code, lastSaid, seated]);

  // Installed Android app: keep running in the background while at a table (the host's phone runs it).
  const soloGame = snap?.code === 'SOLO';
  useEffect(() => {
    const k = (window as any).MBKeepAlive;
    if (!k?.set) return;
    try {
      if (link && !soloGame) k.set(true, t('app.name'), t(link.isHost ? 'keep.host' : 'keep.guest', { code: link.code }));
      else k.set(false, '', '');
    } catch {
      /* older app */
    }
  }, [link, soloGame, t]);

  // The controller stays lit while its player looks at the TV.
  useEffect(() => {
    if (!REMOTE || !link) return;
    let lock: { release(): Promise<void> } | undefined, over = false;
    const awake = () =>
      void (navigator as any).wakeLock?.request('screen').then(
        (l: { release(): Promise<void> }) => (over ? void l.release() : (lock = l)),
        () => {},
      );
    const back = () => !document.hidden && awake();
    awake();
    document.addEventListener('visibilitychange', back);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', back);
      void lock?.release().catch(() => {});
    };
  }, [link]);

  // The TV shows the table that is open on this phone.
  useEffect(() => tv.at(link && !soloGame && snap ? link : null), [link, soloGame, !!snap]);

  // A join that hangs gets an explanation instead of an endless spinner.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!link || snap || hold) return;
    const id = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(id);
  }, [link, !!snap, hold]);

  // the question goes away when nobody waits for its answer any more
  useEffect(() => {
    if (!twin) return;
    const id = setTimeout(() => setTwin(''), 44_000);
    return () => clearTimeout(id);
  }, [twin]);

  // A reload while at a table takes you straight back to it.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const code = q.get('t')?.toUpperCase();
    const last = lastSession();
    const alone = q.get('solo');
    if (alone && clientGame(alone)?.solo) solo(alone, cleanName(localStorage.getItem('tgos.name')));
    else if (code && last?.code === code) resume();
    // An installed app that the phone had closed meanwhile opens without an address: straight back to the table, if that was a moment ago.
    else if (!location.search && !REMOTE && last && installed() && Date.now() - (last.at ?? 0) < BACK_MS) resume();
    else if (code && !REMOTE && q.has('sit')) {
      // from the link of a table (/play/?t=CODE): the character and the name were chosen there, sit down at once
      const name = cleanName(localStorage.getItem('tgos.name'));
      history.replaceState(null, '', `${location.pathname}?t=${code}`);
      if (name) join(code, name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The installed app, opened by a link to a table: sit down there. At another table, ask first.
  const [moveTo, setMoveTo] = useState('');
  const arrive = (code: string) => {
    if (linkRef.current?.code === code) return;
    if (linkRef.current) return setMoveTo(code);
    if (lastSession()?.code === code) return resume();
    const name = cleanName(localStorage.getItem('tgos.name'));
    if (name) join(code, name);
    else location.replace(`${location.pathname}?t=${code}`); // the first page, with the code filled in
  };
  const arriveRef = useRef(arrive);
  arriveRef.current = arrive;
  useEffect(() => onAppLink((code) => arriveRef.current(code)), []);

  // On the home screen, move to the newest version of the site. Never at a table, nor while typing.
  useEffect(() => {
    if (link) return;
    let typed = 0;
    const onInput = () => (typed = Date.now());
    window.addEventListener('input', onInput);
    const stop = keepFresh(() => !linkRef.current && Date.now() - typed > 30000);
    return () => {
      window.removeEventListener('input', onInput);
      stop();
    };
  }, [link]);

  // The host's phone runs the table, so a lost connection only matters to a host when someone
  // is waiting to come (back) in; against robots the game simply goes on. Short cuts stay silent.
  const cutOff =
    status === 'reconnecting' && !!link && !!snap && (!link.isHost || snap.status === 'lobby' || snap.players.some((p) => !p.bot && p.id !== snap.you && !p.connected));
  const [netbar, setNetbar] = useState(false);
  useEffect(() => {
    if (!cutOff) return setNetbar(false);
    // a guest who comes back wants to know at once why nothing moves
    const id = setTimeout(() => setNetbar(true), link?.isHost ? 2500 : 700);
    return () => clearTimeout(id);
  }, [cutOff, link]);

  // The table waits for somebody whose phone shows another app, sleeps or has lost its link: they are not gone, they come back by themselves.
  const late = snap?.status === 'playing' && !cutOff ? snap.players.find((p) => !p.bot && p.id !== snap.you && (p.away || !p.connected) && snap.activePlayers.includes(p.id)) : undefined;
  const lateId = late?.id;
  const [expected, setExpected] = useState('');
  useEffect(() => {
    if (!lateId) return setExpected('');
    const id = setTimeout(() => setExpected(lateId), 4000);
    return () => clearTimeout(id);
  }, [lateId]);
  const hostName = snap?.players.find((p) => p.isHost)?.name ?? '';
  const bar = netbar ? (hostAway && !link?.isHost ? t('status.hostAway', { name: hostName }) : t('status.reconnecting')) : late && expected === late.id ? t('status.expected', { name: late.name }) : '';

  const padOn = usePadOn();
  // in the room of the TV: the phone that sent the table there, and every console
  const loud = !!snap?.loud, inFront = !!link?.isHost || padOn;
  useEffect(() => tableOnTv(loud, inFront), [loud, inFront]);
  let screen;
  if (!link) {
    screen = REMOTE ? <RemoteHome onJoin={join} onTv={onTv} onResume={resume} onReset={reset} notice={notice} clearNotice={() => setNotice(null)} /> : <Home onCreate={create} onTogether={together} onSolo={solo} onJoin={join} onResume={resume} notice={notice} clearNotice={() => setNotice(null)} />;
  } else if (!snap) {
    screen = REMOTE ? (
      <Console page="wait" title={t('remote.name')} head={t(hold ? 'twin.holdHead' : status === 'reconnecting' ? 'status.reconnecting' : 'status.connecting')}>
        <div className="spinner" />
        {hold && <p className="connecting-hint" data-testid="twin-hold">{t('twin.hold')}</p>}
        {slow && <p className="connecting-hint">{t('status.slow')}</p>}
        <button className="btn btn-ghost" onClick={leave} data-testid="back">
          {t('room.leave')}
        </button>
        {slow && !hold && aim.current && (
          <button className="btn btn-gold" onClick={() => {
            const { n } = aim.current!;
            leave();
            freshRef.current(n);
          }} data-testid="fresh">
            {t('remote.newTable')}
          </button>
        )}
        {slow && (
          <button className="btn btn-ghost" onClick={reset} data-testid="reset">
            ↺ {t('remote.reset')}
          </button>
        )}
      </Console>
    ) : (
      <div className="connecting">
        <div className="spinner" />
        <p>{t(status === 'reconnecting' ? 'status.reconnecting' : 'status.connecting')}</p>
        {slow && <p className="connecting-hint">{t('status.slow')}</p>}
        <button className="btn btn-ghost" onClick={leave} data-testid="back">
          {t('room.leave')}
        </button>
      </div>
    );
  } else if (snap.status === 'lobby') {
    const Table = REMOTE && padOn ? RemoteLobby : Lobby;
    screen = <Table snap={snap} link={link} onLeave={requestLeave} shelf={shelf} setShelf={setShelf} />;
  } else {
    screen = <GameScreen snap={snap} link={link} live={live} onLeave={requestLeave} onAnother={another} />;
  }

  return (
    <FacesProvider players={[...(snap?.former ?? []), ...(snap?.players ?? [])]}>
      {bar && <div className={'netbar' + (netbar ? '' : ' is-calm')} role="status" data-testid={netbar ? 'netbar' : 'expected'}><span>{bar}</span></div>}
      {screen}
      {link && snap && !soloGame && (
        <>
          <Chat shelf={shelf} snap={snap} send={(m) => link.send(m)} open={chatOpen} setOpen={setChatOpen} voice={voice} voiceErr={voiceErr} setVoiceErr={setVoiceErr} />
          {voice && !chatOpen && <SpeakingNow live={voice.live} snap={snap} />}
          <FloatingReactions items={floats} name={(id) => snap.players.find((p) => p.id === id)?.name ?? ''} />
        </>
      )}
      {twin && link && (
        <div className="modal-back twin-ask" role="alertdialog" aria-modal="true">
          <div className="modal leave-modal" data-testid="twin-ask">
            <h2 className="modal-title">{t('twin.ask')}</h2>
            <p className="modal-note">{t('twin.askNote')}</p>
            <div className="modal-actions">
              {[true, false].map((yes) => (
                <button key={String(yes)} className={'btn ' + (yes ? 'btn-gold' : 'btn-ghost')} onClick={() => (link.send({ t: 'twin', id: twin, yes }), setTwin(''))} data-testid={yes ? 'twin-yes' : 'twin-no'}>
                  {t(yes ? 'twin.yes' : 'twin.no')}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {moveTo && link && (
        <div className="modal-back" role="dialog" aria-modal="true" onClick={() => setMoveTo('')}>
          <div className="modal leave-modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">{t('room.move', { code: moveTo })}</h2>
            {boss && !soloGame && <p className="modal-note">{t('room.moveHost')}</p>}
            {!boss && snap?.status === 'playing' && <p className="modal-note">{t('room.leaveGameNote')}</p>}
            <div className="modal-actions">
              <button className="btn btn-gold" onClick={() => setMoveTo('')} data-testid="move-stay">
                {t('room.stay')}
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setMoveTo('');
                  leave();
                  arriveRef.current(moveTo);
                }}
                data-testid="move-go"
              >
                {t('room.moveGo')}
              </button>
            </div>
          </div>
        </div>
      )}
      {askLeave && link && snap && (
        <div className="modal-back" role="dialog" aria-modal="true" onClick={() => setAskLeave(false)}>
          <div className="modal leave-modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">{t(!boss || snap.twin ? 'room.leaveAsk' : snap.status === 'playing' ? 'room.stopAsk' : 'room.leaveAskHost')}</h2>
            {snap.twin && boss && <p className="modal-note">{t('twin.leaveNote')}</p>}
            {boss && !snap.twin && snap.status !== 'lobby' && <p className="modal-note">{t('room.anotherNote')}</p>}
            {!boss && snap.status !== 'lobby' && <p className="modal-note">{t('room.leaveGameNote')}</p>}
            <div className="modal-actions">
              <button className="btn btn-gold" onClick={() => setAskLeave(false)} data-testid="stay">
                {t('room.stay')}
              </button>
              {boss && snap.status !== 'lobby' && (
                <button className="btn btn-ghost" onClick={another} data-testid="another">
                  {t('room.another')}
                </button>
              )}
              <button className="btn btn-ghost" onClick={leave} data-testid="confirm-leave">
                {t(link.isHost ? 'room.close' : snap.twin ? 'twin.leave' : 'room.leave')}
              </button>
              {boss && snap.twin && (
                <button className="btn btn-ghost" onClick={() => (setAskLeave(false), link.send({ t: 'close' }))} data-testid="twin-close">
                  {t('room.close')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {brag && playing && <BragShow key={brag.key} item={brag} onDone={() => setBrag(null)} canHide />}
      <Toasts items={toasts.items} />
    </FacesProvider>
  );
}
