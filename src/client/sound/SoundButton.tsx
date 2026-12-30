import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';
import { canSpeak, onVoice, setVoice, voiceOn } from '../ui/speech';
import { onSoundPrefs, setSound, setTableHere, sfx, soundPrefs, tableHere, tvPlays } from './sound';
import '../sound.css';

export const useSound = () => useSyncExternalStore(onSoundPrefs, soundPrefs);

function Speaker({ on, size = 18 }: { on: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path fill="currentColor" d="M3 9.200v5.600a1 1 0 0 0 1 1h3.300l4.500 3.700a.8.800 0 0 0 1.300-.6V5.100a.8.800 0 0 0-1.300-.6L7.300 8.200H4a1 1 0 0 0-1 1Z" />
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d={on ? 'M16.300 9a4.200 4.200 0 0 1 0 6M18.900 6.400a7.900 7.900 0 0 1 0 11.200' : 'm16.500 9.500 5 5m0-5-5 5'} />
    </svg>
  );
}

/** Speaker in every top bar: opens the sound settings. */
export function SoundButton() {
  const { t } = useI18n();
  const p = useSound();
  const btn = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const toggle = () => {
    if (at) return setAt(null);
    const r = btn.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 8, right: Math.max(10, innerWidth - r.right - 60) });
  };
  return (
    <>
      <button ref={btn} type="button" className={'btn btn-ghost btn-small sound-btn' + (p.on ? '' : ' is-off')} onClick={toggle} aria-label={t('sound.title')} title={t('sound.title')} aria-expanded={!!at} data-testid="sound">
        <Speaker on={p.on} />
      </button>
      {at && createPortal(<Panel at={at} onClose={() => setAt(null)} />, document.body)}
    </>
  );
}

function Panel({ at, onClose }: { at: { top: number; right: number }; onClose(): void }) {
  const { t } = useI18n();
  const p = useSound();
  const talk = useSyncExternalStore(onVoice, voiceOn);
  const tv = useSyncExternalStore(onSoundPrefs, tvPlays), here = useSyncExternalStore(onSoundPrefs, tableHere);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector('button')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    addEventListener('resize', onClose);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('resize', onClose);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const row = (id: string, on: boolean, flip: () => void, off = false) => (
    <button type="button" role="switch" aria-checked={on} className="sound-row" onClick={flip} disabled={off} data-testid={'sound-' + id}>
      <span>{t('sound.' + id)}</span>
      <i className={'sound-switch' + (on ? ' is-on' : '')} />
    </button>
  );
  return (
    <div className="sound-back" onClick={onClose}>
      <div ref={box} className="sound-panel" role="dialog" aria-label={t('sound.title')} style={at} onClick={(e) => e.stopPropagation()} data-testid="sound-panel">
        <button
          type="button"
          className={'btn sound-all' + (p.on ? '' : ' btn-gold')}
          aria-pressed={!p.on}
          onClick={() => {
            setSound({ on: !p.on });
            if (!p.on) setTimeout(() => sfx('good', { mine: true }), 120);
          }}
          data-testid="sound-mute"
        >
          <Speaker on={!p.on} size={20} /> {t(p.on ? 'sound.mute' : 'sound.unmute')}
        </button>
        {tv && (
          <>
            {row('here', here, () => setTableHere(!here), !p.on)}
            <p className="sound-tv" data-testid="sound-tv">{t(here ? 'sound.tvBoth' : 'sound.tvOnly')}</p>
          </>
        )}
        {row('music', p.music, () => setSound({ music: !p.music }), !p.on)}
        {row('fx', p.fx, () => (setSound({ fx: !p.fx }), !p.fx && setTimeout(() => sfx('dice', { mine: true }), 60)), !p.on)}
        {canSpeak() && row('voice', talk, () => setVoice(!talk), !p.on)}
        <label className="sound-vol">
          <span>{t('sound.volume')}</span>
          <input type="range" min={0} max={100} value={Math.round(p.vol * 100)} disabled={!p.on} style={{ ['--v' as any]: p.vol }} onChange={(e) => setSound({ vol: Number(e.target.value) / 100 })} onPointerUp={() => sfx('good', { mine: true })} onKeyUp={() => sfx('good', { mine: true })} data-testid="sound-vol" />
        </label>
      </div>
    </div>
  );
}

/** One tap: silence, or sound again. During the players' show. */
export function MuteButton({ className = '' }: { className?: string }) {
  const { t } = useI18n();
  const p = useSound();
  const label = t(p.on ? 'sound.mute' : 'sound.unmute');
  return (
    <button type="button" className={'btn btn-ghost btn-small ' + className} aria-label={label} title={label} onClick={() => setSound({ on: !p.on })} data-testid="mute">
      <Speaker on={p.on} /> <span className="lbl-long">{t(p.on ? 'sound.isOn' : 'sound.isOff')}</span>
    </button>
  );
}
