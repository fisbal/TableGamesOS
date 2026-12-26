import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CLIP_MAX_MS, type ClientMsg, type ClipInfo, type RoomSnapshot } from '../../shared/types';
import { useI18n } from '../i18n';
import type { LiveVoice } from '../voice/live';
import { Recording, sendTake, type ClipPlayer } from '../voice/clips';
import { MicError } from '../voice/mic';
import { Avatar } from './Avatar';

export interface VoiceKit {
  live: LiveVoice;
  clips: ClipPlayer;
}

export function MicIcon({ size = 20, off = false }: { size?: number; off?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path fill="currentColor" d="M12 15a3.6 3.6 0 0 0 3.600-3.600V6a3.600 3.600 0 1 0-7.200 0v5.400A3.600 3.600 0 0 0 12 15Zm6.500-3.800a.9.900 0 0 0-1.800 0 4.700 4.700 0 0 1-9.400 0 .9.900 0 0 0-1.800 0 6.500 6.500 0 0 0 5.600 6.430V20H8.600a.9.900 0 0 0 0 1.800h6.800a.9.900 0 0 0 0-1.800h-2.500v-2.370a6.500 6.500 0 0 0 5.600-6.430Z" />
      {off && <path stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" d="M4 3.500 20.500 20.500" />}
    </svg>
  );
}

const useLive = (live: LiveVoice) => useSyncExternalStore(live.subscribe, live.get);
const clock = (ms: number) => `0:${String(Math.round(ms / 1000)).padStart(2, '0')}`;

/** Microphone next to the chat button: opens the voice chat, then turns your microphone on and off. */
export function VoiceButton({ live, snap, docked, hidden, onOpen }: { live: LiveVoice; snap: RoomSnapshot; docked: boolean; hidden: boolean; onOpen(): void }) {
  const { t } = useI18n();
  const v = useLive(live);
  const others = snap.players.filter((p) => p.voice && p.id !== snap.you).length;
  const inside = v.mode !== 'off';
  const label = t(v.mode === 'on' ? 'voice.mute' : v.mode === 'muted' ? 'voice.unmute' : v.mode === 'listen' ? 'voice.useMic' : 'voice.open');
  const cls = docked ? 'btn btn-ghost btn-small voice-dock' : 'voice-fab' + (hidden ? ' is-hidden' : '');
  return (
    <button
      className={`${cls} is-${v.mode}` + (!inside && !others ? ' is-idle' : '') + (v.speaking.includes(snap.you) ? ' is-loud' : '')}
      onClick={() => (inside ? live.toggle() : onOpen())}
      aria-label={label}
      title={label}
      data-testid="voice-btn"
    >
      <MicIcon size={docked ? 18 : 24} off={v.mode === 'muted' || v.mode === 'listen'} />
      {others > 0 && <span className="voice-count">{others}</span>}
    </button>
  );
}

/** Top of the chat: who is in the voice chat, and the buttons to come in, mute and leave. */
export function VoiceCard({ live, snap, error, clearError }: { live: LiveVoice; snap: RoomSnapshot; error: string | null; clearError(): void }) {
  const { t, lang } = useI18n();
  const v = useLive(live);
  const inside = v.mode !== 'off';
  const here = snap.players.filter((p) => p.voice);
  const names = (ps: { name: string }[]) => new Intl.ListFormat(lang).format(ps.map((p) => p.name));
  const blocked = here.filter((p) => v.reach[p.id] === 'blocked');
  const join = (mic: boolean) => {
    clearError();
    void live.join(mic);
  };
  const note = error ? t(error) : blocked.length ? t('voice.blocked', { names: names(blocked) }) : inside ? t(here.length < 2 ? 'voice.alone' : 'voice.room') : null;
  return (
    <section className={'voice-card' + (inside ? ' is-in' : '')} data-testid="voice-card">
      <div className="voice-row">
        {here.length > 0 ? (
          <div className="voice-people" data-testid="voice-people">
            {here.map((p) => {
              const me = p.id === snap.you;
              const silenced = v.silenced.includes(p.id);
              const reach = me || !inside ? '' : ` is-${v.reach[p.id] ?? 'linking'}`;
              const label = me ? p.name : t(silenced ? 'voice.unsilence' : 'voice.silence', { name: p.name });
              return (
                <button
                  key={p.id}
                  type="button"
                  className={'voice-person' + (v.speaking.includes(p.id) ? ' is-speaking' : '') + reach + (silenced ? ' is-silenced' : '')}
                  disabled={me || !inside}
                  onClick={() => live.silence(p.id)}
                  aria-label={label}
                  title={label}
                  data-voice-of={p.name}
                >
                  <Avatar name={p.name} color={p.color} size={36} />
                  {(p.voice !== 'on' || silenced) && <i>{p.voice === 'listen' && !silenced ? '🎧' : <MicIcon size={11} off />}</i>}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="voice-intro">
            <b>{t('voice.title')}</b>
            <span>{t('voice.nobody')}</span>
          </div>
        )}
        <div className="voice-actions">
          {!inside ? (
            <>
              <button className="btn btn-gold btn-small" onClick={() => join(true)} disabled={v.joining} data-testid="voice-talk">
                <MicIcon size={16} /> {t(v.joining ? 'voice.asking' : 'voice.talk')}
              </button>
              {here.length > 0 && (
                <button className="btn btn-ghost btn-small" onClick={() => join(false)} disabled={v.joining} data-testid="voice-listen" aria-label={t('voice.listen')} title={t('voice.listen')}>
                  🎧
                </button>
              )}
            </>
          ) : (
            <>
              <button
                className={'btn btn-small ' + (v.mode === 'on' ? 'btn-ghost voice-live' : 'btn-gold')}
                onClick={() => {
                  clearError();
                  live.toggle();
                }}
                disabled={v.joining}
                data-testid="voice-mute"
                aria-label={t(v.mode === 'on' ? 'voice.mute' : v.mode === 'muted' ? 'voice.unmute' : 'voice.useMic')}
                title={t(v.mode === 'on' ? 'voice.mute' : v.mode === 'muted' ? 'voice.unmute' : 'voice.useMic')}
              >
                <MicIcon size={18} off={v.mode !== 'on'} />
              </button>
              <button className="btn btn-small voice-leave" onClick={() => live.leave()} data-testid="voice-leave" aria-label={t('voice.leave')} title={t('voice.leave')}>
                <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
                  <path fill="currentColor" d="M12 9c-3.900 0-7.300 1.200-9.300 3.100-.9.900-.9 2.300-.2 3.300l.9 1.200c.4.600 1.200.8 1.900.500l2.700-1.200c.6-.300 1-.9.9-1.500l-.1-1.700c2-.6 4.400-.6 6.400 0l-.1 1.700c0 .6.300 1.200.9 1.500l2.700 1.200c.7.300 1.500.100 1.900-.5l.9-1.200c.7-1 .7-2.400-.2-3.300C19.300 10.200 15.900 9 12 9Z" />
                </svg>
              </button>
            </>
          )}
        </div>
      </div>
      {note && (
        <p className={'voice-note' + (error ? ' is-error' : '')} data-testid="voice-note" role={error ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </section>
  );
}

/** With the chat closed: the names of those speaking, under the top bar. Never catches a tap. */
export function SpeakingNow({ live, snap }: { live: LiveVoice; snap: RoomSnapshot }) {
  const v = useLive(live);
  const who = snap.players.filter((p) => p.id !== snap.you && v.speaking.includes(p.id)).slice(0, 3);
  if (!who.length) return null;
  return (
    <div className="speaking-now" aria-hidden data-testid="speaking-now">
      {who.map((p) => (
        <span key={p.id}>
          <Avatar name={p.name} color={p.color} size={22} />
          {p.name}
          <i className="voice-bars">
            <b />
            <b />
            <b />
          </i>
        </span>
      ))}
    </div>
  );
}

export function ClipBubble({ clip, player }: { clip: ClipInfo; player: ClipPlayer }) {
  const { t } = useI18n();
  const p = useSyncExternalStore(player.subscribe, player.get);
  const on = p.id === clip.id;
  if (p.gone.includes(clip.id)) return <span className="clip-gone">🎤 {t('voice.gone')}</span>;
  return (
    <button type="button" className={'clip' + (on ? ' is-on' : '')} onClick={() => player.toggle(clip.id)} aria-label={`${t(on ? 'voice.stop' : 'voice.play')}, ${clock(clip.ms)}`} data-testid="clip">
      <span className="clip-ico">
        {on && p.loading ? (
          <span className="clip-wait" />
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path fill="currentColor" d={on ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 4.800v14.400a.8.800 0 0 0 1.230.670l11-7.200a.8.800 0 0 0 0-1.340l-11-7.200A.8.800 0 0 0 8 4.800Z'} />
          </svg>
        )}
      </span>
      <span className="clip-bars" aria-hidden>
        {[...clip.peaks].map((d, i) => (
          <i key={i} className={on && !p.loading && i / clip.peaks.length <= p.at ? 'is-played' : ''} style={{ height: `${14 + Number(d) * 9.5}%` }} />
        ))}
      </span>
      <span className="clip-time">{clock(clip.ms)}</span>
    </button>
  );
}

/** Takes the place of the message box while a voice message is being recorded. */
export function Recorder({ live, send, onClose, onError }: { live: LiveVoice; send(m: ClientMsg): void; onClose(): void; onError(key: string): void }) {
  const { t } = useI18n();
  const rec = useRef<Recording | null>(null);
  const [state, setState] = useState<'asking' | 'on' | 'sending'>('asking');
  const [ms, setMs] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(24).fill(0));
  const cb = useRef({ onClose, onError });
  cb.current = { onClose, onError };

  useEffect(() => {
    let gone = false;
    live.hold(true);
    Recording.start().then(
      (r) => {
        if (gone) return r.cancel();
        rec.current = r;
        setState('on');
      },
      (e) => {
        if (gone) return;
        cb.current.onError(e instanceof MicError ? e.message : 'voice.err.busy');
        cb.current.onClose();
      },
    );
    const id = setInterval(() => {
      const r = rec.current;
      if (!r) return;
      setMs(r.ms);
      if (r.ms < CLIP_MAX_MS) setLevels((l) => [...l.slice(1), Math.min(1, r.level() * 5)]);
    }, 100);
    return () => {
      gone = true;
      clearInterval(id);
      live.hold(false);
      rec.current?.cancel();
    };
  }, [live]);

  const finish = async () => {
    const r = rec.current;
    if (!r) return;
    setState('sending');
    try {
      const take = await r.finish();
      if (take) sendTake(send, take);
      else onError('voice.short');
    } catch {
      onError('voice.err.busy');
    }
    onClose();
  };
  const full = ms >= CLIP_MAX_MS;
  return (
    <div className="chat-form recorder" data-testid="recorder">
      <button type="button" className="tool" onClick={onClose} aria-label={t('voice.cancel')} title={t('voice.cancel')} data-testid="record-cancel">
        🗑️
      </button>
      <div className={'rec-box' + (state === 'on' && !full ? ' is-on' : '')} role="status">
        <span className="rec-dot" />
        {state === 'on' && !full ? (
          <span className="rec-bars" aria-label={t('voice.recording')}>
            {levels.map((l, i) => (
              <i key={i} style={{ height: `${10 + l * 90}%` }} />
            ))}
          </span>
        ) : (
          <span className="rec-text">{t(state === 'asking' ? 'voice.asking' : state === 'sending' ? 'voice.sending' : 'voice.full')}</span>
        )}
        <span className="clip-time" aria-hidden>
          {clock(ms)}
        </span>
      </div>
      <button type="button" className="btn btn-gold send" onClick={finish} disabled={state !== 'on'} aria-label={t('voice.send')} title={t('voice.send')} data-testid="record-send">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
          <path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6l.1 6.5L15 12 3.5 13.9z" />
        </svg>
      </button>
    </div>
  );
}
