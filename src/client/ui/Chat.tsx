import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ClientMsg, RoomSnapshot } from '../../shared/types';
import { PHRASES, REACTIONS } from '../../net/host';
import { useI18n } from '../i18n';
import { usePadOn } from '../pad/point';
import { Avatar, AVATAR_COLORS } from './Avatar';
import { ClipBubble, Recorder, MicIcon, VoiceButton, VoiceCard, type VoiceKit } from './Voice';

const EMOJI: Record<string, string[]> = {
  '😀': ['😀', '😄', '😁', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😎', '🤩', '🥳', '😏', '😅', '😬', '🤔', '🤫', '😮', '😱', '😴', '😢', '😭', '😤', '😡', '🤯', '🥶', '🤗', '🙃'],
  '👍': ['👍', '👎', '👏', '🙌', '🙏', '🤞', '✌️', '🤝', '💪', '👋', '👌', '🫶', '❤️', '🧡', '💛', '💚', '💙', '💜', '🤍', '💯', '🔥', '✨', '⭐', '💥'],
  '🎉': ['🎉', '🎊', '🏆', '🥇', '🥈', '🥉', '🎯', '🎲', '🃏', '♠️', '♥️', '♦️', '♣️', '🧩', '🎮', '👑', '💎', '🍀', '🎁', '🎂', '☕', '🍕', '🍿', '🍪'],
  '🐶': ['🐶', '🐱', '🐭', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🦉', '🐢', '🐙', '🦄', '🐝', '🦋', '🌈', '☀️'],
};

export function Chat({ shelf,
  snap,
  send,
  open,
  setOpen,
  voice,
  voiceErr,
  setVoiceErr,
}: {
  snap: RoomSnapshot;
  send(m: ClientMsg): void;
  /** the shelf of games is open: it takes the place of the page with the chat's button */
  shelf?: boolean;
  open: boolean;
  setOpen(o: boolean): void;
  voice: VoiceKit | null;
  voiceErr: string | null;
  setVoiceErr(key: string | null): void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [recording, setRecording] = useState(false);
  // null when the host's version has no voice
  const kit = snap.voice ? voice : null;
  const [tool, setTool] = useState<'none' | 'emoji' | 'phrases'>('none');
  const [cat, setCat] = useState(Object.keys(EMOJI)[0]);
  const [seen, setSeen] = useState(() => snap.chat.at(-1)?.id ?? 0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const byId = new Map(snap.players.map((p) => [p.id, p]));
  const lastId = snap.chat.at(-1)?.id ?? 0;
  const unread = open ? 0 : snap.chat.filter((m) => m.id > seen && m.from && m.from !== snap.you).length;

  // In a game the chat button sits in the top bar, so it never covers cards.
  const padOn = usePadOn();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSlot(document.getElementById('chat-slot'));
  }, [snap.status, snap.gameId, snap.screens, padOn, shelf]); // the gamepad has a place of its own for it
  useEffect(() => {
    if (open) setSeen(lastId);
  }, [open, lastId]);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, lastId]);

  const submit = () => {
    const v = text.trim();
    if (!v) return;
    send({ t: 'chat', text: v });
    setText('');
    setTool('none');
  };
  const addEmoji = (e: string) => {
    const el = inputRef.current;
    const at = el?.selectionStart ?? text.length;
    const next = text.slice(0, at) + e + text.slice(el?.selectionEnd ?? at);
    setText(next.slice(0, 240));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + e.length, at + e.length);
    });
  };

  return (
    <>
{(() => {
        const b = (
      <button className={slot ? 'btn btn-ghost btn-small chat-dock' + (open ? ' is-on' : '') : 'chat-fab' + (open ? ' is-open' : '')} onClick={() => setOpen(!open)} aria-label={t('chat.open')} data-testid="chat-fab">
        <svg viewBox="0 0 24 24" width={slot ? 18 : 24} height={slot ? 18 : 24} aria-hidden>
          <path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-4.5 3.6A.6.6 0 0 1 3.5 21V18H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 6.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" />
        </svg>
        <span className="chat-word">{t('pad.chat')}</span>
        {unread > 0 && <span className="chat-unread">{unread > 9 ? '9+' : unread}</span>}
      </button>
        );
        const all = (
          <>
            {kit && <VoiceButton live={kit.live} snap={snap} docked={!!slot} hidden={open} onOpen={() => setOpen(true)} />}
            {b}
          </>
        );
        return slot ? createPortal(all, slot) : all;
      })()}

      <aside className={'chat' + (open ? ' is-open' : '')} aria-hidden={!open} data-testid="chat">
        <header className="chat-head">
          <h2 className="chat-title">{t('chat.title')}</h2>
          <div className="chat-avatars">
            {snap.players.map((p) => (
              <span key={p.id} className={p.connected ? '' : 'is-away'} title={p.name}>
                <Avatar name={p.name} color={p.color} size={24} />
              </span>
            ))}
          </div>
          <button className="chat-x" onClick={() => setOpen(false)} aria-label={t('chat.close')}>
            ✕
          </button>
        </header>

        {kit && <VoiceCard live={kit.live} snap={snap} error={voiceErr} clearError={() => setVoiceErr(null)} />}

        <div className="chat-react" role="group" aria-label={t('chat.react')}>
          {REACTIONS.map((e) => (
            <button key={e} className="react-btn" onClick={() => send({ t: 'react', emoji: e })} data-testid={`react-${e}`}>
              {e}
            </button>
          ))}
        </div>

        <div className="chat-list" ref={listRef} data-testid="chat-list">
          {snap.chat.length === 0 && <p className="chat-empty">{t('chat.empty')}</p>}
          {snap.chat.map((m, i) => {
            if (m.sys) {
              return (
                <p key={m.id} className="chat-sys">
                  {t(m.sys, m.params)}
                </p>
              );
            }
            const p = m.from ? byId.get(m.from) : undefined;
            const mine = m.from === snap.you;
            const prev = snap.chat[i - 1];
            const grouped = prev && prev.from === m.from && !prev.sys && m.ts - prev.ts < 120000;
            const body = m.phrase ? t(`chat.p.${m.phrase}`) : m.text;
            const onlyEmoji = !!body && /^(\p{Extended_Pictographic}|\uFE0F|\u200D|\s){1,8}$/u.test(body);
            return (
              <div key={m.id} className={'msg' + (mine ? ' is-mine' : '') + (grouped ? ' is-grouped' : '')}>
                {!mine && !grouped && <span className="msg-name" style={{ color: AVATAR_COLORS[(p?.color ?? 0) % AVATAR_COLORS.length] }}>{p?.name ?? '—'}</span>}
                <div className={'bubble' + (m.phrase ? ' is-phrase' : '') + (onlyEmoji ? ' is-emoji' : '') + (m.clip && kit ? ' is-clip' : '')}>{m.clip && kit ? <ClipBubble clip={m.clip} player={kit.clips} /> : body}</div>
              </div>
            );
          })}
        </div>

        {tool === 'emoji' && (
          <div className="tray">
            <div className="tray-tabs">
              {Object.keys(EMOJI).map((k) => (
                <button key={k} className={'tray-tab' + (cat === k ? ' is-on' : '')} onClick={() => setCat(k)}>
                  {k}
                </button>
              ))}
            </div>
            <div className="emoji-grid">
              {EMOJI[cat].map((e) => (
                <button key={e} className="emoji" onClick={() => addEmoji(e)}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}
        {tool === 'phrases' && (
          <div className="tray phrases">
            {PHRASES.map((k) => (
              <button
                key={k}
                className="chip"
                onClick={() => {
                  send({ t: 'chat', phrase: k });
                  setTool('none');
                }}
              >
                {t(`chat.p.${k}`)}
              </button>
            ))}
          </div>
        )}

        {recording && kit ? (
          <Recorder live={kit.live} send={send} onClose={() => setRecording(false)} onError={setVoiceErr} />
        ) : (
        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <button type="button" className={'tool' + (tool === 'emoji' ? ' is-on' : '')} onClick={() => setTool(tool === 'emoji' ? 'none' : 'emoji')} aria-label={t('chat.emoji')} title={t('chat.emoji')}>
            😊
          </button>
          <button type="button" className={'tool' + (tool === 'phrases' ? ' is-on' : '')} onClick={() => setTool(tool === 'phrases' ? 'none' : 'phrases')} aria-label={t('chat.phrases')} title={t('chat.phrases')}>
            💬
          </button>
          <input
            ref={inputRef}
            className="input chat-input"
            value={text}
            maxLength={240}
            placeholder={t('chat.placeholder')}
            onChange={(e) => setText(e.target.value)}
            data-testid="chat-input"
            enterKeyHint="send"
          />
          {kit && !text.trim() && (
            <button
              type="button"
              className="btn btn-gold send"
              onClick={() => {
                setTool('none');
                setVoiceErr(null);
                setRecording(true);
              }}
              aria-label={t('voice.record')}
              title={t('voice.record')}
              data-testid="record"
            >
              <MicIcon size={21} />
            </button>
          )}
          <button className="btn btn-gold send" hidden={!!kit && !text.trim()} disabled={!text.trim()} aria-label={t('chat.send')} data-testid="chat-send">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
              <path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6l.1 6.5L15 12 3.5 13.9z" />
            </svg>
          </button>
        </form>
        )}
      </aside>
    </>
  );
}

/** Big emoji that float up over the table, with the sender's name. */
export function FloatingReactions({ items, name }: { items: { id: number; from: string; emoji: string }[]; name(id: string): string }) {
  return (
    <div className="floaters" aria-hidden>
      {items.map((r) => (
        <div key={r.id} className="floater" style={{ ['--x' as any]: `${(r.id * 37) % 70 + 15}%` }}>
          <span className="floater-emoji">{r.emoji}</span>
          <span className="floater-name">{name(r.from)}</span>
        </div>
      ))}
    </div>
  );
}
