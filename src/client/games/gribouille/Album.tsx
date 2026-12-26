import { useEffect, useRef, useState } from 'react';
import type { GView } from '../../../games/gribouille/logic';
import { WORDS } from '../../../games/gribouille/words';
import { useI18n } from '../../i18n';
import { Painter } from './painter';
import type { InkBook } from './useInk';

type Shot = GView['past'][number];

/** All the drawings of the game, painted one after the other so that the page stays quick. */
export function Album({ past, ink, name }: { past: Shot[]; ink: InkBook; name(id: string): string }) {
  const { t, lang } = useI18n();
  const [pics, setPics] = useState<Record<number, string>>({});
  const [open, setOpen] = useState<Shot | null>(null);
  const done = useRef(new Set<number>());
  useEffect(() => {
    let off = false;
    let big: Painter | null = null;
    const next = () => {
      if (off) return;
      const p = past.find((x) => !done.current.has(x.turn));
      if (!p) return;
      const ops = ink.of(p.turn);
      big ??= new Painter(document.createElement('canvas'));
      big.reset(ops);
      const src = big.canvas.toDataURL('image/webp', 0.9);
      done.current.add(p.turn);
      setPics((x) => ({ ...x, [p.turn]: src }));
      setTimeout(next, 30);
    };
    // drawings made before this device joined come from the host first
    for (const p of past) if (!ink.of(p.turn).length) ink.ask(p.turn);
    const id = setTimeout(next, 700);
    return () => {
      off = true;
      clearTimeout(id);
    };
  }, [past.length]);

  const word = (p: Shot) => WORDS[p.word]![lang][0]!;
  const line = (p: Shot) => t(p.found === 1 ? 'gribouille.album.found1' : 'gribouille.album.found', { n: p.found });
  // the Android app cannot save files from a page: there the button only shows if sharing works
  const canSave = !/androidplatform\.net$/.test(location.hostname) || !!navigator.canShare;
  const save = async (p: Shot) => {
    const blob = await (await fetch(pics[p.turn]!)).blob();
    const file = new File([blob], `gribouille-${word(p).replace(/\W+/g, '-')}.${blob.type.split('/')[1]}`, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch(() => {});
    const a = document.createElement('a');
    a.href = pics[p.turn]!;
    a.download = file.name;
    a.click();
  };
  return (
    <section className="gr-album" data-testid="gr-album">
      <h2 className="section-title">{t('gribouille.album.title')}</h2>
      <p className="gr-album-sub">{t('gribouille.album.sub')}</p>
      <div className="gr-album-grid">
        {past.map((p, i) => (
          <button key={p.turn} type="button" className="gr-photo" style={{ ['--r' as any]: `${((i * 37) % 5) - 2}deg` }} onClick={() => pics[p.turn] && setOpen(p)} data-testid="gr-photo">
            {pics[p.turn] ? <img src={pics[p.turn]} alt={word(p)} /> : <span className="gr-photo-wait" />}
            <b>{word(p)}</b>
            <small>{t('gribouille.show.by', { name: name(p.by) })}</small>
          </button>
        ))}
      </div>
      {open && (
        <div className="modal-back sp-overlay" onClick={() => setOpen(null)}>
          <div className="gr-photo gr-photo-big" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
            <img src={pics[open.turn]} alt={word(open)} />
            <b>{word(open)}</b>
            <small>
              {t('gribouille.show.by', { name: name(open.by) })} · {line(open)}
            </small>
            <div className="gr-photo-row">
              {canSave && (
                <button className="btn btn-gold" onClick={() => save(open)}>
                  {t('gribouille.album.save')}
                </button>
              )}
              <button className="btn" onClick={() => setOpen(null)}>
                {t('gribouille.album.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
