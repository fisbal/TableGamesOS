import { useState, type ReactNode } from 'react';
import { AVATARS, avatarDef, avatarWord, SKINS, skinOf } from '../../shared/avatars';
import { useI18n } from '../i18n';
import { portrait } from './portraits';
import '../avatars.css';

/** A skin colour chosen on purpose follows from one android to the next. */
const withSkin = (id: string, value: string) => (value.includes('-') ? avatarWord(id, skinOf(value)) : id);

/** The twenty androids, to choose one. */
export function AvatarPicker({ value, onPick }: { value: string; onPick(id: string): void }) {
  const { t } = useI18n();
  const [show, setShow] = useState<'all' | 'her' | 'him'>('all');
  const mine = avatarDef(value)?.id;
  return (
    <div className="ava-picker">
      <div className="seg ava-seg" role="group" aria-label={t('ava.title')}>
        {(['all', 'her', 'him'] as const).map((k) => (
          <button key={k} type="button" className={'seg-btn' + (show === k ? ' is-on' : '')} aria-pressed={show === k} onClick={() => setShow(k)} data-testid={'ava-' + k}>
            {t('ava.' + k)}
          </button>
        ))}
      </div>
      <div className="ava-grid">
        {AVATARS.filter((a) => show === 'all' || a.she === (show === 'her')).map((a) => (
          <button key={a.id} type="button" className={'ava-card' + (a.id === mine ? ' is-on' : '')} style={{ ['--c' as any]: a.color }} aria-pressed={a.id === mine} aria-label={t('ava.pick', { name: a.name })} onClick={() => onPick(withSkin(a.id, value))} data-testid={'avatar-' + a.id}>
            <img src={portrait(withSkin(a.id, value))} alt="" width={256} height={256} loading="lazy" />
            <span>{a.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The skin colour of the chosen android. */
export function SkinPicker({ value, onPick, children }: { value: string; onPick(word: string): void; children?: ReactNode }) {
  const { t } = useI18n();
  const now = skinOf(value);
  return (
    <div className="ava-skins" role="group" aria-label={t('ava.skin')}>
      <b>{t('ava.skin')}</b>
      <div>
        {SKINS.map((c, i) => (
          <button key={c} type="button" className={'ava-skin' + (i === now ? ' is-on' : '')} style={{ background: c }} aria-pressed={i === now} aria-label={t('ava.skinN', { n: i + 1 })} onClick={() => onPick(avatarWord(value, i))} data-testid={'skin-' + i} />
        ))}
      </div>
      {children}
    </div>
  );
}
