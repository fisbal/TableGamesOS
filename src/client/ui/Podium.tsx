import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Beat, Show } from '../three/podium/show';
import { useI18n } from '../i18n';
import { music, preloadMusic, sfx, stopMusic } from '../sound/sound';
import '../podium.css';

const load = () => import('../three/podium/show');
/** Fetches the show during the game, so that it starts at once at the end. */
export const preloadPodium = () => {
  preloadMusic('intro', 'bronze', 'silver', 'cup', 'winner');
  void load().catch(() => {});
};
/** The piece for each moment. Beats come a little after the moment itself: 0.1 s for the cup, 0.25 s for the rest. */
export function score(b: Beat, place: number) {
  if (b.k === 'intro') music('intro');
  else if (b.k === 'medal') music(place === 2 ? 'silver' : 'bronze', 0, 0.4);
  else if (b.k === 'cup') music('cup', 0, 0.6);
  else if (b.k === 'raise') music('winner', 0, 0.15);
}

export interface PodiumEntry {
  id: string;
  name: string;
  place: number;
  color: string;
  /** the player's painted person */
  avatar?: string;
}

export interface PodiumData {
  gameId: string;
  /** best first; the first three go on the podium */
  entries: PodiumEntry[];
  you: string;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Robots carry an emoji in front of their name: not on a cup. */
const plain = (s: string) => s.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '') || s;

/**
 * The end of a game. With winners: the 3D show, then `children` (the results) beside the podium.
 * Without winners, or when 3D is not available: the results on their own.
 */
export function EndStage({ data, live, wait = 1100, children }: { data: PodiumData | null; live: boolean; wait?: number; children: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const [run, setRun] = useState(0);
  const [open, setOpen] = useState(!live);
  // leaves a moment to see the last move
  useEffect(() => {
    if (open) return;
    const id = setTimeout(() => setOpen(true), wait);
    return () => clearTimeout(id);
  }, [open]);
  // without the 3D show, the winner still gets the fanfare
  const flat = open && live && !!data?.entries.length && (failed || calm());
  useEffect(() => {
    if (!flat) return;
    const song = music('winner');
    return () => song.stop(0.4);
  }, [flat]);
  if (!open) return null;
  if (!data?.entries.length || failed)
    return (
      <div className="modal-back end-back">
        <div className="confetti" aria-hidden>
          {!!data &&
            Array.from({ length: 36 }, (_, i) => (
              <i key={i} style={{ ['--i' as any]: i, left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 53) % 30) / 10}s`, animationDuration: `${2.3 + ((i * 17) % 13) / 10}s` }} />
            ))}
        </div>
        {children}
      </div>
    );
  return (
    <Stage key={run} data={data} still={run === 0 && (!live || calm())} onFail={() => setFailed(true)} onReplay={() => setRun(run + 1)}>
      {children}
    </Stage>
  );
}

function Stage({ data, still, onFail, onReplay, children }: { data: PodiumData; still: boolean; onFail(): void; onReplay(): void; children: ReactNode }) {
  const { t, lang } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const show = useRef<Show | null>(null);
  const [built, setBuilt] = useState(false);
  const [beat, setBeat] = useState<Beat | null>(null);
  const top = useRef(data.entries.slice(0, 3)).current;
  const winners = top.filter((e) => e.place === 1);
  const done = beat?.k === 'results';
  // Skip answers at once, even while the stage is still being built
  const skipped = useRef(false);
  const skip = () => {
    skipped.current = true;
    stopMusic(0.5);
    sfx('great');
    setBeat({ k: 'results' });
    show.current?.skip();
  };

  useEffect(() => {
    let off = false;
    const late = setTimeout(() => !show.current && (off = true) && onFail(), 9000);
    const mine = top.findIndex((e) => e.id === data.you && e.place === 1);
    load()
      .then((m) =>
        off
          ? null
          : m.Show.create(host.current!, {
              gameId: data.gameId,
              players: top.map((e) => ({ name: plain(e.name), place: Math.min(3, e.place), color: e.color, avatar: e.avatar })),
              focus: Math.max(0, mine),
              words: {
                over: t('pod.engraved'),
                plate: [t(`${data.gameId}.name`), new Date().toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { day: 'numeric', month: 'long', year: 'numeric' })],
              },
              still,
              onBeat: (b) => {
                if (off || skipped.current) return;
                setBeat(b);
                score(b, b.k === 'medal' ? top[b.i]!.place : 1);
              },
            }),
      )
      .then((s) => {
        if (!s) return;
        if (off) return s.dispose();
        clearTimeout(late);
        show.current = s;
        if (skipped.current) s.skip();
        setBuilt(true);
        (host.current as any).show = s; // for the live checks
      })
      .catch((e) => {
        console.warn('winners show unavailable', e);
        if (!off) onFail();
      });
    return () => {
      off = true;
      clearTimeout(late);
      if (!still) stopMusic(0.5);
      show.current?.dispose();
      show.current = null;
    };
    // the show is built once; only its captions follow the language
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the table lies behind the show: a TV stick need not draw it too (tv.css)
  useEffect(() => {
    if (!built) return;
    document.documentElement.classList.add('has-show');
    return () => document.documentElement.classList.remove('has-show');
  }, [built]);

  // the podium moves aside for the results
  useEffect(() => {
    if (!done || !panel.current) return;
    const el = panel.current;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const side = innerWidth / innerHeight >= 1.1;
      show.current?.cover(side ? (innerWidth - r.left) / innerWidth : 0, side ? 0 : (el.offsetHeight - 8) / innerHeight);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      removeEventListener('resize', fit);
    };
  }, [done, built]);

  const names = winners.map((e) => plain(e.name)).join(' + ');
  let cap: ReactNode = null;
  let tone = 1;
  if (beat?.k === 'medal') {
    const e = top[beat.i]!;
    tone = Math.min(3, e.place);
    cap = (
      <>
        <p className="pod-kicker">{t(`pod.place${tone}`)}</p>
        <p className="pod-name">{plain(e.name)}</p>
        <p className="pod-say">{t(`pod.say${tone}`)}</p>
      </>
    );
  } else if (beat?.k === 'cup')
    cap = (
      <>
        <p className="pod-kicker">{t(`trophy.${data.gameId}`)}</p>
        <p className="pod-say">{t('pod.goes')}</p>
      </>
    );
  else if (beat?.k === 'raise')
    cap = (
      <>
        <p className="pod-kicker">{t('pod.place1')}</p>
        <p className="pod-name">{winners.length > 1 ? t('pod.tie', { name: names }) : winners[0]!.id === data.you ? t('pod.youWin') : t('pod.wins', { name: names })}</p>
        <p className="pod-say">{t(`cheer.${data.gameId}`)}</p>
      </>
    );

  return (
    <div className="pod" data-testid="podium">
      <div className="pod-stage" ref={host} aria-hidden />
      {(!beat || beat.k === 'intro') && (
        <p className="pod-title">
          {t('pod.title')}
          <small>{t(`${data.gameId}.name`)}</small>
        </p>
      )}
      {cap && (
        <div className={`pod-cap is-${tone}`} key={beat!.k + (beat!.k === 'medal' ? beat!.i : '')} aria-live="polite">
          {cap}
        </div>
      )}
      <button className="btn btn-ghost btn-small pod-skip" onClick={() => (done ? onReplay() : skip())} data-testid={done ? 'pod-replay' : 'pod-skip'}>
        {t(done ? 'pod.replay' : 'pod.skip')}
      </button>
      {done && (
        <div className="pod-panel" ref={panel}>
          {children}
        </div>
      )}
    </div>
  );
}
