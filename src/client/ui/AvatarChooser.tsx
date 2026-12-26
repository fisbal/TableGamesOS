import { useEffect, useState, type ReactNode } from 'react';
import { avatarDef } from '../../shared/avatars';
import { useI18n } from '../i18n';
import { AvatarPicker, SkinPicker } from './AvatarPicker';
import { BragShow, preloadBrag, SpeechButton } from './Brag';
import { portrait } from './portraits';

/** The android on the home page, or around `children` (your seat in the lobby), and the window to choose another one. */
export function AvatarChooser({ value, name, onPick, children }: { value: string; name: string; onPick(id: string): void; children?: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const def = avatarDef(value);
  return (
    <>
      {children ? (
        <button type="button" className="ava-seat" onClick={() => setOpen(true)} aria-label={t('ava.title')} title={t('ava.title')} data-testid="avatar-open">
          {children}
        </button>
      ) : (
        <button type="button" className="ava-mine" style={{ ['--c' as any]: def?.color }} onClick={() => setOpen(true)} data-testid="avatar-open">
          <img src={portrait(value)} alt="" width={256} height={256} />
          <span className="ava-mine-txt">
            <small>{t('ava.yours')}</small>
            <b>{def?.name}</b>
            <span className="ava-change">{t('ava.change')}</span>
          </span>
        </button>
      )}
      {open && <Chooser value={value} name={name} onPick={onPick} onClose={() => setOpen(false)} />}
    </>
  );
}

function Chooser({ value, name, onPick, onClose }: { value: string; name: string; onPick(id: string): void; onClose(): void }) {
  const { t } = useI18n();
  const [show, setShow] = useState(0);
  const def = avatarDef(value);
  useEffect(() => {
    preloadBrag();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <div className="modal-back" onClick={onClose}>
        <div className="modal ava-modal" role="dialog" aria-modal aria-label={t('ava.title')} onClick={(e) => e.stopPropagation()} data-testid="avatar-modal">
          <h2 className="modal-title">{t('ava.title')}</h2>
          <p className="muted ava-sub">{t('ava.sub')}</p>
          <div className="ava-scroll">
            <AvatarPicker value={value} onPick={onPick} />
          </div>
          <SkinPicker value={value} onPick={onPick}>
            <SpeechButton />
          </SkinPicker>
          <div className="ava-foot">
            <button className="btn btn-ghost" onClick={() => setShow((n) => n + 1)} data-testid="avatar-try">
              ▶ {t('ava.try')}
            </button>
            <button className="btn btn-gold" onClick={onClose} data-testid="avatar-ok">
              {t('ava.done', { name: def?.name ?? '' })}
            </button>
          </div>
        </div>
      </div>
      {show > 0 && <BragShow key={show} item={{ key: show, avatar: value, name: name.trim() || (def?.name ?? ''), from: 1 }} onDone={() => setShow(0)} />}
    </>
  );
}
