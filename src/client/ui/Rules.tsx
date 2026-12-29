import { useI18n } from '../i18n';
import { Drawn } from './Drawn';

export function Rules({ gameId, onClose }: { gameId: string; onClose(): void }) {
  const { t } = useI18n();
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{t(`${gameId}.rulesTitle`)}</h2>
        <div className="rules">
          {t(`${gameId}.rules`)
            .split('\n')
            .map((line, i) => {
              const [head, ...rest] = line.split(' — ');
              return (
                <p key={i}>
                  {rest.length ? (
                    <>
                      <b>{head}</b> — <Drawn>{rest.join(' — ')}</Drawn>
                    </>
                  ) : (
                    <Drawn>{line}</Drawn>
                  )}
                </p>
              );
            })}
        </div>
        <button className="btn btn-gold" onClick={onClose}>
          {t('common.ok')}
        </button>
      </div>
    </div>
  );
}
