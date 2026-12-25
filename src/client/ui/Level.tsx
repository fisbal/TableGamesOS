import type { GameOptionDef } from '../../shared/types';
import { LEVELS, levelName } from '../../shared/level';
import { useI18n } from '../i18n';

/** Little rising bars, one per level reached. */
export function LevelBars({ value, of = 4 }: { value: string | number; of?: number }) {
  const n = LEVELS.indexOf(levelName(value)) + 1;
  return (
    <span className={'lv-bars lv-' + levelName(value)} aria-hidden>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < n ? 'is-on' : ''} />
      ))}
    </span>
  );
}

/** The difficulty choice, the same in every game: one big button per level and a line saying what it changes. */
export function LevelPicker({ def, value, info, disabled, onPick }: { def: GameOptionDef; value: string | number | undefined; info(level: string): string; disabled?: boolean; onPick(v: string | number): void }) {
  const { t } = useI18n();
  const now = def.choices.some((c) => c.value === value) ? value! : def.default;
  return (
    <div className="lv">
      <div className="lv-row" role="radiogroup" aria-label={t('level.title')} style={{ ['--n' as any]: def.choices.length }}>
        {def.choices.map((c) => (
          <button
            key={String(c.value)}
            role="radio"
            aria-checked={c.value === now}
            className={'lv-btn lv-' + levelName(c.value) + (c.value === now ? ' is-on' : '')}
            disabled={disabled}
            onClick={() => onPick(c.value)}
            data-testid={`opt-level-${c.value}`}
          >
            <LevelBars value={c.value} of={def.choices.length} />
            <span>{t(c.label)}</span>
          </button>
        ))}
      </div>
      <p className="lv-info">{info(levelName(now))}</p>
    </div>
  );
}
