import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { avatarDef } from '../../shared/avatars';
import { useI18n } from '../i18n';
import { Painted } from './Painted';
import { BEAT, pickDance, type DanceName } from '../three/body/dance';
import { music, preloadMusic, sfx, type Playing } from '../sound/sound';
import { MuteButton } from '../sound/SoundButton';
import { warmPerson, type Face } from './portraits';
import type { Brag } from '../three/body/brag';
import { canSpeak, onVoice, setVoice, speak, voiceOn } from './speech';
import '../avatars.css';

const load = () => import('../three/body/brag');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Fetches someone ahead of time, so that the show starts at once. */
export const preloadBrag = (who: string | undefined) => void (who && (calm() ? warmPerson(who) : load().then((m) => m.loadPerson(who))).catch(() => {}));

/** A piece starts two beats before the first step (LEAD in scripts/sound/music.py), while the kiss is still in the air. */
const LEAD = 2 * BEAT;
/** What is heard with the walk, the kiss and the dance. */
export function bragSound(dance: DanceName) {
  let song: Playing | null = null, due = 0;
  preloadMusic(dance);
  return {
    /** finger snaps, one a step, until `s` seconds */
    walk(s: number) {
      sfx('whoosh');
      for (let at = 0.3; at < s - 0.1; at += 0.483) sfx('snap', { wait: at * 1000, gap: 100 });
    },
    /** `party` = seconds from here to the dance */
    kiss(party: number, fling: number) {
      sfx('kiss', { wait: 380 });
      sfx('stars', { wait: (fling + 0.15) * 1000 });
      due = performance.now() + party * 1000;
      song = music(dance, party - LEAD);
    },
    /** the first step: a device that fell behind gets its music in time again */
    party() {
      if (!song || Math.abs(performance.now() - due) > 130) song = music(dance, -LEAD);
    },
    stop: (fade = 0.35) => song?.stop(fade),
  };
}

export interface BragItem {
  key: string | number;
  avatar: string;
  /** who is showing off, as written at the table */
  name: string;
  /** the side they come from */
  from: -1 | 1;
}

type Beat = 'in' | 'say' | 'kiss' | 'party' | 'out';
/** what happens when, in milliseconds */
const PLAN: [number, Beat | null, Face | null][] = [
  [0, 'in', null],
  [650, 'say', null],
  [1250, null, 'blink'],
  [1390, null, null],
  [2250, 'kiss', 'kiss'],
  [3250, null, 'wink'],
  [3800, 'party', null],
  [4500, null, 'blink'],
  [4900, null, null],
  [5800, 'out', null],
];
const END = 6350;

/** Someone shows off over the page: they walk in, say they are the best, blow a two-finger kiss, dance and run off. Clicks go through. */
export function BragShow(o: { item: BragItem; onDone(): void; canHide?: boolean }) {
  const [flat, setFlat] = useState(calm);
  return flat ? <FlatShow {...o} /> : <WalkShow {...o} onFail={() => setFlat(true)} />;
}

function WalkShow({ item, onDone, canHide, onFail }: { item: BragItem; onDone(): void; canHide?: boolean; onFail(): void }) {
  const { t, lang } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState('');
  const def = avatarDef(item.avatar);
  const line = t(def?.she ? 'ava.bestHer' : 'ava.bestHim');
  const calls = useRef({ onDone, onFail });
  calls.current = { onDone, onFail };

  useEffect(() => {
    if (!def) return calls.current.onDone();
    let off = false;
    let show: Brag | null = null;
    let gone = false;
    const dance = pickDance(item.key), sound = bragSound(dance);
    const fail = () => !off && ((off = true), calls.current.onFail());
    const late = setTimeout(() => !show && fail(), 7000);
    load()
      .then((m) =>
        m.Brag.create(host.current!, {
          avatar: item.avatar,
          from: item.from,
          dance,
          onBeat: (b) => {
            if (off) return;
            if (b === 'gone') {
              gone = true; // the last chord rings on
              return calls.current.onDone();
            }
            setBeat(b);
            if (b === 'kiss' && show) sound.kiss(show.beats.party - show.beats.kiss, show.beats.fling - show.beats.kiss);
            if (b === 'party') sound.party();
            if (b === 'say') speak(line, lang, def.she, def.pitch);
          },
          onSlow: fail,
          onHead: (x, y) => {
            const el = bubble.current;
            if (!el || off) return;
            const w = el.offsetWidth / 2 + 8, W = host.current!.clientWidth;
            const at = Math.min(W - w, Math.max(w, x));
            el.style.transform = `translate(${at}px, ${y - 16}px) translate(-50%, -100%)`;
            el.style.setProperty('--tip', `${x - at}px`);
          },
        }),
      )
      .then((s) => {
        clearTimeout(late);
        show = s;
        if (off) return s.dispose();
        sound.walk(s.beats.say);
        (host.current as any).brag = s; // for the live checks
      })
      .catch((e) => {
        console.warn('3D show unavailable', e);
        clearTimeout(late);
        fail();
      });
    return () => {
      off = true;
      clearTimeout(late);
      if (!gone) sound.stop();
      show?.dispose();
    };
    // one show per item
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!def) return null;
  return (
    <div className="brag is-walk" data-testid="brag" data-avatar={def.id} data-beat={beat} style={{ ['--c' as any]: def.color }}>
      <div className="brag-stage" ref={host} aria-hidden>
        <div className={'brag-bubble' + (beat === 'say' || beat === 'kiss' ? ' is-on' : '')} ref={bubble}>
          <small>{item.name}</small>
          <b>{line}</b>
        </div>
      </div>
      <span className="sr-only" role="status">{beat === 'say' ? `${item.name} : ${line}` : ''}</span>
      {canHide && <BragTools onDone={onDone} />}
    </div>
  );
}

/** The same without 3D: the painted portrait pops up in its badge. For slow devices, and for people who want no movement. */
function FlatShow({ item, onDone, canHide }: { item: BragItem; onDone(): void; canHide?: boolean }) {
  const { t, lang } = useI18n();
  const [still] = useState(calm);
  const [beat, setBeat] = useState<Beat>(still ? 'say' : 'in');
  const [face, setFace] = useState<Face | null>(null);
  const [ready, setReady] = useState(false);
  const def = avatarDef(item.avatar);
  const line = t(def?.she ? 'ava.bestHer' : 'ava.bestHim');
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (!def) return done.current();
    let off = false;
    const ids: number[] = [];
    const sound = bragSound(pickDance(item.key));
    const at = (ms: number, f: () => void) => ids.push(window.setTimeout(f, ms));
    const go = () => {
      if (off || ready_) return;
      ready_ = true;
      setReady(true);
      if (still) {
        sfx('great');
        speak(line, lang, def.she, def.pitch);
        return at(3200, () => done.current());
      }
      for (const [ms, b, f] of PLAN)
        at(ms, () => {
          if (b) setBeat(b);
          if (b === 'kiss') sound.kiss(1.55, 0.7);
          setFace(f);
          if (b === 'say') speak(line, lang, def.she, def.pitch);
        });
      at(END, () => done.current());
    };
    let ready_ = false;
    warmPerson(item.avatar).then(go, go);
    at(4000, go); // a very slow line: start anyway
    return () => {
      off = true;
      sound.stop(0.7);
      ids.forEach(clearTimeout);
    };
    // one show per item
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!def) return null;
  const says = ready && (beat === 'say' || beat === 'party');
  return (
    <div className={`brag at-${beat} dance-${def.dance}` + (still ? ' is-still' : '')} data-testid="brag" data-avatar={def.id} data-beat={beat} style={{ ['--c' as any]: def.color, ['--from' as any]: item.from }}>
      {ready && (
        <div className={'brag-who ' + (item.from < 0 ? 'is-left' : 'is-right')}>
          <div className="brag-sway">
            <div className="brag-move">
              <Painted who={item.avatar} face={face} />
            </div>
          </div>
          {beat === 'kiss' && (
            <div className="brag-kisses" aria-hidden>
              {Array.from({ length: 9 }, (_, i) => (
                <i key={i} style={{ ['--i' as any]: i, ['--x' as any]: ((i * 37) % 100) / 50 - 1, ['--s' as any]: 0.6 + ((i * 53) % 100) / 110 }}>♥</i>
              ))}
            </div>
          )}
          {(beat === 'party' || beat === 'out') && (
            <div className="brag-bits" aria-hidden>
              {Array.from({ length: 28 }, (_, i) => (
                <i key={i} className={'k' + (i % 4)} style={{ ['--a' as any]: `${(i * 137.5) % 360}deg`, ['--d' as any]: 0.55 + ((i * 29) % 100) / 180, ['--i' as any]: i }}>{'♥♦♣♠'[i % 4]}</i>
              ))}
            </div>
          )}
          <div className={'brag-bubble' + (says ? ' is-on' : '')} role="status">
            <small>{item.name}</small>
            <b>{line}</b>
          </div>
        </div>
      )}
      {canHide && <BragTools onDone={onDone} />}
    </div>
  );
}

function BragTools({ onDone }: { onDone(): void }) {
  const { t } = useI18n();
  return (
    <div className="brag-tools">
      <MuteButton />
      <button type="button" className="btn btn-ghost btn-small" onClick={onDone} aria-label={t('ava.close')} title={t('ava.close')} data-testid="brag-hide">
        ✕
      </button>
    </div>
  );
}

/** Turns the voice on and off. Shown only where the device can speak. */
export function SpeechButton({ className = '' }: { className?: string }) {
  const { t } = useI18n();
  const on = useSyncExternalStore(onVoice, voiceOn);
  if (!canSpeak()) return null;
  return (
    <button type="button" className={'btn btn-ghost btn-small ' + className} aria-label={t(on ? 'ava.mute' : 'ava.unmute')} title={t(on ? 'ava.mute' : 'ava.unmute')} onClick={() => setVoice(!on)} data-testid="ava-speech">
      {on ? '🔊' : '🔇'} <span className="lbl-long">{t(on ? 'ava.voiceOn' : 'ava.voiceOff')}</span>
    </button>
  );
}
