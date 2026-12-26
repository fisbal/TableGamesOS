import { useEffect, useRef, useState } from 'react';
import { avatarDef } from '../../shared/avatars';
import { useI18n } from '../i18n';
import { Painted } from './Painted';
import { warmPerson, type Face } from './portraits';
import { canSpeak, setVoice, speak, voiceOn } from './speech';
import '../avatars.css';

/** Fetches someone's faces ahead of time, so that they change without a flash. */
export const preloadBrag = (who: string | undefined) => void (who && warmPerson(who).catch(() => {}));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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

/** Someone shows off over the page: they pop up, say they are the best, blow a kiss, wink, party and leave. Clicks go through. */
export function BragShow({ item, onDone, canHide }: { item: BragItem; onDone(): void; canHide?: boolean }) {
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
    const at = (ms: number, f: () => void) => ids.push(window.setTimeout(f, ms));
    const go = () => {
      if (off || ready_) return;
      ready_ = true;
      setReady(true);
      if (still) {
        speak(line, lang, def.she, def.pitch);
        return at(3200, () => done.current());
      }
      for (const [ms, b, f] of PLAN)
        at(ms, () => {
          if (b) setBeat(b);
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
      {canHide && (
        <div className="brag-tools">
          <SpeechButton />
          <button type="button" className="btn btn-ghost btn-small" onClick={onDone} aria-label={t('ava.close')} title={t('ava.close')} data-testid="brag-hide">
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

/** Turns the voice on and off. Shown only where the device can speak. */
export function SpeechButton({ className = '' }: { className?: string }) {
  const { t } = useI18n();
  const [on, setOn] = useState(voiceOn);
  if (!canSpeak()) return null;
  return (
    <button type="button" className={'btn btn-ghost btn-small ' + className} aria-label={t(on ? 'ava.mute' : 'ava.unmute')} title={t(on ? 'ava.mute' : 'ava.unmute')} onClick={() => (setVoice(!on), setOn(!on))} data-testid="ava-speech">
      {on ? '🔊' : '🔇'} <span className="lbl-long">{t(on ? 'ava.voiceOn' : 'ava.voiceOff')}</span>
    </button>
  );
}
