import { useState } from 'react';
import { AVATARS, avatarDef } from '../../shared/avatars';
import { useI18n } from '../i18n';
import { portrait } from './portraits';
import '../avatars.css';

/** The twenty people, to choose one. */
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
          <button key={a.id} type="button" className={'ava-card' + (a.id === mine ? ' is-on' : '')} style={{ ['--c' as any]: a.color }} aria-pressed={a.id === mine} aria-label={t('ava.pick', { name: a.name })} onClick={() => onPick(a.id)} data-testid={'avatar-' + a.id}>
            <img src={portrait(a.id)} alt="" width={256} height={256} loading="lazy" />
            <span>{a.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
