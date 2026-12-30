import { sfx } from '../../sound/sound';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { Entry, GAction, GView } from '../../../games/gribouille/logic';
import { BONUS, STAGES } from '../../../games/gribouille/logic';
import { INK_MAX, PAPER, SHEET, SIZES, itemsOf, weight, type Op } from '../../../games/gribouille/ink';
import { WORDS } from '../../../games/gribouille/words';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { GOLD, boxOf, burst, fountain, wave } from '../finalo/fx';
import { Album } from './Album';
import { Painter } from './painter';
import { Tools, type Tool } from './Tools';
import { useInk, type InkBook } from './useInk';
import '../../gribouille.css';

export function GribouilleCover() {
  return (
    <div className="cover-gribouille" aria-hidden>
      <svg viewBox="0 0 200 130">
        <g fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
          <path className="d1" pathLength={1} stroke="#f28a21" d="M151 22a13 13 0 1 0 .1 0M151 4v7M151 47v7M126 29h7M169 29h7M134 12l4 4M164 42l5 5M134 47l4-5M164 16l5-5" />
          <path className="d2" pathLength={1} stroke="#26221e" d="M58 104V62L88 38l30 24v42Z" />
          <path className="d3" pathLength={1} stroke="#e23b34" d="M47 70 88 36l41 34" />
          <path className="d4" pathLength={1} stroke="#2456c7" d="M80 104V82h16v22M66 68h11v10H66ZM101 68h11v10h-11Z" />
          <path className="d5" pathLength={1} stroke="#1f8f4d" d="M18 107c12-5 18 4 30 0s18 3 30 0 20 4 32 0 20 3 32 0 18 3 30-1" />
        </g>
      </svg>
      <span className="gr-cover-pen" />
    </div>
  );
}

/** Seconds left in the whole drawing, and how much of the pencil that is. */
function useCountdown(snap: BoardProps['snap'], v: GView) {
  const c = snap.clock;
  const rest = v.phase === 'draw' ? STAGES.slice(v.stage + 1).reduce((a, b) => a + b, 0) * v.secs * 1000 : 0;
  const total = v.phase === 'draw' ? v.secs * 1000 : (c?.of ?? 1);
  const end = useRef(0);
  const [left, setLeft] = useState((c?.left ?? 0) + rest);
  useLayoutEffect(() => {
    if (!c) return;
    end.current = performance.now() + c.left + rest;
    const go = () => setLeft(Math.max(0, end.current - performance.now()));
    go();
    const id = setInterval(go, 200);
    return () => clearInterval(id);
  }, [snap.rev, v.turn, v.phase, v.stage]);
  return { left, share: Math.min(1, left / total) };
}

function Pencil({ left, share, label }: { left: number; share: number; label: string }) {
  const low = left < 10_000;
  const sec = Math.ceil(left / 1000);
  useEffect(() => void (sec > 0 && sec <= 5 && sfx('tick')), [sec]);
  return (
    <div className={'gr-clock' + (low ? ' is-low' : '')} role="timer" aria-label={label}>
      <span className="gr-clock-body" style={{ width: `calc(22px + (100% - 58px) * ${share.toFixed(4)})` }}>
        <i className="gr-clock-rub" />
        <i className="gr-clock-wood" />
        <i className="gr-clock-tip" />
      </span>
      <b>{Math.ceil(left / 1000)}</b>
    </div>
  );
}

/** The sheet of paper: painted for everybody, drawn on by the artist. */
function Sheet({ v, ink, can, tool, onFull, onInk }: { v: GView; ink: InkBook; can: boolean; tool: Tool; onFull(): void; onInk(): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const painter = useRef<Painter | null>(null);
  const turn = v.turn;
  useLayoutEffect(() => {
    const p = (painter.current ??= new Painter(ref.current!));
    p.reset(ink.of(turn));
    const stop = ink.listen((k, ops, fresh) => k === turn && p.add(ops, fresh));
    return () => {
      stop();
      p.stop();
    };
  }, [turn, ink.listen]);

  // the artist's hand
  const line = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!can) return void (line.current = null);
    const id = setInterval(() => ink.flush(turn), 70);
    return () => {
      clearInterval(id);
      ink.flush(turn);
    };
  }, [can, turn, ink.flush]);
  const add = (op: Op) => {
    // after a reload, first get back what was already drawn
    if (ink.of(turn).length < v.ink) return false;
    if (weight(ink.of(turn)) + op.length > INK_MAX) {
      onFull();
      return false;
    }
    ink.draw(turn, [op]);
    onInk();
    return true;
  };
  const at = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: Math.round(((e.clientX - r.left) / r.width) * SHEET.w), y: Math.round(((e.clientY - r.top) / r.height) * SHEET.h) };
  };
  const clamp = (n: number, max: number) => Math.max(-40, Math.min(max + 40, n));
  const down = (e: React.PointerEvent) => {
    if (!can || line.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    sfx('pencil', { gap: 160, mine: true });
    const { x, y } = at(e);
    if (tool.kind === 'fill') return void add(['f', tool.colour, Math.max(0, Math.min(SHEET.w - 1, x)), Math.max(0, Math.min(SHEET.h - 1, y))]);
    if (!add(['s', tool.kind === 'erase' ? PAPER : tool.colour, tool.size, x, y])) return;
    try {
      ref.current!.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }
    line.current = { id: e.pointerId, x, y };
  };
  const move = (e: React.PointerEvent) => {
    const l = line.current;
    if (!can || !l || l.id !== e.pointerId) return;
    const op: number[] = [];
    for (const c of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
      const p = at(c);
      const x = clamp(p.x, SHEET.w), y = clamp(p.y, SHEET.h);
      if (Math.hypot(x - l.x, y - l.y) < 3) continue;
      op.push(x, y);
      l.x = x;
      l.y = y;
    }
    for (let i = 0; i < op.length; i += 200) if (!add(['p', ...op.slice(i, i + 200)])) return void (line.current = null);
  };
  const up = (e: React.PointerEvent) => line.current?.id === e.pointerId && (line.current = null);
  const dot = tool.kind === 'fill' ? 0 : SIZES[tool.size]!;
  const box = useRef<HTMLSpanElement>(null);
  const hover = (e: React.PointerEvent) => {
    const b = box.current;
    if (!b || !can || e.pointerType === 'touch') return;
    const r = ref.current!.getBoundingClientRect();
    b.style.width = b.style.height = Math.max(4, (dot / SHEET.w) * r.width) + 'px';
    b.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px) translate(-50%, -50%)`;
    b.style.opacity = dot ? '1' : '0';
  };
  return (
    <>
      <canvas
        ref={ref}
        className={'gr-canvas' + (can ? ' is-mine is-' + tool.kind : '')}
        data-testid="gr-canvas"
        onPointerDown={down}
        onPointerMove={(e) => (move(e), hover(e))}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => box.current && (box.current.style.opacity = '0')}
        onContextMenu={(e) => can && e.preventDefault()}
      />
      {can && <span className="gr-cursor" ref={box} aria-hidden />}
    </>
  );
}

function Letters({ mask }: { mask: string }) {
  return (
    <span className="gr-letters" data-testid="gr-mask" data-mask={mask} style={{ ['--n' as any]: mask.length }}>
      {mask.split(' ').map((w, i) => (
        <span key={i} className="gr-letters-word">
          {[...w].map((c, k) => (
            <i key={k + c} className={c === '_' ? '' : /[\p{L}\p{N}]/u.test(c) ? 'is-open' : 'is-sign'}>
              {c === '_' ? '' : c}
            </i>
          ))}
        </span>
      ))}
    </span>
  );
}

export function GribouilleBoard({ snap, send, live, playerName: fullName, playerColor }: BoardProps) {
  const { t, lang } = useI18n();
  const g = (k: string, p?: Record<string, string | number>) => t('gribouille.' + k, p);
  const v = snap.view as GView;
  const you = snap.you;
  const over = snap.status === 'ended';
  const mine = v.artist === you && !over;
  const playing = v.players.some((p) => p.id === you);
  const knows = v.found.includes(you);
  const name = (id: string) => fullName(id).replace(/^🤖\s*/, '');
  const face = (id: string, size: number) => <Avatar name={fullName(id)} color={playerColor(id)} size={size} />;
  const act = (a: GAction) => send({ t: 'action', action: a });

  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const ink = useInk(v, mine, send, live);
  const [tool, setTool] = useState<Tool>({ colour: 0, size: 1, kind: 'draw' });
  const [text, setText] = useState('');
  const [full, setFull] = useState(false);
  const [, count] = useState(0);
  const clock = useCountdown(snap, v);
  const can = mine && v.phase === 'draw';
  const blank = !can || !itemsOf(ink.of(v.turn)).length;
  const guessing = playing && !mine && !knows && v.phase === 'draw';

  useEffect(() => {
    setTool({ colour: 0, size: 1, kind: 'draw' });
    setText('');
    setFull(false);
  }, [v.turn]);
  // with a real keyboard, start typing at once
  useEffect(() => {
    if (guessing && matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
  }, [guessing]);

  /* ---------- small celebrations ---------- */
  const seen = useRef({ n: v.feed.at(-1)?.n ?? 0, turn: v.turn, phase: v.phase });
  const seat = (id: string) => root.current?.querySelector(`[data-seat="${id}"]`);
  useEffect(() => {
    const old = seen.current;
    const from = old.turn === v.turn ? old.n : 0;
    seen.current = { n: v.feed.at(-1)?.n ?? 0, turn: v.turn, phase: v.phase };
    for (const e of v.feed) {
      if (e.n <= from || e.k !== 'ok') continue;
      sfx(e.by === you ? 'great' : 'good');
      const box = boxOf(seat(e.by));
      burst(box, GOLD, e.by === you ? 60 : 26, e.by === you ? 1.4 : 0.9);
      wave(box, '#6fe0a0', 1);
      if (e.by === you) burst(boxOf(root.current?.querySelector('.gr-word')), ['#6fe0a0', '#fff6df', '#ffd75a'], 50, 1.3, 120);
    }
    if (v.phase === 'show' && old.phase === 'draw') sfx('gong', { wait: 150 });
    if (v.phase === 'show' && old.phase === 'draw' && v.why === 'all') fountain({ x: innerWidth / 2, y: innerHeight * 0.7, w: 10, h: 10 }, ['#e23b34', '#f9cf2b', '#1f8f4d', '#57bdf0', '#7a46c2'], 120);
  }, [snap.rev]);

  const guessers = v.players.filter((p) => p.id !== v.artist).length;
  const word = v.word === null ? null : WORDS[v.word]!;
  const other = lang === 'fr' ? 'en' : 'fr';
  const answer = (e: React.FormEvent) => {
    e.preventDefault();
    const s = text.trim();
    if (!s) return;
    act({ t: 'guess', text: s });
    setText('');
    input.current?.focus({ preventScroll: true });
  };
  const doodle = (op: Op) => {
    ink.draw(v.turn, [op]);
    count((n) => n + 1);
  };
  const said = (e: Entry) => (e.w !== undefined ? WORDS[e.w]![lang][0]! : e.text);
  const top = Math.max(1, ...v.players.map((p) => p.score));

  return (
    <div className={'gr is-' + v.phase + (mine ? ' is-artist' : '')} ref={root} data-turn={v.turn} data-phase={v.phase} data-testid="gr">
      <ol className="gr-seats" data-count={v.players.length}>
        {v.players.map((p) => {
          const draws = p.id === v.artist && !over;
          const has = !over && v.found.includes(p.id);
          const plus = v.gains[p.id];
          return (
            <li key={p.id} data-seat={p.id} className={'gr-seat' + (draws ? ' is-drawing' : '') + (has ? ' has-found' : '') + (p.id === you ? ' is-me' : '')}>
              {face(p.id, 34)}
              <span className="gr-seat-body">
                <span className="gr-name">{name(p.id)}</span>
                <span className="gr-score">
                  {g('points', { n: p.score })}
                  {p.score === top && p.score > 1 && <i className="gr-lead">★</i>}
                </span>
              </span>
              {draws && <i className="gr-badge gr-badge-pen" />}
              {has && !draws && <i className="gr-badge">✓</i>}
              {!!plus && <b className="gr-plus">+{plus}</b>}
            </li>
          );
        })}
      </ol>

      <div className="gr-main">
        <header className="gr-head">
          <div className="gr-head-top">
            <span className="gr-turn">{g('turn', { n: v.turn, of: v.turns })}</span>
            <span className="gr-who">{over ? '' : mine ? g(v.phase === 'draw' ? 'drawHint' : 'youDraw') : g('theyDraw', { name: name(v.artist) })}</span>
          </div>
          <div className={'gr-word' + (knows || v.phase === 'show' ? ' is-known' : '')} key={v.turn + v.phase + (word ? 'w' : '')} data-testid="gr-word">
            {word && !over ? (
              <>
                {can && <small>{g('draw')}</small>}
                <strong>{word[lang][0]}</strong>
                {word[other][0] !== word[lang][0] && <em>{word[other][0]}</em>}
                {knows && v.phase === 'draw' && <small className="gr-got">{g('found')}</small>}
              </>
            ) : v.mask ? (
              <>
                <Letters mask={v.mask[lang]} />
                <small>{g('letters', { n: (v.mask[lang].match(/[^\s'’-]/g) ?? []).length })}</small>
              </>
            ) : null}
          </div>
          {!over && <Pencil {...clock} label={g('seconds', { n: Math.ceil(clock.left / 1000) })} />}
        </header>

        {over ? (
          <Album past={v.past} ink={ink} name={name} />
        ) : (
          <div className="gr-easel">
            <div className="gr-paper">
              <Sheet v={v} ink={ink} can={can} tool={tool} onFull={() => setFull(true)} onInk={() => count((n) => n + 1)} />
              {full && can && <div className="gr-note">{g('tool.full')}</div>}

              {v.phase === 'pick' &&
                (v.choices ? (
                  <div className="gr-over gr-pick" data-testid="gr-pick">
                    <h2>{g('pick.title')}</h2>
                    <div className="gr-cards">
                      {v.choices.map((w) => {
                        const x = WORDS[w]!;
                        return (
                          <button key={w} type="button" className={'gr-card tier-' + x.tier} onClick={() => act({ t: 'pick', word: w })} data-testid="gr-choice">
                            <span className="gr-stars" aria-hidden>
                              {'★'.repeat(x.tier)}
                              <i>{'★'.repeat(3 - x.tier)}</i>
                            </span>
                            <b>{x[lang][0]}</b>
                            <small>
                              {g('pick.tier' + x.tier)}
                              {x.tier > 1 && <em>{g('pick.bonus', { n: BONUS * (x.tier - 1) })}</em>}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="gr-over gr-wait">
                    {face(v.artist, 92)}
                    <p>{g('pick.wait', { name: name(v.artist) })}</p>
                    <span className="gr-scribble" aria-hidden>
                      <svg viewBox="0 0 160 30">
                        <path pathLength={1} d="M4 18C16 2 22 2 24 14s-8 14-6 2S36 2 42 14s-6 14-5 2S54 2 60 14s-6 14-5 2S72 2 78 14s-6 14-5 2S90 2 96 14s-6 14-5 2 17-14 23-2-6 14-5 2 18-14 24-2 10 8 20 0" />
                      </svg>
                    </span>
                  </div>
                ))}

              {v.phase === 'show' && word && (
                <div className="gr-reveal" data-testid="gr-reveal">
                  <strong>{word[lang][0]}</strong>
                  <span>
                    {v.why === 'idle' || v.why === 'left'
                      ? g('show.' + v.why, { name: name(v.artist) })
                      : v.found.length === 0
                        ? g('show.none')
                        : v.found.length >= guessers
                          ? g('show.all')
                          : g('show.some', { n: v.found.length, of: guessers })}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {can && (
          <Tools
            tool={tool}
            setTool={setTool}
            undo={() => doodle(['u'])}
            clear={() => doodle(['c'])}
            blank={blank}
          />
        )}
        {!over && !mine && playing && (
          <form className={'gr-form' + (guessing ? '' : ' is-off')} onSubmit={answer}>
            <input
              ref={input}
              className="input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={knows ? g('found') : v.phase === 'draw' ? g('guess') : g('first')}
              disabled={!guessing}
              maxLength={40}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              // on a phone the keyboard takes half of the screen: keep the drawing and the answer in the other half
              onFocus={(e) => {
                const form = e.currentTarget.form;
                if (matchMedia('(pointer: coarse)').matches) setTimeout(() => form?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 350);
              }}
              enterKeyHint="send"
              data-testid="gr-input"
            />
            <button className="btn btn-gold" disabled={!guessing || !text.trim()} data-testid="gr-send">
              {g('send')}
            </button>
          </form>
        )}
      </div>

      {!over && (
        <aside className="gr-feed" aria-label={g('feed.title')}>
          <h3>{g('feed.title')}</h3>
          <ol data-testid="gr-feed" aria-live="polite">
            {!v.feed.length && <li className="gr-feed-none">{g('feed.empty')}</li>}
            {v.feed
              .slice()
              .reverse()
              .map((e) => (
                <li key={v.turn + '.' + e.n} className={'is-' + e.k + (e.by === you ? ' is-me' : '')}>
                  {face(e.by, 24)}
                  <span>
                    <b>{name(e.by)}</b> {e.k === 'ok' ? g('feed.ok') : said(e) ?? g('feed.near')}
                    {e.k === 'near' && said(e) && <em>{g('feed.nearMe')}</em>}
                  </span>
                  {e.pts && <strong>+{e.pts}</strong>}
                </li>
              ))}
          </ol>
        </aside>
      )}
    </div>
  );
}
