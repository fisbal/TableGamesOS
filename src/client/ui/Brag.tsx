import { useEffect, useRef, useState } from 'react';
import type { Human } from '../three/humans/human';
import type { Brag } from '../three/avatars/brag';
import { avatarDef } from '../../shared/avatars';
import { useI18n } from '../i18n';
import { portrait } from './portraits';
import { canSpeak, setVoice, speak, voiceOn } from './speech';
import '../avatars.css';

const load = () => import('../three/avatars/brag');
/** Fetches the figures ahead of time, so that the first brag starts at once. */
export const preloadBrag = () => void load().then((m) => m.warmAvatars()).catch(() => {});
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface BragItem {
  key: string | number;
  avatar: string;
  /** who is showing off, as written at the table */
  name: string;
  /** the side it walks in from */
  from: -1 | 1;
  /** a human head for the figure */
  human?: () => Promise<Human>;
}

/** One avatar showing off over the page. Clicks go through it. */
export function BragShow({ item, onDone, canHide }: { item: BragItem; onDone(): void; canHide?: boolean }) {
  const { t, lang } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [says, setSays] = useState(false);
  const [flat, setFlat] = useState(calm);
  const def = avatarDef(item.avatar);
  const line = t(def?.she ? 'ava.bestHer' : 'ava.bestHim');
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (!def) return done.current();
    if (flat) {
      // no 3D, or no movement wanted: the portrait says it
      setSays(true);
      speak(line, lang, def.she, def.pitch);
      const id = setTimeout(() => done.current(), 3200);
      return () => clearTimeout(id);
    }
    let off = false;
    let show: Brag | null = null;
    const late = setTimeout(() => !show && !off && setFlat(true), 7000);
    load()
      .then(async (m) =>
        m.Brag.create(host.current!, {
          avatar: def,
          human: await item.human?.(),
          from: item.from,
          onBeat: (b) => {
            if (off) return;
            if (b === 'say') {
              setSays(true);
              speak(line, lang, def.she, def.pitch);
            }
            if (b === 'party') setSays(false);
            if (b === 'gone') done.current();
          },
          onSlow: () => {
            if (off) return;
            setSays(false);
            setFlat(true);
          },
          onHead: (x, y) => {
            const el = bubble.current;
            if (!el) return;
            const w = el.offsetWidth / 2 + 8, W = host.current!.clientWidth;
            const at = Math.min(W - w, Math.max(w, x));
            el.style.transform = `translate(${at}px, ${y}px) translate(-50%, -100%)`;
            el.style.setProperty('--tip', `${x - at}px`);
          },
        }),
      )
      .then((s) => {
        clearTimeout(late);
        show = s;
        if (off) s.dispose();
        else (host.current as any).brag = s; // for the live checks
      })
      .catch((e) => {
        console.warn('avatar show unavailable', e);
        clearTimeout(late);
        if (!off) setFlat(true);
      });
    return () => {
      off = true;
      clearTimeout(late);
      show?.dispose();
    };
    // one show per item
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat]);

  if (!def) return null;
  return (
    <div className={'brag' + (flat ? ' is-flat' : '')} data-testid="brag" data-avatar={def.id}>
      <div className="brag-stage" ref={host} aria-hidden />
      {flat && <img className="brag-pic" src={portrait(def.id)} alt="" style={{ ['--c' as any]: def.color }} />}
      <div className={'brag-bubble' + (says ? ' is-on' : '')} ref={bubble} role="status" style={{ ['--c' as any]: def.color }}>
        <small>{item.name}</small>
        <b>{line}</b>
      </div>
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
